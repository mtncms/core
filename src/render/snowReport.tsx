import type { CSSProperties, ReactNode } from "react";

import {
    shownSnowFigures,
    snowReportSections,
    type SnowReportFigure,
    type SnowReportSection,
} from "../blocks/live.ts";
import {
    hasCapability,
    type Capability,
    type CurrentWeather,
    type DailyForecast,
    type Lift,
    type NewsPost,
    type OpenCount,
    type ResortConditions,
    type ResortInfo,
    type Run,
    type SnowReport as SnowReportData,
    type SummerTrail,
    type SummerTrailUse,
    type TerrainPark,
    type WeatherReport,
} from "../data/types.ts";
import type { MessageKey, Translator } from "../i18n/translator.ts";
import type { Season } from "../seasons.ts";
import { depthText } from "./conditions.ts";
import type { RenderContext } from "./context.ts";
import {
    formatCount,
    formatForecastDay,
    formatHour,
    formatHours,
    formatUpdated,
} from "./format.ts";
import { Icon, weatherIcon } from "./icons.tsx";
import { InUnits } from "./InUnits.tsx";
import { LiftIcon } from "./liftIcons.tsx";
import { linkHref, type LabeledLink, type LinkData } from "./links.ts";
import { TrailSign } from "./trailSigns.tsx";
import { groupByArea, type AreaGroup } from "./lists.ts";
import { GaugeLink, GroomedFilter, ReadMore } from "./ReportControls.tsx";
import { SiteLink } from "./SiteLink.tsx";
import { UNIT_SWITCHER_MESSAGES, unitSwitching } from "./units.ts";
import { UnitSwitcher } from "./UnitSwitcher.tsx";
import { UpcomingHours } from "./UpcomingHours.tsx";

/**
 * The snow report block: news, snow, weather, lifts, runs (summer trails in
 * summer) and terrain parks, rendered from the data source. Its season is
 * the site's unless the editor fixed one.
 */
export async function SnowReport({
    block,
    context,
}: {
    block: Record<string, unknown>;
    context: RenderContext;
}) {
    const sections = chosenSections(context, block.sections);
    if (!sections.length) return null;
    const seasonOf = reportSeason(context, block.season);
    const data = await loadReport(context, sections, seasonOf);
    const season = await seasonOf;
    if (!data) {
        return (
            <section className="mtn-block" data-block="snow-report">
                <p className="mtn-muted">
                    {context.t("unavailable.snowReport")}
                </p>
            </section>
        );
    }

    const options: ReportOptions = {
        timestamps: block.showTimestamps !== false,
        unitToggle: unitSwitching(context.settings),
        gauges: block.showGauges !== false,
        snowFigures: shownSnowFigures(block),
        webcamsLink: block.webcamsLink as LabeledLink | undefined,
        liftsLink: block.liftsLink as LinkData | undefined,
        runsLink: block.runsLink as LinkData | undefined,
        trailsLink: block.trailsLink as LinkData | undefined,
        parksLink: block.parksLink as LinkData | undefined,
    };
    return (
        <section
            className="mtn-block"
            data-block="snow-report"
            data-region={data.resort?.region ?? "na"}
            data-mtn-default-units={data.conditions.units}
        >
            <Report
                data={data}
                sections={sections}
                season={season}
                options={options}
            />
        </section>
    );
}

interface ReportOptions {
    timestamps: boolean;
    unitToggle: boolean;
    gauges: boolean;
    snowFigures: Set<SnowReportFigure>;
    webcamsLink: LabeledLink | undefined;
    liftsLink: LinkData | undefined;
    runsLink: LinkData | undefined;
    trailsLink: LinkData | undefined;
    parksLink: LinkData | undefined;
}

/** A section's data: undefined when not needed, null when it failed to load. */
type Loaded<T> = { value: T } | null | undefined;

interface ReportData {
    resort: ResortInfo | undefined;
    timeZone: string | null | undefined;
    t: Translator;
    href: RenderContext["href"];
    conditions: ResortConditions;
    news: Loaded<NewsPost | null>;
    snow: Loaded<SnowReportData[]>;
    weather: Loaded<WeatherReport | null>;
    lifts: Loaded<Lift[]>;
    runs: Loaded<Run[]>;
    trails: Loaded<SummerTrail[]>;
    parks: Loaded<TerrainPark[]>;
}

/** The editor's sections in their order, or all of them, that the source can fill. */
function chosenSections(
    context: RenderContext,
    chosen: unknown
): SnowReportSection[] {
    const available = snowReportSections(context.source).map(
        (section) => section.value
    );
    if (!Array.isArray(chosen) || !chosen.length) return available;
    return available.length
        ? chosen.filter((section): section is SnowReportSection =>
              available.includes(section)
          )
        : [];
}

async function reportSeason(
    context: RenderContext,
    mode: unknown
): Promise<Season> {
    if (mode === "winter" || mode === "summer") return mode;
    return context.season();
}

/** The sections shown in a season, in order. */
function inSeason(
    sections: SnowReportSection[],
    season: Season
): SnowReportSection[] {
    return season === "summer"
        ? sections.filter(
              (section) => section !== "snow" && section !== "terrain-parks"
          )
        : sections;
}

