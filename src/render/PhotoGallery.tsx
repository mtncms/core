"use client";

import {
    useCallback,
    useEffect,
    useLayoutEffect,
    useRef,
    useState,
    type CSSProperties,
    type MouseEvent,
    type PointerEvent,
} from "react";
import { flushSync } from "react-dom";

import { createTranslator, type Messages } from "../i18n/translator.ts";
import type { GALLERY_MESSAGES } from "./photos.ts";
import { Glyph, ViewerDialog } from "./ViewerDialog.tsx";

/** A photo in the gallery, sized on the server. */
export interface GalleryPhoto {
    key: string;
    src: string;
    srcSet?: string;
    width?: number;
    height?: number;
    alt: string;
    /** The full-size photo, for the viewer. */
    full: string;
    title?: string;
    description?: string;
    /** A button beside the title and description, its link resolved. */
    button?: { href: string; label: string; target?: string; rel?: string };
}

/** How far the mouse moves before a press is a drag rather than a click. */
const DRAG_DISTANCE = 6;

/** From how many photos the row goes round, the last before the first. */
const LOOP_FROM = 3;

/** One photo in the row: a photo, or (when it goes round) a copy of one. */
interface Item {
    photo: GalleryPhoto;
    /** Its place in `photos`. */
    index: number;
    key: string;
    copy: boolean;
}

/**
 * The photo gallery block's row of photos, the full width, with the next
 * ones' edges showing on either side. From three photos it goes round,
 * the last one on the left of the first: copies of the photos on either
 * side, and whenever it stops, it moves to the same photo among the
 * originals in the middle. Swiping, a trackpad, dragging with
 * the mouse or the arrow buttons pan through them; the one in the middle
 * shows its title and description below, and clicking it opens it large
 * in the viewer the webcams use (if `fullScreen`). Clicking one at the
 * side brings it to the middle. Without JavaScript the row still scrolls,
 * and each photo links to its full size.
 */
