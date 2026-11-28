"use client";

import { useEffect, useRef } from "react";

/**
 * Links to the site in each of its languages. Rendered pointing at each
 * language's home page; in the browser each one follows the page's
 * `<link rel="alternate" hreflang>` (see `seoMetadata()`), so it stays on
 * the same page, translated. The layout renders the footer without knowing
 * the page, so its alternates are the only place that says.
 */
export function LanguageSwitcher({
    links,
    current,
}: {
    /** Each language: its code, its name in itself, its home page. */
    links: { code: string; name: string; home: string }[];
    current: string;
}) {
    const ref = useRef<HTMLDivElement>(null);

    // Next.js may stream the page's metadata in after the footer, so the
    // links are pointed again just before they're used.
    const point = () => {
        for (const link of ref.current?.querySelectorAll("a") ?? []) {
            const path = alternatePath(link.hreflang);
            if (path) link.setAttribute("href", path);
        }
    };
    useEffect(point, []);

    return (
        <div
            ref={ref}
            className="mtn-language-switcher"
            onPointerOver={point}
            onFocus={point}
            onClickCapture={point}
        >
            {links.map(({ code, name, home }) => (
                <a
                    key={code}
                    href={home}
                    lang={code}
                    hrefLang={code}
                    aria-current={code === current ? "true" : undefined}
                >
                    {name}
                </a>
            ))}
        </div>
    );
}

/**
 * The page's path in a language, from its alternate link. The path only:
 * the link's URL is on the site's public address, which a preview or a
 * development server isn't.
 */
function alternatePath(language: string): string | undefined {
    const link = document.querySelector<HTMLLinkElement>(
        `link[rel="alternate"][hreflang="${language}"]`
    );
    if (!link?.href) return undefined;
    const url = new URL(link.href);
    return url.pathname + url.search;
}