/**
 * Everything the report's sections need, at once. Null if the resort's
 * conditions can't be loaded; a section whose data fails says so.
 *
 * What every season shows (the conditions, news, weather and lifts) is
 * asked for straight away, beside working out the season, which can wait
 * on the source itself (the hours); the weather has a request of its own.
 * What depends on the season is asked for once it's known, so a page is
 * never tagged with what it doesn't show (`facetTag()`).
 */
async function loadReport(
    context: RenderContext,
    sections: SnowReportSection[],
    seasonOf: Promise<Season>
): Promise<ReportData | null> {
    const { data, source } = context;
    const chosen = new Set(sections);
    const load = <T,>(
        wanted: boolean,
        capability: Capability,
        get: () => Promise<T>
    ): Promise<Loaded<T>> =>
        wanted && hasCapability(source, capability)
            ? get().then(
                  (value) => ({ value }),
                  () => null
              )
            : Promise.resolve(undefined);

    // Every season's: none of these reject.
    const everySeason = Promise.all([
        data.getConditions().catch(() => undefined),
        data.getResort().catch(() => undefined),
        load(chosen.has("news"), "news", () => data.getNews()),
        load(chosen.has("weather"), "weather", () => data.getWeather()),
        load(chosen.has("lifts"), "lifts", () => data.getLifts()),
    ]);
    const season = await seasonOf;
    const shown = new Set(inSeason(sections, season));
    const summer = season === "summer";

    const [
        [conditions, resort, news, weather, lifts],
        snow,
        runs,
        trails,
        parks,
    ] = await Promise.all([
        everySeason,
        load(shown.has("snow"), "snowReports", () => data.getSnowReports()),
        load(shown.has("runs") && !summer, "runs", () => data.getRuns()),
        load(shown.has("runs") && summer, "summerTrails", () =>
            data.getSummerTrails()
        ),
        load(shown.has("terrain-parks"), "terrainParks", () =>
            data.getTerrainParks()
        ),
    ]);
    if (!conditions) return null;
    return {
        conditions,
        resort,
        timeZone: resort?.timezone ?? context.settings.timezone,
        t: context.t,
        href: context.href,
        news,
        snow,
        weather,
        lifts,
        runs,
        trails,
        parks,
    };
}

/** Whether a section has anything to show: data, or a message that it failed. */
function present(loaded: Loaded<object | null>): boolean {
    if (loaded === undefined) return false;
    if (loaded === null) return true;
    const { value } = loaded;
    return Array.isArray(value) ? value.length > 0 : value !== null;
}

/** One season's report. */
function Report({
    data,
    sections,
    season,
    options,
}: {
    data: ReportData;
    sections: SnowReportSection[];
    season: Season;
    options: ReportOptions;
}) {
    const summer = season === "summer";
    const shown = inSeason(sections, season).flatMap((section) => {
        const runs = section === "runs";
        const name = runs && summer ? "trails" : section;
        const loaded = {
            news: data.news,
            snow: data.snow,
            weather: data.weather,
            lifts: data.lifts,
            runs: summer ? data.trails : data.runs,
            "terrain-parks": data.parks,
        }[section];
        if (!present(loaded)) return [];
        return [{ section, name, id: name }];
    });

    return (
        <div className="mtn-report" data-season={season}>
            <div className="mtn-report__top">
                {options.gauges ? (
                    <>
                        <Gauges
                            conditions={data.conditions}
                            season={season}
                            shown={
                                new Set(shown.map((section) => section.name))
                            }
                            t={data.t}
                        />
                        <WebcamsLink
                            link={options.webcamsLink}
                            t={data.t}
                            href={data.href}
                        />
                    </>
                ) : null}
            </div>
            {shown.map(({ section, id }) => (
                <ReportSectionFor
                    key={id}
                    section={section}
                    summer={summer}
                    props={{ data, options, id }}
                />
            ))}
        </div>
    );
}

interface SectionProps {
    data: ReportData;
    options: ReportOptions;
    id: string;
}

function ReportSectionFor({
    section,
    summer,
    props,
}: {
    section: SnowReportSection;
    summer: boolean;
    props: SectionProps;
}) {
    switch (section) {
        case "news":
            return <NewsSection {...props} />;
        case "snow":
            return <SnowSection {...props} />;
        case "weather":
            return <WeatherSection {...props} />;
        case "lifts":
            return <LiftsSection {...props} />;
        case "runs":
            return summer ? (
                <TrailsSection {...props} />
            ) : (
                <RunsSection {...props} />
            );
        case "terrain-parks":
            return <ParksSection {...props} />;
    }
}

/** A section with its heading and, with timestamps on, when it was updated. */
function ReportSection({
    id,
    name,
    heading,
    headingHref,
    updated,
    timeZone,
    t,
    head,
    controls,
    children,
}: {
    id: string;
    name: string;
    heading: string;
    /** Where the heading links to, if anywhere. */
    headingHref?: string;
    updated?: string | null;
    timeZone: string | null | undefined;
    t: Translator;
    /** Replaces the heading row, for a section that adds its own controls. */
    head?: (heading: ReactNode) => ReactNode;
    /** Beside the heading, e.g. a unit switcher. */
    controls?: ReactNode;
    children: ReactNode;
}) {
    const headingNode = (
        <div className="mtn-report__title">
            <h2 id={`${id}-heading`}>
                {headingHref ? (
                    <SiteLink href={headingHref}>
                        {heading}
                        <Icon name="chevron" />
                    </SiteLink>
                ) : (
                    heading
                )}
            </h2>
            {updated ? (
                <p className="mtn-report__updated">
                    <Updated value={updated} timeZone={timeZone} t={t} />
                </p>
            ) : null}
        </div>
    );
    return (
        <section
            id={id}
            className="mtn-report__section"
            data-section={name}
            aria-labelledby={`${id}-heading`}
        >
            {head ? (
                head(headingNode)
            ) : (
                <div className="mtn-report__head">
                    {headingNode}
                    {controls}
                </div>
            )}
            {children}
        </section>
    );
}

