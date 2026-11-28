"use client";

import {
    useCallback,
    useEffect,
    useEffectEvent,
    useMemo,
    useState,
} from "react";

import type { WebcamFrame } from "../data/types.ts";
import {
    createTranslator,
    type Messages,
    type Translator,
} from "../i18n/translator.ts";
import { dayKey, formatDate, formatTime, minuteOfDay } from "./format.ts";
import { Icon } from "./icons.tsx";
import {
    dailyFrames,
    daylightFrame,
    framesOn,
    parseWebcamHistory,
    type GALLERY_MESSAGES,
} from "./webcamHistory.ts";
import { Glyph, ViewerDialog } from "./ViewerDialog.tsx";

type GalleryTranslator = Translator<(typeof GALLERY_MESSAGES)[number]>;

/** A camera in the gallery, with its text already formatted. */
export interface GalleryCamera {
    /** Unique in the gallery. */
    key: string;
    name: string;
    imageUrl: string;
    /** "2,450 m", in the resort's units. */
    elevation?: string;
    /** When the newest image was taken, ISO 8601. */
    updatedAt?: string;
    /**
     * Where the browser loads its earlier images from the source (see
     * `Webcam.historyUrl`); none when visitors can't look through them.
     */
    historyUrl?: string;
    /**
     * The last image taken in daylight, while it's dark at the resort and
     * the block shows it (see `Webcam.daylight`).
     */
    daylight?: { imageUrl: string; thumbhash?: string | null };
}

/**
 * Which image the cameras with a daylight one show: it, or their newest.
 * The visitor chooses, for every camera at once.
 */
export type ImageMode = "daylight" | "live";

/** A day visitors can look through, newest first. */
export interface HistoryDay {
    /** "YYYY-MM-DD" at the resort. */
    date: string;
    /** "Today", "Yesterday", "Mon, Jan 5" */
    label: string;
}

/** The cameras in one area, or all of them when there are no areas. */
export interface GalleryGroup {
    key: string;
    /** The area's name; none when it's the only group. */
    name?: string;
    cameras: GalleryCamera[];
}

/**
 * Instead of a day: one image a day, from as far back as the source keeps
 * them.
 */
export const PAST_MONTHS = "past-months";

/** How long each image shows when playing a day back, in milliseconds. */
const PLAY_INTERVAL = 220;

/**
 * The webcams block's gallery. Choosing a camera opens it large, in a
 * dialog; without JavaScript, each links to its image.
 */
