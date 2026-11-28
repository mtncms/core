/**
 * The site's page routes, for files under `app/(frontend)/[site]/[lang]`:
 * the pages (`[[...slug]]/page.tsx`, `pageRoute`), each content type's own
 * pages (`news/[slug]/page.tsx` and so on, `contentRoute()`) and the
 * not-found page (`not-found.tsx`, `NotFoundPage`).
 *
 * Cached (see `site.ts`): each page is rendered on its first visit and kept
 * for as long as what it shows allows. Publishing refreshes it straight
 * away; editors previewing drafts get a fresh render every time. Nothing
 * real is built ahead of time (the database may not exist during the
 * build): Cache Components needs one page, the build's (`BUILD_PARAMS`).
 *
 * Every function with `"use cache"` is at the module's top, and given only
 * values (the language, the path, the preview), as a cache key needs.
 */
import type { Metadata } from "next";

import { documentLanguage } from "../render/links.ts";
import { RenderBlocks, type LayoutBlock } from "../render/blocks.tsx";
import { seasonHomePages, type RenderContext } from "../render/context.ts";
import type { NewsArticleDoc, EventDoc } from "../render/contentBlocks.tsx";
import type { JobDoc, AmenityDoc } from "../render/lists.ts";
import { alternatePaths, seoMetadata, type SeoMeta } from "../render/seo.ts";
import { JsonLd, resortJsonLd } from "../render/structuredData.tsx";
import {
    NewsArticleView,
    EventView,
    findBySlug,
    findHomePage,
    JobView,
    NotFoundView,
    AmenityView,
    ProgramView,
} from "../render/views.tsx";
import type { ProgramDoc } from "../render/visitBlocks.tsx";
import { traced } from "../telemetry.ts";
import {
    CONTENT_PATHS,
    pagePath,
    type ContentCollection,
} from "../revalidate.ts";
import { redirectOrNotFound } from "./redirects.ts";
import {
    BUILD_PARAMS,
    findSite,
    getSite,
    previewState,
    siteOptions,
    type LangParams,
    type Preview,
} from "./site.ts";

// The pages.

interface PageDoc {
    id: string | number;
    title: string;
    slug: string;
    layout?: unknown;
    meta?: SeoMeta | null;
}

type PageProps = { params: Promise<LangParams & { slug?: string[] }> };

/**
 * The site's pages, for `app/(frontend)/[site]/[lang]/[[...slug]]/page.tsx`:
 *
 *   export const generateStaticParams = pageRoute.generateStaticParams;
 *   export const generateMetadata = pageRoute.generateMetadata;
 *   export const instant = false;
 *   export default pageRoute.Page;
 *
 * "/" shows the season's home page, if it has one. `instant = false`:
 * navigating to a page waits for it, rendered whole, as it reads `params`
 * outside <Suspense> on purpose (see `withMtnCMS()`); it says so, rather
 * than have Next.js's dev overlay warn on every page. Next.js reads it
 * from the route's own file.
 */
export const pageRoute = {
    generateStaticParams() {
        return [{ ...BUILD_PARAMS, slug: [] }];
    },
    async generateMetadata({ params }: PageProps): Promise<Metadata> {
        const { lang, path } = await pageRouteOf(params);
        return pageMetadata(lang, path, await previewState());
    },
    async Page({ params }: PageProps) {
        const { lang, path } = await pageRouteOf(params);
        const preview = await previewState();
        if (!(await pageAt(lang, path, preview))) {
            return redirectOrNotFound(`/${path}`, lang, preview);
        }
        return <PageBody lang={lang} path={path} preview={preview} />;
    },
};

async function pageRouteOf(params: PageProps["params"]) {
    const { lang, slug } = await params;
    return { lang, path: slug?.join("/") ?? "" };
}

/** The page at a path in a language. "/" is the season's home page. */
async function pageAt(lang: string, path: string, preview: Preview | null) {
    "use cache";
    return traced("page lookup", async () => {
        const { context, previewUser } = await getSite(lang, preview);
        const options = { previewUser };
        return (
            (await (path
                ? findBySlug<PageDoc>(context, "pages", path, options)
                : findHomePage<PageDoc>(context, options))) ?? null
        );
    });
}

