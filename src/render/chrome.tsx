import type { AuthenticatedUser, CollectionSlug } from "payload";

import { storeLinks } from "../apps.ts";
import { asLocale } from "../localization.ts";
import { hasCapability, type ResortConditions } from "../data/types.ts";
import { RenderBlocks, type LayoutBlock } from "./blocks.tsx";
import type { Translator } from "../i18n/translator.ts";
import { LANGUAGE_NAMES, publishedLanguages } from "../localization.ts";
import { localizePath } from "../routing.ts";
import { findSettings, FOOTER, HEADER } from "../settings.ts";
import { formatHours, formatMonthDay } from "./format.ts";
import {
    mediaDoc,
    seasonal,
    type RenderContext,
    type SiteSettings,
} from "./context.ts";
import {
    linkHref,
    linkLanguage,
    type LabeledLink,
    type LinkData,
    type NavItem,
} from "./links.ts";
import { addressLines } from "./lists.ts";
import { Masthead } from "./Masthead.tsx";
import { inSpan } from "../telemetry.ts";
import { PAGE_LINKS } from "./populate.ts";
import { AppBadges } from "./appBadges.tsx";
import { footerAttribution } from "./attribution.ts";
import {
    BrandIcon,
    Icon,
    isSocialPlatform,
    SOCIAL_PLATFORMS,
    type SocialPlatform,
} from "./icons.tsx";
import { MediaImage } from "./MediaImage.tsx";
import { NavMenus } from "./NavMenus.tsx";
import { EXIT_PREVIEW_ROUTE, PREVIEW_ROUTE } from "../preview.ts";
import { SEASON_OPTIONS, seasonOf, type Season } from "../seasons.ts";
import { LanguageSwitcher } from "./LanguageSwitcher.tsx";
import { SeasonSwitcher } from "./SeasonSwitcher.tsx";
import { LinkButton, SiteLink } from "./SiteLink.tsx";
import { linkUntranslated } from "./untranslated.ts";

export interface HeaderData {
    navItems?: NavItem[] | null;
    cta?: LabeledLink | null;
    alert?: {
        message?: string | null;
        style?: "info" | "alert" | null;
        link?: LabeledLink | null;
    } | null;
    statusBar?: {
        enabled?: boolean | null;
        link?: LabeledLink | null;
        hoursLink?: LinkData | null;
    } | null;
}

export interface FooterData {
    logos?: LayoutBlock[] | null;
    navItems?: NavItem[] | null;
    /** The © line; on unless turned off. */
    showCopyright?: boolean | null;
    copyright?: string | null;
    legalLinks?: NavItem[] | null;
    /** MtnCMS's credit, when the source has none; on unless turned off. */
    poweredBy?: boolean | null;
}

/** What of the header says which live data it reads. */
const HEADER_READS = {
    navItems: { type: true, showIn: true, children: { showIn: true } },
    statusBar: { enabled: true },
};

/**
 * The header and footer, with their links' pages loaded. Only published
 * pages are loaded (or drafts, for a previewing editor), so links to
 * anything else are left out.
 *
 * The header's live data (the season, for seasonal links, and the
 * status bar's) is read beside the links, from the header's own
 * fields, rather than after them; `SiteHeader`, given the same context,
 * uses those reads. They're the ones it makes anyway, as every read tags
 * the page.
 */
