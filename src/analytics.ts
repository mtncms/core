/**
 * The IDs and verification codes editors enter in Site settings. Each is
 * checked against its format here, both when saved and again when rendered,
 * so only Google's and Bing's own tags can come from them: nothing an
 * editor types reaches the page as markup or script.
 */
export const TRACKING_FORMATS = {
    googleAnalyticsId: {
        pattern: /^G-[A-Z0-9]{4,20}$/,
        hint: "a Google Analytics 4 measurement ID, like G-ABC123XYZ",
    },
    googleTagManagerId: {
        pattern: /^GTM-[A-Z0-9]{4,20}$/,
        hint: "a Google Tag Manager container ID, like GTM-ABC1234",
    },
    googleSiteVerification: {
        pattern: /^[A-Za-z0-9_-]{10,100}$/,
        hint: "the content of Google's verification tag",
    },
    bingSiteVerification: {
        pattern: /^[A-Fa-f0-9]{16,64}$/,
        hint: "the content of Bing's verification tag",
    },
} as const;

export type TrackingField = keyof typeof TRACKING_FORMATS;

/**
 * An entered value as stored: trimmed, IDs in upper case, and a whole
 * pasted `<meta … content="…">` tag reduced to its content.
 */
export function normalizeTracking(
    field: TrackingField,
    value: unknown
): string | null {
    if (typeof value !== "string") return null;
    let text = value.trim();
    const content = /content\s*=\s*["']([^"']*)["']/i.exec(text);
    if (content) text = content[1]!.trim();
    if (field === "googleAnalyticsId" || field === "googleTagManagerId") {
        text = text.toUpperCase();
    }
    return text || null;
}

/** The value if it matches its format, otherwise undefined. */
export function trackingValue(
    field: TrackingField,
    value: string | null | undefined
): string | undefined {
    return value && TRACKING_FORMATS[field].pattern.test(value)
        ? value
        : undefined;
}
