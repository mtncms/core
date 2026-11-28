import { toneOf, type Tone } from "../fields/tone.ts";
import type { RenderContext } from "./context.ts";
import { Cards, Content, QuickLinks, Stats } from "./basicBlocks.tsx";
import {
    NewsFeed,
    EventsList,
    NewsletterSignup,
    AmenitiesDirectory,
    Logos,
} from "./contentBlocks.tsx";
import { Gallery } from "./gallery.tsx";
import { Video } from "./videoBlock.tsx";
import { Embed } from "./embedBlock.tsx";
import { Quotes } from "./quoteBlock.tsx";
import { Hero, PageHeader } from "./hero.tsx";
import { Hours } from "./hours.tsx";
import { HotelBooking } from "./hotelBooking.tsx";
import { Highlights } from "./highlights.tsx";
import {
    ContactDetails,
    Faq,
    JobsList,
    ParkingStatus,
    PricingTable,
    ProgramsList,
} from "./visitBlocks.tsx";
import { PowderAlerts } from "./powderAlerts.tsx";
import { Section, type LayoutBlock } from "./section.tsx";
import { SnowReport } from "./snowReport.tsx";
import { TrailMap, TrailMapGroup } from "./trailMap.tsx";
import { Webcams } from "./webcams.tsx";

export { Section, type LayoutBlock };

/**
 * Renders one of the site's own blocks (see `defineSiteBlock()`); `B` is
 * its data, e.g. its interface in the site's generated Payload types.
 */
export type BlockRenderer<B extends { blockType: string } = LayoutBlock> =
    (props: {
        block: B;
        context: RenderContext;
    }) => React.ReactNode | Promise<React.ReactNode>;

/** The site's own blocks' renderers, by slug. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- each takes its own block's data.
export type BlockRenderers = Record<string, BlockRenderer<any>>;

/**
 * The site's own blocks' renderers, for `getRenderContext()`'s `blocks`.
 * Each is wrapped like MtnCMS's blocks: on its background, in a section
 * whose `data-block` is its slug in kebab case ("site-lift-ticket-deal").
 */
export function defineBlockRenderers<T extends BlockRenderers>(
    renderers: T
): T {
    return renderers;
}

/** Renders a page's blocks. Unknown block types are skipped. */
export async function RenderBlocks({
    blocks,
    context,
    title,
    language,
}: {
    blocks: LayoutBlock[] | null | undefined;
    context: RenderContext;
    /** The page's title: a page header's heading when it has none. */
    title?: string | null;
    /** The language they're in, when it's not the page's (not translated yet). */
    language?: string;
}) {
    return (
        <>
            {runs(blocks ?? []).map((run, index) => (
                <Band
                    key={run[0].id ?? index}
                    tone={toneOf(run[0])}
                    language={language}
                >
                    {run.length > 1 ? (
                        <TrailMapGroup blocks={run} context={context} />
                    ) : (
                        <Block block={run[0]} context={context} title={title} />
                    )}
                </Band>
            ))}
        </>
    );
}

/**
 * The blocks one at a time, except trail maps one after another on the
 * same background, which are kept together so small screens can show one
 * at a time.
 */
export function runs(blocks: LayoutBlock[]): LayoutBlock[][] {
    const result: LayoutBlock[][] = [];
    for (const block of blocks) {
        const last = result.at(-1);
        if (
            block.blockType === "mtnTrailMap" &&
            last?.[0].blockType === "mtnTrailMap" &&
            toneOf(last[0]) === toneOf(block)
        ) {
            last.push(block);
        } else {
            result.push([block]);
        }
    }
    return result;
}

function Block({
    block,
    context,
    title,
}: {
    block: LayoutBlock;
    context: RenderContext;
    title?: string | null;
}) {
    switch (block.blockType) {
        case "pageHeader":
            return <PageHeader block={block} title={title} />;
        case "hero":
            return <Hero block={block} context={context} />;
        case "quickLinks":
            return <QuickLinks block={block} context={context} />;
        case "content":
            return <Content block={block} context={context} />;
        case "cards":
            return <Cards block={block} context={context} />;
        case "stats":
            return <Stats block={block} />;
        case "quote":
            return <Quotes block={block} />;
        case "mtnSnowReport":
            return <SnowReport block={block} context={context} />;
        case "mtnHours":
            return <Hours block={block} context={context} />;
        case "mtnTrailMap":
            return <TrailMap block={block} context={context} />;
        case "newsletterSignup":
            return <NewsletterSignup block={block} context={context} />;
        case "gallery":
            return <Gallery block={block} context={context} />;
        case "video":
            return <Video block={block} context={context} />;
        case "embed":
            return <Embed block={block} context={context} />;
        case "logos":
            return <Logos block={block} />;
        case "newsFeed":
            return <NewsFeed block={block} context={context} />;
        case "eventsList":
            return <EventsList block={block} context={context} />;
        case "amenitiesDirectory":
            return <AmenitiesDirectory block={block} context={context} />;
        case "pricingTable":
            return <PricingTable block={block} context={context} />;
        case "programsList":
            return <ProgramsList block={block} context={context} />;
        case "jobsList":
            return <JobsList block={block} context={context} />;
        case "faq":
            return <Faq block={block} context={context} />;
        case "hotelBooking":
            return <HotelBooking block={block} context={context} />;
        case "contactDetails":
            return <ContactDetails block={block} context={context} />;
        case "mtnHighlights":
            return <Highlights block={block} context={context} />;
        case "mtnParkingStatus":
            return <ParkingStatus block={block} context={context} />;
        case "mtnWebcam":
            return <Webcams block={block} context={context} />;
        case "mtnPowderAlerts":
            return <PowderAlerts block={block} context={context} />;
        default:
            return <SiteBlock block={block} context={context} />;
    }
}

const missingRenderers = new Set<string>();

/** One of the site's own blocks, or nothing for a type nobody renders. */
function SiteBlock({
    block,
    context,
}: {
    block: LayoutBlock;
    context: RenderContext;
}) {
    const Renderer = context.blocks?.[block.blockType];
    if (!Renderer) {
        if (!missingRenderers.has(block.blockType)) {
            missingRenderers.add(block.blockType);
            context.payload.logger.warn(
                `MtnCMS: nothing renders "${block.blockType}" blocks. Add one to the render context's \`blocks\`.`
            );
        }
        return null;
    }
    return (
        <Section name={kebabCase(block.blockType)}>
            <Renderer block={block} context={context} />
        </Section>
    );
}

function kebabCase(slug: string): string {
    return slug.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);
}

/** A full-width band in the block's background, if it has one. */
function Band({
    tone,
    language,
    children,
}: {
    tone: Tone | undefined;
    language?: string;
    children: React.ReactNode;
}) {
    if (tone) {
        return (
            <div className="mtn-band" data-tone={tone} lang={language}>
                {children}
            </div>
        );
    }
    // An element only for its language, laid out as if it weren't there.
    return language ? (
        <div className="mtn-in-language" lang={language}>
            {children}
        </div>
    ) : (
        <>{children}</>
    );
}