export async function findNavigation(
    context: Pick<
        RenderContext,
        | "payload"
        | "language"
        | "languages"
        | "query"
        | "resort"
        | "source"
        | "data"
        | "season"
        | "seasonSwitcher"
    >,
    { previewUser }: { previewUser?: AuthenticatedUser | null } = {}
): Promise<{ header: HeaderData; footer: FooterData }> {
    const { payload, resort } = context;
    const access = {
        locale: asLocale(context.language),
        overrideAccess: false,
        user: previewUser ?? undefined,
    };
    const options = { ...access, depth: 1, populate: PAGE_LINKS };
    const [[header, footer]] = await Promise.all([
        inSpan("render navigation", {}, () =>
            Promise.all([
                findSettings({ payload, resort }, HEADER, options),
                findSettings({ payload, resort }, FOOTER, options),
            ])
        ),
        findSettings<HeaderData>({ payload, resort }, HEADER, {
            ...access,
            depth: 0,
            select: HEADER_READS,
        }).then(
            (reads) => headerReads(reads, context),
            // The header makes its reads itself.
            () => undefined
        ),
    ]);
    // Links to pages not translated yet go to the site's own language.
    const [shownHeader, shownFooter] = await Promise.all([
        linkUntranslated(context, header),
        linkUntranslated(context, footer),
    ]);
    return {
        header: shownHeader as HeaderData,
        footer: shownFooter as FooterData,
    };
}

/**
 * Makes the reads the header will: the season, when its links depend on it
 * (as `shownItems()` looks it up), and the status bar's.
 */
async function headerReads(
    header: HeaderData,
    context: Pick<
        RenderContext,
        "source" | "data" | "season" | "seasonSwitcher"
    >
): Promise<void> {
    async function seasonReads(items: NavItem[] | null | undefined) {
        for (const item of await seasonal(items, context)) {
            if (item.type === "menu") await seasonReads(item.children);
        }
    }
    await Promise.all([
        seasonReads(header.navItems).catch(() => undefined),
        statusBarData(context, header.statusBar),
    ]);
}

/** The status bar's read, by render context. */
const barReads = new WeakMap<object, Promise<ResortConditions | undefined>>();

/**
 * The hours the bar shows, read once per render context, or nothing when
 * there's no bar or they can't be read.
 */
function statusBarData(
    context: Pick<RenderContext, "source" | "data">,
    bar: HeaderData["statusBar"]
): Promise<ResortConditions | undefined> {
    if (
        !bar?.enabled ||
        !hasCapability(context.source, "conditions") ||
        !hasCapability(context.source, "hours")
    ) {
        return Promise.resolve(undefined);
    }
    let read = barReads.get(context.data);
    if (!read) {
        read = context.data
            .getConditions({ facets: ["hours"] })
            .catch(() => undefined);
        barReads.set(context.data, read);
    }
    return read;
}

/** A navigation item ready to show: a link, or a menu of links. */
interface ShownItem {
    label: string;
    showIn?: Season;
    href?: string;
    /** The language of the page it goes to, when it's not this page's. */
    hrefLang?: string;
    children?: ShownItem[];
}

/**
 * The items to show for the season (only the header's can be seasonal),
 * each with where it goes. Links with nowhere to go, and menus with nothing
 * in them, are left out.
 */
async function shownItems(
    items: NavItem[] | null | undefined,
    context: RenderContext
): Promise<ShownItem[]> {
    const shown: ShownItem[] = [];
    for (const item of await seasonal(items, context)) {
        const base = { label: item.label, showIn: seasonOf(item) };
        if (item.type === "menu") {
            const children = await shownItems(item.children, context);
            if (children.length) shown.push({ ...base, children });
        } else {
            const href = linkHref(item, context);
            if (href) {
                shown.push({ ...base, href, hrefLang: linkLanguage(item) });
            }
        }
    }
    return shown;
}

