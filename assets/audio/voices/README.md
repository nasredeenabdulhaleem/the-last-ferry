# Voice recordings

Every spoken line of the story has a generated voice recording in this folder
(made by `tools/audio/generate.mjs`; the casting and every file are listed in
`assets/audio/GENERATED.md`). A line with no file is spoken as a soft,
wordless murmur made in code. If you record a real voice for a line, put the
file in this folder under the right name (replacing the generated one) and the
game plays it for that line. No code changes. Delete a file and that line goes
back to the murmur. An empty folder is fine.

Nothing here is in the first download: a recording is fetched when its line is
spoken, and the next few lines' recordings are fetched a little ahead.

## The rule

```
assets/audio/voices/<character>/<night>/<line-id>.<ext>
```

Example: `assets/audio/voices/girl/n01/h-524ea142.ogg`

### `<character>`

For the main cast, one of these folder names, exactly:

| Folder | Who |
|---|---|
| `tari` | Tari |
| `nengi` | Nengi |
| `boma` | Boma |
| `halima` | Halima Sani |
| `dauda` | Dauda |
| `mama-risi` | Mama Risi |
| `kunle` | Kunle |
| `ifeoma` | Ifeoma |
| `sunny` | Midnight Sunny (plays through the radio, with the radio's sound and crackle added for you) |
| `ese` | Nurse Ese |
| `wariso` | Mr Wariso |
| `blessing` | Blessing |
| `girl` | The hooded girl |
| `preye` | Captain Preye |
| `stranger` | The stiff replacement radio announcer |

Anybody else (the one-night passengers) uses their name from the story file in
lowercase, with a hyphen for every space: `zainab`, `felix`, `tonye`. Papa
Ebi is `ebi` (his id in the story's seat table). The short names the story files use for the main cast land in the
folders above: `risi` is `mama-risi`, `announcer` is `stranger`, and the
"other" Halima, Tari, Kunle and Blessing (`halima2`, `tari2`, `kunle2`,
`blessing2`, `OTHER HALIMA:`) share the folder of the person they are.

### `<night>`

- `n01` to `n12`: the night the line is spoken on (two digits).
- `epilogue`: the last scene, one year later.
- `any`: a line that sounds the same whichever night it is said.

The game looks in the night's own folder first, then in `any`.

### `<line-id>`

Each line of dialogue has an id. There are two ways it gets one.

1. **From a tag in the story file (best).** If the line in the ink file carries
   a tag `# id:something`, the id is that something, made safe for a file
   name: lowercase, and every run of characters other than `a-z` and `0-9`
   becomes one hyphen.

   ```ink
   GIRL: You said you'd wait for me. # id:n01-girl-wait
   ```

   File: `assets/audio/voices/girl/n01/n01-girl-wait.ogg`

   A tagged line keeps its id when its words are edited, so the recording is
   not orphaned. Tag every line you intend to record.

2. **From the words (automatic).** A line with no `id:` tag gets
   `h-` followed by eight characters (`0-9`, `a-f`). They are the 32-bit
   FNV-1a hash of the line's text after it has been simplified like this:
   accents removed, lowercase, apostrophes removed, every run of characters
   other than `a-z` and `0-9` turned into one space, spaces trimmed from the
   ends.

   `You said you'd wait for me.` becomes `you said youd wait for me`, and its
   id is `h-524ea142`.

   So punctuation, capitals and spacing can change freely. Changing, adding
   or removing a word changes the id, and the file must be renamed.

You do not have to work the id out by hand:

```sh
node src/audio/__tools__/line-id.mjs girl 1 "You said you'd wait for me."
# line id:        h-524ea142
# save as:        assets/audio/voices/girl/n01/h-524ea142.ogg   (or .m4a .mp3 .wav)

node src/audio/__tools__/line-id.mjs girl 1 "You said you'd wait for me." n01-girl-wait
# save as:        assets/audio/voices/girl/n01/n01-girl-wait.ogg
```

The sound panel in the debug overlay (`?debug=1`, "Sound", "Voices") also shows
the expected file for any line you type, and in the game
`audio.speak(...).expectedFile` gives it for the line being spoken.

If the same character says the same words twice on one night and you want two
different recordings, give the two lines different `id:` tags.

### `<ext>`

`ogg`, `m4a`, `mp3` or `wav`. If several exist for one line the game tries them
in that order and uses the first one the browser can play. For the widest
reach (older iPhones cannot play every `.ogg`), provide `.m4a` or `.mp3`,
alone or next to an `.ogg`.

## What makes a good file

- Mono, 44.1 or 48 kHz, one line per file, no silence at the start, under a
  quarter of a second at the end.
- Leave it dry (no reverb, no radio effect). The game adds the lagoon's echo
  for passengers and the radio's speaker, static and fog drop-outs for
  `sunny` and `stranger`.
- Keep the level even between files; about -16 LUFS with peaks under -3 dB
  sits well against the murmurs.

## What happens with a wrong name

A file that does not match the rule (capitals or spaces in a folder name, a
night like `night1`, capitals or spaces in the id, another extension) is
ignored and the murmur plays. A file in a folder for somebody who never speaks
is simply never asked for. In development the browser console lists every ignored file and
why, once, when the game starts.

If a file exists but cannot be loaded or decoded, the murmur plays instead
and a warning is logged.

One case never plays a recording: a line the story marks `# losable` that is
drowned by a rough ride. The player hears spray, not the voice, by design.

## Licence

Anything you add here must be listed in `CREDITS.md` (who recorded it, who
owns it, under what licence) before it is committed.

## How it works (for developers)

`src/audio/voiceGlob.ts` asks Vite for every `ogg/m4a/mp3/wav` under this
folder with `import.meta.glob`, so new files are found at build time (and on
reload in the dev server) and get hashed URLs. `src/audio/voiceFiles.ts` parses
the paths, `src/audio/lineId.ts` derives the ids, and `speak()` in
`src/audio/engine.ts` falls back to the murmur when there is no file. The
game works out each line's id with the same rule (the `# id:` tag from
`story/README.md`, or the hash of the words) and hands it to the sound system;
`src/game/game.test.ts` checks the two copies of the hash agree.
