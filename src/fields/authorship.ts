import {
    createCreatedByField,
    createUpdatedByField,
    type CollectionConfig,
    type FieldAccess,
    type PolymorphicRelationshipField,
} from "payload";

/** Who made a document and who last changed it, for editors only. */
const editorsOnly: FieldAccess = ({ req }) => Boolean(req.user);

/**
 * Payload's own fields with the hooks that fill them in, shown in the
 * sidebar and as list columns with the editor's picture and name. Never
 * populated: the editor's account (their email, role) would otherwise be in
 * what a page renders from, with access overridden. The admin reads the
 * name and picture itself. Visitors' API requests don't see them.
 *
 * Their `relationTo` is left to Payload, which makes it every collection
 * with auth: an editor who signs in to another one can still save.
 */
function authorshipOverrides(): Partial<PolymorphicRelationshipField> {
    return {
        maxDepth: 0,
        access: { read: editorsOnly },
        admin: {
            hidden: false,
            readOnly: true,
            position: "sidebar",
            disabled: { bulkEdit: true },
            components: {
                Field: "@mtncms/core/client#AuthorField",
                Cell: "@mtncms/core/client#AuthorCell",
            },
        },
    };
}

/**
 * The collection with `createdBy` and `updatedBy`, unless it has its own.
 * Its versions, where it keeps them, each have the editor who saved them.
 */
export function withAuthorship(collection: CollectionConfig): CollectionConfig {
    const has = (name: string) =>
        collection.fields.some((f) => "name" in f && f.name === name);
    return {
        ...collection,
        authorship: true,
        fields: [
            ...collection.fields,
            ...(has("createdBy")
                ? []
                : [createCreatedByField({ overrides: authorshipOverrides() })]),
            ...(has("updatedBy")
                ? []
                : [createUpdatedByField({ overrides: authorshipOverrides() })]),
        ],
    };
}
