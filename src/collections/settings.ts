import type {
    ArrayField,
    BlockSlug,
    CollectionSlug,
    Field,
    CollectionConfig,
    GroupField,
    PayloadRequest,
    TextField,
    UploadField,
} from "payload";

import { appStoreId, googlePlayId } from "../apps.ts";
import {
    normalizeTracking,
    TRACKING_FORMATS,
    type TrackingField,
} from "../analytics.ts";
import { ADMIN_GROUPS } from "../admin/groups.ts";
import {} from "../blocks/live.ts";
import { hasCapability, type DataSource } from "../data/types.ts";
import { buttonLink, linkFields } from "../fields/links.ts";
import { FONTS_COLLECTION } from "./fonts.ts";
import { CURRENCIES } from "../fields/prices.ts";
import {
    DEFAULT_COLORS,
    HEX_COLOR,
    holdsWhiteText,
    type ThemeColor,
} from "../render/color.ts";
import {
    BODY_FONTS,
    CUSTOM_FONT,
    DEFAULT_BODY_FONT,
    DEFAULT_HEADING_FONT,
    HEADING_FONTS,
} from "../render/fonts.ts";
import { SOCIAL_PLATFORMS } from "../render/icons.tsx";
import { CUSTOM_CSS_MAX_LENGTH } from "../render/customCss.ts";
import { LANGUAGES } from "../i18n/index.ts";
import { adminText } from "../i18n/admin/index.ts";
import { LANGUAGE_NAMES } from "../localization.ts";
import { forgetAttribution } from "../attribution.ts";
import { revalidateSite } from "../revalidate.ts";
import { seasonSettingsField, showInField } from "../seasons.ts";
import {
    FOOTER,
    forgetSettingsReads,
    HEADER,
    SITE_SETTINGS,
    settingsAccess,
    type SettingsSlug,
} from "../settings.ts";

/**
 * A theme color: a hex color, or empty for the default, which the admin
 * shows with a swatch that opens a color picker.
 */
function colorField(
    name: ThemeColor | "navColor",
    label: string,
    description: string | undefined,
    {
        width = "33%",
        validate = () => true,
        follows,
    }: {
        width?: string;
        validate?: (color: string) => true | string;
        /** Another color it takes while empty. */
        follows?: { name: ThemeColor; label: string };
    } = {}
): TextField {
    const defaultColor = DEFAULT_COLORS[follows?.name ?? (name as ThemeColor)];
    return {
        name,
        type: "text",
        label,
        hooks: {
            beforeValidate: [
                ({ value }) => {
                    if (typeof value !== "string") return value;
                    const color = value.trim().toLowerCase();
                    if (!color) return null;
                    return color.startsWith("#") ? color : `#${color}`;
                },
            ],
        },
        validate: (value: string | null | undefined) =>
            !value ||
            (HEX_COLOR.test(value)
                ? validate(value)
                : "Use a hex color like #1d4ed8."),
        admin: {
            description,
            width,
            components: {
                Field: {
                    path: "@mtncms/core/client#ColorField",
                    clientProps: { defaultColor, defaultFrom: follows },
                },
            },
        },
    };
}

/** A font choice: the bundled ones, the default first, or an upload. */
function fontSelect(
    name: string,
    label: string,
    fonts: Record<string, { label: string }>,
    defaultFont: string
): Field {
    return {
        name,
        type: "select",
        label,
        required: true,
        defaultValue: defaultFont,
        options: [
            ...Object.entries(fonts).map(([value, font]) => ({
                label:
                    value === defaultFont
                        ? `${font.label} (default)`
                        : font.label,
                value,
            })),
            { label: "Your own font", value: CUSTOM_FONT },
        ],
        admin: { width: "50%" },
    };
}

/** An uploaded font file, shown when its font is "Your own font". */
function fontUpload(
    name: string,
    label: string,
    font: string,
    description: string,
    { required = false }: { required?: boolean } = {}
): Field {
    const chosen = (siblingData: unknown) =>
        (siblingData as Record<string, unknown> | undefined)?.[font] ===
        CUSTOM_FONT;
    return {
        name,
        type: "upload",
        label,
        relationTo: FONTS_COLLECTION as CollectionSlug,
        validate: (value: unknown, { siblingData }: { siblingData: unknown }) =>
            !required ||
            !chosen(siblingData) ||
            Boolean(value) ||
            "Upload a font file, or choose one of the bundled fonts.",
        admin: {
            description,
            width: "50%",
            condition: (_, siblingData) => chosen(siblingData),
        },
    };
}

