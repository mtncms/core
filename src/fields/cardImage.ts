import type { CollectionSlug, RowField } from "payload";

/** The card blocks' photo heights; short is a page header's. */
export const CARD_IMAGE_HEIGHTS = [
    { label: "Short", value: "short" },
    { label: "Tall", value: "tall" },
];

/**
 * A card block's optional photo (a sign-up, a booking form) and its
 * height, wide with the card over its bottom edge. See `ImageCard`.
 */
export function cardImage(imageCollection: string): RowField {
    return {
        type: "row",
        fields: [
            {
                name: "image",
                type: "upload",
                relationTo: imageCollection as CollectionSlug,
                admin: {
                    width: "60%",
                },
            },
            {
                name: "imageHeight",
                type: "select",
                label: "Photo height",
                defaultValue: "short",
                options: CARD_IMAGE_HEIGHTS,
                admin: {
                    width: "40%",
                    condition: (_, siblingData) => Boolean(siblingData?.image),
                },
            },
        ],
    };
}
