export interface AscCredentials {
    issuerId: string;
    keyId: string;
    privateKey: string;
}
export declare function generateAscToken(issuerId: string, keyId: string, privateKey: string): string;
export declare class AscHttpError extends Error {
    readonly status: number;
    readonly statusText: string;
    readonly path: string;
    readonly responseBody: string;
    constructor(status: number, statusText: string, path: string, responseBody: string);
}
export type QueryParams = Record<string, string | number | boolean | undefined>;
/**
 * Thin wrapper over the App Store Connect REST API. Holds one JWT and re-mints
 * it before expiry, so a run that touches several endpoints signs once, not once
 * per request.
 */
export declare class AscClient {
    private readonly creds;
    private readonly baseUrl;
    private token;
    private tokenMintedAt;
    constructor(creds: AscCredentials, baseUrl?: string);
    private authToken;
    private buildUrl;
    get<T>(path: string, params?: QueryParams): Promise<T>;
    /** Same as get(), but a 404 yields null instead of throwing. */
    getOrNull<T>(path: string, params?: QueryParams): Promise<T | null>;
}
