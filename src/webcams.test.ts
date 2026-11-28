import type { MtnManagerApi } from "@mtnmanager/sdk";
import {
    WebcamFromJSON,
    WebcamHistoryResponseToJSON,
    WebcamToJSON,
} from "@mtnmanager/sdk";
import { describe, expect, it } from "vitest";

import { translator } from "./i18n/index.ts";

import { isImageUrl, webcamKind } from "./blocks/live.ts";
import type { Webcam } from "./data/types.ts";

import { mtnManagerData, toWebcam } from "./mtnmanager/source.ts";
import { historyStops, nearestTo } from "./render/WebcamGallery.tsx";
import {
    dailyFrames,
    daylightFrame,
    framesOn,
    historyDays,
    parseWebcamHistory,
} from "./render/webcamHistory.ts";
import { galleryCamera, pickWebcams, webcamGroups } from "./render/webcams.tsx";

const en = translator("en-US");

const webcam = (id: string, extra: Partial<Webcam> = {}): Webcam => ({
    id,
    name: `Camera ${id}`,
    imageUrl: `https://cams.example/${id}.jpg`,
    ...extra,
});

const summit = webcam("summit");
const base = webcam("base");
const custom = {
    id: "row-1",
    kind: "source",
    name: "Village",
    imageUrl: "https://village.example/live.jpg",
};

describe("which cameras a webcams block shows", () => {
    it("shows every source webcam, then the ones added by address", () => {
        expect(
            pickWebcams({ cameras: [custom] }, [summit, base], true)
        ).toEqual([
            { kind: "source", webcam: summit },
            { kind: "source", webcam: base },
            {
                kind: "url",
                key: "row-1",
                name: "Village",
                imageUrl: "https://village.example/live.jpg",
            },
        ]);
    });

    it("shows just the chosen ones, in order, when not all", () => {
        const picked = pickWebcams(
            {
                allWebcams: false,
                cameras: [
                    { kind: "source", webcam: "base" },
                    { ...custom, kind: "url" },
                    // Gone from the source, or chosen twice.
                    { kind: "source", webcam: "removed" },
                    { kind: "source", webcam: "base" },
                ],
            },
            [summit, base],
            true
        );
        expect(picked.map((camera) => camera.kind)).toEqual(["source", "url"]);
        expect(picked[0]).toEqual({ kind: "source", webcam: base });
    });

    it("only has cameras by address when the source has no webcams", () => {
        expect(
            pickWebcams({ allWebcams: false, cameras: [custom] }, [], false)
        ).toEqual([expect.objectContaining({ kind: "url", name: "Village" })]);
    });

    it("leaves out incomplete cameras by address", () => {
        expect(
            pickWebcams(
                {
                    cameras: [
                        { name: "", imageUrl: "https://a.example/a.jpg" },
                        { name: "No address" },
                        {
                            name: "Insecure",
                            imageUrl: "http://a.example/a.jpg",
                        },
                    ],
                },
                [],
                false
            )
        ).toEqual([]);
    });

    it("reads rows as image addresses unless choosing the source's", () => {
        expect(webcamKind({ kind: "source" }, {}, true)).toBe("url");
        expect(
            webcamKind({ kind: "source" }, { allWebcams: false }, true)
        ).toBe("source");
        expect(webcamKind({}, { allWebcams: false }, true)).toBe("source");
        expect(webcamKind({ kind: "url" }, { allWebcams: false }, true)).toBe(
            "url"
        );
        expect(
            webcamKind({ kind: "source" }, { allWebcams: false }, false)
        ).toBe("url");
    });

    it("takes https image addresses only", () => {
        expect(isImageUrl(" https://cams.example/summit.jpg ")).toBe(true);
        expect(isImageUrl("http://cams.example/summit.jpg")).toBe(false);
        expect(isImageUrl("javascript:alert(1)")).toBe(false);
        expect(isImageUrl("summit.jpg")).toBe(false);
        expect(isImageUrl(undefined)).toBe(false);
    });
});

