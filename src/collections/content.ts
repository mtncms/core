import type { CollectionConfig, CollectionSlug } from "payload";

import { ADMIN_GROUPS } from "../admin/groups.ts";
import { supportsAmenities } from "../data/entities.ts";
import { bookingField } from "../fields/booking.ts";
import { buttonLink, linkableCollections } from "../fields/links.ts";
import { resortEntity } from "../fields/resortEntity.ts";
import { slugField } from "../fields/slug.ts";
import type { ResolvedOptions } from "../options.ts";
import { EVENT_CATEGORIES } from "./events.ts";
import { createJobs } from "./jobs.ts";
import { createPrograms } from "./programs.ts";
import { createProducts } from "./products.ts";
import { detailLayoutField } from "./pages.ts";
import { contentAccess, contentHooks } from "./shared.ts";
import { previewAdmin } from "../preview.ts";

export function createContentCollections(
    options: ResolvedOptions
): CollectionConfig[] {
    const media = options.imageCollection as CollectionSlug;
    // The Amenities collection wraps the data source's amenities. Without them the admin
    // doesn't show amenities, but every site has the collection, so its
    // database doesn't depend on the source.
    const amenities = supportsAmenities(options.dataSource);
    const linkTo = linkableCollections();

    const News: CollectionConfig = {
        slug: "news",
        labels: { singular: "News article", plural: "News" },
        admin: {
            group: ADMIN_GROUPS.content,
            useAsTitle: "title",
            defaultColumns: ["title", "publishedAt", "_status"],
            ...previewAdmin("news"),
        },
        defaultSort: "-publishedAt",
        access: contentAccess,
        versions: { drafts: true },
        hooks: contentHooks,
        fields: [
            { name: "title", type: "text", required: true, localized: true },
            slugField("The news article's address under /news."),
            {
                name: "publishedAt",
                type: "date",
                required: true,
                defaultValue: () => new Date().toISOString(),
                admin: {
                    position: "sidebar",
                    date: { pickerAppearance: "dayAndTime" },
                },
            },
            { name: "author", type: "text", admin: { position: "sidebar" } },
            {
                name: "excerpt",
                type: "textarea",
                localized: true,
            },
            { name: "image", type: "upload", relationTo: media },
            {
                name: "content",
                type: "richText",
                required: true,
                localized: true,
            },
        ],
    };

    const Events: CollectionConfig = {
        slug: "events",
        labels: { singular: "Event", plural: "Events" },
        admin: {
            group: ADMIN_GROUPS.content,
            useAsTitle: "title",
            defaultColumns: ["title", "startsAt", "category", "_status"],
            ...previewAdmin("events"),
        },
        defaultSort: "startsAt",
        access: contentAccess,
        versions: { drafts: true },
        hooks: contentHooks,
        fields: [
            { name: "title", type: "text", required: true, localized: true },
            slugField("The event's address under /events."),
            {
                type: "row",
                fields: [
                    {
                        name: "startsAt",
                        type: "date",
                        required: true,
                        index: true,
                        admin: { date: { pickerAppearance: "dayAndTime" } },
                    },
                    {
                        name: "endsAt",
                        type: "date",
                        admin: { date: { pickerAppearance: "dayAndTime" } },
                        validate: (
                            value: Date | string | null | undefined,
                            {
                                siblingData,
                            }: { siblingData: { startsAt?: string } }
                        ) =>
                            !value ||
                            !siblingData.startsAt ||
                            new Date(value) >= new Date(siblingData.startsAt) ||
                            "The end must be after the start.",
                    },
                ],
            },
            {
                name: "allDay",
                type: "checkbox",
            },
            {
                name: "category",
                type: "select",
                options: EVENT_CATEGORIES,
                admin: { position: "sidebar" },
            },
            {
                name: "amenity",
                type: "relationship",
                relationTo: "amenities" as CollectionSlug,
                // Chosen in the Location field.
                admin: { hidden: true },
            },
            {
                name: "location",
                type: "text",
                localized: true,
                admin: {
                    ...(amenities && {
                        components: {
                            Field: {
                                path: "@mtncms/core/client#LocationField",
                                clientProps: { amenityField: "amenity" },
                            },
                        },
                    }),
                },
            },
            {
                name: "summary",
                type: "textarea",
                localized: true,
            },
            { name: "image", type: "upload", relationTo: media },
            { name: "content", type: "richText", localized: true },
            buttonLink(linkTo),
        ],
    };

    const Amenities: CollectionConfig = {
        slug: "amenities",
        labels: { singular: "Amenity", plural: "Amenities" },
        admin: {
            group: ADMIN_GROUPS.content,
            hidden: !amenities,
            useAsTitle: "title",
            defaultColumns: ["title", "slug", "_status"],
            ...previewAdmin("amenities"),
            components: {
                listMenuItems: [
                    {
                        path: "@mtncms/core/client#SyncAmenitiesMenuItem",
                        clientProps: { sourceName: options.dataSource.name },
                    },
                ],
            },
        },
        defaultSort: "title",
        access: contentAccess,
        versions: { drafts: true },
        hooks: contentHooks,
        fields: [
            {
                ...resortEntity({
                    name: "amenity",
                    entityType: "amenity",
                    required: true,
                }),
                unique: true,
            },
            { name: "title", type: "text", required: true, localized: true },
            slugField("The amenity's address under /amenities."),
            {
                name: "summary",
                type: "textarea",
                localized: true,
                admin: {
                    description: `Shown in directories. Leave empty to use the description from ${options.dataSource.name}.`,
                },
            },
            {
                name: "image",
                type: "upload",
                relationTo: media,
                admin: {
                    description: `Leave empty to use the photo from ${options.dataSource.name}.`,
                },
            },
            { name: "content", type: "richText", localized: true },
            buttonLink(linkTo),
            bookingField({
                label: "Hotel booking",
                description:
                    "For a place to stay: a booking form on its page. Leave the booking page empty for no form.",
            }),
            {
                name: "showHours",
                type: "checkbox",
                defaultValue: true,
                admin: {
                    position: "sidebar",
                },
            },
            detailLayoutField(options),
        ],
    };

    const Programs = createPrograms({
        imageCollection: options.imageCollection,
        amenities,
        linkTo,
        layout: detailLayoutField(options),
    });

    return [
        News,
        Events,
        Amenities,
        Programs,
        createProducts({
            imageCollection: options.imageCollection,
            linkTo,
        }),
        createJobs(),
    ];
}
