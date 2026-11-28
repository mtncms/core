/**
 * Which language a public address is in. The site's own language has its
 * pages at the root (/trail-map); each other one under its code
 * (/fr/plan-des-pistes). The app renders every page under its site and
 * language (`app/(frontend)/[site]/[lang]`), so the proxy rewrites every
 * address there.
 *
 * Free of Payload and the dictionaries, for the proxy.
 */

import { LANGUAGES } from "./i18n/languages.ts";

/**
 * Where a site's pages are rendered and cached: under its resort's slug on
 * a deployment serving several (`/summit-peak/en/trail-map`), and under this
 * on one with a single resort. The proxy rewrites visitors' addresses
 * there; they never see it.
 */
export const ONE_SITE = "site";

/**
 * Addresses MtnCMS never uses: hosting in front of the site serves its own
 * things under /_mtn/, so no page or redirect can be there.
 */
export const RESERVED_PREFIX = "/_mtn";

/**
 * Every prefix no page or redirect can be under: `RESERVED_PREFIX`, and
 * /_mtncms/, where a deployment serves its own routes (a hosting
 * platform's calls, its health check).
 */
export const RESERVED_PREFIXES = [RESERVED_PREFIX, "/_mtncms"] as const;

/**
 * The files a site serves at its root, beside its pages. Each is a route
 * of its own that finds its site from the request, never a page.
 */
export const SITE_FILES = [
    "/sitemap.xml",
    "/robots.txt",
    "/favicon.ico",
    "/apple-touch-icon.png",
] as const;

/**
 * Where the preview routes are (`PREVIEW_ROUTES`), which no page or
 * redirect can be under.
 */
export const PREVIEW_PREFIX = "/next";

/**
 * The site's preview routes. The starter site's
 * `app/(frontend)/next/preview` and `next/exit-preview` handle them.
 */
export const PREVIEW_ROUTES = [
    `${PREVIEW_PREFIX}/preview`,
    `${PREVIEW_PREFIX}/exit-preview`,
] as const;

/**
 * Whether a path is one of the site's own routes beside its pages, which
 * the proxy leaves as they are: `SITE_FILES` and the preview routes, only
 * those: anything else under /next/ would reach the pages' `[site]` route
 * as a site named "next". Payload's admin and API, and Next.js's build
 * output (`/_next/`), aren't pages either; the proxy handles those itself.
 */
export function isSiteRoute(path: string): boolean {
    return (
        (SITE_FILES as readonly string[]).includes(path) ||
        (PREVIEW_ROUTES as readonly string[]).includes(path)
    );
}

/** A resort's slug: its site's route segment, and its subdomain. */
export const RESORT_SLUG = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/;

/**
 * Slugs no resort's site can have: as the first segment of the pages'
 * route, each would be another route's address.
 */
export const RESERVED_SLUGS: readonly string[] = [
    PREVIEW_PREFIX.slice(1),
    "api",
    "admin",
    ONE_SITE,
];

/** Whether `slug` can be a resort's site's (`RESORT_SLUG`, not reserved). */
export function isSiteSlug(slug: string): boolean {
    return RESORT_SLUG.test(slug) && !RESERVED_SLUGS.includes(slug);
}

/**
 * The reserved prefix a path is under ("/_mtn" for "/_mtn/status",
 * "/_mtncms" for "/_mtncms"), or undefined.
 */
export function reservedPrefix(path: string): string | undefined {
    return RESERVED_PREFIXES.find(
        (prefix) => path === prefix || path.startsWith(`${prefix}/`)
    );
}

/** Whether a path is under one of `RESERVED_PREFIXES`. */
export function isReservedPath(path: string): boolean {
    return reservedPrefix(path) !== undefined;
}

/** The language a locale's content is in: "fr-CA" → "fr". */
export function languageOf(locale: string): string {
    return locale.split("-")[0]!.toLowerCase();
}

/**
 * Every language content can be written in: MtnCMS's own, and the site's
 * (`locale`'s) if it's another.
 */
export function contentLanguages(locale: string): readonly string[] {
    const own = languageOf(locale);
    return LANGUAGES.includes(own) ? LANGUAGES : [...LANGUAGES, own];
}

/** "/trail-map" in French: "/fr/trail-map"; in the site's language, as is. */
export function localizePath(
    path: string,
    language: string,
    defaultLanguage: string
): string {
    if (language === defaultLanguage) return path;
    return path === "/" ? `/${language}` : `/${language}${path}`;
}

/** Where the app renders a path in a language: "/fr/trail-map", "/en". */
export function routePath(path: string, language: string): string {
    return path === "/" ? `/${language}` : `/${language}${path}`;
}

export type PublicRoute =
    { language: string; rewrite: string } | { redirect: string };

/**
 * How the proxy serves a public path on a site in `locale`: rewritten to
 * the app's route for its language, or, for the site's own language with
 * its code in front, redirected to the address without it.
 */
export function publicRoute(pathname: string, locale: string): PublicRoute {
    const own = languageOf(locale);
    const [, first = "", ...rest] = pathname.split("/");
    if (first === own) {
        // Never "//host" or "/\host", which an address reads as another site.
        return { redirect: `/${rest.join("/").replace(/^[/\\]+/, "")}` };
    }
    if (contentLanguages(locale).includes(first)) {
        return { language: first, rewrite: pathname };
    }
    return { language: own, rewrite: routePath(pathname, own) };
}

/**
 * The locale to format a language's pages in, keeping the site's region:
 * a de-CH site's French pages are fr-CH.
 */
export function localeFor(language: string, siteLocale: string): string {
    if (languageOf(siteLocale) === language) return siteLocale;
    const { region } = new Intl.Locale(siteLocale);
    return region ? `${language}-${region}` : language;
}
