import type {
    CollectionConfig,
    Config,
    FieldHookArgs,
    PayloadRequest,
    TextField,
} from "payload";
import { describe, expect, it } from "vitest";

import { mtnCMS } from "./plugin.ts";

const config = mtnCMS({ resort: "demo" })({
    collections: [{ slug: "users", auth: true, fields: [] }],
} as unknown as Config) as { collections: CollectionConfig[] };

const collection = (slug: string) => {
    const found = config.collections.find((c) => c.slug === slug);
    if (!found) throw new Error(`No ${slug} collection`);
    return found;
};

const titleField = (slug: string) =>
    collection(slug).fields.find(
        (field) => "name" in field && field.name === "title"
    ) as TextField | undefined;

/** The title the admin shows for one of `slug`'s documents in `language`. */
function titleIn(slug: string, language: string): unknown {
    const [afterRead] = titleField(slug)?.hooks?.afterRead ?? [];
    return afterRead?.({
        value: "stored",
        req: { i18n: { language } } as unknown as PayloadRequest,
    } as FieldHookArgs);
}

const SETTINGS = ["site-settings", "header", "footer"];

describe("the settings documents' titles", () => {
    it.each(SETTINGS)("titles %s with a hidden field, never edited", (slug) => {
        expect(collection(slug).admin?.useAsTitle).toBe("title");
        const title = titleField(slug);
        expect(title).toMatchObject({ type: "text", admin: { hidden: true } });
        expect(title).not.toHaveProperty("required");
        expect(title).not.toHaveProperty("unique");
        expect(title).not.toHaveProperty("localized");
    });

    it("reads the collection's label in the editor's language", () => {
        expect(titleIn("site-settings", "en")).toBe("Site settings");
        expect(titleIn("header", "en")).toBe("Header");
        expect(titleIn("footer", "en")).toBe("Footer");
        expect(titleIn("site-settings", "fr")).toBe("Paramètres du site");
        expect(titleIn("header", "fr")).toBe("En-tête");
        expect(titleIn("footer", "de")).toBe("Fußzeile");
        // A language MtnCMS's admin doesn't have reads in English.
        expect(titleIn("footer", "nl")).toBe("Footer");
    });

    it("gives a new document its English label before the first save", () => {
        expect(titleField("header")?.defaultValue).toBe("Header");
        expect(titleField("site-settings")?.defaultValue).toBe("Site settings");
    });

    it.each(SETTINGS)("shows only the label as %s's breadcrumb", (slug) => {
        expect(
            collection(slug).admin?.components?.edit?.beforeDocumentControls
        ).toContain("@mtncms/core/admin#SettingsStepNav");
    });
});
