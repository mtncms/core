import type { BlockProps } from "./section.tsx";
import { mediaDoc, type MediaDoc } from "./context.ts";
import { linkHref, type LabeledLink } from "./links.ts";
import { IMAGE_LAYOUTS, responsiveImage } from "./MediaImage.tsx";
import { PhotoGallery, type GalleryPhoto } from "./PhotoGallery.tsx";
import { GALLERY_MESSAGES } from "./photos.ts";
import { linkAttributes } from "./SiteLink.tsx";

interface GalleryEntry {
    id?: string | null;
    image?: MediaDoc | string | number | null;
    title?: string | null;
    description?: string | null;
    button?: LabeledLink | null;
}

/**
 * The photo gallery block: its heading and controls in the page's width,
 * then its photos the full width (`PhotoGallery`). Photos whose upload is gone are
 * left out.
 */
export function Gallery({ block, context }: BlockProps) {
    const photos = ((block.photos as GalleryEntry[] | undefined) ?? []).flatMap(
        (entry, index): GalleryPhoto[] => {
            const media = mediaDoc(entry.image);
            if (!media?.url) return [];
            // Like `LinkButton`: only with a label and somewhere to go.
            const href = linkHref(entry.button, context);
            const label = entry.button?.label?.trim();
            return [
                {
                    key: entry.id ?? String(index),
                    ...responsiveImage(media),
                    alt: media.alt ?? "",
                    full: media.url,
                    title: entry.title?.trim() || undefined,
                    description: entry.description?.trim() || undefined,
                    button:
                        href && label
                            ? { href, label, ...linkAttributes(href) }
                            : undefined,
                },
            ];
        }
    );
    if (!photos.length) return null;
    const t = context.t;
    return (
        <section className="mtn-block mtn-gallery" data-block="gallery">
            <PhotoGallery
                photos={photos}
                sizes={IMAGE_LAYOUTS.gallery}
                fullScreen={block.fullScreen !== false}
                heading={block.heading ? String(block.heading) : undefined}
                messages={t.pick(...GALLERY_MESSAGES)}
                locale={context.locale}
            />
        </section>
    );
}
