import {
    RichText,
    type JSXConvertersFunction,
} from "@payloadcms/richtext-lexical/react";
import type {
    SerializedEditorState,
    SerializedLexicalNode,
} from "@payloadcms/richtext-lexical/lexical";
import type { SerializedBlockNode } from "@payloadcms/richtext-lexical";
import type { CollectionSlug } from "payload";

import { BUTTONS_BLOCK } from "../fields/richText.ts";
import { getOptions } from "../options.ts";
import { mediaDoc, type MediaDoc, type RenderContext } from "./context.ts";
import type { IconName } from "./icons.tsx";
import {
    documentHref,
    documentLanguage,
    isLinkUrl,
    type LabeledLink,
} from "./links.ts";
import { CardPlaceholder, MediaImage } from "./MediaImage.tsx";
import { isExternalUrl, LinkButtons } from "./SiteLink.tsx";

type ProseContext = Pick<RenderContext, "href" | "payload" | "query">;

/**
 * Internal links go to the linked document's page; links to other sites
 * open in a new tab. One to a document visitors can't see (unpublished or
 * deleted) is shown as plain text.
 * A relationship (the editor's "Relationship" command) is a card linking
 * to the document; one visitors can't see is left out. Relationships side
 * by side are cards in columns (see `groupRelationships`). An image from
 * the media collection has `srcset`, like the blocks' (see `ProseImage`).
 * A buttons block is a row of buttons, like a card's.
 */
const converters =
    (context: ProseContext): JSXConvertersFunction =>
    ({ defaultConverters }) => ({
        ...defaultConverters,
        link: ({ node, nodesToJSX }) => {
            const children = nodesToJSX({ nodes: node.children });
            const { fields } = node;
            const href =
                fields.linkType === "internal"
                    ? documentHref(fields.doc?.relationTo, fields.doc?.value, {
                          href: context.href,
                      })
                    : fields.url && isLinkUrl(fields.url)
                      ? fields.url
                      : undefined;
            if (!href) return <>{children}</>;
            const newTab = fields.newTab || isExternalUrl(href);
            return (
                <a
                    href={href}
                    hrefLang={
                        fields.linkType === "internal"
                            ? documentLanguage(fields.doc?.value)
                            : undefined
                    }
                    target={newTab ? "_blank" : undefined}
                    rel={newTab ? "noopener noreferrer" : undefined}
                >
                    {children}
                </a>
            );
        },
        blocks: {
            [BUTTONS_BLOCK]: ({ node }) => (
                <LinkButtons
                    links={(node as ButtonsNode).fields.links}
                    context={context}
                />
            ),
        },
        upload: (args) =>
            args.node.relationTo ===
            getOptions(context.payload.config).imageCollection ? (
                <ProseImage value={args.node.value} context={context} />
            ) : typeof defaultConverters.upload === "function" ? (
                defaultConverters.upload(args)
            ) : null,
        relationship: ({ node }) => (
            <RelationshipCard
                relationTo={node.relationTo}
                value={node.value}
                context={context}
                inline
            />
        ),
        [RELATIONSHIP_GROUP]: ({ node }) => (
            <div className="mtn-cards mtn-prose__cards">
                {(node as RelationshipGroupNode).children.map((item, i) => (
                    <RelationshipCard
                        key={i}
                        relationTo={item.relationTo}
                        value={item.value}
                        context={context}
                    />
                ))}
            </div>
        ),
    });

const RELATIONSHIP_GROUP = "mtnRelationshipGroup";

type ButtonsNode = SerializedBlockNode<{
    blockType: typeof BUTTONS_BLOCK;
    links?: LabeledLink[] | null;
}>;

interface RelationshipNode extends SerializedLexicalNode {
    type: "relationship";
    relationTo: string;
    value: unknown;
}

interface RelationshipGroupNode extends SerializedLexicalNode {
    type: typeof RELATIONSHIP_GROUP;
    children: RelationshipNode[];
}

const isRelationship = (
    node: SerializedLexicalNode
): node is RelationshipNode => node.type === "relationship";

/** Visitors can see it: the query that loaded the text populated it. */
const isVisible = (node: RelationshipNode) =>
    Boolean(node.value) && typeof node.value === "object";

/** A paragraph with nothing in it, as editors leave between blocks. */
const isEmptyParagraph = (node: SerializedLexicalNode) =>
    node.type === "paragraph" &&
    !(node as { children?: unknown[] }).children?.length;

/**
 * Puts relationships side by side (with only empty paragraphs between
 * them) into one group, shown as cards in columns. Ones visitors can't see
 * are left out first, so a hidden one doesn't split a row or leave a gap.
 */
