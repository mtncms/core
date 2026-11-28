import type { CollapsibleField, Field, GroupField, SelectField } from "payload";
import { describe, expect, it } from "vitest";

import { createEditorialBlocks } from "./blocks/editorial.ts";
import { createFeedBlocks } from "./blocks/feeds.ts";
import {
    createLiveBlocks,
    layoutFilter,
    shownSnowFigures,
    SNOW_REPORT_FIGURES,
    snowReportSections,
    trailMapKind,
    unavailableBlocks,
} from "./blocks/live.ts";
import { createContentCollections } from "./collections/content.ts";
import { unavailableNote } from "./collections/pages.ts";
import { withoutLiveData } from "./data/none.ts";
import { entityCapability } from "./data/entities.ts";
import type { DataSource } from "./data/types.ts";
import { mtnManager } from "./mtnmanager/source.ts";
import { resolveOptions } from "./options.ts";
import { starterNavigation, starterPages } from "./seed.ts";

import { resolveBlocks } from "./test/blocks.ts";
/** A source with live run data and conditions, but no widgets or amenities. */
const runsOnly: DataSource = {
    name: "Example Snow Reports",
    capabilities: ["conditions", "runs", entityCapability("area")],
    connect: () => {
        throw new Error("not used in these tests");
    },
};

const resort = {
    name: "Example Peak",
    timezone: "Europe/Zurich",
    units: "metric" as const,
};

const slugs = (items: { slug: string }[]) => items.map((item) => item.slug);
const fieldNames = (fields: Field[]) =>
    fields.flatMap((field) => ("name" in field ? [field.name] : []));

/** The blocks every site has, in order. */
const LIVE_BLOCKS = [
    "mtnSnowReport",
    "mtnHours",
    "mtnTrailMap",
    "mtnWebcam",
    "mtnPowderAlerts",
    "mtnHighlights",
    "mtnParkingStatus",
];

/** A field's admin condition, as Payload calls it. */
const shown = (
    fields: Field[],
    name: string,
    block: Record<string, unknown> = {}
) => {
    const field = fields.find(
        (field) => "name" in field && field.name === name
    );
    const condition = field?.admin?.condition;
    return condition
        ? Boolean(
              condition(block, block, {
                  blockData: block,
                  operation: "update",
                  path: [],
                  user: null,
              } as never)
          )
        : true;
};

describe("the schema doesn't depend on the source", () => {
    const sources: [string, DataSource][] = [
        ["MtnManager", mtnManager()],
        ["a source with runs only", runsOnly],
        ["no source", withoutLiveData("MtnManager")],
    ];

    it.each(sources)(
        "keeps the full block list, in order, with %s (the database schema depends on it)",
        (_, source) => {
            expect(slugs(createLiveBlocks(source, [], "images"))).toEqual(
                LIVE_BLOCKS
            );
            expect(slugs(createFeedBlocks())).toEqual([
                "newsFeed",
                "eventsList",
                "amenitiesDirectory",
                "pricingTable",
                "programsList",
                "jobsList",
            ]);
            expect(slugs(createEditorialBlocks("images", [], source))).toEqual([
                "pageHeader",
                "hero",
                "quickLinks",
                "content",
                "cards",
                "stats",
                "quote",
                "newsletterSignup",
                "gallery",
                "video",
                "embed",
                "logos",
                "faq",
                "contactDetails",
                "hotelBooking",
            ]);
        }
    );

    it.each(sources)("keeps every block's fields with %s", (_, source) => {
        const fields = (blocks: { slug: string; fields: Field[] }[]) =>
            blocks.map((block) => [block.slug, fieldNames(block.fields)]);
        expect(fields(createLiveBlocks(source, [], "images"))).toEqual(
            fields(createLiveBlocks(mtnManager(), [], "images"))
        );
        expect(fields(createEditorialBlocks("images", [], source))).toEqual(
            fields(createEditorialBlocks("images", [], mtnManager()))
        );
    });

    it.each(sources)("keeps every collection with %s", (_, source) => {
        const collections = createContentCollections(
            resolveOptions({ resort: "example", dataSource: source })
        );
        expect(slugs(collections)).toEqual([
            "news",
            "events",
            "amenities",
            "programs",
            "products",
            "jobs",
        ]);
        for (const slug of ["events", "programs"]) {
            const collection = collections.find((c) => c.slug === slug);
            expect(fieldNames(collection?.fields ?? [])).toContain("amenity");
        }
    });

    it("stands in for MtnManager when the site has none", () => {
        const { dataSource } = resolveOptions({
            resort: "example",
            dataSource: null,
        });
        expect(dataSource).toMatchObject({
            name: "MtnManager",
            connected: false,
            capabilities: [],
        });
        expect(dataSource.attribution).toBeUndefined();
    });
});

