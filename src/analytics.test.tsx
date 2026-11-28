import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { normalizeTracking, trackingValue } from "./analytics.ts";
import { AnalyticsBody, AnalyticsHead } from "./render/analytics.tsx";

describe("tracking IDs", () => {
    it("trims and upper-cases IDs", () => {
        expect(normalizeTracking("googleAnalyticsId", " g-abc123xyz ")).toBe(
            "G-ABC123XYZ"
        );
        expect(normalizeTracking("googleTagManagerId", "gtm-abc1234")).toBe(
            "GTM-ABC1234"
        );
        expect(normalizeTracking("googleAnalyticsId", "  ")).toBeNull();
        expect(normalizeTracking("googleAnalyticsId", null)).toBeNull();
    });

    it("keeps a verification code's case", () => {
        expect(normalizeTracking("googleSiteVerification", "abcDEF_123")).toBe(
            "abcDEF_123"
        );
    });

    it("takes the content from a pasted verification tag", () => {
        expect(
            normalizeTracking(
                "googleSiteVerification",
                '<meta name="google-site-verification" content="abcDEF123_-xyz" />'
            )
        ).toBe("abcDEF123_-xyz");
        expect(
            normalizeTracking(
                "bingSiteVerification",
                "<meta name='msvalidate.01' content='0123456789ABCDEF'>"
            )
        ).toBe("0123456789ABCDEF");
    });

    it("accepts only values in their format", () => {
        expect(trackingValue("googleAnalyticsId", "G-ABC123XYZ")).toBe(
            "G-ABC123XYZ"
        );
        expect(
            trackingValue("googleAnalyticsId", "UA-12345-1")
        ).toBeUndefined();
        expect(
            trackingValue("googleAnalyticsId", 'G-ABC");alert(1);("')
        ).toBeUndefined();
        expect(trackingValue("googleTagManagerId", "G-ABC123")).toBeUndefined();
        expect(
            trackingValue("bingSiteVerification", "not-hex")
        ).toBeUndefined();
        expect(trackingValue("googleAnalyticsId", null)).toBeUndefined();
    });
});

describe("analytics tags", () => {
    it("render nothing without IDs", () => {
        expect(renderToStaticMarkup(<AnalyticsHead settings={{}} />)).toBe("");
        expect(renderToStaticMarkup(<AnalyticsBody settings={{}} />)).toBe("");
    });

    it("load Google Analytics", () => {
        const html = renderToStaticMarkup(
            <AnalyticsHead settings={{ googleAnalyticsId: "G-ABC123XYZ" }} />
        );
        expect(html).toContain(
            'src="https://www.googletagmanager.com/gtag/js?id=G-ABC123XYZ"'
        );
        expect(html).toContain('gtag("config","G-ABC123XYZ")');
        expect(html).not.toContain("gtm.js");
    });

    it("load Google Tag Manager, with its noscript fallback", () => {
        const settings = { googleTagManagerId: "GTM-ABC1234" };
        expect(
            renderToStaticMarkup(<AnalyticsHead settings={settings} />)
        ).toContain('"dataLayer","GTM-ABC1234"');
        expect(
            renderToStaticMarkup(<AnalyticsBody settings={settings} />)
        ).toContain("https://www.googletagmanager.com/ns.html?id=GTM-ABC1234");
    });

    it("leave out an ID that isn't one", () => {
        const settings = {
            googleAnalyticsId: 'G-1");alert(1);("',
            googleTagManagerId: "GTM-1</script>",
        };
        expect(
            renderToStaticMarkup(<AnalyticsHead settings={settings} />)
        ).toBe("");
        expect(
            renderToStaticMarkup(<AnalyticsBody settings={settings} />)
        ).toBe("");
    });
});