describe("gallery cameras", () => {
    const options = { units: "metric" as const, locale: "en-US" };

    it("describes a source webcam by its area and elevation", () => {
        const camera = galleryCamera(
            {
                kind: "source",
                webcam: webcam("summit", {
                    areaName: "Upper Mountain",
                    elevationM: 2450,
                    elevationFt: 8038,
                    historyUrl: "https://demo.example/summit/history",
                }),
            },
            options
        );
        expect(camera).toMatchObject({
            key: "source:summit",
            elevation: "2,450 m",
            historyUrl: "https://demo.example/summit/history",
        });
        expect(
            galleryCamera(
                {
                    kind: "source",
                    webcam: webcam("summit", { elevationFt: 8038 }),
                },
                { ...options, units: "imperial" }
            ).elevation
        ).toBe("8,038 ft");
    });

    it("shows a camera by address's elevation in the resort's units", () => {
        const [camera] = pickWebcams(
            {
                cameras: [{ ...custom, elevation: 8038, elevationUnit: "ft" }],
            },
            [],
            false
        );
        expect(galleryCamera(camera, options).elevation).toBe("2,450 m");
        expect(
            galleryCamera(camera, { ...options, units: "imperial" }).elevation
        ).toBe("8,038 ft");
    });

    it("has the last daylight image only when the block shows it", () => {
        const dark: Webcam = webcam("summit", {
            daylight: { imageUrl: "https://cams.example/daylight.jpg" },
        });
        expect(
            galleryCamera({ kind: "source", webcam: dark }, options).daylight
        ).toBeUndefined();
        expect(
            galleryCamera(
                { kind: "source", webcam: dark },
                { ...options, daylight: true }
            ).daylight
        ).toEqual({ imageUrl: "https://cams.example/daylight.jpg" });
        expect(
            galleryCamera(
                { kind: "source", webcam: summit },
                { ...options, daylight: true }
            ).daylight
        ).toBeUndefined();
    });

    it("has no history or times for a camera by address", () => {
        expect(
            galleryCamera(
                {
                    kind: "url",
                    key: "row-1",
                    name: "Village",
                    imageUrl: "https://village.example/live.jpg",
                },
                options
            )
        ).toEqual({
            key: "url:row-1",
            name: "Village",
            imageUrl: "https://village.example/live.jpg",
            elevation: undefined,
        });
    });
});

