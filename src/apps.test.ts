import { describe, expect, it } from "vitest";

import { appStoreId, googlePlayId, storeLinks } from "./apps.ts";

describe("app store links", () => {
    it.each([
        "https://apps.apple.com/us/app/demo-mountain/id1234567890",
        "https://apps.apple.com/app/id1234567890",
        "https://apps.apple.com/ca/app/demo-mountain/id1234567890?platform=iphone",
        "https://itunes.apple.com/us/app/demo-mountain/id1234567890?mt=8",
    ])("finds the App Store ID in %s", (url) => {
        expect(appStoreId(url)).toBe("1234567890");
    });

    it.each([
        "http://apps.apple.com/us/app/demo-mountain/id1234567890",
        "https://apps.apple.com/us/developer/demo-mountain/id1234567890",
        "https://apps.apple.com.evil.com/app/id1234567890",
        "https://resort.example/app",
        "",
    ])("rejects %s as an App Store link", (url) => {
        expect(appStoreId(url)).toBeNull();
    });

    it.each([
        "https://play.google.com/store/apps/details?id=com.example.resort",
        "https://play.google.com/store/apps/details?id=com.example.resort&hl=en_US",
    ])("finds the package name in %s", (url) => {
        expect(googlePlayId(url)).toBe("com.example.resort");
    });

    it.each([
        "http://play.google.com/store/apps/details?id=com.example.resort",
        "https://play.google.com/store/apps/dev?id=123",
        "https://play.google.com/store/apps/details",
        "https://play.google.com/store/apps/details?id=resort",
        "https://evil.com/store/apps/details?id=com.example.resort",
        "not a url",
    ])("rejects %s as a Google Play link", (url) => {
        expect(googlePlayId(url)).toBeNull();
    });

    it("keeps only the links to the app's page in its store", () => {
        expect(storeLinks(null)).toBeNull();
        expect(
            storeLinks({ appStore: "https://resort.example/app" })
        ).toBeNull();
        expect(
            storeLinks({
                appStore: " https://apps.apple.com/app/id1234567890 ",
                googlePlay: "https://resort.example/app",
            })
        ).toEqual({
            appStore: "https://apps.apple.com/app/id1234567890",
            googlePlay: null,
        });
    });
});
