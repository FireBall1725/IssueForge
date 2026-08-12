import type { BetaFeedbackAttributes } from "./asc/types.js";

/**
 * Neutralise text that would otherwise break out of the issue body: dedup markers
 * are HTML comments, and every fact we render sits in a Markdown table cell.
 */
export function sanitize(text: string | undefined | null): string {
  if (!text) return "";
  return text
    .replace(/<!--/g, "&lt;!--")
    .replace(/-->/g, "--&gt;")
    .replace(/\|/g, "\\|");
}

/** Collapse a multi-line comment onto one line for use in an issue title. */
export function titleExcerpt(text: string | undefined | null, maxLength = 72): string {
  const flat = (text ?? "").replace(/\s+/g, " ").trim();
  if (!flat) return "";
  if (flat.length <= maxLength) return flat;
  return `${flat.slice(0, maxLength - 1).trimEnd()}…`;
}

export function isoDate(value: string | undefined | null): string {
  if (!value) return "";
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? "" : parsed.toISOString().split("T")[0];
}

export type TableRow = [label: string, value: string | number | undefined | null];

/** Render a two-column Markdown table, dropping rows whose value is empty. */
export function detailsTable(rows: TableRow[]): string {
  const kept = rows.filter(([, value]) => value !== undefined && value !== null && value !== "");
  if (kept.length === 0) return "";
  return [
    "| Field | Value |",
    "|-------|-------|",
    ...kept.map(([label, value]) => `| ${label} | ${sanitize(String(value))} |`),
  ].join("\n");
}

function formatBytes(bytes: number | undefined): string {
  if (bytes === undefined) return "";
  const gib = bytes / 1024 ** 3;
  return gib >= 1 ? `${gib.toFixed(1)} GB` : `${Math.round(bytes / 1024 ** 2)} MB`;
}

/**
 * The device envelope Apple attaches to every piece of TestFlight feedback. Both
 * crash and screenshot submissions carry it, so both render it the same way.
 *
 * Anything that identifies the tester rather than the failure stays out: no name,
 * no email, no locale, no time zone. A GitHub issue is public the moment the repo
 * is, and none of it helps reproduce a bug.
 */
export function deviceRows(attrs: BetaFeedbackAttributes): TableRow[] {
  const disk =
    attrs.diskBytesAvailable !== undefined && attrs.diskBytesTotal !== undefined
      ? `${formatBytes(attrs.diskBytesAvailable)} free of ${formatBytes(attrs.diskBytesTotal)}`
      : formatBytes(attrs.diskBytesAvailable);

  return [
    ["Device", attrs.deviceModel],
    ["OS", attrs.osVersion],
    ["Platform", attrs.devicePlatform ?? attrs.appPlatform],
    ["Architecture", attrs.architecture],
    ["Connection", attrs.connectionType],
    ["Paired Apple Watch", attrs.pairedAppleWatch],
    // Apple sends this as 0-100 already, not a 0-1 fraction.
    ["Battery", attrs.batteryPercentage !== undefined ? `${Math.round(attrs.batteryPercentage)}%` : ""],
    ["Disk", disk],
    [
      "Uptime before report",
      attrs.appUptimeInMilliseconds !== undefined
        ? `${Math.round(attrs.appUptimeInMilliseconds / 1000)}s`
        : "",
    ],
  ];
}
