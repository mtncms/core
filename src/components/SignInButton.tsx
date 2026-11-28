"use client";

import {
    Banner,
    Button,
    useConfig,
    useSearchParams,
    useTranslation,
} from "@payloadcms/ui";

import type { SignInError } from "../auth/signIn.ts";
import { adminText } from "../i18n/admin/index.ts";

import "./SignInButton.css";

/**
 * Below the login form: sign in with the site's sign-in provider, a
 * full-width primary button like the form's own, after an "or" divider
 * when there is a form (`passwordSignIn`).
 */
export function SignInButton({
    name,
    passwordSignIn,
}: {
    name: string | null;
    passwordSignIn: boolean;
}) {
    const {
        config: { serverURL, routes },
    } = useConfig();
    const { language } = useTranslation().i18n;
    const error = useSearchParams().get("signIn") as SignInError | null;
    if (!name) return null;

    return (
        <div className="mtn-sign-in">
            {error && (
                <Banner type="danger">
                    {error === "denied"
                        ? adminText(
                              language,
                              "Your {name} account doesn't have access to this site. Ask a manager there to give you a role with website access.",
                              { name }
                          )
                        : adminText(
                              language,
                              "Couldn't sign in with {name}. Try again.",
                              { name }
                          )}
                </Banner>
            )}
            {passwordSignIn && (
                <div className="mtn-sign-in__divider">
                    {adminText(language, "or")}
                </div>
            )}
            <Button
                el="anchor"
                url={`${serverURL}${routes.api}/mtncms/sign-in`}
                buttonStyle="primary"
                size="large"
                margin={false}
            >
                {adminText(language, "Sign in with {name}", { name })}
            </Button>
        </div>
    );
}
