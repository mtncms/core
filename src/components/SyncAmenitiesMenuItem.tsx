"use client";

import {
    PopupList,
    toast,
    useAuth,
    useConfig,
    useRouter,
    useTranslation,
} from "@payloadcms/ui";
import { useState } from "react";

import { hasRole } from "../access.ts";
import { adminText } from "../i18n/admin/index.ts";
import type { AmenitySyncResult } from "../amenities.ts";

const names = (items: { title: string }[]) =>
    items.map((item) => item.title).join(", ");

/**
 * In the Amenities list's ⋯ menu: adds pages for new amenities in the resort's
 * data, then says what the sync did in toasts.
 */
export function SyncAmenitiesMenuItem({ sourceName }: { sourceName: string }) {
    const {
        config: { serverURL, routes },
    } = useConfig();
    const router = useRouter();
    const { user } = useAuth();
    const { language } = useTranslation().i18n;
    const [syncing, setSyncing] = useState(false);

    async function sync() {
        setSyncing(true);
        const id = toast.loading(adminText(language, "Syncing…"));
        try {
            const response = await fetch(
                `${serverURL}${routes.api}/mtncms/amenities/sync`,
                { method: "POST", credentials: "include" }
            );
            const body = (await response.json()) as AmenitySyncResult & {
                error?: string;
            };
            if (!response.ok)
                throw new Error(body.error ?? `HTTP ${response.status}`);
            showResult(body, language, id);
            if (body.create.length) router.refresh();
        } catch (error) {
            toast.error(
                adminText(language, "Couldn't sync amenities: {message}", {
                    message: (error as Error).message,
                }),
                { id }
            );
        } finally {
            setSyncing(false);
        }
    }

    if (!hasRole(user, "edit")) return null;

    return (
        <PopupList.Button disabled={syncing} onClick={() => void sync()}>
            {adminText(language, "Sync from {source}", { source: sourceName })}
        </PopupList.Button>
    );
}

/** The first message replaces the "Syncing…" toast; any others follow it. */
function showResult(
    result: AmenitySyncResult,
    language: string,
    id: string | number
) {
    const { create, orphaned, renamed, source } = result;
    const messages: { text: string; success: boolean }[] = [];
    if (create.length)
        messages.push({
            success: true,
            text: adminText(
                language,
                "Added as drafts: {names}. Publish them when they're ready.",
                { names: names(create) }
            ),
        });
    if (renamed.length)
        messages.push({
            success: false,
            text: adminText(
                language,
                "Renamed in {source}: {names}. Their titles here weren't changed.",
                {
                    source,
                    names: renamed
                        .map(
                            (amenity) =>
                                `${amenity.title} → ${amenity.amenityName}`
                        )
                        .join(", "),
                }
            ),
        });
    if (orphaned.length)
        messages.push({
            success: false,
            text: adminText(
                language,
                "No longer in {source}, so hidden from directories: {names}.",
                { source, names: names(orphaned) }
            ),
        });
    if (!messages.length)
        messages.push({
            success: true,
            text: adminText(
                language,
                "Amenities are up to date with {source}.",
                {
                    source,
                }
            ),
        });

    messages.forEach(({ text, success }, index) => {
        const options = index === 0 ? { id } : {};
        // Names can make these long; leave time to read them.
        const duration = messages.length > 1 || text.length > 80 ? 10000 : 4000;
        if (success) toast.success(text, { ...options, duration });
        else toast.info(text, { ...options, duration });
    });
}
