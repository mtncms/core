"use client";

import { RefreshRouteOnSave } from "@payloadcms/live-preview-react";
import { useRouter } from "next/navigation";
import { useCallback } from "react";

/**
 * In the admin's Live Preview pane, re-renders the page whenever the
 * editor saves. The admin and the site share an origin.
 */
export function LivePreview() {
    const router = useRouter();
    const refresh = useCallback(() => router.refresh(), [router]);
    return (
        <RefreshRouteOnSave
            refresh={refresh}
            serverURL={
                typeof window === "undefined" ? "" : window.location.origin
            }
        />
    );
}
