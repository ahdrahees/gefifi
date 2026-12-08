# Gefifi V2 — UI Build Plan (Agent-First)

## Status

- **Slice 1 implemented and visually QA'd** on `feat/v2-ui-polish`: shell, auth
  screens, global Ask Gefifi drawer, `/agent` history, command palette,
  formatters, and the `/home` work queue. Verified on `chrome-oma` (customer)
  and `chrome-oma-2` (supplier) at desktop and mobile widths, light and dark.
- Fixed during QA: fixed 240px expanded rail, supplier greeting uses the company
  name, removed the duplicate desktop new-chat action, and the auth redirect no
  longer races new-user profile completion.
- **Risk remediation:** Google auth backend accepts multiple audiences and maps
  bad tokens to 401; the QA Vite proxy drops browser `Origin` for `/api` POSTs
  (CORS fix); Firebase emulators are opt-in; the service worker is production-
  only; `/design-preview` 404s in production; home tables have a mobile card
  view; approval cards link through a temporary `/requests/[id]` bridge; voice
  dictation is back in the new composer.
- **Public landing page rebuilt** on the marketing surface: 1280px container,
  64/96/128/192px bands, 48px 100px-radius hero CTAs, 28px squared nav actions,
  architectural hero grid, polarity bands, and no fake metrics or testimonials.
- **Landing SEO and motion:** the landing page is SSR/prerendered, with
  canonical/OG/Twitter metadata, Organization/WebSite/SoftwareApplication/
  FAQPage JSON-LD, `/robots.txt`, `/sitemap.xml`, a 1200×630 OG image, CSS hero
  entrance, scroll reveals, and reduced-motion fallbacks. The SPA fallback is
  now `200.html`; hosts must rewrite unknown app routes to it (see
  `src/frontend/docs/SEO.md`).
- **Slice 2 implemented:** `/requests` inbox (tabs, search, type filter,
  URL-backed state), `/requests/new` work/material form, real `/requests/[id]`
  detail with Overview/Quotes/Interested/Contract/Activity tabs, agent draft
  handoff from the approval card, approval claim/complete on form submit,
  partial-failure recovery for material attachments, and canonical home/nav
  links. Verified against the local mock stack: agent draft → Edit draft →
  prefilled form → create → detail; manual work and material creation.
- **Slices 3–6 implemented:** provider opportunities and the backend visibility
  fix; customer quote comparison/acceptance; provider quote submission and
  revision; contract inbox/detail with discussion and signatures; contract
  create/edit; chat inbox and thread with attachments, voice, and quote/contract
  cards; find-professionals with request invitations; profile, help, privacy,
  and terms; canonical request edit and legacy redirects.
- **Verification:** `bun run check` (0 errors), `bun run test` (82 tests),
  `bun run build`, backend `bun test` (99 tests) and `bun run build` pass.
  The local API stack was exercised for provider quote submission/revision and
  request invitations. Desktop-browser visual QA is pending because the paired
  browser profile is offline in this session.
- **Local mock QA verified:** the safe stack (Vite → local Express → Firestore
  emulator → local ADK) was exercised as the seeded customer. Home rendered the
  seeded requests, quotes, contracts, and chats; the agent drafted a work
  request, the approval card confirmed it, and the new detail page opened.
- **Deployment still pending:** the Cloud Run backend must be redeployed for the
  live 8444 Google login fix (`gcloud builds submit --config cloudbuild.yaml`).
- Next: desktop/mobile visual pass once the paired browser reconnects, then the
  PR review loop. No open build slices.

## Goal

Rebuild the V2 UI on the final design system with the AI agent as the primary
workspace, not a side feature. Dense in-app screens, real ModUIX components, and
human approval before every agent-created record. Public marketing remains a
separate surface.

## Build principles

1. **Agent-first, form-second.** The default way to create a request, quote, or
   contract is a conversation with the agent. Forms are the fallback and the
   edit surface for agent-generated drafts.
2. **One canonical route per object.** Requests and contracts each have one
   detail URL; old links redirect. No parallel UIs for work vs material.
3. **Human approval is mandatory.** The agent drafts; the user confirms. The
   approval card calls the existing Express route. No direct database writes.
4. **Context travels with the agent.** The drawer knows the current request,
   contract, chat, and role, so users do not repeat themselves.
5. **Vertical slices.** Each slice is shippable, visually reviewed, and leaves
   the app usable. No big-bang page rebuild.
6. **Real ModUIX + Phosphor only.** Compose with primitives; add a semantic class
   only when no ModUIX primitive exists (chat bubbles, mobile tab bar).
7. **In-app stays in-app.** Marketing bands, 100px pills, and the hero grid never
   appear in the dashboard.

