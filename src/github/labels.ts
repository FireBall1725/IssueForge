import * as core from "@actions/core";
import type { Octokit } from "@octokit/rest";

interface LabelDef {
  name: string;
  color: string;
  description: string;
}

export function buildLabelDefinitions(prefix: string): LabelDef[] {
  return [
    { name: prefix, color: "0366d6", description: "Filed automatically by IssueForge" },
    { name: `${prefix}:testflight-crash`, color: "b60205", description: "TestFlight crash report" },
    { name: `${prefix}:testflight-feedback`, color: "0e8a16", description: "TestFlight tester feedback" },
    { name: `${prefix}:review`, color: "fbca04", description: "App Store review" },
    { name: `${prefix}:submission`, color: "5319e7", description: "App Review status change" },
    { name: `${prefix}:diagnostic`, color: "d93f0b", description: "App Store Connect diagnostic signature" },
  ];
}

export async function ensureLabels(
  octokit: Octokit,
  owner: string,
  repo: string,
  prefix: string
): Promise<void> {
  const needed = buildLabelDefinitions(prefix);
  const existing = await octokit.paginate(octokit.rest.issues.listLabelsForRepo, {
    owner,
    repo,
    per_page: 100,
  });
  const existingNames = new Set(existing.map((l) => l.name));

  for (const label of needed) {
    if (existingNames.has(label.name)) continue;
    try {
      await octokit.rest.issues.createLabel({ owner, repo, ...label });
      core.info(`Created label: ${label.name}`);
    } catch (err) {
      core.warning(`Failed to create label "${label.name}": ${err instanceof Error ? err.message : err}`);
    }
  }
}
