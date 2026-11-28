import type { Payload } from "payload";
import { describe, expect, it, vi, type Mock } from "vitest";

import { createPages } from "./collections/pages.ts";
import type { DataSource, ResortConditions, ResortData } from "./data/types.ts";
import { resolveOptions } from "./options.ts";
import { getRenderContext, seasonal } from "./render/context.ts";
import { findHomePage, homePageSlug } from "./render/views.tsx";
import {
    currentSeason,
    inSeason,
    isSeasonal,
    seasonScript,
    type SeasonSettings,
} from "./seasons.ts";

import { resolveBlocks } from "./test/blocks.ts";
describe("currentSeason", () => {
    const now = new Date("2026-05-10T12:00:00Z");
    const winter = {
        season: "winter",
        startsOn: "2025-11-20",
        endsOn: "2026-04-30",
    } as const;
    const summer = {
        season: "summer",
        startsOn: "2026-06-20",
        endsOn: "2026-09-07",
    } as const;

    it("follows the resort's season by default", () => {
        expect(currentSeason({}, { season: "summer" })).toBe("summer");
        expect(currentSeason(null, { season: "winter" })).toBe("winter");
    });

    it("shows the season that just ended, then the next one", () => {
        const closed = {
            season: "closed",
            previousSeason: winter,
            nextSeason: summer,
        } as const;
        expect(currentSeason({}, closed, now)).toBe("winter");
        // Fourteen days after the winter's last day, and then the next day.
        expect(
            currentSeason({}, closed, new Date("2026-05-14T23:00:00Z"))
        ).toBe("winter");
        expect(
            currentSeason({}, closed, new Date("2026-05-15T01:00:00Z"))
        ).toBe("summer");
    });

    it("keeps the last season when no next one is scheduled", () => {
        const later = new Date("2026-08-01T12:00:00Z");
        expect(
            currentSeason(
                {},
                { season: "closed", previousSeason: winter },
                later
            )
        ).toBe("winter");
        expect(
            currentSeason({}, { season: "closed", nextSeason: summer }, now)
        ).toBe("summer");
    });

    it("shows winter when the source can't tell", () => {
        expect(currentSeason({}, { season: "closed" })).toBe("winter");
        expect(currentSeason({}, undefined)).toBe("winter");
    });

    it("lets editors pin a season", () => {
        expect(currentSeason({ mode: "summer" }, { season: "winter" })).toBe(
            "summer"
        );
        expect(
            currentSeason(
                { mode: "winter" },
                { season: "closed", nextSeason: summer }
            )
        ).toBe("winter");
    });
});

describe("inSeason", () => {
    const items = [
        { label: "Always" },
        { label: "Also always", showIn: "always" },
        { label: "Old row", showIn: null },
        { label: "Lift tickets", showIn: "winter" },
        { label: "Bike park", showIn: "summer" },
    ];

    it("keeps items for the season and items without one", () => {
        const labels = (season: "winter" | "summer") =>
            inSeason(items, season).map((item) => item.label);
        expect(labels("winter")).toEqual([
            "Always",
            "Also always",
            "Old row",
            "Lift tickets",
        ]);
        expect(labels("summer")).toEqual([
            "Always",
            "Also always",
            "Old row",
            "Bike park",
        ]);
    });

    it("knows when the season matters", () => {
        expect(isSeasonal(items)).toBe(true);
        expect(isSeasonal(items.slice(0, 3))).toBe(false);
        expect(isSeasonal(null)).toBe(false);
    });
});

describe("seasonal", () => {
    const items = [
        { label: "Lift tickets", showIn: "winter" },
        { label: "Bike park", showIn: "summer" },
    ];

    it("only looks the season up when an item depends on it", async () => {
        const season = vi.fn(async () => "summer" as const);
        const seasonSwitcher = vi.fn(async () => undefined);
        const context = { season, seasonSwitcher };
        expect(await seasonal([{ label: "News" }], context)).toEqual([
            { label: "News" },
        ]);
        expect(season).not.toHaveBeenCalled();
        expect(seasonSwitcher).not.toHaveBeenCalled();

        expect(await seasonal(items, context)).toEqual([items[1]]);
        expect(season).toHaveBeenCalledOnce();
    });

    it("keeps both seasons when visitors can switch", async () => {
        const context = {
            season: async () => "summer" as const,
            seasonSwitcher: async () => ({
                season: "summer" as const,
                homePaths: { winter: "/winter", summer: "/summer" },
            }),
        };
        expect(await seasonal(items, context)).toEqual(items);
    });
});

