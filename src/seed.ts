import type { CollectionSlug, Payload } from "payload";

import { snowReportSections } from "./blocks/live.ts";
import { ORIGINAL_ONLY_CONTEXT } from "./collections/media.ts";
import { supportsAmenities } from "./data/entities.ts";
import { guessCurrency } from "./fields/prices.ts";
import {
    hasCapability,
    type DataSource,
    type ResortData,
    type ResortInfo,
    type TerrainPark,
    type TrailMap,
    type Webcam,
} from "./data/types.ts";
import {
    getOptions,
    resortOptions,
    resortData,
    type Resort,
    type Terrain,
} from "./options.ts";
import { syncAmenities, type ExistingAmenity } from "./amenities.ts";
import { revalidateWholeSite, SKIP_REVALIDATE } from "./revalidate.ts";
import { FOOTER, HEADER, saveSettings, SITE_SETTINGS } from "./settings.ts";
import { COUNTRIES, DEFAULT_THRESHOLDS } from "./render/powderAlertSignup.ts";
import { inSpan } from "./telemetry.ts";

export interface SeedResult {
    seeded: boolean;
    pages: string[];
    amenities: number;
}

interface StarterPage {
    title: string;
    slug: string;
    layout: Record<string, unknown>[];
    /** Drafts are ready to publish once there's content to show. */
    draft?: boolean;
}

export interface StarterSiteData {
    resort: ResortInfo;
    trailMaps: TrailMap[];
    webcams: Webcam[];
    terrainParks: TerrainPark[];
    /** The site's amenities, for the dining, lodging and retail pages. */
    amenities: StarterAmenity[];
    /** Whether guests can sign up for text alerts, on a page of their own. */
    powderAlerts: boolean;
    /** Defaults to "mountain". */
    terrain?: Terrain;
    /** The home page hero's photo, a media document's ID. */
    heroImage?: string | number;
}

/** How the starter site refers to the resort: the mountain or the hill. */
export function terrainWords(terrain: Terrain = "mountain") {
    const name = terrain.charAt(0).toUpperCase() + terrain.slice(1);
    return {
        /** "the mountain" */
        the: `the ${terrain}`,
        /** "The mountain", the navigation's menu. */
        title: `The ${terrain}`,
        report: `${name} Report`,
        reportSlug: `${terrain}-report`,
    };
}

export interface StarterAmenity {
    id: string | number;
    title: string;
    /** Its amenity's category. */
    category: string;
}

/**
 * The pages that list amenities, by their amenities' categories. A kind with
 * fewer amenities than its page needs has none: the navigation links to its
 * one amenity, if there is one. Dining has a page for even one.
 */
const AMENITY_PAGES = [
    {
        title: "Dining",
        slug: "dining",
        categories: ["restaurant", "coffee", "bar"],
        minAmenities: 1,
    },
    {
        title: "Lodging",
        slug: "lodging",
        categories: ["hotel"],
        minAmenities: 2,
    },
    {
        title: "Retail",
        slug: "retail",
        categories: ["retail"],
        minAmenities: 2,
    },
] as const;

function amenitiesFor(
    kind: (typeof AMENITY_PAGES)[number],
    amenities: StarterAmenity[]
): StarterAmenity[] {
    return amenities.filter((amenity) =>
        (kind.categories as readonly string[]).includes(amenity.category)
    );
}

/**
 * Stands in for the resort's details on a site without live data, until
 * editors change them in Site settings.
 */
const PLACEHOLDER_RESORT: ResortInfo = {
    name: "Your Resort",
    timezone: "UTC",
    units: "imperial",
};

/**
 * Creates the starter site from the resort's live data: a home page, a page
 * for each kind of live data the source provides, a page for each amenity,
 * the navigation and the site settings. Does nothing if any page exists, so
 * it never overwrites an editor's work. For `resort`, or the site's one
 * resort.
 */
