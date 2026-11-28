import type { CollectionAdminOptions, PayloadRequest } from "payload";

import { editorPath } from "./localization.ts";
import { contentPath, pagePath, type ContentCollection } from "./revalidate.ts";
import { PREVIEW_ROUTES } from "./routing.ts";
import type { Season } from "./seasons.ts";
import { siteOrigin } from "./siteOrigin.ts";

/** The site's preview routes (`PREVIEW_ROUTES`). */
export const [PREVIEW_ROUTE, EXIT_PREVIEW_ROUTE] = PREVIEW_ROUTES;

/** Remembers which season's content an editor is previewing. */
export const PREVIEW_SEASON_COOKIE = "mtncms-preview-season";

export type PreviewCollection = "pages" | ContentCollection;

/** Where a document is shown on the site. */
export function documentPath(collection: PreviewCollection, slug: string) {
    return collection === "pages"
        ? pagePath(slug)
        : contentPath(collection, slug);
}

/**
 * The Preview button and Live Preview pane for a collection whose documents
 * have their own pages. Both open the preview route, which turns on draft
 * mode for signed-in editors and then shows the document.
 */
export function previewAdmin(
    collection: PreviewCollection
): Pick<CollectionAdminOptions, "preview" | "livePreview"> {
    const url = async (data: Record<string, unknown>, req: PayloadRequest) =>
        typeof data.slug === "string" && data.slug
            ? previewUrl(
                  req,
                  await editorPath(req, documentPath(collection, data.slug))
              )
            : null;
    return {
        preview: (doc, { req }) => url(doc, req),
        livePreview: {
            url: ({ data, req }) => url(data, req),
            breakpoints: [
                { name: "mobile", label: "Mobile", width: 375, height: 667 },
                { name: "tablet", label: "Tablet", width: 768, height: 1024 },
                {
                    name: "desktop",
                    label: "Desktop",
                    width: 1440,
                    height: 900,
                },
            ],
        },
    };
}

/**
 * An absolute URL, since Live Preview posts messages to its origin. The
 * admin and the site are served by the same app. Not `req.origin`: behind a
 * proxy that ends TLS it's `http:`, which the admin's `frame-src` refuses.
 */
function previewUrl(req: PayloadRequest, path: string): string {
    return `${siteOrigin(req)}${PREVIEW_ROUTE}?path=${encodeURIComponent(path)}`;
}

// A path on this site: one slash, not `//host` or `/\host`, which browsers
// take for another site.
const SITE_PATH = /^\/(?![/\\])/;

/**
 * Where a preview route sends the editor: the `path` it was given, else the
 * page they came from. Only paths on this site, so the routes can't be used
 * to redirect anywhere else.
 */
export function previewRedirectPath(
    requestUrl: string,
    path: string | null | undefined,
    referer: string | null | undefined
): string {
    const origin = new URL(requestUrl).origin;
    const candidates = [
        // A path must be a path on this site, not a URL or `//host`.
        path && SITE_PATH.test(path) ? path : undefined,
        // A referer is a full URL, and must be on this site too.
        referer,
    ];
    for (const candidate of candidates) {
        if (!candidate) continue;
        let url: URL;
        try {
            url =
                candidate === path ? new URL(path, origin) : new URL(candidate);
        } catch {
            continue;
        }
        // The parsed path too: "/.//host" resolves to "//host".
        if (
            url.origin === origin &&
            SITE_PATH.test(url.pathname) &&
            url.pathname !== PREVIEW_ROUTE &&
            url.pathname !== EXIT_PREVIEW_ROUTE
        ) {
            return `${url.pathname}${url.search}`;
        }
    }
    return "/";
}

export function parseSeason(value: string | null | undefined) {
    return value === "winter" || value === "summer"
        ? (value as Season)
        : undefined;
}
