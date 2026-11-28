import type { Lifetime } from "./liveCache.ts";

type NextCache = {
    cacheLife?: (profile: Lifetime) => void;
    cacheTag?: (...tags: string[]) => void;
    // Next.js 15's names.
    unstable_cacheLife?: (profile: Lifetime) => void;
    unstable_cacheTag?: (...tags: string[]) => void;
};

/**
 * Tells Next.js how long the page being rendered may be kept, and what
 * clears it: a `"use cache"` function's `cacheLife()` and `cacheTag()`
 * carry over to the page that calls it, which keeps the shortest of each.
 * Needs `cacheComponents` in the site's Next.js config, and the page to
 * render in a `"use cache"` scope of its own, without a `cacheLife()`.
 *
 * Lifetimes carry over as durations from the page's render, not times, so
 * an entry reused later would hold a page past its midnight. `minute` makes
 * a new one each minute: what a page is told is at most a minute old.
 */
async function cachedLifetime(
    tags: string[],
    revalidate: number,
    expire: number,
    minute: number
): Promise<number> {
    "use cache";
    const next = (await import("next/cache.js")) as NextCache;
    (next.cacheLife ?? next.unstable_cacheLife)?.({ revalidate, expire });
    (next.cacheTag ?? next.unstable_cacheTag)?.(...tags);
    return minute;
}

/**
 * Keeps the page being rendered no longer than `lifetime`, cleared by any
 * of `tags`. Outside a Next.js render (a script, a test) it does nothing,
 * and it never fails.
 */
export async function declareLifetime(
    tags: string[],
    lifetime: Lifetime,
    now: number = Date.now()
): Promise<void> {
    try {
        await cachedLifetime(
            tags,
            lifetime.revalidate,
            lifetime.expire,
            Math.floor(now / 60_000)
        );
    } catch {
        // Not in a render, or not in Next.js: nothing to keep.
    }
}
