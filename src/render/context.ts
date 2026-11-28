import type {
    CollectionSlug,
    Payload,
    RequestContext,
    TypedLocale,
    AuthenticatedUser,
} from "payload";

import {
    hasCapability,
    type DataSource,
    type ResortData,
} from "../data/types.ts";
import {
    getOptions,
    resolveResort,
    resolveSiteUrl,
    resortContext,
    resortData,
    type Resort,
} from "../options.ts";
import { knownAttribution } from "../attribution.ts";
import {
    cachePlan,
    capLifetime,
    knownTimeZone,
    resortTag,
} from "../liveCache.ts";
import { declareLifetime } from "../pageLifetime.ts";
import { payloadFor, payloadKey } from "../payloadKey.ts";
import { findSettings, SITE_SETTINGS } from "../settings.ts";
import { replicaContext, replicaState } from "../readReplicas.ts";
import { inSpan } from "../telemetry.ts";
import { PAGE_LINKS } from "./populate.ts";
import {
    contentLanguages,
    languageOf,
    localeFor,
    localizePath,
} from "../routing.ts";
import {
    currentSeason,
    inSeason,
    isSeasonal,
    type Season,
    type SeasonSettings,
} from "../seasons.ts";
import type { AppLinks } from "../apps.ts";
import { asLocale } from "../localization.ts";
import { translator, type Translator } from "../i18n/index.ts";
import type { BlockRenderers } from "./blocks.tsx";
import { accentFillOn, accentOn, readableOn, themeColorOf } from "./color.ts";
import { darkModeCss } from "./darkTheme.ts";
import { safeCustomCss } from "./customCss.ts";
import {
    BODY_FONTS,
    CUSTOM_FONT,
    DEFAULT_BODY_FONT,
    DEFAULT_HEADING_FONT,
    HEADING_FONTS,
    headingFontVars,
    UPLOADED_BODY_FAMILY,
    UPLOADED_HEADING_FAMILY,
    uploadedFontFace,
    uploadedHeadingFont,
    type BodyFontName,
    type FontDoc,
    type HeadingFont,
    type HeadingFontName,
} from "./fonts.ts";

export { readableOn };

/** One of an upload's resized copies (see `IMAGE_SIZES`). */
export interface MediaSize {
    url?: string | null;
    width?: number | null;
    height?: number | null;
}

export interface MediaDoc {
    url?: string | null;
    mimeType?: string | null;
    alt?: string | null;
    width?: number | null;
    height?: number | null;
    /** Missing for images uploaded before the variants existed. */
    variants?: Record<string, MediaSize | null | undefined> | null;
}

export interface SiteTheme {
    primaryColor?: string | null;
    /** The header's background; the primary color when empty. */
    navColor?: string | null;
    accentColor?: string | null;
    backgroundColor?: string | null;
    inverseColor?: string | null;
    textColor?: string | null;
    palette1?: string | null;
    palette2?: string | null;
    palette3?: string | null;
    palette4?: string | null;
    /** "accent" draws everything the palette colors in the accent instead. */
    colorStyle?: "palette" | "accent" | null;
    /** "device" adds dark colors for visitors whose device is set to dark. */
    darkMode?: "off" | "device" | null;
    darkBackgroundColor?: string | null;
    darkTextColor?: string | null;
    darkPrimaryColor?: string | null;
    headingFont?: string | null;
    /** Uploads: an ID until they're populated. */
    headingFontFile?: FontDoc | number | string | null;
    headingFontAllCaps?: boolean | null;
    bodyFont?: string | null;
    bodyFontFile?: FontDoc | number | string | null;
    bodyBoldFontFile?: FontDoc | number | string | null;
    /** Added after the theme's custom properties. */
    customCss?: string | null;
}

export interface ContactDetails {
    /** The street address; may span lines. */
    address?: string | null;
    locality?: string | null;
    region?: string | null;
    postalCode?: string | null;
    /** ISO 3166 two-letter code. */
    country?: string | null;
    phone?: string | null;
    /** Ski patrol, or the number for an emergency on the mountain. */
    emergencyPhone?: string | null;
    email?: string | null;
}

