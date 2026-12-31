# Bars on the Wall

Two rappers, one beat, four bars each. Your words get pasted onto a street poster and
rhymes share an ink. The crowd votes by phone and the loser gets pasted over. No rival?
Rap a wall alone and pass the mic by link.

**Live:** https://scintillating-ox-628.convex.site

**Watch a battle, 55 seconds:** https://www.youtube.com/watch?v=mkhXLX-qztY (recorded on the
live site with test browsers; the bars are typed, not rapped)

The mic is live. No mic, or no wish to use one: type your bars or tap them in.

![A finished turn on the wall](docs/screenshots/2026-12-24_finished-wall.png)

## Try it in one minute, no mic

1. Press **Watch a turn**. A sample verse written for this app lands on the beat.
2. Press **Take the wall**. Type four bars, or tap them in word by word.
3. Open the wall's link in a second browser. Words show up there as they land.

## Battle Night

Two rappers, one beat, four bars each. The crowd votes by phone and the loser gets
pasted over.

![A sample battle, the moment after the paste-over](docs/screenshots/2026-12-31_battle-sample-end.png)

1. Press **Watch a battle** for the sample: two verses, a vote and the paste-over in about
   20 seconds.
2. Press **Start a battle**, put your name on the poster and pick the beat. You are the red
   corner and go first.
3. Send your rival the first link. It opens the blue corner once.
4. Show the crowd the second link or its QR code. It watches and votes, nothing else.

Type, tap or rap your verse, the same as on a wall. When both verses are up, the vote
opens for 30 seconds.

**What the server decides** (`convex/battleRules.ts`, `convex/battles.ts`): whose verse it
is, that both use one beat, when the vote opens and closes, and the result. Each browser
gets one vote and can move it until the window closes. The two rappers' own browsers are
refused. A tie, including no votes at all, leaves both posters up. An empty verse, or
one that lost its mic, can be done once more. A lost connection gets another go only if no
words arrived, or if it comes back before the turn closes. A rapper who does not start
within five minutes ends the battle with no result.

The crowd's query takes no secret, so every phone shares one cached answer. The
paste-over is drawn by the same canvas renderer as the posters (`src/poster/over.ts`),
so the PNG you save has it too. With reduced motion it is simply there.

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
npm run test:e2e        # needs `npx convex dev` running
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
- One vote per browser is not one vote per person. A private window or a second phone is
  a new voter, and a rapper with a second device could vote from it. Good for a room of
  friends, not for a prize.
- A battle has been run with scripted browsers against a local Convex backend. It has not
  been tried with a real crowd or on real phones.
- Anonymous ids are cheap to make, so the daily caps are what bound spend: 150
  mic tokens and 400 new walls a day.
- The word blocklist is short and catches only exact words.

## Licence

MIT. Data and fonts are listed in [THIRD_PARTY.md](THIRD_PARTY.md).
Built with Claude Code.
