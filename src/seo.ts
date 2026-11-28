import { seoPlugin } from "@payloadcms/plugin-seo";
import type { CollectionSlug, Field, Plugin } from "payload";

import { editorPath } from "./localization.ts";
import { resolveResort, resolveSiteUrl } from "./options.ts";
import { documentHref } from "./render/links.ts";

/**
 * The title, description and image with MtnCMS's components, which read
 * an empty field as using the document's own rather than as an error (see
 * `SeoTextField` and `SeoImageField`).
 */
function withMtnCMSComponents(field: Field): Field {
    const component =
        (field.type === "text" || field.type === "textarea") &&
        (field.name === "title" || field.name === "description")
            ? {
                  path: "@mtncms/core/client#SeoTextField",
                  clientProps: { kind: field.name },
              }
            : field.type === "upload" && field.name === "image"
              ? {
                    path: "@mtncms/core/client#SeoImageField",
                }
              : undefined;
    if (!component) return field;
    return {
        ...field,
        admin: {
            ...field.admin,
            components: { ...field.admin?.components, Field: component },
        },
    } as Field;
}

/**
 * A search and sharing title, description and image on every document with
 * a page. Left empty, the site falls back to the document's own title,
 * excerpt or summary and image. There's no Auto-generate: it would only
 * copy those in, and a copy stops following them. `generateURL` is for the
 * search preview.
 */
export function seo(collections: CollectionSlug[], media: string): Plugin {
    return seoPlugin({
        collections,
        uploadsCollection: media as CollectionSlug,
        fields: ({ defaultFields }) => defaultFields.map(withMtnCMSComponents),
        generateURL: async ({ doc, collectionConfig, req }) => {
            const path = documentHref(collectionConfig?.slug, doc);
            if (!path) return "";
            const site = resolveSiteUrl({
                payload: req.payload,
                resort: await resolveResort(req),
            });
            return `${site}${await editorPath(req, path)}`;
        },
    });
}
