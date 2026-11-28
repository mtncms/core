import { trackingValue } from "../analytics.ts";
import type { SiteSettings } from "./context.ts";

/**
 * Google Analytics and Google Tag Manager, for the layout's <head>, from the
 * IDs in Site settings. The IDs match their formats (`trackingValue()`), so
 * they can't break out of the scripts. Leave these out of Live Preview, so
 * editors' previews aren't counted as visits.
 */
export function AnalyticsHead({ settings }: { settings: SiteSettings }) {
    const ga = trackingValue("googleAnalyticsId", settings.googleAnalyticsId);
    const gtm = trackingValue(
        "googleTagManagerId",
        settings.googleTagManagerId
    );
    if (!ga && !gtm) return null;

    return (
        <>
            {ga ? (
                <>
                    <script
                        async
                        src={`https://www.googletagmanager.com/gtag/js?id=${ga}`}
                    />
                    <script
                        dangerouslySetInnerHTML={{
                            __html: `window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments)}gtag("js",new Date());gtag("config","${ga}");`,
                        }}
                    />
                </>
            ) : null}
            {gtm ? (
                // Core renders outside Next too, so no @next/third-parties.
                // eslint-disable-next-line @next/next/next-script-for-ga
                <script
                    dangerouslySetInnerHTML={{
                        __html: `(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({"gtm.start":new Date().getTime(),event:"gtm.js"});var f=d.getElementsByTagName(s)[0],j=d.createElement(s),dl=l!="dataLayer"?"&l="+l:"";j.async=true;j.src="https://www.googletagmanager.com/gtm.js?id="+i+dl;f.parentNode.insertBefore(j,f);})(window,document,"script","dataLayer","${gtm}");`,
                    }}
                />
            ) : null}
        </>
    );
}

/**
 * Google Tag Manager's fallback for browsers without JavaScript, for the
 * start of <body>.
 */
export function AnalyticsBody({ settings }: { settings: SiteSettings }) {
    const gtm = trackingValue(
        "googleTagManagerId",
        settings.googleTagManagerId
    );
    if (!gtm) return null;
    return (
        <noscript>
            <iframe
                src={`https://www.googletagmanager.com/ns.html?id=${gtm}`}
                height="0"
                width="0"
                style={{ display: "none", visibility: "hidden" }}
            />
        </noscript>
    );
}
