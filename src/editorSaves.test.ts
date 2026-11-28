import { beforeEach, describe, expect, it, vi } from "vitest";

const cleared = vi.hoisted(() => ({
    paths: [] as string[],
    tags: [] as string[],
    /** Each change's `reason`, as `onRevalidate` hears it. */
    reasons: [] as (string | undefined)[],
}));
vi.mock("next/cache.js", () => ({
    revalidatePath: (path: string) => cleared.paths.push(path),
    revalidateTag: (tag: string) => cleared.tags.push(tag),
}));

import type { CollectionSlug } from "payload";

import { resortOptions } from "./options.ts";
import { startSite } from "./test/seeding.ts";

/**
 * What an editor's save clears, in a real database: Payload saves a draft
 * as a version, leaving what visitors see alone.
 */
const site = startSite("saves", null, {
    onRevalidate: ({ reason }) => {
        cleared.reasons.push(reason);
    },
});
const as = { ...resortOptions({ slug: "demo" }), overrideAccess: true };

function paragraph(text: string) {
    return {
        root: {
            type: "root",
            version: 1,
            direction: null,
            format: "",
            indent: 0,
            children: [
                {
                    type: "paragraph",
                    version: 1,
                    direction: null,
                    format: "",
                    indent: 0,
                    textFormat: 0,
                    children: [
                        {
                            type: "text",
                            version: 1,
                            text,
                            detail: 0,
                            format: 0,
                            mode: "normal",
                            style: "",
                        },
                    ],
                },
            ],
        },
    };
}

function whatCleared() {
    if (cleared.tags.includes("mtn:demo")) return "site";
    return cleared.paths.length ? "page" : "nothing";
}

describe("an editor's save", () => {
    let id: number | string;

    beforeEach(() => {
        cleared.paths.length = 0;
        cleared.tags.length = 0;
        cleared.reasons.length = 0;
    });

    const update = (data: Record<string, unknown>, draft = false) =>
        site.payload.update({
            collection: "pages" as CollectionSlug,
            id,
            data: data as never,
            draft,
            ...as,
        });

    it("clears a new page's own paths", async () => {
        ({ id } = await site.payload.create({
            collection: "pages" as CollectionSlug,
            data: {
                title: "Lift tickets",
                slug: "lift-tickets",
                _status: "published",
            } as never,
            ...as,
        }));
        expect(whatCleared()).toBe("page");
        expect(cleared.paths.join()).toContain("/lift-tickets");
        // What it shows: a CDN may show the old copy once more.
        expect(new Set(cleared.reasons)).toEqual(new Set(["content"]));
    });

    it("clears a published page's own paths when it changes", async () => {
        await update({ title: "Tickets", _status: "published" });
        expect(whatCleared()).toBe("page");
    });

    it("clears nothing for a draft, nor publishing it unchanged in slug", async () => {
        await update({ title: "Tickets and passes", _status: "draft" }, true);
        expect(whatCleared()).toBe("nothing");
        await update({ _status: "published" });
        expect(whatCleared()).toBe("page");
    });

    it("clears the site when its slug changes: links to it do", async () => {
        await update({ slug: "tickets", _status: "published" });
        expect(whatCleared()).toBe("site");
        // The page, and the redirect from its old address.
        expect(new Set(cleared.reasons)).toEqual(new Set(["links"]));
    });

    it("clears the site when it's unpublished, then nothing for its drafts", async () => {
        // A draft is waiting, as the admin's unpublish often finds.
        await update({ title: "Passes", _status: "draft" }, true);
        cleared.tags.length = 0;
        cleared.reasons.length = 0;
        await update({ _status: "draft" });
        expect(whatCleared()).toBe("site");
        expect(new Set(cleared.reasons)).toEqual(new Set(["links"]));
        cleared.tags.length = 0;
        await update({ title: "Season passes", _status: "draft" }, true);
        expect(whatCleared()).toBe("nothing");
    });

    it("clears the site when it's published again", async () => {
        await update({ _status: "published" });
        expect(whatCleared()).toBe("site");
    });

    it("clears nothing for an article's draft, and the site when it's published", async () => {
        const article = await site.payload.create({
            collection: "news" as CollectionSlug,
            data: {
                title: "Opening day",
                content: paragraph("The lifts start at nine."),
                _status: "draft",
            } as never,
            draft: true,
            ...as,
        });
        expect(whatCleared()).toBe("nothing");
        await site.payload.update({
            collection: "news" as CollectionSlug,
            id: article.id,
            data: { _status: "published" } as never,
            ...as,
        });
        expect(whatCleared()).toBe("site");
        expect(new Set(cleared.reasons)).toEqual(new Set(["links"]));
        cleared.tags.length = 0;
        await site.payload.update({
            collection: "news" as CollectionSlug,
            id: article.id,
            data: { title: "Opening day is here", _status: "draft" } as never,
            draft: true,
            ...as,
        });
        expect(whatCleared()).toBe("nothing");
    });

    it("tells a CDN an article's change in place is only its content", async () => {
        const article = await site.payload.create({
            collection: "news" as CollectionSlug,
            data: {
                title: "Night skiing",
                content: paragraph("Fridays until nine."),
                _status: "published",
            } as never,
            ...as,
        });
        cleared.tags.length = 0;
        cleared.reasons.length = 0;
        await site.payload.update({
            collection: "news" as CollectionSlug,
            id: article.id,
            data: { content: paragraph("Fridays until ten.") } as never,
            ...as,
        });
        expect(whatCleared()).toBe("site");
        expect(cleared.reasons).toEqual(["content"]);
        cleared.reasons.length = 0;
        await site.payload.delete({
            collection: "news" as CollectionSlug,
            id: article.id,
            ...as,
        });
        expect(new Set(cleared.reasons)).toEqual(new Set(["links"]));
    });
});
