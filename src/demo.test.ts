import type { CollectionConfig, CollectionSlug, Config } from "payload";
import { beforeAll, describe, expect, it } from "vitest";

import { usersCollection } from "./collections/users.ts";
import {
    ensureDemoAccount,
    mayUploadDirectly,
    refuseDemoWrites,
} from "./demo.ts";
import { syncAmenitiesEndpoint } from "./endpoints/syncAmenities.ts";
import { resolveOptions, resortOptions } from "./options.ts";
import { mtnCMS } from "./plugin.ts";
import { startSite } from "./test/seeding.ts";

const demo = { email: "demo@example.com", password: "a-public-password" };
const REFUSED = "This is a demo, so changes aren't saved.";

function pluginConfig(options: Partial<Parameters<typeof mtnCMS>[0]> = {}) {
    return mtnCMS({ resort: "demo", ...options })({
        admin: { user: "users" },
        collections: [usersCollection],
    } as unknown as Config) as Config & {
        collections: CollectionConfig[];
        globals: NonNullable<Config["globals"]>;
    };
}

/** A request from `email`, as far as the guard looks at one. */
function request(email: string | null, role = "manage") {
    return {
        user: email ? { id: 1, email, role } : null,
        payload: {
            config: {
                custom: {
                    mtncms: resolveOptions({ resort: "demo", demo }),
                },
            },
        },
    } as never;
}

describe("the demo option", () => {
    it("guards every collection and global, ahead of their other hooks", () => {
        const config = pluginConfig({ demo });
        expect(config.collections.length).toBeGreaterThan(5);
        expect(config.globals.length).toBeGreaterThan(0);
        for (const entity of [...config.collections, ...config.globals]) {
            expect(entity.hooks?.beforeOperation?.[0]).toBe(refuseDemoWrites);
        }
    });

    it("guards nothing on a site that isn't a demo", () => {
        const config = pluginConfig();
        for (const entity of [...config.collections, ...config.globals]) {
            expect(entity.hooks?.beforeOperation ?? []).not.toContain(
                refuseDemoWrites
            );
        }
        expect(config.admin?.autoLogin).toBeUndefined();
    });

    it("fills in the login form, without signing anyone in", () => {
        expect(pluginConfig({ demo }).admin?.autoLogin).toEqual({
            ...demo,
            prefillOnly: true,
        });
    });

    it("keeps the columns account locks use, so the schema doesn't change", () => {
        const users = pluginConfig({ demo }).collections.find(
            (c) => c.slug === "users"
        )!;
        expect(
            (users.auth as { maxLoginAttempts: number }).maxLoginAttempts
        ).toBeGreaterThan(0);
    });

    it("needs both the email and the password", () => {
        expect(() =>
            resolveOptions({
                resort: "demo",
                demo: { email: demo.email, password: "" },
            })
        ).toThrow(/both/);
    });

    it("is for one resort that signs in with a password", () => {
        const signIn = {} as never;
        const resorts = {} as never;
        expect(() =>
            resolveOptions({
                resort: "demo",
                demo,
                signIn,
                passwordSignIn: false,
            })
        ).toThrow(/a demo/);
        expect(() =>
            resolveOptions({
                resort: "demo",
                demo,
                signIn,
                passwordSignIn: false,
                resorts,
            })
        ).toThrow(/a demo/);
    });

    it("compares addresses whatever their case", () => {
        expect(
            resolveOptions({
                resort: "demo",
                demo: { ...demo, email: " Demo@Example.com " },
            }).demo?.email
        ).toBe(demo.email);
    });

    it("refuses the demo account's file renames", () => {
        expect(() =>
            refuseDemoWrites({
                args: { id: 1, data: { filename: "renamed.png" } },
                operation: "updateByID",
                req: request(demo.email),
            })
        ).toThrow(REFUSED);
        expect(
            refuseDemoWrites({
                args: { id: 1 },
                operation: "updateByID",
                req: request("me@example.com"),
            })
        ).toEqual({ id: 1 });
    });

    it("refuses only the demo account's direct uploads", () => {
        expect(mayUploadDirectly({ req: request(demo.email) })).toBe(false);
        expect(mayUploadDirectly({ req: request("me@example.com") })).toBe(
            true
        );
        expect(mayUploadDirectly({ req: request(null) })).toBe(false);
        expect(
            mayUploadDirectly({ req: request("me@example.com", "view") })
        ).toBe(false);
    });

    it("refuses the demo account's amenity sync", async () => {
        const response = await syncAmenitiesEndpoint.handler(
            request(demo.email)
        );
        expect(response.status).toBe(403);
        expect(await response.json()).toEqual({ error: REFUSED });
    });
});