export function WebcamGallery({
    groups,
    days,
    timeZone,
    messages,
    locale,
}: {
    groups: GalleryGroup[];
    days: HistoryDay[];
    timeZone: string;
    messages: Messages<(typeof GALLERY_MESSAGES)[number]>;
    /** The page's language, for dates and times. */
    locale: string;
}) {
    const t = createTranslator(locale, messages);
    const [open, setOpen] = useState<number | null>(null);
    const [mode, setMode] = useState<ImageMode>("daylight");
    // Images that didn't load, by address.
    const [failed, setFailed] = useState<ReadonlySet<string>>(new Set());
    // The viewer steps through every camera, area after area.
    const cameras = groups.flatMap((group) => group.cameras);
    const camera = open === null ? undefined : cameras[open];
    const dark = cameras.some((camera) => camera.daylight);
    /** Its daylight image, unless the visitor chose live or it failed. */
    const daylightOf = (camera: GalleryCamera) =>
        mode === "daylight" &&
        camera.daylight &&
        !failed.has(camera.daylight.imageUrl)
            ? camera.daylight.imageUrl
            : undefined;

    return (
        <div className="mtn-webcams">
            {groups.map((group, groupIndex) => {
                const first = cameras.indexOf(group.cameras[0]!);
                // At night, the switch shares the first area's heading row,
                // at its end.
                const withSwitch = dark && groupIndex === 0;
                return (
                    <section
                        key={group.key}
                        className="mtn-webcams__area"
                        aria-label={group.name}
                    >
                        {group.name || withSwitch ? (
                            <div className="mtn-webcams__head">
                                {group.name ? <h2>{group.name}</h2> : null}
                                {withSwitch ? (
                                    <ImageSwitch
                                        className="mtn-webcams__switch"
                                        pressed={mode}
                                        onChoose={setMode}
                                        t={t}
                                    />
                                ) : null}
                            </div>
                        ) : null}
                        <ul
                            className="mtn-webcams__grid"
                            // Layouts for one, two or four cameras; areas
                            // keep the same columns as each other.
                            data-count={
                                groups.length === 1
                                    ? group.cameras.length
                                    : undefined
                            }
                        >
                            {group.cameras.map((camera, index) => {
                                const daylight = daylightOf(camera);
                                const src = daylight ?? camera.imageUrl;
                                return (
                                    <li
                                        key={camera.key}
                                        className="mtn-webcams__camera"
                                    >
                                        <div className="mtn-webcams__caption">
                                            <div className="mtn-webcams__heading">
                                                <h3 className="mtn-webcams__name">
                                                    {camera.name}
                                                </h3>
                                                {camera.elevation ? (
                                                    <Elevation
                                                        value={camera.elevation}
                                                        t={t}
                                                    />
                                                ) : null}
                                            </div>
                                        </div>
                                        <a
                                            className="mtn-webcams__open"
                                            aria-label={t("webcams.larger", {
                                                name: camera.name,
                                            })}
                                            href={src}
                                            aria-haspopup="dialog"
                                            onClick={(event) => {
                                                if (
                                                    event.metaKey ||
                                                    event.ctrlKey ||
                                                    event.shiftKey
                                                ) {
                                                    return;
                                                }
                                                event.preventDefault();
                                                setOpen(first + index);
                                            }}
                                        >
                                            <span className="mtn-webcams__image">
                                                {failed.has(src) ? (
                                                    <span className="mtn-webcams__offline">
                                                        {t(
                                                            "webcams.imageUnavailable"
                                                        )}
                                                    </span>
                                                ) : (
                                                    // eslint-disable-next-line @next/next/no-img-element -- the data source, or the camera itself, serves these images.
                                                    <img
                                                        src={src}
                                                        alt=""
                                                        loading={
                                                            first + index < 2
                                                                ? "eager"
                                                                : "lazy"
                                                        }
                                                        onError={() =>
                                                            setFailed(
                                                                (images) =>
                                                                    new Set(
                                                                        images
                                                                    ).add(src)
                                                            )
                                                        }
                                                    />
                                                )}
                                            </span>
                                        </a>
                                    </li>
                                );
                            })}
                        </ul>
                    </section>
                );
            })}
            <ViewerDialog
                index={camera ? open : null}
                count={cameras.length}
                onIndex={setOpen}
                title={camera?.name}
                heading={
                    camera ? (
                        <div className="mtn-webcams__heading">
                            <h2>{camera.name}</h2>
                            {camera.elevation ? (
                                <Elevation value={camera.elevation} t={t} />
                            ) : null}
                        </div>
                    ) : null
                }
                labels={{
                    group: t("webcams.cameras"),
                    previous: t("webcams.previous"),
                    next: t("webcams.next"),
                    close: t("webcams.close"),
                    position: t("webcams.position", {
                        number: (open ?? 0) + 1,
                        total: cameras.length,
                    }),
                }}
                className="mtn-webcam-viewer"
            >
                {camera ? (
                    <Viewer
                        key={camera.key}
                        camera={camera}
                        mode={mode}
                        onMode={setMode}
                        days={days}
                        timeZone={timeZone}
                        t={t}
                    />
                ) : null}
            </ViewerDialog>
        </div>
    );
}

/** Last daylight or live, for the cameras with a daylight image. */
function ImageSwitch({
    className,
    pressed,
    onChoose,
    t,
}: {
    className: string;
    /** None while the visitor looks through the history. */
    pressed: ImageMode | undefined;
    onChoose: (mode: ImageMode) => void;
    t: GalleryTranslator;
}) {
    return (
        <div
            className={className}
            role="group"
            aria-label={t("webcams.imageChoice")}
        >
            {(["daylight", "live"] as const).map((mode) => (
                <button
                    key={mode}
                    type="button"
                    aria-pressed={pressed === mode}
                    onClick={() => onChoose(mode)}
                >
                    {t(
                        mode === "daylight"
                            ? "webcams.daylight"
                            : "webcams.latest"
                    )}
                </button>
            ))}
        </div>
    );
}

/** A camera's elevation, on a badge. */
function Elevation({ value, t }: { value: string; t: GalleryTranslator }) {
    return (
        <span className="mtn-webcams__elevation">
            <Icon name="elevation" />
            <span className="mtn-visually-hidden">
                {t("webcams.elevation")}{" "}
            </span>
            {value}
        </span>
    );
}

/** A point on the history timeline: an earlier image, or the newest. */
interface Stop {
    imageUrl: string;
    /** ISO 8601; unknown for the newest image of a camera without times. */
    capturedAt?: string;
}

