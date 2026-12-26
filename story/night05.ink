// =====================================================================
// NIGHT 5: GATE NINE
// From tomorrow: Boma (BOMA), sacked tomorrow, crossing to hand back her
// uniform. Her letter is dated tomorrow. Tonight's Boma is on shift at the
// gate the whole time: her lamp blinks at ten to twelve, and before dawn
// Tari finds her there, in the uniform.
// Seats: three of Boma, Mama Risi, Tonye, Felix. Dauda stays ashore.
// Nengi is not on the boat: in the clinic (night 4 NOTHING), or sent over
// at dusk in Tonye's uncle's boat (her mother paid for daylight).
// Reads: n04_dawn, town_nengi, town_shop, item_burned_key, n04_mark.
// Sets: n05_*, clue_sack_letter, clue_gate_cracks, clue_eleven_fares,
//       item_old_ledger, dauda_bond (+1 if the player goes to him),
//       the burned key given back at the jetty: trust_risi,
//       n05_key_returned, item_burned_key leaves,
//       dawn PHOTOS: boma_evidence 2, BOMA_SACKED, trust_gate, item_photos
//       dawn LOG:    boma_evidence 1, stays operator, trust_gate, item_gate_log
//       dawn QUIET:  BOMA_KEYS, nothing else.
// The before-dawn choice is made in the gatehouse of Gate Nine, with
// tonight's Boma. Then the Old Jetty, where Dauda hands over the old book.
// =====================================================================

INCLUDE state.ink
INCLUDE ledger.ink

~ begin_night(5)
-> recap

=== function on_board(who) ===
~ return has_seat(n05_seat1, n05_seat2, n05_seat3, who)

=== function seats_taken() ===
~ return seats_used(n05_seat1, n05_seat2, n05_seat3)

=== function in_clinic() ===
~ return town_nengi == NENGI_CLINIC

// ---------------------------------------------------------------------
// The radio tells last night back. Sets nothing.
// ---------------------------------------------------------------------
=== recap ===
SUNNY: Midnight Sunny, Radio Kelewe. Eleven thirty-five. # phase:recap # save:recap # cam:black # radio:on # radio
{
- n04_dawn == N04_NOTHING:
    SUNNY: Kelewe. Before light this morning, a child went into the water at Gate Nine. # radio
    SUNNY: The gate men got her out. Nurse Ese has her. She is breathing, and she is arguing. # radio
    SUNNY: Nine years old. Rubber boots. One boot is still in the river. # radio # beat
    SUNNY: No dedications tonight. Only music, small small. # radio
- n04_dawn == N04_CARRY:
    SUNNY: Gist from the gate road. One a.m., a ferry pilot, carrying a food flask. # radio
    SUNNY: Tari, is Patience doing delivery now? Send me rice. # radio
- n04_dawn == N04_WARN_BOMA:
    SUNNY: Small news. The operator at Gate Nine now collects her dinner at the bottom of the walkway. # radio
    SUNNY: And a rope is tied where that rail used to be. I hear somebody shouted. # radio
- n04_dawn == N04_KEEP_NENGI:
    SUNNY: Lost and found. One girl, nine years, loud boots, found sleeping at the ticket booth. # radio
    SUNNY: Returned to her mother at first light. The mother was not smiling. Tari, greet your ears. # radio
- else:
    SUNNY: A quiet day. I have no gist. That one worries me more. # radio
}
SUNNY: Water: third step, second night. Gate Nine says normal. Today they said it twice. # radio
TITLE: Gate Nine # card:night
-> jetty

// ---------------------------------------------------------------------
=== jetty ===
DIR: The Old Jetty. The water has not left the third step. Upstream, the gate lamps in their row. # phase:jetty # save:jetty # cam:jetty_wide # clock:2335 # route:0
{ in_clinic():
    DIR: Up the bank the clinic window is lit, late. Nobody runs down the planks tonight. # cam:clinic_window # beat
- else:
    DIR: Tari looks up the planks twice. No boots. The engine box is empty. # look:tari:planks # beat
}
-> hub

