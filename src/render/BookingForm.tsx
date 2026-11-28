"use client";

import { useEffect, useId, useState, type FormEvent } from "react";

import { createTranslator, type Messages } from "../i18n/translator.ts";
import {
    BOOKING_LIMITS,
    bookingGuests,
    bookingUrl,
    todayIn,
    type BOOKING_MESSAGES,
} from "./booking.ts";
import { Icon } from "./icons.tsx";

/**
 * The booking form: a check-in date, nights and guests, sent to the hotel's
 * booking engine as its link's template says, in a new tab. It asks only
 * about the guests the link can pass on: adults and children, or guests.
 *
 * Laid out by the width it has: a row on a page, stacked in an amenity's card.
 */
export function BookingForm({
    template,
    timeZone,
    locale,
    language,
    messages,
}: {
    template: string;
    /** The resort's, for which day is today. */
    timeZone: string;
    locale: string;
    /** The page's language, for engines that take one. */
    language: string;
    messages: Messages<(typeof BOOKING_MESSAGES)[number]>;
}) {
    const t = createTranslator(locale, messages);
    const id = useId();
    const guests = bookingGuests(template);
    // Set once the page is in the browser, so a cached page has today's.
    const [today, setToday] = useState("");
    const [checkIn, setCheckIn] = useState("");
    const [nights, setNights] = useState<number>(BOOKING_LIMITS.nights.start);
    const [adults, setAdults] = useState<number>(BOOKING_LIMITS.adults.start);
    const [children, setChildren] = useState<number>(
        BOOKING_LIMITS.children.start
    );

    useEffect(() => {
        const now = todayIn(timeZone);
        setToday(now);
        setCheckIn((chosen) => chosen || now);
    }, [timeZone]);

    const submit = (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        if (!checkIn) return;
        // In a new tab, as the site's other links off it open.
        window.open(
            bookingUrl(
                template,
                {
                    checkIn,
                    nights,
                    adults,
                    children: guests.children ? children : 0,
                },
                language
            ),
            "_blank",
            "noopener,noreferrer"
        );
    };

    return (
        <form className="mtn-booking" onSubmit={submit}>
            <div className="mtn-booking__layout">
                <div className="mtn-booking__fields">
                    <div className="mtn-booking__field">
                        <label
                            className="mtn-booking__label"
                            htmlFor={`${id}-in`}
                        >
                            {t("booking.checkIn")}
                        </label>
                        <input
                            id={`${id}-in`}
                            className="mtn-booking__date"
                            type="date"
                            value={checkIn}
                            min={today || undefined}
                            required
                            onChange={(event) => setCheckIn(event.target.value)}
                        />
                    </div>
                    <Stepper
                        id={`${id}-nights`}
                        label={t("booking.nights")}
                        value={nights}
                        limits={BOOKING_LIMITS.nights}
                        onChange={setNights}
                        t={t}
                    />
                    {guests.adults ? (
                        <Stepper
                            id={`${id}-adults`}
                            label={
                                guests.children
                                    ? t("booking.adults")
                                    : t("booking.guests")
                            }
                            value={adults}
                            limits={BOOKING_LIMITS.adults}
                            onChange={setAdults}
                            t={t}
                        />
                    ) : null}
                    {guests.children ? (
                        <Stepper
                            id={`${id}-children`}
                            label={t("booking.children")}
                            value={children}
                            limits={BOOKING_LIMITS.children}
                            onChange={setChildren}
                            t={t}
                        />
                    ) : null}
                </div>
                <button
                    type="submit"
                    className="mtn-button mtn-booking__submit"
                >
                    {t("booking.submit")}
                </button>
            </div>
        </form>
    );
}

/** A number with buttons either side, kept within its limits. */
function Stepper({
    id,
    label,
    value,
    limits,
    onChange,
    t,
}: {
    id: string;
    label: string;
    value: number;
    limits: { min: number; max: number };
    onChange: (value: number) => void;
    t: (key: "booking.decrease" | "booking.increase") => string;
}) {
    const set = (next: number) =>
        onChange(Math.min(limits.max, Math.max(limits.min, next)));
    return (
        <div
            className="mtn-booking__field"
            role="group"
            aria-labelledby={`${id}-label`}
        >
            <label
                className="mtn-booking__label"
                id={`${id}-label`}
                htmlFor={id}
            >
                {label}
            </label>
            <div className="mtn-booking__stepper">
                <button
                    type="button"
                    aria-label={t("booking.decrease")}
                    disabled={value <= limits.min}
                    onClick={() => set(value - 1)}
                >
                    <Icon name="minus" />
                </button>
                <input
                    id={id}
                    type="number"
                    inputMode="numeric"
                    min={limits.min}
                    max={limits.max}
                    value={value}
                    onChange={(event) => {
                        const typed = event.target.valueAsNumber;
                        if (Number.isFinite(typed)) set(Math.round(typed));
                    }}
                />
                <button
                    type="button"
                    aria-label={t("booking.increase")}
                    disabled={value >= limits.max}
                    onClick={() => set(value + 1)}
                >
                    <Icon name="plus" />
                </button>
            </div>
        </div>
    );
}
