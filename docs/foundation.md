# viibes foundation

## Product

Social, synchronized listening **rooms**. **Deezer** supplies catalog search and
**YouTube** supplies playback through a visible embedded player. Anyone can join
a room and listen; an **account** (opt-in) unlocks creating rooms and claiming a
username.

## Why this shape — the constraints that forced it

- **Spotify is abandoned as a foundation.** It won't approve the app (stuck in
  dev-mode, ~5-user cap as of the Feb 2026 API changes). Nothing real can depend
  on it. It survives only as a legacy playback adapter behind the provider
  interface — no identity, no fallback, no user relies on it.
- **Apple Music is no longer the room playback dependency.** Its library code
  remains temporarily while those browse surfaces migrate, but listeners do not
  need an Apple subscription to hear rooms.
- **Therefore identity is decoupled from the music service.** The music
  provider and the account (Google / email-password) are orthogonal.

## Identity model

- **Guest by default.** A silent anonymous Better Auth session is enough to join
  a room, appear in presence, and listen. Browsers may require a playback gesture
  before the visible YouTube player can start.
- **Account, opt-in.** **Google OAuth** or **email/password** → durable
  identity, which unlocks a **claimed username**, **creating rooms**, following,
  persistence. The anonymous session upgrades in place (Better Auth anonymous →
  linked). Identity is *never* Apple and *never* Spotify, so the baseline
  listener only ever does one flow.
- **Capability gates** (not a login wall): join + listen = any session; create
  room / claim username = upgraded account.

### Service credentials (don't conflate them)

| Token | Scope | Where | Status |
|---|---|---|---|
| YouTube Data API key | App-level, ISRC/metadata video resolution | Convex env `YOUTUBE_DATA_API_KEY` | ✅ set |
| Apple developer/user tokens | Legacy library surfaces only | Convex env + client MusicKit | Temporary |
| Identity | Per-user account | Better Auth (Google / email-password) | 🔨 in progress |

## Playback model

- Each listener plays on their own visible **YouTube IFrame player**; rooms stay
  in sync via the server-timestamp master clock in `shared/rooms-state.ts`.
- A canonical track is keyed on **ISRC**; the provider's track id is resolved
  **server-side** (`playback.resolveTrack` + the `providerHints` cache on
  `roomQueueItems`). Deezer ids never cross into the YouTube namespace.
- The `PlaybackProvider` interface (`src/features/playback`) isolates the player
  from room sync; `YouTubePlaybackProvider` is the active implementation.

## What's built

- **Deezer catalog search** with ISRC capture and explicit source-provider ids.
- **Server-side YouTube resolution** through `playback.resolveTrack`, with
  positive/negative `providerHints` caching on queue items.
- **Visible YouTube IFrame playback** with room-offset sync, native controls,
  autoplay recovery, and teardown when the listener leaves the room.
- **Auth providers** (step 1, just landed): anonymous sessions + Google +
  email/password added to Better Auth (server `auth/betterAuth.ts`, client
  `src/lib/convex-auth-client.ts`). **Additive and inert** — existing Spotify
  login still works; nothing switches over until the shell is reworked.

## Build sequence (revised foundation)

1. ✅ **Auth providers** — anonymous + Google + email/password added (server +
   client), Spotify untouched. Additive, non-breaking. **← just done.**
2. **Shell & capabilities** — create a silent anonymous session on load; drop
   the Spotify-login gate so everyone's in; add capability checks
   (`canCreateRoom` / `canClaimUsername` = upgraded account); new sign-in /
   upgrade UI offering Google + email/password.
3. ✅ **Provider-independent playback** — Deezer search → ISRC/metadata YouTube
   resolution → visible IFrame playback.
4. **Account / username UX** — the upgrade flow + username claim.
5. **Retire Spotify** — remove it as identity; decide whether to keep the
   playback adapter at all.

## Setup still owed

- ✅ `YOUTUBE_DATA_API_KEY` — set for server-side video resolution.
- **Google OAuth client** → set `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` in
  Convex env. Until both are set, Google sign-in is simply not registered (the
  config skips it gracefully).
- **Email sender** (Resend, etc.) for email/password verification + reset —
  deferred. Email/password currently works with `requireEmailVerification:
  false`; no reset flow until a sender is wired.
- ✅ `APPLE_MUSIC_DEVELOPER_TOKEN` — done.

## Open risks

- **YouTube embeds must remain visible.** The active room uses a sticky,
  standard-controls iframe and does not support hidden/background audio.
- **Better Auth + Convex schema:** adding the anonymous plugin (and
  email/password) may require the `@convex-dev/better-auth` component to pick up
  new user/account fields — **verify on the first `convex dev` run** after this
  step; a schema/codegen step may be needed.
- **Anonymous accounts are device-bound** until upgraded (no cross-device /
  recovery) — accepted tradeoff; optional account-securing comes with step 4.

## Verified — June 2026 (catalog/API facts)

- **Spotify Feb 2026 API changes:** Dev Mode caps at 5 users/app + requires owner
  Premium; search `limit` max 50 → 10; `GET /artists/{id}/top-tracks`, batch
  `GET /tracks`/`GET /albums`, browse/new-releases removed; `external_ids` (ISRC)
  removed then **reverted March 2026** (still available). The live app uses none
  of the removed endpoints (checked).
- **Apple Music search** is the stronger catalog: `term`/`types`/`limit` (up to
  25)/`offset`; 20 req/sec per user; flat (not dev/prod-gated).
- **Apple batch ISRC lookup:** `GET /v1/catalog/{storefront}/songs?filter[isrc]=…`,
  up to 25 ISRCs per request — one round-trip resolves a queue.
