import * as core from "@actions/core";
import type { Octokit } from "@octokit/rest";
import type { IssueCandidate } from "../types.js";
import { buildDedupMarker, type DedupIndex } from "./dedup.js";

export type ProcessResult = "created" | "updated" | "skipped";

export async function processCandidate(
  octokit: Octokit,
  owner: string,
  repo: string,
  candidate: IssueCandidate,
  index: DedupIndex,
  dryRun = false
): Promise<ProcessResult> {
  const { dedup } = candidate;

  if (dedup.strategy === "always-new") {
    await createIssue(octokit, owner, repo, candidate, dryRun);
    return "created";
  }

  const existing = index.find(candidate.sourceType, dedup.key);

  if (existing !== null) {
    if (dedup.strategy === "merge") {
      if (dryRun) {
        core.info(`[dry-run] would comment on #${existing}: ${candidate.title}`);
        return "updated";
      }
      await octokit.rest.issues.createComment({
        owner,
        repo,
        issue_number: existing,
        body: `## Still happening\n\n${candidate.body}`,
      });
      return "updated";
    }
    core.info(`Already filed as #${existing}: ${candidate.title}`);
    return "skipped";
  }

  const created = await createIssue(octokit, owner, repo, candidate, dryRun);
  index.record(candidate.sourceType, dedup.key, created);
  return "created";
}

async function createIssue(
  octokit: Octokit,
  owner: string,
  repo: string,
  candidate: IssueCandidate,
  dryRun: boolean
): Promise<number> {
  const marker =
    candidate.dedup.strategy !== "always-new"
      ? `\n\n${buildDedupMarker(candidate.sourceType, candidate.dedup.key)}`
      : "";

  if (dryRun) {
    core.info(`[dry-run] would file: ${candidate.title}`);
    core.info(`[dry-run]     labels: ${candidate.labels.join(", ")}`);
    // A negative number can never collide with a real issue, so recording it in
    // the index still dedups within the run without implying an issue exists.
    return -1;
  }

  const { data } = await octokit.rest.issues.create({
    owner,
    repo,
    title: candidate.title,
    body: `${candidate.body}${marker}`,
    labels: candidate.labels,
  });

  return data.number;
}
