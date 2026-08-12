import * as core from "@actions/core";
import { Octokit } from "@octokit/rest";
import { resolveAppIdByBundleId } from "./asc/app.js";
import { AscClient } from "./asc/client.js";
import { AssetMirror } from "./github/assets.js";
import { DedupIndex } from "./github/dedup.js";
import { processCandidate } from "./github/issue-creator.js";
import { ensureLabels } from "./github/labels.js";
import { parseInputs } from "./inputs.js";
import { AppStoreReviewsSource } from "./sources/appstore-reviews.js";
import { AppStoreSubmissionSource } from "./sources/appstore-submission.js";
import { DiagnosticsSource } from "./sources/diagnostics.js";
import { TestFlightCrashesSource } from "./sources/testflight-crashes.js";
import { TestFlightScreenshotsSource } from "./sources/testflight-screenshots.js";
import type { ActionInputs, IssueCandidate, Source, SourceResult } from "./types.js";

type ProcessFn = (candidate: IssueCandidate) => Promise<string>;

export async function runSources(sources: Source[], processFn: ProcessFn): Promise<SourceResult[]> {
  const results: SourceResult[] = [];

  for (const source of sources) {
    try {
      const candidates = await source.fetch();
      let created = 0;
      let updated = 0;
      let skipped = 0;

      for (const candidate of candidates) {
        const result = await processFn(candidate);
        if (result === "created") created++;
        else if (result === "updated") updated++;
        else skipped++;
      }

      core.info(`[${source.name}] created=${created} updated=${updated} skipped=${skipped}`);
      results.push({
        sourceName: source.name,
        success: true,
        issuesCreated: created,
        issuesUpdated: updated,
        issuesSkipped: skipped,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      core.warning(`[${source.name}] failed: ${message}`);
      results.push({
        sourceName: source.name,
        success: false,
        issuesCreated: 0,
        issuesUpdated: 0,
        issuesSkipped: 0,
        error: message,
      });
    }
  }

  return results;
}

export function buildSummary(results: SourceResult[]): string {
  let totalCreated = 0;
  let totalUpdated = 0;
  let totalSkipped = 0;

  const rows = results.map((r) => {
    totalCreated += r.issuesCreated;
    totalUpdated += r.issuesUpdated;
    totalSkipped += r.issuesSkipped;
    const status = r.success ? "" : ` (error: ${r.error})`;
    return `| ${r.sourceName}${status} | ${r.issuesCreated} | ${r.issuesUpdated} | ${r.issuesSkipped} |`;
  });

  return [
    "## IssueForge Results",
    "",
    "| Source | Created | Updated | Skipped |",
    "|--------|---------|---------|---------|",
    ...rows,
    `| **Total** | **${totalCreated}** | **${totalUpdated}** | **${totalSkipped}** |`,
  ].join("\n");
}

export function buildSources(
  client: AscClient,
  appId: string,
  inputs: ActionInputs,
  mirror?: AssetMirror
): Source[] {
  const sourceMap: Record<string, () => Source> = {
    "testflight-crashes": () =>
      new TestFlightCrashesSource(client, appId, inputs.intervalHours, inputs.labelsPrefix),
    "testflight-feedback": () =>
      new TestFlightScreenshotsSource(
        client,
        appId,
        inputs.intervalHours,
        inputs.labelsPrefix,
        mirror
      ),
    reviews: () => new AppStoreReviewsSource(client, appId, inputs.intervalHours, inputs.labelsPrefix),
    submission: () => new AppStoreSubmissionSource(client, appId, inputs.labelsPrefix),
    diagnostics: () =>
      new DiagnosticsSource(client, appId, inputs.diagnosticTypes, inputs.labelsPrefix),
  };

  return inputs.sources.filter((s) => s in sourceMap).map((s) => sourceMap[s]());
}

async function main(): Promise<void> {
  const inputs = parseInputs();
  const octokit = new Octokit({ auth: inputs.githubToken });
  const client = new AscClient({
    issuerId: inputs.ascIssuerId,
    keyId: inputs.ascKeyId,
    privateKey: inputs.ascPrivateKey,
  });

  const appId = inputs.appStoreAppId || (await resolveAppIdByBundleId(client, inputs.bundleId));
  if (!inputs.appStoreAppId) {
    core.info(`Resolved bundle-id ${inputs.bundleId} to app ${appId}`);
  }

  if (inputs.dryRun) {
    core.warning("dry-run is on: nothing will be written to this repository.");
  } else {
    await ensureLabels(octokit, inputs.owner, inputs.repo, inputs.labelsPrefix);
  }

  const index = await DedupIndex.load(octokit, inputs.owner, inputs.repo, inputs.labelsPrefix);
  core.info(`Dedup index holds ${index.size} previously filed markers`);

  // Mirroring writes blobs, so dry-run keeps Apple's links and touches nothing.
  const mirror =
    inputs.mirrorAssets && !inputs.dryRun
      ? new AssetMirror(octokit, inputs.owner, inputs.repo, inputs.assetsBranch)
      : undefined;
  if (inputs.mirrorAssets && inputs.dryRun) {
    core.info("dry-run: screenshots stay as Apple links, nothing is mirrored.");
  }

  const sources = buildSources(client, appId, inputs, mirror);
  core.info(`IssueForge: ${sources.length} sources enabled (${inputs.sources.join(", ")})`);

  const processFn: ProcessFn = (candidate) =>
    processCandidate(octokit, inputs.owner, inputs.repo, candidate, index, inputs.dryRun);
  const results = await runSources(sources, processFn);

  const totalCreated = results.reduce((sum, r) => sum + r.issuesCreated, 0);
  const totalUpdated = results.reduce((sum, r) => sum + r.issuesUpdated, 0);
  const totalSkipped = results.reduce((sum, r) => sum + r.issuesSkipped, 0);
  core.setOutput("issues-created", totalCreated.toString());
  core.setOutput("issues-updated", totalUpdated.toString());
  core.setOutput("issues-skipped", totalSkipped.toString());

  core.info(`Done. created=${totalCreated} updated=${totalUpdated} skipped=${totalSkipped}`);
  await core.summary.addRaw(buildSummary(results)).write();

  const allFailed = results.length > 0 && results.every((r) => !r.success);
  if (allFailed) {
    core.setFailed("All sources failed");
  }
}

if (!process.env.VITEST) {
  main().catch((err) => {
    core.setFailed(err instanceof Error ? err.message : String(err));
    process.exit(1);
  });
}
