import type { CollectionSlug } from "payload";
import { describe, expect, it } from "vitest";

import { resortOptions } from "./options.ts";
import { prepareSite } from "./plugin.ts";
import type { SiteTheme } from "./render/context.ts";
import {
    findSettings,
    FOOTER,
    HEADER,
    saveSettings,
    SITE_SETTINGS,
} from "./settings.ts";
import { fakeMtnManager, startSite, starterPagesMade } from "./test/seeding.ts";

describe("seeding a site with MtnManager", () => {
    const site = startSite("mtnmanager", fakeMtnManager());

    it("makes every starter page, published", async () => {
        expect(site.errors).toEqual([]);
        const made = await starterPagesMade(site.payload);
        expect(made.map((page) => page.slug).sort()).toEqual(
            [
                "events",
                "getting-here",
                "home",
                "hours",
                "jobs",
                "lessons-rentals",
                "mountain-report",
                "news",
                "powder-alerts",
                "safety",
                "tickets-passes",
                "trail-map",
                "webcams",
            ].sort()
        );
        expect(made.filter((page) => page._status !== "published")).toEqual([]);
        expect(
            made
                .find((page) => page.slug === "trail-map")
                ?.layout.map((block) => block.blockType)
        ).toEqual(["pageHeader", "mtnTrailMap"]);
    });

    it("adds a page for each amenity, and the header and footer", async () => {
        const { totalDocs } = await site.payload.count({
            collection: "amenities" as CollectionSlug,
            ...resortOptions({ slug: "demo" }),
            overrideAccess: true,
        });
        expect(totalDocs).toBe(1);
        const context = { payload: site.payload, resort: { slug: "demo" } };
        expect(await findSettings(context, HEADER)).toHaveProperty("navItems");
        expect(await findSettings(context, FOOTER)).toBeTruthy();
    });

    it("adds the sample hero photo as it is, without resized copies", async () => {
        const { docs } = await site.payload.find({
            collection: "images" as CollectionSlug,
            ...resortOptions({ slug: "demo" }),
            overrideAccess: true,
        });
        expect(docs).toHaveLength(1);
        const [photo] = docs as unknown as {
            filename: string;
            url: string;
            thumbnailURL: string | null;
            width: number;
            height: number;
            variants?: Record<string, { url?: string | null } | null>;
        }[];
        expect(photo).toMatchObject({
            filename: "sample-hero.webp",
            width: 2400,
            height: 1600,
        });
        expect(
            Object.values(photo.variants ?? {}).filter((size) => size?.url)
        ).toEqual([]);
        // Without a small copy, the admin shows the photo itself.
        expect(photo.thumbnailURL).toBe(photo.url);
    });

    it("starts on the accent alone, in dark mode, and a hidden palette is kept", async () => {
        const context = { payload: site.payload, resort: { slug: "demo" } };
        const theme = async () =>
            (await findSettings<{ theme: SiteTheme }>(context, SITE_SETTINGS))
                .theme;
        expect(await theme()).toMatchObject({
            colorStyle: "accent",
            darkMode: "device",
        });

        await saveSettings(context, SITE_SETTINGS, {
            theme: { colorStyle: "accent", palette1: "#123456" },
        });
        await saveSettings(context, SITE_SETTINGS, {
            theme: { colorStyle: "palette" },
        });
        expect(await theme()).toMatchObject({
            colorStyle: "palette",
            palette1: "#123456",
        });
    });

    it("leaves a site with pages as it is", async () => {
        const before = (await starterPagesMade(site.payload)).length;
        await prepareSite(site.payload, { seed: true, syncAmenities: true });
        expect(await starterPagesMade(site.payload)).toHaveLength(before);
        expect(site.errors).toEqual([]);
    });
});
