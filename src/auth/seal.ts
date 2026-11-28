import {
    createCipheriv,
    createDecipheriv,
    createHash,
    randomBytes,
} from "node:crypto";

/**
 * Encrypts `value` with a key derived from the site's secret, for what the
 * sign-in keeps out of reach: the cookie holding a sign-in's secrets, and
 * each user's refresh token in the database. AES-256-GCM, so a changed
 * value doesn't open.
 */
export function seal(secret: string, value: unknown): string {
    const iv = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", key(secret), iv);
    const sealed = Buffer.concat([
        cipher.update(JSON.stringify(value), "utf8"),
        cipher.final(),
    ]);
    return Buffer.concat([iv, cipher.getAuthTag(), sealed]).toString(
        "base64url"
    );
}

/** What `seal()` sealed, or undefined if it's been changed or isn't one. */
export function unseal<T>(secret: string, sealed: string): T | undefined {
    try {
        const bytes = Buffer.from(sealed, "base64url");
        const decipher = createDecipheriv(
            "aes-256-gcm",
            key(secret),
            bytes.subarray(0, 12)
        );
        decipher.setAuthTag(bytes.subarray(12, 28));
        const opened = Buffer.concat([
            decipher.update(bytes.subarray(28)),
            decipher.final(),
        ]);
        return JSON.parse(opened.toString("utf8")) as T;
    } catch {
        return undefined;
    }
}

function key(secret: string): Buffer {
    return createHash("sha256").update(`mtncms-sign-in:${secret}`).digest();
}
