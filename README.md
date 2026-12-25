# Bars on the Wall

Rap four bars on a beat. Each word gets pasted onto a street poster, rhymes flood
with the same ink, and you pass the mic by link so the next person answers on the
same wall.

**Live:** https://scintillating-ox-628.convex.site

The mic is live. No mic, or no wish to use one: type your bars or tap them in.

![A finished turn on the wall](docs/screenshots/2026-12-24_finished-wall.png)

## Try it in one minute, no mic

1. Press **Watch a turn**. A sample verse written for this app lands on the beat.
2. Press **Take the wall**. Type four bars, or tap them in word by word.
3. Open the wall's link in a second browser. Words show up there as they land.

## How it works

- **Convex** holds the rooms, the turn state machine (lobby, count-in, rapping,
  inked, passed), live words, reactions, presence (`@convex-dev/presence`), rate
  limits (`@convex-dev/rate-limiter`), voice takes in file storage, three crons and
  the static site itself (`@convex-dev/static-hosting`).
- **AssemblyAI** streaming (`assemblyai-stt-3-7-realtime`) gives words with
  timestamps. The browser opens the socket with a temporary token minted by a
  Convex action: one per turn, 60 seconds to use, 60 second session cap (the
  lowest the API accepts), and it can open streaming only. Rhyme words from the
  previous verse are sent as keyterms. Each line breaks where the phrase really
  ends near the downbeat, using word end times and the transcript's punctuation.
- **Sentry** captures mic, socket and token failures. Exception text is
  removed and wall links in the page address are redacted before an event is sent;
  the app's own reports carry a fixed message and an error code. It is on for the live
  site, and off anywhere no DSN is set.
- **When something breaks mid verse** (transcriber, network or mic), the turn stops, the
  words heard so far are kept in the typing box, and the page says what happened
  (`src/turn/trouble.ts`). `e2e/trouble.spec.ts` acts out each case with a stand-in
  transcriber.
- **Rhyme engine** (`shared/rhyme.ts`), plain TypeScript used by the page and the
  server. No language model and no score: it counts rhymes and says what it
  counted.
- The poster is one canvas renderer for both the screen and the PNG, so the file
  you save is the thing you saw.

## Guards

Every public function validates its arguments. The browser keeps a random secret
and the server stores only its hash. You can write to your own turn only, inside
its time window. `npm run test:guards` removes each guard in turn and requires a
test to fail.

## Run it

```bash
npm install
npx convex dev          # creates a dev deployment and .env.local
npm run dev             # in a second terminal
```

### Switch the mic on for your own deployment

Save the AssemblyAI key in a file outside the repo, then run one command. No
rebuild or redeploy is needed; open pages show the mic button straight away.

```bash
npx convex env set --prod ASSEMBLYAI_API_KEY --from-file ./assemblyai.key.txt
```

Leave out `--prod` for your dev deployment. Sentry is the same:
`npx convex env set --prod SENTRY_DSN --from-file <file>`. A trailing newline in
the file is trimmed.

```bash
npm run typecheck && npm run lint && npm test
npm run test:guards
npm run test:e2e        # needs the Convex dev deployment
npm run deploy          # backend and site to Convex production
```

## Honest limits

- The live mic path has been tested against the real AssemblyAI service with a
  synthetic voice speaking on the beat into a browser's microphone. It has not been
  tested across real rappers, rooms, accents or phones.
- Come in about a second before the first bar and the first word can be left off,
  and a line can break a few words late.
- Voice audio is sent to AssemblyAI to be transcribed. This project is on their free
  plan, where they may keep it and use it to improve their models, and the page says so
  beside the mic button. Typed and tapped turns send no audio.
- Rhyme detection is from dictionary pronunciations. Delivery that bends a vowel
  to make a rhyme will be missed, and slang outside the dictionary is guessed
  from spelling. English only.
- A beat through speakers can bleed into the mic. Headphones help.
- A typed or tapped turn sends its lines to the room when it starts, so every
  screen can set them in place. Someone reading network traffic could see a line
  before it lands.
- Word timing from the mic is lined up in the browser and has not been calibrated
  across devices.
- The first load is about 470 KB compressed, mostly the pronunciation dictionary.
- Anonymous ids are cheap to make, so the daily caps are what bound spend: 150
  mic tokens and 400 new walls a day.
- The word blocklist is short and catches only exact words.

## Licence

MIT. Data and fonts are listed in [THIRD_PARTY.md](THIRD_PARTY.md).
Built with Claude Code.
