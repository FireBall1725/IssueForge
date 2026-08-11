import { describe, expect, it, vi } from "vitest";
import { fetchLatestBuild, resolveAppIdByBundleId } from "../../src/asc/app.js";
import type { AscClient } from "../../src/asc/client.js";

function clientReturning(responses: unknown[]): AscClient {
  const get = vi.fn();
  responses.forEach((r) => get.mockResolvedValueOnce(r));
  return { get, getOrNull: get } as unknown as AscClient;
}

describe("resolveAppIdByBundleId", () => {
  it("returns the id of the exactly matching bundle", async () => {
    const client = clientReturning([
      {
        data: [
          { id: "999", type: "apps", attributes: { bundleId: "ca.fireball1725.librarium-ios.watch" } },
          { id: "123", type: "apps", attributes: { bundleId: "ca.fireball1725.librarium-ios" } },
        ],
      },
    ]);

    await expect(resolveAppIdByBundleId(client, "ca.fireball1725.librarium-ios")).resolves.toBe("123");
  });

  it("throws, naming what the filter did return, when nothing matches", async () => {
    const client = clientReturning([
      { data: [{ id: "999", type: "apps", attributes: { bundleId: "com.other.app" } }] },
    ]);

    await expect(resolveAppIdByBundleId(client, "ca.fireball1725.librarium-ios")).rejects.toThrow(
      /com\.other\.app/
    );
  });

  it("throws on an empty result", async () => {
    const client = clientReturning([{ data: [] }]);
    await expect(resolveAppIdByBundleId(client, "ca.nope")).rejects.toThrow(/No app found/);
  });
});

describe("fetchLatestBuild", () => {
  it("returns the build with its pre-release version resolved from included", async () => {
    const client = clientReturning([
      {
        data: [
          {
            id: "b1",
            type: "builds",
            attributes: { version: "110826", uploadedDate: "2026-08-11T00:00:00Z" },
            relationships: { preReleaseVersion: { data: { id: "p1", type: "preReleaseVersions" } } },
          },
        ],
        included: [{ id: "p1", type: "preReleaseVersions", attributes: { version: "26.8.0" } }],
      },
    ]);

    await expect(fetchLatestBuild(client, "123")).resolves.toEqual({
      id: "b1",
      version: "110826",
      uploadedDate: "2026-08-11T00:00:00Z",
      preReleaseVersion: "26.8.0",
    });
  });

  it("returns null when the app has no builds", async () => {
    const client = clientReturning([{ data: [] }]);
    await expect(fetchLatestBuild(client, "123")).resolves.toBeNull();
  });

  it("sorts newest first so it never picks a stale build", async () => {
    const client = clientReturning([{ data: [] }]);
    await fetchLatestBuild(client, "123");
    expect((client.get as ReturnType<typeof vi.fn>).mock.calls[0][1]).toMatchObject({
      "filter[app]": "123",
      sort: "-uploadedDate",
      limit: 1,
    });
  });
});
