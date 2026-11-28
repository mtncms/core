import { itemColors } from "../fields/tone.ts";
import { mediaDoc, type MediaDoc } from "./context.ts";
import { isLinkUrl } from "./links.ts";
import { MediaImage } from "./MediaImage.tsx";
import { Section, type BlockProps } from "./section.tsx";

interface QuoteItem {
    quote?: string | null;
    name?: string | null;
    detail?: string | null;
    icon?: MediaDoc | string | number | null;
    url?: string | null;
}

/**
 * What visitors say: one quote large, or two or three side by side, each
 * beside a quotation mark in the block's colors, with who said it, its
 * icon and a link to where it was posted.
 */
export function Quotes({ block }: Pick<BlockProps, "block">) {
    const items = ((block.quotes as QuoteItem[] | undefined) ?? []).filter(
        (item) => item.quote?.trim()
    );
    if (!items.length) return null;
    const colors = itemColors(block, items);
    return (
        <Section name="quote">
            {block.heading ? (
                <h2 className="mtn-block__heading">{String(block.heading)}</h2>
            ) : null}
            <div className="mtn-quotes" data-count={items.length}>
                {items.map((item, index) => {
                    const icon = mediaDoc(item.icon);
                    const url =
                        item.url && isLinkUrl(item.url) ? item.url : undefined;
                    const name = item.name?.trim();
                    const detail = item.detail?.trim();
                    return (
                        <figure
                            key={index}
                            className="mtn-quote"
                            data-color={colors[index]}
                        >
                            <blockquote
                                className="mtn-quote__text"
                                cite={url?.startsWith("http") ? url : undefined}
                            >
                                {String(item.quote)
                                    .trim()
                                    .split(/\n\s*\n/)
                                    .map((paragraph, each) => (
                                        <p key={each}>{paragraph.trim()}</p>
                                    ))}
                            </blockquote>
                            {name || detail || icon ? (
                                <figcaption className="mtn-quote__by">
                                    {icon ? (
                                        <MediaImage
                                            media={icon}
                                            layout="logo"
                                            alt=""
                                            className="mtn-quote__icon"
                                        />
                                    ) : null}
                                    <span>
                                        {name ? (
                                            <span className="mtn-quote__name">
                                                {url ? (
                                                    <a
                                                        href={url}
                                                        target="_blank"
                                                        rel="noopener"
                                                    >
                                                        {name}
                                                    </a>
                                                ) : (
                                                    name
                                                )}
                                            </span>
                                        ) : null}
                                        {detail ? (
                                            <span className="mtn-quote__detail">
                                                {detail}
                                            </span>
                                        ) : null}
                                    </span>
                                </figcaption>
                            ) : null}
                        </figure>
                    );
                })}
            </div>
        </Section>
    );
}