export async function SiteHeader({
    context,
    header,
}: {
    context: RenderContext;
    header: HeaderData;
}) {
    const { settings, t } = context;
    const navItems = await shownItems(header.navItems, context);
    const logo = mediaDoc(settings.logo);
    const name = settings.siteName ?? "";
    return (
        <Masthead>
            <AlertBanner alert={header.alert} context={context} />
            <StatusBar context={context} bar={header.statusBar} />
            <header className="mtn-header">
                <div
                    className="mtn-container mtn-header__inner"
                    data-long-button={
                        longButton(header.cta?.label) ? "" : undefined
                    }
                >
                    <SiteLink
                        href={context.href("/")}
                        className="mtn-header__brand"
                        style={
                            logo?.width && logo.height
                                ? ({
                                      "--mtn-header-logo-ratio":
                                          logo.width / logo.height,
                                  } as React.CSSProperties)
                                : undefined
                        }
                    >
                        {logo ? (
                            <MediaImage
                                media={logo}
                                layout="logo"
                                alt={logo.alt || name}
                                priority
                            />
                        ) : (
                            name
                        )}
                    </SiteLink>
                    {navItems.length ? (
                        <NavMenus
                            className="mtn-header__nav"
                            label={t("nav.main")}
                            toggle
                            toggleLabel={t("nav.menu")}
                        >
                            {navItems.map((item, index) =>
                                item.children ? (
                                    <details
                                        key={index}
                                        className="mtn-nav-menu"
                                        data-mtn-show-in={item.showIn}
                                    >
                                        <summary>{item.label}</summary>
                                        <MenuPanel
                                            label={item.label}
                                            items={item.children}
                                        />
                                    </details>
                                ) : (
                                    <SiteLink
                                        key={index}
                                        href={item.href ?? ""}
                                        hrefLang={item.hrefLang}
                                        showIn={item.showIn}
                                    >
                                        {item.label}
                                    </SiteLink>
                                )
                            )}
                        </NavMenus>
                    ) : null}
                    <LinkButton
                        link={header.cta}
                        context={context}
                        className="mtn-button mtn-button--accent mtn-header__cta"
                    />
                </div>
            </header>
        </Masthead>
    );
}

/**
 * Labels longer than this make the header button smaller beside the Menu
 * button (`data-long-button`, styles.css), so the Menu button stays in the
 * row on a phone.
 */
const LONG_BUTTON_LABEL = 16;

function longButton(label: string | null | undefined): boolean {
    return Array.from(label ?? "").length > LONG_BUTTON_LABEL;
}

/** The header's alert banner, when it has a message. */
function AlertBanner({
    alert,
    context,
}: {
    alert: HeaderData["alert"];
    context: RenderContext;
}) {
    const message = alert?.message?.trim();
    if (!message) return null;
    return (
        <div
            className="mtn-alert"
            data-alert={alert?.style === "alert" ? "alert" : "info"}
            role="region"
            aria-label={context.t("alert.label")}
        >
            <div className="mtn-container mtn-alert__inner">
                <p>{message}</p>
                <LinkButton
                    link={alert?.link}
                    className="mtn-alert__link"
                    context={context}
                />
            </div>
        </div>
    );
}

/**
 * Today's hours above the header, beside the bar's link. Reading them makes
 * every page refresh when the hours change, so a site can turn it off.
 */
async function StatusBar({
    context,
    bar,
}: {
    context: RenderContext;
    bar: HeaderData["statusBar"];
}) {
    const data = await statusBarData(context, bar);
    if (!data) return null;
    const { t } = context;

    return (
        <div
            className="mtn-utility"
            data-tone="inverse"
            role="region"
            aria-label={t("status.label")}
        >
            <div className="mtn-container mtn-utility__inner">
                <HoursToday
                    conditions={data}
                    href={linkHref(bar?.hoursLink, context)}
                    t={t}
                />
                <LinkButton
                    link={bar?.link}
                    className="mtn-utility__link"
                    context={context}
                />
            </div>
        </div>
    );
}

/**
 * "● Open 9:00 AM – 4:00 PM", or "● Closed today" and, between seasons,
 * the day the next one opens. Links to the hours page when the bar has one.
 */
