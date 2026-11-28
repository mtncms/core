import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { createEditorialBlocks } from "./blocks/editorial.ts";
import { translator } from "./i18n/index.ts";
import { mtnManager } from "./mtnmanager/source.ts";
import type { RenderContext } from "./render/context.ts";
import {
    parseVideoLink,
    videoEmbedUrl,
    videoThumbnail,
    videoWatchUrl,
} from "./render/video.ts";
import { Video } from "./render/videoBlock.tsx";

function render(block: Record<string, unknown>) {
    const context = {
        t: translator("en-US"),
        locale: "en-US",
        href: (path: string) => path,
    } as unknown as RenderContext;
    return renderToStaticMarkup(
        Video({ block: { blockType: "video", ...block }, context })
    );
}

describe("video links", () => {
    it("reads YouTube's watch, share, Shorts, live and embed links", () => {
        const id = "dQw4w9WgXcQ";
        for (const link of [
            `https://www.youtube.com/watch?v=${id}`,
            `https://m.youtube.com/watch?v=${id}&list=PL123`,
            `https://youtu.be/${id}?si=abc`,
            `https://www.youtube.com/live/${id}`,
            `https://www.youtube.com/embed/${id}`,
            `https://www.youtube-nocookie.com/embed/${id}`,
        ]) {
            expect(parseVideoLink(link)).toEqual({ provider: "youtube", id });
        }
        expect(parseVideoLink(`https://youtube.com/shorts/${id}`)).toEqual({
            provider: "youtube",
            id,
            short: true,
        });
    });

    it("reads Vimeo's links, an unlisted one's hash too", () => {
        expect(parseVideoLink("https://vimeo.com/76979871")).toEqual({
            provider: "vimeo",
            id: "76979871",
        });
        expect(parseVideoLink("https://vimeo.com/76979871/8272103f6e")).toEqual(
            { provider: "vimeo", id: "76979871", hash: "8272103f6e" }
        );
        expect(
            parseVideoLink(
                "https://player.vimeo.com/video/76979871?h=8272103f6e"
            )
        ).toEqual({ provider: "vimeo", id: "76979871", hash: "8272103f6e" });
        expect(
            parseVideoLink("https://vimeo.com/channels/staffpicks/76979871")
        ).toEqual({ provider: "vimeo", id: "76979871" });
    });

    it("keeps a start time", () => {
        expect(parseVideoLink("https://youtu.be/dQw4w9WgXcQ?t=90")?.start).toBe(
            90
        );
        expect(
            parseVideoLink(
                "https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=1m30s"
            )?.start
        ).toBe(90);
        expect(parseVideoLink("https://vimeo.com/76979871#t=45s")?.start).toBe(
            45
        );
    });

    it("refuses anything else", () => {
        for (const link of [
            "",
            null,
            "not a link",
            "https://example.com/watch?v=dQw4w9WgXcQ",
            "https://www.youtube.com/watch?v=short",
            "https://www.youtube.com/@resort",
            "https://vimeo.com/resort",
            "javascript:alert(1)",
        ]) {
            expect(parseVideoLink(link)).toBeUndefined();
        }
    });

    it("plays YouTube without cookies and Vimeo without tracking", () => {
        const youtube = parseVideoLink("https://youtu.be/dQw4w9WgXcQ?t=90")!;
        expect(videoEmbedUrl(youtube)).toBe(
            "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?autoplay=1&playsinline=1&rel=0&start=90"
        );
        expect(videoWatchUrl(youtube)).toBe(
            "https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=90s"
        );
        expect(videoEmbedUrl(youtube, { muted: true })).toBe(
            "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?autoplay=1&playsinline=1&rel=0&mute=1&start=90"
        );
        const vimeo = parseVideoLink("https://vimeo.com/76979871/8272103f6e")!;
        expect(videoEmbedUrl(vimeo)).toBe(
            "https://player.vimeo.com/video/76979871?autoplay=1&dnt=1&h=8272103f6e"
        );
        expect(videoEmbedUrl(vimeo, { muted: true })).toBe(
            "https://player.vimeo.com/video/76979871?autoplay=1&dnt=1&muted=1&h=8272103f6e"
        );
        expect(videoEmbedUrl(vimeo, { color: "#ffd447" })).toBe(
            "https://player.vimeo.com/video/76979871?autoplay=1&dnt=1&color=ffd447&h=8272103f6e"
        );
        expect(videoThumbnail(vimeo)).toEqual({
            oembed: "https://vimeo.com/api/oembed.json?width=1280&url=https%3A%2F%2Fvimeo.com%2F76979871%2F8272103f6e",
        });
    });
});

describe("the video block", () => {
    const block = () =>
        createEditorialBlocks("images", [], mtnManager()).find(
            (each) => each.slug === "video"
        );

    it("is offered with the content blocks", () => {
        expect(
            block()?.fields.map((field) => "name" in field && field.name)
        ).toEqual(["heading", "url", "shape", "poster", "caption"]);
    });

    it("accepts only YouTube and Vimeo links", () => {
        const url = block()?.fields.find(
            (field) => "name" in field && field.name === "url"
        ) as { validate: (value: string) => true | string };
        expect(url.validate("https://youtu.be/dQw4w9WgXcQ")).toBe(true);
        expect(url.validate("https://example.com/video.mp4")).toBe(
            "Paste a link to a YouTube or Vimeo video."
        );
    });

    it("is a poster linking to the video until it's played", () => {
        const html = render({
            heading: "Opening day",
            url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
            caption: "First chair, 8:30 a.m.",
        });
        expect(html).toContain('data-block="video"');
        expect(html).toContain('data-provider="youtube"');
        expect(html).toContain('data-shape="wide"');
        expect(html).toContain(
            '<h2 class="mtn-block__heading">Opening day</h2>'
        );
        expect(html).toContain(
            'href="https://www.youtube.com/watch?v=dQw4w9WgXcQ"'
        );
        expect(html).toContain('aria-label="Play Opening day"');
        expect(html).toContain(
            'src="https://i.ytimg.com/vi/dQw4w9WgXcQ/maxresdefault.jpg"'
        );
        expect(html).toContain("--mtn-video-aspect:16 / 9");
        expect(html).toContain(
            '<figcaption class="mtn-video__caption">First chair, 8:30 a.m.</figcaption>'
        );
        // Nothing from YouTube but the thumbnail until it's pressed.
        expect(html).not.toContain("<iframe");
    });

    it("is vertical for a Short, or as chosen", () => {
        expect(
            render({ url: "https://youtube.com/shorts/dQw4w9WgXcQ" })
        ).toContain('data-shape="vertical"');
        expect(
            render({ url: "https://vimeo.com/76979871", shape: "classic" })
        ).toContain("--mtn-video-aspect:4 / 3");
    });

    it("shows a cover image instead of the video's own", () => {
        const html = render({
            url: "https://vimeo.com/76979871",
            poster: {
                url: "/media/cover.jpg",
                alt: "",
                width: 1600,
                height: 900,
                variants: {
                    small: { url: "/media/cover-600.jpg", width: 600 },
                },
            },
        });
        expect(html).toContain('srcSet="/media/cover-600.jpg 600w');
        expect(html).toContain('aria-label="Play video"');
    });

    it("isn't shown without a video", () => {
        expect(render({ url: "https://example.com" })).toBe("");
    });
});
