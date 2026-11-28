/**
 * Tests the newest migration against an empty database: runs every
 * migration before it, then it up, down and up again. A Payload command
 * (`payload mtncms:migrate-test`), which `mtncms migrate:test` runs on a
 * database of its own, with push off.
 *
 * It catches SQL that fails in either direction. To check a migration that
 * moves data, stop after the earlier migrations with `--before`, add rows in
 * the old shape, then run again with `--continue` to carry on from there.
 */
import { strictObject, z } from "payload";
import { defineCLICommand } from "payload/cli";

import {
    commandPayload,
    MTNCMS_COMMANDS,
    type DrizzleAdapter,
} from "./config.ts";

export const migrateTestCommand = defineCLICommand({
    description:
        "Run the newest migration up, down and up again on an empty database.",
    helpGroup: MTNCMS_COMMANDS,
    input: strictObject({
        before: z
            .optional(z.boolean())
            .check(
                z.describe(
                    "Stop after the earlier migrations, to add rows in the old shape."
                )
            ),
        continue: z
            .optional(z.boolean())
            .check(z.describe("Carry on from where --before stopped.")),
    }),
    handler: async ({ args, getPayload }) => {
        const payload = await commandPayload(getPayload);
        const db = payload.db as unknown as DrizzleAdapter;
        const migrations = db.prodMigrations ?? [];
        const newest = migrations.at(-1);
        if (!newest) {
            console.log("There are no migrations to test.");
            return 0;
        }

        try {
            if (!args.continue) {
                await db.execute({
                    drizzle: db.drizzle,
                    raw: "DROP SCHEMA public CASCADE; CREATE SCHEMA public;",
                });
            }
            console.log(`The migrations before ${newest.name}…`);
            await db.migrate({ migrations: migrations.slice(0, -1) });
            if (args.before) {
                console.log(
                    `Stopped before ${newest.name}. Add rows in the old shape, then run again with --continue.`
                );
                return 0;
            }
            console.log(`${newest.name} up…`);
            await db.migrate({ migrations });
            console.log(`${newest.name} down…`);
            await db.migrateDown();
            console.log(`${newest.name} up again…`);
            await db.migrate({ migrations });
            console.log(`${newest.name} passed.`);
            return 0;
        } catch (error) {
            console.error(`${newest.name} failed:`, error);
            return 1;
        }
    },
});
