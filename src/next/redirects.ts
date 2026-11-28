import { notFound, permanentRedirect, redirect } from "next/navigation";

import { findRedirect, type RedirectTarget } from "../redirects.ts";
import { getSite, type Preview } from "./site.ts";

/**
 * For a path with no page: follow the redirect an editor set up for it
 * (e.g. from the resort's old website), or show "not found". `path` is the
 * route's, without its language; redirects match the address visitors
 * asked for ("/fr/ancienne-page"). Called outside the page's cache: the
 * redirect is looked up in one, and followed here.
 */
export async function redirectOrNotFound(
    path: string,
    lang: string,
    preview: Preview | null
): Promise<never> {
    const target = await redirectFor(path, lang, preview);
    if (target?.permanent) permanentRedirect(target.href);
    if (target) redirect(target.href);
    notFound();
}

async function redirectFor(
    path: string,
    lang: string,
    preview: Preview | null
): Promise<RedirectTarget | null> {
    "use cache";
    const { payload, context } = await getSite(lang, preview);
    return (await findRedirect(payload, context.href(path), context)) ?? null;
}