export async function seedSite(
    payload: Payload,
    options: { resort?: Resort } = {}
): Promise<SeedResult> {
    const live = await resortData({
        payload,
        resort: options.resort,
        job: true,
    });
    // What's read and created is the resort's. One context for every
    // write, so their hooks share what they look up; the cache is cleared
    // once, when the site's made, rather than on each write.
    const scope = resortOptions(live.resort);
    scope.context[SKIP_REVALIDATE] = true;
    const { totalDocs } = await payload.count({
        overrideAccess: true,
        collection: "pages",
        ...scope,
    });
    if (totalDocs > 0) {
        return { seeded: false, pages: [], amenities: 0 };
    }

    const { source, data } = live;
    const [resort, trailMaps, webcams, terrainParks, powderAlerts] =
        await Promise.all([
            source.connected === false ? PLACEHOLDER_RESORT : data.getResort(),
            hasCapability(source, "trailMaps") ? data.getTrailMaps() : [],
            hasCapability(source, "webcams") ? data.getWebcams() : [],
            hasCapability(source, "terrainParks") ? data.getTerrainParks() : [],
            hasCapability(source, "powderAlerts")
                ? data.getPowderAlerts()
                : null,
        ]);

    const amenities = supportsAmenities(source)
        ? await starterAmenities(payload, live.resort, data)
        : [];

    const { imageCollection } = getOptions(payload.config);
    const terrain = live.resort.terrain ?? getOptions(payload.config).terrain;
    const words = terrainWords(terrain);
    const heroImage = await uploadHeroImage(payload, imageCollection, scope);
    const pages = starterPages(source, {
        resort,
        trailMaps,
        webcams,
        terrainParks,
        amenities,
        powderAlerts: powderAlerts?.offered === true,
        terrain,
        heroImage,
    });
    // Pages link to each other by ID, so each is created after the pages
    // it links to.
    const ids = new Map<string, string | number>();
    for (const { draft, ...page } of linkedPagesFirst(pages)) {
        const created = await payload.create({
            overrideAccess: true,
            collection: "pages",
            data: loose({
                ...page,
                layout: page.layout.map((block) => linkPages(block, ids)),
                _status: draft ? "draft" : "published",
            }),
            draft,
            ...scope,
        });
        ids.set(page.slug, created.id);
    }

    await payload.create({
        overrideAccess: true,
        collection: "news" as CollectionSlug,
        data: loose({
            ...starterNewsArticle(resort.name),
            publishedAt: new Date().toISOString(),
            _status: "published",
        }),
        ...scope,
    });
    // Examples for the tickets and lessons pages, in the order they're
    // listed.
    for (const [collection, docs] of [
        ["products", starterProducts()],
        ["programs", starterPrograms()],
    ] as const) {
        for (const doc of docs) {
            await payload.create({
                overrideAccess: true,
                collection: collection as CollectionSlug,
                data: loose({ ...doc, _status: "published" }),
                ...scope,
            });
        }
    }

    await saveSettings(
        { payload, resort: live.resort },
        SITE_SETTINGS,
        loose({
            siteName: resort.name,
            timezone: resort.timezone,
            currency: guessCurrency(resort),
            seasons: { winterHomePage: ids.get("home") },
            theme: { colorStyle: "accent", darkMode: "device" },
        })
    );

    const navigation = starterNavigation(pages, ids, { amenities, terrain });
    const conditionsPage = ids.get(words.reportSlug);
    const hoursPage = ids.get("hours");
    await saveSettings(
        { payload, resort: live.resort },
        HEADER,
        loose({
            navItems: navigation.header,
            ...(navigation.cta ? { cta: navigation.cta } : {}),
            ...(hasCapability(source, "conditions")
                ? {
                      statusBar: {
                          link: conditionsPage
                              ? {
                                    label: words.report,
                                    type: "reference",
                                    reference: {
                                        relationTo: "pages",
                                        value: conditionsPage,
                                    },
                                }
                              : undefined,
                          ...(hoursPage
                              ? {
                                    hoursLink: {
                                        type: "reference",
                                        reference: {
                                            relationTo: "pages",
                                            value: hoursPage,
                                        },
                                    },
                                }
                              : {}),
                      },
                  }
                : {}),
        })
    );
    await saveSettings({ payload, resort: live.resort }, FOOTER, {
        navItems: navigation.footer,
    });
    await revalidateWholeSite({ payload, resort: live.resort });

    payload.logger.info(
        `MtnCMS: created ${pages.length} starter pages and ${amenities.length} amenities for ${resort.name}`
    );
    return {
        seeded: true,
        pages: pages.map((page) => page.slug),
        amenities: amenities.length,
    };
}

