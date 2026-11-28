import type { Payload } from "payload";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
    forgetAttribution,
    knownAttribution,
    recordAttribution,
} from "./attribution.ts";
import { resolveOptions, resortContext } from "./options.ts";
import { withoutLiveData } from "./data/none.ts";
import { createSettings } from "./collections/settings.ts";
import { mtnManager } from "./mtnmanager/source.ts";
import { footerAttribution, MTNCMS_ATTRIBUTION } from "./render/attribution.ts";

const FIXED_CACHE = () => ({
    revalidate: 60,
    tags: [],
    day: "2026-10-31",
    lifetime: { revalidate: 60, expire: 300 },
    failed: { revalidate: 60, expire: 300 },
});

const resort = { slug: "demo" };

describe("MtnManager's attribution header", () => {
    afterEach(() => {
        vi.unstubAllGlobals();
    });

    function reports(response: Response) {
        vi.stubGlobal(
            "fetch",
            vi.fn(async () => response)
        );
        const attributionRequired = vi.fn();
        const data = mtnManager().connect(resort, {
            cache: FIXED_CACHE,
            attributionRequired,
        });
        return { data, attributionRequired };
    }

    it("requires it when a response says Powered-By: MtnManager", async () => {
        const { data, attributionRequired } = reports(
            Response.json([], { headers: { "Powered-By": "MtnManager" } })
        );
        await data.getAmenities();
        expect(attributionRequired).toHaveBeenCalledWith(true);
    });

    it("doesn't without the header", async () => {
        const { data, attributionRequired } = reports(Response.json([]));
        await data.getAmenities();
        expect(attributionRequired).toHaveBeenCalledWith(false);
    });

    it("ignores failed responses, which may not carry it", async () => {
        const { data, attributionRequired } = reports(
            new Response("Unavailable", { status: 503 })
        );
        await expect(data.getAmenities()).rejects.toThrow();
        expect(attributionRequired).not.toHaveBeenCalled();
    });

    it("asks for the locale's language", async () => {
        const fetch = vi.fn(async (_input: unknown, _init?: RequestInit) =>
            Response.json([])
        );
        vi.stubGlobal("fetch", fetch);
        await mtnManager()
            .connect(resort, { cache: FIXED_CACHE, locale: "fr-CA" })
            .getAmenities();
        const headers = new Headers(fetch.mock.calls[0]?.[1]?.headers);
        expect(headers.get("accept-language")).toBe("fr-CA");
    });

    it("is credited to MtnManager", () => {
        expect(mtnManager().attribution).toMatchObject({
            name: "MtnManager",
            href: "https://mtnmanager.com",
        });
    });
});

