# Byline

A quiet editorial blog theme for Astro and Tailwind CSS.

A byline is the line that names the writer. The layout borrows the rhythm of a
newsroom — a wide lead story, a grid of smaller tiles, a narrow measure for
long-form reading — without copying anyone's assets or typefaces. Everything
visual is either open source or generated at build time.

- **Fonts** — Inter and Inter Tight, bundled locally under the SIL Open Font
  License. No commercial typefaces.
- **Artwork** — abstract SVG covers drawn from a hash of each post's title, plus
  a small set of gradient images for posts that declare no cover.
- **No third-party requests** — fonts, icons and images are all served from
  your own domain.

## Requirements

- Bun 1.2+ (or npm/pnpm — only the lockfile differs)
- Node 20+

## Getting started

```bash
bun install
bun run dev
```

Open `http://localhost:4321`. The demo posts live in `src/content/posts/`;
delete them and add your own.

## Making it yours

| What | Where |
| --- | --- |
| Site name, description, nav, social links, footer | `src/lib/site.ts` |
| Domain used for canonical URLs and RSS | `astro.config.mjs` (`site`) |
| Colours, spacing, type | `src/styles/global.css` (`@theme` block) |
| Default cover images | `src/assets/covers/` |
| Friend links | `src/content/_data/friends.json` |
| Interface language, date format, `og:locale` | `src/lib/site.ts` (`lang`) |
| Interface copy | `src/i18n/<lang>.ts` |

### Writing a post

A post is a folder. The folder path becomes the URL:

```
src/content/posts/2026/my-post/
├── index.md
├── cover.webp        ← optional, used as the card thumbnail
└── diagram.webp      ← referenced from the Markdown by relative path
```

→ served at `/2026/my-post/`

Frontmatter:

```yaml
---
title: My post
date: 2026-03-18 09:00:00 +0800
categories: Engineering        # one category, drives the eyebrow on cards
tags: [astro, css]
summary: One line, used for SEO and the RSS item.
cover: cover.webp              # file in the post folder, optional
coverAlt: A desk by a window
author: Someone Else           # optional, defaults to site.author
sticky: 1                      # optional, higher floats to the top
draft: false
---
```

`description` and `excerpt` are accepted as aliases of `summary`; `category`,
`tag`, `banner`, `image` and `thumbnail` are aliases of their plural/cover
counterparts. Writing the canonical names above is enough.

Images referenced with a relative path (`![](diagram.webp)`) are resolved
against the post folder, hashed, converted to WebP, and given explicit
dimensions so the layout does not shift while they load.

`draft: true` keeps a post out of `astro build` — the home page, archive,
taxonomies, RSS and the post route all skip it. While `astro dev` is running
drafts are shown anyway, so you can write and preview before flipping the flag.

### Interface language

The interface ships in English and Chinese. A site is one language at a time;
set `site.lang` in `src/lib/site.ts` and the matching dictionary is used:

```ts
export const site = {
  lang: 'zh-CN',   // → src/i18n/zh.ts
  // ...
}
```

Dates follow the same value, via `Intl.DateTimeFormat`.

`og:locale` is derived from it rather than configured separately: Open Graph
wants `en_US`, with an underscore and a region, while `<html lang>` wants the
BCP 47 form `en-US`. Writing both by hand invites them drifting apart, so
`lang` is the only input and `ogLocale()` fills in a sensible region when you
omit one — `ja` becomes `ja_JP`, `pt-BR` stays `pt_BR`.

To add a language, copy `src/i18n/en.ts`, translate the values, and register
it in `src/i18n/index.ts`:

```ts
import { ja } from './ja';

export const dictionaries = { en, zh, ja };
```

`zh.ts` is typed as `Dictionary`, the shape of `en.ts`. Add a key to English
and forget the other file, and the build fails — you cannot ship a half
translated interface by accident.

What lives in the dictionary is interface only: headings, buttons, empty
states, aria labels. Site identity — name, nav labels, category descriptions —
stays in `src/lib/site.ts`, because that is content, not chrome.

### Keeping your posts out of the repo

If you fork this theme and want to keep writing in place without committing
your content, uncomment these lines in `.gitignore`:

```
src/content/posts/
src/content/pages/
src/content/_data/
```

The demo content that ships with the repo stays tracked; anything you add
after uncommenting is ignored.

## What is included

- **Home** — lead tile, 12-column tile grid, a carousel, a list of recent
  posts, a stats ledger, and category chips
- **Archive** — grouped by month, paginated, with every page number shown
- **Taxonomy** — tag and category indexes, both generated from frontmatter
- **Post** — hero image (only when `cover` is set), breadcrumb, reading time,
  share row, related posts
- **Pages** — a catch-all that renders anything in `src/content/pages/`
- **Themes** — light and dark, with a circular reveal and the choice remembered
- **Transitions** — pages swap without a full reload (swup)
- **Feeds** — RSS at `/rss.xml`

## Commands

| Command | Does |
| --- | --- |
| `bun run dev` | Dev server with HMR |
| `bun run build` | Static build into `dist/` |
| `bun run preview` | Serve the built output |
| `bun run new` | Scaffold a post interactively |

`bun run new` asks for a title, a folder name, a category, tags and the rest,
then writes `src/content/posts/<year>/<slug>/index.md` with frontmatter the
schema accepts. `date` is the machine's clock and timezone, so you never type
it; pass `--date 2026-03-18 09:00` to backdate a post, and `--yes` to take
every default. `bun run new -- --help` lists the flags.

## Deploying

`.github/workflows/Render-und-Push.yml` builds on every push to `main` and
at 00:00 UTC+8, then rsyncs `dist` to the server behind Cloudflare. It needs
these repository secrets:

| Secret | Purpose |
| --- | --- |
| `PRIVATE_KEY` | SSH key for the server |
| `REMOTE_HOST`, `REMOTE_USER`, `REMOTE_PORT`, `SITE_ADDR` | Where to copy the files |
| `CLOUDFLARE_API_TOKEN` | Purges the edge cache after a deploy |
| `CLOUDFLARE_ZONE_ID` | The zone the cache belongs to |
| `CLOUDFLARE_SITE_URL` | Base URL, e.g. `https://yurik.cafe` |

The rsync call passes `-c` so it compares content rather than timestamps;
Astro rewrites the whole of `dist` each build, so every file has a fresh
mtime and the default check would upload all of it.

Pages carry `s-maxage=3600`, so without a purge a visitor can see the previous
deploy for up to an hour. `scripts/purge-cloudflare.mjs` clears the entry
points plus the timeline's JSON chunks after the upload. It exits successfully
when the Cloudflare variables are absent, so the deploy still works on a fork
or before the secrets are set. Set the repository variable
`CLOUDFLARE_ENABLED` to `false` to skip the step entirely.

The token needs `Zone → Cache Purge` for this zone. Nothing else.

## Licence

Theme code: MIT. The demo posts and generated artwork are yours to replace.
Inter and Inter Tight are used under the SIL Open Font License 1.1.
