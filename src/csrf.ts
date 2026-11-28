/**
 * Cross-site request forgery: another site making an editor's browser send
 * a request that changes something, with the editor's session cookie.
 *
 * Payload's session cookie is SameSite=Lax, so browsers don't send it with
 * other sites' POSTs. They do with POSTs from another subdomain of the same
 * domain (a resort's shop or blog), which counts as the same site; a
 * request that changes something must also come from the site itself, as
 * its Origin header says. Page loads (GET) change nothing and are left
 * alone, so links to the admin from email, and signing in through another
 * site, work as before.
 *
 * Free of Payload, for the proxy.
 */

/** Payload's session cookie, with its default `cookiePrefix`. */
export const SESSION_COOKIE = "payload-token";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

export interface CrossSiteOptions {
    /** Other origins allowed to send changes, e.g. the site's SITE_URL. */
    allowedOrigins?: readonly string[];
    /**
     * The session cookie's name, for a config with its own `cookiePrefix`.
     * Its `__Host-` form, which a deployment serving several resorts uses,
     * counts too.
     */
    sessionCookie?: string;
}

/**
 * Whether to refuse a request: one that would change something, sent with
 * the session cookie, from another site. The site's own origin is the one
 * the request was sent to, its `Host`. A proxy in front of the app that
 * sends its own `Host` hides that; the site's addresses then go in
 * `allowedOrigins`. `X-Forwarded-Host` is never read: nothing guarantees a
 * proxy set it rather than the request.
 * Requests without the cookie (scripts with an API key) aren't affected:
 * a forged request has only the browser's cookies to act with.
 */
export function isCrossSiteWrite(
    request: { method: string; headers: Headers; url?: string },
    {
        allowedOrigins = [],
        sessionCookie = SESSION_COOKIE,
    }: CrossSiteOptions = {}
): boolean {
    if (SAFE_METHODS.has(request.method.toUpperCase())) return false;
    const cookies = request.headers.get("cookie");
    if (
        !hasCookie(cookies, sessionCookie) &&
        !hasCookie(cookies, `__Host-${sessionCookie}`)
    ) {
        return false;
    }

    const origin = request.headers.get("origin");
    if (!origin) {
        // Browsers send an Origin with every POST, PUT, PATCH and DELETE;
        // without one, refuse what the browser says is from elsewhere.
        const site = request.headers.get("sec-fetch-site");
        return site === "cross-site" || site === "same-site";
    }

    let from: URL;
    try {
        from = new URL(origin);
    } catch {
        // "null", from a sandboxed frame or a redirect.
        return true;
    }
    const ownHost = request.headers.get("host")?.trim();
    // The site's own address, over https when the request came that way:
    // an http page at its address is anyone's on the network. Behind a
    // proxy that ends TLS, the app sees http, and either is the site's.
    if (
        ownHost &&
        from.host === ownHost &&
        (from.protocol === "https:" || !arrivedOverHttps(request.url))
    ) {
        return false;
    }
    return !allowedOrigins.some((allowed) => {
        try {
            return new URL(allowed).origin === origin;
        } catch {
            return false;
        }
    });
}

function hasCookie(header: string | null, name: string): boolean {
    return Boolean(
        header
            ?.split(";")
            .some((cookie) => cookie.trim().startsWith(`${name}=`))
    );
}

function arrivedOverHttps(url: string | undefined): boolean {
    try {
        return url !== undefined && new URL(url).protocol === "https:";
    } catch {
        return false;
    }
}
