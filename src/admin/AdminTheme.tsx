"use client";

import { useConfig, useLocale } from "@payloadcms/ui";
import type { ReactNode } from "react";

import "./theme.css";

/**
 * With only one language there's nothing to tell apart or switch to:
 * hides the language after each translated field's label ("— English")
 * and the header's language picker.
 */
const SINGLE_LANGUAGE = `.field-label .localized,.app-header__localizer{display:none}`;

/**
 * Loads MtnCMS's admin theme (./theme.css). A provider rather than a
 * stylesheet in the site's custom.css, so every site gets it from the
 * plugin's config, even one that replaces the Logo or Icon.
 *
 * It also gives the theme the content locale's code
 * (`--mtn-admin-locale-code`), which the header's language picker shows
 * in place of the language's name on a narrow screen: Payload's markup
 * carries only the name.
 *
 * And it hides the admin's language labels and picker when the resort
 * publishes in one language. The client config's locales are the
 * resort's languages (`filterAvailableLocales` in localization.ts), so
 * turning on a second one in Site settings brings them back.
 */
export function AdminTheme({ children }: { children: ReactNode }) {
    const code = useLocale()?.code;
    const { localization } = useConfig().config;
    const single = localization && localization.locales.length < 2;
    return (
        <>
            {code && (
                <style>{`:root{--mtn-admin-locale-code:${JSON.stringify(code)}}`}</style>
            )}
            {single && <style>{SINGLE_LANGUAGE}</style>}
            {children}
        </>
    );
}
