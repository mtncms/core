import { AsyncLocalStorage } from "node:async_hooks";

import type { Payload, RequestContext } from "payload";

/**
 * Visitors' page renders on the database's read replica, everything else
 * on the primary.
 *
 * Payload's Postgres adapter takes `readReplicas` and sends each read
 * outside a transaction to one, unless a write happened on this machine in
 * the last `readReplicasAfterWriteInterval` milliseconds. That's per
 * machine and per deployment, so an editor's read after a save that
 * another machine made can see the replica's older copy, and a replica far
 * behind can serve a page a CDN keeps after the purge meant to clear it. So here every read is on the primary unless it's marked as part of a
 * visitor's render (`replicaContext()`, which the render context's `query`
 * passes), and even then only while the replica keeps up: each machine
 * asks it how far behind it is every few seconds, and above `maxLag`
 * renders use the primary until it catches up.
 *
 * It hooks the adapter's internals (`@payloadcms/drizzle`'s
 * `shouldReadFromPrimary()` reads `lastWriteTimestamp`), which
 * `readReplicas.test.ts` checks against the installed version. Nothing
 * changes on an adapter without replicas.
 */

/** Where a visitor's render marks its queries in Payload's request context. */
export const REPLICA_CONTEXT = "mtncmsReplica";

/**
 * The request context that lets a query read from the replica: for a
 * visitor's page, never an editor's (the admin, the APIs, a draft preview),
 * who reads what they just wrote.
 */
export function replicaContext(): RequestContext {
    return { [REPLICA_CONTEXT]: true };
}

export interface ReadReplicaOptions {
    /**
     * Seconds behind the primary the replica may be and still serve
     * visitors' pages. Keep it well under the CDN's purge delay, so a page
     * rendered after a change and before its purge shows the change.
     * Defaults to 2.
     */
    maxLag?: number;
    /** Seconds between checks of the replica's lag. Defaults to 5. */
    checkEvery?: number;
}

/** The adapter's operations that only read: these may use the replica. */
export const READ_OPERATIONS = [
    "count",
    "countGlobalVersions",
    "countVersions",
    "find",
    "findDistinct",
    "findGlobal",
    "findGlobalVersions",
    "findOne",
    "findVersions",
    "queryDrafts",
] as const;

/**
 * The rest, which run outside any render's mark: what a write reads back
 * goes to the primary, even when a render made the write.
 */
const OTHER_OPERATIONS = [
    "create",
    "createGlobal",
    "createGlobalVersion",
    "createVersion",
    "deleteMany",
    "deleteOne",
    "deleteVersions",
    "updateGlobal",
    "updateGlobalVersion",
    "updateJobs",
    "updateMany",
    "updateOne",
    "updateVersion",
    "upsert",
] as const;

/** What a replica answers: how many seconds of the primary's it hasn't replayed. */
export const LAG_QUERY =
    "SELECT COALESCE(EXTRACT(EPOCH FROM now() - pg_last_xact_replay_timestamp()), 0) AS lag";

/** What's used of the Drizzle instance for a replica. */
interface ReplicaDatabase {
    execute(query: string): Promise<{ rows?: { lag?: unknown }[] }>;
}

/** What's used of a Drizzle adapter with replicas (`@payloadcms/drizzle`). */
interface ReplicatedAdapter {
    /** Set only when the adapter has `readReplicas`. */
    primaryDrizzle?: unknown;
    /** Drizzle's `withReplicas()`, which keeps the replicas' instances. */
    drizzle?: { $replicas?: ReplicaDatabase[] };
    lastWriteTimestamp?: number;
}

/** The replica's lag, as the last check found it. */
export interface ReplicaState {
    /** Seconds behind, from the last check that answered. */
    lag?: number;
    /** Whether visitors' renders read from the replica now. */
    fresh: boolean;
}

const ROUTED = Symbol.for("mtncms.readReplicas");

/** Whether the read in progress is a visitor's, so may use the replica. */
const visitorRead = new AsyncLocalStorage<boolean>();

/**
 * Routes visitors' renders to the adapter's read replicas, while they keep
 * up. Once per adapter (Payload keeps its instance between reloads in
 * development), after it connects and before any read: core's `onInit`.
 * Returns how to read the replica's state, or undefined when the adapter
 * has no replicas, which changes nothing.
 */
