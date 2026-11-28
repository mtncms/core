import type {
    AccessArgs,
    CollectionAfterChangeHook,
    CollectionSlug,
    PayloadRequest,
    TypedLocale,
    AuthenticatedUser,
} from "payload";

import { anyone, hasRole, managers, scoped } from "./access.ts";
import { resortWhere } from "./fields/resort.ts";
import { forgetPerRequest, perRequest } from "./perRequest.ts";
import { resolveResort, resortOptions, type ResortContext } from "./options.ts";

/**
 * The settings a resort has one of each: its site settings, header and
 * footer. Each is a collection with a document per resort, which editors
 * edit as one page (its list goes straight to it).
 */
export const SITE_SETTINGS = "site-settings";
export const HEADER = "header";
export const FOOTER = "footer";

export const SETTINGS_COLLECTIONS = [SITE_SETTINGS, HEADER, FOOTER] as const;

export type SettingsSlug = (typeof SETTINGS_COLLECTIONS)[number];

/** The resort's settings of a kind; empty until they're first saved. */
export async function findSettings<T = Record<string, unknown>>(
    context: ResortContext,
    slug: SettingsSlug,
    options: {
        depth?: number;
        locale?: TypedLocale;
        overrideAccess?: boolean;
        user?: AuthenticatedUser;
        req?: PayloadRequest;
        /** What to load of the documents its relationships point at. */
        populate?: Record<string, unknown>;
        /** What to load of it, when not all of it. */
        select?: Record<string, unknown>;
    } = {}
): Promise<T> {
    const resort = await resolveResort(context);
    const { docs } = await context.payload.find({
        collection: slug as CollectionSlug,
        ...resortOptions(resort),
        // On a deployment with one resort, the only one there is.
        where: await resortWhere(context),
        limit: 1,
        // No count: there's one per resort.
        pagination: false,
        sort: "createdAt",
        overrideAccess: true,
        ...options,
    } as Parameters<typeof context.payload.find>[0]);
    return (docs[0] ?? {}) as T;
}

/** Saves the resort's settings of a kind, making its document if need be. */
export async function saveSettings(
    context: ResortContext,
    slug: SettingsSlug,
    data: Record<string, unknown>
): Promise<void> {
    const { payload } = context;
    const resort = await resolveResort(context);
    const existing = await findSettings<{ id?: number | string }>(
        { payload, resort },
        slug,
        { depth: 0 }
    );
    const collection = slug as CollectionSlug;
    const saved = {
        data: data as never,
        depth: 0,
        overrideAccess: true,
        ...resortOptions(resort),
    };
    if (existing.id != null) {
        await payload.update({ collection, id: existing.id, ...saved });
    } else {
        await payload.create({ collection, ...saved });
    }
}

/**
 * Anyone sees the settings; managers change them. A resort's document is
 * made once (by seeding, or the first save) and never deleted.
 */
export const settingsAccess = {
    read: scoped(anyone),
    create: scoped(createOnce),
    update: scoped(managers),
    delete: scoped(() => false),
};

/**
 * What `perRequest()` remembers of a settings document, which a save of
 * it makes stale for the rest of the request.
 */
const settingsReadKeys = (slug: string) => [
    `mtncms.settingsExist.${slug}`,
    ...(slug === SITE_SETTINGS ? [SITE_LANGUAGES_KEY] : []),
];

/** `siteLanguages()`'s, for the admin's locale lists. */
export const SITE_LANGUAGES_KEY = "mtncms.siteLanguages";

/** After a save: the request's next read of the settings reads them again. */
export const forgetSettingsReads: CollectionAfterChangeHook = ({
    collection,
    doc,
    req,
}) => {
    for (const key of settingsReadKeys(collection.slug)) {
        forgetPerRequest(req, key);
    }
    return doc;
};

/**
 * A manager makes the resort's document, if it hasn't one yet. The
 * admin's permissions ask without `data`, for every page it renders, and
 * share one read a request; a create itself reads again.
 */
async function createOnce({ req, slug, data }: AccessArgs): Promise<boolean> {
    if (!hasRole(req.user, "manage")) return false;
    const exists = async () =>
        (
            await findSettings<{ id?: unknown }>(req, slug as SettingsSlug, {
                depth: 0,
                req,
                select: {},
            })
        ).id != null;
    if (data) return !(await exists());
    return !(await perRequest(req, `mtncms.settingsExist.${slug}`, exists));
}
