import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@actions/core", () => ({
  getInput: vi.fn(),
  setSecret: vi.fn(),
  setFailed: vi.fn(),
  warning: vi.fn(),
}));

import * as core from "@actions/core";
import { parseInputs } from "../src/inputs.js";

const PEM = "-----BEGIN PRIVATE KEY-----\ntest\n-----END PRIVATE KEY-----";

const BASE: Record<string, string> = {
  "app-store-app-id": "6757945099",
  "asc-issuer-id": "issuer-123",
  "asc-key-id": "KEY123",
  "asc-private-key": PEM,
  sources: "testflight-crashes,testflight-feedback,submission",
  "github-token": "ghp_test",
  "interval-hours": "24",
  "labels-prefix": "issue-forge",
  "diagnostic-types": "HANGS",
  "dry-run": "false",
};

function withInputs(overrides: Record<string, string> = {}) {
  const merged = { ...BASE, ...overrides };
  vi.mocked(core.getInput).mockImplementation((name: string) => merged[name] ?? "");
}

describe("parseInputs", () => {
  beforeEach(() => {
    vi.mocked(core.warning).mockClear();
    withInputs();
    process.env.GITHUB_REPOSITORY = "FireBall1725/librarium-ios";
  });

  it("parses valid inputs", () => {
    const inputs = parseInputs();
    expect(inputs.appStoreAppId).toBe("6757945099");
    expect(inputs.sources).toEqual([
      "testflight-crashes",
      "testflight-feedback",
      "submission",
    ]);
    expect(inputs.intervalHours).toBe(24);
    expect(inputs.owner).toBe("FireBall1725");
    expect(inputs.repo).toBe("librarium-ios");
  });

  it("masks the credentials", () => {
    parseInputs();
    expect(core.setSecret).toHaveBeenCalledWith(PEM);
  });

  it("accepts a bundle-id instead of a numeric app id", () => {
    withInputs({ "app-store-app-id": "", "bundle-id": "ca.fireball1725.librarium-ios" });
    const inputs = parseInputs();
    expect(inputs.appStoreAppId).toBe("");
    expect(inputs.bundleId).toBe("ca.fireball1725.librarium-ios");
  });

  it("throws when neither app id nor bundle id is given", () => {
    withInputs({ "app-store-app-id": "", "bundle-id": "" });
    expect(() => parseInputs()).toThrow(/either app-store-app-id or bundle-id/);
  });

  it("throws for a non-numeric app-store-app-id", () => {
    withInputs({ "app-store-app-id": "abc" });
    expect(() => parseInputs()).toThrow(/must be numeric/);
  });

  it("throws for a malformed bundle-id", () => {
    withInputs({ "app-store-app-id": "", "bundle-id": "not a bundle id" });
    expect(() => parseInputs()).toThrow(/Invalid bundle-id/);
  });

  it("throws when the private key is not PEM", () => {
    withInputs({ "asc-private-key": "just a string" });
    expect(() => parseInputs()).toThrow(/valid PEM private key/);
  });

  it("drops unknown source names with a warning", () => {
    withInputs({ sources: "reviews,crashes,submission" });
    const inputs = parseInputs();
    expect(inputs.sources).toEqual(["reviews", "submission"]);
    expect(core.warning).toHaveBeenCalledWith(expect.stringContaining("crashes"));
  });

  it("falls back to the default interval for an unparseable value", () => {
    withInputs({ "interval-hours": "abc" });
    expect(parseInputs().intervalHours).toBe(24);
  });

  it("clamps a zero interval to one hour", () => {
    withInputs({ "interval-hours": "0" });
    expect(parseInputs().intervalHours).toBe(1);
  });

  it("falls back to the default labels-prefix for invalid characters", () => {
    withInputs({ "labels-prefix": "bad/prefix<>" });
    expect(parseInputs().labelsPrefix).toBe("issue-forge");
  });

  it("keeps a valid custom labels-prefix", () => {
    withInputs({ "labels-prefix": "librarium-bot" });
    expect(parseInputs().labelsPrefix).toBe("librarium-bot");
  });

  it("uppercases diagnostic types and rejects CRASH", () => {
    withInputs({ "diagnostic-types": "hangs,crash,launches" });
    const inputs = parseInputs();
    expect(inputs.diagnosticTypes).toEqual(["HANGS", "LAUNCHES"]);
    expect(core.warning).toHaveBeenCalledWith(expect.stringContaining("CRASH"));
  });

  it("defaults dry-run to off", () => {
    expect(parseInputs().dryRun).toBe(false);
  });

  it("treats only the literal string true as dry-run", () => {
    withInputs({ "dry-run": "TRUE" });
    expect(parseInputs().dryRun).toBe(true);
    withInputs({ "dry-run": "yes" });
    expect(parseInputs().dryRun).toBe(false);
  });

  it("keeps asset mirroring off unless it is asked for", () => {
    const inputs = parseInputs();
    expect(inputs.mirrorAssets).toBe(false);
    expect(inputs.assetsBranch).toBe("issue-forge-assets");
  });

  it("takes a custom assets branch and rejects a nonsense one", () => {
    withInputs({ "mirror-assets": "true", "assets-branch": "feedback/assets" });
    expect(parseInputs().assetsBranch).toBe("feedback/assets");

    withInputs({ "assets-branch": "-- not a branch" });
    expect(parseInputs().assetsBranch).toBe("issue-forge-assets");
    expect(core.warning).toHaveBeenCalledWith(expect.stringContaining("assets-branch"));
  });

  it("throws when GITHUB_REPOSITORY is missing", () => {
    delete process.env.GITHUB_REPOSITORY;
    expect(() => parseInputs()).toThrow(/GITHUB_REPOSITORY/);
  });
});
