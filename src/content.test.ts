import { AmenityFromJSON, RunFromJSON } from "@mtnmanager/sdk";
import { describe, expect, it } from "vitest";

import { translator } from "./i18n/index.ts";

import { guessCurrency } from "./fields/prices.ts";
import { slugify } from "./fields/slug.ts";
import { runs } from "./render/blocks.tsx";
import { programsWhere } from "./render/visitBlocks.tsx";
import { responsiveImage } from "./render/MediaImage.tsx";
import { formatAges, formatEventDates, formatPrice } from "./render/format.ts";
import {
    amenityHoursToday,
    addressLines,
    directionsUrl,
    formatLevels,
    formatSports,
    groupJobsByDepartment,
    groupAmenitiesByCategory,
    groupByArea,
    isJobOpen,
    mapEmbedUrl,
    priceRows,
    startingPrice,
    tileColumns,
} from "./render/lists.ts";
import type { Amenity, Run } from "./data/types.ts";
import {
    mtnManager,
    toAmenity,
    toResortInfo,
    toRun,
} from "./mtnmanager/source.ts";
import { planAmenitySync } from "./amenities.ts";
import { starterPages } from "./seed.ts";
import { fullReport } from "./test/fixtures.ts";

const en = translator("en-US");
const de = translator("de");

/** A run as the MtnManager source maps it from the API's JSON. */
function run(fields: Record<string, unknown>): Run {
    return toRun(
        RunFromJSON({
            uuid: `run-${String(fields.name)}`,
            slug: String(fields.name).toLowerCase(),
            difficulty: "intermediate",
            status: "open",
            groomed_today: false,
            snowmaking: false,
            night_skiing: false,
            condition_notes: "",
            updated_at: "2026-10-06T06:00:00Z",
            ...fields,
        })
    );
}

/** An amenity as the MtnManager source maps it from the API's JSON. */
function amenity(fields: Record<string, unknown>): Amenity {
    return toAmenity(
        AmenityFromJSON({
            slug: String(fields.name).toLowerCase().replace(/\s+/g, "-"),
            description: "",
            website: "",
            has_operating_hours: false,
            schedules: [],
            images: [],
            ...fields,
        })
    );
}

describe("slugify", () => {
    it("makes a URL-safe slug from a title", () => {
        expect(slugify("Après at the Summit Lodge!")).toBe(
            "apres-at-the-summit-lodge"
        );
        expect(slugify("  2027 Banked Slalom  ")).toBe("2027-banked-slalom");
    });
});

describe("formatEventDates", () => {
    const tz = "America/Denver";

    it("shows a same-day event with its times in the resort's zone", () => {
        expect(
            formatEventDates(
                {
                    startsAt: "2027-01-17T01:30:00Z",
                    endsAt: "2027-01-17T04:00:00Z",
                },
                tz,
                "en-US"
            )
        ).toBe("Sat, Jan 16, 2027 · 6:30 PM – 9:00 PM");
    });

    it("shows a multi-day all-day event as a date range", () => {
        expect(
            formatEventDates(
                {
                    startsAt: "2027-02-06T17:00:00Z",
                    endsAt: "2027-02-07T17:00:00Z",
                    allDay: true,
                },
                tz,
                "en-US"
            )
        ).toBe("Sat, Feb 6, 2027 – Sun, Feb 7, 2027");
    });

    it("falls back to a default zone for an invalid one", () => {
        expect(
            formatEventDates(
                { startsAt: "2027-01-17T01:30:00Z" },
                "Not/AZone",
                "en-US"
            )
        ).toBe("Sat, Jan 16, 2027 · 6:30 PM");
    });
});

