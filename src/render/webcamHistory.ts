/**
 * A webcam's history, sliced for the viewer: the days it offers and each
 * day's images, and one image a day for past months. Shared by the server,
 * which lists the days, and the browser, which loads the images from the
 * source and slices them.
 */

import type { WebcamFrame } from "../data/types.ts";
import type { MessageKey } from "../i18n/translator.ts";
import { dayKey, minuteOfDay } from "./format.ts";

/** How many days back, today included, the viewer offers one by one. */
export const WEBCAM_HISTORY_DAYS = 7;

/** Days going back from today, newest first, "YYYY-MM-DD". */
export function historyDays(
    today: string,
    count: number = WEBCAM_HISTORY_DAYS
): string[] {
    const start = new Date(`${today}T12:00:00Z`).getTime();
    return Array.from({ length: count }, (_, back) =>
        new Date(start - back * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
    );
}

/**
 * The images in an answer from a webcam's `historyUrl`, oldest first. Frames
 * without a time or an image are left out; anything else is no history.
 */
export function parseWebcamHistory(body: unknown): WebcamFrame[] {
    const frames =
        body && typeof body === "object" && "frames" in body
            ? body.frames
            : undefined;
    if (!Array.isArray(frames)) throw new Error("Not a webcam's history");
    return frames
        .flatMap((frame: Record<string, unknown> | null): WebcamFrame[] => {
            const {
                captured_at: capturedAt,
                image_url: imageUrl,
                thumb_url: thumbUrl,
                thumbhash,
            } = frame ?? {};
            if (
                typeof capturedAt !== "string" ||
                Number.isNaN(Date.parse(capturedAt)) ||
                typeof imageUrl !== "string" ||
                !imageUrl
            ) {
                return [];
            }
            return [
                {
                    capturedAt,
                    imageUrl,
                    thumbnailUrl:
                        typeof thumbUrl === "string" && thumbUrl
                            ? thumbUrl
                            : null,
                    thumbhash:
                        typeof thumbhash === "string" && thumbhash
                            ? thumbhash
                            : null,
                },
            ];
        })
        .sort((a, b) => Date.parse(a.capturedAt) - Date.parse(b.capturedAt));
}

/** The images taken on one of the resort's days, in their order. */
export function framesOn(
    frames: WebcamFrame[],
    day: string,
    timeZone: string
): WebcamFrame[] {
    return frames.filter((frame) => dayKey(frame.capturedAt, timeZone) === day);
}

/**
 * Each day's image taken nearest midday at the resort, oldest first, so a
 * day-by-day timelapse doesn't flicker between morning and night.
 */
export function dailyFrames(
    frames: WebcamFrame[],
    timeZone: string
): WebcamFrame[] {
    const noon = 12 * 60;
    const days = new Map<string, { frame: WebcamFrame; distance: number }>();
    for (const frame of frames) {
        const day = dayKey(frame.capturedAt, timeZone);
        const distance = Math.abs(
            minuteOfDay(frame.capturedAt, timeZone) - noon
        );
        const best = days.get(day);
        if (!best || distance < best.distance) {
            days.set(day, { frame, distance });
        }
    }
    return [...days.entries()]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([, { frame }]) => frame);
}

/**
 * The last daylight image's frame in the history: the newest with its
 * thumbhash or address.
 */
export function daylightFrame(
    frames: WebcamFrame[],
    daylight: { imageUrl: string; thumbhash?: string | null }
): WebcamFrame | undefined {
    const matches = (frame: WebcamFrame) =>
        frame.imageUrl === daylight.imageUrl ||
        Boolean(daylight.thumbhash && frame.thumbhash === daylight.thumbhash);
    return [...frames].reverse().find(matches);
}

/** What the webcam gallery says, for `Translator.pick`. */
export const GALLERY_MESSAGES = [
    "webcams.larger",
    "webcams.imageUnavailable",
    "webcams.cameras",
    "webcams.previous",
    "webcams.position",
    "webcams.next",
    "webcams.close",
    "webcams.elevation",
    "webcams.unavailable",
    "webcams.noEarlier",
    "webcams.noneThisDay",
    "webcams.loading",
    "webcams.day",
    "webcams.pastMonths",
    "webcams.historyUnavailable",
    "webcams.play",
    "webcams.pause",
    "webcams.time",
    "webcams.latest",
    "webcams.imageChoice",
    "webcams.lastDaylight",
    "webcams.lastDaylightAt",
    "webcams.daylight",
] as const satisfies MessageKey[];
