/**
 * Booking a stay: the booking form's link to a hotel's booking engine.
 *
 * Links are templates in Google Hotel Ads' variables, e.g.
 * `?arrive=(CHECKINYEAR)-(CHECKINMONTH)-(CHECKINDAY)&nights=(LENGTH)`:
 * the format booking engines already fill for Google's hotel search, so a
 * hotel's engine can usually say what to use. The engines resorts use most
 * have presets, which only need the booking page's address.
 *
 * Shared by the admin (checking a link) and the form in the browser.
 */

import type { MessageKey } from "../i18n/translator.ts";

export const BOOKING_ENGINES = [
    { label: "Cloudbeds", value: "cloudbeds" },
    { label: "Mews", value: "mews" },
    { label: "SynXis", value: "synxis" },
    { label: "Another booking engine", value: "custom" },
] as const;

export type BookingEngine = (typeof BOOKING_ENGINES)[number]["value"];

/** A booking engine and its booking page, as editors set them. */
export interface BookingSettings {
    engine?: BookingEngine | string | null;
    url?: string | null;
}

/** What the guest chose. */
export interface Stay {
    /** "YYYY-MM-DD" */
    checkIn: string;
    nights: number;
    adults: number;
    children: number;
}

const CHECK_IN = "(CHECKINYEAR)-(CHECKINMONTH)-(CHECKINDAY)";
const CHECK_OUT = "(CHECKOUTYEAR)-(CHECKOUTMONTH)-(CHECKOUTDAY)";

/**
 * Each preset's parameters, from the engine's deep link documentation: the
 * names it reads, and whether they follow the `#` rather than the `?`.
 */
const PRESETS: Record<
    Exclude<BookingEngine, "custom">,
    { params: Record<string, string>; hash?: boolean }
> = {
    // https://myfrontdesk.cloudbeds.com/hc/en-us/articles/115004684433
    cloudbeds: {
        hash: true,
        params: {
            checkin: CHECK_IN,
            checkout: CHECK_OUT,
            adults: "(NUM-ADULTS)",
            kids: "(NUM-CHILDREN)",
        },
    },
    // https://docs.mews.com/booking-engine-guide/booking-engine-standalone/deeplinks
    mews: {
        params: {
            mewsStart: CHECK_IN,
            mewsEnd: CHECK_OUT,
            mewsAdultCount: "(NUM-ADULTS)",
            mewsChildCount: "(NUM-CHILDREN)",
        },
    },
    // As SynXis's own booking pages link to themselves
    synxis: {
        params: {
            arrive: CHECK_IN,
            depart: CHECK_OUT,
            adult: "(NUM-ADULTS)",
            child: "(NUM-CHILDREN)",
            rooms: "1",
        },
    },
};

/** The variables a template can use, each a number or the language. */
export const BOOKING_VARIABLES = [
    "CHECKINYEAR",
    "CHECKINMONTH",
    "CHECKINDAY",
    "CHECKOUTYEAR",
    "CHECKOUTMONTH",
    "CHECKOUTDAY",
    "LENGTH",
    "NUM-ADULTS",
    "NUM-CHILDREN",
    "NUM-GUESTS",
    "USER-LANGUAGE",
] as const;

type BookingVariable = (typeof BOOKING_VARIABLES)[number];

/** Upper-case words in parentheses, the variables' shape. */
const VARIABLE = /\(([A-Z][A-Z-]*)\)/g;

/** The variables in a template, in order, unknown ones too. */
export function templateVariables(template: string): string[] {
    return [...template.matchAll(VARIABLE)].map((match) => match[1]);
}

/**
 * Why a link can't be used, in the admin's English, or true. A template
 * has to say when the stay starts and how long it is.
 */