export interface SiteSettings {
    siteName?: string | null;
    timezone?: string | null;
    currency?: string | null;
    contact?: ContactDetails | null;
    logo?: MediaDoc | string | number | null;
    favicon?: MediaDoc | string | number | null;
    appleTouchIcon?: MediaDoc | string | number | null;
    shareImage?: MediaDoc | string | number | null;
    theme?: SiteTheme | null;
    seasons?: SeasonSettings | null;
    /** False when visitors can't switch between metric and imperial. */
    unitSwitcher?: boolean | null;
    social?: { platform?: string | null; url?: string | null }[] | null;
    /** The resort's app in the App Store and on Google Play. */
    apps?: AppLinks | null;
    googleAnalyticsId?: string | null;
    googleTagManagerId?: string | null;
    googleSiteVerification?: string | null;
    bingSiteVerification?: string | null;
    /** Set when the data source says the resort needn't credit it. */
    hideAttribution?: boolean | null;
    /** The languages the site also publishes in, besides its own. */
    languages?: string[] | null;
}

/**
 * What every block needs to render: whose site this is, where its live data
 * comes from, and how it looks.
 */
export interface RenderContext {
    payload: Payload;
    resort: Resort;
    /** The site's public address, without a trailing slash. */
    siteUrl: string;
    /** The locale to format in, a BCP 47 tag such as "fr-CA". */
    locale: string;
    /** The page's language, as Payload's locale: "fr". */
    language: string;
    /** The languages the site publishes in, its own first. */
    languages: string[];
    /**
     * An address on the site in the page's language ("/trail-map" in
     * French: "/fr/trail-map"); other URLs as they are.
     */
    href(path: string): string;
    /** MtnCMS's wording, in `locale`'s language. */
    t: Translator;
    source: DataSource;
    data: ResortData;
    /**
     * What every query for the page passes: its resort, whose documents
     * the query reaches, and the resort's own language, which untranslated
     * text falls back to. For a visitor's page (`replica`), its context
     * also lets the query read from the database's replica.
     */
    query: { context: RequestContext; fallbackLocale: TypedLocale };
    settings: SiteSettings;
    /**
     * The season whose content to show. Looked up on first use, so pages
     * with nothing seasonal don't depend on live data.
     */
    season(): Promise<Season>;
    /**
     * The footer's season switcher, when editors turned it on. While it's
     * shown, the header holds both seasons' navigation and CSS shows the
     * visitor's choice.
     */
    seasonSwitcher(): Promise<SeasonSwitcherLinks | undefined>;
    /** How the site's own blocks render, by slug (see `defineSiteBlock()`). */
    blocks?: BlockRenderers;
}

/** What the season switcher shows. */
export interface SeasonSwitcherLinks {
    /** The site's season, whose home page is at the site's address. */
    season: Season;
    /** The site's address in the page's language: "/", or "/fr". */
    root?: string;
    /**
     * Each season's home page at its own address, when the site has a
     * summer home page; otherwise the switcher only changes the header's
     * navigation.
     */
    homePaths?: Record<Season, string>;
}

/** A season's home page. */
export interface SeasonHomePage {
    slug: string;
    /** Its own address, even for "home" ("/home"). */
    path: string;
}

/**
 * The render context for a page in `language`, or undefined when the site
 * doesn't publish in it, or when `language` isn't a language at all (a
 * route segment someone typed).
 */
export function getRenderContext(
    payload: Payload,
    options: RenderContextOptions = {}
): Promise<RenderContext | undefined> {
    return inSpan(
        "render context",
        {
            ...(options.resort && { "mtncms.resort": options.resort.slug }),
            ...(options.language && { "mtncms.language": options.language }),
        },
        (span) => {
            const replica = options.replica && replicaState(payload);
            if (replica) {
                span.setAttribute("mtncms.replica.fresh", replica.fresh);
                if (replica.lag !== undefined) {
                    span.setAttribute("mtncms.replica.lag", replica.lag);
                }
            }
            return buildRenderContext(payload, options);
        }
    );
}

type RenderContextOptions = NonNullable<
    Parameters<typeof buildRenderContext>[1]
>;

