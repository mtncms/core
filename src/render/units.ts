import type { UnitPreference } from "../data/types.ts";
import type { MessageKey } from "../i18n/translator.ts";

/**
 * Where a visitor's choice of units is kept: local storage, so it lasts
 * between visits, as the resort app's setting does.
 */
export const UNITS_STORAGE_KEY = "mtncms-units";

/** What a unit switcher's buttons are labeled by. */
export type UnitMeasure = "temperature" | "depth";

/**
 * Each system's buttons, labeled by temperature (the unit visitors know
 * best) or, beside snow figures, by depth; `name` says it all.
 */
export const UNIT_OPTIONS = [
    {
        value: "metric",
        label: { temperature: "°C", depth: "snow.unitMetric" },
        name: "units.metric",
    },
    {
        value: "imperial",
        label: { temperature: "°F", depth: "snow.unitImperial" },
        name: "units.imperial",
    },
] as const satisfies {
    value: UnitPreference;
    /** A message key, or the label itself. */
    label: Record<UnitMeasure, string>;
    name: MessageKey;
}[];

/**
 * Whether visitors can switch units: on unless the site settings turned
 * it off, in which case live data shows in the resort's units only and no
 * switcher or `unitsScript()` is rendered.
 */
export function unitSwitching(settings: {
    unitSwitcher?: boolean | null;
}): boolean {
    return settings.unitSwitcher !== false;
}

/** `UNIT_OPTIONS` with the resort's own units first. */
export function unitOptions(defaultUnits: UnitPreference) {
    return [...UNIT_OPTIONS].sort(
        (a, b) =>
            Number(b.value === defaultUnits) - Number(a.value === defaultUnits)
    );
}

/** What a `UnitSwitcher` says, for `Translator.pick`. */
export const UNIT_SWITCHER_MESSAGES = [
    "units.label",
    "units.metric",
    "units.imperial",
    "snow.unitMetric",
    "snow.unitImperial",
] as const satisfies MessageKey[];

/**
 * The event a unit switcher sends when the visitor picks, so every other
 * switcher on the page shows the choice too.
 */
export const UNITS_EVENT = "mtncms:units";

/**
 * An inline script for the page's head that applies a visitor's choice of
 * units before the page is painted. The page holds both units' values and
 * `<html data-mtn-units>` picks which ones show; without a choice, each
 * element's `data-mtn-default-units` (the resort's) does. Pages stay
 * cached for everyone, since the choice never reaches the server.
 */
export function unitsScript(): string {
    return `(function(){try{var u=localStorage.getItem(${JSON.stringify(UNITS_STORAGE_KEY)});if(u==="metric"||u==="imperial")document.documentElement.setAttribute("data-mtn-units",u)}catch(e){}})();`;
}
