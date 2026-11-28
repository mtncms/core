"use client";

import {
    Banner,
    mergeFieldStyles,
    SelectInput,
    useConfig,
    useField,
    useFormFields,
    useTranslation,
} from "@payloadcms/ui";
import type { TextFieldClientProps } from "payload";
import { useEffect, useMemo, useRef, useState } from "react";

import { ENTITY_LABELS, isEntityType } from "../data/entities.ts";
import type { EntityOption, EntityType } from "../data/types.ts";
import { adminLabel, adminText } from "../i18n/admin/index.ts";

type Props = TextFieldClientProps & {
    /** The type to pick from, or… */
    entityType?: EntityType;
    /** …the field on the block around this list that says. */
    typeFrom?: string;
};

type Load =
    | { state: "loading" }
    | { state: "loaded"; entities: EntityOption[] }
    | { state: "error"; message: string };

const LOADING: Load = { state: "loading" };

/** Picks a lift, run, lodge… from the resort's live data. */
export function EntityPickerField({
    entityType,
    typeFrom,
    field,
    path: givenPath,
    readOnly,
}: Props) {
    const { value, setValue, showError, path } = useField<string>({
        potentiallyStalePath: givenPath,
    });
    // From `layout.0.items.1.entity` to `layout.0.kind`.
    const blockType = useFormFields(([fields]) =>
        typeFrom
            ? fields[[...path.split(".").slice(0, -3), typeFrom].join(".")]
                  ?.value
            : undefined
    );
    const type =
        entityType ?? (isEntityType(blockType) ? blockType : undefined);
    const {
        config: { serverURL, routes },
    } = useConfig();
    // Kept with its type, so another type's list is never shown.
    const [loaded, setLoaded] = useState<{ type: EntityType; load: Load }>();
    const load = loaded && loaded.type === type ? loaded.load : LOADING;
    const { language } = useTranslation().i18n;

    // An ID means nothing once the block is for another type.
    const previousType = useRef(type);
    useEffect(() => {
        if (previousType.current === type) return;
        previousType.current = type;
        setValue(null);
    }, [type, setValue]);

    useEffect(() => {
        if (!type) return;
        const controller = new AbortController();
        fetch(`${serverURL}${routes.api}/mtncms/entities/${type}`, {
            credentials: "include",
            signal: controller.signal,
        })
            .then(async (response) => {
                const body = (await response.json()) as {
                    entities?: EntityOption[];
                    error?: string;
                };
                if (!response.ok || !body.entities) {
                    throw new Error(body.error ?? `HTTP ${response.status}`);
                }
                setLoaded({
                    type,
                    load: { state: "loaded", entities: body.entities },
                });
            })
            .catch((error: Error) => {
                if (!controller.signal.aborted) {
                    setLoaded({
                        type,
                        load: { state: "error", message: error.message },
                    });
                }
            });
        return () => controller.abort();
    }, [serverURL, routes.api, type]);

    const entities = useMemo(
        () => (load.state === "loaded" ? load.entities : []),
        [load]
    );
    const missing =
        load.state === "loaded" &&
        Boolean(value) &&
        !entities.some((entity) => entity.value === value);

    const options = useMemo(
        () =>
            missing && value
                ? [
                      ...entities,
                      {
                          label: adminText(language, "Missing: {value}", {
                              value,
                          }),
                          value,
                      },
                  ]
                : entities,
        [entities, missing, language, value]
    );

    return (
        <div className="field-type" style={mergeFieldStyles(field)}>
            {load.state === "error" ? (
                <Banner type="danger">
                    {adminText(language, "Couldn't load the list: {message}", {
                        message: load.message,
                    })}
                </Banner>
            ) : null}
            {missing ? (
                <Banner type="default">
                    {adminText(
                        language,
                        "This one no longer exists in the resort's data, so it won't show on the site. Pick another one."
                    )}
                </Banner>
            ) : null}
            <SelectInput
                name={field.name}
                path={path}
                // Named after the block's type, when that decides it.
                label={
                    typeFrom && type
                        ? adminLabel(ENTITY_LABELS[type])
                        : field.label
                }
                required={field.required}
                readOnly={readOnly || load.state === "loading"}
                showError={showError}
                isClearable={!field.required}
                placeholder={
                    load.state === "loading"
                        ? adminText(language, "Loading…")
                        : adminText(language, "Choose one")
                }
                options={options}
                value={value ?? undefined}
                onChange={(option) => {
                    const selected = Array.isArray(option) ? option[0] : option;
                    setValue(selected?.value ?? null);
                }}
            />
        </div>
    );
}
