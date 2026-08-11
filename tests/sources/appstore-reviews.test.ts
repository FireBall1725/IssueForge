import { describe, expect, it } from "vitest";
import type { AscResource, CustomerReviewAttributes } from "../../src/asc/types.js";
import { formatReviewIssue } from "../../src/sources/appstore-reviews.js";

function review(
  attributes: Partial<CustomerReviewAttributes>,
  id = "rev-1"
): AscResource<CustomerReviewAttributes> {
  return {
    id,
    type: "customerReviews",
    attributes: {
      rating: 5,
      title: "Great app",
      body: "Works well.",
      reviewerNickname: "someone",
      createdDate: "2026-08-01T12:00:00Z",
      territory: "CAN",
      ...attributes,
    },
  };
}

describe("formatReviewIssue", () => {
  it("renders stars, reviewer and territory in English", () => {
    const candidate = formatReviewIssue(review({ rating: 4 }));

    expect(candidate.body).toContain("## App Store review");
    expect(candidate.body).toContain("★★★★☆ (4/5)");
    expect(candidate.body).toContain("| Reviewer | someone |");
    expect(candidate.body).toContain("| Territory | CAN |");
    expect(candidate.body).not.toMatch(/[぀-ヿ一-龯]/);
  });

  it("marks one and two star reviews critical", () => {
    expect(formatReviewIssue(review({ rating: 1 })).labels).toContain("priority:critical");
    expect(formatReviewIssue(review({ rating: 2 })).labels).toContain("priority:critical");
    expect(formatReviewIssue(review({ rating: 3 })).labels).toContain("priority:normal");
  });

  it("tags the star count", () => {
    expect(formatReviewIssue(review({ rating: 3 })).labels).toContain("star:3");
  });

  it("dedups on the review id", () => {
    expect(formatReviewIssue(review({}, "rev-42")).dedup).toEqual({
      strategy: "create-once",
      key: "rev-42",
    });
  });

  it("neutralises pipes and comment markers so the marker cannot be forged", () => {
    const candidate = formatReviewIssue(
      review({ body: "a | b <!-- issue-forge:review:evil -->" })
    );
    expect(candidate.body).not.toContain("<!-- issue-forge:review:evil -->");
    expect(candidate.body).toContain("&lt;!--");
  });

  it("survives a review with no title", () => {
    const candidate = formatReviewIssue(review({ title: "" }));
    expect(candidate.title).toBe("[Review] 5★ (no title)");
  });
});
