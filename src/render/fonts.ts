/**
 * The fonts Site settings offers, bundled in fonts.css, and a resort's own
 * uploaded ones. Browsers only download the fonts a page uses.
 */

/** A heading font, with the style that suits it. */
export interface HeadingFont {
    label: string;
    family: string;
    weight?: string;
    transform?: "uppercase" | "none";
    tracking?: string;
    leading?: string;
    /**
     * `font-size-adjust`, for a font that looks big at the defaults'
     * proportions (`HEADING_FONT_ADJUST`), e.g. because it's wide.
     */
    adjust?: string;
    /**
     * Buttons take the body font, as typed, when the heading font doesn't
     * suit them.
     */
    bodyFontButtons?: boolean;
    /**
     * Buttons' letter-spacing, for a font whose capitals look loose at the
     * default's.
     */
    buttonTracking?: string;
}

export type HeadingFontName =
    "barlow-condensed" | "oswald" | "archivo" | "fraunces";
export type BodyFontName =
    "inter" | "source-sans-3" | "dm-sans" | "source-serif-4";

export interface BodyFont {
    label: string;
    family: string;
}

/**
 * The defaults are as tokens.css sets them, for the admin's preview: the
 * site's CSS leaves them to it.
 */
export const HEADING_FONTS: Record<HeadingFontName, HeadingFont> = {
    "barlow-condensed": {
        label: "Barlow Condensed",
        family: '"Barlow Condensed","Arial Narrow",sans-serif',
        weight: "700",
        transform: "uppercase",
        tracking: "0.01em",
        leading: "0.95",
    },
    oswald: {
        label: "Oswald",
        family: '"Oswald Variable","Arial Narrow",sans-serif',
        weight: "600",
        transform: "uppercase",
        tracking: "0.01em",
        leading: "1.05",
    },
    archivo: {
        label: "Archivo",
        family: '"Archivo Variable",system-ui,sans-serif',
        weight: "800",
        transform: "none",
        tracking: "-0.015em",
        leading: "1.05",
        buttonTracking: "normal",
    },
    fraunces: {
        label: "Fraunces",
        family: '"Fraunces Variable",Georgia,serif',
        weight: "600",
        transform: "none",
        tracking: "-0.01em",
        leading: "1.1",
        // Wide: a little smaller than the others.
        adjust: "cap-height 0.65",
        bodyFontButtons: true,
    },
};

export const BODY_FONTS: Record<BodyFontName, BodyFont> = {
    inter: {
        label: "Inter",
        family: '"Inter Variable","Inter",system-ui,sans-serif',
    },
    "source-sans-3": {
        label: "Source Sans 3",
        family: '"Source Sans 3 Variable",system-ui,sans-serif',
    },
    "dm-sans": {
        label: "DM Sans",
        family: '"DM Sans Variable",system-ui,sans-serif',
    },
    "source-serif-4": {
        label: "Source Serif 4",
        family: '"Source Serif 4 Variable",Georgia,serif',
    },
};

/**
 * Every font is scaled to the defaults' proportions (`font-size-adjust`, as
 * tokens.css sets it), so each comes out about the size of the default:
 * body text by Inter's x-height, headings by Barlow Condensed's capitals.
 */
export const BODY_FONT_ADJUST = "ex-height 0.546";
export const HEADING_FONT_ADJUST = "cap-height 0.7";

export const DEFAULT_HEADING_FONT: HeadingFontName = "barlow-condensed";
export const DEFAULT_BODY_FONT: BodyFontName = "inter";

/** The choice that shows upload fields in place of a bundled font. */
export const CUSTOM_FONT = "custom";

/** Font files' types by extension. */
export const FONT_TYPE_BY_EXTENSION: Record<string, string> = {
    woff2: "font/woff2",
    woff: "font/woff",
    ttf: "font/ttf",
    otf: "font/otf",
};

/** Font files the Fonts collection takes, as browsers and servers name them. */
export const FONT_TYPES = [
    "font/woff2",
    "font/woff",
    "font/ttf",
    "font/otf",
    "font/sfnt",
    "application/font-woff",
    "application/font-woff2",
    "application/x-font-ttf",
    "application/x-font-otf",
    "application/x-font-opentype",
    "application/vnd.ms-opentype",
];

/** An uploaded font, as Payload returns it. */
export interface FontDoc {
    url?: string | null;
    filename?: string | null;
    mimeType?: string | null;
}

/** An uploaded font's family name in the site's CSS. */
export const UPLOADED_HEADING_FAMILY = "MtnCMS Heading";
export const UPLOADED_BODY_FAMILY = "MtnCMS Body";

/** The style an uploaded heading font gets: all caps, or as typed. */
export function uploadedHeadingFont(allCaps: boolean): HeadingFont {
    return {
        label: "Your own font",
        family: `"${UPLOADED_HEADING_FAMILY}",system-ui,sans-serif`,
        transform: allCaps ? "uppercase" : "none",
        tracking: allCaps ? "0.02em" : "0",
        leading: "1.05",
    };
}

/**
 * An `@font-face` for an uploaded file, or nothing when its address could
 * break out of the stylesheet. `weight` is a range: one file covers every
 * weight in it, whether it's a variable font or not.
 */
export function uploadedFontFace(
    family: string,
    font: FontDoc | null | undefined,
    weight: string
): string | undefined {
    const url = font?.url?.replace(/ /g, "%20");
    if (!url || /["'()\\<>\s]/.test(url)) return undefined;
    if (!url.startsWith("/") && !url.startsWith("https://")) return undefined;
    const format = fontFormat(font?.mimeType, font?.filename);
    return `@font-face{font-family:"${family}";src:url("${url}")${format ? ` format("${format}")` : ""};font-weight:${weight};font-display:swap;}`;
}

function fontFormat(
    mimeType: string | null | undefined,
    filename: string | null | undefined
): string | undefined {
    const kind = `${mimeType ?? ""} ${filename?.split(".").pop() ?? ""}`;
    if (/woff2/i.test(kind)) return "woff2";
    if (/woff/i.test(kind)) return "woff";
    if (/otf|opentype/i.test(kind)) return "opentype";
    if (/ttf|truetype|sfnt/i.test(kind)) return "truetype";
    return undefined;
}

/** The tokens a heading font sets. */
export function headingFontVars(font: HeadingFont): string[] {
    const vars: [string, string | undefined][] = [
        ["--mtn-font-display", font.family],
        ["--mtn-font-display-weight", font.weight],
        ["--mtn-font-display-transform", font.transform],
        ["--mtn-font-display-tracking", font.tracking],
        ["--mtn-font-display-leading", font.leading],
        ["--mtn-font-display-adjust", font.adjust],
        [
            "--mtn-button-font",
            font.bodyFontButtons ? "var(--mtn-font-sans)" : undefined,
        ],
        [
            "--mtn-button-font-adjust",
            font.bodyFontButtons ? "var(--mtn-font-sans-adjust)" : undefined,
        ],
        ["--mtn-button-transform", font.bodyFontButtons ? "none" : undefined],
        [
            "--mtn-button-tracking",
            font.bodyFontButtons ? "normal" : font.buttonTracking,
        ],
    ];
    return vars.flatMap(([name, value]) =>
        value ? [`${name}:${value};`] : []
    );
}