function Unavailable({ message, t }: { message: MessageKey; t: Translator }) {
    return <p className="mtn-muted">{t(message)}</p>;
}

// Gauges

interface GaugeItem {
    metric: string;
    label: string;
    /** Says it in full, for screen readers. */
    spoken: MessageKey;
    open: number;
    total: number;
    /** Shows only the count, e.g. of groomed runs. */
    countOnly?: boolean;
    href: string;
}

/** Rings showing how much of the mountain is open, linking to each section. */
function Gauges({
    conditions,
    season,
    shown,
    t,
}: {
    conditions: ResortConditions;
    season: Season;
    t: Translator;
    /** The sections on the page, by name ("trails" for summer's runs). */
    shown: Set<string>;
}) {
    const { locale } = t;
    const items: GaugeItem[] = [];
    const add = (
        metric: string,
        label: string,
        spoken: MessageKey,
        count: OpenCount | null | undefined,
        href: string,
        countOnly = false
    ) => {
        if (count && count.total > 0) {
            items.push({ metric, label, spoken, ...count, href, countOnly });
        }
    };
    if (shown.has("lifts")) {
        add(
            "lifts",
            t("gauge.lifts"),
            "gauge.liftsOpen",
            conditions.lifts,
            "lifts"
        );
    }
    if (season === "winter") {
        if (shown.has("runs")) {
            add(
                "runs",
                t("gauge.runs"),
                "gauge.runsOpen",
                conditions.runs,
                "runs"
            );
            if (conditions.runs && conditions.groomedRuns != null) {
                add(
                    "groomed",
                    t("gauge.groomed"),
                    "gauge.groomedCount",
                    { ...conditions.runs, open: conditions.groomedRuns },
                    "runs",
                    true
                );
            }
        }
        if (shown.has("terrain-parks")) {
            add(
                "terrainParks",
                t("gauge.parks"),
                "gauge.parksOpen",
                conditions.terrainParks,
                "terrain-parks"
            );
        }
    } else if (shown.has("trails")) {
        add(
            "summerTrails",
            t("gauge.trails"),
            "gauge.trailsOpen",
            conditions.summerTrails,
            "trails"
        );
    }
    if (!items.length) return null;

    return (
        <ul className="mtn-report__gauges">
            {items.map((item) => (
                <li key={item.metric} data-metric={item.metric}>
                    <GaugeLink
                        href={`#${item.href}`}
                        groomedOnly={item.metric === "groomed"}
                        className="mtn-gauge"
                        aria-label={t(item.spoken, {
                            count: item.open,
                            open: item.open,
                            total: item.total,
                        })}
                        style={
                            {
                                "--mtn-gauge-value": Math.min(
                                    1,
                                    item.open / item.total
                                ),
                            } as CSSProperties
                        }
                    >
                        <span className="mtn-gauge__ring" aria-hidden="true">
                            <svg viewBox="0 0 100 100">
                                <circle cx="50" cy="50" r="42" />
                                <circle
                                    cx="50"
                                    cy="50"
                                    r="42"
                                    pathLength={100}
                                />
                            </svg>
                            <span className="mtn-gauge__value">
                                {formatCount(item.open, locale)}
                                {item.countOnly ? null : (
                                    <span className="mtn-gauge__total">
                                        /{formatCount(item.total, locale)}
                                    </span>
                                )}
                            </span>
                        </span>
                        <span className="mtn-gauge__label" aria-hidden="true">
                            {item.label}
                        </span>
                    </GaugeLink>
                </li>
            ))}
        </ul>
    );
}

/**
 * The editor's webcams link, drawn like a gauge so it sits level with them:
 * the webcam in a ring-sized circle, its label underneath.
 */
function WebcamsLink({
    link,
    t,
    href: localize,
}: {
    link: LabeledLink | undefined;
    t: Translator;
    href: RenderContext["href"];
}) {
    const href = linkHref(link, { href: localize });
    if (!href) return null;
    return (
        <SiteLink href={href} className="mtn-report__webcams">
            <span className="mtn-report__webcams-icon" aria-hidden="true">
                <Icon name="webcam" />
            </span>
            <span className="mtn-report__webcams-label">
                {link?.label || t("webcams.link")}
            </span>
        </SiteLink>
    );
}

/**
 * "Updated 6:45 AM" in a `<time>`, so search engines and AI crawlers read
 * exactly when the data is from, rather than guessing at the day.
 */
function Updated({
    value,
    timeZone,
    t,
}: {
    value: string | Date;
    timeZone: string | null | undefined;
    t: Parameters<typeof formatUpdated>[2];
}) {
    return (
        <time dateTime={new Date(value).toISOString()}>
            {formatUpdated(value, timeZone, t)}
        </time>
    );
}

// News

