import type {
    CollectionAfterChangeHook,
    CollectionAfterDeleteHook,
    CollectionBeforeChangeHook,
    CollectionSlug,
    PayloadRequest,
} from "payload";

import {
    getOptions,
    resolveResort,
    siteSegment,
    type CacheChange,
    type CacheChangeReason,
    type Resort,
    type ResortContext,
} from "./options.ts";
import { resortTag, type LiveFacet } from "./liveCache.ts";
import { inLocale, ownLanguage } from "./localization.ts";
import { publicRoute, routePath } from "./routing.ts";
import { findSettings, SITE_SETTINGS } from "./settings.ts";

/**
 * In a request's context, skips clearing the cache on each write: for
 * writes to a site that's being made, which clear it once when done.
 */
export const SKIP_REVALIDATE = "mtncmsSkipRevalidate";

function skipped(req: PayloadRequest): boolean {
    return req.context?.[SKIP_REVALIDATE] === true;
}

/**
 * What visitors see of a document: its own row, which saving a draft
 * leaves alone (Payload saves the draft as a version). Its status and slug
 * in every language, as JSON, for comparing; whether it's published in
 * any (a collection without drafts always is).
 */
interface Visible {
    updatedAt: unknown;
    status: string;
    slug: string;
    published: boolean;
}

function isPublished(status: unknown): boolean {
    if (status == null) return true;
    if (typeof status === "object") {
        return Object.values(status).some((value) => value === "published");
    }
    return status === "published";
}

/** In a request's context: each document's `Visible`, before its save. */
const VISIBLE_BEFORE = "mtncmsVisibleBefore";

async function visibleRow(
    req: PayloadRequest,
    collection: string,
    id: string | number
): Promise<Visible | undefined> {
    const row = (await req.payload.db.findOne({
        collection: collection as CollectionSlug,
        where: { id: { equals: id } },
        locale: "all",
        req,
    })) as { updatedAt?: unknown; _status?: unknown; slug?: unknown } | null;
    if (!row) return undefined;
    return {
        updatedAt: row.updatedAt,
        status: JSON.stringify(row._status ?? null),
        slug: JSON.stringify(row.slug ?? null),
        published: isPublished(row._status),
    };
}

/**
 * Remembers what visitors see of a document before it's saved, so its
 * save (`visibleChange()`) can tell what changed for them: nothing, for a
 * draft.
 */
export const rememberVisible: CollectionBeforeChangeHook = async ({
    collection,
    data,
    operation,
    originalDoc,
    req,
}) => {
    const id = (originalDoc as { id?: string | number } | undefined)?.id;
    if (operation !== "update" || id == null || skipped(req)) return data;
    req.context ??= {};
    const seen = ((req.context[VISIBLE_BEFORE] as
        Record<string, Visible | undefined> | undefined) ??= {});
    seen[`${collection.slug}:${id}`] = await visibleRow(
        req,
        collection.slug,
        id
    );
    return data;
};

/**
 * What a save changed for visitors: `none` for a draft's, or for a
 * document they couldn't see before or after; `links` when links to it
 * change, as they show its slug, and only when it's published (it was
 * published or unpublished, or its slug changed); otherwise `content`.
 * Without what `rememberVisible()` saw (a new document), `content` when
 * it's visible.
 */
export async function visibleChange(
    req: PayloadRequest,
    collection: string,
    doc: { id?: unknown; _status?: unknown }
): Promise<"none" | "content" | "links"> {
    const id = doc.id as string | number | undefined;
    const seen = req.context?.[VISIBLE_BEFORE] as
        Record<string, Visible | undefined> | undefined;
    const key = `${collection}:${id}`;
    if (id == null || !seen || !(key in seen)) {
        return isPublished(doc._status) ? "content" : "none";
    }
    const before = seen[key];
    const after = await visibleRow(req, collection, id);
    if (!before || !after) return "links";
    // Payload didn't write the document itself: a draft.
    if (after.updatedAt === before.updatedAt) return "none";
    if (!before.published && !after.published) return "none";
    if (after.status !== before.status || after.slug !== before.slug) {
        return "links";
    }
    return "content";
}

