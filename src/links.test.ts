import type { SerializedEditorState } from "@payloadcms/richtext-lexical/lexical";
import type { Config } from "payload";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { createSettings } from "./collections/settings.ts";
import {
    buttonLink,
    isLinkUrl,
    linkableCollections,
    linkFields,
} from "./fields/links.ts";
import { withoutLiveData } from "./data/none.ts";
import { documentHref, linkHref } from "./render/links.ts";
import { mtnCMS } from "./plugin.ts";
import { groupRelationships, Prose, ProseImage } from "./render/Prose.tsx";

describe("linkHref", () => {
    it("goes to a referenced document's page", () => {
        const link = (relationTo: string, slug: string) =>
            linkHref({
                type: "reference",
                reference: { relationTo, value: { id: 1, slug } },
            });
        expect(link("pages", "conditions")).toBe("/conditions");
        expect(link("pages", "home")).toBe("/");
        expect(link("news", "new-lift")).toBe("/news/new-lift");
        expect(link("jobs", "lift-operator")).toBe("/jobs/lift-operator");
    });

    it("goes to an uploaded document's file", () => {
        expect(
            linkHref({
                type: "reference",
                reference: {
                    relationTo: "documents",
                    value: { id: 2, url: "/api/documents/file/waiver.pdf" },
                },
            })
        ).toBe("/api/documents/file/waiver.pdf");
        expect(documentHref("documents", 2)).toBeUndefined();
    });

    it("puts pages in the page's language, but not files", () => {
        const fr = { href: (path: string) => `/fr${path}` };
        expect(
            linkHref(
                {
                    type: "reference",
                    reference: {
                        relationTo: "pages",
                        value: { slug: "hours" },
                    },
                },
                fr
            )
        ).toBe("/fr/hours");
        expect(linkHref({ type: "custom", url: "/hours" }, fr)).toBe(
            "/fr/hours"
        );
        expect(
            linkHref(
                {
                    type: "reference",
                    reference: {
                        relationTo: "documents",
                        value: { url: "/api/documents/file/menu.pdf" },
                    },
                },
                fr
            )
        ).toBe("/api/documents/file/menu.pdf");
    });

    it("has nowhere to go for a document visitors can't see", () => {
        // Unpublished or deleted documents aren't populated: an ID, or nothing.
        expect(
            linkHref({
                type: "reference",
                reference: { relationTo: "pages", value: 7 },
            })
        ).toBeUndefined();
        expect(
            linkHref({ type: "reference", reference: null, url: "/stale" })
        ).toBeUndefined();
        expect(documentHref("images", { id: 1, slug: "x" })).toBeUndefined();
    });

    it("uses the URL of custom links, and of links saved before references", () => {
        expect(linkHref({ type: "custom", url: "https://shop.example" })).toBe(
            "https://shop.example"
        );
        expect(linkHref({ url: "/hours" })).toBe("/hours");
        expect(linkHref({ type: "custom", url: "" })).toBeUndefined();
        expect(linkHref({ type: "menu", url: "/x" })).toBeUndefined();
    });

    it("leaves out a URL the field wouldn't take, however it was saved", () => {
        for (const url of [
            "javascript:alert(1)",
            "data:text/html,<script>alert(1)</script>",
            "//evil.example",
        ]) {
            expect(linkHref({ type: "custom", url }), url).toBeUndefined();
        }
    });
});

describe("link fields", () => {
    it("can link to amenities whatever the source, so the schema doesn't depend on it", () => {
        expect(linkableCollections()).toContain("amenities");
    });

    it("accept site paths and web, email and phone links", () => {
        for (const url of [
            "/conditions",
            "#tickets",
            "https://shop.example/passes",
            "mailto:info@resort.example",
            "tel:+14065550100",
        ]) {
            expect(isLinkUrl(url), url).toBe(true);
        }
        for (const url of [
            "javascript:alert(1)",
            "//evil.example",
            "conditions",
            "data:text/html,x",
        ]) {
            expect(isLinkUrl(url), url).toBe(false);
        }
    });

    it("link to pages and to uploaded documents", () => {
        const [, reference] = linkFields(["pages"]) as {
            relationTo?: string[];
        }[];
        expect(reference.relationTo).toEqual(["pages", "documents"]);
    });

    it("require a page or a URL, whichever the link is to", () => {
        const [, reference, url] = linkFields(["pages"]) as {
            validate: (value: unknown, options: unknown) => unknown;
        }[];
        const check = (field: typeof reference, value: unknown, type: string) =>
            field.validate(value, { siblingData: { type } });
        expect(check(reference, null, "reference")).toEqual(expect.any(String));
        expect(check(reference, null, "custom")).toBe(true);
        expect(check(url, "", "custom")).toEqual(expect.any(String));
        expect(check(url, "javascript:alert(1)", "custom")).toEqual(
            expect.any(String)
        );
        expect(check(url, "/hours", "custom")).toBe(true);
        expect(check(url, null, "reference")).toBe(true);
    });

    it("keep the url column links had before references", () => {
        const header = createSettings(
            "images",
            ["pages"],
            withoutLiveData("Example")
        ).find((global) => global.slug === "header");
        const navItems = header?.fields.find(
            (field) => "name" in field && field.name === "navItems"
        ) as { fields: { name?: string }[] } | undefined;
        expect(navItems?.fields.map((field) => field.name)).toEqual([
            undefined, // the label and "Show in" row
            "type",
            "reference",
            "url",
            "children",
        ]);
    });
});

