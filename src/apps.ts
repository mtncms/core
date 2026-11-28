/**
 * The resort's mobile app, from its App Store and Google Play links in
 * Site settings: badges in the footer, and the tags that let phones offer
 * the app.
 */

export interface AppLinks {
    /** The app's App Store page. */
    appStore?: string | null;
    /** The app's Google Play page. */
    googlePlay?: string | null;
}

/**
 * The app's ID from its App Store link, e.g. "1234567890" from
 * https://apps.apple.com/us/app/summit-peak/id1234567890.
 */
export function appStoreId(url: string | null | undefined): string | null {
    const match = url
        ?.trim()
        .match(
            /^https:\/\/(?:apps|itunes)\.apple\.com\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?app\/(?:[^/?#]+\/)?id(\d+)\/?(?:[?#]|$)/i
        );
    return match?.[1] ?? null;
}

/**
 * The app's package name from its Google Play link, e.g. "com.summitpeak"
 * from https://play.google.com/store/apps/details?id=com.summitpeak.
 */
export function googlePlayId(url: string | null | undefined): string | null {
    let parsed: URL;
    try {
        parsed = new URL(url?.trim() ?? "");
    } catch {
        return null;
    }
    if (
        parsed.protocol !== "https:" ||
        parsed.hostname !== "play.google.com" ||
        parsed.pathname.replace(/\/$/, "") !== "/store/apps/details"
    ) {
        return null;
    }
    const id = parsed.searchParams.get("id");
    return id && /^[A-Za-z]\w*(\.[A-Za-z]\w*)+$/.test(id) ? id : null;
}

/**
 * The links that are to the app's page in its store; null without either.
 */
export function storeLinks(apps: AppLinks | null | undefined): AppLinks | null {
    const appStore = appStoreId(apps?.appStore) ? apps?.appStore?.trim() : null;
    const googlePlay = googlePlayId(apps?.googlePlay)
        ? apps?.googlePlay?.trim()
        : null;
    return appStore || googlePlay ? { appStore, googlePlay } : null;
}