describe("the admin offers what the source can fill", () => {
    it("offers every block with MtnManager", () => {
        expect(unavailableBlocks(mtnManager())).toEqual([]);
    });

    it("doesn't offer blocks needing data the source lacks", () => {
        expect(unavailableBlocks(runsOnly).sort()).toEqual(
            [
                "mtnHours",
                "mtnPowderAlerts",
                "mtnHighlights",
                "mtnParkingStatus",
                "amenitiesDirectory",
                "hotelBooking",
            ].sort()
        );
        // Uploaded trail maps and cameras by image address need nothing
        // from a source.
        expect(unavailableBlocks(withoutLiveData("MtnManager"))).not.toContain(
            "mtnTrailMap"
        );
        expect(unavailableBlocks(withoutLiveData("MtnManager"))).not.toContain(
            "mtnWebcam"
        );
        expect(unavailableBlocks(withoutLiveData("MtnManager"))).toContain(
            "mtnSnowReport"
        );
    });

    it("starts a new report with every section the source can fill", () => {
        const defaults = (source: DataSource) =>
            (
                createLiveBlocks(source, [], "images")
                    .find((block) => block.slug === "mtnSnowReport")
                    ?.fields.find(
                        (field) => "name" in field && field.name === "sections"
                    ) as SelectField
            ).defaultValue;
        expect(defaults(mtnManager())).toEqual(
            snowReportSections(mtnManager()).map((section) => section.value)
        );
        expect(defaults(runsOnly)).toEqual(
            snowReportSections(runsOnly).map((section) => section.value)
        );
        expect(defaults(withoutLiveData("MtnManager"))).toEqual([]);
    });

    it("offers a report's webcams link only with its summary row", () => {
        const link = createLiveBlocks(mtnManager(), [], "images")
            .find((block) => block.slug === "mtnSnowReport")
            ?.fields.find(
                (field) => "name" in field && field.name === "webcamsLink"
            ) as GroupField;
        const shown = (block: Record<string, unknown>) =>
            link.admin?.condition?.({}, block, {
                blockData: block,
                operation: "update",
                path: ["webcamsLink"],
                user: null,
            });
        expect(shown({})).toBe(true);
        expect(shown({ showGauges: true })).toBe(true);
        expect(shown({ showGauges: false })).toBe(false);
    });

    it("shows every snow figure unless the editor unchecks it", () => {
        const every = SNOW_REPORT_FIGURES.map((figure) => figure.value);
        expect([...shownSnowFigures({})]).toEqual(every);
        expect([...shownSnowFigures({ snowFigures: null })]).toEqual(every);
        expect([
            ...shownSnowFigures({
                snowFigures: { snowOvernight: false, baseDepth: false },
            }),
        ]).toEqual(["snow24h", "snow48h", "snow7d", "snowSeason"]);
    });

    it("offers a report's snow metrics only with its snow section", () => {
        const metrics = (source: DataSource) =>
            createLiveBlocks(source, [], "images")
                .find((block) => block.slug === "mtnSnowReport")
                ?.fields.find(
                    (field) =>
                        field.type === "collapsible" &&
                        field.label === "Snow metrics"
                ) as CollapsibleField;
        const shown = (source: DataSource, block: Record<string, unknown>) =>
            metrics(source).admin?.condition?.({}, block, {
                blockData: block,
                operation: "update",
                path: [],
                user: null,
            });
        expect(shown(mtnManager(), {})).toBe(true);
        expect(shown(mtnManager(), { sections: [] })).toBe(true);
        expect(shown(mtnManager(), { sections: ["snow", "lifts"] })).toBe(true);
        expect(shown(mtnManager(), { sections: ["lifts"] })).toBe(false);
        expect(shown(runsOnly, {})).toBe(false);
    });

    it("says why above the layout", () => {
        const blocks = [
            ...createLiveBlocks(mtnManager(), [], "images"),
            ...createFeedBlocks(),
        ];
        expect(unavailableNote(blocks, mtnManager())).toBeUndefined();
        expect(unavailableNote(blocks, withoutLiveData("MtnManager"))).toBe(
            "Conditions report, Hours, Powder alerts sign-up, Mountain highlights, Parking status and Amenities directory need live resort data from MtnManager. This site isn't connected to MtnManager, so they aren't offered."
        );
        expect(unavailableNote(blocks, runsOnly)).toMatch(
            /^Hours, .* need data Example Snow Reports doesn't provide/
        );
    });

    it("shows the hero's conditions card only with conditions", () => {
        const hero = (source: DataSource) =>
            createEditorialBlocks("images", [], source).find(
                (block) => block.slug === "hero"
            )?.fields ?? [];
        const card = (source: DataSource) =>
            hero(source).find(
                (field) => field.type === "collapsible"
            ) as CollapsibleField;
        const nested = (fields: Field[]): Field[] =>
            fields.flatMap((field) =>
                field.type === "row" ? nested(field.fields) : [field]
            );
        expect(fieldNames(hero(mtnManager()))).toEqual([
            "heading",
            "subheading",
            "button",
            "image",
            "showConditions",
        ]);
        expect(fieldNames(nested(card(mtnManager()).fields))).toEqual([
            "snowMetrics",
            "openMetrics",
            "season",
            "cardTone",
            "conditionsLink",
            "webcamsLink",
        ]);
        const on = { showConditions: true };
        const cardShown = (source: DataSource, block = on) =>
            Boolean(
                card(source).admin?.condition?.(block, block, {
                    blockData: block,
                } as never)
            );
        expect(shown(hero(mtnManager()), "showConditions")).toBe(true);
        expect(cardShown(mtnManager())).toBe(true);
        expect(cardShown(mtnManager(), {} as typeof on)).toBe(false);
        expect(cardShown(runsOnly)).toBe(true);
        const none = hero(withoutLiveData("MtnManager"));
        expect(shown(none, "showConditions")).toBe(false);
        expect(cardShown(withoutLiveData("MtnManager"))).toBe(false);
    });

    it("offers the hero card's measures the source has", () => {
        const card = (source: DataSource) =>
            (
                createEditorialBlocks("images", [], source)
                    .find((block) => block.slug === "hero")
                    ?.fields.find(
                        (field) => field.type === "collapsible"
                    ) as CollapsibleField
            ).fields.flatMap((field) =>
                field.type === "row" ? field.fields : [field]
            );
        const metrics = (source: DataSource, name: string) =>
            card(source).find(
                (field) => "name" in field && field.name === name
            ) as SelectField;
        const open = metrics(mtnManager(), "openMetrics");
        expect(open.defaultValue).toEqual(["lifts", "runs", "groomed"]);
        expect(metrics(mtnManager(), "snowMetrics").defaultValue).toEqual([
            "snowBest",
            "baseDepth",
        ]);
        const onlyRuns = metrics(runsOnly, "openMetrics");
        expect(onlyRuns.defaultValue).toEqual(["runs", "groomed"]);
        const offered = onlyRuns.filterOptions?.({
            options: onlyRuns.options,
        } as never) as { value: string }[];
        expect(offered.map((option) => option.value)).toEqual([
            "runs",
            "groomed",
        ]);
    });

    it("offers uploaded trail maps everywhere, and the source's when it hosts them", () => {
        const trailMap = (source: DataSource) =>
            createLiveBlocks(source, [], "images").find(
                (block) => block.slug === "mtnTrailMap"
            )?.fields ?? [];
        expect(fieldNames(trailMap(runsOnly))).toEqual([
            "kind",
            "trailMap",
            "image",
            "name",
            "download",
            "height",
        ]);
        expect(shown(trailMap(mtnManager()), "kind")).toBe(true);
        expect(shown(trailMap(runsOnly), "kind")).toBe(false);
        expect(shown(trailMap(runsOnly), "trailMap")).toBe(false);
        expect(shown(trailMap(runsOnly), "image")).toBe(true);
        expect(trailMapKind({}, true)).toBe("source");
        expect(trailMapKind({ kind: "image" }, true)).toBe("image");
        expect(trailMapKind({ kind: "source" }, false)).toBe("image");
    });

    it("offers the source's webcams only when it has them", () => {
        const webcams = (source: DataSource) =>
            createLiveBlocks(source, [], "images").find(
                (block) => block.slug === "mtnWebcam"
            )?.fields ?? [];
        expect(shown(webcams(mtnManager()), "allWebcams")).toBe(true);
        expect(
            shown(webcams(withoutLiveData("MtnManager")), "allWebcams")
        ).toBe(false);
    });

    it("hides the collection without amenities", () => {
        const amenities = (source: DataSource) =>
            createContentCollections(
                resolveOptions({ resort: "example", dataSource: source })
            ).find((c) => c.slug === "amenities")?.admin?.hidden;
        expect(amenities(mtnManager())).toBe(false);
        expect(amenities(runsOnly)).toBe(true);
    });

    it("gives amenities and programs the same blocks below their details", () => {
        const collections = createContentCollections(
            resolveOptions({ resort: "example" })
        );
        for (const slug of ["amenities", "programs"]) {
            const layout = collections
                .find((c) => c.slug === slug)
                ?.fields.find(
                    (field) => "name" in field && field.name === "layout"
                );
            expect(
                layout && "blocks" in layout
                    ? slugs(resolveBlocks(layout.blocks))
                    : []
            ).toEqual([
                "cards",
                "quote",
                "gallery",
                "video",
                "faq",
                "programsList",
            ]);
        }
    });
});