## Recommended refinements (highest leverage)

1. **Make the agent a command surface, not only a chat drawer.** Add a ModUIX
   `CommandPalette` on `⌘K` for navigation + actions (“New work request”, “Find
   an expert”, “Open contract”, “Draft with Gefifi”). Add inline “Ask about this”
   actions on request/contract/chat headers. Adopt in Slice 1.
2. **URL-back the important state.** Tabs, filters, and create drawers should be
   query params (`/requests/[id]?tab=quotes`, `/opportunities?type=material`,
   `/requests/new?type=work`). This makes browser back/forward, deep links, and
   agent-generated links work. Adopt in Slice 2–3.
3. **Compare quotes at landed cost, not just amount.** Material quotes need unit
   price, taxes, transport, delivery date, and validity. The current `Quote`
   model has amount/validity/terms/files only. Either add structured quote
   fields or label the comparison as indicative. Backend decision before Slice 3.
4. **One formatting layer for money and time.** Use `Intl.NumberFormat('en-IN')`
   and explicit date/time formats; keep Geist Mono/tabular for values. This
   prevents “₹1,45,000” vs “145000” and “18/11” vs “18 Nov 2026” drift across
   screens. Adopt in Slice 1.
5. **Design partial-failure states.** Material requests create first and upload
   attachments second; contract attachments are separate calls. Show “request
   created, 2 files failed” with retry, not a single success toast. Adopt in
   Slice 2.
6. **Do not fake trust or vanity.** No unread counts (no `readAt` in the model),
   no ratings/“verified” badges (no fields), no KPI stat cards. Use real fields
   only. Adopt across all slices.
7. **Offline-aware drafts.** Save manual/agent drafts locally and show a
   connectivity banner; do not promise offline writes. Useful on site. Adopt in
   Slice 2 if time, otherwise Slice 7.
8. **Site-friendly agent input.** Voice dictation, camera/file attach, and large
   tap targets matter more than a pretty composer. The backend already supports
   dictation and voice messages. Adopt in Slice 1 (input) and Slice 5 (thread).

## Canonical route map

| Route                               | Screen                    | Notes                                                                   |
| ----------------------------------- | ------------------------- | ----------------------------------------------------------------------- |
| `/`                                 | Public landing            | Marketing surface; rebuilt                                              |
| `/auth/login`                       | Phone OTP + Google        | Role chosen before OTP verification                                     |
| `/auth/complete-profile`            | Profile completion        | Role-aware fields                                                       |
| `/home`                             | Role-aware workspace      | “Needs you” strip, requests table, recent chats/contracts, agent prompt |
| `/requests`                         | Customer request inbox    | Tabs active/contracted/completed/closed; dense table                    |
| `/requests/new?type=work\|material` | Create request            | Agent draft first; manual fallback                                      |
| `/requests/[id]`                    | Unified request detail    | Overview / Quotes / Interested / Contract / Activity                    |
| `/opportunities`                    | Provider feed             | Role-aware Work/Material tabs                                           |
| `/contracts`                        | Contract inbox            | Action needed / Active / Drafts / Completed                             |
| `/contracts/[id]`                   | Contract detail           | Agreement / Discussion / Signatures / Files                             |
| `/contracts/create`                 | Draft contract            | Deep-linkable; context via query                                        |
| `/contracts/[id]/edit`              | Revision edit             | Customer only; resets to draft                                          |
| `/chat`                             | Chat inbox                | Two-pane on desktop, list → thread on mobile                            |
| `/chat/[chatId]`                    | Conversation              | Realtime, attachments, voice, quote/contract context                    |
| `/agent`                            | Agent history             | Session list + thread                                                   |
| `/agent/[sessionId]`                | Agent session             | Streaming, tools, artifacts, approvals                                  |
| `/find-professionals`               | Expert/supplier directory | Customer-facing                                                         |
| `/profile`                          | Profile                   | Account + professional details                                          |
| `/help`                             | Help centre               | Role-filtered guides                                                    |
| `/design-preview`                   | Design QA                 | Dev-gated; 404 in production (see `DESIGN-PREVIEW.md`)                  |

### Redirects

- `/my-requests`, `/my-requests/[id]` → `/requests`, `/requests/[id]`
- `/work-requests/[id]`, `/material-requests/[id]` → `/requests/[id]`
- `/customer/create-request`, `create-work-request`, `create-material-request` → `/requests/new`
- `/customer/edit-request/[id]` → `/requests/[id]?edit=1`
- `/contracts/edit` → the contract’s nested edit route
- `/work-requests`, `/material-requests` → `/opportunities`

## Agent-first architecture

### Surfaces

