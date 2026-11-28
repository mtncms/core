import type {
    LocalizationConfigWithLabels,
    PayloadRequest,
    TypedLocale,
} from "payload";

import {
    resolveResort,
    type ResolvedOptions,
    type ResortContext,
} from "./options.ts";
import { perRequest } from "./perRequest.ts";
import { findSettings, SITE_LANGUAGES_KEY, SITE_SETTINGS } from "./settings.ts";
import { contentLanguages, languageOf, localizePath } from "./routing.ts";

export { languageOf };

/** Each language's name in itself, as editors and visitors pick it. */
export const LANGUAGE_NAMES: Record<string, string> = {
    en: "English",
    fr: "Français",
    de: "Deutsch",
    it: "Italiano",
    es: "Español",
};

/**
 * Payload's localization: a locale per content language, the site's own
 * the default. Untranslated text falls back to it. Editors see only the
 * languages the site publishes in.
 */
export function localization(
    options: Pick<ResolvedOptions, "locale">
): LocalizationConfigWithLabels {
    return {
        // All of them, so a site turns one on in Site settings without a
        // migration.
        locales: contentLanguages(options.locale).map((code) => ({
            code,
            label: LANGUAGE_NAMES[code] ?? code,
        })),
        defaultLocale: languageOf(options.locale),
        fallback: true,
        // The resort's own language first: the admin's browser takes the
        // first as the resort's own (`OldAddressRedirectField`), which on a
        // deployment serving several isn't the config's default. Payload
        // asks for each locale list it shows or validates: read once a
        // request (a save of the settings reads them again).
        filterAvailableLocales: async ({ req, locales }) => {
            const published = await perRequest(req, SITE_LANGUAGES_KEY, () =>
                siteLanguages(req)
            );
            return published.flatMap(
                (code) => locales.find((locale) => locale.code === code) ?? []
            );
        },
    };
}

/**
 * The resort's own language, whose pages are at the site's root: its
 * directory's, on a deployment serving several resorts, else the site's
 * (localization's default).
 */
export async function ownLanguage(context: ResortContext): Promise<string> {
    const { localization } = context.payload.config;
    const { locale } = await resolveResort(context);
    return locale
        ? languageOf(locale)
        : localization
          ? localization.defaultLocale
          : "en";
}

/**
 * The languages the site publishes in, its own first.
 */
export async function siteLanguages(context: ResortContext): Promise<string[]> {
    const own = await ownLanguage(context);
    const settings = await findSettings<{ languages?: string[] | null }>(
        context,
        SITE_SETTINGS,
        { depth: 0 }
    );
    const others = (settings.languages ?? []).filter((code) => code !== own);
    return [own, ...others];
}

/**
 * A path on the site in the language an editor is working in, e.g. for
 * the admin's preview of a French draft: "/fr/plan-des-pistes".
 */
export async function editorPath(
    req: PayloadRequest,
    path: string
): Promise<string> {
    if (!req.payload.config.localization) return path;
    const own = await ownLanguage(req);
    const language =
        req.locale && req.locale !== "all" ? String(req.locale) : own;
    return localizePath(path, language, own);
}

/**
 * The languages, of `languages`, a document is published in, from its
 * `_status` read in every locale. Payload keeps a status for each
 * language when the collection has translated fields, and a document is
 * published in each separately: one shows in a language once it's
 * translated and published in it. A single status is for every
 * language; a collection without drafts has none, and is always
 * published.
 */
export function publishedLanguages(
    status: unknown,
    languages: readonly string[]
): string[] {
    if (status == null) return [...languages];
    if (typeof status === "string") {
        return status === "published" ? [...languages] : [];
    }
    if (typeof status !== "object") return [];
    const statuses = status as Record<string, unknown>;
    return languages.filter((language) => statuses[language] === "published");
}

/**
 * Makes a local API call that passes `req` in a locale of its own, then
 * puts the request's locale back. Payload sets the locale a call is given
 * on the request it's passed, so a hook's lookup in another language
 * would otherwise carry on the save it's made from in that language: a
 * French edit saved as English.
 */
export async function inLocale<T>(
    req: PayloadRequest,
    call: () => Promise<T>
): Promise<T> {
    const { locale, fallbackLocale } = req;
    try {
        return await call();
    } finally {
        req.locale = locale;
        req.fallbackLocale = fallbackLocale;
    }
}

/**
 * A language as a Payload locale. Core can't depend on a site's generated
 * types, where `TypedLocale` lists its locales; casting is safe because
 * every content language is one (see `localization`).
 */
export function asLocale(language: string): TypedLocale {
    return language as TypedLocale;
}
