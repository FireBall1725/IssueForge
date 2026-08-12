/** Minimal JSON:API shapes for the slices of App Store Connect we read. */
export interface AscResource<A = Record<string, unknown>> {
    id: string;
    type: string;
    attributes?: A;
    relationships?: Record<string, {
        data?: {
            id: string;
            type: string;
        } | null;
    }>;
}
export interface AscListResponse<A = Record<string, unknown>> {
    data: AscResource<A>[];
    included?: AscResource[];
}
export interface AppAttributes {
    name?: string;
    bundleId?: string;
    sku?: string;
}
export interface BuildAttributes {
    version?: string;
    uploadedDate?: string;
    expired?: boolean;
    processingState?: string;
}
export interface PreReleaseVersionAttributes {
    version?: string;
    platform?: string;
}
/**
 * Attributes shared by betaFeedbackCrashSubmissions and
 * betaFeedbackScreenshotSubmissions. Apple returns the same device envelope for
 * both; only crashLog / screenshots differ.
 *
 * Apple also sends `email`, `locale` and `timeZone` on this payload. They are
 * left out of the type on purpose so nothing can render them into an issue: a
 * bug report needs the device, not the person holding it.
 */
export interface BetaFeedbackAttributes {
    createdDate?: string;
    comment?: string;
    deviceModel?: string;
    osVersion?: string;
    architecture?: string;
    connectionType?: string;
    pairedAppleWatch?: string;
    appUptimeInMilliseconds?: number;
    diskBytesAvailable?: number;
    diskBytesTotal?: number;
    batteryPercentage?: number;
    screenWidthInPoints?: number;
    screenHeightInPoints?: number;
    appPlatform?: string;
    devicePlatform?: string;
    deviceFamily?: string;
    buildBundleId?: string;
}
export interface BetaFeedbackCrashAttributes extends BetaFeedbackAttributes {
    crashLog?: {
        url?: string;
        expirationDate?: string;
    } | null;
}
export interface BetaFeedbackScreenshotAttributes extends BetaFeedbackAttributes {
    screenshots?: Array<{
        url?: string;
        expirationDate?: string;
        width?: number;
        height?: number;
    }>;
}
export interface DiagnosticSignatureAttributes {
    diagnosticType?: string;
    signature?: string;
    weight?: number;
    insight?: {
        direction?: string;
        referenceVersion?: string;
        text?: string;
    } | null;
}
export interface CustomerReviewAttributes {
    rating?: number;
    title?: string;
    body?: string;
    reviewerNickname?: string;
    createdDate?: string;
    territory?: string;
}
export interface AppStoreVersionAttributes {
    versionString?: string;
    appStoreState?: string;
    appVersionState?: string;
    platform?: string;
    createdDate?: string;
}
