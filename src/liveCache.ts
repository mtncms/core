/**
 * How long pages and live resort data are cached.
 *
 * Every page has a `revalidate`, after which the next visitor gets the
 * cached copy while a new one renders, and an `expire`, after which the
 * next visitor waits for a new one. Both are capped at the resort's next
 * local midnight, when its hours and "today" change. Live data is cached
 * by kind:
 *
 * - the report (everything but the weather and webcams): long when the
 *   source tells the site of changes (`DataSource.pushesChanges`), which
 *   then clear it, short when it doesn't;
 * - the weather: short, as it changes on its own;
 * - webcams: as the report, by default. Their images load in the browser,
 *   from addresses that don't change, so the listing only changes when the
 *   cameras do.
 */

/** The kinds of live data, each cached for its own time. */
export const LIVE_KINDS = ["report", "weather", "webcams"] as const;

export type LiveKind = (typeof LIVE_KINDS)[number];

/** How long to cache, in seconds. */
export interface CacheOptions {
    /**
     * The report: `webhooks` when the source tells the site of changes,
     * which clear it, else `polling`. Default 3600 and 300.
     */
    report?: { webhooks?: number; polling?: number };
    /** Default 300. */
    weather?: number;
    /** "report", the default, for the report's. */
    webcams?: number | "report";
    /**
     * Pages, without their live data: an editor's change clears them, so
     * this only bounds what a missed one costs. Default 3600.
     */
    content?: number;
    /**
     * Whether cached live data is keyed by when the source last said it
     * changed (`liveVersion()`, kept in Payload's key-value store), so a
     * page that renders after a change reads it fresh. Default true.
     *
     * Turn it off only where the deployment's cache keeps no live data
     * between requests: there's nothing then for a version to get past,
     * and off, it saves a read on every render and a write on every
     * change the source sends. Where data is kept, a page rendered after
     * a change could read what was kept before it.
     */
    versions?: boolean;
}

export interface CacheLifetimes {
    reportWebhooks: number;
    reportPolling: number;
    weather: number;
    webcams: number | "report";
    content: number;
    versions: boolean;
}

export const DEFAULT_LIFETIMES: CacheLifetimes = {
    reportWebhooks: 3600,
    reportPolling: 300,
    weather: 300,
    webcams: "report",
    content: 3600,
    versions: true,
};

/**
 * How long a page that couldn't load some of its live data is kept: it
 * renders without that section, so it's tried again soon.
 */
export const FAILED_LIFETIME = 60;

/**
 * How long past its `revalidate` a page may still be served while a new
 * one renders, at most: after that, the next visitor waits for a new one.
 */
export const STALE_GRACE = 300;

/**
 * A lifetime this long or longer is what a change clears (content, and
 * the report when the source tells the site of changes): a stale copy only
 * stands in for a missed change, so it's served for `LONG_STALE_GRACE`.
 */
export const LONG_LIFETIME = 3600;

/** How long a long lifetime's stale copy may be served. */
export const LONG_STALE_GRACE = 1800;

/** How long past `base` seconds a stale copy may be served. */
export function staleGrace(base: number): number {
    return base >= LONG_LIFETIME
        ? LONG_STALE_GRACE
        : Math.min(STALE_GRACE, base);
}

/** The lifetimes from the options. */
export function resolveLifetimes(
    cache: CacheOptions | undefined
): CacheLifetimes {
    return {
        reportWebhooks:
            seconds(cache?.report?.webhooks) ??
            DEFAULT_LIFETIMES.reportWebhooks,
        reportPolling:
            seconds(cache?.report?.polling) ?? DEFAULT_LIFETIMES.reportPolling,
        weather: seconds(cache?.weather) ?? DEFAULT_LIFETIMES.weather,
        webcams:
            cache?.webcams === "report"
                ? "report"
                : (seconds(cache?.webcams) ?? DEFAULT_LIFETIMES.webcams),
        content: seconds(cache?.content) ?? DEFAULT_LIFETIMES.content,
        versions: cache?.versions ?? DEFAULT_LIFETIMES.versions,
    };
}

function seconds(value: unknown): number | undefined {
    return typeof value === "number" && Number.isFinite(value) && value > 0
        ? Math.ceil(value)
        : undefined;
}

/** How long one kind of data is good for, before midnight's cap. */
export function kindLifetime(
    kind: LiveKind,
    lifetimes: CacheLifetimes,
    pushesChanges: boolean
): number {
    const report = pushesChanges
        ? lifetimes.reportWebhooks
        : lifetimes.reportPolling;
    switch (kind) {
        case "report":
            return report;
        case "weather":
            return lifetimes.weather;
        case "webcams":
            return lifetimes.webcams === "report" ? report : lifetimes.webcams;
    }
}