export function checkBookingLink({
    engine,
    url,
}: BookingSettings): true | string {
    const value = url?.trim();
    if (!value) return true;
    if (!isHttps(value)) return "Use the booking page's full https:// address.";
    if (engine !== "custom") return true;

    const variables = templateVariables(value);
    const unknown = variables.filter(
        (name) => !(BOOKING_VARIABLES as readonly string[]).includes(name)
    );
    if (unknown.length) {
        return "The link has a variable MtnCMS doesn't know. Use the ones listed under the field.";
    }
    const has = (...names: BookingVariable[]) =>
        names.every((name) => variables.includes(name));
    if (!has("CHECKINYEAR", "CHECKINMONTH", "CHECKINDAY")) {
        return "Add the check-in date: (CHECKINYEAR), (CHECKINMONTH) and (CHECKINDAY).";
    }
    if (
        !has("LENGTH") &&
        !has("CHECKOUTYEAR", "CHECKOUTMONTH", "CHECKOUTDAY")
    ) {
        return "Add the length of the stay, (LENGTH), or the check-out date.";
    }
    return true;
}

/**
 * The template for an engine's booking page, or undefined when there's no
 * usable link. A preset's parameters replace any the page's address has
 * already, e.g. dates left in a link copied from a search.
 */
export function bookingTemplate(
    settings: BookingSettings | null | undefined
): string | undefined {
    const url = settings?.url?.trim();
    if (!url || checkBookingLink(settings ?? {}) !== true) return undefined;
    const engine = settings?.engine;
    if (engine === "custom") return url;
    const preset = PRESETS[engine as keyof typeof PRESETS];
    if (!preset) return undefined;

    const page = new URL(url);
    const names = Object.keys(preset.params);
    for (const name of names) page.searchParams.delete(name);
    page.hash = "";
    // Joined by hand: URL would escape the variables' parentheses.
    const params = Object.entries(preset.params)
        .map(([name, value]) => `${name}=${value}`)
        .join("&");
    const base = page.toString();
    if (preset.hash) return `${base}#${params}`;
    return `${base}${page.search ? "&" : "?"}${params}`;
}

/** Which guests the form asks about: what the link can pass on. */
export function bookingGuests(template: string): {
    /** Adults, or guests without children. */
    adults: boolean;
    children: boolean;
} {
    const variables = templateVariables(template);
    return {
        adults:
            variables.includes("NUM-ADULTS") ||
            variables.includes("NUM-GUESTS"),
        children: variables.includes("NUM-CHILDREN"),
    };
}

/** The guest's stay, filled into the template. */
export function bookingUrl(
    template: string,
    stay: Stay,
    language: string
): string {
    const [year, month, day] = stay.checkIn.split("-");
    const [outYear, outMonth, outDay] = addDays(
        stay.checkIn,
        stay.nights
    ).split("-");
    const values: Record<BookingVariable, string | number> = {
        CHECKINYEAR: year,
        CHECKINMONTH: month,
        CHECKINDAY: day,
        CHECKOUTYEAR: outYear,
        CHECKOUTMONTH: outMonth,
        CHECKOUTDAY: outDay,
        LENGTH: stay.nights,
        "NUM-ADULTS": stay.adults,
        "NUM-CHILDREN": stay.children,
        "NUM-GUESTS": stay.adults + stay.children,
        "USER-LANGUAGE": language.slice(0, 2).toLowerCase(),
    };
    return template.replace(VARIABLE, (match, name: string) =>
        name in values ? String(values[name as BookingVariable]) : match
    );
}

/** "YYYY-MM-DD", `days` later. */
export function addDays(date: string, days: number): string {
    const [year, month, day] = date.split("-").map(Number);
    return new Date(Date.UTC(year, month - 1, day + days))
        .toISOString()
        .slice(0, 10);
}

/** Today's date somewhere, "YYYY-MM-DD". */
export function todayIn(timeZone: string, now = new Date()): string {
    // Swedish writes dates as ISO 8601 does.
    return new Intl.DateTimeFormat("sv-SE", {
        timeZone,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
    }).format(now);
}

/** How many nights and guests the form allows. */
export const BOOKING_LIMITS = {
    nights: { min: 1, max: 30, start: 2 },
    adults: { min: 1, max: 12, start: 2 },
    children: { min: 0, max: 10, start: 0 },
} as const;

/** The form's wording. */
export const BOOKING_MESSAGES = [
    "booking.checkIn",
    "booking.nights",
    "booking.adults",
    "booking.guests",
    "booking.children",
    "booking.decrease",
    "booking.increase",
    "booking.submit",
] as const satisfies MessageKey[];

function isHttps(value: string): boolean {
    try {
        return new URL(value).protocol === "https:";
    } catch {
        return false;
    }
}
