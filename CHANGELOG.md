# Changelog

## 0.3.0, 2026-12-31

- Battle Night: two rappers, one beat, one verse each. The turn passes by itself, the
  crowd votes for 30 seconds, and the winner's sheet is pasted over the loser's poster.
- The landing page plays a sample battle in about 20 seconds, with no sign-in or mic.
  Its verses were written for this app and its votes are marked as sample votes.
- Crowd view by QR link: the line being said in huge type, two vote buttons, the result,
  and the poster to save.
- Two links per battle. The rival's link opens the blue corner once. The crowd's link
  watches and votes, and cannot open a corner.
- The server owns whose verse it is, the vote window and the result. One vote per
  browser, changeable until time is up. Rappers cannot vote. A tie is called a tie.
- If a rapper's mic gives out, or a verse comes out empty, they get one more go. A lost
  connection gets one only if no words arrived or it returns before the turn closes. A
  rapper who never starts is timed out after five minutes.
- Wall links, battle links and rival keys are all removed from Sentry reports.
- Ordinary walls work as before.

## 0.2.1, 2026-12-25

- If the transcriber, the network or the mic goes in the middle of a verse, the turn
  stops there instead of listening to nothing. The words heard so far go in the typing
  box, so you can finish them by hand or rap again.
- A transcriber that never answers is noticed after six seconds.
- Typed lines stay in the box until their turn has really started.
- A mic prompt nobody answered no longer blocks typed bars, and a refused mic can be
  tried again without a reload.
- Messages show above the controls, not below them.
- Sentry reports carry the failure code as a tag, say when the browser was a scripted
  one, and stay one issue from deploy to deploy.

## 0.2.0, 2026-12-24

- The mic is live on the public site, through AssemblyAI streaming.
- Lines from the mic break where the phrase ends, not exactly on the downbeat.
- A short pickup before the first bar is kept.
- Words from the mic are printed without the transcript's commas and full stops.
- The page says where your voice goes before you press the mic button.
- Sentry reports are on for the live site.

## 0.1.1, 2026-12-24

- The microphone is released if you leave while a turn is still starting.
- A voice file belongs to one mic turn only, and can be saved for ten minutes after it.
- Unattached uploads are swept every six hours, with a daily cap on uploads.
- Stale walls are cleared fully before the room itself goes.

## 0.1.0, 2026-12-24

First version.

- Watch a turn: an original sample verse on a synthesised beat, no sign-in or mic.
- Rooms by private link with presence, turn order, live words and reactions.
- Mic turns through AssemblyAI streaming with a temporary token per turn.
  Typed and tapped turns when there is no mic or no key.
- Rhyme engine: perfect, slant, internal and multisyllable rhymes, shown as inks
  with letter tags.
- A share image for links, poster export as PNG, opt-in voice takes with 30 day deletion, Sentry capture.
