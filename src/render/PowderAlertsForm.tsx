"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";

import type { UnitPreference } from "../data/types.ts";
import type { Tone } from "../fields/tone.ts";
import { createTranslator, type Messages } from "../i18n/translator.ts";
import { depthText } from "./conditions.ts";
import { Icon } from "./icons.tsx";
import {
    SIGNUP_ERRORS,
    THRESHOLD_UNITS,
    defaultCountry,
    signupOutcome,
    startingThreshold,
    type Country,
    type SignupOutcome,
    type POWDER_ALERT_MESSAGES,
    type Threshold,
} from "./powderAlertSignup.ts";
import { UnitSwitcher } from "./UnitSwitcher.tsx";

type Phone = typeof import("./phone.ts");

type Status =
    | { state: "idle" | "sending" }
    | {
          state: "pending";
          /** Written for reading, e.g. "+1 403 555 0123" */
          number: string;
          amount: Threshold;
      }
    | {
          state: "failed";
          outcome: Exclude<SignupOutcome, "pending">;
          attempt: number;
      };

/**
 * The sign-up form. It posts to the source from the browser, so each
 * guest's attempts count against their own limits, not the site's.
 * Signing up only sends a confirmation text: the guest is subscribed once
 * they reply YES, which is what the form ends by saying.
 */