/**
 * Creates a page for each amenity, published straight away since a new
 * site starts full, and returns them with their amenities' categories.
 */
async function starterAmenities(
    payload: Payload,
    resort: Resort,
    data: ResortData
): Promise<StarterAmenity[]> {
    await syncAmenities(payload, { status: "published", resort });
    const [amenities, { docs }] = await Promise.all([
        data.getAmenities(),
        payload.find({
            overrideAccess: true,
            collection: "amenities" as CollectionSlug,
            pagination: false,
            depth: 0,
            ...resortOptions(resort),
        }),
    ]);
    const categories = new Map(
        amenities.map((amenity) => [amenity.id, amenity.category])
    );
    return (
        docs as unknown as (ExistingAmenity & { id: string | number })[]
    ).flatMap(({ id, title, amenity }) => {
        const category = categories.get(amenity);
        return category ? [{ id, title, category }] : [];
    });
}

/**
 * A published news article, so the home page's news isn't empty. Its text is
 * an example for editors to replace.
 */
export function starterNewsArticle(resortName: string): {
    title: string;
    slug: string;
    excerpt: string;
    content: unknown;
} {
    return {
        title: `Welcome to the new ${resortName} website`,
        slug: "welcome",
        excerpt: "Everything you need to plan your visit, in one place.",
        content: richText(
            `Welcome to the new ${resortName} website. Check conditions, buy tickets, book lessons and rentals, and plan your visit, all from your phone.`,
            "See you on the slopes."
        ),
    };
}

/**
 * Marks a starter product or program as a sample, in its title, summary and
 * price note, so it's plain on the site that it's there to be replaced.
 */
function sample(doc: Record<string, unknown>): Record<string, unknown> {
    return {
        ...doc,
        title: `${doc.title} (sample)`,
        summary: `Sample: ${doc.summary}`,
        priceNote: "Sample prices",
    };
}

/** Sample lift tickets, passes, packages and rentals, for editors to replace. */
export function starterProducts(): Record<string, unknown>[] {
    const prices = (adult: number, child: number) => [
        { label: "Adult", amount: adult },
        { label: "Child (6–12)", amount: child },
        { label: "Child (5 and under)", amount: 0 },
    ];
    return [
        {
            title: "Full-day lift ticket",
            category: "lift_ticket",
            summary: "A day of skiing and riding, from first chair to last.",
            prices: prices(89, 59),
            pricesVary: true,
        },
        {
            title: "Half-day lift ticket",
            category: "lift_ticket",
            summary: "Valid from noon to close.",
            prices: prices(69, 45),
            pricesVary: true,
        },
        {
            title: "Season pass",
            category: "season_pass",
            badge: "Best value",
            summary: "Unlimited days, all season long.",
            prices: prices(599, 299),
            features: [
                { text: "Unlimited skiing and riding all season" },
                { text: "10% off lessons and rentals" },
                { text: "Discounted tickets for friends" },
            ],
        },
        {
            title: "Learn to ski package",
            category: "package",
            summary: "Everything a first-timer needs for their first day.",
            prices: [{ amount: 149 }],
            features: [
                { text: "Beginner lift ticket" },
                { text: "Group lesson" },
                { text: "Ski or snowboard rental" },
            ],
        },
        {
            title: "Standard rental",
            category: "rental",
            summary: "A reliable setup for your first days on snow and beyond.",
            prices: [
                { label: "Adult", amount: 55 },
                { label: "Child (6–12)", amount: 39 },
            ],
            priceUnit: "day",
            features: [
                { text: "Skis or a snowboard" },
                { text: "Boots, and poles for skiers" },
                { text: "Fitted by our technicians" },
            ],
        },
        {
            title: "Performance rental",
            category: "rental",
            summary: "Newer, higher-end gear for confident skiers and riders.",
            prices: [{ amount: 75 }],
            priceUnit: "day",
            features: [
                { text: "This season's skis or snowboards" },
                { text: "Boots, and poles for skiers" },
                { text: "Swap your gear at any time" },
            ],
        },
    ].map(sample);
}

