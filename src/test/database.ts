import { postgresAdapter } from "@payloadcms/db-postgres";
import pg from "pg";
import type { Payload } from "payload";

const SERVER =
    process.env.POSTGRES_URL ||
    "postgres://mtncms:mtncms@127.0.0.1:5433/mtncms";

/** Runs statements on the server, outside the database they change. */
async function onServer(...statements: string[]) {
    const client = new pg.Client({ connectionString: SERVER });
    try {
        await client.connect();
    } catch (cause) {
        throw new Error(
            `The tests need a Postgres at ${new URL(SERVER).host} (see POSTGRES_URL).`,
            { cause }
        );
    }
    try {
        for (const statement of statements) await client.query(statement);
    } finally {
        await client.end();
    }
}

/**
 * An empty database for one test file, which Payload pushes the schema to.
 * Named for the test, so a run that crashed is cleared by the next one.
 */
export async function testDatabase(name: string) {
    const database = `mtncms_test_${name.replace(/\W/g, "_")}`;
    const drop = `DROP DATABASE IF EXISTS ${database} WITH (FORCE)`;
    await onServer(drop, `CREATE DATABASE ${database}`);

    const url = new URL(SERVER);
    url.pathname = `/${database}`;
    return {
        adapter: postgresAdapter({
            pool: { connectionString: url.toString() },
            push: true,
        }),
        /** Stops Payload, closes its connections and drops the database. */
        drop: async (payload?: Payload) => {
            const pool = (payload?.db as { pool?: pg.Pool } | undefined)?.pool;
            await payload?.destroy();
            await pool?.end();
            await onServer(drop);
        },
    };
}
