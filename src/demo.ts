import {
    APIError,
    type Access,
    type CollectionConfig,
    type CollectionSlug,
    type GlobalConfig,
    type Payload,
    type PayloadRequest,
} from "payload";

import { authenticated, hasRole, scoped } from "./access.ts";
import { adminText } from "./i18n/admin/index.ts";
import { getOptions, resortOptions, type Resort } from "./options.ts";

/**
 * Payload locks an account after this many wrong passwords. High rather
 * than 0, which would take the lock's columns out of the schema, so anyone
 * typing a wrong password can't lock everyone out of the shared account.
 */
const NO_LOCKOUT = 1_000_000_000;

/** What the admin saves. Signing in writes to the database too, and is left. */
const WRITES = new Set([
    "autosave",
    "create",
    "delete",
    "restoreVersion",
    "update",
    // Payload's file rename (POST /api/<collection>/:id/rename)
    "updateByID",
]);

/** Whether the request is the demo account's (the `demo` option). */
export function isDemoAccount(req: PayloadRequest): boolean {
    const email = (req.user as { email?: unknown } | null | undefined)?.email;
    if (typeof email !== "string") return false;
    return email.toLowerCase() === getOptions(req.payload.config).demo?.email;
}

/** What the demo account is told when it tries to change something. */
export function demoRefusal(req: PayloadRequest): string {
    return adminText(
        req.i18n?.language,
        "This is a demo, so changes aren't saved."
    );
}

/**
 * Refuses the demo account's writes, before Payload touches an uploaded
 * file. A hook rather than access rules: the admin hides what access rules
 * deny, and the demo is there to show it. Its message is public, so the
 * admin's toast says it rather than "Something went wrong."
 */
export const refuseDemoWrites = ({
    args,
    operation,
    req,
}: {
    args?: unknown;
    operation: string;
    req: PayloadRequest;
}) => {
    if (WRITES.has(operation) && isDemoAccount(req)) {
        throw new APIError(demoRefusal(req), 403, null, true);
    }
    return args;
};

/** `config` with `refuseDemoWrites` ahead of its other hooks. */
export function withDemoGuard<T extends CollectionConfig | GlobalConfig>(
    config: T
): T {
    return {
        ...config,
        hooks: {
            ...config.hooks,
            beforeOperation: [
                refuseDemoWrites,
                ...(config.hooks?.beforeOperation ?? []),
            ],
        },
    } as T;
}

/**
 * The admin's users on a demo: the shared account can't change any
 * account, which also takes "Change Password" out of its account page, and
 * sees only itself, not the accounts of whoever builds the demo.
 */
export function withDemoUsers(collection: CollectionConfig): CollectionConfig {
    const auth = typeof collection.auth === "object" ? collection.auth : {};
    const read: Access = collection.access?.read ?? authenticated;
    const update: Access = collection.access?.update ?? authenticated;
    return {
        ...collection,
        auth: { ...auth, maxLoginAttempts: NO_LOCKOUT },
        access: {
            ...collection.access,
            read: scoped((args) =>
                isDemoAccount(args.req)
                    ? { id: { equals: args.req.user!.id } }
                    : read(args)
            ),
            update: scoped((args) =>
                isDemoAccount(args.req) ? false : update(args)
            ),
        },
    };
}

/**
 * Who may upload straight from their browser to the bucket: editors who
 * can add files (Payload checks the collection's own access as well), but
 * not the demo account, whose file would never pass through
 * `refuseDemoWrites`.
 */
export const mayUploadDirectly = ({ req }: { req: PayloadRequest }) =>
    hasRole(req.user, "edit") && !isDemoAccount(req);

/**
 * Creates the demo account if it isn't there yet. Not while the site has no
 * accounts: whoever builds the demo makes theirs first, on the admin's
 * "Create first user" screen, which is gone once any account exists.
 */
export async function ensureDemoAccount(payload: Payload, resort: Resort) {
    const { demo } = getOptions(payload.config);
    if (!demo) return;
    const collection = payload.config.admin.user as CollectionSlug;
    const scope = resortOptions(resort);
    const { totalDocs: accounts } = await payload.count({
        collection,
        overrideAccess: true,
        ...scope,
    });
    if (accounts === 0) {
        payload.logger.warn({
            msg: "MtnCMS: the demo account is made once the site has an account of its own. Create yours in the admin, then restart.",
        });
        return;
    }
    const { totalDocs: existing } = await payload.count({
        collection,
        where: { email: { equals: demo.email } },
        overrideAccess: true,
        ...scope,
    });
    if (existing > 0) return;
    await payload.create({
        collection,
        data: {
            email: demo.email,
            password: demo.password,
            name: "Demo",
            role: "manage",
        } as never,
        overrideAccess: true,
        ...scope,
    });
}
