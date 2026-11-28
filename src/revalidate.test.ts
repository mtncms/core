import { beforeEach, describe, expect, it, vi } from "vitest";

const cleared = vi.hoisted(() => [] as unknown[][]);
const expired = vi.hoisted(() => [] as unknown[][]);
vi.mock("next/cache.js", () => ({
    revalidatePath: (...args: unknown[]) => cleared.push(args),
    revalidateTag: (...args: unknown[]) => expired.push(args),
}));

import { expireTags, revalidate, revalidateWholeSite } from "./revalidate.ts";

/** A site with `onRevalidate`, on a deployment serving several resorts. */
function context(onRevalidate?: (change: unknown) => unknown) {
    const logger = { error: vi.fn() };
    return {
        logger,
        context: {
            resort: { slug: "summit-peak" },
            payload: {
                logger,
                config: {
                    localization: { localeCodes: ["en", "fr"] },
                    custom: {
                        mtncms: { resort: "site", resorts: {}, onRevalidate },
                    },
                },
            },
        } as never,
    };
}

describe("onRevalidate", () => {
    beforeEach(() => {
        cleared.length = 0;
        expired.length = 0;
    });

    it("hears each route and tag cleared, and why, after this server's cache", async () => {
        const heard: unknown[] = [];
        const site = context((change) => {
            expect(cleared.length).toBeGreaterThan(0);
            heard.push(change);
        });
        await revalidate(site.context, "/en/trail-map", "content");
        await revalidateWholeSite(site.context, "links");
        await revalidateWholeSite(site.context);
        const resort = { slug: "summit-peak" };
        expect(heard).toEqual([
            {
                resort,
                paths: [["/summit-peak/en/trail-map"]],
                tags: [],
                reason: "content",
            },
            { resort, paths: [], tags: ["mtn:summit-peak"], reason: "links" },
            // A seed's, say: no reason, so a CDN drops the pages.
            { resort, paths: [], tags: ["mtn:summit-peak"] },
        ]);
    });

    it("hears each tag expired, after expiring it at once", async () => {
        const heard: unknown[] = [];
        const site = context((change) => {
            expect(expired).toEqual([
                ["mtn:summit-peak:report", { expire: 0 }],
            ]);
            heard.push(change);
        });
        const resort = { slug: "summit-peak" };
        await expireTags(site.context, resort, ["mtn:summit-peak:report"]);
        expect(heard).toEqual([
            {
                resort,
                paths: [],
                tags: ["mtn:summit-peak:report"],
                reason: "data",
            },
        ]);
    });

    it("never fails the change when it throws", async () => {
        const site = context(() => {
            throw new Error("a peer is down");
        });
        await expect(revalidate(site.context, "/en")).resolves.toBeUndefined();
        expect(cleared).toEqual([["/summit-peak/en", undefined]]);
        expect(site.logger.error).toHaveBeenCalledOnce();
    });
});
