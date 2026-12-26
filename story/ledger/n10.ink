// Examine knots for objects first granted on night 10. Rules: see ../ledger.ink header.

=== examine_wristband ===
DIR: A clinic band, cut down with scissors to fit a wrist like a twig. # cam:ledger_close # sfx:paper_crisp
DIR: A stamp. The mother's name. A date in Nurse Ese's square hand. # cam:wristband_date
{ clue_wristband:
    { night >= 11:
        LEDGER: The date on the band is today's now. # sfx:pencil
    }
    -> DONE
}
~ clue_wristband = true
{ night >= 11:
    LEDGER: The band has today's date. It has been in this book since yesterday. # clue:wristband # sfx:pencil
- else:
    LEDGER: The date on the child's band is tomorrow's. # clue:wristband # sfx:pencil
}
-> DONE
