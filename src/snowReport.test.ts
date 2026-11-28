import { describe, expect, it } from "vitest";

import { translator } from "./i18n/index.ts";

import { snowReportSections } from "./blocks/live.ts";
import type {
    DataSource,
    TerrainPark,
    TerrainParkFeature,
} from "./data/types.ts";
import {
    mtnManager,
    toConditions,
    toLift,
    toNews,
    toSnowReports,
    toSummerTrail,
    toTerrainPark,
    toWeather,
} from "./mtnmanager/source.ts";
import {
    formatForecastDay,
    formatHour,
    formatUpdated,
} from "./render/format.ts";
import { liftTypeLabel } from "./render/liftIcons.tsx";
import { featureSummary } from "./render/snowReport.tsx";
import { fullReport, weather } from "./test/fixtures.ts";

const en = translator("en-US");

const sectionsOf = (capabilities: DataSource["capabilities"]) =>
    snowReportSections({ capabilities }).map((section) => section.value);

describe("snow report sections", () => {
    it("has every section with MtnManager", () => {
        expect(sectionsOf(mtnManager().capabilities)).toEqual([
            "news",
            "snow",
            "weather",
            "lifts",
            "runs",
            "terrain-parks",
        ]);
    });

    it("offers only the sections the source has data for", () => {
        expect(sectionsOf(["conditions", "runs"])).toEqual(["runs"]);
        // Summer trails alone are enough for the runs section.
        expect(sectionsOf(["conditions", "summerTrails", "lifts"])).toEqual([
            "lifts",
            "runs",
        ]);
    });

    it("needs the resort's conditions", () => {
        expect(sectionsOf(["runs", "lifts", "weather"])).toEqual([]);
    });
});

