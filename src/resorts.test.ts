import type { CollectionConfig, Config, Field, Payload } from "payload";
import { describe, expect, it, vi } from "vitest";

import {
    RESORT_FIELD,
    resortField,
    resortGuard,
    resortUploadFolders,
    withOwnReferences,
    withResort,
} from "./fields/resort.ts";
import { slugField } from "./fields/slug.ts";
import { mtnManagerSignIn } from "./mtnmanager/signIn.ts";
import { mtnCMS } from "./plugin.ts";
import {
    RESORT_CONTEXT,
    requestHost,
    resolveOptions,
    resolveResort,
    type Resort,
    type ResortDirectory,
} from "./options.ts";

function payloadWith(resorts?: ResortDirectory) {
    return {
        config: {
            custom: {
                mtncms: resolveOptions({
                    resort: "demo",
                    resorts,
                    ...(resorts && { signIn: provider, passwordSignIn: false }),
                }),
            },
        },
    } as unknown as Payload;
}

const provider = mtnManagerSignIn({ clientId: "c", clientSecret: "s" });

const fromHost = (host: string) => new Headers({ host });

describe("resolveResort", () => {
    it("is the configured resort without a directory, whatever the address", async () => {
        const payload = payloadWith();
        expect(await resolveResort({ payload })).toEqual({ slug: "demo" });
        expect(
            await resolveResort({ payload, headers: fromHost("other.com") })
        ).toEqual({ slug: "demo" });
    });

    it("is the resort the caller passes, in either place", async () => {
        const payload = payloadWith({
            fromHost: async () => undefined,
            get: async () => undefined,
        });
        const resort = { slug: "summit-peak" };
        expect(await resolveResort({ payload, resort })).toBe(resort);
        expect(
            await resolveResort({
                payload,
                context: { [RESORT_CONTEXT]: resort },
            })
        ).toBe(resort);
    });

    it("finds the resort from the request's address, once per request", async () => {
        const directory = {
            get: async () => undefined,
            fromHost: vi.fn(async (host: string) =>
                host === "www.summitpeak.com"
                    ? { slug: "summit-peak" }
                    : undefined
            ),
        };
        const payload = payloadWith(directory);
        const headers = fromHost("WWW.SummitPeak.com:443");
        expect(await resolveResort({ payload, headers })).toEqual({
            slug: "summit-peak",
        });
        await resolveResort({ payload, headers });
        expect(directory.fromHost).toHaveBeenCalledTimes(1);
        expect(directory.fromHost).toHaveBeenCalledWith("www.summitpeak.com");
    });

    it("is not found for an address that's no resort's, or none", async () => {
        const payload = payloadWith({
            fromHost: async () => undefined,
            get: async () => undefined,
        });
        await expect(
            resolveResort({ payload, headers: fromHost("nobody.com") })
        ).rejects.toMatchObject({ status: 404 });
        await expect(resolveResort({ payload })).rejects.toMatchObject({
            status: 404,
        });
    });
});

describe("requestHost", () => {
    it.each([
        ["resort.example", "resort.example"],
        ["Resort.EXAMPLE:3000", "resort.example"],
        ["[::1]:3000", "[::1]"],
        ["", undefined],
    ])("reads %j as %j", (host, expected) => {
        expect(requestHost(new Headers(host ? { host } : {}))).toBe(expected);
    });
});

