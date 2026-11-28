import type { Amenity, InArea } from "../data/types.ts";

import { PROGRAM_LEVELS, PROGRAM_SPORTS } from "../collections/programs.ts";
import { AMENITY_CATEGORIES } from "../data/entities.ts";
import type { MessageKey, Says, Translator } from "../i18n/translator.ts";
import type { ContactDetails, MediaDoc } from "./context.ts";
import { dayKey, formatHours, formatPrice } from "./format.ts";
import { listingEmbedUrl, type MapsPlace } from "./maps.ts";

export interface AreaGroup<T> {
    areaId: string | null;
    areaName: string;
    items: T[];
}

/**
 * Lifts, runs, parks or trails grouped by area in MtnManager's area order,
 * then by name, keeping their order inside each area. Those with no area
 * come last, under `other` (empty for no heading).
 */
export function groupByArea<T extends InArea>(
    items: T[],
    other: string,
    t: Says<"area.unnamed">
): AreaGroup<T>[] {
    const groups = new Map<string, AreaGroup<T> & { order: number }>();
    for (const item of items) {
        const key = item.areaId ?? "";
        let group = groups.get(key);
        if (!group) {
            group = {
                areaId: item.areaId ?? null,
                areaName:
                    item.areaName ?? (item.areaId ? t("area.unnamed") : other),
                order: item.areaId
                    ? (item.areaOrder ?? Number.MAX_SAFE_INTEGER - 1)
                    : Number.MAX_SAFE_INTEGER,
                items: [],
            };
            groups.set(key, group);
        }
        group.items.push(item);
    }
    return [...groups.values()]
        .sort(
            (a, b) =>
                a.order - b.order ||
                (a.areaId && b.areaId
                    ? a.areaName.localeCompare(b.areaName, t.locale)
                    : 0)
        )
        .map(({ order: _order, ...group }) => group);
}

export interface AmenityDoc {
    id: string | number;
    title: string;
    slug: string;
    amenity: string;
    summary?: string | null;
    image?: MediaDoc | string | number | null;
}

export interface AmenityListing {
    doc: AmenityDoc;
    amenity: Amenity;
    /** The editor's upload, or the data source's photo (a URL only). */
    image?: MediaDoc;
    summary: string;
}

export interface AmenityCategoryGroup {
    category: string;
    label: string;
    amenities: AmenityListing[];
}

/**
 * Joins the site's amenity pages to their live MtnManager amenities and groups them
 * by category. Documents whose amenity no longer exists are left out, since
 * there's nothing live to show for them.
 */
export function groupAmenitiesByCategory(
    docs: AmenityDoc[],
    amenities: Amenity[],
    t: Translator,
    categories?: readonly string[] | null
): AmenityCategoryGroup[] {
    const byId = new Map(amenities.map((amenity) => [amenity.id, amenity]));
    const wanted = categories?.length ? new Set(categories) : undefined;

    return AMENITY_CATEGORIES.map(({ value }) => ({
        category: value as string,
        label: t(`amenity.${value}`),
        amenities: docs
            .map((doc) => ({ doc, amenity: byId.get(doc.amenity) }))
            .filter(
                (entry): entry is { doc: AmenityDoc; amenity: Amenity } =>
                    entry.amenity?.category === value
            )
            .map(({ doc, amenity }) => ({
                doc,
                amenity,
                image: amenityImage(doc, amenity),
                summary: doc.summary || amenity.description,
            })),
    })).filter(
        (group) =>
            group.amenities.length > 0 &&
            (!wanted || wanted.has(group.category))
    );
}

/**
 * An amenity's hours today, e.g. "9:00 AM – 4:00 PM" or "Closed today";
 * nothing for one that doesn't keep hours.
 */
export function amenityHoursToday(
    amenity: Pick<Amenity, "hasHours" | "hoursToday"> | undefined,
    t: Translator
): string | undefined {
    if (!amenity?.hasHours) return undefined;
    return amenity.hoursToday
        ? formatHours(amenity.hoursToday, t.locale)
        : t("status.closedToday");
}

/** The editor's image if set, otherwise the first photo in MtnManager. */
export function amenityImage(
    doc: Pick<AmenityDoc, "image">,
    amenity: Pick<Amenity, "imageUrls"> | undefined
): MediaDoc | undefined {
    if (doc.image && typeof doc.image === "object" && doc.image.url) {
        return doc.image;
    }
    const url = amenity?.imageUrls[0];
    return url ? { url, alt: "" } : undefined;
}

export interface Priced {
    prices?: { label?: string | null; amount: number }[] | null;
    pricesVary?: boolean | null;
    priceUnit?: string | null;
}

/** "$55", "$55 per day" or "Free". */
function formatAmount(
    amount: number,
    item: Priced,
    currency: string | null | undefined,
    t: Translator
): string {
    if (amount === 0) return t("prices.free");
    const price = formatPrice(amount, currency, t.locale);
    return item.priceUnit
        ? t(`prices.unit.${item.priceUnit}` as MessageKey, { price })
        : price;
}

/**
 * Each price as shown, e.g. { label: "Adult", price: "From $129" }. A free
 * one, e.g. for kids 5 and under, is "Free" whether or not prices vary.
 */
export function priceRows(
    item: Priced,
    currency: string | null | undefined,
    t: Translator
): { label: string; price: string }[] {
    return (item.prices ?? []).map((row) => {
        const price = formatAmount(row.amount, item, currency, t);
        return {
            label: row.label ?? "",
            price:
                item.pricesVary && row.amount !== 0
                    ? t("prices.from", { price })
                    : price,
        };
    });
}

