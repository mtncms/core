import type { PayloadRequest } from "payload";

import { resolveResort } from "./options.ts";

/**
 * By the request's headers, which stay the request's own: Payload hands
 * access rules a copy of the request for each operation
 * (`getAccessOperationRequest()`) and gives each local API call it's
 * passed a new context, but they all keep its headers. A request made
 * in code has headers of its own.
 */
const memos = new WeakMap<object, Map<string, Promise<unknown>>>();

/**
 * `read()`'s answer, once for each request and resort: the admin asks
 * the same of the database many times while it renders a page (each of
 * every collection's access rules, each locale list), and each costs a
 * round trip. A read that fails is asked again next time.
 * `forgetPerRequest()` drops one a change in the request has made stale.
 */
export async function perRequest<T>(
    req: PayloadRequest | undefined,
    key: string,
    read: () => Promise<T>
): Promise<T> {
    // Without a request, nothing to share it with.
    if (!req?.headers) return read();
    const memo = memos.get(req.headers) ?? new Map<string, Promise<unknown>>();
    memos.set(req.headers, memo);
    const resortKey = `${(await resolveResort(req)).slug}:${key}`;
    const known = memo.get(resortKey);
    if (known) return known as Promise<T>;
    const answer = read();
    memo.set(resortKey, answer);
    answer.catch(() => {
        if (memo.get(resortKey) === answer) memo.delete(resortKey);
    });
    return answer;
}

/** Has the next `perRequest()` for `key` in this request read again. */
export function forgetPerRequest(req: PayloadRequest, key: string): void {
    const memo = req.headers && memos.get(req.headers);
    if (!memo) return;
    for (const known of [...memo.keys()]) {
        if (known.endsWith(`:${key}`)) memo.delete(known);
    }
}
