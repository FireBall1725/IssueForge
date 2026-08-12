import type { AscClient } from "../asc/client.js";
import type {
  AscListResponse,
  AscResource,
  BetaFeedbackScreenshotAttributes,
} from "../asc/types.js";
import type { AssetMirror } from "../github/assets.js";
import { detailsTable, deviceRows, isoDate, sanitize, titleExcerpt } from "../format.js";
import type { IssueCandidate, Source } from "../types.js";
import { indexIncluded, resolveContext, type FeedbackContext } from "./testflight-crashes.js";

export interface ScreenshotContext extends FeedbackContext {
  /** Mirrored URL per screenshot, by position. Undefined where the copy failed. */
  mirrored?: Array<string | undefined>;
}

export function formatTestFlightFeedbackIssue(
  submission: AscResource<BetaFeedbackScreenshotAttributes>,
  context: ScreenshotContext = {},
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
    ...deviceRows(attrs),
  ]);

  const sections = ["## TestFlight tester feedback", "", table];

  if (attrs.comment) {
    sections.push("", "### What the tester said", "", sanitize(attrs.comment));
  }

  const screenshots = attrs.screenshots ?? [];
  if (screenshots.length > 0) {
    sections.push("", `### Screenshots (${screenshots.length})`, "");

    let anyLinkedToApple = false;
    screenshots.forEach((shot, index) => {
      if (!shot.url) return;
      const dimensions = shot.width && shot.height ? ` (${shot.width}×${shot.height})` : "";
      const mirrored = context.mirrored?.[index];

      if (mirrored) {
        sections.push(`**Screenshot ${index + 1}**${dimensions}`, "", `![Screenshot ${index + 1}](${mirrored})`, "");
      } else {
        anyLinkedToApple = true;
        sections.push(`${index + 1}. [Screenshot ${index + 1}](${shot.url})${dimensions}`);
      }
    });

    if (anyLinkedToApple) {
      const earliest = screenshots
        .map((shot) => shot.expirationDate)
        .filter((date): date is string => Boolean(date))
        .sort()[0];
      sections.push(
        "",
        `> The links above point at Apple and expire${earliest ? ` on ${isoDate(earliest)}` : " after a short window"}. ` +
          `Save anything worth keeping before then.`
      );
    }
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
    private readonly labelsPrefix = "issue-forge",
    private readonly mirror?: AssetMirror
  ) {}

  async fetch(): Promise<IssueCandidate[]> {
    const response = await this.client.get<AscListResponse<BetaFeedbackScreenshotAttributes>>(
      `/v1/apps/${this.appId}/betaFeedbackScreenshotSubmissions`,
      { sort: "-createdDate", limit: 50, include: "build" }
    );

    const included = indexIncluded(response.included);
    const cutoff = Date.now() - this.intervalHours * 60 * 60 * 1000;

    const recent = response.data.filter((submission) => {
      const created = submission.attributes?.createdDate;
      return created ? new Date(created).getTime() >= cutoff : true;
    });

    const candidates: IssueCandidate[] = [];
    for (const submission of recent) {
      const context: ScreenshotContext = resolveContext(submission, included);
      const urls = (submission.attributes?.screenshots ?? []).map((shot) => shot.url);

      if (this.mirror && urls.length > 0) {
        context.mirrored = await this.mirror.mirror(`screenshots/${submission.id}`, urls);
      }

      candidates.push(formatTestFlightFeedbackIssue(submission, context, this.labelsPrefix));
    }

    return candidates;
  }
}
