import { describe, expect, it, vi } from "vitest";

import {
    mtnManagerServiceKeys,
    ServiceKeysUnavailable,
} from "./mtnmanager/serviceKeys.ts";

const KEY = {
    kty: "OKP",
    crv: "Ed25519",
    alg: "EdDSA",
    use: "sig",
    x: "abc",
    kid: "one",
};

function setup(...documents: (unknown | Error)[]) {
    let time = 1_000_000;
    const fetcher = vi.fn(async (_url: string | URL | Request) => {
        const next = documents.length > 1 ? documents.shift() : documents[0];
        if (next instanceof Error) throw next;
        return Response.json(next);
    });
    const keys = mtnManagerServiceKeys("mtnmanager.com", {
        fetcher: fetcher as unknown as typeof fetch,
        now: () => time,
    });
    return { keys, fetcher, pass: (ms: number) => (time += ms) };
}

describe("mtnManagerServiceKeys", () => {
    it("fetches a resort's keys from its own address, and remembers them", async () => {
        const { keys, fetcher } = setup({ keys: [KEY] });
        expect(await keys.get("summit-peak")).toEqual([KEY]);
        await keys.get("summit-peak");
        expect(fetcher).toHaveBeenCalledTimes(1);
        expect(fetcher.mock.calls[0]![0]).toBe(
            "https://summit-peak.mtnmanager.com/.well-known/mtnmanager-service-keys.json"
        );
    });

    it("fetches them again once they're an hour old", async () => {
        const { keys, fetcher, pass } = setup({ keys: [KEY] });
        await keys.get("summit-peak");
        pass(60 * 60 * 1000);
        await keys.get("summit-peak");
        expect(fetcher).toHaveBeenCalledTimes(2);
    });

    it("refreshes at most every 30 seconds", async () => {
        const { keys, fetcher, pass } = setup({ keys: [] }, { keys: [KEY] });
        expect(await keys.get("summit-peak")).toEqual([]);
        expect(await keys.refresh("summit-peak")).toEqual([]);
        expect(fetcher).toHaveBeenCalledTimes(1);
        pass(30 * 1000);
        expect(await keys.refresh("summit-peak")).toEqual([KEY]);
        expect(fetcher).toHaveBeenCalledTimes(2);
    });

    it("keeps each resort's apart", async () => {
        const { keys, fetcher } = setup({ keys: [KEY] });
        await keys.get("summit-peak");
        await keys.get("mont-brume");
        expect(fetcher).toHaveBeenCalledTimes(2);
    });

    it("keeps the keys it has when it can't fetch them, and waits to try again", async () => {
        const { keys, fetcher, pass } = setup(
            { keys: [KEY] },
            new Error("down")
        );
        await keys.get("summit-peak");
        pass(60 * 60 * 1000);
        expect(await keys.get("summit-peak")).toEqual([KEY]);
        expect(await keys.refresh("summit-peak")).toEqual([KEY]);
        expect(fetcher).toHaveBeenCalledTimes(2);
    });

    it("is unavailable when it can't fetch them and has none", async () => {
        const { keys } = setup(new Error("down"));
        await expect(keys.get("summit-peak")).rejects.toBeInstanceOf(
            ServiceKeysUnavailable
        );
    });

    it("waits out the cooldown after a failed fetch for a slug with no keys", async () => {
        const { keys, fetcher, pass } = setup(new Error("down"), {
            keys: [KEY],
        });
        for (let i = 0; i < 10; i++) {
            await expect(keys.get("ghost-resort")).rejects.toBeInstanceOf(
                ServiceKeysUnavailable
            );
            await expect(keys.refresh("ghost-resort")).rejects.toBeInstanceOf(
                ServiceKeysUnavailable
            );
            pass(100);
        }
        expect(fetcher).toHaveBeenCalledTimes(1);
        pass(30 * 1000);
        expect(await keys.get("ghost-resort")).toEqual([KEY]);
        expect(fetcher).toHaveBeenCalledTimes(2);
    });

    it("never puts something other than a slug in the address", async () => {
        const { keys, fetcher } = setup({ keys: [KEY] });
        await expect(keys.get("evil.example#")).rejects.toBeInstanceOf(
            ServiceKeysUnavailable
        );
        expect(fetcher).not.toHaveBeenCalled();
    });

    it("leaves out keys of another kind", async () => {
        const { keys } = setup({
            keys: [{ kty: "EC", crv: "P-256", kid: "two" }, KEY, null],
        });
        expect(await keys.get("summit-peak")).toEqual([KEY]);
    });
});
