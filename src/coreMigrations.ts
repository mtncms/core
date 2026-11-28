import type {
    GlobalConfig,
    GlobalSlug,
    Payload,
    PayloadRequest,
} from "payload";

import { scoped } from "./access.ts";
import { ADMIN_GROUPS } from "./admin/groups.ts";

/**
 * Data moves MtnCMS ships with a release that reshapes data: a field moving
 * into an array, one field replacing another. A site keeps its own
 * migrations (`migrate:create` generates them from its config); where the
 * generated migration would drop the old data, it calls the release's
 * helper between the generated create and drop:
 *
 *   await runCoreMigration(hoursSchedules, "up", args);
 *
 * and `"down"` in the same place in `down`. Each helper covers the `_v`
 * version tables.
 */
export interface CoreMigration {
    /** Its release and name, e.g. "0.3/hours-schedules". Never changes. */
    id: string;
    /** What it moves, for the startup check's message. */
    description: string;
    up: (args: CoreMigrationArgs) => Promise<void>;
    down: (args: CoreMigrationArgs) => Promise<void>;
}

/** What a Payload migration gets: its adapter's `db` (Drizzle) and Payload. */
export interface CoreMigrationArgs {
    db?: unknown;
    payload: Payload;
    req?: Partial<PayloadRequest>;
}

/**
 * Every helper MtnCMS has shipped, oldest first. A database must have run
 * each one, or have been created after it (see `markCoreMigrations()`).
 */
export const CORE_MIGRATIONS: readonly CoreMigration[] = [];

export const CORE_MIGRATIONS_GLOBAL = "mtncms-migrations";

/**
 * Which helpers this database has run: a global, hidden in the admin, so
 * Payload's push and `db:sync` keep its table (they drop tables outside
 * the config). Only the local API reads it. Its one field never changes, so a helper
 * can record itself from any migration, whatever the rest of the config
 * looks like by then.
 */
export const coreMigrationsGlobal: GlobalConfig = {
    slug: CORE_MIGRATIONS_GLOBAL,
    label: "Data moves",
    admin: { hidden: true, group: ADMIN_GROUPS.site },
    access: { read: scoped(() => false), update: scoped(() => false) },
    fields: [{ name: "applied", type: "json", label: "Applied" }],
};

/** Runs a helper's SQL, then records it. */
export async function runCoreMigration(
    migration: CoreMigration,
    direction: "up" | "down",
    args: CoreMigrationArgs
): Promise<void> {
    await migration[direction](args);
    const applied = new Set(await appliedIds(args));
    if (direction === "up") applied.add(migration.id);
    else applied.delete(migration.id);
    await record(args, [...applied]);
}

/**
 * Records every helper MtnCMS has as run. The first migration of a site's
 * chain calls it: it only runs on an empty database, which has no data to
 * move.
 */
export async function markCoreMigrations(
    args: CoreMigrationArgs,
    migrations: readonly CoreMigration[] = CORE_MIGRATIONS
): Promise<void> {
    const applied = new Set(await appliedIds(args));
    for (const migration of migrations) applied.add(migration.id);
    await record(args, [...applied]);
}

/** The helpers this database hasn't run, oldest first. */
export async function pendingCoreMigrations(
    payload: Payload,
    migrations: readonly CoreMigration[] = CORE_MIGRATIONS
): Promise<CoreMigration[]> {
    if (!migrations.length) return [];
    const applied = new Set(await appliedIds({ payload }));
    return migrations.filter((migration) => !applied.has(migration.id));
}

/**
 * Stops the site when its database hasn't run a helper this release needs,
 * rather than serve pages with that data dropped. Databases Payload pushes
 * the schema to (in development, unless push is off) never run
 * migrations, so aren't checked.
 */
export async function checkCoreMigrations(
    payload: Payload,
    migrations: readonly CoreMigration[] = CORE_MIGRATIONS
): Promise<void> {
    const pushed =
        (payload.db as { push?: boolean }).push !== false &&
        process.env.NODE_ENV !== "production";
    if (pushed) return;
    const pending = await pendingCoreMigrations(payload, migrations);
    if (!pending.length) return;
    throw new Error(
        "MtnCMS: this database hasn't run the data moves this version of @mtncms/core needs:\n" +
            pending
                .map(
                    (migration) =>
                        `  - ${migration.id}: ${migration.description}`
                )
                .join("\n") +
            "\nCreate a migration (migrate:create) and call each one with runCoreMigration() between its generated create and drop. See @mtncms/core's CHANGELOG.md."
    );
}

async function appliedIds(args: CoreMigrationArgs): Promise<string[]> {
    const doc = (await args.payload.findGlobal({
        overrideAccess: true,
        slug: CORE_MIGRATIONS_GLOBAL as GlobalSlug,
        req: args.req,
        depth: 0,
    })) as { applied?: unknown };
    return Array.isArray(doc.applied)
        ? doc.applied.filter((id): id is string => typeof id === "string")
        : [];
}

async function record(args: CoreMigrationArgs, applied: string[]) {
    await args.payload.updateGlobal({
        overrideAccess: true,
        slug: CORE_MIGRATIONS_GLOBAL as GlobalSlug,
        data: { applied: applied.sort() } as never,
        req: args.req,
        depth: 0,
    });
}

/**
 * For a baseline, a site's migrations squashed into one: whether this
 * database already ran the migrations it replaces. `last` is the newest of
 * them. The baseline's `up` returns early when it did, and records MtnCMS's
 * data moves (`markCoreMigrations()`) when it didn't: then the database is
 * new. A database that ran only some of them has to run the rest with the
 * release before the baseline first.
 */
export async function ranMigrationsBefore(
    args: CoreMigrationArgs,
    last: string
): Promise<boolean> {
    const [table] = await query(
        args,
        "SELECT to_regclass('payload_migrations') AS name"
    );
    if (!table?.name) return false;
    const names = (await query(args, "SELECT name FROM payload_migrations"))
        .map((row) => String(row.name))
        // A database the schema was pushed to (development) has "dev".
        .filter((name) => name !== "dev");
    if (names.includes(last)) return true;
    if (!names.length) return false;
    throw new Error(
        `MtnCMS: this database hasn't run every migration the baseline replaces (the newest is ${last}). Run them with the release before the baseline, then this one.`
    );
}

/** Runs SQL in the migration's transaction. */
async function query(args: CoreMigrationArgs, raw: string) {
    const adapter = args.payload.db as unknown as {
        drizzle: unknown;
        execute: (args: { drizzle: unknown; raw: string }) => Promise<{
            rows: Record<string, unknown>[];
        }>;
    };
    return (await adapter.execute({ drizzle: args.db ?? adapter.drizzle, raw }))
        .rows;
}
