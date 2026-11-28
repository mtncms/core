import type { CSSProperties } from "react";

import type { BlockProps } from "./section.tsx";
import { embedAllow, embedUrl } from "./embed.ts";

/** The embed block's shapes, as `aspect-ratio`; "height" has none. */
const SHAPES: Record<string, string> = {
    wide: "16 / 9",
    classic: "4 / 3",
    square: "1 / 1",
};

/**
 * The embed block: its heading, another site's page in a frame the page's
 * width, at a fixed height or in a shape, and its caption below. Not shown
 * without an https:// link.
 */
export function Embed({ block }: BlockProps) {
    const url = embedUrl(block.url);
    if (!url) return null;
    const shape =
        typeof block.shape === "string" && block.shape in SHAPES
            ? block.shape
            : "height";
    const height =
        typeof block.height === "number" && block.height > 0
            ? block.height
            : 600;
    const heading = block.heading ? String(block.heading) : undefined;
    const title =
        (block.title ? String(block.title).trim() : "") ||
        heading ||
        url.hostname;
    const caption = block.caption ? String(block.caption).trim() : undefined;
    const allow = embedAllow(block.allow);

    return (
        <section
            className="mtn-block mtn-embed"
            data-block="embed"
            data-shape={shape}
        >
            {heading ? <h2 className="mtn-block__heading">{heading}</h2> : null}
            <figure className="mtn-embed__figure">
                <iframe
                    className="mtn-embed__frame"
                    src={url.href}
                    title={title}
                    allow={allow}
                    loading="lazy"
                    referrerPolicy="strict-origin-when-cross-origin"
                    style={
                        (shape === "height"
                            ? { "--mtn-embed-height": `${height}px` }
                            : {
                                  "--mtn-embed-aspect": SHAPES[shape],
                              }) as Record<string, string> as CSSProperties
                    }
                />
                {caption ? (
                    <figcaption className="mtn-embed__caption">
                        {caption}
                    </figcaption>
                ) : null}
            </figure>
        </section>
    );
}
