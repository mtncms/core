import { createServer, type IncomingHttpHeaders, type Server } from "node:http";
import type { AddressInfo } from "node:net";

import type { Config, PayloadRequest } from "payload";
import {
    afterAll,
    beforeAll,
    beforeEach,
    describe,
    expect,
    it,
    vi,
} from "vitest";

import { uploadStorage } from "./storage.ts";

const base64 = (value: unknown) =>
    Buffer.from(JSON.stringify(value)).toString("base64url");

const expires = Math.floor(Date.now() / 1000) + 3600;
const OIDC_TOKEN = `${base64({ alg: "none" })}.${base64({ exp: expires })}.x`;

interface Call {
    method: string;
    url: URL;
    headers: IncomingHttpHeaders;
    body: string;
}

/** Stands in for Vercel's Blob API, and keeps what it was sent. */
let api: Server;
let calls: Call[] = [];

beforeAll(async () => {
    api = createServer((req, res) => {
        let body = "";
        req.on("data", (chunk: Buffer) => (body += chunk.toString()));
        req.on("end", () => {
            const url = new URL(req.url!, "http://api");
            calls.push({
                method: req.method!,
                url,
                headers: req.headers,
                body,
            });
            res.setHeader("Content-Type", "application/json");
            if (url.pathname !== "/signed-token") return res.end("{}");
            const scope = JSON.parse(body) as object;
            res.end(
                JSON.stringify({
                    delegationToken: `${base64({ storeId: "AbC", ...scope })}.signature`,
                    clientSigningToken: "key",
                })
            );
        });
    });
    await new Promise<void>((done) => api.listen(0, "127.0.0.1", done));
    const { port } = api.address() as AddressInfo;
    vi.stubEnv("VERCEL_BLOB_API_URL", `http://127.0.0.1:${port}`);
    vi.stubEnv("VERCEL_OIDC_TOKEN", OIDC_TOKEN);
    vi.stubEnv("BLOB_READ_WRITE_TOKEN", "");
});

afterAll(() => {
    vi.unstubAllEnvs();
    api.close();
});

beforeEach(() => {
    calls = [];
});

/** The images collection, with a Blob store's storage applied. */
async function images() {
    let config = {
        collections: [{ slug: "images", upload: true, fields: [] }],
    } as unknown as Config;
    for (const adapter of uploadStorage({ blob: { storeId: "store_AbC" } })) {
        config = await adapter.init(config);
    }
    const collection = config.collections![0]!;
    if (typeof collection.upload !== "object") throw new Error("No upload.");
    return { collection, upload: collection.upload };
}

const request = (role: string) =>
    ({
        user: { role, email: "editor@example.com" },
        t: (key: string) => key,
        payload: {
            secret: "secret",
            config: { custom: { mtncms: {} } },
            collections: {},
            find: () => ({ docs: [] }),
            db: { findOne: () => null },
        },
        context: {},
    }) as unknown as PayloadRequest;

describe("Vercel Blob storage", () => {
    it("signs in with the OIDC token and the store's ID", async () => {
        const { upload } = await images();
        await upload.fileOperations!.delete({
            key: "images/a.jpg",
            req: request("edit"),
        });
        expect(calls).toHaveLength(1);
        expect(calls[0]!.headers).toMatchObject({
            authorization: `Bearer ${OIDC_TOKEN}`,
            "x-vercel-blob-store-id": "AbC",
        });
    });

    it("has the browser send a file to an address signed for it alone", async () => {
        const { upload } = await images();
        const instructions = await upload.uploadInstructions!.generate({
            collectionSlug: "images",
            filename: "Lift line.jpg",
            filesize: 1234,
            mimeType: "image/jpeg",
            req: request("edit"),
        });
        if (instructions.type !== "http")
            throw new Error("Not a plain upload.");

        const scope = JSON.parse(calls[0]!.body) as { pathname: string };
        expect(scope).toMatchObject({
            operations: ["put"],
            maximumSizeInBytes: 1234,
            allowedContentTypes: ["image/jpeg"],
        });
        expect(scope.pathname).toMatch(/^images\/[\w-]+\/[^/]+\.jpg$/);

        const { url, method, headers } = instructions.request;
        expect(method).toBe("PUT");
        const signed = new URL(url).searchParams;
        expect(signed.get("pathname")).toBe(scope.pathname);
        expect(signed.get("vercel-blob-allow-overwrite")).toBe("false");
        expect(signed.get("vercel-blob-signature")).toBeTruthy();
        // The browser never gets the site's own credentials.
        expect(JSON.stringify({ url, headers })).not.toContain(OIDC_TOKEN);
    });

    it("refuses an upload from someone who can't edit", async () => {
        const { upload } = await images();
        await expect(
            upload.uploadInstructions!.generate({
                collectionSlug: "images",
                filename: "a.jpg",
                filesize: 1,
                mimeType: "image/jpeg",
                req: request("none"),
            })
        ).rejects.toThrow();
        expect(calls).toHaveLength(0);
    });

    it("serves files from the store's public address", async () => {
        const { collection } = await images();
        const url = collection.fields.find(
            (field) => "name" in field && field.name === "url"
        ) as { hooks: { afterRead: ((args: unknown) => unknown)[] } };
        const doc = { filename: "a b.jpg", prefix: "images" };
        expect(
            await url.hooks.afterRead[0]!({
                data: doc,
                value: undefined,
                req: request("edit"),
            })
        ).toBe("https://abc.public.blob.vercel-storage.com/images/a%20b.jpg");
    });
});
