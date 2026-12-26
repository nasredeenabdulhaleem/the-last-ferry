// Examine knots for objects first granted on night 04. Rules: see ../ledger.ink header.

// Nengi's small coins. The clue is what she said, kept beside the night-1 note.
=== examine_coins ===
DIR: Ten small coins in a knotted handkerchief, worn smooth. They sit in the back pocket, beside the stiff note. # cam:ledger_close # sfx:coins
{ clue_coins:
    -> DONE
}
~ clue_coins = true
LEDGER: She says she will pay with new money when she is bigger. # clue:coins # sfx:pencil
-> DONE
