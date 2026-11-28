import type { CollectionSlug, Field } from "payload";
import { beforeAll, describe, expect, it } from "vitest";

import { createPageBlocks } from "./collections/pages.ts";
import { toneField } from "./fields/tone.ts";
import { resolveOptions, resortOptions } from "./options.ts";
import { findSettings, FOOTER, HEADER, SITE_SETTINGS } from "./settings.ts";
import {
    CORE_BLOCK_EXAMPLES,
    type BlockExamples,
    type ShowcaseContext,
} from "./showcase/examples.ts";
import { LABEL, seedShowcase, type ShowcaseResult } from "./showcase/seed.ts";
import {
    SHOWCASE_STATES,
    showcaseData,
    showcaseSource,
} from "./showcase/source.ts";
import { startSite } from "./test/seeding.ts";

const blocks = createPageBlocks(
    resolveOptions({ resort: "demo", dataSource: showcaseSource() })
);

/** Stands in for the seed's uploads and pages. */
const context: ShowcaseContext = {
    photos: [1, 2, 3, 4, 5, 6],
    portrait: 7,
    panorama: 8,
    logos: [9, 10, 11, 12, 13, 14],
    icons: [15, 16],
    document: 17,
    page: (label, slug) => ({ label, type: "custom", url: `/${slug}` }),
    url: (label, url) => ({ label, type: "custom", url }),
    download: (label) => ({ label, type: "custom", url: "/file.pdf" }),
    pageId: () => 1,
    amenity: () => 1,
    product: () => 1,
};

/** A block's select fields, at any depth. */
function selects(fields: Field[]): { name: string; options: string[] }[] {
    return fields.flatMap((field) => {
        const own =
            field.type === "select"
                ? [
                      {
                          name: field.name,
                          options: field.options.map((option) =>
                              typeof option === "string" ? option : option.value
                          ),
                      },
                  ]
                : [];
        const inner = "fields" in field ? selects(field.fields as Field[]) : [];
        return [...own, ...inner];
    });
}

/** Every value under `name`, anywhere in `data`. */
function valuesOf(data: unknown, name: string): unknown[] {
    if (Array.isArray(data))
        return data.flatMap((item) => valuesOf(item, name));
    if (!data || typeof data !== "object") return [];
    return Object.entries(data).flatMap(([key, value]) => [
        ...(key === name ? (Array.isArray(value) ? value : [value]) : []),
        ...valuesOf(value, name),
    ]);
}

/**
 * Selects the examples needn't cover: the theme's colors (the Backgrounds
 * page has every background), lists' filters, and the source's
 * interactive trail maps, which the showcase source doesn't host.
 */
const UNCOVERED = new Set([
    "tone",
    "colors",
    "color",
    "cardTone",
    "category",
    "categories",
]);
const UNCOVERED_IN: Record<string, string[]> = { mtnTrailMap: ["kind"] };

describe("the showcase's examples", () => {
    it("cover every block", () => {
        expect(Object.keys(CORE_BLOCK_EXAMPLES).sort()).toEqual(
            blocks.map((block) => block.slug).sort()
        );
    });

    it.each(blocks.map((block) => [block.slug, block] as const))(
        "cover every choice of %s's selects",
        (slug, block) => {
            const examples = (CORE_BLOCK_EXAMPLES as BlockExamples)[slug].map(
                (example) => example.block(context)
            );
            const missing = selects(block.fields)
                .filter(
                    ({ name }) =>
                        !UNCOVERED.has(name) &&
                        !UNCOVERED_IN[slug]?.includes(name)
                )
                .flatMap(({ name, options }) => {
                    const used = new Set(valuesOf(examples, name));
                    return options
                        .filter((option) => !used.has(option))
                        .map((option) => `${name}: ${option}`);
                });
            expect(missing).toEqual([]);
        }
    );
});

describe("the showcase source", () => {
    it.each(SHOWCASE_STATES)("answers every call when %s", async (state) => {
        const data = showcaseData(state);
        const conditions = await data.getConditions({ weather: true });
        expect(conditions.season).toBe(
            state === "closed"
                ? "closed"
                : state === "summer"
                  ? "summer"
                  : "winter"
        );
        await Promise.all([
            data.getResort(),
            data.getRuns(),
            data.getAmenities(),
            data.getWebcams(),
            data.getTrailMaps(),
            data.getParkingLots(),
            data.getHours(),
            data.getCalendar(),
            data.getNews(),
            data.getSnowReports(),
            data.getWeather(),
            data.getLifts(),
            data.getTerrainParks(),
            data.getSummerTrails(),
            data.getPowderAlerts(),
            data.listEntities("lift"),
        ]);
    });

    it("has nothing to say when empty", async () => {
        const data = showcaseData("empty");
        expect(await data.getLifts()).toEqual([]);
        expect(await data.getNews()).toBeNull();
        expect(await data.getWeather()).toBeNull();
    });
});

