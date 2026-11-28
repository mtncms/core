import { describe, expect, it } from "vitest";

import { mtncmsHeaders, withMtnCMS } from "./nextConfig.ts";

describe("withMtnCMS", () => {
    it("turns on what MtnCMS's caching needs", () => {
        const config = withMtnCMS({ output: "standalone" });
        expect(config.output).toBe("standalone");
        expect(config.cacheComponents).toBe(true);
        expect(config.partialPrefetching).toBe(true);
        expect(config.cacheLife?.default).toEqual({
            stale: 300,
            revalidate: 86_400,
            expire: 86_400,
        });
        expect(config.transpilePackages).toEqual(["@mtncms/core"]);
        expect(config.images?.localPatterns).toEqual([
            { pathname: "/api/images/file/**" },
        ]);
    });

    it("keeps pnpm dev's secret out of the standalone server", () => {
        const config = withMtnCMS({
            outputFileTracingExcludes: { "/**": ["**/*.bak"] },
        });
        expect(config.outputFileTracingExcludes?.["/**"]).toEqual([
            "**/*.bak",
            "**/.mtncms-dev-secret",
        ]);
    });

    it("adds the site's own headers after MtnCMS's", async () => {
        const own = { source: "/own", headers: [{ key: "X-Own", value: "1" }] };
        const config = withMtnCMS(
            { headers: async () => [own] },
            { cdnCachesPages: true }
        );
        const headers = await config.headers!();
        expect(headers.at(-1)).toEqual(own);
        expect(headers[0]!.source).toBe("/:path*");
    });
});

describe("mtncmsHeaders", () => {
    it("tells a CDN not to keep pages, unless it may", () => {
        const noCdn = mtncmsHeaders({ cdnCachesPages: false }).filter(
            ({ headers }) =>
                headers.some(({ key }) => key === "CDN-Cache-Control")
        );
        expect(noCdn.map(({ source }) => source)).toEqual([
            "/",
            "/:path((?!_next/|api/|admin(?:/|$)|next/|sitemap\\.xml$|robots\\.txt$|favicon\\.ico$|apple-touch-icon\\.png$).+)",
        ]);
        expect(
            mtncmsHeaders({ cdnCachesPages: true }).some(({ headers }) =>
                headers.some(({ key }) => key === "CDN-Cache-Control")
            )
        ).toBe(false);
    });

    it("lets the sitemap and robots.txt be kept", () => {
        const sources = mtncmsHeaders({ cdnCachesPages: true }).map(
            ({ source }) => source
        );
        expect(sources).toContain("/sitemap.xml");
        expect(sources).toContain("/robots.txt");
    });
});
