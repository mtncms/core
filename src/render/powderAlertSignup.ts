/**
 * The powder alert sign-up's choices and rules, shared by the block's
 * fields, the server, which picks from them, and the browser, which sends
 * the sign-up. See `PowderAlerts` for what the source expects.
 */

import type { UnitPreference } from "../data/types.ts";
import type { MessageKey } from "../i18n/translator.ts";
import { UNIT_SWITCHER_MESSAGES } from "./units.ts";

/** A 24-hour snowfall a guest can be texted at, in each unit. */
export interface Threshold {
    /** Stored by the block's field. */
    value: string;
    metric: number;
    imperial: number;
}

/**
 * The amounts on offer, each metric one beside its nearest imperial one, so
 * switching units keeps the choice.
 */
export const POWDER_THRESHOLDS: readonly Threshold[] = [
    { value: "5cm-2in", metric: 5, imperial: 2 },
    { value: "10cm-4in", metric: 10, imperial: 4 },
    { value: "15cm-6in", metric: 15, imperial: 6 },
    { value: "20cm-8in", metric: 20, imperial: 8 },
    { value: "30cm-12in", metric: 30, imperial: 12 },
];

/** The amounts a new block offers: all but the deepest. */
export const DEFAULT_THRESHOLDS = POWDER_THRESHOLDS.filter(
    (threshold) => threshold.value !== "30cm-12in"
).map((threshold) => threshold.value);

/** The unit the source takes the threshold in. */
export const THRESHOLD_UNITS: Record<UnitPreference, "cm" | "in"> = {
    metric: "cm",
    imperial: "in",
};

/** The amounts the editor picked, in order. */
export function chosenThresholds(values: unknown): Threshold[] {
    const picked = new Set(Array.isArray(values) ? values : []);
    return POWDER_THRESHOLDS.filter((t) => picked.has(t.value));
}

/** The amount chosen to start with: 10cm (4"), or else the first. */
export function startingThreshold(thresholds: readonly Threshold[]): string {
    return (thresholds.find((t) => t.value === "10cm-4in") ?? thresholds[0])
        .value;
}

export interface Country {
    /** ISO 3166-1 alpha-2 code. */
    iso: string;
    /** Calling code, without the `+`. */
    dial: string;
    /** In the admin. */
    name: string;
}

/**
 * Dial codes the phone field offers, labeled "US +1", "CH +41": the
 * countries resorts are in and the ones their guests come from most. After
 * changing them, run `pnpm generate:phone-metadata`.
 */
export const COUNTRIES: readonly Country[] = [
    { iso: "US", dial: "1", name: "United States" },
    { iso: "CA", dial: "1", name: "Canada" },
    { iso: "CH", dial: "41", name: "Switzerland" },
    { iso: "FR", dial: "33", name: "France" },
    { iso: "IT", dial: "39", name: "Italy" },
    { iso: "AT", dial: "43", name: "Austria" },
    { iso: "DE", dial: "49", name: "Germany" },
    { iso: "ES", dial: "34", name: "Spain" },
    { iso: "AD", dial: "376", name: "Andorra" },
    { iso: "GB", dial: "44", name: "United Kingdom" },
    { iso: "NO", dial: "47", name: "Norway" },
    { iso: "SE", dial: "46", name: "Sweden" },
    { iso: "FI", dial: "358", name: "Finland" },
    { iso: "JP", dial: "81", name: "Japan" },
    { iso: "NZ", dial: "64", name: "New Zealand" },
    { iso: "AU", dial: "61", name: "Australia" },
];

/** The countries the editor picked, in order. */
export function chosenCountries(values: unknown): Country[] {
    const picked = new Set(Array.isArray(values) ? values : []);
    return COUNTRIES.filter((c) => picked.has(c.iso));
}

/**
 * The dial code to start with: the country in the visitor's language when
 * it's offered (`de-CH` → CH), else the US, else the first offered. The
 * server, which doesn't know the visitor's language, goes without it.
 */
export function defaultCountry(
    countries: readonly Country[],
    language?: string
): string {
    const offered = (iso: string | undefined) =>
        countries.find((c) => c.iso === iso)?.iso;
    return (
        offered(language?.split("-")[1]?.toUpperCase()) ??
        offered("US") ??
        countries[0].iso
    );
}

export type SignupOutcome =
    "pending" | "invalid" | "blocked" | "unavailable" | "rateLimited" | "error";

/** What the sign-up's response status means. */
export function signupOutcome(status: number): SignupOutcome {
    if (status === 202) return "pending";
    if (status === 400) return "invalid";
    if (status === 422) return "blocked";
    if (status === 403 || status === 404) return "unavailable";
    if (status === 429) return "rateLimited";
    return "error";
}

/** What to tell the guest after a sign-up that didn't go through. */
export const SIGNUP_ERRORS = {
    invalid: "powderAlerts.errorPhone",
    blocked: "powderAlerts.statusBlocked",
    unavailable: "powderAlerts.errorUnavailable",
    rateLimited: "powderAlerts.errorRateLimited",
    error: "powderAlerts.errorGeneric",
} as const satisfies Record<Exclude<SignupOutcome, "pending">, MessageKey>;

/** What the sign-up form says, for `Translator.pick`. */
export const POWDER_ALERT_MESSAGES = [
    ...Object.values(SIGNUP_ERRORS),
    ...UNIT_SWITCHER_MESSAGES,
    "powderAlerts.thresholdLabel",
    "powderAlerts.phoneLabel",
    "powderAlerts.countryLabel",
    "powderAlerts.consent",
    "powderAlerts.privacy",
    "powderAlerts.submit",
    "powderAlerts.submitting",
    "powderAlerts.doneTitle",
    "powderAlerts.doneText",
    "powderAlerts.summary",
    "powderAlerts.again",
] as const satisfies MessageKey[];