function NewsSection({ data, options, id }: SectionProps) {
    const { news } = data;
    if (!news?.value) return null;
    return (
        <section
            id={id}
            className="mtn-report__news"
            data-section="news"
            aria-label={data.t("news.heading")}
        >
            {options.timestamps ? (
                <p className="mtn-report__updated">
                    <Updated
                        value={news.value.updatedAt}
                        timeZone={data.timeZone}
                        t={data.t}
                    />
                </p>
            ) : null}
            <ReadMore
                messages={data.t.pick(
                    "status.notesReadMore",
                    "status.notesReadLess"
                )}
            >
                <div
                    className="mtn-prose"
                    // The data source's formatted text (see `NewsPost`).
                    dangerouslySetInnerHTML={{ __html: news.value.html }}
                />
            </ReadMore>
        </section>
    );
}

// Snow

/** Surface conditions, by code, that MtnCMS has words for. */
const SURFACE_CODES = new Set([
    "BS",
    "CO",
    "FG",
    "HP",
    "IP",
    "IS",
    "LG",
    "MG",
    "P",
    "PP",
    "SC",
    "TC",
    "V",
    "WG",
    "WP",
]);

const SNOWFALL_FIGURES = [
    { metric: "snowOvernight", label: "snow.overnight", period: "overnight" },
    { metric: "snow24h", label: "snow.last24h", period: "last24h" },
    { metric: "snow48h", label: "snow.last48h", period: "last48h" },
    { metric: "snow7d", label: "snow.last7d", period: "last7days" },
    { metric: "snowSeason", label: "snow.season", period: "seasonTotal" },
] as const;

function SnowSection({ data, options, id }: SectionProps) {
    const { snow } = data;
    if (snow === undefined) return null;
    if (snow && !snow.value.length) return null;
    const latest = snow?.value
        .map((report) => report.reportedAt)
        .sort()
        .at(-1);

    return (
        <ReportSection
            id={id}
            name="snow"
            heading={data.t("snow.heading")}
            updated={options.timestamps ? latest : undefined}
            timeZone={data.timeZone}
            t={data.t}
            controls={
                options.unitToggle && snow ? (
                    <UnitSwitcher
                        defaultUnits={data.conditions.units}
                        measure="depth"
                        messages={data.t.pick(...UNIT_SWITCHER_MESSAGES)}
                        locale={data.t.locale}
                    />
                ) : null
            }
        >
            {snow ? (
                snow.value.map((report, index) => (
                    <div
                        key={report.areaId ?? `resort-${index}`}
                        className="mtn-report__area"
                    >
                        {snow.value.length > 1 && report.areaName ? (
                            <h3>{report.areaName}</h3>
                        ) : null}
                        <SnowFigures
                            report={report}
                            shown={options.snowFigures}
                            t={data.t}
                        />
                    </div>
                ))
            ) : (
                <Unavailable message="unavailable.snowReport" t={data.t} />
            )}
        </ReportSection>
    );
}

function SnowFigures({
    report,
    shown,
    t,
}: {
    report: SnowReportData;
    shown: Set<SnowReportFigure>;
    t: Translator;
}) {
    const { locale } = t;
    const depth = (cm: number | null | undefined, inches?: number | null) => (
        <InUnits
            metric={depthText(cm, "metric", locale) ?? ""}
            imperial={depthText(inches, "imperial", locale)}
        />
    );
    const surface = report.surface
        .filter((code) => SURFACE_CODES.has(code))
        .map((code) => t(`surface.${code}` as MessageKey));
    const snowfall = SNOWFALL_FIGURES.filter((figure) =>
        shown.has(figure.metric)
    );
    const base = shown.has("baseDepth") && report.baseDepthCm != null;
    return (
        <>
            {snowfall.length || base ? (
                <dl className="mtn-report__figures">
                    {snowfall.map((figure) => (
                        <div key={figure.metric} data-metric={figure.metric}>
                            <dt>{t(figure.label)}</dt>
                            <dd>
                                {depth(
                                    report.snowfallCm[figure.period],
                                    report.snowfallIn[figure.period]
                                )}
                            </dd>
                        </div>
                    ))}
                    {base ? (
                        <div data-metric="baseDepth">
                            <dt>{t("snow.base")}</dt>
                            <dd>
                                {depth(report.baseDepthCm, report.baseDepthIn)}
                            </dd>
                        </div>
                    ) : null}
                </dl>
            ) : null}
            {surface.length ? (
                <p className="mtn-report__surface" data-metric="surface">
                    <span className="mtn-report__surface-label">
                        {t("snow.surface")}
                    </span>
                    {surface.map((label) => (
                        <span key={label} className="mtn-report__surface-value">
                            {label}
                        </span>
                    ))}
                </p>
            ) : null}
        </>
    );
}

// Weather

