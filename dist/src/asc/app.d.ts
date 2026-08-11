import type { AscClient } from "./client.js";
/**
 * Look up an app's numeric App Store Connect ID from its bundle identifier, so a
 * workflow can name the app by something a developer already knows.
 */
export declare function resolveAppIdByBundleId(client: AscClient, bundleId: string): Promise<string>;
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
export declare function fetchLatestBuild(client: AscClient, appId: string): Promise<LatestBuild | null>;