function HoursToday({
    conditions,
    href,
    t,
}: {
    conditions: ResortConditions;
    href?: string;
    t: Translator;
}) {
    const { locale } = t;
    const between = conditions.season === "closed";
    const today = between ? null : conditions.hoursToday;
    const next = between ? conditions.nextSeason : null;
    const content = (
        <>
            <span className="mtn-utility__dot" aria-hidden="true" />
            <span className="mtn-utility__status">
                {today
                    ? t("hours.open", { hours: formatHours(today, locale) })
                    : t("status.closedToday")}
            </span>
            {next ? (
                <span className="mtn-utility__opening">
                    {t(
                        next.season === "summer"
                            ? "hours.summerOpening"
                            : "hours.openingDay",
                        {
                            // A calendar date, so in no time zone.
                            date: formatMonthDay(
                                `${next.startsOn}T12:00:00Z`,
                                "UTC",
                                locale
                            ),
                        }
                    )}
                </span>
            ) : null}
        </>
    );
    return (
        <p
            className="mtn-utility__hours"
            data-metric="status"
            data-open={today ? "true" : "false"}
        >
            {href ? (
                <SiteLink href={href} className="mtn-utility__hours-link">
                    {content}
                </SiteLink>
            ) : (
                content
            )}
        </p>
    );
}

export async function SiteFooter({
    context,
    footer,
    seasonSwitcher = true,
}: {
    context: RenderContext;
    footer: FooterData;
    /** Off while an editor previews, where the preview bar switches seasons. */
    seasonSwitcher?: boolean;
}) {
    const menus = (await shownItems(footer.navItems, context)).filter(
        (item) => item.children
    );
    const links = await shownItems(footer.legalLinks, context);
    const switcher = seasonSwitcher
        ? await context.seasonSwitcher()
        : undefined;
    const { settings, t } = context;
    const { contact } = settings;
    const name = settings.siteName ?? "";
    const accounts = socialAccounts(settings.social);
    const apps = storeLinks(settings.apps);
    // A column like the menus', or on its own without them.
    const app = apps ? (
        <div className="mtn-footer__menu mtn-footer__app">
            <p className="mtn-footer__heading">{t("footer.app")}</p>
            <AppBadges links={apps} t={t} />
        </div>
    ) : null;
    const emergencyPhone = contact?.emergencyPhone?.trim();
    const year = new Date().toLocaleDateString(context.locale, {
        year: "numeric",
        timeZone: settings.timezone || undefined,
    });
    const copyright =
        footer.showCopyright === false
            ? undefined
            : footer.copyright?.trim() ||
              [name, t("footer.rights")].filter(Boolean).join(". ");
    const attribution = footerAttribution(context.source, settings, footer);
    return (
        <>
            {footer.logos?.length ? (
                <div className="mtn-footer-logos">
                    <RenderBlocks blocks={footer.logos} context={context} />
                </div>
            ) : null}
            <footer className="mtn-footer" data-tone="inverse">
                <div className="mtn-container">
                    {accounts.length || emergencyPhone ? (
                        <div className="mtn-footer__top">
                            <div className="mtn-footer__about">
                                <SocialLinks accounts={accounts} />
                            </div>
                            <EmergencyPhone
                                phone={emergencyPhone}
                                label={t("footer.emergency")}
                            />
                        </div>
                    ) : null}
                    <div className="mtn-footer__main">
                        {menus.length ? (
                            <nav
                                className="mtn-footer__menus"
                                aria-label={t("nav.footer")}
                            >
                                {menus.map((item, index) => (
                                    <div
                                        key={index}
                                        className="mtn-footer__menu"
                                    >
                                        <p className="mtn-footer__heading">
                                            {item.label}
                                        </p>
                                        <NavList items={item.children ?? []} />
                                    </div>
                                ))}
                                {app}
                            </nav>
                        ) : (
                            app
                        )}
                        {switcher || context.languages.length > 1 ? (
                            <div className="mtn-footer__aside">
                                {switcher ? (
                                    <div className="mtn-footer__season">
                                        <p className="mtn-footer__heading">
                                            {t("footer.season")}
                                        </p>
                                        <SeasonSwitcher
                                            {...switcher}
                                            label={t("footer.season")}
                                            labels={{
                                                winter: t("season.winter"),
                                                summer: t("season.summer"),
                                            }}
                                            icons={{
                                                winter: (
                                                    <Icon name="snowflake" />
                                                ),
                                                summer: <Icon name="sun" />,
                                            }}
                                        />
                                    </div>
                                ) : null}
                                <LanguageLinks
                                    context={context}
                                    languages={await homeLanguages(context)}
                                />
                            </div>
                        ) : null}
                    </div>
                    <div className="mtn-footer__bottom">
                        <div className="mtn-footer__legal">
                            <FooterContact contact={contact} />
                            {copyright || links.length ? (
                                <div className="mtn-footer__bar">
                                    {copyright ? (
                                        <p className="mtn-footer__copyright">
                                            © {year} {copyright}
                                        </p>
                                    ) : null}
                                    {links.length ? (
                                        <nav
                                            className="mtn-footer__links"
                                            aria-label={
                                                menus.length
                                                    ? t("nav.more")
                                                    : t("nav.footer")
                                            }
                                        >
                                            {links.map((item, index) => (
                                                <SiteLink
                                                    key={index}
                                                    href={item.href ?? ""}
                                                    hrefLang={item.hrefLang}
                                                >
                                                    {item.label}
                                                </SiteLink>
                                            ))}
                                        </nav>
                                    ) : null}
                                </div>
                            ) : null}
                        </div>
                        {attribution ? (
                            <a
                                className="mtn-footer__badge"
                                href={attribution.href}
                                target="_blank"
                                rel="noopener"
                            >
                                <span className="mtn-footer__badge-label">
                                    {t("footer.poweredBy")}
                                </span>
                                {/* eslint-disable-next-line @next/next/no-img-element -- the source's logo, often a data URL. */}
                                <img
                                    src={attribution.logo.url}
                                    alt={attribution.name}
                                    width={attribution.logo.width}
                                    height={attribution.logo.height}
                                />
                            </a>
                        ) : null}
                    </div>
                </div>
            </footer>
        </>
    );
}

