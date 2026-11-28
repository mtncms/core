import { ROLES, type Role } from "../access.ts";
import type { SignInProvider } from "../auth/types.ts";

export interface MtnManagerSignInOptions {
    /** The website's client ID, from the resort's MtnManager settings. */
    clientId: string;
    /** Its secret, shown once when the client was made. */
    clientSecret: string;
    /** The domain resorts' accounts are subdomains of. */
    apiBaseDomain?: string;
}

/**
 * Sign in with MtnManager: staff sign in with their MtnManager account, on
 * the resort's own subdomain, and their MtnManager roles' `cms:view`,
 * `cms:edit` or `cms:manage` permission is their role here.
 */
export function mtnManagerSignIn({
    clientId,
    clientSecret,
    apiBaseDomain = "mtnmanager.com",
}: MtnManagerSignInOptions): SignInProvider {
    return {
        name: "MtnManager",
        issuer: (resort) => `https://${resort.slug}.${apiBaseDomain}`,
        clientId,
        clientSecret,
        manageUrl: (resort) => `https://${resort.slug}.${apiBaseDomain}`,
        role: (claims, resort) => {
            // The issuer is the resort's own already; this says it again.
            if (claims.account !== resort.slug) return undefined;
            const role = claims.mtncms_role;
            return ROLES.includes(role as Role) ? (role as Role) : undefined;
        },
    };
}
