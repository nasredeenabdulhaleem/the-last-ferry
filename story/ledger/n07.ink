// Examine knots for objects first granted on night 07. Rules: see ../ledger.ink header.

// Night 7 last beat: the page Sunny tore from his notebook.
=== examine_sunny_note ===
DIR: A page torn from a small notebook. Dates down one side, times down the other. # cam:ledger_close # sfx:paper
DIR: Every time is the same. # cam:note_times
LEDGER: 11:58. He wrote it down every night and never asked why.
-> DONE

// Night 7 dawn TRANSMITTER: Radio Kelewe's old transmitter, hidden on the boat.
=== examine_transmitter ===
DIR: Under the stern boards, in a fish sack: a steel box, two dials, a coil of wire. # cam:stern_boards
{ town_radio == RADIO_PIRATE && night >= 8:
    DIR: The case is warm. Each dusk somebody fetches it. Each dawn it is back. # sfx:radio_hum
}
LEDGER: The station's old transmitter. Not a fare. Not on any list.
-> DONE
