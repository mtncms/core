/**
 * YouTube and Vimeo links: what the video block's field accepts, and the
 * player, watch page and thumbnail each needs. Kept out of the client
 * module so the block's validation and the server can use it.
 */

import type { MessageKey } from "../i18n/translator.ts";

export interface VideoLink {
    provider: "youtube" | "vimeo";
    id: string;
    /** An unlisted Vimeo video's privacy hash. */
    hash?: string;
    /** Where to start, in seconds, from the link's `t`. */
    start?: number;
    /** A YouTube Short: vertical. */
    short?: boolean;
}

export const VIDEO_MESSAGES = [
    "video.play",
    "video.playNamed",
    "video.video",
] as const satisfies MessageKey[];

const YOUTUBE_ID = /^[\w-]{11}$/;
const VIMEO_ID = /^\d+$/;
const VIMEO_HASH = /^[0-9a-f]{6,}$/i;

/**
 * The video a YouTube or Vimeo link is of, or undefined for anything else:
 * watch, share, Shorts, live and embed links, and Vimeo's unlisted ones
 * with their hash.
 */
export function parseVideoLink(
    value: string | null | undefined
): VideoLink | undefined {
    let url: URL;
    try {
        url = new URL((value ?? "").trim());
    } catch {
        return undefined;
    }
    if (url.protocol !== "https:" && url.protocol !== "http:") return undefined;
    const host = url.hostname.replace(/^(www|m|music)\./, "");
    const path = url.pathname.split("/").filter(Boolean);
    const start = startTime(
        url.searchParams.get("t") ??
            url.searchParams.get("start") ??
            new URLSearchParams(url.hash.slice(1)).get("t")
    );

    if (
        host === "youtu.be" ||
        host.endsWith("youtube.com") ||
        host === "youtube-nocookie.com"
    ) {
        const id =
            host === "youtu.be"
                ? path[0]
                : path[0] === "watch" || path.length === 0
                  ? url.searchParams.get("v")
                  : ["embed", "shorts", "live", "v"].includes(path[0])
                    ? path[1]
                    : undefined;
        if (!id || !YOUTUBE_ID.test(id)) return undefined;
        return {
            provider: "youtube",
            id,
            ...(start ? { start } : {}),
            ...(path[0] === "shorts" ? { short: true } : {}),
        };
    }

    if (host === "vimeo.com" || host === "player.vimeo.com") {
        // vimeo.com/123, /123/abcdef (unlisted), /channels/staffpicks/123,
        // /groups/name/videos/123, player.vimeo.com/video/123?h=abcdef
        const at = path.findIndex((part) => VIMEO_ID.test(part));
        if (at < 0) return undefined;
        const hash = url.searchParams.get("h") ?? path[at + 1];
        return {
            provider: "vimeo",
            id: path[at],
            ...(hash && VIMEO_HASH.test(hash) ? { hash } : {}),
            ...(start ? { start } : {}),
        };
    }
    return undefined;
}

/** "90", "90s", "1m30s" or "1h2m3s" in seconds. */
function startTime(value: string | null): number | undefined {
    if (!value) return undefined;
    if (/^\d+$/.test(value)) return Number(value) || undefined;
    const match = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/.exec(value);
    if (!match) return undefined;
    const [, h = 0, m = 0, s = 0] = match;
    return Number(h) * 3600 + Number(m) * 60 + Number(s) || undefined;
}

/**
 * The player, to load once the visitor presses play: already playing,
 * YouTube's without cookies until then, Vimeo's without tracking.
 * `muted` for browsers that only autoplay without sound; `color`, a
 * six-digit hex, is Vimeo's player's (YouTube's is always red).
 */
export function videoEmbedUrl(
    video: VideoLink,
    { muted = false, color }: { muted?: boolean; color?: string } = {}
): string {
    if (video.provider === "youtube") {
        const params = new URLSearchParams({
            autoplay: "1",
            playsinline: "1",
            rel: "0",
        });
        if (muted) params.set("mute", "1");
        if (video.start) params.set("start", String(video.start));
        return `https://www.youtube-nocookie.com/embed/${video.id}?${params}`;
    }
    const params = new URLSearchParams({ autoplay: "1", dnt: "1" });
    if (muted) params.set("muted", "1");
    if (color) params.set("color", color.replace(/^#/, ""));
    if (video.hash) params.set("h", video.hash);
    return `https://player.vimeo.com/video/${video.id}?${params}${
        video.start ? `#t=${video.start}s` : ""
    }`;
}

/** The video's own page, where the play button goes without JavaScript. */
export function videoWatchUrl(video: VideoLink): string {
    if (video.provider === "youtube") {
        return `https://www.youtube.com/watch?v=${video.id}${
            video.start ? `&t=${video.start}s` : ""
        }`;
    }
    return `https://vimeo.com/${video.id}${video.hash ? `/${video.hash}` : ""}${
        video.start ? `#t=${video.start}s` : ""
    }`;
}

/**
 * Where its own thumbnail comes from. YouTube's are at a known address
 * (the largest isn't always there, so the player falls back to the next);
 * Vimeo's come from its oEmbed API, which the player asks once it's on
 * screen.
 */
export function videoThumbnail(
    video: VideoLink
): { src: string; fallback: string } | { oembed: string } {
    if (video.provider === "youtube") {
        return {
            src: `https://i.ytimg.com/vi/${video.id}/maxresdefault.jpg`,
            fallback: `https://i.ytimg.com/vi/${video.id}/hqdefault.jpg`,
        };
    }
    const page = `https://vimeo.com/${video.id}${video.hash ? `/${video.hash}` : ""}`;
    return {
        oembed: `https://vimeo.com/api/oembed.json?width=1280&url=${encodeURIComponent(page)}`,
    };
}

/** Allowed in the player's frame. */
export const VIDEO_ALLOW =
    "autoplay; encrypted-media; fullscreen; picture-in-picture; web-share";
