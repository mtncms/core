import { describe, expect, it } from "vitest";

import { parseMtnManagerDomain } from "./mtnmanager/domain.ts";

describe("a resort's MtnManager address", () => {
    it("splits into the resort and the MtnManager environment", () => {
        expect(parseMtnManagerDomain("https://demo.mtnmanager.com")).toEqual({
            resort: "demo",
            apiBaseDomain: "mtnmanager.com",
        });
        expect(parseMtnManagerDomain(" demo.example.com/ ")).toEqual({
            resort: "demo",
            apiBaseDomain: "example.com",
        });
        expect(parseMtnManagerDomain("https://Demo.MtnManager.com/")).toEqual({
            resort: "demo",
            apiBaseDomain: "mtnmanager.com",
        });
    });

    it.each([
        "",
        "demo",
        "mtnmanager.com",
        "http://demo.mtnmanager.com",
        "https://demo.mtnmanager.com/report",
        "https://demo.mtnmanager.com:8443",
        "not a url",
    ])("refuses %j", (value) => {
        expect(() => parseMtnManagerDomain(value)).toThrow(
            /not a resort's MtnManager address/
        );
    });
});