/** The site path a page's slug lives at. */
export function pagePath(slug: string | null | undefined): string {
    return !slug || slug === "home" ? "/" : `/${slug}`;
}

/**
 * Where each content type's own pages live. The starter site's routes
 * (`app/(frontend)/[site]/[lang]/news/[slug]` and so on) use the same
 * segments.
 */
export const CONTENT_PATHS = {
    news: "news",
    events: "events",
    amenities: "amenities",
    programs: "programs",
    jobs: "jobs",
} as const;

export type ContentCollection = keyof typeof CONTENT_PATHS;

export function contentPath(
    collection: ContentCollection,
    slug: string | null | undefined
): string {
    return `/${CONTENT_PATHS[collection]}/${slug ?? ""}`;
}

/**
 * Clears the cache of a route on the resort's site, e.g. "/en/trail-map":
 * pages render under the site's segment (`siteSegment()`), so another
 * resort's are left alone.
 *
 * Next.js only allows revalidation inside its own runtime; scripts such as
 * migrations and seeding run outside it, where there is no cache to clear.
 */
export async function revalidate(
    context: ResortContext,
    path: string,
    reason?: CacheChangeReason
) {
    const resort = await resolveResort(context);
    const segment = siteSegment(context.payload, resort);
    await clearCache(context, resort, {
        paths: [[`/${segment}${path}`]],
        reason,
    });
}

/**
 * Clears every page of the resort's site, in every language, and what they
 * read, by the resort's tag (`resortTag()`), which each carries. Not by
 * its layouts' paths: Next.js tags a page with its route's layouts
 * (`/[site]/[lang]`), not its address's, so those match nothing.
 */
export async function revalidateWholeSite(
    context: ResortContext,
    reason?: CacheChangeReason
) {
    const resort = await resolveResort(context);
    await clearCache(context, resort, {
        tags: [resortTag(resort.slug)],
        reason,
    });
}

/**
 * Expires `tags` at once, e.g. the pages that show what a resort's data
 * source says changed (`facetTag()`, `liveTag()`): they render again on
 * their next request, which waits for them. `facets` are what changed of
 * the report, for `onRevalidate`. Resolves to whether `onRevalidate` took
 * it too (true without one).
 */
export async function expireTags(
    context: ResortContext,
    resort: Resort,
    tags: string[],
    facets?: LiveFacet[]
): Promise<boolean> {
    return clearCache(context, resort, { tags, facets, reason: "data" });
}

/**
 * Clears `paths` and `tags` from this server's cache, then tells the
 * config's `onRevalidate`, e.g. to clear the deployment's other servers
 * too. Resolves to whether `onRevalidate` took it (true without one, or
 * outside Next.js); never fails.
 */
async function clearCache(
    context: ResortContext,
    resort: Resort,
    {
        paths = [],
        tags = [],
        facets,
        reason,
    }: Partial<Omit<CacheChange, "resort">>
): Promise<boolean> {
    try {
        const next = (await import("next/cache.js")) as {
            revalidatePath(path: string, type?: "layout" | "page"): void;
            revalidateTag(tag: string, profile?: { expire: number }): void;
        };
        for (const [path, type] of paths) next.revalidatePath(path, type);
        for (const tag of tags) next.revalidateTag(tag, { expire: 0 });
    } catch {
        // Not running inside Next.js: there's no cache to clear.
        return true;
    }
    const { onRevalidate } = getOptions(context.payload.config);
    try {
        await onRevalidate?.({
            resort,
            paths,
            tags,
            ...(facets && { facets }),
            ...(reason && { reason }),
        });
        return true;
    } catch (error) {
        // This server's cache is cleared, and the change saved.
        context.payload.logger.error(
            { err: error, paths, tags },
            "onRevalidate failed"
        );
        return false;
    }
}

