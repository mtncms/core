import type { TextField } from "payload";

import { ENTITY_LABELS } from "../data/entities.ts";
import type { EntityType } from "../data/types.ts";

interface CommonOptions {
    name: string;
    required?: boolean;
    admin?: TextField["admin"];
}

export type ResortEntityFieldOptions = CommonOptions &
    (
        | { entityType: EntityType; label?: string }
        | {
              /** The select on the block around this list that says which type. */
              typeFrom: string;
              label: string;
          }
    );

/**
 * A reference to something in the resort's data source (a lift, a lodge, a
 * trail map…). Stores the entity's ID; its live data is always read from
 * the source.
 */
export function resortEntity(options: ResortEntityFieldOptions): TextField {
    const { name, required, admin } = options;
    const type =
        "typeFrom" in options
            ? { typeFrom: options.typeFrom }
            : { entityType: options.entityType };
    return {
        name,
        type: "text",
        label:
            options.label ??
            ENTITY_LABELS[(options as { entityType: EntityType }).entityType],
        required,
        admin: {
            ...admin,
            components: {
                ...admin?.components,
                Field: {
                    path: "@mtncms/core/client#EntityPickerField",
                    clientProps: type,
                },
            },
        },
        custom: { mtncms: type },
    };
}