export function PhotoGallery({
    photos,
    sizes,
    fullScreen,
    heading,
    messages,
    locale,
}: {
    photos: GalleryPhoto[];
    /** The photos' `sizes`, for `srcSet`. */
    sizes: string;
    fullScreen: boolean;
    heading?: string;
    messages: Messages<(typeof GALLERY_MESSAGES)[number]>;
    locale: string;
}) {
    const t = createTranslator(locale, messages);
    const label = heading || t("photos.photos");
    const track = useRef<HTMLUListElement>(null);
    const count = photos.length;
    const loop = count >= LOOP_FROM;
    // How many times the row has the photos, the originals in the middle;
    // measured once it's on screen. Until then (and on the server) it's 0:
    // only the last photo comes first again, so it shows on the left.
    const [copies, setCopies] = useState(0);
    const middle = Math.floor(copies / 2);
    const items: Item[] = !loop
        ? photos.map((photo, index) => item(photo, index, 0))
        : copies === 0
          ? [
                item(photos[count - 1], count - 1, -1),
                ...photos.map((photo, index) => item(photo, index, 0)),
            ]
          : Array.from({ length: copies }, (_, copy) =>
                photos.map((photo, index) => item(photo, index, copy - middle))
            ).flat();
    // Where a photo is in the row: its original's place.
    const placeOf = useCallback(
        (index: number) =>
            !loop ? index : copies === 0 ? index + 1 : middle * count + index,
        [loop, copies, middle, count]
    );
    // The item nearest the middle, an index in `items`.
    const [active, setActive] = useState(placeOf(0));
    // The photo in the middle when the copies were added, to keep there.
    const start = useRef(0);
    const [open, setOpen] = useState<number | null>(null);
    const [dragging, setDragging] = useState(false);
    const drag = useRef<{ x: number; left: number; moved: boolean } | null>(
        null
    );
    // A drag ends in a click on the photo under the mouse; that click
    // shouldn't open it.
    const dragged = useRef(false);

    // The photo nearest the middle is the active one.
    useEffect(() => {
        const element = track.current;
        if (!element) return;
        let frame = 0;
        const update = () => {
            frame = 0;
            setActive(nearest(element));
        };
        const schedule = () => {
            if (!frame) frame = requestAnimationFrame(update);
        };
        element.addEventListener("scroll", schedule, { passive: true });
        window.addEventListener("resize", schedule);
        update();
        return () => {
            element.removeEventListener("scroll", schedule);
            window.removeEventListener("resize", schedule);
            cancelAnimationFrame(frame);
        };
    }, [copies]);

    // Adds the copies, enough on either side to fill the screen, before
    // the page is drawn again; then brings back the photo that was in the
    // middle.
    useLayoutEffect(() => {
        const element = track.current;
        if (!loop || !element) return;
        if (copies === 0) {
            const first = element.children[1] as HTMLElement;
            const last = element.children[count] as HTMLElement;
            const gap = parseFloat(getComputedStyle(element).columnGap) || 0;
            const width =
                last.offsetLeft + last.offsetWidth - first.offsetLeft + gap;
            start.current = (nearest(element) + count - 1) % count;
            setCopies(2 * Math.ceil(element.clientWidth / width) + 1);
        } else {
            scrollTo(placeOf(start.current), false);
        }
    }, [copies, count, loop, placeOf]);

    // Whenever the row stops among the copies, moves it to the same place
    // among the originals.
    useEffect(() => {
        const element = track.current;
        if (!loop || !copies || !element) return;
        const recenter = () => {
            if (drag.current) return;
            const set = Math.floor(nearest(element) / count);
            if (set === middle) return;
            const width =
                (element.children[count] as HTMLElement).offsetLeft -
                (element.children[0] as HTMLElement).offsetLeft;
            // The photo now in the middle is a different one from the one
            // that was: it's active straight away, without fading in.
            element.dataset.jumping = "";
            element.scrollLeft += (middle - set) * width;
            flushSync(() => setActive(nearest(element)));
            void element.offsetWidth;
            delete element.dataset.jumping;
        };
        // Safari before 26 has no scrollend; a pause in scrolling will do.
        let timer: ReturnType<typeof setTimeout> | undefined;
        const pause = () => {
            clearTimeout(timer);
            timer = setTimeout(recenter, 150);
        };
        const native = "onscrollend" in window;
        element.addEventListener(
            native ? "scrollend" : "scroll",
            native ? recenter : pause
        );
        return () => {
            element.removeEventListener(
                native ? "scrollend" : "scroll",
                native ? recenter : pause
            );
            clearTimeout(timer);
        };
    }, [copies, count, loop, middle]);

    const scrollTo = (index: number, smooth = true) => {
        const element = track.current;
        const item = element?.children[index] as HTMLElement | undefined;
        if (!element || !item) return;
        const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
        element.scrollTo({
            left:
                item.offsetLeft +
                item.offsetWidth / 2 -
                element.clientWidth / 2,
            behavior: smooth && !reduce ? "smooth" : "auto",
        });
    };

    const onPointerDown = (event: PointerEvent<HTMLUListElement>) => {
        // Touch and pens pan the row themselves.
        if (event.pointerType !== "mouse" || event.button !== 0) return;
        drag.current = {
            x: event.clientX,
            left: event.currentTarget.scrollLeft,
            moved: false,
        };
        dragged.current = false;
    };

    const onPointerMove = (event: PointerEvent<HTMLUListElement>) => {
        const state = drag.current;
        if (!state) return;
        const distance = event.clientX - state.x;
        if (!state.moved && Math.abs(distance) < DRAG_DISTANCE) return;
        if (!state.moved) {
            state.moved = true;
            event.currentTarget.setPointerCapture(event.pointerId);
            // Snapping would pull the row back while it's dragged.
            setDragging(true);
        }
        event.currentTarget.scrollLeft = state.left - distance;
    };

    const onPointerUp = (event: PointerEvent<HTMLUListElement>) => {
        const state = drag.current;
        drag.current = null;
        if (!state?.moved) return;
        dragged.current = true;
        setDragging(false);
        scrollTo(nearest(event.currentTarget));
    };

    const onPhotoClick = (event: MouseEvent, place: number) => {
        if (dragged.current) {
            dragged.current = false;
            event.preventDefault();
            return;
        }
        if (event.metaKey || event.ctrlKey || event.shiftKey) return;
        event.preventDefault();
        if (place !== active) scrollTo(place);
        else if (fullScreen) setOpen(items[place].index);
    };

    const photo = open === null ? undefined : photos[open];
    const current = items[active]?.photo;
    const many = photos.length > 1;
    const captioned = photos.some(
        (each) => each.title || each.description || each.button
    );
    const ratio = (each: GalleryPhoto | undefined) =>
        each?.width && each.height ? each.width / each.height : 1.5;

    return (
        <div className="mtn-gallery__body">
            {/* The heading, with previous, "2 / 7" and next on its right */}
            {heading || many ? (
                <div className="mtn-container mtn-gallery__head">
                    {heading ? (
                        <h2 className="mtn-block__heading">{heading}</h2>
                    ) : null}
                    {many ? (
                        <div
                            className="mtn-gallery__nav"
                            role="group"
                            aria-label={t("photos.photos")}
                        >
                            <button
                                type="button"
                                aria-label={t("photos.previous")}
                                disabled={!loop && active === 0}
                                onClick={() => scrollTo(active - 1)}
                            >
                                <Glyph name="previous" />
                            </button>
                            <span
                                className="mtn-gallery__position"
                                aria-hidden="true"
                            >
                                {(items[active]?.index ?? 0) + 1} / {count}
                            </span>
                            <button
                                type="button"
                                aria-label={t("photos.next")}
                                disabled={!loop && active === count - 1}
                                onClick={() => scrollTo(active + 1)}
                            >
                                <Glyph name="next" />
                            </button>
                        </div>
                    ) : null}
                </div>
            ) : null}
            <ul
                ref={track}
                className="mtn-gallery__track"
                aria-label={label}
                data-dragging={dragging || undefined}
                data-loop={loop ? (copies ? "on" : "start") : undefined}
                // The first and last photos can come to the middle.
                style={
                    {
                        "--mtn-gallery-first": ratio(photos[0]),
                        "--mtn-gallery-last": ratio(photos.at(-1)),
                    } as CSSProperties
                }
                onPointerDown={onPointerDown}
                onPointerMove={onPointerMove}
                onPointerUp={onPointerUp}
                onPointerCancel={onPointerUp}
                onDragStart={(event) => event.preventDefault()}
            >
                {items.map(({ photo: each, index, key, copy }, place) => {
                    const image = (
                        // eslint-disable-next-line @next/next/no-img-element -- sized by CSS; srcset from Payload's image sizes.
                        <img
                            src={each.src}
                            srcSet={each.srcSet}
                            sizes={each.srcSet ? sizes : undefined}
                            width={each.width}
                            height={each.height}
                            alt={each.alt}
                            // The first few, and the last on the left.
                            loading={
                                (!copy && index < 3) ||
                                key ===
                                    item(photos[count - 1], count - 1, -1).key
                                    ? undefined
                                    : "lazy"
                            }
                            decoding="async"
                        />
                    );
                    return (
                        <li
                            key={key}
                            data-active={place === active || undefined}
                            // Screen readers and the keyboard get the
                            // photos once.
                            aria-hidden={copy || undefined}
                        >
                            {fullScreen ? (
                                <a
                                    href={each.full}
                                    aria-label={t("photos.larger", {
                                        name: each.title || each.alt,
                                    })}
                                    aria-haspopup="dialog"
                                    tabIndex={copy ? -1 : undefined}
                                    onClick={(event) =>
                                        onPhotoClick(event, place)
                                    }
                                >
                                    {image}
                                </a>
                            ) : (
                                // A mouse shortcut; the arrows and
                                // scrolling do the same.
                                <div
                                    onClick={(event) =>
                                        onPhotoClick(event, place)
                                    }
                                >
                                    {image}
                                </div>
                            )}
                        </li>
                    );
                })}
            </ul>
            {/* Under the middle photo: its title and description, and its
                button beside them */}
            {captioned ? (
                <div className="mtn-gallery__foot">
                    <div className="mtn-gallery__caption" aria-live="polite">
                        {current?.title ? (
                            <p className="mtn-gallery__title">
                                {current.title}
                            </p>
                        ) : null}
                        {current?.description ? (
                            <p className="mtn-gallery__description">
                                {current.description}
                            </p>
                        ) : null}
                    </div>
                    {current?.button ? (
                        <a
                            className="mtn-button"
                            href={current.button.href}
                            target={current.button.target}
                            rel={current.button.rel}
                        >
                            {current.button.label}
                        </a>
                    ) : null}
                </div>
            ) : null}
            {fullScreen ? (
                <ViewerDialog
                    index={photo ? open : null}
                    count={photos.length}
                    onIndex={(index) => {
                        // Closing leaves the gallery on the last photo seen.
                        if (index === null && open !== null) {
                            scrollTo(placeOf(open), false);
                        }
                        setOpen(index);
                    }}
                    title={photo?.title || photo?.alt}
                    heading={photo?.title ? <h2>{photo.title}</h2> : <span />}
                    labels={{
                        group: t("photos.photos"),
                        previous: t("photos.previous"),
                        next: t("photos.next"),
                        close: t("photos.close"),
                        position: t("photos.position", {
                            number: (open ?? 0) + 1,
                            total: photos.length,
                        }),
                    }}
                >
                    {photo ? (
                        <div className="mtn-viewer__photo">
                            {/* eslint-disable-next-line @next/next/no-img-element -- the full-size photo. */}
                            <img
                                key={photo.full}
                                src={photo.full}
                                alt={photo.alt}
                            />
                            {photo.description ? (
                                <p className="mtn-viewer__description">
                                    {photo.description}
                                </p>
                            ) : null}
                        </div>
                    ) : null}
                </ViewerDialog>
            ) : null}
        </div>
    );
}

function item(photo: GalleryPhoto, index: number, copy: number): Item {
    return {
        photo,
        index,
        key: copy ? `${copy}:${photo.key}` : photo.key,
        copy: copy !== 0,
    };
}

/** The index of the photo nearest the middle of the row. */
function nearest(track: HTMLElement): number {
    const middle = track.scrollLeft + track.clientWidth / 2;
    let best = 0;
    let distance = Infinity;
    [...track.children].forEach((child, index) => {
        const item = child as HTMLElement;
        const away = Math.abs(item.offsetLeft + item.offsetWidth / 2 - middle);
        if (away < distance) {
            distance = away;
            best = index;
        }
    });
    return best;
}
