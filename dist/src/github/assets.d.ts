import type { Octokit } from "@octokit/rest";
export declare class AssetMirror {
    private readonly octokit;
    private readonly owner;
    private readonly repo;
    private readonly branch;
    constructor(octokit: Octokit, owner: string, repo: string, branch: string);
    /**
     * Mirror one submission's assets under `directory`, numbering them by position.
     * Returns a raw URL per input, or undefined where the copy failed; callers fall
     * back to Apple's original link rather than dropping the asset.
     */
    mirror(directory: string, urls: Array<string | undefined>): Promise<Array<string | undefined>>;
    private rawUrl;
    private headSha;
    /** Create the orphan branch on first use: a root commit with no parents. */
    private ensureBranch;
    /** Basename without extension to filename, for assets already mirrored. */
    private listDirectory;
    private commit;
}
