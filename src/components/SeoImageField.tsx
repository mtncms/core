"use client";

import {
    FieldLabel,
    Pill,
    RenderCustomComponent,
    UploadInput,
    useConfig,
    useField,
    useFormFields,
    useTranslation,
} from "@payloadcms/ui";
import type { CollectionSlug, UploadFieldClientProps } from "payload";

import { adminText } from "../i18n/admin/index.ts";

import "./SeoField.css";

type Props = UploadFieldClientProps;

type Id = number | string;

/**
 * The SEO plugin's image field, with a grey "Automatic" instead of a red
 * "No image" when it's empty: the site then shares the document's own
 * image, or the site's sharing image. There's no Auto-generate, which
 * would only copy in the document's image.
 */
export function SeoImageField({ field, path: pathFromProps, readOnly }: Props) {
    const { t: payloadT, i18n } = useTranslation();
    const t = payloadT as (key: string) => string;
    const {
        config: {
            routes: { api },
            serverURL,
        },
        getEntityConfig,
    } = useConfig();
    const {
        customComponents: { Error, Label } = {},
        filterOptions,
        path,
        setValue,
        showError,
        value,
    } = useField<Id | null>({ potentiallyStalePath: pathFromProps });
    const ownImage = useFormFields(([fields]) => Boolean(fields.image?.value));
    const relationTo = field.relationTo as CollectionSlug;

    return (
        <div className="field-type mtn-seo-field" data-seo-field="image">
            <div className="mtn-seo-field__header">
                <div className="mtn-seo-field__label">
                    <RenderCustomComponent
                        CustomComponent={Label}
                        Fallback={
                            <FieldLabel
                                label={field.label}
                                localized={field.localized}
                                path={path}
                                required={field.required}
                            />
                        }
                    />
                </div>
            </div>
            <UploadInput
                allowCreate={field.admin?.allowCreate !== false}
                api={api}
                collection={getEntityConfig({ collectionSlug: relationTo })}
                Error={Error}
                filterOptions={filterOptions}
                onChange={(incoming: unknown) => {
                    if (incoming && typeof incoming === "object") {
                        setValue((incoming as { id: Id }).id);
                    } else {
                        setValue((incoming as Id | null) ?? null);
                    }
                }}
                path={path}
                readOnly={readOnly}
                relationTo={relationTo}
                required={field.required}
                serverURL={serverURL}
                showError={showError}
                value={value ?? undefined}
            />
            <div
                className="mtn-seo-field__status"
                data-seo-image={value ? "good" : "automatic"}
            >
                {value ? (
                    <Pill pillStyle="success" size="small">
                        {t("plugin-seo:good")}
                    </Pill>
                ) : (
                    <>
                        <Pill pillStyle="light-gray" size="small">
                            {adminText(i18n.language, "Automatic")}
                        </Pill>
                        <small>
                            {adminText(
                                i18n.language,
                                ownImage
                                    ? "Uses the image"
                                    : "Uses the site's sharing image"
                            )}
                        </small>
                    </>
                )}
            </div>
        </div>
    );
}
