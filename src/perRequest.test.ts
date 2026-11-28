import { describe, expect, it, vi } from "vitest";

import { RESORT_CONTEXT, resolveOptions } from "./options.ts";
import { forgetPerRequest, perRequest } from "./perRequest.ts";

const payload = {
    config: { custom: { mtncms: resolveOptions({ resort: "demo" }) } },
};
const request = (context: Record<string, unknown> = {}) =>
    ({ payload, context, headers: new Headers() }) as never;

describe("perRequest", () => {
    it("reads once a request, again after it's forgotten or fails", async () => {
        const req = request();
        const read = vi.fn(async () => 1);
        await Promise.all([
            perRequest(req, "a", read),
            perRequest(req, "a", read),
        ]);
        expect(read).toHaveBeenCalledTimes(1);
        await perRequest(request(), "a", read);
        await perRequest(req, "b", read);
        expect(read).toHaveBeenCalledTimes(3);

        forgetPerRequest(req, "a");
        await perRequest(req, "a", read);
        expect(read).toHaveBeenCalledTimes(4);

        const failing = vi.fn(async () => {
            throw new Error("down");
        });
        await expect(perRequest(req, "c", failing)).rejects.toThrow("down");
        await expect(perRequest(req, "c", failing)).rejects.toThrow("down");
        expect(failing).toHaveBeenCalledTimes(2);
    });

    it("shares a read with the copies of the request Payload gives access rules", async () => {
        const req = request();
        const read = vi.fn(async () => 1);
        await perRequest(req, "a", read);
        // With a new context, as each local API call it's passed makes.
        await perRequest(
            { ...(req as object), context: {} } as never,
            "a",
            read
        );
        expect(read).toHaveBeenCalledTimes(1);
    });

    it("keeps each resort's apart", async () => {
        const context: Record<string, unknown> = {};
        const req = request(context);
        const read = vi.fn(async () => 1);
        await perRequest(req, "a", read);
        context[RESORT_CONTEXT] = { slug: "mont-brume" };
        await perRequest(req, "a", read);
        expect(read).toHaveBeenCalledTimes(2);
    });

    it("reads every time without a request", async () => {
        const read = vi.fn(async () => 1);
        await perRequest(undefined, "a", read);
        await perRequest(undefined, "a", read);
        expect(read).toHaveBeenCalledTimes(2);
    });
});
