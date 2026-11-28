import type { CollectionAfterChangeHook, Payload } from "payload";

import { resolveResort, type Resort } from "./options.ts";
import { findSettings, saveSettings, SITE_SETTINGS } from "./settings.ts";

/**
 * What each resort's site settings say, as far as this server knows: from
 * a render's read of them (`knownAttribution`), else read on the first
 * report. A source reports attribution on every response; one that agrees
 * costs nothing, one that doesn't is saved. Saving the settings has the
 * next report check them again (`forgetAttribution`).
 */
const stored = new WeakMap<Payload, Map<string, boolean>>();
const saving = new WeakMap<Payload, Set<string>>();
/**
 * How often each resort's site settings have changed, so a check that
 * read them before a change isn't remembered after it.
 */
const changes = new WeakMap<Payload, Map<string, number>>();

/**
 * Saves whether the source requires its "Powered by" credit, which the
 * footer reads from the site settings it already has. Reading live data
 * there instead would make every page refresh as often as that data does.
 * Saving refreshes every page, so even pages that never read live data
 * pick up a change.
 */
export function recordAttribution(
    payload: Payload,
    resort: Resort,
    required: boolean
): void {
    const hide = !required;
    const known = stored.get(payload) ?? new Map<string, boolean>();
    stored.set(payload, known);
    const pending = saving.get(payload) ?? new Set<string>();
    saving.set(payload, pending);
    if (known.get(resort.slug) === hide || pending.has(resort.slug)) return;

    pending.add(resort.slug);
    const changed = () => changes.get(payload)?.get(resort.slug) ?? 0;
    const before = changed();
    void afterResponse(async () => {
        try {
            const settings = await findSettings<{
                siteName?: string | null;
                hideAttribution?: boolean;
            }>({ payload, resort }, SITE_SETTINGS, { depth: 0 });
            // Before the starter site is created there's nothing to save to;
            // seeding fills in the settings, which has the next report
            // check again.
            if (
                settings.siteName &&
                Boolean(settings.hideAttribution) !== hide
            ) {
                await saveSettings({ payload, resort }, SITE_SETTINGS, {
                    hideAttribution: hide,
                });
                payload.logger.info(
                    `MtnCMS: the data source ${hide ? "no longer requires" : "requires"} its "Powered by" credit`
                );
            }
            if (changed() === before) known.set(resort.slug, hide);
        } catch (error) {
            payload.logger.error({
                err: error,
                msg: "MtnCMS: couldn't save the data source's attribution",
            });
        } finally {
            pending.delete(resort.slug);
        }
    });
}

/**
 * What a resort's site settings say, from a read made anyway (a render's):
 * reports that agree then need no read of their own.
 */
export function knownAttribution(
    payload: Payload,
    resort: Resort,
    settings: { siteName?: string | null; hideAttribution?: boolean | null }
): void {
    // Without settings there's nothing to save to yet; reports wait for them.
    if (!settings.siteName) return;
    const known = stored.get(payload) ?? new Map<string, boolean>();
    stored.set(payload, known);
    known.set(resort.slug, Boolean(settings.hideAttribution));
}

/** The site settings changed: the next report checks them again. */
export const forgetAttribution: CollectionAfterChangeHook = async ({
    doc,
    req,
}) => {
    const { slug } = await resolveResort(req);
    stored.get(req.payload)?.delete(slug);
    const counts = changes.get(req.payload) ?? new Map<string, number>();
    changes.set(req.payload, counts);
    counts.set(slug, (counts.get(slug) ?? 0) + 1);
    return doc;
};

/**
 * Runs a task once the response is sent, with Next.js's `after()`, so a
 * render neither waits for it nor writes mid-render, and serverless hosts
 * keep running until it's done. Outside a request it runs right away.
 */
async function afterResponse(task: () => Promise<void>): Promise<void> {
    try {
        const { after } = await import("next/server.js");
        after(task);
    } catch {
        await task();
    }
}
