import type { PayloadRequest } from "payload";

/**
 * The site's address as the browser has it: the config's `serverURL`, else
 * the request's `Host`, with the protocol a proxy in front of the app
 * reports (`X-Forwarded-Proto`, when the app is reached over plain HTTP).
 * The request's URL alone can be the address the server
 * listens on, e.g. `https://[::]:3000`, or `http:` behind a proxy that ends
 * TLS. A forged `Host` only leads that request's own response astray.
 */
export function siteOrigin(req: PayloadRequest): string {
    if (req.payload.config.serverURL) return req.payload.config.serverURL;
    const url = new URL(req.url!);
    const host = req.headers.get("host")?.trim() || url.host;
    const forwarded = req.headers
        .get("x-forwarded-proto")
        ?.split(",")[0]
        ?.trim()
        .toLowerCase();
    const protocol =
        forwarded === "https" || forwarded === "http"
            ? forwarded
            : url.protocol.replace(/:$/, "");
    return `${protocol}://${host}`;
}
