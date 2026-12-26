// Examine knots for objects first granted on night 08. Rules: see ../ledger.ink header.

// Wariso's watch. Held from night 8's boarding; leaves on night 8 dawn WATCH.
=== examine_watch ===
DIR: A heavy steel watch. A bead of water rolls under the glass when it is tilted. # cam:ledger_close # sfx:watch_tilt
DIR: The hands stand at two minutes to twelve. On the back, engraved: From the staff. Opening night. # cam:watch_back
{ night == 8:
    LEDGER: Stopped at 11.58. Engraved for the opening. The opening is tonight. # sfx:pencil
- else:
    LEDGER: Stopped at 11.58. It has not dried out. # sfx:pencil
}
-> DONE

// What he admitted, on Sunny's small recorder. Night 8 dawn RECORD.
=== examine_recording ===
DIR: Sunny's recorder, the tape wound back to the start. # cam:ledger_close # sfx:recorder_click
DIR: Played low, a tired voice: Gate Nine stays shut until after my opening. # sfx:tape_voice_wariso
LEDGER: He says his name first. He did not have to. # sfx:pencil
-> DONE
