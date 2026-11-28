/**
 * Starts the local development database over:
 *
 *   mtncms db:reset
 *
 * The tables move to a dated `backup_…` schema in the same database, so
 * nothing is lost, and the next dev server start builds the starter site
 * in an empty one. Only for a database on this machine, and not while
 * anything else is connected to it.
 *
 * A Payload command (`payload mtncms:db-reset`), which `mtncms db:reset`
 * runs with push off.
 */
import { strictObject } from "payload";
import { defineCLICommand } from "payload/cli";

import {
    commandPayload,
    MTNCMS_COMMANDS,
    type DrizzleAdapter,
} from "./config.ts";

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

export const dbResetCommand = defineCLICommand({
    description:
        "Start the local development database over, keeping the old one as a dated backup.",
    helpGroup: MTNCMS_COMMANDS,
    input: strictObject({}),
    handler: async ({ getPayload }) => {
        const payload = await commandPayload(getPayload);
        const db = payload.db as unknown as DrizzleAdapter & {
            poolOptions: { connectionString: string };
        };
        const { hostname } = new URL(db.poolOptions.connectionString);
        if (!LOCAL_HOSTS.has(hostname)) {
            console.error(
                `DATABASE_URL is on ${hostname}; this only resets a database on this machine.`
            );
            return 1;
        }

        const query = async (raw: string) =>
            (
                (await db.execute({ drizzle: db.drizzle, raw })) as {
                    rows: Record<string, unknown>[];
                }
            ).rows;

        const [connections] = await query(
            "SELECT count(*) AS count FROM pg_stat_activity WHERE datname = current_database() AND pid <> pg_backend_pid()"
        );
        if (Number(connections?.count)) {
            console.error(
                "Something else is connected to the database. Stop the dev server first."
            );
            return 1;
        }
        const [tables] = await query(
            "SELECT count(*) AS count FROM pg_tables WHERE schemaname = 'public'"
        );
        if (!Number(tables?.count)) {
            console.log(
                "The database is already empty; the next dev server start fills it."
            );
            return 0;
        }

        const stamp = new Date()
            .toISOString()
            .replace(/[-:]/g, "")
            .replace("T", "_")
            .slice(0, 15);
        const backup = `backup_${stamp}`;
        await query(
            `ALTER SCHEMA public RENAME TO ${backup}; CREATE SCHEMA public;`
        );
        console.log(
            `Moved the tables to the schema ${backup}. The next dev server start makes a new site.`
        );
        return 0;
    },
});
