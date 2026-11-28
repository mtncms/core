import { describe, expect, it } from "vitest";

import { cacheUploads, UPLOAD_POLICY } from "./collections/shared.ts";

const served = (type?: string) =>
    cacheUploads({
        headers: new Headers(type ? { "Content-Type": type } : {}),
    });

describe("an upload's file", () => {
    it("is cached, and never sniffed", () => {
        const headers = served("image/png");
        expect(headers.get("Cache-Control")).toMatch(/max-age=86400/);
        expect(headers.get("X-Content-Type-Options")).toBe("nosniff");
    });

    it("runs no script when it's opened on its own", () => {
        for (const type of [
            "image/png",
            "image/svg+xml",
            "text/plain",
            "text/plain;a,text/html",
            "application/pdf;a,text/html",
            "text/html",
            undefined,
        ]) {
            expect(served(type).get("Content-Security-Policy"), type).toBe(
                UPLOAD_POLICY
            );
        }
    });

    it("leaves PDFs, which browsers don't open in a sandbox", () => {
        expect(served("application/pdf").get("Content-Security-Policy")).toBe(
            null
        );
        expect(
            served("Application/PDF; charset=binary").get(
                "Content-Security-Policy"
            )
        ).toBe(null);
    });
});
