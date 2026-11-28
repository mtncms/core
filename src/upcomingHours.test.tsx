import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import type { HourlyForecast as Hour } from "./data/types.ts";
import { translator } from "./i18n/index.ts";
import { HourlyForecast } from "./render/snowReport.tsx";
import { firstUpcomingHour } from "./render/UpcomingHours.tsx";

const times = Array.from(
    { length: 10 },
    (_, index) => `2026-11-04T${String(10 + index).padStart(2, "0")}:00:00.000Z`
);

describe("firstUpcomingHour", () => {
    it("keeps the rendered hours while the first hasn't ended", () => {
        expect(firstUpcomingHour(times, 7, Date.parse(times[0]))).toBe(0);
        expect(
            firstUpcomingHour(times, 7, Date.parse("2026-11-04T10:59:59Z"))
        ).toBe(0);
    });

    it("starts at the current hour once earlier ones have ended", () => {
        expect(firstUpcomingHour(times, 7, Date.parse(times[1]))).toBe(1);
        expect(
            firstUpcomingHour(times, 7, Date.parse("2026-11-04T12:30:00Z"))
        ).toBe(2);
    });

    it("keeps enough hours to fill the list", () => {
        expect(
            firstUpcomingHour(times, 7, Date.parse("2026-11-04T15:30:00Z"))
        ).toBe(3);
    });

    it("leaves the list as it was when every hour has ended", () => {
        expect(
            firstUpcomingHour(times, 7, Date.parse("2026-11-05T00:00:00Z"))
        ).toBe(0);
        expect(firstUpcomingHour([], 7, Date.now())).toBe(0);
    });
});

describe("HourlyForecast", () => {
    it("renders spare hours hidden, after those shown", () => {
        const hours: Hour[] = times
            .concat("2026-11-04T20:00:00.000Z")
            .map((time) => ({ time, temperatureC: -2, temperatureF: 28 }));
        const html = renderToStaticMarkup(
            <HourlyForecast
                hours={hours}
                timeZone="UTC"
                t={translator("en-US")}
            />
        );
        const items = [
            ...html.matchAll(/<li data-time="([^"]+)"( hidden="")?/g),
        ];
        expect(items.map(([, time]) => time)).toEqual(times);
        expect(items.map(([, , hidden]) => Boolean(hidden))).toEqual([
            ...Array<boolean>(7).fill(false),
            ...Array<boolean>(3).fill(true),
        ]);
    });
});