/** Sample lessons, for editors to replace. */
export function starterPrograms(): Record<string, unknown>[] {
    return [
        {
            title: "Group lesson",
            category: "lesson",
            season: "winter",
            sports: ["ski", "snowboard"],
            levels: ["first_time", "beginner", "intermediate"],
            duration: "2 hours",
            summary: "Learn with a small group at your level.",
            prices: [{ amount: 79 }],
        },
        {
            title: "Private lesson",
            category: "lesson",
            season: "winter",
            sports: ["ski", "snowboard"],
            duration: "Half day",
            summary: "An instructor all to yourself, for any level.",
            prices: [{ amount: 299 }],
        },
    ].map(sample);
}

type RichTextPart = string | { heading: string } | { list: string[] };

/** Rich text of paragraphs, headings and bulleted lists, in Lexical's format. */
function richText(...parts: RichTextPart[]) {
    const node = { format: "", indent: 0, version: 1, direction: "ltr" };
    const text = (value: string) => ({
        type: "text",
        text: value,
        format: 0,
        detail: 0,
        mode: "normal",
        style: "",
        version: 1,
    });
    const block = (part: RichTextPart) => {
        if (typeof part === "string") {
            return {
                ...node,
                type: "paragraph",
                textFormat: 0,
                textStyle: "",
                children: [text(part)],
            };
        }
        if ("heading" in part) {
            return {
                ...node,
                type: "heading",
                tag: "h2",
                children: [text(part.heading)],
            };
        }
        return {
            ...node,
            type: "list",
            listType: "bullet",
            tag: "ul",
            start: 1,
            children: part.list.map((item, index) => ({
                ...node,
                type: "listitem",
                value: index + 1,
                children: [text(item)],
            })),
        };
    };
    return { root: { ...node, type: "root", children: parts.map(block) } };
}

/** The powder alerts block with the amounts and countries a new one has. */
const powderAlertsBlock = {
    blockType: "mtnPowderAlerts",
    thresholds: DEFAULT_THRESHOLDS,
    countries: COUNTRIES.map((country) => country.iso),
};