describe("groupByArea", () => {
    const runs = [
        run({
            name: "Summit Bowl",
            area_uuid: "upper",
            area_name: "Upper",
            area_display_order: 1,
            status: "closed",
        }),
        run({
            name: "Easy Street",
            area_uuid: "lower",
            area_name: "Lower",
            area_display_order: 0,
        }),
        run({ name: "Bunny Hill" }),
        run({
            name: "Cruiser",
            area_uuid: "lower",
            area_name: "Lower",
            area_display_order: 0,
        }),
    ];

    it("groups runs by area in display order, unassigned last", () => {
        expect(
            groupByArea(runs, "Other runs", en).map((group) => [
                group.areaName,
                group.items.map((r) => r.name),
            ])
        ).toEqual([
            ["Lower", ["Easy Street", "Cruiser"]],
            ["Upper", ["Summit Bowl"]],
            ["Other runs", ["Bunny Hill"]],
        ]);
    });

    it("orders areas that share a display order by name", () => {
        const tied = [
            run({
                name: "B",
                area_uuid: "z",
                area_name: "Zephyr",
                area_display_order: 0,
            }),
            run({
                name: "A",
                area_uuid: "a",
                area_name: "Alpine",
                area_display_order: 0,
            }),
        ];
        expect(
            groupByArea(tied, "Other runs", en).map((group) => group.areaName)
        ).toEqual(["Alpine", "Zephyr"]);
    });
});

describe("toAmenity", () => {
    const schedule = (in_effect: boolean, days_string: string) => ({
        days_string,
        days_of_week: ["Saturday"],
        time_string: "9:00 AM - 4:00 PM",
        opens_at: "09:00",
        closes_at: "16:00",
        in_effect,
        effective_string: in_effect ? "" : "June 15, 2027 to September 7, 2027",
        effective_from: "2027-06-15",
        effective_to: "2027-09-07",
    });

    it("keeps upcoming schedules after current ones, with when they start", () => {
        const { schedules } = amenity({
            uuid: "a-cafe",
            name: "Java Cafe",
            category: "coffee",
            schedules: [schedule(false, "Summer"), schedule(true, "Winter")],
        });
        const shared = {
            days: ["Saturday"],
            opens: "09:00",
            closes: "16:00",
            validFrom: "2027-06-15",
            validThrough: "2027-09-07",
        };
        expect(schedules).toEqual([
            { ...shared, inEffect: true },
            { ...shared, inEffect: false },
        ]);
    });

    it("shows today's hours only for amenities that keep hours", () => {
        const cafe = (fields: Record<string, unknown>) =>
            amenity({
                uuid: "a-cafe",
                name: "Java Cafe",
                category: "coffee",
                ...fields,
            });
        expect(
            amenityHoursToday(
                cafe({
                    has_operating_hours: true,
                    opens_at: "08:00",
                    closes_at: "15:30",
                }),
                en
            )
        ).toBe("8:00 AM – 3:30 PM");
        expect(amenityHoursToday(cafe({ has_operating_hours: true }), en)).toBe(
            "Closed today"
        );
        expect(amenityHoursToday(cafe({}), en)).toBeUndefined();
    });
});

