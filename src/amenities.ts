import type { CollectionSlug, Payload } from "payload";

import type { Amenity } from "./data/types.ts";
import { resortData, resortOptions, type Resort } from "./options.ts";

export interface ExistingAmenity {
    title: string;
    slug: string;
    amenity: string;
}

export interface AmenitySyncPlan {
    /** Documents to create for amenities that don't have one yet. */
    create: { amenity: string; title: string; slug: string }[];
    /** Documents whose amenity no longer exists in the data source. */
    orphaned: { title: string; slug: string }[];
    /** Documents whose amenity has a different name in the data source now. */
    renamed: { title: string; slug: string; amenityName: string }[];
}

export interface AmenitySyncResult extends AmenitySyncPlan {
    status: "draft" | "published";
    /** The data source's name, e.g. "MtnManager". */
    source: string;
}

/**
 * Works out what a sync would do. Existing documents are never changed: their
 * title and story belong to the editor, so renames and deleted amenities
 * are only reported.
 */
export function planAmenitySync(
    amenities: Pick<Amenity, "id" | "name" | "slug">[],
    docs: ExistingAmenity[]
): AmenitySyncPlan {
    const docsByAmenity = new Map(docs.map((doc) => [doc.amenity, doc]));
    const amenityIds = new Set(amenities.map((amenity) => amenity.id));
    const takenSlugs = new Set(docs.map((doc) => doc.slug));

    const create: AmenitySyncPlan["create"] = [];
    const renamed: AmenitySyncPlan["renamed"] = [];
    for (const amenity of amenities) {
        const doc = docsByAmenity.get(amenity.id);
        if (!doc) {
            const slug = uniqueSlug(amenity.slug, takenSlugs);
            takenSlugs.add(slug);
            create.push({ amenity: amenity.id, title: amenity.name, slug });
        } else if (doc.title !== amenity.name) {
            renamed.push({
                title: doc.title,
                slug: doc.slug,
                amenityName: amenity.name,
            });
        }
    }

    const orphaned = docs
        .filter((doc) => !amenityIds.has(doc.amenity))
        .map(({ title, slug }) => ({ title, slug }));

    return { create, orphaned, renamed };
}

function uniqueSlug(slug: string, taken: Set<string>): string {
    if (!taken.has(slug)) return slug;
    for (let n = 2; ; n++) {
        const candidate = `${slug}-${n}`;
        if (!taken.has(candidate)) return candidate;
    }
}

/**
 * Creates a page for every amenity in the resort's data that doesn't have
 * one, as a draft by default so editors choose when it appears on the site.
 * For `resort`, or the site's one resort.
 */
export async function syncAmenities(
    payload: Payload,
    {
        status = "draft",
        resort,
    }: { status?: "draft" | "published"; resort?: Resort } = {}
): Promise<AmenitySyncResult> {
    const live = await resortData({ payload, resort, job: true });
    const { data, source } = live;
    const [amenities, { docs }] = await Promise.all([
        data.getAmenities(),
        // Drafts included: an unpublished document still owns its amenity.
        payload.find({
            overrideAccess: true,
            collection: "amenities" as CollectionSlug,
            pagination: false,
            depth: 0,
            ...resortOptions(live.resort),
        }),
    ]);

    const plan = planAmenitySync(
        amenities,
        docs as unknown as ExistingAmenity[]
    );
    for (const doc of plan.create) {
        await payload.create({
            overrideAccess: true,
            collection: "amenities" as CollectionSlug,
            data: { ...doc, _status: status } as never,
            draft: status === "draft",
            ...resortOptions(live.resort),
        });
    }

    if (plan.create.length) {
        payload.logger.info(
            `MtnCMS: added ${plan.create.length} amenity pages from ${source.name} as ${status === "draft" ? "drafts" : "published"}: ${plan.create.map((p) => p.title).join(", ")}`
        );
    }
    return { ...plan, status, source: source.name };
}
