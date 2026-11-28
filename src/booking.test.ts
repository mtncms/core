import { describe, expect, it } from "vitest";

import {
    addDays,
    bookingGuests,
    bookingTemplate,
    bookingUrl,
    checkBookingLink,
    todayIn,
} from "./render/booking.ts";

const stay = { checkIn: "2026-12-30", nights: 3, adults: 2, children: 1 };

describe("booking links", () => {
    it("fills a template's Google Hotel Ads variables", () => {
        const template =
            "https://book.example.com/search?in=(CHECKINYEAR)-(CHECKINMONTH)-(CHECKINDAY)&out=(CHECKOUTDAY)%2F(CHECKOUTMONTH)%2F(CHECKOUTYEAR)&n=(LENGTH)&a=(NUM-ADULTS)&c=(NUM-CHILDREN)&g=(NUM-GUESTS)&lang=(USER-LANGUAGE)";
        expect(bookingUrl(template, stay, "fr")).toBe(
            "https://book.example.com/search?in=2026-12-30&out=02%2F01%2F2027&n=3&a=2&c=1&g=3&lang=fr"
        );
    });

    it("adds each preset's parameters to the booking page, replacing any it has", () => {
        const url = (engine: string, page: string) =>
            bookingUrl(bookingTemplate({ engine, url: page })!, stay, "en");
        expect(
            url("cloudbeds", "https://hotels.cloudbeds.com/reservation/AbC123")
        ).toBe(
            "https://hotels.cloudbeds.com/reservation/AbC123#checkin=2026-12-30&checkout=2027-01-02&adults=2&kids=1"
        );
        expect(
            url(
                "mews",
                "https://app.mews.com/distributor/abc?mewsStart=2025-01-01"
            )
        ).toBe(
            "https://app.mews.com/distributor/abc?mewsStart=2026-12-30&mewsEnd=2027-01-02&mewsAdultCount=2&mewsChildCount=1"
        );
        expect(
            url("synxis", "https://be.synxis.com/?hotel=123&chain=456&adult=4")
        ).toBe(
            "https://be.synxis.com/?hotel=123&chain=456&arrive=2026-12-30&depart=2027-01-02&adult=2&child=1&rooms=1"
        );
    });

    it("has no template without a usable link", () => {
        expect(bookingTemplate(undefined)).toBeUndefined();
        expect(bookingTemplate({ engine: "mews", url: "" })).toBeUndefined();
        expect(
            bookingTemplate({ engine: "mews", url: "http://example.com" })
        ).toBeUndefined();
        expect(
            bookingTemplate({ engine: "custom", url: "https://example.com" })
        ).toBeUndefined();
    });

    it("checks a template says when the stay starts and how long it is", () => {
        const check = (url: string) =>
            checkBookingLink({ engine: "custom", url });
        const start =
            "https://example.com/?d=(CHECKINYEAR)(CHECKINMONTH)(CHECKINDAY)";
        expect(check(`${start}&n=(LENGTH)`)).toBe(true);
        expect(
            check(`${start}&o=(CHECKOUTYEAR)(CHECKOUTMONTH)(CHECKOUTDAY)`)
        ).toBe(true);
        expect(check(`${start}`)).toMatch(/length of the stay/);
        expect(check("https://example.com/?n=(LENGTH)")).toMatch(/check-in/);
        expect(check(`${start}&n=(LENGTH)&x=(PARTNER-HOTEL-ID)`)).toMatch(
            /doesn't know/
        );
        expect(check("example.com")).toMatch(/https/);
        // A preset's page needs no variables.
        expect(
            checkBookingLink({
                engine: "mews",
                url: "https://app.mews.com/d/1",
            })
        ).toBe(true);
    });

    it("asks about the guests the link passes on", () => {
        expect(bookingGuests("?a=(NUM-ADULTS)&c=(NUM-CHILDREN)")).toEqual({
            adults: true,
            children: true,
        });
        expect(bookingGuests("?g=(NUM-GUESTS)")).toEqual({
            adults: true,
            children: false,
        });
        expect(bookingGuests("?n=(LENGTH)")).toEqual({
            adults: false,
            children: false,
        });
    });

    it("counts days across months and years, and knows the resort's today", () => {
        expect(addDays("2027-02-27", 2)).toBe("2027-03-01");
        expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
        expect(
            todayIn("America/Denver", new Date("2026-12-31T05:00:00Z"))
        ).toBe("2026-12-30");
    });
});