/**
 * Whether a page is a season's home page, which every page's season
 * switcher links to. With only a summer one, winter's is the home page.
 */
async function isSeasonHomePage(
    req: PayloadRequest,
    doc: { id?: unknown; slug?: unknown } | undefined
) {
    const settings = await findSettings<{
        seasons?: Record<string, unknown> | null;
    }>(req, SITE_SETTINGS, { depth: 0, req });
    const { winterHomePage, summerHomePage } = settings.seasons ?? {};
    if (
        doc?.slug === "home" &&
        summerHomePage != null &&
        winterHomePage == null
    ) {
        return true;
    }
    return [winterHomePage, summerHomePage].some(
        (homePage) => homePage != null && String(homePage) === String(doc?.id)
    );
}

/**
 * A page in every language: its text in one falls back to the site's own,
 * so a change can show in any of them. Each is rendered at its language's
 * route, e.g. "/fr/plan-des-pistes" and "/en/trail-map". A draft's save
 * clears nothing; publishing, unpublishing or a new slug clears every
 * page, as links to it change.
 */
export const revalidatePage: CollectionAfterChangeHook = async ({
    collection,
    doc,
    req,
}) => {
    if (skipped(req)) return doc;
    const change = await visibleChange(req, collection.slug, doc);
    if (change === "none") return doc;
    if (change === "links") {
        await revalidateWholeSite(req, "links");
        return doc;
    }
    if (await isSeasonHomePage(req, doc)) {
        await revalidateWholeSite(req, "content");
        return doc;
    }
    const { localization } = req.payload.config;
    if (!localization) {
        await revalidate(req, pagePath(doc.slug), "content");
        return doc;
    }
    // Untranslated pages fall back to the resort's own language's slug.
    const own = await ownLanguage(req);
    const { slug } = (await inLocale(req, () =>
        req.payload.findByID({
            collection: "pages" as CollectionSlug,
            id: doc.id,
            locale: "all",
            depth: 0,
            select: { slug: true } as never,
            req,
            overrideAccess: true,
        })
    )) as { slug?: Record<string, string | null | undefined> | null };
    for (const language of localization.localeCodes) {
        const path = pagePath(slug?.[language] || slug?.[own]);
        await revalidate(req, routePath(path, language), "content");
    }
    return doc;
};

/** A deleted page may be linked from anywhere, in any language. */
export const revalidateDeletedPage: CollectionAfterDeleteHook = async ({
    doc,
    req,
}) => {
    await revalidateWholeSite(req, "links");
    return doc;
};

/**
 * A public address's route, e.g. a redirect's "/old-page", rendered at
 * "/en/old-page" on an English site.
 */
export async function revalidatePublicPath(req: PayloadRequest, path: string) {
    const { localization } = req.payload.config;
    // A redirect: the address now leads elsewhere, or no longer does.
    if (!localization) return revalidate(req, path, "links");
    // The resort's own language is at its site's root.
    const own = (await resolveResort(req)).locale ?? localization.defaultLocale;
    const route = publicRoute(path, own);
    if ("rewrite" in route) await revalidate(req, route.rewrite, "links");
}

/** The settings, header and footer appear on every page. */
export const revalidateSite: CollectionAfterChangeHook = async ({
    doc,
    req,
}) => {
    if (skipped(req)) return doc;
    await revalidateWholeSite(req, "content");
    return doc;
};

/**
 * News, events, amenities, programs, products and jobs also appear in
 * list blocks on any page, so a change refreshes the whole site; a draft's
 * save, nothing.
 */
export const revalidateContent: CollectionAfterChangeHook = async ({
    collection,
    doc,
    req,
}) => {
    if (skipped(req)) return doc;
    const change = await visibleChange(req, collection.slug, doc);
    if (change === "none") return doc;
    await revalidateWholeSite(req, change);
    return doc;
};

export const revalidateDeletedContent: CollectionAfterDeleteHook = async ({
    doc,
    req,
}) => {
    await revalidateWholeSite(req, "links");
    return doc;
};
