import type { Payload } from "payload";

/**
 * A name for a Payload instance, for `"use cache"` functions: their
 * arguments make their cache key, so they can't take the instance itself,
 * and look it up by this name instead. Names count up from "1" in each
 * process, so a server's one instance is "1" on every machine. Kept on
 * `globalThis`, as Next.js may bundle this module more than once.
 */
const REGISTRY = Symbol.for("mtncms.payloadKeys");

type Registry = { keys: WeakMap<Payload, string>; byKey: Map<string, Payload> };

function registry(): Registry {
    const scope = globalThis as typeof globalThis & { [REGISTRY]?: Registry };
    return (scope[REGISTRY] ??= { keys: new WeakMap(), byKey: new Map() });
}

export function payloadKey(payload: Payload): string {
    const { keys, byKey } = registry();
    let key = keys.get(payload);
    if (!key) {
        key = String(byKey.size + 1);
        keys.set(payload, key);
        byKey.set(key, payload);
    }
    return key;
}

export function payloadFor(key: string): Payload {
    const payload = registry().byKey.get(key);
    if (!payload) throw new Error(`MtnCMS: no Payload instance "${key}".`);
    return payload;
}
