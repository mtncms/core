import type { SerializedEditorState } from "@payloadcms/richtext-lexical/lexical";

import { cardToneOf, itemColors } from "../fields/tone.ts";
import { mediaDoc, type MediaDoc, type RenderContext } from "./context.ts";
import { Icon, isIconName } from "./icons.tsx";
import { linkHref, linkLanguage, type LabeledLink } from "./links.ts";
import { cardColumns, tileColumns } from "./lists.ts";
import { MediaImage } from "./MediaImage.tsx";
import { Prose } from "./Prose.tsx";
import { Section, type BlockProps } from "./section.tsx";
import { CardLink, SiteLink } from "./SiteLink.tsx";

interface QuickLink extends LabeledLink {
    icon?: string | null;
}

export function QuickLinks({ block, context }: BlockProps) {
    // Links to pages visitors can't see are left out.
    const items = ((block.items as QuickLink[] | undefined) ?? []).filter(
        (item) => item.label && linkHref(item)
    );
    if (!items.length) return null;
    const colors = itemColors(block, items);
    return (
        <Section name="quick-links">
            {block.heading ? (
                <h2 className="mtn-block__heading">{String(block.heading)}</h2>
            ) : null}
            <ul
                className="mtn-tiles"
                style={Object.fromEntries(
                    tileColumns(items.length).map((columns, index) => [
                        `--mtn-tiles-${index + 1}`,
                        columns,
                    ])
                )}
            >
                {items.map((item, index) => (
                    <li key={index} data-color={colors[index]}>
                        <SiteLink
                            href={linkHref(item, context) ?? ""}
                            className="mtn-tile"
                        >
                            {isIconName(item.icon) ? (
                                <Icon name={item.icon} />
                            ) : null}
                            <span className="mtn-tile__label">
                                {item.label}
                            </span>
                        </SiteLink>
                    </li>
                ))}
            </ul>
        </Section>
    );
}

export function Content({ block, context }: BlockProps) {
    if (!block.richText) return null;
    return (
        <Section name="content">
            <Prose
                data={block.richText as SerializedEditorState}
                context={context}
            />
        </Section>
    );
}

interface CardItem {
    id?: string | null;
    image?: unknown;
    badge?: string | null;
    title?: string | null;
    content?: SerializedEditorState | null;
    link?: LabeledLink | null;
    cardTone?: unknown;
}

/**
 * Where a card goes, or nothing when it has no link, no link text, or
 * nowhere to go (e.g. an unpublished page).
 */
function cardLink(card: CardItem, context: RenderContext) {
    if (!card.link?.label) return undefined;
    const href = linkHref(card.link, context);
    return href
        ? {
              href,
              label: card.link.label,
              hrefLang: linkLanguage(card.link),
          }
        : undefined;
}

export function Cards({ block, context }: BlockProps) {
    const items = (block.items as CardItem[] | undefined) ?? [];
    if (!items.length) return null;
    const columns = cardColumns(items.length);
    return (
        <Section name="cards">
            <div className="mtn-content-cards" data-columns={columns}>
                {items.map((card, index) => {
                    const image = mediaDoc(card.image as MediaDoc | undefined);
                    const link = cardLink(card, context);
                    return (
                        <article
                            key={card.id ?? index}
                            className={
                                link
                                    ? "mtn-content-card mtn-content-card--linked"
                                    : "mtn-content-card"
                            }
                            data-tone={cardToneOf(card)}
                        >
                            {image ? (
                                <div className="mtn-content-card__media">
                                    <MediaImage
                                        media={image}
                                        layout={
                                            columns < 3 ? "halfCard" : "card"
                                        }
                                    />
                                </div>
                            ) : null}
                            <div className="mtn-content-card__body">
                                {card.badge ? (
                                    <p className="mtn-badge">{card.badge}</p>
                                ) : null}
                                <h2>{card.title}</h2>
                                {card.content ? (
                                    <Prose
                                        data={card.content}
                                        context={context}
                                    />
                                ) : null}
                                {link ? (
                                    <CardLink
                                        href={link.href}
                                        hrefLang={link.hrefLang}
                                    >
                                        {link.label}
                                    </CardLink>
                                ) : null}
                            </div>
                        </article>
                    );
                })}
            </div>
        </Section>
    );
}

interface StatItem {
    value?: string | null;
    unit?: string | null;
    label?: string | null;
}

export function Stats({ block }: Pick<BlockProps, "block">) {
    const items = ((block.items as StatItem[] | undefined) ?? []).filter(
        (item) => item.value && item.label
    );
    if (!items.length) return null;
    const colors = itemColors(block, items);
    return (
        <Section name="stats">
            {block.heading ? (
                <h2 className="mtn-block__heading">{String(block.heading)}</h2>
            ) : null}
            <dl className="mtn-stats">
                {items.map((item, index) => (
                    <div
                        key={index}
                        className="mtn-stat"
                        data-color={colors[index]}
                    >
                        <dt>{item.label}</dt>
                        <dd>
                            {item.value}
                            {item.unit ? (
                                <span className="mtn-stat__unit">
                                    {item.unit}
                                </span>
                            ) : null}
                        </dd>
                    </div>
                ))}
            </dl>
        </Section>
    );
}
