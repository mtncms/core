"use client";

import { Banner, Button } from "@payloadcms/ui";
import { useEffect, useState } from "react";

import "./ConnectSourceBanner.css";

const DISMISSED_KEY = "mtncms:connect-source-dismissed";

/**
 * `ConnectSource`'s banner. A site that's connected without sign-in would
 * show it for good, so a manager can dismiss it, in their browser. Shown
 * once that's been checked, so it doesn't flash for them.
 */
export function ConnectSourceBanner({
    url,
    text,
    link,
    dismiss,
}: {
    url: string;
    text: string;
    link: string;
    dismiss: string;
}) {
    const [shown, setShown] = useState(false);
    useEffect(() => {
        let dismissed = false;
        try {
            dismissed = localStorage.getItem(DISMISSED_KEY) === url;
        } catch {
            // Storage blocked: shown, and dismissing lasts until a reload.
        }
        setShown(!dismissed);
    }, [url]);
    if (!shown) return null;

    const onDismiss = () => {
        try {
            localStorage.setItem(DISMISSED_KEY, url);
        } catch {
            // As above.
        }
        setShown(false);
    };

    return (
        <Banner type="brand" className="mtn-connect-source">
            <p>{text}</p>
            <div className="mtn-connect-source__actions">
                <Button
                    el="anchor"
                    url={url}
                    newTab
                    buttonStyle="primary"
                    size="medium"
                    margin={false}
                >
                    {link}
                </Button>
                <Button
                    buttonStyle="ghost"
                    size="medium"
                    margin={false}
                    onClick={onDismiss}
                >
                    {dismiss}
                </Button>
            </div>
        </Banner>
    );
}