async function buildRenderContext(
    payload: Payload,
    options: {
        /**
         * The resort whose site this is. Needed on a deployment serving
         * several; otherwise the site's one resort.
         */
        resort?: Resort;
        /** Show this season's content, e.g. while an editor previews it. */
        season?: Season;
        /** Render in this language, one of the site's, not its own. */
        language?: string;
        /** How the site's own blocks render, by slug. */
        blocks?: BlockRenderers;
        /**
         * A visitor's page, whose queries may read from the database's
         * read replica while it keeps up (see `readReplicas` in MtnCMS's
         * options). Never for an editor's draft preview, who should see
         * what they saved. Without it, every query is on the primary.
         */
        replica?: boolean;
    } = {}
): Promise<RenderContext | undefined> {
    const resort = options.resort ?? (await resolveResort({ payload }));
    // The resort's own language, when its directory knows it.
    const siteLocale = resort.locale ?? getOptions(payload.config).locale;
    const own = languageOf(siteLocale);
    const language = options.language ?? own;
    const available = contentLanguages(siteLocale);
    if (!available.includes(language)) return undefined;
    const settings = await cachedSiteSettings(
        payloadKey(payload),
        resort,
        language
    );
    const languages = [
        own,
        ...(settings.languages ?? []).filter(
            (code) => code !== own && available.includes(code)
        ),
    ];
    if (!languages.includes(language)) return undefined;
    // So the data source's reports of its attribution needn't read them.
    knownAttribution(payload, resort, settings);
    const locale = localeFor(language, siteLocale);
    const live = await resortData({
        payload,
        locale,
        resort,
        timeZone: settings.timezone,
    });
    // Every page, live data or not: lists of upcoming events and the like
    // change at midnight too.
    const plan = cachePlan({
        slug: live.resort.slug,
        timeZone: knownTimeZone(resort.timezone ?? settings.timezone),
        pushesChanges: false,
        lifetimes: getOptions(payload.config).cache,
    });
    await declareLifetime(plan.tags(), plan.content());
    let season: Promise<Season> | undefined = options.season
        ? Promise.resolve(options.season)
        : undefined;
    let switcher: Promise<SeasonSwitcherLinks | undefined> | undefined;
    const context: RenderContext = {
        payload,
        ...live,
        siteUrl: resolveSiteUrl({ payload, resort }),
        query: {
            context: {
                ...resortContext(resort),
                ...(options.replica && replicaContext()),
            },
            fallbackLocale: asLocale(own),
        },
        locale,
        language,
        languages,
        href: (path) =>
            path.startsWith("/") && !path.startsWith("//")
                ? localizePath(path, language, own)
                : path,
        t: translator(locale),
        settings,
        season: () => (season ??= liveSeason(live, settings)),
        seasonSwitcher: () => (switcher ??= switcherLinks(context)),
        blocks: options.blocks,
    };
    return context;
}

/**
 * The resort's site settings in a language, cached: every part of a page
 * that's cached apart (its layout, metadata and body) builds its own
 * render context, and they share this one read. Kept as long as content
 * is, and cleared with the site: an editor's save of them clears every
 * page, and what was cached as they rendered.
 */
async function cachedSiteSettings(
    key: string,
    resort: Resort,
    language: string
): Promise<SiteSettings> {
    "use cache";
    const payload = payloadFor(key);
    // Not stopped at midnight: the time zone is in the settings. The page
    // is told its own lifetime, stopped there.
    await declareLifetime(
        [resortTag(resort.slug)],
        capLifetime(getOptions(payload.config).cache.content, Infinity)
    );
    return findSettings<SiteSettings>({ payload, resort }, SITE_SETTINGS, {
        depth: 1,
        populate: PAGE_LINKS,
        locale: asLocale(language),
    });
}

async function switcherLinks(
    context: RenderContext
): Promise<SeasonSwitcherLinks | undefined> {
    if (context.settings.seasons?.switcher !== true) return undefined;
    const [{ winter, summer }, season] = await Promise.all([
        seasonHomePages(context),
        context.season(),
    ]);
    return {
        season,
        root: context.href("/"),
        homePaths:
            winter && summer
                ? {
                      winter: context.href(winter.path),
                      summer: context.href(summer.path),
                  }
                : undefined,
    };
}

/**
 * The seasons' home pages that are set and published (or being previewed).
 * With a summer home page and no winter one, winter's is the home page.
 */
