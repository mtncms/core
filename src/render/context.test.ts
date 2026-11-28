import type { Payload } from "payload";
import { describe, expect, it, vi } from "vitest";

import type { DataSource } from "../data/types.ts";
import { RESORT_CONTEXT, resolveOptions } from "../options.ts";
import { REPLICA_CONTEXT } from "../readReplicas.ts";
import { getRenderContext } from "./context.ts";

describe("getRenderContext", () => {
    function site(languages: string[] = []) {
        const dataSource: DataSource = {
            name: "Test",
            capabilities: [],
            connect: () => ({}) as never,
        };
        const find = vi.fn(async () => ({ docs: [{ id: 1, languages }] }));
        const payload = {
            config: {
                custom: {
                    mtncms: resolveOptions({
                        resort: "demo",
                        dataSource,
                        locale: "en-US",
                    }),
                },
            },
            find,
        } as unknown as Payload;
        return { payload, find };
    }

    it("renders in the site's languages", async () => {
        const { payload } = site(["fr"]);
        expect((await getRenderContext(payload))?.locale).toBe("en-US");
        const french = await getRenderContext(payload, { language: "fr" });
        expect(french?.locale).toBe("fr-US");
        expect(french?.t.locale).toBe("fr-US");
    });

    it("has none for a language the site doesn't publish in", async () => {
        const { payload } = site(["fr"]);
        expect(
            await getRenderContext(payload, { language: "de" })
        ).toBeUndefined();
    });

    // An address someone typed straight at the [site]/[lang] route.
    it("has none for a route segment that isn't a language", async () => {
        const { payload, find } = site();
        for (const language of [
            "apple-touch-icon.png",
            ".env",
            "wp-login.php",
        ]) {
            expect(
                await getRenderContext(payload, { language })
            ).toBeUndefined();
        }
        expect(find).not.toHaveBeenCalled();
    });

    it("lets a visitor's page, only, read from the replica", async () => {
        const { payload } = site();
        const visitor = await getRenderContext(payload, { replica: true });
        expect(visitor?.query.context[REPLICA_CONTEXT]).toBe(true);
        expect(visitor?.query.context[RESORT_CONTEXT]).toMatchObject({
            slug: "demo",
        });
        const preview = await getRenderContext(payload);
        expect(preview?.query.context).not.toHaveProperty(REPLICA_CONTEXT);
    });
});
