"use client";

import {
    Button,
    mergeFieldStyles,
    TextInput,
    useField,
    useFormFields,
    useTranslation,
} from "@payloadcms/ui";
import type { TextFieldClientProps } from "payload";
import type { CSSProperties } from "react";

import { adminText, labelIn } from "../i18n/admin/index.ts";
import {
    contrastWarnings,
    DEFAULT_COLORS,
    fullHex,
    HEX_COLOR,
    TEXT_CONTRAST,
    type ContrastWarning,
    type ThemeColorField,
} from "../render/color.ts";

import "./ColorField.css";

/** The theme's color fields, whose pairs the warnings check. */
const THEME_FIELDS = [
    ...Object.keys(DEFAULT_COLORS),
    "navColor",
] as ThemeColorField[];

type Props = TextFieldClientProps & {
    defaultColor: string;
    /** A sibling color field this one follows while empty, and its label. */
    defaultFrom?: { name: string; label: string };
};

/**
 * A hex color: Payload's text input, with a swatch before it that opens the
 * browser's color picker. Empty, it shows the theme's default, which the
 * site then uses. Below it, a note for each place the site puts text in or
 * on it that wouldn't read; a note, not an error, so a brand color can
 * still be saved.
 */
export function ColorField({
    defaultColor: themeDefault,
    defaultFrom,
    field,
    path,
    readOnly,
}: Props) {
    const { language } = useTranslation().i18n;
    const t = (english: string, params?: Record<string, string>) =>
        adminText(language, english, params);
    const followedName = defaultFrom && t(defaultFrom.label);
    const { value, setValue, showError } = useField<string>({
        potentiallyStalePath: path,
    });
    const followed = useFormFields(([fields]) => {
        if (!defaultFrom) return undefined;
        const sibling = path.split(".").slice(0, -1);
        const value = fields[[...sibling, defaultFrom.name].join(".")]?.value;
        return typeof value === "string" ? value : undefined;
    });
    // The theme's colors as the form has them, joined so the selector's
    // result compares equal while none changes.
    const themeValues = useFormFields(([fields]) => {
        const sibling = path.split(".").slice(0, -1);
        return THEME_FIELDS.map((name) => {
            const value = fields[[...sibling, name].join(".")]?.value;
            return typeof value === "string" ? value : "";
        }).join(" ");
    });
    const warnings = contrastWarnings(
        field.name as ThemeColorField,
        Object.fromEntries(
            themeValues
                .split(" ")
                .map((value, index) => [THEME_FIELDS[index], value])
        )
    );
    const defaultColor =
        followed && HEX_COLOR.test(followed) ? followed : themeDefault;
    const shown = value && HEX_COLOR.test(value) ? value : defaultColor;

    return (
        <TextInput
            className="mtn-color-field"
            path={path}
            label={field.label}
            localized={field.localized}
            required={field.required}
            description={field.admin?.description}
            readOnly={readOnly}
            showError={showError}
            placeholder={defaultColor}
            htmlAttributes={{ autoComplete: "off" }}
            hasMany={false}
            value={value ?? ""}
            onChange={(event) => setValue(event.target.value.trim() || null)}
            style={mergeFieldStyles(field)}
            BeforeInput={
                <label
                    className="mtn-color-field__swatch"
                    title={readOnly ? undefined : t("Pick a color")}
                    style={
                        { "--mtn-color-field-swatch": shown } as CSSProperties
                    }
                >
                    <input
                        type="color"
                        aria-label={t("Pick a color: {name}", {
                            name: labelIn(field.label, language),
                        })}
                        disabled={readOnly}
                        value={fullHex(shown)}
                        onChange={(event) => setValue(event.target.value)}
                    />
                </label>
            }
            AfterInput={
                <>
                    <span className="mtn-color-field__default">
                        {value ? (
                            <Button
                                buttonStyle="ghost"
                                size="medium"
                                margin={false}
                                disabled={readOnly}
                                onClick={() => setValue(null)}
                                tooltip={
                                    followedName
                                        ? t("Back to {name}, {color}", {
                                              name: followedName,
                                              color: defaultColor,
                                          })
                                        : t("Back to the default, {color}", {
                                              color: defaultColor,
                                          })
                                }
                            >
                                {t("Reset")}
                            </Button>
                        ) : followedName ? (
                            t("Same as {name}", { name: followedName })
                        ) : (
                            t("Default")
                        )}
                    </span>
                    {warnings.length ? (
                        <ul
                            className="mtn-color-field__warnings"
                            aria-live="polite"
                        >
                            {warnings.map((warning) => (
                                <li key={warning.use}>
                                    {warningText(warning, language, t)}
                                </li>
                            ))}
                        </ul>
                    ) : null}
                </>
            }
        />
    );
}

/** "Text on this color: 3.6:1. Aim for at least 4.5:1 …", in `language`. */
function warningText(
    { use, ratio, shade }: ContrastWarning,
    language: string,
    t: (english: string, params?: Record<string, string>) => string
): string {
    const format = new Intl.NumberFormat(language, {
        minimumFractionDigits: 1,
        maximumFractionDigits: 1,
    });
    const params = {
        use: t(use),
        // Rounded down, so a pair just short of the aim never shows it.
        ratio: format.format(Math.floor(ratio * 10) / 10),
        aim: format.format(TEXT_CONTRAST),
    };
    return shade === "darker"
        ? t(
              "{use}: {ratio}:1. Aim for at least {aim}:1, with a slightly darker shade.",
              params
          )
        : shade === "lighter"
          ? t(
                "{use}: {ratio}:1. Aim for at least {aim}:1, with a slightly lighter shade.",
                params
            )
          : t("{use}: {ratio}:1. Aim for at least {aim}:1.", params);
}
