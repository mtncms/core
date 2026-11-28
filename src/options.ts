import {
    APIError,
    type Config,
    type Payload,
    type RequestContext,
    type SanitizedConfig,
    type TypedLocale,
} from "payload";

import { recordAttribution } from "./attribution.ts";
import type { SignInProvider } from "./auth/types.ts";
import { checkSiteBlocks, type SiteBlock } from "./blocks/site.ts";
import { withoutLiveData } from "./data/none.ts";
import type { DataSource, ResortData } from "./data/types.ts";
import {
    cachePlan,
    knownTimeZone,
    resolveLifetimes,
    type CacheLifetimes,
    type CacheOptions,
    type LiveFacet,
} from "./liveCache.ts";
import { withLifetimes } from "./liveData.ts";
import { liveVersion } from "./liveVersion.ts";
import { mtnManager } from "./mtnmanager/source.ts";
import { isSiteSlug, languageOf, ONE_SITE, RESORT_SLUG } from "./routing.ts";
import type { ReadReplicaOptions } from "./readReplicas.ts";
import { traceResortData } from "./telemetry.ts";

export { RESORT_SLUG };

export interface MtnCMSOptions {
    /** The resort this site belongs to: its slug in the data source, e.g. "summit-peak". */
    resort: string;
    /**
     * Which resort each request is for, from its address, when one
     * deployment serves several resorts' sites.
     * Without it, every request is for `resort`.
     */
    resorts?: ResortDirectory;
    /**
     * Where live resort data comes from. Defaults to `mtnManager()`; null
     * for a site without live data, whose admin leaves out the blocks that
     * need it.
     */
    dataSource?: DataSource | null;
    /** Slug of the upload collection used for images. Added if missing. */
    imageCollection?: string;
    /**
     * Directory uploaded images are stored in, when MtnCMS adds the images
     * collection, with documents (PDFs and other files) in its `documents`
     * folder. Defaults to Payload's: `images` and `documents` folders beside
     * the config.
     */
    mediaDir?: string;
    /** Create the starter pages from the resort's data when no pages exist. */
    seed?: boolean;
    /**
     * What the resort's skiers call it, for the starter pages' wording:
     * "The hill" and a "Hill report" for a hill. Defaults to "mountain".
     */
    terrain?: Terrain;
    /**
     * When the site starts, add a draft page for each of the data source's
     * amenities without one yet. Editors can also run this from the admin.
     */
    syncAmenities?: boolean;
    /**
     * How long pages and live resort data are cached, in seconds. By
     * default, the report for an hour when the data source tells the site
     * of changes (MtnManager's webhooks), else 5 minutes; the weather for
     * 5 minutes; webcams as the report. Nothing is kept past the resort's
     * midnight.
     */
    cache?: CacheOptions;
    /**
     * Called with what a change cleared from this server's cache, after
     * clearing it: the routes an editor's change cleared
     * (`revalidatePath()`'s path and type), and the tags a change cleared
     * (`revalidateTag()`'s): a data source's, or the resort's own
     * (`mtn:{slug}`) for an editor's change every page shows. A deployment with several
     * servers, each with its own cache, uses it to clear the others' too,
     * and a CDN's. When it fails for a data source's change, the source's
     * webhook is answered 503, so it's sent again. `reason` says why, for a
     * CDN that can mark pages stale rather than drop them.
     */
    onRevalidate?: (change: CacheChange) => void | Promise<void>;
    /**
     * The site's public address, e.g. https://www.summitpeak.com. Used for
     * the sitemap, canonical links, sharing previews and structured data.
     * Defaults to http://localhost:3000.
     */
    siteUrl?: string;
    /**
     * The site's language, a BCP 47 tag such as "fr" or "fr-CA": the page's
     * `lang`, and the language asked of the data source. Defaults to "en".
     */
    locale?: string;
    /**
     * Where editors can sign in instead of with a password, e.g.
     * `mtnManagerSignIn()`. Their role there decides theirs here.
     */
    signIn?: SignInProvider;
    /**
     * With `signIn`, whether accounts made here can still sign in with a
     * password, e.g. for a break-glass account. Without it, only the
     * provider's users get in, and accounts are only made by signing in.
     * Defaults to true.
     */
    passwordSignIn?: boolean;
    /**
     * Makes this site a public demo of the admin: `email` and `password`
     * are a shared account, filled in on the login form, with the Manage
     * role and every screen, whose changes are all refused. The site's other
     * accounts work as usual, so someone can build the demo; give them long
     * random passwords, as accounts here aren't locked after wrong ones.
     * Keep email unconfigured, so the account's password can't be reset.
     */
    demo?: DemoAccount;
    /**
     * The site's own blocks, made with `defineSiteBlock()`: added to every
     * page's layout after MtnCMS's. The render context's `blocks` renders
     * them.
     */
    blocks?: SiteBlock[];
    /**
     * How visitors' pages use the database's read replicas, when the
     * adapter has them (the Postgres adapter's `readReplicas`): the
     * replica's lag they allow. Every other read (the admin, the APIs,
     * draft previews, jobs) is on the primary.
     */
    readReplicas?: ReadReplicaOptions;
}

