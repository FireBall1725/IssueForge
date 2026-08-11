import type { Octokit } from "@octokit/rest";
import type { SourceType } from "../types.js";

export function buildDedupMarker(sourceType: SourceType, key: string): string {
  return `<!-- issue-forge:${sourceType}:${key} -->`;
}

export function extractDedupKey(body: string, sourceType: SourceType): string | null {
  const pattern = new RegExp(`<!-- issue-forge:${sourceType}:(.+?) -->`);
  const match = body.match(pattern);
  return match ? match[1] : null;
}

/** Cap the scan so a repo with thousands of issues doesn't burn the API budget. */
const MAX_ISSUES_SCANNED = 500;

/**
 * Every issue IssueForge has ever filed, keyed by its dedup marker.
 *
 * Listing beats searching here. GitHub's search index lags issue creation by
 * minutes, so a search-based check reports "no match" for an issue that already
 * exists and files a duplicate. Listing by label reads the live database.
 * State is deliberately `all`; a closed issue still counts as already-filed,
 * otherwise closing one just invites the next run to recreate it.
 */
export class DedupIndex {
  private readonly markers = new Map<string, number>();

  private constructor(markers: Map<string, number>) {
    this.markers = markers;
  }

  static async load(
    octokit: Octokit,
    owner: string,
    repo: string,
    labelsPrefix: string
  ): Promise<DedupIndex> {
    const markers = new Map<string, number>();
    const pattern = /<!-- issue-forge:([a-z-]+):(.+?) -->/g;

    const iterator = octokit.paginate.iterator(octokit.rest.issues.listForRepo, {
      owner,
      repo,
      labels: labelsPrefix,
      state: "all",
      per_page: 100,
    });

    let scanned = 0;
    for await (const { data: issues } of iterator) {
      for (const issue of issues) {
        scanned++;
        for (const match of (issue.body ?? "").matchAll(pattern)) {
          markers.set(`${match[1]}:${match[2]}`, issue.number);
        }
      }
      if (scanned >= MAX_ISSUES_SCANNED) break;
    }

    return new DedupIndex(markers);
  }

  /** Build an index directly from known markers. Used by tests. */
  static fromEntries(entries: Iterable<[string, number]>): DedupIndex {
    return new DedupIndex(new Map(entries));
  }

  find(sourceType: SourceType, key: string): number | null {
    return this.markers.get(`${sourceType}:${key}`) ?? null;
  }

  /** Record an issue we just created so a repeated key in the same run dedups. */
  record(sourceType: SourceType, key: string, issueNumber: number): void {
    this.markers.set(`${sourceType}:${key}`, issueNumber);
  }

  get size(): number {
    return this.markers.size;
  }
}
