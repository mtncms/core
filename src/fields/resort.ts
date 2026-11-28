import {
    NotFound,
    type Access,
    type CollectionBeforeOperationHook,
    type CollectionConfig,
    type CollectionSlug,
    type Config,
    type Field,
    type FieldHook,
    type PayloadRequest,
    type RichTextField,
    type TextField,
    type TypedLocale,
    type Where,
} from "payload";

import { authenticated, scoped } from "../access.ts";
import { getOptions, resolveResort, type ResortContext } from "../options.ts";

/** The field every resort's own document has: whose it is. */
export const RESORT_FIELD = "resort";

/**
 * The resort's slug, set by the server when the document is made and never
 * changed: whatever a request sends is ignored. Hidden, as editors only
 * ever work on their own resort's documents. A new document is always the
 * request's resort's, a duplicate too, whatever its original's says.
 */
const stampResort: FieldHook = async ({ operation, originalDoc, req }) =>
    (operation !== "create" &&
        (originalDoc as { resort?: string | null } | undefined)?.resort) ||
    (await resolveResort(req)).slug;

export const resortField: TextField = {
    name: RESORT_FIELD,
    type: "text",
    index: true,
    admin: { hidden: true },
    hooks: { beforeChange: [stampResort] },
};

/**
 * Makes a collection's documents each belong to a resort: the `resort`
 * field, and `unique` fields unique within a resort rather than across
 * them. Uploads' filenames are too, and on a deployment serving several
 * resorts each resort's files go in a folder of its own.
 */
export function withResort(
    collection: CollectionConfig,
    unique: readonly string[] = []
): CollectionConfig {
    const fields = collection.fields.map((field): Field =>
        "name" in field && unique.includes(field.name)
            ? ({ ...field, unique: false, index: true } as Field)
            : field
    );
    const resortCollection: CollectionConfig = {
        ...collection,
        access: {
            ...collection.access,
            validate: validateInResort(collection),
        },
        fields: [...fields, resortField],
        hooks: {
            ...collection.hooks,
            beforeOperation: [
                resortGuard,
                ...(collection.hooks?.beforeOperation ?? []),
            ],
        },
        indexes: [
            ...(collection.indexes ?? []),
            ...unique.map((name) => ({
                fields: [RESORT_FIELD, name],
                unique: true,
            })),
        ],
    };
    if (!collection.upload) return resortCollection;
    return {
        ...resortCollection,
        upload: {
            ...(collection.upload === true ? {} : collection.upload),
            filenameCompoundIndex: ["filename", RESORT_FIELD],
        },
        hooks: {
            ...resortCollection.hooks,
            beforeOperation: [
                ...(resortCollection.hooks?.beforeOperation ?? []),
                resortFolder,
            ],
        },
    };
}

/**
 * Lets a relationship or upload field in `fields` point only at the
 * request's resort's documents, where it can point at a collection in
 * `owned`. Payload only checks that a related document exists when the
 * field has `filterOptions`; with them it looks it up through the
 * request, whose resort guard doesn't find another resort's. A field's
 * own `filterOptions` already do. Goes into groups, rows, tabs, arrays
 * and blocks; rich text's images and relationship cards are checked by
 * `ownRichTextReferences()`, its links by the editor itself.
 */
export function withOwnReferences(
    fields: Field[],
    owned: ReadonlySet<string>
): Field[] {
    return fields.map((field): Field => {
        switch (field.type) {
            case "relationship":
            case "upload": {
                const targets = [field.relationTo].flat() as string[];
                if (field.filterOptions || !targets.some((t) => owned.has(t)))
                    return field;
                return { ...field, filterOptions: () => true } as Field;
            }
            case "richText":
                return ownRichTextReferences(field, owned);
            case "tabs":
                return {
                    ...field,
                    tabs: field.tabs.map((tab) => ({
                        ...tab,
                        fields: withOwnReferences(tab.fields, owned),
                    })),
                };
            case "blocks":
                return {
                    ...field,
                    // A slug is a block in the config's `blocks`, done there.
                    blocks: field.blocks.map((block) =>
                        typeof block === "string"
                            ? block
                            : {
                                  ...block,
                                  fields: withOwnReferences(
                                      block.fields,
                                      owned
                                  ),
                              }
                    ),
                };
            case "array":
            case "collapsible":
            case "group":
            case "row":
                return {
                    ...field,
                    fields: withOwnReferences(field.fields, owned),
                } as Field;
            default:
                return field;
        }
    });
}

