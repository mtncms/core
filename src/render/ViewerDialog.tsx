"use client";

import { useEffect, useRef, type ReactNode } from "react";

/** The viewer's own wording, already in the page's language. */
export interface ViewerLabels {
    /** The previous and next buttons together, e.g. "Cameras". */
    group: string;
    previous: string;
    next: string;
    close: string;
    /** Where the open item is, in words: "Camera 2 of 5". */
    position: string;
}

/**
 * One of several things, large, over the page: a heading, previous and next
 * buttons with "2 / 5" between them, and a close button over whatever
 * `children` show. Left and right arrows step through them too, except in
 * a field (a slider), as does swiping sideways over the item on a touch
 * screen, and the backdrop or Escape closes it. The webcams and
 * the terrain parks' photos both open in it.
 */
export function ViewerDialog({
    index,
    count,
    onIndex,
    title,
    heading,
    labels,
    className,
    children,
}: {
    /** The item that's open, or null for none (closed). */
    index: number | null;
    count: number;
    /** Called with the item to show, or null to close. */
    onIndex: (index: number | null) => void;
    /** The open item's name, for screen readers. */
    title?: string;
    heading: ReactNode;
    labels: ViewerLabels;
    className?: string;
    children: ReactNode;
}) {
    const dialog = useRef<HTMLDialogElement>(null);
    /** Where a swipe started, while one finger is down. */
    const swipe = useRef<{ x: number; y: number } | null>(null);
    const open = index !== null;
    const many = count > 1;

    useEffect(() => {
        const element = dialog.current;
        if (open && element && !element.open) {
            element.showModal();
            // showModal focuses the first button; start on the dialog.
            element.focus();
        }
        if (!open && element?.open) element.close();
    }, [open]);

    const step = (by: number) => {
        if (index !== null) onIndex((index + by + count) % count);
    };

    useEffect(() => {
        if (!open || !many) return;
        const onKey = (event: KeyboardEvent) => {
            if (event.altKey || event.ctrlKey || event.metaKey) return;
            const target = event.target as HTMLElement | null;
            if (target?.closest("input, select, textarea")) return;
            const by =
                event.key === "ArrowLeft"
                    ? -1
                    : event.key === "ArrowRight"
                      ? 1
                      : 0;
            if (!by) return;
            event.preventDefault();
            if (index !== null) onIndex((index + by + count) % count);
        };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [open, many, index, count, onIndex]);

    return (
        <dialog
            ref={dialog}
            // Focused itself on opening, rather than its first button.
            tabIndex={-1}
            className={className ? `mtn-viewer ${className}` : "mtn-viewer"}
            aria-label={title}
            onClose={() => onIndex(null)}
            onClick={(event) => {
                // Outside the panel: the backdrop.
                if (event.target === event.currentTarget) onIndex(null);
            }}
        >
            {index !== null ? (
                <div
                    className="mtn-viewer__panel"
                    onTouchStart={(event) => {
                        const touch = event.touches[0];
                        swipe.current =
                            many &&
                            event.touches.length === 1 &&
                            touch &&
                            swipeable(event.target, event.currentTarget)
                                ? { x: touch.clientX, y: touch.clientY }
                                : null;
                    }}
                    onTouchMove={(event) => {
                        // A second finger: zooming, not swiping.
                        if (event.touches.length > 1) swipe.current = null;
                    }}
                    onTouchEnd={(event) => {
                        const start = swipe.current;
                        const touch = event.changedTouches[0];
                        swipe.current = null;
                        if (!start || !touch) return;
                        const dx = touch.clientX - start.x;
                        const dy = touch.clientY - start.y;
                        if (
                            Math.abs(dx) >= SWIPE_DISTANCE &&
                            Math.abs(dx) > 1.5 * Math.abs(dy)
                        ) {
                            // Leftward brings the next, as on a phone's photos.
                            step(dx < 0 ? 1 : -1);
                        }
                    }}
                    onTouchCancel={() => {
                        swipe.current = null;
                    }}
                >
                    {/* Outside the item's own part, so focus stays on the
                        arrows when stepping between items */}
                    <header className="mtn-viewer__head">
                        {heading}
                        <div className="mtn-viewer__actions">
                            {many ? (
                                <div
                                    className="mtn-viewer__nav"
                                    role="group"
                                    aria-label={labels.group}
                                >
                                    <button
                                        type="button"
                                        aria-label={labels.previous}
                                        onClick={() => step(-1)}
                                    >
                                        <Glyph name="previous" />
                                    </button>
                                    <span
                                        className="mtn-viewer__position"
                                        aria-live="polite"
                                    >
                                        <span aria-hidden="true">
                                            {index + 1} / {count}
                                        </span>
                                        <span className="mtn-visually-hidden">
                                            {labels.position}
                                        </span>
                                    </span>
                                    <button
                                        type="button"
                                        aria-label={labels.next}
                                        onClick={() => step(1)}
                                    >
                                        <Glyph name="next" />
                                    </button>
                                </div>
                            ) : null}
                            <button
                                type="button"
                                className="mtn-viewer__close"
                                aria-label={labels.close}
                                onClick={() => onIndex(null)}
                            >
                                <Glyph name="close" />
                            </button>
                        </div>
                    </header>
                    {children}
                </div>
            ) : null}
        </dialog>
    );
}

/** How far a finger goes sideways, in pixels, to be a swipe. */
const SWIPE_DISTANCE = 50;

/**
 * Whether a swipe can start here: on the item, not the heading's buttons,
 * a field (a slider) or a row that scrolls sideways itself.
 */
function swipeable(target: EventTarget, panel: Element): boolean {
    if (!(target instanceof Element)) return false;
    if (target.closest("header, input, select, textarea, button, a")) {
        return false;
    }
    for (
        let element: Element | null = target;
        element && element !== panel;
        element = element.parentElement
    ) {
        if (element.scrollWidth > element.clientWidth) {
            const { overflowX } = getComputedStyle(element);
            if (overflowX === "auto" || overflowX === "scroll") return false;
        }
    }
    return true;
}

const GLYPHS = {
    close: "M6 6l12 12M18 6L6 18",
    previous: "M15 6l-6 6 6 6",
    next: "M9 6l6 6-6 6",
    play: "M8 5.5v13l10.5-6.5z",
    pause: "M8 5.5v13M16 5.5v13",
} as const;

/** The viewer's controls. */
export function Glyph({ name }: { name: keyof typeof GLYPHS }) {
    return (
        <svg
            viewBox="0 0 24 24"
            fill={name === "play" ? "currentColor" : "none"}
            stroke="currentColor"
            strokeWidth={name === "pause" ? 3 : 2}
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
            focusable="false"
        >
            <path d={GLYPHS[name]} />
        </svg>
    );
}