export function routeReadsToReplicas(
    payload: Payload,
    options: ReadReplicaOptions = {},
    now: () => number = Date.now
): (() => ReplicaState) | undefined {
    const db = payload.db as unknown as ReplicatedAdapter &
        Record<PropertyKey, unknown>;
    if (!db?.primaryDrizzle) return undefined;
    const existing = db[ROUTED] as (() => ReplicaState) | undefined;
    if (existing) return existing;

    const replicas = db.drizzle?.$replicas ?? [];
    const lag = replicaLag(payload, replicas, options, now);
    db[ROUTED] = lag.state;

    let lastWrite = db.lastWriteTimestamp;
    Object.defineProperty(db, "lastWriteTimestamp", {
        // `shouldReadFromPrimary()` sends a read to the primary while the
        // last write is recent: "always recent" for every read but a
        // visitor's on a replica that keeps up, whatever the adapter's
        // interval. Those keep Payload's own window after a write.
        get: () =>
            visitorRead.getStore() && lag.state().fresh
                ? lastWrite
                : Number.MAX_SAFE_INTEGER,
        set: (time: number) => {
            lastWrite = time;
        },
        configurable: true,
        enumerable: true,
    });

    for (const operation of [...READ_OPERATIONS, ...OTHER_OPERATIONS]) {
        const original = db[operation];
        if (typeof original !== "function") continue;
        const reads = (READ_OPERATIONS as readonly string[]).includes(
            operation
        );
        db[operation] = function (this: unknown, ...args: unknown[]) {
            // Marked or not, explicitly: a read nested in a visitor's
            // without the mark is on the primary.
            return visitorRead.run(reads && markedForReplica(args[0]), () =>
                original.apply(this, args)
            );
        };
    }
    lag.start();
    return lag.state;
}

/** Whether an operation's arguments carry a visitor's render's request. */
function markedForReplica(args: unknown): boolean {
    const req = (args as { req?: { context?: RequestContext } } | undefined)
        ?.req;
    return req?.context?.[REPLICA_CONTEXT] === true;
}

/**
 * The replicas' lag, checked every `checkEvery` seconds. Fresh while the
 * last check answered under `maxLag` for every replica, and recently: a
 * failed check, or none for three intervals (one that hangs), counts as
 * behind, so renders carry on from the primary while a replica is down.
 */
function replicaLag(
    payload: Payload,
    replicas: ReplicaDatabase[],
    options: ReadReplicaOptions,
    now: () => number
) {
    const maxLag = options.maxLag ?? 2;
    const interval = (options.checkEvery ?? 5) * 1000;
    let last: { at: number; lag: number } | undefined;
    let failed: unknown;
    let checking = false;
    let wasFresh = false;

    const state = (): ReplicaState => {
        const fresh =
            !!last &&
            failed === undefined &&
            now() - last.at < interval * 3 &&
            last.lag < maxLag;
        return { lag: last?.lag, fresh };
    };

    const report = () => {
        const { fresh, lag } = state();
        if (fresh === wasFresh) return;
        wasFresh = fresh;
        if (fresh) {
            payload.logger.info(
                `MtnCMS: visitors' pages read from the replica (${lag}s behind).`
            );
        } else {
            payload.logger.warn(
                failed === undefined
                    ? `MtnCMS: visitors' pages read from the primary: the replica is ${lag ?? "?"}s behind.`
                    : `MtnCMS: visitors' pages read from the primary: the replica's lag check failed (${failed instanceof Error ? failed.message : String(failed)}).`
            );
        }
    };

    const check = async () => {
        if (checking) return report();
        checking = true;
        try {
            if (!replicas.length) throw new Error("no replicas");
            const lags = await Promise.all(
                replicas.map(async (replica) => {
                    const result = await replica.execute(LAG_QUERY);
                    const lag = Number(result.rows?.[0]?.lag);
                    if (!Number.isFinite(lag)) {
                        throw new Error("the replica didn't report its lag");
                    }
                    return lag;
                })
            );
            last = { at: now(), lag: Math.max(...lags) };
            failed = undefined;
        } catch (error) {
            failed = error;
        } finally {
            checking = false;
        }
        report();
    };

    return {
        state,
        check,
        start() {
            void check();
            const timer = setInterval(() => void check(), interval);
            // So the check never keeps a process (a CLI command) running.
            timer.unref?.();
        },
    };
}

/** The replica's state, when the adapter has replicas: for a render's span. */
export function replicaState(payload: Payload): ReplicaState | undefined {
    const db = payload.db as unknown as Record<PropertyKey, unknown>;
    return (db?.[ROUTED] as (() => ReplicaState) | undefined)?.();
}
