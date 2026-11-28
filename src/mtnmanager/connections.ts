import { Agent, interceptors } from "undici";

/**
 * How long an idle connection to MtnManager stays open. Requests that reach
 * MtnManager are the cache's misses, five minutes apart for a resort whose
 * report is polled (`DEFAULT_LIFETIMES`), and Node's default (4 seconds)
 * would close the connection between them, so each would start with a new
 * TCP and TLS handshake. Six minutes outlasts that, and stays under the
 * ~400 seconds after which MtnManager's proxy (Cloudflare) closes an idle
 * connection itself, so it's never used just as the other end closes it.
 */
export const KEEP_ALIVE_MS = 360_000;

/**
 * When a request to MtnManager is sent again: once, for a read (`GET`,
 * `HEAD`) whose connection failed (undici's own list of network errors,
 * with `UND_ERR_INFO` for an HTTP/2 stream the server reset or refused),
 * never for a response, whatever its status (an error MtnManager answered
 * with is the cache's to keep, briefly), nor for a request that timed out.
 */
export const RETRY = {
    maxRetries: 1,
    minTimeout: 50,
    methods: ["GET", "HEAD"],
    statusCodes: [],
    errorCodes: [
        "ECONNRESET",
        "ECONNREFUSED",
        "ENOTFOUND",
        "ENETDOWN",
        "ENETUNREACH",
        "EHOSTDOWN",
        "EHOSTUNREACH",
        "EPIPE",
        "UND_ERR_SOCKET",
        "UND_ERR_INFO",
    ],
} satisfies Parameters<typeof interceptors.retry>[0];

/**
 * The connections MtnManager's requests share, one per resort (each is its
 * own host): kept open between requests, and over HTTP/2, which MtnManager
 * offers, so a render's requests to a resort (its report, weather,
 * webcams…) share the connection rather than opening one each. One, since
 * requests made together before it's open would otherwise each open their
 * own; were HTTP/2 not offered, they would wait their turn on it instead.
 * Made once, for the whole process.
 *
 * The other end can still close a connection before `KEEP_ALIVE_MS` (an
 * HTTP/2 GOAWAY, a proxy's own idle limit), and a request sent on it just
 * then fails before MtnManager sees it (`fetch failed`). So a read that
 * failed that way is sent once more, on a new connection (`RETRY`).
 */
const dispatcher = new Agent({
    allowH2: true,
    connections: 1,
    keepAliveTimeout: KEEP_ALIVE_MS,
    keepAliveMaxTimeout: KEEP_ALIVE_MS,
}).compose(interceptors.retry(RETRY));

/**
 * `init` for a request to MtnManager, made on its shared connections. For
 * MtnManager's requests only: a site's others keep Node's defaults.
 * (`dispatcher` is Node's own option, which the DOM's `RequestInit` lacks.)
 */
export function onMtnManagerConnections(init: RequestInit): RequestInit {
    return { ...init, dispatcher } as RequestInit;
}