describe("webcam history", () => {
    const frames = [
        { capturedAt: "2027-01-17T15:00:00Z", imageUrl: "8am.jpg" },
        { capturedAt: "2027-01-17T19:10:00Z", imageUrl: "1210pm.jpg" },
        { capturedAt: "2027-01-17T22:00:00Z", imageUrl: "3pm.jpg" },
    ];

    it("ends today's with the newest image, when it's newer", () => {
        const camera = {
            imageUrl: "latest.jpg",
            updatedAt: "2027-01-17T22:05:00Z",
        };
        expect(historyStops(frames, camera, true).at(-1)).toEqual({
            imageUrl: "latest.jpg",
            capturedAt: "2027-01-17T22:05:00Z",
        });
        expect(historyStops(frames, camera, false)).toHaveLength(3);
        expect(
            historyStops(
                frames,
                { ...camera, updatedAt: "2027-01-17T22:00:00Z" },
                true
            )
        ).toHaveLength(3);
    });

    it("starts an earlier day at the image nearest noon at the resort", () => {
        // 12:10 PM in Denver.
        expect(nearestTo(frames, "12:00", "America/Denver")).toBe(1);
        expect(nearestTo([], "12:00", "America/Denver")).toBe(0);
    });

    it("reads a source's history, oldest first", () => {
        expect(
            parseWebcamHistory({
                webcamUuid: "cam-1",
                frames: [
                    // As MtnManager's API sends them.
                    ...WebcamHistoryResponseToJSON({
                        webcamUuid: "cam-1",
                        frames: [
                            {
                                capturedAt: "2027-01-17T22:00:00Z",
                                imageUrl: "3pm.jpg",
                                thumbUrl: "3pm-thumb.jpg",
                                thumbhash: "3pm-hash",
                            },
                            {
                                capturedAt: "2027-01-17T15:00:00Z",
                                imageUrl: "8am.jpg",
                                thumbUrl: "",
                                thumbhash: "",
                            },
                        ],
                    }).frames,
                    { captured_at: "not a time", image_url: "x.jpg" },
                    { captured_at: "2027-01-17T16:00:00Z" },
                    null,
                ],
            })
        ).toEqual([
            {
                capturedAt: "2027-01-17T15:00:00Z",
                imageUrl: "8am.jpg",
                thumbnailUrl: null,
                thumbhash: null,
            },
            {
                capturedAt: "2027-01-17T22:00:00Z",
                imageUrl: "3pm.jpg",
                thumbnailUrl: "3pm-thumb.jpg",
                thumbhash: "3pm-hash",
            },
        ]);
        expect(() => parseWebcamHistory({ error: "Not found" })).toThrow();
        expect(() => parseWebcamHistory(null)).toThrow();
    });

    it("finds the last daylight image's frame, by its thumbhash or address", () => {
        const kept = [
            { ...frames[0]!, thumbhash: "a" },
            { ...frames[1]!, thumbhash: "b" },
            { ...frames[2]!, thumbhash: null },
        ];
        expect(
            daylightFrame(kept, { imageUrl: "daylight.jpg", thumbhash: "b" })
        ).toBe(kept[1]);
        expect(daylightFrame(kept, { imageUrl: "3pm.jpg" })).toBe(kept[2]);
        expect(
            daylightFrame(kept, { imageUrl: "daylight.jpg", thumbhash: null })
        ).toBeUndefined();
    });

    it("offers the last week, today first", () => {
        expect(historyDays("2027-03-02")).toEqual([
            "2027-03-02",
            "2027-03-01",
            "2027-02-28",
            "2027-02-27",
            "2027-02-26",
            "2027-02-25",
            "2027-02-24",
        ]);
    });
});

describe("MtnManager webcams", () => {
    const sdkWebcam = WebcamFromJSON({
        uuid: "cam-1",
        name: "Summit",
        area_uuid: "area-upper",
        area_name: "Upper Mountain",
        area_display_order: 2,
        latest_image_url: "https://cdn.example/cam-1/latest.jpg",
        latest_daylight_image_url: "https://cdn.example/cam-1/daylight.jpg",
        latest_thumb_url: "https://cdn.example/cam-1/latest-thumb.jpg",
        latest_daylight_thumb_url: "",
        latest_thumbhash: "",
        latest_daylight_thumbhash: "",
        has_history: true,
        elevation_m: 2450,
        elevation_ft: 8038,
        last_frame_at: "2027-01-17T22:05:00Z",
        is_daylight: true,
    });

    it("maps a webcam", () => {
        expect(toWebcam(sdkWebcam, "https://demo.mtnmanager.com")).toEqual({
            id: "cam-1",
            name: "Summit",
            imageUrl: "https://cdn.example/cam-1/latest.jpg",
            thumbnailUrl: "https://cdn.example/cam-1/latest-thumb.jpg",
            elevationM: 2450,
            elevationFt: 8038,
            updatedAt: "2027-01-17T22:05:00Z",
            historyUrl:
                "https://demo.mtnmanager.com/api/v1/report/webcam/cam-1/history",
            areaId: "area-upper",
            areaName: "Upper Mountain",
            areaOrder: 2,
            daylight: null,
        });
    });

    it("has the last daylight image while it's dark", () => {
        const night = (json: Record<string, unknown>) =>
            toWebcam(
                WebcamFromJSON({
                    ...WebcamToJSON(sdkWebcam),
                    is_daylight: false,
                    ...json,
                }),
                "https://demo.mtnmanager.com"
            ).daylight;
        expect(night({ latest_daylight_thumbhash: "hash" })).toEqual({
            imageUrl: "https://cdn.example/cam-1/daylight.jpg",
            thumbhash: "hash",
        });
        expect(night({})).toEqual({
            imageUrl: "https://cdn.example/cam-1/daylight.jpg",
            thumbhash: null,
        });
        expect(night({ latest_daylight_image_url: "" })).toBe(null);
    });

    it("has no history address when MtnManager keeps none", () => {
        const none = WebcamFromJSON({
            ...WebcamToJSON(sdkWebcam),
            has_history: false,
        });
        expect(toWebcam(none, "https://demo.mtnmanager.com").historyUrl).toBe(
            null
        );
    });

    it("loads webcams with their history addresses", async () => {
        const data = mtnManagerData(
            { getWebcams: async () => [sdkWebcam] } as unknown as MtnManagerApi,
            "https://demo.mtnmanager.com"
        );
        expect((await data.getWebcams())[0]?.historyUrl).toBe(
            "https://demo.mtnmanager.com/api/v1/report/webcam/cam-1/history"
        );
    });
});

