import type { AscClient } from "../asc/client.js";
import type {
  AscListResponse,
  AscResource,
  BetaFeedbackScreenshotAttributes,
} from "../asc/types.js";
import { detailsTable, deviceRows, isoDate, sanitize, titleExcerpt } from "../format.js";
import type { IssueCandidate, Source } from "../types.js";
import { indexIncluded, resolveContext, type FeedbackContext } from "./testflight-crashes.js";

export function formatTestFlightFeedbackIssue(
  submission: AscResource<BetaFeedbackScreenshotAttributes>,
  context: FeedbackContext = {},
  labelsPrefix = "issue-forge"
): IssueCandidate {
  const attrs = submission.attributes ?? {};
  const excerpt = titleExcerpt(attrs.comment);
  const device = attrs.deviceModel ?? "Unknown device";

  const title = excerpt
    ? `[TestFlight Feedback] ${excerpt}`
    : `[TestFlight Feedback] Screenshot from ${device}`;

  const table = detailsTable([
    ["Submitted", isoDate(attrs.createdDate)],
    ["Build", context.buildVersion],
    ["Tester", context.testerName ?? attrs.email],
    ...deviceRows(attrs),
  ]);

  const sections = ["## TestFlight tester feedback", "", table];

  if (attrs.comment) {
    sections.push("", "### What the tester said", "", sanitize(attrs.comment));
  }

  const screenshots = attrs.screenshots ?? [];
  if (screenshots.length > 0) {
    sections.push("", `### Screenshots (${screenshots.length})`, "");
    screenshots.forEach((shot, index) => {
      if (!shot.url) return;
      const dimensions = shot.width && shot.height ? ` (${shot.width}×${shot.height})` : "";
      sections.push(`${index + 1}. [Screenshot ${index + 1}](${shot.url})${dimensions}`);
    });
    const earliest = screenshots
      .map((shot) => shot.expirationDate)
      .filter((date): date is string => Boolean(date))
      .sort()[0];
    sections.push(
      "",
      `> Apple's screenshot links expire${earliest ? ` on ${isoDate(earliest)}` : " after a short window"}. ` +
        `Save anything worth keeping before then.`
    );
  }

  return {
    sourceType: "testflight-feedback",
    title,
    body: sections.join("\n"),
    labels: [labelsPrefix, `${labelsPrefix}:testflight-feedback`, "needs-triage"],
    dedup: { strategy: "create-once", key: submission.id },
  };
}

export class TestFlightScreenshotsSource implements Source {
  readonly name = "testflight-feedback";

  constructor(
    private readonly client: AscClient,
    private readonly appId: string,
    private readonly intervalHours: number,
    private readonly labelsPrefix = "issue-forge"
  ) {}

  async fetch(): Promise<IssueCandidate[]> {
    const response = await this.client.get<AscListResponse<BetaFeedbackScreenshotAttributes>>(
      `/v1/apps/${this.appId}/betaFeedbackScreenshotSubmissions`,
      { sort: "-createdDate", limit: 50, include: "build,tester" }
    );

    const included = indexIncluded(response.included);
    const cutoff = Date.now() - this.intervalHours * 60 * 60 * 1000;

    return response.data
      .filter((submission) => {
        const created = submission.attributes?.createdDate;
        return created ? new Date(created).getTime() >= cutoff : true;
      })
      .map((submission) =>
        formatTestFlightFeedbackIssue(
          submission,
          resolveContext(submission, included),
          this.labelsPrefix
        )
      );
  }
}
