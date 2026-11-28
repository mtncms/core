import { context, trace } from "@opentelemetry/api";
import { AsyncLocalStorageContextManager } from "@opentelemetry/context-async-hooks";
import {
    BasicTracerProvider,
    InMemorySpanExporter,
    SimpleSpanProcessor,
} from "@opentelemetry/sdk-trace-base";
import type { PayloadRequest } from "payload";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import {
    createMedia,
    mediaTransformer,
    ORIGINAL_ONLY_CONTEXT,
} from "./collections/media.ts";

function upload(context: Record<string, unknown>) {
    return {
        collectionSlug: "images",
        doc: {},
        mimeType: "image/webp",
        operation: "upload" as const,
        originalDoc: {},
        req: { context } as unknown as PayloadRequest,
    };
}

describe("mediaTransformer", () => {
    it("resizes uploads, except one made to be stored as it is", async () => {
        const transformer = mediaTransformer("images");
        expect(await transformer.canTransform?.(upload({}))).toMatchObject({
            canTransform: true,
        });
        expect(
            await transformer.canTransform?.(
                upload({ [ORIGINAL_ONLY_CONTEXT]: true })
            )
        ).toBe(false);
    });
});

describe("tracing the media collection's image processing", () => {
    const exporter = new InMemorySpanExporter();

    beforeAll(() => {
        context.setGlobalContextManager(
            new AsyncLocalStorageContextManager().enable()
        );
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

    it("puts each file Sharp makes in a span", async () => {
        const transformer = mediaTransformer("images");
        const file = new File([new Uint8Array(16)], "photo.png", {
            type: "image/png",
        });
        await transformer.transformFile?.({
            collectionSlug: "images",
            doc: {},
            file,
            options: { kind: "main", collectionUpload: {} },
            originalDoc: {},
            originalSource: {} as never,
            req: { context: {} } as unknown as PayloadRequest,
            source: {} as never,
        });
        expect(
            exporter.getFinishedSpans().map((span) => ({
                name: span.name,
                attributes: span.attributes,
            }))
        ).toEqual([
            {
                name: "sharp original images",
                attributes: {
                    "db.collection.name": "images",
                    "mtncms.image.size": "original",
                    "mtncms.image.type": "image/png",
                    "mtncms.image.bytes": 16,
                    "mtncms.image.result": "continue",
                },
            },
        ]);
    });
});

describe("the media collection's admin thumbnail", () => {
    const upload = createMedia("images").upload;
    const thumbnail =
        typeof upload === "object" ? upload.adminThumbnail : undefined;
    const of = (doc: Record<string, unknown>) =>
        typeof thumbnail === "function" ? thumbnail({ doc }) : thumbnail;

    it("is the small copy, at the address its storage gave it", () => {
        expect(
            of({
                url: "/files/images/1e51/lift.webp",
                variants: {
                    small: { url: "/files/images/1e51/lift-480x320.webp" },
                },
            })
        ).toBe("/files/images/1e51/lift-480x320.webp");
    });

    it("is the file itself when it has no small copy", () => {
        expect(
            of({
                url: "/files/images/1e51/sample-hero.webp",
                variants: { small: { url: null } },
            })
        ).toBe("/files/images/1e51/sample-hero.webp");
        expect(of({})).toBeNull();
    });
});
