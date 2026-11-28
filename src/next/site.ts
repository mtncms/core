/**
 * A site's pages on Next.js's App Router, rendered under its site and
 * language (`app/(frontend)/[site]/[lang]`, which the proxy rewrites every
 * address to; see `siteProxy()`).
 *
 * How pages are cached (Next.js's Cache Components, which `withMtnCMS()`
 * turns on): each route reads the request first, outside any cache, with
 * `previewState()`, then renders in a `"use cache"` function or component,
 * given what it read. Everything that function reads (Payload, the
 * resort's live data) is cached with the page, for as long as MtnCMS says
 * (the render context declares it), so the page is cacheable. A read
 * outside one would make the page dynamic, which no CDN keeps. Draft
 * previews skip every cache.
 */
import { cookies, draftMode, headers } from "next/headers";
import { notFound } from "next/navigation";
import {
    getPayload,
    type AuthenticatedUser,
    type Payload,
    type SanitizedConfig,
} from "payload";
import { cache } from "react";

import { resolveResort, resortForSite, type Resort } from "../options.ts";
import { parseSeason, PREVIEW_SEASON_COOKIE } from "../preview.ts";
import type { BlockRenderers } from "../render/blocks.tsx";
import { getRenderContext, type RenderContext } from "../render/context.ts";

export interface SiteOptions {
    /** The site's Payload config: `@payload-config`. */
    config: SanitizedConfig | Promise<SanitizedConfig>;
    /** How the site's own blocks render (`defineBlockRenderers()`). */
    blocks?: BlockRenderers;
    /**
     * The root layout's params, from `next/root-params`: `site`, the
     * route's `[site]`, and `lang`, its `[lang]`. Not-found pages get no
     * route params, and read them there.
     */
    rootParams: {
        site: () => Promise<string | undefined>;
        lang: () => Promise<string | undefined>;
    };
}

/**
 * A signed-in editor previewing drafts, and the season they preview; null
 * for everyone else. Read from the request, so outside any cache, and
 * passed into the cached render.
 */
export interface Preview {
    user: AuthenticatedUser;
    season?: "winter" | "summer";
}

/** Payload, the render context and, while previewing drafts, the editor. */
export interface Site {
    payload: Payload;
    context: RenderContext;
    previewUser: AuthenticatedUser | null;
}

/** A route's `lang`. */
export type LangParams = { lang: string };

/**
 * The site `next build` prerenders each route for, as Cache Components
 * needs one: no resort's, so the build never opens the database. Its pages
 * are "not found". Routes return it from `generateStaticParams()`.
 *
 * Return no real site's: with Partial Prefetching, a page of a site the
 * build prerendered can be sent as a shell whose content streams in after
 * its headers, which a CDN shouldn't keep. For a site it didn't, Next.js
 * renders the page whole first.
 */
export const BUILD_SITE = "_mtncms-build";

export const BUILD_PARAMS = { site: BUILD_SITE, lang: "en" };

/**
 * The site's options, set by `defineSite()`, for the routes' cached
 * functions: a `"use cache"` function can't close over them (a config and
 * renderers aren't values a cache key can hold), so they're kept here, on
 * `globalThis` in case a bundle has this module more than once.
 */
const SITE = Symbol.for("mtncms.site");

type WithSite = typeof globalThis & { [SITE]?: SiteOptions };

export function siteOptions(): SiteOptions {
    const options = (globalThis as WithSite)[SITE];
    if (!options) {
        throw new Error(
            "MtnCMS: the site isn't defined. Call defineSite() in src/site.ts, and import the routes' helpers from there."
        );
    }
    return options;
}

/**
 * The site's helpers for its routes, from its Payload config, its own
 * blocks' renderers and its root params. Call it once, in `src/site.ts`,
 * and import what routes need from there, so it has run before they do:
 *
 *   import config from "@payload-config";
 *   import { defineSite } from "@mtncms/core/next";
 *   import { lang, site } from "next/root-params";
 *
 *   export const { getSite, previewState } = defineSite({
 *       config,
 *       blocks: siteRenderers,
 *       rootParams: { site, lang },
 *   });
 */
export function defineSite(options: SiteOptions) {
    (globalThis as WithSite)[SITE] = options;
    return { previewState, getSite, findSite, getRequestSite };
}

/**
 * The editor previewing drafts, or null. Draft mode alone isn't enough to
 * see drafts: its cookie outlives a sign-out, so the editor is checked on
 * every preview request.
 */
export async function previewState(): Promise<Preview | null> {
    if (!(await draftMode()).isEnabled) return null;
    const payload = await sitePayload();
    const { user } = await payload.auth({ headers: await headers() });
    if (!user) return null;
    const season = parseSeason(
        (await cookies()).get(PREVIEW_SEASON_COOKIE)?.value
    );
    return season ? { user, season } : { user };
}

/**
 * Payload, the render context in a language and, while a signed-in editor
 * previews drafts, that editor. For cached functions: it reads no request
 * data. The site is the route's `[site]`, `lang` its language; without it,
 * the site's own. A site or a language that isn't one is "not found".
 */
export const getSite = cache(
    async (lang: string | undefined, preview: Preview | null): Promise<Site> =>
        (await findSite(lang, preview)) ?? notFound()
);

/**
 * As `getSite()`, but undefined rather than "not found", for the
 * not-found page itself.
 */
export const findSite = cache(
    async (
        lang: string | undefined,
        preview: Preview | null
    ): Promise<Site | undefined> => {
        const slug = await siteOptions().rootParams.site();
        if (!slug || slug === BUILD_SITE) return undefined;
        const payload = await sitePayload();
        const resort = await resortForSite(payload, slug);
        return resort ? siteFor(payload, resort, lang, preview) : undefined;
    }
);

/**
 * The site the request was sent to, for routes outside the pages' layout
 * (the sitemap, robots.txt, the icons), which get no `[site]`. They read
 * the request first, so they render per request, never during the build.
 */
export const getRequestSite = cache(async (): Promise<Site> => {
    const requestHeaders = await headers();
    const payload = await sitePayload();
    return (
        (await siteFor(
            payload,
            await resolveResort({ payload, headers: requestHeaders }),
            undefined,
            null
        )) ?? notFound()
    );
});

export async function sitePayload(): Promise<Payload> {
    return getPayload({ config: siteOptions().config });
}

async function siteFor(
    payload: Payload,
    resort: Resort,
    lang: string | undefined,
    preview: Preview | null
): Promise<Site | undefined> {
    const context = await getRenderContext(payload, {
        resort,
        season: preview?.season,
        language: lang,
        blocks: siteOptions().blocks,
        // Visitors' pages may read the database's replica, when it has
        // one; an editor previewing drafts reads what they saved.
        replica: !preview,
    });
    return context && { payload, context, previewUser: preview?.user ?? null };
}
