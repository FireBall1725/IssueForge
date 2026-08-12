import { describe, expect, it } from "vitest";
import type { AscResource, BetaFeedbackScreenshotAttributes } from "../../src/asc/types.js";
import { formatTestFlightFeedbackIssue } from "../../src/sources/testflight-screenshots.js";

function submission(
  attributes: Partial<BetaFeedbackScreenshotAttributes> = {},
  id = "sfb-1"
): AscResource<BetaFeedbackScreenshotAttributes> {
  return {
    id,
    type: "betaFeedbackScreenshotSubmissions",
    attributes: {
      createdDate: "2026-08-10T09:00:00Z",
      comment: "The book cover is stretched on iPad",
      deviceModel: "iPad14,3",
      osVersion: "26.1",
      screenshots: [
        {
          url: "https://example.com/1.png",
          width: 1668,
          height: 2388,
          expirationDate: "2026-08-17T09:00:00Z",
        },
        { url: "https://example.com/2.png", width: 1668, height: 2388 },
      ],
      ...attributes,
    },
  };
}

describe("formatTestFlightFeedbackIssue", () => {
  it("titles with the tester comment", () => {
    const candidate = formatTestFlightFeedbackIssue(submission());
    expect(candidate.title).toBe("[TestFlight Feedback] The book cover is stretched on iPad");
  });

  it("falls back to the device when no comment was written", () => {
    const candidate = formatTestFlightFeedbackIssue(submission({ comment: "" }));
    expect(candidate.title).toBe("[TestFlight Feedback] Screenshot from iPad14,3");
  });

  it("lists every screenshot with its dimensions", () => {
    const body = formatTestFlightFeedbackIssue(submission()).body;
    expect(body).toContain("### Screenshots (2)");
    expect(body).toContain("[Screenshot 1](https://example.com/1.png) (1668×2388)");
    expect(body).toContain("[Screenshot 2](https://example.com/2.png)");
  });

  it("warns using the earliest expiry across screenshots", () => {
    const body = formatTestFlightFeedbackIssue(submission()).body;
    expect(body).toContain("expire on 2026-08-17");
  });

  it("embeds mirrored screenshots instead of linking Apple", () => {
    const body = formatTestFlightFeedbackIssue(submission(), {
      mirrored: [
        "https://raw.githubusercontent.com/o/r/issue-forge-assets/screenshots/sfb-1/1.png",
        "https://raw.githubusercontent.com/o/r/issue-forge-assets/screenshots/sfb-1/2.png",
      ],
    }).body;

    expect(body).toContain(
      "![Screenshot 1](https://raw.githubusercontent.com/o/r/issue-forge-assets/screenshots/sfb-1/1.png)"
    );
    expect(body).not.toContain("https://example.com/1.png");
    expect(body).not.toContain("expire on");
  });

  it("falls back to the Apple link for a screenshot that failed to mirror", () => {
    const body = formatTestFlightFeedbackIssue(submission(), {
      mirrored: ["https://raw.githubusercontent.com/o/r/issue-forge-assets/screenshots/sfb-1/1.png"],
    }).body;

    expect(body).toContain("![Screenshot 1](https://raw.githubusercontent.com/o/r/");
    expect(body).toContain("[Screenshot 2](https://example.com/2.png)");
    expect(body).toContain("expire on 2026-08-17");
  });

  it("omits the screenshot section when there are none", () => {
    const body = formatTestFlightFeedbackIssue(submission({ screenshots: [] })).body;
    expect(body).not.toContain("### Screenshots");
  });

  it("labels for triage rather than as a confirmed bug", () => {
    const candidate = formatTestFlightFeedbackIssue(submission({}, "sfb-7"));
    expect(candidate.labels).toEqual([
      "issue-forge",
      "issue-forge:testflight-feedback",
      "needs-triage",
    ]);
    expect(candidate.dedup).toEqual({ strategy: "create-once", key: "sfb-7" });
  });

  it("includes the build when resolved", () => {
    const body = formatTestFlightFeedbackIssue(submission(), { buildVersion: "110826" }).body;
    expect(body).toContain("| Build | 110826 |");
  });

  it("keeps tester identity out of the issue even when Apple sends it", () => {
    const withIdentity = submission();
    Object.assign(withIdentity.attributes!, {
      email: "sam@example.com",
      locale: "en-US",
      timeZone: "America/Chicago",
    });

    const body = formatTestFlightFeedbackIssue(withIdentity).body;
    expect(body).not.toContain("| Tester |");
    expect(body).not.toContain("sam@example.com");
    expect(body).not.toContain("en-US");
    expect(body).not.toContain("America/Chicago");
  });
});
