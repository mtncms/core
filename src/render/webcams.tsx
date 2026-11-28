import { isImageUrl, webcamKind } from "../blocks/live.ts";
import { entityCapability } from "../data/entities.ts";
import {
    hasCapability,
    type UnitPreference,
    type Webcam,
} from "../data/types.ts";
import type { RenderContext } from "./context.ts";
import { dayKey, formatCount, formatDay, zone } from "./format.ts";
import { groupByArea } from "./lists.ts";
import type { Translator } from "../i18n/translator.ts";
import { GALLERY_MESSAGES, historyDays } from "./webcamHistory.ts";
import {
    WebcamGallery,
    type GalleryCamera,
    type GalleryGroup,
} from "./WebcamGallery.tsx";

/**
 * The webcams block: a gallery of the source's webcams and any cameras the
 * editor added by image address. Choosing one opens it large, with its
 * earlier images when the source keeps them.
 */
export async function Webcams({
    block,
    context,
}: {
    block: Record<string, unknown>;
    context: RenderContext;
}) {
    const { data, source } = context;
    const sourceWebcams =
        hasCapability(source, "webcams") &&
        hasCapability(source, entityCapability("webcam"));
    const rows = Array.isArray(block.cameras)
        ? (block.cameras as Record<string, unknown>[])
        : [];
    const needsSource =
        sourceWebcams &&
        (block.allWebcams !== false ||
            rows.some((row) => webcamKind(row, block, true) === "source"));

    const [webcams, resort] = await Promise.all([
        needsSource ? data.getWebcams().catch(() => null) : [],
        data.getResort().catch(() => undefined),
    ]);
    const timeZone = zone(resort?.timezone ?? context.settings.timezone);
    const units = resort?.units ?? "metric";
    const groups = webcamGroups(
        pickWebcams(block, webcams ?? [], sourceWebcams),
        {
            units,
            t: context.t,
            daylight:
                block.daylight === true &&
                hasCapability(source, "webcamDaylight"),
        }
    );
    if (!groups.length) {
        return webcams === null ? (
            <section className="mtn-block" data-block="webcam">
                <p className="mtn-muted">{context.t("unavailable.webcams")}</p>
            </section>
        ) : null;
    }

    const today = dayKey(new Date(), timeZone);
    return (
        <section className="mtn-block" data-block="webcam">
            <WebcamGallery
                groups={groups}
                days={historyDays(today).map((date, back) => ({
                    date,
                    label:
                        back === 0
                            ? context.t("webcams.today")
                            : back === 1
                              ? context.t("webcams.yesterday")
                              : formatDay(date, context.locale),
                }))}
                timeZone={timeZone}
                messages={context.t.pick(...GALLERY_MESSAGES)}
                locale={context.locale}
            />
        </section>
    );
}

/**
 * The cameras grouped by area, in the source's area order, like the snow
 * report's lifts and runs. Cameras with no area, such as those added by
 * image address, come last; the areas are named when there's more than one.
 */
export function webcamGroups(
    cameras: PickedWebcam[],
    options: { units: UnitPreference; t: Translator; daylight?: boolean }
): GalleryGroup[] {
    const { t } = options;
    const groups = groupByArea(
        cameras.map((camera) => ({
            ...(camera.kind === "source" ? camera.webcam : {}),
            camera,
        })),
        t("area.otherWebcams"),
        t
    );
    return groups.map((group) => ({
        key: group.areaId ?? "",
        name: groups.length > 1 ? group.areaName : undefined,
        cameras: group.items.map(({ camera }) =>
            galleryCamera(camera, {
                units: options.units,
                locale: t.locale,
                daylight: options.daylight,
            })
        ),
    }));
}

/** A camera to show: one of the source's, or one by image address. */
export type PickedWebcam =
    | { kind: "source"; webcam: Webcam }
    | {
          kind: "url";
          key: string;
          name: string;
          imageUrl: string;
          elevationM?: number;
          elevationFt?: number;
      };

/**
 * The cameras a webcams block shows, in order: every one of the source's
 * then the added ones, or just the chosen ones. Cameras the source no
 * longer has, and incomplete rows, are left out.
 */
export function pickWebcams(
    block: Record<string, unknown>,
    webcams: Webcam[],
    sourceWebcams: boolean
): PickedWebcam[] {
    const rows = Array.isArray(block.cameras)
        ? (block.cameras as Record<string, unknown>[])
        : [];
    const all = sourceWebcams && block.allWebcams !== false;
    const picked: PickedWebcam[] = all
        ? webcams.map((webcam) => ({ kind: "source", webcam }))
        : [];
    const shown = new Set(all ? webcams.map((webcam) => webcam.id) : []);

    rows.forEach((row, index) => {
        if (webcamKind(row, block, sourceWebcams) === "source") {
            const webcam = webcams.find((webcam) => webcam.id === row.webcam);
            if (webcam && !shown.has(webcam.id)) {
                shown.add(webcam.id);
                picked.push({ kind: "source", webcam });
            }
            return;
        }
        const name = typeof row.name === "string" ? row.name.trim() : "";
        if (name && isImageUrl(row.imageUrl)) {
            picked.push({
                kind: "url",
                key: typeof row.id === "string" && row.id ? row.id : `${index}`,
                name,
                imageUrl: row.imageUrl.trim(),
                ...elevation(row.elevation, row.elevationUnit),
            });
        }
    });
    return picked;
}

/**
 * A camera's text, formatted for the gallery. With `daylight`, a camera in
 * the dark has its last daylight image too.
 */
export function galleryCamera(
    camera: PickedWebcam,
    {
        units,
        locale,
        daylight,
    }: { units: UnitPreference; locale: string; daylight?: boolean }
): GalleryCamera {
    if (camera.kind === "url") {
        const height = elevationText(camera, units, locale);
        return {
            key: `url:${camera.key}`,
            name: camera.name,
            imageUrl: camera.imageUrl,
            elevation: height,
        };
    }
    const { webcam } = camera;
    return {
        key: `source:${webcam.id}`,
        name: webcam.name,
        imageUrl: webcam.imageUrl,
        elevation: elevationText(webcam, units, locale),
        updatedAt: webcam.updatedAt ?? undefined,
        historyUrl: webcam.historyUrl || undefined,
        daylight: (daylight && webcam.daylight) || undefined,
    };
}

const FEET_PER_METER = 3.28084;

/** An editor's elevation, in both units. */
function elevation(
    value: unknown,
    unit: unknown
): { elevationM?: number; elevationFt?: number } {
    if (typeof value !== "number" || !Number.isFinite(value)) return {};
    return unit === "ft"
        ? { elevationM: value / FEET_PER_METER, elevationFt: value }
        : { elevationM: value, elevationFt: value * FEET_PER_METER };
}

/** "2,450 m" or "8,038 ft", in the resort's units. */
function elevationText(
    camera: { elevationM?: number | null; elevationFt?: number | null },
    units: UnitPreference,
    locale: string
): string | undefined {
    const value = units === "imperial" ? camera.elevationFt : camera.elevationM;
    if (value == null) return undefined;
    return `${formatCount(value, locale)} ${units === "imperial" ? "ft" : "m"}`;
}
