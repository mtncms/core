import type { SerializedEditorState } from "@payloadcms/richtext-lexical/lexical";
import type { ReactNode } from "react";

import {
    hasHighlightData,
    isHighlightKind,
    type HighlightKind,
} from "../data/entities.ts";
import type {
    Lift,
    Region,
    ResortData,
    Run,
    SummerTrail,
    SummerTrailUse,
    TerrainPark,
    TerrainParkFeature,
} from "../data/types.ts";
import { cardToneOf, type Tone } from "../fields/tone.ts";
import type { MessageKey, Translator } from "../i18n/translator.ts";
import { Heading } from "./contentBlocks.tsx";
import type { BlockProps } from "./section.tsx";
import { mediaDoc, type MediaDoc, type RenderContext } from "./context.ts";
import { formatHours } from "./format.ts";
import { Icon, type IconName } from "./icons.tsx";
import { InUnits } from "./InUnits.tsx";
import { cardColumns } from "./lists.ts";
import { LiftIcon } from "./liftIcons.tsx";
import { MediaImage } from "./MediaImage.tsx";
import { PHOTO_ATTRIBUTE, PHOTO_VIEWER_MESSAGES } from "./photos.ts";
import { PhotoViewer } from "./PhotoViewer.tsx";
import { Prose } from "./Prose.tsx";
import { FEATURE_SIZES, Status, TRAIL_USES } from "./snowReport.tsx";
import { TrailSign } from "./trailSigns.tsx";

/** One thing the block can show, with its live data. */
type Entry =
    | { kind: "run"; item: Run }
    | { kind: "lift"; item: Lift }
    | { kind: "terrain_park"; item: TerrainPark }
    | { kind: "summer_trail"; item: SummerTrail };

/** A row from the editor: what it picks, and what it adds to it. */
export interface HighlightRow {
    id: string;
    content?: SerializedEditorState;
    image?: MediaDoc;
    /** The card's color, as a Cards block's card has. */
    tone?: Tone;
}

/**
 * The editor's rows in their order, by ID. The first row for an item counts,
 * and rows not finished yet are left out.
 */
export function highlightRows(block: Record<string, unknown>) {
    const rows = Array.isArray(block.items)
        ? (block.items as Record<string, unknown>[])
        : [];
    const details = new Map<string, HighlightRow>();
    for (const row of rows) {
        const { entity, content, image } = row;
        if (typeof entity !== "string" || !entity || details.has(entity)) {
            continue;
        }
        details.set(entity, {
            id: entity,
            content: (content as SerializedEditorState | null) ?? undefined,
            image: mediaDoc(image as MediaDoc | null | undefined),
            tone: cardToneOf(row),
        });
    }
    return details;
}

/**
 * The item's photo: the editor's, which replaces the source's, or else the
 * source's first. The name is the card's heading, so the source's needs no
 * alt text; an uploaded photo has its own.
 */
export function highlightPhoto(
    item: { imageUrls?: string[] },
    row: Pick<HighlightRow, "image"> | undefined
): MediaDoc | undefined {
    if (row?.image) return row.image;
    const url = item.imageUrls?.[0];
    return url ? { url, alt: "" } : undefined;
}

async function loadEntries(
    kind: HighlightKind,
    data: ResortData
): Promise<Entry[]> {
    switch (kind) {
        case "run":
            return (await data.getRuns()).map((item) => ({ kind, item }));
        case "lift":
            return (await data.getLifts()).map((item) => ({ kind, item }));
        case "terrain_park":
            return (await data.getTerrainParks()).map((item) => ({
                kind,
                item,
            }));
        case "summer_trail":
            return (await data.getSummerTrails()).map((item) => ({
                kind,
                item,
            }));
    }
}

const UNAVAILABLE: Record<HighlightKind, MessageKey> = {
    run: "unavailable.runs",
    lift: "unavailable.lifts",
    terrain_park: "unavailable.terrainParks",
    summer_trail: "unavailable.trails",
};

/**
 * The runs, lifts, terrain parks or summer trails an editor chose, in their
 * order, each on a card laid out as the Cards block's are: one fills the
 * width, its photo beside its name, status, description and details;
 * several share a row, their photos on top, unless they're one to a row
 * (`highlightColumns()`).
 */
