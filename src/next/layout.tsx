/**
 * The site's layout, for `app/(frontend)/[site]/[lang]/layout.tsx`: the
 * whole page around each route (`layoutRoute`), or its parts, for a
 * layout of the site's own (`siteChrome()`, `SiteHead`, `SiteBodyStart`).
 */
import type { AuthenticatedUser } from "payload";
import type { Metadata } from "next";

import { AnalyticsBody, AnalyticsHead } from "../render/analytics.tsx";
import {
    findNavigation,
    PreviewBar,
    SiteFooter,
    SiteHeader,
} from "../render/chrome.tsx";
import {
    themeCss,
    type RenderContext,
    type SeasonSwitcherLinks,
} from "../render/context.ts";
import { colorScheme } from "../render/darkTheme.ts";
import { siteMetadata } from "../render/seo.ts";
import { seasonScript } from "../seasons.ts";
import { unitsScript, unitSwitching } from "../render/units.ts";
import { traced } from "../telemetry.ts";
import { LivePreview } from "./LivePreview.tsx";
import {
    getSite,
    previewState,
    type LangParams,
    type Preview,
} from "./site.ts";

type LayoutProps = { params: Promise<LangParams> };

/**
 * The site's layout:
 *
 *   export const generateMetadata = layoutRoute.generateMetadata;
 *   export default layoutRoute.Layout;
 *
 * Its stylesheets are the site's to import, in the same file:
 * `@mtncms/core/styles.css` and its own. Cached (see `site.ts`); the page
 * is passed through, not part of its cache.
 */
export const layoutRoute = {
    async generateMetadata({ params }: LayoutProps): Promise<Metadata> {
        const { lang } = await params;
        const { metadataBase, ...metadata } = await layoutMetadata(
            lang,
            await previewState()
        );
        return {
            ...metadata,
            metadataBase: metadataBase ? new URL(metadataBase) : undefined,
        };
    },
    async Layout({
        children,
        params,
    }: LayoutProps & { children: React.ReactNode }) {
        const { lang } = await params;
        return (
            <CachedLayout lang={lang} preview={await previewState()}>
                {children}
            </CachedLayout>
        );
    },
};

/** The site's metadata, with its base address as a string: a URL can't be cached. */
async function layoutMetadata(lang: string, preview: Preview | null) {
    "use cache";
    return traced("site metadata", async () => {
        const { metadataBase, ...metadata } = siteMetadata(
            (await getSite(lang, preview)).context
        );
        return { ...metadata, metadataBase: metadataBase?.toString() };
    });
}

async function CachedLayout({
    children,
    lang,
    preview,
}: {
    children: React.ReactNode;
    lang: string;
    preview: Preview | null;
}) {
    "use cache";
    return traced("layout", async () => {
        const { context, previewUser } = await getSite(lang, preview);
        const { header, footer, switcher } = await siteChrome(
            context,
            previewUser
        );
        return (
            // The head's scripts may set data-mtn-season and data-mtn-units
            // before React loads.
            <html
                lang={context.locale}
                data-mtn-season={switcher?.season}
                suppressHydrationWarning
            >
                {/* eslint-disable-next-line @next/next/no-head-element -- an App Router layout, outside app/ */}
                <head>
                    <SiteHead
                        context={context}
                        previewUser={previewUser}
                        switcher={switcher}
                    />
                </head>
                <body>
                    <SiteBodyStart
                        context={context}
                        previewUser={previewUser}
                    />
                    <SiteHeader context={context} header={header} />
                    <main>{children}</main>
                    <SiteFooter
                        context={context}
                        footer={footer}
                        seasonSwitcher={!previewUser}
                    />
                </body>
            </html>
        );
    });
}

/**
 * What a layout of the site's own needs: the header's and footer's
 * navigation, and the season switcher when visitors can switch seasons.
 * The header then holds both seasons' navigation, and
 * `<html data-mtn-season={switcher.season}>` picks the one shown.
 */
export async function siteChrome(
    context: RenderContext,
    previewUser: AuthenticatedUser | null
) {
    const [{ header, footer }, switcher] = await Promise.all([
        findNavigation(context, { previewUser }),
        context.seasonSwitcher(),
    ]);
    return { header, footer, switcher };
}

/**
 * In the layout's `<head>`: the theme from Site settings and its color
 * scheme, the scripts that
 * pick the visitor's season and units before React loads, and analytics,
 * but not for an editor previewing drafts.
 */
export function SiteHead({
    context,
    previewUser,
    switcher,
}: {
    context: RenderContext;
    previewUser: AuthenticatedUser | null;
    switcher: SeasonSwitcherLinks | undefined;
}) {
    const css = themeCss(context.settings);
    return (
        <>
            <meta
                name="color-scheme"
                content={colorScheme(context.settings.theme ?? {})}
            />
            {css ? <style>{css}</style> : null}
            {switcher && !previewUser ? (
                <script
                    dangerouslySetInnerHTML={{ __html: seasonScript(switcher) }}
                />
            ) : null}
            {unitSwitching(context.settings) ? (
                <script dangerouslySetInnerHTML={{ __html: unitsScript() }} />
            ) : null}
            {previewUser ? null : <AnalyticsHead settings={context.settings} />}
        </>
    );
}

/**
 * First in the layout's `<body>`: analytics' part there for visitors; for
 * an editor previewing drafts, the preview bar and Live Preview's refresh.
 */
export function SiteBodyStart({
    context,
    previewUser,
}: {
    context: RenderContext;
    previewUser: AuthenticatedUser | null;
}) {
    return previewUser ? (
        <>
            <PreviewBar context={context} />
            <LivePreview />
        </>
    ) : (
        <AnalyticsBody settings={context.settings} />
    );
}
