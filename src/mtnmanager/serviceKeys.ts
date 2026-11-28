import { RESORT_SLUG } from "../routing.ts";
import { apiBaseUrl } from "./client.ts";

/**
 * The public keys MtnManager signs what it sends a resort's site with,
 * published on the resort's own MtnManager address. The site holds no secret:
 * it trusts what that address serves, as it does for signing in. The address
 * comes from the resort and the configured domain, never from a request.
 */
export const SERVICE_KEYS_PATH = "/.well-known/mtnmanager-service-keys.json";

/** How long a resort's keys are used before they're fetched again. */
const KEYS_TTL_MS = 60 * 60 * 1000;
/**
 * How soon keys are fetched again for something none of them verified, or
 * after a failed fetch: unverified requests can ask for this, so they mustn't
 * be able to make it happen each time.
 */
const FETCH_COOLDOWN_MS = 30 * 1000;
const TIMEOUT_MS = 10_000;
const MAX_RESORTS = 10_000;

/** One of a resort's public keys, as a JWK. */
export interface ServiceKey {
    kty: "OKP";
    crv: "Ed25519";
    alg: "EdDSA";
    x: string;
    kid: string;
}

/** A resort's keys couldn't be fetched, and none are known: try again later. */
export class ServiceKeysUnavailable extends Error {}

export interface ServiceKeys {
    /** The resort's keys. Throws `ServiceKeysUnavailable` without any. */
    get(slug: string): Promise<ServiceKey[]>;
    /**
     * The resort's keys, fetched again unless that was just done: for a
     * signature that none of `get()`'s verified, in case they've changed.
     */
    refresh(slug: string): Promise<ServiceKey[]>;
}

/** Fetches and remembers each resort's keys. */
export function mtnManagerServiceKeys(
    apiBaseDomain: string,
    {
        fetcher = fetch,
        now = Date.now,
    }: { fetcher?: typeof fetch; now?: () => number } = {}
): ServiceKeys {
    interface Known {
        keys: ServiceKey[];
        fetchedAt: number;
        triedAt: number;
    }
    const known = new Map<string, Known>();
    /**
     * When a fetch last failed for a slug with no keys, apart from `known`
     * so that misses for made-up slugs can't push out real resorts' keys.
     */
    const missed = new Map<string, number>();

    /** Unavailable while a slug with no keys waits out its cooldown. */
    const cooling = (slug: string) => {
        const triedAt = missed.get(slug);
        if (triedAt === undefined) return;
        if (now() - triedAt < FETCH_COOLDOWN_MS) {
            throw new ServiceKeysUnavailable(
                `${slug}'s signing keys: fetched too recently`
            );
        }
        missed.delete(slug);
    };

    const due = (entry: Known | undefined, maxAge: number) =>
        !entry ||
        (now() - entry.fetchedAt >= maxAge &&
            now() - entry.triedAt >= FETCH_COOLDOWN_MS);

    async function load(slug: string): Promise<ServiceKey[]> {
        const entry = known.get(slug);
        if (entry) entry.triedAt = now();
        let keys: ServiceKey[];
        try {
            // The slug goes in a host name.
            if (!RESORT_SLUG.test(slug)) throw new Error("not a resort slug");
            const response = await fetcher(
                `${apiBaseUrl({ slug }, { apiBaseDomain })}${SERVICE_KEYS_PATH}`,
                { cache: "no-store", signal: AbortSignal.timeout(TIMEOUT_MS) }
            );
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            keys = parseKeys(await response.json());
        } catch (error) {
            // Keys known from before are still the best there are.
            if (entry) return entry.keys;
            // Remember the miss, so unverified requests wait out the
            // cooldown rather than make a fetch happen each time. It stays
            // unavailable (503, which MtnManager retries) rather than an
            // empty key set, which would refuse a real resort's requests.
            if (missed.size >= MAX_RESORTS) missed.clear();
            missed.set(slug, now());
            throw new ServiceKeysUnavailable(
                `${slug}'s signing keys: ${error instanceof Error ? error.message : String(error)}`
            );
        }
        if (known.size >= MAX_RESORTS) known.clear();
        known.set(slug, { keys, fetchedAt: now(), triedAt: now() });
        return keys;
    }

    return {
        get: async (slug) => {
            const entry = known.get(slug);
            if (!entry) cooling(slug);
            return due(entry, KEYS_TTL_MS) ? load(slug) : entry!.keys;
        },
        refresh: async (slug) => {
            const entry = known.get(slug);
            if (!entry) cooling(slug);
            return due(entry, FETCH_COOLDOWN_MS) ? load(slug) : entry!.keys;
        },
    };
}

function parseKeys(document: unknown): ServiceKey[] {
    const keys = (document as { keys?: unknown } | null)?.keys;
    if (!Array.isArray(keys)) throw new Error("not a key set");
    return keys.filter(
        (key: Partial<ServiceKey> | null): key is ServiceKey =>
            key?.kty === "OKP" &&
            key.crv === "Ed25519" &&
            key.alg === "EdDSA" &&
            typeof key.x === "string" &&
            typeof key.kid === "string"
    );
}