export function PowderAlertsForm({
    signupUrl,
    privacyPolicyUrl,
    resortName,
    defaultUnits,
    switchable = true,
    thresholds,
    countries,
    messages,
    locale,
    tone,
}: {
    signupUrl: string;
    privacyPolicyUrl: string;
    resortName: string;
    defaultUnits: UnitPreference;
    /** Whether visitors can switch units (see `unitSwitching()`). */
    switchable?: boolean;
    /** The amounts on offer, at least one. */
    thresholds: Threshold[];
    /** The dial codes on offer, at least one. */
    countries: Country[];
    messages: Messages<(typeof POWDER_ALERT_MESSAGES)[number]>;
    /** The page's language, for numbers and the confirmation text. */
    locale: string;
    /** The card's own color, if it has one. */
    tone?: Tone;
}) {
    const t = createTranslator(locale, messages);
    const id = useId();
    const [threshold, setThreshold] = useState(() =>
        startingThreshold(thresholds)
    );
    const [country, setCountry] = useState(() => defaultCountry(countries));
    const [phone, setPhone] = useState("");
    // The formatter, loaded when the number is first typed in
    const [formatter, setFormatter] = useState<Phone>();
    const loading = useRef<Promise<Phone>>(undefined);
    const loadPhone = () => (loading.current ??= import("./phone.ts"));
    const [status, setStatus] = useState<Status>({ state: "idle" });
    const countryChosen = useRef(false);
    const attempts = useRef(0);
    const done = useRef<HTMLDivElement>(null);
    const form = useRef<HTMLFormElement>(null);
    const formHeight = useRef<number>(undefined);
    const fail = (outcome: Exclude<SignupOutcome, "pending">) =>
        setStatus({ state: "failed", outcome, attempt: ++attempts.current });

    // The visitor's language says their country, unless they've picked one.
    useEffect(() => {
        if (!countryChosen.current) {
            setCountry(defaultCountry(countries, navigator.language));
        }
    }, [countries]);

    // Whatever was typed before the formatter loaded, formatted now
    useEffect(() => {
        if (formatter)
            setPhone((typed) => formatter.formatPhone(country, typed));
    }, [formatter, country]);

    const prepare = () => {
        loadPhone().then(setFormatter, () => {
            // Unformatted, then; submitting tries again.
            loading.current = undefined;
        });
    };

    // The form is replaced, so focus moves to what replaced it.
    useEffect(() => {
        if (status.state === "pending") done.current?.focus();
    }, [status.state]);

    const submit = async (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        let number: string | null;
        let lib: Phone;
        try {
            lib = await loadPhone();
            number = lib.e164(country, phone);
        } catch {
            loading.current = undefined;
            fail("error");
            return;
        }
        if (!number) {
            fail("invalid");
            return;
        }
        const amount =
            thresholds.find((t) => t.value === threshold) ?? thresholds[0];
        // The thresholds show in the visitor's units (see `unitsScript()`).
        const shown = document.documentElement.dataset.mtnUnits;
        const units: UnitPreference =
            switchable && (shown === "metric" || shown === "imperial")
                ? shown
                : defaultUnits;

        setStatus({ state: "sending" });
        try {
            const response = await fetch(signupUrl, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    phone: number,
                    threshold: amount[units],
                    unit: THRESHOLD_UNITS[units],
                    locale,
                }),
            });
            // The status says it all; the body is never read.
            const outcome = signupOutcome(response.status);
            if (outcome === "pending") {
                // The confirmation takes the form's place at its height,
                // so the page doesn't jump.
                formHeight.current = form.current?.offsetHeight;
                setStatus({
                    state: "pending",
                    number: lib.formatInternational(number),
                    amount,
                });
            } else fail(outcome);
        } catch {
            fail("error");
        }
    };

    if (status.state === "pending") {
        // The form is done with for this number: keeping it would invite a
        // second text. Another number starts it again.
        const { metric, imperial } = status.amount;
        return (
            <div
                className="mtn-powder-alerts mtn-powder-alerts--done"
                ref={done}
                tabIndex={-1}
                style={{ minHeight: formHeight.current }}
            >
                <span className="mtn-powder-alerts__check">
                    <Icon name="check" />
                </span>
                <p className="mtn-powder-alerts__done-title">
                    {t("powderAlerts.doneTitle")}
                </p>
                <p className="mtn-powder-alerts__done-text">
                    {t.parts("powderAlerts.doneText", {
                        number: (
                            <strong
                                key="number"
                                className="mtn-powder-alerts__number"
                            >
                                {status.number}
                            </strong>
                        ),
                    })}
                </p>
                <p className="mtn-powder-alerts__summary">
                    <Icon name="snowflake" />
                    <span>
                        {t.parts("powderAlerts.summary", {
                            amount: (
                                <span key="amount">
                                    <span data-mtn-unit="metric">
                                        {depthText(metric, "metric", locale)}
                                    </span>
                                    <span data-mtn-unit="imperial">
                                        {depthText(
                                            imperial,
                                            "imperial",
                                            locale
                                        )}
                                    </span>
                                </span>
                            ),
                        })}
                    </span>
                </p>
                <button
                    type="button"
                    className="mtn-powder-alerts__again"
                    onClick={() => {
                        setPhone("");
                        setStatus({ state: "idle" });
                    }}
                >
                    {t("powderAlerts.again")}
                </button>
            </div>
        );
    }

    const sending = status.state === "sending";
    return (
        <form
            className="mtn-powder-alerts"
            data-tone={tone}
            onSubmit={submit}
            ref={form}
        >
            <div className="mtn-powder-alerts__field">
                <div className="mtn-powder-alerts__label-row">
                    <p
                        className="mtn-powder-alerts__label"
                        id={`${id}-threshold`}
                    >
                        {t("powderAlerts.thresholdLabel")}
                    </p>
                    {switchable ? (
                        <UnitSwitcher
                            defaultUnits={defaultUnits}
                            measure="depth"
                            messages={messages}
                            locale={locale}
                        />
                    ) : null}
                </div>
                <div
                    className="mtn-powder-alerts__options"
                    role="radiogroup"
                    aria-labelledby={`${id}-threshold`}
                >
                    {thresholds.map(({ value, metric, imperial }) => (
                        <label
                            key={value}
                            className="mtn-powder-alerts__option"
                        >
                            <input
                                type="radio"
                                name={`${id}-amount`}
                                value={value}
                                checked={threshold === value}
                                onChange={() => setThreshold(value)}
                            />
                            <span data-mtn-unit="metric">
                                {depthText(metric, "metric", locale)}
                            </span>
                            <span data-mtn-unit="imperial">
                                {depthText(imperial, "imperial", locale)}
                            </span>
                        </label>
                    ))}
                </div>
            </div>

            <div className="mtn-powder-alerts__field">
                <label
                    className="mtn-powder-alerts__label"
                    htmlFor={`${id}-phone`}
                >
                    {t("powderAlerts.phoneLabel")}
                </label>
                <div className="mtn-powder-alerts__phone">
                    {countries.length > 1 ? (
                        <select
                            aria-label={t("powderAlerts.countryLabel")}
                            value={country}
                            onFocus={prepare}
                            onChange={(event) => {
                                countryChosen.current = true;
                                setCountry(event.target.value);
                            }}
                        >
                            {countries.map(({ iso, dial }) => (
                                <option key={iso} value={iso}>
                                    {`${iso} +${dial}`}
                                </option>
                            ))}
                        </select>
                    ) : (
                        // One country: its code, with nothing to choose
                        <span className="mtn-powder-alerts__dial">
                            +{countries[0].dial}
                        </span>
                    )}
                    <input
                        id={`${id}-phone`}
                        type="tel"
                        inputMode="tel"
                        autoComplete="tel-national"
                        placeholder={
                            country === "US" || country === "CA"
                                ? "(555) 123-4567"
                                : undefined
                        }
                        value={phone}
                        onFocus={prepare}
                        onChange={(event) => {
                            const { value, selectionStart } = event.target;
                            // Only while typing at the end, so the caret
                            // doesn't jump when fixing a digit mid-number,
                            // and deleting a space or dash isn't undone.
                            const typing =
                                value.length > phone.length &&
                                selectionStart === value.length;
                            setPhone(
                                formatter && typing
                                    ? formatter.formatPhone(country, value)
                                    : value
                            );
                        }}
                        required
                    />
                </div>
            </div>

            {/* Consent to the texts, unchecked to start, saying how often,
                what it costs, how to stop and whose policy applies. */}
            <label className="mtn-powder-alerts__consent">
                <input type="checkbox" required />
                <span>
                    {t.parts("powderAlerts.consent", {
                        resort: resortName,
                        privacy: (
                            <a
                                key="privacy"
                                href={privacyPolicyUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                            >
                                {t("powderAlerts.privacy")}
                            </a>
                        ),
                    })}
                </span>
            </label>

            {status.state === "failed" ? (
                // Keyed by attempt, so the same error is announced again.
                <p
                    key={status.attempt}
                    className="mtn-powder-alerts__error"
                    role="alert"
                >
                    {t(SIGNUP_ERRORS[status.outcome])}
                </p>
            ) : null}

            <button type="submit" className="mtn-button" disabled={sending}>
                {t(sending ? "powderAlerts.submitting" : "powderAlerts.submit")}
            </button>
        </form>
    );
}
