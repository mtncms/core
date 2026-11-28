import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import {
    createPayloadRequestFromWebRequest,
    generatePayloadCookie,
    getPayload,
    jwtSign,
    type AuthenticatedUser,
    type CollectionSlug,
    type Payload,
} from "payload";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { defineMtnConfig } from "./config.ts";
import { mtnManagerSignIn } from "./mtnmanager/signIn.ts";
import { resortOptions, type Resort } from "./options.ts";
import { findSettings, saveSettings } from "./settings.ts";
import { testDatabase } from "./test/database.ts";

/**
 * Two resorts on one deployment, in a real database: whatever one resort's
 * queries ask for, they reach only its own documents.
 */
const summitPeak: Resort = { slug: "summit-peak" };
const montBrume: Resort = { slug: "mont-brume", locale: "fr-CA" };

let payload: Payload;
let dir: string;
let dropDatabase: Awaited<ReturnType<typeof testDatabase>>["drop"];

beforeAll(async () => {
    dir = mkdtempSync(path.join(tmpdir(), "mtncms-leak-"));
    const database = await testDatabase("leak");
    dropDatabase = database.drop;
    const config = defineMtnConfig({
        resort: "summit-peak",
        secret: "a secret long enough for the leak test, thirty-two+",
        db: database.adapter,
        mtncms: {
            dataSource: null,
            seed: false,
            syncAmenities: false,
            resorts: {
                fromHost: async (host) =>
                    ({ "www.summitpeak.com": summitPeak })[host],
                get: async (slug) =>
                    ({ "summit-peak": summitPeak, "mont-brume": montBrume })[
                        slug
                    ],
            },
            signIn: mtnManagerSignIn({ clientId: "c", clientSecret: "s" }),
            passwordSignIn: false,
            mediaDir: path.join(dir, "media"),
        },
        // A folder for each document's file, as the storage plugins keep.
        plugins: [
            (config) => ({
                ...config,
                collections: config.collections?.map((collection) =>
                    collection.slug === "documents"
                        ? {
                              ...collection,
                              fields: [
                                  ...collection.fields,
                                  {
                                      name: "prefix",
                                      type: "text",
                                      defaultValue: "documents",
                                  },
                              ],
                          }
                        : collection
                ),
            }),
        ],
    });
    payload = await getPayload({ config });

    for (const resort of [summitPeak, montBrume]) {
        const options = as(resort);
        let home: number | string | undefined;
        for (const title of ["Trail map", `${resort.slug} only`]) {
            ({ id: home } = await payload.create({
                collection: "pages" as CollectionSlug,
                data: {
                    title,
                    slug: title === "Trail map" ? "trail-map" : resort.slug,
                    _status: "published",
                } as never,
                ...options,
            }));
        }
        await saveSettings({ payload, resort }, "site-settings", {
            siteName: `The ${resort.slug} site`,
            seasons: { winterHomePage: home },
        });
        await payload.create({
            collection: "users" as CollectionSlug,
            // The same person, with an account at each resort.
            data: { email: "pat@example.com", role: "manage" } as never,
            ...options,
        });
    }
}, 120_000);

afterAll(async () => {
    await dropDatabase?.(payload);
    rmSync(dir, { recursive: true, force: true });
});

/**
 * A query for `resort`, in its own language as the render's are, and
 * without access checks, as trusted server code's: the guard keeps it to
 * the resort's documents all the same.
 */
const as = (resort: Resort) => ({
    ...resortOptions(resort),
    overrideAccess: true,
});

async function titles(resort: Resort) {
    const { docs } = await payload.find({
        collection: "pages" as CollectionSlug,
        ...as(resort),
    });
    // In JavaScript: the database's order depends on its collation.
    return (docs as { title?: string }[]).map((doc) => doc.title).sort();
}

