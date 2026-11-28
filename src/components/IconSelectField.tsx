"use client";

import type { SelectFieldClientProps } from "payload";

import { Icon, isIconName } from "../render/icons.tsx";
import { MarkedSelect } from "./MarkedSelect.tsx";

/** A select of the theme's icons, each option drawn as the site draws it. */
export function IconSelectField({
    field,
    path,
    readOnly,
}: SelectFieldClientProps) {
    return (
        <MarkedSelect
            field={field}
            path={path}
            readOnly={readOnly}
            isClearable={!field.required}
            mark={(value) =>
                isIconName(value) ? (
                    <Icon name={value} className="mtn-icon-option" />
                ) : null
            }
        />
    );
}
