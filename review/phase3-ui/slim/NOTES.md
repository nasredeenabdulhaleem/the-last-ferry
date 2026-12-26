# Phase 3 UI: screenshots

Taken from the UI dev page (`ui-dev.html`), which runs the real story, flow
machine, save module and UI over a mock world. The backdrop is a painted
stand-in, not the 3D scene.

    npx vite --port 5199 &
    node src/ui/__shots__/shots.mjs --out review/phase3-ui          # every shot, desktop 1440x900 and phone 390x844
    node src/ui/__shots__/shots.mjs --sizes small,landscape         # 320x568 and 844x390
    node src/ui/__shots__/shots.mjs --play                          # night 1 twice, then a reload mid-crossing

Files are `NN-name.<size>.png`. Every shot is here at `desktop` and `phone`; nine of them also at `small` (320x568) and `landscape` (844x390).

| Shots | What they show |
| --- | --- |
| 01–03 | Start screen: first visit, storage blocked (warning shown once), with a save (Continue first) |
| 04–06 | Saves (three slots, replay branch), Replay a night, Continue on another device |
| 07–08 | Night title card; a radio line |
| 09 | Jetty: people to look at, the bell |
| 10–11 | Reply choices with "Say nothing"; the same with lines moving on by themselves (the bar under "Say nothing" drains) |
| 12–15 | Ledger slip while Tari writes; a crossing line; a line lost under the engine; a sound caption |
| 16–18 | Ledger: fares, objects, clues (Captain Preye's hand is the blue copperplate) |
| 19–21 | The banknote: front, back, and the small print brought close. The year is not readable until it is |
| 22–24 | Fog: marking a fare with the pencil; a fare chosen; the ledger closed without deciding |
| 25–27 | Dawn choice; last beat; the card for the next night |
| 28 | Past nights in the ledger |
| 29–32 | Settings at small and large text; choices at large and small text |
| 33–36 | Earlier lines; pause; "Describe the scene" on; marking at large text |
| 40 | The line that came back after closing the tab mid-crossing and pressing Continue |

Known and deliberate:

- The banknote is an invented note (no real bank or currency), drawn in CSS. Its year is the real current year plus one.
- Hotspot labels sit where the world says people are. Here the mock world puts them at fixed places.
- Nengi's yellow is used for exactly two things: the tick by her name and the thread in the note.
