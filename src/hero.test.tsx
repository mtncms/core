import type { Field } from "payload";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { createEditorialBlocks } from "./blocks/editorial.ts";
import { mtnManager } from "./mtnmanager/source.ts";
import { translator } from "./i18n/index.ts";
import { Hero } from "./render/hero.tsx";
import type { RenderContext } from "./render/context.ts";

const photo = {
    url: "/media/summit.jpg",
    alt: "",
    width: 1200,
    height: 800,
};

function render(block: Record<string, unknown>) {
    const context = {
        t: translator("en-US"),
        locale: "en-US",
        href: (path: string) => path,
        source: mtnManager(),
    } as unknown as RenderContext;
    return renderToStaticMarkup(
        Hero({ block: { blockType: "hero", ...block }, context })
    );
}

/** A named field, at any depth. */
function findField(fields: Field[], name: string): Field | undefined {
    for (const field of fields) {
        if ("name" in field && field.name === name) return field;
        const inner =
            "fields" in field
                ? findField(field.fields as Field[], name)
                : undefined;
        if (inner) return inner;
    }
    return undefined;
}

describe("the hero block", () => {
    it("links its button to a page on the site by default", () => {
        const hero = createEditorialBlocks("images", [], mtnManager()).find(
            (block) => block.slug === "hero"
        );
        const button = hero?.fields.find(
            (field) => "name" in field && field.name === "button"
        );
        const type =
            button && "fields" in button
                ? button.fields.find(
                      (field) => "name" in field && field.name === "type"
                  )
                : undefined;
        expect(type).toMatchObject({ defaultValue: "reference" });
    });

    it("takes up to three snow metrics", () => {
        const hero = createEditorialBlocks("images", [], mtnManager()).find(
            (block) => block.slug === "hero"
        );
        const snowMetrics = findField(hero?.fields ?? [], "snowMetrics");
        const validate = (value: string[]) =>
            (
                snowMetrics as {
                    validate: (value: string[], options: object) => unknown;
                }
            ).validate(value, { req: {} });
        expect(validate([])).toBe(true);
        expect(validate(["snowBest", "snow7d", "baseDepth"])).toBe(true);
        expect(
            validate(["snowBest", "snow7d", "snowSeason", "baseDepth"])
        ).toBe("Choose up to 3.");
    });

    it("shows a button below the heading and subheading", () => {
        const html = render({
            heading: "Welcome",
            subheading: "Open daily",
            button: { label: "Buy tickets", type: "custom", url: "/tickets" },
        });
        expect(html).toMatch(
            /<h1>Welcome<\/h1><p>Open daily<\/p><div class="mtn-links"><a [^>]*href="\/tickets"[^>]*>Buy tickets<\/a><\/div>/
        );
    });

    it("leaves out a button without a label or a link", () => {
        for (const button of [
            { label: "", type: "custom", url: "/tickets" },
            { label: "Buy tickets", type: "custom", url: "" },
            undefined,
        ]) {
            expect(render({ heading: "Welcome", button })).not.toContain(
                "mtn-links"
            );
        }
    });

    it("shows the photo without its overlay when there's no text on it", () => {
        const bare = render({ image: photo });
        expect(bare).not.toContain("<h1");
        expect(bare).toContain("mtn-hero--image mtn-hero--bare");
        expect(render({ image: photo, heading: "Welcome" })).not.toContain(
            "mtn-hero--bare"
        );
        expect(
            render({ image: photo, subheading: "Open daily" })
        ).not.toContain("mtn-hero--bare");
    });
});