describe("withResort", () => {
    const amenities: CollectionConfig = {
        slug: "amenities",
        fields: [
            { name: "amenity", type: "text", unique: true },
            { name: "title", type: "text" },
        ],
    };

    it("adds the resort, and makes unique fields unique within one", () => {
        const collection = withResort(amenities, ["amenity"]);
        expect(collection.fields.map((f) => "name" in f && f.name)).toEqual([
            "amenity",
            "title",
            "resort",
        ]);
        expect(collection.fields[0]).toMatchObject({
            unique: false,
            index: true,
        });
        expect(collection.indexes).toEqual([
            { fields: ["resort", "amenity"], unique: true },
        ]);
        expect(collection.upload).toBeUndefined();
    });

    it("makes uploads' filenames unique within a resort", () => {
        const media = withResort({ slug: "images", upload: true, fields: [] });
        expect(media.upload).toEqual({
            filenameCompoundIndex: ["filename", "resort"],
        });
        // The resort guard, then the upload folder.
        expect(media.hooks?.beforeOperation).toHaveLength(2);
    });

    it("sets a new document's resort, and never changes it", async () => {
        const stamp = resortField.hooks!.beforeChange![0]!;
        const req = { payload: payloadWith(), context: {} };
        const args = { req } as unknown as Parameters<typeof stamp>[0];
        expect(await stamp({ ...args, value: "other" })).toBe("demo");
        expect(
            await stamp({
                ...args,
                value: "other",
                originalDoc: { resort: "summit-peak" },
            })
        ).toBe("summit-peak");
    });

    describe("an upload's folder", () => {
        const hook = withResort({
            slug: "images",
            upload: true,
            fields: [],
        }).hooks!.beforeOperation!.at(-1)!;
        const run = async (
            payload: Payload,
            {
                file = true,
                prefix = true,
                operation = "create",
                data = { alt: "Lift" },
                resort = { slug: "summit-peak" },
            }: {
                file?: boolean;
                prefix?: boolean;
                operation?: "create" | "update";
                data?: object;
                resort?: Resort;
            } = {}
        ) =>
            (await hook({
                args: { data },
                collection: {
                    fields: prefix
                        ? [
                              {
                                  name: "prefix",
                                  type: "text",
                                  defaultValue: "images",
                              },
                          ]
                        : [],
                },
                operation,
                req: {
                    payload,
                    file: file ? {} : undefined,
                    context: { [RESORT_CONTEXT]: resort },
                },
            } as unknown as Parameters<typeof hook>[0])) as { data: unknown };
        const several = payloadWith({
            fromHost: async () => undefined,
            get: async () => undefined,
        });

        it("is the resort's, within the collection's, on a deployment serving several", async () => {
            expect((await run(several)).data).toEqual({
                alt: "Lift",
                prefix: "images/summit-peak",
            });
        });

        it("is the resort's storage folder, ahead of the collection's, when it has one", async () => {
            const resort = { slug: "summit-peak", storageFolder: "1b9d6bcd" };
            expect((await run(several, { resort })).data).toEqual({
                alt: "Lift",
                prefix: "1b9d6bcd/images",
            });
        });

        it("is the resort's for a new document without a file too", async () => {
            expect((await run(several, { file: false })).data).toEqual({
                alt: "Lift",
                prefix: "images/summit-peak",
            });
        });

        it("isn't changed without a new file", async () => {
            const data = { alt: "Lift", prefix: "images/mont-brume" };
            expect(
                (await run(several, { file: false, operation: "update", data }))
                    .data
            ).toEqual({ alt: "Lift" });
        });

        it.each([
            ["with one resort", payloadWith(), {}],
            ["without a prefix to keep", several, { prefix: false }],
        ])("is left as it is %s", async (_, payload, options) => {
            expect((await run(payload, options)).data).toEqual({
                alt: "Lift",
            });
        });
    });

    describe("a file uploaded straight to the storage", () => {
        const generate = vi.fn(async (args: object) => args as never);
        // A large file's upload in parts; only `initiate` signs its key.
        const segmented = {
            initiate: vi.fn(async (args: object) => args as never),
            abort: vi.fn(),
        };
        const uploadInstructions = {
            generate,
            segmented: segmented as never,
            useInAdmin: true,
        };
        const configWith = (payload: Payload): Config => ({
            ...(payload.config as Config),
            collections: [
                {
                    ...withResort({ slug: "images", upload: true, fields: [] }),
                    fields: [
                        { name: "prefix", type: "text", defaultValue: "" },
                    ],
                    upload: { uploadInstructions },
                },
                // Not a resort's: its files go where they're asked.
                {
                    slug: "shared",
                    fields: [],
                    upload: { uploadInstructions },
                },
            ],
        });
        type Sign = (args: object) => Promise<unknown>;
        const sign = async (
            payload: Payload,
            slug: string,
            way: "generate" | "initiate" = "generate"
        ) => {
            const upload = resortUploadFolders(
                configWith(payload)
            ).collections!.find((c) => c.slug === slug)!.upload as {
                uploadInstructions: {
                    generate: Sign;
                    segmented: { initiate: Sign; abort: unknown };
                };
            };
            const signer =
                way === "generate"
                    ? upload.uploadInstructions.generate
                    : upload.uploadInstructions.segmented.initiate;
            return signer({
                collectionSlug: slug,
                docPrefix: "other-account/images",
                filename: "lift.jpg",
                req: {
                    payload,
                    context: {
                        [RESORT_CONTEXT]: {
                            slug: "summit-peak",
                            storageFolder: "1b9d6bcd",
                        },
                    },
                },
            });
        };
        const several = payloadWith({
            fromHost: async () => undefined,
            get: async () => undefined,
        });

        it.each(["generate", "initiate"] as const)(
            "goes in its resort's folder, whatever the browser asks (%s)",
            async (way) => {
                expect(await sign(several, "images", way)).toMatchObject({
                    docPrefix: "1b9d6bcd/images",
                    filename: "lift.jpg",
                });
            }
        );

        it("keeps the rest of a segmented upload as it is", () => {
            const upload = resortUploadFolders(
                configWith(several)
            ).collections!.find((c) => c.slug === "images")!.upload as {
                uploadInstructions: { segmented: { abort: unknown } };
            };
            expect(upload.uploadInstructions.segmented.abort).toBe(
                segmented.abort
            );
        });

        it.each([
            ["with one resort", payloadWith(), "images"],
            ["outside a resort's collections", several, "shared"],
        ])("goes where it's asked %s", async (_, payload, slug) => {
            for (const way of ["generate", "initiate"] as const) {
                expect(await sign(payload, slug, way), way).toMatchObject({
                    docPrefix: "other-account/images",
                });
            }
        });
    });
});

