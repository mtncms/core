/**
 * MtnCMS's admin in each language it has. Payload translates its own
 * interface; these translate MtnCMS's labels, descriptions, options and
 * messages, keyed by their English (see `en.ts`).
 */

import { de } from "./de.ts";
import { ADMIN_STRINGS, KEPT, type AdminString } from "./en.ts";
import { es } from "./es.ts";
import { fr } from "./fr.ts";
import { it } from "./it.ts";

export { ADMIN_STRINGS, KEPT, type AdminString };

export type AdminMessages = Record<AdminString, string>;

const TRANSLATIONS: Record<string, AdminMessages> = { fr, de, it, es };

const ENGLISH: ReadonlySet<string> = new Set(ADMIN_STRINGS);

/**
 * `english` in `language`, with its {placeholders} filled in. A language
 * MtnCMS doesn't have, or a string that isn't listed, reads in English.
 */
export function adminText(
    language: string | undefined,
    english: string,
    params: Record<string, string | number> = {}
): string {
    const dictionary = language ? TRANSLATIONS[language] : undefined;
    const message =
        (dictionary && ENGLISH.has(english)
            ? dictionary[english as AdminString]
            : undefined) ?? english;
    return message.replace(/\{(\w+)\}/g, (placeholder, name: string) =>
        name in params ? String(params[name]) : placeholder
    );
}

/**
 * A label or description in every language, as Payload takes them:
 * `{ en: "Background", fr: "Arrière-plan", … }`. One that reads the same
 * in each, or isn't listed, stays a string.
 */
export function adminLabel(english: string): string | Record<string, string> {
    if (!ENGLISH.has(english)) return english;
    return {
        en: english,
        ...Object.fromEntries(
            Object.entries(TRANSLATIONS).map(([language, dictionary]) => [
                language,
                dictionary[english as AdminString],
            ])
        ),
    };
}

/** A label from the config, as a client component gets it, in `language`. */
export function labelIn(label: unknown, language: string): string {
    if (typeof label === "string") return label;
    if (label && typeof label === "object") {
        const labels = label as Record<string, string>;
        return labels[language] ?? labels.en ?? "";
    }
    return "";
}