/** A page's or a request's lifetime, in seconds. */
export interface Lifetime {
    revalidate: number;
    expire: number;
}

/**
 * The shortest `expire` a page can have. Next.js renders anything that
 * expires sooner on every request (a "dynamic hole"), and inside a page's
 * `"use cache"` without its own `cacheLife()` it fails the render instead.
 */
export const MIN_EXPIRE = 300;

/**
 * `base` seconds, then up to `staleGrace(base)` more while a new copy renders,
 * neither past the resort's midnight, `untilMidnight` seconds away; but
 * never expiring sooner than `MIN_EXPIRE`. Next.js refuses a shorter
 * `expire` inside the page's `"use cache"`, which has no `cacheLife()` of
 * its own, and the page fails with a 500. So a page rendered in the last
 * 5 minutes before midnight is due again at midnight, and may be served
 * once more while the new day's renders, up to 5 minutes after it was
 * rendered.
 */
export function capLifetime(base: number, untilMidnight: number): Lifetime {
    const midnight = Math.max(1, Math.floor(untilMidnight));
    const revalidate = Math.max(1, Math.min(base, midnight));
    const expire = Math.max(
        revalidate,
        MIN_EXPIRE,
        Math.min(base + staleGrace(base), midnight)
    );
    return { revalidate, expire };
}

/** Every cache entry for a resort's site, pages and live data alike. */
export function resortTag(slug: string): string {
    return `mtn:${slug}`;
}

/**
 * One page of a resort's site, for a CDN in front: by its route, the
 * address the proxy rewrites it to (`/summit-peak/en/trail-map`), as
 * `onRevalidate`'s `paths` name it. The route is hashed: a CDN's tags take
 * fewer characters than an address can have. Two routes with one hash
 * only purge each other.
 */
export function pathTag(slug: string, route: string): string {
    let path = new URL(route, "http://site.invalid").pathname;
    if (path.length > 1) path = path.replace(/\/+$/, "");
    return `mtn:${slug}:p:${hash53(path)}`;
}

