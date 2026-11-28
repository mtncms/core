import { describe, expect, it, vi } from "vitest";

import {
    isShortMapsLink,
    listingEmbedUrl,
    mapsPlace,
    resolveMapsLink,
} from "./render/maps.ts";

const PLACE =
    "https://www.google.com/maps/place/Summit+Peak+Ski+Area/@46.4998,-111.2183,14z/data=!4m6!3m5!1s0x5345449e46b5d0e7:0x3b5f8c4f3c1c4a77!8m2!3d46.5012!4d-111.2047!16s%2Fg%2F1tf2x3_0?entry=ttu";

describe("Google Maps links", () => {
    it("reads a listing's own coordinates and name", () => {
        expect(mapsPlace(PLACE)).toEqual({
            query: "46.5012,-111.2047",
            name: "Summit Peak Ski Area",
            listing: {
                id: "0x5345449e46b5d0e7:0x3b5f8c4f3c1c4a77",
                latitude: "46.5012",
                longitude: "-111.2047",
            },
        });
    });

    it("embeds a listing as Google Maps' embed code does", () => {
        // Checked against Google: this shows the listing, not just a pin.
        expect(
            listingEmbedUrl(
                mapsPlace(
                    "https://www.google.ca/maps/place/Fairview+Ski+Hill/@55.995893,-118.6074919,17z/data=!3m1!4b1!4m6!3m5!1s0x5396c149d5329c15:0x223ae40783d20b2e!8m2!3d55.99589!4d-118.604917!16s%2Fm%2F05h4ssy?entry=ttu"
                ),
                "fr"
            )
        ).toBe(
            "https://www.google.com/maps/embed?pb=!1m18!1m12!1m3!1d3000!2d-118.604917!3d55.99589!2m3!1f0!2f0!3f0!3m2!1i1024!2i768!4f13.1!3m3!1m2!1s0x5396c149d5329c15%3A0x223ae40783d20b2e!2sFairview%20Ski%20Hill!5e0!3m1!1sfr"
        );
        expect(
            listingEmbedUrl(
                {
                    query: "1,2",
                    name: "Bar!",
                    listing: { id: "0x1:0x2", latitude: "1", longitude: "2" },
                },
                "en"
            )
        ).toContain("!2sBar%21!5e0");
        expect(
            listingEmbedUrl(
                mapsPlace("https://www.google.com/maps/@46.0207,7.7491,13z"),
                "en"
            )
        ).toBeNull();
    });

    it("falls back to the view's center, then a search", () => {
        expect(
            mapsPlace("https://www.google.com/maps/@46.0207,7.7491,13z")
        ).toEqual({ query: "46.0207,7.7491" });
        expect(
            mapsPlace("https://maps.google.com/?q=Glatschen+Bergbahnen")
        ).toEqual({ query: "Glatschen Bergbahnen" });
        expect(
            mapsPlace(
                "https://www.google.com/maps/search/?api=1&query=Summit%20Peak"
            )
        ).toEqual({ query: "Summit Peak" });
        expect(mapsPlace("https://www.google.fr/maps/place/Les+Arcs/")).toEqual(
            { query: "Les Arcs", name: "Les Arcs" }
        );
    });

    it("takes only Google Maps links", () => {
        for (const link of [
            "",
            "not a link",
            "https://www.google.com/search?q=Summit+Peak",
            "https://evil.example/maps/place/Summit+Peak/@46.5,-111.2,14z",
            "javascript:alert(1)",
            "https://maps.app.goo.gl/abc123",
        ]) {
            expect(mapsPlace(link)).toBeNull();
        }
    });

    it("knows a short share link", () => {
        expect(isShortMapsLink("https://maps.app.goo.gl/abc123")).toBe(true);
        expect(isShortMapsLink(PLACE)).toBe(false);
    });

    it("follows a short link, past Google's consent page", async () => {
        const consent = `https://consent.google.com/ml?continue=${encodeURIComponent(PLACE)}&gl=FR`;
        const fetcher = vi.fn(
            async () =>
                new Response(null, {
                    status: 302,
                    headers: { location: consent },
                })
        );
        expect(
            await resolveMapsLink(
                " https://maps.app.goo.gl/abc123 ",
                fetcher as unknown as typeof fetch
            )
        ).toBe(PLACE);
        expect(fetcher).toHaveBeenCalledTimes(1);
    });

    it("leaves other links, and short links that lead nowhere, alone", async () => {
        const fetcher = vi.fn(async () => new Response("", { status: 404 }));
        const resolve = (link: string) =>
            resolveMapsLink(link, fetcher as unknown as typeof fetch);
        expect(await resolve(PLACE)).toBe(PLACE);
        expect(await resolve("https://example.com/")).toBe(
            "https://example.com/"
        );
        expect(fetcher).not.toHaveBeenCalled();
        expect(await resolve("https://maps.app.goo.gl/gone")).toBe(
            "https://maps.app.goo.gl/gone"
        );
    });

    it("fetches nothing but Google's short links, on every hop", async () => {
        const fetched: string[] = [];
        const redirectTo = (location: string) =>
            vi.fn(async (url: string) => {
                fetched.push(url);
                return new Response(null, {
                    status: 302,
                    headers: { location },
                });
            });
        const resolve = (link: string, location: string) =>
            resolveMapsLink(
                link,
                redirectTo(location) as unknown as typeof fetch
            );

        // A consent page the editor pastes leads nowhere
        const wrapped = `https://consent.google.com/?continue=${encodeURIComponent("http://127.0.0.1:9/probe")}`;
        expect(await resolve(wrapped, "http://10.0.0.5/")).toBe(wrapped);
        // Nor does a short link's redirect to another host
        expect(
            await resolve(
                "https://maps.app.goo.gl/abc",
                "https://evil.example/x"
            )
        ).toBe("https://maps.app.goo.gl/abc");
        // Nor a consent page that continues somewhere else
        expect(
            await resolve(
                "https://maps.app.goo.gl/abc",
                `https://consent.google.com/?continue=${encodeURIComponent("http://10.0.0.5/")}`
            )
        ).toBe("https://maps.app.goo.gl/abc");
        expect(fetched).toEqual([
            "https://maps.app.goo.gl/abc",
            "https://maps.app.goo.gl/abc",
        ]);
    });
});
