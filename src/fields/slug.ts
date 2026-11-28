import type { PayloadRequest, TextField } from "payload";

import { takenInResort } from "./resort.ts";

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** "Après at the Summit Lodge!" → "apres-at-the-summit-lodge" */
export function slugify(value: string): string {
    return value
        .normalize("NFKD")
        .replace(/[̀-ͯ]/g, "")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "");
}

/**
 * The document's address. Filled in from the title when left empty, and
 * unique within its collection: each resort's, on a deployment serving
 * several. Checked when saving rather than by the database, which can't
 * index a translated field together with the resort.
 */
export function slugField(description: string): TextField {
    return {
        name: "slug",
        type: "text",
        // Translated, e.g. /fr/plan-des-pistes; unique in each language.
        localized: true,
        required: true,
        index: true,
        hooks: {
            beforeValidate: [
                ({ value, data }) =>
                    value ||
                    (typeof data?.title === "string"
                        ? slugify(data.title)
                        : value),
            ],
        },
        validate: async (
            value: string | null | undefined,
            {
                req,
                id,
                collectionSlug,
            }: {
                req: PayloadRequest;
                id?: number | string;
                collectionSlug?: string;
            }
        ) => {
            if (!value || !SLUG.test(value)) {
                return "Use lowercase letters, numbers and dashes, e.g. trail-map.";
            }
            const taken =
                collectionSlug &&
                req.locale !== "all" &&
                (await takenInResort(req, {
                    collection: collectionSlug,
                    field: "slug",
                    value,
                    id,
                }));
            return !taken || "This address is already taken. Choose another.";
        },
        admin: {
            position: "sidebar",
            description: `${description} Leave empty to make one from the title.`,
        },
    };
}