describe("the resort guard, on versions", () => {
    const resort = { slug: "summit-peak" };
    const findVersions = vi.fn(async () => ({ docs: [{ id: 7 }] }));
    const findOne = vi.fn(async () => ({ id: 7 }));
    const payload = Object.assign(
        payloadWith({
            fromHost: async () => undefined,
            get: async () => undefined,
        }),
        { db: { findVersions, findOne } }
    );
    const guard = (operation: string, args: object) =>
        resortGuard({
            args,
            collection: { slug: "pages" },
            operation,
            req: { payload, context: { [RESORT_CONTEXT]: resort } },
        } as unknown as Parameters<typeof resortGuard>[0]) as Promise<{
            where?: unknown;
        }>;
    const documents = { resort: { equals: "summit-peak" } };
    const versions = { "version.resort": { equals: "summit-peak" } };

    // Payload calls `findVersions` and `findVersionByID` "read" for now, as
    // it does `find` and `findByID`, which alone pass `joins`; it means to
    // pass their own names, which must work as well.
    it.each([
        ["find", "read", { joins: undefined }, documents],
        ["findVersions, as Payload names it", "read", {}, versions],
        ["findVersions, by its own name", "findVersions", {}, versions],
        ["countVersions", "countVersions", {}, versions],
    ])("keeps %s to the resort's", async (_, operation, args, where) => {
        expect((await guard(operation, args)).where).toEqual(where);
    });

    it.each([
        ["as Payload names it", "read"],
        ["by its own name", "findVersionByID"],
    ])(
        "looks a version up among the resort's versions, %s",
        async (_, operation) => {
            findVersions.mockClear();
            findOne.mockClear();
            await guard(operation, { id: 7 });
            expect(findOne).not.toHaveBeenCalled();
            expect(findVersions).toHaveBeenCalledWith(
                expect.objectContaining({
                    where: { and: [{ id: { equals: 7 } }, versions] },
                })
            );
        }
    );
});

