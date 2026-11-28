"use client";

import { useState, type ReactNode } from "react";

import { createTranslator, type Messages } from "../i18n/translator.ts";
import { PHOTO_ATTRIBUTE, type PHOTO_VIEWER_MESSAGES } from "./photos.ts";
import { ViewerDialog } from "./ViewerDialog.tsx";

interface Photo {
    src: string;
    alt: string;
    caption: string;
}

/**
 * Opens the photos linked inside it large, in the viewer the webcams use,
 * with their group's other photos to step through. Without JavaScript,
 * each link opens its photo.
 */
export function PhotoViewer({
    messages,
    locale,
    children,
}: {
    messages: Messages<(typeof PHOTO_VIEWER_MESSAGES)[number]>;
    locale: string;
    children: ReactNode;
}) {
    const t = createTranslator(locale, messages);
    const [photos, setPhotos] = useState<Photo[]>([]);
    const [index, setIndex] = useState<number | null>(null);
    const photo = index === null ? undefined : photos[index];

    return (
        // Only catches the links' clicks; the links are what's interactive.
        <div
            onClick={(event) => {
                if (event.metaKey || event.ctrlKey || event.shiftKey) return;
                const link = (
                    event.target as Element
                ).closest<HTMLAnchorElement>(`a[${PHOTO_ATTRIBUTE}]`);
                if (!link || !event.currentTarget.contains(link)) return;
                event.preventDefault();
                const group = link.getAttribute(PHOTO_ATTRIBUTE) ?? "";
                const links = [
                    ...event.currentTarget.querySelectorAll<HTMLAnchorElement>(
                        `a[${PHOTO_ATTRIBUTE}]`
                    ),
                ].filter(
                    (each) => each.getAttribute(PHOTO_ATTRIBUTE) === group
                );
                setPhotos(
                    links.map((each) => ({
                        src: each.href,
                        alt: each.querySelector("img")?.alt ?? "",
                        caption: each.dataset.caption ?? "",
                    }))
                );
                setIndex(links.indexOf(link));
            }}
        >
            {children}
            <ViewerDialog
                index={photo ? index : null}
                count={photos.length}
                onIndex={setIndex}
                title={photo?.caption}
                heading={photo ? <h2>{photo.caption}</h2> : null}
                labels={{
                    group: t("photos.photos"),
                    previous: t("photos.previous"),
                    next: t("photos.next"),
                    close: t("photos.close"),
                    position: t("photos.position", {
                        number: (index ?? 0) + 1,
                        total: photos.length,
                    }),
                }}
            >
                {photo ? (
                    <div className="mtn-viewer__photo">
                        {/* eslint-disable-next-line @next/next/no-img-element -- the full-size photo, as linked. */}
                        <img key={photo.src} src={photo.src} alt={photo.alt} />
                    </div>
                ) : null}
            </ViewerDialog>
        </div>
    );
}
