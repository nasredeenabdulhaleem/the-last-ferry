// =====================================================================
// NIGHT 8: THE MAN WHO OWNED THE FAR SHORE
// From tomorrow: Mr Wariso, soaked, one shoe, on a dry night. He has been
// to Gate Nine (tomorrow, in the storm) and must get back to his guests.
// Tonight's Wariso is on his balcony across the water, giving the toast.
// Waiting: Wariso, Felix, Papa Ebi, Corper Zainab (three seats), and Dauda
// at the booth (not a passenger).
// Reads:  town_radio, n07_carried, n07_mark, n07_dawn (recap,
//         radio voice), boma_job (dawn WATCH).
// Sets:   n08_*, wariso_state, item_watch (always, at boarding; leaves on
//         WATCH), item_recording + proof_wariso (RECORD), boma_job SACKED ->
//         OPERATOR (WATCH), clue_one_shoe, clue_balcony, clue_small_one,
//         dauda_bond (+1, on looking at Dauda).
// Routes: proof_wariso first route (RECORD) and the start of the second
//         (WATCH -> WARISO_SHAKEN). The gate: WATCH gives a sacked Boma her
//         post back. All three actions are offered whoever sat and whatever
//         was marked.
// If he is left on the jetty: he leaves the watch as a deposit and waits on
// the bench; the crossing becomes the town's view of him (Felix's wages,
// the staff's gift), and the dawn is the same three actions.
// The recorder is Sunny's, sent down with Dauda at the top of the jetty, so
// it is on the boat on every route.
// Tag ids: "wariso" is the man from tomorrow; "wariso_tonight" is the man
// on the balcony.
// =====================================================================

INCLUDE state.ink
INCLUDE ledger.ink

~ begin_night(8)
-> recap

=== function on_board(who) ===
~ return has_seat(n08_seat1, n08_seat2, n08_seat3, who)

=== function seats_taken() ===
~ return seats_used(n08_seat1, n08_seat2, n08_seat3)

// ---------------------------------------------------------------------
// The radio tells night 7 back. Three voices, by what was done to Sunny.
// Sets nothing.
// ---------------------------------------------------------------------
=== recap ===
{ town_radio == RADIO_STRANGER:
    ANNOUNCER: This is Radio Kelewe. The time is eleven thirty-five. # phase:recap # save:recap # cam:black # radio:on # radio
    ANNOUNCER: Mr Sunny is on leave. Listeners will disregard last night's programme. # radio
    ANNOUNCER: Gate Nine is normal. The river is normal. # radio # beat
    { n07_carried:
        ANNOUNCER: No member of staff was on any ferry last night. Four passengers crossed. # radio
    - else:
        ANNOUNCER: No member of staff waited at any jetty last night. # radio
    }
    ANNOUNCER: Tonight Far Shore Resort opens. Where the sand is always dry. # radio
    ANNOUNCER: The last ferry, Prudence, leaves at eleven-fourteen. The pilot is Captain Preye. # radio # beat:long
- else:
    { town_radio == RADIO_PIRATE:
        SOUND: Hiss. A dial turning. Then a voice, thin, very close to the microphone. # phase:recap # save:recap # cam:black # radio:on # radio:static # sfx:radio_tuning
        SUNNY: If you can hear me, you are on the wrong side of the dial. Stay there. # radio
        SUNNY: Still Midnight Sunny. From a place I will not describe. # radio
    - else:
        SUNNY: Eleven thirty-five in Kelewe, and this is still Midnight Sunny. Still. # phase:recap # save:recap # cam:black # radio:on # radio
    }
    { n07_carried:
        SUNNY: They say a man crossed on Patience last night with my exact voice. # radio
    - else:
        SUNNY: They say a man with my voice waited at the jetty. The boat left him. # radio
    }
    SUNNY: I was in my chair. Ask the chair. # radio
    { n07_mark == SUNNY:
        SUNNY: They say the pilot marked his name in the book. I am flattered. I think. # radio
    }
    { n07_mark == NOBODY:
        SUNNY: They say the pilot's book stayed clean. Good. Don't write me down. # radio
    }
    { n07_mark != SUNNY && n07_mark != NOBODY:
        SUNNY: They say the pilot marked another name. Good. Leave mine. # radio
    }
    { town_radio == RADIO_PIRATE:
        SUNNY: The big station has a new voice. Very clean. Ask him for the time. # radio
        SUNNY: Ask me for the water. # radio # beat
        SUNNY: Tonight the resort opens. Lanterns, small chops, big men. # radio
    - else:
        { n07_dawn == N07_WAIT:
            SUNNY: Somebody told me: wait for paper. So tonight I read only paper. # radio
        }
        SUNNY: On paper: Far Shore Resort opens tonight. Lanterns, small chops, big men. # radio
        SUNNY: On paper: Gate Nine says normal. # radio # beat
    }
    SUNNY: Patience leaves in five minutes. Tari, I am not on your boat. I checked. # radio
}
TITLE: The Man Who Owned the Far Shore # card:night
-> jetty

