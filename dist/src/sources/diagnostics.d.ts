import { type LatestBuild } from "../asc/app.js";
import type { AscClient } from "../asc/client.js";
import type { AscResource, DiagnosticSignatureAttributes } from "../asc/types.js";
import type { IssueCandidate, Source } from "../types.js";
/**
 * The only values Apple accepts for filter[diagnosticType]. There is no CRASH
 * type; diagnostic signatures cover hangs, disk writes and launch times.
 * TestFlight crash reports come from betaFeedbackCrashSubmissions instead.
 */
export declare const VALID_DIAGNOSTIC_TYPES: readonly ["HANGS", "DISK_WRITES", "LAUNCHES"];
export type DiagnosticType = (typeof VALID_DIAGNOSTIC_TYPES)[number];
export declare function formatDiagnosticIssue(signature: AscResource<DiagnosticSignatureAttributes>, build: LatestBuild, labelsPrefix?: string): IssueCandidate;
export declare class DiagnosticsSource implements Source {
    private readonly client;
    private readonly appId;
    private readonly diagnosticTypes;
    private readonly labelsPrefix;
    readonly name = "diagnostics";
    constructor(client: AscClient, appId: string, diagnosticTypes: string[], labelsPrefix?: string);
    fetch(): Promise<IssueCandidate[]>;
}
