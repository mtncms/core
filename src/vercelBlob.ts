import { cloudStoragePlugin } from "@payloadcms/plugin-cloud-storage";
import type {
    Adapter,
    CollectionOptions,
} from "@payloadcms/plugin-cloud-storage/types";
import {
    buildStoragePathData,
    getFilePrefix,
    resolveSignedURLKey,
} from "@payloadcms/plugin-cloud-storage/utilities";
import {
    BlobNotFoundError,
    copy,
    del,
    head,
    issueSignedToken,
    presignUrl,
    put,
} from "@vercel/blob";
import {
    Forbidden,
    type StorageAdapter,
    type UploadInstructionsAccess,
} from "payload";
import {
    assertClientUploadAllowed,
    getRangeRequestInfo,
} from "payload/internal";

/** Stores are public: the files are a website's, served from its CDN. */
const ACCESS = "public";

/** A year: a file that changes gets a new address. */
const MAX_AGE = 60 * 60 * 24 * 365;

/** How long an editor's browser has to send a file once it's allowed to. */
const UPLOAD_WINDOW = 60 * 60 * 1000;

interface VercelBlobOptions {
    /** The store's ID (`BLOB_STORE_ID`). Without one, files stay on disk. */
    storeId: string | undefined;
    /** Who may upload straight from their browser to the store. */
    access: UploadInstructionsAccess;
    collections: Record<string, Omit<CollectionOptions, "adapter">>;
}

/**
 * Payload storage in a Vercel Blob store, signed in to with the OIDC token
 * Vercel gives each deployment. Payload's own adapter takes only a store's
 * read-write token, which Vercel doesn't add to a project unless asked, and
 * can't be asked by its Deploy Button.
 *
 * Without a store it still adds its fields, so the schema is the same.
 */
export function vercelBlobStorage({
    storeId,
    access,
    collections,
}: VercelBlobOptions): StorageAdapter {
    const adapter = storeId ? blobAdapter(storeId, access) : null;
    return {
        name: "vercel-blob",
        collections: Object.keys(collections),
        init: cloudStoragePlugin({
            enabled: Boolean(adapter),
            collections: Object.fromEntries(
                Object.entries(collections).map(([slug, options]) => [
                    slug,
                    { ...options, adapter },
                ])
            ),
        }),
    };
}

function blobAdapter(
    storeId: string,
    access: UploadInstructionsAccess
): Adapter {
    // The SDK finds the OIDC token itself, for each call: it's the request's.
    const store = { storeId };
    const baseUrl = `https://${storeId.replace(/^store_/, "").toLowerCase()}.${ACCESS}.blob.vercel-storage.com`;

    const deleteFile = async ({
        storageFilePath,
    }: {
        storageFilePath: string;
    }) => {
        await del(storageFilePath, store);
    };

    return ({ collection, prefix: collectionPrefix = "" }) => ({
        name: "vercel-blob",
        handleUpload: async ({ data, file, storageFilePath }) => {
            await put(storageFilePath, file.buffer, {
                ...store,
                access: ACCESS,
                allowOverwrite: true,
                cacheControlMaxAge: MAX_AGE,
                contentType: file.mimeType,
            });
            return data;
        },
        handleDelete: deleteFile,
        deleteFile,
        copyFile: async ({ from, to }) => {
            const { contentType } = await head(from, store);
            await copy(from, to, {
                ...store,
                access: ACCESS,
                allowOverwrite: false,
                cacheControlMaxAge: MAX_AGE,
                contentType,
            });
        },
        generateURL: ({ filename, prefix }) => {
            const { storageFilePath } = buildStoragePathData({
                collectionPrefix,
                docPrefix: prefix,
                filename,
            });
            return `${baseUrl}/${storageFilePath.split("/").map(encodeURIComponent).join("/")}`;
        },
        // Visitors get files from the store's CDN. This is for Payload, which
        // reads back what a browser uploaded, and images it resizes again.
        staticHandler: async (
            req,
            {
                doc,
                headers: incomingHeaders,
                params: { filename, isOriginal, operation, uploadReference },
            }
        ) => {
            const { storageFilePath } = buildStoragePathData({
                collectionPrefix,
                docPrefix: await getFilePrefix({
                    collection,
                    collectionPrefix,
                    doc,
                    filename,
                    isOriginal,
                    req,
                    uploadReference,
                }),
                filename,
            });
            let blob;
            try {
                blob = await head(storageFilePath, store);
            } catch (error) {
                if (error instanceof BlobNotFoundError) {
                    return new Response(null, { status: 404 });
                }
                throw error;
            }
            const range = getRangeRequestInfo({
                fileSize: blob.size,
                rangeHeader:
                    operation === "transform" ? null : req.headers.get("range"),
            });
            const headers = new Headers(incomingHeaders);
            for (const [name, value] of Object.entries(range.headers)) {
                headers.set(name, value);
            }
            if (range.type === "invalid") {
                return new Response(null, { headers, status: range.status });
            }
            headers.set("Content-Type", blob.contentType);
            const file = await fetch(blob.url, {
                headers: {
                    // As stored, so it's the length the headers say.
                    "Accept-Encoding": "identity",
                    ...(range.type === "partial" && {
                        Range: `bytes=${range.rangeStart}-${range.rangeEnd}`,
                    }),
                },
            });
            if (!file.ok) return new Response(null, { status: file.status });
            return new Response(file.body, { headers, status: range.status });
        },
        uploadInstructions: {
            enabled: true,
            useInAdmin: true,
            requiresUploadReceipt: true,
            // The browser sends the file to an address signed for that one
            // file, as it does to a bucket.
            generate: async ({
                collectionSlug,
                docPrefix,
                filename,
                filesize,
                mimeType,
                overrideAccess,
                req,
            }) => {
                if (
                    !overrideAccess &&
                    !(await access({ collectionSlug, req }))
                ) {
                    throw new Forbidden(req.t);
                }
                assertClientUploadAllowed({ collection, filename, mimeType });
                const { sanitizedFilename, storageFilePath, uploadReference } =
                    await resolveSignedURLKey({
                        collectionPrefix,
                        collectionSlug,
                        docPrefix,
                        filename,
                        req,
                    });
                const token = await issueSignedToken({
                    ...store,
                    pathname: storageFilePath,
                    operations: ["put"],
                    validUntil: Date.now() + UPLOAD_WINDOW,
                    maximumSizeInBytes: filesize,
                    ...(mimeType && { allowedContentTypes: [mimeType] }),
                });
                const { presignedUrl } = await presignUrl(token, {
                    access: ACCESS,
                    operation: "put",
                    pathname: storageFilePath,
                    addRandomSuffix: false,
                    allowOverwrite: false,
                    cacheControlMaxAge: MAX_AGE,
                });
                return {
                    type: "http",
                    file: {
                        filename: sanitizedFilename,
                        mimeType,
                        size: filesize,
                        uploadReference,
                    },
                    request: {
                        method: "PUT",
                        url: presignedUrl,
                        // What the SDK's own browser upload sends.
                        headers: {
                            "x-vercel-blob-access": ACCESS,
                            ...(mimeType && { "x-content-type": mimeType }),
                        },
                    },
                };
            },
        },
    });
}