export type Terrain = "mountain" | "hill";

/** The shared account of a public demo (the `demo` option). */
export interface DemoAccount {
    email: string;
    password: string;
}

export type ResolvedOptions = Required<
    Omit<
        MtnCMSOptions,
        | "mediaDir"
        | "siteUrl"
        | "signIn"
        | "demo"
        | "dataSource"
        | "resorts"
        | "onRevalidate"
        | "cache"
        | "revalidate"
        | "readReplicas"
    >
> & { dataSource: DataSource; cache: CacheLifetimes } & Pick<
        MtnCMSOptions,
        | "mediaDir"
        | "siteUrl"
        | "signIn"
        | "demo"
        | "resorts"
        | "onRevalidate"
        | "readReplicas"
    >;

/** A route cleared from the cache, as `revalidatePath()` takes it. */
export type RevalidatedPath = [path: string, type?: "layout" | "page"];

/** What a change cleared from the cache, for `onRevalidate`. */
export interface CacheChange {
    /** Whose site. */
    resort: Resort;
    paths: RevalidatedPath[];
    /** Expired at once, as `revalidateTag(tag, { expire: 0 })` does. */
    tags: string[];
    /**
     * The parts of the resort's report that changed, when its data source
     * said: their pages' tags (`facetTag()`) are in `tags`.
     */
    facets?: LiveFacet[];
    /** Why the pages changed: see `CacheChangeReason`. */
    reason?: CacheChangeReason;
}

/**
 * Why a change cleared pages, for a CDN that can either drop them or mark
 * them stale (serving an old copy once more while a new one renders):
 *
 * - `content`: an editor changed what the pages show, in place. An old
 *   copy is only out of date, so it may be shown once more.
 * - `links`: an address or a link changed (a document published,
 *   unpublished, renamed or deleted, a redirect), so an old copy may link
 *   nowhere, or show what was taken down.
 * - `data`: the data source said its data changed. An old copy shows the
 *   report from before it: a lift that's closed, open.
 *
 * Without one (a site seeded, say), drop them.
 */
export type CacheChangeReason = "content" | "links" | "data";

