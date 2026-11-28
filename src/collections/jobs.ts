import type { CollectionConfig } from "payload";

import { ADMIN_GROUPS } from "../admin/groups.ts";
import { slugField } from "../fields/slug.ts";
import { contentAccess, contentHooks } from "./shared.ts";
import { previewAdmin } from "../preview.ts";

export const EMPLOYMENT_TYPES = [
    { label: "Full-time", value: "full_time" },
    { label: "Part-time", value: "part_time" },
    { label: "Seasonal", value: "seasonal" },
    { label: "Internship", value: "intern" },
    { label: "Volunteer", value: "volunteer" },
];

/** Open positions, listed on the careers page until they close. */
export function createJobs(): CollectionConfig {
    return {
        slug: "jobs",
        labels: { singular: "Job", plural: "Jobs" },
        admin: {
            group: ADMIN_GROUPS.content,
            useAsTitle: "title",
            defaultColumns: ["title", "department", "closesAt", "_status"],
            ...previewAdmin("jobs"),
        },
        defaultSort: "title",
        access: contentAccess,
        versions: { drafts: true },
        hooks: contentHooks,
        fields: [
            { name: "title", type: "text", required: true, localized: true },
            slugField("The job's address under /jobs."),
            {
                type: "row",
                fields: [
                    {
                        name: "department",
                        type: "text",
                        localized: true,
                        admin: {
                            description: "Lists group jobs by department.",
                        },
                    },
                    {
                        name: "employmentType",
                        type: "select",
                        options: EMPLOYMENT_TYPES,
                    },
                ],
            },
            {
                type: "row",
                fields: [
                    {
                        name: "location",
                        type: "text",
                        localized: true,
                        admin: {
                            description:
                                "Leave empty for the resort's address.",
                        },
                    },
                    {
                        name: "pay",
                        type: "text",
                        localized: true,
                        admin: {
                            description:
                                "For example $18–$22 per hour. Some states require a range.",
                        },
                    },
                ],
            },
            {
                name: "closesAt",
                type: "date",
                index: true,
                admin: {
                    position: "sidebar",
                    description:
                        "The last day to apply. Leave empty to keep it open.",
                },
            },
            {
                name: "summary",
                type: "textarea",
                localized: true,
                admin: { description: "Shown in job lists." },
            },
            {
                name: "content",
                type: "richText",
                required: true,
                localized: true,
            },
            {
                name: "applyUrl",
                type: "text",
                label: "Apply link",
                required: true,
                validate: (value: string | null | undefined) =>
                    isApplyUrl(value) ||
                    "Use a full https:// URL or a mailto: address.",
                admin: {
                    description:
                        "Your application form, or mailto:jobs@yourresort.com.",
                },
            },
        ],
    };
}

function isApplyUrl(value: string | null | undefined): boolean {
    try {
        const protocol = new URL(value ?? "").protocol;
        return protocol === "https:" || protocol === "mailto:";
    } catch {
        return false;
    }
}
