import { describe, expect, it } from "vitest";

import { de } from "./i18n/de.ts";
import { en } from "./i18n/en.ts";
import { es } from "./i18n/es.ts";
import { fr } from "./i18n/fr.ts";
import {
    createTranslator,
    LANGUAGES,
    messagesFor,
    translator,
    type MessageKey,
} from "./i18n/index.ts";
import { it as italian } from "./i18n/it.ts";
import { localization } from "./localization.ts";
import { contentLanguages } from "./routing.ts";
import { formatUpdated } from "./render/format.ts";

const placeholders = (message: string) =>
    [...message.matchAll(/\{(\w+)\}/g)].map((match) => match[1]).sort();

describe("dictionaries", () => {
    it.each([
        ["fr", fr],
        ["de", de],
        ["it", italian],
        ["es", es],
    ])("%s has English's placeholders in every message", (_, messages) => {
        for (const key of Object.keys(en) as MessageKey[]) {
            expect([key, placeholders(messages[key])]).toEqual([
                key,
                placeholders(en[key]),
            ]);
        }
    });

    it("has the languages MtnManager writes in", () => {
        expect([...LANGUAGES].sort()).toEqual(["de", "en", "es", "fr", "it"]);
    });

    it("picks a locale's language, or English", () => {
        expect(messagesFor("fr-CA")).toBe(fr);
        expect(messagesFor("de-CH")).toBe(de);
        expect(messagesFor("nl")).toBe(en);
    });
});

describe("translator", () => {
    it("fills placeholders, formatting numbers for the locale", () => {
        expect(
            translator("fr")("gauge.liftsOpen", { open: 1200, total: 1500 })
        ).toBe("Remontées : 1 200 ouvertes sur 1 500");
    });

    it("leaves a placeholder without a value as it is", () => {
        expect(translator("en")("hours.open")).toBe("Open {hours}");
    });

    it("picks the plural form the language needs", () => {
        const fr = translator("fr");
        expect(fr.count("parking.spaces", 1)).toBe("1 place");
        expect(fr.count("parking.spaces", 0)).toBe("0 place");
        expect(fr.count("parking.spaces", 40)).toBe("40 places");
        expect(translator("en").count("parking.spaces", 0)).toBe("0 spaces");
    });

    it("splits rich text around its placeholders", () => {
        const link = { href: "/privacy" };
        expect(
            translator("en").parts("powderAlerts.consent", {
                resort: "Summit Peak",
                privacy: link,
            })
        ).toEqual([
            "I agree to receive recurring automated powder alerts from ",
            "Summit Peak",
            " at this number and to the ",
            link,
            ". Message and data rates may apply. Reply STOP to cancel at any time.",
        ]);
    });

    it("hands a client component only the messages it uses", () => {
        const picked = translator("de").pick("webcams.play", "webcams.pause");
        expect(picked).toEqual({
            "webcams.play": "Abspielen",
            "webcams.pause": "Pause",
        });
        expect(createTranslator("de", picked)("webcams.play")).toBe(
            "Abspielen"
        );
    });

    it("words the formatters' text in the page's language", () => {
        const now = new Date("2026-10-06T18:00:00Z");
        expect(
            formatUpdated(
                "2026-10-05T13:45:00Z",
                "Europe/Zurich",
                translator("de-CH"),
                now
            )
        ).toBe("Aktualisiert am 5. Okt. um 15:45");
    });
});

describe("content localization", () => {
    it("has every language, the site's own the default", () => {
        const config = localization({ locale: "fr-CA" });
        expect(config.defaultLocale).toBe("fr");
        expect(config.fallback).toBe(true);
        expect(config.locales.map((locale) => locale.code)).toEqual([
            "en",
            "fr",
            "de",
            "it",
            "es",
        ]);
    });

    it("adds a site's own language when MtnCMS has no wording in it", () => {
        expect(contentLanguages("nl-BE")).toEqual([
            "en",
            "fr",
            "de",
            "it",
            "es",
            "nl",
        ]);
    });
});
