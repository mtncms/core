import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import {
    entityCapability,
    HIGHLIGHT_KINDS,
    offeredHighlightKinds,
} from "./data/entities.ts";
import type {
    Capability,
    Lift,
    ResortData,
    Run,
    SummerTrail,
    TerrainPark,
} from "./data/types.ts";
import { translator } from "./i18n/index.ts";
import type { RenderContext } from "./render/context.ts";
import { richText } from "./showcase/richText.ts";
import {
    highlightPhoto,
    highlightRows,
    Highlights,
} from "./render/highlights.tsx";

const parks: TerrainPark[] = [
    {
        id: "big",
        name: "Big Park",
        status: "open",
        groomedToday: true,
        conditionNotes: "Kickers reshaped this morning.",
        imageUrls: [
            "https://img.example/big-1.jpg",
            "https://img.example/big-2.jpg",
        ],
        features: [
            {
                id: "kicker",
                name: "Step-up",
                type: "jump",
                size: "l",
                status: "open",
                imageUrls: ["https://img.example/kicker.jpg"],
            },
            {
                id: "box",
                name: "Butter box",
                type: "box",
                size: "s",
                status: "closed",
            },
            { id: "odd", name: "Wall ride", type: "other", status: "unknown" },
        ],
        areaId: "upper",
        areaName: "Upper Mountain",
        areaOrder: 1,
    },
    {
        id: "small",
        name: "Little Park",
        status: "closed",
        conditionNotes: "",
        features: [],
        areaId: "lower",
        areaName: "Lower Mountain",
        areaOrder: 0,
    },
];

const runs: Run[] = [
    {
        id: "cruiser",
        name: "Cruiser",
        number: 7,
        difficulty: "intermediate",
        status: "open",
        groomedToday: true,
        nightSkiing: true,
        snowmaking: true,
        conditionNotes: "Soft by noon.",
        imageUrls: ["https://img.example/cruiser.jpg"],
        areaName: "Lower Mountain",
    },
];

const lifts: Lift[] = [
    {
        id: "gondola",
        name: "Village Gondola",
        type: "gondola",
        highSpeed: true,
        capacity: 8,
        status: "open",
        waitMinutes: 12,
        hours: { opens: "08:30", closes: "16:30" },
        lengthM: 1200,
        lengthFt: 3937,
        verticalRiseM: 400,
        verticalRiseFt: 1312,
        rideMinutes: 9,
    },
];

const trails: SummerTrail[] = [
    {
        id: "flow",
        name: "Flow Line",
        uses: ["mountain_biking", "hiking"],
        difficulty: "intermediate",
        status: "closed",
        conditionNotes: "Berms rebuilt.",
    },
];

const EVERY_CAPABILITY: Capability[] = [
    "runs",
    "lifts",
    "terrainParks",
    "summerTrails",
];

function dataWith(overrides: Partial<ResortData> = {}) {
    return {
        getResort: async () => ({
            name: "Test",
            timezone: "UTC",
            units: "imperial",
        }),
        getRuns: async () => runs,
        getLifts: async () => lifts,
        getTerrainParks: async () => parks,
        getSummerTrails: async () => trails,
        ...overrides,
    } as unknown as ResortData;
}

async function renderWith(
    block: Record<string, unknown>,
    data: ResortData = dataWith(),
    capabilities: Capability[] = EVERY_CAPABILITY
) {
    const context = {
        t: translator("en-US"),
        data,
        source: { capabilities },
        href: (path: string) => path,
    } as unknown as RenderContext;
    return renderToStaticMarkup(
        await Highlights({
            block: { blockType: "mtnHighlights", ...block },
            context,
        })
    );
}

/** A block of both parks, as the seeded page has. */
function render(
    block: Record<string, unknown>,
    getTerrainParks: ResortData["getTerrainParks"] = async () => parks
) {
    return renderWith(
        {
            kind: "terrain_park",
            items: [{ entity: "small" }, { entity: "big" }],
            ...block,
        },
        dataWith({ getTerrainParks })
    );
}

