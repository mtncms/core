"use client";

import {
    FieldDescription,
    FieldError,
    FieldLabel,
    fieldBaseClass,
    mergeFieldStyles,
    ReactSelect,
    useField,
    useTranslation,
} from "@payloadcms/ui";
import type { SelectFieldClientProps } from "payload";
import type { ReactNode } from "react";

import { labelIn } from "../i18n/admin/index.ts";

import "./MarkedSelect.css";

type Props = Pick<SelectFieldClientProps, "field" | "path" | "readOnly"> & {
    /** What goes before each option's label: a swatch, an icon. */
    mark: (value: string) => ReactNode;
    isClearable?: boolean;
    /** Options left out of the menu, unless one is already selected. */
    hidden?: (value: string) => boolean;
};

/**
 * A select field whose options each show a mark before their label, in the
 * selected value and in the menu. The swatch and icon selects build on it.
 * Laid out as Payload's own select (`SelectInput`), which can't draw marks.
 */
export function MarkedSelect({
    field,
    path,
    readOnly,
    mark,
    isClearable = false,
    hidden,
}: Props) {
    const { language } = useTranslation().i18n;
    const { value, setValue, showError } = useField<string>({
        potentiallyStalePath: path,
    });

    const options = field.options.map((option) =>
        typeof option === "string"
            ? { label: option, value: option }
            : { label: labelIn(option.label, language), value: option.value }
    );
    const selected = options.find((option) => option.value === value);
    const id = `field-${path.replace(/\./g, "__")}`;

    return (
        <div
            className={[
                fieldBaseClass,
                "select",
                "mtn-marked-select",
                showError && "error",
                readOnly && "read-only",
            ]
                .filter(Boolean)
                .join(" ")}
            style={mergeFieldStyles(field)}
        >
            <FieldLabel
                htmlFor={id}
                label={field.label}
                localized={field.localized}
                path={path}
                required={field.required}
            />
            <div className={`${fieldBaseClass}__wrap`}>
                <FieldError path={path} showError={showError} />
                <ReactSelect
                    inputId={id}
                    disabled={readOnly}
                    isClearable={isClearable}
                    options={options.filter(
                        (option) =>
                            option === selected || !hidden?.(option.value)
                    )}
                    value={selected}
                    showError={showError}
                    onChange={(option) => {
                        const chosen = Array.isArray(option)
                            ? option[0]
                            : option;
                        setValue(chosen?.value ?? null);
                    }}
                    formatOptionLabel={(option) => (
                        <span className="mtn-marked-select__option">
                            {mark(String(option.value))}
                            {String(option.label)}
                        </span>
                    )}
                />
                <FieldDescription
                    description={field.admin?.description}
                    path={path}
                />
            </div>
        </div>
    );
}
