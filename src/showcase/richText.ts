/**
 * Rich text for the showcase, in Lexical's JSON: paragraphs with bold,
 * italic and links, headings, lists, a quote and a row of buttons, so
 * every node the editor makes is on a page.
 */

type Id = string | number;

/** Part of a paragraph: text, or a link around text. */
export type Inline =
    | string
    | { bold: string }
    | { italic: string }
    | { link: string; url: string }
    | { link: string; page: Id };

export type RichTextPart =
    | string
    | Inline[]
    | { h2: string }
    | { h3: string }
    | { ul: string[] }
    | { ol: string[] }
    | { quote: string }
    | { buttons: Record<string, unknown>[] };

const node = { format: "", indent: 0, version: 1, direction: "ltr" };

function text(value: string, format = 0) {
    return {
        type: "text",
        text: value,
        format,
        detail: 0,
        mode: "normal",
        style: "",
        version: 1,
    };
}

function inline(part: Inline) {
    if (typeof part === "string") return text(part);
    if ("bold" in part) return text(part.bold, 1);
    if ("italic" in part) return text(part.italic, 2);
    return {
        ...node,
        type: "link",
        version: 3,
        fields:
            "url" in part
                ? { linkType: "custom", url: part.url, newTab: true }
                : {
                      linkType: "internal",
                      doc: { relationTo: "pages", value: part.page },
                      newTab: false,
                  },
        children: [text(part.link)],
    };
}

let blockIds = 0;

function block(part: RichTextPart) {
    if (typeof part === "string" || Array.isArray(part)) {
        return {
            ...node,
            type: "paragraph",
            textFormat: 0,
            textStyle: "",
            children: (typeof part === "string" ? [part] : part).map(inline),
        };
    }
    if ("h2" in part || "h3" in part) {
        const tag = "h2" in part ? "h2" : "h3";
        return {
            ...node,
            type: "heading",
            tag,
            children: [text("h2" in part ? part.h2 : part.h3)],
        };
    }
    if ("quote" in part) {
        return { ...node, type: "quote", children: [text(part.quote)] };
    }
    if ("buttons" in part) {
        blockIds += 1;
        return {
            type: "block",
            version: 2,
            format: "",
            fields: {
                // Lexical's blocks carry an ID of their own.
                id: blockIds.toString(16).padStart(24, "0"),
                blockName: "",
                blockType: "buttons",
                links: part.buttons,
            },
        };
    }
    const ordered = "ol" in part;
    const items = ordered ? part.ol : part.ul;
    return {
        ...node,
        type: "list",
        listType: ordered ? "number" : "bullet",
        tag: ordered ? "ol" : "ul",
        start: 1,
        children: items.map((item, index) => ({
            ...node,
            type: "listitem",
            value: index + 1,
            children: [text(item)],
        })),
    };
}

export function richText(...parts: RichTextPart[]) {
    return { root: { ...node, type: "root", children: parts.map(block) } };
}

export const LOREM =
    "Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat.";
