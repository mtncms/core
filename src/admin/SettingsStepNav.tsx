"use client";

import {
    useConfig,
    useDocumentInfo,
    useEditDepth,
    useStepNav,
    useTranslation,
} from "@payloadcms/ui";
import { useLayoutEffect } from "react";

import { labelIn } from "../i18n/admin/index.ts";

/**
 * A settings document's breadcrumb: just its collection's label ("Header"),
 * rather than Payload's "Header / Header"
 * (a collection's label, then its document's title, which is the label
 * too). Payload sets its own whenever the document's title or state
 * changes; this puts the label back each time, before the page is drawn.
 * Not in a drawer, which has no breadcrumb.
 */
export function SettingsStepNav() {
    const { collectionSlug } = useDocumentInfo();
    const { getEntityConfig } = useConfig();
    const { i18n } = useTranslation();
    const { stepNav, setStepNav } = useStepNav();
    const depth = useEditDepth();

    const labels = collectionSlug
        ? getEntityConfig({ collectionSlug })?.labels
        : undefined;
    const label = labels
        ? labelIn(labels.singular, i18n.language) || undefined
        : undefined;

    useLayoutEffect(() => {
        if (!label || depth > 1) return;
        if (stepNav.length === 1 && stepNav[0]?.label === label) return;
        setStepNav([{ label }]);
    }, [depth, label, setStepNav, stepNav]);

    return null;
}