/** The starter pages, limited to what the data source can fill. */
export function starterPages(
    source: Pick<DataSource, "capabilities" | "widgets">,
    {
        resort,
        trailMaps,
        terrainParks,
        amenities,
        powderAlerts,
        terrain,
        heroImage,
    }: StarterSiteData
): StarterPage[] {
    const words = terrainWords(terrain);
    const widgets = Boolean(source.widgets);
    const conditions = hasCapability(source, "conditions");

    const hasTrailMap = widgets && trailMaps.length > 0;

    // The things visitors look for most, in order. The conditions card
    // in the hero leads to the report and webcams.
    const tiles = [
        ["Tickets & Passes", "ticket", "tickets-passes"],
        ["Hours of Operation", "clock", "hours"],
        ["Trail Map", "map", "trail-map"],
        ["Lessons & Rentals", "lessons", "lessons-rentals"],
    ] as const;

    const pages: StarterPage[] = [
        {
            title: "Home",
            slug: "home",
            layout: [
                {
                    blockType: "hero",
                    heading: resort.name,
                    ...(heroImage ? { image: heroImage } : {}),
                    ...(conditions
                        ? {
                              showConditions: true,
                              conditionsLink: starterPageLink(
                                  "Full Report",
                                  words.reportSlug
                              ),
                              webcamsLink: starterPageLink(
                                  "Webcams",
                                  "webcams"
                              ),
                          }
                        : {}),
                },
                {
                    blockType: "quickLinks",
                    // In the hero's band, under the photo
                    tone: "header",
                    items: tiles.map(([label, icon, slug]) => ({
                        ...starterPageLink(label, slug),
                        icon,
                    })),
                },
                {
                    blockType: "newsFeed",
                    heading: "Latest News",
                    limit: 3,
                },
                {
                    blockType: "eventsList",
                    heading: "Upcoming Events",
                    limit: 3,
                },
            ],
        },
    ];

    // The mountain. The snow report shows the sections the source can
    // fill; without any, text for editors to replace.
    pages.push({
        title: words.report,
        slug: words.reportSlug,
        layout: [
            intro(words.report),
            snowReportSections(source).length > 0
                ? {
                      blockType: "mtnSnowReport",
                      season: "auto",
                      webcamsLink: starterPageLink("Webcams", "webcams"),
                      parksLink: starterPageLink(
                          "Terrain Parks",
                          "terrain-parks"
                      ),
                  }
                : {
                      blockType: "content",
                      richText: placeholderText.report(words.the),
                  },
            // The powder alerts sign-up, inline, where the resort has them
            ...(powderAlerts
                ? [
                      {
                          ...powderAlertsBlock,
                          tone: "surface",
                          heading: "Never Miss a Powder Day",
                          body: "Get a text when fresh snow falls.",
                      },
                  ]
                : []),
        ],
    });
    // Without the source's maps, just the page's header: editors add a Trail
    // map block with their uploaded map. An empty one wouldn't validate.
    const trailMapTitle =
        hasTrailMap && trailMaps.length > 1 ? "Trail Maps" : "Trail Map";
    pages.push({
        title: trailMapTitle,
        slug: "trail-map",
        layout: [
            intro(trailMapTitle),
            ...(hasTrailMap
                ? trailMaps.map((map) => ({
                      blockType: "mtnTrailMap",
                      trailMap: map.id,
                  }))
                : []),
        ],
    });
    if (terrainParks.length > 0) {
        pages.push({
            title: "Terrain Parks",
            slug: "terrain-parks",
            layout: [
                intro("Terrain Parks"),
                {
                    blockType: "mtnHighlights",
                    kind: "terrain_park",
                    // The resort's parks, in the snow report's order.
                    items: [...terrainParks]
                        .sort(
                            (a, b) =>
                                (a.areaOrder ?? Infinity) -
                                (b.areaOrder ?? Infinity)
                        )
                        .map((park) => ({ entity: park.id })),
                },
            ],
        });
    }
    // Every camera, so new ones show up on their own. Without any yet,
    // editors add cameras by their image addresses.
    pages.push({
        title: "Webcams",
        slug: "webcams",
        layout: [intro("Webcams"), { blockType: "mtnWebcam" }],
    });
    // Without the source's hours, text for editors to replace.
    pages.push({
        title: "Hours of Operation",
        slug: "hours",
        layout: [
            intro("Hours of Operation"),
            hasCapability(source, "hours")
                ? { blockType: "mtnHours" }
                : { blockType: "content", richText: placeholderText.hours() },
        ],
    });
    pages.push({
        title: "Safety",
        slug: "safety",
        layout: [
            intro("Safety"),
            {
                blockType: "content",
                richText: placeholderText.safety(words.the),
            },
        ],
    });

    // Tickets, lessons and planning
    pages.push(
        {
            title: "Tickets & Passes",
            slug: "tickets-passes",
            layout: [
                intro("Tickets & Passes"),
                ...[
                    ["Lift Tickets", "lift_ticket"],
                    ["Season Passes", "season_pass"],
                    ["Packages", "package"],
                ].map(([heading, category]) => ({
                    blockType: "pricingTable",
                    heading,
                    category,
                })),
            ],
        },
        {
            title: "Lessons & Rentals",
            slug: "lessons-rentals",
            layout: [
                intro("Lessons & Rentals"),
                ...[
                    { heading: "Lessons", category: "lesson" },
                    { heading: "Kids' Programs", audience: "kids" },
                    { heading: "Camps and Clinics", category: "camp" },
                ].map((list) => ({ blockType: "programsList", ...list })),
                {
                    blockType: "pricingTable",
                    heading: "Rentals",
                    category: "rental",
                },
            ],
        },
        {
            title: "Getting Here",
            slug: "getting-here",
            layout: [
                intro("Getting Here"),
                {
                    blockType: "contactDetails",
                    heading: "Find Us",
                    showDirections: true,
                },
                ...(hasCapability(source, "parkingLots")
                    ? [
                          {
                              blockType: "mtnParkingStatus",
                              heading: "Parking Lots",
                          },
                      ]
                    : []),
            ],
        }
    );
    for (const kind of AMENITY_PAGES) {
        if (amenitiesFor(kind, amenities).length < kind.minAmenities) continue;
        pages.push({
            title: kind.title,
            slug: kind.slug,
            layout: [
                intro(kind.title),
                {
                    blockType: "amenitiesDirectory",
                    categories: [...kind.categories],
                },
            ],
        });
    }
    pages.push({
        title: "Events",
        slug: "events",
        layout: [intro("Events"), { blockType: "eventsList", limit: 30 }],
    });

    // News and more
    pages.push({
        title: "News",
        slug: "news",
        layout: [
            intro("News"),
            { blockType: "newsFeed", heading: "", limit: 30 },
        ],
    });
    if (powderAlerts) {
        pages.push({
            title: "Powder Alerts",
            slug: "powder-alerts",
            layout: [intro("Powder Alerts"), powderAlertsBlock],
        });
    }
    pages.push({
        title: "Jobs",
        slug: "jobs",
        layout: [
            intro("Jobs"),
            { blockType: "jobsList", heading: "Open Positions" },
        ],
    });

    return pages;
}

