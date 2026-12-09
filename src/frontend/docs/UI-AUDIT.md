# Gefifi V2 Frontend — Blank-Canvas UI Audit

**Scope:** read-only audit for the UI redesign. Per instruction, no UI markup file was opened. Route purposes and screen needs are inferred from route names, `lib/shell/navigation.ts`, `lib/components/help/HelpContent.ts`, API clients, backend contracts, and demo docs. Where a statement depends on current markup, it is marked as an inference.

**Ground truth used:** `src/frontend/src/DESIGN.md`, `lib/api.ts`, `lib/agents.api.ts`, `lib/types.ts`, `lib/types/agent-api.ts`, `lib/states/*.ts`, `lib/services/*.ts`, `lib/config.ts`, `lib/shell/navigation.ts`, `lib/components/help/HelpContent.ts`, `hooks.client.ts`, `app.html`, `app.css`, `routes/**/*.ts` (only layout `.ts` files exist), `backend/src/interfaces.ts`, `backend/src/routes/*.ts`, `firestore.rules`, `package.json`, `node_modules/@moduix/svelte-tailwind`, and the demo docs.

> **Step 3 status (implemented):** the design tokens, Light/Dark/System switcher, responsive shell (`/design-preview`), and the new root auth guard are built. Real application routes are intentionally not rebuilt yet. See §6 for the exact scope that shipped and the remaining decisions.

---

## 1. Route inventory

There are 28 page routes: 4 public, 3 auth, and 21 inside `(app)`. There is one nested layout under `(app)/agent`. No route has a data loader or form action.

### 1.1 Public

| Route             | Purpose (inferred)                                                        | Roles                                            | Data / actions                                    |
| ----------------- | ------------------------------------------------------------------------- | ------------------------------------------------ | ------------------------------------------------- |
| `/`               | Public landing/marketing shell; the only route-level test asserts an `h1` | Anyone; logged-in behavior depends on root guard | Static; no API                                    |
| `/privacy`        | Privacy/legal copy                                                        | Anyone                                           | Static                                            |
| `/terms`          | Terms/legal copy                                                          | Anyone                                           | Static                                            |
| `/design-preview` | Internal design-system preview; not linked from role navigation           | Anyone (currently public)                        | No API; should be dev-only or removed before ship |

### 1.2 Auth

| Route                    | Purpose                                                                                                                                             | Roles                                           | Data / actions                                                                                                                      |
| ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `/auth/login`            | Phone OTP and Google entry. A test notes an authenticated visitor is redirected to the workspace (`/tmp` test log reference: `agent-tests2.txt:98`) | Unauthenticated; authenticated users redirected | `sendOtp`, `verifyOtp`, `googleLogin`; role selection for new users; redirect target                                                |
| `/auth/register`         | Legacy registration/role-choice entry                                                                                                               | Unauthenticated                                 | No `/auth/register` backend route exists. Users are created by OTP or Google. This route is either obsolete or a role-choice funnel |
| `/auth/complete-profile` | Post-signup profile completion                                                                                                                      | Newly authenticated                             | `getUserProfile`, `updateUserProfile`; there is no persisted `isNewUser` or “profile complete” flag                                 |

### 1.3 `(app)` — authenticated application