describe("a demo site", () => {
    const site = startSite("demo-mode", null, { prepare: false, demo });
    const resort = { slug: "demo" };
    const scope = resortOptions(resort);
    const users = "users" as CollectionSlug;
    const pages = "pages" as CollectionSlug;

    type Account = { id: number; email: string; role: string };
    let owner: Account & { collection: string };
    let shared: Account & { collection: string };
    let page: { id: number };

    const accounts = async () =>
        (
            await site.payload.find({
                collection: users,
                overrideAccess: true,
                ...scope,
            })
        ).docs as unknown as Account[];

    beforeAll(async () => {
        // Until someone has an account of their own, there's no demo one:
        // it would take the "Create first user" screen away.
        await ensureDemoAccount(site.payload, resort);
        expect(await accounts()).toHaveLength(0);

        const made = await site.payload.create({
            collection: users,
            data: {
                email: "owner@example.com",
                password: "a-long-random-password",
                role: "manage",
            } as never,
            overrideAccess: true,
            ...scope,
        });
        owner = { ...(made as unknown as Account), collection: "users" };

        await ensureDemoAccount(site.payload, resort);
        await ensureDemoAccount(site.payload, resort);
        const found = (await accounts()).find((a) => a.email === demo.email);
        shared = { ...found!, collection: "users" };

        page = (await site.payload.create({
            collection: pages,
            data: { title: "Home", slug: "home" } as never,
            draft: true,
            overrideAccess: false,
            user: owner,
            ...scope,
        })) as unknown as { id: number };
    });

    it("makes the shared account once, with the Manage role", async () => {
        expect(await accounts()).toHaveLength(2);
        expect(shared.role).toBe("manage");
    });

    it("refuses the shared account's writes with a message for the toast", async () => {
        const refused = {
            status: 403,
            message: REFUSED,
            isPublic: true,
        };
        const as = { user: shared, overrideAccess: false, ...scope };
        await expect(
            site.payload.create({
                collection: pages,
                data: { title: "New", slug: "new" } as never,
                draft: true,
                ...as,
            })
        ).rejects.toMatchObject(refused);
        await expect(
            site.payload.update({
                collection: pages,
                id: page.id,
                data: { title: "Changed" } as never,
                draft: true,
                ...as,
            })
        ).rejects.toMatchObject(refused);
        await expect(
            site.payload.delete({ collection: pages, id: page.id, ...as })
        ).rejects.toMatchObject(refused);
    });

    it("leaves the shared account's reads, and everyone else's writes", async () => {
        await site.payload.findByID({
            collection: pages,
            id: page.id,
            draft: true,
            user: shared,
            overrideAccess: false,
            ...scope,
        });
        const updated = (await site.payload.update({
            collection: pages,
            id: page.id,
            data: { title: "Renamed" } as never,
            draft: true,
            user: owner,
            overrideAccess: false,
            ...scope,
        })) as unknown as { title: string };
        expect(updated.title).toBe("Renamed");
    });

    it("keeps the shared account's password", async () => {
        await expect(
            site.payload.update({
                collection: users,
                id: shared.id,
                data: { password: "taken-over" } as never,
                user: shared,
                overrideAccess: false,
                ...scope,
            })
        ).rejects.toThrow();
        const { user } = await site.payload.login({
            collection: users,
            data: demo as never,
        });
        expect((user as unknown as Account).id).toBe(shared.id);
    });

    it("isn't locked out by wrong passwords", async () => {
        for (let attempt = 0; attempt < 7; attempt++) {
            await expect(
                site.payload.login({
                    collection: users,
                    data: { ...demo, password: "wrong" } as never,
                })
            ).rejects.toThrow();
        }
        const { user } = await site.payload.login({
            collection: users,
            data: demo as never,
        });
        expect((user as unknown as Account).id).toBe(shared.id);
    });

    it("shows the shared account only itself", async () => {
        const list = async (user: typeof owner) =>
            (
                await site.payload.find({
                    collection: users,
                    user,
                    overrideAccess: false,
                    ...scope,
                })
            ).docs.map((doc) => (doc as unknown as Account).email);
        expect(await list(shared)).toEqual([demo.email]);
        expect((await list(owner)).sort()).toEqual([demo.email, owner.email]);
    });
});