- **Global agent drawer** on every app screen: right-side slide-over on desktop,
  full-height sheet on mobile. Header carries the current context chip and
  “New chat / History”.
- **Full agent page** for history and long sessions: session list + thread.
- **Approval cards** are the bridge from conversation to records: title, summary,
  structured payload, attachments, warnings, and `Edit` / `Confirm` / `Cancel`.
- **Artifacts** open in a lightbox/drawer, not in a new route.

### Context contract

```ts
type AgentContext = {
	surface: 'home' | 'request' | 'contract' | 'chat' | 'opportunity' | 'profile';
	entityType?: 'request' | 'contract' | 'chat';
	entityId?: string;
	title?: string;
};
```

Pass this as session metadata/state. Never include Aadhaar, tokens, or real PII
in prompts. The agent reads records through the existing REST tools.

### Agent capabilities to expose

- Draft and update work requests and material requests
- Submit and revise quotes
- Draft contracts and request contract revisions
- Accept/reject quotes with explicit warnings
- Express interest and invite providers
- Send chat messages and quote messages
- Update profile
- Browse requests and find professionals

Every mutating capability ends in an approval card. Reads can run inline with a
collapsed tool activity row.

### Creation flow

1. User opens Ask Gefifi from any screen.
2. Agent receives the context chip and asks only for missing information.
3. Agent produces a structured draft and an approval card.
4. User can `Edit` (opens the shared form drawer prefilled) or `Confirm`.
5. Confirm claims and completes the approval through the Express route.
6. App navigates to the created request/contract; toast confirms.
7. `Fill it myself` opens the same form blank for manual entry.

## Quote UI (request-scoped)

Quotes are not a separate top-level route in this build. The backend only exposes
quotes through `getQuotesForRequest(requestId, requestType)`; there is no global
“my quotes” endpoint.

**Customer**

- **Quotes tab** in `/requests/[id]`: dense table of provider, amount, validity,
  version, status, submitted date.
- Select 2–3 rows → **Compare drawer** with amount, validity, terms, and files
  side by side.
- **Accept dialog** explains that accepting rejects all other quotes for the
  request. After acceptance, show a **Create contract** CTA.
- Quote cards also appear in chat with View / Accept actions.
- If the backend adds `GET /quotes/mine`, add a provider quote inbox later.

**Provider**

- **Submit quote** drawer from `/opportunities` or `/requests/[id]`; requires
  existing interest/invite per the backend.
- **Revise quote** creates a new version; accepted/expired quotes are locked.
- Provider sees only its own quotes for a request; no global quote list until
  the API exists.
- Quote messages in chat use the same quote card.

## Dashboard (`/home`)

A role-aware workspace, built incrementally rather than deferred to the end.

- **Customer:** compact “Needs you” strip (quotes to review, contracts awaiting
  your signature, revision requests), open requests table, recent chats, recent
  contracts, and an Ask Gefifi prompt.
- **Expert / Supplier:** open opportunities, quotes derived per involved request,
  contracts awaiting signature, recent chats, and an Ask Gefifi prompt.
- **No KPI stat-card rows.** Use compact inline summary strips and the requests
  table. No colored icon circles, no fake metrics.
- **Slice 1:** `/home` shell, greeting, agent prompt, empty states.
- **Slice 2:** live request summary and create-request CTA.
- **Slice 3:** quote “Needs you” rows and quote comparison.
- **Slice 4:** contract signature rows.
- **Slice 5:** recent chat list.
- **Slice 6:** final polish and empty/error states.

## Shared UI pieces

| Piece               | ModUIX composition                                                                   |
| ------------------- | ------------------------------------------------------------------------------------ |
| Agent drawer/thread | Drawer, ScrollArea, Avatar, Textarea/InputGroup, Button, Tooltip, Collapsible        |
| Approval card       | Card, CardBody, Badge, Table (payload), FileUpload/attachment list, Alert, Button    |
| Request detail      | Breadcrumbs, Tabs, Badge, Table, Card, Dialog/Drawer, Lightbox, FileUpload           |
| Quote comparison    | Table, Badge, Checkbox, Drawer, Dialog, Alert                                        |
| Contract detail     | Tabs, Steps, Badge, Card, Table, FileUpload, Textarea, Dialog                        |
| Chat                | Avatar, ScrollArea, Tabs, InputGroup, Textarea, Button, Menu, Tooltip, Card          |
| Forms               | Field, Input, InputGroup, Select, DatePicker, Textarea, Checkbox, Switch, RadioGroup |

Custom layout primitives are limited to chat bubbles, the mobile tab bar, chat
list rows, and the agent thread; they use design tokens, not ad-hoc colors.

## Build slices

### Slice 1 — Shell, auth, agent core, and home shell

