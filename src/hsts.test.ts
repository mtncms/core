import { describe, expect, it } from "vitest";

import { parseStrictTransportSecurity } from "./hsts.ts";

describe("parseStrictTransportSecurity", () => {
    it("writes its directives the standard way", () => {
        expect(parseStrictTransportSecurity("max-age=300")).toBe("max-age=300");
        expect(
            parseStrictTransportSecurity(
                ' PRELOAD ;max-age="63072000"; includesubdomains; '
            )
        ).toBe("max-age=63072000; includeSubDomains; preload");
        // How a site turns it off.
        expect(parseStrictTransportSecurity("max-age=0")).toBe("max-age=0");
    });

    it("refuses what browsers would read differently, or not at all", () => {
        for (const value of [
            "",
            "includeSubDomains",
            "max-age=-1",
            "max-age=1y",
            "max-age=300; max-age=600",
            "max-age=300; includeSubdomain",
            "max-age=300; preload=yes",
            "max-age=31536000; preload",
            "max-age=300; includeSubDomains; preload",
        ]) {
            expect(() => parseStrictTransportSecurity(value, "X")).toThrow(
                /^X: /
            );
        }
    });
});
