import { useId } from "react";

import type { Region } from "../data/types.ts";
import type { Translator } from "../i18n/translator.ts";

const DIFFICULTIES = [
    "beginner",
    "intermediate",
    "advanced",
    "expert",
] as const;

type Difficulty = (typeof DIFFICULTIES)[number];

/** Whether MtnCMS has a sign for a difficulty. */
export function isDifficulty(value: string): value is Difficulty {
    return (DIFFICULTIES as readonly string[]).includes(value);
}

/** The signs' shapes, from Lucide (ISC license). */
const CIRCLE = <circle cx="12" cy="12" r="10" />;
const SQUARE = <rect x="3" y="3" width="18" height="18" rx="2" />;
const DIAMOND = (
    <path d="M2.7 10.3a2.41 2.41 0 0 0 0 3.41l7.59 7.59a2.41 2.41 0 0 0 3.41 0l7.59-7.59a2.41 2.41 0 0 0 0-3.41l-7.59-7.59a2.41 2.41 0 0 0-3.41 0Z" />
);
/** Two diamonds, overlapping; wider than the others. */
const DOUBLE_DIAMOND = (
    <path d="m16 5-2.3-2.29a2.41 2.41 0 0 0-3.41 0L2.7 10.3a2.41 2.41 0 0 0 0 3.41l7.59 7.59a2.41 2.41 0 0 0 3.41 0L16 19l2.29 2.3a2.41 2.41 0 0 0 3.41 0l7.59-7.59a2.41 2.41 0 0 0 0-3.41L21.7 2.71a2.41 2.41 0 0 0-3.41 0Z" />
);

/**
 * Mountain bike signs. Technical: the sign with a trail line through it,
 * more jagged the harder it is.
 */
const MTB_LINES: Record<Difficulty, { d: string; width: number }> = {
    beginner: {
        d: "M.5 10.4c3.5 1.8 5.8 3 8 2.95 3-.05 7-3.15 10.9-3.15 1.3 0 2.4.4 4.1 1.1",
        width: 1.8,
    },
    intermediate: {
        d: "M1.5 9.55c3.5 0 5.5 7 8.4 7 3.1 0 6.3-7.15 9.3-7.15 1.1 0 2 .8 3.3 2",
        width: 1.7,
    },
    advanced: {
        d: "m3 16 3.3-3.1c.8-.8 1.5-1 2 0l1.7 3.8c.5 1.1 1.1.9 1.35-.2L13.1 8c.25-1.2.8-1.3 1.5-.4l2.8 3.7c.5.8 1.1.7 1.6 0l2.2-3",
        width: 1.3,
    },
    expert: {
        d: "M2.8 16.5 5.9 13c.7-.8 1.4-.9 1.8 0l1.9 4.6c.5 1.1 1 1 1.2-.2L12.4 8c.2-1.1.8-1.2 1.3-.3l2.2 3.7c.5.9 1.1.8 1.5-.2l.5-1.6c.3-1 .9-1.3 1.7-.8 1.4.9 2.6 2.2 4 2.2 1.8 0 3-1.4 5-3.7",
        width: 1.4,
    },
};

/**
 * Freeride: the sign shrunk onto the orange oval of terrain park signs, in
 * a 28×24 box. Beginner and intermediate are the usual shapes, moved there;
 * the diamonds have their own paths.
 */
const FREERIDE_INNER: Record<Difficulty, React.JSX.Element> = {
    beginner: <g transform="matrix(0.52 0 0 0.52 7.76 5.76)">{CIRCLE}</g>,
    intermediate: <g transform="matrix(0.52 0 0 0.52 7.76 5.76)">{SQUARE}</g>,
    advanced: (
        <path d="M9.164 11.116a1.253 1.253 0 0 0 0 1.773l3.947 3.947a1.253 1.253 0 0 0 1.773 0l3.947-3.947a1.253 1.253 0 0 0 0-1.773l-3.947-3.947a1.253 1.253 0 0 0-1.773 0Z" />
    ),
    expert: (
        <path d="m14 8.36-1.196-1.19a1.253 1.253 0 0 0-1.773 0l-3.947 3.946a1.253 1.253 0 0 0 0 1.773l3.947 3.947a1.253 1.253 0 0 0 1.773 0L14 15.64l1.19 1.196a1.253 1.253 0 0 0 1.774 0l3.947-3.947a1.253 1.253 0 0 0 0-1.773l-3.947-3.947a1.253 1.253 0 0 0-1.773 0Z" />
    ),
};

