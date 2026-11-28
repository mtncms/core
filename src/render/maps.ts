/**
 * The resort's place on Google Maps, from the link to its listing an editor
 * pastes: where to pin the map and send directions, without an API key.
 */

/** A place read from a Google Maps link. */
export interface MapsPlace {
    /** Its coordinates, "46.5012,-111.2047", or else what was searched for. */
    query: string;
    /** The listing's name, when the link has one. */
    name?: string;
    /** The listing itself, when the link is to one: its ID and coordinates. */
    listing?: { id: string; latitude: string; longitude: string };
}

const GOOGLE_HOST = /^(?:www\.|maps\.)?google\.[a-z]{2,3}(?:\.[a-z]{2})?$/;
const COORDINATE = String.raw`-?\d{1,3}(?:\.\d+)?`;

function decode(text: string): string {
    try {
        return decodeURIComponent(text);
    } catch {
        return text;
    }
}

function parse(link: string): URL | null {
    try {
        const url = new URL(link.trim());
        return url.protocol === "https:" || url.protocol === "http:"
            ? url
            : null;
    } catch {
        return null;
    }
}

/** A maps.app.goo.gl share link, which says where only once followed. */
export function isShortMapsLink(link: string): boolean {
    const url = parse(link);
    return (
        url?.hostname === "maps.app.goo.gl" ||
        (url?.hostname === "goo.gl" && url.pathname.startsWith("/maps/"))
    );
}

/**
 * The place in a link from Google Maps' address bar or its Share button:
 * the listing's own coordinates (`!3d…!4d…`), else the view's center
 * (`/@46.5,-111.2,15z`), else a search (`?q=`, `/search/…`) or the
 * listing's name. Null for anything else, a short link included.
 */
export function mapsPlace(link: string | null | undefined): MapsPlace | null {
    const url = link ? parse(link) : null;
    if (!url || !GOOGLE_HOST.test(url.hostname)) return null;
    const path = decode(url.pathname);
    if (!path.startsWith("/maps") && !url.hostname.startsWith("maps.")) {
        return null;
    }

    const segment = (prefix: string) => {
        const found = new RegExp(`/maps/${prefix}/([^/@]+)`).exec(
            url.pathname
        )?.[1];
        return found ? decode(found.replace(/\+/g, " ")).trim() : undefined;
    };
    const name = segment("place");
    const own = [
        ...path.matchAll(
            new RegExp(`!3d(${COORDINATE})!4d(${COORDINATE})`, "g")
        ),
    ].at(-1);
    const view = new RegExp(`/@(${COORDINATE}),(${COORDINATE})`).exec(path);
    const coordinates = own ?? view;
    const query =
        (coordinates ? `${coordinates[1]},${coordinates[2]}` : "") ||
        url.searchParams.get("q")?.trim() ||
        url.searchParams.get("query")?.trim() ||
        url.searchParams.get("daddr")?.trim() ||
        segment("search") ||
        name;
    if (!query) return null;
    // A listing's feature ID: "!1s0x5396c149d5329c15:0x223ae40783d20b2e"
    const id = /!1s(0x[\da-f]+:0x[\da-f]+)/i.exec(path)?.[1];
    return {
        query,
        ...(name && { name }),
        ...(name &&
            id &&
            own && {
                listing: { id, latitude: own[1]!, longitude: own[2]! },
            }),
    };
}

/** A string in an embed's `pb` parameter, where "!" separates values. */
function pbString(text: string): string {
    return encodeURIComponent(text).replace(
        /[!*'()]/g,
        (character) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`
    );
}

/**
 * The embedded map of a listing, with its name, address and rating, as
 * Google Maps' own "Embed a map" code makes it; null for a place that
 * isn't a listing. Labeled in `language`, e.g. "fr".
 */
export function listingEmbedUrl(
    place: MapsPlace | null,
    language: string
): string | null {
    const { name, listing } = place ?? {};
    if (!name || !listing) return null;
    const pb = [
        "1m18",
        // The view: about 3 km up, over the listing, facing north
        "1m12",
        "1m3",
        "1d3000",
        `2d${listing.longitude}`,
        `3d${listing.latitude}`,
        "2m3",
        "1f0",
        "2f0",
        "3f0",
        "3m2",
        "1i1024",
        "2i768",
        "4f13.1",
        // The listing
        "3m3",
        "1m2",
        `1s${pbString(listing.id)}`,
        `2s${pbString(name)}`,
        "5e0",
        "3m1",
        `1s${pbString(language)}`,
    ];
    return `https://www.google.com/maps/embed?pb=!${pb.join("!")}`;
}

/**
 * Follows a short share link to the Google Maps link it stands for, past
 * the cookie consent page Google sends European visitors to. Other links,
 * and short links that lead nowhere readable, come back as they are.
 *
 * Only Google's short links are ever fetched, on every hop, over https:
 * the link is an editor's, and anything else would let it make the server
 * fetch whatever address it names.
 */
export async function resolveMapsLink(
    link: string,
    fetcher: typeof fetch = fetch
): Promise<string> {
    const start = link.trim();
    if (!isShortMapsLink(start)) return start;
    let current = start;
    for (let hop = 0; hop < 5 && !mapsPlace(current); hop++) {
        const url = parse(current);
        if (!url) break;
        if (
            url.protocol === "https:" &&
            url.hostname === "consent.google.com"
        ) {
            const next = url.searchParams.get("continue");
            if (!next) break;
            current = next;
            continue;
        }
        if (!isShortMapsLink(current)) break;
        url.protocol = "https:";
        const response = await fetcher(url.href, {
            redirect: "manual",
            signal: AbortSignal.timeout(5000),
        });
        const location = response.headers.get("location");
        if (!location) break;
        current = new URL(location, url).href;
    }
    return mapsPlace(current) ? current : start;
}