/**
 * One price for a card: the price itself when there's one fixed price,
 * otherwise "From" the lowest that isn't free, so a ticket that's free for
 * toddlers isn't "From $0". "Free" when every price is.
 */
export function startingPrice(
    item: Priced,
    currency: string | null | undefined,
    t: Translator
): string | undefined {
    const amounts = (item.prices ?? []).map((row) => row.amount);
    if (!amounts.length) return undefined;
    const paid = amounts.filter((amount) => amount > 0);
    if (!paid.length) return t("prices.free");
    const price = formatAmount(Math.min(...paid), item, currency, t);
    return amounts.length === 1 && !item.pricesVary
        ? price
        : t("prices.from", { price });
}

/** "Ski, Snowboard" */
export function formatSports(
    sports: string[] | null | undefined,
    t: Translator
): string | undefined {
    if (!sports?.length) return undefined;
    return PROGRAM_SPORTS.filter((sport) => sports.includes(sport.value))
        .map((sport) => t(`sport.${sport.value}` as MessageKey))
        .join(", ");
}

/** "Beginner, Intermediate", or nothing when none are set. */
export function formatLevels(
    levels: string[] | null | undefined,
    t: Translator
): string | undefined {
    if (!levels?.length) return undefined;
    return PROGRAM_LEVELS.filter((level) => levels.includes(level.value))
        .map((level) => t(`level.${level.value}` as MessageKey))
        .join(", ");
}

export interface JobDoc {
    id: string | number;
    title: string;
    slug: string;
    department?: string | null;
    employmentType?: string | null;
    location?: string | null;
    pay?: string | null;
    closesAt?: string | null;
    summary?: string | null;
}

/** A job takes applications through the end of its closing day, resort time. */
export function isJobOpen(
    job: Pick<JobDoc, "closesAt">,
    now: Date,
    timeZone: string | null | undefined
): boolean {
    return (
        !job.closesAt || dayKey(job.closesAt, timeZone) >= dayKey(now, timeZone)
    );
}

/** Jobs grouped by department, alphabetically; jobs without one come last. */
export function groupJobsByDepartment<T extends JobDoc>(
    jobs: T[],
    t: Says<"jobs.otherPositions">
): { department: string; jobs: T[] }[] {
    const groups = new Map<string, T[]>();
    for (const job of jobs) {
        const department = job.department?.trim() ?? "";
        groups.set(department, [...(groups.get(department) ?? []), job]);
    }
    return [...groups.entries()]
        .sort(([a], [b]) => (!a ? 1 : !b ? -1 : a.localeCompare(b, t.locale)))
        .map(([department, jobs]) => ({
            department: department || t("jobs.otherPositions"),
            jobs,
        }));
}

/**
 * The resort's address as display lines: the street lines, then e.g.
 * "Snowfield, MT 59000". The country isn't shown.
 */
export function addressLines(
    contact: ContactDetails | null | undefined
): string[] {
    const street = (contact?.address ?? "")
        .split(/\n/)
        .map((line) => line.trim())
        .filter(Boolean);
    const regionLine = [contact?.region, contact?.postalCode]
        .map((part) => part?.trim())
        .filter(Boolean)
        .join(" ");
    const cityLine = [contact?.locality?.trim(), regionLine]
        .filter(Boolean)
        .join(", ");
    return cityLine ? [...street, cityLine] : street;
}

/** The address on one line, with the country, for a map search. */
function mapQuery(contact: ContactDetails): string {
    return [...addressLines(contact), contact.country?.trim()]
        .filter(Boolean)
        .join(", ");
}

/**
 * A link that opens directions in the guest's map app: to the place an
 * editor linked on Google Maps, else to the resort's address.
 */
export function directionsUrl(
    contact: ContactDetails,
    place?: MapsPlace | null
): string {
    return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(place?.query ?? mapQuery(contact))}`;
}

/**
 * The map to embed, labeled in the page's language: the listing an editor
 * linked on Google Maps, else the place their link points at, else a
 * search for the address. Null with none of them.
 */
export function mapEmbedUrl(
    contact: ContactDetails,
    place: MapsPlace | null,
    language: string
): string | null {
    const listing = listingEmbedUrl(place, language.split("-")[0]!);
    if (listing) return listing;
    const query =
        place?.query ??
        (addressLines(contact).length ? mapQuery(contact) : null);
    if (!query) return null;
    return `https://www.google.com/maps?q=${encodeURIComponent(query)}&hl=${encodeURIComponent(language)}&output=embed`;
}

/**
 * The columns of a row of cards (the Cards and Mountain highlights
 * blocks): one fills the width, and rows stay full where they can, so four
 * are two rows of two.
 */
export function cardColumns(count: number): 1 | 2 | 3 {
    return count === 2 || count === 4 ? 2 : count >= 3 ? 3 : 1;
}

/**
 * The quick link tiles' columns at each of the grid's widths (see
 * `.mtn-tiles`), which fit at most 1, 2, 3 and 4 tiles across. Rows are
 * kept full where the count allows (four tiles go 1, 2, 2, 4, never 3 and
 * 1); when it doesn't, the rows are as even as they can be.
 */
export function tileColumns(count: number): number[] {
    return [1, 2, 3, 4].map((fits) => {
        if (count <= fits) return count;
        for (let columns = fits; columns > 1; columns--) {
            if (count % columns === 0) return columns;
        }
        // Three tiles stack rather than leave one on its own row.
        if (count <= 3) return 1;
        return Math.ceil(count / Math.ceil(count / fits));
    });
}
