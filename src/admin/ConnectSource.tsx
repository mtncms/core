import { headers } from "next/headers";
import type { ServerProps } from "payload";

import { hasRole } from "../access.ts";
import { ConnectSourceBanner } from "../components/ConnectSourceBanner.tsx";
import { adminText } from "../i18n/admin/index.ts";
import { getOptions, resolveResort, resolveSiteUrl } from "../options.ts";

/**
 * At the top of the dashboard, for managers, while the site doesn't sign in
 * with a provider: a link to connect it in its data source (`setupUrl()`),
 * with the site's address filled in. That's where a new site gets its
 * webhooks and its sign-in client.
 */
export async function ConnectSource({ i18n, payload, user }: ServerProps) {
    const { dataSource, signIn } = getOptions(payload.config);
    if (signIn || !dataSource.setupUrl || !hasRole(user, "manage")) {
        return null;
    }
    const resort = await resolveResort({
        payload,
        headers: await headers(),
        user,
    });
    const { language } = i18n;
    const { name } = dataSource;
    return (
        <ConnectSourceBanner
            url={dataSource.setupUrl(
                resort,
                resolveSiteUrl({ payload, resort })
            )}
            text={adminText(
                language,
                "Connect this site to {name} so it shows changes to the conditions report as soon as they're made, and your team can sign in with their {name} accounts. Then set the client ID and secret it gives you in the site's configuration.",
                { name }
            )}
            link={adminText(language, "Connect to {name}", { name })}
            dismiss={adminText(language, "Dismiss")}
        />
    );
}
