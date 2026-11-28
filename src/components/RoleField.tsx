"use client";

import { SelectField, useAuth } from "@payloadcms/ui";
import type { SelectFieldClientProps } from "payload";

/**
 * The role picker, left off the "Create first user" screen: Payload shows
 * every field there, but that account always gets the Manage role
 * (`keepAManager`), and nobody is signed in yet.
 */
export function RoleField(props: SelectFieldClientProps) {
    const { user } = useAuth();
    if (!user) return null;
    return <SelectField {...props} />;
}
