import type { Block } from "payload";

import { createPageBlocks } from "../collections/pages.ts";
import { resolveOptions } from "../options.ts";

/**
 * A blocks field's blocks, with each slug looked up in `from`: the config's
 * `blocks`, which the plugin fills with the page blocks. A slug not there
 * fails the test, as it would fail Payload.
 */
export function resolveBlocks(
    blocks: readonly (Block | string)[],
    from: readonly Block[] = createPageBlocks(
        resolveOptions({ resort: "demo" })
    )
): Block[] {
    return blocks.map((block) => {
        if (typeof block !== "string") return block;
        const found = from.find((candidate) => candidate.slug === block);
        if (!found) throw new Error(`No block "${block}" in the config`);
        return found;
    });
}