/** A resort is always passed explicitly so a deployment can serve several. */
export interface Resort {
    slug: string;
    /**
     * The resort's own language, a BCP 47 tag such as "fr-CA", when the
     * directory it came from knows it.
     */
    locale?: string;
    /** Its site's public address, when the directory knows it. */
    siteUrl?: string;
    /**
     * Its IANA time zone, e.g. "America/Denver", when the directory knows
     * it; else its site settings'. Its pages are never cached past its
     * midnight.
     */
    timezone?: string;
    /**
     * What its skiers call it, for the starter pages' wording, when it
     * isn't the site's `terrain`: given when its site is created.
     */
    terrain?: Terrain;
    /**
     * On a deployment serving several resorts, the folder its uploads go
     * in, ahead of each collection's: `{storageFolder}/images/lift.jpg`.
     * Without one, they go in a folder named for its slug within the
     * collection's: `images/{slug}/lift.jpg`. Only used by storage that
     * keeps a prefix (Payload's cloud storage adapters), and only when the
     * storage has no collection folders of its own (an empty `prefix`):
     * Payload puts any other folder within the collection's.
     */
    storageFolder?: string;
}

/** Finds the resort a site address belongs to. */
export interface ResortDirectory {
    /**
     * The resort whose site `host` (lowercase, without a port) is, or
     * undefined when it's none of theirs.
     */
    fromHost(host: string): Promise<Resort | undefined>;
    /** The resort with `slug`, or undefined when there's none. */
    get(slug: string): Promise<Resort | undefined>;
}

/** The route segment `resort`'s site renders under (see `ONE_SITE`). */
export function siteSegment(payload: Payload, resort: Resort): string {
    return getOptions(payload.config).resorts ? resort.slug : ONE_SITE;
}

/** The resort whose site renders under `segment`, or undefined for none. */
export async function resortForSite(
    payload: Payload,
    segment: string
): Promise<Resort | undefined> {
    const { resort, resorts } = getOptions(payload.config);
    if (!resorts) return segment === ONE_SITE ? { slug: resort } : undefined;
    return isSiteSlug(segment) ? resorts.get(segment) : undefined;
}

export function resolveOptions(options: MtnCMSOptions): ResolvedOptions {
    const resort = options.resort?.trim().toLowerCase();
    if (!resort || !RESORT_SLUG.test(resort)) {
        throw new Error(
            `MtnCMS: "${options.resort ?? ""}" is not a valid resort slug. ` +
                "Use lowercase letters, numbers and dashes, e.g. summit-peak."
        );
    }

    return {
        resort,
        resorts: options.resorts,
        dataSource:
            options.dataSource === null
                ? withoutLiveData(mtnManager().name)
                : (options.dataSource ?? mtnManager()),
        imageCollection: options.imageCollection ?? "images",
        mediaDir: options.mediaDir || undefined,
        seed: options.seed ?? false,
        terrain: resolveTerrain(options.terrain),
        syncAmenities: options.syncAmenities ?? false,
        cache: resolveLifetimes(options.cache),
        onRevalidate: options.onRevalidate,
        siteUrl: normalizeSiteUrl(options.siteUrl),
        locale: resolveLocaleOption(options.locale),
        signIn: options.signIn,
        passwordSignIn: resolvePasswordSignIn(options),
        demo: resolveDemo(options),
        blocks: checkSiteBlocks(options.blocks ?? []),
        readReplicas: options.readReplicas,
    };
}

function resolvePasswordSignIn(options: MtnCMSOptions): boolean {
    // Payload finds a password's user by email alone, and each resort has
    // its own users: a deployment serving several signs in with a provider.
    if (
        options.resorts &&
        (!options.signIn || options.passwordSignIn !== false)
    ) {
        throw new Error(
            "MtnCMS: a deployment serving several resorts (`resorts`) signs in with a `signIn` provider only. Set `passwordSignIn: false`."
        );
    }
    if (options.passwordSignIn === false && !options.signIn) {
        throw new Error(
            "MtnCMS: `passwordSignIn: false` needs a `signIn` provider, or nobody could sign in."
        );
    }
    return options.passwordSignIn ?? true;
}

