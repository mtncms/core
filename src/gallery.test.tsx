import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { createEditorialBlocks } from "./blocks/editorial.ts";
import { mtnManager } from "./mtnmanager/source.ts";
import { translator } from "./i18n/index.ts";
import type { RenderContext } from "./render/context.ts";
import { Gallery } from "./render/gallery.tsx";

const photo = (name: string, width = 1200, height = 800) => ({
    url: `/media/${name}.jpg`,
    alt: `${name} alt`,
    width,
    height,
    variants: { small: { url: `/media/${name}-600.jpg`, width: 600 } },
});

function render(block: Record<string, unknown>) {
    const context = {
        t: translator("en-US"),
        locale: "en-US",
        href: (path: string) => path,
    } as unknown as RenderContext;
    return renderToStaticMarkup(
        Gallery({ block: { blockType: "gallery", ...block }, context })
    );
}

describe("the photo gallery block", () => {
    it("is offered with the content blocks", () => {
        const block = createEditorialBlocks("images", [], mtnManager()).find(
            (each) => each.slug === "gallery"
        );
        expect(
            block?.fields.map((field) => "name" in field && field.name)
        ).toEqual(["heading", "photos", "fullScreen"]);
    });

    it("shows its photos, the first's title and description below", () => {
        const html = render({
            heading: "Summer at the mountain",
            photos: [
                {
                    id: "a",
                    image: photo("lake", 800, 1200),
                    title: "The lake",
                    description: "A short walk from the gondola.",
                },
                { id: "b", image: photo("trail") },
                // Its upload was deleted.
                { id: "c", image: null, title: "Gone" },
            ],
        });
        expect(html).toContain('data-block="gallery"');
        expect(html).toContain("Summer at the mountain");
        expect(html).toContain('aria-label="Summer at the mountain"');
        // The controls on the heading's line, above the photos.
        expect(html).toMatch(
            /mtn-gallery__head"><h2 class="mtn-block__heading">Summer at the mountain<\/h2><div class="mtn-gallery__nav"/
        );
        expect(html.indexOf("mtn-gallery__nav")).toBeLessThan(
            html.indexOf("mtn-gallery__track")
        );
        expect(html).toContain('srcSet="/media/lake-600.jpg 600w');
        expect(html).toContain('alt="trail alt"');
        expect(html).not.toContain("Gone");
        // Only the photo in the middle has its caption shown.
        expect(html).toContain("The lake");
        expect(html).toContain("A short walk from the gondola.");
        // Each opens full size, the first and last can reach the middle.
        expect(html).toContain('href="/media/trail.jpg"');
        expect(html).toContain("--mtn-gallery-first:0.6666");
        expect(html).toContain("--mtn-gallery-last:1.5");
    });

    it("goes round from three photos, the last on the left of the first", () => {
        const html = render({
            photos: ["lake", "trail", "summit"].map((name) => ({
                id: name,
                image: photo(name),
                title: name,
            })),
        });
        expect(html).toContain('data-loop="start"');
        const items = [
            ...html.matchAll(/<li((?: [^>]*)?)>.*?alt="(\w+) alt"/g),
        ].map(([, attributes, name]) => [
            name,
            attributes.includes("aria-hidden"),
        ]);
        // The copy is hidden from screen readers, and the first is active.
        expect(items).toEqual([
            ["summit", true],
            ["lake", false],
            ["trail", false],
            ["summit", false],
        ]);
        expect(html).toMatch(
            /<li data-active="true"><a [^>]*href="\/media\/lake.jpg"/
        );
        expect(html).toContain('<p class="mtn-gallery__title">lake</p>');
        // Below it, which photo of how many.
        expect(html).toMatch(
            /mtn-gallery__position[^>]*>1(<!-- -->)? \/ (<!-- -->)?3</
        );
        // Neither arrow stops at an end.
        expect(html).not.toContain("disabled");
    });

    it("stops at the ends with two photos", () => {
        const html = render({
            photos: [{ image: photo("lake") }, { image: photo("trail") }],
        });
        expect(html).not.toContain("data-loop");
        expect(html).not.toContain('aria-hidden="true"><a');
        expect(html).toMatch(/aria-label="Previous photo" disabled=""/);
    });

    it("shows the middle photo's button beside its title", () => {
        const html = render({
            photos: [
                {
                    image: photo("lake"),
                    title: "Lessons",
                    button: {
                        label: "Book a lesson",
                        type: "custom",
                        url: "https://book.example/lessons",
                    },
                },
                {
                    image: photo("trail"),
                    // No label: no button.
                    button: { type: "custom", url: "/trails" },
                },
            ],
        });
        expect(html).toContain(
            '<a class="mtn-button" href="https://book.example/lessons" target="_blank" rel="noopener noreferrer">Book a lesson</a>'
        );
        expect(html).not.toContain("/trails");
    });

    it("leaves out the links when photos don't open full screen", () => {
        const html = render({
            fullScreen: false,
            photos: [{ image: photo("lake") }, { image: photo("trail") }],
        });
        expect(html).not.toContain("<a ");
        expect(html).toContain('aria-label="Photos"');
        expect(html).toContain('aria-label="Next photo"');
    });

    it("shows nothing without photos", () => {
        expect(render({ photos: [{ image: 4 }] })).toBe("");
    });
});
