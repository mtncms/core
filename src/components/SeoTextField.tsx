"use client";

import {
    FieldLabel,
    Pill,
    TextareaInput,
    TextInput,
    useField,
    useFormFields,
    useTranslation,
} from "@payloadcms/ui";
import type { TextFieldClientProps } from "payload";
import type { CSSProperties } from "react";

import { adminText } from "../i18n/admin/index.ts";
import {
    LENGTHS,
    lengthStatus,
    type Kind,
    type LengthStatus,
} from "./seoLength.ts";

import "./SeoField.css";

type Props = Omit<TextFieldClientProps, "field"> & {
    field: TextFieldClientProps["field"];
    kind: Kind;
};

const TIPS: Record<Kind, { tip: string; href: string }> = {
    title: {
        tip: "plugin-seo:lengthTipTitle",
        href: "https://developers.google.com/search/docs/advanced/appearance/title-link#page-titles",
    },
    description: {
        tip: "plugin-seo:lengthTipDescription",
        href: "https://developers.google.com/search/docs/advanced/appearance/snippet#meta-descriptions",
    },
};

/** The document's own fields the site uses when the SEO one is empty. */
const FALLBACKS: Record<Kind, { name: string; english: string }[]> = {
    title: [{ name: "title", english: "Uses the title" }],
    description: [
        { name: "excerpt", english: "Uses the excerpt" },
        { name: "summary", english: "Uses the summary" },
    ],
};

const BAR_COLORS: Record<LengthStatus["pillStyle"], string> = {
    "light-gray": "var(--color-icon-tertiary)",
    warning: "var(--color-icon-warning)",
    success: "var(--color-icon-success)",
};

/**
 * The SEO plugin's title or description field, with a calmer length
 * indicator (see `lengthStatus()`) and no Auto-generate, which would only
 * copy in what an empty field already uses.
 */
export function SeoTextField({
    field,
    kind,
    path: pathFromProps,
    readOnly,
}: Props) {
    const { t: payloadT, i18n } = useTranslation();
    const t = payloadT as (
        key: string,
        params?: Record<string, unknown>
    ) => string;
    const {
        customComponents: { AfterInput, BeforeInput, Label } = {},
        errorMessage,
        path,
        setValue,
        showError,
        value,
    } = useField<string>({ potentiallyStalePath: pathFromProps });

    const fallback = useFormFields(([fields]) =>
        FALLBACKS[kind].find(({ name }) => {
            const own = fields[name]?.value;
            return typeof own === "string" && own.trim() !== "";
        })
    );

    const lengths = {
        minLength: field.minLength || LENGTHS[kind].minLength,
        maxLength: field.maxLength || LENGTHS[kind].maxLength,
    };
    const length = value?.length ?? 0;
    const status = lengthStatus(length, lengths, Boolean(fallback));

    const Input = kind === "title" ? TextInput : TextareaInput;
    const count = t("plugin-seo:characterCount", {
        current: length,
        ...lengths,
    });
    let detail: string;
    if (status.label === "automatic" && fallback) {
        detail = adminText(i18n.language, fallback.english);
    } else if (length < lengths.minLength) {
        detail = `${count}${t("plugin-seo:charactersToGo", {
            characters: lengths.minLength - length,
        })}`;
    } else if (length <= lengths.maxLength) {
        detail = `${count}${t("plugin-seo:charactersLeftOver", {
            characters: lengths.maxLength - length,
        })}`;
    } else {
        detail = `${count}${t("plugin-seo:charactersTooMany", {
            characters: length - lengths.maxLength,
        })}`;
    }

    return (
        <div className="field-type mtn-seo-field" data-seo-field={kind}>
            <div className="mtn-seo-field__header">
                <div className="mtn-seo-field__label">
                    {Label ?? (
                        <FieldLabel
                            label={field.label}
                            localized={field.localized}
                            path={path}
                            required={field.required}
                        />
                    )}
                </div>
                <div className="mtn-seo-field__tip">
                    {t(TIPS[kind].tip, lengths)}
                    <a
                        href={TIPS[kind].href}
                        rel="noopener noreferrer"
                        target="_blank"
                    >
                        {t("plugin-seo:bestPractices")}
                    </a>
                    .
                </div>
            </div>
            <Input
                AfterInput={AfterInput}
                BeforeInput={BeforeInput}
                Error={errorMessage}
                onChange={setValue}
                path={path}
                readOnly={readOnly}
                required={field.required}
                showError={showError}
                value={value}
            />
            <div
                className="mtn-seo-field__status"
                data-seo-length={status.label}
            >
                <Pill pillStyle={status.pillStyle} size="small">
                    {status.label === "automatic"
                        ? adminText(i18n.language, "Automatic")
                        : t(`plugin-seo:${status.label}`)}
                </Pill>
                <small>{detail}</small>
                <div
                    className="mtn-seo-field__bar"
                    style={
                        {
                            "--mtn-seo-progress": status.progress,
                            "--mtn-seo-bar": BAR_COLORS[status.pillStyle],
                        } as CSSProperties
                    }
                />
            </div>
        </div>
    );
}
