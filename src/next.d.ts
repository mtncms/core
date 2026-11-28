/**
 * Next.js's entry points, by the names its bundler knows them by: it maps
 * `next/navigation` and the rest to the right copy for each kind of route
 * (a route handler's differs from a page's), which `next/navigation.js`
 * would bypass. Next.js has no `exports` map, so NodeNext resolution needs
 * their types spelled out.
 */
declare module "next/headers" {
    export * from "next/headers.js";
}
declare module "next/navigation" {
    export * from "next/navigation.js";
}
declare module "next/server" {
    export * from "next/server.js";
}
