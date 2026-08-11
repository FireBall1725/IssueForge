import type { Octokit } from "@octokit/rest";
import type { SourceType } from "../types.js";
export declare function buildDedupMarker(sourceType: SourceType, key: string): string;
export declare function extractDedupKey(body: string, sourceType: SourceType): string | null;
/**
 * Every issue IssueForge has ever filed, keyed by its dedup marker.
 *
 * Listing beats searching here. GitHub's search index lags issue creation by
 * minutes, so a search-based check reports "no match" for an issue that already
 * exists and files a duplicate. Listing by label reads the live database.
 * State is deliberately `all`; a closed issue still counts as already-filed,
 * otherwise closing one just invites the next run to recreate it.
 */
export declare class DedupIndex {
    private readonly markers;
    private constructor();
    static load(octokit: Octokit, owner: string, repo: string, labelsPrefix: string): Promise<DedupIndex>;
    /** Build an index directly from known markers. Used by tests. */
    static fromEntries(entries: Iterable<[string, number]>): DedupIndex;
    find(sourceType: SourceType, key: string): number | null;
    /** Record an issue we just created so a repeated key in the same run dedups. */
    record(sourceType: SourceType, key: string, issueNumber: number): void;
    get size(): number;
}
