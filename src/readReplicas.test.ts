import { createRequire } from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";

import type { Payload } from "payload";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
    LAG_QUERY,
    REPLICA_CONTEXT,
    replicaContext,
    replicaState,
    routeReadsToReplicas,
} from "./readReplicas.ts";
import { resortContext } from "./options.ts";

/**
 * `@payloadcms/drizzle`'s own `getTransaction()`, which each operation asks
 * for its Drizzle instance: not exported, so loaded from its file. When an
 * update of Payload moves or changes it, these tests fail.
 */
async function payloadGetTransaction(): Promise<
    (adapter: unknown, req?: unknown) => Promise<unknown>
> {
    const entry = createRequire(import.meta.url).resolve("@payloadcms/drizzle");
    const file = path.join(
        path.dirname(entry),
        "utilities",
        "getTransaction.js"
    );
    return (await import(pathToFileURL(file).href)).getTransaction;
}

const PRIMARY = { name: "primary" };
const REPLICA_DB = { name: "replica" };

interface FakeAdapter {
    name: string;
    primaryDrizzle?: unknown;
    drizzle: unknown;
    lastWriteTimestamp?: number;
    readReplicasAfterWriteInterval: number;
    sessions: Record<string, { db: unknown }>;
    [operation: string]: unknown;
}

/**
 * A Drizzle adapter with replicas, whose operations answer with the
 * instance Payload's `getTransaction()` picks for them, as the adapter's
 * do: the replica, the primary or the transaction's.
 */
function fakePayload(
    getTransaction: (adapter: unknown, req?: unknown) => Promise<unknown>,
    options: {
        replicas?: boolean;
        lag?: () => Promise<unknown> | unknown;
    } = {}
) {
    const lagQueries: string[] = [];
    const replica = {
        async execute(query: string) {
            lagQueries.push(query);
            return { rows: [{ lag: await (options.lag ?? (() => 0))() }] };
        },
    };
    const db: FakeAdapter = {
        name: "postgres",
        drizzle:
            options.replicas === false
                ? PRIMARY
                : { ...REPLICA_DB, $primary: PRIMARY, $replicas: [replica] },
        ...(options.replicas !== false && { primaryDrizzle: PRIMARY }),
        readReplicasAfterWriteInterval: 2000,
        sessions: { tx: { db: { name: "transaction" } } },
    };
    const reads = async function (this: FakeAdapter, args: { req?: unknown }) {
        return getTransaction(this, args?.req);
    };
    for (const name of [
        "find",
        "findOne",
        "findGlobal",
        "count",
        "queryDrafts",
    ]) {
        db[name] = reads;
    }
    // A write that reads its row back, as the adapter's `upsertRow()` does.
    db.updateOne = async function (this: FakeAdapter, args: { req?: unknown }) {
        this.lastWriteTimestamp = Date.now();
        return getTransaction(this, args?.req);
    };
    // An operation that calls another, unmarked, as hooks can.
    db.findVersions = async function (this: FakeAdapter) {
        return (this.find as typeof reads).call(this, {
            req: { context: {} },
        });
    };
    const logger = { info: vi.fn(), warn: vi.fn() };
    const payload = { db, logger } as unknown as Payload;
    return { payload, db, logger, lagQueries };
}

const visitor = { req: { context: { ...replicaContext() } } };
const editor = { req: { context: {}, user: { id: 1 } } };

/** Lets the first lag check answer. */
const settle = () => vi.advanceTimersByTimeAsync(0);

let getTransaction: Awaited<ReturnType<typeof payloadGetTransaction>>;

beforeEach(async () => {
    getTransaction ??= await payloadGetTransaction();
    vi.useFakeTimers();
});

afterEach(() => {
    vi.useRealTimers();
});

