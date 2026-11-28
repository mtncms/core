import type { Metadata, MetadataRoute } from "next";
import type { CollectionSlug } from "payload";

import pkg from "@mtncms/core/package.json" with { type: "json" };

import { trackingValue } from "../analytics.ts";
import { appStoreId, googlePlayId } from "../apps.ts";
import { linkableCollections } from "../fields/links.ts";
import {
    contentPath,
    pagePath,
    type ContentCollection,
} from "../revalidate.ts";
import {
    mediaDoc,
    seasonHomePages,
    type MediaDoc,
    type RenderContext,
} from "./context.ts";
import { publishedLanguages } from "../localization.ts";
import { languageOf, localizePath } from "../routing.ts";
import { isJobOpen } from "./lists.ts";

/** The SEO plugin's fields on a page or document. */
export interface SeoMeta {
    title?: string | null;
    description?: string | null;
    image?: MediaDoc | string | number | null;
}

export interface SeoInput {
    /**
     * The page's path on the site, e.g. "/news/opening-day", without its
     * language's prefix.
     */
    path: string;
    /**
     * Its path in each language it's published in, for search engines
     * and the language switcher (see `alternatePaths`). Without them, it's
     * at `path` in every language. Without the page's own, it's shown in
     * the site's own language, whose page is its canonical address.
     */
    alternates?: Record<string, string>;
    /** The document's title. Leave out for the home page: the site name. */
    title?: string | null;
    /** Its excerpt or summary, when there's no SEO description. */
    description?: string | null;
    /** Its image, when there's no SEO image. */
    image?: MediaDoc | string | number | null;
    /** An image URL to use after `image`, e.g. an amenity's live photo. */
    imageUrl?: string | null;
    meta?: SeoMeta | null;
    /** "article" for news articles. */
    type?: "website" | "article";
    publishedTime?: string | null;
}

/** A URL on the site, or a media URL, made absolute. */
export function absoluteUrl(
    context: Pick<RenderContext, "siteUrl">,
    url: string
): string {
    return new URL(url, `${context.siteUrl}/`).toString();
}

interface ShareImage {
    url: string;
    width?: number;
    height?: number;
    alt?: string;
}

/**
 * The sharing image for a page: the first of its images that's set, else
 * the site's sharing image.
 */
function shareImages(
    context: Pick<RenderContext, "siteUrl" | "settings">,
    images: SeoMeta["image"][] = [],
    imageUrl?: string | null
): ShareImage[] {
    const media = images.map(mediaDoc).find((image) => image?.url);
    if (media?.url) {
        return [
            {
                url: absoluteUrl(context, media.url),
                width: media.width ?? undefined,
                height: media.height ?? undefined,
                alt: media.alt || undefined,
            },
        ];
    }
    if (imageUrl) return [{ url: absoluteUrl(context, imageUrl) }];
    const site = mediaDoc(context.settings.shareImage);
    return site?.url ? shareImages(context, [site]) : [];
}

/**
 * How long a site's icons at its root (`/favicon.ico`,
 * `/apple-touch-icon.png`) may be kept, by browsers and CDNs alike: a day,
 * then a month more shown while a new copy is fetched. Nothing purges
 * them when an editor changes the icon, so a new one shows within a day.
 */
export const SITE_ICON_CACHE_CONTROL =
    "public, max-age=86400, stale-while-revalidate=2592000";

/**
 * How long a site's "no icon" at its root may be kept: an hour, then a
 * day more while it's asked again, so the many apps that ask for one
 * don't each reach the site, and an icon uploaded later shows soon.
 */
export const MISSING_ICON_CACHE_CONTROL =
    "public, max-age=3600, stale-while-revalidate=86400";

/** A site icon's "not found", kept as `MISSING_ICON_CACHE_CONTROL` says. */
export function missingIconResponse(): Response {
    return new Response(null, {
        status: 404,
        headers: { "Cache-Control": MISSING_ICON_CACHE_CONTROL },
    });
}

/**
 * The upload a site's icon is: the favicon, or for the home screen icon
 * (`apple`) the one uploaded for it, else the favicon. Only a PNG is a
 * home screen icon, as iOS takes no other kind. The original upload, not
 * a resized copy: those are WebP, and no smaller than an icon anyway.
 */
export function siteIcon(
    context: Pick<RenderContext, "settings">,
    kind: "favicon" | "apple"
): MediaDoc | undefined {
    const favicon = mediaDoc(context.settings.favicon);
    if (kind === "favicon") return favicon;
    return [mediaDoc(context.settings.appleTouchIcon), favicon].find(
        (icon) => icon?.mimeType === "image/png"
    );
}

/** Payload's, for an SVG it serves: an SVG opened on its own runs nothing. */
const SVG_POLICY = "script-src 'none'; frame-src 'none'; object-src 'none'";

/**
 * A site icon's response at its root address, from its upload's file
 * (`file`, however the site reads it): the bytes as they are, its type as
 * uploaded (`mimeType`), kept as long as `SITE_ICON_CACHE_CONTROL` says.
 * A file that's gone is "not found" (`missingIconResponse()`); one that
 * can't be read now isn't kept anywhere.
 */