async function pageMetadata(
    lang: string,
    path: string,
    preview: Preview | null
): Promise<Metadata> {
    "use cache";
    return traced("page metadata", async () => {
        const page = await pageAt(lang, path, preview);
        if (!page) return {};
        const { context, previewUser } = await getSite(lang, preview);
        const home = !path || page.slug === "home";
        // A season's home page keeps its own address, even the home page
        // ("/home"), so the off-season one stays in search results.
        const seasonHome =
            page.slug === "home" &&
            Object.values(await seasonHomePages(context, { previewUser })).some(
                (homePage) => homePage.slug === "home"
            );
        const own = !path ? "/" : seasonHome ? "/home" : pagePath(page.slug);
        return seoMetadata(context, {
            // "/" shows the season's home page, but stays the address.
            path: own,
            // The home page is at "/" in every language it's published in.
            alternates: await alternatePaths(
                context,
                "pages",
                page.id,
                own === "/" ? { at: "/" } : {}
            ),
            // The home page keeps the layout's default title: the site's name.
            title: home ? undefined : page.title,
            meta: page.meta,
        });
    });
}

async function PageBody({
    lang,
    path,
    preview,
}: {
    lang: string;
    path: string;
    preview: Preview | null;
}) {
    "use cache";
    return traced("page body", async () => {
        const { context } = await getSite(lang, preview);
        const page = await pageAt(lang, path, preview);
        if (!page) return null;
        return (
            <>
                {/* Search engines read the resort's details from the home page. */}
                {path ? null : <ResortJsonLd context={context} />}
                <RenderBlocks
                    blocks={page.layout as LayoutBlock[] | null | undefined}
                    context={context}
                    title={page.title}
                    // Not translated yet, it's in the site's own language.
                    language={documentLanguage(page)}
                />
            </>
        );
    });
}

/**
 * The resort's details, for search engines. Its own component, so its data
 * (the opening hours) loads beside the blocks' rather than before them.
 */
async function ResortJsonLd({ context }: { context: RenderContext }) {
    return <JsonLd data={await resortJsonLd(context)} />;
}

// Each content type's own pages.

type ContentProps = { params: Promise<LangParams & { slug: string }> };

type WithMeta = { id: string | number; meta?: SeoMeta | null };

interface ContentType<T extends WithMeta> {
    /** What its page's metadata takes from it, besides its title and SEO. */
    metadata(
        doc: T,
        context: RenderContext
    ): Promise<Partial<Parameters<typeof seoMetadata>[1]>>;
    view(doc: T, context: RenderContext): React.ReactNode;
}

const contentType = <T extends WithMeta>(type: ContentType<T>) =>
    type as unknown as ContentType<WithMeta>;

const CONTENT_TYPES: Record<ContentCollection, ContentType<WithMeta>> = {
    news: contentType<NewsArticleDoc & WithMeta>({
        metadata: async (doc) => ({
            description: doc.excerpt,
            image: doc.image,
            type: "article",
            publishedTime: doc.publishedAt,
        }),
        view: (doc, context) => (
            <NewsArticleView article={doc} context={context} />
        ),
    }),
    events: contentType<EventDoc & WithMeta>({
        metadata: async (doc) => ({
            description: doc.summary,
            image: doc.image,
        }),
        view: (doc, context) => <EventView event={doc} context={context} />,
    }),
    amenities: contentType<AmenityDoc & WithMeta>({
        // Like the page, falls back to the amenity's description and photo.
        metadata: async (doc, context) => {
            const amenity = await context.data
                .getAmenities()
                .then((amenities) =>
                    amenities.find((a) => a.id === doc.amenity)
                )
                .catch(() => undefined);
            return {
                description: doc.summary || amenity?.description,
                image: doc.image,
                imageUrl: amenity?.imageUrls[0],
            };
        },
        view: (doc, context) => <AmenityView doc={doc} context={context} />,
    }),
    programs: contentType<ProgramDoc & WithMeta>({
        metadata: async (doc) => ({
            description: doc.summary,
            image: doc.image,
        }),
        view: (doc, context) => <ProgramView program={doc} context={context} />,
    }),
    jobs: contentType<JobDoc & WithMeta>({
        metadata: async (doc) => ({ description: doc.summary }),
        view: (doc, context) => <JobView job={doc} context={context} />,
    }),
};

