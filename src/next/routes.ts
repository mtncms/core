/**
 * The site's routes beside its pages (`SITE_FILES` and the preview
 * routes), each for its route file's `GET` or default export, imported
 * from the site's `src/site.ts` (see `defineSite()`):
 *
 *   app/(frontend)/next/preview/route.ts       export { previewRoute as GET }
 *   app/(frontend)/next/exit-preview/route.ts  export { exitPreviewRoute as GET }
 *   app/favicon.ico/route.ts                   export { faviconRoute as GET }
 *   app/apple-touch-icon.png/route.ts          export { appleTouchIconRoute as GET }
 *   app/sitemap.ts                             export { sitemapRoute as default }
 *   app/robots.ts                              export { robotsRoute as default }
 *
 * Each reads the request first, so it runs per request, never during the
 * build, which would open the database.
 */
import { REST_GET } from "@payloadcms/next/routes";
import type { MetadataRoute } from "next";
import { cookies, draftMode } from "next/headers";
import { redirect } from "next/navigation";
import { connection, type NextRequest } from "next/server";

import {
    parseSeason,
    PREVIEW_SEASON_COOKIE,
    previewRedirectPath,
} from "../preview.ts";
import { PREVIEW_PREFIX } from "../routing.ts";
import {
    absoluteUrl,
    missingIconResponse,
    siteIcon,
    siteIconResponse,
    sitemapEntries,
} from "../render/seo.ts";
import { getRequestSite, siteOptions, sitePayload } from "./site.ts";

/**
 * Turns on draft mode for a signed-in editor and shows them a page:
 * `?path=/news/new-lift` from the admin's Preview button and Live Preview,
 * or `?season=summer` from the preview bar, which returns to the same page.
 */
export async function previewRoute(request: NextRequest) {
    // Per request: the build would otherwise run it, opening the database.
    await connection();
    const payload = await sitePayload();
    const { searchParams, pathname, search } = request.nextUrl;
    const { user } = await payload.auth({ headers: request.headers });
    if (!user) {
        const login = `${payload.config.routes.admin}/login`;
        redirect(`${login}?redirect=${encodeURIComponent(pathname + search)}`);
    }

    (await draftMode()).enable();
    const season = parseSeason(searchParams.get("season"));
    if (season) {
        (await cookies()).set(PREVIEW_SEASON_COOKIE, season, {
            httpOnly: true,
            sameSite: "lax",
            path: "/",
        });
    }
    redirect(
        previewRedirectPath(
            request.url,
            searchParams.get("path"),
            request.headers.get("referer")
        )
    );
}

/** Turns draft mode off and returns to the page the editor was on. */
export async function exitPreviewRoute(request: NextRequest) {
    (await draftMode()).disable();
    (await cookies()).delete(PREVIEW_SEASON_COOKIE);
    redirect(
        previewRedirectPath(
            request.url,
            request.nextUrl.searchParams.get("path"),
            request.headers.get("referer")
        )
    );
}

/** The site's favicon, as it was uploaded (`siteIconRoute()`). */
export function faviconRoute(): Promise<Response> {
    return siteIconRoute("favicon");
}

/**
 * The site's home screen icon, as it was uploaded, for iOS when a page
 * doesn't say where it is.
 */
export function appleTouchIconRoute(): Promise<Response> {
    return siteIconRoute("apple");
}

/**
 * The site's favicon (`/favicon.ico`) or home screen icon
 * (`/apple-touch-icon.png`), for browsers and apps that ask for them there
 * rather than reading the page's `<link>`s: the upload `siteIcon()` picks,
 * as it was uploaded (`siteIconResponse()`). Read on each request, for the
 * request's site; "not found" without one.
 */
export async function siteIconRoute(
    kind: "favicon" | "apple"
): Promise<Response> {
    const { context, payload } = await getRequestSite();
    const icon = siteIcon(context, kind);
    if (!icon?.url) return missingIconResponse();
    const file = await readUpload(
        new URL(icon.url, `${context.siteUrl}/`),
        new URL(context.siteUrl).origin,
        payload.config.routes.api
    );
    return siteIconResponse(icon.mimeType, file);
}

let payloadRoute: ReturnType<typeof REST_GET> | undefined;

/**
 * An upload's file. One the site serves through Payload (local files, a
 * bucket without a public address) is read from Payload's route in place,
 * not fetched from the site's own address, which a server may not reach;
 * any other (a bucket's or a CDN's) is fetched.
 */
async function readUpload(
    address: URL,
    siteOrigin: string,
    api: string
): Promise<Response> {
    if (
        address.origin === siteOrigin &&
        address.pathname.startsWith(`${api}/`)
    ) {
        const slug = address.pathname
            .slice(api.length + 1)
            .split("/")
            .map(decodeURIComponent);
        payloadRoute ??= REST_GET(siteOptions().config);
        return payloadRoute(new Request(address), {
            params: Promise.resolve({ slug }),
        });
    }
    return fetch(address);
}

/**
 * The sitemap. Crawlers fetch it rarely, and it's two small queries; a CDN
 * keeps it an hour (`withMtnCMS()`'s headers).
 */
export async function sitemapRoute(): Promise<MetadataRoute.Sitemap> {
    return sitemapEntries((await getRequestSite()).context);
}

/** robots.txt; a CDN keeps it a day (`withMtnCMS()`'s headers). */
export async function robotsRoute(): Promise<MetadataRoute.Robots> {
    const { context, payload } = await getRequestSite();
    return {
        rules: {
            userAgent: "*",
            // Uploaded images stay crawlable for search and link previews.
            allow: `${payload.config.routes.api}/images/file/`,
            disallow: [
                payload.config.routes.admin,
                `${payload.config.routes.api}/`,
                `${PREVIEW_PREFIX}/`,
            ],
        },
        sitemap: absoluteUrl(context, "/sitemap.xml"),
    };
}
