import type { Payload } from "payload";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
    checkCoreMigrations,
    markCoreMigrations,
    pendingCoreMigrations,
    runCoreMigration,
    type CoreMigration,
} from "./coreMigrations.ts";

/** Payload with the record global in memory. */
function fakePayload({
    push,
    applied = [],
}: { push?: boolean; applied?: string[] } = {}) {
    let stored: unknown = applied;
    const payload = {
        db: { push },
        findGlobal: vi.fn(async () => ({ applied: stored })),
        updateGlobal: vi.fn(
            async ({ data }: { data: { applied: unknown } }) => {
                stored = data.applied;
            }
        ),
    };
    return {
        payload: payload as unknown as Payload,
        applied: () => stored,
    };
}

function migration(id: string): CoreMigration & {
    ran: string[];
} {
    const ran: string[] = [];
    const step = (label: string) => async () => {
        ran.push(label);
    };
    return {
        id,
        description: `Moves ${id}.`,
        up: step("up"),
        down: step("down"),
        ran,
    };
}

describe("core migrations", () => {
    afterEach(() => vi.unstubAllEnvs());

    it("run their SQL, then record it", async () => {
        const hours = migration("0.3/hours");
        const { payload, applied } = fakePayload();
        await runCoreMigration(hours, "up", { payload });
        expect(hours.ran).toEqual(["up"]);
        expect(applied()).toEqual(["0.3/hours"]);

        await runCoreMigration(hours, "down", { payload });
        expect(hours.ran).toEqual(["up", "down"]);
        expect(applied()).toEqual([]);
    });

    it("are all recorded on a new database, which has nothing to move", async () => {
        const { payload, applied } = fakePayload({
            applied: ["0.2/old"],
        });
        await markCoreMigrations({ payload }, [
            migration("0.3/hours"),
            migration("0.4/maps"),
        ]);
        expect(applied()).toEqual(["0.2/old", "0.3/hours", "0.4/maps"]);
    });

    it("stop a site built by migrations when one hasn't run", async () => {
        const all = [migration("0.3/hours"), migration("0.4/maps")];
        const { payload } = fakePayload({
            push: false,
            applied: ["0.3/hours"],
        });
        expect(
            (await pendingCoreMigrations(payload, all)).map((m) => m.id)
        ).toEqual(["0.4/maps"]);
        await expect(checkCoreMigrations(payload, all)).rejects.toThrow(
            /0\.4\/maps: Moves 0\.4\/maps\./
        );
    });

    it("check production databases even when push is on, as Payload doesn't push there", async () => {
        const all = [migration("0.3/hours")];
        const { payload } = fakePayload({ push: true });
        await expect(checkCoreMigrations(payload, all)).resolves.toBe(
            undefined
        );
        vi.stubEnv("NODE_ENV", "production");
        await expect(checkCoreMigrations(payload, all)).rejects.toThrow(
            /0\.3\/hours/
        );
    });

    it("don't look at the database when there are none", async () => {
        const { payload } = fakePayload({ push: false });
        await checkCoreMigrations(payload, []);
        expect(payload.findGlobal).not.toHaveBeenCalled();
    });
});
