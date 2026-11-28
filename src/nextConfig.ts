/**
 * The Next.js config a MtnCMS site needs, for its `next.config.ts`. Loaded
 * by Node with the config, before anything is bundled: Node's built-ins
 * only, and nothing of Payload's or React's.
 */
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

import type { NextConfig } from "next";

import { PREVIEW_PREFIX, SITE_FILES } from "./routing.ts";

type Headers = Awaited<ReturnType<NonNullable<NextConfig["headers"]>>>;

export interface MtnNextOptions {
    /** The site's folder, where its package.json is. Default the working directory. */
    dir?: string;
    /**
     * Whether a CDN in front may keep the site's pages, as Next.js's
     * `Cache-Control` says (`s-maxage`). Only when something clears it on
     * a change: Vercel's does (it follows Next.js's cache), and a site
     * that purges its own CDN (with MtnCMS's `onRevalidate`) says so.
     * Otherwise a CDN would show a page from before a publish, or a lift
     * that's closed as open, until the page expired. By default, on Vercel
     * or when built with `CDN_CACHE_PAGES=true`.
     */
    cdnCachesPages?: boolean;
}

/**
 * `config` with what MtnCMS needs of Next.js, for a site's
 * `next.config.ts`, inside Payload's `withPayload()`:
 *
 * - Cache Components, which MtnCMS's caching is built on: pages render in
 *   `"use cache"` functions, and MtnCMS says how long each is kept
 *   (`cacheLife()`). A cache without its own `cacheLife()` is kept no
 *   longer than the default profile, and pages have none, so it's long:
 *   MtnCMS's lifetimes always shorten it.
 * - Partial Prefetching: links prefetch one shell per route rather than
 *   each page. A page's first visit still waits for the whole page, which
 *   is what a CDN should keep, as long as the build prerenders no real
 *   site's page (`BUILD_PARAMS`, from `@mtncms/core/next`). Next.js's dev
 *   overlay suggests reading `params` inside <Suspense>; that doesn't make
 *   pages stream, but leaves some of a page's content hidden until a
 *   script runs, so routes don't, and say so with `instant = false`.
 * - Security headers on every response, `Cache-Control` for the sitemap and
 *   robots.txt, and, unless a CDN may keep pages (`cdnCachesPages`),
 *   `CDN-Cache-Control: no-store` on pages; then the site's own headers.
 * - Uploads as images (`next/image`), the workspace's root for tracing and
 *   Turbopack, a file Payload's uploads need that tracing misses, and
 *   none of `pnpm dev`'s secret.
 *
 * What's in `config` wins, but for headers, which are added to, and the
 * default cache profile, which `config.cacheLife` may replace.
 */
export function withMtnCMS(
    config: NextConfig = {},
    { dir = process.cwd(), cdnCachesPages }: MtnNextOptions = {}
): NextConfig {
    const root = workspaceRoot(dir);
    const includes = uploadTypeFiles(dir);
    const siteHeaders = config.headers;
    const siteWebpack = config.webpack;

    return {
        poweredByHeader: false,
        outputFileTracingRoot: root,
        ...config,
        outputFileTracingIncludes: {
            ...config.outputFileTracingIncludes,
            ...(includes && {
                "/**": [
                    ...(config.outputFileTracingIncludes?.["/**"] ?? []),
                    includes,
                ],
            }),
        },
        // `pnpm dev`'s session secret (`DEVELOPMENT_SECRET_FILE`), which a
        // file read from the project's folder would otherwise trace into
        // the standalone server.
        outputFileTracingExcludes: {
            ...config.outputFileTracingExcludes,
            "/**": [
                ...(config.outputFileTracingExcludes?.["/**"] ?? []),
                "**/.mtncms-dev-secret",
            ],
        },
        transpilePackages: [
            ...new Set([...(config.transpilePackages ?? []), "@mtncms/core"]),
        ],
        images: {
            ...config.images,
            localPatterns: [
                ...(config.images?.localPatterns ?? []),
                { pathname: "/api/images/file/**" },
            ],
        },
        webpack: (webpackConfig, context) => {
            webpackConfig.resolve.extensionAlias = {
                ".cjs": [".cts", ".cjs"],
                ".js": [".ts", ".tsx", ".js", ".jsx"],
                ".mjs": [".mts", ".mjs"],
            };
            return siteWebpack
                ? siteWebpack(webpackConfig, context)
                : webpackConfig;
        },
        turbopack: { root, ...config.turbopack },
        cacheComponents: true,
        partialPrefetching: true,
        cacheLife: {
            default: { stale: 300, revalidate: 86_400, expire: 86_400 },
            ...config.cacheLife,
        },
        headers: async () => [
            ...mtncmsHeaders({ cdnCachesPages }),
            ...((await siteHeaders?.()) ?? []),
        ],
    };
}

