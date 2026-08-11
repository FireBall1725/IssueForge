import type { Octokit } from "@octokit/rest";
import type { IssueCandidate } from "../types.js";
import { buildDedupMarker, type DedupIndex } from "./dedup.js";

export type ProcessResult = "created" | "updated" | "skipped";

export async function processCandidate(
  octokit: Octokit,
  owner: string,
  repo: string,
  candidate: IssueCandidate,
  index: DedupIndex
): Promise<ProcessResult> {
  const { dedup } = candidate;

  if (dedup.strategy === "always-new") {
    await createIssue(octokit, owner, repo, candidate);
    return "created";
  }

  const existing = index.find(candidate.sourceType, dedup.key);

  if (existing !== null) {
    if (dedup.strategy === "merge") {
      await octokit.rest.issues.createComment({
        owner,
        repo,
        issue_number: existing,
        body: `## Still happening\n\n${candidate.body}`,
      });
      return "updated";
    }
    return "skipped";
  }

  const created = await createIssue(octokit, owner, repo, candidate);
  index.record(candidate.sourceType, dedup.key, created);
  return "created";
}

async function createIssue(
  octokit: Octokit,
  owner: string,
  repo: string,
  candidate: IssueCandidate
): Promise<number> {
  const marker =
    candidate.dedup.strategy !== "always-new"
      ? `\n\n${buildDedupMarker(candidate.sourceType, candidate.dedup.key)}`
      : "";

  const { data } = await octokit.rest.issues.create({
    owner,
    repo,
    title: candidate.title,
    body: `${candidate.body}${marker}`,
    labels: candidate.labels,
  });

  return data.number;
}
