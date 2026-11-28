import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const declared = vi.hoisted(
    () => [] as { tags: string[]; revalidate: number; expire: number }[]
);
vi.mock("./pageLifetime.ts", () => ({
    declareLifetime: async (
        tags: string[],
        lifetime: { revalidate: number; expire: number }
    ) => {
        declared.push({ tags, ...lifetime });
    },
}));

import { conditionsFacets } from "./blocks/live.ts";
import type { ResortData } from "./data/types.ts";
import { cachePlan, resolveLifetimes } from "./liveCache.ts";
import { withLifetimes } from "./liveData.ts";
import { createMtnManagerClient, kindOf } from "./mtnmanager/client.ts";

const plan = cachePlan({
    slug: "summit-peak",
    timeZone: "America/Denver",
    pushesChanges: true,
    lifetimes: resolveLifetimes(undefined),
    now: () => new Date("2026-07-01T12:00:00Z").getTime(),
});

describe("withLifetimes", () => {
    beforeEach(() => {
        declared.length = 0;
    });

    const source = {
        getLifts: async () => [],
        getWeather: async () => null,
        getConditions: async () => ({}),
        getWebcams: async () => {
            throw new Error("down");
        },
    } as unknown as ResortData;
    const data = withLifetimes(source, plan);

    it("keeps a page by the kinds it reads, tagged with what it shows", async () => {
        await data.getLifts();
        await data.getWeather();
        expect(declared).toEqual([
            {
                tags: [
                    "mtn:summit-peak",
                    "mtn:summit-peak:report",
                    "mtn:summit-peak:live:lifts",
                ],
                revalidate: 3600,
                expire: 5400,
            },
            {
                tags: ["mtn:summit-peak", "mtn:summit-peak:weather"],
                revalidate: 300,
                expire: 600,
            },
        ]);
    });

    it("counts the weather in the conditions only when it's asked for", async () => {
        await data.getConditions({ facets: [] });
        expect(declared.map(({ tags }) => tags[1])).toEqual([
            "mtn:summit-peak:report",
        ]);
        declared.length = 0;
        await data.getConditions({ weather: true, facets: [] });
        expect(declared.map(({ tags }) => tags[1])).toEqual([
            "mtn:summit-peak:report",
            "mtn:summit-peak:weather",
        ]);
    });

    it("tags the conditions with what the caller shows of them", async () => {
        await data.getConditions({
            facets: conditionsFacets(["lifts", "snow24h", "temperature"]),
        });
        expect(declared[0].tags.slice(2)).toEqual([
            "mtn:summit-peak:live:hours",
            "mtn:summit-peak:live:lifts",
            "mtn:summit-peak:live:snowReports",
        ]);
        declared.length = 0;
        await data.getConditions();
        expect(declared[0].tags.slice(2)).toEqual([
            "mtn:summit-peak:live:hours",
            "mtn:summit-peak:live:lifts",
            "mtn:summit-peak:live:runs",
            "mtn:summit-peak:live:terrainParks",
            "mtn:summit-peak:live:summerTrails",
            "mtn:summit-peak:live:snowReports",
        ]);
    });

    it("keeps a page briefly when a read fails", async () => {
        await expect(data.getWebcams()).rejects.toThrow("down");
        expect(declared.at(-1)).toEqual({
            tags: ["mtn:summit-peak"],
            revalidate: 60,
            expire: 300,
        });
    });
});

describe("the MtnManager client", () => {
    afterEach(() => vi.unstubAllGlobals());

    it("knows each address's kind", () => {
        const base = "https://summit-peak.mtnmanager.com/api/v1/report";
        expect(kindOf(`${base}/weather`)).toBe("weather");
        expect(kindOf(`${base}/webcams`)).toBe("webcams");
        expect(kindOf(`${base}/hours`)).toBe("report");
        expect(kindOf(base)).toBe("report");
    });

    it("caches each request by its kind, for the resort's day", async () => {
        declared.length = 0;
        const sent: RequestInit[] = [];
        vi.stubGlobal(
            "fetch",
            vi.fn(async (_url: string, init: RequestInit) => {
                sent.push(init);
                return Response.json([], { headers: { "x-test": "kept" } });
            })
        );
        const api = createMtnManagerClient(
            { slug: "summit-peak" },
            { apiBaseDomain: "mtnmanager.com", cache: plan.fetch }
        );
        const response = await api.getWeatherRaw({});
        expect(response.raw.headers.get("x-test")).toBe("kept");
        expect(declared).toEqual([
            {
                tags: ["mtn:summit-peak", "mtn:summit-peak:weather"],
                revalidate: 300,
                expire: 600,
            },
        ]);
        expect(new Headers(sent[0].headers).get("x-mtn-day")).toBe(
            "2026-07-01"
        );
        expect(sent[0].signal).toBeInstanceOf(AbortSignal);
    });

    it("keeps an error briefly, which the SDK reports as a failed read", async () => {
        declared.length = 0;
        vi.stubGlobal(
            "fetch",
            vi.fn(async () => new Response("down", { status: 503 }))
        );
        const api = createMtnManagerClient(
            { slug: "summit-peak" },
            { apiBaseDomain: "mtnmanager.com", cache: plan.fetch }
        );
        await expect(api.getWeather({})).rejects.toThrow();
        vi.stubGlobal(
            "fetch",
            vi.fn(async () => {
                throw new TypeError("fetch failed", {
                    cause: new Error("getaddrinfo ENOTFOUND"),
                });
            })
        );
        await expect(api.getWeather({})).rejects.toThrow();
        expect(
            declared.map(({ revalidate, expire }) => [revalidate, expire])
        ).toEqual([
            [60, 300],
            [60, 300],
        ]);
    });
});
