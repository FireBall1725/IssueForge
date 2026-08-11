import type { AscClient } from "../asc/client.js";
import type {
  AscListResponse,
  AscResource,
  BetaFeedbackCrashAttributes,
  BetaTesterAttributes,
} from "../asc/types.js";
import { detailsTable, deviceRows, isoDate, sanitize, titleExcerpt } from "../format.js";
import type { IssueCandidate, Source } from "../types.js";

export interface FeedbackContext {
  buildVersion?: string;
  testerName?: string;
}

export function formatTestFlightCrashIssue(
  submission: AscResource<BetaFeedbackCrashAttributes>,
  context: FeedbackContext = {},
  labelsPrefix = "issue-forge"
): IssueCandidate {
  const attrs = submission.attributes ?? {};
  const excerpt = titleExcerpt(attrs.comment);
  const device = attrs.deviceModel ?? "Unknown device";

  const title = excerpt
    ? `[TestFlight Crash] ${device}: ${excerpt}`
    : `[TestFlight Crash] ${device} on ${attrs.osVersion ?? "unknown OS"}`;

  const table = detailsTable([
    ["Submitted", isoDate(attrs.createdDate)],
    ["Build", context.buildVersion],
    ["Tester", context.testerName ?? attrs.email],
    ...deviceRows(attrs),
  ]);

  const sections = [`## TestFlight crash report`, "", table];

  if (attrs.comment) {
    sections.push("", "### What the tester said", "", sanitize(attrs.comment));
  }

  if (attrs.crashLog?.url) {
    sections.push(
      "",
      "### Crash log",
      "",
      `[Download the crash log](${attrs.crashLog.url})`,
      "",
      `> Apple's download link expires${
        attrs.crashLog.expirationDate ? ` on ${isoDate(attrs.crashLog.expirationDate)}` : " after a short window"
      }. Grab it from App Store Connect if the link is dead.`
    );
  }

  return {
    sourceType: "testflight-crash",
    title,
    body: sections.join("\n"),
    labels: [labelsPrefix, `${labelsPrefix}:testflight-crash`, "bug", "priority:critical"],
    dedup: { strategy: "create-once", key: submission.id },
  };
}

/** Build a lookup of included resources so relationship ids resolve to names. */
export function indexIncluded(included: AscResource[] = []): Map<string, AscResource> {
  return new Map(included.map((resource) => [`${resource.type}:${resource.id}`, resource]));
}

export function resolveContext(
  submission: Pick<AscResource, "relationships">,
  included: Map<string, AscResource>
): FeedbackContext {
  const buildId = submission.relationships?.build?.data?.id;
  const testerId = submission.relationships?.tester?.data?.id;

  const build = buildId ? included.get(`builds:${buildId}`) : undefined;
  const tester = testerId ? included.get(`betaTesters:${testerId}`) : undefined;
  const testerAttrs = tester?.attributes as BetaTesterAttributes | undefined;

  const name = [testerAttrs?.firstName, testerAttrs?.lastName].filter(Boolean).join(" ").trim();

  return {
    buildVersion: build?.attributes?.version as string | undefined,
    testerName: name || testerAttrs?.email,
  };
}

export class TestFlightCrashesSource implements Source {
  readonly name = "testflight-crashes";

  constructor(
    private readonly client: AscClient,
    private readonly appId: string,
    private readonly intervalHours: number,
    private readonly labelsPrefix = "issue-forge"
  ) {}

  async fetch(): Promise<IssueCandidate[]> {
    const response = await this.client.get<AscListResponse<BetaFeedbackCrashAttributes>>(
      `/v1/apps/${this.appId}/betaFeedbackCrashSubmissions`,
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
        formatTestFlightCrashIssue(submission, resolveContext(submission, included), this.labelsPrefix)
      );
  }
}
