import type { BetaFeedbackAttributes } from "./asc/types.js";
/**
 * Neutralise text that would otherwise break out of the issue body: dedup markers
 * are HTML comments, and every fact we render sits in a Markdown table cell.
 */
export declare function sanitize(text: string | undefined | null): string;
/** Collapse a multi-line comment onto one line for use in an issue title. */
export declare function titleExcerpt(text: string | undefined | null, maxLength?: number): string;
export declare function isoDate(value: string | undefined | null): string;
export type TableRow = [label: string, value: string | number | undefined | null];
/** Render a two-column Markdown table, dropping rows whose value is empty. */
export declare function detailsTable(rows: TableRow[]): string;
/**
 * The device envelope Apple attaches to every piece of TestFlight feedback. Both
 * crash and screenshot submissions carry it, so both render it the same way.
 *
 * Anything that identifies the tester rather than the failure stays out: no name,
 * no email, no locale, no time zone. A GitHub issue is public the moment the repo
 * is, and none of it helps reproduce a bug.
 */
export declare function deviceRows(attrs: BetaFeedbackAttributes): TableRow[];
