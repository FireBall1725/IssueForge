import type { Octokit } from "@octokit/rest";
import type { IssueCandidate } from "../types.js";
import { type DedupIndex } from "./dedup.js";
export type ProcessResult = "created" | "updated" | "skipped";
export declare function processCandidate(octokit: Octokit, owner: string, repo: string, candidate: IssueCandidate, index: DedupIndex, dryRun?: boolean): Promise<ProcessResult>;
