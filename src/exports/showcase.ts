/**
 * The showcase: a site with every block, each with its options and edge
 * cases, and every setting filled, on made-up live data. For seeing and
 * testing the whole front end at once, in a database of its own.
 */
export {
    isShowcaseState,
    SHOWCASE_IDS,
    SHOWCASE_STATES,
    showcaseSource,
    type ShowcaseState,
} from "../showcase/source.ts";
export {
    blockPage,
    CORE_BLOCK_EXAMPLES,
    type BlockExample,
    type BlockExamples,
    type ShowcaseContext,
} from "../showcase/examples.ts";
export {
    seedShowcase,
    SHOWCASE_SLUG,
    type ShowcaseResult,
} from "../showcase/seed.ts";