/**
 * The site's languages its home page is published in: the switcher links
 * to each one's home page until the page says where it is in each, so a
 * language without one would send visitors to a page not found. The home
 * page is the page "home" or a season's.
 */
async function homeLanguages(context: RenderContext): Promise<string[]> {
    const { languages, settings } = context;
    if (languages.length < 2) return languages;
    const ids = [
        settings.seasons?.winterHomePage,
        settings.seasons?.summerHomePage,
    ].filter(
        (id): id is string | number =>
            typeof id === "string" || typeof id === "number"
    );
    const { docs } = await context.payload.find({
        collection: "pages" as CollectionSlug,
        where: {
            or: [
                { slug: { equals: "home" } },
                ...(ids.length ? [{ id: { in: ids } }] : []),
            ],
        },
        overrideAccess: true,
        context: context.query.context,
        locale: "all",
        depth: 0,
        select: { _status: true } as never,
        pagination: false,
    });
    const published = new Set(
        docs.flatMap((doc) =>
            publishedLanguages(
                (doc as { _status?: unknown })._status,
                languages
            )
        )
    );
    return languages.filter((language) => published.has(language));
}

/**
 * The site's languages, each linking to the page in that language (or,
 * without JavaScript, its home page); nothing when there's only one. The
 * current one is marked.
 */
function LanguageLinks({
    context,
    languages,
}: {
    context: RenderContext;
    /** Those to offer, the site's own first. */
    languages: string[];
}) {
    const { language, t } = context;
    const [own] = context.languages;
    if (!own || languages.length < 2) return null;
    return (
        <nav
            className="mtn-footer__languages"
            aria-label={t("footer.language")}
        >
            <p className="mtn-footer__heading" aria-hidden="true">
                {t("footer.language")}
            </p>
            <LanguageSwitcher
                links={languages.map((code) => ({
                    code,
                    name: LANGUAGE_NAMES[code] ?? code,
                    home: localizePath("/", code, own),
                }))}
                current={language}
            />
        </nav>
    );
}