describe("groupAmenitiesByCategory", () => {
    const amenities = [
        amenity({
            uuid: "a-cafe",
            name: "Java Cafe",
            category: "coffee",
            description: "Coffee & baked goods",
            images: [
                { url: "https://img.example.com/cafe.jpg", thumb_hash: "" },
            ],
        }),
        amenity({ uuid: "a-lodge", name: "Summit Lodge", category: "lodge" }),
        amenity({ uuid: "a-shop", name: "Gear Shop", category: "retail" }),
    ];
    const docs = [
        { id: 1, title: "Java Cafe", slug: "java-cafe", amenity: "a-cafe" },
        {
            id: 2,
            title: "Summit Lodge",
            slug: "summit-lodge",
            amenity: "a-lodge",
            summary: "Our flagship lodge",
            image: { url: "/api/media/file/lodge.jpg" },
        },
        { id: 3, title: "Old Hut", slug: "old-hut", amenity: "a-deleted" },
    ];

    it("joins documents to live amenities, grouped in category order", () => {
        const groups = groupAmenitiesByCategory(docs, amenities, en);
        expect(
            groups.map((g) => [g.label, g.amenities.map((p) => p.doc.title)])
        ).toEqual([
            ["Lodges", ["Summit Lodge"]],
            ["Coffee", ["Java Cafe"]],
        ]);
    });

    it("prefers the editor's summary and image, falling back to MtnManager's", () => {
        const [lodges, coffee] = groupAmenitiesByCategory(docs, amenities, en);
        expect(lodges.amenities[0]).toMatchObject({
            summary: "Our flagship lodge",
            image: { url: "/api/media/file/lodge.jpg" },
        });
        expect(coffee.amenities[0]).toMatchObject({
            summary: "Coffee & baked goods",
            image: { url: "https://img.example.com/cafe.jpg", alt: "" },
        });
    });

    it("limits to the chosen categories", () => {
        expect(
            groupAmenitiesByCategory(docs, amenities, en, ["coffee"]).map(
                (g) => g.category
            )
        ).toEqual(["coffee"]);
    });
});

describe("starter amenities", () => {
    it("adds a dining page when the resort has restaurants", () => {
        const page = starterPages(mtnManager(), {
            resort: toResortInfo(fullReport()),
            trailMaps: [],
            webcams: [],
            terrainParks: [],
            amenities: [
                { id: 1, title: "Java Cafe", category: "coffee" },
                { id: 2, title: "Summit Grill", category: "restaurant" },
            ],
            powderAlerts: false,
        }).find((p) => p.slug === "dining");
        expect(page).toMatchObject({
            title: "Dining",
            layout: [
                expect.objectContaining({ blockType: "pageHeader" }),
                expect.objectContaining({ blockType: "amenitiesDirectory" }),
            ],
        });
        expect(page?.draft).toBeUndefined();
    });
});

describe("planAmenitySync", () => {
    const amenities = [
        { id: "a-cafe", name: "Java Cafe", slug: "java-cafe" },
        { id: "a-lodge", name: "Summit Lodge & Grill", slug: "summit-lodge" },
        { id: "a-new", name: "Kids Camp", slug: "kids-camp" },
        { id: "a-clash", name: "Cafe", slug: "cafe" },
    ];
    const docs = [
        { amenity: "a-cafe", title: "Java Cafe", slug: "java-cafe" },
        { amenity: "a-lodge", title: "Summit Lodge", slug: "summit-lodge" },
        { amenity: "a-gone", title: "Old Hut", slug: "old-hut" },
        // An unrelated document already using the slug a new amenity wants.
        { amenity: "a-gone-2", title: "The Cafe", slug: "cafe" },
    ];

    it("creates documents only for amenities without one", () => {
        expect(planAmenitySync(amenities, docs).create).toEqual([
            { amenity: "a-new", title: "Kids Camp", slug: "kids-camp" },
            { amenity: "a-clash", title: "Cafe", slug: "cafe-2" },
        ]);
    });

    it("reports renames and deleted amenities without changing them", () => {
        const plan = planAmenitySync(amenities, docs);
        expect(plan.renamed).toEqual([
            {
                title: "Summit Lodge",
                slug: "summit-lodge",
                amenityName: "Summit Lodge & Grill",
            },
        ]);
        expect(plan.orphaned).toEqual([
            { title: "Old Hut", slug: "old-hut" },
            { title: "The Cafe", slug: "cafe" },
        ]);
    });

    it("does nothing when run again after creating", () => {
        const first = planAmenitySync(amenities, docs);
        const after = [...docs, ...first.create];
        expect(planAmenitySync(amenities, after).create).toEqual([]);
    });
});

