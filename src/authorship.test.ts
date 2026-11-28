import type { CollectionSlug } from "payload";
import { describe, expect, it } from "vitest";

import { resortOptions } from "./options.ts";
import { findSettings } from "./settings.ts";
import { startSite } from "./test/seeding.ts";

/**
 * Who made a document and who last changed it, in a real database: the
 * editor saving it, whatever they send, and never shown to visitors.
 */
const site = startSite("authorship", null);
const resort = { slug: "demo" };
const trusted = { ...resortOptions(resort), overrideAccess: true };
const pages = "pages" as CollectionSlug;

type Reference = { relationTo: string; value: unknown } | null | undefined;
type Authored = {
    id: number;
    createdBy?: Reference;
    updatedBy?: Reference;
};

async function editor(email: string) {
    const user = (await site.payload.create({
        collection: "users" as CollectionSlug,
        data: { email, password: "a password", role: "edit" } as never,
        ...trusted,
    })) as unknown as { id: number };
    return { ...user, role: "edit", collection: "users" } as never;
}

const by = (user: { id: number }) => ({ relationTo: "users", value: user.id });

describe("authorship", () => {
    it("is the editor who made a page, and the last who changed it", async () => {
        const ana = await editor("ana@example.com");
        const ben = await editor("ben@example.com");
        const asEditor = (user: never) => ({
            ...resortOptions(resort),
            user,
            overrideAccess: false,
        });

        const made = (await site.payload.create({
            collection: pages,
            data: { title: "Lift tickets", _status: "published" } as never,
            ...asEditor(ana),
        })) as unknown as Authored;
        expect(made.createdBy).toEqual(by(ana as never));
        expect(made.updatedBy).toEqual(by(ana as never));

        const changed = (await site.payload.update({
            collection: pages,
            id: made.id,
            // An editor can't claim someone else's work.
            data: { title: "Tickets", createdBy: by(ben) } as never,
            ...asEditor(ben),
        })) as unknown as Authored;
        expect(changed.createdBy).toEqual(by(ana as never));
        expect(changed.updatedBy).toEqual(by(ben as never));

        // Each version has the editor who saved it.
        const { docs } = await site.payload.findVersions({
            collection: pages,
            where: { parent: { equals: made.id } },
            sort: "createdAt",
            ...trusted,
        });
        expect(
            docs.map((v) => (v.version as unknown as Authored).updatedBy)
        ).toEqual([by(ana as never), by(ben as never)]);
    });

    it("is never the editor's account, even read with access overridden", async () => {
        const { docs } = await site.payload.find({
            collection: pages,
            where: { title: { equals: "Tickets" } },
            depth: 2,
            ...trusted,
        });
        const page = docs[0] as unknown as Authored;
        expect(page.createdBy?.value).toEqual(expect.any(Number));
    });

    it("isn't shown to visitors", async () => {
        const { docs } = await site.payload.find({
            collection: pages,
            ...resortOptions(resort),
            overrideAccess: false,
        });
        expect(docs.length).toBeGreaterThan(0);
        for (const doc of docs) {
            expect(doc).not.toHaveProperty("createdBy");
            expect(doc).not.toHaveProperty("updatedBy");
        }
    });

    it("is on the settings, from who saved them", async () => {
        const cam = await editor("cam@example.com");
        const { id } = await findSettings<{ id: number }>(
            { payload: site.payload, resort },
            "site-settings"
        );
        // An editor's save in the admin.
        await site.payload.update({
            collection: "site-settings" as CollectionSlug,
            id,
            data: { siteName: "The demo" } as never,
            ...trusted,
            user: cam,
        });
        const settings = await findSettings<Authored>(
            { payload: site.payload, resort },
            "site-settings"
        );
        // Seeded without an editor, then changed by one.
        expect(settings.createdBy).toBeFalsy();
        expect(settings.updatedBy).toEqual(by(cam as never));
    });
});
