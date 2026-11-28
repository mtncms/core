import type {
    Capability,
    DataSource,
    EntityCapability,
    EntityType,
} from "./types.ts";

export const ENTITY_TYPES: readonly EntityType[] = [
    "area",
    "lift",
    "run",
    "terrain_park",
    "summer_trail",
    "parking_lot",
    "amenity",
    "webcam",
    "trail_map",
];

export const ENTITY_LABELS: Record<EntityType, string> = {
    area: "Area",
    lift: "Lift",
    run: "Run",
    terrain_park: "Terrain park",
    summer_trail: "Summer trail",
    parking_lot: "Parking lot",
    amenity: "Amenity",
    webcam: "Webcam",
    trail_map: "Trail map",
};

/** Amenity categories, in the order directories show them. */
export const AMENITY_CATEGORIES = [
    { label: "Lodges", value: "lodge" },
    { label: "Restaurants", value: "restaurant" },
    { label: "Coffee", value: "coffee" },
    { label: "Bars", value: "bar" },
    { label: "Hotels", value: "hotel" },
    { label: "Ski school", value: "ski_school" },
    { label: "Rentals", value: "rental_shop" },
    { label: "Retail", value: "retail" },
    { label: "Tickets", value: "ticketing" },
    { label: "Childcare", value: "daycare" },
    { label: "Tubing", value: "tubing" },
    { label: "Skating", value: "skating" },
    { label: "Lockers", value: "lockers" },
    { label: "Other", value: "other" },
] as const;

export function isEntityType(value: unknown): value is EntityType {
    return ENTITY_TYPES.includes(value as EntityType);
}

/** The Amenities collection wraps the source's amenities, so they need both of these. */
export function supportsAmenities(
    source: Pick<DataSource, "capabilities">
): boolean {
    return (
        source.capabilities.includes("amenities") &&
        source.capabilities.includes(entityCapability("amenity"))
    );
}

/** The capability a source needs to list this entity type. */
export function entityCapability(type: EntityType): EntityCapability {
    return `entities:${type}`;
}

/**
 * What the highlights block can show: the live data each needs, and what
 * to call several of them in the admin.
 */
export const HIGHLIGHTS = {
    run: { needs: "runs", plural: "Runs" },
    lift: { needs: "lifts", plural: "Lifts" },
    terrain_park: { needs: "terrainParks", plural: "Terrain parks" },
    summer_trail: { needs: "summerTrails", plural: "Summer trails" },
} as const satisfies Partial<
    Record<EntityType, { needs: Capability; plural: string }>
>;

export type HighlightKind = keyof typeof HIGHLIGHTS;

export const HIGHLIGHT_KINDS = Object.keys(HIGHLIGHTS) as HighlightKind[];

export function isHighlightKind(value: unknown): value is HighlightKind {
    return HIGHLIGHT_KINDS.includes(value as HighlightKind);
}

/** Whether the source has this kind's live data. */
export function hasHighlightData(
    source: Pick<DataSource, "capabilities">,
    kind: HighlightKind
): boolean {
    return source.capabilities.includes(HIGHLIGHTS[kind].needs);
}

/** The kinds the block can show: live data, and a list to choose from. */
export function offeredHighlightKinds(
    source: Pick<DataSource, "capabilities">
): HighlightKind[] {
    return HIGHLIGHT_KINDS.filter(
        (kind) =>
            hasHighlightData(source, kind) &&
            source.capabilities.includes(entityCapability(kind))
    );
}
