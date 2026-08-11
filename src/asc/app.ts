import type { AscClient } from "./client.js";
import type { AppAttributes, AscListResponse, BuildAttributes } from "./types.js";

/**
 * Look up an app's numeric App Store Connect ID from its bundle identifier, so a
 * workflow can name the app by something a developer already knows.
 */
export async function resolveAppIdByBundleId(client: AscClient, bundleId: string): Promise<string> {
  const response = await client.get<AscListResponse<AppAttributes>>("/v1/apps", {
    "filter[bundleId]": bundleId,
    limit: 10,
  });

  const exact = response.data.find((app) => app.attributes?.bundleId === bundleId);
  if (!exact) {
    const seen = response.data.map((app) => app.attributes?.bundleId).filter(Boolean);
    throw new Error(
      `No app found for bundle-id "${bundleId}"` +
        (seen.length ? ` (the filter returned: ${seen.join(", ")})` : "")
    );
  }
  return exact.id;
}

export interface LatestBuild {
  id: string;
  version: string;
  uploadedDate: string;
  preReleaseVersion: string;
}

/**
 * The most recently uploaded build for an app. Diagnostic signatures hang off a
 * build, not an app, so every diagnostics run starts here.
 */
export async function fetchLatestBuild(client: AscClient, appId: string): Promise<LatestBuild | null> {
  const response = await client.get<AscListResponse<BuildAttributes>>("/v1/builds", {
    "filter[app]": appId,
    sort: "-uploadedDate",
    limit: 1,
    include: "preReleaseVersion",
  });

  const build = response.data[0];
  if (!build) return null;

  const preReleaseId = build.relationships?.preReleaseVersion?.data?.id;
  const preRelease = response.included?.find((r) => r.id === preReleaseId);

  return {
    id: build.id,
    version: build.attributes?.version ?? "",
    uploadedDate: build.attributes?.uploadedDate ?? "",
    preReleaseVersion: (preRelease?.attributes?.version as string | undefined) ?? "",
  };
}
