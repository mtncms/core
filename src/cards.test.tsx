import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import type { SerializedEditorState } from "@payloadcms/richtext-lexical/lexical";

import { createEditorialBlocks } from "./blocks/editorial.ts";
import { mtnManager } from "./mtnmanager/source.ts";
import { Cards } from "./render/basicBlocks.tsx";
import type { RenderContext } from "./render/context.ts";
import { richText } from "./showcase/richText.ts";

function render(items: Record<string, unknown>[]) {
    return renderToStaticMarkup(
        Cards({
            block: { blockType: "cards", items },
            context: { href: (path: string) => path } as RenderContext,
        })
    );
}

const titled = (count: number) =>
    Array.from({ length: count }, (_, n) => ({ title: `Card ${n + 1}` }));

describe("the cards block", () => {
    const fields = () => {
        const items = createEditorialBlocks("images", [], mtnManager())
            .find((each) => each.slug === "cards")
            ?.fields.find((field) => "name" in field && field.name === "items");
        return items?.type === "array" ? items : undefined;
    };

    it("needs a card, and a card has no buttons", () => {
        expect(fields()).toMatchObject({ minRows: 1, required: true });
        expect(
            fields()?.fields.some(
                (field) => "name" in field && field.name === "links"
            )
        ).toBe(false);
    });

    it("has no color by default", () => {
        expect(
            fields()?.fields.find(
                (field) => "name" in field && field.name === "cardTone"
            )
        ).toMatchObject({ defaultValue: "none" });
    });

    it.each([
        [1, 1],
        [2, 2],
        [3, 3],
        [4, 2],
        [5, 3],
        [6, 3],
    ])("lays out %i card(s) in %i column(s)", (count, columns) => {
        expect(render(titled(count))).toContain(`data-columns="${columns}"`);
    });

    it("shows nothing without cards", () => {
        expect(render([])).toBe("");
    });

    it("shows the badge, the title, the text, then the link", () => {
        const html = render([
            {
                badge: "New",
                title: "Lessons",
                content: richText("Three days.") as SerializedEditorState,
                link: { label: "Book", type: "custom", url: "/book" },
            },
        ]);
        expect(html).toContain('data-block="cards"');
        const order = ["New", "Lessons", "Three days.", "Book"].map((text) =>
            html.indexOf(text)
        );
        expect(order).not.toContain(-1);
        expect(order).toEqual([...order].sort((a, b) => a - b));
    });

    it("leaves out what a card doesn't have", () => {
        const html = render([{ title: "Just a title" }]);
        expect(html).not.toContain("mtn-badge");
        expect(html).not.toContain("mtn-content-card__media");
        expect(html).not.toContain("<a ");
        expect(html).not.toContain("mtn-content-card--linked");
    });

    it("puts the photo first", () => {
        const html = render([
            {
                title: "Lessons",
                image: { url: "/media/a.jpg", width: 800, height: 600 },
            },
        ]);
        expect(html.indexOf("/media/a.jpg")).toBeLessThan(
            html.indexOf("Lessons")
        );
    });

    it("asks for the link's text once it goes somewhere", () => {
        const link = fields()?.fields.find(
            (field) => "name" in field && field.name === "link"
        );
        const label =
            link?.type === "group"
                ? link.fields.find(
                      (field) => "name" in field && field.name === "label"
                  )
                : undefined;
        const validate = (label && "validate" in label
            ? label.validate
            : undefined) as unknown as (
            value: string | null,
            options: { siblingData: Record<string, unknown> }
        ) => true | string;
        const check = (value: string | null, siblingData: object) =>
            validate(value, { siblingData: { ...siblingData } });
        expect(check(null, { type: "reference", reference: null })).toBe(true);
        expect(check(null, { type: "custom", url: null })).toBe(true);
        expect(check(null, { type: "custom", url: "/book" })).toBeTypeOf(
            "string"
        );
        expect(
            check(null, {
                type: "reference",
                reference: { relationTo: "pages", value: 1 },
            })
        ).toBeTypeOf("string");
        expect(check("Book", { type: "custom", url: "/book" })).toBe(true);
    });

    it("links the whole card with its text and a chevron", () => {
        const html = render([
            {
                title: "Lessons",
                link: { label: "Book a lesson", type: "custom", url: "/book" },
            },
        ]);
        expect(html).toContain("mtn-content-card--linked");
        expect(html).toMatch(
            /<a href="\/book" class="mtn-card-link">Book a lesson<svg/
        );
    });

    it("leaves a card whose link goes nowhere, or has no text, unlinked", () => {
        const html = render([
            {
                title: "Unpublished",
                link: { label: "Book", type: "reference", reference: null },
            },
            {
                title: "No text",
                link: { label: "", type: "custom", url: "/book" },
            },
        ]);
        expect(html).not.toContain("mtn-content-card--linked");
        expect(html).not.toContain("<a ");
    });

    it("gives only a card with a color a tone, the others a border", () => {
        const html = render([
            { title: "Plain", cardTone: "none" },
            { title: "Colored", cardTone: "primary" },
        ]);
        expect(html.match(/data-tone="[^"]*"/g)).toEqual([
            'data-tone="primary"',
        ]);
    });
});
