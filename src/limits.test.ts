import type { CollectionConfig, Config } from "payload";
import { describe, expect, it } from "vitest";

import { usersCollection } from "./collections/users.ts";
import { limitPublicReads, PUBLIC_LIMIT } from "./limits.ts";
import { mtnCMS } from "./plugin.ts";

type Args = Record<string, unknown>;

function run(
    args: Args,
    req: {
        user?: unknown;
        payloadAPI?: string;
        locale?: string;
        payload?: unknown;
    } = { payloadAPI: "REST" },
    operation = "read"
): Args {
    return limitPublicReads({ args, operation, req } as never) as Args;
}

describe("limitPublicReads", () => {
    it("gives a visitor's API request at most a page of documents", () => {
        expect(run({ pagination: false })).toMatchObject({ pagination: true });
        expect(run({ limit: 0 })).toMatchObject({
            pagination: true,
            limit: PUBLIC_LIMIT,
        });
        expect(run({ limit: 100_000, pagination: false })).toMatchObject({
            pagination: true,
            limit: PUBLIC_LIMIT,
        });
        expect(run({ limit: 25 })).toMatchObject({ limit: 25 });
        // Payload's own page of 10.
        expect(run({})).not.toHaveProperty("limit");
        expect(
            run(
                { pagination: false },
                { payloadAPI: "GraphQL" },
                "readDistinct"
            )
        ).toMatchObject({ pagination: true });
    });

    it("gives a visitor what's published, in one language", () => {
        expect(run({ draft: true })).toMatchObject({ draft: false });
        for (const locale of ["all", "*"]) {
            const req = {
                payloadAPI: "REST",
                locale,
                payload: { config: { localization: { defaultLocale: "en" } } },
            };
            run({}, req);
            expect(req.locale).toBe("en");
        }
        const req = { payloadAPI: "REST", locale: "fr" };
        run({}, req);
        expect(req.locale).toBe("fr");
    });

    it("leaves editors' requests and the site's own alone", () => {
        const args = { pagination: false, limit: 0 };
        expect(run(args, { user: { id: 1 }, payloadAPI: "REST" })).toBe(args);
        expect(run(args, { payloadAPI: "local" })).toBe(args);
        expect(run(args, { payloadAPI: "REST" }, "update")).toBe(args);
    });

    it("is on every collection", () => {
        const config = mtnCMS({ resort: "demo" })({
            admin: { user: "users" },
            collections: [usersCollection],
        } as unknown as Config) as Config & {
            collections: CollectionConfig[];
        };
        for (const collection of config.collections) {
            expect(
                collection.hooks?.beforeOperation,
                collection.slug
            ).toContain(limitPublicReads);
        }
    });
});
