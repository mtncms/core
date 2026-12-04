# @mtncms/core

MtnCMS: a website CMS for ski resorts, as a [Payload](https://payloadcms.com) plugin, connected to [MtnManager](https://mtnmanager.com). Live data such as lifts, runs, snow, and hours come from MtnManager. MtnCMS holds the editorial content around it: pages built from resort blocks, news, events, amenities, programs, jobs, navigation and site settings.

**To build a site, start from [mtncms/mtncms-site](https://github.com/mtncms/mtncms-site)**, a Next.js + Payload site that uses this package, ready to deploy on Vercel or any Node server. Its README covers running, deploying and customizing a site. This repository is the package itself.

## What's in it

| Import                     | What it is                                                                                                                           |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `@mtncms/core`             | `defineMtnConfig()` (a full Payload config), the `mtnCMS()` plugin, `defineSiteBlock()`, `uploadStorage()`, the data layer types     |
| `@mtncms/core/render`      | The front end's React server components: `RenderBlocks`, the header and footer, page views, SEO                                      |
| `@mtncms/core/next`        | The site's routes: `defineSite()`, then its pages, layout, preview routes, icons, sitemap and robots.txt                             |
| `@mtncms/core/next-config` | `withMtnCMS()`, for the site's `next.config.ts`: Cache Components, security headers, whether a CDN may keep pages                    |
| `@mtncms/core/migrations`  | Data moves for a site's migrations (see [CHANGELOG.md](CHANGELOG.md))                                                                |
| `@mtncms/core/routing`     | For the site's proxy (no Payload or React): `siteProxy()`, routing to a site and language, cross-site write checks, HSTS, cache tags |
| `@mtncms/core/showcase`    | `seedShowcase()`, a site with every block and its edge cases, and `showcaseSource()`, made-up live data                              |
| `@mtncms/core/styles.css`  | The front end's styles; `tokens.css` lists the `--mtn-*` custom properties a theme sets                                              |

The `mtncms` command manages a site's database and migrations: `mtncms db:sync`, `db:reset`, `migrate:create`, `migrate:check` and `migrate:test`. Run it in the site's folder.

## Upgrading

[CHANGELOG.md](CHANGELOG.md) says what each release needs of a site: usually a new migration (`migrate:create`), sometimes a data move to call in it.

## Development

```bash
pnpm install
pnpm typecheck
pnpm test
pnpm build   # dist/, as published
```

## License

[PolyForm Shield 1.0.0](LICENSE.md): you may use, change and distribute MtnCMS for any purpose except providing a product that competes with it or with any product MtnManager Inc. provides using it.

Required Notice: Copyright 2026 MtnManager Inc.