function resolveDemo(options: MtnCMSOptions): DemoAccount | undefined {
    if (!options.demo) return undefined;
    // Payload stores addresses in lowercase, and the guard compares them.
    const email = options.demo.email?.trim().toLowerCase();
    if (!email || !options.demo.password) {
        throw new Error(
            "MtnCMS: a demo needs both the shared account's email and its password."
        );
    }
    if (options.resorts || options.passwordSignIn === false) {
        throw new Error(
            "MtnCMS: a demo is one resort's site that signs in with a password, so it can't be used with `resorts` or `passwordSignIn: false`."
        );
    }
    return { email, password: options.demo.password };
}

function resolveTerrain(value: string | undefined): Terrain {
    if (!value) return "mountain";
    if (value === "mountain" || value === "hill") return value;
    throw new Error(
        `MtnCMS: "${value}" is not a kind of terrain. Use "mountain" or "hill".`
    );
}

function resolveLocaleOption(value: string | undefined): string {
    if (!value?.trim()) return "en";
    try {
        const [locale] = Intl.getCanonicalLocales(value.trim());
        if (locale) return locale;
    } catch {
        // Reported below.
    }
    throw new Error(
        `MtnCMS: "${value}" is not a language tag. Use one like "en", "fr" or "fr-CA".`
    );
}

function normalizeSiteUrl(value: string | undefined): string | undefined {
    if (!value?.trim()) return undefined;
    let url: URL;
    try {
        url = new URL(value.trim());
    } catch {
        throw new Error(
            `MtnCMS: "${value}" is not a valid site URL. Use the site's full address, e.g. https://www.summitpeak.com.`
        );
    }
    if (url.protocol !== "https:" && url.protocol !== "http:") {
        throw new Error(
            `MtnCMS: the site URL "${value}" must start with https://.`
        );
    }
    return url.origin + url.pathname.replace(/\/+$/, "");
}

export function getOptions(config: Config | SanitizedConfig): ResolvedOptions {
    const options = config.custom?.mtncms as ResolvedOptions | undefined;
    if (!options) {
        throw new Error(
            "MtnCMS: the mtnCMS() plugin is missing from the Payload config."
        );
    }
    return options;
}

/**
 * What `resolveResort()` finds the resort from: a Payload request, an auth
 * strategy's arguments, or just Payload, with the resort when the caller
 * already knows it.
 */
export interface ResortContext {
    payload: Payload;
    /** The resort, when the caller knows it: a page render, a job. */
    resort?: Resort;
    context?: RequestContext;
    headers?: Headers;
    /**
     * The signed-in user, e.g. the request's: on a deployment serving
     * several resorts, an editor's resort is the one a call without an
     * address is for.
     */
    user?: unknown;
}

/** Where a render or job puts its resort in Payload's request context. */
export const RESORT_CONTEXT = "mtncmsResort";

/**
 * Payload's request context for a job's local API calls (seeding, amenity
 * sync, imports), so what they create is `resort`'s.
 */
export function resortContext(resort: Resort): RequestContext {
    return { [RESORT_CONTEXT]: resort };
}

/**
 * The local API options for a job's calls for `resort`: its context, and
 * its own language when the directory knows it, to write in and fall back
 * to. Otherwise Payload's own default, the site's language.
 */
export function resortOptions(resort: Resort): {
    context: RequestContext;
    locale?: TypedLocale;
    fallbackLocale?: TypedLocale;
} {
    const own = resort.locale && (languageOf(resort.locale) as TypedLocale);
    return {
        context: resortContext(resort),
        ...(own && { locale: own, fallbackLocale: own }),
    };
}

const fromHeaders = new WeakMap<Headers, Promise<Resort | undefined>>();

/**
 * The resort a request or job is for: the one the caller passes, else the
 * configured resort, or, on a deployment with a resort directory, the one
 * whose site the request's address is. Without an address (a local API
 * call made with only a user, as Payload's admin makes some), the signed-in
 * editor's own resort: each resort has its own editors, so that never
 * reaches another's. A deployment serving several never guesses: a request
 * it can't place is not found. Every data source call goes through this function.
 */
