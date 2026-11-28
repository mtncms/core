import type { Payload } from "payload";

/**
 * When a resort's data source last said its data changed, kept in Payload's
 * key-value store (`payload-kv`, in every site's schema), so every server
 * of a deployment reads the same. Cached responses carry it in their key
 * (`FetchCache.version`): a change expires only the pages that show it,
 * and those render with fresh data, while the others keep theirs.
 */
function key(slug: string): string {
    return `mtncms:live-version:${slug}`;
}

/**
 * The resort's version, or undefined when there's none yet: responses are
 * then keyed as they were before versions. When it can't be read, one no
 * response has (`unread:` and `now`), so the render reads the data fresh:
 * what was kept under the last version, or under none, may be from before
 * a change.
 */
export async function liveVersion(
    payload: Payload,
    slug: string,
    now: number = Date.now()
): Promise<string | undefined> {
    try {
        // Saved as a string, but Postgres's JSON column gives back a number.
        const value = await payload.kv.get<string | number>(key(slug));
        return typeof value === "string" || typeof value === "number"
            ? String(value)
            : undefined;
    } catch (error) {
        payload.logger.error(
            { err: error },
            "Reading the live data's version failed"
        );
        return `unread:${now}`;
    }
}

/** Records that the resort's data changed at `now` (ms). Can fail. */
export async function changeLiveVersion(
    payload: Payload,
    slug: string,
    now: number = Date.now()
): Promise<void> {
    await payload.kv.set(key(slug), String(now));
}
