import type { AscClient } from "../asc/client.js";
import type { AppStoreVersionAttributes, AscResource } from "../asc/types.js";
import type { IssueCandidate, Source } from "../types.js";
/**
 * States worth opening an issue for. Everything else (PREPARE_FOR_SUBMISSION,
 * WAITING_FOR_REVIEW, IN_REVIEW …) is transient noise on the way to one of these.
 */
export declare const RELEVANT_STATES: Set<string>;
export declare function isRelevantStatusChange(state: string): boolean;
export declare function formatSubmissionIssue(version: AscResource<AppStoreVersionAttributes>, labelsPrefix?: string): IssueCandidate;
export declare class AppStoreSubmissionSource implements Source {
    private readonly client;
    private readonly appId;
    private readonly labelsPrefix;
    readonly name = "appstore-submission";
    constructor(client: AscClient, appId: string, labelsPrefix?: string);
    fetch(): Promise<IssueCandidate[]>;
}