describe("seasonScript", () => {
    const homePaths = { winter: "/winter", summer: "/summer" };

    interface FakeClick {
        /** The clicked link's href. */
        href: string;
        /** One of the season switcher's own links. */
        switcher?: boolean;
        button?: number;
        metaKey?: boolean;
    }

    /** Runs the script on a page in a winter site. */
    function run(
        path: string,
        stored: string | null | Error,
        paths: typeof homePaths | null = homePaths
    ) {
        const attributes: Record<string, string> = {
            "data-mtn-season": "winter",
        };
        let value = stored;
        let onClick: ((event: object) => void) | undefined;
        const location = { pathname: path, href: path };
        const globals = {
            location,
            sessionStorage: {
                getItem: () => {
                    if (value instanceof Error) throw value;
                    return value;
                },
                setItem: (_: string, next: string) => {
                    value = next;
                },
                removeItem: () => {
                    value = null;
                },
            },
            document: {
                documentElement: {
                    setAttribute: (name: string, next: string) => {
                        attributes[name] = next;
                    },
                },
                addEventListener: (_: string, listener: typeof onClick) => {
                    onClick = listener;
                },
            },
        };
        new Function(
            ...Object.keys(globals),
            seasonScript({ season: "winter", homePaths: paths ?? undefined })
        )(...Object.values(globals));

        /** Where a click takes the visitor, if the script redirects it. */
        const click = ({ href, switcher, ...event }: FakeClick) => {
            let prevented = false;
            location.href = path;
            onClick?.({
                button: 0,
                ...event,
                target: {
                    closest: (selector: string) =>
                        selector.startsWith(`a[href="${href}"]`) && !switcher
                            ? {}
                            : null,
                },
                preventDefault: () => {
                    prevented = true;
                },
            });
            return prevented ? location.href : undefined;
        };
        return { shown: attributes["data-mtn-season"], stored: value, click };
    }

    const state = ({ shown, stored }: ReturnType<typeof run>) => ({
        shown,
        stored,
    });

    it("applies the visitor's choice from this session", () => {
        expect(state(run("/lodging", "summer"))).toEqual({
            shown: "summer",
            stored: "summer",
        });
    });

    it("chooses a season on its home page", () => {
        expect(state(run("/summer", null))).toEqual({
            shown: "summer",
            stored: "summer",
        });
        // The site's own season needs no choice.
        expect(state(run("/winter/", "summer"))).toEqual({
            shown: "winter",
            stored: null,
        });
    });

    it("goes back to the site's season at the site's address", () => {
        expect(state(run("/", "summer"))).toEqual({
            shown: "winter",
            stored: null,
        });
    });

    it("sends links home to the chosen season's home page", () => {
        const { click } = run("/lodging", "summer");
        expect(click({ href: "/" })).toBe("/summer");
        expect(click({ href: "/lodging" })).toBeUndefined();
        // The switcher's link back to the site's season, and new tabs.
        expect(click({ href: "/", switcher: true })).toBeUndefined();
        expect(click({ href: "/", metaKey: true })).toBeUndefined();
        expect(click({ href: "/", button: 1 })).toBeUndefined();

        expect(run("/lodging", null).click({ href: "/" })).toBeUndefined();
    });

    it("keeps the choice everywhere without home pages", () => {
        const page = run("/", "summer", null);
        expect(state(page)).toEqual({ shown: "summer", stored: "summer" });
        expect(page.click({ href: "/" })).toBeUndefined();
    });

    it("ignores missing, unknown or blocked choices", () => {
        expect(run("/lodging", null).shown).toBe("winter");
        expect(run("/lodging", "spring").shown).toBe("winter");
        expect(run("/lodging", new Error("storage blocked")).shown).toBe(
            "winter"
        );
    });
});

