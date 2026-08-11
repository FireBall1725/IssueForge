import { describe, expect, it } from "vitest";
import type { AppStoreVersionAttributes, AscResource } from "../../src/asc/types.js";
import {
  formatSubmissionIssue,
  isRelevantStatusChange,
} from "../../src/sources/appstore-submission.js";

function version(
  attributes: Partial<AppStoreVersionAttributes>
): AscResource<AppStoreVersionAttributes> {
  return {
    id: "ver-1",
    type: "appStoreVersions",
    attributes: {
      versionString: "26.8.0",
      appStoreState: "READY_FOR_DISTRIBUTION",
      platform: "IOS",
      createdDate: "2026-08-01T12:00:00Z",
      ...attributes,
    },
  };
}

describe("isRelevantStatusChange", () => {
  it("accepts terminal states", () => {
    expect(isRelevantStatusChange("REJECTED")).toBe(true);
    expect(isRelevantStatusChange("METADATA_REJECTED")).toBe(true);
    expect(isRelevantStatusChange("READY_FOR_DISTRIBUTION")).toBe(true);
  });

  it("ignores states on the way to a decision", () => {
    expect(isRelevantStatusChange("WAITING_FOR_REVIEW")).toBe(false);
    expect(isRelevantStatusChange("IN_REVIEW")).toBe(false);
    expect(isRelevantStatusChange("PREPARE_FOR_SUBMISSION")).toBe(false);
  });
});

describe("formatSubmissionIssue", () => {
  it("titles an approval in English", () => {
    const candidate = formatSubmissionIssue(version({}));
    expect(candidate.title).toBe("[Submission] v26.8.0 Approved");
    expect(candidate.labels).toContain("status:approved");
    expect(candidate.body).not.toMatch(/[぀-ヿ一-龯]/);
  });

  it("flags every rejection flavour as critical and points at Resolution Center", () => {
    for (const state of ["REJECTED", "DEVELOPER_REJECTED", "METADATA_REJECTED"]) {
      const candidate = formatSubmissionIssue(version({ appStoreState: state }));
      expect(candidate.labels).toContain("status:rejected");
      expect(candidate.labels).toContain("priority:critical");
      expect(candidate.body).toContain("Resolution Center");
    }
  });

  it("keys dedup on version plus state so a resubmission files again", () => {
    expect(formatSubmissionIssue(version({ appStoreState: "REJECTED" })).dedup).toEqual({
      strategy: "create-once",
      key: "26.8.0-REJECTED",
    });
  });

  it("falls back to appVersionState when appStoreState is absent", () => {
    const candidate = formatSubmissionIssue(
      version({ appStoreState: undefined, appVersionState: "REJECTED" })
    );
    expect(candidate.title).toBe("[Submission] v26.8.0 Rejected");
  });
});
