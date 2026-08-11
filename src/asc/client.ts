import jwt from "jsonwebtoken";

export interface AscCredentials {
  issuerId: string;
  keyId: string;
  privateKey: string;
}

/** How long an ASC token is minted for. Apple caps this at 20 minutes. */
const TOKEN_TTL_SECONDS = 20 * 60;
/** Re-mint this many seconds before expiry so a long run never sends a dead token. */
const TOKEN_REFRESH_MARGIN_SECONDS = 60;

export function generateAscToken(issuerId: string, keyId: string, privateKey: string): string {
  return jwt.sign(
    { iss: issuerId, aud: "appstoreconnect-v1" },
    privateKey,
    {
      algorithm: "ES256",
      expiresIn: TOKEN_TTL_SECONDS,
      header: { alg: "ES256", kid: keyId, typ: "JWT" },
    }
  );
}

export class AscHttpError extends Error {
  constructor(
    readonly status: number,
    readonly statusText: string,
    readonly path: string,
    readonly responseBody: string
  ) {
    super(
      `App Store Connect API error: ${status} ${statusText} on ${path}` +
        (responseBody ? `: ${responseBody}` : "")
    );
    this.name = "AscHttpError";
  }
}

export type QueryParams = Record<string, string | number | boolean | undefined>;

/**
 * Thin wrapper over the App Store Connect REST API. Holds one JWT and re-mints
 * it before expiry, so a run that touches several endpoints signs once, not once
 * per request.
 */
export class AscClient {
  private token: string | null = null;
  private tokenMintedAt = 0;

  constructor(
    private readonly creds: AscCredentials,
    private readonly baseUrl = "https://api.appstoreconnect.apple.com"
  ) {}

  private authToken(): string {
    const ageSeconds = (Date.now() - this.tokenMintedAt) / 1000;
    if (!this.token || ageSeconds > TOKEN_TTL_SECONDS - TOKEN_REFRESH_MARGIN_SECONDS) {
      this.token = generateAscToken(this.creds.issuerId, this.creds.keyId, this.creds.privateKey);
      this.tokenMintedAt = Date.now();
    }
    return this.token;
  }

  private buildUrl(path: string, params: QueryParams = {}): string {
    const url = new URL(path, this.baseUrl);
    for (const [key, value] of Object.entries(params)) {
      if (value !== undefined) url.searchParams.set(key, String(value));
    }
    return url.toString();
  }

  async get<T>(path: string, params: QueryParams = {}): Promise<T> {
    const url = this.buildUrl(path, params);
    const response = await fetch(url, {
      headers: {
        Authorization: `Bearer ${this.authToken()}`,
        "Content-Type": "application/json",
      },
    });

    if (!response.ok) {
      const body = await response.text().catch(() => "");
      throw new AscHttpError(response.status, response.statusText, path, body);
    }

    return (await response.json()) as T;
  }

  /** Same as get(), but a 404 yields null instead of throwing. */
  async getOrNull<T>(path: string, params: QueryParams = {}): Promise<T | null> {
    try {
      return await this.get<T>(path, params);
    } catch (err) {
      if (err instanceof AscHttpError && err.status === 404) return null;
      throw err;
    }
  }
}
