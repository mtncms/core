"use client";

import { useConfig } from "@payloadcms/ui";
import type { SelectFieldClientProps } from "payload";
import { useEffect, useState, type CSSProperties } from "react";

import { DEFAULT_COLORS, HEX_COLOR, type ThemeColor } from "../render/color.ts";
import { MarkedSelect } from "./MarkedSelect.tsx";

type Theme = Partial<Record<ThemeColor | "navColor", string | null>> & {
    colorStyle?: string | null;
};

type Props = SelectFieldClientProps & {
    /**
     * What Automatic looks like: the palette's colors in turn, or a card a
     * little lighter than its background (an empty swatch).
     */
    automatic?: "palette" | "plain";
};

/** Site settings' theme, loaded once for every swatch on the page. */
let themeRequest: Promise<Theme> | undefined;

function loadTheme(url: string): Promise<Theme> {
    themeRequest ??= fetch(url, { credentials: "include" })
        .then((response) => (response.ok ? response.json() : {}))
        // The site's settings: the one document of theirs editors can read.
        .then(
            (settings: { docs?: { theme?: Theme }[] }) =>
                settings.docs?.[0]?.theme ?? {}
        )
        .catch(() => {
            themeRequest = undefined;
            return {};
        });
    return themeRequest;
}

/**
 * A select of the theme's colors (a block's background, a card's color, its
 * tiles'), each option with a swatch of the color in Site settings.
 */
export function SwatchSelectField({
    automatic = "palette",
    field,
    path,
    readOnly,
}: Props) {
    const {
        config: { serverURL, routes },
    } = useConfig();
    const [theme, setTheme] = useState<Theme>({});
    useEffect(() => {
        let current = true;
        void loadTheme(
            `${serverURL}${routes.api}/site-settings?depth=0&limit=1&sort=createdAt`
        ).then((loaded) => {
            if (current) setTheme(loaded);
        });
        return () => {
            current = false;
        };
    }, [serverURL, routes.api]);

    return (
        <MarkedSelect
            field={field}
            path={path}
            readOnly={readOnly}
            hidden={
                theme.colorStyle === "accent"
                    ? (value) => value.startsWith("palette-")
                    : undefined
            }
            mark={(value) => (
                <Swatch fill={swatchFill(value, theme, automatic)} />
            )}
        />
    );
}

/** Styled by `.mtn-swatch` (./MarkedSelect.css); empty, a dashed ring. */
function Swatch({ fill }: { fill: string | undefined }) {
    return (
        <span
            aria-hidden
            className="mtn-swatch"
            data-empty={fill ? undefined : ""}
            style={
                fill
                    ? ({ "--mtn-swatch-fill": fill } as CSSProperties)
                    : undefined
            }
        />
    );
}

/** The theme's color, or its default while empty. */
function color(theme: Theme, name: ThemeColor): string {
    const value = theme[name];
    return value && HEX_COLOR.test(value) ? value : DEFAULT_COLORS[name];
}

/**
 * What an option looks like on the site: a CSS background for its swatch,
 * or nothing for an empty one (no colors of its own).
 */
function swatchFill(
    value: string,
    theme: Theme,
    automatic: "palette" | "plain"
): string | undefined {
    const accentOnly = theme.colorStyle === "accent";
    const palette = (n: 1 | 2 | 3 | 4) =>
        color(theme, accentOnly ? "accentColor" : `palette${n}`);
    switch (value) {
        case "default":
            return color(theme, "backgroundColor");
        case "surface":
            // As tokens.css mixes it
            return `color-mix(in oklab, ${color(theme, "primaryColor")} 9%, ${color(theme, "backgroundColor")})`;
        case "inverse":
            return color(theme, "inverseColor");
        case "primary":
            return color(theme, "primaryColor");
        case "header": {
            const nav = theme.navColor;
            return nav && HEX_COLOR.test(nav)
                ? nav
                : color(theme, "primaryColor");
        }
        case "accent":
            return color(theme, "accentColor");
        case "palette-1":
            return palette(1);
        case "palette-2":
            return palette(2);
        case "palette-3":
            return palette(3);
        case "palette-4":
            return palette(4);
        case "auto": {
            if (automatic === "plain") return undefined;
            if (accentOnly) return palette(1);
            // The palette's colors in turn, as slices
            const turn = [palette(1), palette(2), palette(3), palette(4)];
            return `conic-gradient(${turn
                .map((each, i) => `${each} ${i * 90}deg ${(i + 1) * 90}deg`)
                .join(", ")})`;
        }
        default:
            return undefined;
    }
}