| Route                               | Purpose                                                                | Roles                                                                                          | Data / actions                                                                                                                                    |
| ----------------------------------- | ---------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/home`                             | Role-aware workspace overview                                          | C / E / S                                                                                      | Own requests, contracts, chats; inline agent state. Panels named in `lib/components/home/*` imply active contracts and recent chats               |
| `/my-requests`                      | Customer request inbox                                                 | Customer                                                                                       | `getWorkRequestsByCustomerId`, `getMaterialRequestsByCustomerId`; client-side status tabs/filtering                                               |
| `/my-requests/[id]`                 | Customer request detail                                                | Customer owner; provider with API access may also load it                                      | `getRequestById`, `getQuotesForRequest`, `inviteToWorkRequest`, `inviteToMaterialRequest`, status updates, chat entry                             |
| `/my-requests/[id]/quote`           | Provider quote submission/revision, despite the customer-oriented path | Expert for work; supplier for material; must already be interested/invited                     | `getRequestById`, `getQuotesForRequest`, `submitQuote`, `reviseQuote`. Backend rejects quoting before interest/invite                             |
| `/customer/create-request`          | Type chooser for work vs material                                      | Customer                                                                                       | Navigation only                                                                                                                                   |
| `/customer/create-work-request`     | Work request form                                                      | Customer                                                                                       | `uploadFile` (images, 10 MB each), `createWorkRequest`; optional invite after create                                                              |
| `/customer/create-material-request` | Material request form with item rows                                   | Customer                                                                                       | `createMaterialRequest`, then `uploadEntityAttachments('material-requests', id, …)`; linked work request selector                                 |
| `/customer/edit-request/[id]`       | Edit an open request                                                   | Customer owner                                                                                 | `getRequestById`, `updateWorkRequest` / `updateMaterialRequest`; backend allows edits only while status is `open`                                 |
| `/work-requests/[id]`               | Expert-facing work request detail                                      | Customer owner, expert who is interested/invited or viewing an open request; supplier gets 403 | `getWorkRequestById` or `getRequestById`, `getQuotesForRequest`, `sendInterest`, quote entry                                                      |
| `/material-requests/[id]`           | Supplier-facing material request detail                                | Customer owner, supplier who is interested/invited or viewing an open request; expert gets 403 | `getMaterialRequestById` or `getRequestById`, `getQuotesForRequest`, `sendInterest`, quote entry                                                  |
| `/contracts`                        | Contract inbox                                                         | Any party (customer or provider)                                                               | `getUserContracts`; filter by status, signature state, role                                                                                       |
| `/contracts/[id]`                   | Contract detail                                                        | Contract parties only                                                                          | `getContractById`, `addContractComment`, `signContract`, `updateContractStatus`                                                                   |
| `/contracts/create`                 | Draft contract from a request/provider context                         | Customer, or the eligible provider                                                             | `getRequestById`, `createContract`; needs `requestId`, `requestType`, `customerId`, `providerId` as context                                       |
| `/contracts/edit`                   | Edit a contract after a revision request                               | Customer only                                                                                  | `getContractById`, `updateContract`; backend allows only `revision_requested`, then resets status to `draft`                                      |
| `/find-professionals`               | Browse experts and suppliers                                           | Customer by product intent; API allows any authenticated user                                  | `getExperts`, `getSuppliers`, `getUserById`, `sendInterest`, invite endpoints. No ratings/reviews in the model                                    |
| `/chat`                             | Chat inbox                                                             | Any participant                                                                                | `getUserChats` + Firestore realtime; user lookups for names/avatars                                                                               |
| `/chat/[chatId]`                    | Conversation thread                                                    | Chat participant                                                                               | `getChatById`, `getChatMessages`, `sendChatMessage`, `uploadChatFile`; Firestore messages/presence/typing; `submitQuoteThroughChat` for providers |
| `/agent`                            | Agent home and session list                                            | C / E / S                                                                                      | `agentApiClient.listSessions`; single `build_assist_agent` app, backend role router selects the sub-agent                                         |
| `/agent/[sessionId]`                | Agent session thread                                                   | Session owner                                                                                  | `getSession`, `runSSE`, artifacts, approval claim/complete/release                                                                                |
| `/help`                             | Help centre                                                            | All                                                                                            | Static 4-language content; several links are dead (see 1.4)                                                                                       |
| `/profile`                          | Account and professional profile                                       | All                                                                                            | `getUserProfile`, `updateUserProfile` (multipart avatar), theme preference; role is read-only                                                     |

Role key: **C** customer, **E** expert, **S** supplier.

### 1.4 Route gaps and dead links

| Gap                                              | Evidence                                                                                                                                                 | Impact                                                                                                      |
| ------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `/work-requests` list route is missing           | `lib/components/help/HelpContent.ts:77,172,362,457,647,742,932,1027` link to it; the route directory contains only the `[id]` detail route, no list page | 8 dead “Browse Work Requests” links across 4 languages; providers have no canonical work-request list       |
| `/material-requests` list route is missing       | `HelpContent.ts:113,200,398,485,683,770,968,1055` link to it; only the `[id]` detail route exists                                                        | 8 dead “Browse Material Requests” links; suppliers have no canonical material list                          |
| `/opportunities` is dead primary navigation      | `lib/shell/navigation.ts:109-128` points both expert and supplier at `/opportunities`                                                                    | Both provider roles get a broken primary sidebar/mobile link. This is the most visible navigation defect    |
| `/auth/register` has no backend                  | No `/auth/register` in `backend/src/routes/auth.ts` (routes at 27, 59, 140, 168, 283); `lib/api.ts` has no register method                               | The route cannot create an account through the documented API. Retire it or make it a role-choice step only |
| `/design-preview` is public                      | Route tree; no guard outside `(app)`                                                                                                                     | Internal design UI can be reached by anyone in production                                                   |
| No error boundary route                          | No `+error` route anywhere under `routes/`                                                                                                               | Unknown/dead links fall through to the framework default, not the new shell                                 |
| Three parallel request-detail routes             | `/my-requests/[id]`, `/work-requests/[id]`, `/material-requests/[id]` all resolve the same two resource types                                            | Duplicate detail implementations, inconsistent permissions, and three URL shapes for one object             |
| No provider quote inbox                          | Quotes are only exposed by `getQuotesForRequest(requestId, requestType)` (`lib/api.ts:759-769`); no global quote list endpoint                           | Providers cannot see “all my quotes” without N+1 requests or a new backend endpoint                         |
| No contract-by-request endpoint                  | `getUserContracts` returns all contracts (`lib/api.ts:533-535`); no query by request                                                                     | Request detail must filter the user’s contract list client-side                                             |
| No `+page.ts` / `+page.server.ts` / `+server.ts` | Only `routes/+layout.ts` and `(app)/+layout.ts` exist                                                                                                    | All screens are client-rendered and fetch after mount; no server 404/redirect/data                          |

---

## 2. Data and state dependencies

### 2.1 API client surface by domain

The client is a single object in `lib/api.ts`; every authenticated call reads `authState.token` synchronously (`lib/api.ts:61-71`) and prefixes `API_BASE_URL + '/api'`.

| Domain                | Methods actually present                                                                                                                                                                                                                    | Notes / dead surface                                                                                                                                                                                                                                                                        |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Auth                  | `sendOtp`, `verifyOtp`, `getMe`, `googleLogin`, `getFirebaseToken` (`lib/api.ts:293-312`, `502-505`)                                                                                                                                        | No register, password, refresh, or logout endpoint. `login` is OTP/Google only. `mockGoogleUser` in `GoogleLoginPayload` is not used by the backend                                                                                                                                         |
| Work requests         | `getWorkRequests`, `getWorkRequestsByCustomerId`, `createWorkRequest`, `getWorkRequestById`, `getRequestById`, `updateWorkRequest`, `updateWorkRequestStatus`, `inviteToWorkRequest` (`lib/api.ts:411-438`, `689-699`, `713-753`)           | `inviteToWorkRequest` types `userType` as expert or supplier, but the backend rejects supplier invitations to work requests (`backend/src/routes/user-interactions.ts:231-236`)                                                                                                             |
| Material requests     | `getMaterialRequests`, `getMaterialRequestsByCustomerId`, `createMaterialRequest`, `getMaterialRequestById`, `updateMaterialRequest`, `updateMaterialRequestStatus`, `inviteToMaterialRequest` (`lib/api.ts:441-457`, `700-710`, `724-753`) | Creation does not accept attachments; upload them after create                                                                                                                                                                                                                              |
| Requests (unified)    | `getRequestById` (`lib/api.ts:428-438`)                                                                                                                                                                                                     | Backend resolves work first, then material, and applies the same access checks (`backend/src/routes/requests.ts:21-63`). Good basis for one detail route                                                                                                                                    |
| Quotes                | `submitQuote`, `getQuotesForRequest`, `updateQuote`, `updateQuoteStatus`, `reviseQuote`, `deleteQuote`, `submitQuoteThroughChat` (`lib/api.ts:756-784`)                                                                                     | No list-all-quotes endpoint. Customer sees all quotes for a request; provider sees only its own (`backend/src/routes/quotes.ts:312-327`)                                                                                                                                                    |
| Contracts             | `getUserContracts`, `getContractById`, `createContract`, `updateContract`, `signContract`, `addContractComment`, `updateContractStatus` (`lib/api.ts:533-579`)                                                                              | See dead methods below                                                                                                                                                                                                                                                                      |
| Contract dead surface | `linkContract`, `unlinkContract`, `updateContractLinkVisibility`, `getLinkedContracts` (`lib/api.ts:581-657`), `getContractStatus` (`lib/api.ts:658-686`)                                                                                   | No backend routes for link/unlink/linked, and only `PUT /contracts/:id/status` exists (`backend/src/routes/contracts-management.ts:293-294`). Do not design “linked contracts” or a status GET around these                                                                                 |
| Chat                  | `getUserChats`, `createChat`, `getChatById`, `findChatBetweenUsers`, `getChatMessages`, `sendChatMessage`, `uploadChatFile` (`lib/api.ts:508-530`, `322-337`)                                                                               | `createChat` is typed `Promise<Chat>`, but when a chat already exists the backend returns `{ message, chat }` (`backend/src/routes/chat.ts:94-99`). `ChatData` has no `materialRequestId`, and the backend ignores it. `findChatBetweenUsers` returns any 2-person chat, not request-scoped |
| Users                 | `getExperts`, `getSuppliers`, `getUserProfile`, `updateUserProfile`, `getUserById`, `sendInterest` (`lib/api.ts:460-499`)                                                                                                                   | No pagination/search/ratings. `sendInterest` creates the chat and posts the first message (`backend/src/routes/user-interactions.ts:132-200`)                                                                                                                                               |
| Attachments           | `uploadFile`, `uploadEntityAttachments`, `signAttachmentUrls` (`lib/api.ts:315-358`)                                                                                                                                                        | `uploadFile` is 10 MB (`backend/src/server.ts:145-148`); entity files are 25 MB, max 10 for requests, 15 for contracts (`backend/src/routes/shared/middleware.ts:4-9`, `entity-config.ts:10-14`)                                                                                            |
| Agent                 | `getAgentApproval`, `claimAgentApproval`, `completeAgentApproval`, `releaseAgentApproval` (`lib/api.ts:360-408`) plus `agentApiClient` session/run/artifact methods (`lib/agents.api.ts:174-218`)                                           | Approval state has only `claimed` / `completed`; 404 means “not yet claimed”. Claim TTL is 2 minutes (`backend/src/routes/agent-approvals.ts:8-16`)                                                                                                                                         |

### 2.2 Reactive stores

| Store               | Location                                                    | What it owns / why it matters                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| ------------------- | ----------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `authState`         | `lib/states/auth.svelte.ts:25-31`                           | `isAuthenticated`, `user`, `token`, `error`, `isLoading`. Restores from `localStorage` on module import (`:291-293`), validates via `/auth/me` (`:141-142`), stores JWT under `authToken` (`:84`). `updateAuthData` resets all agent state (`:71-72`); `setAuthUser` is the profile-update path that does not reset agent state (`:104-106`)                                                                                                                                                          |
| Agent session state | `lib/states/agent.svelte.ts:9,19,81,105`                    | `agentSessionState` (FastHistory), `sessionEventsState` keyed by session, `artifactsState`, `agentLoaders`. Streaming partial merge logic is at `:21-72`; reset clears all agent state and closes the inline agent (`:117-136`)                                                                                                                                                                                                                                                                       |
| Inline agent state  | `lib/states/inlineAgent.svelte.ts:7-12`                     | Shared `sessionId` and `isModalOpen` between home embed and FAB. A redesign can keep one conversation across navigation only if this store remains the single source                                                                                                                                                                                                                                                                                                                                  |
| Theme state         | `lib/theme/theme.svelte.ts:13-19`, `52-103`                 | Light, dark, or system; key `gefifi:theme`; writes `data-theme-preference` and `data-moduix-color-scheme`. Matches `app.html:58-86` pre-paint script; keep both in sync                                                                                                                                                                                                                                                                                                                               |
| Agent chat service  | `lib/services/agentChat.ts:20-184`                          | Creates sessions, sends messages over SSE, reconciles after every turn, loads artifacts. Every call uses `CUSTOMER_AGENT_NAME`, whose value is `build_assist_agent` (`lib/config.ts:13`). That is the single ADK app; its `RoleRouterAgent` routes to the customer/expert/supplier sub-agent from the JWT `userType` (`agents/build_assist_agent/agent.py:296-331`). The name is misleading; `EXPERT_AGENT_NAME` and `SUPPLIER_AGENT_NAME` are unused and should be removed or documented as reserved |
| Realtime chat       | `lib/services/realtimeChat.ts:63-111`, `199-269`, `274-404` | Firestore listeners for messages, chat list, presence, typing. `secureMessageUrls` resolves private GCS URLs through `signAttachmentUrls` with a 45-minute in-memory cache (`lib/services/secureUrls.ts:4-64`)                                                                                                                                                                                                                                                                                        |

### 2.3 Firebase dependencies

- `lib/firebase.ts:14-38` initializes Firebase Auth, Functions (`asia-south1`), and Firestore. In DEV it force-connects to emulators on `localhost:9099` (Auth), `5001` (Functions), `8080` (Firestore) (`:44-57`). Local redesign QA without those emulators will not exercise realtime chat correctly.
- Login exchanges the app JWT for a Firebase custom token via `/auth/firebase-token`, then calls `signInWithCustomToken` (`lib/states/auth.svelte.ts:165-186`). If this fails, API chat still works but Firestore live updates/presence/typing do not.
- Firestore is read directly for chats/messages and written directly for presence/typing. `firestore.rules:19-29` allows any participant to write chat/message documents, and `:31-45` allows request/contract reads/writes for signed-in users. The Express API is stricter than the rules, so the redesign must not introduce direct business writes from the UI.
- Chat list enrichment requires the other participant’s profile (`getUserById`). There is no bulk user endpoint; a chat list with many chats can become N+1.

### 2.4 SvelteKit load/server files

There are **no** `+page.ts`, `+page.server.ts`, `+server.ts`, `hooks.server.ts`, or `+layout.server.ts` files. The only data-configuration files are:

- `src/frontend/src/routes/+layout.ts:7,12` — `ssr = false`, `prerender = false`.
- `src/frontend/src/routes/(app)/+layout.ts:7,12` — the same.

Consequences for the redesign:

1. Every screen is an SPA view. There is no server-loaded data, cookie auth, server redirect, or form action to preserve.
2. Public pages (`/`, `/privacy`, `/terms`) are blank until JS runs; SEO and first paint are weak.
3. Auth and role gating are client-only. The backend still protects data, but the shell can render before auth resolves.
4. Deep links need auth restoration plus one or more API calls before they can show content; every screen needs explicit loading, empty, error, and 401 states.
5. Because route data does not exist, the redesign can change screen structure freely without coordinating load contracts. The cost is that every screen must own its fetch/refresh logic.

### 2.5 Auth guard in the root layout — current risk

I did not open the root layout by rule. Structurally, the guard is client-only: `hooks.client.ts:42-120` documents that client route protection belongs in a layout, and there is no server hook. The root layout is the only place that can gate all route groups.

Risks to resolve before adding routes:

- **Brittle route matching.** If the guard uses `page.route.id` string checks (the pattern shown in `hooks.client.ts:93-114`), moving `/my-requests` to `/requests`, adding `/opportunities`, or adding `/requests/[id]` can silently bypass protection. A route-group check (`(app)`) is safer than a path allowlist.
- **Flash of protected shell.** `authState.isLoading` starts `true` (`auth.svelte.ts:30`) and restoration is async. If children render while loading, users see the app shell before redirect.
- **Role authorization is separate.** The guard can know `authState.user.userType`, but the current API does not enforce page-level roles. New customer-only/provider-only screens need an explicit role gate, not just “logged in”.
- **Redirect target is lost.** A direct link to a contract or chat that redirects to login will probably land on `/home` after login. Preserve the intended path and route providers to `/opportunities`.
- **401s do not re-trigger the guard.** Token expiry is only checked on restore; there is no global 401 handler in `api.ts`. A stale session can keep rendering until the next reload.
- **Public route allowlist.** `/`, `/privacy`, `/terms`, `/auth/*`, and possibly `/design-preview` must be handled deliberately. `/auth/complete-profile` sits outside `(app)` and needs its own authenticated check.
- **JWT in `localStorage`.** The token is readable by any script (`auth.svelte.ts:84`); the client guard is not a security boundary.

---

## 3. ModUIX inventory

### 3.1 Installed package and imports

- Declared: `"@moduix/svelte-tailwind": "^3.4.2"` (`package.json`).
- Resolved in `node_modules`: **3.4.3** (`node_modules/@moduix/svelte-tailwind/package.json`).
- Peer runtime installed: `@ark-ui/svelte` **5.25.2**; icons are `phosphor-svelte` **3.1.1**; Firebase **12.0.0**.
- Styling is already wired in `src/frontend/src/app.css:1-5`:
  - `@import '@moduix/svelte-tailwind/style.css';`
  - `@import '@moduix/svelte-tailwind/presets/dense.css';`
  - `@import 'tailwindcss';`
  - `@source '../../../node_modules/@moduix/svelte-tailwind/dist/components';`
- Import shape is **`@moduix/svelte-tailwind/<component>`**, not the `@moduix/svelte/...` shape used in the generic docs. There is no root barrel export; each component is a package subpath.

Confirmed subpaths in the installed package exports (all usable):

`accordion, alert, angle-slider, aspect-ratio, avatar, badge, bleed, breadcrumbs, button, card, carousel, chart, checkbox, clipboard, close-button, collapsible, color-picker, combobox, command-palette, container, date-input, date-picker, dialog, drawer, editable, empty, field, fieldset, file-upload, floating-panel, heading, highlight, hover-card, image, image-cropper, input, input-group, json-tree-view, kbd, lightbox, list, listbox, marquee, menu, native-select, navigation-menu, number-input, pagination, password-input, pin-input, popover, progress-circular, progress-linear, qr-code, radio-group, rating-group, scroll-area, segment-group, select, separator, sidebar, signature-pad, simple-grid, skeleton, slider, spinner, split-button, splitter, stack, steps, swap, switch, table, tabs, tag, tags-input, text, textarea, timer, toast, toc, toggle, toggle-group, tooltip, tour, tree-view, typeset, collection, locale`.

Relevant part names (from the installed type entrypoints):

- **Sidebar:** `Sidebar`, `SidebarPanel`, `SidebarHeader`, `SidebarContent`, `SidebarFooter`, `SidebarGroup`, `SidebarGroupLabel`, `SidebarNavigationList`, `SidebarNavigationItem`, `SidebarNavigationButton`, `SidebarNavigationSubList`, `SidebarNavigationSubItem`, `SidebarNavigationBadge`, `SidebarLabel`, `SidebarInset`, `SidebarTrigger`, `SidebarTooltip`, `SidebarResizeTrigger`, `SidebarCollapsedContent`, `SidebarExpandedContent`, `useSidebar`.
- **Table:** `Table`, `TableHeader`, `TableBody`, `TableRow`, `TableColumnHeader`, `TableCell`, `TableCaption`, `TableFooter`, `TableEmpty`, `TableScrollArea`.
- **Tabs:** `Tabs`, `TabsList`, `TabsTrigger`, `TabsContent`, `TabsIndicator`.
- **Drawer:** `Drawer`, `DrawerBackdrop`, `DrawerPositioner`, `DrawerContent`, `DrawerHeader`, `DrawerBody`, `DrawerFooter`, `DrawerTitle`, `DrawerDescription`, `DrawerCloseIcon`, `DrawerCloseTrigger`, `DrawerGrabber`, `DrawerGrabberIndicator`, `DrawerSwipeArea`, `DrawerIndent`, `DrawerIndentBackground`.
- **Dialog:** `Dialog`, `DialogBackdrop`, `DialogPositioner`, `DialogContent`, `DialogHeader`, `DialogBody`, `DialogFooter`, `DialogTitle`, `DialogDescription`, `DialogCloseIcon`, `DialogCloseTrigger`.
- **PinInput:** `PinInput`, `PinInputLabel`, `PinInputControl`, `PinInputInputs`, `PinInputInput`, `PinInputSeparator`.
- **FileUpload:** `FileUpload`, `FileUploadLabel`, `FileUploadDropzone`, `FileUploadTrigger`, `FileUploadItemGroup`, `FileUploadItem`, `FileUploadItemName`, `FileUploadItemSizeText`, `FileUploadItemPreview`, `FileUploadItemPreviewImage`, `FileUploadItemDeleteTrigger`, `FileUploadClearTrigger`, `FileUploadItems`.
- **SignaturePad:** `SignaturePad`, `SignaturePadLabel`, `SignaturePadCanvas`, `SignaturePadControl`, `SignaturePadGuide`, `SignaturePadClearTrigger`, `SignaturePadHiddenInput`, `SignaturePadContext`.

### 3.2 Recommended component map

| Screen/area         | ModUIX primitives                                                                                                              | Composition notes                                                                                                                                                                                                                                                                           |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Navigation shell    | `sidebar`, `tooltip`, `breadcrumbs`, `avatar`, `menu`, `drawer`, `button`, `badge`, `separator`, `scroll-area`                 | Desktop: `Sidebar` + `SidebarPanel` + `SidebarInset`. Collapse with `SidebarTrigger`; wrap icon-only items in `SidebarTooltip`. Mobile: custom bottom tab bar (no ModUIX bottom-nav component) plus `Drawer swipeDirection="up"` for “More”. Use `Breadcrumbs` in the top bar, not per-card |
| Global actions      | `command-palette`, `split-button`, `menu`, `toast`, `dialog`                                                                   | `CommandPalette` for route jumps and “New request”; `SplitButton` for Work/Material creation; `ToastToaster` for mutation results; `Dialog` for destructive confirmations                                                                                                                   |
| Auth                | `card`, `segment-group`, `field`, `input`, `pin-input`, `button`, `alert`, `spinner`, `timer`                                  | One login card with Phone/Google modes; `PinInput` for OTP; `Timer` for resend; `Alert` for cooldown/`needsRegister`. Avoid a separate register screen                                                                                                                                      |
| Customer home       | `tabs`, `table`, `badge`, `button`, `menu`, `empty`, `skeleton`, `separator`                                                   | KPI strip is composed, not a chart. “Needs you” as dense rows, not cards. Request table with tabs Active/Quoted/Contracted/Closed                                                                                                                                                           |
| Requests list       | `table`, `tabs`, `badge`, `button`, `menu`, `input`, `select`, `date-picker`, `drawer`, `empty`, `skeleton`, `pagination`      | Desktop dense table; mobile stacked rows. Filters in a `Drawer` on small screens, inline `Popover` on desktop. Avoid `Card` per request                                                                                                                                                     |
| Request detail      | `breadcrumbs`, `tabs`, `badge`, `table`, `file-upload`, `image`, `lightbox`, `drawer`, `dialog`, `alert`, `textarea`, `button` | Header actions; tabs Overview/Quotes/Interested/Contract. Images via `lightbox`; attachments via `FileUpload` or a compact list                                                                                                                                                             |
| Quote comparison    | `table`, `badge`, `drawer`, `dialog`, `field`, `number-input`, `textarea`, `file-upload`, `alert`                              | Dense quote table; select 2–3 rows for compare `Drawer`; Accept `Dialog` with explicit “other quotes will be rejected” warning                                                                                                                                                              |
| Contracts           | `tabs`, `table`, `badge`, `steps`, `dialog`, `drawer`, `file-upload`, `textarea`, `alert`, `separator`                         | List tabs Action needed/Active/Drafts/Completed. Detail tabs Agreement/Discussion/Signatures/Files. Use `Steps` only for the two-party signature progress, not the whole lifecycle                                                                                                          |
| Contract signing    | `dialog`, `field`, `input`, `signature-pad`, `alert`, `button`                                                                 | **Only use `SignaturePad` if the API is extended to persist it.** Current `signContract` sends no body (`lib/api.ts:545-547`) and the backend stores flags/timestamps, not signature images (`backend/src/routes/contracts-signing.ts:77-95`)                                               |
| Chat                | `scroll-area`, `avatar`, `input`, `textarea`, `button`, `file-upload`, `menu`, `drawer`, `tooltip`, `spinner`, `empty`, `tabs` | No chat/bubble component exists; compose message rows. Two-pane desktop, list/thread mobile. Context panel as an end `Drawer`, not a navigation jump                                                                                                                                        |
| Agent               | `scroll-area`, `collapsible`, `textarea`, `file-upload`, `button`, `badge`, `alert`, `dialog`, `spinner`, `empty`              | Session sidebar is custom. Approval cards are custom. Use `Drawer swipeDirection="end"` for the global inline agent; full page for history                                                                                                                                                  |
| Profile             | `tabs`, `field`, `input`, `textarea`, `avatar`, `file-upload`, `select`, `switch`, `button`, `alert`                           | Tabs Profile/Professional/Preferences. Role is read-only; no password/email-verification UI because no API                                                                                                                                                                                  |
| Help                | `accordion` or `collapsible`, `input`, `badge`, `button`, `empty`                                                              | Four language bundles already exist; link targets must be fixed                                                                                                                                                                                                                             |
| Empty/loading/error | `empty`, `skeleton`, `spinner`, `alert`                                                                                        | Every client-fetched screen needs these. `Empty` has title/description/icon/actions parts                                                                                                                                                                                                   |

### 3.3 Missing components/blocks that require composition

- **Bottom navigation** — no ModUIX component. Compose with `Button`/links, Phosphor icons, and safe-area padding.
- **App header/page header action bar** — compose `Breadcrumbs` + `Heading` + `Button`/`SplitButton` + `Menu`.
- **KPI/stat tile** — no Stat component. Compose a plain bordered row; do not turn every metric into a card (DESIGN.md:122).
- **Data-table behavior** — `Table` is presentational only. Sorting/filtering/pagination/row selection are not included. The documented “Data Table” block uses `@tanstack/svelte-table` and Lucide icons (`src/frontend/docs/moduix-llms-svelte.txt:64736+`), neither of which is installed. Either build table state locally or add TanStack as a decision. If the block is copied, replace Lucide with `phosphor-svelte`; DESIGN.md:16 forbids mixing icon packs.
- **Optional-peer components** — `chart` and `image` subpaths exist, but their optional peers (`@tanstack/charts`, `unpic`) are not installed. Do not use them until the dependency is approved; DESIGN also rules out decorative charts.
- **Chat UI** — no message bubble, composer, attachment tray, or typing indicator primitives. Compose with `Avatar`, `ScrollArea`, `Input`/`Textarea`, `FileUpload`, `Button`, `Spinner`.
- **Quote comparison** — no comparison component. Compose `Table` + selected-row state + `Drawer`.
- **Timeline/activity feed** — no timeline. Compose lists with `Separator` and `Badge`.
- **Phone input with country code** — no phone-input component. Compose `Select` + `Input`.
- **Location/address picker** — no map/geocoder. Location is a free-text string in the API; keep it a text field.
- **Ratings/reviews, notifications, payments, invoices** — no data model or API. Do not add UI for them.
- **Blocks** — “Sidebar Dashboard”, “Empty States”, “Data Table”, and “File Upload Manager” exist as documentation/registry compositions, not installed package exports. They would need to be copied in or rebuilt.

Token note: `app.css:12-108` already maps the DESIGN palette into Tailwind and ModUIX variables. The redesign should consume `canvas/surface/hairline/ink/brand/...` and `data-slot` refinements (`app.css:189-306`) rather than hardcoding hex values. Those `data-slot` selectors are version-sensitive; pinning `@moduix/svelte-tailwind` exactly (not `^3.4.2`) would reduce silent style breakage on upgrade.

---

## 4. Proposed new UX flows

These flows use only the models and endpoints listed above. They do not assume search, notifications, ratings, payments, or server pagination.

### 4.1 Navigation shell

**Desktop**

- 240 px expanded / 64 px collapsed `Sidebar`. Header: official house-G SVG (`logo.svg` light, `logo-dark.svg` dark) + `Gefifi` wordmark. Footer: avatar menu and logout; the mobile drawer adds the Light / Dark / System switcher.
- Top bar: breadcrumbs, page title, primary page action, command-palette trigger. No fake notification bell.
- Content: one canvas, hairline-separated sections. Tables and rows before cards. Max width for reading screens; full width for tables.

**Mobile**

- Fixed bottom bar with four primary routes plus **More**:
  - Customer: Home, Requests, Chats, Contracts, More.
  - Expert: Home, Opportunities, Chats, Contracts, More.
  - Supplier: Home, Opportunities, Chats, Contracts, More.
- `More` opens an up/end `Drawer` with Agent, Find professionals (customer), Help, Profile, theme, logout.
- Agent is also a FAB or top-bar action, opening an end `Drawer`; the full `/agent` route remains the history view.
- Add bottom padding so tables/forms clear the tab bar.

**Role navigation**

| Role     | Primary                               | Secondary                                     |
| -------- | ------------------------------------- | --------------------------------------------- |
| Customer | Home, Requests, Contracts, Chats      | Find professionals, Ask Gefifi, Help, Profile |
| Expert   | Home, Opportunities, Contracts, Chats | Ask Gefifi, Help, Profile                     |
| Supplier | Home, Opportunities, Contracts, Chats | Ask Gefifi, Help, Profile                     |

The current `providerNav` is shared by both provider roles (`navigation.ts:109-128`) and points at the missing `/opportunities`. Split it by role or make `/opportunities` role-aware.

### 4.2 Customer flows

#### Home / overview

- **Route:** `/home`.
- **Header:** “Good morning, {name}” + `New request` split button (Work / Material) + `Ask Gefifi`.
- **KPI strip (all derived, no fake data):** Open requests; Quotes received (`sum(request.quotes.length)`); Active contracts (`signed`/`in_progress`); Waiting on you (quotes in `submitted`/`under_review`, contracts with your signature missing, `revision_requested`).
- **“Needs you” queue:** compact rows for “3 quotes on {request}”, “Contract {id} awaits your signature”, “{provider} requested a revision”. Each row has one primary action and a `View` link.
- **Request table:** tabs Active / Contracted / Completed / Closed. Columns: title, type, status, quotes, updated, expiry. Row menu: View, Edit (only `open`), Chat, Cancel. Mobile: stacked rows, same actions in a `Menu`.
- **Right rail:** recent chats (from `getUserChats`/Firestore), active contracts, an agent prompt card. No fake charts.
- **Data:** `getWorkRequestsByCustomerId(user.id)`, `getMaterialRequestsByCustomerId(user.id)`, `getUserContracts`, `getUserChats`.
- **Drawers:** filter drawer on mobile; agent drawer; quick chat preview.
- **Empty state:** “Post your first request” with Work/Material choices and “or ask Gefifi to draft it”.

#### Create work request

- **Route:** `/requests/new?type=work` (replaces `/customer/create-work-request`).
- **Structure:** full-page 3-step `Steps` wizard; sticky footer with Back / Continue / Publish. No “Save draft” because there is no draft API; a local-only draft can be a separate decision.
- **Step 1 — Scope:** title, category, description, location, expected cost, timeline, materials suggested, expiration date.
- **Step 2 — Evidence:** images via `FileUpload` + `uploadFile`; preview grid; remove before publish. 10 MB per image.
- **Step 3 — Review:** read-only summary; optional “Invite experts after publish” toggle; Publish.
- **Action:** `createWorkRequest`; on success go to `/requests/[id]` and toast. If invites were selected, use `inviteToWorkRequest` after create.
- **Agent shortcut:** “Draft with Gefifi” opens the agent drawer; approval card creates the request through the same API. After approval, deep-link to `/requests/[id]`.

#### Create material request

- **Route:** `/requests/new?type=material`.
- **Step 1 — Scope:** title, description, delivery location, delivery date, expiration date, optional linked work request (customer’s open work requests).
- **Step 2 — Items:** dense editable `Table` of item name / quantity / notes with add-row and remove-row. At least one item is required.
- **Step 3 — Documents + review:** create the request first, then `uploadEntityAttachments('material-requests', id, …)`; show partial-success state with retry because an attachment failure leaves the request created. Max 10 files, 25 MB each.
- **Action:** `createMaterialRequest`; redirect to detail.
- **Agent shortcut:** same approval-card path; agent can draft items and delivery details.

#### Request detail + quotes

- **Route:** `/requests/[id]` (canonical; old detail routes redirect here).
- **Header:** type badge, status badge, title, location, posted/expiry, primary action.
  - Customer, status `open`: `Edit`, `Invite`, `Chat`, `More` (Cancel).
  - Customer, quotes present: `Compare quotes`, `Create contract` after acceptance.
  - Provider with access: `Express interest` or `Submit quote`, `Chat`.
- **Tabs:** Overview / Quotes (n) / Interested (n) / Contract / Activity.
- **Overview:** description, budget, timeline, category, materials suggested, image gallery (`Lightbox`), attachments. Material: items table + delivery details.
- **Quotes tab (customer):** dense `Table` of provider, amount, validity, version, status, submitted. Multi-select 2–3 rows → `Compare` drawer with amount/validity/terms side by side and a sticky `Accept` action. Row actions: View, Accept, Reject, Message.
  - Accept `Dialog`: “Accepting this quote rejects every other quote for this request and marks the request contracted.” Confirm → `updateQuoteStatus('accepted')`; then show a `Create contract` CTA.
  - Do not offer Accept on terminal requests; backend rejects it (`quotes.ts:489-510`). It also rejects acceptance if another provider already has an active contract on the request (`quotes.ts:512-533`); surface that message inline.
- **Quotes tab (provider):** only own quotes (backend filters). Show status/version; `Revise` opens a form (`reviseQuote`) rather than using the raw status endpoint. `Delete` only when not accepted.
- **Interested tab (customer):** interested + invited experts/suppliers. Resolve IDs via `getUserById` or the expert/supplier directory. Row actions: profile drawer, Message (`sendInterest`), Create contract. No ratings; show expertise/experience/company/category/location.
- **Contract tab:** find the contract by filtering `getUserContracts` for this request id; show status, amount, signature progress. Do not call `getContractStatus` (dead GET).
- **Activity:** system messages are in chat, not on the request. Either link to the chat or show a compact “Open conversation” panel; do not invent a request audit log.

#### Contracts + signing/revisions

- **List `/contracts`:** tabs Action needed / Active / Drafts / Completed. Columns: contract (short id), counterparty, request, value, status, signatures (two dots), updated. Row actions: Open, Sign (if eligible), Comment. Mobile stacked rows.
- **Detail `/contracts/[id]`:**
  - Header: status badge, value, counterparty, request link, signature progress (`customerSigned`, `expertSupplierSigned`).
  - Tabs: Agreement / Discussion (n) / Signatures / Files.
  - Agreement: scope, summary, payment terms, advance, dates, warranty, cancellation, terms. Money in Geist Mono/tabular.
  - Discussion: comment timeline with type badges (`general`, `revision_request`, `signature_comment`), attachments, composer. “Request revision” opens a drawer with comment + files → `addContractComment(type:'revision_request')`; status becomes `revision_requested`.
  - Signatures: two-party status + timestamps; sign dialog only if the current user is a party, has not signed, and status is `draft`/`awaiting_signatures`.
  - Files: `attachments` list; upload via entity attachments. Note: the API adds files but does not expose a general delete; don’t promise removal outside the contract edit/revision flow.
- **Create `/contracts/create`:** keep as a deep-linkable page (not a drawer) because it has many fields. Context query: `requestId`, `requestType`, `customerId`, `providerId`. Prefill scope from the request and amount from the accepted quote when available. Action `createContract` → detail. The backend returns 409 if an active contract already exists for the request (`contracts.ts:339-357`); link the existing contract instead of showing a generic error.
- **Edit `/contracts/[id]/edit`:** customer-only, only when `revision_requested`. Explain “Editing resets the contract to draft and requires both signatures again.” Backend does exactly that (`contracts-management.ts:220-226`, `267-269`). Replace `/contracts/edit` with this nested route and redirect.
- **Signing fidelity decision:** current backend stores only flags/timestamps plus an optional signature comment/files (`contracts-signing.ts:43-55`). If the redesign shows a `SignaturePad`, either extend `signContract` and the backend to accept/store the image, or present the pad as a visual acknowledgement with explicit copy that the typed confirmation is the record. Do not imply a cryptographic e-signature.

#### Chat

- **Route:** `/chat` and `/chat/[chatId]`.
- **Desktop:** two-pane. Left: search, filters All / Requests / Contracts, list with avatar, name, last message, time, context chip. Right: thread.
- **Mobile:** list → thread; back returns to list.
- **Data:** `getUserChats`/Firestore `subscribeToUserChats`; `getChatMessages` for initial/paginated; `subscribeToMessages` for live; `sendChatMessage`; presence/typing. Fall back to API messages if Firebase sign-in fails, and show a quiet “live updates unavailable” note.
- **Context drawer:** end `Drawer` with the linked work/material request and contract summary, plus “Open request” / “Open contract”. This avoids losing the thread.
- **Composer:** text, image/file (`uploadChatFile`), voice (existing `/api/chat/:chatId/upload-voice` endpoint has no typed client method), and for providers “Send quote” (`submitQuoteThroughChat`) when the request is still quotable.
- **No unread badges:** the model has no `readAt`/unread count. Use a local “last seen” only if the product accepts multi-device inconsistency.

#### Find professionals

- **Route:** `/find-professionals`.
- **Structure:** search + filters (role, location, expertise/category, experience). Toggle cards/table. No ratings or “verified” badge because the model has neither.
- **Row/card:** name/company, role, expertise/category, experience, location; actions Message, Invite to request, View profile.
- **Profile drawer:** full profile fields; “Message” uses `sendInterest` with `CUSTOMER_INTEREST_IN_PROVIDER`; “Invite” opens a request picker and calls the invite endpoint.
- **Data:** `getExperts` / `getSuppliers`; no pagination, so client-side filtering only.

#### Agent

- **Full page `/agent`:** left session list (newest first), right thread. Header: “Ask Gefifi”, role context. Composer with text, files, dictation. Approval cards inline.
- **Session `/agent/[sessionId]`:** load events/artifacts; stream new turns; reconcile after each turn (`agentChat.ts:99-117`).
- **Global drawer:** same thread in an end drawer, preserving `inlineAgentState.sessionId` across screens. Include a context chip (“Request: …”, “Contract: …”) but do not silently mutate anything.
- **Approval cards:** keep claim → complete/release semantics; the card is the human confirmation. On complete, navigate to the returned `href`; make sure those hrefs point at the new canonical routes.
- **Role routing:** `agentChat.ts` uses `build_assist_agent` for every role. That is correct for the current ADK app: `RoleRouterAgent` selects `customer_agent`, `expert_agent`, or `supplier_agent` from the JWT `userType` (`agents/build_assist_agent/agent.py:296-331`). Verify the expert/supplier live turns end-to-end; rename `CUSTOMER_AGENT_NAME` to `BUILD_ASSIST_AGENT_NAME` and remove the unused expert/supplier constants so the intent is clear.

### 4.3 Expert flows

- **Home `/home`:** provider variant. KPI: open work opportunities, active quotes (derived per involved request), contracts awaiting my signature, active contracts. “New since last visit” can be local-only.
- **Opportunities `/opportunities?type=work`:** dense feed of open work requests. Columns: title, category, location, budget, timeline, quotes, posted/expiry. Filters: category, location, budget range, timeline. Row actions: View, Express interest, Submit quote (only if already interested/invited), Chat.
- **Opportunity detail:** use the canonical `/requests/[id]` with provider actions. Header shows `Express interest` if not interested and request is `open`/`in_discussion`/`awaiting_quotes`. Express interest dialog includes a message; `sendInterest` creates/updates the chat and adds the expert to `interestedExperts`.
- **Quote submission:** end `Drawer size="lg"` (or page on mobile) with title, description, amount, currency (INR default), validity days, additional terms, files (max 10). Gate on interest; show “Express interest first” if not. `submitQuote` moves the request to `awaiting_quotes`.
- **Quote management:** within the request detail, show own quote versions; `Revise` creates a new version. No global quote inbox until an API exists.
- **Contracts:** same list/detail, but no Edit. Provider can comment, request revision, sign when eligible. Contracts are party-scoped.
- **Chat:** same thread; quick “Send quote” action. Context drawer links to the work request.
- **Agent:** `/agent` with expert agent once wired.

### 4.4 Supplier flows

- **Home `/home`:** provider variant focused on material requests and supply contracts.
- **Opportunities `/opportunities?type=material`:** dense feed. Columns: title, items summary, delivery location, delivery date, quotes, posted/expiry. No category/budget filter because `MaterialRequest` has neither. Row actions: View, Express interest, Submit quote, Chat.
- **Opportunity detail:** canonical `/requests/[id]` with supplier actions. Show items table, delivery details, attachments, quote count.
- **Quote submission:** same drawer; `submitQuote` with `requestType: 'material'`; moves request to `quoting`.
- **Contracts:** same party-scoped flow; no Edit. Material contract type is derived by the backend from `materialRequestId`.
- **Chat:** same; quote action available only while `open`/`quoting`.
- **Agent:** `/agent` with supplier agent once wired.
- **Guardrail:** do not show work-request opportunities to suppliers. The list API currently returns them, but detail returns 403 (`work-requests.ts:229-239`).

### 4.5 Auth flows

**Login `/auth/login`**

- One card, brand panel on desktop. Tabs or `SegmentGroup`: **Phone** / **Google**.
- A role selector (“I’m a Customer / Expert / Supplier”) is visible **before** OTP verification and Google sign-in, and is passed as `userTypeForNewUser`. Existing users ignore it.
- Phone: country-code `Select` + E.164 `Input`; `Send code` → `sendOtp`; show cooldown from `ApiError.data.cooldownRemaining`. OTP: 6-box `PinInput`; resend `Timer`. Verify → `verifyOtp`.
- **Critical:** collect the role before verifying. `verifyOtp` consumes the OTP (`backend/src/services/otp.ts:137-138`); if the account does not exist and no role was supplied, the backend returns 404 `needsRegister` (`auth.ts:79-86`) and the user must request a new code. Do not design a “verify, then choose role” flow.
- On success: if `isNewUser`, go to `/auth/complete-profile`; otherwise go to the preserved `redirectTo` or the role landing (customer `/home`, provider `/opportunities`).
- Google: render the Google button against the GSI script loaded in `app.html:50`; send `googleTokenId` plus the selected role to `googleLogin`. New Google users require `userTypeForNewUser` (`auth.ts:218-226`).
- Error handling: `verifyOtp`/`googleLogin` in the state module call `updateAuthData(null,null,error)` on failure (`auth.svelte.ts:254-263`, `277-285`), which clears the session. The login screen should treat this as a form-level error, not a global logout state.

**Complete profile `/auth/complete-profile`**

- Role-aware form: common fields (full name, phone, location, avatar) plus expert (expertise, experience) or supplier (company name, category, experience). Customer has no extra required fields.
- Save via `updateUserProfile`; use `setAuthUser` after success so agent state is not reset (`auth.svelte.ts:104-106`).
- There is no persisted onboarding flag. Decide whether to infer completeness from fields or add a real flag; do not hard-block on a heuristic forever.
- Show “Skip for now” only if the product accepts incomplete profiles; the backend does not require them.

**Retire `/auth/register`**

- There is no register endpoint. Replace it with “New here? Continue with phone or Google” and the role selector on the login screen.

### 4.6 Recommended route changes (do not implement in this audit)

| Change                 | Route                                                                                                                           | Rationale                                                                                             |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| **Add**                | `/opportunities`                                                                                                                | Required by existing provider navigation (`navigation.ts:116`); role-aware tabs for work/material     |
| **Add**                | `/requests/new?type=work` or `?type=material`                                                                                   | Replaces three customer creation routes with one wizard                                               |
| **Add**                | `/requests`                                                                                                                     | Canonical customer request list; `/my-requests` redirects                                             |
| **Add**                | `/requests/[id]`                                                                                                                | Canonical unified detail; replaces the three detail paths                                             |
| **Add**                | `/contracts/[id]/edit`                                                                                                          | Canonical nested edit; `/contracts/edit` redirects                                                    |
| **Keep**               | `/contracts/create`                                                                                                             | Deep-linkable; context via query params                                                               |
| **Keep**               | `/agent`, `/agent/[sessionId]`, `/chat`, `/chat/[chatId]`                                                                       | No structural change needed                                                                           |
| **Retire**             | `/auth/register`                                                                                                                | No backend route                                                                                      |
| **Retire or dev-gate** | `/design-preview`                                                                                                               | Internal only                                                                                         |
| **Redirect**           | `/my-requests`, `/my-requests/[id]`, `/my-requests/[id]/quote`                                                                  | To `/requests`, `/requests/[id]`, quote drawer                                                        |
| **Redirect**           | `/work-requests/[id]`, `/material-requests/[id]`                                                                                | To `/requests/[id]`; keeps old chat deep links alive                                                  |
| **Redirect**           | `/customer/create-request`, `/customer/create-work-request`, `/customer/create-material-request`, `/customer/edit-request/[id]` | To `/requests/new` / edit drawer                                                                      |
| **Redirect**           | `/work-requests`, `/material-requests`                                                                                          | To `/opportunities?type=work` or `?type=material`; fixes 16 help links without keeping separate lists |
| **Do not add**         | Notifications, settings, quotes inbox, invoices, ratings                                                                        | No API/model support                                                                                  |

---

## 5. Risks and decisions needed

### 5.1 Brand assets

| Risk                              | Evidence                                                                                                                                            | Decision                                                                                                                      |
| --------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| Logo assets (resolved)            | `src/frontend/static/logo.svg` and `logo-dark.svg` are now present (house-G, 512×512); `logo.svg` uses `#0B8564`, `logo-dark.svg` uses `#14C392`    | The shell switches the `src` from `themeState.resolved`; no PNG fallback remains. Keep both files in sync with the brand mark |
| PNG wordmarks are not theme-aware | The PNGs have fixed colors and cannot switch to `#14C392` in dark mode                                                                              | Use two SVG sources or a single `currentColor` inline mark; switch by resolved `data-moduix-color-scheme`                     |
| PWA manifest refreshed (resolved) | `manifest.json` now starts at `/home`, uses the canonical `/requests/new` and `/chat` shortcuts, and no longer references the legacy UI screenshots | Add new screenshots only after the desktop/mobile visual QA pass                                                              |

### 5.2 Route and permission gaps

| Risk                                                   | Evidence                                                                                                                                                                                                                                            | Decision                                                                                                                                                                                  |
| ------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Dead `/opportunities` link for both providers          | `navigation.ts:109-128`                                                                                                                                                                                                                             | Add the route before shipping the shell, or temporarily hide the item                                                                                                                     |
| Supplier can list work requests but cannot open them   | List filter accepts any non-customer (`work-requests.ts:75-83`); detail only allows customer/expert (`:229-239`)                                                                                                                                    | Filter opportunities by role in the UI. A backend role filter would be cleaner                                                                                                            |
| Expert can list material requests but cannot open them | `material-requests.ts:79-87`; detail only allows customer/supplier (`:245-255`)                                                                                                                                                                     | Same: split the provider feed by role                                                                                                                                                     |
| Opportunities disappear after the first quote          | Providers only see `status === 'open'` (`work-requests.ts:76-83`, `material-requests.ts:79-87`); the first quote flips the request to `awaiting_quotes`/`quoting` (`quotes.ts:207-214`), although more quotes are still allowed (`quotes.ts:85-98`) | **Backend decision:** include `awaiting_quotes`/`quoting` in the provider list filter, or accept single-supplier demos. Without a change, a multi-provider marketplace feed is misleading |
| Supplier contract on a work request is dead code       | `contracts.ts:284-292` reads `interestedSuppliers`/`invitedSuppliers` from a `WorkRequest`, which has neither field                                                                                                                                 | Only offer work contracts to experts; material contracts to suppliers                                                                                                                     |
| `inviteToWorkRequest` advertises supplier invitations  | `lib/api.ts:689-699` allows `userType: 'supplier'`; backend rejects it (`user-interactions.ts:231-236`)                                                                                                                                             | Narrow the client type to `'expert'`                                                                                                                                                      |
| `createChat` return shape is inconsistent              | New chat returns `Chat`; existing chat returns `{ message, chat }` (`chat.ts:94-99`) while `lib/api.ts:511-513` types it as `Chat`                                                                                                                  | Use `sendInterest`/`findChatBetweenUsers` for existing threads, or fix the client contract                                                                                                |
| Contract link/status APIs are dead                     | `lib/api.ts:581-686`; no backend routes; only `PUT /contracts/:id/status` exists (`contracts-management.ts:293-294`)                                                                                                                                | Drop “linked contracts” and status GET from the design; or implement backend routes as a separate slice                                                                                   |
| No contract-by-request endpoint                        | `getUserContracts` only                                                                                                                                                                                                                             | Filter client-side for the demo; decide whether to add a query endpoint before scaling                                                                                                    |
| No provider quote inbox                                | Only `getQuotesForRequest` exists                                                                                                                                                                                                                   | Keep quote management inside request detail; do not add a `/quotes` route until an API exists                                                                                             |
| `/auth/register` cannot work                           | No backend route; `lib/api.ts` has no register method                                                                                                                                                                                               | Retire or make it a role-choice screen only                                                                                                                                               |
| No 404/error screen                                    | No `+error` route                                                                                                                                                                                                                                   | Add a shell-consistent error screen; otherwise dead links look broken                                                                                                                     |

### 5.3 Flows the current API cannot support as-is

| Flow                                    | Limitation                                                                                                                                                                                                                                                            | Decision                                                                                                                                                           |
| --------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Signature capture                       | `signContract` sends no body (`lib/api.ts:545-547`); backend accepts `signatureComment`/`signatureFiles` (`contracts-signing.ts:43-55`) but stores only flags/timestamps; no signature image field in `Contract`                                                      | Choose: confirmation-only signing, or extend client + backend to persist a signature image/comment. `SignaturePad` is installed but currently decorative           |
| Contract revision authoring by provider | Backend only lets the customer edit, and only in `revision_requested` (`contracts-management.ts:212-226`); provider can request a revision (`:70-78`)                                                                                                                 | Design provider as “Request changes”, customer as “Edit contract”. Do not show Edit to providers                                                                   |
| Contract status changes                 | `updateContractStatus` accepts `signed`/`completed`/etc. from either party without transition checks (`contracts-management.ts:306-340`); `revision_requested` is not in its valid list                                                                               | Do not expose a raw status dropdown. Expose only lifecycle actions the product intends (start, complete, cancel/dispute) with confirmation; or tighten the backend |
| Legal e-signature                       | Only boolean flags/timestamps and comments exist                                                                                                                                                                                                                      | Product/legal must decide whether this is an acknowledgement or a signature record                                                                                 |
| Multiple quotes from multiple providers | Discovery filter hides the request after the first quote (above)                                                                                                                                                                                                      | Fix backend discovery or limit the demo                                                                                                                            |
| Provider-wide quote tracking            | No global quote endpoint                                                                                                                                                                                                                                              | Derive per request or add an endpoint                                                                                                                              |
| Expert/supplier agent                   | `agentChat.ts` uses the single `build_assist_agent` app (`:3,28,120,129,153,168`); the backend `RoleRouterAgent` selects the role sub-agent from the JWT (`agents/build_assist_agent/agent.py:296-331`). `config.ts:13-15` still defines unused expert/supplier names | Verify expert/supplier live turns end-to-end; `DEMO-SCRIPT.md:79` says expert-agent live turn is not demoed. Rename the constant and remove the dead ones          |
| Agent session management                | Client exposes list/get/create/run/artifacts only; no delete, rename, or abort (`lib/agents.api.ts:174-218`)                                                                                                                                                          | Do not show delete/rename/stop controls until the API exists                                                                                                       |
| New-user onboarding                     | `isNewUser` is returned but not stored; no profile-complete flag                                                                                                                                                                                                      | Add a persisted flag or use a deliberate completeness heuristic; do not rely on refresh state                                                                      |
| Role choice during OTP                  | OTP is consumed before the account check (`otp.ts:137-138`); missing role returns `needsRegister` (`auth.ts:79-86`)                                                                                                                                                   | Always collect role before sending/verifying OTP                                                                                                                   |
| Ratings / “verified” professionals      | No rating/review or verification fields in `UserProfile`; HelpContent mentions ratings (`:32`)                                                                                                                                                                        | Remove the promise or add data model later                                                                                                                         |
| Unread chat counts                      | No `readAt`/unread field                                                                                                                                                                                                                                              | No unread badges unless local-only and explicitly approximate                                                                                                      |
| Notifications                           | No notification route/model/API; chat system messages are the only channel                                                                                                                                                                                            | Do not build a bell/notification centre                                                                                                                            |
| Payments/invoices                       | Contract has amounts and terms but no payment/invoice records or statuses                                                                                                                                                                                             | Show commercial terms only; no “paid” state                                                                                                                        |
| Search/pagination                       | List endpoints return all records; no search API                                                                                                                                                                                                                      | Client-side filter/paginate loaded data; do not promise global search                                                                                              |

### 5.4 Must decide before rebuilding routes

1. **Canonical route model:** `/requests` + `/requests/[id]` vs keeping `/my-requests` and the two type-specific detail routes. I recommend the unified model with redirects from all old URLs.
2. **Provider opportunity model:** one `/opportunities` route with role-aware tabs vs separate `/opportunities/work` and `/opportunities/material`. One route with a type query is simpler and matches the existing nav item.
3. **Backend discovery fix:** change the provider list filters to include `awaiting_quotes`/`quoting` so more than one provider can see and quote. This is the difference between a marketplace and a single-supplier demo.
4. **Signature fidelity:** confirmation-only vs persisted signature image/comment. Do not build the pad until this is answered.
5. **Contract linking:** drop it from the UI or implement the missing backend routes. There is no partial option that is honest to users.
6. **Agent roles:** confirm the existing `build_assist_agent` role router works for expert and supplier sessions; rename `CUSTOMER_AGENT_NAME` and remove the unused expert/supplier constants. No separate agent apps are needed.
7. **Auth role timing and landing:** role selector before OTP/Google; provider landing `/opportunities`; preserve `redirectTo`.
8. **Logo assets:** resolved — `logo.svg` (Deep Emerald) and `logo-dark.svg` (Bright Mint) are present; the shell switches by resolved theme.
9. **Table behavior dependency:** local table state vs adding `@tanstack/svelte-table`. The ModUIX Data Table block assumes TanStack and Lucide; neither is installed.
10. **Legacy link policy:** redirect `/work-requests`, `/material-requests`, `/my-requests`, and the old detail paths, or edit HelpContent and accept broken bookmarks. Redirects are safer for chat deep links.
11. **Firebase local QA:** DEV always connects Firebase emulators (`firebase.ts:44-57`). Decide whether redesign QA runs the full local stack or production-like build; mixed local frontend/production API will break realtime auth.
12. **Status vocabulary:** fix the UI to the real statuses; do not invent “pending”, “approved”, or “paid”. The actual sets are:
    - Work request: `open`, `in_discussion`, `awaiting_quotes`, `contracted`, `in_progress`, `completed`, `cancelled`, `closed`, `disputed`, `expired`.
    - Material request: `open`, `quoting`, `ordered`, `contracted`, `completed`, `cancelled`, `expired`.
    - Quote: `draft`, `submitted`, `under_review`, `accepted`, `rejected`, `expired`, `revised`.
    - Contract: `draft`, `revision_requested`, `awaiting_signatures`, `signed`, `in_progress`, `completed`, `disputed`, `cancelled`, `terminated`.

### 5.5 Smaller implementation risks

- **`data-slot` styling is version-coupled.** `app.css:189-306` targets ModUIX slot names. `package.json` allows any 3.x via `^3.4.2`; a minor upgrade could rename slots and silently drop refinements. Pin the exact version or add visual regression coverage.
- **Fonts are self-hosted.** Geist and Geist Mono load from `@fontsource-variable` in the root layout; there is no Google Fonts request. Keep the Fontsource imports and the `--font-sans` / `--font-mono` tokens in sync.
- **Transient `/auth/me` failure logs the user out.** `loadUserFromStorage` clears the token on any failure (`auth.svelte.ts:143-153`), including a flaky network. The new shell should distinguish 401/403 from network failure before deleting the session.
- **Theme duplication.** `app.html:58-86` and `theme.svelte.ts:52-103` both resolve the theme. Keep the storage key and resolved attribute names identical or dark mode will flash/drift.
- **`/help` file limits are stale.** Help says material requests allow 20 files (`HelpContent.ts:106`); backend allows 10 (`entity-config.ts:11`). It also mentions ratings, password reset, and account lock, none of which exist in the API. Update content with the redesign.
- **Partial create failures.** Material request attachments and contract attachments are separate calls after create. The UI must show “request created, files failed” with retry rather than a single success toast.
- **Chat N+1 user lookups.** Chat list enrichment calls `getUserById` per participant; there is no bulk endpoint. Cache profiles per session.
- **Firestore rules are looser than the API.** `firestore.rules:19-45` permits direct client writes to chats/requests/contracts. The redesign must keep using Express for business mutations, even where the rules would allow a shortcut.

---

## 6. Step 3 implementation notes

### 6.1 Shipped in this slice

| Area               | Files                                                                                                                                                               | Notes                                                                                                                                                                                                                                                                                                    |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Tailwind v4 tokens | `src/frontend/src/app.css`                                                                                                                                          | Final v2 spec: Geist/Geist Mono precision scale, 4px spacing, 28/32/40 control heights, 6/8/12 radii, Level 1–5 stacked shadows, `light-dark()` color tokens, ModUIX token remapping, badge/table/input refinements, crisp overlays, mobile toast offset, and marketing-only band/pill/hero-grid classes |
| Pre-paint theme    | `src/frontend/src/app.html`                                                                                                                                         | Geist + Geist Mono loaded via Fontsource in the root layout; Light/Dark/System resolution before `%sveltekit.head%`; `data-theme-preference` and `data-moduix-color-scheme`; `theme-color`/`background-color` metadata; PWA colors updated                                                               |
| Theme state        | `src/lib/theme/theme.svelte.ts`, `ThemeSwitcher.svelte`                                                                                                             | Runes store, `localStorage` key `gefifi:theme`, system listener, storage sync; ModUIX Menu radio group with Sun/Moon/Desktop icons                                                                                                                                                                       |
| Shell              | `src/lib/shell/AppShell.svelte`, `AppSidebar.svelte`, `AppTopbar.svelte`, `MobileTabBar.svelte`, `SidebarToggle.svelte`, `Logo.svelte`, `navigation.ts`, `types.ts` | ModUIX `Sidebar` 240px → 64px, role-aware nav, tooltips in the rail, account menu, breadcrumbs, theme switcher in the topbar and in the mobile More drawer, mobile 4-tab bar + More opening the Sidebar mobile drawer, safe-area padding                                                                 |
| Root layout        | `src/routes/+layout.svelte`                                                                                                                                         | New app.css import, client auth guard with public allowlist, splash, `ModuixProvider`, `ToastToaster`                                                                                                                                                                                                    |
| Preview            | `src/routes/design-preview/+page.svelte`, `PreviewSection.svelte`                                                                                                   | Static spec sheet with real ModUIX components: foundations, actions, forms with single/range `DatePicker`, dense table/tabs, two-pane chat with quote card and composer, dialog with date fields, drawer, menu, tooltip, alerts, progress, skeleton, empty, toasts, shell notes; role switcher           |

### 6.2 Verified

- `bun run check`: 0 errors.
- `bun run build`: succeeds.
- Light and dark at 1440px: sidebar expanded and collapsed; table, badges, inputs, dialog, toast.
- Light and dark at 778px and 390px: topbar, 4-tab bar + More, drawer nav, account footer.
- Role switcher updates the sidebar/mobile nav (Customer ↔ Expert ↔ Supplier).
- Single and range `DatePicker` fields open, align to the field, and render the calendar; the chat tabs filter the conversation list; quote, attachment, and composer states render.
- Theme switcher updates `data-moduix-color-scheme`, `theme-color`, and the UI; Light/Dark/System options are present in the topbar and in the mobile More drawer.
- Toast is lifted above the mobile tab bar.
- Sidebar collapse is exactly 64px; expanded is 240px.
- Final v2 geometry/typography pass: `bun run check` and `bun run build` pass. The in-app browser disconnected during the final visual pass, so refresh `/design-preview` before sign-off.

### 6.3 Intentional deviations / temporary choices

- **Logo:** the official `static/logo.svg` (Deep Emerald) and `static/logo-dark.svg` (Bright Mint) are present. `Logo.svelte` switches the `src` from `themeState.resolved`; no PNG fallback remains.
- **Theme switcher:** the compact menu is in the topbar; the mobile More drawer also has a fitted Light / Dark / System segment group.
- **Mobile More:** uses the ModUIX `Sidebar` built-in mobile drawer (`mobileBreakpoint="1023px"`) instead of a separate `Drawer`; it carries the full nav, theme switcher, and account footer.
- **Preview access:** `/design-preview` is public so it can be reviewed without a session. Gate it to dev or remove it before production.
- **Old routes:** not rebuilt in this slice. The new `app.css` and root layout are global, so legacy pages may look inconsistent until step 4.
- **DESIGN.md:** replaced with the final v2 specification: two-surface discipline, Geist precision scale with a 600 weight ceiling, 4px grid, locked 28/32/40 control heights, 6/8/12 radii, five stacked shadow levels, and marketing-only 100px pills/bands/hero-grid.

### 6.4 Decisions needed before route rebuild

1. Canonical routes: `/requests` + `/requests/[id]` vs keeping `/my-requests` and type-specific details.
2. `/opportunities`: one role-aware route with tabs, or `/opportunities/work` + `/opportunities/material`.
3. Backend discovery: include `awaiting_quotes`/`quoting` in provider list filters so multiple providers can still find a request after the first quote.
4. Signing fidelity: confirmation-only vs persisted signature image/comment; the client currently sends no body.
5. Contract linking: drop it from the UI or implement the missing backend routes.
6. Table behavior: local state vs adding `@tanstack/svelte-table` (the ModUIX Data Table block assumes it).
7. Legacy URLs: redirects for `/my-requests`, `/work-requests`, `/material-requests`, `/customer/*` and old detail paths.
8. Logo assets: resolved (`logo.svg` + `logo-dark.svg`).
9. `/design-preview` gating.
10. Firebase emulators for live chat QA.
