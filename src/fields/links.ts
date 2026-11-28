import type {
    ArrayField,
    CollectionSlug,
    Field,
    GroupField,
    RadioField,
} from "payload";

import { DOCUMENTS_COLLECTION } from "../collections/documents.ts";
import { isLinkUrl } from "../render/links.ts";

export { isLinkUrl };

/**
 * The collections whose documents have their own pages on the site, so
 * links can point at them rather than at a typed path. Amenities are there
 * whatever the source, so the database doesn't depend on it; without
 * them there are none to choose.
 */
export function linkableCollections(): CollectionSlug[] {
    return [
        "pages",
        "news",
        "events",
        "amenities",
        "programs",
        "jobs",
    ] as CollectionSlug[];
}

/** What a link points at: a document on the site, or a typed URL. */
export type LinkType = "reference" | "custom";

const LINK_TYPES: RadioField["options"] = [
    { label: "Page on this site", value: "reference" },
    { label: "URL", value: "custom" },
];

/**
 * A link's fields, to place beside its label: whether it points at a
 * document or a URL, and the one it points at. Besides `linkTo`, a link can
 * point at an uploaded document, e.g. a PDF menu.
 */
export function linkFields(
    linkTo: CollectionSlug[],
    {
        required = true,
        types = LINK_TYPES,
        defaultType = "reference",
    }: {
        /** Optional links may be left empty, e.g. a document's button. */
        required?: boolean;
        types?: RadioField["options"];
        defaultType?: string;
    } = {}
): Field[] {
    return [
        {
            name: "type",
            type: "radio",
            label: "Link to",
            defaultValue: defaultType,
            options: types,
            admin: { layout: "horizontal" },
        },
        {
            name: "reference",
            type: "relationship",
            label: "Page",
            relationTo: [...linkTo, DOCUMENTS_COLLECTION as CollectionSlug],
            maxDepth: 1,
            validate: (value: unknown, { siblingData }: Sibling) =>
                !required ||
                siblingData.type !== "reference" ||
                Boolean(value) ||
                "Choose the page to link to.",
            hooks: { beforeChange: [keepIf("reference")] },
            admin: {
                condition: (_, siblingData) =>
                    siblingData?.type === "reference",
            },
        },
        {
            name: "url",
            type: "text",
            label: "URL",
            validate: (
                value: string | null | undefined,
                { siblingData }: Sibling
            ) =>
                siblingData.type !== "custom" ||
                (!value ? !required || "Enter a URL." : isLinkUrl(value)) ||
                "Use a full https:// URL, a path like /conditions, or a mailto: or tel: link.",
            hooks: { beforeChange: [keepIf("custom")] },
            admin: {
                condition: (_, siblingData) => siblingData?.type === "custom",
            },
        },
    ];
}

type Sibling = { siblingData: { type?: string | null } };

/** Whether a link's fields say where it goes: its page, or its URL. */
export function linkHasDestination(link: {
    type?: string | null;
    reference?: unknown;
    url?: string | null;
}): boolean {
    return Boolean(link.type === "custom" ? link.url : link.reference);
}

/** Clears the field a link's type doesn't use, so a stale value can't linger. */
function keepIf(type: LinkType) {
    return ({
        value,
        siblingData,
    }: {
        value?: unknown;
        siblingData: { type?: string | null };
    }) => (siblingData.type === type ? value : null);
}

/** A short list of buttons, e.g. "Buy tickets" and "Conditions". */
export function links(
    linkTo: CollectionSlug[],
    options: { name?: string; maxRows?: number } = {}
) {
    return {
        name: options.name ?? "links",
        type: "array",
        maxRows: options.maxRows ?? 2,
        fields: [
            { name: "label", type: "text", required: true, localized: true },
            ...linkFields(linkTo),
        ],
    } satisfies ArrayField;
}

interface ButtonLinkOptions {
    name?: string;
    label?: string;
    description?: string;
    defaultType?: LinkType;
}

/**
 * One optional button on a document, e.g. "Book a table". These usually
 * lead off the site, to a store or booking system, so they start as URLs
 * unless `defaultType` says otherwise.
 */
export function buttonLink(
    linkTo: CollectionSlug[],
    {
        name = "link",
        label,
        description,
        defaultType = "custom",
    }: ButtonLinkOptions = {}
) {
    return {
        name,
        type: "group",
        label,
        ...(description && { admin: { description } }),
        fields: [
            { name: "label", type: "text", localized: true },
            ...linkFields(linkTo, { required: false, defaultType }),
        ],
    } satisfies GroupField;
}
