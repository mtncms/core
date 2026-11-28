import { createHash } from "node:crypto";

import { DocumentRoot } from "@payloadcms/ui/layouts/DocumentRoot";
import { NextRequest } from "next/server";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { ADMIN_INLINE_SCRIPTS, siteProxy } from "./siteProxy.ts";

const HSTS = "max-age=31536000; includeSubDomains";

function request(
    path: string,
    init?: ConstructorParameters<typeof NextRequest>[1]
) {
    return new NextRequest(`https://www.summitpeak.com${path}`, init);
}

describe("siteProxy's Strict-Transport-Security", () => {
    it("is on every answer, when the site has one", () => {
        for (const [answer, status] of [
            [request("/trail-map"), 200],
            // Redirected to the root, the site's language.
            [request("/en/trail-map"), 308],
            [request("/admin"), 200],
            [request("/api/pages"), 200],
            // Refused: a change from another site, with an editor's session.
            [
                request("/api/pages", {
                    method: "POST",
                    headers: {
                        origin: "https://elsewhere.com",
                        cookie: "payload-token=token",
                    },
                }),
                403,
            ],
        ] as const) {
            const response = siteProxy(answer, {
                site: "summit-peak",
                locale: "en",
                strictTransportSecurity: HSTS,
            });
            expect(response.status).toBe(status);
            expect(response.headers.get("strict-transport-security")).toBe(
                HSTS
            );
        }
    });

    it("isn't sent without one", () => {
        const response = siteProxy(request("/trail-map"), {
            site: "summit-peak",
            locale: "en",
        });
        expect(response.headers.has("strict-transport-security")).toBe(false);
    });
});

describe("siteProxy's own routes", () => {
    it("leaves the site's files and preview routes as they are", () => {
        for (const path of [
            "/sitemap.xml",
            "/robots.txt",
            "/favicon.ico",
            "/apple-touch-icon.png",
            "/next/preview?path=/",
            "/next/exit-preview",
        ]) {
            const response = siteProxy(request(path), {
                site: "summit-peak",
                locale: "en",
            });
            expect(response.headers.get("x-middleware-next")).toBe("1");
            expect(response.headers.has("x-middleware-rewrite")).toBe(false);
        }
    });

    it("sends a page that only looks like one to its page", () => {
        for (const path of ["/sitemap", "/next", "/nextseason"]) {
            const response = siteProxy(request(path), {
                site: "summit-peak",
                locale: "en",
            });
            expect(response.headers.get("x-middleware-rewrite")).toBe(
                `https://www.summitpeak.com/summit-peak/en${path}`
            );
        }
    });
});

describe("siteProxy's cross-site check", () => {
    it("goes by the site's own session cookie name", () => {
        const post = () =>
            request("/api/pages", {
                method: "POST",
                headers: {
                    origin: "https://elsewhere.com",
                    cookie: "resort-token=token",
                },
            });
        const options = { site: "summit-peak", locale: "en" };
        expect(siteProxy(post(), options).status).toBe(200);
        expect(
            siteProxy(post(), { ...options, sessionCookie: "resort-token" })
                .status
        ).toBe(403);
    });
});

describe("the admin's Content Security Policy", () => {
    function policy() {
        return siteProxy(request("/admin"), {
            site: "summit-peak",
            locale: "en",
        }).headers.get("content-security-policy")!;
    }

    it("lets only this request's scripts run", () => {
        const scripts = policy()
            .split("; ")
            .find((directive) => directive.startsWith("script-src "))!;
        expect(scripts).toMatch(/'nonce-[^']+'/);
        expect(scripts).toContain("'strict-dynamic'");
        expect(scripts).not.toContain("'unsafe-inline'");
        expect(policy()).not.toBe(policy());
    });

    // What Payload's admin layout renders when the request doesn't say the
    // editor's color scheme and they haven't chosen a theme: the "light"
    // theme, from the "fallback" source. An upgrade that changes its inline
    // scripts fails here; ADMIN_INLINE_SCRIPTS takes the new hashes.
    it("allows the inline scripts Payload's admin renders without a nonce", () => {
        const html = renderToStaticMarkup(
            createElement(DocumentRoot, {
                languageCode: "en",
                theme: "light",
                themeSource: "fallback",
                children: null,
            })
        );
        const hashes = [
            ...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g),
        ].map(
            ([, script]) =>
                `sha256-${createHash("sha256").update(script!).digest("base64")}`
        );
        expect(hashes).toEqual(ADMIN_INLINE_SCRIPTS);
        for (const hash of hashes) expect(policy()).toContain(`'${hash}'`);
    });
});