function isTimeZone(value: string): boolean {
    try {
        new Intl.DateTimeFormat("en", { timeZone: value });
        return true;
    } catch {
        return false;
    }
}

/**
 * What a site icon's upload may be: its types, the smallest it may be on
 * a side, as a square. The site serves it as it was uploaded, at its root
 * as well (`/favicon.ico`, `/apple-touch-icon.png`), so it's checked here.
 */
interface IconRule {
    mimeTypes: readonly string[];
    typeMessage: string;
    minSize: number;
    sizeMessage: string;
}

/** The largest a site icon's file may be. */
export const ICON_MAX_BYTES = 256 * 1024;

export const FAVICON_RULE: IconRule = {
    mimeTypes: [
        "image/png",
        "image/svg+xml",
        "image/x-icon",
        "image/vnd.microsoft.icon",
    ],
    typeMessage: "Use a PNG, SVG or ICO file.",
    minSize: 48,
    sizeMessage: "Use an icon at least 48 × 48 pixels.",
};

export const HOME_SCREEN_ICON_RULE: IconRule = {
    mimeTypes: ["image/png"],
    typeMessage: "Use a PNG file: iOS takes no other kind.",
    minSize: 180,
    sizeMessage: "Use an icon at least 180 × 180 pixels.",
};

/**
 * A site icon: only uploads its rule allows are offered, and one chosen
 * is checked against it. Its size only when Payload could read it (an SVG
 * without a width and height has none).
 */
function iconUpload(
    field: Omit<UploadField, "type" | "relationTo" | "validate">,
    imageCollection: string,
    rule: IconRule
): UploadField {
    return {
        ...field,
        type: "upload",
        relationTo: imageCollection as CollectionSlug,
        filterOptions: { mimeType: { in: [...rule.mimeTypes] } },
        validate: async (value: unknown, { req }: { req: PayloadRequest }) => {
            const id =
                value && typeof value === "object" && "id" in value
                    ? (value as { id: number | string }).id
                    : value;
            if (typeof id !== "string" && typeof id !== "number") return true;
            const upload = (await req.payload.findByID({
                collection: imageCollection as CollectionSlug,
                id,
                depth: 0,
                disableErrors: true,
                req,
            })) as IconUpload | null;
            return upload ? (iconProblem(upload, rule) ?? true) : true;
        },
    } as UploadField;
}

interface IconUpload {
    mimeType?: string | null;
    filesize?: number | null;
    width?: number | null;
    height?: number | null;
}

/** What's wrong with an upload as a site icon, if anything. */
export function iconProblem(
    upload: IconUpload,
    rule: IconRule
): string | undefined {
    if (!upload.mimeType || !rule.mimeTypes.includes(upload.mimeType)) {
        return rule.typeMessage;
    }
    if (upload.filesize && upload.filesize > ICON_MAX_BYTES) {
        return "Use a file under 256 KB: it's an icon.";
    }
    const { width, height } = upload;
    if (width && height) {
        if (width !== height) return "Use a square icon.";
        if (width < rule.minSize) return rule.sizeMessage;
    }
    return undefined;
}

/**
 * The header's and footer's navigation. An item links somewhere or holds a
 * menu of sub-items: a dropdown in the header, a column in the footer.
 */