/** cyrb53, a fast 53-bit string hash, in base 36. */
function hash53(text: string): string {
    let h1 = 0xdeadbeef;
    let h2 = 0x41c6ce57;
    for (let i = 0; i < text.length; i++) {
        const code = text.charCodeAt(i);
        h1 = Math.imul(h1 ^ code, 2654435761);
        h2 = Math.imul(h2 ^ code, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507);
    h1 ^= Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507);
    h2 ^= Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

/** A resort's live data of one kind, and the pages that read it. */
export function liveTag(slug: string, kind: LiveKind): string {
    return `mtn:${slug}:${kind}`;
}

/** The tags of what a resort's change to some kinds of data clears. */
export function changedTags(slug: string, kinds: readonly LiveKind[]) {
    return kinds.map((kind) => liveTag(slug, kind));
}

/**
 * The parts of a resort's report a change can touch, named like the
 * capabilities. A page is tagged with the facets of what it shows
 * (`withLifetimes()`), so a change to one clears only those pages. What
 * isn't here (the resort's name and units, its text alerts) changes with
 * its account, which clears the whole site.
 */
export const LIVE_FACETS = [
    "hours",
    "lifts",
    "runs",
    "terrainParks",
    "summerTrails",
    "snowReports",
    "news",
    "parkingLots",
    "amenities",
    "webcams",
    "trailMaps",
] as const;

export type LiveFacet = (typeof LIVE_FACETS)[number];

/** The pages that show one facet of a resort's report. */
export function facetTag(slug: string, facet: LiveFacet): string {
    return `mtn:${slug}:live:${facet}`;
}

/** The resort and facet a `facetTag()` names, or undefined for another tag. */
export function facetOfTag(
    tag: string
): { slug: string; facet: LiveFacet } | undefined {
    const match = /^mtn:([a-z0-9-]+):live:([A-Za-z]+)$/.exec(tag);
    if (!match) return undefined;
    const facet = match[2] as LiveFacet;
    return LIVE_FACETS.includes(facet) ? { slug: match[1], facet } : undefined;
}

/**
 * `timeZone` when it's an IANA time zone the runtime knows, else UTC: a
 * site whose settings have none still rolls over once a day.
 */
export function knownTimeZone(timeZone: string | null | undefined): string {
    if (!timeZone) return "UTC";
    try {
        dayFormat(timeZone);
        return timeZone;
    } catch {
        return "UTC";
    }
}

const DAY_FORMATS = new Map<string, Intl.DateTimeFormat>();

function dayFormat(timeZone: string): Intl.DateTimeFormat {
    let format = DAY_FORMATS.get(timeZone);
    if (!format) {
        // en-CA writes dates as 2026-10-31.
        format = new Intl.DateTimeFormat("en-CA", {
            timeZone,
            year: "numeric",
            month: "2-digit",
            day: "2-digit",
        });
        DAY_FORMATS.set(timeZone, format);
    }
    return format;
}

/** The date at `at` (ms) in `timeZone`, e.g. "2026-10-31". */
export function localDay(timeZone: string, at: number = Date.now()): string {
    return dayFormat(timeZone).format(at);
}

const NEXT_DAY = new Map<string, number>();

/**
 * When the day after `at`'s starts in `timeZone`, in ms: its midnight, or
 * later on a day whose midnight a clock change skips (it starts at 1:00).
 * Found by bisecting to the second, and remembered until it passes.
 */
export function nextDayStart(timeZone: string, at: number = Date.now()) {
    const known = NEXT_DAY.get(timeZone);
    // Known for a time before it, so for the day `at` is in.
    if (known !== undefined && at < known && known - at <= 27 * 3600_000) {
        if (localDay(timeZone, known - 1000) === localDay(timeZone, at)) {
            return known;
        }
    }
    const today = localDay(timeZone, at);
    // Days are at most 25 hours long: the next one starts within 26.
    let before = Math.floor(at / 1000);
    let after = before + 26 * 3600;
    while (after - before > 1) {
        const mid = Math.floor((before + after) / 2);
        if (localDay(timeZone, mid * 1000) === today) before = mid;
        else after = mid;
    }
    const start = after * 1000;
    if (NEXT_DAY.size > 1000) NEXT_DAY.clear();
    NEXT_DAY.set(timeZone, start);
    return start;
}

/** Seconds from `at` (ms) until the next day starts in `timeZone`. */
export function secondsUntilMidnight(
    timeZone: string,
    at: number = Date.now()
): number {
    return Math.max(1, Math.ceil((nextDayStart(timeZone, at) - at) / 1000));
}

/** What a request for live data is cached with. */
export interface FetchCache {
    tags: string[];
    /**
     * The resort's date, e.g. "2026-10-31": a source sends it with each
     * request (MtnManager's as `X-Mtn-Day`), so what's cached one day is
     * never reused the next. Next.js keys its data cache on headers.
     */
    day: string;
    /**
     * For a source that caches its responses in a `"use cache"` function:
     * the kind's lifetime, not stopped at midnight, so it's the same all
     * day and every part of a render shares the response (`day` keeps it
     * from the next). The page is told its own, stopped there.
     */
    lifetime: Lifetime;
    /** As `lifetime`, for a response that failed. */
    failed: Lifetime;
    /**
     * When the source last said the resort's data changed (`liveVersion()`),
     * for data its changes clear: a source that caches its responses keeps
     * this in their key. A change clears only the pages that show it, so a
     * page that renders after one reads the data fresh, while the response
     * stays for pages it didn't touch.
     */
    version?: string;
}

/** The lifetimes of one resort's pages and data, for one render or job. */
export interface CachePlan {
    /** The resort's. */
    slug: string;
    /** For the data source's requests of a kind. */
    fetch(kind: LiveKind): FetchCache;
    /** For a page that reads a kind. */
    page(kind: LiveKind): Lifetime;
    /** For any page: its content, without live data. */
    content(): Lifetime;
    /** For a page that couldn't load some of its live data. */
    failed(): Lifetime;
    /** The tags of a page that reads `kind`, or of any page. */
    tags(kind?: LiveKind): string[];
}

export function cachePlan({
    slug,
    timeZone,
    pushesChanges,
    lifetimes,
    version,
    now = Date.now,
}: {
    slug: string;
    timeZone: string;
    pushesChanges: boolean;
    lifetimes: CacheLifetimes;
    /** See `FetchCache.version`. */
    version?: string;
    now?: () => number;
}): CachePlan {
    const capped = (base: number) =>
        capLifetime(base, secondsUntilMidnight(timeZone, now()));
    const tags = (kind?: LiveKind) =>
        kind ? [resortTag(slug), liveTag(slug, kind)] : [resortTag(slug)];
    return {
        slug,
        fetch: (kind) => ({
            tags: tags(kind),
            day: localDay(timeZone, now()),
            lifetime: capLifetime(
                kindLifetime(kind, lifetimes, pushesChanges),
                Infinity
            ),
            failed: capLifetime(FAILED_LIFETIME, Infinity),
            // The weather isn't cleared by changes.
            ...(version !== undefined && kind !== "weather" && { version }),
        }),
        page: (kind) => capped(kindLifetime(kind, lifetimes, pushesChanges)),
        content: () => capped(lifetimes.content),
        failed: () => capped(FAILED_LIFETIME),
        tags,
    };
}
