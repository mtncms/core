import type { Payload } from "payload";
import { describe, expect, it } from "vitest";

import { documentLanguage } from "./render/links.ts";
import { findBySlug } from "./render/views.tsx";
import { seoMetadata } from "./render/seo.ts";
import {
    isSiteRoute,
    isSiteSlug,
    localeFor,
    localizePath,
    publicRoute,
    routePath,
} from "./routing.ts";
import { seasonScript } from "./seasons.ts";

describe("public routes", () => {
    it("renders the site's own language at the root", () => {
        expect(publicRoute("/", "en-US")).toEqual({
            language: "en",
            rewrite: "/en",
        });
        expect(publicRoute("/trail-map", "en-US")).toEqual({
            language: "en",
            rewrite: "/en/trail-map",
        });
    });

    it("renders another language under its code", () => {
        expect(publicRoute("/fr/plan-des-pistes", "en-US")).toEqual({
            language: "fr",
            rewrite: "/fr/plan-des-pistes",
        });
        expect(publicRoute("/fr", "en-US")).toEqual({
            language: "fr",
            rewrite: "/fr",
        });
    });

    it("drops the site's own language from an address", () => {
        expect(publicRoute("/en/trail-map", "en-US")).toEqual({
            redirect: "/trail-map",
        });
        expect(publicRoute("/fr", "fr-CA")).toEqual({ redirect: "/" });
    });

    it("leaves a page whose address starts like a language alone", () => {
        expect(publicRoute("/english-lessons", "fr-CA")).toEqual({
            language: "fr",
            rewrite: "/fr/english-lessons",
        });
    });

    it("builds paths in a language", () => {
        expect(localizePath("/", "fr", "en")).toBe("/fr");
        expect(localizePath("/news/opening-day", "fr", "en")).toBe(
            "/fr/news/opening-day"
        );
        expect(localizePath("/news/opening-day", "en", "en")).toBe(
            "/news/opening-day"
        );
        expect(routePath("/", "en")).toBe("/en");
    });

    it("formats each language in the site's region", () => {
        expect(localeFor("fr", "de-CH")).toBe("fr-CH");
        expect(localeFor("de", "de-CH")).toBe("de-CH");
        expect(localeFor("es", "en")).toBe("es");
    });
});

describe("pages in another language", () => {
    const context = (docs: Record<string, { id: number; slug: string }[]>) => {
        const payload = {
            find: async ({
                locale,
                where,
            }: {
                locale: string;
                where: { slug: { equals: string } };
            }) => ({
                docs: (docs[locale] ?? []).filter(
                    (doc) => doc.slug === where.slug.equals
                ),
            }),
            // Only in a language it's published in, as access allows.
            findByID: async ({
                id,
                locale,
                disableErrors,
            }: {
                id: number;
                locale: string;
                disableErrors?: boolean;
            }) => {
                const doc = (docs[locale] ?? []).find((doc) => doc.id === id);
                if (doc || disableErrors) return doc ?? null;
                throw new Error("Not Found");
            },
        } as unknown as Payload;
        return {
            payload,
            language: "fr",
            languages: ["en", "fr"],
            href: (path: string) => localizePath(path, "fr", "en"),
            query: { context: {}, fallbackLocale: "en" },
        };
    };

    it("finds a page by its translated slug", async () => {
        const site = context({
            en: [{ id: 1, slug: "trail-map" }],
            fr: [{ id: 1, slug: "plan-des-pistes" }],
        });
        expect(
            await findBySlug(site, "pages", "plan-des-pistes")
        ).toMatchObject({ id: 1 });
    });

    it("finds one at its slug in both languages", async () => {
        const site = context({
            en: [{ id: 1, slug: "trail-map" }],
            fr: [{ id: 1, slug: "trail-map" }],
        });
        expect(await findBySlug(site, "pages", "trail-map")).toMatchObject({
            id: 1,
        });
    });

    it("shows one not translated yet in the site's own language", async () => {
        const site = context({ en: [{ id: 1, slug: "trail-map" }] });
        const page = await findBySlug(site, "pages", "trail-map");
        expect(page).toMatchObject({ id: 1, slug: "trail-map" });
        expect(documentLanguage(page)).toBe("en");
    });

    it("sends the site's slug to the translated one", async () => {
        const site = context({
            en: [{ id: 1, slug: "trail-map" }],
            fr: [{ id: 1, slug: "plan-des-pistes" }],
        });
        await expect(
            findBySlug(site, "pages", "trail-map")
        ).rejects.toMatchObject({
            digest: expect.stringContaining("/fr/plan-des-pistes"),
        });
    });

    it("finds nothing at a slug no page has", async () => {
        const site = context({ en: [{ id: 1, slug: "trail-map" }] });
        expect(await findBySlug(site, "pages", "missing")).toBeUndefined();
    });
});

