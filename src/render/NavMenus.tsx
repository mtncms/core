"use client";

import { useEffect, useRef, useState } from "react";

/** Where menus open on hover: a mouse, and the full-width header. */
const HOVER_QUERY = "(hover: hover) and (min-width: 1200px)";

/** Where the header can show its links in a row (styles.css). */
const WIDE_QUERY = "(min-width: 1200px)";

/**
 * How long the pointer rests on a menu before it opens, so menus don't
 * flash open as it crosses the header. Switching from an open menu to
 * another is immediate.
 */
const OPEN_DELAY = 120;

/** How long a menu stays open after the pointer leaves it. */
const CLOSE_DELAY = 200;

/**
 * A navigation whose menus are `<details>` elements, so they open without
 * JavaScript. With it, opening one closes the others, and a click outside
 * or Escape closes them all. Where there's a mouse and room for the
 * full-width header, menus open on hover too, and clicking a menu's summary
 * keeps it open rather than toggling it shut.
 *
 * With `toggle`, screens below 1200px get a Menu button that shows and
 * hides the links (`data-menu` on the nav says which). The server sends it closed, so
 * there's no flash of the full links before the page's scripts run; with
 * scripting off, the styles show the links instead (`scripting: none`).
 * Wider screens get the Menu button too when the brand, links and header
 * button still don't fit in one row, which depends on the site's navigation:
 * `data-compact` on the nav says the Menu button is showing.
 */
