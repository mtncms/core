import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { createEditorialBlocks } from "./blocks/editorial.ts";
import { translator } from "./i18n/index.ts";
import { mtnManager } from "./mtnmanager/source.ts";
import type { RenderContext } from "./render/context.ts";
import { Embed } from "./render/embedBlock.tsx";

function render(block: Record<string, unknown>) {
    const context = {
        t: translator("en-US"),
        locale: "en-US",
        href: (path: string) => path,
    } as unknown as RenderContext;
    return renderToStaticMarkup(
        Embed({ block: { blockType: "embed", ...block }, context })
    );
}

describe("the embed block", () => {
    const block = () =>
        createEditorialBlocks("images", [], mtnManager()).find(
            (each) => each.slug === "embed"
        );

    it("is offered with the content blocks", () => {
        expect(
            block()?.fields.flatMap((field) =>
                field.type === "row"
                    ? field.fields.map((each) => "name" in each && each.name)
                    : ["name" in field && field.name]
            )
        ).toEqual([
            "heading",
            "url",
            "title",
            "shape",
            "height",
            "allow",
            "caption",
        ]);
    });

    it("accepts only https:// links", () => {
        const url = block()?.fields.find(
            (field) => "name" in field && field.name === "url"
        ) as { validate: (value: string) => true | string };
        expect(url.validate("https://booking.example.com/widget?x=1")).toBe(
            true
        );
        for (const value of [
            "http://example.com",
            "javascript:alert(1)",
            "example.com",
            "",
        ]) {
            expect(url.validate(value)).toBe(
                "Use the page's full https:// URL."
            );
        }
    });

    it("is a frame at a fixed height, titled by its heading", () => {
        const html = render({
            heading: "Book a lesson",
            url: "https://booking.example.com/widget?a=1&b=2",
            shape: "height",
            height: 720,
            allow: ["fullscreen", "payment"],
            caption: "Powered by Example",
        });
        expect(html).toContain('data-block="embed"');
        expect(html).toContain('data-shape="height"');
        expect(html).toContain(
            '<h2 class="mtn-block__heading">Book a lesson</h2>'
        );
        expect(html).toContain(
            'src="https://booking.example.com/widget?a=1&amp;b=2"'
        );
        expect(html).toContain('title="Book a lesson"');
        expect(html).toContain('allow="fullscreen; payment"');
        expect(html).toContain('loading="lazy"');
        expect(html).toContain("--mtn-embed-height:720px");
        expect(html).toContain(
            '<figcaption class="mtn-embed__caption">Powered by Example</figcaption>'
        );
    });

    it("takes a shape, its own title and only known permissions", () => {
        const html = render({
            url: "https://stream.example.com/live",
            title: "Base area live stream",
            shape: "wide",
            allow: ["camera", "usb"],
        });
        expect(html).toContain('data-shape="wide"');
        expect(html).toContain("--mtn-embed-aspect:16 / 9");
        expect(html).toContain('title="Base area live stream"');
        expect(html).toContain('allow="camera"');
        expect(html).not.toContain("<h2");
        expect(html).not.toContain("figcaption");
    });

    it("falls back to the link's host for a title, and no permissions", () => {
        const html = render({ url: "https://forms.example.com/f/1" });
        expect(html).toContain('title="forms.example.com"');
        expect(html).not.toContain("allow=");
    });

    it("isn't shown without an https:// link", () => {
        expect(render({ url: "http://example.com" })).toBe("");
        expect(render({ url: "javascript:alert(1)" })).toBe("");
        expect(render({})).toBe("");
    });
});
