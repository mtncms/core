import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { translator } from "./i18n/index.ts";
import type { RenderContext } from "./render/context.ts";
import { PricingTable, ProgramsList } from "./render/visitBlocks.tsx";

function context(docs: Record<string, unknown>[]) {
    return {
        href: (path: string) => path,
        t: translator("en"),
        language: "en",
        settings: { currency: "USD" },
        payload: { find: async () => ({ docs }) },
    } as unknown as RenderContext;
}

const link = (url: string, label = "") => ({ type: "custom", url, label });

describe("product and program cards", () => {
    it("link the whole card with the link's text and a chevron", async () => {
        const html = (product: Record<string, unknown>) =>
            PricingTable({
                block: { blockType: "pricingTable" },
                context: context([
                    {
                        id: 1,
                        title: "Season pass",
                        category: "season_pass",
                        ...product,
                    },
                ]),
            }).then(renderToStaticMarkup);
        expect(await html({ link: link("/book", "Buy") })).toMatch(
            /<div class="mtn-card-links"><a href="\/book" class="mtn-card-link">Buy<svg.*<\/svg><\/a><\/div>/
        );
        expect(await html({ link: link("/passes", "Learn more") })).toMatch(
            /<a href="\/passes" class="mtn-card-link">Learn more<svg/
        );
        expect(await html({ link: link("/book", "Buy") })).not.toContain(
            "mtn-button"
        );
        expect(await html({ link: link("/book") })).not.toContain(
            "mtn-card-link"
        );
    });

    it("leave a product without links unlinked", async () => {
        const html = renderToStaticMarkup(
            await PricingTable({
                block: { blockType: "pricingTable" },
                context: context([
                    { id: 1, title: "Day ticket", category: "tickets" },
                ]),
            })
        );
        expect(html).not.toContain("mtn-card-link");
    });

    it("link a program's card to its page", async () => {
        const html = renderToStaticMarkup(
            await ProgramsList({
                block: { blockType: "programsList" },
                context: context([
                    {
                        id: 1,
                        title: "Mini rippers",
                        slug: "mini-rippers",
                        category: "lessons",
                    },
                ]),
            })
        );
        expect(html).toContain("<h3>Mini rippers</h3>");
        expect(html).toMatch(
            /<a href="[^"]*mini-rippers" class="mtn-card-link">Learn more<svg/
        );
    });

    it("take the block's card color", async () => {
        const docs = [{ id: 1, title: "Day ticket", category: "lift_ticket" }];
        const html = (block: Record<string, unknown>) =>
            PricingTable({ block, context: context(docs) }).then(
                renderToStaticMarkup
            );
        expect(await html({ cardTone: "palette-1" })).toContain(
            'data-tone="palette-1"'
        );
        expect(await html({ cardTone: "none" })).not.toContain("data-tone");
    });
});