export async function seasonHomePages(
    context: Pick<RenderContext, "payload" | "settings" | "language" | "query">,
    { previewUser }: { previewUser?: AuthenticatedUser | null } = {}
): Promise<Partial<Record<Season, SeasonHomePage>>> {
    const seasons = context.settings.seasons;
    const ids = {
        winter: seasons?.winterHomePage,
        summer: seasons?.summerHomePage,
    };
    const wanted = Object.values(ids).filter(
        (id): id is string | number =>
            typeof id === "string" || typeof id === "number"
    );
    if (!wanted.length) return {};
    // Without a user, access rules only allow published pages.
    const { docs } = await context.payload.find({
        collection: "pages" as CollectionSlug,
        where: { id: { in: wanted } },
        overrideAccess: false,
        ...context.query,
        user: previewUser ?? undefined,
        draft: Boolean(previewUser),
        depth: 0,
        select: { slug: true } as never,
        limit: wanted.length,
        pagination: false,
        locale: asLocale(context.language),
    });
    const pages: Partial<Record<Season, SeasonHomePage>> = {};
    for (const season of ["winter", "summer"] as const) {
        const slug = (docs as { id: unknown; slug?: string | null }[]).find(
            (doc) => String(doc.id) === String(ids[season])
        )?.slug;
        if (slug) pages[season] = { slug, path: `/${slug}` };
    }
    if (pages.summer && !pages.winter) {
        pages.winter = { slug: "home", path: "/home" };
    }
    return pages;
}

async function liveSeason(
    { source, data }: Pick<RenderContext, "source" | "data">,
    settings: SiteSettings
): Promise<Season> {
    const mode = settings.seasons?.mode;
    if (mode === "winter" || mode === "summer") return mode;
    if (!hasCapability(source, "conditions")) {
        return currentSeason(settings.seasons, undefined);
    }
    // Only the hours say when each season is.
    const conditions = await data
        .getConditions({ facets: ["hours"] })
        .catch(() => undefined);
    return currentSeason(settings.seasons, conditions);
}

/**
 * The header's navigation items to render: those for the current season,
 * or all of them when visitors can switch (CSS then hides the other
 * season's, by their `data-mtn-show-in`).
 */
export async function seasonal<T extends object>(
    items: readonly T[] | null | undefined,
    context: Pick<RenderContext, "season" | "seasonSwitcher">
): Promise<T[]> {
    if (!items?.length) return [];
    if (!isSeasonal(items) || (await context.seasonSwitcher())) {
        return [...items];
    }
    return inSeason(items, await context.season());
}

/**
 * The site's theme as CSS custom properties (the stable styling hooks),
 * then its custom CSS.
 */