/**
 * A trail's difficulty sign, with its number inside when it has one:
 * North American shapes (green circle, blue square, black diamond, double
 * black diamond) or European colored circles. Colored by the
 * `--mtn-color-*` difficulty tokens; an unknown difficulty is a grey
 * circle.
 *
 * A mountain bike trail rated in its own system (`difficultyType`
 * "mtb_technical" or "mtb_freeride") has that system's sign, the same in
 * every region and without its number.
 */
export function TrailSign({
    difficulty,
    difficultyType,
    region,
    number,
    t,
}: {
    difficulty: string | null | undefined;
    difficultyType?: string | null;
    region: Region | null | undefined;
    number?: number | null;
    t: Translator;
}) {
    const clipId = `mtn-sign-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
    const known =
        difficulty && isDifficulty(difficulty) ? difficulty : "unknown";
    const label =
        known === "unknown" ? t("trailSign.unknown") : t(`difficulty.${known}`);
    const mtb =
        known !== "unknown" &&
        (difficultyType === "mtb_technical" ||
            difficultyType === "mtb_freeride")
            ? difficultyType
            : undefined;

    if (mtb === "mtb_freeride" && known !== "unknown") {
        return (
            <svg
                className="mtn-trail-sign"
                data-difficulty={known}
                data-region="na"
                data-difficulty-type={mtb}
                viewBox="0 0 28 24"
                role="img"
                aria-label={label}
            >
                <title>{label}</title>
                <rect
                    className="mtn-trail-sign__oval"
                    x="1"
                    y="5"
                    width="26"
                    height="14"
                    rx="7"
                />
                <g className="mtn-trail-sign__shape">{FREERIDE_INNER[known]}</g>
            </svg>
        );
    }

    const european = region === "eu" && !mtb;
    const wide = !european && known === "expert";
    const shape = european
        ? CIRCLE
        : ((
              {
                  beginner: CIRCLE,
                  intermediate: SQUARE,
                  advanced: DIAMOND,
              } as Record<string, React.JSX.Element>
          )[known] ?? (wide ? DOUBLE_DIAMOND : CIRCLE));
    const digits = number != null && !mtb ? String(number) : "";

    return (
        <svg
            className="mtn-trail-sign"
            data-difficulty={known}
            data-region={european ? "eu" : "na"}
            data-difficulty-type={mtb}
            viewBox={wide ? "0 0 32 24" : "0 0 24 24"}
            role="img"
            aria-label={
                digits
                    ? t("trailSign.numbered", { label, number: digits })
                    : label
            }
        >
            <title>{label}</title>
            <g className="mtn-trail-sign__shape">{shape}</g>
            {mtb === "mtb_technical" && known !== "unknown" ? (
                <>
                    <clipPath id={clipId}>{shape}</clipPath>
                    <path
                        className="mtn-trail-sign__line"
                        d={MTB_LINES[known].d}
                        strokeWidth={MTB_LINES[known].width}
                        clipPath={`url(#${clipId})`}
                    />
                </>
            ) : digits ? (
                <text
                    className="mtn-trail-sign__number"
                    x={wide ? 16 : 12}
                    y="12"
                    textAnchor="middle"
                    dominantBaseline="central"
                    fontSize={digits.length > 2 ? 7 : 9}
                >
                    {digits}
                </text>
            ) : null}
        </svg>
    );
}
