"use client";

import {
    Children,
    cloneElement,
    isValidElement,
    useEffect,
    useState,
    type ReactElement,
    type ReactNode,
} from "react";

const HOUR = 60 * 60 * 1000;

/**
 * The index of the first of `times` (each the start of an hour, ISO 8601)
 * that hasn't ended at `now`, kept so `shown` of them still show when
 * there are enough; 0 when every hour has ended or a time can't be read.
 */
export function firstUpcomingHour(
    times: readonly string[],
    shown: number,
    now: number
): number {
    const index = times.findIndex((time) => Date.parse(time) + HOUR > now);
    if (index <= 0) return 0;
    return Math.min(index, Math.max(0, times.length - shown));
}

/**
 * The hourly forecast's list. The page is cached, so the hours it was
 * rendered with may have passed by the time it's shown: the server shows
 * the first `shown` of `times` and renders a few more hidden, and on load
 * this shows the `shown` from the current hour on instead. Without
 * JavaScript, the hours it was rendered with show.
 */
export function UpcomingHours({
    times,
    shown,
    className,
    label,
    children,
}: {
    /** Each item's hour, in order. */
    times: string[];
    shown: number;
    className: string;
    label: string;
    /** One `<li>` per time. */
    children: ReactNode;
}) {
    const [start, setStart] = useState(0);
    useEffect(() => {
        setStart(firstUpcomingHour(times, shown, Date.now()));
    }, [times, shown]);
    return (
        <ol className={className} aria-label={label}>
            {Children.toArray(children).map((item, index) =>
                isValidElement(item)
                    ? cloneElement(item as ReactElement<{ hidden?: boolean }>, {
                          hidden: index < start || index >= start + shown,
                      })
                    : item
            )}
        </ol>
    );
}
