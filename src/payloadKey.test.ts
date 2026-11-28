import type { Payload } from "payload";
import { describe, expect, it } from "vitest";

import { payloadFor, payloadKey } from "./payloadKey.ts";

describe("payloadKey", () => {
    it("names each instance once, and finds it by its name", () => {
        const one = {} as Payload;
        const two = {} as Payload;
        const key = payloadKey(one);
        expect(payloadKey(one)).toBe(key);
        expect(payloadKey(two)).not.toBe(key);
        expect(payloadFor(key)).toBe(one);
        expect(payloadFor(payloadKey(two))).toBe(two);
    });

    it("refuses a name it never gave", () => {
        expect(() => payloadFor("nope")).toThrow("no Payload instance");
    });
});