export function themeCss(settings: SiteSettings): string {
    const theme = settings.theme ?? {};
    const vars: string[] = [];
    const set = (name: string, value: string | undefined) => {
        if (value) vars.push(`${name}:${value};`);
    };
    // Colors with something drawn on them get a readable color to go with.
    for (const [name, value] of [
        ["primary", theme.primaryColor],
        ["accent", theme.accentColor],
        ["inverse", theme.inverseColor],
    ] as const) {
        const color = safeColor(value);
        set(`--mtn-color-${name}`, color);
        if (color) set(`--mtn-color-on-${name}`, readableOn(color));
    }
    if (
        [
            theme.accentColor,
            theme.primaryColor,
            theme.navColor,
            theme.inverseColor,
        ].some(safeColor)
    ) {
        const accent = themeColorOf(theme, "accentColor");
        for (const [name, surface] of [
            ["header", themeColorOf(theme, "navColor")],
            ["primary", themeColorOf(theme, "primaryColor")],
            ["inverse", themeColorOf(theme, "inverseColor")],
        ] as const) {
            const shade = accentOn(accent, surface);
            set(`--mtn-accent-${name}`, shade);
            set(`--mtn-on-accent-${name}`, readableOn(shade));
            const fill = accentFillOn(accent, surface);
            set(`--mtn-accent-fill-${name}`, fill);
            set(`--mtn-on-accent-fill-${name}`, readableOn(fill));
        }
    }
    const nav = safeColor(theme.navColor);
    set("--mtn-header-background", nav);
    if (nav) set("--mtn-header-text", readableOn(nav));
    set("--mtn-color-background", safeColor(theme.backgroundColor));
    set("--mtn-color-text", safeColor(theme.textColor));
    const accentOnly = theme.colorStyle === "accent";
    if (accentOnly) {
        // Figures are for reading, so a tint; tiles and gauges stay solid.
        set("--mtn-report-snow", "var(--mtn-color-accent-tint)");
        set("--mtn-report-on-snow", "var(--mtn-color-text-base)");
        set("--mtn-hours-schedule", "var(--mtn-color-accent-tint)");
        set("--mtn-hours-on-schedule", "var(--mtn-color-text-base)");
    }
    for (const n of [1, 2, 3, 4] as const) {
        if (accentOnly) {
            set(`--mtn-palette-${n}`, "var(--mtn-color-accent-base)");
            set(
                `--mtn-color-on-palette-${n}`,
                "var(--mtn-color-on-accent-base)"
            );
            continue;
        }
        const color = safeColor(theme[`palette${n}`]);
        set(`--mtn-palette-${n}`, color);
        if (color) set(`--mtn-color-on-palette-${n}`, readableOn(color));
    }

    const rules: string[] = [];
    if (accentOnly) {
        // On the accent itself, what would vanish into it is its text color.
        const onAccent = ([1, 2, 3, 4] as const)
            .map(
                (n) =>
                    `--mtn-palette-${n}:var(--mtn-color-on-accent-base);--mtn-color-on-palette-${n}:var(--mtn-color-accent-base);`
            )
            .join("");
        rules.push(
            `[data-tone="accent"],[data-tone^="palette-"] *{${onAccent}}`
        );
    }
    const heading = headingFont(theme, rules);
    if (heading) vars.push(...headingFontVars(heading));
    const body = bodyFontFamily(theme, rules);
    if (body) vars.push(`--mtn-font-sans:${body};`);
    if (vars.length) rules.push(`:root{${vars.join("")}}`);
    const dark = darkModeCss(theme);
    if (dark) rules.push(dark);
    const custom = safeCustomCss(theme.customCss);
    if (custom) rules.push(custom);
    return rules.join("\n");
}

export function mediaDoc(value: SiteSettings["logo"]): MediaDoc | undefined {
    return value && typeof value === "object" && value.url ? value : undefined;
}

/** Values end up inside CSS, so only plain hex colors are allowed. */
function safeColor(value: string | null | undefined): string | undefined {
    return value && /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(value)
        ? value
        : undefined;
}

/**
 * The theme's heading font, adding an uploaded one's `@font-face` to
 * `rules`; nothing for the default (tokens.css has it), or an upload that's
 * missing.
 */
function headingFont(
    theme: SiteTheme,
    rules: string[]
): HeadingFont | undefined {
    const name = theme.headingFont;
    if (name === CUSTOM_FONT) {
        const face = uploadedFontFace(
            UPLOADED_HEADING_FAMILY,
            fontDoc(theme.headingFontFile),
            "1 1000"
        );
        if (!face) return undefined;
        rules.push(face);
        return uploadedHeadingFont(Boolean(theme.headingFontAllCaps));
    }
    return name && name !== DEFAULT_HEADING_FONT && name in HEADING_FONTS
        ? HEADING_FONTS[name as HeadingFontName]
        : undefined;
}

/** The theme's body font family, adding uploaded files' `@font-face`s. */
function bodyFontFamily(theme: SiteTheme, rules: string[]): string | undefined {
    const name = theme.bodyFont;
    if (name === CUSTOM_FONT) {
        const bold = uploadedFontFace(
            UPLOADED_BODY_FAMILY,
            fontDoc(theme.bodyBoldFontFile),
            "600 1000"
        );
        // Without a bold file, the regular one covers every weight.
        const regular = uploadedFontFace(
            UPLOADED_BODY_FAMILY,
            fontDoc(theme.bodyFontFile),
            bold ? "1 599" : "1 1000"
        );
        if (!regular) return undefined;
        rules.push(regular, ...(bold ? [bold] : []));
        return `"${UPLOADED_BODY_FAMILY}",system-ui,sans-serif`;
    }
    return name && name !== DEFAULT_BODY_FONT && name in BODY_FONTS
        ? BODY_FONTS[name as BodyFontName].family
        : undefined;
}

function fontDoc(value: SiteTheme["headingFontFile"]): FontDoc | undefined {
    return value && typeof value === "object" ? value : undefined;
}