type Validate = (value: unknown, options: unknown) => unknown;

/** Rich text's nodes that point at a document by its collection and ID. */
const REFERENCE_NODES = new Set(["upload", "relationship"]);

/**
 * A rich text field whose images and relationship cards can only be the
 * resort's own documents, ones that exist. The editor checks an image's
 * or card's ID looks like one, but not that its document exists, so after
 * its own checks (or the field's), each collection's documents are looked
 * up through the request, whose resort guard doesn't find another
 * resort's.
 */
function ownRichTextReferences(
    field: RichTextField,
    owned: ReadonlySet<string>
): RichTextField {
    const own = field.validate as Validate | undefined;
    const validate: Validate = async (value, options) => {
        const opts = options as {
            editor?: { validate?: Validate };
            event?: string;
            overrideAccess?: boolean;
            req: PayloadRequest;
        };
        const result = own
            ? await own(value, options)
            : await opts.editor?.validate?.(value, options);
        if (result !== undefined && result !== true) return result;
        // As Payload's relationships: no lookups while the editor types.
        if (opts.event === "onChange") return true;
        const wanted = new Map<string, Set<number | string>>();
        for (const { relationTo, id } of richTextReferences(value)) {
            if (!owned.has(relationTo)) continue;
            wanted.set(
                relationTo,
                (wanted.get(relationTo) ?? new Set()).add(id)
            );
        }
        for (const [collection, ids] of wanted) {
            const { totalDocs } = await opts.req.payload.count({
                collection: collection as CollectionSlug,
                where: { id: { in: [...ids] } },
                overrideAccess: opts.overrideAccess ?? false,
                req: opts.req,
            });
            if (totalDocs < ids.size) {
                return "An image or card in the text is no longer there. Remove it, or choose it again.";
            }
        }
        return true;
    };
    return { ...field, validate: validate as RichTextField["validate"] };
}

/** The documents rich text's images and relationship cards point at. */
export function richTextReferences(
    value: unknown
): { relationTo: string; id: number | string }[] {
    const found: { relationTo: string; id: number | string }[] = [];
    const visit = (node: unknown) => {
        if (!node || typeof node !== "object") return;
        const {
            type,
            relationTo,
            value: ref,
            children,
        } = node as {
            type?: string;
            relationTo?: unknown;
            value?: unknown;
            children?: unknown;
        };
        if (
            type &&
            REFERENCE_NODES.has(type) &&
            typeof relationTo === "string"
        ) {
            // Saved as the ID; an older or populated one as the document.
            const id =
                ref && typeof ref === "object"
                    ? (ref as { id?: unknown }).id
                    : ref;
            if (typeof id === "number" || typeof id === "string") {
                found.push({ relationTo, id });
            }
        }
        if (Array.isArray(children)) children.forEach(visit);
    };
    visit((value as { root?: unknown } | null | undefined)?.root);
    return found;
}

/** Operations whose `where` is the documents they reach. */
const QUERIES = new Set([
    "read",
    "count",
    "readDistinct",
    "update",
    "delete",
    "findVersions",
    "countVersions",
]);

/** Operations on a collection's versions, by the names Payload uses. */
const ON_VERSIONS = new Set([
    "findVersions",
    "findVersionByID",
    "countVersions",
    "restoreVersion",
]);

/**
 * Whether an operation is on a collection's versions rather than its
 * documents. Payload tells hooks `findVersions` and `findVersionByID` are
 * "read", as `find` and `findByID` are; only those two pass `joins`.
 * Payload means to pass hooks their own names instead (a TODO in its
 * `buildBeforeOperation`), which `ON_VERSIONS` has ready.
 */
