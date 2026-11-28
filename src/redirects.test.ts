import type { CollectionConfig, Config, Field } from "payload";
import { describe, expect, it, vi } from "vitest";

import { mtnCMS } from "./plugin.ts";
import { slugField } from "./fields/slug.ts";
import { findRedirect } from "./redirects.ts";

const config = mtnCMS({ resort: "demo" })({
    collections: [],
} as unknown as Config) as { collections: CollectionConfig[] };
const collection = (slug: string) =>
    config.collections.find((c) => c.slug === slug) as CollectionConfig;
const fieldNames = (fields: Field[] = []) =>
    fields.flatMap((field) => ("name" in field ? [field.name] : []));

type Redirect = {
    id: number;
    from: string;
    to: { type: string; reference?: { relationTo: string; value: unknown } };
};

/**
 * Saves a document of `slug` the way Payload runs its hooks, against a
 * database whose published copy has `publishedSlug`.
 */
async function save(
    slug: string,
    {
        data,
        doc,
        published,
        redirects = [],
        locale,
        resortLocale,
    }: {
        data: Record<string, unknown>;
        doc: Record<string, unknown>;
        published: { slug: string; _status: string } | null;
        redirects?: Redirect[];
        locale?: string;
        /** The resort's own language, on a deployment serving several. */
        resortLocale?: string;
    }
) {
    const store = [...redirects];
    const payload = {
        config: {
            localization: { defaultLocale: "en", localeCodes: ["en", "fr"] },
            custom: { mtncms: { resort: "demo" } },
        },
        collections: { redirects: {} },
        // What the revalidating hooks note before a save.
        db: { findOne: vi.fn(async () => null) },
        findByID: vi.fn(async () => published),
        find: vi.fn(
            async ({ where }: { where: { from: { in: string[] } } }) => ({
                docs: store.filter((redirect) =>
                    where.from.in.includes(redirect.from)
                ),
            })
        ),
        create: vi.fn(async ({ data }: { data: Omit<Redirect, "id"> }) => {
            store.push({ id: store.length + 100, ...data });
        }),
        update: vi.fn(
            async ({ id, data }: { id: number; data: Partial<Redirect> }) => {
                Object.assign(
                    store.find((r) => r.id === id)!,
                    data
                );
            }
        ),
        delete: vi.fn(async ({ id }: { id: number }) => {
            store.splice(
                store.findIndex((r) => r.id === id),
                1
            );
        }),
    };
    const config = collection(slug);
    const req = {
        payload,
        locale,
        context: resortLocale
            ? { mtncmsResort: { slug: "demo", locale: resortLocale } }
            : {},
    };
    const args = {
        collection: config,
        context: req.context,
        req,
        operation: "update",
        originalDoc: { id: doc.id },
        data,
        doc,
    };
    for (const hook of config.hooks?.beforeChange ?? []) {
        await (hook as (a: unknown) => unknown)(args);
    }
    // Only the redirect hook: the rest revalidate Next.js's cache.
    await (config.hooks?.afterChange?.[0] as (a: unknown) => unknown)(args);
    return { store, payload };
}

const toPage = (value: unknown, relationTo = "pages") => ({
    type: "reference",
    reference: { relationTo, value },
});

