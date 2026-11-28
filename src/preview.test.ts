import type { PayloadRequest } from "payload";
import { describe, expect, it } from "vitest";

import {
    documentPath,
    parseSeason,
    previewAdmin,
    previewRedirectPath,
} from "./preview.ts";

const request = "https://resort.example/next/preview?path=x";

describe("previewRedirectPath", () => {
    it("goes to the requested path", () => {
        expect(previewRedirectPath(request, "/news/new-lift", null)).toBe(
            "/news/new-lift"
        );
        expect(previewRedirectPath(request, "/?a=1", null)).toBe("/?a=1");
    });

    it("falls back to the page the editor came from", () => {
        expect(
            previewRedirectPath(
                request,
                null,
                "https://resort.example/events/race?x=1"
            )
        ).toBe("/events/race?x=1");
    });

    it.each([
        "https://evil.example/",
        "//evil.example/",
        "/\\evil.example/",
        "javascript:alert(1)",
        "blog",
        "/.//evil.example/",
        "/..//evil.example/",
        "/%2e%2e//evil.example/",
        "/a/..//evil.example/",
        "/./\\evil.example/",
    ])("never leaves the site for path %j", (path) => {
        expect(previewRedirectPath(request, path, null)).toBe("/");
    });

    it("ignores referers from other sites and the preview routes", () => {
        expect(
            previewRedirectPath(request, null, "https://evil.example/x")
        ).toBe("/");
        expect(
            previewRedirectPath(
                request,
                null,
                "https://resort.example/next/exit-preview"
            )
        ).toBe("/");
        expect(previewRedirectPath(request, null, "not a url")).toBe("/");
        expect(
            previewRedirectPath(
                request,
                null,
                "https://resort.example//evil.example/"
            )
        ).toBe("/");
    });
});

describe("previewAdmin", () => {
    const req = {
        payload: { config: { serverURL: "" } },
        url: "https://resort.example/admin/collections/news/1",
        headers: new Headers({ host: "resort.example" }),
    } as unknown as PayloadRequest;

    it("previews a document at its page", async () => {
        const { preview, livePreview } = previewAdmin("news");
        const expected =
            "https://resort.example/next/preview?path=%2Fnews%2Fnew-lift";
        expect(
            await preview?.(
                { slug: "new-lift" },
                { req, locale: "", token: null }
            )
        ).toBe(expected);
        const url = livePreview?.url;
        expect(
            typeof url === "function"
                ? await url({ data: { slug: "new-lift" }, req } as never)
                : url
        ).toBe(expected);
    });

    it("previews at the address the browser has, behind a proxy that ends TLS", async () => {
        // The app is reached over plain HTTP, and an http: frame is refused
        // by the admin's frame-src.
        const proxied = {
            payload: { config: { serverURL: "" } },
            url: "http://resort.example/admin/collections/news/1",
            origin: "http://resort.example",
            headers: new Headers({
                host: "resort.example",
                "x-forwarded-proto": "https",
            }),
        } as unknown as PayloadRequest;
        const { preview } = previewAdmin("news");
        expect(
            await preview?.(
                { slug: "new-lift" },
                { req: proxied, locale: "", token: null }
            )
        ).toBe("https://resort.example/next/preview?path=%2Fnews%2Fnew-lift");
    });

    it("has nothing to preview before a document has a slug", async () => {
        const { preview } = previewAdmin("pages");
        expect(await preview?.({}, { req, locale: "", token: null })).toBe(
            null
        );
    });

    it("previews in the language being edited, the resort's own at the root", async () => {
        // A French resort on a deployment whose config defaults to English.
        const french = (locale: string) =>
            ({
                payload: {
                    config: {
                        serverURL: "",
                        localization: { defaultLocale: "en" },
                        custom: { mtncms: { resort: "demo" } },
                    },
                },
                url: "https://resort.example/admin",
                headers: new Headers({ host: "resort.example" }),
                locale,
                context: { mtncmsResort: { slug: "demo", locale: "fr" } },
            }) as unknown as PayloadRequest;
        const { preview } = previewAdmin("pages");
        const path = async (locale: string, slug: string) =>
            new URL(
                (await preview?.(
                    { slug },
                    { req: french(locale), locale, token: null }
                )) as string
            ).searchParams.get("path");
        expect(await path("fr", "plan-des-pistes")).toBe("/plan-des-pistes");
        expect(await path("en", "trail-map")).toBe("/en/trail-map");
    });

    it("puts the home page at the site's address", () => {
        expect(documentPath("pages", "home")).toBe("/");
        expect(documentPath("pages", "about")).toBe("/about");
        expect(documentPath("jobs", "patroller")).toBe("/jobs/patroller");
    });
});

describe("parseSeason", () => {
    it("only accepts seasons", () => {
        expect(parseSeason("summer")).toBe("summer");
        expect(parseSeason("closed")).toBeUndefined();
        expect(parseSeason(undefined)).toBeUndefined();
    });
});
