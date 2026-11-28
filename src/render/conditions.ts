import type { ConditionsMetric } from "../blocks/live.ts";
import type {
    OpenCount,
    ResortConditions,
    SnowTotals,
    UnitPreference,
} from "../data/types.ts";
import type { MessageKey, Translator } from "../i18n/translator.ts";
import { formatCount, formatHours } from "./format.ts";

export interface ConditionsItem {
    metric: ConditionsMetric;
    label: string;
    value: string;
}

export interface Conditions {
    /** Shown instead of the metrics when the resort is between seasons. */
    closedForSeason: boolean;
    items: ConditionsItem[];
}

const WINTER_ONLY = new Set<ConditionsMetric>([
    "runs",
    "groomed",
    "terrainParks",
    "snowBest",
    "snowOvernight",
    "snow24h",
    "snow48h",
    "snow7d",
    "snowSeason",
    "baseDepth",
]);

/** The metrics about what's open, as opposed to the snow and weather. */
export const OPEN_METRICS: ReadonlySet<ConditionsMetric> = new Set([
    "status",
    "lifts",
    "runs",
    "groomed",
    "terrainParks",
    "summerTrails",
]);

/** Turns the resort's conditions into the strip's items, in the order requested. */
export function conditionsSummary(
    conditions: ResortConditions,
    metrics: readonly ConditionsMetric[],
    t: Translator
): Conditions {
    const { locale } = t;
    if (conditions.season === "closed") {
        return { closedForSeason: true, items: [] };
    }

    const summer = conditions.season === "summer";
    const imperial = conditions.units === "imperial";
    const { snow } = conditions;
    const snowfall = snow && (imperial ? snow.snowfallIn : snow.snowfallCm);
    const depth = (value: number | null | undefined) =>
        depthText(value, conditions.units, locale);

    const requested = new Set(metrics);
    // In summer the runs slot shows summer trails instead.
    if (summer && requested.has("runs")) requested.add("summerTrails");

    const items: ConditionsItem[] = [];
    const add = (metric: ConditionsMetric, label: string, value?: string) => {
        if (value !== undefined) items.push({ metric, label, value });
    };
    // A snowfall window is shown once: recent snow that picks 24 hours
    // stands for 24h snow too, whichever comes first.
    const shownPeriods = new Set<SnowfallPeriod>();
    const addSnowfall = (metric: ConditionsMetric, period: SnowfallPeriod) => {
        if (shownPeriods.has(period)) return;
        const value = depth(snowfall?.[period]);
        if (value === undefined) return;
        shownPeriods.add(period);
        add(metric, t(SNOWFALL_LABELS[period]), value);
    };

    for (const metric of orderedMetrics(metrics, requested)) {
        if (summer && WINTER_ONLY.has(metric)) continue;
        if (!summer && metric === "summerTrails") continue;

        switch (metric) {
            case "status":
                add(
                    metric,
                    t("conditions.today"),
                    hoursTodayText(conditions, t, t("closure.default"))
                );
                break;
            case "lifts":
                add(metric, t("gauge.lifts"), ofTotal(conditions.lifts));
                break;
            case "runs":
                add(metric, t("gauge.runs"), ofTotal(conditions.runs));
                break;
            case "groomed":
                if (conditions.groomedRuns != null) {
                    add(
                        metric,
                        t("gauge.groomed"),
                        formatCount(conditions.groomedRuns, locale)
                    );
                }
                break;
            case "terrainParks":
                if ((conditions.terrainParks?.total ?? 0) > 0) {
                    add(
                        metric,
                        t("gauge.parks"),
                        ofTotal(conditions.terrainParks)
                    );
                }
                break;
            case "summerTrails":
                if ((conditions.summerTrails?.total ?? 0) > 0) {
                    add(
                        metric,
                        t("gauge.trails"),
                        ofTotal(conditions.summerTrails)
                    );
                }
                break;
            case "snowBest":
                if (snowfall) addSnowfall(metric, bestSnowfallPeriod(snowfall));
                break;
            case "snowOvernight":
                add(metric, t("snow.overnight"), depth(snowfall?.overnight));
                break;
            case "snow24h":
                addSnowfall(metric, "last24h");
                break;
            case "snow48h":
                addSnowfall(metric, "last48h");
                break;
            case "snow7d":
                addSnowfall(metric, "last7days");
                break;
            case "snowSeason":
                add(metric, t("snow.season"), depth(snowfall?.seasonTotal));
                break;
            case "baseDepth":
                add(
                    metric,
                    t("snow.base"),
                    depth(imperial ? snow?.baseDepthIn : snow?.baseDepthCm)
                );
                break;
            case "temperature":
                add(
                    metric,
                    t("conditions.temperature"),
                    temperatureText(conditions)
                );
                break;
        }
    }

    return { closedForSeason: false, items };
}

/** A snow depth as the app writes it: 1,063cm and 12". */
export function depthText(
    value: number | null | undefined,
    units: UnitPreference,
    locale: string
): string | undefined {
    if (value == null) return undefined;
    return `${formatCount(value, locale)}${units === "imperial" ? '"' : "cm"}`;
}

/**
 * Today's hours, e.g. "9:00 AM – 4:00 PM", or `closed` when the resort
 * doesn't open today. Unlike whether it's open right now, this stays
 * true all day on a cached page.
 */
export function hoursTodayText(
    conditions: ResortConditions,
    t: Translator,
    closed = t("status.closedToday")
): string {
    return conditions.hoursToday
        ? formatHours(conditions.hoursToday, t.locale)
        : closed;
}

/** The current temperature in the resort's units, e.g. "-4°C". */
export function temperatureText(
    conditions: ResortConditions
): string | undefined {
    const { weather } = conditions;
    if (!weather) return undefined;
    const imperial = conditions.units === "imperial";
    const temperature = imperial ? weather.temperatureF : weather.temperatureC;
    return `${Math.round(temperature)}°${imperial ? "F" : "C"}`;
}

type SnowfallPeriod = "last24h" | "last48h" | "last7days";

const SNOWFALL_LABELS: Record<SnowfallPeriod, MessageKey> = {
    last24h: "snow.last24h",
    last48h: "snow.last48h",
    last7days: "snow.last7d",
};

/**
 * The snowfall window most worth showing on its own: the shortest recent
 * one with any snow, or 24 hours when none has fallen. The resort app's
 * conditions row picks the same one.
 */
export function bestSnowfallPeriod(snowfall: SnowTotals): SnowfallPeriod {
    const periods: SnowfallPeriod[] = ["last24h", "last48h", "last7days"];
    return periods.find((period) => snowfall[period] > 0) ?? "last24h";
}

/** The editor's order, with summer trails taking the runs slot in summer. */
function orderedMetrics(
    metrics: readonly ConditionsMetric[],
    requested: Set<ConditionsMetric>
): ConditionsMetric[] {
    const ordered: ConditionsMetric[] = [];
    for (const metric of metrics) {
        if (metric === "runs" && requested.has("summerTrails")) {
            ordered.push("runs", "summerTrails");
        } else if (!ordered.includes(metric)) {
            ordered.push(metric);
        }
    }
    return [...new Set(ordered)];
}

function ofTotal(counts: OpenCount | null | undefined): string | undefined {
    return counts ? `${counts.open}/${counts.total}` : undefined;
}