describe("prices", () => {
    it("formats whole and fractional amounts in the site's currency", () => {
        expect(formatPrice(129, "USD", "en-US")).toBe("$129");
        expect(formatPrice(12.5, "USD", "en-US")).toBe("$12.50");
        expect(formatPrice(79, "CHF", "en-US")).toBe("CHF\u00a079");
        expect(formatPrice(99, "CAD", "en-US")).toBe("$99");
        expect(formatPrice(5000, "JPY", "en-US")).toBe("¥5,000");
        // Where the locale puts the symbol and separators.
        expect(formatPrice(12.5, "EUR", "fr")).toBe("12,50\u00a0€");
        expect(formatPrice(129, "CAD", "fr-CA")).toBe("129\u00a0$");
    });

    const day = {
        prices: [
            { label: "Adult", amount: 129 },
            { label: "Child (6–12)", amount: 89 },
        ],
    };

    it("lists each price, with From when prices vary", () => {
        expect(priceRows(day, "USD", en)).toEqual([
            { label: "Adult", price: "$129" },
            { label: "Child (6–12)", price: "$89" },
        ]);
        expect(
            priceRows({ ...day, pricesVary: true }, "USD", en)[0].price
        ).toBe("From $129");
    });

    it("gives cards the lowest price, or the one fixed price", () => {
        expect(startingPrice(day, "USD", en)).toBe("From $89");
        expect(startingPrice({ prices: [{ amount: 99 }] }, "USD", en)).toBe(
            "$99"
        );
        expect(
            startingPrice(
                { prices: [{ amount: 99 }], pricesVary: true },
                "USD",
                en
            )
        ).toBe("From $99");
        expect(startingPrice({ prices: [] }, "USD", en)).toBeUndefined();
    });

    it("shows a free price as Free, and leaves it out of From", () => {
        const kidsFree = {
            prices: [
                ...day.prices,
                { label: "Child (5 and under)", amount: 0 },
            ],
            pricesVary: true,
        };
        expect(priceRows(kidsFree, "USD", en).map((row) => row.price)).toEqual([
            "From $129",
            "From $89",
            "Free",
        ]);
        expect(startingPrice(kidsFree, "USD", en)).toBe("From $89");
        expect(startingPrice({ prices: [{ amount: 0 }] }, "USD", en)).toBe(
            "Free"
        );
    });

    it("puts the unit after each price", () => {
        const rental = { ...day, priceUnit: "day" };
        expect(priceRows(rental, "USD", en)[0].price).toBe("$129 per day");
        expect(startingPrice(rental, "USD", en)).toBe("From $89 per day");
        expect(
            startingPrice(
                { prices: [{ amount: 55 }], priceUnit: "hour" },
                "EUR",
                de
            )
        ).toBe("55\u00a0€ pro Stunde");
    });

    it("guesses a new site's currency from the resort's time zone", () => {
        const guess = (timezone: string, region?: "na" | "eu") =>
            guessCurrency({ timezone, region });
        expect(guess("America/Denver")).toBe("USD");
        expect(guess("America/Vancouver")).toBe("CAD");
        expect(guess("America/Toronto")).toBe("CAD");
        expect(guess("Europe/Zurich")).toBe("CHF");
        expect(guess("Europe/Vienna")).toBe("EUR");
        expect(guess("Europe/London")).toBe("GBP");
        expect(guess("Europe/Oslo")).toBe("NOK");
        expect(guess("Europe/Stockholm")).toBe("SEK");
        expect(guess("Asia/Tokyo")).toBe("JPY");
        expect(guess("Australia/Melbourne")).toBe("AUD");
        expect(guess("Pacific/Auckland")).toBe("NZD");
        // No better guess
        expect(guess("UTC")).toBe("USD");
        expect(guess("UTC", "eu")).toBe("EUR");
    });
});

