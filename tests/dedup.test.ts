import { describe, expect, it, vi } from "vitest";
import { DedupIndex, buildDedupMarker, extractDedupKey } from "../src/github/dedup.js";

describe("buildDedupMarker", () => {
  it("embeds source type and key in an HTML comment", () => {
    expect(buildDedupMarker("testflight-crash", "abc-123")).toBe(
      "<!-- issue-forge:testflight-crash:abc-123 -->"
    );
  });
});

describe("extractDedupKey", () => {
  it("pulls the key back out of a body", () => {
    const body = `## Crash\n\n<!-- issue-forge:testflight-crash:abc-123 -->`;
    expect(extractDedupKey(body, "testflight-crash")).toBe("abc-123");
  });

  it("returns null when the source type does not match", () => {
    const body = `<!-- issue-forge:review:abc-123 -->`;
    expect(extractDedupKey(body, "testflight-crash")).toBeNull();
  });

  it("returns null when there is no marker", () => {
    expect(extractDedupKey("just a body", "review")).toBeNull();
  });
});

function octokitWithIssues(pages: Array<Array<{ number: number; body: string | null }>>) {
  return {
    paginate: {
      iterator: vi.fn(() => ({
        async *[Symbol.asyncIterator]() {
          for (const page of pages) yield { data: page };
        },
      })),
    },
    rest: { issues: { listForRepo: vi.fn() } },
  } as never;
}

describe("DedupIndex.load", () => {
  it("indexes markers across paginated issues", async () => {
    const octokit = octokitWithIssues([
      [{ number: 1, body: "a\n<!-- issue-forge:testflight-crash:crash-1 -->" }],
      [{ number: 2, body: "b\n<!-- issue-forge:review:rev-9 -->" }],
    ]);

    const index = await DedupIndex.load(octokit, "o", "r", "issue-forge");

    expect(index.size).toBe(2);
    expect(index.find("testflight-crash", "crash-1")).toBe(1);
    expect(index.find("review", "rev-9")).toBe(2);
  });

  it("finds closed issues too, so closing one does not invite a duplicate", async () => {
    const octokit = octokitWithIssues([
      [{ number: 7, body: "<!-- issue-forge:testflight-feedback:fb-1 -->" }],
    ]);
    await DedupIndex.load(octokit, "o", "r", "issue-forge");

    const call = (octokit as unknown as { paginate: { iterator: ReturnType<typeof vi.fn> } })
      .paginate.iterator.mock.calls[0][1];
    expect(call.state).toBe("all");
    expect(call.labels).toBe("issue-forge");
  });

  it("queries with the configured label prefix", async () => {
    const octokit = octokitWithIssues([[]]);
    await DedupIndex.load(octokit, "o", "r", "librarium-bot");

    const call = (octokit as unknown as { paginate: { iterator: ReturnType<typeof vi.fn> } })
      .paginate.iterator.mock.calls[0][1];
    expect(call.labels).toBe("librarium-bot");
  });

  it("tolerates issues with no body", async () => {
    const octokit = octokitWithIssues([[{ number: 3, body: null }]]);
    const index = await DedupIndex.load(octokit, "o", "r", "issue-forge");
    expect(index.size).toBe(0);
  });
});

describe("DedupIndex.record", () => {
  it("makes a just-created key visible to the rest of the run", () => {
    const index = DedupIndex.fromEntries([]);
    expect(index.find("review", "r1")).toBeNull();
    index.record("review", "r1", 42);
    expect(index.find("review", "r1")).toBe(42);
  });
});
