import type { Block } from "payload";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { createEditorialBlocks } from "./blocks/editorial.ts";
import { createFeedBlocks } from "./blocks/feeds.ts";
import { createLiveBlocks, unavailableBlocks } from "./blocks/live.ts";
import { defineSiteBlock } from "./blocks/site.ts";
import {
    createPageBlocks,
    detailLayoutField,
    unavailableNote,
} from "./collections/pages.ts";
import { withoutLiveData } from "./data/none.ts";
import { mtnManager } from "./mtnmanager/source.ts";
import { resolveOptions } from "./options.ts";
import { defineBlockRenderers, RenderBlocks } from "./render/blocks.tsx";
import type { RenderContext } from "./render/context.ts";

import { resolveBlocks } from "./test/blocks.ts";
const deal = defineSiteBlock({
    slug: "siteLiftTicketDeal",
    labels: { singular: "Lift ticket deal", plural: "Lift ticket deals" },
    fields: [{ name: "heading", type: "text" }],
    detail: true,
});

const groomers = defineSiteBlock({
    slug: "siteGroomingPlan",
    labels: { singular: "Grooming plan", plural: "Grooming plans" },
    fields: [],
    capability: "runs",
});

const slugs = (blocks: Block[]) => blocks.map((block) => block.slug);

describe("site blocks", () => {
    it("need a slug that starts with site, so they can't take one of MtnCMS's", () => {
        expect(() =>
            defineSiteBlock({
                slug: "promo" as `site${string}`,
                fields: [],
            })
        ).toThrow(/siteLiftTicketDeal/);
        const core = [
            ...createEditorialBlocks("images", [], mtnManager()),
            ...createFeedBlocks(),
            ...createLiveBlocks(mtnManager(), [], "images"),
        ];
        expect(slugs(core).filter((slug) => slug.startsWith("site"))).toEqual(
            []
        );
    });

    it("are each made with defineSiteBlock(), once", () => {
        expect(() =>
            resolveOptions({
                resort: "summit-peak",
                blocks: [{ slug: "siteDeal", fields: [] } as never],
            })
        ).toThrow(/defineSiteBlock/);
        expect(() =>
            resolveOptions({ resort: "summit-peak", blocks: [deal, deal] })
        ).toThrow(/two "siteLiftTicketDeal" blocks/);
    });

    it("come after MtnCMS's blocks, with a background", () => {
        const blocks = createPageBlocks(
            resolveOptions({ resort: "summit-peak", blocks: [deal] })
        );
        expect(slugs(blocks).at(-1)).toBe("siteLiftTicketDeal");
        const fields = JSON.stringify(blocks.at(-1)?.fields);
        expect(fields).toContain('"name":"tone"');
    });

    it("are offered below details only when asked", () => {
        const options = resolveOptions({
            resort: "summit-peak",
            blocks: [deal, groomers],
        });
        const field = detailLayoutField(options);
        const blocks = resolveBlocks(field.blocks, createPageBlocks(options));
        expect(slugs(blocks)).toContain("siteLiftTicketDeal");
        expect(slugs(blocks)).not.toContain("siteGroomingPlan");
    });

    it("are hidden, not left out, when the source lacks their data", () => {
        const options = resolveOptions({
            resort: "summit-peak",
            dataSource: null,
            blocks: [deal, groomers],
        });
        const blocks = createPageBlocks(options);
        expect(slugs(blocks)).toContain("siteGroomingPlan");
        expect(unavailableBlocks(options.dataSource, blocks)).toContain(
            "siteGroomingPlan"
        );
        expect(unavailableBlocks(options.dataSource, blocks)).not.toContain(
            "siteLiftTicketDeal"
        );
        expect(unavailableNote(blocks, withoutLiveData("MtnManager"))).toMatch(
            /Grooming plan/
        );
        expect(unavailableBlocks(mtnManager(), blocks)).toEqual([]);
    });
});

describe("rendering site blocks", () => {
    const warn = vi.fn();
    const context = (blocks?: RenderContext["blocks"]) =>
        ({ blocks, payload: { logger: { warn } } }) as unknown as RenderContext;

    it("uses the render context's renderer, in a section named for the block", async () => {
        const renderers = defineBlockRenderers({
            siteLiftTicketDeal: ({ block }) => <h2>{String(block.heading)}</h2>,
        });
        const html = renderToStaticMarkup(
            await RenderBlocks({
                blocks: [
                    {
                        blockType: "siteLiftTicketDeal",
                        heading: "Two for one",
                        tone: "accent",
                    },
                ],
                context: context(renderers),
            })
        );
        expect(html).toBe(
            '<div class="mtn-band" data-tone="accent"><section class="mtn-block" data-block="site-lift-ticket-deal"><h2>Two for one</h2></section></div>'
        );
    });

    it("skips a block nothing renders, and says so once", async () => {
        for (let i = 0; i < 2; i++) {
            const html = renderToStaticMarkup(
                await RenderBlocks({
                    blocks: [{ blockType: "siteGroomingPlan" }],
                    context: context(),
                })
            );
            expect(html).toBe("");
        }
        expect(warn).toHaveBeenCalledTimes(1);
    });
});