describe("program facts", () => {
    it("describes ages", () => {
        expect(formatAges(7, 14, en)).toBe("Ages 7–14");
        expect(formatAges(18, null, en)).toBe("Ages 18+");
        expect(formatAges(null, 5, en)).toBe("Ages 5 and under");
        expect(formatAges(null, null, en)).toBeUndefined();
    });

    it("keeps quick link tile rows full where it can", () => {
        expect(tileColumns(4)).toEqual([1, 2, 2, 4]);
        expect(tileColumns(6)).toEqual([1, 2, 3, 3]);
        expect(tileColumns(8)).toEqual([1, 2, 2, 4]);
        expect(tileColumns(9)).toEqual([1, 2, 3, 3]);
        expect(tileColumns(2)).toEqual([1, 2, 2, 2]);
        // Three stack rather than go two and one.
        expect(tileColumns(3)).toEqual([1, 1, 3, 3]);
        // No even split: rows as even as they can be.
        expect(tileColumns(5)).toEqual([1, 2, 3, 3]);
        expect(tileColumns(7)).toEqual([1, 2, 3, 4]);
    });

    it("lists levels in order, or nothing when none are set", () => {
        expect(formatLevels(["intermediate", "first_time"], en)).toBe(
            "First time, Intermediate"
        );
        expect(formatLevels([], en)).toBeUndefined();
        expect(formatLevels(null, en)).toBeUndefined();
    });

    it("lists sports in order", () => {
        expect(formatSports(["snowboard", "ski"], en)).toBe("Ski, Snowboard");
        expect(formatSports([], en)).toBeUndefined();
    });

    it("filters lists by sport, and by season keeping year-round ones", () => {
        expect(programsWhere({})).toBeUndefined();
        expect(programsWhere({ sport: "ski", season: "summer" })).toEqual({
            and: [
                { sports: { in: ["ski"] } },
                {
                    or: [
                        { season: { equals: "summer" } },
                        { season: { exists: false } },
                    ],
                },
            ],
        });
    });

    it("filters lists by audience, by overlapping ages", () => {
        expect(programsWhere({ audience: "kids" })).toEqual({
            and: [
                {
                    or: [
                        { ageMin: { exists: false } },
                        { ageMin: { less_than_equal: 12 } },
                    ],
                },
                {
                    or: [
                        { ageMax: { exists: false } },
                        { ageMax: { greater_than_equal: 0 } },
                    ],
                },
            ],
        });
        // Adults have no oldest age, so only the youngest bounds them.
        expect(programsWhere({ audience: "adults" })).toEqual({
            and: [
                {
                    or: [
                        { ageMax: { exists: false } },
                        { ageMax: { greater_than_equal: 18 } },
                    ],
                },
            ],
        });
        expect(programsWhere({ audience: "unknown" })).toBeUndefined();
    });
});

describe("jobs", () => {
    const tz = "America/Denver";

    it("stay open through their closing day in the resort's zone", () => {
        // Closes Jan 15 (stored as midnight UTC, still Jan 14 in Denver).
        const job = { closesAt: "2027-01-16T00:00:00Z" };
        expect(isJobOpen(job, new Date("2027-01-16T06:00:00Z"), tz)).toBe(true);
        expect(isJobOpen(job, new Date("2027-01-16T08:00:00Z"), tz)).toBe(
            false
        );
        expect(isJobOpen({ closesAt: null }, new Date(), tz)).toBe(true);
    });

    it("group by department, alphabetically, with the rest last", () => {
        const job = (title: string, department?: string) => ({
            id: title,
            title,
            slug: title,
            department,
        });
        expect(
            groupJobsByDepartment(
                [
                    job("Ski patroller", "Ski patrol"),
                    job("Cashier"),
                    job("Lift operator", "Lift operations"),
                    job("Patrol lead", "Ski patrol"),
                ],
                en
            ).map((g) => [g.department, g.jobs.map((j) => j.title)])
        ).toEqual([
            ["Lift operations", ["Lift operator"]],
            ["Ski patrol", ["Ski patroller", "Patrol lead"]],
            ["Other Positions", ["Cashier"]],
        ]);
    });
});

