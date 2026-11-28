import { Configuration, MtnManagerApi } from "@mtnmanager/sdk";

import type { FetchCache, Lifetime, LiveKind } from "../liveCache.ts";
import type { Resort } from "../options.ts";
import { declareLifetime } from "../pageLifetime.ts";
import { errorMessage } from "../telemetry.ts";
import { onMtnManagerConnections } from "./connections.ts";

export interface ClientOptions {
    /** Resorts are subdomains of this, e.g. demo.mtnmanager.com. */
    apiBaseDomain: string;
    /** How to cache a request for each kind of data. */
    cache?(kind: LiveKind): FetchCache;
    /** Told on every successful response whether it asked for attribution. */
    attributionRequired?(required: boolean): void;
}

/**
 * How long a request may take before it's given up on. Short enough for
 * a page whose read timed out to finish rendering and be cached, briefly,
 * rather than rendered for every visitor while MtnManager is slow.
 */
export const REQUEST_TIMEOUT_MS = 5_000;

export function apiBaseUrl(
    resort: Resort,
    options: Pick<ClientOptions, "apiBaseDomain">
): string {
    return `https://${resort.slug}.${options.apiBaseDomain}`;
}

/** The kind of data a report API address is for. */
export function kindOf(url: string): LiveKind {
    const { pathname } = new URL(url, "https://api.invalid");
    if (pathname.endsWith("/report/weather")) return "weather";
    if (pathname.endsWith("/report/webcams")) return "webcams";
    return "report";
}

/**
 * A client for one resort's public report API. Its requests are cached as
 * `cache` says for each kind, in a `"use cache"` function
 * (`cachedResponse()`), by address: every part of a page that Next.js
 * caches apart (its layout, metadata and body) shares one response, even
 * where the cache keeps nothing between requests. Each request carries the
 * resort's date (`X-Mtn-Day`), part of its cache key, so a day's are never
 * reused the next; MtnManager ignores it. Outside Next.js nothing is
 * cached.
 *
 * Every public response says whether the resort must show "Powered by
 * MtnManager": a `Powered-By: MtnManager` header, left out for accounts
 * entitled to hide it. Cached responses keep their headers, so they say so
 * too.
 */
export function createMtnManagerClient(
    resort: Resort,
    options: ClientOptions
): MtnManagerApi {
    return new MtnManagerApi(
        new Configuration({
            basePath: apiBaseUrl(resort, options),
            fetchApi: async (input, init) => {
                const url =
                    typeof input === "string"
                        ? input
                        : input instanceof URL
                          ? input.href
                          : input.url;
                const cache = options.cache?.(kindOf(url));
                const headers = new Headers(init?.headers);
                if (cache) headers.set("X-Mtn-Day", cache.day);
                const method = (init?.method ?? "GET").toUpperCase();
                const response =
                    cache && method === "GET" && !init?.body
                        ? fromCached(
                              await cachedResponse(
                                  url,
                                  [...headers].sort(([a], [b]) =>
                                      a < b ? -1 : 1
                                  ),
                                  cache.tags,
                                  cache.lifetime,
                                  cache.failed,
                                  cache.version
                              )
                          )
                        : await fetch(
                              input,
                              onMtnManagerConnections({
                                  ...init,
                                  headers,
                                  signal:
                                      init?.signal ??
                                      AbortSignal.timeout(REQUEST_TIMEOUT_MS),
                              })
                          );
                if (response.ok) {
                    options.attributionRequired?.(
                        response.headers.get("powered-by") === "MtnManager"
                    );
                }
                return response;
            },
        })
    );
}

/**
 * A response, as plain data a cache can keep, or why there was none (a
 * timeout, an unknown address).
 */
type CachedResponse =
    | {
          status: number;
          statusText: string;
          headers: [string, string][];
          body: string;
      }
    | { error: string };

/**
 * A GET of `url`, kept for `lifetime` and cleared by `tags`, or for
 * `failed` when it failed: MtnManager answered with an error, or didn't
 * answer. `version`, when the resort's data last changed, is only part of
 * the key: a webhook clears just the pages that show its change, and they
 * read a new response, while it stays for the rest. Either way the SDK then reports a failed read, and the
 * page is kept as briefly. It never throws: an error in a `"use cache"`
 * function fails the whole render, rather than the read.
 */
async function cachedResponse(
    url: string,
    headers: [string, string][],
    tags: string[],
    lifetime: Lifetime,
    failed: Lifetime,
    // eslint-disable-next-line @typescript-eslint/no-unused-vars -- in the key.
    version: string | undefined
): Promise<CachedResponse> {
    "use cache";
    try {
        const response = await fetch(
            url,
            onMtnManagerConnections({
                headers,
                signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
            })
        );
        const body = await response.text();
        await declareLifetime(tags, response.ok ? lifetime : failed);
        return {
            status: response.status,
            statusText: response.statusText,
            headers: [...response.headers],
            body,
        };
    } catch (error) {
        await declareLifetime(tags, failed);
        return { error: errorMessage(error) };
    }
}

/** Statuses whose responses have no body. */
const NO_BODY = new Set([101, 204, 205, 304]);

/** The response the cache kept, or the error it kept, thrown here. */
function fromCached(cached: CachedResponse): Response {
    if ("error" in cached) throw new Error(cached.error);
    return new Response(NO_BODY.has(cached.status) ? null : cached.body, {
        status: cached.status,
        statusText: cached.statusText,
        headers: cached.headers,
    });
}