describe("webcams by area", () => {
    const options = { units: "metric" as const, t: en };
    const upper = (id: string) =>
        webcam(id, {
            areaId: "upper",
            areaName: "Upper Mountain",
            areaOrder: 2,
            historyUrl: `https://demo.example/${id}/history`,
        });
    const lower = (id: string) =>
        webcam(id, { areaId: "lower", areaName: "Village", areaOrder: 1 });

    it("groups cameras in area order, those without an area last", () => {
        const groups = webcamGroups(
            pickWebcams(
                { cameras: [custom] },
                [upper("summit"), lower("base"), upper("ridge")],
                true
            ),
            options
        );
        expect(
            groups.map((group) => [
                group.name,
                group.cameras.map((camera) => camera.name),
            ])
        ).toEqual([
            ["Village", ["Camera base"]],
            ["Upper Mountain", ["Camera summit", "Camera ridge"]],
            ["Other", ["Village"]],
        ]);
    });

    it("leaves a single group unnamed", () => {
        const [group, ...rest] = webcamGroups(
            pickWebcams({}, [upper("summit"), upper("ridge")], true),
            options
        );
        expect(rest).toEqual([]);
        expect(group?.name).toBeUndefined();
    });

    it("offers history only for cameras with a history address", () => {
        const groups = webcamGroups(
            pickWebcams({}, [upper("summit"), lower("base")], true),
            options
        );
        expect(
            groups.flatMap((group) =>
                group.cameras.map((camera) => camera.historyUrl)
            )
        ).toEqual([undefined, "https://demo.example/summit/history"]);
    });
});

describe("past months", () => {
    it("keeps each day's image nearest midday at the resort", () => {
        const frame = (capturedAt: string) => ({
            capturedAt,
            imageUrl: `${capturedAt}.jpg`,
        });
        expect(
            dailyFrames(
                [
                    // Jan 17 in Denver: 8 AM, 12:10 PM, 11 PM.
                    frame("2027-01-18T06:00:00Z"),
                    frame("2027-01-17T19:10:00Z"),
                    frame("2027-01-17T15:00:00Z"),
                    // Jan 16: just the one.
                    frame("2027-01-16T18:59:00Z"),
                ],
                "America/Denver"
            ).map((kept) => kept.capturedAt)
        ).toEqual(["2027-01-16T18:59:00Z", "2027-01-17T19:10:00Z"]);
    });

    it("slices out one of the resort's days", () => {
        const frame = (capturedAt: string) => ({
            capturedAt,
            imageUrl: `${capturedAt}.jpg`,
        });
        // 11:30 PM on Jan 16, and 1 AM on Jan 17, in Denver.
        const late = frame("2027-01-17T06:30:00Z");
        const early = frame("2027-01-17T08:00:00Z");
        expect(framesOn([late, early], "2027-01-17", "America/Denver")).toEqual(
            [early]
        );
    });

    it("reaches back as many days as asked", () => {
        const days = historyDays("2027-03-02", 365);
        expect(days).toHaveLength(365);
        expect(days.at(-1)).toBe("2026-03-03");
    });
});