describe("search engines", () => {
    it("lists the page in each of the site's languages", () => {
        const metadata = seoMetadata(
            {
                siteUrl: "https://www.resort.example",
                settings: { siteName: "Demo" },
                locale: "fr",
                languages: ["en", "fr"],
                href: (path) => localizePath(path, "fr", "en"),
            },
            {
                path: "/plan-des-pistes",
                alternates: { en: "/trail-map", fr: "/plan-des-pistes" },
                title: "Plan des pistes",
            }
        );
        expect(metadata.alternates).toEqual({
            canonical: "https://www.resort.example/fr/plan-des-pistes",
            languages: {
                en: "https://www.resort.example/trail-map",
                fr: "https://www.resort.example/fr/plan-des-pistes",
                "x-default": "https://www.resort.example/trail-map",
            },
        });
        expect(metadata.openGraph).toMatchObject({ locale: "fr" });
    });

    it("lists only the languages it's published in", () => {
        const context = {
            siteUrl: "https://www.resort.example",
            settings: { siteName: "Demo" },
            locale: "en",
            languages: ["en", "fr", "de"],
            href: (path: string) => path,
        };
        const english = seoMetadata(context, {
            path: "/trail-map",
            alternates: { en: "/trail-map", de: "/pistenplan" },
        });
        expect(english.alternates?.languages).toEqual({
            en: "https://www.resort.example/trail-map",
            de: "https://www.resort.example/de/pistenplan",
            "x-default": "https://www.resort.example/trail-map",
        });
        // Shown in French before it's translated: the English page is
        // the one search engines should have.
        const untranslated = seoMetadata(
            { ...context, locale: "fr", href: (path: string) => `/fr${path}` },
            { path: "/trail-map", alternates: { en: "/trail-map" } }
        );
        expect(untranslated.alternates).toEqual({
            canonical: "https://www.resort.example/trail-map",
        });
        // In the site's own language only: no other to list.
        const alone = seoMetadata(context, {
            path: "/trail-map",
            alternates: { en: "/trail-map" },
        });
        expect(alone.alternates).toEqual({
            canonical: "https://www.resort.example/trail-map",
        });
    });
});

describe("the season switcher in another language", () => {
    it("treats the language's root as the site's address", () => {
        const script = seasonScript({
            season: "winter",
            root: "/fr",
            homePaths: { winter: "/fr/hiver", summer: "/fr/ete" },
        });
        expect(script).toContain('a[href="/fr"]');
        expect(script).toContain('r="/fr"');
    });
});

describe("the language redirect", () => {
    it("never leads to another site", () => {
        for (const path of [
            "/en//evil.example/x",
            "/en/\\evil.example",
            "/en///evil.example",
            "/en/\\/evil.example",
        ]) {
            const route = publicRoute(path, "en-US") as { redirect: string };
            expect(route.redirect, path).not.toMatch(/^\/[/\\]/);
            expect(
                new URL(route.redirect, "https://site.example/").origin,
                path
            ).toBe("https://site.example");
        }
    });
});

describe("the site's own routes", () => {
    it("are the files and the preview routes, nothing else under /next", () => {
        expect(isSiteRoute("/robots.txt")).toBe(true);
        expect(isSiteRoute("/next/preview")).toBe(true);
        expect(isSiteRoute("/next/exit-preview")).toBe(true);
        expect(isSiteRoute("/next/en")).toBe(false);
        expect(isSiteRoute("/next/en/trail-map")).toBe(false);
    });

    it("leave no resort a slug that's another route's", () => {
        expect(isSiteSlug("summit-peak")).toBe(true);
        for (const slug of ["next", "api", "admin", "site", "_next", "-x"]) {
            expect(isSiteSlug(slug), slug).toBe(false);
        }
    });
});
