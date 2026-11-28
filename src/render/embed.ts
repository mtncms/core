/** What an embedded page may use, as the iframe's `allow` features. */
export const EMBED_PERMISSIONS = [
    { label: "Full screen", value: "fullscreen" },
    { label: "Location", value: "geolocation" },
    { label: "Payment", value: "payment" },
    { label: "Camera", value: "camera" },
    { label: "Microphone", value: "microphone" },
    { label: "Copy to clipboard", value: "clipboard-write" },
];

/**
 * The embedded page's address, if it's an https:// one; an http:// frame
 * on an https:// site is blocked by the browser.
 */
export function embedUrl(value: unknown): URL | undefined {
    if (typeof value !== "string") return undefined;
    try {
        const url = new URL(value.trim());
        return url.protocol === "https:" ? url : undefined;
    } catch {
        return undefined;
    }
}

/** The iframe's `allow` attribute for the permissions chosen. */
export function embedAllow(value: unknown): string | undefined {
    const known = new Set(EMBED_PERMISSIONS.map((option) => option.value));
    const chosen = Array.isArray(value)
        ? value.filter((item): item is string => known.has(item as string))
        : [];
    return chosen.length ? chosen.join("; ") : undefined;
}
