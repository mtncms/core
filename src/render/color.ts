/** Theme colors: the defaults, and readable text on each. */

/** The dark mode's defaults (`darkModeCss()`), by the same field names. */
export const DEFAULT_DARK_COLORS = {
    darkBackgroundColor: "#131927",
    darkTextColor: "#e7ebf4",
    darkPrimaryColor: "#d0defd",
} as const;

/**
 * The default theme's colors, as tokens.css sets them, by Site settings'
 * theme field names, and the dark mode's. The admin shows them in place of
 * an empty field.
 */
export const DEFAULT_COLORS = {
    ...DEFAULT_DARK_COLORS,
    primaryColor: "#14244b",
    accentColor: "#2a51b8",
    inverseColor: "#060c1e",
    backgroundColor: "#f5f6fa",
    textColor: "#0d1a2d",
    palette1: "#7fcfa9",
    palette2: "#ffc15e",
    palette3: "#c2b2ee",
    palette4: "#b1caff",
} as const;

export type ThemeColor = keyof typeof DEFAULT_COLORS;

export const HEX_COLOR = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i;

/** A hex color in six digits, for `<input type="color">`. */
export function fullHex(hex: string): string {
    const digits = hex.slice(1);
    return digits.length === 3
        ? `#${[...digits].map((digit) => digit + digit).join("")}`.toLowerCase()
        : hex.toLowerCase();
}

const LIGHT_TEXT = "#ffffff";
const DARK_TEXT = "#0d1a2d";

/**
 * Text color for a background: white wherever it's readable (WCAG AA),
 * otherwise whichever of white and near-black contrasts more.
 */
export function readableOn(background: string): string {
    if (holdsWhiteText(background)) return LIGHT_TEXT;
    return contrast(background, LIGHT_TEXT) >= contrast(background, DARK_TEXT)
        ? LIGHT_TEXT
        : DARK_TEXT;
}

/** Whether white text on a background meets WCAG AA (4.5:1). */
export function holdsWhiteText(background: string): boolean {
    return contrast(background, LIGHT_TEXT) >= 4.5;
}

/** The WCAG contrast ratio of two hex colors, from 1 to 21. */
export function contrast(a: string, b: string): number {
    const [lighter, darker] = [luminance(a), luminance(b)].sort(
        (x, y) => y - x
    );
    return (lighter + 0.05) / (darker + 0.05);
}

