import {
    conditionsFacets,
    HERO_SNOW_LIMIT,
    type ConditionsMetric,
} from "../blocks/live.ts";
import { hasCapability } from "../data/types.ts";
import { cardToneOf, type Tone } from "../fields/tone.ts";
import {
    conditionsSummary,
    OPEN_METRICS,
    temperatureText,
} from "./conditions.ts";
import { mediaDoc, type MediaDoc, type RenderContext } from "./context.ts";
import { InUnits } from "./InUnits.tsx";
import { Icon, weatherIcon } from "./icons.tsx";
import { linkHref, type LabeledLink } from "./links.ts";
import { MediaImage } from "./MediaImage.tsx";
import type { BlockProps } from "./section.tsx";
import { LinkButton } from "./SiteLink.tsx";
import { UNIT_SWITCHER_MESSAGES, unitSwitching } from "./units.ts";
import { UnitSwitcher } from "./UnitSwitcher.tsx";

export function Hero({ block, context }: BlockProps) {
    const image = mediaDoc(block.image as MediaDoc | undefined);
    const card =
        block.showConditions && hasCapability(context.source, "conditions");
    const heading = block.heading ? String(block.heading) : "";
    const subheading = block.subheading ? String(block.subheading) : "";
    const button = block.button as LabeledLink | undefined;
    const classes = ["mtn-block", "mtn-hero"];
    if (image) classes.push("mtn-hero--image");
    if (card) classes.push("mtn-hero--card");
    // Without words on it, the photo is shown as is, without the overlay
    // that keeps them readable.
    if (!heading && !subheading) classes.push("mtn-hero--bare");
    return (
        <section className={classes.join(" ")} data-block="hero">
            {image ? (
                <MediaImage
                    className="mtn-hero__image"
                    media={image}
                    layout="full"
                    alt=""
                    priority
                />
            ) : null}
            <div className="mtn-hero__inner">
                <div className="mtn-hero__text">
                    {heading ? <h1>{heading}</h1> : null}
                    {subheading ? <p>{subheading}</p> : null}
                    {button?.label && linkHref(button) ? (
                        <div className="mtn-links">
                            <LinkButton link={button} context={context} />
                        </div>
                    ) : null}
                </div>
                {card ? (
                    <ConditionsCard
                        context={context}
                        tone={cardToneOf(block) ?? "accent"}
                        season={block.season}
                        snowMetrics={block.snowMetrics as ConditionsMetric[]}
                        openMetrics={block.openMetrics as ConditionsMetric[]}
                        link={block.conditionsLink as LabeledLink | undefined}
                        webcamsLink={
                            block.webcamsLink as LabeledLink | undefined
                        }
                    />
                ) : null}
            </div>
        </section>
    );
}

/**
 * Every other page's heading. It shares the hero's look, shorter, and its
 * text runs the full width.
 */
export function PageHeader({
    block,
    title,
}: {
    block: BlockProps["block"];
    title?: string | null;
}) {
    const heading = String(block.heading || title || "");
    if (!heading) return null;
    const image = mediaDoc(block.image as MediaDoc | undefined);
    const classes = ["mtn-block", "mtn-hero", "mtn-hero--header"];
    if (image) classes.push("mtn-hero--image");
    return (
        <section className={classes.join(" ")} data-block="page-header">
            {image ? (
                <MediaImage
                    className="mtn-hero__image"
                    media={image}
                    layout="full"
                    alt=""
                    priority
                />
            ) : null}
            <div className="mtn-hero__inner">
                <div className="mtn-hero__text">
                    <h1>{heading}</h1>
                    {block.subheading ? (
                        <p>{String(block.subheading)}</p>
                    ) : null}
                </div>
            </div>
        </section>
    );
}