/** An inner page's heading: a page header without an image, on the nav color. */
function intro(heading: string) {
    return { blockType: "pageHeader", tone: "header", heading };
}

/**
 * The site's navigation, organized the way most resort sites are: the
 * mountain, tickets, lessons and planning, with a Tickets button.
 * The footer repeats it in columns, with news and more. A kind of amenity
 * with no page of its own links to its one amenity; a hotel by its name.
 */
export function starterNavigation(
    pages: StarterPage[],
    ids: Map<string, string | number>,
    {
        amenities = [],
        terrain,
    }: { amenities?: StarterAmenity[]; terrain?: Terrain } = {}
): {
    header: Record<string, unknown>[];
    footer: Record<string, unknown>[];
    cta: Record<string, unknown> | undefined;
} {
    // The header can leave out a page for the other season; the footer
    // shows them all. Drafts wait until editors publish them.
    const link = (slug: string, label?: string, seasonal = false) => {
        const page = pages.find((page) => page.slug === slug);
        const id = ids.get(slug);
        if (page?.draft) return [];
        if (page && id !== undefined) {
            const winter = seasonal && WINTER_PAGES.has(slug);
            return [
                {
                    label: label ?? page.title,
                    type: "reference",
                    reference: { relationTo: "pages", value: id },
                    ...(winter ? { showIn: "winter" } : {}),
                },
            ];
        }
        const kind = AMENITY_PAGES.find((kind) => kind.slug === slug);
        const only = kind ? amenitiesFor(kind, amenities) : [];
        return kind && only.length === 1
            ? [
                  {
                      label:
                          label ??
                          (kind.slug === "lodging"
                              ? only[0].title
                              : kind.title),
                      type: "reference",
                      reference: { relationTo: "amenities", value: only[0].id },
                  },
              ]
            : [];
    };
    const menu = (label: string, slugs: string[], seasonal = false) => {
        const children = slugs.flatMap((slug) =>
            link(slug, undefined, seasonal)
        );
        return children.length ? [{ label, type: "menu", children }] : [];
    };
    const words = terrainWords(terrain);
    const mountain = [
        words.reportSlug,
        "webcams",
        "trail-map",
        "hours",
        "terrain-parks",
        "safety",
    ];
    const plan = [
        ...AMENITY_PAGES.map((kind) => kind.slug),
        "events",
        "news",
        "getting-here",
    ];
    return {
        header: titleCased([
            ...menu(words.title, mountain, true),
            ...link("tickets-passes"),
            ...link("lessons-rentals"),
            ...menu("Plan your visit", plan),
        ]),
        footer: titleCased([
            ...menu(words.title, mountain),
            ...menu("Plan your visit", [
                "tickets-passes",
                "lessons-rentals",
                ...plan,
            ]),
            ...menu("More", ["powder-alerts", "jobs"]),
        ]),
        cta: link("tickets-passes", "Tickets")[0],
    };
}