describe("recordAttribution", () => {
    function fakePayload(settings: Record<string, unknown>) {
        return {
            config: { custom: { mtncms: resolveOptions({ resort: "demo" }) } },
            // The site's settings document, once there is one.
            find: vi.fn(async () => ({
                docs: Object.keys(settings).length
                    ? [{ id: 1, ...settings }]
                    : [],
            })),
            update: vi.fn(async () => settings),
            logger: { info: vi.fn(), error: vi.fn() },
        };
    }

    async function record(
        payload: ReturnType<typeof fakePayload>,
        required: boolean
    ) {
        recordAttribution(payload as unknown as Payload, resort, required);
        // Outside a request it runs right away, once Next.js fails to defer it.
        await vi.waitFor(() => expect(payload.find).toHaveBeenCalled());
        await new Promise((resolve) => setTimeout(resolve, 0));
    }

    it("saves a change to the site settings", async () => {
        const payload = fakePayload({ siteName: "Demo" });
        await record(payload, false);
        expect(payload.update).toHaveBeenCalledWith(
            expect.objectContaining({
                collection: "site-settings",
                id: 1,
                data: { hideAttribution: true },
            })
        );
    });

    it("leaves settings that already agree, and stops checking", async () => {
        const payload = fakePayload({
            siteName: "Demo",
            hideAttribution: true,
        });
        await record(payload, false);
        expect(payload.update).not.toHaveBeenCalled();
        recordAttribution(payload as unknown as Payload, resort, false);
        expect(payload.find).toHaveBeenCalledTimes(1);
    });

    it("waits until the site has settings, without checking again", async () => {
        const payload = fakePayload({});
        await record(payload, true);
        expect(payload.update).not.toHaveBeenCalled();
        // Seeding reports on every response before it saves the settings.
        recordAttribution(payload as unknown as Payload, resort, true);
        await new Promise((resolve) => setTimeout(resolve, 50));
        expect(payload.find).toHaveBeenCalledTimes(1);
    });

    it("needs no read of its own after a render's read agrees", async () => {
        const settings = { siteName: "Demo", hideAttribution: true };
        const payload = fakePayload(settings);
        knownAttribution(payload as unknown as Payload, resort, settings);
        recordAttribution(payload as unknown as Payload, resort, false);
        await new Promise((resolve) => setTimeout(resolve, 50));
        expect(payload.find).not.toHaveBeenCalled();
    });

    it("saves a report that disagrees with a render's read", async () => {
        const settings = { siteName: "Demo", hideAttribution: true };
        const payload = fakePayload(settings);
        knownAttribution(payload as unknown as Payload, resort, settings);
        await record(payload, true);
        expect(payload.update).toHaveBeenCalledWith(
            expect.objectContaining({ data: { hideAttribution: false } })
        );
    });

    it("checks again once the site settings are saved", async () => {
        const payload = fakePayload({});
        await record(payload, false);
        await forgetAttribution({
            doc: {},
            req: { payload, context: resortContext(resort) },
        } as never);
        recordAttribution(payload as unknown as Payload, resort, false);
        await vi.waitFor(() => expect(payload.find).toHaveBeenCalledTimes(2));
    });
});

describe("site settings", () => {
    it("keep the attribution where editors can't change it", () => {
        const settings = createSettings("images", [], mtnManager()).find(
            (global) => global.slug === "site-settings"
        );
        const field = settings?.fields.find(
            (field) => "name" in field && field.name === "hideAttribution"
        );
        expect(field).toMatchObject({
            type: "checkbox",
            admin: { hidden: true },
        });
        const access = field && "access" in field ? field.access : undefined;
        expect(access?.update?.({} as never)).toBe(false);
    });
});

describe("the footer's credit", () => {
    const none = withoutLiveData("MtnManager");

    it("is the source's, unless it says the resort needn't show it", () => {
        const source = mtnManager();
        expect(footerAttribution(source, {}, {})).toBe(source.attribution);
        expect(
            footerAttribution(source, { hideAttribution: true }, {})
        ).toBeUndefined();
        // Editors can't swap it for MtnCMS's.
        expect(footerAttribution(source, {}, { poweredBy: false })).toBe(
            source.attribution
        );
    });

    it("is MtnCMS's without a source's, unless editors turn it off", () => {
        expect(footerAttribution(none, {}, {})).toBe(MTNCMS_ATTRIBUTION);
        expect(footerAttribution(none, {}, { poweredBy: true })).toBe(
            MTNCMS_ATTRIBUTION
        );
        expect(
            footerAttribution(none, {}, { poweredBy: false })
        ).toBeUndefined();
        expect(MTNCMS_ATTRIBUTION).toMatchObject({
            name: "MtnCMS",
            href: "https://mtncms.com",
        });
    });

    it("can be turned off in the footer's settings only without a source's", () => {
        const poweredBy = (source: Parameters<typeof createSettings>[2]) =>
            createSettings("images", [], source)
                .find((global) => global.slug === "footer")
                ?.fields.find(
                    (field) => "name" in field && field.name === "poweredBy"
                );
        expect(poweredBy(none)).toMatchObject({
            type: "checkbox",
            defaultValue: true,
            admin: { hidden: false },
        });
        expect(poweredBy(mtnManager())).toMatchObject({
            admin: { hidden: true },
        });
    });
});