async function idOf(resort: Resort, slug: string) {
    const { docs } = await payload.find({
        collection: "pages" as CollectionSlug,
        where: { slug: { equals: slug } },
        ...as(resort),
    });
    return (docs[0] as { id: number }).id;
}

async function pat(resort: Resort) {
    const { docs } = await payload.find({
        collection: "users" as CollectionSlug,
        ...as(resort),
    });
    return { ...(docs[0] as { id: number }), collection: "users" };
}

describe("one resort's queries", () => {
    it("find and count only its documents", async () => {
        expect(await titles(summitPeak)).toEqual([
            "Trail map",
            "summit-peak only",
        ]);
        expect(await titles(montBrume)).toEqual([
            "Trail map",
            "mont-brume only",
        ]);
        const { totalDocs } = await payload.count({
            collection: "pages" as CollectionSlug,
            ...as(summitPeak),
        });
        expect(totalDocs).toBe(2);
    });

    it("don't find another resort's document by its ID", async () => {
        const theirs = await idOf(montBrume, "mont-brume");
        await expect(
            payload.findByID({
                collection: "pages" as CollectionSlug,
                id: theirs,
                ...as(summitPeak),
            })
        ).rejects.toMatchObject({ status: 404 });
    });

    it("don't change or delete another resort's documents", async () => {
        const theirs = await idOf(montBrume, "mont-brume");
        await expect(
            payload.update({
                collection: "pages" as CollectionSlug,
                id: theirs,
                data: { title: "Taken over" } as never,
                ...as(summitPeak),
            })
        ).rejects.toMatchObject({ status: 404 });
        await expect(
            payload.delete({
                collection: "pages" as CollectionSlug,
                id: theirs,
                ...as(summitPeak),
            })
        ).rejects.toMatchObject({ status: 404 });

        // A change to every page is a change to the resort's pages.
        await payload.update({
            collection: "pages" as CollectionSlug,
            where: {},
            data: { summary: "Changed" } as never,
            ...as(summitPeak),
        });
        const { docs } = await payload.find({
            collection: "pages" as CollectionSlug,
            ...as(montBrume),
        });
        expect(
            (docs as { summary?: string | null }[]).map((d) => d.summary)
        ).not.toContain("Changed");
    });

    it("don't duplicate another resort's documents", async () => {
        const redirect = (resort: Resort, from: string) =>
            payload.create({
                collection: "redirects" as CollectionSlug,
                data: { from, to: { type: "custom", url: "/new" } } as never,
                ...as(resort),
            });
        const theirs = await redirect(montBrume, "/theirs");
        await expect(
            payload.duplicate({
                collection: "redirects" as CollectionSlug,
                id: theirs.id,
                data: { from: "/lifts" } as never,
                ...as(summitPeak),
            })
        ).rejects.toMatchObject({ status: 404 });
        const { totalDocs } = await payload.count({
            collection: "redirects" as CollectionSlug,
            ...as(montBrume),
        });
        expect(totalDocs).toBe(1);

        // Its own, as its own.
        const mine = await redirect(summitPeak, "/mine");
        const copy = await payload.duplicate({
            collection: "redirects" as CollectionSlug,
            id: mine.id,
            data: { from: "/mine-too" } as never,
            ...as(summitPeak),
        });
        expect((copy as { resort?: string }).resort).toBe("summit-peak");
    });

    it("keep each file in the resort's own folder", async () => {
        const file = {
            data: Buffer.from("Today's menu"),
            mimetype: "text/plain",
            name: "menu.txt",
            size: 12,
        };
        const mine = await payload.create({
            collection: "documents" as CollectionSlug,
            data: { title: "Menu", prefix: "documents/mont-brume" } as never,
            file,
            ...as(summitPeak),
        });
        expect((mine as { prefix?: string }).prefix).toBe(
            "documents/summit-peak"
        );
        // Pointing it at another resort's file would delete theirs with it.
        const moved = await payload.update({
            collection: "documents" as CollectionSlug,
            id: mine.id,
            data: { prefix: "documents/mont-brume" } as never,
            ...as(summitPeak),
        });
        expect((moved as { prefix?: string }).prefix).toBe(
            "documents/summit-peak"
        );
    });

    it("point only at its own documents", async () => {
        const image = (resort: Resort) =>
            payload.create({
                collection: "images" as CollectionSlug,
                data: { alt: "A lift" } as never,
                file: {
                    // A 1×1 PNG.
                    data: Buffer.from(
                        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
                        "base64"
                    ),
                    mimetype: "image/png",
                    name: `lift-${resort.slug}.png`,
                    size: 70,
                },
                ...as(resort),
            });
        const event = (resort: Resort, title: string, imageID: unknown) =>
            payload.create({
                collection: "events" as CollectionSlug,
                data: {
                    title,
                    startsAt: "2026-12-31T19:00:00.000Z",
                    image: imageID,
                    _status: "published",
                } as never,
                ...as(resort),
            });
        const mine = await image(summitPeak);
        const theirs = await image(montBrume);
        await expect(
            event(summitPeak, "Torchlight parade", mine.id)
        ).resolves.toBeTruthy();
        await expect(
            event(summitPeak, "Fireworks", theirs.id)
        ).rejects.toThrow();

        // A link, which can point at several collections, too.
        const redirect = (resort: Resort, from: string, page: number) =>
            payload.create({
                collection: "redirects" as CollectionSlug,
                data: {
                    from,
                    to: {
                        type: "reference",
                        reference: { relationTo: "pages", value: page },
                    },
                } as never,
                ...as(resort),
            });
        await expect(
            redirect(
                summitPeak,
                "/old-lifts",
                await idOf(summitPeak, "trail-map")
            )
        ).resolves.toBeTruthy();
        await expect(
            redirect(summitPeak, "/old-map", await idOf(montBrume, "trail-map"))
        ).rejects.toThrow();
    });

    it("show only its own images in rich text", async () => {
        const image = (resort: Resort) =>
            payload.create({
                collection: "images" as CollectionSlug,
                data: { alt: "A groomer" } as never,
                file: {
                    // A 1×1 PNG.
                    data: Buffer.from(
                        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
                        "base64"
                    ),
                    mimetype: "image/png",
                    name: `groomer-${resort.slug}.png`,
                    size: 70,
                },
                ...as(resort),
            });
        const text = (imageID: unknown) => ({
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
                                text: "Grooming tonight.",
                                detail: 0,
                                format: 0,
                                mode: "normal",
                                style: "",
                            },
                        ],
                    },
                    {
                        type: "upload",
                        version: 3,
                        format: "",
                        id: "a1",
                        fields: null,
                        relationTo: "images",
                        value: imageID,
                    },
                ],
            },
        });
        const article = (title: string, imageID: unknown) =>
            payload.create({
                collection: "news" as CollectionSlug,
                data: { title, content: text(imageID) } as never,
                ...as(summitPeak),
            });
        const mine = await image(summitPeak);
        const theirs = await image(montBrume);
        await expect(article("Grooming", mine.id)).resolves.toBeTruthy();
        await expect(article("Night grooming", theirs.id)).rejects.toThrow(
            /Content/
        );
    });

    it("file only into its own folders", async () => {
        const folder = (resort: Resort, name: string, parent?: unknown) =>
            payload.create({
                collection: "folders" as CollectionSlug,
                data: { name, _h_folders: parent } as never,
                ...as(resort),
            });
        const mine = await folder(summitPeak, "Trail maps");
        const theirs = await folder(montBrume, "Cartes");
        const { docs } = await payload.find({
            collection: "folders" as CollectionSlug,
            ...as(summitPeak),
        });
        expect((docs as { name?: string }[]).map((d) => d.name)).toEqual([
            "Trail maps",
        ]);

        // Nor nest one in another resort's.
        await expect(folder(summitPeak, "Winter", theirs.id)).rejects.toThrow();

        const file = {
            data: Buffer.from("A trail map"),
            mimetype: "text/plain",
            name: "trail-map.txt",
            size: 11,
        };
        const document = await payload.create({
            collection: "documents" as CollectionSlug,
            data: { title: "Trail map", _h_folders: mine.id } as never,
            file,
            ...as(summitPeak),
        });
        expect((document as { _h_folders?: unknown })._h_folders).toEqual(
            expect.objectContaining({ id: mine.id })
        );
        await expect(
            payload.update({
                collection: "documents" as CollectionSlug,
                id: document.id,
                data: { _h_folders: theirs.id } as never,
                ...as(summitPeak),
            })
        ).rejects.toThrow();
    });

    it("don't validate another resort's documents, or learn which there are", async () => {
        const asEditor = {
            ...as(summitPeak),
            user: await pat(summitPeak),
            overrideAccess: false,
        };
        const theirs = await idOf(montBrume, "mont-brume");
        for (const draft of [false, true]) {
            await expect(
                payload.validate({
                    collection: "pages" as CollectionSlug,
                    id: theirs,
                    data: {},
                    draft,
                    ...asEditor,
                } as never)
            ).rejects.toMatchObject({ status: 403 });
        }
        // An ID nobody has gets the same answer.
        await expect(
            payload.validate({
                collection: "pages" as CollectionSlug,
                id: 999_999,
                data: {},
                ...asEditor,
            } as never)
        ).rejects.toMatchObject({ status: 403 });

        const mine = await idOf(summitPeak, "summit-peak");
        for (const draft of [false, true]) {
            expect(
                await payload.validate({
                    collection: "pages" as CollectionSlug,
                    id: mine,
                    data: {},
                    draft,
                    ...asEditor,
                } as never)
            ).toMatchObject({ valid: true });
        }
        // A new document's form has nothing to read.
        expect(
            await payload.validate({
                collection: "pages" as CollectionSlug,
                data: { title: "New", slug: "new" },
                ...asEditor,
            } as never)
        ).toMatchObject({ valid: true });
    });

    it("see and change only its own editors' document locks", async () => {
        const lock = async (resort: Resort) => {
            const editor = await pat(resort);
            const page = await idOf(resort, resort.slug);
            return {
                editor,
                lock: (await payload.db.create({
                    collection: "payload-locked-documents",
                    data: {
                        document: { relationTo: "pages", value: page },
                        user: { relationTo: "users", value: editor.id },
                    },
                })) as { id: number },
            };
        };
        const theirs = await lock(montBrume);
        const mine = await lock(summitPeak);
        const asEditor = {
            ...as(summitPeak),
            user: mine.editor,
            overrideAccess: false,
        };
        const locks = "payload-locked-documents" as CollectionSlug;

        const { docs } = await payload.find({ collection: locks, ...asEditor });
        expect(docs.map((doc) => doc.id)).toEqual([mine.lock.id]);
        await expect(
            payload.delete({
                collection: locks,
                id: theirs.lock.id,
                ...asEditor,
            })
        ).rejects.toMatchObject({ status: 403 });
        await expect(
            payload.update({
                collection: locks,
                id: theirs.lock.id,
                data: {
                    user: { relationTo: "users", value: mine.editor.id },
                } as never,
                ...asEditor,
            })
        ).rejects.toMatchObject({ status: 403 });
        await expect(
            payload.create({
                collection: locks,
                data: {
                    document: { relationTo: "pages", value: 1 },
                    user: { relationTo: "users", value: mine.editor.id },
                } as never,
                ...asEditor,
            })
        ).rejects.toMatchObject({ status: 403 });

        // Another resort's document can't be locked: Payload's form-state
        // server function makes a lock through the database for any ID it's
        // sent, and the newest lock held by someone else refuses a save.
        const page = await idOf(montBrume, "mont-brume");
        await expect(
            payload.db.create({
                collection: "payload-locked-documents",
                data: {
                    document: { relationTo: "pages", value: page },
                    user: { relationTo: "users", value: mine.editor.id },
                },
            })
        ).rejects.toMatchObject({ status: 404 });
        await payload.update({
            collection: "pages" as CollectionSlug,
            id: page,
            data: {},
            overrideLock: false,
            ...as(montBrume),
            user: theirs.editor,
        } as never);

        // Its own: taken over, then unlocked, as the admin does.
        await payload.update({
            collection: locks,
            id: mine.lock.id,
            data: {
                user: { relationTo: "users", value: mine.editor.id },
            } as never,
            ...asEditor,
        });
        await payload.delete({
            collection: locks,
            id: mine.lock.id,
            ...asEditor,
        });
    });

    it("find only its versions", async () => {
        const { docs } = await payload.findVersions({
            collection: "pages" as CollectionSlug,
            ...as(summitPeak),
        });
        expect(docs.length).toBeGreaterThan(0);
        expect(
            (docs as { version: { resort?: string } }[]).every(
                (doc) => doc.version.resort === "summit-peak"
            )
        ).toBe(true);
    });

    it("show visitors published pages, but no versions", async () => {
        const visitor = { ...resortOptions(summitPeak), overrideAccess: false };
        const { docs } = await payload.find({
            collection: "pages" as CollectionSlug,
            ...visitor,
        });
        expect(docs.length).toBeGreaterThan(0);
        await expect(
            payload.findVersions({
                collection: "pages" as CollectionSlug,
                ...visitor,
            })
        ).rejects.toMatchObject({ status: 403 });

        // An editor reads their resort's.
        const editor = (
            await payload.find({
                collection: "users" as CollectionSlug,
                ...as(summitPeak),
            })
        ).docs[0] as AuthenticatedUser;
        const versions = await payload.findVersions({
            collection: "pages" as CollectionSlug,
            ...resortOptions(summitPeak),
            user: editor,
            overrideAccess: false,
        });
        expect(versions.docs.length).toBeGreaterThan(0);
    });

    it("don't reach another resort's versions by ID, nor count them", async () => {
        const versionsOf = async (resort: Resort) =>
            (
                await payload.findVersions({
                    collection: "pages" as CollectionSlug,
                    ...as(resort),
                })
            ).docs.map((doc) => doc.id);
        const [mine, theirs] = await Promise.all([
            versionsOf(summitPeak),
            versionsOf(montBrume),
        ]);
        expect(theirs.length).toBeGreaterThan(0);

        expect(
            await payload.findVersionByID({
                collection: "pages" as CollectionSlug,
                id: mine[0]!,
                ...as(summitPeak),
            })
        ).toMatchObject({ id: mine[0] });
        await expect(
            payload.findVersionByID({
                collection: "pages" as CollectionSlug,
                id: theirs[0]!,
                ...as(summitPeak),
            })
        ).rejects.toMatchObject({ status: 404 });
        await expect(
            payload.restoreVersion({
                collection: "pages" as CollectionSlug,
                id: theirs[0]!,
                ...as(summitPeak),
            })
        ).rejects.toMatchObject({ status: 404 });

        const { totalDocs } = await payload.countVersions({
            collection: "pages" as CollectionSlug,
            ...as(summitPeak),
        });
        expect(totalDocs).toBe(mine.length);
    });

    it("read only its settings", async () => {
        expect(
            (
                await findSettings<{ siteName?: string }>(
                    { payload, resort: montBrume },
                    "site-settings"
                )
            ).siteName
        ).toBe("The mont-brume site");
        expect(
            (
                await findSettings<{ siteName?: string }>(
                    { payload, resort: summitPeak },
                    "site-settings"
                )
            ).siteName
        ).toBe("The summit-peak site");
    });

    it("let a manager make each of its settings once", async () => {
        const manager = {
            ...resortOptions(summitPeak),
            user: (
                await payload.find({
                    collection: "users" as CollectionSlug,
                    ...as(summitPeak),
                })
            ).docs[0] as AuthenticatedUser,
            overrideAccess: false,
        };
        // It has site settings already, but no header.
        await expect(
            payload.create({
                collection: "site-settings" as CollectionSlug,
                data: { siteName: "Another" } as never,
                ...manager,
            })
        ).rejects.toMatchObject({ status: 403 });
        await payload.create({
            collection: "header" as CollectionSlug,
            data: {} as never,
            ...manager,
        });
        await expect(
            payload.create({
                collection: "header" as CollectionSlug,
                data: {} as never,
                ...manager,
            })
        ).rejects.toMatchObject({ status: 403 });
    });

    it("are refused when their resort isn't known", async () => {
        await expect(
            payload.find({ collection: "pages" as CollectionSlug })
        ).rejects.toMatchObject({ status: 404 });
    });

    it("made with only an editor reach the editor's resort", async () => {
        const editorOf = async (resort: Resort) =>
            (
                await payload.find({
                    collection: "users" as CollectionSlug,
                    where: { email: { equals: "pat@example.com" } },
                    ...as(resort),
                })
            ).docs[0] as AuthenticatedUser;
        // As Payload's document view counts versions: a user, no request.
        const idsFor = async (resort: Resort, options: object) => {
            const { docs } = await payload.find({
                collection: "pages" as CollectionSlug,
                sort: "id",
                ...options,
            });
            return docs.map((doc) => doc.id);
        };
        for (const resort of [summitPeak, montBrume]) {
            expect(
                await idsFor(resort, { user: await editorOf(resort) })
            ).toEqual(await idsFor(resort, as(resort)));
        }
        // An address that isn't a resort's still finds nothing to reach.
        await expect(
            payload.find({
                collection: "pages" as CollectionSlug,
                user: await editorOf(summitPeak),
                req: { headers: new Headers({ host: "www.example.com" }) },
                overrideAccess: true,
            })
        ).rejects.toMatchObject({ status: 404 });
    });
});