export function siteIconResponse(
    mimeType: string | null | undefined,
    file: Response
): Response {
    if (!file.ok || !file.body) {
        void file.body?.cancel();
        if (file.status === 404) return missingIconResponse();
        return new Response(null, {
            status: 502,
            headers: { "Cache-Control": "no-store" },
        });
    }
    const type =
        mimeType ||
        file.headers.get("content-type") ||
        "application/octet-stream";
    const headers = new Headers({
        "Content-Type": type,
        "Cache-Control": SITE_ICON_CACHE_CONTROL,
    });
    // Not its length: a fetched file's may be its compressed one.
    for (const name of ["etag", "last-modified"]) {
        const value = file.headers.get(name);
        if (value) headers.set(name, value);
    }
    if (type.includes("svg")) {
        headers.set("Content-Security-Policy", SVG_POLICY);
    }
    return new Response(file.body, { headers });
}

/** The site's favicon and home screen icon (`siteIcon()`). */
function siteIcons(
    context: Pick<RenderContext, "siteUrl" | "settings">
): Metadata["icons"] {
    const favicon = siteIcon(context, "favicon");
    const apple = siteIcon(context, "apple");
    if (!favicon?.url && !apple?.url) return undefined;
    return {
        ...(favicon?.url ? { icon: absoluteUrl(context, favicon.url) } : {}),
        ...(apple?.url ? { apple: absoluteUrl(context, apple.url) } : {}),
    };
}

/**
 * Site-wide metadata for the layout: the title template, the address
 * relative URLs resolve against, icons, and defaults for sharing previews.
 */
export function siteMetadata(
    context: Pick<RenderContext, "siteUrl" | "settings" | "locale">
): Metadata {
    const siteName = context.settings.siteName ?? "";
    const images = shareImages(context);
    return {
        metadataBase: new URL(`${context.siteUrl}/`),
        generator: `MtnCMS ${pkg.version}`,
        title: { default: siteName, template: `%s · ${siteName}` },
        icons: siteIcons(context),
        openGraph: {
            siteName,
            type: "website",
            images,
            locale: openGraphLocale(context.locale),
        },
        twitter: { card: images.length ? "summary_large_image" : "summary" },
        verification: siteVerification(context.settings),
        ...appBanners(context.settings),
    };
}

/**
 * The tags that let phones offer the resort's app: Safari's Smart App
 * Banner, and its Google Play counterpart, which app banner scripts read.
 */
function appBanners(settings: RenderContext["settings"]): Metadata {
    const appId = appStoreId(settings.apps?.appStore);
    const packageName = googlePlayId(settings.apps?.googlePlay);
    return {
        ...(appId ? { itunes: { appId } } : {}),
        ...(packageName
            ? { other: { "google-play-app": `app-id=${packageName}` } }
            : {}),
    };
}

/** Google's and Bing's site ownership tags, from Site settings. */
function siteVerification(
    settings: RenderContext["settings"]
): Metadata["verification"] {
    const google = trackingValue(
        "googleSiteVerification",
        settings.googleSiteVerification
    );
    const bing = trackingValue(
        "bingSiteVerification",
        settings.bingSiteVerification
    );
    if (!google && !bing) return undefined;
    return {
        ...(google ? { google } : {}),
        ...(bing ? { other: { "msvalidate.01": bing } } : {}),
    };
}

/**
 * A page's title, description, canonical address and sharing preview.
 * Editors' SEO fields win; otherwise the document's own title, excerpt or
 * summary and image are used.
 */
export function seoMetadata(
    context: Pick<
        RenderContext,
        "siteUrl" | "settings" | "locale" | "languages" | "href"
    >,
    input: SeoInput
): Metadata {
    const siteName = context.settings.siteName ?? "";
    const title = input.meta?.title || input.title || undefined;
    const description =
        input.meta?.description || input.description || undefined;
    const images = shareImages(
        context,
        [input.meta?.image, input.image],
        input.imageUrl
    );
    const [own] = context.languages;
    const { alternates } = input;
    // Not published in this language, it's shown here in the site's own
    // (`findBySlug()`): search engines are pointed at that page.
    const original =
        alternates &&
        own &&
        !(languageOf(context.locale) in alternates) &&
        alternates[own];
    const url = absoluteUrl(
        context,
        original ? original : context.href(input.path)
    );
    const type = input.type ?? "website";
    const languages = alternates
        ? context.languages.filter((language) => language in alternates)
        : context.languages;
    // The site's own language's, for anyone else; none when the page
    // isn't in it.
    const anyoneElse = alternates ? own && alternates[own] : input.path;

    return {
        // Without a title, the layout's default (the site name) applies.
        ...(title ? { title } : {}),
        description,
        alternates: {
            canonical: url,
            // The page in each of the site's languages, and which to show
            // anyone else.
            ...(own && languages.length > 1
                ? {
                      languages: Object.fromEntries([
                          ...languages.map((language) => [
                              language,
                              absoluteUrl(
                                  context,
                                  localizePath(
                                      alternates?.[language] ?? input.path,
                                      language,
                                      own
                                  )
                              ),
                          ]),
                          ...(anyoneElse
                              ? [
                                    [
                                        "x-default",
                                        absoluteUrl(context, anyoneElse),
                                    ],
                                ]
                              : []),
                      ]),
                  }
                : {}),
        },
        // Next.js replaces, rather than merges, the layout's openGraph.
        openGraph: {
            title: title ?? siteName,
            description,
            url,
            siteName,
            images,
            locale: openGraphLocale(context.locale),
            ...(type === "article"
                ? {
                      type,
                      publishedTime: input.publishedTime ?? undefined,
                  }
                : { type }),
        },
        twitter: {
            card: images.length ? "summary_large_image" : "summary",
            title: title ?? siteName,
            description,
            images: images.map((image) => image.url),
        },
    };
}

