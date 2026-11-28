import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { createEditorialBlocks } from "./blocks/editorial.ts";
import { mtnManager } from "./mtnmanager/source.ts";
import { Quotes } from "./render/quoteBlock.tsx";

function render(block: Record<string, unknown>) {
    return renderToStaticMarkup(
        Quotes({ block: { blockType: "quote", ...block } })
    );
}

const review = {
    quote: "Best groomers in the state.\n\nThe lodge chili is worth the drive.",
    name: "Sarah M.",
    detail: "Google review",
    icon: { url: "/media/google.png", width: 64, height: 64, alt: "Google" },
    url: "https://maps.app.goo.gl/abc",
};

describe("the quote block", () => {
    const block = () =>
        createEditorialBlocks("images", [], mtnManager()).find(
            (each) => each.slug === "quote"
        );

    it("has one to three quotes, each with who said it and an icon", () => {
        const quotes = block()?.fields.find(
            (field) => "name" in field && field.name === "quotes"
        );
        expect(quotes).toMatchObject({ minRows: 1, maxRows: 3 });
        expect(
            quotes && "fields" in quotes
                ? quotes.fields.flatMap((field) =>
                      field.type === "row"
                          ? field.fields.map(
                                (each) => "name" in each && each.name
                            )
                          : ["name" in field && field.name]
                  )
                : []
        ).toEqual(["quote", "name", "detail", "icon", "url"]);
    });

    it("shows a quote's paragraphs, its icon, and its name linking to it", () => {
        const html = render({ heading: "What skiers say", quotes: [review] });
        expect(html).toContain('data-block="quote"');
        expect(html).toContain('data-count="1"');
        expect(html).toContain(
            '<h2 class="mtn-block__heading">What skiers say</h2>'
        );
        expect(html).toContain(
            '<blockquote class="mtn-quote__text" cite="https://maps.app.goo.gl/abc"><p>Best groomers in the state.</p><p>The lodge chili is worth the drive.</p></blockquote>'
        );
        expect(html).toContain('src="/media/google.png"');
        expect(html).toContain('alt=""');
        expect(html).toContain(
            '<a href="https://maps.app.goo.gl/abc" target="_blank" rel="noopener">Sarah M.</a>'
        );
        expect(html).toContain(
            '<span class="mtn-quote__detail">Google review</span>'
        );
    });

    it("colors each quote's mark, and leaves out empty quotes", () => {
        const html = render({
            quotes: [
                { quote: "Great day." },
                { quote: "  " },
                { quote: "Fun." },
            ],
        });
        expect(html).toContain('data-count="2"');
        expect(html).toContain('data-color="palette-1"');
        expect(html).toContain('data-color="palette-2"');
        expect(html).not.toContain("figcaption");
        expect(html).not.toContain("<h2");
    });

    it("drops a link that isn't one", () => {
        const html = render({
            quotes: [{ quote: "Hi", name: "Al", url: "javascript:alert(1)" }],
        });
        expect(html).not.toContain("<a");
        expect(html).not.toContain("cite=");
        expect(html).toContain('<span class="mtn-quote__name">Al</span>');
    });

    it("isn't shown without a quote", () => {
        expect(render({ quotes: [] })).toBe("");
        expect(render({})).toBe("");
    });
});
