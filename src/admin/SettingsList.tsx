import { redirect } from "next/navigation.js";
import type { ListViewServerProps } from "payload";

/**
 * The list of a resort's settings (site settings, header, footer): there's
 * one, so it opens it, or the form to make it before it's first saved.
 * The list's documents are those the editor can read: their resort's.
 */
export function SettingsList({
    collectionConfig,
    data,
    payload,
}: ListViewServerProps) {
    const doc = data.docs[0] as { id?: number | string } | undefined;
    redirect(
        `${payload.config.routes.admin}/collections/${collectionConfig.slug}/${doc?.id ?? "create"}`
    );
}