- Move the new shell into `(app)/+layout.svelte`; keep the auth guard.
- Role-aware nav; active indicator; theme switcher.
- Rebuild login and complete-profile screens.
- Global agent drawer: open/close, context chip, session list, streaming thread,
  tool activity, artifacts, approval-card frame.
- Command palette (`⌘K`) for navigation and agent actions.
- Shared money/date/time formatters.
- `/agent` and `/agent/[sessionId]` full pages.
- `/home` shell: greeting, agent prompt, empty request/contract/chat panels.

**Demo:** log in, open Ask Gefifi anywhere, start a session, stream a response,
and see an approval card.

### Slice 2 — Agent-first request creation

- Work/material draft prompts and approval cards.
- Shared request form + material items editor, prefilled from the agent.
- Manual fallback at `/requests/new`.
- `/requests/[id]` detail with Overview and Activity.
- Home request summary and create-request CTA.
- Agent confirm creates the request through the existing REST route.
- Partial-failure handling for “request created, attachments failed”.
- URL-backed create state (`/requests/new?type=work`).

**Demo:** “Draft a waterproofing request for a 2BHK in Whitefield”, edit the
draft, confirm, land on the request detail.

### Slice 3 — Requests, opportunities, quotes

- `/requests` dense table/tabs.
- `/opportunities` role-aware feed.
- Request detail: Quotes, Interested, Contract tabs.
- **Quote UI:** customer comparison table + Compare drawer + Accept dialog +
  Create contract CTA; provider quote submission/revision drawer; quote cards in
  chat.
- **Home quote rows:** quotes waiting for review and accepted quotes that need a
  contract.
- Express interest, invite, submit/revise quote, accept with warnings.
- URL-backed tabs and filters (`?tab=quotes`, `?type=material`, `?status=open`).
- Backend fix: provider discovery includes `awaiting_quotes`/`quoting`; role
  filters prevent cross-type 403s.
- Decide whether quotes get structured line items/taxes/transport for landed-cost
  comparison.

### Slice 4 — Contracts

- `/contracts` inbox and `/contracts/[id]` tabs.
- Create from request/accepted quote; edit after revision.
- Comments, revision requests, signatures.
- Home contract rows: drafts, awaiting your signature, active.
- Decide signature fidelity and dead contract-link APIs first.

### Slice 5 — Chat

- `/chat` two-pane; list/thread on mobile.
- Realtime messages, presence, typing, attachments, voice.
- Quote and contract message cards; context drawer.
- Agent drawer available with the chat context.
- Home recent-chat panel.

### Slice 6 — Supporting screens and home polish

- `/home` final polish: compact “Needs you” rows, requests table, recent
  chats/contracts, agent prompt. No KPI stat cards.
- `/find-professionals`, `/profile`, `/help`.
- Error, empty, loading, and 401 states.

### Slice 7 — QA and demo polish

- Light/dark, desktop/mobile, keyboard, focus, reduced motion.
- Empty/error/loading every client fetch.
- Remove legacy UI imports; redirects verified.
- Demo script walkthrough.

## Decisions to lock before Slice 1

1. **Agent-first default.** Global drawer + `/agent` history; approval cards for
   every mutation; forms are fallback/edit. Confirm.
2. **Route model.** The canonical map and redirects above. Confirm.
3. **Agent drawer trigger.** Desktop topbar + mobile topbar/FAB; exact placement
   reviewed in Slice 1.
4. **Backend fixes in scope.** Provider discovery statuses and role filters are
   required for a believable opportunities feed.
5. **Contract scope.** Decide signature fidelity and whether to implement or
   remove the dead link/status APIs before Slice 4.
6. **Data layer.** Thin runes resource stores for requests/contracts/chats vs
   per-page fetch. Recommended: thin stores so list/detail/agent share cache.
7. **Marketing timing.** In-app first; separate marketing build later. Confirm.
8. **Interaction layer.** Adopt the `⌘K` command palette, URL-backed tabs/filters,
   and shared formatters in Slice 1–3. Recommended yes.
9. **Quote data.** Add structured quote line items/taxes/transport/delivery, or
   label comparison as indicative. Backend decision before Slice 3.
10. **Trust/data honesty.** No unread counts, ratings, “verified” badges, or KPI
    stat cards unless the data model supports them. Confirm.
11. **Offline drafts.** Local draft saving + connectivity banner; no offline
    writes. Recommended yes for site use.

## Definition of done per slice

- `bun run check` and `bun run build` pass.
- Light and dark, desktop and mobile.
- Loading, empty, error, and 401 states.
- No direct database writes from UI or agent.
- Approval cards are keyboard accessible and announce status changes.
- No legacy component imports in the rebuilt route.