export async function Highlights({ block, context }: BlockProps) {
    const { t, source } = context;
    const { kind } = block;
    if (!isHighlightKind(kind) || !hasHighlightData(source, kind)) return null;
    const rows = highlightRows(block);
    if (!rows.size) return null;

    let entries: Entry[];
    let resort: Awaited<ReturnType<ResortData["getResort"]>> | undefined;
    try {
        [entries, resort] = await Promise.all([
            loadEntries(kind, context.data),
            // For trail signs and lifts' lengths; parks have neither.
            kind !== "terrain_park"
                ? context.data.getResort().catch(() => undefined)
                : undefined,
        ]);
    } catch {
        return (
            <section className="mtn-block" data-block="highlights">
                <Heading text={block.heading} />
                <p className="mtn-muted">{t(UNAVAILABLE[kind])}</p>
            </section>
        );
    }

    const shown = inRowOrder(
        entries,
        [...rows.keys()],
        block.showArea !== false
    );
    if (!shown.length) return null;

    const showFeatures = block.showFeatures !== false;
    const columns = highlightColumns(block.cardLayout, shown, showFeatures);
    // Names are the page's sections, under the block's heading if any.
    const level = block.heading ? 3 : 2;

    return (
        <section
            className="mtn-block"
            data-block="highlights"
            data-mtn-default-units={resort?.units}
        >
            <Heading text={block.heading} />
            <PhotoViewer
                messages={t.pick(...PHOTO_VIEWER_MESSAGES)}
                locale={context.locale}
            >
                <div
                    className="mtn-content-cards mtn-highlights"
                    data-columns={columns}
                >
                    {shown.map(({ entry, area }) => (
                        <Card
                            key={entry.item.id}
                            entry={entry}
                            columns={columns}
                            area={area}
                            row={rows.get(entry.item.id)}
                            showFeatures={showFeatures}
                            region={resort?.region}
                            level={level}
                            t={t}
                            context={context}
                        />
                    ))}
                </div>
            </PhotoViewer>
        </section>
    );
}

interface Shown {
    entry: Entry;
    /** The area it's in, shown above its name. */
    area: string | null;
}

/**
 * The cards' columns: a Cards block's grid, or one card to a row. On its
 * own, a park's list of features is too long for a third of the width, so
 * parks showing theirs fill it.
 */
function highlightColumns(
    layout: unknown,
    shown: readonly Shown[],
    showFeatures: boolean
): 1 | 2 | 3 {
    const full =
        layout === "full" ||
        (layout !== "grid" &&
            showFeatures &&
            shown.some(
                ({ entry }) =>
                    entry.kind === "terrain_park" &&
                    entry.item.features.length > 0
            ));
    return full ? 1 : cardColumns(shown.length);
}

/**
 * The editor's order, leaving out what the source no longer has, each with
 * its area unless the editor left areas out.
 */
function inRowOrder(
    entries: Entry[],
    ids: string[],
    showArea: boolean
): Shown[] {
    const byId = new Map(entries.map((entry) => [entry.item.id, entry]));
    return ids.flatMap((id) => {
        const entry = byId.get(id);
        if (!entry) return [];
        return [
            { entry, area: showArea ? (entry.item.areaName ?? null) : null },
        ];
    });
}

/**
 * A row of a card's details: an icon and what it is, then its value when it
 * has one (a run either has snowmaking or not).
 */
interface Fact {
    metric: string;
    icon: IconName;
    label: string;
    value?: ReactNode;
}

/** What differs between one kind of card and another. */
interface CardParts {
    marker?: ReactNode;
    badges: ReactNode;
    notes?: string;
    facts: Fact[];
}

function Groomed({ t }: { t: Translator }) {
    return (
        <span className="mtn-report__groomed">
            <Icon name="groomer" />
            {t("runs.groomedBadge")}
        </span>
    );
}

function cardParts(
    entry: Entry,
    region: Region | null | undefined,
    t: Translator
): CardParts {
    switch (entry.kind) {
        case "run":
            return runParts(entry.item, region, t);
        case "lift":
            return liftParts(entry.item, t);
        case "summer_trail":
            return trailParts(entry.item, region, t);
        case "terrain_park":
            return {
                badges: (
                    <>
                        {entry.item.groomedToday ? <Groomed t={t} /> : null}
                        <Status status={entry.item.status} of="park" t={t} />
                    </>
                ),
                notes: entry.item.conditionNotes,
                facts: [],
            };
    }
}

