// Examine knots for objects first granted on night 02. Rules: see ../ledger.ink header.

// Mama Risi's burned key (night 2 last beat). The clue is written at the
// last beat, so this only looks. It leaves the ledger if night 5 gives it back.
=== examine_burned_key ===
DIR: A door key. The metal is blistered. Its plastic tag has melted to a bead. # cam:ledger_close # sfx:key_scrape
{ town_shop == SHOP_LIT:
    DIR: The padlock it fits hangs on her door up the bank, bright and whole.
- else:
    DIR: It lay on this boat, already burned, hours before her shop caught fire.
}
-> DONE
