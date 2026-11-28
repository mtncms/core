"use client";

import {
    useEffect,
    useLayoutEffect,
    useRef,
    useState,
    type ComponentProps,
    type ReactNode,
} from "react";

import { createTranslator, type Messages } from "../i18n/translator.ts";

/** Sent to a `GroomedFilter` to press its "Groomed" button. */
const GROOMED_ONLY_EVENT = "mtn-groomed-only";

/**
 * The runs section's "All" and "Groomed" buttons, around its heading and
 * list. CSS hides the runs (and areas) that weren't groomed when
 * "Groomed" is pressed; without JavaScript, every run shows.
 */
export function GroomedFilter({
    groomed,
    heading,
    children,
    messages,
    locale,
}: {
    /** How many runs were groomed. */
    groomed: number;
    heading: ReactNode;
    children: ReactNode;
    messages: Messages<
        | "runs.filterLabel"
        | "runs.filterAll"
        | "runs.filterGroomed"
        | "runs.noneGroomed"
    >;
    locale: string;
}) {
    const t = createTranslator(locale, messages);
    const filter = useRef<HTMLDivElement>(null);
    const [groomedOnly, setGroomedOnly] = useState(false);

    useEffect(() => {
        const element = filter.current;
        if (!element) return;
        const press = () => setGroomedOnly(true);
        element.addEventListener(GROOMED_ONLY_EVENT, press);
        return () => element.removeEventListener(GROOMED_ONLY_EVENT, press);
    }, []);

    return (
        <div
            ref={filter}
            className="mtn-report__filtered"
            data-groomed-only={groomedOnly ? "" : undefined}
        >
            <div className="mtn-report__head">
                {heading}
                <div
                    className="mtn-report__toggle"
                    role="group"
                    aria-label={t("runs.filterLabel")}
                >
                    <button
                        type="button"
                        aria-pressed={!groomedOnly}
                        onClick={() => setGroomedOnly(false)}
                    >
                        {t("runs.filterAll")}
                    </button>
                    <button
                        type="button"
                        aria-pressed={groomedOnly}
                        onClick={() => setGroomedOnly(true)}
                    >
                        {t("runs.filterGroomed", { count: groomed })}
                    </button>
                </div>
            </div>
            {children}
            {groomedOnly && groomed === 0 ? (
                <p className="mtn-muted">{t("runs.noneGroomed")}</p>
            ) : null}
        </div>
    );
}

/**
 * A gauge's link to its section, scrolling there smoothly (unless the
 * visitor prefers reduced motion). The groomed gauge also presses its
 * section's "Groomed" button. Without JavaScript, it's a plain jump link.
 */
export function GaugeLink({
    href,
    groomedOnly = false,
    ...props
}: ComponentProps<"a"> & { href: string; groomedOnly?: boolean }) {
    return (
        <a
            {...props}
            href={href}
            onClick={(event) => {
                // Leave new-tab and new-window clicks to the browser.
                if (
                    event.button !== 0 ||
                    event.metaKey ||
                    event.ctrlKey ||
                    event.shiftKey ||
                    event.altKey
                ) {
                    return;
                }
                const target = document.getElementById(href.slice(1));
                if (!target) return;
                event.preventDefault();
                if (groomedOnly) {
                    target
                        .querySelector(".mtn-report__filtered")
                        ?.dispatchEvent(new Event(GROOMED_ONLY_EVENT));
                }
                const reduceMotion = window.matchMedia(
                    "(prefers-reduced-motion: reduce)"
                ).matches;
                target.scrollIntoView({
                    behavior: reduceMotion ? "auto" : "smooth",
                });
                history.pushState(null, "", href);
            }}
        />
    );
}

/** A CSS time (`160ms`, `0.2s`) in milliseconds; 160 if it isn't one. */
function duration(value: string): number {
    const time = /^\s*([\d.]+)(ms|s)\s*$/.exec(value);
    if (!time) return 160;
    return Number(time[1]) * (time[2] === "s" ? 1000 : 1);
}

/**
 * Long text, cut short with a "Read more" button. Text that fits is shown
 * in full, without one; so is all of it without JavaScript (the styles'
 * `scripting: none`). It's cut short from the server's HTML, with room for
 * the button, so it doesn't change size when the page's JavaScript loads.
 */
export function ReadMore({
    children,
    messages,
}: {
    children: ReactNode;
    messages: Messages<"status.notesReadMore" | "status.notesReadLess">;
}) {
    const content = useRef<HTMLDivElement>(null);
    const [state, setState] = useState<
        "measuring" | "full" | "collapsed" | "expanded"
    >("measuring");

    // The text's height when the button was pressed, to animate from.
    const from = useRef<number | null>(null);

    useEffect(() => {
        const element = content.current;
        if (!element) return;
        // The clamp is a CSS max-height, already on; measure against it.
        const overflows = element.scrollHeight > element.clientHeight + 1;
        setState(overflows ? "collapsed" : "full");
    }, []);

    // Slides the text open or shut from the height it had, the fade
    // drawing back as it opens and returning as it closes.
    useLayoutEffect(() => {
        const element = content.current;
        const start = from.current;
        from.current = null;
        if (!element || start === null) return;
        if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
        const end = element.getBoundingClientRect().height;
        if (Math.abs(end - start) < 1) return;
        const style = getComputedStyle(element);
        const fade = `${parseFloat(style.fontSize) * 5}px`;
        const opening = state === "expanded";
        element.dataset.animating = "";
        const animation = element.animate(
            [
                {
                    height: `${start}px`,
                    "--mtn-more-fade": opening ? fade : "0px",
                },
                {
                    height: `${end}px`,
                    "--mtn-more-fade": opening ? "0px" : fade,
                },
            ],
            {
                duration:
                    duration(style.getPropertyValue("--mtn-duration")) * 2,
                easing: style.getPropertyValue("--mtn-ease").trim() || "ease",
            }
        );
        animation.onfinish = () => delete element.dataset.animating;
        return () => {
            animation.cancel();
            delete element.dataset.animating;
        };
    }, [state]);

    return (
        <>
            <div
                ref={content}
                className="mtn-report__more"
                data-clamped={
                    state === "measuring" || state === "collapsed"
                        ? ""
                        : undefined
                }
            >
                {children}
            </div>
            {state !== "full" ? (
                <button
                    type="button"
                    className="mtn-report__more-button"
                    data-measuring={state === "measuring" ? "" : undefined}
                    aria-expanded={state === "expanded"}
                    onClick={() => {
                        from.current =
                            content.current?.getBoundingClientRect().height ??
                            null;
                        setState(
                            state === "expanded" ? "collapsed" : "expanded"
                        );
                    }}
                >
                    {
                        messages[
                            state === "expanded"
                                ? "status.notesReadLess"
                                : "status.notesReadMore"
                        ]
                    }
                </button>
            ) : null}
        </>
    );
}
