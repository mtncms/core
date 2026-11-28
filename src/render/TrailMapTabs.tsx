"use client";

import { useId, useRef, useState, type ReactNode } from "react";

export interface TrailMapTab {
    key: string;
    label: string;
}

/**
 * Trail maps one after another, which small screens show one at a time
 * with buttons to switch between them: a map takes the touches that would
 * scroll the page, so a page of them is hard to get past. Wider screens
 * show them all, and CSS hides the buttons.
 */
export function TrailMapTabs({
    tabs,
    label,
    children,
}: {
    tabs: TrailMapTab[];
    /** The buttons' group name, e.g. "Trail maps". */
    label: string;
    /** Each tab's map, in the same order. */
    children: ReactNode[];
}) {
    const id = useId();
    const tabsRef = useRef<HTMLDivElement>(null);
    const [selected, setSelected] = useState(0);

    // The buttons at the top of the screen, under the header when it stays
    // in view, so the chosen map fills the rest of it.
    const choose = (index: number) => {
        setSelected(index);
        const tabs = tabsRef.current;
        if (!tabs) return;
        const group = document.querySelector<HTMLElement>(".mtn-masthead");
        const header = group?.querySelector<HTMLElement>(".mtn-header");
        const position = group && getComputedStyle(group).position;
        const covered =
            header && (position === "sticky" || position === "fixed")
                ? header.offsetHeight
                : 0;
        const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
        window.scrollTo({
            top:
                tabs.getBoundingClientRect().top +
                window.scrollY -
                covered -
                12,
            behavior: reduce ? "auto" : "smooth",
        });
    };

    return (
        <div className="mtn-trail-maps">
            <div
                ref={tabsRef}
                className="mtn-container mtn-trail-maps__tabs"
                hidden={tabs.length < 2}
            >
                <div role="group" aria-label={label}>
                    {tabs.map((tab, index) => (
                        <button
                            key={tab.key}
                            type="button"
                            aria-pressed={index === selected}
                            aria-controls={`${id}-${index}`}
                            onClick={() => choose(index)}
                        >
                            {tab.label}
                        </button>
                    ))}
                </div>
            </div>
            {children.map((child, index) => (
                <div
                    key={tabs[index].key}
                    id={`${id}-${index}`}
                    className="mtn-trail-maps__panel"
                    data-selected={index === selected || undefined}
                >
                    {child}
                </div>
            ))}
        </div>
    );
}
