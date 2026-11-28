import type { Config, Field, FieldHook } from "payload";
import { describe, expect, it } from "vitest";

import { uploadStorage } from "./storage.ts";

const ACCOUNT = "aefb70f8-76d9-414f-8fc8-8ae847e3fead";

/**
 * The upload collections, with a bucket's storage applied: each file's
 * folder set elsewhere (a resort's `storageFolder`), or its collection's.
 */
async function bucketCollections({ collectionFolders = false } = {}) {
    let config = {
        collections: ["images", "documents", "fonts"].map((slug) => ({
            slug,
            upload: true,
            fields: [] as Field[],
        })),
    } as unknown as Config;
    // As Payload's buildConfig applies them.
    for (const adapter of uploadStorage({
        s3: {
            bucket: "uploads",
            endpoint: "https://r2.example.com",
            fileURL: () => "",
        },
        collectionFolders,
    })) {
        config = await adapter.init(config);
    }
    return config.collections!;
}

/** What the `prefix` field's hooks save, given `value` with a new file. */
async function savedPrefix(fields: Field[], value: string) {
    const field = fields.find(
        (each) => "name" in each && each.name === "prefix"
    ) as { hooks?: { beforeChange?: FieldHook[] } };
    let saved: unknown = value;
    for (const hook of field.hooks?.beforeChange ?? []) {
        saved = await hook({
            value: saved,
            previousValue: undefined,
            req: { file: {}, context: {} },
        } as unknown as Parameters<FieldHook>[0]);
    }
    return saved;
}

describe("uploadStorage", () => {
    it("keeps the folder core gives an upload, its resort's", async () => {
        for (const collection of await bucketCollections()) {
            const folder = `${ACCOUNT}/${collection.slug}`;
            expect(await savedPrefix(collection.fields, folder)).toBe(folder);
        }
    });

    it("puts files in their collection's folder by default", async () => {
        for (const collection of await bucketCollections({
            collectionFolders: true,
        })) {
            const prefix = collection.fields.find(
                (each) => "name" in each && each.name === "prefix"
            ) as { defaultValue?: unknown };
            expect(prefix.defaultValue).toBe(collection.slug);
            expect(await savedPrefix(collection.fields, collection.slug)).toBe(
                collection.slug
            );
        }
    });

    it("refuses two places for uploads", () => {
        expect(() =>
            uploadStorage({ blob: { token: "t" }, s3: { bucket: "b" } })
        ).toThrow(/only one place/);
    });
});
