import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { translator } from "./i18n/index.ts";
import { toSummerTrail } from "./mtnmanager/source.ts";
import { TrailSign } from "./render/trailSigns.tsx";

const en = translator("en-US");

describe("summer trails", () => {
    it("reads what a trail is for and its mountain bike rating", () => {
        expect(
            toSummerTrail({
                uuid: "trail-1",
                name: "Ridge Loop",
                slug: "ridge-loop",
                activities: ["hiking", "mountain_biking"],
                difficulty: "advanced",
                difficultyType: "mtb_technical",
                status: "open",
                conditionNotes: "",
                updatedAt: new Date("2026-07-01T12:00:00Z"),
            })
        ).toMatchObject({
            uses: ["hiking", "mountain_biking"],
            difficulty: "advanced",
            difficultyType: "mtb_technical",
        });
    });
});

describe("trail signs", () => {
    const render = (props: Partial<Parameters<typeof TrailSign>[0]>) =>
        renderToStaticMarkup(
            <TrailSign difficulty={null} region="na" t={en} {...props} />
        );

    it("is titled with its difficulty alone", () => {
        const html = render({ difficulty: "beginner" });
        expect(html).toContain("<title>Beginner</title>");
        expect(html).toContain('aria-label="Beginner"');
    });

    it("is a grey circle without a difficulty, whatever the trail is for", () => {
        const html = render({ difficultyType: "mtb_technical" });
        expect(html).toContain('data-difficulty="unknown"');
        expect(html).not.toContain("data-difficulty-type");
        expect(html).toContain("<circle");
    });

    it("draws a technical rating's trail line, clipped to the shape", () => {
        const html = render({
            difficulty: "expert",
            difficultyType: "mtb_technical",
            region: "eu",
            number: 7,
        });
        expect(html).toContain('data-difficulty-type="mtb_technical"');
        // The same sign in every region, without a number.
        expect(html).toContain('data-region="na"');
        expect(html).toContain('viewBox="0 0 32 24"');
        expect(html).not.toContain("mtn-trail-sign__number");
        const clip = /<clipPath id="([^"]+)"/.exec(html)?.[1];
        expect(clip).toBeTruthy();
        expect(html).toContain(`clip-path="url(#${clip})"`);
    });

    it("puts a freeride rating on the terrain park oval", () => {
        const html = render({
            difficulty: "intermediate",
            difficultyType: "mtb_freeride",
        });
        expect(html).toContain('viewBox="0 0 28 24"');
        expect(html).toContain("mtn-trail-sign__oval");
        expect(html).toContain("<rect");
    });
});
