import { describe, expect, it } from "vitest";

import {
    cachePlan,
    capLifetime,
    DEFAULT_LIFETIMES,
    facetOfTag,
    kindLifetime,
    knownTimeZone,
    localDay,
    MIN_EXPIRE,
    nextDayStart,
    pathTag,
    resolveLifetimes,
    secondsUntilMidnight,
} from "./liveCache.ts";

const at = (iso: string) => new Date(iso).getTime();

describe("resolveLifetimes", () => {
    it("defaults to an hour with webhooks, 5 minutes without", () => {
        expect(resolveLifetimes(undefined)).toEqual(DEFAULT_LIFETIMES);
        expect(DEFAULT_LIFETIMES).toMatchObject({
            reportWebhooks: 3600,
            reportPolling: 300,
            weather: 300,
            webcams: "report",
        });
    });

    it("prefers cache's, and ignores what isn't a lifetime", () => {
        expect(
            resolveLifetimes({
                report: { webhooks: 1800, polling: -1 },
                weather: 120,
            })
        ).toMatchObject({
            reportWebhooks: 1800,
            reportPolling: DEFAULT_LIFETIMES.reportPolling,
            weather: 120,
        });
    });
});

describe("kindLifetime", () => {
    it("keeps the report, and webcams with it, longer when changes are pushed", () => {
        const lifetimes = resolveLifetimes(undefined);
        expect(kindLifetime("report", lifetimes, true)).toBe(3600);
        expect(kindLifetime("report", lifetimes, false)).toBe(300);
        expect(kindLifetime("webcams", lifetimes, true)).toBe(3600);
        expect(kindLifetime("weather", lifetimes, true)).toBe(300);
    });
});

describe("capLifetime", () => {
    it("serves a stale copy for up to 30 minutes more, 5 for a short lifetime", () => {
        expect(capLifetime(3600, 86_400)).toEqual({
            revalidate: 3600,
            expire: 5400,
        });
        expect(capLifetime(7200, 86_400)).toEqual({
            revalidate: 7200,
            expire: 9000,
        });
        expect(capLifetime(1800, 86_400)).toEqual({
            revalidate: 1800,
            expire: 2100,
        });
        expect(capLifetime(300, 86_400)).toEqual({
            revalidate: 300,
            expire: 600,
        });
    });

    it("expires no sooner than 5 minutes, or the page isn't cached", () => {
        expect(capLifetime(60, 86_400)).toEqual({
            revalidate: 60,
            expire: 300,
        });
        expect(capLifetime(60, 200)).toEqual({ revalidate: 60, expire: 300 });
    });

    it("never past midnight", () => {
        expect(capLifetime(3600, 1800)).toEqual({
            revalidate: 1800,
            expire: 1800,
        });
        expect(capLifetime(3600, 3700)).toEqual({
            revalidate: 3600,
            expire: 3700,
        });
    });

    // Next.js fails a page whose lifetime expires sooner (a 500), so in the
    // last 5 minutes before midnight a page is due again at midnight, and
    // served at most until 5 minutes after it was rendered.
    it("in the last 5 minutes before midnight, still expires in 5", () => {
        expect(capLifetime(3600, 120)).toEqual({
            revalidate: 120,
            expire: 300,
        });
        expect(capLifetime(300, 0)).toEqual({ revalidate: 1, expire: 300 });
    });

    it("never expires sooner than 5 minutes, at any time of day", () => {
        // Every second of the last 10 minutes, then every 10 minutes.
        const untils = [
            ...Array.from({ length: 600 }, (_, second) => second),
            ...Array.from({ length: 144 }, (_, step) => 600 + step * 600),
        ];
        for (const base of [1, 60, 300, 3600, 86_400]) {
            for (const until of untils) {
                const { revalidate, expire } = capLifetime(base, until);
                expect(expire).toBeGreaterThanOrEqual(MIN_EXPIRE);
                expect(expire).toBeGreaterThanOrEqual(revalidate);
                expect(revalidate).toBeLessThanOrEqual(Math.max(1, until));
            }
        }
    });
});

