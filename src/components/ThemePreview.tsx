"use client";

import { useConfig, useFormFields, useTranslation } from "@payloadcms/ui";
import type { UIFieldClientProps } from "payload";
import { useEffect, useState, type CSSProperties, type ReactNode } from "react";

import { adminText, type AdminString } from "../i18n/admin/index.ts";
import {
    DEFAULT_COLORS,
    accentFillOn,
    accentOn,
    HEX_COLOR,
    readableOn,
    type ThemeColor,
} from "../render/color.ts";
import "../render/fonts.css";
import {
    BODY_FONT_ADJUST,
    BODY_FONTS,
    CUSTOM_FONT,
    DEFAULT_BODY_FONT,
    DEFAULT_HEADING_FONT,
    HEADING_FONT_ADJUST,
    HEADING_FONTS,
    uploadedHeadingFont,
    type BodyFontName,
    type FontDoc,
    type HeadingFont,
    type HeadingFontName,
} from "../render/fonts.ts";

import "./ThemePreview.css";

type Name = ThemeColor | "navColor";

const NAMES: Name[] = [
    ...(Object.keys(DEFAULT_COLORS) as ThemeColor[]),
    "navColor",
];

/** Quick link tiles' colors, in the order they take them. */
const PALETTE_TILES: readonly (readonly [ThemeColor, AdminString])[] = [
    ["palette1", "Palette 1"],
    ["palette2", "Palette 2"],
    ["palette3", "Palette 3"],
    ["palette4", "Palette 4"],
];

/** Their one color when the theme is Accent only. */
const ACCENT_TILES: readonly (readonly [ThemeColor, AdminString])[] = [
    ["accentColor", "Accent"],
];

/** A sketch's colors: the theme's, or its dark mode's. */
interface SketchColors {
    primary: string;
    nav: string;
    accent: string;
    inverse: string;
    inverseText: string;
    background: string;
    text: string;
}

/** Uploaded fonts' families in the preview, apart from the admin's own. */
const PREVIEW_HEADING = "MtnCMS Preview Heading";
const PREVIEW_BODY = "MtnCMS Preview Body";

/**
 * A sketch of a page in the theme's colors and fonts as they're edited,
 * each part named after the field that colors it.
 */