/**
 * The headers `withMtnCMS()` sets: the security headers on every
 * response, how long the sitemap and robots.txt are kept, and whether a
 * CDN may keep pages. For a config that sets its own `headers()`.
 */
export function mtncmsHeaders({
    cdnCachesPages = cdnCachesPagesByDefault(),
}: Pick<MtnNextOptions, "cdnCachesPages"> = {}): Headers {
    return [
        { source: "/:path*", headers: SECURITY_HEADERS },
        ...SITE_FILE_HEADERS,
        ...(cdnCachesPages ? [] : NO_CDN_PAGES),
    ];
}

/** Read when Next.js asks for the headers, once the config is loaded. */
function cdnCachesPagesByDefault(): boolean {
    return (
        Boolean(process.env.VERCEL) || process.env.CDN_CACHE_PAGES === "true"
    );
}

const SECURITY_HEADERS = [
    // Only the site itself (the admin's Live Preview) can frame its pages.
    { key: "Content-Security-Policy", value: "frame-ancestors 'self'" },
    { key: "X-Frame-Options", value: "SAMEORIGIN" },
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    // No Strict-Transport-Security by default: it binds the resort's
    // domain to HTTPS in visitors' browsers for as long as it says, so
    // it's the resort's call. The site's proxy sets it at runtime
    // (`siteProxy()`'s `strictTransportSecurity`). The admin's Content
    // Security Policy is set per request there too.
];

/**
 * How long the sitemap and robots.txt may be kept, by browsers and CDNs
 * alike, in place of Next.js's `max-age=0` for them: they render on each
 * request, and nothing purges them, so the sitemap's kept an hour (a
 * page's change shows in it within one), robots.txt, which only names the
 * site's address, a day; each then shown a day or a week more while a new
 * copy is fetched. The icons say how long they're kept themselves
 * (`SITE_ICON_CACHE_CONTROL`).
 */
const SITE_FILE_HEADERS = [
    {
        source: "/sitemap.xml",
        headers: [
            {
                key: "Cache-Control",
                value: "public, max-age=3600, stale-while-revalidate=86400",
            },
        ],
    },
    {
        source: "/robots.txt",
        headers: [
            {
                key: "Cache-Control",
                value: "public, max-age=86400, stale-while-revalidate=604800",
            },
        ],
    },
];

/**
 * Tells a CDN not to keep pages (CDNs that follow RFC 9213's
 * `CDN-Cache-Control` read it before `Cache-Control`; browsers ignore it).
 * Not the build's files (`/_next/…`), which never change, nor uploads
 * (`/api/…`), the admin, the preview routes or the site's files
 * (`SITE_FILES`), which say how long they're kept.
 */
const NO_CDN = [{ key: "CDN-Cache-Control", value: "no-store" }];

const escape = (path: string) => path.slice(1).replace(/[.]/g, "\\.");

const NO_CDN_PAGES = [
    { source: "/", headers: NO_CDN },
    {
        source: `/:path((?!_next/|api/|admin(?:/|$)|${PREVIEW_PREFIX.slice(1)}/|${SITE_FILES.map((file) => `${escape(file)}$`).join("|")}).+)`,
        headers: NO_CDN,
    },
];

/**
 * Where the dependencies are: the nearest folder with a
 * pnpm-workspace.yaml, from the site's up. The site's own folder on its
 * own, or the root of a monorepo it's part of.
 */
function workspaceRoot(dir: string): string {
    for (let at = dir; ; at = path.dirname(at)) {
        if (fs.existsSync(path.join(at, "pnpm-workspace.yaml"))) return at;
        if (path.dirname(at) === at) return dir;
    }
}

/**
 * Payload checks an uploaded file's type with file-type, which reads a file
 * on disk (an upload straight to the storage, which Payload fetches) with
 * strtok3's Node entry, imported only at runtime, so the build's tracing
 * misses it, and every such upload failed "Could not read uploaded file
 * for type detection". Found as file-type does, from Payload; a glob
 * relative to the site's folder, or undefined if it isn't there.
 */
function uploadTypeFiles(dir: string): string | undefined {
    try {
        const strtok3 = path.dirname(
            createRequire(
                createRequire(
                    createRequire(path.join(dir, "package.json")).resolve(
                        "payload"
                    )
                ).resolve("file-type")
            ).resolve("strtok3")
        );
        return `${path.relative(dir, strtok3)}/**/*.js`;
    } catch {
        return undefined;
    }
}
