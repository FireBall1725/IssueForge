import { describe, expect, it, vi } from "vitest";

vi.mock("@actions/core", () => ({
  info: vi.fn(),
  warning: vi.fn(),
}));

import { buildLabelDefinitions, ensureLabels } from "../src/github/labels.js";

function mockOctokit(existing: Array<{ name: string }>) {
  const createLabel = vi.fn().mockResolvedValue({});
  return {
    octokit: {
      paginate: vi.fn().mockResolvedValue(existing),
      rest: { issues: { listLabelsForRepo: vi.fn(), createLabel } },
    },
    createLabel,
  };
}

describe("buildLabelDefinitions", () => {
  it("covers every source type", () => {
    const names = buildLabelDefinitions("issue-forge").map((l) => l.name);
    expect(names).toEqual([
      "issue-forge",
      "issue-forge:testflight-crash",
      "issue-forge:testflight-feedback",
      "issue-forge:review",
      "issue-forge:submission",
      "issue-forge:diagnostic",
    ]);
  });

  it("applies a custom prefix to every label", () => {
    const names = buildLabelDefinitions("my-prefix").map((l) => l.name);
    expect(names.every((n) => n === "my-prefix" || n.startsWith("my-prefix:"))).toBe(true);
  });
});

describe("ensureLabels", () => {
  it("creates the labels that are missing", async () => {
    const { octokit, createLabel } = mockOctokit([]);
    await ensureLabels(octokit as never, "owner", "repo", "issue-forge");
    expect(createLabel).toHaveBeenCalledTimes(buildLabelDefinitions("issue-forge").length);
  });

  it("skips labels that already exist", async () => {
    const { octokit, createLabel } = mockOctokit(buildLabelDefinitions("issue-forge"));
    await ensureLabels(octokit as never, "owner", "repo", "issue-forge");
    expect(createLabel).not.toHaveBeenCalled();
  });

  it("keeps going when one label fails to create", async () => {
    const { octokit, createLabel } = mockOctokit([]);
    createLabel.mockRejectedValueOnce(new Error("already exists"));
    await expect(
      ensureLabels(octokit as never, "owner", "repo", "issue-forge")
    ).resolves.toBeUndefined();
    expect(createLabel).toHaveBeenCalledTimes(buildLabelDefinitions("issue-forge").length);
  });
});
