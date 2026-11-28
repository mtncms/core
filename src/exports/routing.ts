// For the site's proxy: no Payload, React or dictionaries.
export {
    isReservedPath,
    isSiteRoute,
    isSiteSlug,
    languageOf,
    localizePath,
    ONE_SITE,
    PREVIEW_PREFIX,
    PREVIEW_ROUTES,
    publicRoute,
    RESERVED_PREFIX,
    RESERVED_PREFIXES,
    RESERVED_SLUGS,
    reservedPrefix,
    RESORT_SLUG,
    routePath,
    SITE_FILES,
    type PublicRoute,
} from "../routing.ts";
export {
    isCrossSiteWrite,
    SESSION_COOKIE,
    type CrossSiteOptions,
} from "../csrf.ts";
// What the site's proxy does for a request: see `siteProxy()`.
export { siteProxy, type SiteProxyOptions } from "../siteProxy.ts";
export { parseStrictTransportSecurity } from "../hsts.ts";
// Pages are never cached past the resort's midnight: a CDN's copy neither.
// A CDN tags each with its site's tag and its own (`pathTag()`), and finds
// the pages that show a change by the facets in their tags.
export {
    facetOfTag,
    pathTag,
    resortTag,
    secondsUntilMidnight,
    type LiveFacet,
} from "../liveCache.ts";
// A deployment serving several resorts finds the resort from the address
// in its proxy, with its own directory.
export type { Resort, ResortDirectory } from "../options.ts";
