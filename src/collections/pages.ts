import type {
    Block,
    BlockSlug,
    BlocksField,
    CollectionConfig,
    CollectionSlug,
    PayloadRequest,
    SelectField,
    TextField,
    Validate,
} from "payload";

import { ADMIN_GROUPS, BLOCK_GROUPS, sortByGroup } from "../admin/groups.ts";
import { createEditorialBlocks } from "../blocks/editorial.ts";
import { createFeedBlocks } from "../blocks/feeds.ts";
import {
    createLiveBlocks,
    layoutFilter,
    unavailableBlocks,
} from "../blocks/live.ts";
import { isDetailBlock } from "../blocks/site.ts";
import type { DataSource } from "../data/types.ts";
import { linkableCollections } from "../fields/links.ts";
import { asLocale, inLocale, ownLanguage } from "../localization.ts";
import { slugField } from "../fields/slug.ts";
import { cardToneField, colorsField, toneField } from "../fields/tone.ts";
import { resortData, type ResolvedOptions } from "../options.ts";
import {
    rememberVisible,
    revalidateDeletedPage,
    revalidatePage,
} from "../revalidate.ts";
import { previewAdmin } from "../preview.ts";
import { contentAccess } from "./shared.ts";

/** Whether the resort offers powder alerts, kept in the request's context. */
const POWDER_ALERTS_OFFERED = "mtncmsPowderAlertsOffered";

/**
 * Blocks whose background differs from the rest. The hero is always on the
 * site header's colors ("Nav color"), so it has no choice. Logos are on the
 * brand color by default. A page header is on the nav color by default and
 * offers it in place of the brand color. One with a photo is always on the
 * nav color, so the choice is hidden.
 */
const TONE_FIELDS: Record<string, Partial<SelectField> | null> = {
    hero: null,
    pageHeader: {
        defaultValue: "header",
        options: toneField.options.filter(
            (option) => typeof option !== "object" || option.value !== "primary"
        ),
        hooks: {
            beforeChange: [
                ({ value, siblingData }) =>
                    siblingData?.image ? "header" : value,
            ],
        },
        admin: { condition: (_, siblingData) => !siblingData?.image },
    },
    // Usually just above the footer: a band of color that sets it apart.
    logos: { defaultValue: "primary" },
};

/**
 * Beside a block's background, the color of its card, or of its tiles,
 * lines or cards.
 */
const COLOR_FIELDS: Record<string, SelectField> = {
    newsletterSignup: cardToneField,
    hotelBooking: cardToneField,
    mtnPowderAlerts: cardToneField,
    quickLinks: colorsField(),
    stats: colorsField(),
    quote: colorsField(),
};

/**
 * Every block but the hero can be given a background, and some a color of
 * their own.
 */
export function withSectionFields(block: Block): Block {
    const tone = TONE_FIELDS[block.slug];
    if (tone === null) return block;
    const color = COLOR_FIELDS[block.slug];
    return {
        ...block,
        fields: [
            ...block.fields,
            {
                type: "row",
                fields: [
                    {
                        ...toneField,
                        ...tone,
                        admin: {
                            ...toneField.admin,
                            ...tone?.admin,
                            width: "50%",
                        },
                    } as SelectField,
                    ...(color
                        ? [
                              {
                                  ...color,
                                  admin: { ...color.admin, width: "50%" },
                              },
                          ]
                        : []),
                ],
            },
        ],
    };
}

/**
 * The home page is "home" in every language. Translated, it would have a
 * second address (/fr/accueil as well as /fr), so a translated title
 * doesn't become its slug, and no other page takes "home" in another
 * language.
 */
export function pageSlugField(): TextField {
    const field = slugField("The page's address.");
    const validate = field.validate as Validate<string>;
    return {
        ...field,
        hooks: {
            ...field.hooks,
            beforeValidate: [
                ...(field.hooks?.beforeValidate ?? []),
                async ({ value, originalDoc, req }) =>
                    (await ownSlug(req, originalDoc?.id)) === "home"
                        ? "home"
                        : value,
            ],
        },
        validate: async (value, options) => {
            const valid = await validate(value, options);
            if (valid !== true || value !== "home") return valid;
            const { req, id } = options;
            if (!(await isTranslation(req))) return true;
            return (
                (await ownSlug(req, id)) === "home" ||
                '"home" is the home page\'s address. Give this page another one.'
            );
        },
    } as TextField;
}

/**
 * Whether the editor is working in a language other than the resort's own,
 * which on a deployment serving several resorts isn't the config's default.
 */
async function isTranslation(req: PayloadRequest): Promise<boolean> {
    if (
        !req.payload.config.localization ||
        !req.locale ||
        req.locale === "all"
    ) {
        return false;
    }
    return req.locale !== (await ownLanguage(req));
}

