# Hackathon log

- **Project:** Bars on the Wall
- **Event:** Build Break
- **What it does:** Put four bars on a beat, watch each word get pasted onto a shared street poster with rhymes sharing an ink, and pass the mic by link. Or battle: two rappers, one beat, a crowd vote, and the loser gets pasted over.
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
- **Last updated:** 2026-12-31T14:21:34Z

## Partner evidence

- **Convex:** schema, rooms, turn state, live words, presence, rate limits, file storage, crons, battles with a timed crowd vote, and site hosting (`convex/schema.ts`, `convex/battles.ts`, `convex/battleRules.ts`, `convex/rooms.ts`, `convex/turns.ts`, `convex/limits.ts`, `convex/recordings.ts`, `convex/crons.ts`, `convex/convex.config.ts`, `convex/http.ts`)
- **AssemblyAI:** streaming speech to text with one temporary token per turn; live on the public site, with typed and tapped turns when there is no mic (`convex/tokens.ts`, `src/mic/assemblyai.ts`)
- **Sentry:** mic, socket and token failures, reporting from the live site (`src/monitoring.ts`, `convex/sentry.ts`)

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

### 2026-12-25 - 42c5ea0
The mic went live on the public site. The first runs against the real AssemblyAI
service, with a synthetic voice spoken into a browser microphone, showed dropped
pickups, lines cut on the downbeat and prose punctuation; all three are fixed. The
page closes the session as the turn ends. Sentry is on: a socket dropped on purpose
on the live site was reported without the name, words or wall link. Not yet tested
with real rappers or phones (`src/mic/place.ts`, `shared/beats.ts`,
`convex/turns.ts`, `src/turn/useDriver.ts`). Convex features: mutations, actions,
realtime queries.

### 2026-12-25 - 850c470
A mic turn that loses its transcriber, its network or its mic now stops at once and
puts the words heard so far in the typing box. Before, the page went on saying it was
listening. Typed lines stay until their turn runs, and a refused mic can be tried again
without a reload. Sentry reports carry the failure code and say when our own test
browser caused them. Browser tests act out each failure with a stand-in transcriber
(`src/turn/useDriver.ts`, `src/turn/trouble.ts`, `src/mic/assemblyai.ts`,
`e2e/trouble.spec.ts`). Convex features: mutations, actions.

### 2026-12-31 - 933dcff
Built Battle Night on the `battle-night` branch, deployed to production on 2026-12-31, where the sample battle and a full two-rapper, one-voter battle pass in test browsers. Two rappers take one
verse each on one beat, the crowd follows on a link of its own and votes for 30 seconds,
and the winner's sheet is pasted over the loser's poster. The server owns the verse order,
the vote window and the result; votes are one per browser and rappers are refused. The
landing plays an original sample battle in about 20 seconds. Tested with scripted browsers
on a local Convex backend: two rappers and a crowd phone through typed and tapped verses,
votes and the paste-over, and a mic verse with a stand-in transcriber. Every guard has a
test that fails without it. Not tested with real people, real phones or the live
transcriber (`convex/battles.ts`, `convex/battleRules.ts`, `src/pages/Battle.tsx`,
`src/poster/over.ts`, `e2e/battle.spec.ts`). Convex features: schema, indexes, queries,
mutations, scheduled functions, realtime queries, components.
