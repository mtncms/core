import type {
    CollectionBeforeOperationHook,
    CollectionConfig,
    TypedLocale,
} from "payload";

/** The most documents one API request from a visitor returns. */
export const PUBLIC_LIMIT = 100;

/**
 * How deep any request can populate relationships. MtnCMS asks for at most
 * 2 (Payload's default); Payload's own limit, 10, lets a single request
 * load a large part of the database.
 */
export const MAX_DEPTH = 3;

/**
 * Keeps a visitor's API request (REST or GraphQL, without a session) to a
 * page of at most `PUBLIC_LIMIT` documents: Payload otherwise returns every
 * document for `?pagination=false` or `?limit=0`, a cheap way to load the
 * server. Editors' requests, and the site's own (the Local API), are left
 * as they are.
 *
 * It also reads what's published, in one language. Each language of a
 * document is published on its own, but a visitor's "published" rule can't
 * name the language: for `?locale=all` it holds when any one language is,
 * and the document comes back in every language, drafts included; so does
 * `?draft=true`'s newest version. Visitors get neither.
 */
export const limitPublicReads: CollectionBeforeOperationHook = ({
    args,
    operation,
    req,
}) => {
    if (operation !== "read" && operation !== "readDistinct") return args;
    if (req.user || req.payloadAPI === "local") return args;
    const { limit } = args as { limit?: unknown };
    const locale = req.locale as string | undefined;
    if (locale === "all" || locale === "*") {
        const { localization } = req.payload?.config ?? {};
        req.locale = (localization ? localization.defaultLocale : undefined) as
            TypedLocale | undefined;
    }
    return {
        ...args,
        draft: false,
        pagination: true,
        // Unset keeps Payload's page of 10.
        ...(limit !== undefined && {
            limit:
                typeof limit === "number" && limit > 0
                    ? Math.min(limit, PUBLIC_LIMIT)
                    : PUBLIC_LIMIT,
        }),
    };
};

/** Adds `limitPublicReads` to a collection. */
export function withPublicLimits(
    collection: CollectionConfig
): CollectionConfig {
    return {
        ...collection,
        hooks: {
            ...collection.hooks,
            beforeOperation: [
                ...(collection.hooks?.beforeOperation ?? []),
                limitPublicReads,
            ],
        },
    };
}
