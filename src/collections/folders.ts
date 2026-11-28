import { createFolderField, type CollectionConfig, type Field } from "payload";

import { editors, scoped } from "../access.ts";

export const FOLDERS_COLLECTION = "folders";

/**
 * Folders editors sort uploads into: one tree, shared by Media and
 * Documents, so a trail map's image and its PDF can sit together. They
 * only organize the admin: a file's address and where storage keeps it
 * stay the same whichever folder it's in.
 */
export function createFolders(): CollectionConfig {
    return {
        slug: FOLDERS_COLLECTION,
        labels: { singular: "Folder", plural: "Folders" },
        // Not in the nav: Payload gives the tree a tab of its own.
        admin: { useAsTitle: "name", group: false },
        // Only editors see folders; visitors have no use for their names.
        access: {
            read: scoped(editors),
            create: scoped(editors),
            update: scoped(editors),
            delete: scoped(editors),
        },
        folders: true,
        // Its own parent field, rather than the one Payload adds after the
        // plugin, so a folder can't be put in another resort's either
        // (`withOwnReferences()`).
        fields: [{ name: "name", type: "text", required: true }, folderField()],
    };
}

/** The field that puts a document in a folder, chosen from its header. */
export function folderField(): Field {
    return createFolderField({
        relationTo: FOLDERS_COLLECTION as never,
        label: "Folder",
    });
}
