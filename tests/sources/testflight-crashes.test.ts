import { describe, expect, it } from "vitest";
import type { AscResource, BetaFeedbackCrashAttributes } from "../../src/asc/types.js";
import {
  formatTestFlightCrashIssue,
  indexIncluded,
  resolveContext,
} from "../../src/sources/testflight-crashes.js";

function submission(
  attributes: Partial<BetaFeedbackCrashAttributes> = {},
  id = "fb-1"
): AscResource<BetaFeedbackCrashAttributes> {
  return {
    id,
    type: "betaFeedbackCrashSubmissions",
    attributes: {
      createdDate: "2026-08-10T09:00:00Z",
      comment: "Crashed when I tapped Scan",
      deviceModel: "iPhone17,1",
      osVersion: "26.1",
      devicePlatform: "IOS",
      batteryPercentage: 42,
      diskBytesAvailable: 12_884_901_888,
      diskBytesTotal: 128_849_018_880,
      appUptimeInMilliseconds: 45_000,
      crashLog: { url: "https://example.com/log.crash", expirationDate: "2026-08-17T09:00:00Z" },
      ...attributes,
    },
  };
}

describe("formatTestFlightCrashIssue", () => {
  it("puts the tester comment in the title", () => {
    const candidate = formatTestFlightCrashIssue(submission());
    expect(candidate.title).toBe("[TestFlight Crash] iPhone17,1: Crashed when I tapped Scan");
  });

  it("falls back to device and OS when the tester wrote nothing", () => {
    const candidate = formatTestFlightCrashIssue(submission({ comment: undefined }));
    expect(candidate.title).toBe("[TestFlight Crash] iPhone17,1 on 26.1");
    expect(candidate.body).not.toContain("What the tester said");
  });

  it("truncates a long comment rather than filling the title with it", () => {
    const candidate = formatTestFlightCrashIssue(submission({ comment: "x".repeat(200) }));
    expect(candidate.title.length).toBeLessThan(120);
    expect(candidate.title).toContain("…");
  });

  it("renders the device envelope", () => {
    const body = formatTestFlightCrashIssue(submission()).body;
    expect(body).toContain("| Device | iPhone17,1 |");
    expect(body).toContain("| OS | 26.1 |");
    expect(body).toContain("| Battery | 42% |");
    // Apple sends 0-100; treating it as a fraction printed "2500%" in production.
    expect(body).toContain("12.0 GB free of 120.0 GB");
    expect(body).toContain("| Uptime before report | 45s |");
  });

  it("keeps tester identity out of the issue even when Apple sends it", () => {
    const withIdentity = submission();
    Object.assign(withIdentity.attributes!, {
      email: "sam@example.com",
      locale: "en-CA",
      timeZone: "America/Toronto",
    });

    const body = formatTestFlightCrashIssue(withIdentity).body;
    expect(body).not.toContain("| Tester |");
    expect(body).not.toContain("sam@example.com");
    expect(body).not.toContain("en-CA");
    expect(body).not.toContain("America/Toronto");
  });

  it("links the crash log and warns that the link rots", () => {
    const body = formatTestFlightCrashIssue(submission()).body;
    expect(body).toContain("[Download the crash log](https://example.com/log.crash)");
    expect(body).toContain("expires on 2026-08-17");
  });

  it("omits the crash log section when Apple did not attach one", () => {
    const body = formatTestFlightCrashIssue(submission({ crashLog: null })).body;
    expect(body).not.toContain("### Crash log");
  });

  it("labels crashes as critical bugs and dedups on submission id", () => {
    const candidate = formatTestFlightCrashIssue(submission({}, "fb-99"));
    expect(candidate.labels).toEqual([
      "issue-forge",
      "issue-forge:testflight-crash",
      "bug",
      "priority:critical",
    ]);
    expect(candidate.dedup).toEqual({ strategy: "create-once", key: "fb-99" });
  });

  it("honours a custom label prefix", () => {
    const candidate = formatTestFlightCrashIssue(submission(), {}, "librarium-bot");
    expect(candidate.labels).toContain("librarium-bot:testflight-crash");
  });

  it("neutralises a comment that tries to forge a dedup marker", () => {
    const candidate = formatTestFlightCrashIssue(
      submission({ comment: "<!-- issue-forge:testflight-crash:evil --> and a | pipe" })
    );
    expect(candidate.body).not.toContain("<!-- issue-forge:testflight-crash:evil -->");
  });
});

describe("resolveContext", () => {
  const included = indexIncluded([
    { id: "b1", type: "builds", attributes: { version: "110826" } },
    {
      id: "t1",
      type: "betaTesters",
      attributes: { firstName: "Sam", lastName: "Tester", email: "sam@example.com" },
    },
  ]);

  it("resolves the build version from included resources", () => {
    const context = resolveContext(
      {
        relationships: {
          build: { data: { id: "b1", type: "builds" } },
          tester: { data: { id: "t1", type: "betaTesters" } },
        },
      },
      included
    );
    expect(context).toEqual({ buildVersion: "110826" });
  });

  it("ignores the tester relationship entirely", () => {
    const context = resolveContext(
      { relationships: { tester: { data: { id: "t1", type: "betaTesters" } } } },
      included
    );
    expect(JSON.stringify(context)).not.toContain("Sam");
    expect(JSON.stringify(context)).not.toContain("sam@example.com");
  });

  it("returns empty context when relationships are missing", () => {
    expect(resolveContext({}, included)).toEqual({ buildVersion: undefined });
  });

  it("feeds the build into the rendered issue", () => {
    const body = formatTestFlightCrashIssue(submission(), { buildVersion: "110826" }).body;
    expect(body).toContain("| Build | 110826 |");
  });
});
