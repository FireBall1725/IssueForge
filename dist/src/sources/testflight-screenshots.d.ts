import type { AscClient } from "../asc/client.js";
import type { AscResource, BetaFeedbackScreenshotAttributes } from "../asc/types.js";
import type { AssetMirror } from "../github/assets.js";
import type { IssueCandidate, Source } from "../types.js";
import { type FeedbackContext } from "./testflight-crashes.js";
export interface ScreenshotContext extends FeedbackContext {
    /** Mirrored URL per screenshot, by position. Undefined where the copy failed. */
    mirrored?: Array<string | undefined>;
}
export declare function formatTestFlightFeedbackIssue(submission: AscResource<BetaFeedbackScreenshotAttributes>, context?: ScreenshotContext, labelsPrefix?: string): IssueCandidate;
export declare class TestFlightScreenshotsSource implements Source {
    private readonly client;
    private readonly appId;
    private readonly intervalHours;
    private readonly labelsPrefix;
    private readonly mirror?;
    readonly name = "testflight-feedback";
    constructor(client: AscClient, appId: string, intervalHours: number, labelsPrefix?: string, mirror?: AssetMirror | undefined);
    fetch(): Promise<IssueCandidate[]>;
}
