"use client";

import { useEffect, useRef, useState } from "react";

export interface HostedFrameProps {
    src: string;
    title: string;
    /** The `type` of the message the widget posts with its height. */
    heightMessage: string;
    /** Height before the widget reports its own, or always if `fixedHeight`. */
    height?: number;
    fixedHeight?: boolean;
    /** The iframe's permissions policy, e.g. "fullscreen; geolocation". */
    allow?: string;
}

/** A data source's hosted widget that grows to fit its content. */
export function HostedFrame({
    src,
    title,
    heightMessage,
    height: initialHeight = 800,
    fixedHeight = false,
    allow,
}: HostedFrameProps) {
    const frame = useRef<HTMLIFrameElement>(null);
    const [height, setHeight] = useState(initialHeight);

    useEffect(() => {
        if (fixedHeight) return;
        const origin = new URL(src).origin;
        const onMessage = (event: MessageEvent) => {
            if (
                event.origin !== origin ||
                event.source !== frame.current?.contentWindow
            ) {
                return;
            }
            const data = event.data as { type?: unknown; height?: unknown };
            if (
                data?.type === heightMessage &&
                typeof data.height === "number" &&
                data.height > 0
            ) {
                setHeight(Math.ceil(data.height));
            }
        };
        window.addEventListener("message", onMessage);
        return () => window.removeEventListener("message", onMessage);
    }, [src, heightMessage, fixedHeight]);

    return (
        <iframe
            ref={frame}
            className="mtn-frame"
            src={src}
            title={title}
            allow={allow}
            loading="lazy"
            style={{ height }}
        />
    );
}