describe("snow report data from MtnManager", () => {
    it("shows the primary news feed", () => {
        const report = fullReport({
            news: [
                {
                    uuid: "a",
                    name: "Grooming",
                    is_primary: false,
                    raw: "Other",
                    html: "<p>Other</p>",
                    updated_at: "2026-10-06T13:00:00Z",
                },
                {
                    uuid: "b",
                    name: null,
                    is_primary: true,
                    raw: "Fresh snow",
                    html: "<p>Fresh snow</p>",
                    updated_at: "2026-10-06T12:00:00Z",
                },
            ],
        });
        expect(toNews(report)).toEqual({
            html: "<p>Fresh snow</p>",
            updatedAt: "2026-10-06T12:00:00.000Z",
        });
        expect(toNews(fullReport())).toBeNull();
    });

    it("keeps the news's formatting, not its scripts", () => {
        const news = (html: string) =>
            toNews(
                fullReport({
                    news: [
                        {
                            uuid: "a",
                            name: null,
                            is_primary: true,
                            raw: "",
                            html,
                            updated_at: "2026-10-06T12:00:00Z",
                        },
                    ],
                })
            )?.html;
        expect(
            news(
                '<h3>Today</h3><p><strong>Fresh</strong> snow, <a href="https://x.example/" target="_blank">details</a></p><ul><li>Lift 1</li></ul>'
            )
        ).toBe(
            '<h3>Today</h3><p><strong>Fresh</strong> snow, <a href="https://x.example/" target="_blank" rel="noopener noreferrer">details</a></p><ul><li>Lift 1</li></ul>'
        );
        expect(
            news(
                '<p onclick="steal()">Hi<script>steal()</script><img src="http://evil.example/x.png" onerror="steal()"><a href="javascript:steal()">link</a><iframe src="https://evil.example"></iframe></p><style>body{}</style>'
            )
        ).toBe("<p>Hi<img /><a>link</a></p>");
        expect(news("<script>steal()</script>")).toBeUndefined();
    });

    it("puts the resort-wide snow report first, then areas in order", () => {
        const snow = (
            uuid: string,
            area: [string, string, number] | null,
            surface?: string
        ) => ({
            uuid,
            area_uuid: area?.[0] ?? null,
            area_name: area?.[1] ?? null,
            area_display_order: area?.[2] ?? null,
            surface_condition: surface ?? null,
            snowfall_cm: {
                overnight: 0,
                last_24h: 0,
                last_48h: 0,
                last_7days: 0,
                season_total: 0,
            },
            snowfall_in: {
                overnight: 0,
                last_24h: 0,
                last_48h: 0,
                last_7days: 0,
                season_total: 0,
            },
            reported_at: "2026-10-06T06:00:00Z",
        });
        const reports = toSnowReports(
            fullReport({
                snow: [
                    snow("upper", ["area-upper", "Upper Mountain", 1]),
                    snow("lower", ["area-lower", "Lower Mountain", 0]),
                    snow("resort", null, "PP"),
                ],
            })
        );
        expect(reports.map((report) => report.areaName ?? null)).toEqual([
            null,
            "Lower Mountain",
            "Upper Mountain",
        ]);
        expect(reports[0]).toMatchObject({
            surface: ["PP"],
            reportedAt: "2026-10-06T06:00:00.000Z",
        });
        expect(reports[1].surface).toEqual([]);
    });

    it("forecasts from the current hour, with each area's current weather", () => {
        const current = (temperature: number) => ({
            imperial: {
                temperature: temperature * 1.8 + 32,
                feels_like: temperature * 1.8 + 32,
                wind_speed: 10,
            },
            metric: {
                temperature,
                feels_like: temperature,
                wind_speed: 16,
            },
            condition: "Cloudy",
            condition_code: "Cloudy",
            wind_direction: 270,
            timestamp: "2026-10-06T12:20:00Z",
        });
        const hour = (timestamp: string) => ({
            timestamp,
            imperial: { temperature: 20, wind_speed: 5 },
            metric: { temperature: -6.7, wind_speed: 8 },
            condition: "Snow",
            condition_code: "Snow",
            precipitation_probability: 40,
        });
        const report = toWeather(
            weather([
                {
                    area_uuid: null,
                    current: current(-5),
                    hourly_forecast: [
                        hour("2026-10-06T11:00:00Z"),
                        hour("2026-10-06T12:00:00Z"),
                        hour("2026-10-06T13:00:00Z"),
                    ],
                    daily_forecast: [
                        {
                            date: "2026-10-06",
                            imperial: {
                                temperature_high: 28,
                                temperature_low: 14,
                                snowfall_total: 2,
                            },
                            metric: {
                                temperature_high: -2.2,
                                temperature_low: -10,
                                snowfall_total: 5,
                            },
                            condition: "Snow",
                            condition_code: "Snow",
                            sunrise: "2026-10-06T13:30:00Z",
                            sunset: "2026-10-07T01:00:00Z",
                        },
                    ],
                    attribution: "",
                    updated_at: "2026-10-06T12:20:00Z",
                },
                {
                    area_uuid: "area-upper",
                    area_name: "Summit",
                    current: current(-11),
                    hourly_forecast: [],
                    daily_forecast: [],
                    attribution: "",
                    updated_at: "2026-10-06T12:20:00Z",
                },
            ])
        );
        expect(report?.current).toMatchObject({
            description: "Cloudy",
            temperatureC: -5,
            // Degrees when there's no compass point.
            windDirection: "270°",
        });
        expect(report?.areas).toEqual([
            expect.objectContaining({ areaName: "Summit", temperatureC: -11 }),
        ]);
        expect(report?.hourly.map((forecast) => forecast.time)).toEqual([
            "2026-10-06T12:00:00.000Z",
            "2026-10-06T13:00:00.000Z",
        ]);
        expect(report?.daily).toEqual([
            {
                date: "2026-10-06",
                condition: "Snow",
                highC: -2.2,
                highF: 28,
                lowC: -10,
                lowF: 14,
                snowfallCm: 5,
                snowfallIn: 2,
            },
        ]);
        expect(toWeather([])).toBeNull();
    });

    it("maps lifts, parks and trails with their areas", () => {
        const report = fullReport({
            terrainParks: [
                {
                    uuid: "park",
                    name: "Jib Park",
                    slug: "jib-park",
                    status: "open",
                    groomed_today: false,
                    condition_notes: "",
                    area_uuid: "area-lower",
                    area_name: "Lower Mountain",
                    area_display_order: 0,
                    features: [
                        {
                            uuid: "rail",
                            name: "Flat rail",
                            slug: "flat-rail",
                            feature_type: "rail",
                            size: "m",
                            status: "closed",
                            images: [
                                {
                                    url: "https://img.example/rail.jpg",
                                    thumb_hash: "",
                                },
                            ],
                        },
                        {
                            uuid: "mystery",
                            name: "Mystery feature",
                            slug: "mystery-feature",
                            feature_type: "11184809",
                            status: "open",
                        },
                    ],
                    images: [
                        { url: "https://img.example/park.jpg", thumb_hash: "" },
                        {
                            url: "https://img.example/park-2.jpg",
                            thumb_hash: "",
                        },
                    ],
                    updated_at: "2026-10-06T06:00:00Z",
                },
            ],
        });
        expect(toLift(report.lifts[0])).toMatchObject({
            name: "Village Gondola",
            highSpeed: true,
            areaName: "Lower Mountain",
            areaOrder: 0,
            hours: null,
        });
        expect(
            toLift({
                ...report.lifts[0],
                opensAt: "09:00",
                closesAt: "16:00",
            }).hours
        ).toEqual({ opens: "09:00", closes: "16:00" });
        expect(toTerrainPark(report.terrainParks[0])).toEqual({
            id: "park",
            name: "Jib Park",
            status: "open",
            groomedToday: false,
            conditionNotes: "",
            features: [
                {
                    id: "rail",
                    name: "Flat rail",
                    type: "rail",
                    size: "m",
                    status: "closed",
                    imageUrls: ["https://img.example/rail.jpg"],
                },
                // A type MtnCMS doesn't know has none.
                {
                    id: "mystery",
                    name: "Mystery feature",
                    type: null,
                    size: undefined,
                    status: "open",
                    imageUrls: [],
                },
            ],
            imageUrls: [
                "https://img.example/park.jpg",
                "https://img.example/park-2.jpg",
            ],
            areaId: "area-lower",
            areaName: "Lower Mountain",
            areaOrder: 0,
        });
        expect(report.summerTrails.map(toSummerTrail)).toEqual([]);
    });

    it("dates the lifts and runs", () => {
        const conditions = toConditions(fullReport());
        expect(conditions.lifts).toEqual({ open: 9, total: 11 });
        expect(conditions.updatedAt?.lifts).toBe("2026-10-06T12:00:00.000Z");
        expect(conditions.updatedAt?.runs).toBe("2026-10-06T12:00:00.000Z");
    });

    it("dates the runs of a resort that reports grooming but not what's open", () => {
        const report = fullReport();
        report.status.runs.open = undefined;
        const conditions = toConditions(report);
        expect(conditions.runs).toBeNull();
        expect(conditions.groomedRuns).toBe(19);
        expect(conditions.updatedAt?.runs).toBe("2026-10-06T12:00:00.000Z");
    });
});

