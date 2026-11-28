"use client";

import { useAuth, useConfig, usePathname } from "@payloadcms/ui";
import { formatAdminURL } from "payload/shared";
import { useState } from "react";

/**
 * The account menu's picture: the one the sign-in provider gave the user
 * (`avatarUrl`), or Payload's default icon. Nothing is asked of a third
 * party such as Gravatar, which Payload uses otherwise.
 */
export function UserAvatar() {
    const { user } = useAuth();
    const { config } = useConfig();
    const pathname = usePathname();
    const active =
        pathname ===
        formatAdminURL({
            adminRoute: config.routes.admin,
            path: config.admin.routes.account,
        });
    return (
        <Avatar
            src={(user as { avatarUrl?: string | null } | null)?.avatarUrl}
            size={24}
            active={active}
        />
    );
}

/**
 * An editor's picture from their sign-in provider, round, or Payload's
 * default icon without one.
 */
export function Avatar({
    src,
    size,
    active = false,
}: {
    src: string | null | undefined;
    size: number;
    active?: boolean;
}) {
    // The address the user had when they signed in; the provider may have
    // retired it since.
    const [failed, setFailed] = useState<string | null>(null);

    if (src && failed !== src) {
        return (
            // eslint-disable-next-line @next/next/no-img-element -- a small picture on another host, as Payload's Gravatar is.
            <img
                alt=""
                height={size}
                width={size}
                src={src}
                referrerPolicy="no-referrer"
                onError={() => setFailed(src)}
                style={{ borderRadius: "50%", objectFit: "cover" }}
            />
        );
    }
    return <DefaultAccountIcon active={active} />;
}

/**
 * Payload's own default icon, which it doesn't export. It fills the menu's
 * avatar, a circle that hides what's outside it, rather than Payload's 25px,
 * which that circle cut off.
 */
function DefaultAccountIcon({ active }: { active: boolean }) {
    const base = "graphic-account";
    return (
        <svg
            className={active ? `${base} ${base}--active` : base}
            height="100%"
            viewBox="0 0 25 25"
            width="100%"
            style={{ display: "block" }}
            xmlns="http://www.w3.org/2000/svg"
        >
            <circle className={`${base}__bg`} cx="12.5" cy="12.5" r="11.5" />
            <circle className={`${base}__head`} cx="12.5" cy="10.73" r="3.98" />
            <path
                className={`${base}__body`}
                d="M12.5,24a11.44,11.44,0,0,0,7.66-2.94c-.5-2.71-3.73-4.8-7.66-4.8s-7.16,2.09-7.66,4.8A11.44,11.44,0,0,0,12.5,24Z"
            />
        </svg>
    );
}