function navItems(
    linkTo: CollectionSlug[],
    {
        description,
        menusOnly = false,
        seasonal = false,
    }: { description?: string; menusOnly?: boolean; seasonal?: boolean } = {}
): ArrayField {
    // The header's items can be limited to a season.
    const label: Field = seasonal
        ? {
              type: "row",
              fields: [
                  {
                      name: "label",
                      type: "text",
                      required: true,
                      localized: true,
                  },
                  showInField,
              ],
          }
        : { name: "label", type: "text", required: true, localized: true };
    const link = linkFields(linkTo, {
        types: [
            { label: "Page on this site", value: "reference" },
            { label: "URL", value: "custom" },
            { label: "Menu", value: "menu" },
        ],
        defaultType: menusOnly ? "menu" : undefined,
    });
    return {
        name: "navItems",
        type: "array",
        ...(menusOnly
            ? { label: "Menus", labels: { singular: "Menu", plural: "Menus" } }
            : { labels: { singular: "Item", plural: "Items" } }),
        ...(description && { admin: { description } }),
        fields: [
            label,
            // Only menus: the choice is hidden rather than narrowed, which
            // keeps the column the header's shape.
            ...(menusOnly
                ? link.map((field): Field =>
                      field.type === "radio"
                          ? {
                                ...field,
                                admin: { ...field.admin, hidden: true },
                            }
                          : field
                  )
                : link),
            {
                name: "children",
                type: "array",
                label: "Menu items",
                labels: { singular: "Menu item", plural: "Menu items" },
                // Not minRows, which accepts an empty list.
                validate: (
                    value: unknown,
                    { siblingData }: { siblingData: { type?: string | null } }
                ) =>
                    siblingData.type !== "menu" ||
                    (Array.isArray(value) && value.length > 0) ||
                    "Add at least one menu item.",
                hooks: {
                    beforeChange: [
                        ({ value, siblingData }) =>
                            siblingData.type === "menu" ? value : [],
                    ],
                },
                admin: {
                    condition: (_, siblingData) => siblingData?.type === "menu",
                },
                fields: [label, ...linkFields(linkTo)],
            },
        ],
    };
}

/** A tracking ID or verification code, checked against its format. */
function trackingField(name: TrackingField, label: string): Field {
    return {
        name,
        type: "text",
        label,
        hooks: {
            beforeValidate: [({ value }) => normalizeTracking(name, value)],
        },
        validate: (value: string | null | undefined) =>
            !value ||
            TRACKING_FORMATS[name].pattern.test(value) ||
            `Enter ${TRACKING_FORMATS[name].hint}.`,
        admin: { width: "50%" },
    };
}

/**
 * One of a resort's settings: a collection with a document per resort,
 * whose list opens the resort's.
 */
function settingsCollection(
    slug: SettingsSlug,
    label: string,
    config: Pick<CollectionConfig, "fields">
): CollectionConfig {
    return {
        slug,
        labels: { singular: label, plural: label },
        admin: {
            group: ADMIN_GROUPS.site,
            useAsTitle: "title",
            components: {
                edit: {
                    beforeDocumentControls: [
                        "@mtncms/core/admin#SettingsStepNav",
                    ],
                },
                views: {
                    list: { Component: "@mtncms/core/admin#SettingsList" },
                },
            },
        },
        access: settingsAccess,
        disableDuplicate: true,
        // One per resort.
        indexes: [{ fields: ["resort"], unique: true }],
        hooks: {
            afterChange:
                slug === SITE_SETTINGS
                    ? [revalidateSite, forgetAttribution, forgetSettingsReads]
                    : [revalidateSite, forgetSettingsReads],
        },
        fields: [titleField(label), ...config.fields],
    };
}

/**
 * A settings document's title, as the admin's heading shows it: its
 * collection's label, in the editor's language. (Its breadcrumb is the label alone: `SettingsStepNav`.) Never
 * edited, and whatever is stored is read as the label.
 */
function titleField(label: string): TextField {
    return {
        name: "title",
        type: "text",
        defaultValue: label,
        admin: { hidden: true },
        hooks: {
            afterRead: [({ req }) => adminText(req?.i18n?.language, label)],
        },
    };
}

