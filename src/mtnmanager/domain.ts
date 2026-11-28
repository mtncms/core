/** A resort's MtnManager address, split into what the plugin's options take. */
export interface MtnManagerDomain {
    /** The resort's slug, e.g. "demo". */
    resort: string;
    /** The domain resorts are subdomains of, e.g. "mtnmanager.com". */
    apiBaseDomain: string;
}

/**
 * Reads a resort's MtnManager address, e.g. https://demo.mtnmanager.com
 * (or demo.mtnmanager.com): the resort is its first label, and the rest is
 * the MtnManager environment, so a staging one works the same way.
 */
export function parseMtnManagerDomain(value: string): MtnManagerDomain {
    const trimmed = value.trim();
    let url: URL | undefined;
    try {
        url = new URL(
            /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed)
                ? trimmed
                : `https://${trimmed}`
        );
    } catch {
        // Reported below.
    }
    const [resort, ...rest] = url?.hostname.split(".") ?? [];
    if (
        !url ||
        url.protocol !== "https:" ||
        (url.pathname !== "/" && url.pathname !== "") ||
        url.search ||
        url.port ||
        rest.length < 2
    ) {
        throw new Error(
            `MtnCMS: "${value}" is not a resort's MtnManager address. Use its full address, e.g. https://demo.mtnmanager.com.`
        );
    }
    return { resort, apiBaseDomain: rest.join(".") };
}
