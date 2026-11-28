import type { ReactNode } from "react";

import { mediaDoc, type MediaDoc } from "./context.ts";
import { Icon, type IconName } from "./icons.tsx";

/**
 * How wide an image is drawn, for the browser to pick from `srcset`. Each
 * matches the CSS of the place it's used.
 */
export const IMAGE_LAYOUTS = {
    /** Full width: hero backgrounds. */
    full: "100vw",
    /** The page's full content width, at most 1240px. */
    wide: "(min-width: 1240px) 1240px, 100vw",
    /** Detail pages, at most 48em wide. */
    detail: "(min-width: 48em) 48em, 100vw",
    /** Card grids: one column on phones, two to four on wider screens. */
    card: "(min-width: 1120px) 360px, (min-width: 640px) 50vw, 100vw",
    /** A Cards block's, one or two across: about half the page. */
    halfCard: "(min-width: 1240px) 620px, (min-width: 640px) 50vw, 100vw",
    /**
     * The photo gallery's: as tall as `--mtn-gallery-height`, so a 3:2
     * photo is at most 840px wide, and narrower than the screen.
     */
    gallery: "(min-width: 1000px) 840px, 85vw",
    /** A vertical video's poster, at most 400px wide. */
    video: "(min-width: 440px) 400px, 100vw",
    /** Logos, at most 200px wide (at 2x, 400px). */
    logo: "200px",
    /** The logos block's, at most 240px wide; its large ones 320px. */
    logoRow: "240px",
    logoRowLarge: "320px",
} as const;

export type ImageLayout = keyof typeof IMAGE_LAYOUTS;

/**
 * `src`, `srcSet` and dimensions for an upload: its resized copies plus
 * the original, narrowest first. Images uploaded before the variants
 * existed have only the original.
 */
export function responsiveImage(media: MediaDoc): {
    src: string;
    srcSet?: string;
    width?: number;
    height?: number;
} {
    const candidates = [
        ...Object.values(media.variants ?? {}),
        { url: media.url, width: media.width },
    ].filter(
        (size): size is { url: string; width: number } =>
            Boolean(size?.url) && typeof size?.width === "number"
    );
    const byWidth = new Map<number, string>();
    for (const { url, width } of candidates) {
        if (!byWidth.has(width)) byWidth.set(width, url);
    }
    const widths = [...byWidth.keys()].sort((a, b) => a - b);

    return {
        src: media.url ?? "",
        srcSet:
            widths.length > 1
                ? widths.map((w) => `${byWidth.get(w)} ${w}w`).join(", ")
                : undefined,
        width: media.width ?? undefined,
        height: media.height ?? undefined,
    };
}

/**
 * An uploaded image with `srcset`, so phones download a small copy. Lazy
 * unless `priority` (the page's main image).
 */
export function MediaImage({
    media,
    layout,
    alt,
    className,
    priority = false,
}: {
    media: MediaDoc;
    layout: ImageLayout;
    /** Defaults to the upload's alt text. */
    alt?: string;
    className?: string;
    priority?: boolean;
}) {
    const { src, srcSet, width, height } = responsiveImage(media);
    if (!src) return null;
    return (
        // eslint-disable-next-line @next/next/no-img-element -- sized by CSS; srcset from Payload's image sizes.
        <img
            className={className}
            src={src}
            srcSet={srcSet}
            sizes={srcSet ? IMAGE_LAYOUTS[layout] : undefined}
            width={width}
            height={height}
            alt={alt ?? media.alt ?? ""}
            loading={priority ? undefined : "lazy"}
            decoding="async"
            fetchPriority={priority ? "high" : undefined}
        />
    );
}

/** Stands in for a card's missing image, so cards in a row line up. */
export function CardPlaceholder({ icon = "mountain" }: { icon?: IconName }) {
    return (
        <div className="mtn-card__placeholder" aria-hidden="true">
            <Icon name={icon} />
        </div>
    );
}

/**
 * A card block's photo (a sign-up, a booking form): wide and as short as
 * a page header's, or taller, rounded on a large screen, with the card
 * rising over its bottom edge. Without one, just the card.
 */
export function ImageCard({
    image,
    height,
    children,
}: {
    image: unknown;
    /** `tall`, or the default, short. */
    height?: unknown;
    children: ReactNode;
}) {
    const media = mediaDoc(image as Parameters<typeof mediaDoc>[0]);
    if (!media) return children;
    return (
        <div
            className="mtn-image-card"
            data-height={height === "tall" ? "tall" : "short"}
        >
            <div className="mtn-image-card__media">
                <MediaImage media={media} layout="full" />
            </div>
            <div className="mtn-image-card__body">{children}</div>
        </div>
    );
}
