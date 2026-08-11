import { generateKeyPairSync } from "crypto";
import jwt from "jsonwebtoken";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AscClient, AscHttpError, generateAscToken } from "../../src/asc/client.js";

const { privateKey: testKey } = generateKeyPairSync("ec", {
  namedCurve: "prime256v1",
  privateKeyEncoding: { type: "sec1", format: "pem" },
  publicKeyEncoding: { type: "spki", format: "pem" },
});

function client() {
  return new AscClient({ issuerId: "issuer-123", keyId: "key-456", privateKey: testKey });
}

function mockFetch(response: Partial<Response> & { json?: () => Promise<unknown> }) {
  const fn = vi.fn().mockResolvedValue({
    ok: true,
    status: 200,
    statusText: "OK",
    json: async () => ({}),
    text: async () => "",
    ...response,
  });
  vi.stubGlobal("fetch", fn);
  return fn;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("generateAscToken", () => {
  it("signs an ES256 JWT with the ASC claims", () => {
    const decoded = jwt.decode(generateAscToken("issuer-123", "key-456", testKey), {
      complete: true,
    });
    expect(decoded?.header.alg).toBe("ES256");
    expect(decoded?.header.kid).toBe("key-456");
    expect(decoded?.header.typ).toBe("JWT");
    expect((decoded?.payload as { iss: string }).iss).toBe("issuer-123");
    expect((decoded?.payload as { aud: string }).aud).toBe("appstoreconnect-v1");
  });

  it("expires after 20 minutes, Apple's ceiling", () => {
    const decoded = jwt.decode(generateAscToken("issuer-123", "key-456", testKey), {
      complete: true,
    });
    const payload = decoded?.payload as { exp: number; iat: number };
    expect(payload.exp - payload.iat).toBe(20 * 60);
  });
});

describe("AscClient.get", () => {
  it("builds an absolute URL with query params and a bearer token", async () => {
    const fetchMock = mockFetch({ json: async () => ({ data: [] }) });
    await client().get("/v1/apps/123/customerReviews", { limit: 50, sort: "-createdDate" });

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(
      "https://api.appstoreconnect.apple.com/v1/apps/123/customerReviews?limit=50&sort=-createdDate"
    );
    expect(init.headers.Authorization).toMatch(/^Bearer ey/);
  });

  it("drops undefined params instead of sending the string 'undefined'", async () => {
    const fetchMock = mockFetch({ json: async () => ({}) });
    await client().get("/v1/apps", { limit: 1, include: undefined });
    expect(fetchMock.mock.calls[0][0]).toBe("https://api.appstoreconnect.apple.com/v1/apps?limit=1");
  });

  it("reuses one token across calls rather than signing per request", async () => {
    const fetchMock = mockFetch({ json: async () => ({}) });
    const c = client();
    await c.get("/v1/apps");
    await c.get("/v1/builds");
    const [first, second] = fetchMock.mock.calls.map((call) => call[1].headers.Authorization);
    expect(first).toBe(second);
  });

  it("throws an AscHttpError carrying status and body", async () => {
    mockFetch({
      ok: false,
      status: 403,
      statusText: "Forbidden",
      text: async () => '{"errors":[{"code":"FORBIDDEN_ERROR"}]}',
    });

    await expect(client().get("/v1/apps/123/customerReviews")).rejects.toThrow(AscHttpError);
    await expect(client().get("/v1/apps/123/customerReviews")).rejects.toThrow(/403 Forbidden/);
    await expect(client().get("/v1/apps/123/customerReviews")).rejects.toThrow(/FORBIDDEN_ERROR/);
  });
});

describe("AscClient.getOrNull", () => {
  it("returns null on 404", async () => {
    mockFetch({ ok: false, status: 404, statusText: "Not Found", text: async () => "" });
    await expect(client().getOrNull("/v1/builds/x/diagnosticSignatures")).resolves.toBeNull();
  });

  it("still throws on anything that is not a 404", async () => {
    mockFetch({ ok: false, status: 401, statusText: "Unauthorized", text: async () => "" });
    await expect(client().getOrNull("/v1/apps")).rejects.toThrow(AscHttpError);
  });
});