function luminance(hex: string): number {
    const [r, g, b] = linearRgb(hex);
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function linearRgb(hex: string): [number, number, number] {
    const full = fullHex(hex).slice(1);
    const [r, g, b] = [0, 2, 4].map((start) => {
        const channel = parseInt(full.slice(start, start + 2), 16) / 255;
        return channel <= 0.04045
            ? channel / 12.92
            : ((channel + 0.055) / 1.055) ** 2.4;
    });
    return [r, g, b];
}

/** A hex color's OKLCH chroma and hue (in radians). */
function chromaAndHue(hex: string): { chroma: number; hue: number } {
    const [r, g, b] = linearRgb(hex);
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
    const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
    const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
    const b2 = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
    return { chroma: Math.hypot(a, b2), hue: Math.atan2(b2, a) };
}

/** An OKLCH color as hex, its channels clamped to what sRGB can show. */
function oklchHex(lightness: number, chroma: number, hue: number): string {
    const a = chroma * Math.cos(hue);
    const b = chroma * Math.sin(hue);
    const l = (lightness + 0.3963377774 * a + 0.2158037573 * b) ** 3;
    const m = (lightness - 0.1055613458 * a - 0.0638541728 * b) ** 3;
    const s = (lightness - 0.0894841775 * a - 1.291485548 * b) ** 3;
    const channels = [
        4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
        -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
        -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
    ].map((linear) => {
        const value = Math.min(1, Math.max(0, linear));
        const encoded =
            value <= 0.0031308
                ? 12.92 * value
                : 1.055 * value ** (1 / 2.4) - 0.055;
        return Math.round(encoded * 255)
            .toString(16)
            .padStart(2, "0");
    });
    return `#${channels.join("")}`;
}

/**
 * The accent as drawn on a surface: itself where it reads, otherwise a light
 * shade of it on a dark surface or a deep one on a light surface. A deep
 * accent on the dark header, footer or page takes the light shade.
 */
export function accentOn(accent: string, surface: string): string {
    if (contrast(accent, surface) >= TEXT_CONTRAST) return accent;
    const { chroma, hue } = chromaAndHue(accent);
    return readableOn(surface) === LIGHT_TEXT
        ? oklchHex(0.84, Math.min(chroma, 0.08), hue)
        : oklchHex(0.45, Math.min(chroma, 0.17), hue);
}

/**
 * The accent as a filled button on a surface: itself wherever its own label
 * reads on it, since the label, not the fill's edge, is what makes it a
 * button, as long as it still stands apart from the surface (a navy accent
 * on a navy footer would vanish into it); otherwise the accent as drawn on
 * the surface (`accentOn()`).
 */
export function accentFillOn(accent: string, surface: string): string {
    return contrast(accent, readableOn(accent)) >= TEXT_CONTRAST &&
        contrast(accent, surface) >= FILL_CONTRAST
        ? accent
        : accentOn(accent, surface);
}

/** The contrast text needs (WCAG AA). */
export const TEXT_CONTRAST = 4.5;

/**
 * The contrast a filled button or badge needs against the surface it's on to
 * read as a shape. The default accent on the dark header is just over it.
 */
const FILL_CONTRAST = 2;

/** A theme color field: one of the colors, or the nav color. */
export type ThemeColorField = ThemeColor | "navColor";

/**
 * Where the theme puts text against each color, for the admin to warn about
 * pairs that don't read: text on the color (white or dark, whichever
 * `readableOn()` picks), or the color against another as text and its
 * background. Each pair is checked on one field only.
 */
const TEXT_PAIRS: Partial<
    Record<
        ThemeColorField,
        {
            /** Text goes on it. */
            holdsText?: boolean;
            against?: { name: ThemeColorField; use: ContrastUse }[];
        }
    >
> = {
    primaryColor: {
        holdsText: true,
        against: [
            {
                name: "backgroundColor",
                use: "Headings and links on the background",
            },
        ],
    },
    navColor: { holdsText: true },
    accentColor: { holdsText: true },
    textColor: {
        against: [
            { name: "backgroundColor", use: "Body text on the background" },
        ],
    },
    palette1: { holdsText: true },
    palette2: { holdsText: true },
    palette3: { holdsText: true },
    palette4: { holdsText: true },
    darkPrimaryColor: {
        holdsText: true,
        against: [
            {
                name: "darkBackgroundColor",
                use: "Headings and links on the background",
            },
        ],
    },
    darkTextColor: {
        against: [
            { name: "darkBackgroundColor", use: "Body text on the background" },
        ],
    },
};

/** What a pair of colors is used for, in the admin's warnings. */
export type ContrastUse =
    | "Text on this color"
    | "Headings and links on the background"
    | "Body text on the background";

export interface ContrastWarning {
    use: ContrastUse;
    /** The pair's contrast, as `x:1`. */
    ratio: number;
    /** For text on the color: the shade that would help it. */
    shade?: "darker" | "lighter";
}

/**
 * The color a theme field gives the site: its own, or while it's empty the
 * one it follows (the nav color follows the primary) or the default.
 */
export function themeColorOf(
    values: Partial<Record<ThemeColorField, unknown>>,
    name: ThemeColorField
): string {
    const value = values[name];
    if (typeof value === "string" && HEX_COLOR.test(value)) return value;
    return name === "navColor"
        ? themeColorOf(values, "primaryColor")
        : DEFAULT_COLORS[name];
}

/**
 * The pairs a theme field is part of whose text wouldn't read, given the
 * theme's colors as Site settings has them. Empty when they all do.
 */
export function contrastWarnings(
    name: ThemeColorField,
    values: Partial<Record<ThemeColorField, unknown>>
): ContrastWarning[] {
    const pairs = TEXT_PAIRS[name];
    if (!pairs) return [];
    const color = themeColorOf(values, name);
    const warnings: ContrastWarning[] = [];
    // An empty nav color is the primary's, which is checked there.
    const own =
        name !== "navColor" || color !== themeColorOf(values, "primaryColor");
    if (pairs.holdsText && own) {
        const text = readableOn(color);
        const ratio = contrast(color, text);
        if (ratio < TEXT_CONTRAST) {
            warnings.push({
                use: "Text on this color",
                ratio,
                shade: text === LIGHT_TEXT ? "darker" : "lighter",
            });
        }
    }
    for (const other of pairs.against ?? []) {
        const ratio = contrast(color, themeColorOf(values, other.name));
        if (ratio < TEXT_CONTRAST) warnings.push({ use: other.use, ratio });
    }
    return warnings;
}