describe("buttonLink", () => {
    it("takes its name and description as options", () => {
        const linkTo = linkableCollections();
        expect(buttonLink(linkTo, { name: "button" })).toMatchObject({
            name: "button",
        });
        expect(buttonLink(linkTo).admin).toBeUndefined();
        expect(
            buttonLink(linkTo, { description: "Shown below." }).admin
        ).toEqual({ description: "Shown below." });
    });
});

describe("groupRelationships", () => {
    const card = (slug: string | null) => ({
        type: "relationship",
        version: 2,
        relationTo: "pages",
        value: slug ? { id: slug, slug } : null,
    });
    const text = (value: string) => ({
        type: "paragraph",
        version: 1,
        children: [{ type: "text", version: 1, text: value }],
    });
    const empty = { type: "paragraph", version: 1, children: [] };
    const grouped = (...children: object[]) =>
        groupRelationships({
            root: { type: "root", children, version: 1 },
        } as unknown as Parameters<typeof groupRelationships>[0]).root.children;

    it("puts relationships side by side into one group", () => {
        const nodes = grouped(
            text("a"),
            card("x"),
            empty,
            card("y"),
            text("b")
        );
        expect(nodes.map((node) => node.type)).toEqual([
            "paragraph",
            "mtnRelationshipGroup",
            "paragraph",
        ]);
        expect(
            (nodes[1] as unknown as { children: unknown[] }).children
        ).toEqual([card("x"), card("y")]);
    });

    it("leaves one on its own, and text between them, as it is", () => {
        const nodes = grouped(card("x"), text("a"), card("y"), empty);
        expect(nodes).toEqual([card("x"), text("a"), card("y"), empty]);
    });

    it("leaves out ones visitors can't see, so they don't split a row", () => {
        const nodes = grouped(card("x"), card(null), card("y"));
        expect(nodes).toHaveLength(1);
        expect(
            (nodes[0] as unknown as { children: unknown[] }).children
        ).toEqual([card("x"), card("y")]);
        expect(grouped(card(null), card("y"))).toEqual([card("y")]);
    });
});

describe("buttons in rich text", () => {
    const context = {
        href: (path: string) => `/fr${path}`,
    } as Parameters<typeof Prose>[0]["context"];
    const prose = (...children: object[]) =>
        renderToStaticMarkup(
            Prose({
                data: {
                    root: { type: "root", version: 1, children },
                } as unknown as SerializedEditorState,
                context,
            })
        );
    const buttons = (...links: object[]) => ({
        type: "block",
        version: 2,
        fields: { id: "1", blockType: "buttons", links },
    });

    it("are a block of the editor's, with the site's links", () => {
        const config = mtnCMS({ resort: "demo" })({} as Config) as Config;
        const block = config.blocks?.find((each) => each.slug === "buttons");
        expect(
            block?.fields.map((field) => "name" in field && field.name)
        ).toEqual(["links"]);
        expect(config.editor).toBeDefined();
    });

    it("show as a row, the first standing out, leaving out ones with nowhere to go", () => {
        const html = prose(
            buttons(
                { label: "Buy tickets", type: "custom", url: "/tickets" },
                {
                    label: "Hidden",
                    type: "reference",
                    reference: { relationTo: "pages", value: 7 },
                },
                {
                    label: "Hours",
                    type: "reference",
                    reference: {
                        relationTo: "pages",
                        value: { slug: "hours" },
                    },
                }
            )
        );
        expect(html).toContain(
            '<div class="mtn-links"><a href="/fr/tickets" class="mtn-button">Buy tickets</a><a href="/fr/hours" class="mtn-button mtn-button--secondary">Hours</a></div>'
        );
        expect(html).not.toContain("Hidden");
        expect(prose(buttons())).not.toContain("mtn-links");
    });
});

describe("images in rich text", () => {
    const photo = {
        url: "/media/lift.jpg",
        alt: "The new lift",
        width: 2000,
        height: 1000,
        variants: { small: { url: "/media/lift-480.webp", width: 480 } },
    };
    const context = (find: (id: unknown) => Promise<unknown>) =>
        ({
            href: (path: string) => path,
            payload: {
                config: { custom: { mtncms: { imageCollection: "images" } } },
                findByID: ({ id }: { id: unknown }) => find(id),
            },
        }) as unknown as Parameters<typeof ProseImage>[0]["context"];
    const image = async (value: unknown, find = async () => photo) =>
        renderToStaticMarkup(
            await ProseImage({ value, context: context(find) })
        );

    it("have srcset, at most the content's width", async () => {
        const html = await image(photo);
        expect(html).toContain('srcSet="/media/lift-480.webp 480w');
        expect(html).toContain('sizes="(min-width: 48em) 48em, 100vw"');
        expect(html).toContain('alt="The new lift"');
    });

    it("are looked up when the text has only their ID", async () => {
        expect(await image(7)).toContain('src="/media/lift.jpg"');
    });

    it("are left out once deleted", async () => {
        const html = await image(7, async () => {
            throw new Error("Not found");
        });
        expect(html).toBe("");
    });
});