describe("each resort's site", () => {
    it("keeps its session cookie to its own address", () => {
        const cookie = generatePayloadCookie({
            collectionAuthConfig: payload.collections.users.config.auth,
            cookiePrefix: payload.config.cookiePrefix,
            token: "abc",
        }) as string;
        // What browsers require of a __Host- cookie.
        expect(cookie).toMatch(/^__Host-payload-token=abc;/);
        expect(cookie).toContain("Secure");
        expect(cookie).toContain("Path=/");
        expect(cookie).not.toContain("Domain");
    });

    it("signs its editors in to the admin, which authenticates with headers only", async () => {
        const { docs } = await payload.find({
            collection: "users" as CollectionSlug,
            where: { email: { equals: "pat@example.com" } },
            ...as(summitPeak),
        });
        const { id } = docs[0] as { id: number };
        await payload.update({
            collection: "users" as CollectionSlug,
            id,
            data: {
                externalId: "user-1",
                signInCheckedAt: Date.now(),
                sessions: [
                    {
                        id: "s1",
                        createdAt: new Date().toISOString(),
                        expiresAt: new Date(
                            Date.now() + 3_600_000
                        ).toISOString(),
                    },
                ],
            } as never,
            ...as(summitPeak),
        });
        const { token } = await jwtSign({
            fieldsToSign: { id, collection: "users", sid: "s1" },
            secret: payload.secret,
            tokenExpiration: 7200,
        });
        const strategy = payload.collections.users.config.auth.strategies.find(
            (s) => s.name === "mtncms-sign-in"
        )!;
        // As Payload's `initReq` calls it for the admin's pages: no `req`.
        const authenticate = (host: string) =>
            strategy.authenticate({
                payload,
                headers: new Headers({
                    host,
                    cookie: `${payload.config.cookiePrefix}-token=${token}`,
                }),
            } as never);
        // In one query: it's on every request.
        const find = vi.spyOn(payload.db, "find");
        const findOne = vi.spyOn(payload.db, "findOne");
        try {
            expect(
                (await authenticate("www.summitpeak.com")).user
            ).toMatchObject({ id, email: "pat@example.com" });
            expect(find.mock.calls.length + findOne.mock.calls.length).toBe(1);
        } finally {
            find.mockRestore();
            findOne.mockRestore();
        }
        // Not at an address that isn't the resort's.
        expect((await authenticate("www.example.com")).user).toBeNull();
    });
});