function WeatherSection({ data, options, id }: SectionProps) {
    const { weather } = data;
    if (weather === undefined || weather?.value === null) return null;
    return (
        <ReportSection
            id={id}
            name="weather"
            heading={data.t("weather.heading")}
            timeZone={data.timeZone}
            t={data.t}
            controls={
                options.unitToggle && weather ? (
                    <UnitSwitcher
                        defaultUnits={data.conditions.units}
                        messages={data.t.pick(...UNIT_SWITCHER_MESSAGES)}
                        locale={data.t.locale}
                    />
                ) : null
            }
        >
            {weather ? (
                <div className="mtn-weather">
                    <div className="mtn-weather__main">
                        <CurrentWeatherCard
                            current={weather.value.current}
                            areas={weather.value.areas}
                            t={data.t}
                        />
                        <HourlyForecast
                            hours={weather.value.hourly}
                            timeZone={data.timeZone}
                            t={data.t}
                        />
                    </div>
                    <DailyForecastList
                        days={weather.value.daily}
                        timeZone={data.timeZone}
                        t={data.t}
                    />
                </div>
            ) : (
                <Unavailable message="unavailable.weather" t={data.t} />
            )}
        </ReportSection>
    );
}

/** A temperature in the visitor's units, e.g. "-4°C", or "-4°" without `unit`. */
function Temperature({ c, f, unit }: { c: number; f: number; unit?: boolean }) {
    return (
        <InUnits
            metric={`${Math.round(c)}°${unit ? "C" : ""}`}
            imperial={`${Math.round(f)}°${unit ? "F" : ""}`}
        />
    );
}

/** A weather icon, colored by what it shows (see `--mtn-weather-*`). */
function WeatherIcon({
    condition,
}: {
    condition: CurrentWeather["condition"];
}) {
    const name = weatherIcon(condition);
    return (
        <span className="mtn-weather-icon" data-icon={name}>
            <Icon name={name} />
        </span>
    );
}

/** The weather now, on a card in the brand color, with each area's. */
function CurrentWeatherCard({
    current,
    areas,
    t,
}: {
    current: CurrentWeather;
    areas: WeatherReport["areas"];
    t: Translator;
}) {
    return (
        <div
            className="mtn-weather__now"
            data-weather={current.condition ?? undefined}
        >
            <div className="mtn-weather__summary">
                <div className="mtn-weather__headline">
                    <WeatherIcon condition={current.condition} />
                    <p className="mtn-weather__temperature">
                        <Temperature
                            c={current.temperatureC}
                            f={current.temperatureF}
                            unit
                        />
                    </p>
                    {current.description ? (
                        <p className="mtn-weather__description">
                            {current.description}
                        </p>
                    ) : null}
                </div>
                <dl className="mtn-weather__details">
                    {current.feelsLikeC != null &&
                    current.feelsLikeF != null ? (
                        <div data-metric="feelsLike">
                            <dt>{t("weather.feelsLike")}</dt>
                            <dd>
                                <Temperature
                                    c={current.feelsLikeC}
                                    f={current.feelsLikeF}
                                    unit
                                />
                            </dd>
                        </div>
                    ) : null}
                    <div data-metric="wind">
                        <dt>{t("weather.wind")}</dt>
                        <dd>
                            <InUnits
                                metric={`${Math.round(current.windKph)} km/h`}
                                imperial={`${Math.round(current.windMph)} mph`}
                            />
                            {current.windDirection ? (
                                <span className="mtn-weather__direction">
                                    {" "}
                                    {current.windDirection}
                                </span>
                            ) : null}
                        </dd>
                    </div>
                </dl>
            </div>
            {areas.length ? (
                <ul
                    className="mtn-weather__areas"
                    aria-label={t("weather.areas")}
                >
                    {areas.map((area, index) => (
                        <li key={index}>
                            <Icon name={weatherIcon(area.condition)} />
                            <span>{area.areaName}</span>
                            <strong>
                                <Temperature
                                    c={area.temperatureC}
                                    f={area.temperatureF}
                                    unit
                                />
                            </strong>
                        </li>
                    ))}
                </ul>
            ) : null}
        </div>
    );
}

/** How many hours the forecast shows. */
const SHOWN_HOURS = 7;

/**
 * Hours rendered hidden after those, for when the cached page is shown
 * after its first hours have passed (`UpcomingHours`). A page showing the
 * weather is kept for 10 minutes at most, from a response as old.
 */
const SPARE_HOURS = 3;

export function HourlyForecast({
    hours,
    timeZone,
    t,
}: {
    hours: WeatherReport["hourly"];
    timeZone: string | null | undefined;
    t: Translator;
}) {
    const rendered = hours.slice(0, SHOWN_HOURS + SPARE_HOURS);
    if (!rendered.length) return null;
    return (
        <UpcomingHours
            times={rendered.map((hour) => hour.time)}
            shown={SHOWN_HOURS}
            className="mtn-weather__hours"
            label={t("weather.nextHours")}
        >
            {rendered.map((hour, index) => (
                <li
                    key={hour.time}
                    data-time={hour.time}
                    hidden={index >= SHOWN_HOURS}
                >
                    <span className="mtn-weather__time">
                        {formatHour(hour.time, timeZone, t.locale)}
                    </span>
                    <WeatherIcon condition={hour.condition} />
                    <strong>
                        <Temperature
                            c={hour.temperatureC}
                            f={hour.temperatureF}
                        />
                    </strong>
                    {hour.precipitationChance ? (
                        <span
                            className="mtn-weather__chip"
                            title={t("weather.precipitationChance")}
                        >
                            {Math.round(hour.precipitationChance)}%
                        </span>
                    ) : null}
                </li>
            ))}
        </UpcomingHours>
    );
}

/** The forecast's temperature colors run from cold at -10°F to warm at 60°F. */
const HEAT_SCALE_F = [-10, 60] as const;

