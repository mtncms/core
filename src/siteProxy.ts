import { NextResponse, type NextRequest } from "next/server";

import { isCrossSiteWrite } from "./csrf.ts";
import { isSiteRoute, publicRoute } from "./routing.ts";

/**
 * The hashes of the inline scripts Payload's admin renders without a nonce.
 * One: when the request doesn't say the editor's color scheme
 * (`Sec-CH-Prefers-Color-Scheme`, which Safari and Firefox don't send) and
 * they haven't chosen a theme, the admin's <head> has a script that sets
 * it from the system's before the first paint. Its text never changes
 * within a Payload version; siteProxy.test.ts renders it and fails when an
 * upgrade changes it.
 */
export const ADMIN_INLINE_SCRIPTS: readonly string[] = [
    "sha256-eW4XVtkvWTCtmjlnNAPE5rZMcNdfXCcVtmT7b4zs/SM=",
];

/**
 * The admin's Content Security Policy. Scripts run only with this request's
 * nonce, which Next.js reads from the request's header and adds to its own
 * scripts, or when loaded by a script that has it ('strict-dynamic'): an
 * injected <script> or event handler doesn't run. Payload's code editor
 * (Monaco) loads from a CDN that way, and runs its workers from blob: URLs.
 *
 * Payload's one inline script, which can't take the nonce, is allowed by
 * its hash (`ADMIN_INLINE_SCRIPTS`).
 *
 * The rest stays open: Payload's dropdowns add <style> tags without a nonce,
 * and editors' browsers upload straight to Vercel Blob or S3 and show
 * images and fonts from there.
 *
 * The public site has no policy: a nonce changes on every request, and its
 * pages are cached.
 */
function adminContentSecurityPolicy(nonce: string, dev: boolean) {
    const hashes = ADMIN_INLINE_SCRIPTS.map((hash) => ` '${hash}'`).join("");
    return [
        // React uses eval in development for its error stacks.
        `script-src 'nonce-${nonce}'${hashes} 'strict-dynamic'${dev ? " 'unsafe-eval'" : ""}`,
        "style-src 'self' 'unsafe-inline' https:",
        "img-src 'self' data: blob: https:",
        "font-src 'self' data: https:",
        "connect-src 'self' https:",
        // Live Preview frames the site, which can embed hosted widgets.
        "frame-src 'self' https:",
        "worker-src 'self' blob:",
        "form-action 'self'",
        "frame-ancestors 'none'",
        "object-src 'none'",
        "base-uri 'self'",
    ].join("; ");
}

export interface SiteProxyOptions {
    /** The route segment the site's pages render under (`app/(frontend)/[site]`). */
    site: string;
    /** The site's language, e.g. "fr-CA": its pages are at the root. */
    locale: string;
    /**
     * Besides the address the request was sent to (its `Host`): where a
     * proxy in front of the app sends its own `Host`, the site's addresses.
     */
    allowedOrigins?: readonly string[];
    /**
     * The session cookie's name, for a Payload config with its own
     * `cookiePrefix` (`{cookiePrefix}-token`): the check above goes by it.
     */
    sessionCookie?: string;
    /**
     * The site's `Strict-Transport-Security`, checked
     * (`parseStrictTransportSecurity()`), for every response; none when
     * left out.
     */
    strictTransportSecurity?: string;
}

/**
 * What the proxy does for a request to a site: refuses changes from other
 * sites, sets the admin's Content Security Policy, and sends every public
 * address to its page under `site`, but for the site's own routes
 * (`isSiteRoute()`). Every answer has the site's
 * `Strict-Transport-Security`, when it has one: a browser that sees it on
 * any page keeps to HTTPS.
 */
export function siteProxy(request: NextRequest, options: SiteProxyOptions) {
    const response = answer(request, options);
    if (options.strictTransportSecurity) {
        response.headers.set(
            "Strict-Transport-Security",
            options.strictTransportSecurity
        );
    }
    return response;
}

function answer(
    request: NextRequest,
    { site, locale, allowedOrigins, sessionCookie }: SiteProxyOptions
): Response {
    // Changes made with an editor's session must come from the site itself
    // (see `isCrossSiteWrite`); the session cookie is SameSite=Lax too.
    if (isCrossSiteWrite(request, { allowedOrigins, sessionCookie })) {
        return Response.json(
            { errors: [{ message: "Cross-site request refused." }] },
            { status: 403 }
        );
    }
    const { pathname } = request.nextUrl;
    if (pathname === "/api" || pathname.startsWith("/api/")) {
        return NextResponse.next();
    }
    if (pathname === "/admin" || pathname.startsWith("/admin/")) {
        return admin(request);
    }
    // The sitemap, robots.txt, the icons and the preview routes find their
    // site themselves.
    if (isSiteRoute(pathname)) return NextResponse.next();
    return publicPage(request, site, locale);
}

function admin(request: NextRequest) {
    const nonce = btoa(crypto.randomUUID());
    const policy = adminContentSecurityPolicy(
        nonce,
        process.env.NODE_ENV === "development"
    );

    const headers = new Headers(request.headers);
    headers.set("Content-Security-Policy", policy);
    const response = NextResponse.next({ request: { headers } });
    response.headers.set("Content-Security-Policy", policy);
    return response;
}

/**
 * The site's own language is at the root (/trail-map) and others under
 * their code (/fr/plan-des-pistes); every page renders under its site and
 * language (app/(frontend)/[site]/[lang]), so every address is rewritten
 * there: /site/en/trail-map.
 */
function publicPage(request: NextRequest, site: string, locale: string) {
    const { pathname, search } = request.nextUrl;
    const route = publicRoute(pathname, locale);
    if ("redirect" in route) {
        return NextResponse.redirect(
            new URL(`${route.redirect}${search}`, request.url),
            308
        );
    }
    return NextResponse.rewrite(
        new URL(`/${site}${route.rewrite}${search}`, request.url)
    );
}
