/**
 * Fails when the config has schema changes no migration covers, or when a
 * migration file is missing from the folder's `index.ts`. A Payload command
 * (`payload mtncms:migrate-check`), which `mtncms migrate:check` runs.
 *
 * It compares the schema the config builds with the snapshot the newest
 * migration saved, as `migrate:create` does, but never asks the rename
 * question: any difference means a migration is missing.
 */
import fs from "node:fs";
import path from "node:path";

import { strictObject } from "payload";
import { defineCLICommand } from "payload/cli";

import {
    commandPayload,
    MTNCMS_COMMANDS,
    type DrizzleAdapter,
} from "./config.ts";

type Snapshot = Record<string, unknown> & {
    version: string;
    tables: Record<string, unknown>;
};

export const migrateCheckCommand = defineCLICommand({
    description:
        "Fail when the config has a schema change no migration covers.",
    helpGroup: MTNCMS_COMMANDS,
    input: strictObject({}),
    handler: async ({ getPayload }) => {
        const payload = await commandPayload(getPayload);
        const db = payload.db as unknown as DrizzleAdapter & {
            requireDrizzleKit: () => Promise<{
                generateDrizzleJson: (schema: unknown) => Promise<Snapshot>;
                upSnapshot?: (snapshot: Snapshot) => Snapshot;
            }>;
        };
        const problems: string[] = [];

        const files = fs.readdirSync(db.migrationDir);
        if (db.prodMigrations) {
            const listed = new Set(
                db.prodMigrations.map((migration) => migration.name)
            );
            for (const file of files) {
                const name = file.replace(/\.ts$/, "");
                if (
                    file.endsWith(".ts") &&
                    name !== "index" &&
                    !listed.has(name)
                ) {
                    problems.push(
                        `${file} isn't in index.ts, so sites won't run it.`
                    );
                }
            }
        }

        const { generateDrizzleJson, upSnapshot } =
            await db.requireDrizzleKit();
        const current = await generateDrizzleJson(db.schema);
        const latest = files
            .filter((file) => file.endsWith(".json"))
            .sort()
            .at(-1);
        if (!latest) {
            problems.push(
                "There's no migration snapshot to compare the config with."
            );
        } else {
            let saved = JSON.parse(
                fs.readFileSync(path.join(db.migrationDir, latest), "utf8")
            ) as Snapshot;
            if (upSnapshot && saved.version < current.version) {
                saved = upSnapshot(saved);
            }
            const changed = changedTables(saved, current);
            if (changed.length) {
                problems.push(
                    `The config's schema differs from ${latest}, in ${changed.join(", ")}. ` +
                        "Create a migration with migrate:create."
                );
            } else if (!same(withoutIds(saved), withoutIds(current))) {
                problems.push(
                    `The config's schema differs from ${latest}. Create a migration with migrate:create.`
                );
            }
        }

        if (problems.length) {
            console.error(problems.join("\n"));
            return 1;
        }
        console.log("The migrations match the config.");
        return 0;
    },
});

/** Tables added, dropped or changed between two snapshots. */
function changedTables(before: Snapshot, after: Snapshot): string[] {
    const names = new Set([
        ...Object.keys(before.tables),
        ...Object.keys(after.tables),
    ]);
    return [...names]
        .filter((name) => !same(before.tables[name], after.tables[name]))
        .sort();
}

/** The snapshot's own ID and its parent's change with every migration. */
function withoutIds(snapshot: Snapshot): Record<string, unknown> {
    const { id: _id, prevId: _prevId, ...rest } = snapshot;
    return rest;
}

function same(a: unknown, b: unknown): boolean {
    return JSON.stringify(sorted(a)) === JSON.stringify(sorted(b));
}

function sorted(value: unknown): unknown {
    if (Array.isArray(value)) return value.map(sorted);
    if (value && typeof value === "object") {
        return Object.fromEntries(
            Object.keys(value)
                .sort()
                .map((key) => [
                    key,
                    sorted((value as Record<string, unknown>)[key]),
                ])
        );
    }
    return value;
}
