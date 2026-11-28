"use client";

import {
    FieldDescription,
    FieldError,
    FieldLabel,
    fieldBaseClass,
    mergeFieldStyles,
    ReactSelect,
    useConfig,
    useField,
    useLocale,
    useTranslation,
} from "@payloadcms/ui";
import type { ReactSelectOption } from "@payloadcms/ui";
import type { TextFieldClientProps } from "payload";
import { useEffect, useMemo, useState } from "react";

import { adminText } from "../i18n/admin/index.ts";

type Props = TextFieldClientProps & {
    /** The sibling relationship field that holds the chosen amenity. */
    amenityField: string;
};

type Amenity = { id: number | string; title: string };

/**
 * One field for where something happens: pick one of the resort's amenities, or
 * type a location. It writes the amenity to the (hidden) relationship field
 * beside it, and typed text to this one; choosing one clears the other.
 */
export function LocationField({ amenityField, field, path, readOnly }: Props) {
    const location = useField<string>({ potentiallyStalePath: path });
    const amenityPath = path.replace(/[^.]+$/, amenityField);
    const amenity = useField<number | string | { id: number | string }>({
        path: amenityPath,
    });
    const {
        config: { serverURL, routes },
    } = useConfig();
    const locale = useLocale()?.code;
    const { language } = useTranslation().i18n;
    const [amenities, setAmenities] = useState<Amenity[]>();

    useEffect(() => {
        const controller = new AbortController();
        const query = new URLSearchParams({
            depth: "0",
            pagination: "false",
            sort: "title",
            draft: "true",
            "select[title]": "true",
            ...(locale ? { locale } : {}),
        });
        fetch(`${serverURL}${routes.api}/amenities?${query}`, {
            credentials: "include",
            signal: controller.signal,
        })
            .then(async (response) => {
                if (!response.ok) throw new Error(`HTTP ${response.status}`);
                const body = (await response.json()) as { docs?: Amenity[] };
                setAmenities(body.docs ?? []);
            })
            .catch(() => {
                // Typing a location still works without the list.
                if (!controller.signal.aborted) setAmenities([]);
            });
        return () => controller.abort();
    }, [serverURL, routes.api, locale]);

    const amenityId =
        amenity.value && typeof amenity.value === "object"
            ? amenity.value.id
            : amenity.value;

    const options = useMemo(
        () =>
            (amenities ?? []).map((doc) => ({
                label: doc.title,
                value: `amenity:${doc.id}`,
            })),
        [amenities]
    );
    const [input, setInput] = useState("");
    const text = input.trim();
    const typedOption = text
        ? {
              label: adminText(language, 'Use "{text}"', { text }),
              value: `text:${text}`,
          }
        : undefined;

    let value: ReactSelectOption | undefined;
    if (amenityId != null && amenityId !== "") {
        value = options.find(
            (option) => option.value === `amenity:${amenityId}`
        ) ?? {
            label: amenities
                ? adminText(language, "Missing: {value}", {
                      value: String(amenityId),
                  })
                : adminText(language, "Loading…"),
            value: `amenity:${amenityId}`,
        };
    } else if (location.value) {
        value = { label: location.value, value: `text:${location.value}` };
    }

    const choose = (selected: string | undefined) => {
        if (selected?.startsWith("amenity:")) {
            const id = selected.slice("amenity:".length);
            const doc = amenities?.find((p) => String(p.id) === id);
            amenity.setValue(doc?.id ?? id);
            location.setValue(null);
        } else if (selected?.startsWith("text:")) {
            amenity.setValue(null);
            location.setValue(selected.slice("text:".length));
        } else {
            amenity.setValue(null);
            location.setValue(null);
        }
    };

    // Leaving the field with text typed keeps it: the amenity with that name,
    // or the text itself.
    const commit = () => {
        if (!text) return;
        const match = amenities?.find(
            (p) => p.title.toLowerCase() === text.toLowerCase()
        );
        choose(match ? `amenity:${match.id}` : `text:${text}`);
    };

    const id = `field-${path.replace(/\./g, "__")}`;

    return (
        <div
            className={[
                fieldBaseClass,
                "select",
                location.showError && "error",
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
            />
            <div className={`${fieldBaseClass}__wrap`}>
                <FieldError path={path} showError={location.showError} />
                <ReactSelect
                    inputId={id}
                    disabled={readOnly}
                    isLoading={!amenities}
                    isClearable
                    showError={location.showError}
                    placeholder={adminText(
                        language,
                        "Choose an amenity or type a location"
                    )}
                    options={typedOption ? [...options, typedOption] : options}
                    value={value}
                    onChange={(option) => {
                        const selected = Array.isArray(option)
                            ? option[0]
                            : option;
                        choose(selected?.value as string | undefined);
                    }}
                    onInputChange={(
                        next: string,
                        meta?: { action: string }
                    ) => {
                        if (meta?.action === "input-blur") commit();
                        setInput(meta?.action === "input-change" ? next : "");
                    }}
                />
                <FieldDescription
                    description={field.admin?.description}
                    path={path}
                />
            </div>
        </div>
    );
}
