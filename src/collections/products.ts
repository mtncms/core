import type { CollectionConfig, CollectionSlug } from "payload";

import { ADMIN_GROUPS } from "../admin/groups.ts";
import { buttonLink } from "../fields/links.ts";
import { priceFields } from "../fields/prices.ts";
import { contentAccess, contentHooks } from "./shared.ts";

export const PRODUCT_CATEGORIES = [
    { label: "Lift tickets", value: "lift_ticket" },
    { label: "Season passes", value: "season_pass" },
    { label: "Packages", value: "package" },
    { label: "Rentals", value: "rental" },
    { label: "Gift cards", value: "gift_card" },
    { label: "Other", value: "other" },
];

/**
 * Lift tickets, passes, packages and rentals, shown in pricing tables. Buying stays
 * on the resort's own store: each product links out to it.
 */
export function createProducts(options: {
    imageCollection: string;
    linkTo: CollectionSlug[];
}): CollectionConfig {
    const { linkTo } = options;
    return {
        slug: "products",
        labels: { singular: "Product", plural: "Products" },
        admin: {
            group: ADMIN_GROUPS.content,
            useAsTitle: "title",
            defaultColumns: ["title", "category", "_status"],
        },
        orderable: true,
        access: contentAccess,
        versions: { drafts: true },
        hooks: contentHooks,
        fields: [
            { name: "title", type: "text", required: true, localized: true },
            {
                name: "category",
                type: "select",
                required: true,
                options: PRODUCT_CATEGORIES,
                admin: { position: "sidebar" },
            },
            {
                name: "badge",
                type: "text",
                localized: true,
                admin: {
                    position: "sidebar",
                    description:
                        "Highlights the product, e.g. Best value or Ends Oct 15.",
                },
            },
            {
                name: "summary",
                type: "textarea",
                localized: true,
            },
            {
                name: "image",
                type: "upload",
                relationTo: options.imageCollection as CollectionSlug,
            },
            ...priceFields(),
            {
                name: "features",
                type: "array",
                labels: { singular: "Feature", plural: "Features" },
                fields: [
                    {
                        name: "text",
                        type: "text",
                        required: true,
                        localized: true,
                    },
                ],
            },
            buttonLink(linkTo, {
                name: "link",
            }),
        ],
    };
}