/** Open Graph writes locales with an underscore: "fr_CA". */
function openGraphLocale(locale: string): string {
    return locale.replace("-", "_");
}

/**
 * A document's path in each of the site's languages it's published in,
 * from its slug in each, or `at` in every one (the home page is at "/").
 * A language it isn't published in is left out: its page there is not
 * found, so neither search engines nor the language switcher are sent to
 * it.
 */
export async function alternatePaths(
    context: Pick<RenderContext, "payload" | "languages" | "query">,
    collection: "pages" | ContentCollection,
    id: string | number,
    { at }: { at?: string } = {}
): Promise<Record<string, string>> {
    if (context.languages.length < 2) return {};
    const doc = (await context.payload.findByID({
        collection: collection as CollectionSlug,
        id,
        locale: "all",
        depth: 0,
        select: { slug: true, _status: true } as never,
        context: context.query.context,
        overrideAccess: true,
    })) as {
        slug?: Record<string, string | null | undefined> | null;
        _status?: unknown;
    };
    return Object.fromEntries(
        publishedLanguages(doc._status, context.languages).flatMap(
            (language) => {
                if (at) return [[language, at]];
                const slug = doc.slug?.[language];
                return slug ? [[language, pathOf(collection, slug)]] : [];
            }
        )
    );
}

/**
 * Every published page and document with a page of its own, for
 * `sitemap.xml`, in each of the site's languages it's published in, each
 * listing the others.
 * Closed jobs are left out; their pages stay up but say so.
 */
export async function sitemapEntries(
    context: Pick<
        RenderContext,
        "payload" | "siteUrl" | "settings" | "language" | "languages" | "query"
    >
): Promise<MetadataRoute.Sitemap> {
    const { payload, languages } = context;
    const [own = context.language] = languages;
    const now = new Date();
    const collections = linkableCollections();
    const url = (path: string, language: string) =>
        absoluteUrl(context, localizePath(path, language, own));

    const [lists, homePages] = await Promise.all([
        Promise.all(
            collections.map(async (collection) => {
                const { docs } = await payload.find({
                    collection,
                    // Without a user, access rules only allow published documents.
                    overrideAccess: false,
                    context: context.query.context,
                    depth: 0,
                    pagination: false,
                    locale: "all",
                    select: {
                        slug: true,
                        updatedAt: true,
                        _status: true,
                        ...(collection === "jobs" ? { closesAt: true } : {}),
                    } as never,
                });
                return (
                    docs as {
                        slug?: Record<string, string | null> | null;
                        updatedAt?: string;
                        _status?: unknown;
                        closesAt?: string | null;
                    }[]
                )
                    .filter(
                        (doc) =>
                            collection !== "jobs" ||
                            isJobOpen(doc, now, context.settings.timezone)
                    )
                    .flatMap((doc) => {
                        // Each language it's published in, at its slug there.
                        const paths = Object.fromEntries(
                            publishedLanguages(doc._status, languages).flatMap(
                                (language) => {
                                    const slug = doc.slug?.[language];
                                    return slug
                                        ? [[language, pathOf(collection, slug)]]
                                        : [];
                                }
                            )
                        ) as Record<string, string>;
                        const listed = Object.keys(paths);
                        const alternates =
                            listed.length > 1
                                ? {
                                      alternates: {
                                          languages: Object.fromEntries(
                                              listed.map((language) => [
                                                  language,
                                                  url(
                                                      paths[language]!,
                                                      language
                                                  ),
                                              ])
                                          ),
                                      },
                                  }
                                : {};
                        return listed.map((language) => ({
                            url: url(paths[language]!, language),
                            lastModified: doc.updatedAt,
                            ...alternates,
                        }));
                    });
            })
        ),
        seasonHomePages({ ...context, language: own }),
    ]);
    const entries = lists.flat();
    // The home page is also at its own address while it's a season's home
    // page, which shows it out of season.
    if (Object.values(homePages).some((page) => page.slug === "home")) {
        for (const language of languages) {
            const home = url("/", language);
            const page = entries.find((entry) => entry.url === home);
            if (page) entries.push({ ...page, url: url("/home", language) });
        }
    }
    return entries;
}

function pathOf(collection: CollectionSlug, slug: string | null | undefined) {
    return collection === "pages"
        ? pagePath(slug)
        : contentPath(collection as ContentCollection, slug);
}
