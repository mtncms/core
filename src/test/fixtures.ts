import {
    FullReportFromJSON,
    WeatherFromJSON,
    type FullReport,
    type Weather,
} from "@mtnmanager/sdk";

/** A small full report in the API's own JSON shape, decoded by the SDK. */
export function fullReport(
    overrides: {
        season?: string;
        previousSeason?: unknown;
        nextSeason?: unknown;
        status?: string;
        unitPreference?: string;
        region?: string;
        opensAt?: string | null;
        closesAt?: string | null;
        summerTrails?: { open: number; total: number };
        calendarDays?: unknown[];
        /** Replaces the resort-wide snow report. */
        snow?: unknown[];
        news?: unknown[];
        terrainParks?: unknown[];
        powderAlerts?: {
            text: boolean;
            push: boolean;
            privacy_policy_url?: string | null;
        };
    } = {}
): FullReport {
    return FullReportFromJSON({
        resort: {
            uuid: "a49141d6-95c3-4b6f-bfa8-d61ce6f522b9",
            name: "Demo Mountain",
            slug: "demo",
            timezone: "America/Edmonton",
            region: overrides.region ?? "na",
            unit_preference: overrides.unitPreference ?? "metric",
            logo_url: null,
        },
        status: {
            status: overrides.status ?? "open",
            // null when the resort doesn't open today.
            opens_at:
                overrides.opensAt === undefined ? "09:00" : overrides.opensAt,
            closes_at:
                overrides.closesAt === undefined ? "16:00" : overrides.closesAt,
            season: overrides.season ?? "winter",
            previous_season: overrides.previousSeason ?? null,
            next_season: overrides.nextSeason ?? null,
            news: overrides.news ?? [],
            powder_alerts: overrides.powderAlerts ?? {
                text: true,
                push: false,
                privacy_policy_url: "https://demo.mtnmanager.com/privacy",
            },
            runs: {
                open: 51,
                groomed: 19,
                total: 62,
                updated_at: "2026-10-06T12:00:00Z",
            },
            lifts: { open: 9, total: 11, updated_at: "2026-10-06T12:00:00Z" },
            summer_trails: {
                ...(overrides.summerTrails ?? { open: 3, total: 4 }),
                updated_at: "2026-10-06T12:00:00Z",
            },
            terrain_parks: {
                open: 2,
                groomed: 0,
                total: 2,
                updated_at: "2026-10-06T12:00:00Z",
            },
        },
        snow: overrides.snow ?? [
            {
                uuid: "5dac7ec6-998d-44e7-a92b-dd8306557a52",
                area_uuid: null,
                base_depth_cm: 142.4,
                base_depth_in: 56.1,
                snowfall_cm: {
                    overnight: 4,
                    last_24h: 12,
                    last_48h: 20,
                    last_7days: 35,
                    season_total: 310,
                },
                snowfall_in: {
                    overnight: 1.6,
                    last_24h: 4.7,
                    last_48h: 7.9,
                    last_7days: 13.8,
                    season_total: 122,
                },
                reported_at: "2026-10-06T06:00:00Z",
            },
        ],
        lifts: [
            lift(
                "6d17b597-0000-0000-0000-000000000001",
                "Village Gondola",
                "area-lower",
                "Lower Mountain",
                0
            ),
            lift(
                "6d17b597-0000-0000-0000-000000000002",
                "Summit Express",
                "area-upper",
                "Upper Mountain",
                1
            ),
        ],
        runs: [
            {
                uuid: "run-1",
                name: "Easy Street",
                slug: "easy-street",
                difficulty: "beginner",
                status: "open",
                groomed_today: true,
                snowmaking: false,
                night_skiing: false,
                condition_notes: "",
                area_uuid: "area-lower",
                area_name: "Lower Mountain",
                area_display_order: 0,
                updated_at: "2026-10-06T06:00:00Z",
            },
        ],
        terrain_parks: overrides.terrainParks ?? [],
        parking_lots: [],
        summer_trails: [],
        hours: { schedules: [], calendar_days: overrides.calendarDays ?? [] },
    });
}

/** The weather endpoint's response, in the API's JSON shape: the resort-wide entry. */
export function weather(entries?: unknown[]): Weather[] {
    return (
        entries ?? [
            {
                area_uuid: null,
                current: {
                    imperial: {
                        temperature: 23.4,
                        feels_like: 15,
                        wind_speed: 12.2,
                    },
                    metric: {
                        temperature: -4.6,
                        feels_like: -9,
                        wind_speed: 19.6,
                    },
                    condition: "Light snow",
                    condition_code: "Snow",
                    wind_direction_cardinal: "NW",
                    timestamp: "2026-10-06T12:00:00Z",
                },
                hourly_forecast: [],
                daily_forecast: [],
                attribution: "",
                updated_at: "2026-10-06T12:00:00Z",
            },
        ]
    ).map(WeatherFromJSON);
}

function lift(
    uuid: string,
    name: string,
    areaUuid: string,
    areaName: string,
    order: number
) {
    return {
        uuid,
        name,
        slug: name.toLowerCase().replace(/\s+/g, "-"),
        lift_type: "chair",
        high_speed: true,
        bubble: false,
        heated: false,
        status: "open",
        area_uuid: areaUuid,
        area_name: areaName,
        area_display_order: order,
        updated_at: "2026-10-06T06:00:00Z",
    };
}
