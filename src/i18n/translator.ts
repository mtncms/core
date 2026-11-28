/**
 * Looks up MtnCMS's own wording. Safe in client components: it imports no
 * dictionaries, so a client component is handed only the messages it uses
 * (see `Translator.pick`).
 */

import type { en } from "./en.ts";

export type MessageKey = keyof typeof en;

/** Some or all of a language's messages. */
export type Messages<K extends MessageKey = MessageKey> = Record<K, string>;

export type MessageParams = Record<string, string | number>;

/**
 * A translator for one language. Returns the message for `key`, with
 * `{name}` placeholders filled from `params`; numbers are formatted for the
 * locale. Messages with counts come in `.one` and `.other` forms, picked by
 * `count()`.
 */
export interface Translator<K extends MessageKey = MessageKey> {
    (key: K, params?: MessageParams): string;
    /** The page's BCP 47 locale, for `Intl`. */
    readonly locale: string;
    /**
     * The `.one` or `.other` form of `key` for `count`, which fills
     * `{count}`.
     */
    count(key: PluralKey<K>, count: number, params?: MessageParams): string;
    /**
     * The message split around its placeholders, each replaced by its
     * value, e.g. a link: for rich text, where `params` would be strings.
     */
    parts<T>(key: K, values: Record<string, T>): (string | T)[];
    /** These messages, to hand to a client component. */
    pick<P extends K>(...keys: P[]): Messages<P>;
}

/**
 * What a function needs that says only a few messages: any translator
 * that has them.
 */
export type Says<K extends MessageKey> = ((
    key: K,
    params?: MessageParams
) => string) & { readonly locale: string };

/** Keys with `.one` and `.other` forms, without the suffix. */
export type PluralKey<K extends MessageKey> = {
    [Key in K]: Key extends `${infer Base}.one`
        ? `${Base}.other` extends K
            ? Base
            : never
        : never;
}[K];

const PLACEHOLDER = /\{(\w+)\}/g;

export function createTranslator<K extends MessageKey>(
    locale: string,
    messages: Messages<K>
): Translator<K> {
    const numbers = new Intl.NumberFormat(locale);
    let plurals: Intl.PluralRules | undefined;
    const fill = (template: string, params?: MessageParams) =>
        params
            ? template.replace(PLACEHOLDER, (match, name: string) => {
                  const value = params[name];
                  if (value == null) return match;
                  return typeof value === "number"
                      ? numbers.format(value)
                      : value;
              })
            : template;
    const t = ((key: K, params?: MessageParams) =>
        fill(messages[key] ?? key, params)) as Translator<K>;
    Object.defineProperties(t, {
        locale: { value: locale, enumerable: true },
        count: {
            value: (key: string, count: number, params?: MessageParams) => {
                plurals ??= new Intl.PluralRules(locale);
                const form = plurals.select(count) === "one" ? "one" : "other";
                return t(`${key}.${form}` as K, { ...params, count });
            },
        },
        parts: {
            value: <T>(key: K, values: Record<string, T>) =>
                (messages[key] ?? key)
                    .split(/\{(\w+)\}/)
                    .map((part, index) =>
                        index % 2 && part in values ? values[part]! : part
                    )
                    .filter((part) => part !== ""),
        },
        pick: {
            value: (...keys: K[]) =>
                Object.fromEntries(keys.map((key) => [key, messages[key]])),
        },
    });
    return t;
}
