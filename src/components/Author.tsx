"use client";

import { FieldLabel, useConfig, useField } from "@payloadcms/ui";
import type {
    DefaultCellComponentProps,
    RelationshipFieldClientProps,
} from "payload";
import { useEffect, useState } from "react";

import { Avatar } from "./UserAvatar.tsx";

import "./Author.css";

/** An editor as `createdBy` / `updatedBy` point at them. */
type Reference = { relationTo: string; id: string | number };

type Editor = { name: string | null; avatarUrl: string | null };

/** Each editor's name and picture, asked for once however often shown. */
const editors = new Map<string, Promise<Editor | null>>();

function loadEditor(api: string, { relationTo, id }: Reference) {
    const url = `${api}/${relationTo}/${encodeURIComponent(String(id))}?${new URLSearchParams(
        {
            depth: "0",
            "select[name]": "true",
            "select[email]": "true",
            "select[avatarUrl]": "true",
        }
    )}`;
    let request = editors.get(url);
    if (!request) {
        request = fetch(url, { credentials: "include" })
            .then(async (response) => {
                // Gone, or not an account this editor may see.
                if (!response.ok) return null;
                const user = (await response.json()) as {
                    name?: unknown;
                    email?: unknown;
                    avatarUrl?: unknown;
                };
                const text = (value: unknown) =>
                    typeof value === "string" && value ? value : null;
                return {
                    name: text(user.name) ?? text(user.email),
                    avatarUrl: text(user.avatarUrl),
                };
            })
            .catch(() => {
                // Asked again next time it's shown.
                editors.delete(url);
                return null;
            });
        editors.set(url, request);
    }
    return request;
}

/** The reference in a polymorphic relationship's value, populated or not. */
function asReference(value: unknown): Reference | null {
    if (!value || typeof value !== "object") return null;
    const { relationTo, value: target } = value as {
        relationTo?: unknown;
        value?: unknown;
    };
    if (typeof relationTo !== "string") return null;
    const id =
        target && typeof target === "object"
            ? (target as { id?: unknown }).id
            : target;
    return typeof id === "string" || typeof id === "number"
        ? { relationTo, id }
        : null;
}

function useEditor(reference: Reference | null): Editor | null | undefined {
    const {
        config: { serverURL, routes },
    } = useConfig();
    const [editor, setEditor] = useState<Editor | null>();
    const relationTo = reference?.relationTo;
    const id = reference?.id;
    useEffect(() => {
        setEditor(undefined);
        if (relationTo == null || id == null) return;
        let current = true;
        void loadEditor(`${serverURL}${routes.api}`, { relationTo, id }).then(
            (loaded) => {
                if (current) setEditor(loaded);
            }
        );
        return () => {
            current = false;
        };
    }, [serverURL, routes.api, relationTo, id]);
    return editor;
}

/** The editor's picture and name; the picture alone while it loads. */
function Author({ reference }: { reference: Reference }) {
    const editor = useEditor(reference);
    // An account since deleted, or one this editor can't see.
    if (editor === null) return null;
    return (
        <span className="mtn-author">
            <span className="mtn-author__avatar" aria-hidden>
                <Avatar src={editor?.avatarUrl} size={20} />
            </span>
            {editor?.name && (
                <span className="mtn-author__name">{editor.name}</span>
            )}
        </span>
    );
}

/**
 * The sidebar's Created by and Updated by: who, with their picture. Nothing
 * on a document no editor has saved yet (one seeded or synced).
 */
export function AuthorField({ field, path }: RelationshipFieldClientProps) {
    const { value } = useField<unknown>({ potentiallyStalePath: path });
    const reference = asReference(value);
    if (!reference) return null;
    return (
        <div className="field-type mtn-author-field">
            <FieldLabel label={field.label} path={path} />
            <Author reference={reference} />
        </div>
    );
}

/** The list's Created by and Updated by columns. */
export function AuthorCell({ cellData }: DefaultCellComponentProps) {
    const reference = asReference(cellData);
    return reference ? <Author reference={reference} /> : null;
}
