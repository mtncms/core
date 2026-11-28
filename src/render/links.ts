import { DOCUMENTS_COLLECTION } from "../collections/documents.ts";
import {
    CONTENT_PATHS,
    contentPath,
    pagePath,
    type ContentCollection,
} from "../revalidate.ts";

/**
 * On a document, the language it's shown in when it isn't published in
 * the page's: the site's own. A page not translated yet is shown in the
 * other language's site, in the site's own language (`findBySlug()`), and
 * links to it say so (`linkUntranslated()`).
 */
export const IN_LANGUAGE = "mtncmsInLanguage";

/** Paths on the site, anchors, and http(s), mailto: and tel: URLs. */
export function isLinkUrl(value: string): boolean {
    if (/^\/(?![/\\])/.test(value) || value.startsWith("#")) return true;
    try {
        return ["https:", "http:", "mailto:", "tel:"].includes(
            new URL(value).protocol
        );
    } catch {
        return false;
    }
}

/**
 * A `link()` field's value: a document on the site or a typed URL. Links
 * saved before references existed have only a `url`.
 */
export interface LinkData {
    type?: string | null;
    reference?: { relationTo: string; value: unknown } | null;
    url?: string | null;
}

export interface LabeledLink extends LinkData {
    label?: string | null;
}

/** A header or footer item: a link, or a menu of `children`. */
export interface NavItem extends LabeledLink {
    label: string;
    showIn?: string | null;
    children?: NavItem[] | null;
}

/**
 * Where a link goes, or nothing when it has nowhere to go: no URL, or a
 * document visitors can't see (unpublished or deleted), which the query
 * that loaded the link leaves unpopulated.
 */
export function linkHref(
    link: LinkData | null | undefined,
    /** Puts a path on the site in the page's language. */
    context?: { href(path: string): string }
): string | undefined {
    if (!link) return undefined;
    if (link.type === "reference") {
        return documentHref(
            link.reference?.relationTo,
            link.reference?.value,
            context
        );
    }
    if (link.type === "menu") return undefined;
    // Checked again here: the field only checks what's saved through it.
    const url = link.url && isLinkUrl(link.url) ? link.url : undefined;
    return url && context ? context.href(url) : url;
}

/**
 * The site path of a populated document in one of the linkable collections,
 * or a file's address for a document upload. A file has one address in
 * every language.
 */
export function documentHref(
    relationTo: string | null | undefined,
    value: unknown,
    /** Puts a path on the site in the page's language. */
    context?: { href(path: string): string }
): string | undefined {
    if (relationTo === DOCUMENTS_COLLECTION) {
        const url =
            value && typeof value === "object" && "url" in value
                ? value.url
                : undefined;
        return typeof url === "string" && url ? url : undefined;
    }
    const slug =
        value && typeof value === "object" && "slug" in value
            ? value.slug
            : undefined;
    if (typeof slug !== "string" || !slug) return undefined;
    let path: string | undefined;
    if (relationTo === "pages") path = pagePath(slug);
    else if (relationTo && relationTo in CONTENT_PATHS) {
        path = contentPath(relationTo as ContentCollection, slug);
    }
    return path && context ? context.href(path) : path;
}

/**
 * The language a link's document is shown in, when it's not the page's:
 * one `linkUntranslated()` pointed at the site's own language.
 */
export function linkLanguage(
    link: LinkData | null | undefined
): string | undefined {
    if (link?.type !== "reference") return undefined;
    return documentLanguage(link.reference?.value);
}

/** The language `linkUntranslated()` marked a document with, if any. */
export function documentLanguage(value: unknown): string | undefined {
    const language =
        value && typeof value === "object"
            ? (value as Record<string, unknown>)[IN_LANGUAGE]
            : undefined;
    return typeof language === "string" ? language : undefined;
}
