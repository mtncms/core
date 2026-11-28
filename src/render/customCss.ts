/** The most custom CSS Site settings takes, in characters. */
export const CUSTOM_CSS_MAX_LENGTH = 50_000;

/**
 * Custom CSS, ready to go in a `<style>` element. Validation rejects `<`,
 * so it can't close the element; one saved some other way is escaped as
 * CSS reads it (`\3c `) all the same.
 */
export function safeCustomCss(css: string | null | undefined): string {
    return (css ?? "").trim().replace(/</g, "\\3c ");
}
