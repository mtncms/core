"use client";

/**
 * Below the login form: hides its "Forgot password?" link on a site that
 * can't send the reset email.
 */
export function HideForgotPassword({ hidden }: { hidden: boolean }) {
    if (!hidden) return null;
    return <style>{`.login__form__forgotPassword { display: none; }`}</style>;
}