export async function resolveResort(context: ResortContext): Promise<Resort> {
    const given =
        context.resort ??
        (context.context?.[RESORT_CONTEXT] as Resort | undefined);
    if (given) return given;
    const { resort, resorts } = getOptions(context.payload.config);
    if (!resorts) return { slug: resort };

    const host = requestHost(context.headers);
    if (host && context.headers) {
        let found = fromHeaders.get(context.headers);
        if (!found) {
            found = resorts.fromHost(host);
            fromHeaders.set(context.headers, found);
        }
        const resort = await found;
        if (resort) return resort;
        throw new APIError("No resort's site is at this address.", 404);
    }
    const own = (context.user as { resort?: unknown } | null | undefined)
        ?.resort;
    if (typeof own === "string" && RESORT_SLUG.test(own)) {
        const resort = await resorts.get(own);
        if (resort) return resort;
    }
    throw new APIError("No resort's site is at this address.", 404);
}

/** A request's host, lowercase and without its port. */
export function requestHost(headers: Headers | undefined): string | undefined {
    const host = headers?.get("host")?.trim().toLowerCase();
    return host ? host.replace(/:\d+$/, "") || undefined : undefined;
}

/**
 * The language a request or job is for: the request's Payload locale when
 * the site has localization, otherwise the configured one.
 */
export function resolveLocale(context: {
    payload: Payload;
    locale?: string | null;
}): string {
    const { locale } = context;
    return locale && locale !== "all"
        ? locale
        : getOptions(context.payload.config).locale;
}

const DEVELOPMENT_SITE_URL = "http://localhost:3000";

/**
 * The public address of the resort's site, without a trailing slash: the
 * one its directory gives, else the configured one.
 */
export function resolveSiteUrl(context: {
    payload: Payload;
    resort?: Resort;
}): string {
    return (
        context.resort?.siteUrl ??
        getOptions(context.payload.config).siteUrl ??
        DEVELOPMENT_SITE_URL
    );
}

/**
 * The live data for the resort a request or job is for, in its language.
 * A page that reads it is cached no longer than the data is (see
 * `liveCache.ts`); `timeZone` is the resort's, from its site settings,
 * when its directory doesn't know it. A `job`'s reads (a sync, seeding)
 * say nothing about the page being rendered: one that runs as Payload
 * starts can be inside the first page's render.
 */
export async function resortData(
    context: ResortContext & {
        locale?: string | null;
        timeZone?: string | null;
        job?: boolean;
    }
): Promise<{
    resort: Resort;
    source: DataSource;
    data: ResortData;
}> {
    const { dataSource, cache } = getOptions(context.payload.config);
    const resort = await resolveResort(context);
    const { locale } = context;
    const pushes = await pushesChanges(dataSource, resort);
    const plan = cachePlan({
        slug: resort.slug,
        timeZone: knownTimeZone(resort.timezone ?? context.timeZone),
        pushesChanges: pushes,
        lifetimes: cache,
        // Only changes the source tells the site of move it.
        version:
            pushes && cache.versions
                ? await liveVersion(context.payload, resort.slug)
                : undefined,
    });
    const data = dataSource.connect(resort, {
        cache: plan.fetch,
        // The request's language, else the resort's own.
        locale:
            locale && locale !== "all"
                ? locale
                : (resort.locale ?? resolveLocale(context)),
        attributionRequired: (required) =>
            recordAttribution(context.payload, resort, required),
    });
    return {
        resort,
        source: dataSource,
        data: traceResortData(
            dataSource.connected === false || context.job
                ? data
                : withLifetimes(data, plan),
            resort,
            dataSource.name
        ),
    };
}

/**
 * Whether the source tells the site when `resort`'s data changes. Asking
 * can fail (a lookup); the data is then cached as though it doesn't.
 */
async function pushesChanges(
    source: DataSource,
    resort: Resort
): Promise<boolean> {
    try {
        return (await source.pushesChanges?.(resort)) === true;
    } catch {
        return false;
    }
}
