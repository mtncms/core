import { redirectsPlugin } from "@payloadcms/plugin-redirects";
import type {
    CheckboxField,
    CollectionAfterChangeHook,
    CollectionAfterDeleteHook,
    CollectionBeforeChangeHook,
    CollectionConfig,
    CollectionSlug,
    Field,
    Plugin,
    Payload,
    PayloadRequest,
    RequestContext,
} from "payload";

import { asLocale, inLocale, ownLanguage } from "./localization.ts";
import { anyone, managers, scoped } from "./access.ts";
import { ADMIN_GROUPS } from "./admin/groups.ts";
import { PAGE_LINKS } from "./render/populate.ts";
import { documentHref, linkHref, type LinkData } from "./render/links.ts";
import { revalidatePublicPath } from "./revalidate.ts";
import { isReservedPath, localizePath, reservedPrefix } from "./routing.ts";

export const REDIRECTS_COLLECTION = "redirects";

/**
 * "https://old.example.com/About-Us/?ref=x#top" → "/About-Us". Redirects
 * match a request's path exactly, the way Next.js passes it to the site:
 * no query string or trailing slash.
 */
export function normalizeRedirectPath(value: string): string {
    let path = value.trim();
    try {
        // A full URL, e.g. pasted from the old site.
        path = new URL(path).pathname;
    } catch {
        path = path.replace(/[?#].*$/, "");
    }
    try {
        path = decodeURI(path);
    } catch {
        // Not valid percent-encoding; keep it as typed.
    }
    path = `/${path.replace(/^\/+|\/+$/g, "")}`;
    return path;
}

/**
 * Old addresses that lead to a page, news article, event, amenity, program or job
 * (or a URL). A redirect only applies where there's no page: a page at the
 * same address wins.
 */
export function redirects(linkTo: CollectionSlug[]): Plugin {
    return redirectsPlugin({
        collections: linkTo,
        redirectTypes: ["301", "302"],
        redirectTypeFieldOverride: {
            defaultValue: "301",
            label: "Type",
            admin: {
                description:
                    "Permanent (301) for pages that moved for good, so search engines update their links.",
            },
        },
        overrides: {
            labels: { singular: "Redirect", plural: "Redirects" },
            access: {
                read: scoped(anyone),
                create: scoped(managers),
                update: scoped(managers),
                delete: scoped(managers),
            },
            admin: {
                group: ADMIN_GROUPS.site,
                useAsTitle: "from",
                defaultColumns: ["from", "to.type", "type", "updatedAt"],
            },
            hooks: {
                afterChange: [revalidateRedirect],
                afterDelete: [revalidateDeletedRedirect],
            },
            fields: ({ defaultFields }) =>
                defaultFields.map((field) =>
                    "name" in field && field.name === "from"
                        ? fromField(field)
                        : field
                ),
        },
    });
}

function fromField(field: Field): Field {
    return {
        ...field,
        hooks: {
            beforeValidate: [
                ({ value }) =>
                    typeof value === "string" && value.trim()
                        ? normalizeRedirectPath(value)
                        : value,
            ],
        },
        validate: (value: unknown) => {
            if (value === "/") {
                return "The home page always shows the home page; redirect from another address.";
            }
            const reserved =
                typeof value === "string" ? reservedPrefix(value) : undefined;
            if (reserved) {
                return `Addresses starting with ${reserved}/ are reserved; redirect from another address.`;
            }
            return true;
        },
        admin: {
            description:
                "The old address, e.g. /about-us or a full URL from your old site. Query strings are ignored.",
        },
    } as Field;
}

// A redirect replaces a cached "not found" at its address.
const revalidateRedirect: CollectionAfterChangeHook = async ({
    doc,
    previousDoc,
    req,
}) => {
    if (doc?.from) await revalidatePublicPath(req, doc.from);
    if (previousDoc?.from && previousDoc.from !== doc?.from) {
        await revalidatePublicPath(req, previousDoc.from);
    }
    return doc;
};

const revalidateDeletedRedirect: CollectionAfterDeleteHook = async ({
    doc,
    req,
}) => {
    if (doc?.from) await revalidatePublicPath(req, doc.from);
    return doc;
};

export interface RedirectTarget {
    href: string;
    permanent: boolean;
}

/**
 * Where a path with no page of its own redirects to, if anywhere. A
 * redirect to a document visitors can't see (unpublished or deleted) is
 * ignored, like links to one.
 */
export async function findRedirect(
    payload: Payload,
    path: string,
    /**
     * The page's language, whose address of the target to send them to,
     * and the render context's `query`: whose redirects they are.
     */
    context?: {
        language: string;
        href(path: string): string;
        query?: { context: RequestContext };
    }
): Promise<RedirectTarget | undefined> {
    const from = normalizeRedirectPath(path);
    if (
        !payload.collections[REDIRECTS_COLLECTION as CollectionSlug] ||
        isReservedPath(from)
    ) {
        return undefined;
    }
    const { docs } = await payload.find({
        collection: REDIRECTS_COLLECTION as CollectionSlug,
        where: { from: { equals: from } },
        overrideAccess: false,
        context: context?.query?.context,
        depth: 1,
        populate: PAGE_LINKS as never,
        limit: 1,
        locale: context ? asLocale(context.language) : undefined,
    });
    const redirect = docs[0] as
        { to?: LinkData | null; type?: string | null } | undefined;
    const href = linkHref(redirect?.to, context);
    if (!href) return undefined;
    return { href, permanent: redirect?.type !== "302" };
}

/** The checkbox that offers a redirect when a published address changes. */
export const REDIRECT_OLD_ADDRESS = "redirectOldAddress";

/**
 * A collection whose documents have pages, offering a redirect from a
 * published page's old address when an editor publishes a new slug. Links
 * on the site follow the page already; this keeps bookmarks, search results
 * and other sites' links working.
 */
export function withOldAddressRedirects(
    collection: CollectionConfig
): CollectionConfig {
    const slugAt = collection.fields.findIndex(
        (field) => "name" in field && field.name === "slug"
    );
    if (slugAt === -1) return collection;
    const prefix = documentHref(collection.slug, { slug: "x" })?.slice(0, -1);
    const field: CheckboxField = {
        name: REDIRECT_OLD_ADDRESS,
        type: "checkbox",
        label: "Redirect the old address",
        // Not stored: it's a choice for this save.
        virtual: true,
        defaultValue: true,
        admin: {
            position: "sidebar",
            components: {
                Field: {
                    path: "@mtncms/core/client#OldAddressRedirectField",
                    clientProps: { prefix },
                },
            },
        },
    };
    const { hooks = {} } = collection;
    return {
        ...collection,
        fields: [
            ...collection.fields.slice(0, slugAt + 1),
            field,
            ...collection.fields.slice(slugAt + 1),
        ],
        hooks: {
            ...hooks,
            beforeChange: [...(hooks.beforeChange ?? []), rememberAddress],
            afterChange: [redirectOldAddress, ...(hooks.afterChange ?? [])],
        },
    };
}

function addressKey(collection: string, id: unknown) {
    return `mtncms:publishedSlug:${collection}:${String(id)}`;
}

/**
 * Before publishing a page that's already published, its slug as visitors
 * know it. Saving a draft leaves the published page as it was, so a slug
 * changed in a draft counts when the draft is published.
 */
const rememberAddress: CollectionBeforeChangeHook = async ({
    collection,
    context,
    data,
    operation,
    originalDoc,
    req,
}) => {
    if (
        operation !== "update" ||
        data._status === "draft" ||
        data[REDIRECT_OLD_ADDRESS] === false ||
        originalDoc?.id == null ||
        !req.payload.collections[REDIRECTS_COLLECTION as CollectionSlug]
    ) {
        return data;
    }
    // In the language being saved only: one not published in it yet
    // would otherwise show the site's own language's slug and status.
    const published = (await inLocale(req, () =>
        req.payload.findByID({
            collection: collection.slug as CollectionSlug,
            id: originalDoc.id,
            draft: false,
            depth: 0,
            locale: req.locale ?? undefined,
            fallbackLocale: false,
            select: { slug: true, _status: true } as never,
            disableErrors: true,
            overrideAccess: true,
            req,
        })
    )) as { slug?: unknown; _status?: unknown } | null;
    if (
        published?._status === "published" &&
        typeof published.slug === "string"
    ) {
        context[addressKey(collection.slug, originalDoc.id)] = published.slug;
    }
    return data;
};

/**
 * Sends the page's old address to it once it's published at a new one,
 * replacing any redirect there was from the old address. A redirect from
 * the new address to the page goes: the page is back where it was.
 */
const redirectOldAddress: CollectionAfterChangeHook = async ({
    collection,
    context,
    doc,
    req,
}) => {
    const key = addressKey(collection.slug, doc.id);
    const oldSlug = context[key];
    delete context[key];
    if (
        typeof oldSlug !== "string" ||
        oldSlug === doc.slug ||
        doc._status !== "published"
    ) {
        return doc;
    }
    const from = await publicAddress(req, collection.slug, oldSlug);
    const to = await publicAddress(req, collection.slug, doc.slug);
    if (!from || from === "/" || !to) return doc;

    const redirects = REDIRECTS_COLLECTION as CollectionSlug;
    const { docs } = (await req.payload.find({
        collection: redirects,
        where: { from: { in: [from, to] } },
        depth: 0,
        limit: 10,
        overrideAccess: true,
        req,
    })) as unknown as {
        docs: { id: string | number; from?: string; to?: LinkData | null }[];
    };
    const toThisPage = {
        type: "reference",
        reference: { relationTo: collection.slug, value: doc.id },
    };
    for (const redirect of docs) {
        const reference = redirect.to?.reference;
        if (
            redirect.from === to &&
            redirect.to?.type === "reference" &&
            reference?.relationTo === collection.slug &&
            String(reference.value) === String(doc.id)
        ) {
            await req.payload.delete({
                collection: redirects,
                id: redirect.id,
                overrideAccess: true,
                req,
            });
        }
    }
    const existing = docs.find((redirect) => redirect.from === from);
    const data = { from, to: toThisPage, type: "301" } as never;
    if (existing) {
        await req.payload.update({
            collection: redirects,
            id: existing.id,
            data,
            overrideAccess: true,
            req,
        });
    } else {
        await req.payload.create({
            collection: redirects,
            data,
            overrideAccess: true,
            req,
        });
    }
    return doc;
};

/**
 * Where visitors find a document with this slug in the language being
 * edited, as a redirect's "from" matches it: "/fr/plan-des-pistes".
 */
async function publicAddress(
    req: PayloadRequest,
    collection: string,
    slug: unknown
): Promise<string | undefined> {
    const path = documentHref(collection, { slug });
    if (!path) return undefined;
    if (!req.payload.config.localization) return path;
    // The resort's own language is at the site's root.
    const own = await ownLanguage(req);
    const language =
        req.locale && req.locale !== "all" ? String(req.locale) : own;
    return normalizeRedirectPath(localizePath(path, language, own));
}