/** Pages the header links to only in winter. */
const WINTER_PAGES = new Set(["terrain-parks"]);

/** Words a title leaves lowercase, unless one starts or ends it. */
const MINOR_WORDS = new Set([
    "a",
    "an",
    "and",
    "as",
    "at",
    "but",
    "by",
    "for",
    "in",
    "of",
    "on",
    "or",
    "the",
    "to",
]);

/** "Plan your visit" as "Plan Your Visit". */
export function titleCase(text: string): string {
    const words = text.split(" ");
    return words
        .map((word, index) =>
            index > 0 &&
            index < words.length - 1 &&
            MINOR_WORDS.has(word.toLowerCase())
                ? word.toLowerCase()
                : word.charAt(0).toUpperCase() + word.slice(1)
        )
        .join(" ");
}

/**
 * Navigation items and their menus' links, labeled in title case like
 * most resorts' sites. Amenities keep their names as they're written.
 */
function titleCased(
    items: Record<string, unknown>[]
): Record<string, unknown>[] {
    return items.map((item) => ({
        ...item,
        label:
            (item.reference as { relationTo?: unknown } | undefined)
                ?.relationTo === "amenities"
                ? item.label
                : titleCase(String(item.label)),
        ...(Array.isArray(item.children)
            ? { children: titleCased(item.children) }
            : {}),
    }));
}

/** Examples of the starter pages' text, for editors to replace. */
const placeholderText = {
    /** The report, when the source has no conditions to show. */
    report: (the: string) =>
        richText(
            `We update conditions every morning before the lifts open, and again through the day as things change.`,
            { heading: "Today" },
            {
                list: [
                    "New snow overnight: —",
                    "Base depth: —",
                    "Lifts open: —",
                    "Trails open: —",
                ],
            },
            `Conditions on ${the} can change quickly. Check back before you head out, and follow the signs and closures on the slopes.`
        ),
    /** The hours page, when the source has no hours to show. */
    hours: () =>
        richText(
            { heading: "Lifts" },
            {
                list: [
                    "Monday–Friday: 9:00 AM – 4:00 PM",
                    "Saturday, Sunday and holidays: 8:30 AM – 4:00 PM",
                    "Night skiing, Thursday–Saturday: 4:00 PM – 9:00 PM",
                ],
            },
            { heading: "Ticket office and rentals" },
            {
                list: [
                    "Opens 30 minutes before the lifts",
                    "Rentals close one hour before the lifts",
                ],
            },
            "Hours depend on the weather and conditions, and can change through the season."
        ),
    /** The safety page. */
    safety: (the: string) =>
        richText(
            `Everyone on ${the} shares responsibility for a safe day. Know the code, ski and ride in control, and look out for the people around you.`,
            { heading: "Know the code" },
            {
                list: [
                    "Always stay in control, and be able to stop or avoid other people or objects.",
                    "People ahead of you have the right of way. It's your responsibility to avoid them.",
                    "Stop only where you're visible from above and don't block a trail.",
                    "Look uphill and yield to others when starting downhill or merging onto a trail.",
                    "Use devices to help prevent runaway equipment.",
                    "Observe all signs and warnings, and keep off closed trails and areas.",
                    "Know how to load, ride and unload the lifts safely. Ask a lift attendant if you need help.",
                ],
            },
            { heading: "Helmets" },
            "We recommend a helmet for everyone, at any age or ability. Helmets are available at the rental shop.",
            { heading: "Ski patrol" },
            "If you see an accident or someone who needs help, tell any lift attendant or employee, who will call ski patrol. Stay with the injured person and mark the spot by crossing a pair of skis or a snowboard uphill of them."
        ),
};

/**
 * A block's link to another starter page. Pages don't have IDs yet when
 * they're planned, so the link names the page's slug; `linkPages()` swaps
 * in its ID when the page is created.
 */