describe("a slug", () => {
    const validate = slugField("The address.").validate as (
        value: unknown,
        options: unknown
    ) => Promise<true | string>;

    function check(
        payload: Payload,
        { taken = 0, id }: { taken?: number; id?: number } = {}
    ) {
        const count = vi.fn(async () => ({ totalDocs: taken }));
        Object.assign(payload, { count });
        const result = validate("trail-map", {
            req: {
                payload,
                locale: "fr",
                context: { [RESORT_CONTEXT]: { slug: "summit-peak" } },
            },
            id,
            collectionSlug: "pages",
        });
        return { result, count };
    }

    it("is refused when another document has it", async () => {
        expect(await check(payloadWith(), { taken: 1 }).result).toBe(
            "This address is already taken. Choose another."
        );
        expect(await check(payloadWith()).result).toBe(true);
    });

    it("is looked for in the document's language, besides the document itself", async () => {
        const { result, count } = check(payloadWith(), { id: 7 });
        await result;
        expect(count).toHaveBeenCalledWith(
            expect.objectContaining({
                collection: "pages",
                locale: "fr",
                where: {
                    and: [
                        { slug: { equals: "trail-map" } },
                        { id: { not_equals: 7 } },
                    ],
                },
            })
        );
    });

    it("is only another resort's to share, on a deployment serving several", async () => {
        const { result, count } = check(
            payloadWith({
                fromHost: async () => undefined,
                get: async () => undefined,
            })
        );
        await result;
        expect(count).toHaveBeenCalledWith(
            expect.objectContaining({
                where: {
                    and: [
                        { and: [{ slug: { equals: "trail-map" } }] },
                        { resort: { equals: "summit-peak" } },
                    ],
                },
            })
        );
    });
});

describe("a deployment serving several resorts", () => {
    const resorts = {
        fromHost: async () => undefined,
        get: async () => undefined,
    };

    it("signs in with a provider only", () => {
        expect(() => resolveOptions({ resort: "demo", resorts })).toThrow(
            /signs in with a `signIn` provider only/
        );
        expect(() =>
            resolveOptions({ resort: "demo", resorts, signIn: provider })
        ).toThrow(/passwordSignIn: false/);
        expect(
            resolveOptions({
                resort: "demo",
                resorts,
                signIn: provider,
                passwordSignIn: false,
            }).resorts
        ).toBe(resorts);
    });

    it("has each resort's own editors, unique within it", () => {
        const config = mtnCMS({ resort: "demo" })({
            collections: [{ slug: "users", auth: true, fields: [] }],
        } as unknown as Config) as Config;
        const users = config.collections!.find((c) => c.slug === "users")!;
        expect(users.indexes).toEqual([
            { fields: ["resort", "email"], unique: true },
            { fields: ["resort", "externalId"], unique: true },
        ]);
        expect(
            users.fields.find((f) => "name" in f && f.name === "email")
        ).toMatchObject({ unique: false, index: true });
    });

    it("puts files uploaded straight to a storage in their resort's folder", async () => {
        const generate = vi.fn(async (args: object) => args as never);
        // A storage adapter with client uploads, as Payload's add them.
        const storage = {
            name: "bucket",
            init: (incoming: Config): Config => ({
                ...incoming,
                collections: incoming.collections?.map((collection) =>
                    collection.slug === "images"
                        ? {
                              ...collection,
                              upload: {
                                  ...(collection.upload as object),
                                  uploadInstructions: {
                                      generate,
                                      useInAdmin: true,
                                  },
                              },
                          }
                        : collection
                ),
            }),
        };
        const config = mtnCMS({
            resort: "demo",
            resorts,
            signIn: provider,
            passwordSignIn: false,
        })({
            collections: [{ slug: "users", auth: true, fields: [] }],
            storage: [storage],
        } as unknown as Config) as Config;
        expect(config.upload?.limits?.fileSize).toBe(25 * 1024 * 1024);

        const built = await config.storage![0]!.init(config);
        const media = built.collections!.find((c) => c.slug === "images")!;
        const { uploadInstructions } = media.upload as {
            uploadInstructions: { generate: (args: object) => unknown };
        };
        expect(
            await uploadInstructions.generate({
                docPrefix: "elsewhere",
                req: {
                    payload: { config: built },
                    context: { [RESORT_CONTEXT]: { slug: "summit-peak" } },
                },
            })
        ).toMatchObject({ docPrefix: "images/summit-peak" });
    });
});

