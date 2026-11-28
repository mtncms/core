import type {
    CollectionSlug,
    Field,
    RelationshipField,
    SelectField,
} from "payload";

import type { ResortConditions } from "./data/types.ts";

/** Which season's content the site shows. */
export type Season = "winter" | "summer";

export const SEASONS: readonly Season[] = ["winter", "summer"];

/** When a header navigation item is shown. */
export type ShowIn = "always" | Season;

export interface SeasonSettings {
    /** "auto" follows the data source's season. */
    mode?: "auto" | Season | null;
    winterHomePage?: unknown;
    summerHomePage?: unknown;
    /** Show visitors a season switcher in the footer. */
    switcher?: boolean | null;
}

/**
 * How long after a season ends, while the resort is closed, the site keeps
 * showing it before moving on to the next one.
 */
export const OFF_SEASON_GRACE_DAYS = 14;

export const SEASON_OPTIONS: { value: Season; label: string }[] = [
    { value: "winter", label: "Winter" },
    { value: "summer", label: "Summer" },
];

/** The "Show in" select on the header's navigation items. */
export const showInField: SelectField = {
    name: "showIn",
    type: "select",
    label: "Show in",
    defaultValue: "always",
    options: [
        { label: "Always", value: "always" },
        { label: "Winter only", value: "winter" },
        { label: "Summer only", value: "summer" },
    ],
};

/** Site settings' Seasons group. */
export const seasonSettingsField: Field = {
    name: "seasons",
    type: "group",
    admin: {
        description:
            'Each season can have its own home page. Header navigation items set to "Winter only" or "Summer only" appear in that season.',
    },
    fields: [
        {
            name: "mode",
            type: "select",
            label: "Season",
            defaultValue: "auto",
            options: [
                {
                    label: "Follow the resort's current season",
                    value: "auto",
                },
                { label: "Winter", value: "winter" },
                { label: "Summer", value: "summer" },
            ],
            admin: {
                description: `While the resort is closed between seasons, the site shows the season that just ended for ${OFF_SEASON_GRACE_DAYS} days, then the next one.`,
            },
        },
        {
            type: "row",
            fields: [
                homePageField("winter", "Winter"),
                homePageField("summer", "Summer"),
            ],
        },
        {
            name: "switcher",
            type: "checkbox",
            label: "Show a season switcher in the footer",
            defaultValue: false,
            admin: {
                description:
                    "Lets visitors switch to the other season's header navigation, e.g. to plan a summer trip in winter.",
            },
        },
    ],
};

function homePageField(season: Season, label: string): RelationshipField {
    const field: RelationshipField = {
        name: `${season}HomePage`,
        type: "relationship",
        label: `${label} home page`,
        relationTo: "pages" as CollectionSlug,
        // Only the ID: whether it's published is checked when it's shown.
        maxDepth: 0,
        admin: {
            width: "50%",
            description: "Leave empty to show the winter home page all year.",
        },
    };
    if (season === "summer") return field;
    return {
        ...field,
        // Required here rather than in the database, so deleting the page
        // still works: the site then falls back to the page called "home".
        validate: (value: unknown) =>
            value != null || "Choose the winter home page.",
        defaultValue: async ({ req }) => {
            const { docs } = await req.payload.find({
                collection: "pages" as CollectionSlug,
                where: { slug: { equals: "home" } },
                depth: 0,
                limit: 1,
                req,
                overrideAccess: true,
            });
            return docs[0]?.id;
        },
        admin: {
            ...field.admin,
        },
    };
}

/**
 * The season whose content the site shows, from its settings and (when they
 * say to follow the resort) the data source's current season. While the
 * resort is closed, that's the season that just ended for a while, then the
 * next one; winter when the source can't tell.
 */
export function currentSeason(
    settings: SeasonSettings | null | undefined,
    live:
        | Pick<ResortConditions, "season" | "previousSeason" | "nextSeason">
        | undefined,
    now = new Date()
): Season {
    const mode = settings?.mode;
    if (mode === "winter" || mode === "summer") return mode;
    if (live?.season === "winter" || live?.season === "summer") {
        return live.season;
    }
    const previous = live?.previousSeason;
    // Not quite the resort's date, which doesn't matter over two weeks.
    const graceStart = new Date(now);
    graceStart.setUTCDate(graceStart.getUTCDate() - OFF_SEASON_GRACE_DAYS);
    if (previous && previous.endsOn >= graceStart.toISOString().slice(0, 10)) {
        return previous.season;
    }
    return live?.nextSeason?.season ?? previous?.season ?? "winter";
}

/** The season an item is limited to, if any. */
export function seasonOf(item: object): Season | undefined {
    const showIn = (item as { showIn?: unknown }).showIn;
    return showIn === "winter" || showIn === "summer" ? showIn : undefined;
}

/** Whether any item depends on the season, so it's worth looking up. */
export function isSeasonal(items: readonly object[] | null | undefined) {
    return (items ?? []).some((item) => seasonOf(item) !== undefined);
}

/** The items shown in a season. Items without a setting are always shown. */
export function inSeason<T extends object>(
    items: readonly T[],
    season: Season
): T[] {
    return items.filter((item) => (seasonOf(item) ?? season) === season);
}

/**
 * Where a visitor's season choice is kept: session storage, so it lasts
 * until they close the browser.
 */
export const SEASON_STORAGE_KEY = "mtncms-season";

/**
 * Marks the season switcher's own links to the site's address, which stay
 * as they are while a season is chosen.
 */
export const SEASON_LINK_ATTRIBUTE = "data-mtn-season-link";

/**
 * An inline script for the page's head that applies a visitor's season
 * choice to the header's navigation before the page is painted. Pages stay
 * cached for everyone, since the choice never reaches the server.
 *
 * With `homePaths`, visiting a season's home page chooses that season (the
 * site's own season clears the choice), and while one is chosen, links to
 * the site's address go to its home page instead. Visiting the site's
 * address itself goes back to the site's season.
 */
export function seasonScript({
    season,
    root = "/",
    homePaths,
}: {
    /** The site's season. */
    season: Season;
    /** The site's address in the page's language: "/", or "/fr". */
    root?: string;
    homePaths?: Record<Season, string>;
}): string {
    // Each home page's address, and its season.
    const seasons =
        homePaths &&
        Object.fromEntries(
            Object.entries(homePaths).map(([season, path]) => [path, season])
        );
    // Clicks rather than rewritten links, which React would find don't match
    // the server's markup. Clicks that open a new tab are left alone.
    const choose = seasons
        ? `var p=location.pathname.replace(/\\/+$/,"")||"/",r=${JSON.stringify(root)},m=${JSON.stringify(seasons)},h=${JSON.stringify(homePaths)};if(p===r||m[p]===${JSON.stringify(season)})s.removeItem(k);else if(m.hasOwnProperty(p))s.setItem(k,m[p]);document.addEventListener("click",function(e){var c=s.getItem(k),a=e.target.closest&&e.target.closest('a[href=${JSON.stringify(root)}]:not([${SEASON_LINK_ATTRIBUTE}])');if(!a||!h[c]||e.defaultPrevented||e.button||e.metaKey||e.ctrlKey||e.shiftKey||e.altKey)return;e.preventDefault();location.href=h[c]});`
        : "";
    return `(function(){try{var k=${JSON.stringify(SEASON_STORAGE_KEY)},s=sessionStorage;${choose}var v=s.getItem(k);if(v==="winter"||v==="summer")document.documentElement.setAttribute("data-mtn-season",v)}catch(e){}})();`;
}
