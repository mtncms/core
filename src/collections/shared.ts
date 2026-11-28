import {
    authenticated,
    editors,
    publishedOrAuthenticated,
    scoped,
} from "../access.ts";
import {
    rememberVisible,
    revalidateContent,
    revalidateDeletedContent,
} from "../revalidate.ts";

/**
 * Pages and content: visitors read what's published, the resort's editors
 * everything. Versions are for editors only: Payload otherwise reads them
 * with `read`, which would show visitors every version ever published,
 * text since taken out included.
 */
export const contentAccess = {
    read: scoped(publishedOrAuthenticated),
    readVersions: scoped(authenticated),
    create: scoped(editors),
    update: scoped(editors),
    delete: scoped(editors),
};

export const contentHooks = {
    beforeChange: [rememberVisible],
    afterChange: [revalidateContent],
    afterDelete: [revalidateDeletedContent],
};

/**
 * What an upload's file is served with, when the site serves it (locally
 * or from a bucket; a bucket's own domain sets its own).
 *
 * Caching: every upload is public, but its address isn't versioned: an
 * editor can replace the file under the same name. So browsers keep it a
 * day, then show their copy while they check for a newer one.
 *
 * A sandbox: files are served on the site's address, the admin's too, and
 * an editor's browser can upload one with a type of its choosing, so a file
 * opened on its own runs no script. Images, fonts and media are unaffected
 * where a page shows them. PDFs are left out, as browsers don't open a
 * sandboxed one; one whose type says more than that (a list, like
 * "application/pdf;a,text/html", which browsers read as its last) isn't.
 */
export function cacheUploads({ headers }: { headers: Headers }) {
    headers.set(
        "Cache-Control",
        "public, max-age=86400, stale-while-revalidate=604800"
    );
    headers.set("X-Content-Type-Options", "nosniff");
    if (!PDF.test(headers.get("Content-Type")?.trim() ?? "")) {
        headers.set("Content-Security-Policy", UPLOAD_POLICY);
    }
    return headers;
}

const PDF = /^application\/pdf(?:\s*;[^,]*)?$/i;

export const UPLOAD_POLICY =
    "sandbox; default-src 'none'; img-src 'self' data:; media-src 'self'; style-src 'unsafe-inline'";