describe("each resort's documents", () => {
    it("share addresses and email addresses with other resorts' only", async () => {
        // Both resorts have a trail map page and a pat@example.com.
        expect(await idOf(summitPeak, "trail-map")).not.toBe(
            await idOf(montBrume, "trail-map")
        );
        await expect(
            payload.create({
                collection: "pages" as CollectionSlug,
                data: {
                    title: "Another trail map",
                    slug: "trail-map",
                    _status: "published",
                } as never,
                ...as(summitPeak),
            })
        ).rejects.toMatchObject({
            data: {
                errors: [
                    {
                        path: "slug",
                        message:
                            "This address is already taken. Choose another.",
                    },
                ],
            },
        });
    });

    it("are written in the resort's own language", async () => {
        const french = await payload.find({
            collection: "pages" as CollectionSlug,
            where: { slug: { equals: "mont-brume" } },
            locale: "fr",
            fallbackLocale: false,
            ...as(montBrume),
        });
        expect((french.docs[0] as { title?: string }).title).toBe(
            "mont-brume only"
        );
    });

    it("are reordered by its editors in the admin, among its own", async () => {
        const programs = async (resort: Resort) =>
            (
                await payload.find({
                    collection: "programs" as CollectionSlug,
                    sort: "_order",
                    ...as(resort),
                })
            ).docs as { id: number; title: string; _order: string }[];
        for (const [resort, titles] of [
            [summitPeak, ["Lessons", "Camps", "Tours"]],
            [montBrume, ["Cours"]],
        ] as const) {
            for (const title of titles) {
                await payload.create({
                    collection: "programs" as CollectionSlug,
                    data: {
                        title,
                        slug: title.toLowerCase(),
                        category: "lesson",
                        _status: "published",
                    } as never,
                    ...as(resort),
                });
            }
        }
        const [lessons, , tours] = await programs(summitPeak);
        // As the admin's list view sends it, dragging Tours above Lessons.
        // Payload finds the document beside the target to place it.
        const req = await createPayloadRequestFromWebRequest({
            config: payload.config,
            request: new Request(
                "https://www.summitpeak.com/api/reorder?locale=en",
                {
                    method: "POST",
                    headers: {
                        host: "www.summitpeak.com",
                        "content-type": "application/json",
                    },
                    body: JSON.stringify({
                        collectionSlug: "programs",
                        docsToMove: [tours!.id],
                        newKeyWillBe: "less",
                        orderableFieldName: "_order",
                        target: { id: lessons!.id, key: lessons!._order },
                    }),
                }
            ),
            shouldAuthenticate: false,
        });
        req.user = (await pat(summitPeak)) as never;
        const reorder = payload.config.endpoints.find(
            (endpoint) => endpoint.path === "/reorder"
        )!;
        expect((await reorder.handler(req)).status).toBe(200);
        expect((await programs(summitPeak)).map((doc) => doc.title)).toEqual([
            "Tours",
            "Lessons",
            "Camps",
        ]);
        expect((await programs(montBrume)).map((doc) => doc.title)).toEqual([
            "Cours",
        ]);
    });
});
