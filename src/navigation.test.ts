import type { Payload } from "payload";
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import type { DataSource, ResortConditions, ResortData } from "./data/types.ts";
import { resolveOptions } from "./options.ts";
import {
    findNavigation,
    SiteHeader,
    type HeaderData,
} from "./render/chrome.tsx";
import { getRenderContext } from "./render/context.ts";

describe("findNavigation", () => {
    /**
     * A site whose header is `header`, and whose full header and footer
     * (with their links' pages) load once `loaded()` is called.
     */
    async function site(
        header: HeaderData,
        getConditions: ResortData["getConditions"]
    ) {
        let loaded: () => void = () => {};
        const links = new Promise<void>((resolve) => (loaded = resolve));
        const dataSource: DataSource = {
            name: "Test",
            capabilities: ["conditions", "hours"],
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
                    depth,
                }: {
                    collection: string;
                    depth?: number;
                }) => {
                    if (collection === "site-settings") {
                        return { docs: [{ id: 1, seasons: {} }] };
                    }
                    if (depth === 1) await links;
                    return { docs: [collection === "header" ? header : {}] };
                }
            ),
        } as unknown as Payload;
        const context = (await getRenderContext(payload))!;
        return { context, loaded };
    }

    const summer = () =>
        vi.fn(async () => ({ season: "summer" }) as ResortConditions);

    it("reads the status bar's data beside the links, once", async () => {
        const getConditions = summer();
        const header: HeaderData = {
            statusBar: { enabled: true },
        };
        const { context, loaded } = await site(header, getConditions);
        const navigation = findNavigation(context);
        await vi.waitFor(() =>
            expect(getConditions).toHaveBeenCalledWith({ facets: ["hours"] })
        );
        loaded();
        const found = await navigation;

        // The header's bar reuses the read.
        const shown = (await SiteHeader({
            context,
            header: found.header,
        })) as ReactElement<{ children: ReactElement[] }>;
        const bar = shown.props.children.find(
            (child) =>
                (child.props as { bar?: unknown }).bar ===
                found.header.statusBar
        )!;
        await (bar.type as (props: unknown) => Promise<unknown>)(bar.props);
        expect(getConditions).toHaveBeenCalledOnce();
    });

    it("looks up the season beside the links when they depend on it", async () => {
        const getConditions = summer();
        const header: HeaderData = {
            navItems: [
                {
                    label: "Lessons",
                    type: "menu",
                    children: [{ label: "Bike park", showIn: "summer" }],
                },
            ],
        } as HeaderData;
        const { context, loaded } = await site(header, getConditions);
        const navigation = findNavigation(context);
        await vi.waitFor(() =>
            expect(getConditions).toHaveBeenCalledWith({ facets: ["hours"] })
        );
        loaded();
        await navigation;
        expect(getConditions).toHaveBeenCalledOnce();
    });

    it("reads nothing a header without live data doesn't show", async () => {
        const getConditions = summer();
        const { context, loaded } = await site(
            { navItems: [{ label: "Tickets", type: "custom" }] } as HeaderData,
            getConditions
        );
        const navigation = findNavigation(context);
        loaded();
        await navigation;
        expect(getConditions).not.toHaveBeenCalled();
    });

    /** The bar's markup, for a resort in `conditions`. */
    async function bar(conditions: Partial<ResortConditions>, enabled = true) {
        const getConditions = vi.fn(async () => conditions as ResortConditions);
        const header: HeaderData = { statusBar: { enabled } };
        const { context } = await site(header, getConditions);
        const shown = (await SiteHeader({ context, header })) as ReactElement<{
            children: ReactElement[];
        }>;
        const element = shown.props.children.find(
            (child) =>
                (child.props as { bar?: unknown }).bar === header.statusBar
        )!;
        const rendered = await (
            element.type as (props: unknown) => Promise<ReactElement | null>
        )(element.props);
        return {
            html: rendered && renderToStaticMarkup(rendered),
            getConditions,
        };
    }

    const period = (season: "winter" | "summer", startsOn: string) => ({
        season,
        startsOn,
        endsOn: "2099-12-31",
    });

    it("says when the next season opens, between seasons", async () => {
        const winter = await bar({
            season: "closed",
            nextSeason: period("winter", "2099-12-10"),
        });
        expect(winter.html).toContain("Closed today");
        expect(winter.html).toContain("Opening day Dec 10");

        const coming = await bar({
            season: "closed",
            nextSeason: period("summer", "2099-06-10"),
        });
        expect(coming.html).toContain("Summer opening Jun 10");
    });

    it("leaves the next season out on a closed day in season", async () => {
        const { html } = await bar({
            season: "winter",
            hoursToday: null,
            nextSeason: period("summer", "2099-06-10"),
        });
        expect(html).toContain("Closed today");
        expect(html).not.toContain("Jun 10");
    });

    it("shows no bar, and reads nothing for it, when it's off", async () => {
        const { html, getConditions } = await bar({ season: "winter" }, false);
        expect(html).toBeNull();
        expect(getConditions).not.toHaveBeenCalled();
    });
});
