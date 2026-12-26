// Examine knots for objects first granted on night 09. Rules: see ../ledger.ink header.

// Captain Preye's cap. Night 9 last beat. It never dries.
// (Night 11's second-play secret: tomorrow's Tari is wearing it. Night 11 may add a branch.)
=== examine_cap ===
DIR: A pilot's cap, the badge worn smooth. Inside the band, in marking ink: PREYE. # cam:ledger_close
{ night == 9:
    DIR: It drips onto the page. The nylon bag it came in is dry. # sfx:water_drip
    LEDGER: Still wet. # sfx:pencil
- else:
    DIR: It hangs on the hook by the wheel. Under it, the boards are dark. # sfx:water_drip
    LEDGER: It has not dried. # sfx:pencil
}
-> DONE
