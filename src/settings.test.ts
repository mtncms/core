import type { ListViewServerProps, Payload } from "payload";
import { describe, expect, it, vi } from "vitest";

import { SettingsList } from "./admin/SettingsList.tsx";
import { mtnManagerSignIn } from "./mtnmanager/signIn.ts";
import {
    RESORT_CONTEXT,
    resolveOptions,
    type ResortDirectory,
} from "./options.ts";
import {
    FAVICON_RULE,
    HOME_SCREEN_ICON_RULE,
    ICON_MAX_BYTES,
    iconProblem,
} from "./collections/settings.ts";
import {
    findSettings,
    forgetSettingsReads,
    saveSettings,
    settingsAccess,
} from "./settings.ts";

const provider = mtnManagerSignIn({ clientId: "c", clientSecret: "s" });

const redirect = vi.hoisted(() =>
    vi.fn((url: string) => {
        throw new Error(`redirect ${url}`);
    })
);
vi.mock("next/navigation.js", () => ({ redirect }));

function site(docs: Record<string, unknown>[], resorts?: ResortDirectory) {
    const payload = {
        config: {
            custom: {
                mtncms: resolveOptions({
                    resort: "demo",
                    resorts,
                    ...(resorts && { signIn: provider, passwordSignIn: false }),
                }),
            },
        },
        find: vi.fn(async () => ({ docs })),
        create: vi.fn(async () => ({})),
        update: vi.fn(async () => ({})),
    };
    return payload;
}

const several = { fromHost: async () => undefined, get: async () => undefined };
const summitPeak = { slug: "summit-peak" };

describe("a resort's settings", () => {
    it("are the site's one document, with one resort", async () => {
        const payload = site([{ id: 1, siteName: "Demo" }]);
        expect(
            await findSettings(
                { payload: payload as unknown as Payload },
                "site-settings"
            )
        ).toEqual({ id: 1, siteName: "Demo" });
        expect(payload.find).toHaveBeenCalledWith(
            expect.objectContaining({
                collection: "site-settings",
                where: undefined,
                limit: 1,
            })
        );
    });

    it("are the resort's document, on a deployment serving several", async () => {
        const payload = site([], several);
        expect(
            await findSettings(
                { payload: payload as unknown as Payload, resort: summitPeak },
                "header"
            )
        ).toEqual({});
        expect(payload.find).toHaveBeenCalledWith(
            expect.objectContaining({
                collection: "header",
                where: { resort: { equals: "summit-peak" } },
            })
        );
    });

    it("are saved to the resort's document, made the first time", async () => {
        const first = site([], several);
        await saveSettings(
            { payload: first as unknown as Payload, resort: summitPeak },
            "footer",
            { navItems: [] }
        );
        expect(first.create).toHaveBeenCalledWith(
            expect.objectContaining({
                collection: "footer",
                data: { navItems: [] },
                context: { [RESORT_CONTEXT]: summitPeak },
            })
        );

        const later = site([{ id: 4 }], several);
        await saveSettings(
            { payload: later as unknown as Payload, resort: summitPeak },
            "footer",
            { navItems: [] }
        );
        expect(later.update).toHaveBeenCalledWith(
            expect.objectContaining({ collection: "footer", id: 4 })
        );
        expect(later.create).not.toHaveBeenCalled();
    });
    it("are looked for once a request by the admin's permissions, and again for a create or after a save", async () => {
        const payload = site([]);
        const req = {
            payload,
            user: { role: "manage" },
            context: {},
            headers: new Headers(),
        } as never;
        const create = (data?: object) =>
            settingsAccess.create!({ req, slug: "footer", data } as never);
        expect(await create()).toBe(true);
        expect(await create()).toBe(true);
        expect(payload.find).toHaveBeenCalledTimes(1);
        expect(await create({ navItems: [] })).toBe(true);
        expect(payload.find).toHaveBeenCalledTimes(2);

        payload.find.mockResolvedValue({ docs: [{ id: 4 }] } as never);
        await forgetSettingsReads({
            collection: { slug: "footer" },
            doc: {},
            req,
        } as never);
        expect(await create()).toBe(false);
        expect(payload.find).toHaveBeenCalledTimes(3);
    });
});

describe("the settings list", () => {
    const open = (docs: unknown[]) => () =>
        SettingsList({
            collectionConfig: { slug: "site-settings" },
            data: { docs },
            payload: { config: { routes: { admin: "/admin" } } },
        } as unknown as ListViewServerProps);

    it("opens the resort's settings", () => {
        expect(open([{ id: 3 }])).toThrow(
            "redirect /admin/collections/site-settings/3"
        );
    });

    it("opens the form to make them when there are none yet", () => {
        expect(open([])).toThrow(
            "redirect /admin/collections/site-settings/create"
        );
    });
});

describe("site icon uploads", () => {
    it("takes a square PNG, SVG or ICO favicon, at least 48 pixels", () => {
        for (const mimeType of ["image/png", "image/svg+xml", "image/x-icon"]) {
            expect(
                iconProblem({ mimeType, width: 64, height: 64 }, FAVICON_RULE)
            ).toBeUndefined();
        }
        expect(iconProblem({ mimeType: "image/jpeg" }, FAVICON_RULE)).toBe(
            "Use a PNG, SVG or ICO file."
        );
        expect(
            iconProblem(
                { mimeType: "image/png", width: 64, height: 32 },
                FAVICON_RULE
            )
        ).toBe("Use a square icon.");
        expect(
            iconProblem(
                { mimeType: "image/png", width: 32, height: 32 },
                FAVICON_RULE
            )
        ).toBe("Use an icon at least 48 × 48 pixels.");
        expect(
            iconProblem(
                { mimeType: "image/png", filesize: ICON_MAX_BYTES + 1 },
                FAVICON_RULE
            )
        ).toBe("Use a file under 256 KB: it's an icon.");
        // Without a size Payload could read, as an SVG may be.
        expect(
            iconProblem({ mimeType: "image/svg+xml" }, FAVICON_RULE)
        ).toBeUndefined();
    });

    it("takes only a PNG home screen icon, at least 180 pixels", () => {
        expect(
            iconProblem(
                { mimeType: "image/png", width: 180, height: 180 },
                HOME_SCREEN_ICON_RULE
            )
        ).toBeUndefined();
        expect(
            iconProblem({ mimeType: "image/svg+xml" }, HOME_SCREEN_ICON_RULE)
        ).toBe("Use a PNG file: iOS takes no other kind.");
        expect(
            iconProblem(
                { mimeType: "image/png", width: 120, height: 120 },
                HOME_SCREEN_ICON_RULE
            )
        ).toBe("Use an icon at least 180 × 180 pixels.");
    });
});
