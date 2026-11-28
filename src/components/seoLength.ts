/** How long an SEO title or description is, against the SEO plugin's range. */

export type Kind = "title" | "description";

/** The SEO plugin's lengths, which its Overview checks against too. */
export const LENGTHS: Record<Kind, { minLength: number; maxLength: number }> = {
    title: { minLength: 50, maxLength: 60 },
    description: { minLength: 100, maxLength: 150 },
};

export type LengthStatus = {
    /** The plugin's translation key for the pill, or "automatic". */
    label:
        | "automatic"
        | "missing"
        | "tooShort"
        | "almostThere"
        | "good"
        | "tooLong";
    pillStyle: "light-gray" | "warning" | "success";
    /** How full the bar is, 0 to 1. */
    progress: number;
};

/**
 * How a title or description's length rates. Empty isn't an error: the
 * site falls back to the document's own title or excerpt, so it reads as
 * automatic, and as missing (a warning, not an error) only when there's
 * nothing to fall back to. Outside the range is a warning too: search
 * engines cut a long one short and pad a short one, but nothing breaks.
 */
export function lengthStatus(
    length: number,
    { minLength, maxLength }: { minLength: number; maxLength: number },
    hasFallback: boolean
): LengthStatus {
    if (length === 0) {
        return hasFallback
            ? { label: "automatic", pillStyle: "light-gray", progress: 0 }
            : { label: "missing", pillStyle: "warning", progress: 0 };
    }
    if (length < minLength) {
        const ratio = length / minLength;
        return {
            label: ratio > 0.9 ? "almostThere" : "tooShort",
            pillStyle: "warning",
            progress: ratio,
        };
    }
    if (length <= maxLength) {
        return {
            label: "good",
            pillStyle: "success",
            progress: (length - minLength) / (maxLength - minLength),
        };
    }
    return { label: "tooLong", pillStyle: "warning", progress: 1 };
}