describe("midnight", () => {
    it("is the resort's", () => {
        // 23:30 in Denver (MDT, UTC−6).
        const now = at("2026-07-01T05:30:00Z");
        expect(localDay("America/Denver", now)).toBe("2026-06-30");
        expect(secondsUntilMidnight("America/Denver", now)).toBe(1800);
        expect(secondsUntilMidnight("Europe/Zurich", now)).toBe(
            // 07:30 in Zurich (CEST, UTC+2).
            16.5 * 3600
        );
    });

    it("comes after a long day, when the clocks go back", () => {
        // Denver's clocks go back at 2:00 on November 1st, 2026: 25 hours.
        expect(
            secondsUntilMidnight("America/Denver", at("2026-11-01T06:00:00Z"))
        ).toBe(25 * 3600);
    });

    it("is when the day starts, when a clock change skips it", () => {
        // Santiago's clocks go forward at midnight on September 6th, 2026:
        // the day starts at 1:00 (UTC−3), at 4:00 UTC.
        expect(
            nextDayStart("America/Santiago", at("2026-09-05T23:00:00Z"))
        ).toBe(at("2026-09-06T04:00:00Z"));
    });

    it("is remembered only for its own day", () => {
        const zone = "Asia/Tokyo";
        const first = nextDayStart(zone, at("2026-03-01T00:00:00Z"));
        expect(first).toBe(at("2026-03-01T15:00:00Z"));
        expect(nextDayStart(zone, at("2026-03-01T16:00:00Z"))).toBe(
            at("2026-03-02T15:00:00Z")
        );
    });

    it("falls back to UTC for a zone the runtime doesn't know", () => {
        expect(knownTimeZone("Not/AZone")).toBe("UTC");
        expect(knownTimeZone(null)).toBe("UTC");
        expect(knownTimeZone("America/Denver")).toBe("America/Denver");
    });
});

describe("facetOfTag", () => {
    it("reads a facet's tag, and nothing else", () => {
        expect(facetOfTag("mtn:summit-peak:live:lifts")).toEqual({
            slug: "summit-peak",
            facet: "lifts",
        });
        expect(facetOfTag("mtn:summit-peak:live:secrets")).toBeUndefined();
        expect(facetOfTag("mtn:summit-peak:report")).toBeUndefined();
        expect(facetOfTag("mtn:summit-peak")).toBeUndefined();
    });
});

describe("pathTag", () => {
    it("names a route the same however it's written", () => {
        const tag = pathTag("summit-peak", "/summit-peak/fr/télécabine");
        expect(tag).toMatch(/^mtn:summit-peak:p:[0-9a-z]+$/);
        expect(
            pathTag("summit-peak", "/summit-peak/fr/t%C3%A9l%C3%A9cabine/")
        ).toBe(tag);
        expect(pathTag("summit-peak", "/summit-peak/fr/télécabine?x=1")).toBe(
            tag
        );
        expect(pathTag("summit-peak", "/summit-peak/en/telecabine")).not.toBe(
            tag
        );
        expect(pathTag("mont-brume", "/summit-peak/fr/télécabine")).not.toBe(
            tag
        );
    });
});

describe("cachePlan", () => {
    const plan = (pushesChanges: boolean, iso = "2026-07-01T12:00:00Z") =>
        cachePlan({
            slug: "summit-peak",
            timeZone: "America/Denver",
            pushesChanges,
            lifetimes: resolveLifetimes(undefined),
            now: () => at(iso),
        });

    it("tags requests and pages with the resort and the kind", () => {
        expect(plan(true).fetch("weather")).toEqual({
            tags: ["mtn:summit-peak", "mtn:summit-peak:weather"],
            day: "2026-07-01",
            lifetime: { revalidate: 300, expire: 600 },
            failed: { revalidate: 60, expire: 300 },
        });
        expect(plan(true).tags()).toEqual(["mtn:summit-peak"]);
    });

    it("keeps pages by what they read", () => {
        expect(plan(true).page("report")).toEqual({
            revalidate: 3600,
            expire: 5400,
        });
        expect(plan(false).page("report")).toEqual({
            revalidate: 300,
            expire: 600,
        });
        expect(plan(true).content()).toEqual({
            revalidate: 3600,
            expire: 5400,
        });
        expect(plan(true).failed()).toEqual({ revalidate: 60, expire: 300 });
    });

    it("keys what changes clear by the resort's version", () => {
        const versioned = cachePlan({
            slug: "summit-peak",
            timeZone: "America/Denver",
            pushesChanges: true,
            lifetimes: resolveLifetimes(undefined),
            version: "1782900000000",
            now: () => at("2026-07-01T12:00:00Z"),
        });
        expect(versioned.fetch("report").version).toBe("1782900000000");
        expect(versioned.fetch("webcams").version).toBe("1782900000000");
        expect(versioned.fetch("weather")).not.toHaveProperty("version");
        expect(plan(true).fetch("report")).not.toHaveProperty("version");
    });

    it("stops at the resort's midnight", () => {
        // 23:50 in Denver.
        const late = plan(true, "2026-07-02T05:50:00Z");
        expect(late.page("report")).toEqual({ revalidate: 600, expire: 600 });
        expect(late.fetch("report")).toMatchObject({ day: "2026-07-01" });
    });
});
