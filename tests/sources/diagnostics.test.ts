import { describe, expect, it } from "vitest";
import type { AscResource, DiagnosticSignatureAttributes } from "../../src/asc/types.js";
import {
  VALID_DIAGNOSTIC_TYPES,
  formatDiagnosticIssue,
} from "../../src/sources/diagnostics.js";
import type { LatestBuild } from "../../src/asc/app.js";

const build: LatestBuild = {
  id: "b1",
  version: "110826",
  uploadedDate: "2026-08-11T00:00:00Z",
  preReleaseVersion: "26.8.0",
};

function signature(
  attributes: Partial<DiagnosticSignatureAttributes> = {},
  id = "sig-1"
): AscResource<DiagnosticSignatureAttributes> {
  return {
    id,
    type: "diagnosticSignatures",
    attributes: {
      diagnosticType: "HANGS",
      signature: "LibrariumApp.ScanView.body",
      weight: 62.5,
      ...attributes,
    },
  };
}

describe("VALID_DIAGNOSTIC_TYPES", () => {
  it("matches what Apple accepts — and CRASH is not one of them", () => {
    expect([...VALID_DIAGNOSTIC_TYPES]).toEqual(["HANGS", "DISK_WRITES", "LAUNCHES"]);
    expect(VALID_DIAGNOSTIC_TYPES as readonly string[]).not.toContain("CRASH");
  });
});

describe("formatDiagnosticIssue", () => {
  it("gives the diagnostic type a readable name", () => {
    expect(formatDiagnosticIssue(signature(), build).title).toBe(
      "[Hang] LibrariumApp.ScanView.body"
    );
    expect(
      formatDiagnosticIssue(signature({ diagnosticType: "DISK_WRITES" }), build).title
    ).toContain("[Disk writes]");
  });

  it("shows the build as pre-release version plus build number", () => {
    expect(formatDiagnosticIssue(signature(), build).body).toContain("| Build | 26.8.0 (110826) |");
  });

  it("escalates a signature that dominates the build's budget", () => {
    expect(formatDiagnosticIssue(signature({ weight: 62.5 }), build).labels).toContain(
      "priority:critical"
    );
    expect(formatDiagnosticIssue(signature({ weight: 4 }), build).labels).toContain(
      "priority:normal"
    );
  });

  it("tags the diagnostic type as a kebab-case label", () => {
    expect(
      formatDiagnosticIssue(signature({ diagnosticType: "DISK_WRITES" }), build).labels
    ).toContain("diagnostic:disk-writes");
  });

  it("merges repeat sightings rather than filing a new issue each run", () => {
    expect(formatDiagnosticIssue(signature({}, "sig-9"), build).dedup).toEqual({
      strategy: "merge",
      key: "sig-9",
    });
  });

  it("includes Apple's insight text when present", () => {
    const body = formatDiagnosticIssue(
      signature({ insight: { text: "Regressed against 26.7.0", direction: "WORSE" } }),
      build
    ).body;
    expect(body).toContain("### Apple's insight");
    expect(body).toContain("Regressed against 26.7.0");
  });

  it("survives a signature with no text", () => {
    const candidate = formatDiagnosticIssue(signature({ signature: undefined }, "sig-3"), build);
    expect(candidate.title).toBe("[Hang] sig-3");
  });
});
