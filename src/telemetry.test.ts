import { context, trace } from "@opentelemetry/api";
import { AsyncLocalStorageContextManager } from "@opentelemetry/context-async-hooks";
import {
    BasicTracerProvider,
    InMemorySpanExporter,
    SimpleSpanProcessor,
} from "@opentelemetry/sdk-trace-base";
import type { Payload } from "payload";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import type { ResortData } from "./data/types.ts";
import { errorMessage, traceDatabase, traceResortData } from "./telemetry.ts";

const exporter = new InMemorySpanExporter();
const contextManager = new AsyncLocalStorageContextManager();

beforeAll(() => {
    context.setGlobalContextManager(contextManager.enable());
    trace.setGlobalTracerProvider(
        new BasicTracerProvider({
            spanProcessors: [new SimpleSpanProcessor(exporter)],
        })
    );
});

afterAll(() => {
    trace.disable();
    context.disable();
});

beforeEach(() => exporter.reset());

const spans = () =>
    exporter.getFinishedSpans().map((span) => ({
        name: span.name,
        attributes: span.attributes,
        status: span.status.code,
        parent: span.parentSpanContext?.spanId,
        id: span.spanContext().spanId,
    }));

function fakePayload() {
    const db = {
        name: "postgres",
        calls: [] as unknown[],
        async find(this: { calls: unknown[] }, args: unknown) {
            this.calls.push(args);
            return { docs: [] };
        },
        async findOne(this: { calls: unknown[] }) {
            // An operation that calls another, as adapters' do.
            return (this as unknown as { find(a: unknown): unknown }).find({
                collection: "pages",
            });
        },
        async createVersion() {
            return {};
        },
        async findGlobal() {
            return {};
        },
        async updateOne() {
            throw new Error("conflict");
        },
        async beginTransaction() {
            return "tx";
        },
    };
    return { db } as unknown as Payload & { db: typeof db };
}

describe("traceDatabase", () => {
    it("puts each operation in a span named for it and its collection", async () => {
        const payload = fakePayload();
        traceDatabase(payload);
        await payload.db.find({ collection: "pages", where: {} });
        await payload.db.createVersion({ collectionSlug: "pages" } as never);
        await payload.db.findGlobal({ slug: "site-settings" } as never);
        expect(spans()).toMatchObject([
            {
                name: "payload find pages",
                attributes: {
                    "db.system.name": "postgres",
                    "db.operation.name": "find",
                    "db.collection.name": "pages",
                },
            },
            { name: "payload createVersion pages" },
            {
                name: "payload findGlobal site-settings",
                attributes: { "payload.global": true },
            },
        ]);
    });

    it("keeps the adapter as `this`, and nests operations that call others", async () => {
        const payload = fakePayload();
        traceDatabase(payload);
        await payload.db.findOne({ collection: "pages" } as never);
        expect(payload.db.calls).toEqual([{ collection: "pages" }]);
        const [inner, outer] = spans();
        expect(outer.name).toBe("payload findOne pages");
        expect(inner.parent).toBe(outer.id);
    });

    it("records a failed operation and passes its error on", async () => {
        const payload = fakePayload();
        traceDatabase(payload);
        await expect(
            payload.db.updateOne({ collection: "pages" } as never)
        ).rejects.toThrow("conflict");
        expect(spans()).toMatchObject([
            { name: "payload updateOne pages", status: 2 },
        ]);
    });

    it("leaves transactions alone, and wraps an adapter only once", async () => {
        const payload = fakePayload();
        traceDatabase(payload);
        traceDatabase(payload);
        await payload.db.beginTransaction();
        await payload.db.find({ collection: "pages" } as never);
        expect(spans().map((span) => span.name)).toEqual([
            "payload find pages",
        ]);
    });
});

describe("traceResortData", () => {
    const data = {
        getLifts: async () => [{ id: "1" }],
        getWeather: async () => {
            throw new Error("down");
        },
    } as unknown as ResortData;

    it("puts each read in a span with the resort and source", async () => {
        const traced = traceResortData(data, { slug: "summit-peak" }, "Test");
        expect(await traced.getLifts()).toEqual([{ id: "1" }]);
        await expect(traced.getWeather()).rejects.toThrow("down");
        expect(spans()).toMatchObject([
            {
                name: "data getLifts",
                attributes: {
                    "mtncms.resort": "summit-peak",
                    "mtncms.source": "Test",
                },
                status: 0,
            },
            { name: "data getWeather", status: 2 },
        ]);
    });
});

describe("errorMessage", () => {
    it("says what caused an error, with codes", () => {
        const socket = Object.assign(new Error("other side closed"), {
            code: "UND_ERR_SOCKET",
        });
        const failed = new TypeError("fetch failed", { cause: socket });
        expect(
            errorMessage(new Error("The request failed", { cause: failed }))
        ).toBe(
            "The request failed: fetch failed: other side closed (UND_ERR_SOCKET)"
        );
        expect(errorMessage("down")).toBe("down");
    });

    it("puts the cause in a failed read's span", async () => {
        const traced = traceResortData(
            {
                getLifts: async () => {
                    throw new Error("The request failed", {
                        cause: new TypeError("fetch failed"),
                    });
                },
            } as unknown as ResortData,
            { slug: "summit-peak" },
            "Test"
        );
        await expect(traced.getLifts()).rejects.toThrow();
        expect(exporter.getFinishedSpans()[0]?.status.message).toBe(
            "The request failed: fetch failed"
        );
    });
});
