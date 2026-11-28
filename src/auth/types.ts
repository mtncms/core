import type { Role } from "../access.ts";
import type { Resort } from "../options.ts";

/** An ID token's claims, once its signature, issuer, audience and age check out. */
export type IdTokenClaims = Record<string, unknown> & {
    sub: string;
    email?: string;
    email_verified?: boolean;
    name?: string;
    /** The user's picture, as a URL. */
    picture?: string;
};

/**
 * Where editors sign in instead of with a password: an OpenID Connect
 * provider. The provider decides each user's role, and is asked again every
 * few minutes, so taking someone's access away there takes it away here.
 */
export interface SignInProvider {
    /** Shown on the login screen's "Sign in with {name}" button. */
    name: string;
    /** The issuer, whose `/.well-known/openid-configuration` describes it. */
    issuer(resort: Resort): string;
    clientId: string;
    clientSecret: string;
    /** Where `resort`'s users are managed, linked from theirs here. */
    manageUrl?(resort: Resort): string;
    /**
     * The user's role on `resort`'s site, from their ID token, or undefined
     * when they have no access to it.
     */
    role(claims: IdTokenClaims, resort: Resort): Role | undefined;
}