describe("seeding the showcase", () => {
    const site = startSite("showcase", showcaseSource(), { prepare: false });
    const resort = { slug: "demo" };
    const as = { ...resortOptions(resort), overrideAccess: true };
    let result: ShowcaseResult;

    beforeAll(async () => {
        result = await seedShowcase(site.payload, { resort });
    }, 300_000);

    it("makes a page per block, each with its examples", async () => {
        expect(result.missingExamples).toEqual([]);
        const { docs } = await site.payload.find({
            collection: "pages" as CollectionSlug,
            ...as,
            pagination: false,
            depth: 0,
        });
        const pages = docs as unknown as {
            slug: string;
            _status: string;
            layout: { blockType: string; blockName?: string; tone?: string }[];
        }[];
        for (const block of blocks) {
            const page = pages.find(
                (page) =>
                    page.slug ===
                    `showcase-${block.slug.replace(/[A-Z]/g, (l) => `-${l.toLowerCase()}`)}`
            );
            expect(page?._status, block.slug).toBe("published");
            // After the page's own header.
            expect(
                page?.layout
                    .slice(1)
                    .filter(
                        (one) =>
                            one.blockType === block.slug &&
                            one.blockName !== LABEL
                    ),
                block.slug
            ).toHaveLength(
                (CORE_BLOCK_EXAMPLES as BlockExamples)[block.slug].length
            );
        }
        const backgrounds = pages.find(
            (page) => page.slug === "showcase-backgrounds"
        );
        expect(
            new Set(backgrounds?.layout.map((one) => one.tone).filter(Boolean))
        ).toEqual(
            new Set(
                toneField.options.map((option) =>
                    typeof option === "string" ? option : option.value
                )
            )
        );
        expect(pages.map((page) => page.slug)).toContain("home");
        // Only the showcase's pages: none of the starter site's.
        expect(pages.map((page) => page.slug).sort()).toEqual(
            [...result.pages, "summer-home"].sort()
        );
        expect(site.errors).toEqual([]);
    });

    it("fills the settings, header and footer", async () => {
        const context = { payload: site.payload, resort };
        const settings = await findSettings<Record<string, unknown>>(
            context,
            SITE_SETTINGS,
            { depth: 0 }
        );
        expect(settings).toMatchObject({
            languages: ["fr"],
            contact: { country: "US", emergencyPhone: "+1 406 555 0199" },
            seasons: { switcher: true },
        });
        expect(settings.logo).toBeTruthy();
        const header = await findSettings<Record<string, unknown>>(
            context,
            HEADER,
            { depth: 0 }
        );
        expect(header).toMatchObject({
            alert: { style: "alert" },
            statusBar: { enabled: true },
        });
        // A menu of blocks for each of the admin's groups, every block in one.
        const menus = header.navItems as {
            label: string;
            type: string;
            children?: unknown[];
        }[];
        expect(menus.map((item) => item.label)).toEqual([
            ...new Set(blocks.map((block) => block.admin?.group)),
            "More",
            "Summer only",
        ]);
        expect(
            menus
                .filter((item) => item.label !== "More")
                .flatMap((item) => item.children ?? [])
        ).toHaveLength(blocks.length);
        const footer = await findSettings<Record<string, unknown>>(
            context,
            FOOTER,
            { depth: 0 }
        );
        expect(footer.logos).toHaveLength(1);
    });

    it("adds content beside the starter's", async () => {
        for (const [collection, atLeast] of [
            ["news", 4],
            ["events", 7],
            ["products", 6],
            ["programs", 7],
            ["jobs", 6],
        ] as const) {
            const { totalDocs } = await site.payload.count({
                collection: collection as CollectionSlug,
                ...as,
            });
            expect(totalDocs, collection).toBeGreaterThanOrEqual(atLeast);
        }
    });

    it("refuses a database that has pages", async () => {
        await expect(seedShowcase(site.payload, { resort })).rejects.toThrow(
            /database of its own/
        );
    });
});