describe("starter pages follow the source's capabilities", () => {
    const published = (pages: { slug: string; draft?: boolean }[]) =>
        pages.filter((page) => !page.draft).map((page) => page.slug);
    const drafts = (pages: { slug: string; draft?: boolean }[]) =>
        pages.filter((page) => page.draft).map((page) => page.slug);

    it("builds the conditions page from the native snow report when there are no widgets", () => {
        const pages = starterPages(runsOnly, {
            resort,
            trailMaps: [],
            webcams: [],
            terrainParks: [],
            amenities: [],
            powderAlerts: false,
        });
        expect(published(pages)).toEqual([
            "home",
            "mountain-report",
            "trail-map",
            "webcams",
            "hours",
            "safety",
            "tickets-passes",
            "lessons-rentals",
            "getting-here",
            "events",
            "news",
            "jobs",
        ]);
        // No live parking without the capability.
        expect(
            pages
                .find((page) => page.slug === "getting-here")
                ?.layout.map((block) => block.blockType)
        ).toEqual(["pageHeader", "contactDetails"]);
        expect(pages[1].layout.map((block) => block.blockType)).toEqual([
            "pageHeader",
            "mtnSnowReport",
        ]);
        // No hosted powder alerts to promote.
        expect(pages[0].layout.map((block) => block.blockType)).toEqual([
            "hero",
            "quickLinks",
            "newsFeed",
            "eventsList",
        ]);
        expect(
            (pages[0].layout[1].items as { page: string }[]).map(
                (item) => item.page
            )
        ).toEqual(["tickets-passes", "hours", "trail-map", "lessons-rentals"]);
        // The quick links and conditions card lead on, not hero buttons.
        expect(pages[0].layout[0]).not.toHaveProperty("links");
    });

    it("makes just the pages that need no live data for a source with nothing live", () => {
        const bare: DataSource = { ...runsOnly, capabilities: [] };
        const pages = starterPages(bare, {
            resort,
            trailMaps: [],
            webcams: [],
            terrainParks: [],
            amenities: [],
            powderAlerts: false,
        });
        // Trail map and webcams pages for editors to finish, published.
        expect(drafts(pages)).toEqual([]);
        // The report and hours for editors to write, without the source's.
        for (const slug of ["mountain-report", "hours"]) {
            expect(pages.find((page) => page.slug === slug)?.layout).toEqual([
                expect.objectContaining({ blockType: "pageHeader" }),
                expect.objectContaining({ blockType: "content" }),
            ]);
        }
        // Only the header: editors add their uploaded map.
        expect(pages.find((page) => page.slug === "trail-map")?.layout).toEqual(
            [expect.objectContaining({ blockType: "pageHeader" })]
        );
        expect(published(pages)).toEqual([
            "home",
            "mountain-report",
            "trail-map",
            "webcams",
            "hours",
            "safety",
            "tickets-passes",
            "lessons-rentals",
            "getting-here",
            "events",
            "news",
            "jobs",
        ]);
        // No conditions card.
        expect(pages[0].layout).toEqual([
            expect.objectContaining({ blockType: "hero" }),
            expect.objectContaining({ blockType: "quickLinks" }),
            expect.objectContaining({ blockType: "newsFeed" }),
            expect.objectContaining({ blockType: "eventsList" }),
        ]);
        expect(pages[0].layout[0]).not.toHaveProperty("showConditions");
        const ids = new Map(pages.map((page, index) => [page.slug, index]));
        const linked = JSON.stringify(starterNavigation(pages, ids));
        expect(linked).toContain(`"value":${ids.get("trail-map")}`);
        expect(linked).toContain(`"value":${ids.get("webcams")}`);
        expect(linked).toContain(`"value":${ids.get("safety")}`);
    });
});

