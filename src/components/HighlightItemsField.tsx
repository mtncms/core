"use client";

import { ArrayField, useField, useFormFields } from "@payloadcms/ui";
import type { ArrayFieldClientProps } from "payload";

import {
    ENTITY_LABELS,
    HIGHLIGHTS,
    isHighlightKind,
} from "../data/entities.ts";
import { adminLabel } from "../i18n/admin/index.ts";

/**
 * The highlights block's list, named after the block's type ("Add Run"): one
 * list, so one set of tables, for every type. Payload's labels are fixed in
 * the config, so they're swapped here.
 */
export function HighlightItemsField(props: ArrayFieldClientProps) {
    const { field } = props;
    const { path } = useField({ potentiallyStalePath: props.path });
    const kind = useFormFields(
        ([fields]) => fields[path.replace(/[^.]+$/, "kind")]?.value
    );
    if (!isHighlightKind(kind)) return <ArrayField {...props} />;
    const plural = adminLabel(HIGHLIGHTS[kind].plural);
    return (
        <ArrayField
            {...props}
            field={{
                ...field,
                label: plural,
                labels: {
                    singular: adminLabel(ENTITY_LABELS[kind]),
                    plural,
                },
            }}
        />
    );
}