function onVersions(operation: string, args: object): boolean {
    return (
        ON_VERSIONS.has(operation) ||
        (operation === "read" && !("joins" in args))
    );
}

/**
 * Keeps every operation, on a deployment serving several resorts, to the
 * request's resort's documents: a query only reaches them, and one
 * document by ID that isn't theirs is not found. Applies whether or not
 * the operation checks access (the local API doesn't, by default), so no
 * call can reach another resort's documents by forgetting to.
 * A request whose resort isn't known is refused (`resolveResort()`).
 */
export const resortGuard: CollectionBeforeOperationHook = async ({
    args,
    collection,
    operation,
    req,
}) => {
    const resort = await resortWhere(req);
    if (!resort) return args;
    // A duplicate is a create from another document, read by its ID.
    const { duplicateFromID } = args as { duplicateFromID?: number | string };
    if (operation === "create" && duplicateFromID == null) return args;
    const versions = onVersions(operation, args);
    const own: Where = versions
        ? { [`version.${RESORT_FIELD}`]: resort[RESORT_FIELD]! }
        : resort;
    const { id = duplicateFromID, where } = args as {
        id?: number | string;
        where?: Where;
    };
    if (id != null) {
        const mine: Where = { and: [{ id: { equals: id } }, own] };
        const found = versions
            ? (
                  await req.payload.db.findVersions({
                      collection: collection.slug,
                      where: mine,
                      limit: 1,
                      pagination: false,
                      req,
                  })
              ).docs.length > 0
            : Boolean(
                  await req.payload.db.findOne({
                      collection: collection.slug,
                      where: mine,
                      req,
                  })
              );
        if (!found) throw new NotFound(req.t);
        return args;
    }
    if (!QUERIES.has(operation)) return args;
    return { ...args, where: where ? { and: [where, own] } : own };
};

/**
 * The collection's `validate` access (Payload's default: its `update`
 * access), kept to the request's resort's documents. Payload's validate
 * operation (`POST /api/<collection>/<id>/validate`, which the admin's
 * Publish button calls) runs no `beforeOperation` hooks, so `resortGuard`
 * never sees it, but it does add an access rule's condition to the query
 * that reads the document. Without an ID (a new document's form), there's
 * nothing to read, and a condition would refuse it.
 */
function validateInResort(collection: CollectionConfig): Access {
    const validate =
        collection.access?.validate ??
        collection.access?.update ??
        authenticated;
    return scoped(async (args) => {
        const allowed = await validate(args);
        if (!allowed || args.id == null) return allowed;
        const resort = await resortWhere(args.req);
        if (!resort) return allowed;
        return allowed === true ? resort : { and: [allowed, resort] };
    });
}

/**
 * A file uploaded on a deployment serving several resorts goes in its
 * resort's folder when its storage keeps a `prefix` (Payload's cloud
 * storage plugins): the resort's `storageFolder` ahead of the collection's,
 * e.g. 1b9d…/images, or else one named for its slug within the
 * collection's, e.g. images/summit-peak. Set before Payload picks a free
 * filename, which it does within the prefix.
 *
 * The storage plugin puts a folder outside the collection's within it, so
 * `storageFolder` needs a storage without collection folders (an empty
 * `prefix`).
 *
 * Nobody else sets it: the storage plugin keeps a prefix a request sends
 * only within the collection's folder, so a document could point at
 * another resort's file, and deleting it would delete theirs.
 */
const resortFolder: CollectionBeforeOperationHook = async ({
    args,
    collection,
    operation,
    req,
}) => {
    if (operation !== "create" && operation !== "update") return args;
    if (!getOptions(req.payload.config).resorts) return args;
    if (
        !collection.fields.some(
            (field) => "name" in field && field.name === "prefix"
        )
    ) {
        return args;
    }
    if (operation === "update" && !req.file) {
        // Without a new file, the document keeps the folder it has.
        if (!args.data || !("prefix" in args.data)) return args;
        const { prefix: _ignored, ...data } = args.data;
        return { ...args, data };
    }
    return {
        ...args,
        data: { ...args.data, prefix: await uploadFolder(req, collection) },
    };
};