export function NavMenus({
    className,
    label,
    toggle = false,
    toggleLabel,
    children,
}: {
    className: string;
    label: string;
    toggle?: boolean;
    /** The Menu button's name, with `toggle`. */
    toggleLabel?: string;
    children: React.ReactNode;
}) {
    const ref = useRef<HTMLElement>(null);
    const [expanded, setExpanded] = useState(false);

    // Whether the links fit in a row beside the brand and header button,
    // checked in the full-width layout: briefly without `data-compact`,
    // and closed. Checked and set straight on the element, before the
    // browser lays out and paints the change (a resize runs before both),
    // so the wrong layout never shows; React doesn't render the attribute.
    useEffect(() => {
        const nav = ref.current;
        const row = nav?.parentElement;
        const items = nav?.querySelector(".mtn-nav-items");
        if (!toggle || !nav || !row || !items) return;
        const wide = window.matchMedia(WIDE_QUERY);
        const check = () => {
            let fits = false;
            if (wide.matches) {
                const { menu } = nav.dataset;
                nav.removeAttribute("data-compact");
                nav.dataset.menu = "closed";
                fits = inOneRow(row) && within(items, nav);
                if (!fits) nav.dataset.menu = menu;
            }
            nav.toggleAttribute("data-compact", !fits);
            if (fits) setExpanded(false);
        };
        check();

        // The row's width follows the screen's; the brand and header
        // button change with a logo or font loading, and the links with a
        // font or the season.
        const season = new MutationObserver(check);
        season.observe(document.documentElement, {
            attributeFilter: ["data-mtn-season"],
        });
        window.addEventListener("resize", check);
        row.addEventListener("load", check, true);
        document.fonts.addEventListener("loadingdone", check);
        return () => {
            season.disconnect();
            window.removeEventListener("resize", check);
            row.removeEventListener("load", check, true);
            document.fonts.removeEventListener("loadingdone", check);
        };
    }, [toggle]);

    // The open menu fills the screen below the header, wherever the header
    // ends (the bars above it scroll away).
    useEffect(() => {
        const nav = ref.current;
        const header = nav?.closest("header");
        if (!expanded || !nav || !header) return;
        const place = () =>
            nav.style.setProperty(
                "--mtn-menu-top",
                `${header.getBoundingClientRect().bottom}px`
            );
        place();
        window.addEventListener("resize", place);
        return () => window.removeEventListener("resize", place);
    }, [expanded]);

    useEffect(() => {
        const nav = ref.current;
        if (!nav) return;
        const menus = () =>
            Array.from(nav.querySelectorAll<HTMLDetailsElement>("details"));
        const closeAll = (except?: Element) => {
            for (const menu of menus()) {
                if (menu !== except) menu.open = false;
            }
        };

        // `toggle` doesn't bubble, so listen while capturing.
        const onToggle = (event: Event) => {
            const menu = event.target as HTMLDetailsElement;
            if (menu.open) closeAll(menu);
            else menu.removeAttribute("data-instant");
        };
        const onClick = (event: MouseEvent) => {
            if (!nav.contains(event.target as Node)) closeAll();
        };
        const onKeyDown = (event: KeyboardEvent) => {
            if (event.key !== "Escape") return;
            const open = menus().find((menu) => menu.open);
            if (open) {
                open.open = false;
                open.querySelector("summary")?.focus();
            } else if (nav.dataset.menu === "open") {
                setExpanded(false);
                nav.querySelector<HTMLElement>("[aria-expanded]")?.focus();
            }
        };

        const hover = window.matchMedia(HOVER_QUERY);
        let openTimer: ReturnType<typeof setTimeout> | undefined;
        let closeTimer: ReturnType<typeof setTimeout> | undefined;
        let pending: HTMLDetailsElement | null = null;
        let pointerType = "";
        // `data-instant` skips the opening animation when another menu is
        // open, so switching between them doesn't flash the page.
        const openMenu = (menu: HTMLDetailsElement) => {
            clearTimeout(openTimer);
            pending = null;
            menu.toggleAttribute(
                "data-instant",
                menus().some((other) => other !== menu && other.open)
            );
            menu.open = true;
        };
        const hovers = () => hover.matches && !nav.hasAttribute("data-compact");
        const byMouse = (event: PointerEvent) =>
            event.pointerType === "mouse" && hovers();
        // `pointerover`/`pointerout` bubble, unlike enter/leave; ignore
        // moves between elements inside the same menu.
        const menuOf = (target: EventTarget | null) =>
            target instanceof Element
                ? target.closest<HTMLDetailsElement>("details")
                : null;
        const onPointerOver = (event: PointerEvent) => {
            const menu = menuOf(event.target);
            if (!menu || !byMouse(event)) return;
            clearTimeout(closeTimer);
            if (menu.open || pending === menu) return;
            if (menus().some((other) => other.open)) {
                openMenu(menu);
                return;
            }
            clearTimeout(openTimer);
            pending = menu;
            openTimer = setTimeout(() => openMenu(menu), OPEN_DELAY);
        };
        const onPointerOut = (event: PointerEvent) => {
            const menu = menuOf(event.target);
            if (!menu || !byMouse(event)) return;
            if (menu.contains(event.relatedTarget as Node | null)) return;
            if (pending === menu) {
                clearTimeout(openTimer);
                pending = null;
            }
            clearTimeout(closeTimer);
            closeTimer = setTimeout(() => {
                menu.open = false;
            }, CLOSE_DELAY);
        };
        const onPointerDown = (event: PointerEvent) => {
            pointerType = event.pointerType;
        };
        // A mouse click on a hovered-open summary would close the menu.
        // Keyboard clicks (`detail` 0) and touch still toggle.
        const onSummaryClick = (event: MouseEvent) => {
            const summary =
                event.target instanceof Element
                    ? event.target.closest("summary")
                    : null;
            if (!summary || event.detail === 0) return;
            if (pointerType !== "mouse" || !hovers()) return;
            event.preventDefault();
            openMenu(summary.parentElement as HTMLDetailsElement);
        };

        nav.addEventListener("toggle", onToggle, true);
        nav.addEventListener("pointerover", onPointerOver);
        nav.addEventListener("pointerout", onPointerOut);
        nav.addEventListener("pointerdown", onPointerDown);
        nav.addEventListener("click", onSummaryClick);
        document.addEventListener("click", onClick);
        document.addEventListener("keydown", onKeyDown);
        return () => {
            clearTimeout(openTimer);
            clearTimeout(closeTimer);
            nav.removeEventListener("toggle", onToggle, true);
            nav.removeEventListener("pointerover", onPointerOver);
            nav.removeEventListener("pointerout", onPointerOut);
            nav.removeEventListener("pointerdown", onPointerDown);
            nav.removeEventListener("click", onSummaryClick);
            document.removeEventListener("click", onClick);
            document.removeEventListener("keydown", onKeyDown);
        };
    }, []);

    if (!toggle) {
        return (
            <nav ref={ref} className={className} aria-label={label}>
                {children}
            </nav>
        );
    }
    return (
        <nav
            ref={ref}
            className={className}
            aria-label={label}
            data-menu={expanded ? "open" : "closed"}
        >
            <button
                type="button"
                className="mtn-nav-toggle"
                aria-label={toggleLabel}
                aria-expanded={expanded}
                onClick={() => setExpanded((value) => !value)}
            >
                <span className="mtn-nav-toggle__icon" aria-hidden="true" />
            </button>
            <div className="mtn-nav-items">{children}</div>
        </nav>
    );
}

/**
 * Whether an element's shown children end within another's edges: the
 * header's links, which stay in one row and are cut off where they don't
 * fit (styles.css).
 */
function within(element: Element, container: Element): boolean {
    const edges = container.getBoundingClientRect();
    return Array.from(element.children, (child) =>
        child.getBoundingClientRect()
    )
        .filter((box) => box.width || box.height)
        .every(
            (box) => box.left >= edges.left - 1 && box.right <= edges.right + 1
        );
}

/** Whether an element's shown children sit in one row. */
function inOneRow(element: Element): boolean {
    const boxes = Array.from(element.children, (child) =>
        child.getBoundingClientRect()
    ).filter((box) => box.width || box.height);
    return boxes.every((box) => box.top < boxes[0].bottom);
}
