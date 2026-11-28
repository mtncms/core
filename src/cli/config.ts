import type { Migration, Payload } from "payload";
import type { CLIRuntime } from "payload/cli";

/** Where MtnCMS's commands are listed in `payload --help`. */
export const MTNCMS_COMMANDS = "MtnCMS commands";

/**
 * Payload for a command: no startup hooks (the starter site's seed needs
 * tables a command may be about to make) and, as the `mtncms` command
 * sets `DATABASE_PUSH=false`, no push.
 */
export async function commandPayload(
    getPayload: CLIRuntime["getPayload"]
): Promise<Payload> {
    return await getPayload({ disableOnInit: true });
}

/** What the commands use of a Drizzle adapter, beyond Payload's types. */
export interface DrizzleAdapter {
    schema: unknown;
    drizzle: unknown;
    migrationDir: string;
    /** The site's migrations, from its folder's `index.ts`. */
    prodMigrations?: Migration[];
    tablesFilter?: string[];
    execute: (args: { drizzle: unknown; raw: string }) => Promise<unknown>;
    migrate: (args?: { migrations?: unknown[] }) => Promise<void>;
    migrateDown: () => Promise<void>;
}