/**
 * One camera, large. With history, a day's images can be scrubbed through
 * or played; today's end with the newest image.
 *
 * A camera in the dark opens on its last daylight image, unless the visitor
 * chose live. That image is a frame in the history too, so the timeline
 * opens on it, on its day: playing on from it runs through the night to the
 * newest. Choosing last daylight or live returns to either; while the
 * visitor looks through the history, neither is chosen.
 */
function Viewer({
    camera,
    mode,
    onMode,
    days,
    timeZone,
    t,
}: {
    camera: GalleryCamera;
    mode: ImageMode;
    onMode: (mode: ImageMode) => void;
    days: HistoryDay[];
    timeZone: string;
    t: GalleryTranslator;
}) {
    const { locale } = t;
    const today = days[0]?.date;
    const [day, setDay] = useState(today);
    const [frames, setFrames] = useState<WebcamFrame[] | null>(null);
    const [status, setStatus] = useState<"loading" | "ready" | "error">(
        camera.historyUrl ? "loading" : "ready"
    );
    const [index, setIndex] = useState(0);
    const [playing, setPlaying] = useState(false);
    // The newest image until the visitor plays, scrubs or chooses a day;
    // the history loads meanwhile, so the timeline is ready when they do.
    const [browsing, setBrowsing] = useState(false);
    const past = day === PAST_MONTHS;
    const { daylight } = camera;
    const showDaylight = mode === "daylight" && Boolean(daylight);

    /** A day's images, or one a day for past months. */
    const stopsFor = useCallback(
        (all: WebcamFrame[], chosen: string): Stop[] =>
            chosen === PAST_MONTHS
                ? dailyFrames(all, timeZone)
                : historyStops(
                      framesOn(all, chosen, timeZone),
                      camera,
                      chosen === today
                  ),
        [timeZone, camera, today]
    );
    /** Today and past months start at the newest; other days at midday. */
    const startOf = (next: Stop[], chosen: string) =>
        chosen === today || chosen === PAST_MONTHS
            ? next.length - 1
            : nearestTo(next, "12:00", timeZone);

    /** The last daylight image's day and place on it, when it's in `all`. */
    const daylightStop = (all: WebcamFrame[]) => {
        const frame = daylight && daylightFrame(all, daylight);
        if (!frame) return undefined;
        const on = dayKey(frame.capturedAt, timeZone);
        if (!days.some((option) => option.date === on)) return undefined;
        const index = stopsFor(all, on).findIndex(
            (stop) => stop.imageUrl === frame.imageUrl
        );
        return index < 0 ? undefined : { day: on, index };
    };

    // With the day chosen now, which may have changed while it loaded.
    const onHistory = useEffectEvent((all: WebcamFrame[]) => {
        setFrames(all);
        const atDaylight =
            !browsing && showDaylight ? daylightStop(all) : undefined;
        if (atDaylight) {
            setDay(atDaylight.day);
            setIndex(atDaylight.index);
        } else if (day) {
            setIndex(startOf(stopsFor(all, day), day));
        }
        setStatus("ready");
    });

    // The camera's history, once, straight from the source: each day, and
    // past months, are slices of it, so choosing one needs no loading.
    const { historyUrl } = camera;
    useEffect(() => {
        if (!historyUrl) return;
        const controller = new AbortController();
        fetch(historyUrl, { signal: controller.signal })
            .then((response) => {
                if (!response.ok) throw new Error(String(response.status));
                return response.json() as Promise<unknown>;
            })
            .then((body) => onHistory(parseWebcamHistory(body)))
            .catch((error: unknown) => {
                if (controller.signal.aborted) return;
                console.error("MtnCMS: couldn't load webcam history", error);
                setStatus("error");
            });
        return () => controller.abort();
        // Once per camera (the viewer starts over for another), not again
        // for each day.
    }, [historyUrl]);

    const stops = useMemo(
        () => (frames && day ? stopsFor(frames, day) : null),
        [frames, day, stopsFor]
    );

    const chooseDay = (chosen: string) => {
        setDay(chosen);
        setPlaying(false);
        setBrowsing(true);
        if (frames) setIndex(startOf(stopsFor(frames, chosen), chosen));
    };

    /** Back to the last daylight image or the newest, on the timeline too. */
    const chooseMode = (chosen: ImageMode) => {
        onMode(chosen);
        setPlaying(false);
        setBrowsing(false);
        if (!frames) return;
        const atDaylight =
            chosen === "daylight" ? daylightStop(frames) : undefined;
        if (atDaylight) {
            setDay(atDaylight.day);
            setIndex(atDaylight.index);
        } else if (chosen === "live" && today) {
            setDay(today);
            setIndex(startOf(stopsFor(frames, today), today));
        }
    };

    // The last daylight image's frame, for its time.
    const daylightAt = useMemo(
        () =>
            frames && daylight ? daylightFrame(frames, daylight) : undefined,
        [frames, daylight]
    );

    // None until the visitor browses: the newest image, or the last daylight
    // one, shows on its own.
    const stop = browsing ? stops?.[index] : undefined;
    const resting =
        showDaylight && daylight ? daylight.imageUrl : camera.imageUrl;
    const wanted = !browsing
        ? resting
        : (stop?.imageUrl ??
          (status === "ready" && day !== today ? undefined : camera.imageUrl));
    const shown = useDecoded(wanted);

    // Playing: the next image once it's ready, at most every interval.
    useEffect(() => {
        if (!playing || !stops) return;
        const next = stops[index + 1];
        if (!next) {
            setPlaying(false);
            return;
        }
        let cancelled = false;
        const started = Date.now();
        const advance = () => {
            const wait = Math.max(0, PLAY_INTERVAL - (Date.now() - started));
            setTimeout(() => {
                if (!cancelled) setIndex((current) => current + 1);
            }, wait);
        };
        decode(next.imageUrl).then(advance, advance);
        return () => {
            cancelled = true;
        };
    }, [playing, stops, index]);

    // Paused: the images either side, so stepping through is quick.
    useEffect(() => {
        if (playing || !stops) return;
        for (const near of [index + 1, index - 1, index + 2]) {
            const image = stops[near]?.imageUrl;
            if (image) new Image().src = image;
        }
    }, [playing, stops, index]);

    const labelOf = (date: string | undefined) =>
        days.find((option) => option.date === date)?.label;
    /** "Yesterday 4:58 PM" */
    const timeOn = (capturedAt: string, date: string | undefined) =>
        `${labelOf(date) ?? formatDate(capturedAt, timeZone, locale)} ${formatTime(capturedAt, timeZone, locale)}`;
    // Today's last image is the newest: "Latest", not its time.
    const live =
        day === today && Boolean(stops?.length) && index === stops!.length - 1;
    // Before browsing, the newest image: "Latest" from the start, not once the
    // history has loaded, for a camera with a timeline.
    const latest = !browsing && Boolean(camera.historyUrl);
    // Only a chosen earlier image's, or "Latest" for the newest with a
    // timeline; none for the newest on its own.
    const time = !browsing
        ? showDaylight
            ? daylightAt
                ? t("webcams.lastDaylightAt", {
                      time: timeOn(
                          daylightAt.capturedAt,
                          dayKey(daylightAt.capturedAt, timeZone)
                      ),
                  })
                : t("webcams.lastDaylight")
            : latest
              ? t("webcams.latest")
              : undefined
        : !stop?.capturedAt
          ? undefined
          : past
            ? formatDate(stop.capturedAt, timeZone, locale)
            : live
              ? t("webcams.latest")
              : timeOn(stop.capturedAt, day);
    // On the pill: with the switch in its place, it says which image
    // shows, so just the last daylight image's time, and none for live.
    const pill =
        !browsing && daylight
            ? showDaylight && daylightAt
                ? timeOn(
                      daylightAt.capturedAt,
                      dayKey(daylightAt.capturedAt, timeZone)
                  )
                : undefined
            : time;
    const empty =
        status === "ready" && Boolean(camera.historyUrl) && !stops?.length;

    return (
        <>
            <div
                className="mtn-webcam-viewer__stage"
                aria-busy={shown.src !== wanted || status === "loading"}
            >
                {shown.src && !shown.failed ? (
                    // eslint-disable-next-line @next/next/no-img-element -- the data source, or the camera itself, serves these images.
                    <img
                        src={shown.src}
                        alt={time ? `${camera.name}, ${time}` : camera.name}
                    />
                ) : (
                    <p className="mtn-webcam-viewer__message">
                        {t(
                            shown.failed
                                ? "webcams.unavailable"
                                : empty
                                  ? past
                                      ? "webcams.noEarlier"
                                      : "webcams.noneThisDay"
                                  : "webcams.loading"
                        )}
                    </p>
                )}
                {daylight ? (
                    // The switch where the time would be, then the time
                    <div className="mtn-webcam-viewer__corner">
                        <ImageSwitch
                            className="mtn-webcams__switch mtn-webcam-viewer__switch"
                            pressed={browsing ? undefined : mode}
                            onChoose={chooseMode}
                            t={t}
                        />
                        {pill && shown.src ? (
                            <span className="mtn-webcam-viewer__time">
                                {pill}
                            </span>
                        ) : null}
                    </div>
                ) : pill && shown.src ? (
                    <span className="mtn-webcam-viewer__time">{pill}</span>
                ) : null}
            </div>

            {camera.historyUrl ? (
                <div className="mtn-webcam-viewer__history">
                    <div
                        className="mtn-webcam-viewer__days"
                        role="group"
                        aria-label={t("webcams.day")}
                    >
                        {days.map((option) => (
                            <button
                                key={option.date}
                                type="button"
                                aria-pressed={option.date === day}
                                onClick={() => chooseDay(option.date)}
                            >
                                {option.label}
                            </button>
                        ))}
                        <button
                            type="button"
                            aria-pressed={past}
                            onClick={() => chooseDay(PAST_MONTHS)}
                        >
                            {t("webcams.pastMonths")}
                        </button>
                    </div>
                    {status === "error" ? (
                        <p className="mtn-webcam-viewer__note">
                            {t("webcams.historyUnavailable")}
                        </p>
                    ) : (
                        <div className="mtn-webcam-viewer__timeline">
                            <button
                                type="button"
                                className="mtn-webcam-viewer__play"
                                aria-label={t(
                                    playing ? "webcams.pause" : "webcams.play"
                                )}
                                disabled={!stops || stops.length < 2}
                                onClick={() => {
                                    if (!stops) return;
                                    setBrowsing(true);
                                    if (!playing && index >= stops.length - 1) {
                                        setIndex(0);
                                    }
                                    setPlaying(!playing);
                                }}
                            >
                                <Glyph name={playing ? "pause" : "play"} />
                            </button>
                            <input
                                type="range"
                                min={0}
                                max={Math.max(0, (stops?.length ?? 1) - 1)}
                                value={index}
                                disabled={!stops || stops.length < 2}
                                aria-label={t(
                                    past ? "webcams.day" : "webcams.time"
                                )}
                                aria-valuetext={time}
                                onChange={(event) => {
                                    setPlaying(false);
                                    setBrowsing(true);
                                    setIndex(Number(event.target.value));
                                }}
                            />
                        </div>
                    )}
                </div>
            ) : null}
        </>
    );
}

