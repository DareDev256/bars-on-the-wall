# Hackathon log

- **Project:** Bars on the Wall
- **Event:** Build Break
- **What it does:** Rap four bars on a beat, watch them pasted onto a street poster with rhymes inked in, and pass the mic by link.
- **Live app:** https://scintillating-ox-628.convex.site
- **Repo:** none
- **Frontend:** Convex static hosting
- **Convex deployment:** https://scintillating-ox-628.convex.cloud
- **Components:** @convex-dev/rate-limiter, @convex-dev/presence, @convex-dev/static-hosting
- **Partner stack:** convex, assemblyai, sentry
- **Convex features:** schema, tables, indexes, queries, mutations, actions, HTTP actions, crons, scheduled functions, file storage, realtime queries
- **Auth:** none
- **AI models:** assemblyai-stt-3-7-realtime
- **Started:** 2026-12-24T22:41:21Z
- **Last updated:** 2026-12-24T23:43:33Z

Built with Claude Code.

## Partner evidence

- **Convex:** rooms, turns, live words, presence, limits, storage, crons and hosting (`convex/schema.ts`, `convex/turns.ts`, `convex/rooms.ts`, `convex/http.ts`)
- **AssemblyAI:** streaming speech to text with a temporary token per turn; wired in, but the live deployment has no key yet, so typed turns are the active path there (`convex/tokens.ts`, `src/mic/assemblyai.ts`)
- **Sentry:** mic, socket and token failures; off until a DSN is set (`src/monitoring.ts`, `convex/sentry.ts`)

## Log

### 2026-12-24 - c463a22
Rhyme engine over a CMUdict subset with perfect, slant and multisyllable rhymes,
three synthesised beat patterns and an original sample verse (`shared/rhyme.ts`,
`shared/beats.ts`, `shared/sample.ts`).

### 2026-12-24 - 7d3e1ec
Canvas poster renderer, paste wall and the sample turn playable without sign-in
(`src/poster/render.ts`, `src/audio/beat.ts`).

### 2026-12-24 - 3b95a6a
Rooms, server-owned turn states, live words, presence, reactions, voice takes,
tokens and crons, each guard with a test (`convex/`, `tests/backend.test.ts`).

### 2026-12-24 - 075d671
Live room in the browser, mic path through AssemblyAI, typed and tapped turns,
pass the mic by link and QR, poster export, Sentry, end to end test. Deployed to
Convex production (`src/pages/Room.tsx`, `src/turn/useDriver.ts`,
`e2e/room.spec.ts`). Typed lines are set up front so they do not re-wrap, and only
rhymes a listener would hear are counted.
