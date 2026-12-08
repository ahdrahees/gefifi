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
- `src/frontend/static/_redirects` rewrites unknown paths to `/200.html` for
  hosts that support Netlify/Cloudflare-style `_redirects`.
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

Examples:

- **Netlify / Cloudflare Pages**: `static/_redirects` is copied to the build and
  handles this.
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
4. On the deployed host:
   - `/` returns the landing page in the initial HTML (view source).
   - `/home` loads the app shell and the client router.
   - `/sitemap.xml` or `/robots.txt` can be added later if the host supports
     static files; no sitemap is generated yet.

## Canonical domain

The page uses `https://gefifi.at0.app/` as the canonical origin. If the
production domain changes, update:

- `+page.svelte` canonical, OG, and Twitter URLs
- JSON-LD `Organization`, `WebSite`, and `SoftwareApplication` URLs
- `og:image` path if the asset moves
