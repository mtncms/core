import type { CollectionConfig, CollectionSlug, Field } from "payload";

import { ADMIN_GROUPS } from "../admin/groups.ts";
import { buttonLink } from "../fields/links.ts";
import { priceFields } from "../fields/prices.ts";
import { slugField } from "../fields/slug.ts";
import { contentAccess, contentHooks } from "./shared.ts";
import { previewAdmin } from "../preview.ts";
import { SEASON_OPTIONS } from "../seasons.ts";

export const PROGRAM_CATEGORIES = [
    { label: "Lessons", value: "lesson" },
    { label: "Camps and clinics", value: "camp" },
    { label: "Tours and guiding", value: "guided" },
    { label: "Childcare", value: "childcare" },
    { label: "Other", value: "other" },
];

/**
 * Who a program is for, from its ages. A program overlapping an audience's
 * ages is in it; one without ages is in every audience.
 */
export const PROGRAM_AUDIENCES = [
    { label: "Kids", value: "kids", ages: [0, 12] },
    { label: "Teens", value: "teens", ages: [13, 17] },
    { label: "Adults", value: "adults", ages: [18, null] },
] as const;

/** What a program is for. Leave empty when it doesn't matter. */
export const PROGRAM_SPORTS = [
    { label: "Ski", value: "ski" },
    { label: "Snowboard", value: "snowboard" },
    { label: "Cross-country", value: "nordic" },
    { label: "Mountain bike", value: "bike" },
];

export const PROGRAM_LEVELS = [
    { label: "First time", value: "first_time" },
    { label: "Beginner", value: "beginner" },
    { label: "Intermediate", value: "intermediate" },
    { label: "Advanced", value: "advanced" },
    { label: "Expert", value: "expert" },
];

/** Lessons, camps, kids' programs and tours: things guests attend. */
export function createPrograms(options: {
    imageCollection: string;
    amenities: boolean;
    linkTo: CollectionSlug[];
    /** Blocks below the details. */
    layout: Field;
}): CollectionConfig {
    // Every site has it, so its database doesn't depend on the source.
    const amenityField: Field = {
        name: "amenity",
        type: "relationship",
        relationTo: "amenities" as CollectionSlug,
        // Chosen in the Location field, with amenities.
        admin: { hidden: true },
    };

    return {
        slug: "programs",
        labels: { singular: "Program", plural: "Programs" },
        admin: {
            group: ADMIN_GROUPS.content,
            useAsTitle: "title",
            defaultColumns: ["title", "category", "_status"],
            ...previewAdmin("programs"),
        },
        orderable: true,
        access: contentAccess,
        versions: { drafts: true },
        hooks: contentHooks,
        fields: [
            { name: "title", type: "text", required: true, localized: true },
            slugField("The program's address under /programs."),
            {
                name: "category",
                type: "select",
                required: true,
                options: PROGRAM_CATEGORIES,
                admin: { position: "sidebar" },
            },
            {
                name: "season",
                type: "select",
                options: SEASON_OPTIONS.map((season) => ({ ...season })),
                admin: {
                    position: "sidebar",
                    description:
                        "Leave empty if it runs all year. Programs lists can show one season's.",
                },
            },
            {
                type: "row",
                fields: [
                    {
                        name: "ageMin",
                        type: "number",
                        label: "Minimum age",
                        min: 0,
                    },
                    {
                        name: "ageMax",
                        type: "number",
                        label: "Maximum age",
                        min: 0,
                        validate: (
                            value: number | null | undefined,
                            {
                                siblingData,
                            }: { siblingData: { ageMin?: number | null } }
                        ) =>
                            value == null ||
                            siblingData.ageMin == null ||
                            value >= siblingData.ageMin ||
                            "The maximum age must be at least the minimum.",
                    },
                ],
            },
            {
                name: "levels",
                type: "select",
                hasMany: true,
                options: PROGRAM_LEVELS,
                admin: {
                    description: "Leave empty to show no levels.",
                },
            },
            {
                name: "sports",
                type: "select",
                hasMany: true,
                options: PROGRAM_SPORTS,
                admin: {
                    description: "Leave empty if it isn't for one sport.",
                },
            },
            {
                name: "duration",
                type: "text",
                localized: true,
                admin: {
                    description: "How long it lasts, e.g. 2 hours or 3 days.",
                },
            },
            {
                name: "schedule",
                type: "text",
                localized: true,
                admin: {
                    description:
                        "When it runs, e.g. Saturdays, Jan 10 – Feb 14, 9am–3pm.",
                },
            },
            amenityField,
            {
                name: "location",
                type: "text",
                localized: true,
                admin: {
                    ...(options.amenities && {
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
                admin: { description: "Shown in program lists." },
            },
            {
                name: "image",
                type: "upload",
                relationTo: options.imageCollection as CollectionSlug,
            },
            ...priceFields(),
            { name: "content", type: "richText", localized: true },
            buttonLink(options.linkTo, {
                name: "bookLink",
                description: "The label defaults to Book now.",
            }),
            options.layout,
        ],
    };
}
