"use client";

import { useEffect, useState } from "react";

import type { UnitPreference } from "../data/types.ts";
import { createTranslator, type Messages } from "../i18n/translator.ts";
import {
    unitOptions,
    UNITS_EVENT,
    UNITS_STORAGE_KEY,
    type UNIT_SWITCHER_MESSAGES,
    type UnitMeasure,
} from "./units.ts";

/**
 * Metric and imperial buttons that switch the units live data is shown
 * in, remembered between visits, the resort's own first. See
 * `unitsScript()`, which applies the choice on each page load. A page can
 * have several, e.g. °C/°F beside the weather and cm/in beside the snow;
 * they switch together. Not rendered when the site turned switching off
 * (`unitSwitching()`).
 */
export function UnitSwitcher({
    defaultUnits,
    measure = "temperature",
    messages,
    locale,
}: {
    defaultUnits: UnitPreference;
    /** Label the buttons by temperature (°C, °F) or depth (cm, in). */
    measure?: UnitMeasure;
    messages: Messages<(typeof UNIT_SWITCHER_MESSAGES)[number]>;
    locale: string;
}) {
    const t = createTranslator(locale, messages);
    const [units, setUnits] = useState(defaultUnits);

    // The inline script may already have applied a stored choice, and
    // another switcher may change it.
    useEffect(() => {
        const shown = document.documentElement.dataset.mtnUnits;
        if (shown === "metric" || shown === "imperial") setUnits(shown);
        const follow = (event: Event) =>
            setUnits((event as CustomEvent<UnitPreference>).detail);
        window.addEventListener(UNITS_EVENT, follow);
        return () => window.removeEventListener(UNITS_EVENT, follow);
    }, []);

    const choose = (next: UnitPreference) => {
        document.documentElement.dataset.mtnUnits = next;
        window.dispatchEvent(new CustomEvent(UNITS_EVENT, { detail: next }));
        try {
            localStorage.setItem(UNITS_STORAGE_KEY, next);
        } catch {
            // Storage blocked: the choice lasts until the next page.
        }
    };

    return (
        <div
            className="mtn-unit-switcher"
            role="group"
            aria-label={t("units.label")}
        >
            {unitOptions(defaultUnits).map(({ value, label, name }) => (
                <button
                    key={value}
                    type="button"
                    aria-label={t(name)}
                    aria-pressed={value === units}
                    onClick={() => choose(value)}
                >
                    {measure === "depth" ? t(label.depth) : label.temperature}
                </button>
            ))}
        </div>
    );
}
