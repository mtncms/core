"use client";

import {
    CheckboxField,
    useConfig,
    useDocumentInfo,
    useFormFields,
    useLocale,
    useTranslation,
} from "@payloadcms/ui";
import type { CheckboxFieldClientProps } from "payload";
import { useEffect, useState } from "react";

import { adminText } from "../i18n/admin/index.ts";

type Props = CheckboxFieldClientProps & {
    /** What comes before the slug in the page's address, e.g. "/news/". */
    prefix: string;
};

/**
 * Offers a redirect from a published page's address while the editor is
 * changing its slug. Hidden otherwise; the redirect is made on publishing.
 */
export function OldAddressRedirectField({
    prefix,
    field,
    path,
    ...props
}: Props) {
    const { language } = useTranslation().i18n;
    const {
        config: { serverURL, routes, localization },
    } = useConfig();
    const { id, collectionSlug, hasPublishedDoc, data } = useDocumentInfo();
    const locale = useLocale()?.code;
    const slug = useFormFields(([fields]) => fields.slug?.value);
    const [published, setPublished] = useState<string>();

    useEffect(() => {
        setPublished(undefined);
        if (id == null || !collectionSlug || !hasPublishedDoc) return;
        const controller = new AbortController();
        const query = new URLSearchParams({
            depth: "0",
            draft: "false",
            "select[slug]": "true",
            "select[_status]": "true",
            // Its own: a page not published in this language yet would
            // show the site's own language's slug and status.
            ...(locale ? { locale, "fallback-locale": "none" } : {}),
        });
        fetch(`${serverURL}${routes.api}/${collectionSlug}/${id}?${query}`, {
            credentials: "include",
            signal: controller.signal,
        })
            .then(async (response) => {
                if (!response.ok) return;
                const doc = (await response.json()) as {
                    slug?: unknown;
                    _status?: unknown;
                };
                if (
                    doc._status === "published" &&
                    typeof doc.slug === "string"
                ) {
                    setPublished(doc.slug);
                }
            })
            .catch(() => {
                // No offer, then; the redirect is still made on publishing.
            });
        return () => controller.abort();
    }, [
        serverURL,
        routes.api,
        collectionSlug,
        id,
        hasPublishedDoc,
        locale,
        data?.updatedAt,
    ]);

    if (!published || typeof slug !== "string" || !slug || slug === published) {
        return null;
    }
    // The resort's own language is at the site's root, and first among the
    // admin's languages (`filterAvailableLocales`); not the config's
    // default on a deployment serving several resorts.
    const own = localization
        ? (localization.locales[0]?.code ?? localization.defaultLocale)
        : undefined;
    const languagePrefix = own && locale && locale !== own ? `/${locale}` : "";
    const oldAddress = `${languagePrefix}${prefix}${published}`;
    return (
        <CheckboxField
            {...props}
            path={path}
            field={{
                ...field,
                admin: {
                    ...field.admin,
                    description: adminText(
                        language,
                        "Visitors to {address} go to the new address once you publish.",
                        { address: oldAddress }
                    ),
                },
            }}
        />
    );
}
