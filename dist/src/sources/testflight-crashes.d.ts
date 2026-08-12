import type { AscClient } from "../asc/client.js";
import type { AscResource, BetaFeedbackCrashAttributes } from "../asc/types.js";
import type { IssueCandidate, Source } from "../types.js";
export interface FeedbackContext {
    buildVersion?: string;
}
export declare function formatTestFlightCrashIssue(submission: AscResource<BetaFeedbackCrashAttributes>, context?: FeedbackContext, labelsPrefix?: string): IssueCandidate;
/** Build a lookup of included resources so relationship ids resolve to names. */
export declare function indexIncluded(included?: AscResource[]): Map<string, AscResource>;
/**
 * Only the build comes out of the included resources. The tester relationship is
 * deliberately not read or requested: their name and email are of no use to
 * anyone triaging the issue.
 */
export declare function resolveContext(submission: Pick<AscResource, "relationships">, included: Map<string, AscResource>): FeedbackContext;
export declare class TestFlightCrashesSource implements Source {
    private readonly client;
    private readonly appId;
    private readonly intervalHours;
    private readonly labelsPrefix;
    readonly name = "testflight-crashes";
    constructor(client: AscClient, appId: string, intervalHours: number, labelsPrefix?: string);
    fetch(): Promise<IssueCandidate[]>;
}
