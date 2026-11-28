"use client";

import { useEffect, useState, type ReactNode } from "react";

import {
    SEASON_LINK_ATTRIBUTE,
    SEASON_STORAGE_KEY,
    SEASONS,
    type Season,
} from "../seasons.ts";

/**
 * Winter and summer choices for the header's navigation, remembered until
 * the visitor closes the browser (see `seasonScript()`, which applies the
 * choice on each page load). With `homePaths` they're links to each
 * season's home page: the site's address for the site's season, the
 * other's own address. Without, they're buttons.
 */
export function SeasonSwitcher({
    season: siteSeason,
    root = "/",
    homePaths,
    icons,
    label,
    labels,
}: {
    season: Season;
    /** The site's address in the page's language. */
    root?: string;
    homePaths?: Record<Season, string>;
    /** The group's name, e.g. "Season". */
    label: string;
    /** Each season's name, in the page's language. */
    labels: Record<Season, string>;
    /**
     * Shown before each season's label. Drawn by the server, so the icon
     * set stays out of the client bundle.
     */
    icons?: Record<Season, ReactNode>;
}) {
    const [season, setSeason] = useState(siteSeason);

    // The head script may already have applied a stored choice.
    useEffect(() => {
        const shown = document.documentElement.dataset.mtnSeason;
        if (shown === "winter" || shown === "summer") setSeason(shown);
    }, []);

    const choose = (next: Season) => {
        document.documentElement.dataset.mtnSeason = next;
        setSeason(next);
        try {
            if (next === siteSeason) {
                sessionStorage.removeItem(SEASON_STORAGE_KEY);
            } else {
                sessionStorage.setItem(SEASON_STORAGE_KEY, next);
            }
        } catch {
            // Storage blocked: the choice lasts until the next page.
        }
    };

    return (
        <div className="mtn-season-switcher" role="group" aria-label={label}>
            {SEASONS.map((value) => {
                const content = (
                    <>
                        {icons?.[value]}
                        {labels[value]}
                    </>
                );
                return homePaths ? (
                    <a
                        key={value}
                        href={value === siteSeason ? root : homePaths[value]}
                        aria-current={value === season ? "true" : undefined}
                        {...{ [SEASON_LINK_ATTRIBUTE]: "" }}
                    >
                        {content}
                    </a>
                ) : (
                    <button
                        key={value}
                        type="button"
                        aria-pressed={value === season}
                        onClick={() => choose(value)}
                    >
                        {content}
                    </button>
                );
            })}
        </div>
    );
}
