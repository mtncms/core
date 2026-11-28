import type { Season } from "../seasons.ts";
import { Icon, type IconName } from "./icons.tsx";
import type { RenderContext } from "./context.ts";
import { linkHref, linkLanguage, type LabeledLink } from "./links.ts";

/** A link to another site (not a path, `#anchor`, `tel:` or `mailto:`). */
export function isExternalUrl(href: string): boolean {
    return /^(https?:)?\/\//i.test(href);
}

/**
 * A link's `target` and `rel`: links to other sites open in a new tab,
 * and only the site's own paths keep the referrer.
 */
export function linkAttributes(href: string): {
    target?: "_blank";
    rel?: string;
} {
    const internal = href.startsWith("/") && !href.startsWith("//");
    return {
        target: isExternalUrl(href) ? "_blank" : undefined,
        rel: internal ? undefined : "noopener noreferrer",
    };
}

/**
 * Internal paths stay in the site; links to other sites open in a new tab.
 */
export function SiteLink({
    href,
    className,
    showIn,
    hrefLang,
    style,
    children,
}: {
    href: string;
    className?: string;
    style?: React.CSSProperties;
    /** For a seasonal navigation item. */
    showIn?: Season;
    /** The language of the page it goes to, when it's not this page's. */
    hrefLang?: string;
    children: React.ReactNode;
}) {
    return (
        <a
            href={href}
            className={className}
            style={style}
            data-mtn-show-in={showIn}
            hrefLang={hrefLang}
            {...linkAttributes(href)}
        >
            {children}
        </a>
    );
}

/**
 * A card's link: its text and a chevron, at the foot of the card. The
 * card's first such link covers the whole card.
 */
export function CardLink({
    href,
    hrefLang,
    children,
}: {
    href: string;
    hrefLang?: string;
    children: React.ReactNode;
}) {
    return (
        <SiteLink href={href} hrefLang={hrefLang} className="mtn-card-link">
            {children}
            <Icon name="chevron" />
        </SiteLink>
    );
}

/**
 * A `link()` field shown as a button, or nothing when it has no label or
 * nowhere to go (e.g. it points at an unpublished page).
 */
export function LinkButton({
    link,
    label,
    icon,
    className = "mtn-button",
    context,
}: {
    link: LabeledLink | null | undefined;
    /** Puts the link in the page's language. */
    context: Pick<RenderContext, "href">;
    /** Used when the editor left the link's label empty. */
    label?: string;
    /** Shown before the label. */
    icon?: IconName;
    className?: string;
}) {
    const href = linkHref(link, context);
    const text = link?.label || label;
    if (!href || !text) return null;
    return (
        <SiteLink
            href={href}
            className={className}
            hrefLang={linkLanguage(link)}
        >
            {icon ? <Icon name={icon} /> : null}
            {text}
        </SiteLink>
    );
}

/**
 * A row of `link()` buttons, the first one standing out, or nothing when
 * none has anywhere to go. Links to pages visitors can't see are left out.
 */
export function LinkButtons({
    links,
    context,
}: {
    links: LabeledLink[] | null | undefined;
    context: Pick<RenderContext, "href">;
}) {
    const shown = (links ?? []).filter((link) => linkHref(link));
    if (!shown.length) return null;
    return (
        <div className="mtn-links">
            {shown.map((link, index) => (
                <LinkButton
                    key={index}
                    link={link}
                    context={context}
                    className={
                        index === 0
                            ? "mtn-button"
                            : "mtn-button mtn-button--secondary"
                    }
                />
            ))}
        </div>
    );
}
