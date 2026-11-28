import { describe, expect, it } from "vitest";

import { isCrossSiteWrite } from "./csrf.ts";

const SESSION = "payload-token=abc; other=1";

function request(method: string, headers: Record<string, string>) {
    return {
        method,
        headers: new Headers({ host: "www.resort.example", ...headers }),
    };
}

describe("isCrossSiteWrite", () => {
    it("refuses changes from other sites, the same domain's included", () => {
        for (const origin of [
            "https://evil.example",
            "https://blog.resort.example",
            "null",
        ]) {
            for (const method of ["POST", "PUT", "PATCH", "DELETE"]) {
                expect(
                    isCrossSiteWrite(
                        request(method, { cookie: SESSION, origin })
                    ),
                    `${method} from ${origin}`
                ).toBe(true);
            }
        }
    });

    it("lets the site change things", () => {
        expect(
            isCrossSiteWrite(
                request("POST", {
                    cookie: SESSION,
                    origin: "https://www.resort.example",
                })
            )
        ).toBe(false);
    });

    it("takes only the site's https origin for a request over https", () => {
        const over = (url: string, origin: string) =>
            isCrossSiteWrite({
                ...request("POST", { cookie: SESSION, origin }),
                url,
            });
        const secure = "https://www.resort.example/api/pages";
        expect(over(secure, "http://www.resort.example")).toBe(true);
        expect(over(secure, "https://www.resort.example")).toBe(false);
        // Behind a proxy that ends TLS, the app can't tell.
        const plain = "http://www.resort.example/api/pages";
        expect(over(plain, "http://www.resort.example")).toBe(false);
        expect(over(plain, "https://www.resort.example")).toBe(false);
    });

    it("ignores X-Forwarded-Host, which anyone can send", () => {
        const forged = request("PATCH", {
            host: "summit-peak.example",
            "x-forwarded-host": "evil.example",
            cookie: SESSION,
            origin: "https://evil.example",
        });
        expect(isCrossSiteWrite(forged)).toBe(true);

        const behindProxy = request("PATCH", {
            host: "localhost:3000",
            "x-forwarded-host": "www.resort.example",
            cookie: SESSION,
            origin: "https://www.resort.example",
        });
        expect(isCrossSiteWrite(behindProxy)).toBe(true);
        expect(
            isCrossSiteWrite(behindProxy, {
                allowedOrigins: ["https://www.resort.example"],
            })
        ).toBe(false);
    });

    it("knows the session cookie by its __Host- name too", () => {
        const fromElsewhere = request("POST", {
            cookie: "__Host-payload-token=abc",
            origin: "https://evil.example",
        });
        expect(isCrossSiteWrite(fromElsewhere)).toBe(true);
    });

    it("lets allowed origins change things", () => {
        const fromSiteUrl = request("POST", {
            host: "internal:3000",
            cookie: SESSION,
            origin: "https://www.resort.example",
        });
        expect(isCrossSiteWrite(fromSiteUrl)).toBe(true);
        expect(
            isCrossSiteWrite(fromSiteUrl, {
                allowedOrigins: ["https://www.resort.example/"],
            })
        ).toBe(false);
    });

    it("leaves page loads alone, from anywhere", () => {
        for (const method of ["GET", "HEAD", "OPTIONS"]) {
            expect(
                isCrossSiteWrite(
                    request(method, {
                        cookie: SESSION,
                        origin: "https://evil.example",
                        "sec-fetch-site": "cross-site",
                    })
                )
            ).toBe(false);
        }
    });

    it("leaves requests without the session cookie alone", () => {
        expect(
            isCrossSiteWrite(
                request("POST", {
                    cookie: "other=1",
                    origin: "https://evil.example",
                })
            )
        ).toBe(false);
        expect(
            isCrossSiteWrite(
                request("POST", {
                    authorization: "users API-Key abc",
                    origin: "https://evil.example",
                })
            )
        ).toBe(false);
        expect(
            isCrossSiteWrite(
                request("POST", {
                    cookie: "mine-token=abc",
                    origin: "https://evil.example",
                }),
                { sessionCookie: "mine-token" }
            )
        ).toBe(true);
    });

    it("without an Origin, goes by what the browser says", () => {
        const post = (site?: string) =>
            isCrossSiteWrite(
                request("POST", {
                    cookie: SESSION,
                    ...(site && { "sec-fetch-site": site }),
                })
            );
        expect(post("cross-site")).toBe(true);
        expect(post("same-site")).toBe(true);
        expect(post("same-origin")).toBe(false);
        // Not a browser, so not forged by another site.
        expect(post()).toBe(false);
    });
});
