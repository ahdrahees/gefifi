# SEO and landing-page deployment

The public landing page at `/` is now **server-rendered and prerendered** even
though the authenticated app runs as an SPA.

## What changed

- `src/frontend/src/routes/+page.ts` sets `ssr = true` and `prerender = true`.
- The landing page is written to `build/index.html` with real HTML, meta tags,
  Open Graph tags, Twitter cards, and JSON-LD.
- `svelte.config.js` uses `fallback: '200.html'` so the SPA fallback no longer
  overwrites the prerendered landing page.
- The landing page includes:
  - canonical URL `https://gefifi.at0.app/`
  - Open Graph and Twitter metadata
  - Organization, WebSite, SoftwareApplication, and FAQPage JSON-LD
  - `https://gefifi.at0.app/og/gefifi-og.png` (1200×630)
- `functions/[[path]].js` serves the SPA shell for authenticated app routes
  through Cloudflare Pages' `ASSETS` binding. It does not use a `_redirects`
  catch-all: Cloudflare applies redirects before static assets and normalises
  `.html` paths, which causes `/200.html` loops.
- `src/frontend/static/_routes.json` excludes static assets and the public
  landing/legal pages from Function invocation.
- `src/frontend/static/robots.txt` allows the landing, privacy, and terms pages
  and disallows authenticated app routes and `/design-preview`.
- `src/frontend/static/sitemap.xml` lists the landing, privacy, and terms pages.

## Hosting requirement

The host must serve:

| Request                                                | File                                     |
| ------------------------------------------------------ | ---------------------------------------- |
| `/`                                                    | `build/index.html` (prerendered landing) |
| `/200.html`                                            | `build/200.html` (SPA shell)             |
| Any authenticated app route without a prerendered file | `build/200.html`                         |

### Build environment

Set these in the Cloudflare Pages project before building:

- `VITE_API_BASE_URL` — Express backend origin, without `/api`
- `VITE_AGENT_API_URL` — agent backend origin
- `VITE_GOOGLE_CLIENT_ID`
- `VITE_FIREBASE_API_KEY`
- `VITE_FIREBASE_AUTH_DOMAIN`
- `VITE_FIREBASE_PROJECT_ID`
- `VITE_FIREBASE_STORAGE_BUCKET`
- `VITE_FIREBASE_MESSAGING_SENDER_ID`
- `VITE_FIREBASE_APP_ID`

The Firebase values are public client configuration, not secrets. Firebase is
initialized only in the browser so prerendering does not need them, but the
client still does.

Examples:

- **Cloudflare Pages**: use the repository root, build with
  `bun install --frozen-lockfile && bun run build`, and publish `build`.
  `functions/[[path]].js` serves the app shell; `build/_routes.json` keeps
  static assets and public pages out of the Function. Do not add a
  `/* /200.html` `_redirects` rule.
- **Firebase Hosting**: `firebase.json` points at `build/` and rewrites unknown
  paths to `/200.html`. Run the frontend build before `firebase deploy`.
- **Nginx**: `try_files $uri /200.html;`
- **Caddy**: `try_files {path} /200.html`

Do not point the SPA fallback back at `/index.html`; that would serve the
marketing page for every app route.

## Verification

1. `bun run build`.
2. `build/index.html` contains the landing headline, canonical link, OG tags,
   and JSON-LD.
3. `build/200.html` exists and is the SPA shell.
4. On the deployed host, follow redirects and assert a terminal `200`:
   - `/` returns the landing page in the initial HTML (view source).
   - `/home` loads the app shell and the client router.
   - `/privacy` and `/terms` return the prerendered legal pages.
   - `/sitemap.xml`, `/robots.txt`, `/manifest.json`, and `/sw.js` return their
     static files.
   - No checked URL ends in a redirect loop.

## Canonical domain

The page uses `https://gefifi.at0.app/` as the canonical origin. If the
production domain changes, update:

- `+page.svelte` canonical, OG, and Twitter URLs
- JSON-LD `Organization`, `WebSite`, and `SoftwareApplication` URLs
- `og:image` path if the asset moves