describe("terrain parks", () => {
    it("shows each park with its photos, status and features", async () => {
        const html = await render({
            items: [
                { entity: "small" },
                { entity: "big", content: richText("Our biggest line.") },
            ],
        });
        // In the editor's order, each area named.
        expect(html.indexOf("Little Park")).toBeLessThan(
            html.indexOf("Big Park")
        );
        expect(html).toContain("Lower Mountain");
        expect(html).toContain('<h2 class="mtn-highlight__name">Big Park</h2>');
        expect(html).toContain("Our biggest line.");
        expect(html).toContain("Kickers reshaped this morning.");
        expect(html).toMatch(/mtn-report__groomed"><svg[^]*?<\/svg>Groomed</);
        // The source's first photo only
        expect(html).toContain('src="https://img.example/big-1.jpg"');
        expect(html).not.toContain("https://img.example/big-2.jpg");
        // A feature's photo, name, status, then size; not its kind.
        expect(html).toContain('src="https://img.example/kicker.jpg"');
        expect(html).toMatch(
            /Step-up<\/span><span class="mtn-status" data-status="open">Open<\/span><span class="mtn-report__size" title="Size: L">L</
        );
        expect(html).not.toContain(">Jump<");
        expect(html).toContain('data-feature="other"');
        // The crew's note is apart from the editor's text.
        expect(html).toMatch(/data-metric="conditions">.*Kickers reshaped/);
        // No icons on features, and no stand-in for a park without photos.
        expect(
            html.slice(html.indexOf("mtn-highlight__features"))
        ).not.toContain("<svg");
        expect(html).not.toContain("placeholder");
        const little = html.slice(
            html.indexOf("<article"),
            html.indexOf("</article>")
        );
        expect(little).toContain("Little Park");
        expect(little).not.toContain("mtn-highlight__media");
    });

    it("links features' photos to themselves, to open large with the park's others", async () => {
        const html = await render({});
        expect(html).toContain(
            'href="https://img.example/kicker.jpg" data-mtn-photo="big" data-caption="Step-up" aria-label="Step-up, larger" aria-haspopup="dialog"'
        );
        // The park's own photos don't open large.
        expect(html).not.toContain('href="https://img.example/big-2.jpg"');
        expect(html).not.toContain('data-caption="Big Park"');
        // The viewer, closed until a photo is chosen.
        expect(html).toMatch(/<dialog[^>]*class="mtn-viewer"/);
    });

    it("shows an uploaded photo instead of the source's", async () => {
        const html = await render({
            items: [
                {
                    entity: "big",
                    image: { url: "/media/big.jpg", alt: "The big line" },
                },
            ],
        });
        expect(html).toContain('src="/media/big.jpg"');
        expect(html).toContain('alt="The big line"');
        expect(html).not.toContain("https://img.example/big-1.jpg");
        expect(html).not.toContain("Photos of Big Park");
    });

    it("puts names under the block's heading", async () => {
        const html = await render({ heading: "Parks" });
        expect(html).toContain('<h2 class="mtn-block__heading">Parks</h2>');
        expect(html).toContain('<h3 class="mtn-highlight__name">Big Park</h3>');
    });

    it("colors a card as a Cards block's, its details on the page's colors", async () => {
        const html = await render({
            items: [{ entity: "small" }, { entity: "big", cardTone: "accent" }],
        });
        const [little, big] = html.split("<article").slice(1);
        expect(little).not.toContain("data-tone");
        expect(big).toMatch(
            /^ class="mtn-content-card mtn-highlight"[^>]* data-tone="accent"/
        );
        // The note, details and features each on a card of their own
        expect(big).toContain('data-metric="conditions" data-tone="surface"');
        expect(big).toMatch(
            /class="mtn-highlight__features" data-tone="surface"/
        );
        // Not a section's tone
        expect(
            await render({ items: [{ entity: "big", cardTone: "header" }] })
        ).not.toContain("data-tone");
    });

    it("lays the cards out as a Cards block's, parks with features full width", async () => {
        const columns = async (block: Record<string, unknown>) =>
            (await render(block)).match(/data-columns="(\d)"/)?.[1];
        // Two parks, one with features
        expect(await columns({})).toBe("1");
        expect(await columns({ showFeatures: false })).toBe("2");
        expect(await columns({ cardLayout: "grid" })).toBe("2");
        expect(await columns({ cardLayout: "full", showFeatures: false })).toBe(
            "1"
        );
        expect(await columns({ items: [{ entity: "small" }] })).toBe("1");
    });

    it("can leave out the areas", async () => {
        expect(await render({})).toContain("Lower Mountain");
        const html = await render({ showArea: false });
        expect(html).not.toContain("Lower Mountain");
        expect(html).not.toContain("mtn-highlight__area");
    });

    it("can leave out the features", async () => {
        const html = await render({ showFeatures: false });
        expect(html).not.toContain("Butter box");
        expect(html).toContain("Big Park");
    });

    it("says when parks can't be loaded, and shows nothing without any", async () => {
        expect(
            await render({}, async () => {
                throw new Error("down");
            })
        ).toContain("Terrain park status is unavailable right now.");
        expect(await render({}, async () => [])).toBe("");
    });

    it("shows nothing when the source has no parks to ask for", async () => {
        const getTerrainParks = vi.fn(async () => parks);
        expect(
            await renderWith(
                { kind: "terrain_park", items: [{ entity: "big" }] },
                dataWith({ getTerrainParks }),
                ["runs"]
            )
        ).toBe("");
        expect(getTerrainParks).not.toHaveBeenCalled();
    });
});

describe("chosen items", () => {
    it("shows only the chosen parks, in the editor's order", async () => {
        const html = await renderWith({
            kind: "terrain_park",
            items: [{ entity: "big" }, { entity: "small" }],
        });
        expect(html.indexOf("Big Park")).toBeLessThan(
            html.indexOf("Little Park")
        );
        const only = await renderWith({
            kind: "terrain_park",
            items: [{ entity: "small" }],
        });
        expect(only).not.toContain("Big Park");
    });

    it("shows a run's sign, status, notes and facts", async () => {
        const html = await renderWith({
            kind: "run",
            items: [{ entity: "cruiser" }],
        });
        expect(html).toContain('data-kind="run"');
        expect(html).toContain("mtn-trail-sign");
        expect(html).toContain('data-status="open"');
        expect(html).toContain("Groomed");
        expect(html).toContain("Soft by noon.");
        expect(html).toContain('data-metric="night-skiing"');
        expect(html).toContain('data-metric="snowmaking"');
        // Nothing to say but that it has them.
        expect(html).not.toContain("mtn-highlight__fact-value");
        expect(html).toContain('src="https://img.example/cruiser.jpg"');
        expect(html).toContain("Lower Mountain");
    });

    it("shows a lift's wait, type, hours and distances in both units", async () => {
        const html = await renderWith({
            kind: "lift",
            items: [{ entity: "gondola" }],
        });
        expect(html).toContain('data-mtn-default-units="imperial"');
        expect(html).toContain("12 min");
        // What kind of lift it is is on its icon, not in the details.
        expect(html).not.toContain('data-metric="lift-type"');
        expect(html).toMatch(
            /data-metric="hours">.*Hours.*mtn-highlight__fact-value/
        );
        expect(html).toContain('<span data-mtn-unit="metric">1,200 m</span>');
        expect(html).toContain(
            '<span data-mtn-unit="imperial">3,937 ft</span>'
        );
        expect(html).toMatch(/data-metric="travel-time".*Travel time.*9 min/);
    });

    it("leaves out distances the resort hasn't given", async () => {
        const html = await renderWith(
            { kind: "lift", items: [{ entity: "gondola" }] },
            dataWith({
                getLifts: async () => [
                    { ...lifts[0], lengthM: null, lengthFt: null },
                ],
            })
        );
        expect(html).not.toContain('data-metric="length"');
        expect(html).toContain('data-metric="vertical"');
    });

    it("shows a trail's uses", async () => {
        const html = await renderWith({
            kind: "summer_trail",
            items: [{ entity: "flow" }],
        });
        expect(html).toMatch(/data-metric="mountain_biking">.*Mountain biking/);
        expect(html).toMatch(/data-metric="hiking">.*Hiking/);
        expect(html).toContain("Berms rebuilt.");
    });

    it("skips what the source no longer has, and shows nothing if that's all", async () => {
        const html = await renderWith(
            {
                kind: "run",
                items: [{ entity: "gone" }, { entity: "cruiser" }],
            },
            dataWith()
        );
        expect(html).toContain("Cruiser");
        expect(html.match(/<article/g)).toHaveLength(1);
        expect(
            await renderWith({ kind: "run", items: [{ entity: "gone" }] })
        ).toBe("");
    });

    it("shows nothing until a type and items are chosen, without asking the source", async () => {
        const getRuns = vi.fn(async () => runs);
        const data = dataWith({ getRuns });
        expect(await renderWith({}, data)).toBe("");
        expect(await renderWith({ kind: "run", items: [] }, data)).toBe("");
        expect(getRuns).not.toHaveBeenCalled();
    });

    it("only asks the source for its own type", async () => {
        const getLifts = vi.fn(async () => lifts);
        const getSummerTrails = vi.fn(async () => trails);
        await renderWith(
            { kind: "run", items: [{ entity: "cruiser" }] },
            dataWith({ getLifts, getSummerTrails })
        );
        expect(getLifts).not.toHaveBeenCalled();
        expect(getSummerTrails).not.toHaveBeenCalled();
    });

    it("says when they can't be loaded", async () => {
        const html = await renderWith(
            { kind: "run", items: [{ entity: "cruiser" }] },
            dataWith({
                getRuns: async () => {
                    throw new Error("down");
                },
            })
        );
        expect(html).toContain("Run status is unavailable right now.");
    });

    it("still shows them when the resort's details can't be loaded", async () => {
        const html = await renderWith(
            { kind: "run", items: [{ entity: "cruiser" }] },
            dataWith({
                getResort: async () => {
                    throw new Error("down");
                },
            })
        );
        expect(html).toContain("Cruiser");
    });
});

describe("what the editor added", () => {
    it("takes the first finished row for each item", () => {
        const content = richText("Park B");
        expect(
            highlightRows({
                items: [
                    { entity: "a", image: 7 },
                    { entity: "a", content },
                    { entity: null, content },
                    { entity: "b", content },
                ],
            })
        ).toEqual(
            new Map([
                ["a", { id: "a", content: undefined, image: undefined }],
                ["b", { id: "b", content, image: undefined }],
            ])
        );
        expect(highlightRows({})).toEqual(new Map());
    });

    it("prefers the uploaded photo to the source's first", () => {
        const item = {
            imageUrls: [
                "https://img.example/a.jpg",
                "https://img.example/b.jpg",
            ],
        };
        const image = { url: "/media/a.jpg", alt: "A" };
        expect(highlightPhoto(item, { image })).toEqual(image);
        expect(highlightPhoto(item, {})).toEqual({
            url: "https://img.example/a.jpg",
            alt: "",
        });
        expect(highlightPhoto({}, undefined)).toBeUndefined();
    });
});

describe("the types the block offers", () => {
    it("need the live data and a list to choose from", () => {
        expect(
            offeredHighlightKinds({
                capabilities: [
                    "runs",
                    entityCapability("run"),
                    "lifts",
                    entityCapability("summer_trail"),
                ],
            })
        ).toEqual(["run"]);
        expect(
            offeredHighlightKinds({
                capabilities: [
                    ...EVERY_CAPABILITY,
                    ...HIGHLIGHT_KINDS.map(entityCapability),
                ],
            })
        ).toEqual(HIGHLIGHT_KINDS);
    });
});
