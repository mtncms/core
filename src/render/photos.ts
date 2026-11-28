/**
 * What the server shares with `PhotoViewer` and `PhotoGallery`. Kept out
 * of the client modules: a server component importing a value from a
 * "use client" module gets a reference to it, not the value.
 */

import type { MessageKey } from "../i18n/translator.ts";

/** The viewer's wording, picked on the server for the client. */
export const PHOTO_VIEWER_MESSAGES = [
    "photos.photos",
    "photos.previous",
    "photos.position",
    "photos.next",
    "photos.close",
] as const satisfies MessageKey[];

/** The photo gallery's: the viewer's, and its photos' links. */
export const GALLERY_MESSAGES = [
    ...PHOTO_VIEWER_MESSAGES,
    "photos.larger",
] as const satisfies MessageKey[];

/**
 * Marks a link to a photo for `PhotoViewer`. Links with the same group (a
 * terrain park's ID) step through each other, in the page's order.
 */
export const PHOTO_ATTRIBUTE = "data-mtn-photo";