function heat(fahrenheit: number): number {
    const [cold, warm] = HEAT_SCALE_F;
    return Math.min(1, Math.max(0, (fahrenheit - cold) / (warm - cold)));
}

function DailyForecastList({
    days,
    timeZone,
    t,
}: {
    days: DailyForecast[];
    timeZone: string | null | undefined;
    t: Translator;
}) {
    if (!days.length) return null;
    // Bars share one scale: the week's lowest low to its highest high.
    // Celsius and Fahrenheit place them the same.
    const lowest = Math.min(...days.map((day) => day.lowC));
    const highest = Math.max(...days.map((day) => day.highC));
    const range = highest - lowest || 1;
    return (
        <div className="mtn-weather__panel mtn-weather__forecast">
            <ol
                className="mtn-weather__days"
                aria-label={t("weather.forecast")}
            >
                {days.map((day) => (
                    <li key={day.date}>
                        <span className="mtn-weather__day">
                            {formatForecastDay(day.date, timeZone, t)}
                        </span>
                        <WeatherIcon condition={day.condition} />
                        <span className="mtn-weather__snowfall">
                            {day.snowfallCm ? (
                                <span
                                    className="mtn-weather__chip"
                                    title={t("weather.expectedSnowfall")}
                                >
                                    <InUnits
                                        metric={
                                            depthText(
                                                day.snowfallCm,
                                                "metric",
                                                t.locale
                                            ) ?? ""
                                        }
                                        imperial={depthText(
                                            day.snowfallIn,
                                            "imperial",
                                            t.locale
                                        )}
                                    />
                                </span>
                            ) : null}
                        </span>
                        <span className="mtn-weather__low">
                            <span className="mtn-visually-hidden">
                                {t("weather.low")}{" "}
                            </span>
                            <Temperature c={day.lowC} f={day.lowF} />
                        </span>
                        <span
                            className="mtn-weather__bar"
                            aria-hidden="true"
                            style={
                                {
                                    "--mtn-bar-from":
                                        (day.lowC - lowest) / range,
                                    "--mtn-bar-to":
                                        (day.highC - lowest) / range,
                                    "--mtn-heat-from": heat(day.lowF),
                                    "--mtn-heat-to": heat(day.highF),
                                } as CSSProperties
                            }
                        />
                        <strong className="mtn-weather__high">
                            <span className="mtn-visually-hidden">
                                {t("weather.high")}{" "}
                            </span>
                            <Temperature c={day.highC} f={day.highF} />
                        </strong>
                    </li>
                ))}
            </ol>
        </div>
    );
}

// Lifts, runs, trails and parks

/**
 * What a status is said with, for each kind of thing: in some languages
 * "open" agrees with the noun (une piste ouverte, un télésiège ouvert).
 */
const STATUS_KEYS = {
    lift: {
        open: "lift.status.open",
        closed: "lift.status.closed",
        on_hold: "lift.status.onHold",
    },
    run: {
        open: "run.status.open",
        closed: "run.status.closed",
        on_hold: "run.status.onHold",
    },
    trail: {
        open: "summerTrail.status.open",
        closed: "summerTrail.status.closed",
        on_hold: "summerTrail.status.onHold",
    },
    park: {
        open: "terrainPark.status.open",
        closed: "terrainPark.status.closed",
        on_hold: "terrainPark.status.onHold",
    },
    feature: {
        open: "terrainParkFeature.status.open",
        closed: "terrainParkFeature.status.closed",
    },
    amenity: {
        open: "amenity.status.open",
        closed: "amenity.status.closed",
        on_hold: "amenity.status.onHold",
    },
} as const satisfies Record<string, Record<string, MessageKey>>;

/** What a status is called; nothing for "unknown" or one MtnCMS doesn't know. */
export function statusLabel(
    status: string | null | undefined,
    of: keyof typeof STATUS_KEYS,
    t: Translator
): string | undefined {
    const key = status
        ? (STATUS_KEYS[of] as Record<string, MessageKey>)[status]
        : undefined;
    return key ? t(key) : undefined;
}

/** A status as shown; nothing for "unknown" or one MtnCMS doesn't know. */
export function Status({
    status,
    of,
    t,
}: {
    status: string | null | undefined;
    of: keyof typeof STATUS_KEYS;
    t: Translator;
}) {
    const label = statusLabel(status, of, t);
    return label ? (
        <span className="mtn-status" data-status={status}>
            {label}
        </span>
    ) : null;
}

/**
 * Items grouped by area, with the areas' names when there's more than one
 * (and the group has one).
 */
function Areas<T extends { id: string }>({
    groups,
    children,
}: {
    groups: AreaGroup<T>[];
    children: (item: T) => ReactNode;
}) {
    const named = groups.length > 1;
    return (
        <>
            {groups.map((group) => (
                <div key={group.areaId ?? ""} className="mtn-report__area">
                    {named && group.areaName ? <h3>{group.areaName}</h3> : null}
                    <ul className="mtn-report__list">
                        {group.items.map((item) => children(item))}
                    </ul>
                </div>
            ))}
        </>
    );
}

/**
 * A line under a row's name: a lift's hours, or the resort's comments,
 * which a speech bubble sets apart from the data around them.
 */
function Note({
    kind,
    children,
}: {
    kind: "hours" | "comment";
    children: string;
}) {
    return (
        <span className="mtn-report__note" data-note={kind}>
            {kind === "comment" ? <Icon name="messageSquareText" /> : null}
            <span>{children}</span>
        </span>
    );
}

