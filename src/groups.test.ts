import type { CollectionConfig, Config, GlobalConfig } from "payload";
import { describe, expect, it } from "vitest";

import { ADMIN_GROUPS, BLOCK_GROUPS } from "./admin/groups.ts";
import { createPages } from "./collections/pages.ts";
import { resolveOptions } from "./options.ts";
import { mtnCMS } from "./plugin.ts";

import { resolveBlocks } from "./test/blocks.ts";
describe("the admin's groups", () => {
    it("lists the sidebar's groups in order, after a site's own collections", () => {
        const config = mtnCMS({ resort: "demo" })({
            collections: [
                {
                    slug: "users",
                    auth: true,
                    admin: { group: ADMIN_GROUPS.site },
                    fields: [],
                },
                { slug: "trails", fields: [] },
            ],
        } as unknown as Config) as {
            collections: CollectionConfig[];
            globals: GlobalConfig[];
        };
        // In English; the admin shows each in the editor's language.
        // What's left out of the nav (folders, which have a tab) has none.
        const groups = [...config.collections, ...config.globals]
            .filter((entity) => entity.admin?.group !== false)
            .map((entity) => {
                const group = entity.admin?.group;
                return group && typeof group === "object" ? group.en : group;
            });

        expect(groups[0]).toBeUndefined();
        expect([...new Set(groups.slice(1))]).toEqual(
            Object.values(ADMIN_GROUPS)
        );
    });

    it("gives every block a group and an icon, in the drawer's order", () => {
        const pages = createPages(resolveOptions({ resort: "demo" }));
        const layout = pages.fields.find(
            (field) => "name" in field && field.name === "layout"
        );
        const blocks =
            layout?.type === "blocks" ? resolveBlocks(layout.blocks) : [];

        for (const block of blocks) {
            expect(block.admin?.images?.thumbnail, block.slug).toMatch(
                /^data:image\/svg\+xml,/
            );
        }
        expect([...new Set(blocks.map((block) => block.admin?.group))]).toEqual(
            Object.values(BLOCK_GROUPS)
        );
    });
});