export function ThemePreview({ path }: UIFieldClientProps) {
    const { language } = useTranslation().i18n;
    const t = (english: AdminString) => adminText(language, english);
    const group = path.split(".").slice(0, -1).join(".");
    const fonts = useFormFields(([fields]) => {
        const value = (name: string) =>
            fields[group ? `${group}.${name}` : name]?.value;
        const id = (name: string) => {
            const upload = value(name);
            return typeof upload === "object" && upload
                ? (upload as { id?: unknown }).id
                : upload;
        };
        return JSON.stringify([
            value("headingFont"),
            id("headingFontFile"),
            Boolean(value("headingFontAllCaps")),
            value("bodyFont"),
            id("bodyFontFile"),
        ]);
    });
    const [headingName, headingFile, allCaps, bodyName, bodyFile] = JSON.parse(
        fonts
    ) as [unknown, unknown, boolean, unknown, unknown];
    const uploadedHeading = useUploadedFont(
        headingName === CUSTOM_FONT ? headingFile : undefined,
        PREVIEW_HEADING
    );
    const uploadedBody = useUploadedFont(
        bodyName === CUSTOM_FONT ? bodyFile : undefined,
        PREVIEW_BODY
    );
    const heading: HeadingFont =
        headingName === CUSTOM_FONT
            ? uploadedHeading
                ? {
                      ...uploadedHeadingFont(allCaps),
                      family: `"${PREVIEW_HEADING}",system-ui,sans-serif`,
                  }
                : HEADING_FONTS[DEFAULT_HEADING_FONT]
            : (HEADING_FONTS[headingName as HeadingFontName] ??
              HEADING_FONTS[DEFAULT_HEADING_FONT]);
    const bodyFamily =
        bodyName === CUSTOM_FONT
            ? uploadedBody
                ? `"${PREVIEW_BODY}",system-ui,sans-serif`
                : BODY_FONTS[DEFAULT_BODY_FONT].family
            : (
                  BODY_FONTS[bodyName as BodyFontName] ??
                  BODY_FONTS[DEFAULT_BODY_FONT]
              ).family;
    const headingStyle: CSSProperties = {
        fontFamily: heading.family,
        fontSizeAdjust: heading.adjust ?? HEADING_FONT_ADJUST,
        fontWeight: heading.weight ?? 700,
        textTransform: heading.transform,
        letterSpacing: heading.tracking,
        lineHeight: heading.leading,
    };
    const button = heading.bodyFontButtons
        ? {
              family: bodyFamily,
              adjust: BODY_FONT_ADJUST,
              transform: "none" as const,
              tracking: "normal",
          }
        : {
              family: heading.family,
              adjust: HEADING_FONT_ADJUST,
              transform: "uppercase" as const,
              tracking: heading.buttonTracking ?? "0.06em",
          };

    // A string, so the preview only renders again when a color changes.
    const values = useFormFields(([fields]) =>
        NAMES.map((name) => {
            const value = fields[group ? `${group}.${name}` : name]?.value;
            return typeof value === "string" ? value : "";
        }).join(" ")
    ).split(" ");
    const tiles =
        useFormFields(
            ([fields]) =>
                fields[group ? `${group}.colorStyle` : "colorStyle"]?.value
        ) === "accent"
            ? ACCENT_TILES
            : PALETTE_TILES;
    const darkMode = useFormFields(
        ([fields]) => fields[group ? `${group}.darkMode` : "darkMode"]?.value
    );
    const color = (name: ThemeColor) => set(name) ?? DEFAULT_COLORS[name];
    function set(name: Name) {
        const value = values[NAMES.indexOf(name)];
        return value && HEX_COLOR.test(value) ? value : undefined;
    }
    const light: SketchColors = {
        primary: color("primaryColor"),
        nav: set("navColor") ?? color("primaryColor"),
        accent: color("accentColor"),
        inverse: color("inverseColor"),
        inverseText: readableOn(color("inverseColor")),
        background: color("backgroundColor"),
        text: color("textColor"),
    };
    // As darkModeCss() makes it.
    const dark: SketchColors = {
        ...light,
        accent: accentOn(color("accentColor"), color("darkBackgroundColor")),
        primary: color("darkPrimaryColor"),
        background: color("darkBackgroundColor"),
        text: color("darkTextColor"),
    };

    const sketch = (
        {
            primary,
            nav,
            accent,
            inverse,
            inverseText,
            background,
            text,
        }: SketchColors,
        label: AdminString
    ) => (
        <div
            aria-label={t(label)}
            role="img"
            className="mtn-theme-preview"
            // The site's own look, from the theme's fields.
            style={{
                background,
                color: text,
                fontFamily: bodyFamily,
                fontSizeAdjust: BODY_FONT_ADJUST,
                fontSize: 13,
                lineHeight: 1.4,
            }}
        >
            <div
                style={{
                    ...bar,
                    background: nav,
                    color: readableOn(nav),
                }}
            >
                <strong>{t("Header")}</strong>
                <span style={{ opacity: 0.85 }}>{t("Nav color")}</span>
                <span style={{ flex: 1 }} />
                <Pill
                    background={accentFillOn(color("accentColor"), nav)}
                    font={button}
                >
                    {t("Header button · Accent")}
                </Pill>
            </div>
            <div style={{ padding: "16px 14px" }}>
                <div
                    style={{
                        ...headingStyle,
                        color: primary,
                        fontSize: 26,
                    }}
                >
                    {t("Headings · Primary")}
                </div>
                <p style={{ margin: "4px 0 12px" }}>
                    {t("Body text · Text, on the Background, with")}{" "}
                    <span
                        style={{
                            color: primary,
                            textDecoration: "underline",
                        }}
                    >
                        {t("a link")}
                    </span>
                    .
                </p>
                <div
                    style={{
                        display: "flex",
                        flexWrap: "wrap",
                        gap: 8,
                        marginBottom: 14,
                    }}
                >
                    <Pill background={primary} font={button}>
                        {t("Button · Primary")}
                    </Pill>
                    <Pill background={accent}>{t("Highlight · Accent")}</Pill>
                </div>
                <div
                    style={{
                        display: "grid",
                        gridTemplateColumns:
                            "repeat(auto-fit, minmax(64px, 1fr))",
                        gap: 6,
                    }}
                >
                    {tiles.map(([name, label]) => {
                        const tile =
                            name === "accentColor" ? accent : color(name);
                        return (
                            <div
                                key={name}
                                style={{
                                    padding: "14px 8px 6px",
                                    borderRadius: 6,
                                    background: tile,
                                    color: readableOn(tile),
                                    fontWeight: 600,
                                }}
                            >
                                {t(label)}
                            </div>
                        );
                    })}
                </div>
            </div>
            <div
                style={{
                    ...bar,
                    background: inverse,
                    color: inverseText,
                }}
            >
                <strong>{t("Footer and dark sections")}</strong>
                <span style={{ opacity: 0.85 }}>{t("Dark sections")}</span>
                <span style={{ flex: 1 }} />
                <span
                    style={{
                        color: accentOn(accent, inverse),
                        fontWeight: 600,
                    }}
                >
                    {t("Footer headings · Accent")}
                </span>
            </div>
        </div>
    );

    return (
        <div className="field-type" style={{ display: "grid", gap: 12 }}>
            {sketch(light, "Theme preview")}
            {darkMode === "device"
                ? sketch(dark, "Theme preview in dark mode")
                : null}
        </div>
    );
}

