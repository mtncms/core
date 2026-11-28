import { Banner } from "@payloadcms/ui";
import type { UIFieldServerProps } from "payload";

import { adminText } from "../i18n/admin/index.ts";
import { getOptions, resolveResort } from "../options.ts";

/**
 * At the top of a user the sign-in provider manages: their email, name,
 * password and role are changed there, with a link when it has one.
 */
export async function ManagedBySignIn({
    data,
    i18n,
    payload,
    req,
}: UIFieldServerProps) {
    const provider = getOptions(payload.config).signIn;
    if (!provider || !data?.externalId) return null;
    const { language } = i18n;
    const { name } = provider;
    const url = provider.manageUrl?.(await resolveResort(req));
    return (
        <Banner type="default">
            {adminText(
                language,
                "This user signs in with {name}. Manage their email, name, password and role there.",
                { name }
            )}
            {url && (
                <>
                    {" "}
                    <a href={url} target="_blank" rel="noreferrer">
                        {adminText(language, "Open {name}", { name })}
                    </a>
                </>
            )}
        </Banner>
    );
}
