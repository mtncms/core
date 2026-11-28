import type { CollectionConfig, Config, Field } from "payload";
import { describe, expect, it } from "vitest";

import { mtnCMS } from "./plugin.ts";
import { themeCss } from "./render/context.ts";

function siteSettingsField(name: string) {
    const config = mtnCMS({ resort: "demo" })({
        collections: [{ slug: "users", auth: true, fields: [] }],
    } as unknown as Config) as Config & { collections: CollectionConfig[] };
    const settings = config.collections.find(
        (collection) => collection.slug === "site-settings"
    )!;
    const find = (fields: Field[]): Field | undefined => {
        for (const field of fields) {
            if ("name" in field && field.name === name) return field;
            const nested =
                "fields" in field && Array.isArray(field.fields)
                    ? find(field.fields)
                    : field.type === "tabs"
                      ? find(field.tabs.flatMap((tab) => tab.fields))
                      : undefined;
            if (nested) return nested;
        }
        return undefined;
    };
    return find(settings.fields) as Field & {
        defaultValue?: unknown;
        validate: (value: unknown, options: unknown) => unknown;
    };
}

describe("custom CSS", () => {
    it("comes after the theme's custom properties", () => {
        expect(
            themeCss({
                theme: {
                    backgroundColor: "#ffffff",
                    customCss: '\n[data-block="hero"] h1 { color: red; }\n',
                },
            })
        ).toBe(
            ':root{--mtn-color-background:#ffffff;}\n[data-block="hero"] h1 { color: red; }'
        );
    });

    it("can't close its style element", () => {
        const css = themeCss({
            theme: { customCss: "</style><script>alert(1)</script>" },
        });
        expect(css).not.toContain("<");
        expect(css).toBe("\\3c /style>\\3c script>alert(1)\\3c /script>");
    });

    it("is checked when it's saved, in the editor's language", () => {
        const { validate } = siteSettingsField("customCss");
        const request = (language: string) => ({ req: { i18n: { language } } });
        expect(validate("a { color: red; }", request("en"))).toBe(true);
        expect(validate("", request("en"))).toBe(true);
        expect(validate("a::after { content: '<'; }", request("en"))).toMatch(
            /can't contain </
        );
        expect(validate("a".repeat(50_001), request("fr"))).toBe(
            "Restez sous 50 000 caractères."
        );
    });
});
