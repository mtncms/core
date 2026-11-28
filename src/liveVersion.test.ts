import { describe, expect, it, vi } from "vitest";

import type { FetchCache, LiveKind } from "./liveCache.ts";
import { resolveLifetimes } from "./liveCache.ts";
import { resortData } from "./options.ts";

/** What `resortData()` gives the source's requests, and the version reads. */
async function readWith(
    versions: boolean | undefined,
    get: () => Promise<unknown> = async () => "1782900000000"
) {
    let cache: ((kind: LiveKind) => FetchCache) | undefined;
    const kv = { get: vi.fn(get) };
    const payload = {
        kv,
        logger: { error: vi.fn() },
        config: {
            custom: {
                mtncms: {
                    resort: "summit-peak",
                    locale: "en",
                    cache: resolveLifetimes({ versions }),
                    dataSource: {
                        name: "test",
                        pushesChanges: async () => true,
                        connect: (
                            _resort: unknown,
                            options: { cache: typeof cache }
                        ) => {
                            cache = options.cache;
                            return {};
                        },
                    },
                },
            },
        },
    };
    await resortData({ payload: payload as never, job: true });
    return { report: cache?.("report"), kv };
}

describe("the live data's version", () => {
    it("keys the report's requests, by default", async () => {
        const { report, kv } = await readWith(undefined);
        expect(kv.get).toHaveBeenCalledWith("mtncms:live-version:summit-peak");
        expect(report?.version).toBe("1782900000000");
    });

    it("isn't read where the cache keeps no live data", async () => {
        const { report, kv } = await readWith(false);
        expect(kv.get).not.toHaveBeenCalled();
        expect(report).not.toHaveProperty("version");
    });

    it("misses every kept response when it can't be read", async () => {
        const { report } = await readWith(undefined, async () => {
            throw new Error("the database is down");
        });
        expect(report?.version).toMatch(/^unread:\d+$/);
    });
});
