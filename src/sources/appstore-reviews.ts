import type { AscClient } from "../asc/client.js";
import type { AscListResponse, AscResource, CustomerReviewAttributes } from "../asc/types.js";
import { detailsTable, isoDate, sanitize, titleExcerpt } from "../format.js";
import type { IssueCandidate, Source } from "../types.js";

export function formatReviewIssue(
  review: AscResource<CustomerReviewAttributes>,
  labelsPrefix = "issue-forge"
): IssueCandidate {
  const attrs = review.attributes ?? {};
  const rating = attrs.rating ?? 0;
  const title = sanitize(attrs.title);
  const body = sanitize(attrs.body);

  const labels = [labelsPrefix, `${labelsPrefix}:review`, `star:${rating}`];
  labels.push(rating <= 2 ? "priority:critical" : "priority:normal");

  const stars = "★".repeat(rating) + "☆".repeat(Math.max(0, 5 - rating));

  const table = detailsTable([
    ["Rating", `${stars} (${rating}/5)`],
    ["Reviewer", attrs.reviewerNickname],
    ["Territory", attrs.territory],
    ["Posted", isoDate(attrs.createdDate)],
  ]);

  const sections = ["## App Store review", "", table];
  if (title) sections.push("", `### ${title}`);
  if (body) sections.push("", body);

  return {
    sourceType: "review",
    title: `[Review] ${rating}★ ${titleExcerpt(attrs.title) || "(no title)"}`,
    body: sections.join("\n"),
    labels,
    dedup: { strategy: "create-once", key: review.id },
  };
}

export class AppStoreReviewsSource implements Source {
  readonly name = "appstore-reviews";

  constructor(
    private readonly client: AscClient,
    private readonly appId: string,
    private readonly intervalHours: number,
    private readonly labelsPrefix = "issue-forge"
  ) {}

  async fetch(): Promise<IssueCandidate[]> {
    const response = await this.client.get<AscListResponse<CustomerReviewAttributes>>(
      `/v1/apps/${this.appId}/customerReviews`,
      { sort: "-createdDate", limit: 50 }
    );

    const cutoff = Date.now() - this.intervalHours * 60 * 60 * 1000;

    return response.data
      .filter((review) => {
        const created = review.attributes?.createdDate;
        return created ? new Date(created).getTime() >= cutoff : true;
      })
      .map((review) => formatReviewIssue(review, this.labelsPrefix));
  }
}
