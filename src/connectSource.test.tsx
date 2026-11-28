import type { Payload, ServerProps } from "payload";
import type { ReactElement } from "react";
import { describe, expect, it, vi } from "vitest";

import { ConnectSource } from "./admin/ConnectSource.tsx";
import { mtnManager, mtnManagerSetupUrl } from "./mtnmanager/source.ts";
import { mtnManagerSignIn } from "./mtnmanager/signIn.ts";
import { resolveOptions, type MtnCMSOptions } from "./options.ts";

vi.mock("next/headers", () => ({ headers: async () => new Headers() }));

const manager = { role: "manage" };

async function banner(
    options: Partial<MtnCMSOptions> = {},
    user: unknown = manager
) {
    const payload = {
        config: {
            custom: {
                mtncms: resolveOptions({
                    resort: "demo",
                    siteUrl: "https://www.demo.com",
                    ...options,
                }),
            },
        },
    } as unknown as Payload;
    const element = await ConnectSource({
        payload,
        user,
        i18n: { language: "en" },
    } as unknown as ServerProps);
    return element as ReactElement<{ url: string; text: string }> | null;
}

describe("connecting the site to its source", () => {
    it("links to the resort's MtnCMS settings with the site's address", () => {
        expect(
            mtnManagerSetupUrl(
                "https://demo.mtnmanager.com",
                "https://www.demo.com"
            )
        ).toBe(
            "https://demo.mtnmanager.com/settings/mtncms?siteUrl=https%3A%2F%2Fwww.demo.com"
        );
        expect(
            mtnManager({ apiBaseDomain: "mtnmanager.dev" }).setupUrl!(
                { slug: "demo" },
                "http://localhost:3000"
            )
        ).toBe(
            "https://demo.mtnmanager.dev/settings/mtncms?siteUrl=http%3A%2F%2Flocalhost%3A3000"
        );
    });

    it("shows managers the link on the dashboard until the site signs in with a provider", async () => {
        const shown = await banner();
        expect(shown?.props.url).toBe(
            "https://demo.mtnmanager.com/settings/mtncms?siteUrl=https%3A%2F%2Fwww.demo.com"
        );
        expect(shown?.props.text).toContain("Connect this site to MtnManager");

        expect(
            await banner({
                signIn: mtnManagerSignIn({
                    clientId: "site",
                    clientSecret: "s3cret",
                }),
            })
        ).toBeNull();
    });

    it("shows nothing to editors, or on a site whose source has nothing to connect", async () => {
        expect(await banner({}, { role: "edit" })).toBeNull();
        expect(await banner({}, null)).toBeNull();
        expect(await banner({ dataSource: null })).toBeNull();
    });
});