/** The folder `resortFolder` puts the request's resort's files in. */
async function uploadFolder(
    req: PayloadRequest,
    collection: Pick<CollectionConfig, "slug" | "fields">
): Promise<string> {
    const prefix = collection.fields.find(
        (field) => "name" in field && field.name === "prefix"
    );
    // The storage plugin's default prefix is the collection's folder; a
    // storage without one (for `storageFolder`) still has a folder for
    // each collection, named for it.
    const folder =
        (prefix &&
        "defaultValue" in prefix &&
        typeof prefix.defaultValue === "string"
            ? prefix.defaultValue
            : "") || collection.slug;
    const { slug, storageFolder } = await resolveResort(req);
    const folders = storageFolder ? [storageFolder, folder] : [folder, slug];
    return folders.filter(Boolean).join("/");
}

/**
 * Puts a file an editor's browser uploads straight to the storage (its
 * adapter's `clientUploads`) in its resort's folder, as `resortFolder`
 * does one sent through Payload. Such a file's key is signed before the
 * document is saved, with the folder the browser asks for, and the
 * document then takes the signed one: without this, an editor could put a
 * file in another resort's folder. Both ways a browser uploads: in one
 * request (`generate`) and in parts, for a large file (`segmented`, whose
 * upload session keeps the folder the browser asked for until `initiate`
 * signs it). Runs on the config after the storage adapters, which add the
 * signing (`upload.uploadInstructions`).
 */
export function resortUploadFolders<T extends Config>(config: T): T {
    if (!getOptions(config).resorts) return config;
    return {
        ...config,
        collections: config.collections?.map((collection) => {
            const instructions =
                typeof collection.upload === "object"
                    ? collection.upload.uploadInstructions
                    : undefined;
            if (
                !instructions ||
                !collection.hooks?.beforeOperation?.includes(resortFolder)
            ) {
                return collection;
            }
            const generate: typeof instructions.generate = async (args) =>
                instructions.generate({
                    ...args,
                    docPrefix: await uploadFolder(args.req, collection),
                });
            const { segmented } = instructions;
            return {
                ...collection,
                upload: {
                    ...(collection.upload as object),
                    uploadInstructions: {
                        ...instructions,
                        generate,
                        ...(segmented && {
                            segmented: {
                                ...segmented,
                                initiate: async (args) =>
                                    segmented.initiate({
                                        ...args,
                                        docPrefix: await uploadFolder(
                                            args.req,
                                            collection
                                        ),
                                    }),
                            },
                        }),
                    },
                },
            };
        }),
    };
}

/**
 * The condition for the resort's own documents. None on a deployment with
 * one resort: its documents are all there is, whatever their `resort` says
 * (a site that adds MtnManager later changes its slug).
 */
export async function resortWhere(
    context: ResortContext
): Promise<Where | undefined> {
    if (!getOptions(context.payload.config).resorts) return undefined;
    const { slug } = await resolveResort(context);
    return { [RESORT_FIELD]: { equals: slug } };
}

/** `where`, within the resort's own documents. */
export async function inResort(
    context: ResortContext,
    where: Where
): Promise<Where> {
    const resort = await resortWhere(context);
    return resort ? { and: [where, resort] } : where;
}

/**
 * Whether another of the resort's documents in `collection` has `value` in
 * `field` (in the request's language, for a translated one): what a unique
 * index would check, for fields no index can cover with the resort.
 */
export async function takenInResort(
    req: PayloadRequest,
    {
        collection,
        field,
        value,
        id,
    }: {
        collection: string;
        field: string;
        value: unknown;
        id?: number | string;
    }
): Promise<boolean> {
    const conditions: Where[] = [{ [field]: { equals: value } }];
    if (id != null) conditions.push({ id: { not_equals: id } });
    const { totalDocs } = await req.payload.count({
        overrideAccess: true,
        collection: collection as CollectionSlug,
        where: await inResort(req, { and: conditions }),
        // A translated field in the language being saved.
        locale:
            req.locale && req.locale !== "all"
                ? (req.locale as TypedLocale)
                : undefined,
        req,
    });
    return totalDocs > 0;
}
