"use client";

import { useEffect, useRef, useState } from "react";
import { preconnect } from "react-dom";

import { createTranslator, type Messages } from "../i18n/translator.ts";
import { Glyph } from "./ViewerDialog.tsx";
import { VIDEO_ALLOW, type VIDEO_MESSAGES } from "./video.ts";

/** The poster: an uploaded image, sized on the server, or the video's own. */
export type VideoPoster =
    | { src: string; srcSet?: string; sizes?: string; alt: string }
    | { src: string; fallback: string }
    | { oembed: string };

/**
 * The video block's player. Until it's pressed it's a poster with a play
 * button: nothing loads from YouTube or Vimeo but the thumbnail, and the
 * page stays fast. Pressing it puts the provider's player in its place,
 * already playing, and moves focus into it. Without JavaScript the button
 * is a link to the video's own page.
 *
 * Chrome and Edge count the press for the player made after it, and play
 * it with sound. Safari and most phones don't: they'd show the provider's
 * play button for a second press. There it starts muted instead, for the
 * provider's unmute button, as autoplay without sound is allowed.
 */
export function VideoPlayer({
    embed,
    mutedEmbed,
    watch,
    poster,
    title,
    messages,
    locale,
}: {
    /** The player's address, already set to autoplay. */
    embed: string;
    /** The same, muted. */
    mutedEmbed: string;
    /** The video's page on YouTube or Vimeo. */
    watch: string;
    poster: VideoPoster;
    /** The block's heading, for the button and the frame's title. */
    title?: string;
    messages: Messages<(typeof VIDEO_MESSAGES)[number]>;
    locale: string;
}) {
    const t = createTranslator(locale, messages);
    const [playing, setPlaying] = useState<false | "sound" | "muted">(false);
    const frame = useRef<HTMLIFrameElement>(null);
    const image = usePosterImage(poster);
    const origin = new URL(embed).origin;

    useEffect(() => {
        if (playing) frame.current?.focus();
    }, [playing]);

    if (playing) {
        return (
            <iframe
                ref={frame}
                className="mtn-video__frame"
                src={playing === "muted" ? mutedEmbed : embed}
                title={title || t("video.video")}
                allow={VIDEO_ALLOW}
                allowFullScreen
                referrerPolicy="strict-origin-when-cross-origin"
            />
        );
    }

    return (
        <a
            className="mtn-video__poster"
            href={watch}
            aria-label={
                title ? t("video.playNamed", { name: title }) : t("video.play")
            }
            data-loaded={image ? undefined : "false"}
            // Warm up the connection while the visitor's about to press.
            onPointerEnter={() => preconnect(origin)}
            onFocus={() => preconnect(origin)}
            onClick={(event) => {
                if (event.metaKey || event.ctrlKey || event.shiftKey) return;
                event.preventDefault();
                setPlaying(autoplaysWithSound() ? "sound" : "muted");
            }}
        >
            {image ? (
                // eslint-disable-next-line @next/next/no-img-element -- an upload's srcset, or the provider's thumbnail.
                <img
                    src={image.src}
                    srcSet={image.srcSet}
                    sizes={image.srcSet ? image.sizes : undefined}
                    alt=""
                    loading="lazy"
                    decoding="async"
                    onLoad={image.onLoad}
                    onError={image.onError}
                />
            ) : null}
            <span className="mtn-video__play" aria-hidden="true">
                <Glyph name="play" />
            </span>
        </a>
    );
}

/**
 * The poster's image: an upload as it is; YouTube's largest thumbnail,
 * or the next when a video hasn't one (YouTube sends a 120px grey image
 * in its place); Vimeo's, asked for once the page has loaded.
 */
function usePosterImage(poster: VideoPoster):
    | {
          src: string;
          srcSet?: string;
          sizes?: string;
          onLoad?: (event: { currentTarget: HTMLImageElement }) => void;
          onError?: () => void;
      }
    | undefined {
    const [fallback, setFallback] = useState(false);
    const [oembed, setOembed] = useState<string>();
    const url = "oembed" in poster ? poster.oembed : undefined;

    useEffect(() => {
        if (!url) return;
        const controller = new AbortController();
        fetch(url, { signal: controller.signal })
            .then((response) => (response.ok ? response.json() : undefined))
            .then((data: { thumbnail_url?: unknown } | undefined) => {
                if (typeof data?.thumbnail_url === "string") {
                    setOembed(data.thumbnail_url);
                }
            })
            // No thumbnail: the poster stays the theme's color.
            .catch(() => undefined);
        return () => controller.abort();
    }, [url]);

    if ("oembed" in poster) return oembed ? { src: oembed } : undefined;
    if ("fallback" in poster) {
        const showFallback = () => setFallback(true);
        return {
            src: fallback ? poster.fallback : poster.src,
            onError: fallback ? undefined : showFallback,
            onLoad: fallback
                ? undefined
                : (event) => {
                      if (event.currentTarget.naturalWidth <= 120)
                          showFallback();
                  },
        };
    }
    return poster;
}

/**
 * Whether a player made after the press can start with sound: not in
 * Safari (every browser on iOS is), nor on phones. The same test as
 * lite-youtube-embed's.
 */
function autoplaysWithSound(): boolean {
    return !(
        navigator.vendor.includes("Apple") ||
        navigator.userAgent.includes("Mobi")
    );
}
