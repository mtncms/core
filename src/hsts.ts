/**
 * A `Strict-Transport-Security` value, checked and written the standard
 * way: `max-age=31536000; includeSubDomains; preload`. Once a browser has
 * seen it, it only uses HTTPS for the domain until `max-age` runs out, so
 * a mistake here can't be taken back from the site: what isn't one of
 * the header's directives (a typo) is refused rather than sent.
 *
 * - `max-age`, in seconds, is required. 0 tells browsers to forget the
 *   domain, which is how to turn it off.
 * - `includeSubDomains` covers every subdomain of the site's address too.
 * - `preload` asks to be in browsers' built-in list (hstspreload.org),
 *   which only takes `includeSubDomains` and a year or more.
 *
 * Throws, saying what's wrong, with `name` (where the value came from)
 * in the message.
 */
export function parseStrictTransportSecurity(
    value: string,
    name = "Strict-Transport-Security"
): string {
    let maxAge: number | undefined;
    let includeSubDomains = false;
    let preload = false;
    for (const part of value.split(";")) {
        const directive = part.trim();
        if (!directive) continue;
        const [key, ...rest] = directive.split("=");
        const argument = rest
            .join("=")
            .trim()
            .replace(/^"(.*)"$/, "$1");
        switch (key.trim().toLowerCase()) {
            case "max-age":
                if (maxAge !== undefined || !/^\d{1,10}$/.test(argument)) {
                    throw new Error(
                        `${name}: max-age is a number of seconds, once.`
                    );
                }
                maxAge = Number(argument);
                break;
            case "includesubdomains":
                if (rest.length) throw unknown(name, directive);
                includeSubDomains = true;
                break;
            case "preload":
                if (rest.length) throw unknown(name, directive);
                preload = true;
                break;
            default:
                throw unknown(name, directive);
        }
    }
    if (maxAge === undefined) {
        throw new Error(
            `${name}: needs max-age, e.g. "max-age=31536000" for a year.`
        );
    }
    if (preload && (!includeSubDomains || maxAge < ONE_YEAR)) {
        throw new Error(
            `${name}: preload needs includeSubDomains and a max-age of a year (31536000) or more.`
        );
    }
    return [
        `max-age=${maxAge}`,
        ...(includeSubDomains ? ["includeSubDomains"] : []),
        ...(preload ? ["preload"] : []),
    ].join("; ");
}

const ONE_YEAR = 31_536_000;

function unknown(name: string, directive: string) {
    return new Error(
        `${name}: "${directive}" isn't max-age, includeSubDomains or preload.`
    );
}