describe("page blocks", () => {
    it("can all but the hero be given a background, and none limited to a season", () => {
        const pages = createPages(resolveOptions({ resort: "demo" }));
        const layout = pages.fields.find(
            (field) => "name" in field && field.name === "layout"
        );
        expect(layout?.type).toBe("blocks");
        const blocks =
            layout?.type === "blocks" ? resolveBlocks(layout.blocks) : [];
        expect(blocks.length).toBeGreaterThan(0);
        for (const block of blocks) {
            // The background sits in a row at the end of the block's fields.
            const fields = block.fields.flatMap((field) =>
                field.type === "row" ? field.fields : [field]
            );
            const named = (name: string) =>
                fields.filter(
                    (field) => "name" in field && field.name === name
                );
            expect(named("showIn"), block.slug).toHaveLength(0);
            // But the hero, always on the nav color
            expect(named("tone"), block.slug).toHaveLength(
                block.slug === "hero" ? 0 : 1
            );
        }
    });
});

describe("the render context's season", () => {
    async function context(
        capabilities: DataSource["capabilities"],
        getConditions: ResortData["getConditions"],
        seasons: SeasonSettings = {},
        /** The published pages. */
        pages: { id: number; slug: string }[] = []
    ) {
        const dataSource: DataSource = {
            name: "Test",
            capabilities,
            connect: () => ({ getConditions }) as ResortData,
        };
        const payload = {
            config: {
                custom: {
                    mtncms: resolveOptions({ resort: "demo", dataSource }),
                },
            },
            find: vi.fn(
                async ({
                    collection,
                    where,
                }: {
                    collection: string;
                    where: {
                        id?: { in: unknown[] };
                        slug?: { equals: string };
                    };
                }) => ({
                    docs:
                        collection === "site-settings"
                            ? [{ id: 1, seasons }]
                            : pages.filter((page) =>
                                  where.slug
                                      ? page.slug === where.slug.equals
                                      : where.id?.in.includes(page.id)
                              ),
                })
            ),
        } as unknown as Payload;
        return (await getRenderContext(payload))!;
    }

    const conditions = (season: ResortConditions["season"]) =>
        vi.fn(async () => ({ season }) as ResortConditions);

    /** The slugs of the pages looked up by slug, in order. */
    const slugsLookedUp = (payload: Payload) =>
        (payload.find as unknown as ReturnType<typeof vi.fn>).mock.calls
            .map(
                ([args]) =>
                    (args as { where?: { slug?: { equals: string } } }).where
                        ?.slug?.equals
            )
            .filter(Boolean);

    it("comes from the source, once per context", async () => {
        const getConditions = conditions("summer");
        const { season } = await context(["conditions"], getConditions);
        expect(await season()).toBe("summer");
        expect(await season()).toBe("summer");
        expect(getConditions).toHaveBeenCalledOnce();
    });

    it("is winter when the source can't tell", async () => {
        const failing = await context(["conditions"], async () => {
            throw new Error("offline");
        });
        expect(await failing.season()).toBe("winter");

        const getConditions = conditions("summer");
        const noConditions = await context([], getConditions);
        expect(await noConditions.season()).toBe("winter");
        expect(getConditions).not.toHaveBeenCalled();
    });

    it("follows the off-season's previous and next seasons", async () => {
        const getConditions = vi.fn(
            async () =>
                ({
                    season: "closed",
                    previousSeason: {
                        season: "winter",
                        startsOn: "2020-11-20",
                        endsOn: "2021-04-30",
                    },
                    nextSeason: {
                        season: "summer",
                        startsOn: "2099-06-20",
                        endsOn: "2099-09-07",
                    },
                }) as ResortConditions
        );
        const { season } = await context(["conditions"], getConditions);
        expect(await season()).toBe("summer");
    });

    const homePages = [
        { id: 1, slug: "winter" },
        { id: 2, slug: "summer" },
    ];

    it("shows the switcher only when editors turn it on", async () => {
        const getConditions = conditions("winter");
        const settings = { winterHomePage: 1, summerHomePage: 2 };
        const shown = await context(
            ["conditions"],
            getConditions,
            { ...settings, switcher: true },
            homePages
        );
        expect(await shown.seasonSwitcher()).toEqual({
            season: "winter",
            root: "/",
            homePaths: { winter: "/winter", summer: "/summer" },
        });
        const hidden = await context(
            ["conditions"],
            getConditions,
            settings,
            homePages
        );
        expect(await hidden.seasonSwitcher()).toBeUndefined();
        // The settings are read; the home pages aren't looked up.
        expect(hidden.payload.find).not.toHaveBeenCalledWith(
            expect.objectContaining({ collection: "pages" })
        );
    });

    it("links to the home page at its own address for winter", async () => {
        const switcher = await context(
            ["conditions"],
            conditions("summer"),
            { summerHomePage: 2, switcher: true },
            homePages
        );
        expect(await switcher.seasonSwitcher()).toEqual({
            season: "summer",
            root: "/",
            homePaths: { winter: "/home", summer: "/summer" },
        });
    });

    it("only switches the navigation without a summer home page", async () => {
        const getConditions = conditions("winter");
        const unset = await context(["conditions"], getConditions, {
            switcher: true,
        });
        expect(await unset.seasonSwitcher()).toEqual({
            season: "winter",
            root: "/",
        });
        const unpublished = await context(
            ["conditions"],
            getConditions,
            { winterHomePage: 1, summerHomePage: 2, switcher: true },
            homePages.slice(0, 1)
        );
        expect(await unpublished.seasonSwitcher()).toEqual({
            season: "winter",
            root: "/",
        });
    });

    it("shows the season's home page at the site's address", async () => {
        const settings = { winterHomePage: 1, summerHomePage: 2 };
        const home = async (
            season: ResortConditions["season"],
            seasons: SeasonSettings,
            pages = homePages
        ) =>
            homePageSlug(
                await context(
                    ["conditions"],
                    conditions(season),
                    seasons,
                    pages
                )
            );
        expect(await home("winter", settings)).toBe("winter");
        expect(await home("summer", settings)).toBe("summer");
        // A missing summer home page falls back to the winter one.
        expect(await home("summer", settings, homePages.slice(0, 1))).toBe(
            "winter"
        );
        // Without a winter home page, winter uses the page called "home".
        expect(await home("winter", { summerHomePage: 2 })).toBe("home");
        expect(await home("summer", { summerHomePage: 2 })).toBe("summer");
        expect(await home("summer", {})).toBe("home");
    });

    it("looks up both seasons' home pages while the season is worked out", async () => {
        let known: () => void = () => {};
        const later = new Promise<void>((resolve) => (known = resolve));
        const getConditions = vi.fn(async () => {
            await later;
            return { season: "summer" } as ResortConditions;
        });
        const site = await context(
            ["conditions"],
            getConditions,
            { winterHomePage: 1, summerHomePage: 2 },
            homePages
        );
        const found = findHomePage<{ slug: string }>(site);
        // Both lookups are asked for before the season is known.
        await vi.waitFor(() =>
            expect(slugsLookedUp(site.payload)).toEqual(["winter", "summer"])
        );
        known();
        expect((await found)?.slug).toBe("summer");
    });

    it("shows the season's home page when the other one fails", async () => {
        const site = await context(
            ["conditions"],
            conditions("summer"),
            { winterHomePage: 1, summerHomePage: 2 },
            homePages
        );
        const find = site.payload.find as unknown as Mock<
            (args: { where: unknown }) => Promise<unknown>
        >;
        const lookUp = find.getMockImplementation()!;
        find.mockImplementation((args) =>
            JSON.stringify(args.where).includes('"winter"')
                ? Promise.reject(new Error("redirect"))
                : lookUp(args)
        );
        expect((await findHomePage<{ slug: string }>(site))?.slug).toBe(
            "summer"
        );
    });

    it("needs no season without a home page for each", async () => {
        const getConditions = conditions("summer");
        const site = await context(["conditions"], getConditions, {}, [
            { id: 3, slug: "home" },
        ]);
        expect((await findHomePage<{ slug: string }>(site))?.slug).toBe("home");
        expect(getConditions).not.toHaveBeenCalled();
    });

    it("skips the source when editors pin a season", async () => {
        const getConditions = conditions("summer");
        const { season } = await context(["conditions"], getConditions, {
            mode: "winter",
        });
        expect(await season()).toBe("winter");
        expect(getConditions).not.toHaveBeenCalled();
    });
});