export function groupRelationships(
    data: SerializedEditorState
): SerializedEditorState {
    const nodes = data.root.children.filter(
        (node) => !isRelationship(node) || isVisible(node)
    );
    const children: SerializedLexicalNode[] = [];
    for (let i = 0; i < nodes.length; i++) {
        const node = nodes[i];
        if (!isRelationship(node)) {
            children.push(node);
            continue;
        }
        const run: RelationshipNode[] = [node];
        let end = i;
        for (let j = i + 1; j < nodes.length; j++) {
            const next = nodes[j];
            if (isRelationship(next)) {
                run.push(next);
                end = j;
            } else if (!isEmptyParagraph(next)) break;
        }
        if (run.length > 1) {
            children.push({
                type: RELATIONSHIP_GROUP,
                version: 1,
                children: run,
            } as RelationshipGroupNode);
            i = end;
        } else {
            children.push(node);
        }
    }
    return { ...data, root: { ...data.root, children } };
}

/** The fields a card reads, from any collection with a page. */
interface CardDoc {
    title?: string | null;
    excerpt?: string | null;
    summary?: string | null;
    image?: MediaDoc | string | number | null;
    meta?: {
        description?: string | null;
        image?: MediaDoc | string | number | null;
    } | null;
    /** A page's blocks, whose header may have a photo. */
    layout?: { blockType?: string; image?: CardDoc["image"] }[] | null;
}

/** The photo in a page's header (or hero), when it has one. */
function headerImage(doc: CardDoc): CardDoc["image"] {
    return doc.layout?.find(
        (block) =>
            (block.blockType === "pageHeader" || block.blockType === "hero") &&
            block.image
    )?.image;
}

const PLACEHOLDERS: Record<string, IconName> = {
    news: "newspaper",
    events: "calendar",
};

/**
 * A card for a document in rich text: its header photo (or sharing image,
 * or own image), title and sharing description (or excerpt or summary),
 * like the cards in a news feed. Rich text loads the document but not its
 * image, so the image is looked up here.
 */
export async function RelationshipCard({
    relationTo,
    value,
    context,
    inline = false,
}: {
    relationTo: string;
    value: unknown;
    context: ProseContext;
    /** On its own: beside its image, rather than below it in a column. */
    inline?: boolean;
}) {
    const href = documentHref(relationTo, value, context);
    if (!href || !value || typeof value !== "object") return null;
    const doc = value as CardDoc;
    // Not translated yet, it's shown in the site's own language.
    const language = documentLanguage(value);
    const title = doc.title || href;
    const text = doc.meta?.description || doc.excerpt || doc.summary;
    const media = await loadMedia(
        context,
        headerImage(doc) || doc.meta?.image || doc.image
    );

    return (
        <article
            className={inline ? "mtn-card mtn-card--inline" : "mtn-card"}
            lang={language}
        >
            {media ? (
                <MediaImage media={media} layout="card" alt="" />
            ) : (
                <CardPlaceholder icon={PLACEHOLDERS[relationTo]} />
            )}
            <div className="mtn-card__body">
                <h3>
                    <a href={href} hrefLang={language}>
                        {title}
                    </a>
                </h3>
                {text ? <p className="mtn-card__summary">{text}</p> : null}
            </div>
        </article>
    );
}

/**
 * An image in rich text, at most the content's width. Text loaded at depth
 * 0 has only its ID, so it's looked up; one visitors can't see (deleted
 * since) is left out.
 */
export async function ProseImage({
    value,
    context,
}: {
    value: unknown;
    context: ProseContext;
}) {
    const media = await loadMedia(
        context,
        value as Parameters<typeof loadMedia>[1]
    );
    return media ? <MediaImage media={media} layout="detail" /> : null;
}

/** An upload, loaded by ID when only its ID is at hand. */
async function loadMedia(
    context: ProseContext,
    image: MediaDoc | string | number | null | undefined
): Promise<MediaDoc | undefined> {
    if (typeof image !== "string" && typeof image !== "number") {
        return mediaDoc(image);
    }
    const { payload } = context;
    try {
        return mediaDoc(
            (await payload.findByID({
                collection: getOptions(payload.config)
                    .imageCollection as CollectionSlug,
                id: image,
                depth: 0,
                overrideAccess: false,
                ...context.query,
            })) as MediaDoc
        );
    } catch {
        // Deleted since: the card shows its placeholder.
        return undefined;
    }
}

/** Rich text from the editor, with the site's link handling. */
export function Prose({
    data,
    context,
}: {
    data: SerializedEditorState;
    /** Puts links to the site's pages in the page's language. */
    context: ProseContext;
}) {
    return (
        <RichText
            className="mtn-prose"
            data={groupRelationships(data)}
            converters={converters(context)}
        />
    );
}