describe("the layout's block filter", () => {
    const blocks = createLiveBlocks(mtnManager(), [], "images");
    const others = slugs(blocks).filter((slug) => slug !== "mtnPowderAlerts");
    const allowed = (
        offered: () => Promise<boolean>,
        source: DataSource = mtnManager()
    ) => {
        const filter = layoutFilter(blocks, source, offered);
        if (typeof filter !== "function") throw new Error("no filter");
        return filter({ req: {} } as Parameters<typeof filter>[0]);
    };

    it("offers powder alerts while the resort offers text alerts", async () => {
        expect(await allowed(async () => true)).toBe(true);
    });

    it("leaves them out when it doesn't", async () => {
        expect(await allowed(async () => false)).toEqual(others);
    });

    it("offers them when the source can't be asked, so pages still save", async () => {
        expect(
            await allowed(async () => {
                throw new Error("offline");
            })
        ).toBe(true);
    });

    it("leaves out the blocks a source can't fill", async () => {
        expect(
            await allowed(async () => true, withoutLiveData("MtnManager"))
        ).toEqual(["mtnTrailMap", "mtnWebcam"]);
        expect(await allowed(async () => true, runsOnly)).toEqual([
            "mtnSnowReport",
            "mtnTrailMap",
            "mtnWebcam",
        ]);
    });

    it("needs no filter when every block is offered and there are no text alerts to ask about", () => {
        expect(
            layoutFilter(
                blocks.filter((block) => block.slug !== "mtnPowderAlerts"),
                mtnManager(),
                async () => true
            )
        ).toBeUndefined();
    });
});