function runParts(
    run: Run,
    region: Region | null | undefined,
    t: Translator
): CardParts {
    return {
        marker: (
            <TrailSign
                difficulty={run.difficulty}
                region={region}
                number={run.number}
                t={t}
            />
        ),
        badges: (
            <>
                {run.groomedToday ? <Groomed t={t} /> : null}
                <Status status={run.status} of="run" t={t} />
            </>
        ),
        notes: run.conditionNotes,
        facts: [
            ...(run.nightSkiing
                ? [
                      {
                          metric: "night-skiing",
                          icon: "moon" as const,
                          label: t("run.nightSkiing"),
                      },
                  ]
                : []),
            ...(run.snowmaking
                ? [
                      {
                          metric: "snowmaking",
                          icon: "snowflake" as const,
                          label: t("run.snowmaking"),
                      },
                  ]
                : []),
        ],
    };
}

function liftParts(lift: Lift, t: Translator): CardParts {
    return {
        marker: <LiftIcon lift={lift} t={t} />,
        badges: (
            <>
                {lift.status === "open" && lift.waitMinutes ? (
                    <span className="mtn-report__wait" title={t("lift.wait")}>
                        <Icon name="timer" />
                        <span className="mtn-visually-hidden">
                            {t("lift.waitLabel")}{" "}
                        </span>
                        {t("lift.waitMinutes", { minutes: lift.waitMinutes })}
                    </span>
                ) : null}
                <Status status={lift.status} of="lift" t={t} />
            </>
        ),
        facts: [
            ...(lift.hours
                ? [
                      {
                          metric: "hours",
                          icon: "clock" as const,
                          label: t("lift.hours"),
                          value: formatHours(lift.hours, t.locale),
                      },
                  ]
                : []),
            ...distance(
                "length",
                "ruler",
                t("lift.length"),
                lift.lengthM,
                lift.lengthFt,
                t
            ),
            ...distance(
                "vertical",
                "elevation",
                t("lift.vertical"),
                lift.verticalRiseM,
                lift.verticalRiseFt,
                t
            ),
            ...(lift.rideMinutes
                ? [
                      {
                          metric: "travel-time",
                          icon: "clockArrowUp" as const,
                          label: t("lift.travelTime"),
                          value: t("lift.waitMinutes", {
                              minutes: lift.rideMinutes,
                          }),
                      },
                  ]
                : []),
        ],
    };
}

/** A distance in both units, as a fact, when the resort has given it. */
function distance(
    metric: string,
    icon: IconName,
    label: string,
    meters: number | null | undefined,
    feet: number | null | undefined,
    t: Translator
): Fact[] {
    if (!meters || !feet) return [];
    const format = (value: number, unit: "meter" | "foot") =>
        new Intl.NumberFormat(t.locale, {
            style: "unit",
            unit,
            maximumFractionDigits: 0,
        }).format(value);
    return [
        {
            metric,
            icon,
            label,
            value: (
                <InUnits
                    metric={format(meters, "meter")}
                    imperial={format(feet, "foot")}
                />
            ),
        },
    ];
}

const USE_ICONS: Record<SummerTrailUse, IconName> = {
    hiking: "footprints",
    mountain_biking: "bike",
    e_biking: "bike",
    gravel_biking: "bike",
    trail_running: "footprints",
    on_leash_dogs: "pawPrint",
    off_leash_dogs: "pawPrint",
    horseback_riding: "horseHead",
};

function trailParts(
    trail: SummerTrail,
    region: Region | null | undefined,
    t: Translator
): CardParts {
    return {
        marker: (
            <TrailSign
                difficulty={trail.difficulty}
                difficultyType={trail.difficultyType}
                region={region}
                t={t}
            />
        ),
        badges: <Status status={trail.status} of="trail" t={t} />,
        notes: trail.conditionNotes,
        facts: trail.uses.flatMap((use) =>
            Object.hasOwn(TRAIL_USES, use)
                ? [
                      {
                          metric: use,
                          icon: USE_ICONS[use as SummerTrailUse],
                          label: t(TRAIL_USES[use as SummerTrailUse]),
                      },
                  ]
                : []
        ),
    };
}

