import { s3Storage } from "@payloadcms/storage-s3";
import type { StorageAdapter } from "payload";

import { mayUploadDirectly } from "./demo.ts";
import { vercelBlobStorage } from "./vercelBlob.ts";

/**
 * Each upload collection has its own folder in the bucket, as it does in
 * `mediaDir`, so an image and a document with the same name don't clash.
 */
const FOLDERS = {
    images: "images",
    documents: "documents",
    fonts: "fonts",
} as const;

export interface UploadStorageOptions {
    /**
     * Vercel Blob, with the ID of a public store (Vercel sets
     * `BLOB_STORE_ID` when one is connected to the project). The site signs
     * in to it with the project's OIDC token. Files are served from the
     * store's CDN, and editors' browsers upload straight to it, past
     * Vercel's 4.5 MB request limit.
     */
    blob?: { storeId: string };
    /**
     * An S3-compatible bucket: AWS S3, Cloudflare R2, Backblaze B2, MinIO.
     * Files are served through the site, or from `publicUrl` (a public
     * bucket domain or CDN) when set. Editors' browsers upload straight to
     * it too, with an address the site signs, so a large photo doesn't
     * pass through the site and whatever is in front of it: the bucket's
     * CORS settings must allow `PUT` from the site's domain.
     */
    s3?: {
        bucket: string;
        /** Default "auto", as R2 wants. */
        region?: string;
        /** For a service other than AWS's: path-style addresses then. */
        endpoint?: string;
        credentials?: { accessKeyId: string; secretAccessKey: string };
        /** The address files are served from, rather than the site. */
        publicUrl?: string;
        /**
         * The address a file is served from, in place of `publicUrl`'s:
         * for a proxy in front of the bucket that maps addresses to its
         * keys in its own way. `prefix` is the file's folder in the
         * bucket; `filename` isn't encoded.
         */
        fileURL?: (file: { filename: string; prefix?: string }) => string;
    };
    /**
     * `false` when each file's whole folder in the bucket is set elsewhere:
     * a resort's `storageFolder`, which comes ahead of the collection's
     * folder. A file goes in its collection's folder otherwise.
     */
    collectionFolders?: boolean;
}

/**
 * Where Media, Documents and Fonts keep their files, for the config's
 * `storage`: Vercel Blob or an S3-compatible bucket, or neither, for local
 * folders (`mediaDir`), which a serverless host's disk doesn't keep.
 *
 * Both adapters are always present, enabled or not, so the database
 * schema (each file's folder) doesn't depend on where a site keeps its
 * files: moving to a bucket is no schema change. Nor does the admin's
 * import map: neither adds a component to the admin.
 *
 * Fonts served from another domain (Vercel Blob or `publicUrl`) load only
 * when it sends CORS headers: browsers refuse a font from elsewhere
 * without them, and the site falls back to its default font. Allow GET
 * from the site's domain in the bucket's CORS settings.
 */
export function uploadStorage({
    blob,
    s3,
    collectionFolders = true,
}: UploadStorageOptions = {}): StorageAdapter[] {
    if (blob && s3) {
        throw new Error(
            "MtnCMS: uploads can go to only one place, but both Vercel Blob and an S3 bucket are set. Unset one."
        );
    }
    const publicUrl = withoutTrailingSlash(s3?.publicUrl);

    // Where a bucket's file is served from, when not through the site.
    const s3FileURL =
        s3?.fileURL ??
        (publicUrl
            ? ({ filename, prefix }: { filename: string; prefix?: string }) =>
                  [publicUrl, prefix, encodeURIComponent(filename)]
                      .filter(Boolean)
                      .join("/")
            : undefined);

    // A bucket's folder, served from `s3FileURL` when there is one rather
    // than through the site.
    const bucketCollection = (prefix: string) => ({
        prefix: collectionFolders ? prefix : "",
        ...(s3FileURL && {
            disablePayloadAccessControl: true as const,
            generateFileURL: s3FileURL,
        }),
    });

    // A Blob store's folder. Without collection folders, none either: a
    // storage that's off still adds the `prefix` field, whose hook puts a
    // file's folder within its storage's folder, so it would put the folder
    // set elsewhere (`{storageFolder}/images`) within `images/`.
    const blobCollection = (prefix: string) => ({
        prefix: collectionFolders ? prefix : "",
        disablePayloadAccessControl: true as const,
    });

    return [
        vercelBlobStorage({
            storeId: blob?.storeId,
            access: mayUploadDirectly,
            collections: {
                images: blobCollection(FOLDERS.images),
                documents: blobCollection(FOLDERS.documents),
                fonts: blobCollection(FOLDERS.fonts),
            },
        }),
        s3Storage({
            enabled: Boolean(s3),
            clientUploads: { access: mayUploadDirectly },
            bucket: s3?.bucket ?? "",
            config: {
                region: s3?.region || "auto",
                endpoint: s3?.endpoint || undefined,
                // Path-style addresses work with every S3-compatible service.
                forcePathStyle: Boolean(s3?.endpoint),
                // Checksums only where S3 requires them: by default, the
                // address a browser uploads to carries the checksum of an
                // empty file, computed when it's signed, so the bucket
                // refuses the photo sent to it.
                requestChecksumCalculation: "WHEN_REQUIRED",
                responseChecksumValidation: "WHEN_REQUIRED",
                credentials: s3?.credentials,
            },
            collections: {
                images: bucketCollection(FOLDERS.images),
                documents: bucketCollection(FOLDERS.documents),
                fonts: bucketCollection(FOLDERS.fonts),
            },
        }),
    ];
}

function withoutTrailingSlash(url: string | undefined) {
    return url?.replace(/\/+$/, "") || undefined;
}