/** A lift's, run's or trail's name, with any note under it. */
function Name({
    name,
    note,
    kind = "comment",
}: {
    name: string;
    note?: string | null;
    kind?: "hours" | "comment";
}) {
    return (
        <div className="mtn-report__text">
            <span className="mtn-report__name">{name}</span>
            {note ? <Note kind={kind}>{note}</Note> : null}
        </div>
    );
}

function LiftsSection({ data, options, id }: SectionProps) {
    const { lifts } = data;
    if (lifts === undefined || lifts?.value.length === 0) return null;
    return (
        <ReportSection
            id={id}
            name="lifts"
            heading={data.t("lifts.heading")}
            headingHref={linkHref(options.liftsLink, data)}
            updated={
                options.timestamps ? data.conditions.updatedAt?.lifts : null
            }
            timeZone={data.timeZone}
            t={data.t}
        >
            {lifts ? (
                <Areas
                    groups={groupByArea(
                        lifts.value,
                        data.t("area.otherLifts"),
                        data.t
                    )}
                >
                    {(lift) => (
                        <li key={lift.id} data-status={lift.status}>
                            <span className="mtn-report__marker">
                                <LiftIcon lift={lift} t={data.t} />
                            </span>
                            <Name
                                name={lift.name}
                                kind="hours"
                                note={
                                    lift.hours
                                        ? formatHours(lift.hours, data.t.locale)
                                        : undefined
                                }
                            />
                            <span className="mtn-report__badges">
                                {lift.status === "open" && lift.waitMinutes ? (
                                    <span
                                        className="mtn-report__wait"
                                        title={data.t("lift.wait")}
                                    >
                                        <Icon name="timer" />
                                        <span className="mtn-visually-hidden">
                                            {data.t("lift.waitLabel")}{" "}
                                        </span>
                                        {data.t("lift.waitMinutes", {
                                            minutes: lift.waitMinutes,
                                        })}
                                    </span>
                                ) : null}
                                <Status
                                    status={lift.status}
                                    of="lift"
                                    t={data.t}
                                />
                            </span>
                        </li>
                    )}
                </Areas>
            ) : (
                <Unavailable message="unavailable.lifts" t={data.t} />
            )}
        </ReportSection>
    );
}

function RunsSection({ data, options, id }: SectionProps) {
    const { runs } = data;
    if (runs === undefined || runs?.value.length === 0) return null;
    const groomed = runs?.value.filter((run) => run.groomedToday).length ?? 0;
    const list = runs ? (
        <Areas
            groups={groupByArea(runs.value, data.t("area.otherRuns"), data.t)}
        >
            {(run) => (
                <li
                    key={run.id}
                    data-status={run.status}
                    data-groomed={run.groomedToday ? "true" : "false"}
                >
                    <span className="mtn-report__marker">
                        <TrailSign
                            difficulty={run.difficulty}
                            region={data.resort?.region}
                            number={run.number}
                            t={data.t}
                        />
                    </span>
                    <Name name={run.name} note={run.conditionNotes} />
                    <span className="mtn-report__badges">
                        {run.groomedToday ? (
                            <span className="mtn-report__groomed">
                                <Icon name="groomer" />
                                {data.t("runs.groomedBadge")}
                            </span>
                        ) : null}
                        <Status status={run.status} of="run" t={data.t} />
                    </span>
                </li>
            )}
        </Areas>
    ) : (
        <Unavailable message="unavailable.runs" t={data.t} />
    );
    return (
        <ReportSection
            id={id}
            name="runs"
            heading={data.t("runs.heading")}
            headingHref={linkHref(options.runsLink, data)}
            updated={
                options.timestamps ? data.conditions.updatedAt?.runs : null
            }
            timeZone={data.timeZone}
            t={data.t}
            head={
                runs
                    ? (heading) => (
                          <GroomedFilter
                              groomed={groomed}
                              heading={heading}
                              messages={data.t.pick(
                                  "runs.filterLabel",
                                  "runs.filterAll",
                                  "runs.filterGroomed",
                                  "runs.noneGroomed"
                              )}
                              locale={data.t.locale}
                          >
                              {list}
                          </GroomedFilter>
                      )
                    : undefined
            }
        >
            {runs ? null : list}
        </ReportSection>
    );
}

export const TRAIL_USES = {
    hiking: "summerTrail.use.hiking",
    mountain_biking: "summerTrail.use.mountainBiking",
    e_biking: "summerTrail.use.eBiking",
    gravel_biking: "summerTrail.use.gravelBiking",
    trail_running: "summerTrail.use.trailRunning",
    on_leash_dogs: "summerTrail.use.onLeashDogs",
    off_leash_dogs: "summerTrail.use.offLeashDogs",
    horseback_riding: "summerTrail.use.horsebackRiding",
} as const satisfies Record<SummerTrailUse, MessageKey>;

