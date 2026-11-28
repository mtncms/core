import { BlocksFeature, lexicalEditor } from "@payloadcms/richtext-lexical";
import type { Block, BlockSlug, CollectionSlug } from "payload";

import { links } from "./links.ts";

/** The rich text block of buttons, rendered by `Prose`. */
export const BUTTONS_BLOCK = "buttons";

/**
 * Blocks editors can put in rich text, beside its links. They're in the
 * config's `blocks`, so the admin's translations reach them, and the editor
 * refers to them by slug. Rich text is saved as JSON, so they have no
 * tables of their own.
 */
export function createRichTextBlocks(linkTo: CollectionSlug[]): Block[] {
    return [
        {
            slug: BUTTONS_BLOCK,
            interfaceName: "ButtonsBlock",
            labels: { singular: "Buttons", plural: "Buttons" },
            fields: [
                {
                    ...links(linkTo),
                    minRows: 1,
                    admin: {
                        description: "The second is the quieter one.",
                    },
                },
            ],
        },
    ];
}

/** The rich text editor: Payload's, with the blocks above. */
export function richTextEditor(): ReturnType<typeof lexicalEditor> {
    return lexicalEditor({
        features: ({ defaultFeatures }) => [
            ...defaultFeatures,
            BlocksFeature({ blocks: [BUTTONS_BLOCK as BlockSlug] }),
        ],
    });
}
