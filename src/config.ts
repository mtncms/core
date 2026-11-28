import { randomBytes } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

import { buildConfig, type Config, type SanitizedConfig } from "payload";

import { MTNCMS_FAVICON } from "./admin/favicon.ts";
import { USERS_COLLECTION, usersCollection } from "./collections/users.ts";
import { MAX_DEPTH } from "./limits.ts";
import type { MtnCMSOptions } from "./options.ts";
import { mtnCMS } from "./plugin.ts";

export interface DefineMtnConfigOptions extends Omit<Config, "secret"> {
    /** The resort's slug in the data source, e.g. "summit-peak". */
    resort: string | undefined;
    /** Defaults to `process.env.PAYLOAD_SECRET`. Required in production. */
    secret?: string;
    /** Further MtnCMS plugin options. */
    mtncms?: Omit<MtnCMSOptions, "resort">;
}

/**
 * A complete Payload config for a resort site: editor accounts, the rich
 * text editor and the MtnCMS plugin, with the starter site created on first
 * run. Anything passed in is kept, so a site can add its own collections.
 */
export function defineMtnConfig({
    resort,
    secret,
    mtncms,
    ...config
}: DefineMtnConfigOptions): Promise<SanitizedConfig> {
    if (!resort) {
        throw new Error(
            "MtnCMS: set the `resort` option to your resort's slug in its data source."
        );
    }

    const collections = config.collections ?? [];
    const hasUsers = collections.some((c) => c.slug === USERS_COLLECTION);

    return buildConfig({
        ...config,
        secret: secret || process.env.PAYLOAD_SECRET || developmentSecret(),
        // Neither the site nor the admin uses GraphQL; a site that wants it
        // turns it on with `graphQL: { disable: false }`.
        graphQL: { disable: true, ...config.graphQL },
        maxDepth: config.maxDepth ?? MAX_DEPTH,
        admin: {
            user: USERS_COLLECTION,
            ...config.admin,
            components: {
                ...config.admin?.components,
                providers: [
                    "@mtncms/core/client#AdminTheme",
                    ...(config.admin?.components?.providers ?? []),
                ],
                graphics: {
                    Icon: "@mtncms/core/admin#Icon",
                    Logo: "@mtncms/core/admin#Logo",
                    ...config.admin?.components?.graphics,
                },
            },
            meta: {
                titleSuffix: "· MtnCMS",
                icons: [
                    { rel: "icon", type: "image/svg+xml", url: MTNCMS_FAVICON },
                ],
                ...config.admin?.meta,
                openGraph: {
                    siteName: "MtnCMS",
                    title: "MtnCMS",
                    description: "The website CMS for ski resorts.",
                    ...config.admin?.meta?.openGraph,
                },
            },
        },
        collections: hasUsers ? collections : [usersCollection, ...collections],
        plugins: [
            mtnCMS({ seed: true, syncAmenities: true, ...mtncms, resort }),
            ...(config.plugins ?? []),
        ],
    });
}

/** Where `developmentSecret()` keeps its secret, beside the site. */
export const DEVELOPMENT_SECRET_FILE = ".mtncms-dev-secret";

/**
 * Lets `pnpm dev` work with no setup; production must set a real secret.
 * A random one, made on the first run and kept in a file nobody commits,
 * so editors stay signed in across restarts but nobody else can sign
 * sessions for this copy of the site.
 */
export function developmentSecret(
    file = path.resolve(DEVELOPMENT_SECRET_FILE)
): string {
    if (process.env.NODE_ENV === "production") {
        throw new Error(
            "MtnCMS: set PAYLOAD_SECRET to a long random string before running in production."
        );
    }
    try {
        // Development only, so the production build needn't trace it (which
        // would copy the whole project into the standalone output).
        const saved = readFileSync(
            /*turbopackIgnore: true*/ file,
            "utf8"
        ).trim();
        if (saved.length >= 32) return saved;
    } catch {
        // Not made yet.
    }
    const secret = randomBytes(32).toString("hex");
    try {
        writeFileSync(/*turbopackIgnore: true*/ file, `${secret}\n`, {
            mode: 0o600,
        });
    } catch {
        // A read-only disk: this run's sessions end when it does.
    }
    return secret;
}