function TrailsSection({ data, options, id }: SectionProps) {
    const { trails } = data;
    if (trails === undefined || trails?.value.length === 0) return null;
    return (
        <ReportSection
            id={id}
            name="trails"
            heading={data.t("summerTrails.heading")}
            headingHref={linkHref(options.trailsLink, data)}
            updated={
                options.timestamps
                    ? data.conditions.updatedAt?.summerTrails
                    : null
            }
            timeZone={data.timeZone}
            t={data.t}
        >
            {trails ? (
                <Areas
                    groups={groupByArea(
                        trails.value,
                        data.t("area.otherTrails"),
                        data.t
                    )}
                >
                    {(trail) => (
                        <li key={trail.id} data-status={trail.status}>
                            <span className="mtn-report__marker">
                                <TrailSign
                                    difficulty={trail.difficulty}
                                    difficultyType={trail.difficultyType}
                                    region={data.resort?.region}
                                    t={data.t}
                                />
                            </span>
                            <Name
                                name={trail.name}
                                note={trail.conditionNotes}
                            />
                            <Status
                                status={trail.status}
                                of="trail"
                                t={data.t}
                            />
                        </li>
                    )}
                </Areas>
            ) : (
                <Unavailable message="unavailable.trails" t={data.t} />
            )}
        </ReportSection>
    );
}

export const FEATURE_SIZES: Record<string, string> = {
    s: "S",
    m: "M",
    l: "L",
    xl: "XL",
};

/** Feature types in the order they're counted; anything else is "other". */
const FEATURE_TYPES = ["jump", "box", "rail"] as const;

/**
 * A park's features in brief: how many of each type, e.g. "3 jumps · 5
 * boxes · 7 rails". Opening it lists them with their statuses.
 */
export function featureSummary(park: TerrainPark, t: Translator): string {
    const { features } = park;
    const counts = FEATURE_TYPES.flatMap((type) => {
        const count = features.filter(
            (feature) => feature.type === type
        ).length;
        return count ? [t.count(`terrainPark.count.${type}`, count)] : [];
    });
    const others = features.filter(
        (feature) =>
            !(FEATURE_TYPES as readonly unknown[]).includes(feature.type)
    ).length;
    if (others) counts.push(t.count("terrainPark.count.other", others));
    return counts.join(" · ");
}

/**
 * A park's feature counts, opening to the features on a card: each one's
 * size, name and a dot for its status.
 */
function ParkFeatures({ park, t }: { park: TerrainPark; t: Translator }) {
    return (
        <details className="mtn-report__park-features">
            <summary className="mtn-report__features">
                {featureSummary(park, t)}
                <Icon name="chevron" />
            </summary>
            <ul>
                {park.features.map((feature) => {
                    const size = feature.size
                        ? FEATURE_SIZES[feature.size]
                        : undefined;
                    const key = (
                        STATUS_KEYS.feature as Record<string, MessageKey>
                    )[feature.status];
                    return (
                        <li
                            key={feature.id}
                            data-status={feature.status}
                            data-feature={feature.type ?? undefined}
                        >
                            {size ? (
                                <span
                                    className="mtn-report__size"
                                    title={t("terrainParkFeature.sizeTitle", {
                                        size,
                                    })}
                                >
                                    {size}
                                </span>
                            ) : (
                                <span />
                            )}
                            <span className="mtn-report__feature-name">
                                {feature.name}
                            </span>
                            {key ? (
                                <span
                                    className="mtn-report__dot"
                                    data-status={feature.status}
                                    title={t(key)}
                                >
                                    <span className="mtn-visually-hidden">
                                        {t(key)}
                                    </span>
                                </span>
                            ) : null}
                        </li>
                    );
                })}
            </ul>
        </details>
    );
}

/** A terrain park sign: an orange oval, as on the mountain. */
function ParkSign() {
    return (
        <svg className="mtn-park-sign" viewBox="0 0 24 24" aria-hidden="true">
            <rect x="1" y="5" width="22" height="14" rx="7" />
        </svg>
    );
}

function ParksSection({ data, options, id }: SectionProps) {
    const { parks } = data;
    if (parks === undefined || parks?.value.length === 0) return null;
    return (
        <ReportSection
            id={id}
            name="terrain-parks"
            heading={data.t("terrainParks.heading")}
            headingHref={linkHref(options.parksLink, data)}
            updated={
                options.timestamps
                    ? data.conditions.updatedAt?.terrainParks
                    : null
            }
            timeZone={data.timeZone}
            t={data.t}
        >
            {parks ? (
                <Areas
                    groups={groupByArea(
                        parks.value,
                        data.t("area.otherParks"),
                        data.t
                    )}
                >
                    {(park) => (
                        <li key={park.id} data-status={park.status}>
                            <span className="mtn-report__marker">
                                <ParkSign />
                            </span>
                            <div className="mtn-report__text">
                                <span className="mtn-report__name">
                                    {park.name}
                                </span>
                                {park.conditionNotes ? (
                                    <Note kind="comment">
                                        {park.conditionNotes}
                                    </Note>
                                ) : null}
                                {park.features.length ? (
                                    <ParkFeatures park={park} t={data.t} />
                                ) : null}
                            </div>
                            <span className="mtn-report__badges">
                                {park.groomedToday ? (
                                    <span className="mtn-report__groomed">
                                        <Icon name="groomer" />
                                        {data.t("runs.groomedBadge")}
                                    </span>
                                ) : null}
                                <Status
                                    status={park.status}
                                    of="park"
                                    t={data.t}
                                />
                            </span>
                        </li>
                    )}
                </Areas>
            ) : (
                <Unavailable message="unavailable.terrainParks" t={data.t} />
            )}
        </ReportSection>
    );
}