export function createSettings(
    imageCollection: string,
    linkTo: CollectionSlug[],
    source: DataSource,
    /** The site's own language, and those it can also publish in. */
    languages: { own: string; others: readonly string[] } = {
        own: "en",
        others: LANGUAGES.filter((code) => code !== "en"),
    }
): CollectionConfig[] {
    const SiteSettings = settingsCollection(SITE_SETTINGS, "Site settings", {
        fields: [
            { name: "siteName", type: "text", required: true },
            {
                name: "languages",
                type: "select",
                hasMany: true,
                label: "Other languages",
                options: languages.others.map((code) => ({
                    label: LANGUAGE_NAMES[code] ?? code,
                    value: code,
                })),
                admin: {
                    description: `Publish the site in these too, besides ${LANGUAGE_NAMES[languages.own] ?? languages.own}. Their pages are at /fr, /de and so on; text that isn't translated shows in ${LANGUAGE_NAMES[languages.own] ?? languages.own}.`,
                },
            },
            {
                name: "timezone",
                type: "text",
                defaultValue: "America/Denver",
                validate: (value: string | null | undefined) =>
                    !value ||
                    isTimeZone(value) ||
                    "Use an IANA time zone, e.g. America/Denver.",
                admin: {
                    description:
                        source.connected === false
                            ? "Event dates and times are shown in this zone."
                            : `Event dates and times are shown in this zone. Set from ${source.name} when the site is created.`,
                },
            },
            {
                name: "currency",
                type: "select",
                required: true,
                defaultValue: "USD",
                options: CURRENCIES.map((code) => ({
                    label: code,
                    value: code,
                })),
            },
            {
                name: "unitSwitcher",
                type: "checkbox",
                label: "Let visitors switch between metric and imperial",
                defaultValue: true,
            },
            {
                name: "contact",
                type: "group",
                admin: {
                    description:
                        "Shown in the footer and the Map and directions block, and used for directions.",
                },
                fields: [
                    {
                        name: "address",
                        type: "textarea",
                        label: "Street address",
                    },
                    {
                        type: "row",
                        fields: [
                            {
                                name: "locality",
                                type: "text",
                                label: "City or town",
                                admin: { width: "50%" },
                            },
                            {
                                name: "region",
                                type: "text",
                                label: "State or province",
                                admin: {
                                    description: "For example MT or BC.",
                                    width: "50%",
                                },
                            },
                        ],
                    },
                    {
                        type: "row",
                        fields: [
                            {
                                name: "postalCode",
                                type: "text",
                                label: "ZIP or postal code",
                                admin: { width: "50%" },
                            },
                            {
                                name: "country",
                                type: "text",
                                validate: (value: string | null | undefined) =>
                                    !value ||
                                    /^[A-Z]{2}$/.test(value) ||
                                    "Use a two-letter country code, e.g. US or CA.",
                                hooks: {
                                    beforeValidate: [
                                        ({ value }) =>
                                            typeof value === "string"
                                                ? value.trim().toUpperCase()
                                                : value,
                                    ],
                                },
                                admin: {
                                    description:
                                        "Two letters, e.g. US or CA. Not shown on the site.",
                                    width: "50%",
                                },
                            },
                        ],
                    },
                    {
                        type: "row",
                        fields: [
                            {
                                name: "phone",
                                type: "text",
                                admin: { width: "50%" },
                            },
                            {
                                name: "email",
                                type: "email",
                                admin: { width: "50%" },
                            },
                        ],
                    },
                    {
                        name: "emergencyPhone",
                        type: "text",
                        label: "Emergency phone",
                        admin: {
                            description:
                                "Ski patrol or the number to call for an emergency on the mountain.",
                        },
                    },
                ],
            },
            {
                name: "social",
                type: "array",
                label: "Social media",
                labels: { singular: "Account", plural: "Accounts" },
                fields: [
                    {
                        type: "row",
                        fields: [
                            {
                                name: "platform",
                                type: "select",
                                required: true,
                                options: SOCIAL_PLATFORMS,
                                admin: { width: "30%" },
                            },
                            {
                                name: "url",
                                type: "text",
                                label: "URL",
                                required: true,
                                validate: (value: string | null | undefined) =>
                                    !value ||
                                    /^https:\/\//.test(value) ||
                                    "Use the full address, starting with https://",
                                admin: { width: "70%" },
                            },
                        ],
                    },
                ],
            },
            {
                name: "apps",
                type: "group",
                label: "Mobile app",
                fields: [
                    {
                        type: "row",
                        fields: [
                            {
                                name: "appStore",
                                type: "text",
                                label: "App Store link",
                                validate: (value: string | null | undefined) =>
                                    !value?.trim() ||
                                    !!appStoreId(value) ||
                                    "Use the link to the app's page in the App Store, starting with https://apps.apple.com/",
                            },
                            {
                                name: "googlePlay",
                                type: "text",
                                label: "Google Play link",
                                validate: (value: string | null | undefined) =>
                                    !value?.trim() ||
                                    !!googlePlayId(value) ||
                                    "Use the link to the app's page on Google Play, starting with https://play.google.com/store/apps/details?id=",
                            },
                        ],
                    },
                ],
            },
            seasonSettingsField,
            {
                // Only a heading: the fields stay at the top level.
                type: "group",
                label: "Logos and icons",
                fields: [
                    {
                        name: "logo",
                        type: "upload",
                        relationTo: imageCollection as CollectionSlug,
                    },
                    iconUpload(
                        {
                            name: "favicon",
                            admin: {
                                description:
                                    "The icon in browser tabs and bookmarks. A square PNG, SVG or ICO, at least 48 × 48 pixels.",
                            },
                        },
                        imageCollection,
                        FAVICON_RULE
                    ),
                    iconUpload(
                        {
                            name: "appleTouchIcon",
                            label: "Home screen icon",
                            admin: {
                                description:
                                    "A square PNG, 180 × 180 pixels, without transparency. Without one, the favicon is used, if it's a PNG.",
                            },
                        },
                        imageCollection,
                        HOME_SCREEN_ICON_RULE
                    ),
                    {
                        name: "shareImage",
                        type: "upload",
                        label: "Sharing image",
                        relationTo: imageCollection as CollectionSlug,
                        admin: {
                            description:
                                "Shown when a page without its own image is shared on social media or in a message. 1200 × 630 pixels works best.",
                        },
                    },
                ],
            },
            {
                name: "theme",
                type: "group",
                fields: [
                    {
                        name: "preview",
                        type: "ui",
                        admin: {
                            components: {
                                Field: "@mtncms/core/client#ThemePreview",
                            },
                        },
                    },
                    {
                        type: "row",
                        fields: [
                            colorField(
                                "primaryColor",
                                "Primary",
                                "Buttons, links, headings, and sections."
                            ),
                            colorField(
                                "navColor",
                                "Nav color",
                                "The header and its menus, the hero, and page headers.",
                                {
                                    follows: {
                                        name: "primaryColor",
                                        label: "Primary",
                                    },
                                }
                            ),
                            colorField(
                                "accentColor",
                                "Accent",
                                "Stands out against the primary: the header button, the alert banner, the conditions card, badges and footer headings."
                            ),
                        ],
                    },
                    {
                        type: "row",
                        fields: [
                            colorField(
                                "inverseColor",
                                "Dark sections",
                                "The footer and the status bar. White text goes on it.",
                                {
                                    validate: (color) =>
                                        holdsWhiteText(color) ||
                                        "Use a darker color: white text goes on it.",
                                }
                            ),
                            colorField(
                                "backgroundColor",
                                "Background",
                                "Background behind every page."
                            ),
                            colorField(
                                "textColor",
                                "Text",
                                "Body text on the background."
                            ),
                        ],
                    },
                    {
                        name: "colorStyle",
                        type: "radio",
                        label: "Color variety",
                        required: true,
                        defaultValue: "palette",
                        options: [
                            { label: "Four-color palette", value: "palette" },
                            { label: "Accent color only", value: "accent" },
                        ],
                        admin: {
                            layout: "horizontal",
                            description:
                                "How colored blocks and figures across the site are drawn, such as quick links, stats and the snow report. Four-color palette cycles through the colors below; Accent color only uses the accent for all of them.",
                        },
                    },
                    {
                        type: "collapsible",
                        label: "Palette",
                        admin: {
                            // Hidden, not cleared: switching back restores it.
                            condition: (_, siblings) =>
                                siblings?.colorStyle !== "accent",
                            initCollapsed: true,
                        },
                        fields: [1, 3].map((first) => ({
                            type: "row" as const,
                            fields: [first, first + 1].map((n) =>
                                colorField(
                                    `palette${n}` as ThemeColor,
                                    `Palette ${n}`,
                                    undefined,
                                    { width: "50%" }
                                )
                            ),
                        })),
                    },
                    {
                        name: "darkMode",
                        type: "radio",
                        label: "Dark mode",
                        required: true,
                        defaultValue: "off",
                        options: [
                            { label: "Light only", value: "off" },
                            {
                                label: "Follow the visitor's device",
                                value: "device",
                            },
                        ],
                        admin: {
                            layout: "horizontal",
                            description:
                                "For visitors whose device is set to dark. The header, hero and Brand color sections keep your brand colors.",
                        },
                    },
                    {
                        type: "collapsible",
                        label: "Dark mode colors",
                        admin: {
                            // Hidden, not cleared: turning it back on restores them.
                            condition: (_, siblings) =>
                                siblings?.darkMode === "device",
                        },
                        fields: [
                            {
                                type: "row",
                                fields: [
                                    colorField(
                                        "darkBackgroundColor",
                                        "Background",
                                        "Background behind every page, in dark mode.",
                                        {
                                            validate: (color) =>
                                                holdsWhiteText(color) ||
                                                "Use a darker color: white text goes on it.",
                                        }
                                    ),
                                    colorField(
                                        "darkTextColor",
                                        "Text",
                                        "Body text on the dark background."
                                    ),
                                    colorField(
                                        "darkPrimaryColor",
                                        "Primary",
                                        "Dark mode variant of your primary color."
                                    ),
                                ],
                            },
                        ],
                    },
                    {
                        type: "collapsible",
                        label: "Fonts",
                        fields: [
                            {
                                type: "row",
                                fields: [
                                    fontSelect(
                                        "headingFont",
                                        "Headings",
                                        HEADING_FONTS,
                                        DEFAULT_HEADING_FONT
                                    ),
                                    fontSelect(
                                        "bodyFont",
                                        "Body text",
                                        BODY_FONTS,
                                        DEFAULT_BODY_FONT
                                    ),
                                ],
                            },
                            {
                                type: "row",
                                fields: [
                                    fontUpload(
                                        "headingFontFile",
                                        "Heading font file",
                                        "headingFont",
                                        "One file, in the weight headings should be.",
                                        { required: true }
                                    ),
                                    {
                                        name: "headingFontAllCaps",
                                        type: "checkbox",
                                        label: "Headings in all caps",
                                        admin: {
                                            width: "50%",
                                            condition: (_, siblingData) =>
                                                siblingData?.headingFont ===
                                                CUSTOM_FONT,
                                        },
                                    },
                                ],
                            },
                            {
                                type: "row",
                                fields: [
                                    fontUpload(
                                        "bodyFontFile",
                                        "Body font file",
                                        "bodyFont",
                                        "The regular weight. A variable font covers every weight on its own.",
                                        { required: true }
                                    ),
                                    fontUpload(
                                        "bodyBoldFontFile",
                                        "Bold font file",
                                        "bodyFont",
                                        "Without it, the regular file is used for bold text too."
                                    ),
                                ],
                            },
                        ],
                    },
                    {
                        type: "collapsible",
                        label: "Custom CSS",
                        admin: { initCollapsed: true },
                        fields: [
                            {
                                name: "customCss",
                                type: "code",
                                label: "Custom CSS",
                                validate: (value: unknown) => {
                                    const css =
                                        typeof value === "string" ? value : "";
                                    if (css.includes("<")) {
                                        return "CSS can't contain <. Write it as \\3c inside a string.";
                                    }
                                    return (
                                        css.length <= CUSTOM_CSS_MAX_LENGTH ||
                                        // A fixed string, so it's translated.
                                        "Keep it under 50,000 characters."
                                    );
                                },
                                admin: {
                                    language: "css",
                                    description:
                                        "Added to every page after the theme, for what the settings above don't cover. Select elements by their data-block, data-metric and data-tone attributes, and change the --mtn-* custom properties. Avoid class names: they can change when MtnCMS is updated.",
                                },
                            },
                        ],
                    },
                ],
            },
            {
                // Only a heading: the fields stay at the top level.
                type: "group",
                label: "Analytics and verification",
                admin: {
                    description:
                        "Enter the ID, like G-ABC123XYZ or GTM-ABC1234. For Search Console and Bing, paste the code or the whole <meta> tag they give you.",
                },
                fields: [
                    {
                        type: "row",
                        fields: [
                            trackingField(
                                "googleAnalyticsId",
                                "Google Analytics measurement ID"
                            ),
                            trackingField(
                                "googleTagManagerId",
                                "Google Tag Manager container ID"
                            ),
                        ],
                    },
                    {
                        type: "row",
                        fields: [
                            trackingField(
                                "googleSiteVerification",
                                "Google Search Console verification"
                            ),
                            trackingField(
                                "bingSiteVerification",
                                "Bing Webmaster Tools verification"
                            ),
                        ],
                    },
                ],
            },
            {
                // Saved from the data source's responses (see
                // `recordAttribution()`); editors can't change it.
                name: "hideAttribution",
                type: "checkbox",
                access: { create: () => false, update: () => false },
                admin: { hidden: true },
            },
        ],
    });

    const Header = settingsCollection(HEADER, "Header", {
        fields: [
            navItems(linkTo, {
                seasonal: true,
            }),
            buttonLink(linkTo, { name: "cta", label: "Header button" }),
            {
                name: "alert",
                type: "group",
                label: "Alert banner",
                admin: {
                    description:
                        "A message across the top of every page, such as a road closure or a pass deadline. Leave the message empty to hide it.",
                },
                fields: [
                    {
                        type: "row",
                        fields: [
                            {
                                name: "message",
                                type: "text",
                                localized: true,
                                admin: { width: "70%" },
                            },
                            {
                                name: "style",
                                type: "select",
                                defaultValue: "info",
                                options: [
                                    { label: "Information", value: "info" },
                                    { label: "Alert", value: "alert" },
                                ],
                                admin: { width: "30%" },
                            },
                        ],
                    },
                    buttonLink(linkTo),
                ],
            },
            // Every site has these, so its database doesn't depend on the
            // source; they're shown when it has today's hours.
            {
                name: "statusBar",
                type: "group",
                label: "Status bar",
                admin: {
                    condition: () =>
                        hasCapability(source, "conditions") &&
                        hasCapability(source, "hours"),
                },
                fields: [
                    {
                        name: "enabled",
                        type: "checkbox",
                        label: "Show status bar",
                        defaultValue: true,
                        admin: {
                            description:
                                "Today's hours and featured link (e.g. mountain report) shown above the nav bar, on every page.",
                        },
                    },
                    buttonLink(linkTo),
                    {
                        name: "hoursLink",
                        type: "group",
                        label: "Hours link",
                        fields: linkFields(linkTo, {
                            required: false,
                        }),
                    } satisfies GroupField,
                ],
            } satisfies GroupField,
        ],
    });

    const Footer = settingsCollection(FOOTER, "Footer", {
        fields: [
            {
                name: "logos",
                type: "blocks",
                label: "Logos",
                labels: { singular: "Logos", plural: "Logos" },
                admin: {
                    description: "Shown above the footer on every page.",
                },
                // The page block, in the config's `blocks`.
                blocks: ["logos" as BlockSlug],
            },
            navItems(linkTo, { menusOnly: true }),
            {
                name: "showCopyright",
                type: "checkbox",
                label: "Show copyright",
                defaultValue: true,
            },
            {
                name: "copyright",
                type: "text",
                localized: true,
                admin: {
                    description:
                        "Shown after © and the year. Leave empty for your site's name and All rights reserved.",
                    condition: (_, siblingData) =>
                        siblingData?.showCopyright !== false,
                },
            },
            {
                name: "legalLinks",
                type: "array",
                label: "Copyright links",
                labels: { singular: "Link", plural: "Links" },
                fields: [
                    {
                        name: "label",
                        type: "text",
                        required: true,
                        localized: true,
                    },
                    ...linkFields(linkTo),
                ],
            },
            {
                // With a source's credit, the source decides (see
                // `hideAttribution`).
                name: "poweredBy",
                type: "checkbox",
                label: 'Show "Powered by MtnCMS" badge',
                defaultValue: true,
                admin: {
                    hidden: Boolean(source.attribution),
                },
            },
        ],
    });

    return [SiteSettings, Header, Footer];
}