describe("a relationship", () => {
    /** Every relationship and upload field in `fields`, however deep. */
    function references(fields: Field[], path = ""): [string, Field][] {
        return fields.flatMap((field): [string, Field][] => {
            const here = "name" in field ? `${path}${field.name}` : path;
            switch (field.type) {
                case "relationship":
                case "upload":
                    return [[here, field]];
                case "tabs":
                    return field.tabs.flatMap((tab) =>
                        references(
                            tab.fields,
                            `${here}${"name" in tab ? tab.name : ""}.`
                        )
                    );
                case "blocks":
                    return field.blocks.flatMap((block) =>
                        typeof block === "string"
                            ? []
                            : references(block.fields, `${here}.${block.slug}.`)
                    );
                case "array":
                case "collapsible":
                case "group":
                case "row":
                    return references(field.fields, `${here}.`);
                default:
                    return [];
            }
        });
    }

    it("to a resort's own collection checks the document is the resort's, wherever it is", () => {
        const config = mtnCMS({ resort: "demo" })({
            collections: [{ slug: "users", auth: true, fields: [] }],
        } as unknown as Config) as Config;
        const owned = new Set(
            config
                .collections!.filter((c) =>
                    c.fields.some((f) => "name" in f && f.name === RESORT_FIELD)
                )
                .map((c) => c.slug)
        );
        const all = [
            ...config.collections!.map((c) => [c.slug, c.fields] as const),
            ...config.globals!.map((g) => [g.slug, g.fields] as const),
            ...config.blocks!.map((b) => [b.slug, b.fields] as const),
        ].flatMap(([slug, fields]) =>
            references(fields, `${slug}.`).filter(([, field]) =>
                [(field as { relationTo: string | string[] }).relationTo]
                    .flat()
                    .some((target) => owned.has(target))
            )
        );

        // Images, links, amenities and products, in blocks and tabs too.
        expect(all.length).toBeGreaterThan(20);
        expect(
            all
                .filter(
                    ([, field]) =>
                        !("filterOptions" in field && field.filterOptions)
                )
                .map(([path]) => path)
        ).toEqual([]);
    });

    it("keeps a field's own filterOptions, and leaves other collections' alone", () => {
        const own = () => ({ resort: { exists: true } });
        const [image, user, mine] = withOwnReferences(
            [
                { name: "image", type: "upload", relationTo: "images" },
                { name: "user", type: "relationship", relationTo: "accounts" },
                {
                    name: "mine",
                    type: "relationship",
                    relationTo: "images",
                    filterOptions: own,
                },
            ] as Field[],
            new Set(["images"])
        ) as { filterOptions?: unknown }[];
        expect(image.filterOptions).toBeTypeOf("function");
        expect(user.filterOptions).toBeUndefined();
        expect(mine.filterOptions).toBe(own);
    });
});
