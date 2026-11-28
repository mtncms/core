import type { Block, Config, Field, Tab } from "payload";
import { formatLabels, toWords } from "payload/shared";

import { adminLabel, adminText } from "../i18n/admin/index.ts";

/** What a label or description becomes: a string in each language. */
type Translate = (english: string) => unknown;

type Loose = Record<string, unknown>;

/**
 * The admin in the editor's language. MtnCMS's labels, descriptions and
 * options are written in English; this gives each one its translations
 * (see `i18n/admin`), including the labels Payload makes from field names,
 * and translates validation messages as they're shown.
 */
export function translateAdmin(config: Config): Config {
    return walkConfig(config, adminLabel);
}

/** Every English string `translateAdmin` translates, for its tests. */
export function adminStrings(config: Config): Set<string> {
    const strings = new Set<string>();
    walkConfig(config, (english) => {
        strings.add(english);
        return english;
    });
    return strings;
}

function walkConfig(config: Config, t: Translate): Config {
    return {
        ...config,
        collections: config.collections?.map((collection) => ({
            ...collection,
            labels: labels(
                collection.labels ?? formatLabels(collection.slug),
                t
            ),
            admin: admin(collection.admin, t),
            fields: fields(collection.fields, t),
        })) as Config["collections"],
        globals: config.globals?.map((global) => ({
            ...global,
            label: text(global.label ?? toWords(global.slug), t),
            admin: admin(global.admin, t),
            fields: fields(global.fields, t),
        })) as Config["globals"],
        blocks: config.blocks?.map((block) => walkBlock(block, t)),
    };
}

function fields(list: Field[], t: Translate): Field[] {
    return list.map((field) => walkField(field, t));
}

function walkField(field: Field, t: Translate): Field {
    const loose = field as Loose;
    // Never shown, in the admin or the API.
    if (loose.hidden === true) return field;
    const name = typeof loose.name === "string" ? loose.name : undefined;
    const out: Loose = { ...loose };

    // As Payload labels it: from its name, unless it has a label (or false).
    // A UI field's own component draws it, without one.
    const label =
        loose.label === undefined && name && field.type !== "ui"
            ? toWords(name)
            : loose.label;
    if (label !== undefined) out.label = text(label, t);

    if (loose.admin) out.admin = admin(loose.admin as Loose, t);
    if (Array.isArray(loose.options)) {
        out.options = loose.options.map((option: unknown) =>
            option && typeof option === "object"
                ? { ...option, label: text((option as Loose).label, t) }
                : option
        );
    }
    if (field.type === "array" || field.type === "blocks") {
        out.labels = labels(
            (loose.labels as Loose | undefined) ?? formatLabels(name ?? ""),
            t
        );
    }
    if (Array.isArray(loose.fields)) out.fields = fields(loose.fields, t);
    if (field.type === "tabs") {
        out.tabs = field.tabs.map((tab) => walkTab(tab, t));
    }
    if (field.type === "blocks" && field.blocks) {
        // A slug names one of the config's blocks, translated there.
        out.blocks = field.blocks.map((block) =>
            typeof block === "string" ? block : walkBlock(block, t)
        );
    }
    if (typeof loose.validate === "function") {
        out.validate = translatedValidate(loose.validate as Validate);
    }
    return out as Field;
}

function walkTab(tab: Tab, t: Translate): Tab {
    const loose = tab as Loose;
    const label =
        loose.label === undefined && typeof loose.name === "string"
            ? toWords(loose.name)
            : loose.label;
    return {
        ...tab,
        ...(label !== undefined && { label: text(label, t) }),
        ...(typeof loose.description === "string" && {
            description: t(loose.description),
        }),
        fields: fields(tab.fields, t),
    } as Tab;
}

function walkBlock(block: Block, t: Translate): Block {
    return {
        ...block,
        labels: labels(block.labels ?? formatLabels(block.slug), t),
        admin: admin(block.admin as Loose | undefined, t),
        fields: fields(block.fields, t),
    } as Block;
}

/** The admin options with words in them: a group, description or placeholder. */
function admin<T>(options: T, t: Translate): T {
    if (!options) return options;
    const out: Loose = { ...(options as Loose) };
    for (const key of ["group", "description", "placeholder"]) {
        if (typeof out[key] === "string") out[key] = t(out[key]);
    }
    return out as T;
}

function labels<T>(value: T, t: Translate): T {
    if (!value || typeof value !== "object") return value;
    const { singular, plural } = value as Loose;
    return {
        ...value,
        singular: text(singular, t),
        plural: text(plural, t),
    } as T;
}

function text(value: unknown, t: Translate): unknown {
    return typeof value === "string" && value ? t(value) : value;
}

type Validate = (value: unknown, options: unknown) => unknown;

/** A validation message in the language the editor is working in. */
function translatedValidate(validate: Validate): Validate {
    return (value, options) => {
        const language = (options as { req?: { i18n?: { language?: string } } })
            ?.req?.i18n?.language;
        const message = (result: unknown) =>
            typeof result === "string" ? adminText(language, result) : result;
        const result = validate(value, options);
        return result instanceof Promise
            ? result.then(message)
            : message(result);
    };
}
