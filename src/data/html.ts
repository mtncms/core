import sanitize from "sanitize-html";

/**
 * Ids a source may put on the page: GFM footnotes (`user-content-fn-1`,
 * `user-content-fnref-1`). The prefix keeps them from clashing with, or
 * clobbering, the site's own ids.
 */
const FOOTNOTE_ID_PREFIX = "user-content-";

/** `rel` with `noopener noreferrer` added, keeping what the source set. */
function withNoopener(rel: string | undefined): string {
    const tokens = new Set((rel ?? "").split(/\s+/).filter(Boolean));
    tokens.add("noopener");
    tokens.add("noreferrer");
    return [...tokens].join(" ");
}

/** Drops an `id` outside the footnote prefix. */
function footnoteIdOnly(attribs: sanitize.Attributes): sanitize.Attributes {
    const { id, ...rest } = attribs;
    return id?.startsWith(FOOTNOTE_ID_PREFIX) ? { ...rest, id } : rest;
}

/**
 * A data source's formatted text, made safe to put on the page as is
 * (`NewsPost`): formatting, lists, tables, links, images and footnotes stay;
 * scripts, styles, event handlers, frames, forms and `javascript:` links go.
 * Text from another system is never trusted with the site's pages.
 */
export function safeHtml(html: string): string {
    return sanitize(html, {
        allowedTags: [...sanitize.defaults.allowedTags, "img", "del"],
        allowedAttributes: {
            a: ["href", "title", "target", "rel", "id"],
            img: ["src", "alt", "title", "width", "height"],
            ol: ["start"],
            li: ["id"],
            td: ["colspan", "rowspan", "align"],
            th: ["colspan", "rowspan", "scope", "align"],
            code: ["class"],
        },
        allowedClasses: { code: ["language-*"] },
        allowedSchemes: ["https", "http", "mailto", "tel"],
        allowedSchemesByTag: { img: ["https"] },
        allowProtocolRelative: false,
        transformTags: {
            a: (tagName, attribs) => {
                const link = footnoteIdOnly(attribs);
                // A jump within the text (a footnote) stays on the page.
                if (link.href?.startsWith("#")) {
                    const { target: _target, ...inPage } = link;
                    return { tagName, attribs: inPage };
                }
                // A link that opens a new tab can't reach back to the page.
                return {
                    tagName,
                    attribs:
                        link.target === "_blank"
                            ? { ...link, rel: withNoopener(link.rel) }
                            : link,
                };
            },
            li: (tagName, attribs) => ({
                tagName,
                attribs: footnoteIdOnly(attribs),
            }),
        },
    });
}
