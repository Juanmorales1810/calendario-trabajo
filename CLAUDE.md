# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

**HorasWork** — a Next.js 16 (App Router, React 19) PWA for tracking work hours, overtime, and estimated salary. Spanish-language UI (`lang="es"`, es_AR locale). Package manager is **pnpm** (pnpm-lock.yaml + pnpm-workspace.yaml present; ignore package-lock.json).

## Commands

```bash
pnpm dev          # dev server with Turbopack
pnpm build        # production build with Turbopack
pnpm start        # run production build
pnpm lint         # eslint (flat config: next/core-web-vitals + next/typescript)
```

`pnpm test` runs the time/bank rules check ([scripts/time-utils.test.mjs](scripts/time-utils.test.mjs), `node --test`). There is no other test suite.

## Architecture

### Data layer — Supabase Postgres through `pg`

- [src/lib/db.ts](src/lib/db.ts) — the single `pg` Pool (`DATABASE_URL`), shared by better-auth ([src/lib/auth.ts](src/lib/auth.ts)) and every query. No ORM. `date` columns are returned as `'YYYY-MM-DD'` strings: parse them with `parseFecha()`, never `new Date(fecha)` (UTC shifts the day).
- Schema lives in [supabase/migrations](supabase/migrations). Columns are camelCase and must be double-quoted. Every table needs `enable row level security` (no policies): Supabase exposes `public` through its REST API, and the app connects as owner.
- API routes use `getUser()` / `badRequest()` from [src/lib/session.ts](src/lib/session.ts), validate bodies with the Zod schemas in [src/lib/schemas.ts](src/lib/schemas.ts), and filter every query by `"userId"`.
- Client-side auth: [src/lib/auth-client.ts](src/lib/auth-client.ts) exports `useSession`, used in pages to gate access and redirect to `/login`.
- [scripts/migrate-mongo.mjs](scripts/migrate-mongo.mjs) is the one-off import from the old MongoDB (dry run by default, `--apply` writes).

### Domain model — time bank

- `work_entry`: one row per user and day (unique), with up to two shifts as `"HH:MM"` strings. Durations are **minutes**. `horasLaborales` is the workday expected that day, frozen when recorded, so changing settings does not rewrite history. An exit earlier than the entry is a night shift.
- `banco_movimiento`: signed minutes that do not come from an entry: `compensacion` (day off paid with the bank), `pago` (overtime paid out), `ajuste` (opening balance/corrections).
- **Balance = sum(worked − horasLaborales) of closed entries + sum(movements)**, 1:1, can be negative, always derived and never stored. The rule exists in `saldoDelDia()` ([src/lib/time-utils.ts](src/lib/time-utils.ts)) and in the SQL of `getSaldo()` ([src/lib/banco.ts](src/lib/banco.ts)): keep both in sync.
- Workday (`jornadaDelDia`): Sunday 0; Saturday 4h if `trabajaSabados`, else 0; weekdays `horasJornada` (setting, in **hours**).
- A day cannot have both an entry and a `compensacion`: it would discount twice.
- `calculateSalaryEstimate` assumes 176 hours/month, no multiplier. Overtime is only paid when it leaves the bank as `pago`.

### Clock in/out state machine

[src/app/api/clock/route.ts](src/app/api/clock/route.ts) drives the "fichaje" flow for the day's entry: `idle → clocked-in → between-shifts → clocked-in-2 → done`. The browser sends its local `clientDate` and `clientTime` (the server runs in UTC); the fallback is Buenos Aires time. If today has no entry and yesterday's is still open for under 16h, the clock acts on yesterday's (night shift). The service worker replays queued offline actions with the same fields.

The clock card must never wait for anything: it is part of the prerendered HTML (outside the session/loading gates of `page.tsx`), paints the last state saved in `localStorage` ([src/lib/fichaje-local.ts](src/lib/fichaje-local.ts)), and stamps optimistically before the server confirms. The server validates every action, so a stale button is harmless.

Manual entry CRUD goes through [src/app/api/work-entries/route.ts](src/app/api/work-entries/route.ts) and `[id]/route.ts`; derived minutes are always calculated on the server.

### Push notifications (Web Push / PWA)

- [src/lib/push.ts](src/lib/push.ts): server-side `sendPushToUser` using `web-push`, VAPID keys from env (`NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, optional `VAPID_MAILTO`). No-ops silently if VAPID keys aren't set. Auto-deletes subscriptions on `410 Gone`.
- Subscriptions stored in the `push_subscription` table, managed through `src/app/api/push/subscribe` and `/resubscribe`, and the client component `src/components/push-notification-manager.tsx`.
- [public/sw.js](public/sw.js) is a hand-written service worker (not next-pwa/Workbox): cache-first for `/_next/static/*`, versioned `CACHE_VERSION` cache names, precaches `/` and `/offline`, and listens for a `SKIP_WAITING` postMessage to support the "new version available" prompt in [src/components/service-worker-register.tsx](src/components/service-worker-register.tsx). Bump `CACHE_VERSION` when changing caching behavior so old caches get cleaned up on activate.
- `/offline` ([src/app/offline/page.tsx](src/app/offline/page.tsx)) is the fallback page for network failures.

### UI structure

- `src/app/page.tsx` — main dashboard (protected: redirects to `/login` if no session). Composes `BancoHoras`, `WorkEntryForm`, `WorkEntryTable`, `MonthlySummary`, `ClockButton`, filtered by month/year query to `/api/work-entries`.
- `src/app/configuracion`, `src/app/reportes`, `src/app/login`, `src/app/registro` — settings, reports, and auth pages.
- `src/components/ui/*` — shadcn/ui primitives (Radix-based), configured via [components.json](components.json). Add new ones with `npx shadcn@latest add <component>` rather than hand-rolling.
- `src/components/*.ts(x)` at the top level (`event-calendar.tsx`, `day-view.tsx`, `week-view.tsx`, `month-view.tsx`, `agenda-view.tsx`, `calendar-dnd-context.tsx`, drag/drop helpers, etc.) form a full drag-and-drop calendar widget re-exported from [src/components/index.ts](src/components/index.ts). It is not currently wired into any `app/` page — check before assuming it's live UI.
- Path alias `@/*` → `src/*` (see [tsconfig.json](tsconfig.json)).
