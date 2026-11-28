import {
    NotFound,
    type Access,
    type CollectionSlug,
    type Payload,
    type PayloadRequest,
} from "payload";

import { RESORT_FIELD } from "./fields/resort.ts";
import { getOptions } from "./options.ts";
import { perRequest } from "./perRequest.ts";

/** Payload's own collection of who is editing which document. */
const LOCKED_DOCUMENTS = "payload-locked-documents";

/**
 * Keeps document locks, on a deployment serving several resorts, to the
 * resort's own editors. Payload adds the collection itself, after plugins,
 * with any signed-in user allowed everything: one resort's editors could
 * list another's locks, or lock and unlock its documents. Its rows have no
 * resort, but each has the editor holding it, who does.
 *
 * The admin reads locks, unlocks a document and takes one over (the lock
 * becomes the editor's) through the REST API; it makes and keeps them
 * up to date through the database, which these rules don't reach. So the
 * database itself makes a lock only on a document of the holder's resort
 * (`lockOnlyInResort()`): Payload's form-state server function locks
 * whatever document ID the client names, without reading it, and a save
 * is refused while anyone else holds the newest lock.
 */
export function scopeLockedDocuments(payload: Payload): void {
    if (!getOptions(payload.config).resorts) return;
    const collection = payload.collections[LOCKED_DOCUMENTS as CollectionSlug];
    if (!collection) return;
    const heldInResort: Access = async ({ req }) =>
        req.user ? { "user.value": { in: await resortEditorIds(req) } } : false;
    collection.config.access = {
        ...collection.config.access,
        read: heldInResort,
        delete: heldInResort,
        create: () => false,
        // Taking a lock over, and nothing else: it becomes the editor's.
        update: async (args) => {
            const user = (args.data as { user?: { value?: unknown } })?.user;
            const onlyUser = Object.keys(args.data ?? {}).every(
                (key) => key === "user"
            );
            if (!onlyUser || (user && user.value !== args.req.user?.id)) {
                return false;
            }
            return heldInResort(args);
        },
    };
    lockOnlyInResort(payload);
}

/** The adapter's own `create`, kept when the plugin wraps it. */
const UNSCOPED_CREATE = Symbol.for("mtncms.unscopedCreate");

type LockData = {
    document?: { relationTo?: string; value?: number | string };
    user?: { relationTo?: string; value?: number | string };
};

/**
 * Refuses, as not found, a lock on a resort's document held by an editor
 * of another resort. From the adapter's own `create` each time: Payload
 * keeps its instance between reloads in development.
 */
function lockOnlyInResort(payload: Payload): void {
    const db = payload.db as unknown as Record<PropertyKey, unknown>;
    const create = (db[UNSCOPED_CREATE] ??= db.create) as (
        this: unknown,
        args: { collection: string; data: unknown }
    ) => Promise<unknown>;
    db.create = async function (
        this: unknown,
        args: { collection: string; data: unknown }
    ) {
        if (
            args.collection === LOCKED_DOCUMENTS &&
            !(await inHoldersResort(payload, args.data as LockData))
        ) {
            throw new NotFound();
        }
        return create.call(this, args);
    };
}

/**
 * Whether a lock's document belongs to its holder's resort. A global's,
 * or a document of a collection the resorts share, is anyone's to lock.
 */
async function inHoldersResort(
    payload: Payload,
    { document, user }: LockData
): Promise<boolean> {
    if (!document?.relationTo || document.value == null) return true;
    const collection =
        payload.collections[document.relationTo as CollectionSlug];
    const owned = collection?.config.flattenedFields.some(
        (field) => field.name === RESORT_FIELD
    );
    if (!owned) return true;
    if (!user?.relationTo || user.value == null) return false;
    const holder = (await payload.db.findOne({
        collection: user.relationTo as CollectionSlug,
        where: { id: { equals: user.value } },
    })) as { [RESORT_FIELD]?: string | null } | null;
    const resort = holder?.[RESORT_FIELD];
    if (!resort) return false;
    return Boolean(
        await payload.db.findOne({
            collection: document.relationTo as CollectionSlug,
            where: {
                and: [
                    { id: { equals: document.value } },
                    { [RESORT_FIELD]: { equals: resort } },
                ],
            },
        })
    );
}

/**
 * The IDs of the request's resort's editors, through the resort guard.
 * Read once a request: the admin checks each of the collection's access
 * rules separately, several times a page.
 */
function resortEditorIds(req: PayloadRequest): Promise<(number | string)[]> {
    return perRequest(req, "mtncms.resortEditorIds", async () => {
        const { docs } = await req.payload.find({
            collection: req.payload.config.admin.user as CollectionSlug,
            depth: 0,
            pagination: false,
            select: {},
            req,
            overrideAccess: true,
        });
        return docs.map((doc) => doc.id);
    });
}