// ---------------------------------------------------------------------
=== jetty ===
DIR: The Old Jetty. A dry night, no wind, every star out. Water at the fifth step. # phase:jetty # save:jetty # cam:jetty_wide # clock:2335 # route:0
DIR: Across the lagoon the resort is lit from top to bottom. Music comes thin over the water. # cam:far_shore_lights # sfx:party_far
DIR: Dauda comes down from the booth and sets a small tape recorder on the ledger. One red button. # act:dauda:give_recorder # show:recorder
{
- town_radio == RADIO_STRANGER:
    DAUDA: From Sunny. They took his microphone. This one they did not find.
- town_radio == RADIO_PIRATE:
    DAUDA: From Sunny. Don't ask me where I saw him.
- else:
    DAUDA: From Sunny. He says he is waiting for paper, and tape is also paper.
}
DAUDA: If anybody talks on that boat tonight, press the red one.
DAUDA: Talks about what, don't ask me. I sell tickets. # act:dauda:back_to_booth
-> hub

= hub
+ {not look_dauda} [Dauda, back in the booth # hotspot:dauda]
    -> look_dauda
+ [The wet man under the lamp # hotspot:wariso]
    -> look_wariso
+ [Felix, in his guard's uniform # hotspot:felix]
    -> look_felix
+ [Papa Ebi, with his cooler # hotspot:ebi]
    -> look_ebi
+ [Corper Zainab, holding a sandal # hotspot:zainab]
    -> look_zainab
+ {seats_taken() == 3} [Ring the bell # hotspot:bell]
    -> boarding

= look_dauda
DIR: Dauda leans in the booth window, chin on his fist, watching the resort lights. # look:tari:dauda # cam:close:dauda
DAUDA: Opening night. They invited the commissioner. They did not invite the man they owe.
~ bond_dauda()
* [They still owe the booth?]
    TARI: They still owe the booth?
    DAUDA: Four weeks. I have stopped counting. I count it every morning.
* [Cross with me. Collect it there.]
    TARI: Cross with me. Collect it in front of the commissioner.
    DAUDA: And spoil their party? I am not wicked. I am only owed.
* [(Say nothing.) # silence]
    DIR: Tari leans on the booth beside him. They watch the lights together. # beat:long
    DAUDA: Your father would have charged them double tonight. Then crossed them free.
- -> hub

= look_wariso
{ not seen_wariso:
    -> seen_wariso
}
-> ask_wariso

= seen_wariso
DIR: A big man in a good suit, standing very straight under the lamp. Water runs off his cuffs. # look:tari:wariso # cam:close:wariso
DIR: One foot in a polished shoe. The other in a wet sock. He leaves one footprint. # look:tari:wariso.feet # sfx:wet_sock_step
~ clue_one_shoe = true
LEDGER: Big man, soaked to the collar. One shoe. It has not rained. # clue:one_shoe # sfx:pencil
WARISO: You are the pilot. Good. I must be across before midnight.
WARISO: My wallet is in a car that is now a boat. Take this. # act:wariso:unbuckle_watch
DIR: A heavy steel watch on his palm. There is a bead of water under the glass. # cam:close:watch # beat
-> ask_wariso

= ask_wariso
+ {not on_board(WARISO) && seats_taken() < 3} [Give him a seat # seat:wariso]
    ~ take_seat(n08_seat1, n08_seat2, n08_seat3, WARISO)
+ {on_board(WARISO)} [Ask him to wait # unseat:wariso]
    ~ leave_seat(n08_seat1, n08_seat2, n08_seat3, WARISO)
+ [Look at somebody else # go:back]
- -> hub

= look_felix
{ not seen_felix:
    -> seen_felix
}
-> ask_felix

= seen_felix
DIR: Felix, the resort's night guard. Uniform ironed sharp, torch on his belt, a folded paper in his pocket. # look:tari:felix # cam:close:felix
FELIX: Evening, Tari. Big night. I ironed this uniform twice.
FELIX: Tomorrow's duty paper. I am on the generator house. # act:felix:tap_pocket
DIR: He sees the man under the lamp, and stops. # look:felix:wariso # beat
FELIX: That man resembles my oga. But Oga is on his balcony.
FELIX: Third floor, the long lanterns. I carried the chairs up myself.
-> ask_felix

= ask_felix
+ {not on_board(FELIX) && seats_taken() < 3} [Give him a seat # seat:felix]
    ~ take_seat(n08_seat1, n08_seat2, n08_seat3, FELIX)
+ {on_board(FELIX)} [Ask him to wait # unseat:felix]
    ~ leave_seat(n08_seat1, n08_seat2, n08_seat3, FELIX)
+ [Look at somebody else # go:back]
- -> hub

= look_ebi
{ not seen_ebi:
    -> seen_ebi
}
-> ask_ebi

= seen_ebi
DIR: Papa Ebi on an upturned crate, a cooler between his feet. His trousers are wet to the knee. # look:tari:ebi # cam:close:ebi
DIR: A pool is spreading from under the cooler. Something inside it shifts and clinks. # look:tari:ebi.cooler # sfx:ice_shift
PAPA EBI: Forty kilo of prawns for the big man's party. The ice is finishing.
PAPA EBI: I waded to the canoe for them. Don't look at my trousers.
-> ask_ebi

= ask_ebi
+ {not on_board(EBI) && seats_taken() < 3} [Give him a seat # seat:ebi]
    ~ take_seat(n08_seat1, n08_seat2, n08_seat3, EBI)
+ {on_board(EBI)} [Ask him to wait # unseat:ebi]
    ~ leave_seat(n08_seat1, n08_seat2, n08_seat3, EBI)
+ [Look at somebody else # go:back]
- -> hub

= look_zainab
{ not seen_zainab:
    -> seen_zainab
}
-> ask_zainab

= seen_zainab
DIR: Corper Zainab, exercise books under one arm. One sandal on her foot, the other in her hand. # look:tari:zainab # cam:close:zainab
ZAINAB: The strap cut on the hill. Don't laugh.
TARI: I'm not laughing.
ZAINAB: Your face is laughing. The cobbler is on the Far Shore road. So I hop.
-> ask_zainab

= ask_zainab
+ {not on_board(ZAINAB) && seats_taken() < 3} [Give her a seat # seat:zainab]
    ~ take_seat(n08_seat1, n08_seat2, n08_seat3, ZAINAB)
+ {on_board(ZAINAB)} [Ask her to wait # unseat:zainab]
    ~ leave_seat(n08_seat1, n08_seat2, n08_seat3, ZAINAB)
+ [Look at somebody else # go:back]
- -> hub

// ---------------------------------------------------------------------
=== boarding ===
~ n08_carried = on_board(WARISO)
DIR: Tari rings the bell. Twice. Across the water, the band does not notice. # phase:boarding # save:boarding # sfx:bell_twice # cam:seats
{ on_board(FELIX):
    FELIX: No ticket, Tari. Dauda says deduct it from my salary. # act:felix:board
    TARI: Which salary?
    FELIX: The one that is coming.
    LEDGER: Felix, resort guard. On credit, against a salary that is coming. # fare:felix # sfx:pencil
- else:
    FELIX: It's fine. I will say the ferry was full. They will deduct that too. # act:felix:sit_bench
}
{ on_board(EBI):
    DIR: Papa Ebi hands the cooler down first, then himself. # act:ebi:board # sfx:ice_shift
    PAPA EBI: Put it where it can leak in peace.
    LEDGER: Papa Ebi. One ticket. One cooler, leaking. # fare:ebi # sfx:pencil
- else:
    PAPA EBI: Then the prawns will swim there. Go. I am not annoyed. I am annoyed. # act:ebi:sit_crate
}
{ on_board(ZAINAB):
    DIR: Zainab hops down on one foot and lands in a seat. # act:zainab:board_hop
    ZAINAB: Nobody saw that.
    LEDGER: Corper Zainab. One ticket. One sandal on, one in hand. # fare:zainab # sfx:pencil
- else:
    ZAINAB: Then I hop home. Good night, Tari. Greet the cobbler for me. # act:zainab:hop_away
}
{ n08_carried:
    -> board_wariso
}
-> board_left

= board_wariso
DIR: The wet man steps down in his one shoe and sits as if the seat were his. # act:wariso:board # sfx:wet_sock_step # music:wariso
{ on_board(FELIX):
    FELIX: Oga? Sir? It is Felix.
    WARISO: Felix. Why are you not at your post?
    FELIX: My shift is twelve, sir. Sir, your shoe.
    WARISO: I know about the shoe.
}
DIR: He lays the watch on the open ledger. The hands stand at two minutes to twelve. # act:wariso:lay_watch # cam:close:watch
WARISO: That is worth more than this boat.
* [It has stopped.]
    TARI: It has stopped.
    WARISO: It worked this evening. It will work again. Like everything of mine.
* [A ticket is cheaper.]
    TARI: A ticket is cheaper.
    WARISO: Then you owe me change. Keep it. I like to be owed for once.
* [(Say nothing.) # silence]
    DIR: Tari tilts the watch. The bead of water rolls across the dial. # beat
    WARISO: Yes, yes. It got wet. Everything got wet.
-
~ item_watch = true
LEDGER: Mr Wariso, he says. No ticket. One steel watch, stopped. # fare:wariso # item:watch # sfx:pencil
-> board_done

= board_left
DIR: The wet man walks to the edge and puts the watch on the open ledger himself. # act:wariso:lay_watch # sfx:wet_sock_step # cam:close:watch
WARISO: A deposit. Now you must come back for me.
WARISO: Be quick. There is water in my lobby.
TARI: I come back every night.
WARISO: Good. I have learned to wait for people this week.
DIR: He sits on the bench with his back straight, like a man outside a bank manager's door. # act:wariso:sit_bench # beat
~ item_watch = true
LEDGER: One steel watch, stopped at two to twelve. Left by the man on the bench. # item:watch # sfx:pencil
-> board_done

= board_done
DIR: The engine starts. Dauda throws the rope from the jetty. # sfx:engine_start # act:dauda:throw_rope
DAUDA: If they are sharing money over there, shout my name.
-> crossing

// ---------------------------------------------------------------------
=== crossing ===
DIR: Patience leaves the jetty. Flat water. The resort's lights lie on it like a second building. # phase:crossing # save:crossing # do:cast_off # route:5 # clock:2340 # cam:helm
{
- town_radio == RADIO_STRANGER:
    ANNOUNCER: The time is eleven forty-five. Far Shore Resort is now open. # radio
    ANNOUNCER: Where the sand is always dry. This message was paid for. # radio
- town_radio == RADIO_PIRATE:
    SUNNY: One lamp is leaving the jetty. I see you, Tari. Don't wave. # radio # music:sunny
    SUNNY: Hear that band? Where the sand is always dry. Dance, Kelewe. You paid. # radio
- else:
    SUNNY: Eleven forty. One lamp is leaving the jetty. Tari, greet the big men for me. # radio # music:sunny
    SUNNY: On paper: where the sand is always dry. I am only reading. # radio
}
{ rough():
    { on_board(EBI):
        PAPA EBI: Tari! Flat water, and you are still finding waves? # act:ebi:hold_cooler # losable
    - else:
        ZAINAB: Tari, please. I have only one good foot tonight. # act:zainab:grip_seat # losable
    }
}
{ n08_carried:
    -> wariso_one
}
-> felix_one

= wariso_one
WARISO: Where the sand is always dry. I wrote that. In a bank's waiting room. # route:15
WARISO: Water is in my lobby. I went to shout at Gate Nine. Now I must get back.
{ on_board(FELIX):
    FELIX: Water, sir? In our lobby? I mopped it at five.
- else:
    PAPA EBI: Which water? Look at this lagoon. Like a plate.
}
* [It hasn't rained today.]
    TARI: It hasn't rained today.
    WARISO: It rained like the end of the world. Look at me.
    DIR: Everybody looks at him. Then up, at the stars. # beat
* [Who is with your guests?]
    TARI: Who is with your guests now?
    WARISO: My wife. She is better with frightened people. I am better with banks.
* [(Say nothing.) # silence]
    DIR: Tari looks at the dry deck, then at the water pooling under Wariso's seat. # beat
    WARISO: You don't believe me. Fine. The lobby believes me.
- -> mid

= felix_one
FELIX: That man on the bench. Oga's face. Oga's voice. # route:15
FELIX: But Oga does not beg for a seat.
PAPA EBI: Every big man begs somewhere. You just don't see the place.
FELIX: Two months, no salary. Still, I ironed the uniform.
* [Two months, and you iron it?]
    TARI: Two months, and you still iron it?
    FELIX: He paid my mother's hospital bill in March. Cash. He refused my thanks.
* [Why do you stay?]
    TARI: Why do you stay?
    FELIX: Half of Kelewe is on that payroll. Show me the other job.
    ZAINAB: Five of my pupils' fathers. I counted from the register.
* [(Say nothing.) # silence]
    DIR: Tari keeps the bow on the lanterns. # beat
    FELIX: I know. Not my business. I only guard the gate. # look:felix:water
- -> mid

= mid
{ on_board(EBI):
    -> ebi_beat
}
-> mid_two

= ebi_beat
DIR: A trickle from the cooler runs down the deck to Tari's foot. # route:25 # sfx:ice_shift
PAPA EBI: Only ice, Tari. If this boat sinks, it is not from me. # losable
PAPA EBI: They will pay me next week. Since February, it is next week.
{ n08_carried:
    WARISO: Ebi. The prawn man. Everybody is paid on Friday. I have said so.
    PAPA EBI: You talk like him. Tell him Friday has passed four times.
    DIR: Wariso opens his mouth, and closes it. # act:wariso:swallow_words # beat
- else:
    FELIX: Next week is his favourite day, Papa. # losable
}
-> mid_two

= mid_two
{ on_board(ZAINAB):
    -> zainab_beat
}
-> balcony

= zainab_beat
ZAINAB: I set them a composition this week. My Town in Ten Years. # route:35 # act:zainab:hold_books
ZAINAB: Nineteen wrote about the resort. One wrote about water.
{ n08_carried:
    WARISO: What did the one write?
    ZAINAB: That her mother says the gate is tired. Small girl. Too many questions.
    DIR: Wariso looks down at his one shoe, and does not look up for some time. # look:wariso:shoe # beat
- else:
    FELIX: Which one wrote about water?
    ZAINAB: A small girl. Too many questions. She wrote that the gate is tired.
    PAPA EBI: Children hear everything. It is we who are deaf.
}
-> balcony

= balcony
DIR: Halfway. The resort is close enough now to count its windows. # route:50 # clock:2350 # cam:far_shore_balcony
DIR: Third floor, a balcony hung with long lanterns. A big man comes to the rail with a glass. # look:tari:balcony # act:wariso_tonight:raise_glass
SOUND: A loudspeaker over the water, a man's voice: To Kelewe! To dry sand! Then clapping. # sfx:pa_toast
~ clue_balcony = true
{ n08_carried:
    -> balcony_wariso
}
-> balcony_felix

= balcony_wariso
DIR: The man on the balcony shoots his cuff and checks his watch. # act:wariso_tonight:check_watch
DIR: On the boat, Wariso shoots his cuff the same way, and looks at a bare wrist. # act:wariso:check_bare_wrist # cam:close:wariso # beat
LEDGER: Mr Wariso on his balcony, giving the toast. Mr Wariso in my boat. # clue:balcony # sfx:pencil
{ on_board(FELIX):
    FELIX: Oga is there. # look:felix:balcony # beat
    FELIX: Oga is here. # look:felix:wariso
    WARISO: Felix, have you been drinking on duty?
    FELIX: No, sir. I wish, sir.
}
WARISO: Who is that man? Who gave him my speech?
* [He looks like you.]
    TARI: He looks like you.
    WARISO: He looks like my photograph. I do not look like that tonight.
* [Whose speech is it?]
    TARI: Whose speech is it?
    WARISO: Mine. I gave it last night. Word for word. Even that cough.
* [(Say nothing.) # silence]
    DIR: Nobody answers. On the balcony the big man laughs. On the boat, no laugh comes. # beat:long
    WARISO: Don't all look at me.
-
WARISO: I see. I am in my bed. This is the fish I ate. # beat
WARISO: Fine. In a dream there is no lawyer.
{ smooth():
    -> wariso_opens
}
-> wariso_quiet

= wariso_opens
WARISO: You know where I was born? Your side. A house with a wet floor. # act:wariso:soften # route:58
WARISO: Every rains, my mother put the bed on blocks. I said: one day, dry sand.
* [And now you own it.]
    TARI: And now you own it.
    WARISO: Three banks own it. I own the lanterns. I should check the lanterns.
* [Dry for how long?]
    TARI: Dry for how long?
    WARISO: Three days. I only asked for three days.
* [(Say nothing.) # silence]
    DIR: Tari holds the boat level. The lanterns slide by. # beat:long
    WARISO: My staff gave me a watch last night. Two months I owe them. A watch.
    DIR: He covers his bare wrist with his hand. # act:wariso:cover_wrist
- -> radio_two

= wariso_quiet
WARISO: Even my dreams have bad drivers. # act:wariso:grip_seat
DIR: He shuts his eyes and holds the seat with both hands. # beat
-> radio_two

= balcony_felix
FELIX: That is Oga. See him checking the time? Every two minutes. # look:felix:balcony # act:wariso_tonight:check_watch
LEDGER: Mr Wariso on his balcony, giving the toast. Then who is on my bench? # clue:balcony # sfx:pencil
ZAINAB: So who gave you a watch at the jetty?
PAPA EBI: A cousin. Rich men have cousins everywhere.
* [Has he a brother?]
    TARI: Has he a brother?
    FELIX: One. In Port Harcourt. Thin like broom. That was not him.
* [The man on my bench was soaked.]
    TARI: The man on my bench was soaked.
    FELIX: Soaked from where? Even the dew has not come down.
* [(Say nothing.) # silence]
    DIR: Tari looks at the watch on the ledger. Felix follows the look. # look:felix:watch # beat
    FELIX: Tari. Let me see that thing.
-
DIR: Felix picks the watch up by its strap and turns it over. He reads the back twice. # act:felix:read_watch # cam:close:watch
FELIX: We contributed for this. All the staff. From the salary they did not pay.
FELIX: It is for after the toast. He has not received it yet.
DIR: He puts it down very carefully, and wipes his fingers on his trousers. # act:felix:put_down_watch # beat
{ smooth():
    -> felix_opens
}
-> felix_quiet

= felix_opens
FELIX: You know what Oga wrote on tomorrow's duty paper? # act:felix:unfold_paper # route:58
FELIX: If water enters, switch off first. Then call me.
ZAINAB: For a place where the sand is always dry?
* [Maybe he is careful.]
    TARI: Maybe he is a careful man.
    FELIX: He has never been careful. He built a hotel on a beach.
* [Has water ever entered?]
    TARI: Has water ever entered?
    FELIX: Never. That is why I read it three times.
* [(Say nothing.) # silence]
    DIR: Tari holds the boat level. Felix folds the paper smaller and smaller. # beat:long
    FELIX: I will switch off first. Whatever it is. I will switch off first.
- -> radio_two

= felix_quiet
FELIX: Easy, Tari! This uniform must reach there dry. # act:felix:hold_cap
DIR: Nobody talks. Papa Ebi holds the cooler shut with both feet. # beat
-> radio_two

= radio_two
{
- town_radio == RADIO_STRANGER:
    ANNOUNCER: Water report. Normal. Weather tomorrow: fine and dry. # radio # route:62 # clock:2354
- town_radio == RADIO_PIRATE:
    SUNNY: Water report, the real one. Fifth step at the Old Jetty. Go and count. # radio # route:62 # clock:2354
- else:
    SUNNY: Water report. On paper, normal. I am also looking out of my window. # radio # route:62 # clock:2354
}
DIR: Ahead, the fog. It stands across the water as it always stands. The party lights stop at it. # cam:bow # route:68 # sfx:engine_muffle
{ n08_carried:
    WARISO: I wrote to the ministry about that fog. It spoils the brochure.
    TARI: What did they say?
    WARISO: They asked me, which fog.
- else:
    PAPA EBI: They wanted to put lanterns on that fog. For the opening. # losable
    FELIX: The lanterns came back wet. Nobody could say how. # losable
}
{
- town_radio == RADIO_STRANGER:
    ANNOUNCER: The time is twelve midnight exactly, and Radio Kelewe wishes all its listeners a very— # radio # clock:2358
- town_radio == RADIO_PIRATE:
    SUNNY: Eleven fifty-eight. Watch your feet, Kelewe. This is the minute it— # radio # clock:2358
- else:
    SUNNY: The time is eleven fifty-eight, and on that balcony they are just now bringing out the— # radio # clock:2358
}
-> fog

// ---------------------------------------------------------------------
=== fog ===
SOUND: The radio stops. No hiss. The band stops with it, in the middle of a bar. # phase:fog # save:fog # radio:cut # do:enter_fog # route:72 # music:none
{ n08_carried:
    WARISO: Even the music. Good. I was tired of my own party.
- else:
    FELIX: Every night, this part, I check my torch. I don't know why. # act:felix:check_torch
}
DIR: The ledger, open on Tari's knee. Three fares. The pencil. # do:open_ledger # cam:ledger
* {on_board(WARISO)} [Mr Wariso # mark:wariso]
    ~ n08_mark = WARISO
    ~ n08_right = true
    DIR: A small mark beside his name. # sfx:pencil
    WARISO: What is that? A debt?
    TARI: A count.
    WARISO: Then add it to the others. I am used to it.
* {on_board(FELIX)} [Felix # mark:felix]
    ~ n08_mark = FELIX
    DIR: A small mark beside his name. # sfx:pencil
    FELIX: Is it the ticket? I said deduct it.
    TARI: It is not the ticket.
    FELIX: Then deduct that also.
* {on_board(EBI)} [Papa Ebi # mark:ebi]
    ~ n08_mark = EBI
    DIR: A small mark beside his name. # sfx:pencil
    PAPA EBI: Your father marked me once. I caught nothing for one week.
    TARI: And after?
    PAPA EBI: After, plenty. So mark me well.
* {on_board(ZAINAB)} [Corper Zainab # mark:zainab]
    ~ n08_mark = ZAINAB
    DIR: A small mark beside her name. # sfx:pencil
    ZAINAB: Are you marking me? I mark people all day.
    ZAINAB: It is not nice, is it. I will tell my pupils.
* [Leave the page as it is # mark:none]
    DIR: Tari closes the book on the pencil. # sfx:book_close
    { on_board(EBI):
        PAPA EBI: Hm. Some nights your father too only looked.
    - else:
        ZAINAB: You only looked? I do that with the bad compositions.
    }
-
DIR: Nobody speaks. The engine sounds far off, as if it belongs to another boat. # cam:wide_fog # beat:long
{ n08_carried:
    DIR: Wariso wrings out one cuff over the side. The drops make no sound going in. # act:wariso:wring_cuff # beat
    WARISO: When I wake up, I will raise that lobby. One step. Two steps.
- else:
    DIR: On the ledger, the watch. Its hands have not moved from two minutes to twelve. # cam:close:watch # beat
}
DIR: The fog ends like a curtain. Lanterns, drums, the smell of frying. # do:leave_fog # route:88 # cam:bow # sfx:party_near
{
- town_radio == RADIO_STRANGER:
    ANNOUNCER: —thank you for listening. The time is eleven-fifty. # radio:on # radio
- town_radio == RADIO_PIRATE:
    SUNNY: —still here. Still here. Knock twice if you heard me. # radio:on # radio
- else:
    SUNNY: —and so good night to the big men. Small men, I am still here. # radio:on # radio
}
-> shore

// ---------------------------------------------------------------------
=== shore ===
DIR: The Far Shore landing. Lanterns down to the waterline, a banner, dry sand right up to the steps. # phase:shore # save:shore # do:dock # route:100 # cam:landing
{ on_board(EBI):
    PAPA EBI: Kitchen door. If they say next week, I am bringing these prawns back to you. # act:ebi:leave_with_cooler
}
{ on_board(ZAINAB):
    ZAINAB: Thank you, Tari. If the cobbler is asleep, I will wake him. # act:zainab:hop_up_steps
}
{ n08_carried:
    -> shore_wariso
}
-> shore_empty

= shore_wariso
{ on_board(FELIX):
    DIR: Felix straightens his belt. He looks at the balcony, then at the man in the boat. # act:felix:step_off
    FELIX: Sir. I will be at my post, sir. Whichever of you is asking.
}
DIR: Wariso stands with his shoe on the gunwale. Ahead, the lobby doors are open, bright, and dry. # act:wariso:foot_on_gunwale # cam:lobby_doors
WARISO: I stood in there. A chair floated past me. I knew the chair.
* [Go in and see.]
    TARI: Go in and see.
    WARISO: And meet who at the top of the stairs? # beat
    WARISO: No.
* [Sit down. I'll take you back.]
    TARI: Sit down. I'll take you back.
    WARISO: Yes. Back. A dream should end where it started.
* [(Say nothing.) # silence]
    DIR: Tari waits. Up on the balcony the big man laughs at something. # beat:long
    WARISO: Take me back. I will pay. I have paid.
-
DIR: He sits. Patience pulls away from the lanterns with one passenger. # act:wariso:sit # do:cast_off # cam:shore_back # route:90
-> dawn

= shore_empty
DIR: Felix is last off. He stops on the top step and comes back down one. # act:felix:step_off
FELIX: Tari. That watch. Give it back to who gave you. Before Oga hears of it.
DIR: Up on the balcony, clapping. The big man lifts something from a small box and buckles it on. # act:wariso_tonight:receive_watch # cam:far_shore_balcony # sfx:applause_far
DIR: On the ledger the same steel watch lies stopped. # cam:close:watch # beat:long
DIR: Patience turns for the Old Jetty, empty. # do:cast_off # cam:shore_back # route:90
-> dawn

// ---------------------------------------------------------------------
// One action. All three are offered on every route.
// ---------------------------------------------------------------------
=== dawn ===
DIR: The Old Jetty. The band across the water has gone home. Water at the fifth step. # phase:dawn # save:dawn # route:0 # clock:0340 # cam:bench
{ n08_carried:
    DIR: Wariso climbs out and sits on the jetty bench, jacket folded beside him. Dauda stares. # act:wariso:sit_bench # look:dauda:wariso
    DAUDA: Is that who I think it is?
    TARI: He thinks he is asleep.
    DAUDA: Good. Let me also dream my four weeks.
- else:
    DIR: He is still on the bench, bolt upright. Somebody has put the ferry blanket round him. # look:tari:wariso
    DAUDA: He will not go. He says he paid a deposit.
}
WARISO: Three days. I told them, keep it shut three days. Till my guests go home. # look:wariso:water
TARI: Keep what shut?
WARISO: You know what. Everybody knows. Nobody has it on paper.
DIR: On the open ledger: the recorder Sunny sent, and the stopped watch. # do:open_ledger # cam:ledger
* [Press the red button # dawn:record]
    -> dawn_record
* [Take the watch across to him # dawn:watch]
    -> dawn_watch
* [Tell him he dreamed it # dawn:dream]
    -> dawn_dream

= dawn_record
~ n08_dawn = N08_RECORD
~ wariso_state = WARISO_RECORDED
~ proof_wariso = true
DIR: Tari presses the red button. Two small wheels begin to turn. # act:tari:press_record # sfx:recorder_click
TARI: Say it again. Your name first.
WARISO: For a dream? Why not. Wariso. Far Shore Resort.
WARISO: I gave the order. Gate Nine stays shut till after my opening. Nobody else signed.
WARISO: The woman at the gate wrote that it was cracking. I read it. It is in my drawer. # beat:long
WARISO: Half of Kelewe eats from my payroll. When you play that, tell them who to hate.
DIR: Tari stops the tape. Dauda looks away, at the water. # sfx:recorder_click # look:dauda:water # beat
~ item_recording = true
LEDGER: One tape. Mr Wariso, his own voice. The order, the gate, the drawer. # item:recording # sfx:pencil
DAUDA: Felix's salary. My four weeks. All inside that small tape.
-> lastbeat

= dawn_watch
~ n08_dawn = N08_WATCH
~ wariso_state = WARISO_SHAKEN
TARI: Dauda. Stay with him.
DAUDA: Where are you taking a dead watch at this hour?
TARI: To the owner.
DIR: Patience crosses again, alone. No radio. The resort is dark but for one balcony. # do:cast_off # route:100 # cam:far_shore_balcony
{ on_board(FELIX):
    DIR: Felix is on the staff gate. He sees what is in Tari's hand and opens without a word. # act:felix:open_gate
    FELIX: Third floor. I did not see you.
- else:
    DIR: Nobody is on the staff gate. Felix never reached his shift. The stairs are easy to find. # cam:staff_gate
}
DIR: The balcony. Empty glasses, a cake with one slice gone. A big man alone, both shoes on. # cam:balcony # act:wariso_tonight:turn
WARISO: The party is over. If it is the ferry contract, see my secretary.
DIR: Tari lays the stopped watch on the table in front of him. # act:tari:lay_watch # sfx:watch_on_glass
DIR: He looks at it. Then at the one on his wrist. He reads the back of each. # act:wariso_tonight:compare_watches # beat:long
WARISO: My staff gave me this four hours ago. There is one. They could hardly afford one.
TARI: A man gave me that at the jetty tonight. He said water came through the lobby.
DIR: He holds one watch to each ear, like a child. Only one of them ticks. # act:wariso_tonight:listen_watches # beat
DIR: He picks up the telephone. His hand is not steady. # act:wariso_tonight:phone # sfx:phone_lift
{ boma_job == BOMA_SACKED:
    ~ boma_job = BOMA_OPERATOR
    WARISO: The woman we removed from Gate Nine. Put her back. Tonight. I know what I signed.
- else:
    WARISO: Who is on Gate Nine tonight? The woman? Good. Nobody moves her. Nobody.
}
TARI: And the gate itself?
WARISO: I have four hundred guests asleep on that sand. Don't ask me that tonight.
~ item_watch = false
DIR: He buckles the stopped watch on his other wrist. He does not give it back. # drop:watch # act:wariso_tonight:second_watch
LEDGER: Watch returned to its owner. He kept both. Nothing on paper. # sfx:pencil
DIR: Tari leaves him at the rail, watching the water. Patience crosses back under a grey sky. # route:0 # cam:shore_back
-> lastbeat

= dawn_dream
~ n08_dawn = N08_DREAM
~ wariso_state = WARISO_DREAM
TARI: You fell asleep on this bench, sir. You dreamed it.
WARISO: I dreamed it.
TARI: Look at the sky. Look at the steps. Has it rained?
DIR: He looks. It takes him a long time. # look:wariso:sky # beat:long
WARISO: And my shoe?
DIR: Tari does not answer quickly enough. # beat
DAUDA: Under the bench, sir. I will find it for you in the morning.
WARISO: Yes. It would be there. A man should not eat fish so late.
WARISO: Keep the watch. Even in a dream, I pay. # act:wariso:stand
DIR: He straightens the wet jacket and thanks them both, like a man leaving a meeting. # act:wariso:nod_thanks
DAUDA: You were kind to him.
TARI: Was I?
DAUDA: Ask me in one week.
-> lastbeat

// ---------------------------------------------------------------------
=== lastbeat ===
DIR: First grey light. Wariso at the top of the jetty steps, looking down at the water. # phase:lastbeat # save:lastbeat # cam:steps_dawn # music:none
{
- n08_dawn == N08_RECORD:
    DIR: The recorder is in Tari's pocket. Wariso has not asked for it back. # look:tari:wariso
- n08_dawn == N08_WATCH:
    DIR: Tari ties up. Wariso does not ask where the boat has been. # act:tari:tie_up
- else:
    DIR: Wariso went ten paces up the road, toward sleep. Then he came back. # look:tari:wariso
}
DIR: He counts the drowned steps with his wet sock. One, two, as far as five. # act:wariso:count_steps # sfx:wet_sock_step # beat
WARISO: That was the small one.
~ clue_small_one = true
LEDGER: He calls it the small one. # clue:small_one # sfx:pencil # beat
WARISO: They told me that was only the small one. # beat:long
TITLE: What You Told Me Not to Say # card:next
-> END
