import type { CollectionSlug } from "payload";
import { beforeAll, describe, expect, it } from "vitest";

import { resortOptions } from "./options.ts";
import { localizePath } from "./routing.ts";
import {
    documentLanguage,
    linkHref,
    linkLanguage,
    type LabeledLink,
} from "./render/links.ts";
import { alternatePaths, sitemapEntries } from "./render/seo.ts";
import { findBySlug } from "./render/views.tsx";
import { findSettings, saveSettings, SITE_SETTINGS } from "./settings.ts";
import { fakeMtnManager, startSite } from "./test/seeding.ts";

/**
 * Payload 4 publishes each language separately, once it's translated. A
 * page not translated yet is shown in another language's site in the
 * site's own language, and search engines are sent to the original.
 */
const site = startSite("translations", fakeMtnManager());
const resort = { slug: "demo" };
const scope = resortOptions(resort);
const pages = "pages" as CollectionSlug;

type Page = { id: number; slug?: unknown; title?: unknown; _status?: unknown };

async function inEvery(id: number) {
    return (await site.payload.findByID({
        collection: pages,
        id,
        locale: "all",
        depth: 0,
        overrideAccess: true,
        select: { slug: true, title: true, _status: true } as never,
        ...scope,
    })) as unknown as Page;
}

async function context(language: string) {
    const { payload } = site;
    return {
        payload,
        language,
        languages: ["en", "fr"],
        href: (path: string) => localizePath(path, language, "en"),
        query: { context: scope.context, fallbackLocale: "en" as never },
        siteUrl: "https://www.resort.example",
        settings: await findSettings({ payload, resort }, SITE_SETTINGS, {
            depth: 0,
        }),
    } as unknown as Parameters<typeof sitemapEntries>[0] &
        Parameters<typeof findBySlug>[0];
}

describe("pages in another language", () => {
    let page: Page;

    beforeAll(async () => {
        const { payload } = site;
        await saveSettings({ payload, resort }, SITE_SETTINGS, {
            languages: ["fr"],
        });
        page = (await payload.create({
            collection: pages,
            overrideAccess: true,
            data: {
                title: "Summit map",
                slug: "summit-map",
                layout: [],
                _status: "published",
            } as never,
            ...scope,
        })) as unknown as Page;
    });

    it("are shown in the site's own language until they're published in it", async () => {
        expect((await inEvery(page.id))._status).toEqual({
            en: "published",
        });
        const french = await context("fr");
        const shown = await findBySlug(french, "pages", "summit-map");
        expect(shown).toMatchObject({ id: page.id, title: "Summit map" });
        expect(documentLanguage(shown)).toBe("en");
        expect(await alternatePaths(french, "pages", page.id)).toEqual({
            en: "/summit-map",
        });
        const urls = (await sitemapEntries(french)).map((entry) => entry.url);
        expect(urls).toContain("https://www.resort.example/summit-map");
        expect(urls.some((url) => url.includes("/fr/"))).toBe(false);
    });

    it("save a translation in its language, leaving the site's own", async () => {
        // A hook's lookup in the site's own language used to carry the save
        // on in it: the French edit became an English draft.
        await site.payload.update({
            collection: pages,
            id: page.id,
            overrideAccess: true,
            ...scope,
            locale: "fr",
            data: {
                title: "Carte du sommet",
                slug: "carte-du-sommet",
                _status: "published",
            } as never,
        });
        expect(await inEvery(page.id)).toMatchObject({
            title: { en: "Summit map", fr: "Carte du sommet" },
            slug: { en: "summit-map", fr: "carte-du-sommet" },
            _status: { en: "published", fr: "published" },
        });
    });

    it("are found and listed once published in it", async () => {
        const french = await context("fr");
        const translated = await findBySlug(french, "pages", "carte-du-sommet");
        expect(translated).toMatchObject({ id: page.id });
        expect(documentLanguage(translated)).toBeUndefined();
        // The site's slug sends visitors to the translated one.
        await expect(
            findBySlug(french, "pages", "summit-map")
        ).rejects.toMatchObject({
            digest: expect.stringContaining("/fr/carte-du-sommet"),
        });
        expect(await alternatePaths(french, "pages", page.id)).toEqual({
            en: "/summit-map",
            fr: "/carte-du-sommet",
        });
        const urls = (await sitemapEntries(french)).map((entry) => entry.url);
        expect(urls).toContain("https://www.resort.example/fr/carte-du-sommet");
    });
});

describe("links to pages not translated yet", () => {
    it("go to the page in the site's own language, and say so", async () => {
        const { payload } = site;
        // The home page, translated; the pages its quick links go to aren't.
        const { docs } = await payload.find({
            collection: pages,
            where: { slug: { equals: "home" } },
            overrideAccess: true,
            depth: 0,
            ...scope,
        });
        const { id, createdAt, updatedAt, _status, ...home } =
            docs[0] as Record<string, unknown>;
        void [createdAt, updatedAt, _status];
        await payload.update({
            collection: pages,
            id: id as number,
            overrideAccess: true,
            ...scope,
            locale: "fr",
            data: { ...home, title: "Accueil", _status: "published" } as never,
        });

        const french = await context("fr");
        const page = (await findBySlug(french, "pages", "home")) as {
            layout: { blockType: string; items?: LabeledLink[] }[];
        };
        const [link] = page.layout.find(
            (block) => block.blockType === "quickLinks"
        )!.items!;
        // In the French site, where it's shown in English.
        expect(linkHref(link, french)).toBe("/fr/tickets-passes");
        expect(linkLanguage(link)).toBe("en");

        // In the site's own language, they're its own links.
        const english = await context("en");
        const own = (await findBySlug(english, "pages", "home")) as typeof page;
        const [ownLink] = own.layout.find(
            (block) => block.blockType === "quickLinks"
        )!.items!;
        expect(linkHref(ownLink, english)).toBe("/tickets-passes");
        expect(linkLanguage(ownLink)).toBeUndefined();
    });
});
