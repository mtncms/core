export { mtnCMS, prepareSite } from "./plugin.ts";
export { defineMtnConfig, type DefineMtnConfigOptions } from "./config.ts";
export {
    getOptions,
    resolveLocale,
    resolveResort,
    resolveSiteUrl,
    resortData,
    resortForSite,
    resortOptions,
    siteSegment,
    type MtnCMSOptions,
    type ResolvedOptions,
    type Terrain,
    type Resort,
    type ResortContext,
    type ResortDirectory,
    type RevalidatedPath,
    type CacheChange,
    type CacheChangeReason,
} from "./options.ts";
export {
    changedTags,
    facetOfTag,
    facetTag,
    liveTag,
    pathTag,
    resortTag,
    secondsUntilMidnight,
    LIVE_FACETS,
    LIVE_KINDS,
    type CacheOptions,
    type FetchCache,
    type LiveFacet,
    type LiveKind,
} from "./liveCache.ts";
export { scoped } from "./access.ts";
export { type ReadReplicaOptions } from "./readReplicas.ts";
export {
    findSettings,
    FOOTER,
    HEADER,
    saveSettings,
    SITE_SETTINGS,
    type SettingsSlug,
} from "./settings.ts";
export {
    resortEntity,
    type ResortEntityFieldOptions,
} from "./fields/resortEntity.ts";
export {
    defineSiteBlock,
    type SiteBlock,
    type SiteBlockConfig,
} from "./blocks/site.ts";
export { BLOCK_GROUPS, blockAdmin } from "./admin/groups.ts";
export {
    buttonLink,
    linkableCollections,
    linkFields,
    links,
} from "./fields/links.ts";

// The data layer: implement DataSource to power a site from another source.
export type * from "./data/types.ts";
export { hasCapability } from "./data/types.ts";
export {
    AMENITY_CATEGORIES,
    ENTITY_TYPES,
    entityCapability,
} from "./data/entities.ts";
export {
    mtnManager,
    type MtnManagerSourceOptions,
} from "./mtnmanager/source.ts";
export type { Webhooks } from "./mtnmanager/webhooks.ts";
export {
    mtnManagerServiceKeys,
    ServiceKeysUnavailable,
    type ServiceKey,
    type ServiceKeys,
} from "./mtnmanager/serviceKeys.ts";
export {
    parseMtnManagerDomain,
    type MtnManagerDomain,
} from "./mtnmanager/domain.ts";
export {
    mtnManagerSignIn,
    type MtnManagerSignInOptions,
} from "./mtnmanager/signIn.ts";

// Signing in with another OpenID Connect provider.
export type { IdTokenClaims, SignInProvider } from "./auth/types.ts";
export { hasRole, ROLES, type Role } from "./access.ts";

export { seedSite, type SeedResult } from "./seed.ts";
export {
    findRedirect,
    normalizeRedirectPath,
    type RedirectTarget,
} from "./redirects.ts";
export { syncAmenities, type AmenitySyncResult } from "./amenities.ts";
export { uploadStorage, type UploadStorageOptions } from "./storage.ts";
