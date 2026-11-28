import type { Block } from "payload";

import {
    hasCapability,
    type Capability,
    type DataSource,
} from "../data/types.ts";

/**
 * A block of the site's own, beside MtnCMS's: a Payload block, plus where
 * it's offered and what it needs of the data source.
 */
export interface SiteBlockConfig extends Block {
    /**
     * Its slug, starting with "site" ("siteLiftTicketDeal"), so it can't
     * take the name of a block MtnCMS adds later. Like every block's, it's
     * a database table: renaming it is a schema change.
     */
    slug: `site${string}`;
    /** Also offered below amenities' and programs' details. */
    detail?: boolean;
    /**
     * Live data it needs. Without it, the admin doesn't offer the block,
     * as for MtnCMS's own; the schema always has it.
     */
    capability?: Capability;
}

/** What `defineSiteBlock()` keeps on the Payload block. */
interface SiteBlockMarker {
    site: true;
    detail: boolean;
    capability?: Capability;
}

/** A site block, ready for the `blocks` option. */
export type SiteBlock = Block & { custom: { mtncms: SiteBlockMarker } };

const SITE_SLUG = /^site[A-Z][A-Za-z0-9]*$/;

/**
 * A block of the site's own, for `mtnCMS({ blocks })`. It's added to every
 * page's layout (and with `detail`, amenities' and programs'), gets the same
 * background choice as MtnCMS's blocks, and renders with the component
 * the render context's `blocks` gives for its slug.
 */
export function defineSiteBlock({
    detail = false,
    capability,
    ...block
}: SiteBlockConfig): SiteBlock {
    if (!SITE_SLUG.test(block.slug)) {
        throw new Error(
            `MtnCMS: "${block.slug}" isn't a site block slug. Start it with "site" and a capital letter, e.g. siteLiftTicketDeal.`
        );
    }
    return {
        ...block,
        custom: {
            ...block.custom,
            mtncms: { site: true, detail, capability },
        },
    };
}

function marker(block: Block): SiteBlockMarker | undefined {
    const value = (block.custom as { mtncms?: SiteBlockMarker } | undefined)
        ?.mtncms;
    return value?.site ? value : undefined;
}

export function isSiteBlock(block: Block): block is SiteBlock {
    return marker(block) !== undefined;
}

/** Whether a site block is offered below amenities' and programs' details. */
export function isDetailBlock(block: Block): boolean {
    return marker(block)?.detail === true;
}

/** The slugs of the site blocks whose data the source doesn't have. */
export function unavailableSiteBlocks(
    blocks: readonly Block[],
    source: Pick<DataSource, "capabilities">
): string[] {
    return blocks.flatMap((block) => {
        const capability = marker(block)?.capability;
        return capability && !hasCapability(source, capability)
            ? [block.slug]
            : [];
    });
}

/**
 * Checks the `blocks` option: every block made by `defineSiteBlock()`,
 * each slug once. Their "site" prefix keeps them apart from MtnCMS's.
 */
export function checkSiteBlocks(blocks: readonly Block[]): SiteBlock[] {
    const seen = new Set<string>();
    for (const block of blocks) {
        if (!isSiteBlock(block)) {
            throw new Error(
                `MtnCMS: the "${block.slug}" block in \`blocks\` wasn't made with defineSiteBlock().`
            );
        }
        if (seen.has(block.slug)) {
            throw new Error(
                `MtnCMS: there are two "${block.slug}" blocks. Give each site block its own slug.`
            );
        }
        seen.add(block.slug);
    }
    return blocks as SiteBlock[];
}