= hub
+ [The woman by the last post # hotspot:boma]
    -> look_boma
+ [Mama Risi, on the bench # hotspot:risi]
    -> look_risi
+ [Tonye, with a jerrycan # hotspot:tonye]
    -> look_tonye
+ [Felix, with a roll of paper # hotspot:felix]
    -> look_felix
+ {not look_dauda} [Dauda, at the ticket window # hotspot:dauda]
    -> look_dauda
+ {seats_taken() == 3} [Ring the bell # hotspot:bell]
    -> boarding

// ---- Boma: from tomorrow ----
= look_boma
{ not seen_boma:
    -> seen_boma
}
-> ask_boma

= seen_boma
DIR: A woman by the last post, in house clothes. A folded uniform in a nylon bag. A ring of keys. # look:tari:boma # cam:close:boma # music:boma
DIR: She unfolds one sheet of paper, folds it, unfolds it again. # act:boma:fold_letter # sfx:paper_fold
{
- n04_dawn == N04_CARRY:
    BOMA: You are the one who carried my flask. Tonight, carry me.
- n04_dawn == N04_WARN_BOMA:
    BOMA: The pilot who shouts at gates. I need your boat.
- n04_dawn == N04_KEEP_NENGI:
    BOMA: You. You kept my child a whole night. Now I need the boat.
- n04_dawn == N04_NOTHING:
    BOMA: You are Tari. She talks about your engine box. Even now.
- else:
    BOMA: You are the pilot. I need the Far Shore tonight.
}
* [You're not at the gate tonight?]
    TARI: You're not at the gate tonight?
    BOMA: Not tonight. Not any night. They want the uniform back by morning.
* [What is the paper?]
    TARI: What is the paper?
    BOMA: My thank-you. Twelve years on that board, and one page.
    DIR: She holds it out. A letterhead. A stamp. A typed date. # act:boma:show_letter # look:tari:letter # cam:close:letter
    ~ clue_sack_letter = true
    LEDGER: Boma's letter of dismissal. The date typed on it is tomorrow's. # clue:sack_letter # sfx:pencil
* [(Say nothing.) # silence]
    DIR: Tari looks at the folded uniform. # look:tari:uniform # beat
    BOMA: Yes. Look well. It is going back where it came from.
-
DIR: Upstream, the gate lamps burn in their row. Somebody is keeping them. # look:tari:gate # cam:upstream
-> ask_boma

= ask_boma
+ {not on_board(BOMA) && seats_taken() < 3} [Give her a seat # seat:boma]
    ~ take_seat(n05_seat1, n05_seat2, n05_seat3, BOMA)
+ {on_board(BOMA)} [Ask her to wait # unseat:boma]
    ~ leave_seat(n05_seat1, n05_seat2, n05_seat3, BOMA)
+ [Look at somebody else # go:back]
- -> hub

// ---- Mama Risi: the burned key can go back to her here, seated or not ----
= look_risi
{ not seen_risi:
    -> seen_risi
}
-> ask_risi

= seen_risi
{ town_shop == SHOP_BURNED:
    DIR: Mama Risi on the bench, a tray tied up in cloth. Up the bank, her corner is dark. # look:tari:risi # cam:close:risi
    MAMA RISI: Tari. Uphill by the school now. My customers arrive already tired.
- else:
    DIR: Mama Risi on the bench, basket covered. Up the bank, her shop lamp burns. # look:tari:risi # cam:close:risi
    MAMA RISI: Tari! Are you carrying people tonight, or only looking at them?
}
* [How is business?]
    TARI: How is business?
    { town_shop == SHOP_BURNED:
        MAMA RISI: Uphill they buy more and greet less. I count the money and miss the water.
    - else:
        MAMA RISI: The resort people have discovered pepper. I am suffering them.
    }
* [That woman by the post.]
    TARI: That woman by the post.
    MAMA RISI: Boma. Gate Nine. Twelve years, she has not sat on this jetty at night.
    MAMA RISI: Don't ask her anything. Ask me. I will know by morning.
* [(Say nothing.) # silence]
    DIR: Tari sits down on the bench beside her for a moment. # act:tari:sit_bench # beat
    MAMA RISI: Sit, sit. The boat will not run away. You are the one who drives it.
- -> ask_risi

= ask_risi
+ {item_burned_key} [Give her the burned key # ask:burned_key]
    ~ item_burned_key = false
    ~ n05_key_returned = true
    ~ trust_risi = true
    DIR: Tari takes the blistered key from the ledger pocket and holds it out. # act:tari:offer_key # drop:burned_key # sfx:key_scrape
    TARI: You left this on my seat. Three nights ago.
    { town_shop == SHOP_BURNED:
        DIR: She takes a burned key from her wrapper and lays the two side by side. The same burn. # act:risi:compare_keys # beat
        MAMA RISI: I dug mine out of the ash myself. So what is this one?
    - else:
        DIR: She takes her own key from her wrapper and lays the two side by side. The same teeth. # act:risi:compare_keys # beat
        MAMA RISI: Mine is here. Clean. So whose fire is on this one?
    }
    TARI: I don't know yet.
    MAMA RISI: You don't know, and still you kept it for me. # beat
    MAMA RISI: When you know, tell me first. Before Sunny. I will listen.
+ {not on_board(RISI) && seats_taken() < 3} [Give her a seat # seat:risi]
    ~ take_seat(n05_seat1, n05_seat2, n05_seat3, RISI)
+ {on_board(RISI)} [Ask her to wait # unseat:risi]
    ~ leave_seat(n05_seat1, n05_seat2, n05_seat3, RISI)
+ [Look at somebody else # go:back]
- -> hub

// ---- Tonye: a wrapped thumb (a propeller pin) ----
= look_tonye
{ not seen_tonye:
    -> seen_tonye
}
-> ask_tonye

= seen_tonye
DIR: Tonye, seventeen, a jerrycan at his feet, one thumb wrapped in a strip of cloth. # look:tari:tonye # cam:close:tonye
TONYE: Evening, Tari. Uncle's boat drank everything today. I am carrying its breakfast.
* [What happened to the thumb?]
    TARI: What happened to the thumb?
    TONYE: Propeller pin. It bit me this evening. The boat is fine, thank you for asking.
* {not in_clinic()} [Did the small one cross with you?]
    TARI: Did the small one cross with you?
    TONYE: At dusk. Her mother sent money for daylight. She steered. I allowed it one minute.
    TONYE: She said tell the pilot the engine box is reserved.
* {in_clinic()} [They say you carried her over.]
    TARI: They say you carried her over.
    TONYE: Uncle's boat. I have never gone that fast. She held my shirt the whole way. # beat
    TONYE: She asked if the pilot was annoyed. I said nobody is annoyed.
* [(Say nothing.) # silence]
    DIR: Tari looks at the wrapped thumb. # look:tari:tonye.thumb # beat
    TONYE: It's nothing. A pin. Don't write "bandage". Write "fashion".
- -> ask_tonye

= ask_tonye
+ {not on_board(TONYE) && seats_taken() < 3} [Give him a seat # seat:tonye]
    ~ take_seat(n05_seat1, n05_seat2, n05_seat3, TONYE)
+ {on_board(TONYE)} [Ask him to wait # unseat:tonye]
    ~ leave_seat(n05_seat1, n05_seat2, n05_seat3, TONYE)
+ [Look at somebody else # go:back]
- -> hub

// ---- Felix: next year's calendars (the resort prints everything early) ----
= look_felix
{ not seen_felix:
    -> seen_felix
}
-> ask_felix

= seen_felix
DIR: Felix in uniform, a roll of wall calendars under one arm, tied with ribbon. # look:tari:felix # cam:close:felix
FELIX: Evening, Pilot. Please, these must not get wet. Next year's calendars.
* [Next year's? Already?]
    TARI: Next year's? Already?
    FELIX: Opening night gift. Every month is a photo of the beach. Dry sand in all twelve.
* [You know the woman by the post?]
    TARI: You know the woman by the post?
    FELIX: The gate woman. Please, I only guard a fence. Whatever happened, I was at the fence.
* [(Say nothing.) # silence]
    DIR: Tari reads the year printed on the top calendar. # look:tari:calendar # beat
    FELIX: It is not a mistake. Oga prints everything early. Even the thank-you cards.
- -> ask_felix

= ask_felix
+ {not on_board(FELIX) && seats_taken() < 3} [Give him a seat # seat:felix]
    ~ take_seat(n05_seat1, n05_seat2, n05_seat3, FELIX)
+ {on_board(FELIX)} [Ask him to wait # unseat:felix]
    ~ leave_seat(n05_seat1, n05_seat2, n05_seat3, FELIX)
+ [Look at somebody else # go:back]
- -> hub

// ---- Dauda: stays ashore. The night's small moment with him. ----
= look_dauda
DIR: Dauda at his window, not counting anything. He is watching the woman by the post. # look:tari:dauda # look:dauda:boma # cam:close:dauda
DAUDA: Boma bought a ticket. Twelve years, I never sold her one at night.
~ bond_dauda()
* [She says they sacked her.]
    TARI: She says they sacked her.
    DAUDA: Today? I watched her go up to her shift at five. In that uniform. # beat
    DAUDA: I am getting old. Don't mind me.
* [You look tired.]
    TARI: You look tired.
    DAUDA: I look like a man whose jetty is drowning one step at a time.
    DAUDA: Find me after the crossing. I have a thing to show you.
* [(Say nothing.) # silence]
    DIR: Tari stands at the window with him. They both watch the row of lamps upstream. # look:tari:gate # beat:long
    DAUDA: Somebody is on that gate. So who is on my jetty? # beat
    DAUDA: Go. Ring your bell.
- -> hub

// ---------------------------------------------------------------------
=== boarding ===
~ n05_carried = on_board(BOMA)
DIR: Tari rings the bell. Twice. # phase:boarding # save:boarding # sfx:bell_twice # cam:seats
{ on_board(RISI):
    MAMA RISI: Hold my hand. Not the food, my hand. The food can swim. # act:risi:board
    LEDGER: M. Risi. One ticket. One {town_shop == SHOP_BURNED:tray|basket}. # fare:risi # sfx:pencil
- else:
    MAMA RISI: You are leaving me? Me? Fine. The fish will hear of this.
}
{ on_board(TONYE):
    TONYE: The jerrycan sits with me. It is family. # act:tonye:board
    LEDGER: Tonye. One ticket. One jerrycan. One wrapped thumb. # fare:tonye # sfx:pencil
- else:
    TONYE: No wahala. I will sleep in Uncle's boat. It owes me.
}
{ on_board(FELIX):
    FELIX: Permission to board with calendars. # act:felix:board
    LEDGER: Felix, resort guard. One ticket. Next year's calendars, printed early. # fare:felix # sfx:pencil
- else:
    FELIX: No problem, Pilot. I will guard the jetty. Again.
}
{ on_board(BOMA):
    DIR: Boma steps down last and sits where she can see upstream. The bag stays on her knees. # act:boma:board
    LEDGER: Boma, of Gate Nine. One ticket. A uniform, folded. # fare:boma # sfx:pencil
- else:
    DIR: Boma does not argue. She sits down on the last post with the bag on her knees. # act:boma:sit_post
    BOMA: Go. The uniform can wait for morning.
    BOMA: Pier four. If anybody asks you. It is pier four.
}
DIR: Tari lifts the rope off the post, and waits a moment longer than the rope needs. # act:tari:lift_rope # sfx:engine_start # beat
-> crossing

// ---------------------------------------------------------------------
=== crossing ===
DIR: Patience leaves the jetty. No boots on the planks. The engine box rides empty. # phase:crossing # save:crossing # do:cast_off # route:5 # clock:2340 # cam:helm
{ in_clinic():
    SUNNY: Eleven forty. Patience is out. Go gently tonight, Tari. # radio # music:sunny
- else:
    SUNNY: Eleven forty. Patience is out. Nobody running tonight? Then I have no gist. # radio # music:sunny
}
SUNNY: This next one is from Water Authority, so I am reading it straight. # radio
SUNNY: "Gate Nine is operating normally. The public should ignore rumours." End of reading. # radio
{ on_board(RISI):
    MAMA RISI: "Ignore rumours." When they say ignore, I start packing. # losable
}
{ on_board(FELIX):
    FELIX: Pilot, please. Where is the small one with the boots? The box looks somehow. # look:felix:engine_box # route:12
    { in_clinic():
        TARI: At the clinic.
        FELIX: Ah. Sorry. Sorry o.
    - else:
        TARI: She crossed at dusk.
        FELIX: Good. A box should have its owner.
    }
}
{ on_board(TONYE):
    TONYE: Tari, this engine. Uncle says he will buy it the day you are tired. # route:16
    TARI: Tell him I am never tired.
    { on_board(RISI):
        MAMA RISI: That is the father talking. # losable
    }
}
{ on_board(RISI):
    { n05_key_returned:
        DIR: Mama Risi turns two keys over in her lap, like a woman checking her change. # act:risi:turn_keys # cam:close:risi
        MAMA RISI: Two keys, one door. Tari, this your boat is giving people extra.
    - else:
        MAMA RISI: Tari. Four nights, and you have not asked after my waist. I am counting.
        TARI: How is the waist, Mama?
        MAMA RISI: Don't ask me now. You have spoiled it.
    }
}
{ n05_carried:
    -> boma_talk
}
-> boma_absent

// ---- Boma aboard. The letter, the cracks and the locker are never losable. ----
= boma_talk
DIR: Boma has not looked at anybody. She watches the row of lamps upstream. # cam:close:boma # look:boma:gate # route:22 # clock:2344 # music:boma
{ on_board(FELIX):
    BOMA: That uniform. Resort.
    FELIX: Please, madam. I only guard a fence.
    BOMA: Everybody only guards a fence.
}
BOMA: Twelve years I have read that river every hour. Today they read me one page.
{
- n04_dawn == N04_CARRY:
    BOMA: "Unauthorised person on the walkway." That is you, with my flask.
- n04_dawn == N04_WARN_BOMA:
    BOMA: "Absent from the board, four minutes nightly." I told you they would write it.
- n04_dawn == N04_KEEP_NENGI:
    BOMA: "Private calls on the gate telephone." One call. One night. My own child.
- n04_dawn == N04_NOTHING:
    BOMA: "Negligence. A minor on the walkway." My own child, and they typed it like that. # beat
- else:
    BOMA: "Conduct." One word. They did not even dress it.
}
BOMA: If not that, another thing. The page was ready before the reason.
* [And the real reason?]
    TARI: And the real reason?
    BOMA: I wrote down what I saw. That is all. I wrote it down.
* [Look at the letter again.]
    DIR: Tari reads the page over her arm. The stamp. The typed date. # look:tari:letter # cam:close:letter
    { not clue_sack_letter:
        ~ clue_sack_letter = true
        LEDGER: Boma's letter of dismissal. The date typed on it is tomorrow's. # clue:sack_letter # sfx:pencil
    }
    BOMA: Read it. It will not change. I have tried.
* [(Say nothing.) # silence]
    DIR: Tari holds the boat level and lets her talk to the lamps. # beat
    BOMA: You don't say sorry. Good. All day, sorry. Nobody said "show me".
-
BOMA: Pier four. A crack I can put my hand inside. Last month it took one finger. # act:boma:show_hand # route:32
BOMA: It weeps when the river leans. I photographed it. I wrote it in the log, every night.
~ clue_gate_cracks = true
LEDGER: Boma: pier four of the gate is cracked. One finger wide last month. A hand now. # clue:gate_cracks # sfx:pencil
BOMA: They emptied my locker this afternoon. The photographs first. # beat
{ smooth():
    -> boma_opens
}
-> boma_quiet

= boma_opens
BOMA: I should have copied that log. By now it says normal in another person's handwriting. # act:boma:soften # route:38
BOMA: Or shut my mouth. The quiet ones get the master key. I have watched it happen.
{ in_clinic():
    BOMA: Nengi asked me if the gate is sick. From that clinic bed. I told her no. Twice.
- else:
    BOMA: Nengi asked me if the gate is sick. I told her no. I told her twice.
}
* [She counts. She told me.]
    TARI: She counts how many times. She told me.
    BOMA: That child tells the ferry everything. # act:boma:almost_smile
* [You did right to write it.]
    TARI: You did right to write it.
    BOMA: Right does not hold a river. Keys do.
* [(Say nothing.) # silence]
    DIR: Tari looks at the empty engine box. # look:tari:engine_box # beat:long
    BOMA: Yes. I also keep looking there. # look:boma:engine_box
- -> lamp

= boma_quiet
BOMA: Hold your boat, pilot. I have had enough of things that shake. # act:boma:grip_bag # route:38
DIR: She closes the keys in her fist and says no more. # beat
-> lamp

// ---- Boma left on the jetty. Risi, Tonye and Felix are all aboard. ----
= boma_absent
MAMA RISI: You left Boma on that post. Boma! Something has happened at that gate. # route:22 # clock:2344
TONYE: She had the uniform in a nylon. Folded. Like when my uncle left the police.
FELIX: Please, I heard nothing at the resort. But Oga's manager was laughing today.
* {clue_sack_letter} [Her letter had tomorrow's date.]
    TARI: Her letter had tomorrow's date on it.
    FELIX: Oga's people print everything early. Look at my calendars.
    MAMA RISI: Calendar is not sack letter, Felix.
* {not clue_sack_letter} [What was that paper?]
    TARI: What was that paper she was folding?
    MAMA RISI: Paper with a stamp, at night. It is never good news. Nobody stamps good news.
* [She said pier four.]
    TARI: She said pier four. Twice.
    TONYE: Pier four is the deep side. Uncle will not fish near it. He says the wall sweats.
* [(Say nothing.) # silence]
    DIR: Tari looks upstream at the row of lamps. # look:tari:gate # beat:long
    MAMA RISI: You are counting those lamps. Count well. Somebody is keeping them.
- -> lamp

// ---- Ten to twelve: tonight's Boma blinks the gate lamp, as every night. ----
= lamp
DIR: Upstream, one lamp at the gate goes dark. Then on. Dark. Then on. # cam:upstream # show:gate_lamp_blink # route:48 # clock:2350 # beat
{ n05_carried:
    -> boma_sees
}
TONYE: That is Boma. Ten to twelve, two blinks. For the small one.
TARI: Boma is on the jetty.
MAMA RISI: Then who is blinking? # beat:long
MAMA RISI: Nobody answer me. I don't want to know it at night.
-> radio_two

= boma_sees
DIR: Boma is on her feet. The bag slides off her knees. # act:boma:stand # sfx:keys_fall
BOMA: Who is that? That is my lamp. That is how I do it.
* [Somebody is on your board.]
    TARI: Somebody is on your board.
    BOMA: Already? They said next week. And who knows two blinks?
* [Sit down. The boat is small.]
    TARI: Sit down. The boat is small.
    BOMA: Two blinks. Ten to twelve. I taught that to nobody.
* [(Say nothing.) # silence]
    DIR: Tari keeps the bow steady and lets her look. # beat
    BOMA: Nobody knows that signal. Only me and one small girl.
-
DIR: She sits. She folds the letter very small and does not speak again. # act:boma:sit # music:none # beat:long
-> radio_two

= radio_two
SUNNY: Water report. I have read it already. I will not read it three times. # radio # route:60 # clock:2354
{ in_clinic():
    SUNNY: For one small girl at the clinic: a song, played softly. Nurse says softly. # radio
- else:
    SUNNY: For everybody still awake on water: one song. # radio
}
DIR: Ahead, the fog. The same wall in the same place. # cam:bow # route:68 # sfx:engine_muffle
SUNNY: The time is eleven fifty-eight. Kelewe, if you live near the river, li— # radio # clock:2358
-> fog

// ---------------------------------------------------------------------
=== fog ===
SOUND: The radio stops. No hiss. # phase:fog # save:fog # radio:cut # do:enter_fog # route:72 # music:none
{ on_board(RISI):
    MAMA RISI: Every night, this same spot. I have stopped blaming the mast.
}
DIR: The ledger, open on Tari's knee. Three fares. The pencil. # do:open_ledger # cam:ledger
* {on_board(BOMA)} [Boma # mark:boma]
    ~ n05_mark = BOMA
    ~ n05_right = true
    DIR: A small mark beside Boma. She is still facing upstream, though the fog has taken the lamps. # sfx:pencil # look:boma:fog
    DIR: She does not ask what was written. # beat
* {on_board(RISI)} [Mama Risi # mark:risi]
    ~ n05_mark = RISI
    DIR: A small mark beside her name. # sfx:pencil
    MAMA RISI: You are writing me? Write that I paid. Dauda forgets.
* {on_board(TONYE)} [Tonye # mark:tonye]
    ~ n05_mark = TONYE
    DIR: A small mark beside the boy. # sfx:pencil
    TONYE: Is that a mark? For what?
    TARI: I'm still finding out.
    TONYE: If it is for the thumb, I told you. Fashion.
* {on_board(FELIX)} [Felix # mark:felix]
    ~ n05_mark = FELIX
    DIR: A small mark beside the guard. # sfx:pencil
    { n04_mark == FELIX:
        FELIX: Again? Pilot, please. Two nights. What have I done?
    - else:
        FELIX: Please, what is that? I paid.
    }
* [Leave the page as it is # mark:none]
    DIR: Tari closes the book on the pencil. Nobody asks. Tonight nobody asks anything. # sfx:book_close
-
DIR: The engine sounds far off. There is no child aboard to count. # cam:wide_fog # look:tari:engine_box # beat:long
TARI: Ninety-nine. One hundred.
DIR: The fog ends like a curtain. The Far Shore lights are close. # do:leave_fog # route:88 # cam:bow
SUNNY: —and that is all I am allowed to say. Goodnight. # radio:on # radio
-> shore

// ---------------------------------------------------------------------
=== shore ===
DIR: The Far Shore landing. Wet steps, the new lamp. To the left, the gate road. # phase:shore # save:shore # do:dock # route:100 # cam:landing
{ on_board(RISI):
    MAMA RISI: Land. Thank God. Somebody young, carry this. # act:risi:leave
}
{ on_board(TONYE):
    TONYE: Me. I am the young. Goodnight, Tari. # act:tonye:leave
}
{ on_board(FELIX):
    FELIX: Dry. All twelve months. Thank you, Pilot. # act:felix:leave
}
{ n05_carried:
    DIR: Boma climbs out with the bag. She stands at the foot of the gate road and does not take it. # act:boma:leave # cam:close:boma
    BOMA: If you ever pass that locker before they do— # beat
    BOMA: Forget it. It is done. Thank you for the boat.
    DIR: She goes up the resort road, to the Authority office. She does not look towards the gate. # act:boma:walk_resort_road # beat
- else:
    DIR: Nobody gets off for the gate road. Upstream, the lamps burn in their row. # cam:upstream # beat
}
-> dawn

// ---------------------------------------------------------------------
// One action, in the gatehouse, with tonight's Boma. All three are offered
// whatever was seated or marked.
// ---------------------------------------------------------------------
=== dawn ===
DIR: Gate Nine, one in the morning. Tari crosses the iron walkway alone. Under it, the river leans. # phase:dawn # save:dawn # route:100 # clock:0110 # cam:walkway # sfx:river_press
DIR: The gatehouse. A board of dials, a log book, a row of lockers. A woman in uniform at the desk. # cam:gatehouse
DIR: The same woman. The uniform is on her back, not folded in a bag. # look:tari:boma # cam:close:boma # beat:long
{
- n04_dawn == N04_CARRY:
    BOMA: The flask carrier. It is one o'clock. I have eaten.
- n04_dawn == N04_WARN_BOMA:
    BOMA: You again. The rope is holding. What now?
- n04_dawn == N04_KEEP_NENGI:
    BOMA: You. Have you come to keep me too?
- n04_dawn == N04_NOTHING:
    BOMA: You are the ferry. She said you waited for her. She liked that.
- else:
    BOMA: Who are you? This is not a place for visitors.
}
{ not n05_carried:
    TARI: I left you on the jetty. Two hours ago.
    BOMA: You left somebody. I have been on this board since five.
}
{ in_clinic():
    DIR: On the desk, one small rubber boot, set to dry beside the lamp. # show:one_boot # look:tari:boot # beat
- else:
    DIR: On the bench, Nengi sleeps in her boots, the whistle in her fist. # show:nengi_asleep # look:tari:nengi # beat
}
TARI: Pier four. A crack you can put your hand in.
BOMA: Who told you that? # act:boma:stand # beat
TARI: Somebody who knows your locker.
DIR: She unlocks it. An envelope of photographs. Under it a report, signed, not yet sent. # act:boma:open_locker # sfx:locker # cam:close:locker
BOMA: It goes to the Authority in the morning. With these. Then they must act.
TARI: Or they empty the locker and type one page.
BOMA: I have thought of that. I think of it every hour. # beat
+ [Hide the photographs on the boat # dawn:photos]
    -> photos
+ [Copy the log. Hold the report # dawn:log]
    -> log
+ [Ask her to stay quiet # dawn:quiet]
    -> quiet

= photos
~ n05_dawn = N05_PHOTOS
~ boma_evidence = 2
~ boma_job = BOMA_SACKED
~ trust_gate = true
TARI: Send the report. But the photographs cross with me. Nobody can empty a boat.
BOMA: And when they sack me for a report with no pictures?
TARI: Then the pictures are still somewhere.
BOMA: And this board is empty. Nobody here who knows its moods. You understand that? # beat
DIR: She puts the envelope in Tari's hands and shuts the locker on nothing. # act:boma:give_photos # sfx:locker
~ item_photos = true
LEDGER: Boma's photographs of pier four. Hidden under the seat boards. # item:photos # sfx:pencil
-> home

= log
~ n05_dawn = N05_LOG
{ boma_evidence < 1:
    ~ boma_evidence = 1
}
~ trust_gate = true
TARI: Don't send it. Not yet. Let me copy the log. Every true number.
BOMA: And I sit here signing "normal" on top of a crack?
TARI: You sit here. That is the point.
DIR: Tari copies the page into the back of the ledger. Hour by hour, the river climbing. # act:tari:copy_log # sfx:pencil # beat:long
BOMA: My handwriting was better. # beat
BOMA: Keep it dry. If that page drowns, I lied for nothing.
~ item_gate_log = true
LEDGER: Gate Nine log, one page, copied by hand. The true readings. # item:gate_log # sfx:pencil
-> home

= quiet
~ n05_dawn = N05_QUIET
~ boma_job = BOMA_KEYS
TARI: Send nothing. Say nothing. Stay where your hands can reach that wheel.
BOMA: You are asking me to lie to a whole town.
TARI: I am asking you to be here.
{ in_clinic():
    DIR: She looks at the small boot on the desk. A long time. # look:boma:boot # beat:long
- else:
    DIR: She looks at the child asleep on the bench. A long time. # look:boma:nengi # beat:long
}
BOMA: The quiet ones get the master key. I have watched it happen.
DIR: She locks the photographs back in and turns the report face down. # act:boma:lock_locker # sfx:locker
BOMA: Go. Before I hear myself.
-> home

// ---- The Old Jetty. Dauda has kept the book for twenty-two years. ----
= home
DIR: The Old Jetty, before light. Dauda waits at the booth with something wrapped in an old rice sack. # cam:booth # route:0 # clock:0400 # music:dauda
DAUDA: Third step, two nights. That year, it sat there one week.
DAUDA: You asked me what he marked in the fog. I did not know. I still don't.
DAUDA: But I kept his book. Twenty-two years, under the ticket rolls. # act:dauda:unwrap_book # sfx:sack_rustle
TARI: You never told me.
DAUDA: You never opened a book in the fog before. Now you do. # beat
DAUDA: Read it when I have gone. I don't want to watch your face.
-> lastbeat

// ---------------------------------------------------------------------
=== lastbeat ===
DIR: Tari alone on Patience, the old ledger open under the lamp. The same ruled columns. # phase:lastbeat # save:lastbeat # cam:ledger_close # music:none
~ item_old_ledger = true
LEDGER: 1. One fare too many. I did not see him board. # hand:preye # item:old_ledger
LEDGER: 2. One too many again. This one knew my name. # hand:preye
DIR: The list runs down the page in his hand. One line a night. Tari counts them twice. # act:tari:count_lines # beat
LEDGER: 11. One too many. I know this one. # hand:preye # beat
~ clue_eleven_fares = true
LEDGER: Eleven strange fares in a row. Twenty-two years ago. # clue:eleven_fares # sfx:pencil
DIR: Under the eleventh, one more number in his hand. Nothing written after it. # cam:ledger_close # beat
LEDGER: 12. # hand:preye # beat:long
TITLE: The Same Woman # card:next
-> END
