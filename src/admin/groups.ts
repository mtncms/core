import type { Block } from "payload";
import type { IconNode } from "lucide";

/** Headings in the admin's sidebar for MtnCMS's collections and globals, in this order. */
export const ADMIN_GROUPS = {
    content: "Content",
    files: "Files",
    site: "Site",
} as const;

/** Headings in the "Add block" drawer, in this order. */
export const BLOCK_GROUPS = {
    headers: "Headers",
    content: "Content",
    mountain: "Mountain",
    lists: "Lists",
    signUps: "Sign-ups",
} as const;

/**
 * Payload shows groups in the order their first member comes in, so this
 * puts the ones in `groups` in its order, after anything else (which
 * Payload lists first anyway). The order within a group is kept.
 */
export function sortByGroup<T extends { admin?: { group?: unknown } }>(
    items: T[],
    groups: Record<string, string>
): T[] {
    const order: unknown[] = Object.values(groups);
    const rank = (item: T) => order.indexOf(item.admin?.group);
    return [...items].sort((a, b) => rank(a) - rank(b));
}

/**
 * A block's place in the "Add block" drawer: its group, and its Lucide
 * icon in the brand blue on a 3:2 card. A fixed color, as an image can't
 * follow the admin's theme; this blue reads on both.
 */
export function blockAdmin(
    group: (typeof BLOCK_GROUPS)[keyof typeof BLOCK_GROUPS],
    icon: IconNode
): NonNullable<Block["admin"]> {
    const shapes = icon
        .map(
            ([tag, attrs]) =>
                `<${tag} ${Object.entries(attrs)
                    .filter(([, value]) => value !== undefined)
                    .map(([name, value]) => `${name}="${value}"`)
                    .join(" ")}/>`
        )
        .join("");
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-24 -12 72 48" fill="none" stroke="#3478f6" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">${shapes}</svg>`;
    return {
        group,
        images: { thumbnail: `data:image/svg+xml,${encodeURIComponent(svg)}` },
    };
}
