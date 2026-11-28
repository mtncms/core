import type { CollectionSlug } from "payload";

import { linkableCollections } from "../fields/links.ts";
import { asLocale } from "../localization.ts";
import type { RenderContext } from "./context.ts";
import { IN_LANGUAGE } from "./links.ts";
import { PAGE_CARDS } from "./populate.ts";

interface Reference {
    relationTo: string;
    value: unknown;
}

/**
 * Keeps the links in `data` (a page, the header, the footer) that go to a
 * document not published in the page's language, rather than leaving
 * them out: on a site translated a page at a time, a French visitor still
 * finds the trail map, shown in the French site in the site's own
 * language (`findBySlug()`). Payload leaves such a link's document
 * unpopulated, as access doesn't let the query see it in this language;
 * it's looked up in the site's own language, published, and marked with
 * it (`IN_LANGUAGE`), so its link says what language it's in. Rich
 * text's links and cards, and block links, are found the same way: each
 * is a document's `{ relationTo, value }`.
 *
 * `cards` loads what a card shows of each (`PAGE_CARDS`); without it, only
 * its slug.
 */
export async function linkUntranslated<T>(
    context: Pick<
        RenderContext,
        "payload" | "language" | "languages" | "query"
    >,
    data: T,
    { cards = false }: { cards?: boolean } = {}
): Promise<T> {
    const [own] = context.languages;
    if (!own || context.language === own || !data) return data;

    const linkable = new Set<string>(linkableCollections());
    const found = new Map<string, Reference[]>();
    const visit = (node: unknown): void => {
        if (Array.isArray(node)) {
            node.forEach(visit);
            return;
        }
        if (!node || typeof node !== "object") return;
        const reference = node as Partial<Reference>;
        if (
            typeof reference.relationTo === "string" &&
            linkable.has(reference.relationTo) &&
            (typeof reference.value === "string" ||
                typeof reference.value === "number")
        ) {
            const list = found.get(reference.relationTo) ?? [];
            list.push(reference as Reference);
            found.set(reference.relationTo, list);
            return;
        }
        Object.values(node).forEach(visit);
    };
    visit(data);
    if (!found.size) return data;

    await Promise.all(
        [...found].map(async ([collection, references]) => {
            const ids = [...new Set(references.map((r) => r.value))];
            const { docs } = await context.payload.find({
                collection: collection as CollectionSlug,
                where: { id: { in: ids } },
                // Without a user, access rules only allow published ones.
                overrideAccess: false,
                ...context.query,
                locale: asLocale(own),
                fallbackLocale: false,
                ...(cards
                    ? {
                          depth: 1,
                          populate: PAGE_CARDS as never,
                          ...(collection === "pages" && {
                              select: PAGE_CARDS.pages as never,
                          }),
                      }
                    : { depth: 0, select: { slug: true } as never }),
                limit: ids.length,
                pagination: false,
            });
            const byId = new Map(
                (docs as { id: unknown }[]).map((doc) => [String(doc.id), doc])
            );
            for (const reference of references) {
                const doc = byId.get(String(reference.value));
                if (doc) reference.value = { ...doc, [IN_LANGUAGE]: own };
            }
        })
    );
    return data;
}
