import type {
    CollectionBeforeOperationHook,
    CollectionConfig,
    FieldHook,
} from "payload";

import { anyone, managers, scoped } from "../access.ts";
import { ADMIN_GROUPS } from "../admin/groups.ts";
import { FONT_TYPE_BY_EXTENSION, FONT_TYPES } from "../render/fonts.ts";
import { titleFromFilename } from "./documents.ts";
import { cacheUploads } from "./shared.ts";

export const FONTS_COLLECTION = "fonts";

const nameFromFile: FieldHook = ({ value, data, req }) =>
    value ||
    titleFromFilename(
        String(
            req.file?.name ?? (data as { filename?: string })?.filename ?? ""
        )
    ) ||
    value;

/**
 * Browsers often don't know a font file's type (macOS has none for .woff2)
 * and send it as `application/octet-stream`, which Payload would save and
 * then reject. Payload checks the file's contents too, so its extension
 * can be trusted here.
 */
export const fontTypeFromExtension: CollectionBeforeOperationHook = ({
    req,
}) => {
    const file = req.file;
    if (!file || FONT_TYPES.includes(file.mimetype)) return;
    const extension = file.name.split(".").pop()?.toLowerCase() ?? "";
    const type = FONT_TYPE_BY_EXTENSION[extension];
    if (type) file.mimetype = type;
};

/**
 * A resort's own font files, for Site settings' theme to use in place of a
 * bundled font.
 */
export function createFonts(staticDir?: string): CollectionConfig {
    return {
        slug: FONTS_COLLECTION,
        labels: { singular: "Font", plural: "Fonts" },
        admin: {
            group: ADMIN_GROUPS.files,
            useAsTitle: "name",
            defaultColumns: ["name", "filename", "updatedAt"],
        },
        access: {
            read: scoped(anyone),
            create: scoped(managers),
            update: scoped(managers),
            delete: scoped(managers),
        },
        hooks: { beforeOperation: [fontTypeFromExtension] },
        upload: {
            // The extensions too: the file picker takes this list, and
            // greys out files whose type the browser doesn't know.
            mimeTypes: [
                ...FONT_TYPES,
                ...Object.keys(FONT_TYPE_BY_EXTENSION).map(
                    (extension) => `.${extension}`
                ),
            ],
            modifyResponseHeaders: cacheUploads,
            ...(staticDir ? { staticDir } : {}),
        },
        fields: [
            {
                name: "name",
                type: "text",
                required: true,
                hooks: { beforeValidate: [nameFromFile] },
                admin: {
                    description: "Leave empty to use the file's name.",
                },
            },
        ],
    };
}
