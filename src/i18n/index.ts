/**
 * MtnCMS's wording on the public site, in each language it has. Pages in
 * any other language read English, with dates and numbers still formatted
 * for their locale.
 */

import { de } from "./de.ts";
import { en } from "./en.ts";
import { es } from "./es.ts";
import { fr } from "./fr.ts";
import { it } from "./it.ts";
import { LANGUAGES } from "./languages.ts";
import {
    createTranslator,
    type Messages,
    type Translator,
} from "./translator.ts";

export {
    createTranslator,
    type MessageKey,
    type MessageParams,
    type Messages,
    type PluralKey,
    type Says,
    type Translator,
} from "./translator.ts";

const DICTIONARIES: Record<(typeof LANGUAGES)[number], Messages> = {
    en,
    fr,
    de,
    it,
    es,
};

export { LANGUAGES };

/** A locale's messages: its language's, or English. */
export function messagesFor(locale: string): Messages {
    const language = locale.split("-")[0]!.toLowerCase();
    return DICTIONARIES[language] ?? en;
}

/** A translator for a page in `locale`, e.g. "fr-CA". */
export function translator(locale: string): Translator {
    return createTranslator(locale, messagesFor(locale));
}