describe("lift types", () => {
    it("names lifts as riders know them", () => {
        expect(
            liftTypeLabel({ type: "quad", highSpeed: true, capacity: 4 }, en)
        ).toBe("High-speed quad chair");
        expect(
            liftTypeLabel({ type: "gondola", highSpeed: true, capacity: 8 }, en)
        ).toBe("8-person gondola");
        expect(liftTypeLabel({ type: "t_bar", highSpeed: false }, en)).toBe(
            "T-bar"
        );
    });

    it("has no label for other or unknown types", () => {
        expect(liftTypeLabel({ type: "other", highSpeed: false }, en)).toBe(
            undefined
        );
        expect(liftTypeLabel({ type: "chairlift", highSpeed: true }, en)).toBe(
            undefined
        );
    });
});

describe("report times", () => {
    const now = new Date("2026-10-06T18:00:00Z");
    const zone = "America/Denver";

    it("gives the time of an update today, and the date of an older one", () => {
        expect(formatUpdated("2026-10-06T13:45:00Z", zone, en, now)).toBe(
            "Updated 7:45 AM"
        );
        expect(formatUpdated("2026-10-05T13:45:00Z", zone, en, now)).toBe(
            "Updated Oct 5, 7:45 AM"
        );
    });

    it("labels forecast hours and days at the resort", () => {
        expect(formatHour("2026-10-06T21:00:00Z", zone, "en-US")).toBe("3pm");
        expect(formatHour("2026-10-06T21:00:00Z", zone, "de")).toBe("15:00");
        expect(formatHour("2026-10-06T21:00:00Z", zone, "en-CA")).toBe("3pm");
        expect(formatForecastDay("2026-10-06", zone, en, now)).toBe("Today");
        expect(formatForecastDay("2026-10-07", zone, en, now)).toBe("Wed");
    });
});

describe("a park's feature summary", () => {
    const feature = (
        type: TerrainParkFeature["type"],
        status = "open"
    ): TerrainParkFeature => ({ id: "", name: "", type, status });
    const park = (
        features: TerrainParkFeature[],
        status = "open"
    ): TerrainPark => ({
        id: "",
        name: "",
        status,
        conditionNotes: "",
        features,
    });

    it("counts each type, jumps, boxes then rails", () => {
        expect(
            featureSummary(
                park([
                    feature("rail"),
                    feature("jump"),
                    feature("rail"),
                    feature("box"),
                ]),
                en
            )
        ).toBe("1 jump · 1 box · 2 rails");
    });

    it("counts the rest as other", () => {
        expect(
            featureSummary(park([feature("jump"), feature("other")]), en)
        ).toBe("1 jump · 1 other");
        expect(
            featureSummary(park([feature(null), feature("other")]), en)
        ).toBe("2 other");
    });

    it("leaves out how many are open, which the list shows", () => {
        const features = [feature("jump"), feature("jump", "closed")];
        expect(featureSummary(park(features), en)).toBe("2 jumps");
        expect(featureSummary(park([]), en)).toBe("");
    });
});
