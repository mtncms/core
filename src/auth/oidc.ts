import { createHash, randomBytes } from "node:crypto";

import {
    createLocalJWKSet,
    errors,
    jwtVerify,
    type JSONWebKeySet,
    type JWTVerifyGetKey,
} from "jose";

import type { IdTokenClaims, SignInProvider } from "./types.ts";

/** The parts of a provider's discovery document MtnCMS uses. */
interface Discovery {
    issuer: string;
    authorization_endpoint: string;
    token_endpoint: string;
    jwks_uri: string;
}

/** What a token request gives back: the user, and how to ask again. */
export interface Tokens {
    claims: IdTokenClaims;
    refreshToken?: string;
}

/**
 * The provider refused: the code or refresh token, or this site's client
 * credentials, are no longer good.
 */
export class SignInRefused extends Error {}

const DISCOVERY_TTL_MS = 60 * 60 * 1000;
/** How far apart the provider's clock and ours can be. */
const CLOCK_TOLERANCE_SECONDS = 30;
const TIMEOUT_MS = 10_000;

const discoveries = new Map<
    string,
    { discovery: Discovery; keys: JWTVerifyGetKey; at: number }
>();

async function discover(issuer: string) {
    const cached = discoveries.get(issuer);
    if (cached && Date.now() - cached.at < DISCOVERY_TTL_MS) return cached;

    const response = await fetch(
        `${issuer.replace(/\/$/, "")}/.well-known/openid-configuration`,
        { signal: AbortSignal.timeout(TIMEOUT_MS) }
    );
    if (!response.ok) {
        throw new Error(
            `${issuer}'s OpenID configuration: HTTP ${response.status}`
        );
    }
    const discovery = (await response.json()) as Discovery;
    if (discovery.issuer !== issuer) {
        throw new Error(
            `${issuer}'s OpenID configuration names another issuer, ${discovery.issuer}`
        );
    }
    const keysResponse = await fetch(discovery.jwks_uri, {
        signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!keysResponse.ok) {
        throw new Error(
            `${issuer}'s signing keys: HTTP ${keysResponse.status}`
        );
    }
    const entry = {
        discovery,
        keys: createLocalJWKSet((await keysResponse.json()) as JSONWebKeySet),
        at: Date.now(),
    };
    discoveries.set(issuer, entry);
    return entry;
}

const base64url = (bytes: Buffer) => bytes.toString("base64url");

/** A fresh sign-in's secrets: kept in a cookie until the provider sends the user back. */
export function startFlow() {
    const verifier = base64url(randomBytes(32));
    return {
        state: base64url(randomBytes(16)),
        nonce: base64url(randomBytes(16)),
        verifier,
        challenge: base64url(createHash("sha256").update(verifier).digest()),
    };
}

/** Where to send the user to sign in. */
export async function authorizationUrl(
    provider: SignInProvider,
    issuer: string,
    {
        redirectUri,
        state,
        nonce,
        challenge,
    }: { redirectUri: string; state: string; nonce: string; challenge: string }
): Promise<string> {
    const { discovery } = await discover(issuer);
    const url = new URL(discovery.authorization_endpoint);
    url.search = new URLSearchParams({
        response_type: "code",
        client_id: provider.clientId,
        redirect_uri: redirectUri,
        scope: "openid email profile",
        state,
        nonce,
        code_challenge: challenge,
        code_challenge_method: "S256",
    }).toString();
    return url.toString();
}

/** Trades the code the provider sent the user back with for their ID token. */
export function exchangeCode(
    provider: SignInProvider,
    issuer: string,
    {
        code,
        redirectUri,
        verifier,
        nonce,
    }: { code: string; redirectUri: string; verifier: string; nonce: string }
): Promise<Tokens> {
    return tokenRequest(
        provider,
        issuer,
        {
            grant_type: "authorization_code",
            code,
            redirect_uri: redirectUri,
            code_verifier: verifier,
        },
        nonce
    );
}

/** Asks the provider about the user again, with the refresh token it gave. */
export function refresh(
    provider: SignInProvider,
    issuer: string,
    refreshToken: string
): Promise<Tokens> {
    return tokenRequest(provider, issuer, {
        grant_type: "refresh_token",
        refresh_token: refreshToken,
    });
}

async function tokenRequest(
    provider: SignInProvider,
    issuer: string,
    params: Record<string, string>,
    nonce?: string
): Promise<Tokens> {
    const { discovery, keys } = await discover(issuer);
    const credentials = Buffer.from(
        `${encodeURIComponent(provider.clientId)}:${encodeURIComponent(provider.clientSecret)}`
    ).toString("base64");
    const response = await fetch(discovery.token_endpoint, {
        method: "POST",
        headers: {
            authorization: `Basic ${credentials}`,
            "content-type": "application/x-www-form-urlencoded",
            accept: "application/json",
        },
        body: new URLSearchParams(params),
        signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const body = (await response.json().catch(() => ({}))) as {
        id_token?: string;
        refresh_token?: string;
        error?: string;
    };
    // RFC 6749 §5.2: a code or refresh token that's expired, used or revoked,
    // or a client the provider no longer knows by these credentials (deleted,
    // or its secret rotated): nothing this site holds will be accepted again.
    if (body.error === "invalid_grant" || body.error === "invalid_client") {
        throw new SignInRefused(body.error);
    }
    if (!response.ok || !body.id_token) {
        throw new Error(
            `${issuer}'s token endpoint: HTTP ${response.status}${body.error ? `, ${body.error}` : ""}`
        );
    }

    const verify = (keys: JWTVerifyGetKey) =>
        jwtVerify(body.id_token!, keys, {
            issuer: discovery.issuer,
            audience: provider.clientId,
            clockTolerance: CLOCK_TOLERANCE_SECONDS,
            // Every ID token has them (OpenID Connect Core §2): one
            // without would never expire.
            requiredClaims: ["exp", "iat"],
        });
    const { payload } = await verify(keys).catch(async (error) => {
        // Signed with a key newer than ours: the provider rotated its keys.
        if (!(error instanceof errors.JWKSNoMatchingKey)) throw error;
        discoveries.delete(issuer);
        return verify((await discover(issuer)).keys);
    });
    if (nonce !== undefined && payload.nonce !== nonce) {
        throw new Error("The ID token's nonce isn't this sign-in's");
    }
    if (typeof payload.sub !== "string" || !payload.sub) {
        throw new Error("The ID token has no subject");
    }
    return {
        claims: payload as IdTokenClaims,
        refreshToken: body.refresh_token,
    };
}

/** For tests: forget cached discovery documents and keys. */
export function clearDiscoveryCache() {
    discoveries.clear();
}
