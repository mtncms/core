import type { Widgets } from "../data/types.ts";

/** MtnManager's hosted widgets, embedded from the URLs its API returns. */
export const MTNMANAGER_WIDGETS: Widgets = {
    heightMessage: "mtnmanager-frame-height",
};

/**
 * A widget's `hostedUrl` in `locale`'s language; the widget otherwise
 * follows the browser's.
 */
export function widgetUrl(hostedUrl: string, locale?: string): string {
    if (!locale) return hostedUrl;
    const url = new URL(hostedUrl);
    url.searchParams.set("language", locale);
    return url.toString();
}
