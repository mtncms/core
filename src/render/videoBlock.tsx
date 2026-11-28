import type { CSSProperties } from "react";

import { DEFAULT_COLORS, fullHex, HEX_COLOR } from "./color.ts";
import type { BlockProps } from "./section.tsx";
import { mediaDoc, type MediaDoc } from "./context.ts";
import { IMAGE_LAYOUTS, responsiveImage } from "./MediaImage.tsx";
import { VideoPlayer, type VideoPoster } from "./VideoPlayer.tsx";
import {
    parseVideoLink,
    VIDEO_MESSAGES,
    videoEmbedUrl,
    videoThumbnail,
    videoWatchUrl,
} from "./video.ts";

/** The video block's shapes, as `aspect-ratio`. */
const SHAPES: Record<string, string> = {
    wide: "16 / 9",
    classic: "4 / 3",
    vertical: "9 / 16",
};

/**
 * The video block: its heading, a YouTube or Vimeo video in the page's
 * width (a vertical one narrower, centered) and its caption below. Not
 * shown when its link isn't one of theirs.
 */
export function Video({ block, context }: BlockProps) {
    const video = parseVideoLink(block.url as string | undefined);
    if (!video) return null;
    const shape =
        typeof block.shape === "string" && block.shape in SHAPES
            ? block.shape
            : video.short
              ? "vertical"
              : "wide";
    const heading = block.heading ? String(block.heading) : undefined;
    const caption = block.caption ? String(block.caption).trim() : undefined;
    // Vimeo's player in the theme's accent, like the play button.
    const accent = context.settings?.theme?.accentColor;
    const color = fullHex(
        accent && HEX_COLOR.test(accent) ? accent : DEFAULT_COLORS.accentColor
    );
    const upload = mediaDoc(block.poster as MediaDoc | string | undefined);
    const poster: VideoPoster = upload?.url
        ? {
              ...responsiveImage(upload),
              sizes:
                  shape === "vertical"
                      ? IMAGE_LAYOUTS.video
                      : IMAGE_LAYOUTS.wide,
              alt: upload.alt ?? "",
          }
        : videoThumbnail(video);

    return (
        <section
            className="mtn-block mtn-video"
            data-block="video"
            data-provider={video.provider}
            data-shape={shape}
        >
            {heading ? <h2 className="mtn-block__heading">{heading}</h2> : null}
            <figure className="mtn-video__figure">
                <div
                    className="mtn-video__screen"
                    style={
                        { "--mtn-video-aspect": SHAPES[shape] } as CSSProperties
                    }
                >
                    <VideoPlayer
                        embed={videoEmbedUrl(video, { color })}
                        mutedEmbed={videoEmbedUrl(video, {
                            muted: true,
                            color,
                        })}
                        watch={videoWatchUrl(video)}
                        poster={poster}
                        title={heading}
                        messages={context.t.pick(...VIDEO_MESSAGES)}
                        locale={context.locale}
                    />
                </div>
                {caption ? (
                    <figcaption className="mtn-video__caption">
                        {caption}
                    </figcaption>
                ) : null}
            </figure>
        </section>
    );
}