describe("Payload's getTransaction(), with the routing in place", () => {
    it("still gives an unmarked read the primary and a marked one the replica", async () => {
        const { payload, db } = fakePayload(getTransaction);
        routeReadsToReplicas(payload);
        await settle();
        const find = db.find as (args: unknown) => Promise<unknown>;
        expect(await find.call(db, editor)).toBe(PRIMARY);
        expect(await find.call(db, visitor)).toMatchObject(REPLICA_DB);
    });

    it("still decides from lastWriteTimestamp (unrouted)", async () => {
        const { db } = fakePayload(getTransaction);
        expect(await getTransaction(db)).toMatchObject(REPLICA_DB);
        db.lastWriteTimestamp = Date.now();
        expect(await getTransaction(db)).toBe(PRIMARY);
    });
});

describe("routeReadsToReplicas", () => {
    it("sends a visitor's render to the replica", async () => {
        const { payload, db } = fakePayload(getTransaction);
        routeReadsToReplicas(payload);
        await settle();
        for (const op of ["find", "findOne", "findGlobal", "count"]) {
            const read = db[op] as (args: unknown) => Promise<unknown>;
            expect(await read.call(db, visitor)).toMatchObject(REPLICA_DB);
        }
    });

    it("keeps the render context's own query on the replica", async () => {
        const { payload, db } = fakePayload(getTransaction);
        routeReadsToReplicas(payload);
        await settle();
        const find = db.find as (args: unknown) => Promise<unknown>;
        const context = {
            ...resortContext({ slug: "demo" } as never),
            ...replicaContext(),
        };
        expect(await find.call(db, { req: { context } })).toMatchObject(
            REPLICA_DB
        );
        expect(context[REPLICA_CONTEXT]).toBe(true);
    });

    it("keeps editors, draft previews and unmarked reads on the primary", async () => {
        const { payload, db } = fakePayload(getTransaction);
        routeReadsToReplicas(payload);
        await settle();
        const find = db.find as (args: unknown) => Promise<unknown>;
        // The admin, REST and GraphQL: no mark.
        expect(await find.call(db, editor)).toBe(PRIMARY);
        // A draft preview's render context has no mark either.
        expect(
            await find.call(db, {
                req: { context: resortContext({ slug: "demo" } as never) },
            })
        ).toBe(PRIMARY);
        // No request at all: a job, a script.
        expect(await find.call(db, {})).toBe(PRIMARY);
        expect(await find.call(db, undefined)).toBe(PRIMARY);
    });

    it("keeps an unmarked read nested in a visitor's on the primary", async () => {
        const { payload, db } = fakePayload(getTransaction);
        routeReadsToReplicas(payload);
        await settle();
        const findVersions = db.findVersions as (
            args: unknown
        ) => Promise<unknown>;
        expect(await findVersions.call(db, visitor)).toBe(PRIMARY);
    });

    it("reads a write back from the primary, even in a visitor's render", async () => {
        const { payload, db } = fakePayload(getTransaction);
        routeReadsToReplicas(payload);
        await settle();
        const updateOne = db.updateOne as (args: unknown) => Promise<unknown>;
        expect(await updateOne.call(db, visitor)).toBe(PRIMARY);
    });

    it("keeps Payload's window after a write on this machine", async () => {
        const { payload, db } = fakePayload(getTransaction);
        routeReadsToReplicas(payload);
        await settle();
        const find = db.find as (args: unknown) => Promise<unknown>;
        await (db.updateOne as (args: unknown) => Promise<unknown>).call(
            db,
            editor
        );
        expect(await find.call(db, visitor)).toBe(PRIMARY);
        await vi.advanceTimersByTimeAsync(2500);
        expect(await find.call(db, visitor)).toMatchObject(REPLICA_DB);
    });

    it("leaves a transaction's reads on its connection", async () => {
        const { payload, db } = fakePayload(getTransaction);
        routeReadsToReplicas(payload);
        await settle();
        const find = db.find as (args: unknown) => Promise<unknown>;
        expect(
            await find.call(db, {
                req: { ...visitor.req, transactionID: "tx" },
            })
        ).toEqual({ name: "transaction" });
    });

    it("sends renders to the primary while the replica is behind", async () => {
        let lag = 0;
        const { payload, db, logger } = fakePayload(getTransaction, {
            lag: () => lag,
        });
        const state = routeReadsToReplicas(payload, { maxLag: 2 })!;
        await settle();
        const find = db.find as (args: unknown) => Promise<unknown>;
        expect(await find.call(db, visitor)).toMatchObject(REPLICA_DB);
        expect(logger.info).toHaveBeenCalledTimes(1);

        lag = 3.5;
        await vi.advanceTimersByTimeAsync(5000);
        expect(state()).toEqual({ lag: 3.5, fresh: false });
        expect(await find.call(db, visitor)).toBe(PRIMARY);
        expect(logger.warn).toHaveBeenCalledWith(
            expect.stringContaining("3.5s behind")
        );

        lag = 0.4;
        await vi.advanceTimersByTimeAsync(5000);
        expect(await find.call(db, visitor)).toMatchObject(REPLICA_DB);
        expect(logger.info).toHaveBeenCalledTimes(2);
    });

    it("sends renders to the primary when the lag check fails", async () => {
        let fail = false;
        const { payload, db, logger } = fakePayload(getTransaction, {
            lag: () => {
                if (fail) throw new Error("connection refused");
                return 0;
            },
        });
        routeReadsToReplicas(payload);
        await settle();
        const find = db.find as (args: unknown) => Promise<unknown>;
        expect(await find.call(db, visitor)).toMatchObject(REPLICA_DB);
        fail = true;
        await vi.advanceTimersByTimeAsync(5000);
        expect(await find.call(db, visitor)).toBe(PRIMARY);
        expect(logger.warn).toHaveBeenCalledWith(
            expect.stringContaining("connection refused")
        );
    });

    it("sends renders to the primary when the lag check stops answering", async () => {
        let hang = false;
        const { payload, db, lagQueries } = fakePayload(getTransaction, {
            lag: () => (hang ? new Promise(() => {}) : 0),
        });
        routeReadsToReplicas(payload, { checkEvery: 5 });
        await settle();
        const find = db.find as (args: unknown) => Promise<unknown>;
        expect(lagQueries).toEqual([LAG_QUERY]);
        hang = true;
        await vi.advanceTimersByTimeAsync(10_000);
        expect(await find.call(db, visitor)).toMatchObject(REPLICA_DB);
        await vi.advanceTimersByTimeAsync(5_000);
        expect(await find.call(db, visitor)).toBe(PRIMARY);
        // One check at a time: the hung one isn't joined by others.
        expect(lagQueries).toHaveLength(2);
    });

    it("reads the primary until the first check answers", async () => {
        const { payload, db } = fakePayload(getTransaction, {
            lag: () => new Promise(() => {}),
        });
        routeReadsToReplicas(payload);
        await settle();
        const find = db.find as (args: unknown) => Promise<unknown>;
        expect(await find.call(db, visitor)).toBe(PRIMARY);
        expect(replicaState(payload)).toEqual({
            lag: undefined,
            fresh: false,
        });
    });

    it("changes nothing on an adapter without replicas", async () => {
        const { payload, db, lagQueries } = fakePayload(getTransaction, {
            replicas: false,
        });
        const find = db.find;
        expect(routeReadsToReplicas(payload)).toBeUndefined();
        await settle();
        expect(db.find).toBe(find);
        expect(
            Object.getOwnPropertyDescriptor(db, "lastWriteTimestamp")
        ).toBeUndefined();
        expect(lagQueries).toEqual([]);
        expect(replicaState(payload)).toBeUndefined();
    });

    it("routes once per adapter", async () => {
        const { payload, db, lagQueries } = fakePayload(getTransaction);
        const first = routeReadsToReplicas(payload);
        const find = db.find;
        expect(routeReadsToReplicas(payload)).toBe(first);
        expect(db.find).toBe(find);
        await settle();
        expect(lagQueries).toHaveLength(1);
    });
});
