import { describe, expect, it } from "vitest";

import { e164, formatPhone } from "./render/phone.ts";
import {
    COUNTRIES,
    DEFAULT_THRESHOLDS,
    chosenCountries,
    chosenThresholds,
    defaultCountry,
    signupOutcome,
    startingThreshold,
} from "./render/powderAlertSignup.ts";
import metadata from "./render/phoneMetadata.json" with { type: "json" };

const values = <T extends { value: string }>(items: T[]) =>
    items.map((item) => item.value);

describe("powder alert sign-up", () => {
    it("offers the amounts the editor picked, in order", () => {
        expect(values(chosenThresholds(["30cm-12in", "5cm-2in"]))).toEqual([
            "5cm-2in",
            "30cm-12in",
        ]);
        expect(chosenThresholds(undefined)).toEqual([]);
        // A new block's: all but the deepest
        expect(DEFAULT_THRESHOLDS).toEqual([
            "5cm-2in",
            "10cm-4in",
            "15cm-6in",
            "20cm-8in",
        ]);
    });

    it('starts on 10cm (4"), or the first amount without it', () => {
        expect(startingThreshold(chosenThresholds(DEFAULT_THRESHOLDS))).toBe(
            "10cm-4in"
        );
        expect(
            startingThreshold(chosenThresholds(["20cm-8in", "15cm-6in"]))
        ).toBe("15cm-6in");
    });

    it("offers the countries the editor picked, in order", () => {
        expect(chosenCountries(undefined)).toEqual([]);
        expect(chosenCountries(["CA", "US", "XX"]).map((c) => c.iso)).toEqual([
            "US",
            "CA",
        ]);
    });

    it("has formatting for every country it offers", () => {
        expect(Object.keys(metadata.countries).sort()).toEqual(
            COUNTRIES.map((c) => c.iso).sort()
        );
    });

    it("starts on the visitor's country, else the US, else the first", () => {
        expect(defaultCountry(COUNTRIES)).toBe("US");
        expect(defaultCountry(COUNTRIES, "fr-CA")).toBe("CA");
        expect(defaultCountry(COUNTRIES, "de-AT")).toBe("AT");
        // Not offered, or no country in the language
        expect(defaultCountry(COUNTRIES, "pt-BR")).toBe("US");
        expect(defaultCountry(COUNTRIES, "en")).toBe("US");
        // Limited by the editor
        const alps = chosenCountries(["CH", "FR", "IT"]);
        expect(defaultCountry(alps, "en-US")).toBe("CH");
        expect(defaultCountry(alps, "fr-FR")).toBe("FR");
    });

    it("formats numbers as they're typed, the way each country writes them", () => {
        expect(formatPhone("US", "4035")).toBe("(403) 5");
        expect(formatPhone("US", "4035550123")).toBe("(403) 555-0123");
        expect(formatPhone("US", "+1 403-555-0123")).toBe("+1 403 555 0123");
        expect(formatPhone("CH", "0791234567")).toBe("079 123 45 67");
        expect(formatPhone("FR", "0612345678")).toBe("06 12 34 56 78");
        expect(formatPhone("GB", "07700900123")).toBe("07700 900123");
        expect(formatPhone("JP", "09012345678")).toBe("090-1234-5678");
    });

    it("writes numbers in E.164, without a trunk prefix", () => {
        expect(e164("US", "(403) 555-0123")).toBe("+14035550123");
        expect(e164("US", "1 (403) 555-0123")).toBe("+14035550123");
        expect(e164("CH", "079 123 45 67")).toBe("+41791234567");
        expect(e164("GB", "07700 900123")).toBe("+447700900123");
        expect(e164("DE", "01512 3456789")).toBe("+4915123456789");
        // Typed with another country's code
        expect(e164("US", "+41 79 123 45 67")).toBe("+41791234567");
    });

    it("rejects numbers that can't be real", () => {
        expect(e164("US", "555-01")).toBeNull();
        expect(e164("US", "1".repeat(16))).toBeNull();
        expect(e164("US", "")).toBeNull();
        expect(e164("CH", "079 123")).toBeNull();
    });

    it("reads the outcome from the response's status", () => {
        expect(signupOutcome(202)).toBe("pending");
        expect(signupOutcome(400)).toBe("invalid");
        expect(signupOutcome(422)).toBe("blocked");
        expect(signupOutcome(403)).toBe("unavailable");
        expect(signupOutcome(404)).toBe("unavailable");
        expect(signupOutcome(429)).toBe("rateLimited");
        expect(signupOutcome(500)).toBe("error");
        expect(signupOutcome(200)).toBe("error");
    });
});
