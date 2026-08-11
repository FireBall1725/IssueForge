import * as core from "@actions/core";
import { fetchLatestBuild, type LatestBuild } from "../asc/app.js";
import type { AscClient } from "../asc/client.js";
import type { AscListResponse, AscResource, DiagnosticSignatureAttributes } from "../asc/types.js";
import { detailsTable, sanitize } from "../format.js";
import type { IssueCandidate, Source } from "../types.js";

/**
 * The only values Apple accepts for filter[diagnosticType]. There is no CRASH
 * type; diagnostic signatures cover hangs, disk writes and launch times.
 * TestFlight crash reports come from betaFeedbackCrashSubmissions instead.
 */
export const VALID_DIAGNOSTIC_TYPES = ["HANGS", "DISK_WRITES", "LAUNCHES"] as const;
export type DiagnosticType = (typeof VALID_DIAGNOSTIC_TYPES)[number];

const TYPE_LABELS: Record<string, string> = {
  HANGS: "Hang",
  DISK_WRITES: "Disk writes",
  LAUNCHES: "Launch time",
};

export function formatDiagnosticIssue(
  signature: AscResource<DiagnosticSignatureAttributes>,
  build: LatestBuild,
  labelsPrefix = "issue-forge"
): IssueCandidate {
  const attrs = signature.attributes ?? {};
  const diagnosticType = attrs.diagnosticType ?? "UNKNOWN";
  const friendlyType = TYPE_LABELS[diagnosticType] ?? diagnosticType;
  const weight = attrs.weight ?? 0;

  const labels = [
    labelsPrefix,
    `${labelsPrefix}:diagnostic`,
    `diagnostic:${diagnosticType.toLowerCase().replace(/_/g, "-")}`,
  ];
  // Apple returns weight as a share of the diagnostic total for the build, so a
  // signature over half the budget is the one worth waking up for.
  labels.push(weight >= 50 ? "priority:critical" : "priority:normal");

  const table = detailsTable([
    ["Type", friendlyType],
    ["Build", build.preReleaseVersion ? `${build.preReleaseVersion} (${build.version})` : build.version],
    ["Share of this diagnostic", `${weight.toFixed(1)}%`],
    ["Signature ID", signature.id],
  ]);

  const sections = [`## ${friendlyType} diagnostic signature`, "", table];

  if (attrs.signature) {
    sections.push("", "### Signature", "", "```", attrs.signature, "```");
  }

  if (attrs.insight?.text) {
    sections.push("", "### Apple's insight", "", sanitize(attrs.insight.text));
  }

  const shortSignature = (attrs.signature ?? signature.id).split("\n")[0].slice(0, 80);

  return {
    sourceType: "diagnostic",
    title: `[${friendlyType}] ${shortSignature}`,
    body: sections.join("\n"),
    labels,
    dedup: { strategy: "merge", key: signature.id },
  };
}

export class DiagnosticsSource implements Source {
  readonly name = "diagnostics";

  constructor(
    private readonly client: AscClient,
    private readonly appId: string,
    private readonly diagnosticTypes: string[],
    private readonly labelsPrefix = "issue-forge"
  ) {}

  async fetch(): Promise<IssueCandidate[]> {
    const build = await fetchLatestBuild(this.client, this.appId);
    if (!build) {
      core.warning(`No builds found for app ${this.appId}, skipping diagnostics.`);
      return [];
    }

    const candidates: IssueCandidate[] = [];

    for (const diagnosticType of this.diagnosticTypes) {
      // Signatures only exist once enough devices have reported; an empty or 404
      // response for one type must not sink the others.
      const response = await this.client.getOrNull<AscListResponse<DiagnosticSignatureAttributes>>(
        `/v1/builds/${build.id}/diagnosticSignatures`,
        { "filter[diagnosticType]": diagnosticType, limit: 50 }
      );

      if (!response) {
        core.info(`No ${diagnosticType} signatures available for build ${build.version}.`);
        continue;
      }

      for (const signature of response.data) {
        candidates.push(formatDiagnosticIssue(signature, build, this.labelsPrefix));
      }
    }

    return candidates;
  }
}