const bar: CSSProperties = {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    gap: 8,
    padding: "10px 14px",
};

/**
 * Loads an uploaded font for the preview, by its ID in Fonts; whether it's
 * ready.
 */
function useUploadedFont(id: unknown, family: string): boolean {
    const {
        config: { serverURL, routes },
    } = useConfig();
    const [loaded, setLoaded] = useState<{ id: unknown; face: FontFace }>();

    useEffect(() => {
        if (typeof id !== "number" && typeof id !== "string") return;
        if (!id) return;
        const controller = new AbortController();
        let face: FontFace | undefined;
        fetch(`${serverURL}${routes.api}/fonts/${id}?depth=0`, {
            credentials: "include",
            signal: controller.signal,
        })
            .then((response) => response.json() as Promise<FontDoc>)
            .then(async (font) => {
                if (!font.url) return;
                face = new FontFace(
                    family,
                    `url(${JSON.stringify(font.url)})`,
                    {
                        weight: "1 1000",
                    }
                );
                await face.load();
                if (controller.signal.aborted) return;
                document.fonts.add(face);
                setLoaded({ id, face });
            })
            // A font that won't load leaves the default in the preview.
            .catch(() => undefined);
        return () => {
            controller.abort();
            if (face) document.fonts.delete(face);
        };
    }, [serverURL, routes.api, id, family]);

    return Boolean(loaded && loaded.id === id);
}

function Pill({
    background,
    font,
    children,
}: {
    background: string;
    font?: {
        family: string;
        adjust: string;
        transform: "uppercase" | "none";
        tracking: string;
    };
    children: ReactNode;
}) {
    return (
        <span
            style={{
                padding: "4px 12px",
                borderRadius: 999,
                background,
                color: readableOn(background),
                fontFamily: font?.family,
                fontSizeAdjust: font?.adjust,
                fontWeight: 600,
                textTransform: font?.transform,
                letterSpacing: font?.tracking,
                whiteSpace: "nowrap",
            }}
        >
            {children}
        </span>
    );
}
