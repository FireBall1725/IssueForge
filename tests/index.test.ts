import { describe, expect, it, vi } from "vitest";

vi.mock("@actions/core", () => ({
  info: vi.fn(),
  warning: vi.fn(),
  setFailed: vi.fn(),
  setOutput: vi.fn(),
  summary: { addRaw: vi.fn().mockReturnThis(), write: vi.fn().mockResolvedValue(undefined) },
}));

import { AscClient } from "../src/asc/client.js";
import { buildSources, buildSummary, runSources } from "../src/index.js";
import type { ActionInputs, IssueCandidate, Source, SourceResult } from "../src/types.js";

function mockSource(name: string, candidates: IssueCandidate[]): Source {
  return { name, fetch: vi.fn().mockResolvedValue(candidates) };
}

function failingSource(name: string): Source {
  return { name, fetch: vi.fn().mockRejectedValue(new Error("API error")) };
}

describe("runSources", () => {
  it("processes every source", async () => {
    const processFn = vi.fn().mockResolvedValue("created");
    const results = await runSources(
      [mockSource("testflight-crashes", []), mockSource("submission", [])],
      processFn
    );
    expect(results).toHaveLength(2);
    expect(results.every((r) => r.success)).toBe(true);
  });

  it("counts created, updated and skipped separately", async () => {
    const candidate: IssueCandidate = {
      sourceType: "review",
      title: "test",
      body: "test",
      labels: [],
      dedup: { strategy: "create-once", key: "k1" },
    };
    const processFn = vi
      .fn()
      .mockResolvedValueOnce("created")
      .mockResolvedValueOnce("skipped")
      .mockResolvedValueOnce("updated");

    const results = await runSources([mockSource("reviews", [candidate, candidate, candidate])], processFn);

    expect(results[0].issuesCreated).toBe(1);
    expect(results[0].issuesSkipped).toBe(1);
    expect(results[0].issuesUpdated).toBe(1);
  });

  it("keeps going when one source fails", async () => {
    const processFn = vi.fn().mockResolvedValue("created");
    const results = await runSources(
      [failingSource("reviews"), mockSource("submission", [])],
      processFn
    );
    expect(results[0].success).toBe(false);
    expect(results[0].error).toBe("API error");
    expect(results[1].success).toBe(true);
  });
});

describe("buildSources", () => {
  const client = new AscClient({ issuerId: "i", keyId: "k", privateKey: "p" });

  function inputs(sources: string[]): ActionInputs {
    return {
      appStoreAppId: "123",
      bundleId: "",
      ascIssuerId: "i",
      ascKeyId: "k",
      ascPrivateKey: "p",
      sources,
      githubToken: "t",
      intervalHours: 24,
      labelsPrefix: "issue-forge",
      diagnosticTypes: ["HANGS"],
      mirrorAssets: false,
      assetsBranch: "issue-forge-assets",
      dryRun: false,
      owner: "o",
      repo: "r",
    };
  }

  it("builds the sources named in the input, in order", () => {
    const built = buildSources(client, "123", inputs(["submission", "testflight-crashes"]));
    expect(built.map((s) => s.name)).toEqual(["appstore-submission", "testflight-crashes"]);
  });

  it("builds every known source", () => {
    const built = buildSources(
      client,
      "123",
      inputs(["testflight-crashes", "testflight-feedback", "reviews", "submission", "diagnostics"])
    );
    expect(built).toHaveLength(5);
  });

  it("ignores names that survived input parsing but map to nothing", () => {
    expect(buildSources(client, "123", inputs(["nope"]))).toHaveLength(0);
  });
});

describe("buildSummary", () => {
  it("renders a Markdown table with a total row", () => {
    const results: SourceResult[] = [
      {
        sourceName: "testflight-crashes",
        success: true,
        issuesCreated: 2,
        issuesUpdated: 0,
        issuesSkipped: 1,
      },
      {
        sourceName: "diagnostics",
        success: true,
        issuesCreated: 0,
        issuesUpdated: 1,
        issuesSkipped: 0,
      },
    ];
    const md = buildSummary(results);
    expect(md).toContain("| testflight-crashes |");
    expect(md).toContain("| **Total** | **2** | **1** | **1** |");
  });

  it("shows the error beside a failed source", () => {
    const md = buildSummary([
      {
        sourceName: "reviews",
        success: false,
        issuesCreated: 0,
        issuesUpdated: 0,
        issuesSkipped: 0,
        error: "403 FORBIDDEN",
      },
    ]);
    expect(md).toContain("403 FORBIDDEN");
  });
});
