// =====================================================================
// THE LAST FERRY: what Tari sees when the player examines a ledger object
// Included by every night file after state.ink.
//
// The engine runs these in a separate ink flow ("ledger"), at any moment
// the ledger is open:
//     story.SwitchFlow("ledger")
//     story.ChoosePathString("examine_<item>")     // <item> = name without "item_"
//     ... Continue() until it stops ...
//     story.RemoveFlow("ledger")                   // back to the default flow
//
// Rules for a knot in this file
//   * One knot per object in state.ink section 6, named examine_<item>.
//     The night that first grants an object adds its knot here.
//   * No choices. At most four lines. End with -> DONE.
//   * DIR lines say what is seen. LEDGER lines are what Tari writes beside it.
//   * It may set clue_ variables and the flags named in state.ink. No scores.
//   * It must read well on any later night: branch on "night" when the
//     object means something new.
// =====================================================================

// Per-night examine knots (one file per night that first grants the object).
INCLUDE ledger/n02.ink
INCLUDE ledger/n03.ink
INCLUDE ledger/n04.ink
INCLUDE ledger/n05.ink
INCLUDE ledger/n06.ink
INCLUDE ledger/n07.ink
INCLUDE ledger/n08.ink
INCLUDE ledger/n09.ink
INCLUDE ledger/n10.ink
INCLUDE ledger/n11.ink
INCLUDE ledger/n12.ink

=== examine_banknote ===
{ night == 12:
    -> banknote_again
}
{ clue_note_date:
    DIR: The note, flat under the lamp. The year in the corner has not changed. # cam:ledger_close
    -> DONE
}
~ clue_note_date = true
DIR: Stiff, sharp at the corners. It still smells of ink. # cam:ledger_close # sfx:paper_crisp
DIR: Small print in the corner: the year it was printed. # cam:note_year
LEDGER: Year on the note is next year's. # clue:note_date # sfx:pencil
LEDGER: Printer's mistake? It does not feel like a mistake.
-> DONE

// Night 12. The writer of night 12 may reshape these lines, but the knot
// must keep setting looked_again_note.
= banknote_again
{ looked_again_note:
    DIR: The note. The year in the corner has not changed. # cam:note_year
    -> DONE
}
~ looked_again_note = true
~ clue_note_date = true
DIR: The note from the first night. Still stiff. It still smells of ink. # cam:ledger_close # sfx:paper_crisp
DIR: Small print in the corner: the year it was printed. Not this year. # cam:note_year # beat
LEDGER: Somebody lives to see next year. # sfx:pencil
-> DONE

=== examine_old_page ===
DIR: A loose page, soft as cloth. The ruled lines are drawn by hand. # cam:ledger_close
LEDGER: M.V. Patience. Capt. Preye. Last boat. # hand:preye
LEDGER: One fare too many again tonight. # hand:preye
-> DONE