/**
 * A content type's own pages, at its path (`CONTENT_PATHS`: news, events,
 * amenities, programs, jobs), for `app/(frontend)/[site]/[lang]/news/[slug]/page.tsx`
 * and the rest:
 *
 *   const route = contentRoute("news");
 *   export const generateStaticParams = route.generateStaticParams;
 *   export const generateMetadata = route.generateMetadata;
 *   export const instant = false;
 *   export default route.Page;
 *
 * The route's folder must be the type's path: links, the sitemap and the
 * cache all use it.
 */
export function contentRoute(collection: ContentCollection) {
    return {
        generateStaticParams() {
            return [{ ...BUILD_PARAMS, slug: "_" }];
        },
        async generateMetadata({ params }: ContentProps): Promise<Metadata> {
            const { lang, slug } = await params;
            return contentMetadata(
                collection,
                lang,
                slug,
                await previewState()
            );
        },
        async Page({ params }: ContentProps) {
            const { lang, slug } = await params;
            const preview = await previewState();
            if (!(await findContent(collection, lang, slug, preview))) {
                return redirectOrNotFound(
                    `/${CONTENT_PATHS[collection]}/${slug}`,
                    lang,
                    preview
                );
            }
            return (
                <ContentBody
                    collection={collection}
                    lang={lang}
                    slug={slug}
                    preview={preview}
                />
            );
        },
    };
}

async function findContent(
    collection: ContentCollection,
    lang: string,
    slug: string,
    preview: Preview | null
) {
    "use cache";
    const { context, previewUser } = await getSite(lang, preview);
    return (
        (await findBySlug<WithMeta & { title: string }>(
            context,
            collection,
            slug,
            { previewUser }
        )) ?? null
    );
}

async function contentMetadata(
    collection: ContentCollection,
    lang: string,
    slug: string,
    preview: Preview | null
): Promise<Metadata> {
    "use cache";
    const doc = await findContent(collection, lang, slug, preview);
    if (!doc) return {};
    const { context } = await getSite(lang, preview);
    return seoMetadata(context, {
        path: `/${CONTENT_PATHS[collection]}/${slug}`,
        alternates: await alternatePaths(context, collection, doc.id),
        title: doc.title,
        meta: doc.meta,
        ...(await CONTENT_TYPES[collection].metadata(doc, context)),
    });
}

async function ContentBody({
    collection,
    lang,
    slug,
    preview,
}: {
    collection: ContentCollection;
    lang: string;
    slug: string;
    preview: Preview | null;
}) {
    "use cache";
    const doc = await findContent(collection, lang, slug, preview);
    if (!doc) return null;
    const { context } = await getSite(lang, preview);
    return CONTENT_TYPES[collection].view(doc, context);
}

// Not found.

/**
 * The not-found page, for `app/(frontend)/[site]/[lang]/not-found.tsx`
 * (`export default NotFoundPage`): shown, inside the site's header and
 * footer, for any address without a page or a redirect. Not-found pages
 * get no route params, so the site and language are the root layout's
 * (`rootParams`), which keeps the pages around it cacheable, as reading
 * the request wouldn't; an address that isn't in a language (a missing
 * /favicon.png) gets the site's own.
 */
export async function NotFoundPage() {
    return <NotFoundBody preview={await previewState()} />;
}

async function NotFoundBody({ preview }: { preview: Preview | null }) {
    "use cache";
    const language = await siteOptions().rootParams.lang();
    const found =
        (language ? await findSite(language, preview) : undefined) ??
        (await findSite(undefined, preview));
    return found ? <NotFoundView context={found.context} /> : null;
}