function Card({
    entry,
    columns,
    area,
    row,
    showFeatures,
    region,
    level,
    t,
    context,
}: {
    entry: Entry;
    columns: number;
    area: string | null;
    row?: HighlightRow;
    showFeatures: boolean;
    region: Region | null | undefined;
    level: 2 | 3;
    t: Translator;
    context: RenderContext;
}) {
    const { item } = entry;
    const Name = `h${level}` as const;
    const Label = `h${level + 1}` as "h3" | "h4";
    const photo = highlightPhoto(item, row);
    const { marker, badges, notes, facts } = cardParts(entry, region, t);
    const park = entry.kind === "terrain_park" ? entry.item : undefined;
    const features = park && showFeatures ? park.features : [];
    const tone = row?.tone;
    // On a color, what's drawn in the status colors and trail signs' own
    // (the sign, and the note, details and features, each on a card of
    // its own) is on the page's colors.
    const plain = tone ? ("surface" as const) : undefined;
    return (
        <article
            className="mtn-content-card mtn-highlight"
            data-kind={entry.kind}
            data-status={item.status}
            data-tone={tone}
        >
            {photo ? (
                <div className="mtn-content-card__media mtn-highlight__media">
                    <MediaImage
                        media={photo}
                        layout={columns < 3 ? "halfCard" : "card"}
                    />
                </div>
            ) : null}
            <div className="mtn-content-card__body mtn-highlight__body">
                <div className="mtn-highlight__head">
                    <div className="mtn-highlight__title">
                        {marker ? (
                            <span
                                className="mtn-report__marker mtn-highlight__marker"
                                data-tone={plain}
                            >
                                {marker}
                            </span>
                        ) : null}
                        <div>
                            {area ? (
                                <p className="mtn-highlight__area">{area}</p>
                            ) : null}
                            <Name className="mtn-highlight__name">
                                {item.name}
                            </Name>
                        </div>
                    </div>
                    <span className="mtn-report__badges">{badges}</span>
                </div>
                {row?.content ? (
                    <div className="mtn-highlight__description">
                        <Prose data={row.content} context={context} />
                    </div>
                ) : null}
                {notes ? (
                    <div
                        className="mtn-highlight__notes"
                        data-metric="conditions"
                        data-tone={plain}
                    >
                        <Icon name="messageSquareText" />
                        <p>{notes}</p>
                    </div>
                ) : null}
                {facts.length ? (
                    <ul className="mtn-highlight__facts" data-tone={plain}>
                        {facts.map((fact) => (
                            <li key={fact.metric} data-metric={fact.metric}>
                                <Icon name={fact.icon} />
                                <span>{fact.label}</span>
                                {fact.value ? (
                                    <span className="mtn-highlight__fact-value">
                                        {fact.value}
                                    </span>
                                ) : null}
                            </li>
                        ))}
                    </ul>
                ) : null}
                {park && features.length ? (
                    <>
                        <Label className="mtn-highlight__label">
                            {t("terrainPark.features")}
                        </Label>
                        <ul
                            className="mtn-highlight__features"
                            data-tone={plain}
                            // A column for photos, when any feature has one
                            data-photos={
                                features.some(
                                    (feature) => feature.imageUrls?.length
                                ) || undefined
                            }
                        >
                            {features.map((feature) => (
                                <Feature
                                    key={feature.id}
                                    feature={feature}
                                    park={park}
                                    t={t}
                                />
                            ))}
                        </ul>
                    </>
                ) : null}
            </div>
        </article>
    );
}

/** A park's feature: its photo, name, status and size, in that order. */
function Feature({
    feature,
    park,
    t,
}: {
    feature: TerrainParkFeature;
    park: TerrainPark;
    t: Translator;
}) {
    const size = feature.size ? FEATURE_SIZES[feature.size] : undefined;
    const photo = feature.imageUrls?.[0];
    return (
        <li
            data-status={feature.status}
            data-feature={feature.type ?? undefined}
        >
            {photo ? (
                // Opens large in `PhotoViewer`, with the park's other
                // features' photos to step through.
                <a
                    className="mtn-highlight__thumb"
                    href={photo}
                    {...{ [PHOTO_ATTRIBUTE]: park.id }}
                    data-caption={feature.name}
                    aria-label={t("photos.larger", { name: feature.name })}
                    aria-haspopup="dialog"
                >
                    {/* eslint-disable-next-line @next/next/no-img-element -- the source's image, sized by CSS. */}
                    <img src={photo} alt="" loading="lazy" decoding="async" />
                </a>
            ) : null}
            <span className="mtn-report__name">{feature.name}</span>
            <Status status={feature.status} of="feature" t={t} />
            {size ? (
                <span
                    className="mtn-report__size"
                    title={t("terrainParkFeature.sizeTitle", { size })}
                >
                    {size}
                </span>
            ) : null}
        </li>
    );
}
