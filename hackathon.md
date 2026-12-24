# Hackathon log

- **Project:** Bars on the Wall
- **Event:** Build Break
- **What it does:** Put four bars on a beat, watch each word get pasted onto a shared street poster with rhymes sharing an ink, and pass the mic by link.
- **Live app:** https://scintillating-ox-628.convex.site
- **Repo:** https://github.com/DareDev256/bars-on-the-wall
- **Frontend:** Convex static hosting
- **Convex deployment:** https://scintillating-ox-628.convex.cloud
- **Components:** @convex-dev/rate-limiter, @convex-dev/presence, @convex-dev/static-hosting
- **Partner stack:** convex, assemblyai, sentry
- **Convex features:** schema, tables, indexes, queries, mutations, actions, HTTP actions, crons, scheduled functions, file storage, realtime queries
- **Auth:** none
- **AI models:** assemblyai-stt-3-7-realtime
- **Started:** 2026-12-24T22:41:21Z
- **Last updated:** 2026-12-24T23:51:18Z

## Partner evidence

- **Convex:** schema, rooms, turn state, live words, presence, rate limits, file storage, crons and site hosting (`convex/schema.ts`, `convex/rooms.ts`, `convex/turns.ts`, `convex/limits.ts`, `convex/recordings.ts`, `convex/crons.ts`, `convex/convex.config.ts`, `convex/http.ts`)
- **AssemblyAI:** streaming speech to text with one temporary token per turn; the live deployment has no key yet, so typed and tapped turns are the active path there (`convex/tokens.ts`, `src/mic/assemblyai.ts`)
- **Sentry:** mic, socket and token failures; off on the live deployment until a DSN is set (`src/monitoring.ts`, `convex/sentry.ts`)

## Log

### 2026-12-24 - 5e4603e
Built the rhyme engine over a CMUdict subset, three synthesised beats, an original
sample verse, the canvas poster renderer and a sample turn that plays without
sign-in (`shared/rhyme.ts`, `shared/beats.ts`, `src/poster/render.ts`,
`src/audio/beat.ts`). Built with Claude Code. Convex features: none yet.

### 2026-12-24 - 1e977c5
Added private rooms, server-owned turns, live words, presence, reactions and
opt-in voice takes, then the live room in the browser: typed, tapped and mic turns,
pass the mic by link and QR, and poster export. Deployed to production. The mic path
has only run against a stand-in socket (`convex/`, `src/pages/Room.tsx`,
`src/mic/assemblyai.ts`, `e2e/room.spec.ts`). Convex features: schema, indexes,
queries, mutations, actions, HTTP actions, crons, scheduled functions, file storage,
realtime queries, components.

### 2026-12-24 - 6be91ee
Closed four gaps found in an independent review: the microphone is released if you
leave while a turn is starting, a voice file belongs to one turn and can be saved
for ten minutes, unattached uploads are swept every six hours, and stale walls are
cleared fully. Three guards added, each with a test that fails without it
(`convex/recordings.ts`, `convex/cleanup.ts`, `src/turn/useDriver.ts`). Convex
features: crons, file storage, indexes, paginated queries.
