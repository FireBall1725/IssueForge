import type { AscClient } from "../asc/client.js";
import type { AppStoreVersionAttributes, AscListResponse, AscResource } from "../asc/types.js";
import { detailsTable, isoDate } from "../format.js";
import type { IssueCandidate, Source } from "../types.js";

/**
 * States worth opening an issue for. Everything else (PREPARE_FOR_SUBMISSION,
 * WAITING_FOR_REVIEW, IN_REVIEW …) is transient noise on the way to one of these.
 */
export const RELEVANT_STATES = new Set([
  "REJECTED",
  "DEVELOPER_REJECTED",
  "METADATA_REJECTED",
  "READY_FOR_DISTRIBUTION",
  "REMOVED_FROM_SALE",
]);

export function isRelevantStatusChange(state: string): boolean {
  return RELEVANT_STATES.has(state);
}

const FRIENDLY_STATES: Record<string, string> = {
  REJECTED: "Rejected",
  DEVELOPER_REJECTED: "Rejected by developer",
  METADATA_REJECTED: "Metadata rejected",
  READY_FOR_DISTRIBUTION: "Approved",
  REMOVED_FROM_SALE: "Removed from sale",
};

export function formatSubmissionIssue(
  version: AscResource<AppStoreVersionAttributes>,
  labelsPrefix = "issue-forge"
): IssueCandidate {
  const attrs = version.attributes ?? {};
  const versionString = attrs.versionString ?? "unknown";
  const state = attrs.appStoreState ?? attrs.appVersionState ?? "UNKNOWN";

  const isRejected = state.endsWith("REJECTED");
  const isApproved = state === "READY_FOR_DISTRIBUTION";
  const displayState = FRIENDLY_STATES[state] ?? state;

  const statusLabel = isRejected
    ? "status:rejected"
    : isApproved
      ? "status:approved"
      : `status:${state.toLowerCase().replace(/_/g, "-")}`;

  const labels = [labelsPrefix, `${labelsPrefix}:submission`, statusLabel];
  labels.push(isRejected ? "priority:critical" : "priority:normal");

  const table = detailsTable([
    ["Version", versionString],
    ["State", state],
    ["Platform", attrs.platform],
    ["Created", isoDate(attrs.createdDate)],
  ]);

  const sections = ["## App Review result", "", table];

  if (isRejected) {
    sections.push(
      "",
      "Apple rejected this version. The reasons are in Resolution Center, not in the API:",
      "",
      "<https://appstoreconnect.apple.com/apps>"
    );
  }

  return {
    sourceType: "submission",
    title: `[Submission] v${versionString} ${displayState}`,
    body: sections.join("\n"),
    labels,
    dedup: { strategy: "create-once", key: `${versionString}-${state}` },
  };
}

export class AppStoreSubmissionSource implements Source {
  readonly name = "appstore-submission";

  constructor(
    private readonly client: AscClient,
    private readonly appId: string,
    private readonly labelsPrefix = "issue-forge"
  ) {}

  async fetch(): Promise<IssueCandidate[]> {
    const response = await this.client.get<AscListResponse<AppStoreVersionAttributes>>(
      `/v1/apps/${this.appId}/appStoreVersions`,
      { limit: 5 }
    );

    return response.data
      .filter((version) => {
        const state = version.attributes?.appStoreState ?? version.attributes?.appVersionState ?? "";
        return isRelevantStatusChange(state);
      })
      .map((version) => formatSubmissionIssue(version, this.labelsPrefix));
  }
}