/** The hero's card of today's conditions. */
async function ConditionsCard({
    context,
    tone,
    season,
    snowMetrics,
    openMetrics,
    link,
    webcamsLink,
}: {
    context: RenderContext;
    tone: Tone;
    /** "winter" or "summer", or the site's season otherwise. */
    season: unknown;
    /** Each line's metrics, in the editor's order. */
    snowMetrics: ConditionsMetric[] | null | undefined;
    openMetrics: ConditionsMetric[] | null | undefined;
    link: LabeledLink | undefined;
    webcamsLink: LabeledLink | undefined;
}) {
    // The card always shows the temperature.
    const live = await context.data
        .getConditions({
            weather: true,
            facets: conditionsFacets([
                ...(snowMetrics ?? []),
                ...(openMetrics ?? []),
            ]),
        })
        .catch(() => undefined);
    if (!live) return null;
    // The card shows a season's conditions, never the resort's closed
    // between seasons: the site's season (see currentSeason()), unless the
    // editor picked one.
    const conditions = {
        ...live,
        season:
            season === "winter" || season === "summer"
                ? season
                : await context.season(),
    };
    // Both units' values are on the page, and CSS shows the visitor's
    // (see unitsScript()).
    const inUnits = {
        metric: { ...conditions, units: "metric" as const },
        imperial: { ...conditions, units: "imperial" as const },
    };
    const { t } = context;
    const line = (metrics: ConditionsMetric[] | null | undefined) => {
        const shown = metrics ?? [];
        const imperial = conditionsSummary(inUnits.imperial, shown, t).items;
        return conditionsSummary(inUnits.metric, shown, t).items.map(
            (item) => ({
                ...item,
                imperial: imperial.find((other) => other.metric === item.metric)
                    ?.value,
            })
        );
    };
    // The snow on one line, its first item larger, and what's open on the
    // next; a line with nothing to show is left out.
    // At most HERO_SNOW_LIMIT, for a page saved before there was one.
    const snow = line(snowMetrics).slice(0, HERO_SNOW_LIMIT);
    const rows = [snow, line(openMetrics)].filter((items) => items.length);
    const primary = snow[0]?.metric;
    const temperature = temperatureText(inUnits.metric);
    const switching = unitSwitching(context.settings);
    return (
        <aside
            className="mtn-conditions-card"
            data-tone={tone}
            aria-label={t("conditions.todaysConditions")}
            data-mtn-default-units={conditions.units}
        >
            {temperature || switching ? (
                <div className="mtn-conditions-card__top">
                    {temperature ? (
                        <p
                            className="mtn-conditions-card__temperature"
                            data-weather={
                                conditions.weather?.condition ?? undefined
                            }
                        >
                            <Icon
                                name={weatherIcon(
                                    conditions.weather?.condition
                                )}
                            />
                            <InUnits
                                metric={temperature}
                                imperial={temperatureText(inUnits.imperial)}
                            />
                        </p>
                    ) : null}
                    {switching ? (
                        <UnitSwitcher
                            defaultUnits={conditions.units}
                            messages={t.pick(...UNIT_SWITCHER_MESSAGES)}
                            locale={t.locale}
                        />
                    ) : null}
                </div>
            ) : null}
            {rows.map((items) => (
                <dl key={items[0].metric} className="mtn-conditions-card__row">
                    {items.map((item) => (
                        <div
                            key={item.metric}
                            data-metric={item.metric}
                            className={
                                item.metric === primary
                                    ? "mtn-conditions-card__primary"
                                    : undefined
                            }
                        >
                            <dt>{item.label}</dt>
                            <dd>
                                {OPEN_METRICS.has(item.metric) ? (
                                    <OfTotal value={item.value} />
                                ) : (
                                    <InUnits
                                        metric={item.value}
                                        imperial={item.imperial}
                                    />
                                )}
                            </dd>
                        </div>
                    ))}
                </dl>
            ))}
            <div className="mtn-conditions-card__links">
                <LinkButton
                    link={link}
                    className="mtn-button mtn-conditions-card__link"
                    context={context}
                />
                <LinkButton
                    link={webcamsLink}
                    context={context}
                    icon="webcam"
                    className="mtn-button mtn-button--secondary"
                />
            </div>
        </aside>
    );
}

/** A count of the total, e.g. 51/62, the total smaller. */
function OfTotal({ value }: { value: string }) {
    const [open, total] = value.split("/");
    if (total === undefined) return <>{value}</>;
    return (
        <>
            {open}
            <span className="mtn-conditions-card__total">/{total}</span>
        </>
    );
}
