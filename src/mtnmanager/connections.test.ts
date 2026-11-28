import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";

import { afterEach, describe, expect, it } from "vitest";

import { onMtnManagerConnections } from "./connections.ts";

let server: Server | undefined;

afterEach(async () => {
    await new Promise((resolve) => server?.close(resolve) ?? resolve(null));
    server = undefined;
});

/** A server answering with `respond`, told how many requests came before. */
async function serve(
    respond: (
        count: number,
        response: import("node:http").ServerResponse
    ) => void
): Promise<{ url: string; requests: () => number }> {
    let count = 0;
    server = createServer((request, response) => respond(count++, response));
    await new Promise<void>((resolve) => server!.listen(0, resolve));
    const { port } = server.address() as AddressInfo;
    return { url: `http://127.0.0.1:${port}/report`, requests: () => count };
}

describe("MtnManager's connections", () => {
    it("send a read again when its connection fails", async () => {
        const { url, requests } = await serve((count, response) => {
            // The first connection closes before answering, as one closed
            // by the other end while idle does.
            if (count === 0) response.socket?.destroy();
            else response.end("ok");
        });
        const response = await fetch(url, onMtnManagerConnections({}));
        expect(await response.text()).toBe("ok");
        expect(requests()).toBe(2);
    });

    it("send a read again only once", async () => {
        const { url, requests } = await serve((_count, response) =>
            response.socket?.destroy()
        );
        await expect(fetch(url, onMtnManagerConnections({}))).rejects.toThrow(
            "fetch failed"
        );
        expect(requests()).toBe(2);
    });

    it("keep the response MtnManager answered with, an error too", async () => {
        const { url, requests } = await serve((_count, response) => {
            response.statusCode = 503;
            response.end("down");
        });
        const response = await fetch(url, onMtnManagerConnections({}));
        expect(response.status).toBe(503);
        expect(requests()).toBe(1);
    });

    it("never send a write again", async () => {
        const { url, requests } = await serve((_count, response) =>
            response.socket?.destroy()
        );
        await expect(
            fetch(url, onMtnManagerConnections({ method: "POST", body: "x" }))
        ).rejects.toThrow("fetch failed");
        expect(requests()).toBe(1);
    });
});