/**
 * The day's images, oldest first. Today's end with the newest image, when
 * it's newer than the last one kept.
 */
export function historyStops(
    frames: WebcamFrame[],
    camera: Pick<GalleryCamera, "imageUrl" | "updatedAt">,
    isToday: boolean
): Stop[] {
    const stops: Stop[] = frames.map((frame) => ({
        imageUrl: frame.imageUrl,
        capturedAt: frame.capturedAt,
    }));
    const last = stops.at(-1)?.capturedAt;
    const newer =
        !last ||
        !camera.updatedAt ||
        new Date(camera.updatedAt).getTime() > new Date(last).getTime();
    if (isToday && newer && camera.updatedAt) {
        stops.push({
            imageUrl: camera.imageUrl,
            capturedAt: camera.updatedAt,
        });
    }
    return stops;
}

/** The stop taken nearest a time of day ("HH:MM"), at the resort. */
export function nearestTo(
    stops: Stop[],
    time: string,
    timeZone: string
): number {
    const [hours = 0, minutes = 0] = time.split(":").map(Number);
    const target = hours * 60 + minutes;
    let best = Math.max(0, stops.length - 1);
    let bestDistance = Infinity;
    stops.forEach((stop, index) => {
        if (!stop.capturedAt) return;
        const distance = Math.abs(
            minuteOfDay(stop.capturedAt, timeZone) - target
        );
        if (distance < bestDistance) {
            best = index;
            bestDistance = distance;
        }
    });
    return best;
}

function decode(src: string): Promise<void> {
    const image = new Image();
    image.src = src;
    return image.decode();
}

/**
 * The image to show: the wanted one once it has loaded, the previous one
 * until then, so scrubbing and playing don't flash blank.
 */
function useDecoded(wanted: string | undefined): {
    src: string | undefined;
    failed: boolean;
} {
    const [shown, setShown] = useState<{
        src: string | undefined;
        failed: boolean;
    }>({ src: wanted, failed: false });
    useEffect(() => {
        if (!wanted) {
            setShown({ src: undefined, failed: false });
            return;
        }
        let current = true;
        decode(wanted).then(
            () => current && setShown({ src: wanted, failed: false }),
            () => current && setShown({ src: wanted, failed: true })
        );
        return () => {
            current = false;
        };
    }, [wanted]);
    return shown;
}
