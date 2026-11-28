import type { CollectionConfig, FieldHook } from "payload";

import { anyone, editors, scoped } from "../access.ts";
import { ADMIN_GROUPS } from "../admin/groups.ts";
import { cacheUploads } from "./shared.ts";
import { revalidateContent, revalidateDeletedContent } from "../revalidate.ts";

export const DOCUMENTS_COLLECTION = "documents";

/** Files people download or open rather than see on the page. */
export const DOCUMENT_TYPES = [
    "application/pdf",
    "application/msword",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "application/vnd.ms-excel",
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "application/vnd.ms-powerpoint",
    "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    "text/plain",
    "text/csv",
    "application/zip",
    // E.g. a full-size trail map to open, not an image on the page.
    "image/*",
];

/** "Ski-Patrol-Waiver_2025.pdf" → "Ski Patrol Waiver 2025" */
export function titleFromFilename(filename: string): string {
    return filename
        .replace(/\.[a-z0-9]+$/i, "")
        .replace(/[-_]+/g, " ")
        .trim();
}

const titleFromFile: FieldHook = ({ value, data, req }) =>
    value ||
    titleFromFilename(
        String(
            req.file?.name ?? (data as { filename?: string })?.filename ?? ""
        )
    ) ||
    value;

/**
 * PDFs and other files that links point at: trail maps, waivers,
 * menus. Kept apart from Images, whose files are shown on pages (with alt
 * text and resized copies).
 */
export function createDocuments(staticDir?: string): CollectionConfig {
    return {
        slug: DOCUMENTS_COLLECTION,
        labels: { singular: "Document", plural: "Documents" },
        admin: {
            group: ADMIN_GROUPS.files,
            useAsTitle: "title",
            defaultColumns: ["title", "filename", "updatedAt", "updatedBy"],
            enableRichTextLink: true,
        },
        access: {
            read: scoped(anyone),
            create: scoped(editors),
            update: scoped(editors),
            delete: scoped(editors),
        },
        // Links to a document, from any page or the header, follow a new
        // file or go when it's deleted.
        hooks: {
            afterChange: [revalidateContent],
            afterDelete: [revalidateDeletedContent],
        },
        upload: {
            mimeTypes: DOCUMENT_TYPES,
            modifyResponseHeaders: cacheUploads,
            ...(staticDir ? { staticDir } : {}),
        },
        fields: [
            {
                name: "title",
                type: "text",
                localized: true,
                required: true,
                hooks: { beforeValidate: [titleFromFile] },
                admin: {
                    description: "Leave empty to use the file's name.",
                },
            },
        ],
    };
}
