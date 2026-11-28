import { postgresAdapter } from "@payloadcms/db-postgres";
import type { SanitizedCollectionConfig } from "payload";
import { describe, expect, it } from "vitest";

import { defineMtnConfig } from "./config.ts";
import { mtnManagerSignIn } from "./mtnmanager/signIn.ts";
import { uploadStorage, type UploadStorageOptions } from "./storage.ts";
import { UPLOAD_SESSIONS_COLLECTION } from "./uploadSessions.ts";

/** The upload sessions collection in a site's config, with `storage`. */
async function uploadSessions(storage: UploadStorageOptions) {
    const config = await defineMtnConfig({
        resort: "summit-peak",
        secret: "a secret long enough for the sessions test, 32+",
        // Never connects: the config is only built.
        db: postgresAdapter({
            pool: { connectionString: "postgres://unused@127.0.0.1:1/unused" },
        }),
        storage: uploadStorage(storage),
        mtncms: {
            dataSource: null,
            seed: false,
            syncAmenities: false,
            signIn: mtnManagerSignIn({ clientId: "c", clientSecret: "s" }),
            passwordSignIn: false,
        },
    });
    return config.collections.filter(
        ({ slug }) => slug === UPLOAD_SESSIONS_COLLECTION
    );
}

/** What the schema is built from: everything but functions and endpoints. */
function schemaOf(collection: SanitizedCollectionConfig) {
    const { endpoints: _endpoints, ...rest } = collection;
    return JSON.parse(JSON.stringify(rest)) as unknown;
}

describe("the upload sessions collection", () => {
    it("is in the schema whatever the storage, as Payload makes it for a bucket", async () => {
        const local = await uploadSessions({});
        const bucket = await uploadSessions({
            s3: { bucket: "uploads", endpoint: "https://r2.example.com" },
        });
        expect(local).toHaveLength(1);
        expect(bucket).toHaveLength(1);
        expect(schemaOf(local[0]!)).toEqual(schemaOf(bucket[0]!));
    });
});