/**
 * A page's slug in the site's own language, while an editor works in
 * another one; undefined otherwise, or for a page not saved yet.
 */
async function ownSlug(
    req: PayloadRequest,
    id: number | string | undefined
): Promise<string | undefined> {
    if (id == null || !(await isTranslation(req))) return undefined;
    const own = asLocale(await ownLanguage(req));
    const page = (await inLocale(req, () =>
        req.payload.findByID({
            collection: "pages" as CollectionSlug,
            id,
            locale: own,
            fallbackLocale: false,
            draft: true,
            depth: 0,
            disableErrors: true,
            req,
            overrideAccess: true,
        })
    )) as { slug?: string | null } | null;
    return page?.slug ?? undefined;
}

/** Every block a page can have: MtnCMS's, then the site's own. */
export function createPageBlocks(options: ResolvedOptions): Block[] {
    return [
        ...sortByGroup(
            [
                ...createEditorialBlocks(
                    options.imageCollection,
                    linkableCollections(),
                    options.dataSource
                ),
                ...createFeedBlocks(),
                ...createLiveBlocks(
                    options.dataSource,
                    linkableCollections(),
                    options.imageCollection
                ),
            ].map(withSectionFields),
            BLOCK_GROUPS
        ),
        ...options.blocks.map(withSectionFields),
    ];
}

/**
 * A blocks field's blocks by slug. Every page block is in the config's
 * `blocks` (the plugin adds them), so the admin sends each one's config
 * once, however many fields offer it. The tables stay per collection.
 */
export function blockReferences(blocks: readonly Block[]): BlockSlug[] {
    return blocks.map((block) => block.slug as BlockSlug);
}

/**
 * The blocks an amenity's or program's page can have below its details. Not
 * a header, as it has its own, nor what belongs above a page's footer
 * (logos, the newsletter) or what it already shows (hours, a booking form,
 * its text). Each block is a set of tables per collection, and again for
 * its versions, so the list is kept to what such a page most needs.
 */
export const DETAIL_BLOCKS = [
    "cards",
    "quote",
    "gallery",
    "video",
    "faq",
    "programsList",
];

export function detailLayoutField(options: ResolvedOptions): BlocksField {
    const blocks = createPageBlocks(options).filter(
        (block) => DETAIL_BLOCKS.includes(block.slug) || isDetailBlock(block)
    );
    return {
        name: "layout",
        type: "blocks",
        label: "More content",
        blocks: blockReferences(blocks),
        // Only the site's own blocks can need live data here.
        filterOptions: layoutFilter(
            blocks,
            options.dataSource,
            async () => true
        ),
    };
}

export function createPages(options: ResolvedOptions): CollectionConfig {
    const blocks = createPageBlocks(options);

    return {
        slug: "pages",
        admin: {
            group: ADMIN_GROUPS.content,
            useAsTitle: "title",
            defaultColumns: [
                "title",
                "slug",
                "_status",
                "updatedAt",
                "updatedBy",
            ],
            ...previewAdmin("pages"),
        },
        access: contentAccess,
        versions: { drafts: true },
        hooks: {
            beforeChange: [rememberVisible],
            afterChange: [revalidatePage],
            afterDelete: [revalidateDeletedPage],
        },
        fields: [
            { name: "title", type: "text", required: true, localized: true },
            pageSlugField(),
            {
                name: "layout",
                type: "blocks",
                // New pages open with the page's title.
                defaultValue: [{ blockType: "pageHeader", tone: "header" }],
                blocks: blockReferences(blocks),
                filterOptions: layoutFilter(
                    blocks,
                    options.dataSource,
                    // Once per request, or per seed, which shares its
                    // context across every page it saves.
                    (req) =>
                        ((req.context[POWDER_ALERTS_OFFERED] as
                            Promise<boolean> | undefined) ??= resortData(
                            req
                        ).then(
                            async ({ data }) =>
                                (await data.getPowderAlerts()).offered
                        ))
                ),
                admin: {
                    description: unavailableNote(blocks, options.dataSource),
                },
            },
        ],
    };
}

/**
 * Tells editors why blocks they may expect aren't offered: the site isn't
 * connected to a source, or its source doesn't have their data.
 */
export function unavailableNote(
    blocks: Block[],
    source: Pick<DataSource, "name" | "capabilities" | "connected">
): string | undefined {
    const labels = unavailableBlocks(source, blocks).flatMap((slug) => {
        const label = blocks.find((block) => block.slug === slug)?.labels
            ?.singular;
        return typeof label === "string" ? [label] : [];
    });
    if (!labels.length) return undefined;
    const list = new Intl.ListFormat("en-GB").format(labels); // No serial comma.
    return source.connected === false
        ? `${list} need live resort data from ${source.name}. This site isn't connected to ${source.name}, so they aren't offered.`
        : `${list} need data ${source.name} doesn't provide, so they aren't offered.`;
}
