# Frontend Design System — Gefifi

## 1. Design Philosophy & Two-Surface Discipline

Gefifi is a construction platform and project management app used both in offices and outdoors on job sites.

- **Aesthetic:** Architectural, utilitarian, high-contrast, and calm. Think engineering specs and blueprints—not a generic SaaS template.
- **Two-Surface Rule (Never Mix on the Same Screen):**
  - **Marketing / Public Landing Pages:** Generous vertical breathing room (`64px–192px` band padding), `100px` pill CTAs (`48px` tall), polarity-flipped dark showcase bands (`#111715`), and a single hero-scale architectural backdrop.
  - **In-App / Dashboard Surfaces:** Tight `dense` spacing (`4px–24px`), `6px` squared controls (`28px–40px` tall), flat hairline-separated layouts, and high-density tables.
- **Themes:** Support **Light** (first-run default, optimized for bright outdoor/mobile readability), **Dark**, and **System** modes. Persist preference in `localStorage` with an inline `<head>` script to prevent theme flash on load.
- **Blank-Canvas Mandate:** Never copy, reuse, or imitate styles, Tailwind classes, layouts, component patterns, or UX flows from the legacy UI.

## 2. Tech Stack, UI Library & Tooling

- **Framework:** SvelteKit with **Svelte 5** (strictly use Svelte 5 runes: `$state`, `$derived`, `$effect`, `$props`—no legacy Svelte 4 `export let` or `$:` syntax). Keep all `+page.server.ts`, `+page.ts`, `+server.ts`, `hooks.server.ts`, and form actions intact; only rebuild `.svelte` UI files.
- **Styling:** **Tailwind CSS v4** (CSS-first `@theme` configuration in `app.css`; use ModuIX's Tailwind track, NOT CSS Modules).
- **UI Library:** **ModuIX** for Svelte (`moduix.dev`), using the **`dense`** preset for in-app surfaces.
- **ModuIX-First Rule:** Always import and compose real ModuIX components and blocks (Buttons, Inputs, Selects, Tables, Tabs, Dialogs/Drawers, Badges, Tooltips, etc.). **Never** hand-roll raw `<button>`, `<input>`, `<select>`, `<textarea>`, `<table>`, `<dialog>`, or custom badge/card `<div>`s when a ModuIX component exists. Use Tailwind v4 strictly for layout (grid, flex, gap, spacing, responsive visibility).
- **Icons:** **Phosphor Icons** (`phosphor-svelte`). Use `regular` weight for nav/UI and `bold` or `fill` for active states. Do not mix in other icon packs or ad-hoc inline SVGs.
- **Package Manager:** **`bun`** (always use `bun add` / `bun run`—never `npm` or `pnpm`).

## 3. Brand Mark / Logo

- **Asset:** Use our official house-G SVG logo at `static/logo.svg` (do NOT generate placeholder icons or text-only fallbacks).
- **Color:** Deep Emerald `#0B8564` on Light Mode; Bright Mint `#14C392` on Dark Mode (or `currentColor` if rendered as an inline Svelte component).
- **Usage:** Pair with the `Gefifi` wordmark in `Geist` (`font-weight: 600`, `letter-spacing: -0.02em`) in the sidebar header, marketing navbar, and auth screens. Keep minimum clear space equal to 25% of the icon height; never put it inside a colored circular badge.

## 4. Color Tokens (Architectural System)

Map these exact values to ModuIX's CSS variables and Tailwind v4 `@theme` tokens in `app.css`.

- **Hierarchy Rule:** Primary buttons use **Deep Charcoal Ink** in Light Mode and **Inverted Off-White** in Dark Mode—never green. Reserve emerald strictly for the logo, active navigation, focus rings, inline text links, and the hero-scale atmospheric backdrop so status badges never collide with action buttons.

### Light Mode (Default)

**Surfaces & Borders (3-Tier Depth)**

| Role                     | Hex       | Usage                                                              |
| :----------------------- | :-------- | :----------------------------------------------------------------- |
| **Canvas**               | `#F6F7F6` | Main app background (cool-stone off-white)                         |
| **Surface**              | `#FFFFFF` | Cards, modals, primary table body, inputs, marketing default bands |
| **Surface Subtle**       | `#EEF1EF` | Table headers, row hover states, disabled inputs, ID chips         |
| **Border Subtle**        | `#E2E7E5` | 1px structural dividers, card outlines, table gridlines            |
| **Border Strong**        | `#C8D1CD` | Form input borders, secondary button borders, hover borders        |
| **Own Chat Bubble**      | `#15251F` | Outgoing message bubbles (text and voice), white foreground        |
| **Polarity Band (Dark)** | `#111715` | Marketing dark showcase bands and featured pricing/callout cards   |

**Ink & Actions**

| Role                 | Hex                   | Usage                                                                      |
| :------------------- | :-------------------- | :------------------------------------------------------------------------- |
| **Primary Text**     | `#111715`             | Headings, body copy, primary values                                        |
| **Muted Text**       | `#5C6964`             | Labels, secondary metadata, placeholders                                   |
| **Primary Action**   | `#111715`             | Primary buttons, main CTAs (Text: `#FFFFFF`, Hover: `#26312D`)             |
| **Secondary Action** | `#FFFFFF`             | Secondary buttons (`1px solid #C8D1CD`, Text: `#111715`, Hover: `#EEF1EF`) |
| **Brand Emerald**    | `#0B8564`             | Logo, active nav icon/bar, inline links                                    |
| **Brand Mint**       | `#14C392`             | Focus rings (`2px` outline), subtle active micro-accents                   |
| **Soft Brand Tint**  | `#E7F8F2`             | Selected table rows, active nav item background                            |
| **Selection**        | `#111715` / `#F2F5F4` | Text selection background / foreground                                     |

**Semantic Status Badges (Soft Tints Only — Never Solid Fills)**

| Status      | Background | Border    | Text      | Usage                              |
| :---------- | :--------- | :-------- | :-------- | :--------------------------------- |
| **Success** | `#ECFDF3`  | `#BBF7D0` | `#166534` | Approved, completed, on-track      |
| **Warning** | `#FFFBEB`  | `#FDE68A` | `#92400E` | Pending, delayed, attention needed |
| **Danger**  | `#FEF2F2`  | `#FECACA` | `#991B1B` | Overdue, blocked, over-budget      |
| **Info**    | `#EFF6FF`  | `#BFDBFE` | `#1E40AF` | Draft, in-review, neutral notices  |

### Dark Mode

**Surfaces & Borders**

| Role                | Hex       | Usage                                                           |
| :------------------ | :-------- | :-------------------------------------------------------------- |
| **Canvas**          | `#0D1110` | Main app background                                             |
| **Surface**         | `#141A18` | Cards, modals, inputs, table body                               |
| **Surface Subtle**  | `#1C2421` | Table headers, hover rows, ID chips                             |
| **Border Subtle**   | `#242E2B` | 1px dividers, cards, table gridlines                            |
| **Border Strong**   | `#34423D` | Inputs, secondary buttons, hover borders                        |
| **Own Chat Bubble** | `#0E2B23` | Outgoing message bubbles (text and voice), off-white foreground |

**Ink & Actions**

| Role                 | Hex                   | Usage                                                                      |
| :------------------- | :-------------------- | :------------------------------------------------------------------------- |
| **Primary Text**     | `#F2F5F4`             | Headings, body copy, primary values                                        |
| **Muted Text**       | `#8F9E98`             | Labels, secondary metadata, placeholders                                   |
| **Primary Action**   | `#F2F5F4`             | Inverted primary buttons (Text: `#0D1110`, Hover: `#DCE3E0`)               |
| **Secondary Action** | `#141A18`             | Secondary buttons (`1px solid #34423D`, Text: `#F2F5F4`, Hover: `#1C2421`) |
| **Brand Accent**     | `#14C392`             | Logo, active nav icon/bar, inline links, focus rings                       |
| **Soft Brand Tint**  | `#0E2B23`             | Selected rows, active nav item background                                  |
| **Selection**        | `#14C392` / `#0D1110` | Text selection background / foreground                                     |

**Semantic Status Badges (Soft Tints Only)**

| Status      | Background | Border    | Text      |
| :---------- | :--------- | :-------- | :-------- |
| **Success** | `#0C2417`  | `#164A2E` | `#6EE7B7` |
| **Warning** | `#261B0A`  | `#523811` | `#FCD34D` |
| **Danger**  | `#2A1215`  | `#5C2227` | `#FCA5A5` |
| **Info**    | `#101D33`  | `#1E3A68` | `#93C5FD` |

### Marketing Hero Backdrop (Hero Scale Only)

- Never use rainbow, purple, or pink gradients.
- On the public landing page hero only, combine a faint `24px` architectural hairline grid (`#E2E7E5` at 40% opacity in Light / `#242E2B` at 35% opacity in Dark) with a single restrained radial atmospheric glow (`#14C392` → `#0B8564` at 8–12% opacity) behind the headline. Never miniaturize this effect into cards or buttons.

## 5. Typography & Precision Scale

- **Installation:** Load variable fonts via Fontsource (`bun add @fontsource-variable/geist @fontsource-variable/geist-mono`) and map `--font-sans: 'Geist Variable', sans-serif` and `--font-mono: 'Geist Mono Variable', monospace` in Tailwind v4 `@theme`.
- **Weight Ceiling:** Cap `Geist` at weight **`600`**—never use `700` or `800`. Let tight negative tracking carry display authority.
- **Voice:** Sentence-case headlines (period-terminated on marketing heroes). Use `Geist Mono` (`font-variant-numeric: tabular-nums`) strictly for section eyebrows, budgets, currency, BOQ quantities, dimensions, dates, IDs, and numeric table columns.

| Token            | Font       | Size   | Weight | Line Height | Tracking  | Use                                         |
| :--------------- | :--------- | :----- | :----- | :---------- | :-------- | :------------------------------------------ |
| `display-xl`     | Geist      | `48px` | `600`  | `52px`      | `-2.4px`  | Marketing hero headline                     |
| `display-lg`     | Geist      | `32px` | `600`  | `40px`      | `-1.28px` | Marketing section headlines                 |
| `display-md`     | Geist      | `24px` | `600`  | `32px`      | `-0.96px` | App page titles, card-cluster headlines     |
| `display-sm`     | Geist      | `20px` | `600`  | `28px`      | `-0.6px`  | Modal titles, sub-section headings          |
| `body-lg`        | Geist      | `18px` | `400`  | `28px`      | `0px`     | Marketing lead paragraphs                   |
| `body-md`        | Geist      | `16px` | `400`  | `24px`      | `0px`     | Default marketing body copy                 |
| `body-sm`        | Geist      | `14px` | `400`  | `20px`      | `-0.28px` | Default in-app UI, nav links, table cells   |
| `body-sm-strong` | Geist      | `14px` | `500`  | `20px`      | `-0.28px` | Nav CTAs, table row emphasis, buttons       |
| `caption`        | Geist      | `12px` | `400`  | `16px`      | `0px`     | Helper text, timestamps, badges             |
| `eyebrow-mono`   | Geist Mono | `11px` | `500`  | `16px`      | `+0.06em` | Uppercase table headers, marketing eyebrows |
| `data-mono`      | Geist Mono | `13px` | `400`  | `20px`      | `0px`     | Tabular budgets, BOQs, IDs, dimensions      |

## 6. Spacing, Radii & Control Heights

- **Base Unit:** Strict `4px` grid (`4, 8, 12, 16, 24, 32, 40, 48, 64, 96, 128, 192px`).
- **Max Container Width:** `1280px` (marketing) with `24px` desktop / `16px` mobile horizontal gutters.
- **Border Radius Scale:**
  - `4px` (`xs`): Inline ID chips, compact tags.
  - `6px` (`sm`): **In-app default** (buttons, inputs, dropdowns, sidebar nav rows).
  - `8px` (`md`): Feature cards, app cards, toasts.
  - `12px` (`lg`): Modals, large marketing showcase cards, auth cards.
  - `100px` (`pill`): **Marketing CTAs only** (`button-primary`, `button-secondary` on landing pages). Never mix `100px` pills with `6px` buttons on the same screen.
  - `9999px` (`full`): Status pills, circular icon buttons, avatars.
- **Locked Control Heights:**
  - Nav bar / compact action buttons: `28px` or `32px`
  - Compact form inputs (`form-input-sm`): `32px`
  - Default in-app inputs & buttons (`form-input`): `40px`
  - Marketing hero CTAs & inputs (`form-input-lg`): `48px` (meets mobile touch target floor)

## 7. Elevation & Stacked Shadows

Never use a single heavy blurred drop shadow. Combine a `1px` inset hairline ring with tiny layered offsets:

- **Level 0 (Flat):** No shadow. Used for full-bleed bands, dark polarity sections, and flat in-app panels separated by `1px` borders.
- **Level 1 (Inset Hairline):** `0 0 0 1px rgba(17, 23, 21, 0.08)` (Light) / `0 0 0 1px #242E2B` (Dark). Default card edge cue.
- **Level 2 (Subtle Drop):** `0 1px 1px rgba(0,0,0,0.03), 0 2px 2px rgba(0,0,0,0.05)` + Level 1 hairline. Hoverable cards and template tiles.
- **Level 3 (Soft Stack):** `0 2px 2px rgba(0,0,0,0.04), 0 8px 8px -8px rgba(0,0,0,0.06)` + Level 1 hairline. Marketing feature cards.
- **Level 4 (Float Stack):** `0 2px 2px rgba(0,0,0,0.04), 0 8px 16px -4px rgba(0,0,0,0.07)` + Level 1 hairline. Toasts, popovers, dropdowns.
- **Level 5 (Modal):** `0 1px 1px rgba(0,0,0,0.03), 0 8px 16px -4px rgba(0,0,0,0.07), 0 24px 32px -8px rgba(0,0,0,0.10)` + Level 1 hairline. Dialogs and slide-over drawers.

## 8. Layout, Navigation & Component Specs

- **In-App Shell (Desktop `lg+`):** Collapsible left sidebar (expanded `240px` with logo, Phosphor icons, labels; collapsed `64px` with icons + tooltips). Active `app-shell-row` uses Soft Brand Tint background + `2px` Brand Emerald left indicator bar. Top bar (`56px` height) holds breadcrumbs, theme switcher (Light/Dark/System), and primary page action.
- **In-App Shell (Mobile `< lg`):** Fixed bottom tab bar (`56px` height) with up to 4 primary routes (Phosphor icons + short labels) plus a "More" trigger opening a slide-over drawer for secondary nav, theme switcher, and account settings.
- **Marketing Nav (`64px` height):** Sticky top bar on `Surface` with bottom `1px` hairline; logo left, centered links (`body-sm`), right cluster with `28px` squared (`6px` radius) `Log In` + `Get Started` buttons.
- **Data Table (`data-table-cell`):** Header on `Surface Subtle` with `eyebrow-mono` uppercase labels; body rows on `Surface` with `body-sm` text and `data-mono` right-aligned numeric columns; `1px` `Border Subtle` row dividers.
- **Marketing Sections:** Alternate `Surface` (`#FFFFFF`), `Canvas` (`#F6F7F6`), and polarity-flipped `Polarity Band` (`#111715` with `#F2F5F4` text and inverted white pill CTA) to create depth without clutter.

## 9. Strict Anti-Patterns (Do NOT Do This)

- No rainbow, purple, or indigo gradients or accents.
- No `700+` bold weights on Geist.
- No card-inside-card nesting in the app; do not wrap every dashboard section in a padded white box.
- No generic "KPI stat card" rows with big numbers and colored icon circles—use compact inline summary strips or clean data tables instead.
- Do not mix `100px` marketing pill buttons into in-app dashboard screens.
- Do not install extra CSS frameworks or competing component libraries alongside ModUIX.
