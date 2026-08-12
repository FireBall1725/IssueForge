import * as core from "@actions/core";
import { VALID_DIAGNOSTIC_TYPES } from "./sources/diagnostics.js";
import type { ActionInputs } from "./types.js";

export const VALID_SOURCES = new Set([
  "testflight-crashes",
  "testflight-feedback",
  "reviews",
  "submission",
  "diagnostics",
]);

const LABELS_PREFIX_PATTERN = /^[a-zA-Z0-9_:-]+$/;
const ASSETS_BRANCH_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9._/-]*$/;
const BUNDLE_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

export function parseInputs(): ActionInputs {
  const appStoreAppId = core.getInput("app-store-app-id").trim();
  const bundleId = core.getInput("bundle-id").trim();

  if (!appStoreAppId && !bundleId) {
    throw new Error("Provide either app-store-app-id or bundle-id");
  }
  if (appStoreAppId && !/^\d+$/.test(appStoreAppId)) {
    throw new Error(`Invalid app-store-app-id: "${appStoreAppId}" (must be numeric)`);
  }
  if (bundleId && !BUNDLE_ID_PATTERN.test(bundleId)) {
    throw new Error(`Invalid bundle-id: "${bundleId}"`);
  }

  const ascIssuerId = core.getInput("asc-issuer-id", { required: true });
  const ascKeyId = core.getInput("asc-key-id", { required: true });
  const ascPrivateKey = core.getInput("asc-private-key", { required: true });

  if (
    !ascPrivateKey.includes("-----BEGIN PRIVATE KEY-----") &&
    !ascPrivateKey.includes("-----BEGIN EC PRIVATE KEY-----")
  ) {
    throw new Error("asc-private-key does not appear to be a valid PEM private key");
  }

  core.setSecret(ascPrivateKey);
  core.setSecret(ascIssuerId);
  core.setSecret(ascKeyId);

  const sourcesRaw = core.getInput("sources") || "testflight-crashes,testflight-feedback,submission";
  const sources = sourcesRaw
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean)
    .filter((s) => {
      if (VALID_SOURCES.has(s)) return true;
      core.warning(`Unknown source: "${s}", skipping`);
      return false;
    });

  const githubToken = core.getInput("github-token") || process.env.GITHUB_TOKEN || "";

  const intervalHoursRaw = core.getInput("interval-hours") || "24";
  const parsedInterval = parseInt(intervalHoursRaw, 10);
  // An unparseable value falls back to the default; a parsed but silly one clamps,
  // so "0" means "one hour" rather than quietly becoming the 24-hour default.
  const intervalHours = Number.isNaN(parsedInterval) ? 24 : Math.max(1, parsedInterval);

  let labelsPrefix = core.getInput("labels-prefix") || "issue-forge";
  if (!LABELS_PREFIX_PATTERN.test(labelsPrefix)) {
    core.warning(`Invalid labels-prefix: "${labelsPrefix}", using default "issue-forge"`);
    labelsPrefix = "issue-forge";
  }

  const diagnosticTypesRaw = core.getInput("diagnostic-types") || "HANGS";
  const diagnosticTypes = diagnosticTypesRaw
    .split(",")
    .map((t) => t.trim().toUpperCase())
    .filter(Boolean)
    .filter((t) => {
      if ((VALID_DIAGNOSTIC_TYPES as readonly string[]).includes(t)) return true;
      core.warning(
        `Unknown diagnostic-type: "${t}". Apple accepts only ${VALID_DIAGNOSTIC_TYPES.join(", ")}`
      );
      return false;
    });

  const dryRun = (core.getInput("dry-run") || "false").trim().toLowerCase() === "true";

  const mirrorAssets = (core.getInput("mirror-assets") || "false").trim().toLowerCase() === "true";

  let assetsBranch = (core.getInput("assets-branch") || "issue-forge-assets").trim();
  if (!ASSETS_BRANCH_PATTERN.test(assetsBranch)) {
    core.warning(`Invalid assets-branch: "${assetsBranch}", using default "issue-forge-assets"`);
    assetsBranch = "issue-forge-assets";
  }

  const [owner, repo] = (process.env.GITHUB_REPOSITORY ?? "").split("/");
  if (!owner || !repo) {
    throw new Error("GITHUB_REPOSITORY is not set");
  }

  return {
    appStoreAppId,
    bundleId,
    ascIssuerId,
    ascKeyId,
    ascPrivateKey,
    sources,
    githubToken,
    intervalHours,
    labelsPrefix,
    diagnosticTypes,
    mirrorAssets,
    assetsBranch,
    dryRun,
    owner,
    repo,
  };
}