export function starterPageLink(label: string, slug: string) {
    return { label, type: "reference", page: slug };
}

/** A starter block's fields that hold lists of links, and single links. */
const LINK_LISTS = ["links", "items"];
const LINKS = ["conditionsLink", "webcamsLink", "parksLink", "link"];

/** The slugs of the starter pages a starter block links to. */
function linkedSlugs(block: Record<string, unknown>): string[] {
    const links = [
        ...LINK_LISTS.flatMap((name) =>
            Array.isArray(block[name])
                ? (block[name] as Record<string, unknown>[])
                : []
        ),
        ...LINKS.flatMap((name) =>
            block[name] ? [block[name] as Record<string, unknown>] : []
        ),
    ];
    return links.flatMap(({ page }) =>
        typeof page === "string" ? [page] : []
    );
}

/**
 * The starter pages in an order that creates each one after the pages it
 * links to, so the links can name their IDs. Pages that link to each other
 * keep their order, and the earlier one's link goes.
 */
export function linkedPagesFirst(pages: StarterPage[]): StarterPage[] {
    const ordered: StarterPage[] = [];
    let remaining = pages;
    while (remaining.length > 0) {
        const waiting = new Set(remaining.map((page) => page.slug));
        const ready = remaining.filter((page) =>
            page.layout
                .flatMap(linkedSlugs)
                .every((slug) => slug === page.slug || !waiting.has(slug))
        );
        const next = ready.length > 0 ? ready : remaining.slice(0, 1);
        ordered.push(...next);
        remaining = remaining.filter((page) => !next.includes(page));
    }
    return ordered;
}

/**
 * A starter block with its links to other starter pages (`page` slugs)
 * turned into references by ID. Links to pages that weren't created go.
 */
function linkPages(
    block: Record<string, unknown>,
    ids: Map<string, string | number>
): Record<string, unknown> {
    const resolve = ({ page, ...link }: Record<string, unknown>) => {
        if (typeof page !== "string") return link;
        const id = ids.get(page);
        return id === undefined
            ? undefined
            : { ...link, reference: { relationTo: "pages", value: id } };
    };
    const linked = { ...block };
    for (const name of LINK_LISTS) {
        const list = block[name];
        if (Array.isArray(list)) {
            linked[name] = (list as Record<string, unknown>[]).flatMap(
                (link) => resolve(link) ?? []
            );
        }
    }
    for (const name of LINKS) {
        const single = block[name] as Record<string, unknown> | undefined;
        if (single) linked[name] = resolve(single);
    }
    return linked;
}

/**
 * A site's generated Payload types describe its own collections, which this
 * package can't know, so seed data is passed through untyped. The shapes
 * match the collections and globals this plugin defines.
 */
function loose(data: Record<string, unknown>): never {
    return data as never;
}

/**
 * A sample mountain photo for the home page's hero, until the resort adds
 * its own: the 2400px original only, without the resized copies.
 */
async function uploadHeroImage(
    payload: Payload,
    imageCollection: string,
    scope: ReturnType<typeof resortOptions>
): Promise<string | number | undefined> {
    try {
        // Loaded only when seeding, as it's large.
        const { SAMPLE_HERO_WEBP } = await inSpan(
            "seed load sample hero",
            {},
            () => import("./assets/sampleHero.ts")
        );
        const data = Buffer.from(SAMPLE_HERO_WEBP, "base64");
        const media = await payload.create({
            overrideAccess: true,
            collection: imageCollection as CollectionSlug,
            data: loose({
                alt: "A snowboarder on a freshly groomed run beside a gondola, with snowy trees and mountains beyond",
            }),
            ...scope,
            // Stored as it is: it's there to be replaced.
            context: { ...scope.context, [ORIGINAL_ONLY_CONTEXT]: true },
            file: {
                data,
                mimetype: "image/webp",
                name: "sample-hero.webp",
                size: data.length,
            },
        });
        return media.id;
    } catch (error) {
        payload.logger.warn({
            err: error,
            msg: "MtnCMS: couldn't add the sample hero image; skipping it",
        });
        return undefined;
    }
}