describe("old address redirects", () => {
    it("are offered beside the slug of everything with a page", () => {
        for (const slug of ["pages", "news", "events", "programs"]) {
            const names = fieldNames(collection(slug).fields);
            expect(names.indexOf("redirectOldAddress"), slug).toBe(
                names.indexOf("slug") + 1
            );
        }
        expect(fieldNames(collection("products").fields)).not.toContain(
            "redirectOldAddress"
        );
        const field = collection("pages").fields.find(
            (f) => "name" in f && f.name === "redirectOldAddress"
        );
        // A choice for each save, with no column.
        expect(field).toMatchObject({ virtual: true, defaultValue: true });
    });

    it("send a published page's old address to it when it's published at a new one", async () => {
        const { store } = await save("pages", {
            data: { _status: "published", redirectOldAddress: true },
            doc: { id: 7, slug: "lift-tickets", _status: "published" },
            published: { slug: "tickets", _status: "published" },
        });
        expect(store).toEqual([
            expect.objectContaining({ from: "/tickets", to: toPage(7) }),
        ]);
    });

    it("use the content's own path, in the language being edited", async () => {
        const { store } = await save("news", {
            data: { _status: "published" },
            doc: { id: 3, slug: "nouveau-telesiege", _status: "published" },
            published: { slug: "nouvelle-remontee", _status: "published" },
            locale: "fr",
        });
        expect(store).toEqual([
            expect.objectContaining({
                from: "/fr/news/nouvelle-remontee",
                to: toPage(3, "news"),
            }),
        ]);
    });

    it("put the resort's own language at the root, not the config's default", async () => {
        // A French resort on a deployment whose config defaults to English.
        const own = await save("news", {
            data: { _status: "published" },
            doc: { id: 3, slug: "nouveau-telesiege", _status: "published" },
            published: { slug: "nouvelle-remontee", _status: "published" },
            locale: "fr",
            resortLocale: "fr",
        });
        expect(own.store).toEqual([
            expect.objectContaining({ from: "/news/nouvelle-remontee" }),
        ]);
        const translation = await save("news", {
            data: { _status: "published" },
            doc: { id: 3, slug: "new-chairlift", _status: "published" },
            published: { slug: "new-lift", _status: "published" },
            locale: "en",
            resortLocale: "fr",
        });
        expect(translation.store).toEqual([
            expect.objectContaining({ from: "/en/news/new-lift" }),
        ]);
    });

    it("aren't made for drafts, unchanged slugs, unpublished pages, or when unticked", async () => {
        const cases = [
            {
                data: { _status: "draft" },
                doc: { id: 7, slug: "new", _status: "draft" },
                published: { slug: "old", _status: "published" },
            },
            {
                data: { _status: "published" },
                doc: { id: 7, slug: "old", _status: "published" },
                published: { slug: "old", _status: "published" },
            },
            {
                data: { _status: "published" },
                doc: { id: 7, slug: "new", _status: "published" },
                published: { slug: "old", _status: "draft" },
            },
            {
                data: { _status: "published", redirectOldAddress: false },
                doc: { id: 7, slug: "new", _status: "published" },
                published: { slug: "old", _status: "published" },
            },
        ];
        for (const options of cases) {
            const { store } = await save("pages", options);
            expect(store, JSON.stringify(options)).toEqual([]);
        }
    });

    it("replace a redirect from the old address, and drop one from the new", async () => {
        const { store } = await save("pages", {
            data: { _status: "published" },
            doc: { id: 7, slug: "tickets", _status: "published" },
            published: { slug: "lift-tickets", _status: "published" },
            redirects: [
                // Back at its first address, after a rename.
                { id: 1, from: "/tickets", to: toPage(7) },
                // Hidden by the page until now.
                { id: 2, from: "/lift-tickets", to: toPage(9) },
                // Elsewhere: kept.
                { id: 3, from: "/passes", to: toPage(7) },
            ],
        });
        expect(store).toEqual([
            { id: 2, from: "/lift-tickets", to: toPage(7), type: "301" },
            { id: 3, from: "/passes", to: toPage(7) },
        ]);
    });
});

describe("redirects to a document", () => {
    it("go to its file, which has one address in every language", async () => {
        const payload = {
            collections: { redirects: {} },
            find: async () => ({
                docs: [
                    {
                        to: toPage(
                            { url: "/api/documents/file/menu.pdf" },
                            "documents"
                        ),
                    },
                ],
            }),
        };
        expect(
            await findRedirect(payload as never, "/fr/menu.pdf", {
                language: "fr",
                href: (path) => `/fr${path}`,
            })
        ).toEqual({ href: "/api/documents/file/menu.pdf", permanent: true });
    });
});

describe("addresses under /_mtn/ and /_mtncms/", () => {
    const fromField = collection("redirects").fields.find(
        (field) => "name" in field && field.name === "from"
    ) as Field & { validate: (value: unknown) => true | string };

    it("can't be redirected from", () => {
        expect(fromField.validate("/_mtn/status")).toMatch(/reserved/);
        expect(fromField.validate("/_mtn")).toMatch(/reserved/);
        expect(fromField.validate("/_mtncms/health")).toMatch(
            /starting with \/_mtncms\/ are reserved/
        );
        expect(fromField.validate("/_mtncms")).toMatch(/reserved/);
        expect(fromField.validate("/_mtnx")).toBe(true);
        expect(fromField.validate("/_mtncmsx")).toBe(true);
        expect(fromField.validate("/trail-map")).toBe(true);
    });

    it("are never redirected, even by a redirect saved before", async () => {
        const find = vi.fn(async () => ({ docs: [{ to: toPage(7) }] }));
        const payload = { collections: { redirects: {} }, find };
        expect(
            await findRedirect(payload as never, "/_mtn/status/")
        ).toBeUndefined();
        expect(
            await findRedirect(payload as never, "/_mtncms/sites/x")
        ).toBeUndefined();
        expect(find).not.toHaveBeenCalled();
    });

    it("can't be a page's", async () => {
        const validate = slugField("The address.").validate as (
            value: unknown,
            options: unknown
        ) => Promise<true | string>;
        expect(await validate("_mtn", { req: {} })).not.toBe(true);
        expect(await validate("_mtncms", { req: {} })).not.toBe(true);
    });
});
