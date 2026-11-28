import type { SelectField } from "payload";

/**
 * The theme's colors a block can be given: a background, a card's color,
 * or the color of its tiles or lines. Each value is a tone in the
 * stylesheet's tokens (`data-tone`) and a color (`data-color`).
 */
export const SWATCHES = [
    { label: "Dark", value: "inverse" },
    { label: "Brand color", value: "primary" },
    { label: "Accent", value: "accent" },
    { label: "Palette 1", value: "palette-1" },
    { label: "Palette 2", value: "palette-2" },
    { label: "Palette 3", value: "palette-3" },
    { label: "Palette 4", value: "palette-4" },
] as const;

export type Swatch = (typeof SWATCHES)[number]["value"];

/** The admin's select, with a swatch of each color from Site settings. */
function swatchSelect(automatic: "palette" | "plain" = "palette") {
    return {
        Field: {
            path: "@mtncms/core/client#SwatchSelectField",
            clientProps: { automatic },
        },
    };
}

/**
 * A section's or a card's background. Each tone swaps the theme's colors
 * for what's inside it (see `data-tone` in the stylesheet's tokens).
 */
export type Tone = "surface" | "header" | Swatch;

const TONES = new Set<string>([
    "surface",
    "header",
    ...SWATCHES.map((swatch) => swatch.value),
]);

/**
 * The "Background" select added to every block but the hero, which is
 * always on the site header's colors ("header"). A page header's offers
 * those in place of the brand color, not both.
 */
export const toneField: SelectField = {
    name: "tone",
    type: "select",
    label: "Background",
    defaultValue: "default",
    options: [
        { label: "None", value: "default" },
        { label: "Light", value: "surface" },
        SWATCHES[0],
        { label: "Nav color", value: "header" },
        ...SWATCHES.slice(1),
    ],
    admin: { components: swatchSelect() },
};

/**
 * A card block's color (a sign-up, a booking form): automatically a little
 * lighter than its background, or a tone of its own.
 */
export const cardToneField: SelectField = {
    name: "cardTone",
    type: "select",
    label: "Card color",
    defaultValue: "auto",
    options: [
        { label: "Automatic", value: "auto" },
        { label: "Light", value: "surface" },
        ...SWATCHES,
    ],
    admin: { components: swatchSelect("plain") },
};

/**
 * The color of one card in a Cards or Mountain highlights block: filling
 * the whole card, or none for a card with just a border.
 */
export const cardColorField: SelectField = {
    name: "cardTone",
    type: "select",
    label: "Card color",
    defaultValue: "none",
    options: [
        { label: "None", value: "none" },
        { label: "Light", value: "surface" },
        ...SWATCHES,
    ],
    admin: { components: swatchSelect("plain") },
};

/**
 * The hero's conditions card's color. It sits on a photo or the nav color,
 * so it has no automatic choice; it's the accent unless a site picks
 * another.
 */
export const conditionsCardToneField: SelectField = {
    name: "cardTone",
    type: "select",
    label: "Conditions card color",
    defaultValue: "accent",
    options: [{ label: "Light", value: "surface" }, ...SWATCHES],
    admin: { components: swatchSelect("plain") },
};

/** The colors of a block's tiles or lines: the palette's in turn, or all one. */
export function colorsField(): SelectField {
    return {
        name: "colors",
        type: "select",
        defaultValue: "auto",
        options: [{ label: "Automatic", value: "auto" }, ...SWATCHES],
        admin: { components: swatchSelect() },
    };
}

/** One tile's or line's own color, in place of the block's. */
export const itemColorField: SelectField = {
    name: "color",
    type: "select",
    defaultValue: "auto",
    options: [{ label: "Automatic", value: "auto" }, ...SWATCHES],
    admin: { components: swatchSelect() },
};

export function toneOf(item: unknown): Tone | undefined {
    const block = item as
        { blockType?: unknown; tone?: unknown } | null | undefined;
    if (block?.blockType === "hero") return "header";
    const tone = block?.tone;
    return typeof tone === "string" && TONES.has(tone)
        ? (tone as Tone)
        : undefined;
}

/** A card block's own tone, if it has one. */
export function cardToneOf(item: unknown): Tone | undefined {
    const tone = (item as { cardTone?: unknown } | null | undefined)?.cardTone;
    return typeof tone === "string" && tone !== "header" && TONES.has(tone)
        ? (tone as Tone)
        : undefined;
}

function swatchOf(value: unknown): Swatch | undefined {
    return SWATCHES.find((swatch) => swatch.value === value)?.value;
}

/** The palette's colors in turn. */
const ROTATION: readonly Swatch[] = [
    "palette-1",
    "palette-2",
    "palette-3",
    "palette-4",
];

/**
 * The color of each of a block's tiles or lines: the item's own, then the
 * block's, then the palette's in turn. On the accent or a palette color,
 * one of the tiles would vanish into it, so they're all one, like the
 * buttons there.
 */
export function itemColors(
    block: unknown,
    items: readonly unknown[]
): (Swatch | undefined)[] {
    const colors = (block as { colors?: unknown } | null | undefined)?.colors;
    const chosen = swatchOf(colors);
    const tone = toneOf(block);
    const inTurn = tone !== "accent" && !tone?.startsWith("palette-");
    return items.map(
        (item, index) =>
            swatchOf((item as { color?: unknown } | null | undefined)?.color) ??
            chosen ??
            (inTurn ? ROTATION[index % ROTATION.length] : "primary")
    );
}
