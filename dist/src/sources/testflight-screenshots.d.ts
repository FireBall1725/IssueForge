import type { AscClient } from "../asc/client.js";
import type { AscResource, BetaFeedbackScreenshotAttributes } from "../asc/types.js";
import type { IssueCandidate, Source } from "../types.js";
import { type FeedbackContext } from "./testflight-crashes.js";
export declare function formatTestFlightFeedbackIssue(submission: AscResource<BetaFeedbackScreenshotAttributes>, context?: FeedbackContext, labelsPrefix?: string): IssueCandidate;
export declare class TestFlightScreenshotsSource implements Source {
    private readonly client;
    private readonly appId;
    private readonly intervalHours;
    private readonly labelsPrefix;
    readonly name = "testflight-feedback";
    constructor(client: AscClient, appId: string, intervalHours: number, labelsPrefix?: string);
    fetch(): Promise<IssueCandidate[]>;
}
