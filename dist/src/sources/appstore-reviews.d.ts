import type { AscClient } from "../asc/client.js";
import type { AscResource, CustomerReviewAttributes } from "../asc/types.js";
import type { IssueCandidate, Source } from "../types.js";
export declare function formatReviewIssue(review: AscResource<CustomerReviewAttributes>, labelsPrefix?: string): IssueCandidate;
export declare class AppStoreReviewsSource implements Source {
    private readonly client;
    private readonly appId;
    private readonly intervalHours;
    private readonly labelsPrefix;
    readonly name = "appstore-reviews";
    constructor(client: AscClient, appId: string, intervalHours: number, labelsPrefix?: string);
    fetch(): Promise<IssueCandidate[]>;
}
