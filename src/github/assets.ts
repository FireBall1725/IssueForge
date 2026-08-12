import * as core from "@actions/core";
import type { Octokit } from "@octokit/rest";

/**
 * Apple hands out screenshot and crash-log links that stop working after about a
 * week, which is long enough to file the issue and nowhere near long enough to
 * still be useful when someone triages it. This copies the bytes into an orphan
 * branch of the same repository and hands back a raw.githubusercontent URL that
 * renders inline in the issue body and never rots.
 *
 * The branch is orphaned on purpose: the blobs never touch the default branch's
 * history, so nobody cloning the code pays for them unless they ask for that ref.
 * Raw links only render for anyone in a public repository; in a private one the
 * image proxy has no credentials and the embed shows as broken.
 */

const MAX_ASSET_BYTES = 10 * 1024 * 1024;
const DOWNLOAD_TIMEOUT_MS = 30_000;

const EXTENSION_BY_TYPE: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/heic": "heic",
  "image/gif": "gif",
  "image/webp": "webp",
};

function extensionFor(contentType: string | null): string {
  const type = (contentType ?? "").split(";")[0].trim().toLowerCase();
  return EXTENSION_BY_TYPE[type] ?? "png";
}

function isNotFound(err: unknown): boolean {
  return typeof err === "object" && err !== null && (err as { status?: number }).status === 404;
}

export class AssetMirror {
  constructor(
    private readonly octokit: Octokit,
    private readonly owner: string,
    private readonly repo: string,
    private readonly branch: string
  ) {}

  /**
   * Mirror one submission's assets under `directory`, numbering them by position.
   * Returns a raw URL per input, or undefined where the copy failed; callers fall
   * back to Apple's original link rather than dropping the asset.
   */
  async mirror(directory: string, urls: Array<string | undefined>): Promise<Array<string | undefined>> {
    const results: Array<string | undefined> = new Array(urls.length).fill(undefined);
    const additions: Array<{ path: string; sha: string }> = [];

    let existing: Map<string, string>;
    try {
      await this.ensureBranch();
      existing = await this.listDirectory(directory);
    } catch (err) {
      core.warning(`Asset mirror unavailable, keeping Apple links: ${message(err)}`);
      return results;
    }

    for (const [index, url] of urls.entries()) {
      if (!url) continue;
      const slot = String(index + 1);

      const already = existing.get(slot);
      if (already) {
        results[index] = this.rawUrl(`${directory}/${already}`);
        continue;
      }

      try {
        const { bytes, extension } = await download(url);
        const path = `${directory}/${slot}.${extension}`;
        const { data } = await this.octokit.rest.git.createBlob({
          owner: this.owner,
          repo: this.repo,
          content: bytes.toString("base64"),
          encoding: "base64",
        });
        additions.push({ path, sha: data.sha });
        results[index] = this.rawUrl(path);
      } catch (err) {
        core.warning(`Could not mirror ${directory}/${slot}: ${message(err)}`);
      }
    }

    if (additions.length === 0) return results;

    try {
      await this.commit(additions, `Mirror ${additions.length} asset(s) for ${directory}`);
    } catch (err) {
      core.warning(`Could not commit mirrored assets for ${directory}: ${message(err)}`);
      // The blobs exist but no tree points at them, so the raw URLs would 404.
      for (const [index, path] of results.entries()) {
        if (path && additions.some((a) => path.endsWith(a.path))) results[index] = undefined;
      }
    }

    return results;
  }

  private rawUrl(path: string): string {
    const encoded = path.split("/").map(encodeURIComponent).join("/");
    return `https://raw.githubusercontent.com/${this.owner}/${this.repo}/${this.branch}/${encoded}`;
  }

  private async headSha(): Promise<string> {
    const { data } = await this.octokit.rest.git.getRef({
      owner: this.owner,
      repo: this.repo,
      ref: `heads/${this.branch}`,
    });
    return data.object.sha;
  }

  /** Create the orphan branch on first use: a root commit with no parents. */
  private async ensureBranch(): Promise<void> {
    try {
      await this.headSha();
      return;
    } catch (err) {
      if (!isNotFound(err)) throw err;
    }

    const readme = [
      "# IssueForge assets",
      "",
      "Screenshots and logs copied out of App Store Connect before Apple's links expire.",
      "This branch is orphaned and holds no source code.",
      "",
    ].join("\n");

    const blob = await this.octokit.rest.git.createBlob({
      owner: this.owner,
      repo: this.repo,
      content: Buffer.from(readme, "utf8").toString("base64"),
      encoding: "base64",
    });
    const tree = await this.octokit.rest.git.createTree({
      owner: this.owner,
      repo: this.repo,
      tree: [{ path: "README.md", mode: "100644", type: "blob", sha: blob.data.sha }],
    });
    const commit = await this.octokit.rest.git.createCommit({
      owner: this.owner,
      repo: this.repo,
      message: "Start the IssueForge asset branch",
      tree: tree.data.sha,
      parents: [],
    });
    await this.octokit.rest.git.createRef({
      owner: this.owner,
      repo: this.repo,
      ref: `refs/heads/${this.branch}`,
      sha: commit.data.sha,
    });

    core.info(`Created asset branch ${this.branch}`);
  }

  /** Basename without extension to filename, for assets already mirrored. */
  private async listDirectory(directory: string): Promise<Map<string, string>> {
    try {
      const { data } = await this.octokit.rest.repos.getContent({
        owner: this.owner,
        repo: this.repo,
        path: directory,
        ref: this.branch,
      });
      if (!Array.isArray(data)) return new Map();
      return new Map(data.map((entry) => [entry.name.replace(/\.[^.]+$/, ""), entry.name]));
    } catch (err) {
      if (isNotFound(err)) return new Map();
      throw err;
    }
  }

  private async commit(files: Array<{ path: string; sha: string }>, message: string): Promise<void> {
    const parent = await this.headSha();
    const { data: parentCommit } = await this.octokit.rest.git.getCommit({
      owner: this.owner,
      repo: this.repo,
      commit_sha: parent,
    });

    const { data: tree } = await this.octokit.rest.git.createTree({
      owner: this.owner,
      repo: this.repo,
      base_tree: parentCommit.tree.sha,
      tree: files.map((file) => ({
        path: file.path,
        mode: "100644" as const,
        type: "blob" as const,
        sha: file.sha,
      })),
    });

    const { data: commit } = await this.octokit.rest.git.createCommit({
      owner: this.owner,
      repo: this.repo,
      message,
      tree: tree.sha,
      parents: [parent],
    });

    await this.octokit.rest.git.updateRef({
      owner: this.owner,
      repo: this.repo,
      ref: `heads/${this.branch}`,
      sha: commit.sha,
    });
  }
}

async function download(url: string): Promise<{ bytes: Buffer; extension: string }> {
  const response = await fetch(url, { signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS) });
  if (!response.ok) {
    throw new Error(`${response.status} ${response.statusText}`);
  }

  const declared = Number(response.headers.get("content-length") ?? "0");
  if (declared > MAX_ASSET_BYTES) {
    throw new Error(`asset is ${declared} bytes, over the ${MAX_ASSET_BYTES} byte cap`);
  }

  const bytes = Buffer.from(await response.arrayBuffer());
  if (bytes.byteLength > MAX_ASSET_BYTES) {
    throw new Error(`asset is ${bytes.byteLength} bytes, over the ${MAX_ASSET_BYTES} byte cap`);
  }

  return { bytes, extension: extensionFor(response.headers.get("content-type")) };
}

function message(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}
