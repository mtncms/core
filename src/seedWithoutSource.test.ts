import { describe, expect, it } from "vitest";

import { changeLiveVersion, liveVersion } from "./liveVersion.ts";
import { startSite, starterPagesMade } from "./test/seeding.ts";

// Payload starts one site per test file.
const site = startSite("none", null);

describe("seeding a site without MtnManager", () => {
    it("makes the pages that need no live data, published", async () => {
        expect(site.errors).toEqual([]);
        const made = await starterPagesMade(site.payload);
        expect(made.map((page) => page.slug)).toEqual(
            expect.arrayContaining(["home", "trail-map", "webcams", "hours"])
        );
        expect(made.map((page) => page.slug)).not.toContain("powder-alerts");
        expect(made.filter((page) => page._status !== "published")).toEqual([]);
        // Only the header, for editors to add their uploaded map.
        expect(
            made
                .find((page) => page.slug === "trail-map")
                ?.layout.map((block) => block.blockType)
        ).toEqual(["pageHeader"]);
    });
});

describe("the live data's version, in a real database", () => {
    it("is kept in Payload's key-value store", async () => {
        expect(await liveVersion(site.payload, "summit-peak")).toBeUndefined();
        await changeLiveVersion(site.payload, "summit-peak", 1782900000000);
        await changeLiveVersion(site.payload, "summit-peak", 1782900060000);
        expect(await liveVersion(site.payload, "summit-peak")).toBe(
            "1782900060000"
        );
        expect(await liveVersion(site.payload, "mont-brume")).toBeUndefined();
    });
});
