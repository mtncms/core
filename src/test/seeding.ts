import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { getPayload, type CollectionSlug, type Payload } from "payload";
import { afterAll, beforeAll, vi } from "vitest";

import { defineMtnConfig } from "../config.ts";
import type { DataSource, ResortData } from "../data/types.ts";
import { mtnManager, toResortInfo } from "../mtnmanager/source.ts";
import { resortOptions, type MtnCMSOptions } from "../options.ts";
import { prepareSite } from "../plugin.ts";
import { testDatabase } from "./database.ts";
import { fullReport } from "./fixtures.ts";

/**
 * The starter site made in a real database, as a site's first start (or
 * `setup:site`) makes it: every page saved, so each passes its blocks'
 * validation, as published or draft. Payload pushes a schema once per
 * process, so each test file starts one site.
 */

/** MtnManager's capabilities and widgets, with its data in memory. */
export function fakeMtnManager(): DataSource {
    const data: Partial<ResortData> = {
        getResort: async () => toResortInfo(fullReport()),
        getTrailMaps: async () => [
            {
                id: "map-1",
                name: "Winter",
                url: "https://maps.example.com/map-1",
            },
        ],
        getWebcams: async () => [
            {
                id: "cam-1",
                name: "Summit",
                imageUrl: "https://cams.example.com/summit.jpg",
            },
        ],
        getTerrainParks: async () => [],
        getPowderAlerts: async () => ({
            offered: true,
            signupUrl: "https://alerts.example.com/demo",
            privacyPolicyUrl: "https://alerts.example.com/privacy",
        }),
        getAmenities: async () => [
            {
                id: "lodge-1",
                name: "Base Lodge",
                slug: "base-lodge",
                category: "lodge",
                description: "Food and lockers at the base.",
                imageUrls: [],
                hasHours: false,
                schedules: [],
            },
        ],
    };
    const source = mtnManager();
    return {
        ...source,
        // Any other call is one this test doesn't expect seeding to make.
        connect: () =>
            new Proxy(data, {
                get: (target, name: string) =>
                    target[name as keyof ResortData] ??
                    (() => {
                        throw new Error(`Seeding called ${name}()`);
                    }),
            }) as ResortData,
    };
}

/**
 * A site on its own database, started as `setup:site` starts it, or
 * with an empty database when `prepare` is false.
 */
export function startSite(
    name: string,
    dataSource: DataSource | null,
    {
        onRevalidate,
        demo,
        prepare = true,
    }: Pick<MtnCMSOptions, "onRevalidate" | "demo"> & {
        prepare?: boolean;
    } = {}
) {
    const site: { payload: Payload; errors: unknown[] } = {
        payload: undefined as unknown as Payload,
        errors: [],
    };
    let dir: string;
    let dropDatabase:
        Awaited<ReturnType<typeof testDatabase>>["drop"] | undefined;

    beforeAll(async () => {
        dir = mkdtempSync(path.join(tmpdir(), `mtncms-seed-${name}-`));
        const database = await testDatabase(name);
        dropDatabase = database.drop;
        const config = defineMtnConfig({
            resort: "demo",
            secret: "a secret long enough for the seeding test, 32+",
            db: database.adapter,
            mtncms: {
                dataSource,
                seed: false,
                syncAmenities: false,
                mediaDir: path.join(dir, "media"),
                onRevalidate,
                demo,
            },
        });
        site.payload = await getPayload({ config, key: `seed-${name}` });
        // prepareSite() logs what fails rather than stopping the site.
        vi.spyOn(site.payload.logger, "error").mockImplementation(
            (...args: unknown[]) => {
                site.errors.push(args);
            }
        );
        if (prepare) {
            await prepareSite(site.payload, {
                seed: true,
                syncAmenities: true,
            });
        }
    }, 120_000);

    afterAll(async () => {
        await dropDatabase?.(site.payload);
        rmSync(dir, { recursive: true, force: true });
    });

    return site;
}

export async function starterPagesMade(payload: Payload) {
    const { docs } = await payload.find({
        overrideAccess: true,
        collection: "pages" as CollectionSlug,
        ...resortOptions({ slug: "demo" }),
        draft: true,
        limit: 100,
        depth: 0,
    });
    return docs as unknown as {
        slug: string;
        _status: string;
        layout: { blockType: string }[];
    }[];
}