describe("addresses", () => {
    const contact = {
        address: "1200 Summit Peak Rd\n  Gate 2\n",
        locality: "Snowfield",
        region: "MT",
        postalCode: "59000",
        country: "US",
    };

    it("shows the street lines, then the city, region and postal code", () => {
        expect(addressLines(contact)).toEqual([
            "1200 Summit Peak Rd",
            "Gate 2",
            "Snowfield, MT 59000",
        ]);
        expect(
            addressLines({ locality: "Glatschen", postalCode: "3920" })
        ).toEqual(["Glatschen, 3920"]);
        expect(addressLines({ address: "1 Mountain Rd" })).toEqual([
            "1 Mountain Rd",
        ]);
    });

    it("turns the address into a map search, with the country", () => {
        expect(directionsUrl(contact)).toBe(
            "https://www.google.com/maps/dir/?api=1&destination=1200%20Summit%20Peak%20Rd%2C%20Gate%202%2C%20Snowfield%2C%20MT%2059000%2C%20US"
        );
    });

    it("keeps a whole address typed into the street field", () => {
        expect(
            directionsUrl({ address: "1 Mountain Rd\n  Snowfield, MT 59000\n" })
        ).toBe(
            "https://www.google.com/maps/dir/?api=1&destination=1%20Mountain%20Rd%2C%20Snowfield%2C%20MT%2059000"
        );
    });

    it("maps the address in the page's language", () => {
        expect(mapEmbedUrl(contact, null, "fr-CA")).toBe(
            "https://www.google.com/maps?q=1200%20Summit%20Peak%20Rd%2C%20Gate%202%2C%20Snowfield%2C%20MT%2059000%2C%20US&hl=fr-CA&output=embed"
        );
        expect(mapEmbedUrl({}, null, "en")).toBeNull();
    });

    it("maps and gives directions to a linked place instead", () => {
        const place = { query: "46.5012,-111.2047", name: "Summit Peak" };
        expect(mapEmbedUrl(contact, place, "en")).toBe(
            "https://www.google.com/maps?q=46.5012%2C-111.2047&hl=en&output=embed"
        );
        expect(directionsUrl(contact, place)).toBe(
            "https://www.google.com/maps/dir/?api=1&destination=46.5012%2C-111.2047"
        );
    });
});

describe("responsive images", () => {
    it("offers each resized copy and the original, narrowest first", () => {
        expect(
            responsiveImage({
                url: "/api/media/file/hero.jpg",
                width: 3000,
                height: 2000,
                variants: {
                    large: {
                        url: "/api/media/file/hero-1600x1067.webp",
                        width: 1600,
                    },
                    small: {
                        url: "/api/media/file/hero-480x320.webp",
                        width: 480,
                    },
                    // Wider than the original: not generated.
                    xlarge: { url: null, width: null },
                },
            })
        ).toEqual({
            src: "/api/media/file/hero.jpg",
            srcSet: "/api/media/file/hero-480x320.webp 480w, /api/media/file/hero-1600x1067.webp 1600w, /api/media/file/hero.jpg 3000w",
            width: 3000,
            height: 2000,
        });
    });

    it("uses only the original for images without sizes", () => {
        expect(
            responsiveImage({ url: "https://img.example.com/cafe.jpg" })
        ).toEqual({ src: "https://img.example.com/cafe.jpg" });
    });
});

describe("runs", () => {
    const block = (blockType: string, tone?: string) => ({ blockType, tone });

    it("keeps trail maps one after another together, on the same background", () => {
        const map = block("mtnTrailMap");
        const inverseMap = block("mtnTrailMap", "inverse");
        const content = block("content");
        expect(
            runs([content, map, map, inverseMap, inverseMap, content, map])
        ).toEqual([
            [content],
            [map, map],
            [inverseMap, inverseMap],
            [content],
            [map],
        ]);
    });

    it("doesn't group other blocks", () => {
        const content = block("content");
        expect(runs([content, content])).toEqual([[content], [content]]);
    });
});
