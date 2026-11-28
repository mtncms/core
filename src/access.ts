import type { Access } from "payload";

/**
 * Every MtnCMS collection and global wraps its access rules in this, one
 * place for rules every one of them takes. Keeping each resort to its own
 * documents isn't one: access rules only apply where a query checks them,
 * so `withResort()`'s guard does that for every query.
 */
export function scoped(access: Access): Access {
    return access;
}

/**
 * What a user can do in the admin, each including the one before: view
 * everything, drafts too; edit and publish content; manage the site's
 * settings, navigation, theme, redirects and users.
 */
export const ROLES = ["view", "edit", "manage"] as const;

export type Role = (typeof ROLES)[number];

/** Whether `user` has at least `role`. A user without a known role has none. */
export function hasRole(user: unknown, role: Role): boolean {
    const own = (user as { role?: unknown } | null | undefined)?.role;
    const rank = ROLES.indexOf(own as Role);
    return rank >= 0 && rank >= ROLES.indexOf(role);
}

export const anyone: Access = () => true;

export const authenticated: Access = ({ req }) => Boolean(req.user);

export const editors: Access = ({ req }) => hasRole(req.user, "edit");

export const managers: Access = ({ req }) => hasRole(req.user, "manage");

export const publishedOrAuthenticated: Access = ({ req }) =>
    req.user ? true : { _status: { equals: "published" } };