/** The emergency number beside a red cross, as a link that calls it. */
function EmergencyPhone({
    phone,
    label,
}: {
    phone: string | null | undefined;
    label: string;
}) {
    const number = phone?.trim();
    if (!number) return null;
    return (
        <a
            className="mtn-emergency"
            href={`tel:${number.replace(/[^\d+]/g, "")}`}
        >
            <span className="mtn-emergency__icon" aria-hidden="true">
                <Icon name="cross" />
            </span>
            <span className="mtn-emergency__text">
                <span className="mtn-emergency__label">{label}</span>
                <span className="mtn-emergency__number">{number}</span>
            </span>
        </a>
    );
}

/** The resort's address, phone and email, on one line for the footer's bar. */
function FooterContact({ contact }: { contact: SiteSettings["contact"] }) {
    const address = addressLines(contact).join(", ");
    const { phone, email } = contact ?? {};
    if (!address && !phone && !email) return null;
    return (
        <address className="mtn-footer__contact">
            {address ? <span>{address}</span> : null}
            {phone ? (
                <a href={`tel:${phone.replace(/[^\d+]/g, "")}`}>{phone}</a>
            ) : null}
            {email ? <a href={`mailto:${email}`}>{email}</a> : null}
        </address>
    );
}

type SocialAccount = { platform: SocialPlatform; url: string };

/** The site's social media accounts that can be shown. */
function socialAccounts(social: SiteSettings["social"]): SocialAccount[] {
    return (social ?? []).filter(
        (account): account is SocialAccount =>
            isSocialPlatform(account.platform) &&
            /^https:\/\//.test(account.url ?? "")
    );
}

/** The site's social media accounts, as icons. */
function SocialLinks({ accounts }: { accounts: SocialAccount[] }) {
    if (!accounts.length) return null;
    return (
        <ul className="mtn-social">
            {accounts.map((account, index) => (
                <li key={index}>
                    <a href={account.url} target="_blank" rel="noopener me">
                        <BrandIcon platform={account.platform} />
                        <span className="mtn-visually-hidden">
                            {SOCIAL_PLATFORMS.find(
                                (option) => option.value === account.platform
                            )?.label ?? account.platform}
                        </span>
                    </a>
                </li>
            ))}
        </ul>
    );
}

/**
 * A header menu's panel: the width of the header, with the menu's name
 * beside its links.
 */
function MenuPanel({ label, items }: { label: string; items: ShownItem[] }) {
    return (
        <div className="mtn-nav-panel">
            <div className="mtn-container mtn-nav-panel__inner">
                <p className="mtn-nav-panel__label" aria-hidden="true">
                    {label}
                </p>
                <ul>
                    {items.map((item, index) => (
                        <li key={index} data-mtn-show-in={item.showIn}>
                            <SiteLink
                                href={item.href ?? ""}
                                hrefLang={item.hrefLang}
                            >
                                {item.label}
                            </SiteLink>
                        </li>
                    ))}
                </ul>
            </div>
        </div>
    );
}

/** A footer menu's links. */
function NavList({ items }: { items: ShownItem[] }) {
    return (
        <ul>
            {items.map((item, index) => (
                <li key={index}>
                    <SiteLink href={item.href ?? ""} hrefLang={item.hrefLang}>
                        {item.label}
                    </SiteLink>
                </li>
            ))}
        </ul>
    );
}

/**
 * Shown above the site while an editor previews drafts: which season's
 * content they see, a switch to the other, and a way out.
 */
export async function PreviewBar({ context }: { context: RenderContext }) {
    const { t } = context;
    const season = await context.season();
    return (
        <div
            className="mtn-preview-bar"
            role="region"
            aria-label={t("preview.label")}
        >
            <div className="mtn-container mtn-preview-bar__inner">
                <p>{t("preview.drafts")}</p>
                <nav aria-label={t("preview.season")}>
                    {SEASON_OPTIONS.map(({ value }) => (
                        <a
                            key={value}
                            href={`${PREVIEW_ROUTE}?season=${value}`}
                            aria-current={value === season ? "true" : undefined}
                        >
                            {t(`season.${value}`)}
                        </a>
                    ))}
                </nav>
                <a href={EXIT_PREVIEW_ROUTE}>{t("preview.exit")}</a>
            </div>
        </div>
    );
}
