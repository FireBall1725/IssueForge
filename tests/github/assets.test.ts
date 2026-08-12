import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@actions/core", () => ({
  info: vi.fn(),
  warning: vi.fn(),
}));

import * as core from "@actions/core";
import type { Octokit } from "@octokit/rest";
import { AssetMirror } from "../../src/github/assets.js";

function notFound(): Error & { status: number } {
  return Object.assign(new Error("Not Found"), { status: 404 });
}

/** An Octokit stub with the branch already present and the directory empty. */
function octokitStub(overrides: Record<string, unknown> = {}, existingFiles?: Array<{ name: string }>) {
  const git = {
    getRef: vi.fn().mockResolvedValue({ data: { object: { sha: "head-sha" } } }),
    getCommit: vi.fn().mockResolvedValue({ data: { tree: { sha: "tree-sha" } } }),
    createBlob: vi.fn().mockResolvedValue({ data: { sha: "blob-sha" } }),
    createTree: vi.fn().mockResolvedValue({ data: { sha: "new-tree-sha" } }),
    createCommit: vi.fn().mockResolvedValue({ data: { sha: "new-commit-sha" } }),
    createRef: vi.fn().mockResolvedValue({ data: {} }),
    updateRef: vi.fn().mockResolvedValue({ data: {} }),
    ...overrides,
  };
  const repos = {
    getContent: existingFiles
      ? vi.fn().mockResolvedValue({ data: existingFiles })
      : vi.fn().mockRejectedValue(notFound()),
  };
  return { rest: { git, repos } } as unknown as Octokit & {
    rest: { git: typeof git; repos: typeof repos };
  };
}

function pngResponse(bytes = 4): Response {
  return new Response(new Uint8Array(bytes), {
    status: 200,
    headers: { "content-type": "image/png", "content-length": String(bytes) },
  });
}

describe("AssetMirror", () => {
  beforeEach(() => {
    vi.mocked(core.warning).mockClear();
    vi.restoreAllMocks();
  });

  it("copies each asset and returns a raw URL per position", async () => {
    vi.stubGlobal("fetch", vi.fn().mockImplementation(() => Promise.resolve(pngResponse())));
    const octokit = octokitStub();
    const mirror = new AssetMirror(octokit, "o", "r", "issue-forge-assets");

    const urls = await mirror.mirror("screenshots/sfb-1", ["https://apple/1", "https://apple/2"]);

    expect(urls).toEqual([
      "https://raw.githubusercontent.com/o/r/issue-forge-assets/screenshots/sfb-1/1.png",
      "https://raw.githubusercontent.com/o/r/issue-forge-assets/screenshots/sfb-1/2.png",
    ]);
    expect(octokit.rest.git.createBlob).toHaveBeenCalledTimes(2);
    // One commit for the whole submission, not one per screenshot.
    expect(octokit.rest.git.createCommit).toHaveBeenCalledTimes(1);
    expect(octokit.rest.git.updateRef).toHaveBeenCalledOnce();
  });

  it("creates the orphan branch on first use, with no parent commit", async () => {
    vi.stubGlobal("fetch", vi.fn().mockImplementation(() => Promise.resolve(pngResponse())));
    const getRef = vi
      .fn()
      .mockRejectedValueOnce(notFound())
      .mockResolvedValue({ data: { object: { sha: "head-sha" } } });
    const octokit = octokitStub({ getRef });

    await new AssetMirror(octokit, "o", "r", "issue-forge-assets").mirror("screenshots/sfb-1", [
      "https://apple/1",
    ]);

    expect(octokit.rest.git.createCommit).toHaveBeenCalledWith(
      expect.objectContaining({ parents: [] })
    );
    expect(octokit.rest.git.createRef).toHaveBeenCalledWith(
      expect.objectContaining({ ref: "refs/heads/issue-forge-assets" })
    );
  });

  it("reuses an asset already on the branch instead of downloading it again", async () => {
    const fetchMock = vi.fn().mockResolvedValue(pngResponse());
    vi.stubGlobal("fetch", fetchMock);
    const octokit = octokitStub({}, [{ name: "1.png" }]);

    const urls = await new AssetMirror(octokit, "o", "r", "assets").mirror("screenshots/sfb-1", [
      "https://apple/1",
    ]);

    expect(urls[0]).toBe("https://raw.githubusercontent.com/o/r/assets/screenshots/sfb-1/1.png");
    expect(fetchMock).not.toHaveBeenCalled();
    expect(octokit.rest.git.createBlob).not.toHaveBeenCalled();
  });

  it("returns undefined for an asset Apple would not hand over", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("gone", { status: 404 })));
    const octokit = octokitStub();

    const urls = await new AssetMirror(octokit, "o", "r", "assets").mirror("screenshots/sfb-1", [
      "https://apple/1",
    ]);

    expect(urls).toEqual([undefined]);
    expect(octokit.rest.git.createCommit).not.toHaveBeenCalled();
    expect(core.warning).toHaveBeenCalled();
  });

  it("refuses an asset over the size cap", async () => {
    const oversize = new Response(new Uint8Array(1), {
      status: 200,
      headers: { "content-type": "image/png", "content-length": String(64 * 1024 * 1024) },
    });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(oversize));

    const urls = await new AssetMirror(octokitStub(), "o", "r", "assets").mirror("s/1", [
      "https://apple/1",
    ]);

    expect(urls).toEqual([undefined]);
    expect(core.warning).toHaveBeenCalledWith(expect.stringContaining("cap"));
  });

  it("drops the URLs when the commit fails, so the issue keeps Apple's links", async () => {
    vi.stubGlobal("fetch", vi.fn().mockImplementation(() => Promise.resolve(pngResponse())));
    const octokit = octokitStub({
      updateRef: vi.fn().mockRejectedValue(new Error("ref is not a fast forward")),
    });

    const urls = await new AssetMirror(octokit, "o", "r", "assets").mirror("screenshots/sfb-1", [
      "https://apple/1",
    ]);

    expect(urls).toEqual([undefined]);
  });

  it("keeps Apple's links when the branch cannot be reached at all", async () => {
    const octokit = octokitStub({
      getRef: vi.fn().mockRejectedValue(Object.assign(new Error("Forbidden"), { status: 403 })),
    });

    const urls = await new AssetMirror(octokit, "o", "r", "assets").mirror("screenshots/sfb-1", [
      "https://apple/1",
    ]);

    expect(urls).toEqual([undefined]);
    expect(core.warning).toHaveBeenCalledWith(expect.stringContaining("Forbidden"));
  });
});
