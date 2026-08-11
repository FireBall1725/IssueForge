import { describe, expect, it, vi } from "vitest";

vi.mock("@actions/core", () => ({ info: vi.fn(), warning: vi.fn() }));

import { DedupIndex } from "../src/github/dedup.js";
import { processCandidate } from "../src/github/issue-creator.js";
import type { IssueCandidate } from "../src/types.js";

function createMockOctokit() {
  return {
    rest: {
      issues: {
        create: vi.fn().mockResolvedValue({ data: { number: 99 } }),
        createComment: vi.fn().mockResolvedValue({ data: {} }),
      },
    },
  };
}

const owner = "FireBall1725";
const repo = "librarium-ios";

describe("processCandidate", () => {
  it("creates a new issue for merge strategy when nothing matches", async () => {
    const octokit = createMockOctokit();
    const candidate: IssueCandidate = {
      sourceType: "diagnostic",
      title: "[Hang] main thread",
      body: "Stack trace...",
      labels: ["issue-forge", "issue-forge:diagnostic"],
      dedup: { strategy: "merge", key: "sig-123" },
    };

    const result = await processCandidate(
      octokit as never,
      owner,
      repo,
      candidate,
      DedupIndex.fromEntries([])
    );

    expect(result).toBe("created");
    expect(octokit.rest.issues.create).toHaveBeenCalledOnce();
  });

  it("comments on the existing issue for merge strategy", async () => {
    const octokit = createMockOctokit();
    const candidate: IssueCandidate = {
      sourceType: "diagnostic",
      title: "[Hang] main thread",
      body: "Updated stack trace...",
      labels: ["issue-forge", "issue-forge:diagnostic"],
      dedup: { strategy: "merge", key: "sig-123" },
    };

    const result = await processCandidate(
      octokit as never,
      owner,
      repo,
      candidate,
      DedupIndex.fromEntries([["diagnostic:sig-123", 42]])
    );

    expect(result).toBe("updated");
    expect(octokit.rest.issues.createComment).toHaveBeenCalledWith(
      expect.objectContaining({ issue_number: 42 })
    );
    expect(octokit.rest.issues.create).not.toHaveBeenCalled();
  });

  it("skips create-once when the key was already filed", async () => {
    const octokit = createMockOctokit();
    const candidate: IssueCandidate = {
      sourceType: "testflight-crash",
      title: "[TestFlight Crash] iPhone17,1",
      body: "Crash",
      labels: ["issue-forge", "issue-forge:testflight-crash"],
      dedup: { strategy: "create-once", key: "fb-456" },
    };

    const result = await processCandidate(
      octokit as never,
      owner,
      repo,
      candidate,
      DedupIndex.fromEntries([["testflight-crash:fb-456", 7]])
    );

    expect(result).toBe("skipped");
    expect(octokit.rest.issues.create).not.toHaveBeenCalled();
  });

  it("appends the dedup marker to the created body", async () => {
    const octokit = createMockOctokit();
    const candidate: IssueCandidate = {
      sourceType: "review",
      title: "[Review] 2★ meh",
      body: "Review text",
      labels: ["issue-forge", "issue-forge:review"],
      dedup: { strategy: "create-once", key: "rev-1" },
    };

    await processCandidate(octokit as never, owner, repo, candidate, DedupIndex.fromEntries([]));

    expect(octokit.rest.issues.create).toHaveBeenCalledWith(
      expect.objectContaining({
        body: expect.stringContaining("<!-- issue-forge:review:rev-1 -->"),
      })
    );
  });

  it("records the created key so a repeat in the same run dedups", async () => {
    const octokit = createMockOctokit();
    const index = DedupIndex.fromEntries([]);
    const candidate: IssueCandidate = {
      sourceType: "review",
      title: "[Review] 2★ meh",
      body: "Review text",
      labels: ["issue-forge"],
      dedup: { strategy: "create-once", key: "rev-1" },
    };

    await processCandidate(octokit as never, owner, repo, candidate, index);
    const second = await processCandidate(octokit as never, owner, repo, candidate, index);

    expect(second).toBe("skipped");
    expect(octokit.rest.issues.create).toHaveBeenCalledOnce();
  });

  it("creates without a marker for always-new", async () => {
    const octokit = createMockOctokit();
    const candidate: IssueCandidate = {
      sourceType: "submission",
      title: "[Submission] v1 Rejected",
      body: "Rejection details",
      labels: ["issue-forge", "issue-forge:submission"],
      dedup: { strategy: "always-new" },
    };

    const result = await processCandidate(
      octokit as never,
      owner,
      repo,
      candidate,
      DedupIndex.fromEntries([])
    );

    expect(result).toBe("created");
    expect(octokit.rest.issues.create).toHaveBeenCalledWith(
      expect.objectContaining({ body: "Rejection details" })
    );
  });

  describe("dry-run", () => {
    it("reports what it would do without touching the repo", async () => {
      const octokit = createMockOctokit();
      const candidate: IssueCandidate = {
        sourceType: "testflight-crash",
        title: "[TestFlight Crash] iPhone17,1",
        body: "Crash",
        labels: ["issue-forge"],
        dedup: { strategy: "create-once", key: "fb-1" },
      };

      const result = await processCandidate(
        octokit as never,
        owner,
        repo,
        candidate,
        DedupIndex.fromEntries([]),
        true
      );

      expect(result).toBe("created");
      expect(octokit.rest.issues.create).not.toHaveBeenCalled();
    });

    it("reports a merge as an update without commenting", async () => {
      const octokit = createMockOctokit();
      const candidate: IssueCandidate = {
        sourceType: "diagnostic",
        title: "[Hang] main thread",
        body: "Trace",
        labels: ["issue-forge"],
        dedup: { strategy: "merge", key: "sig-1" },
      };

      const result = await processCandidate(
        octokit as never,
        owner,
        repo,
        candidate,
        DedupIndex.fromEntries([["diagnostic:sig-1", 5]]),
        true
      );

      expect(result).toBe("updated");
      expect(octokit.rest.issues.createComment).not.toHaveBeenCalled();
    });

    it("still dedups a repeated key within the same dry run", async () => {
      const octokit = createMockOctokit();
      const index = DedupIndex.fromEntries([]);
      const candidate: IssueCandidate = {
        sourceType: "review",
        title: "[Review] 2★ meh",
        body: "Review",
        labels: ["issue-forge"],
        dedup: { strategy: "create-once", key: "rev-1" },
      };

      await processCandidate(octokit as never, owner, repo, candidate, index, true);
      const second = await processCandidate(octokit as never, owner, repo, candidate, index, true);

      expect(second).toBe("skipped");
    });
  });
});
