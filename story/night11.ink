// =====================================================================
// NIGHT 11: THE THIRD SEAT
// From tomorrow: TARI2, already sitting in the third seat of Patience.
//
// TWO TARIS, ONE CONVENTION
//   TARI:        tonight's Tari, the player. Tag id "tari".
//   OTHER TARI:  the one from tomorrow. Tag id "tari2".
//   In DIR lines the one from tomorrow is "the passenger" or "the other one",
//   never a pronoun that genders. Neither Tari is ever he or she.
//
// Second-play secret: the passenger wears Captain Preye's cap. Nobody says
// whose cap it is unless the player does (clue_fathers_cap).
//
// Reads: town_radio, n10 seats, n10_carried, n10_dawn, town_boats,
//        town_school, town_clinic, trust_dauda, trust_gate, boma_job,
//        boma_goes_anyway, wariso_state, proof_wariso, proof_ledger,
//        item_cap, item_wristband, item_recording, n09_dawn.
// Sets:  n11_seat1..3 (TARI2 always in seat 3 when aboard), n11_carried,
//        n11_mark, n11_right, n11_q1..3 (exactly three of six),
//        proof_ledger (Q_FATHER), boma_goes_anyway (Q_GATE, if trust_gate),
//        proof_wariso (Q_WARISO, if WARISO_SHAKEN), n11_dawn,
//        trust_dauda (N11_MEND), halima_may_return() at the end of dawn,
//        clue_fathers_cap, clue_lamp_out.
// The three questions are asked in the fog if the passenger is aboard, and
// on the jetty before dawn if the player asked them to get down. Either
// way all six are offered and all three before-dawn actions are offered.
// =====================================================================

INCLUDE state.ink
INCLUDE ledger.ink

~ begin_night(11)
-> recap

=== function on_board(who) ===
~ return has_seat(n11_seat1, n11_seat2, n11_seat3, who)

=== function seats_taken() ===
~ return seats_used(n11_seat1, n11_seat2, n11_seat3)

=== function rode_last_night(who) ===
~ return has_seat(n10_seat1, n10_seat2, n10_seat3, who)

// The one from tomorrow sits in the third seat and nowhere else.
=== function sit_tari2() ===
~ temp moved = n11_seat3
~ n11_seat3 = TARI2
{ moved != NOBODY && moved != TARI2:
    ~ take_seat(n11_seat1, n11_seat2, n11_seat3, moved)
}

=== function asked(q) ===
~ return n11_q1 == q || n11_q2 == q || n11_q3 == q

=== function asked_count() ===
~ return seats_used(n11_q1, n11_q2, n11_q3)

=== function note_q(q) ===
{
- n11_q1 == 0:
    ~ n11_q1 = q
- n11_q2 == 0:
    ~ n11_q2 = q
- n11_q3 == 0:
    ~ n11_q3 = q
}

// ---------------------------------------------------------------------
// The radio tells night 10 back. Sets nothing.
// ---------------------------------------------------------------------
=== recap ===
{ town_radio == RADIO_STRANGER:
    ANNOUNCER: This is Radio Kelewe. Here is the summary for yesterday. # phase:recap # save:recap # cam:black # radio:on # radio
    ANNOUNCER: The ferry carried its normal three passengers. No other persons were at the jetty. # radio
    { n10_carried:
        ANNOUNCER: No infant travelled. Infants are not permitted on the night service. # radio
    - else:
        ANNOUNCER: No infant was left on the jetty overnight. # radio
    }
    {
    - n10_dawn == N10_BOATS:
        ANNOUNCER: Nine boats are tied at the Old Jetty. This is a coincidence. # radio
    - n10_dawn == N10_SCHOOL:
        ANNOUNCER: The school on the hill is closed for the holiday. The lights are a fault. # radio
    - else:
        ANNOUNCER: The clinic has four beds and four patients. This figure is final. # radio
    }
    ANNOUNCER: Power was restored at four this afternoon. Residents in darkness should check their bulbs. # radio
    ANNOUNCER: The time is eleven twenty-nine. Correction. Eleven thirty. # radio # beat
- else:
    { town_radio == RADIO_PIRATE:
        SUNNY: Still me. Still under the bucket. Come closer to your radio. # phase:recap # save:recap # cam:black # radio:on # radio:static # radio
    - else:
        SUNNY: Kelewe. Eleven thirty, and no light in the studio. I am reading by phone. # phase:recap # save:recap # cam:black # radio:on # radio
    }
    SUNNY: Last night, sixty-one people and three seats. Three went. # radio
    { rode_last_night(RISI):
        SUNNY: Mama Risi went, with twelve wraps of fish. The pump boys are singing her name. # radio
    }
    { rode_last_night(KUNLE) || rode_last_night(IFEOMA):
        { rode_last_night(IFEOMA):
            SUNNY: Ifeoma went. Eleven doors on her street now have chalk on them. # radio
        - else:
            SUNNY: Kunle went. There is a lorry at the junction tonight, facing out. Badly parked. # radio
        }
    }
    { rode_last_night(NENGI):
        SUNNY: The small one with the whistle went, and came back by canoe, complaining. # radio
    }
    { rode_last_night(BOMA):
        SUNNY: The gate operator went, carrying a bag as if it held eggs. # radio
    }
    { rode_last_night(SUNNY):
        SUNNY: One handsome broadcaster went. He was very brave. Don't ask the pilot. # radio
    }
    { rode_last_night(WARISO):
        SUNNY: Mr Wariso went. One seat, full fare. He asked for it in writing. # radio
    }
    { n10_carried:
        SUNNY: And they say Blessing crossed with a baby in her arms. # radio
    - else:
        SUNNY: And they say Blessing sat on the jetty all night with a baby in her arms. # radio
    }
    SUNNY: Blessing delivered today at four. Today. Kelewe, learn to count your days. # radio
    {
    - n10_dawn == N10_BOATS:
        SUNNY: This morning, nine boats at the Old Jetty. Papa Ebi says a friend robbed him. # radio
    - n10_dawn == N10_SCHOOL:
        SUNNY: This morning the school on the hill was open. No shoes in the classrooms. # radio
    - else:
        SUNNY: And she delivered in the nurse's own bed. Ask the nurse about it. From far. # radio
    }
    SUNNY: Tonight, no queue. I don't know why that feels worse. # radio # beat
}
TITLE: The Third Seat # card:night
-> jetty

// ---------------------------------------------------------------------
=== jetty ===
~ n11_seat1 = NOBODY
~ n11_seat2 = NOBODY
~ n11_seat3 = TARI2
DIR: The Old Jetty. No light in any window in Kelewe. The jetty lamp burns kerosene and does not care. # phase:jetty # save:jetty # cam:jetty_wide # clock:2333 # route:0
{
- town_boats:
    DIR: Nine boats lie along the jetty, a lamp on a pole in each. # cam:boats
- town_school:
    DIR: Up the hill, six lit windows in a row. Nothing else. # cam:hill
- town_clinic:
    DIR: Up the bank, one lit window at the clinic. Nothing else. # cam:clinic_far
}
DIR: Patience at the end, engine off. Somebody is already sitting in the third seat. # cam:third_seat # beat
DAUDA: I sold no ticket to that one. I turned my back to lock the tin. # look:dauda:tari2
-> hub

= hub
+ [The one in the third seat # hotspot:tari2]
    -> look_tari2
+ [Dauda, at the booth # hotspot:dauda]
    -> look_dauda
+ [Nengi, on the rail # hotspot:nengi]
    -> look_nengi
+ [Nurse Ese, on the bench # hotspot:ese]
    -> look_ese
+ [Felix, in waders # hotspot:felix]
    -> look_felix
+ [Papa Ebi, with his cooler # hotspot:ebi]
    -> look_ebi
+ {not town_clinic} [Blessing, by the lamp # hotspot:blessing]
    -> look_blessing
+ {seats_taken() == 3} [Ring the bell # hotspot:bell]
    -> boarding

// -- The passenger ----------------------------------------------------
= look_tari2
{ not seen_tari2:
    -> seen_tari2
}
{ on_board(TARI2):
    DIR: The passenger has not moved. Water still runs off the cap brim, drop by drop. # look:tari:tari2
- else:
    DIR: The passenger sits on the mooring post, under the lamp, hands between knees. # look:tari:tari2
}
-> ask_tari2

= seen_tari2
DIR: Soaked to the skin. Both palms raw. An old captain's cap pulled low, the brim gone soft. # look:tari:tari2 # cam:close:tari2 # music:tari
TARI: We have not boarded.
OTHER TARI: I know. I am early. For once.
TARI: That seat is—
OTHER TARI: Damp on the left. And the locker under it sticks. I know.
DIR: The passenger lifts the brim. Tari knows the face: the one in the wheelhouse glass, after a worse night. # act:tari2:lift_brim # cam:two_faces # beat:long
* [That is my father's cap.]
    TARI: That is my father's cap.
    OTHER TARI: It was on the hook. I was cold.
    { item_cap:
        DIR: On the wheelhouse hook the same cap hangs, still wet. Tari looks from one to the other. # look:tari:cap_on_hook # beat
    }
    ~ clue_fathers_cap = true
    LEDGER: The Captain's cap is on the hook. It is also on the head in my third seat. # clue:fathers_cap # sfx:pencil
* [How did you get aboard?]
    TARI: How did you get aboard?
    OTHER TARI: Same as you. Left foot first. Mind the cleat.
    DIR: Tari has stepped over that cleat every night for twelve years. # look:tari:cleat # beat
* [(Say nothing.) # silence]
    DIR: Tari says nothing. Neither does the other one. They are both good at it. # beat:long
    OTHER TARI: Go and choose your two. I am not going anywhere. # look:tari2:tari
-
OTHER TARI: Two seats left. Don't think too long about it. You always do.
-> ask_tari2

= ask_tari2
+ {on_board(TARI2)} [Ask them to get down # unseat:tari2]
    ~ n11_seat3 = NOBODY
    DIR: The passenger climbs out without a word and sits on the mooring post. # act:tari2:leave_seat
    OTHER TARI: I will wait. I have had practice.
+ {not on_board(TARI2) && seats_taken() < 3} [Give back the third seat # seat:tari2]
    ~ sit_tari2()
    DIR: The passenger steps down, left foot first, into the third seat. # act:tari2:take_seat
    OTHER TARI: Still damp on the left.
+ [Look at somebody else # go:back]
- -> hub

// -- Dauda (he does not cross tonight) --------------------------------
= look_dauda
{ not seen_dauda:
    -> seen_dauda
}
DIR: Dauda at the booth, the empty exercise book shut under one bandaged hand. # look:tari:dauda
DAUDA: Go and drive. I am here.
-> hub

= seen_dauda
DIR: Dauda at the booth. Bandaged hands, a flask, an exercise book with nothing in it tonight. # look:tari:dauda # cam:close:dauda # music:dauda
{
- town_boats:
    DAUDA: No list. They went by canoe all day, in a line, like ducklings.
- town_school:
    DAUDA: No list. They are up the hill on a dry floor, with their shoes outside.
- else:
    DAUDA: No list. They went home. Three seats cured them.
}
DIR: He looks at the third seat. At the cap, a moment too long. Then at his flask. # look:dauda:tari2.cap # beat
* [Who is that in my boat?]
    TARI: Who is that in my boat?
    DAUDA: I was going to ask you. That one sits like somebody who owns it.
* [Will you be here after?]
    TARI: Will you be here when I get back?
    { trust_dauda:
        DAUDA: Where else do I go? Bring my flask back full of gist.
    - else:
        DAUDA: I am always here. That is my whole problem. # look:dauda:water
    }
* [(Say nothing.) # silence]
    DIR: Tari waits. Dauda screws the flask shut with the heels of his hands. # act:dauda:close_flask # beat
    { trust_dauda:
        DAUDA: You look like him tonight. Both of you. Go and drive.
    - else:
        DAUDA: Say it or don't say it. The boat is waiting. # look:dauda:water
    }
-
-> hub

// -- Nengi (she is not crossing tonight) ------------------------------
= look_nengi
{ look_nengi > 1:
    DIR: Nengi blows one soft note at the third seat, to see what happens. Nothing happens. # sfx:tin_whistle # look:nengi:tari2
    -> hub
}
DIR: Nengi sits on the jetty rail, heels knocking. Stiff rubber boots, a tin whistle on a string. # look:tari:nengi # cam:close:nengi # sfx:boots_squeak # music:nengi
{ rode_last_night(NENGI):
    NENGI: I came back on Tonye's canoe. My aunty snores. I'm only looking tonight.
- else:
    NENGI: Mummy says no boat for me tonight. I'm only looking. Looking is allowed.
}
NENGI: Who is that in the third seat? They sit like you. They even scratch like you.
NENGI: I said good evening. No answer. You always answer.
{ on_board(TARI2):
    DIR: In the boat, the passenger turns away from her and looks hard at the water. # act:tari2:turn_away # beat:long
- else:
    DIR: On the mooring post, the passenger turns away from her and looks hard at the water. # act:tari2:turn_away # beat:long
}
-> hub

// -- Nurse Ese --------------------------------------------------------
= look_ese
{ look_ese == 1:
    DIR: Nurse Ese on the bench with her shoes off, an empty carton on her knees. # look:tari:ese # cam:close:ese
    { town_clinic:
        ESE: Blessing delivered at four. A boy. They are asleep in my bed. I had a chair.
    - else:
        ESE: Blessing delivered at four. A boy. I said rest. She said she has rested.
    }
    ESE: The resort has a first-aid store nobody is using. One seat. I will fill this carton.
}
+ {not on_board(ESE) && seats_taken() < 3} [Seat Nurse Ese # seat:ese]
    ~ take_seat(n11_seat1, n11_seat2, n11_seat3, ESE)
    ESE: Good. If I sleep, don't wake me until land.
+ {on_board(ESE)} [Ask Nurse Ese to wait # unseat:ese]
    ~ leave_seat(n11_seat1, n11_seat2, n11_seat3, ESE)
    ESE: Then I sleep here. It is the same bench either way.
+ [Look at somebody else # go:back]
- -> hub

// -- Felix ------------------------------------------------------------
= look_felix
{ look_felix == 1:
    DIR: Felix, in his guard's shirt and a fisherman's waders, wet to the knee. # look:tari:felix # cam:close:felix
    FELIX: Night shift. I am guarding a lobby full of water. Yesterday I arrested a catfish.
    { wariso_state == WARISO_SHAKEN:
        FELIX: Oga sits on the roof now, with that watch. He greets us by name. It is frightening.
    - else:
        FELIX: Oga says it was only the small one. He says it every hour, like a clock.
    }
}
+ {not on_board(FELIX) && seats_taken() < 3} [Seat Felix # seat:felix]
    ~ take_seat(n11_seat1, n11_seat2, n11_seat3, FELIX)
    FELIX: Thank you. If I am late, the fish will escape.
+ {on_board(FELIX)} [Ask Felix to wait # unseat:felix]
    ~ leave_seat(n11_seat1, n11_seat2, n11_seat3, FELIX)
    FELIX: No wahala. The water is not going anywhere. That is the problem.
+ [Look at somebody else # go:back]
- -> hub

// -- Papa Ebi ---------------------------------------------------------
= look_ebi
{ look_ebi == 1:
    DIR: Papa Ebi on his cooler, the paddle across his knees. # look:tari:ebi # cam:close:ebi
    { town_boats:
        PAPA EBI: You took my boat. Now I am a passenger in my own lagoon.
    - else:
        PAPA EBI: Two fish, all day. Two. I am carrying them across with respect.
    }
    PAPA EBI: They have gone deep. Fish do that. I am only saying.
}
+ {not on_board(EBI) && seats_taken() < 3} [Seat Papa Ebi # seat:ebi]
    ~ take_seat(n11_seat1, n11_seat2, n11_seat3, EBI)
    PAPA EBI: I will sit facing back. I like to see where I was.
+ {on_board(EBI)} [Ask Papa Ebi to wait # unseat:ebi]
    ~ leave_seat(n11_seat1, n11_seat2, n11_seat3, EBI)
    PAPA EBI: I have waited for fish all my life. I can wait for a boat.
+ [Look at somebody else # go:back]
- -> hub

// -- Blessing, with the child born today (absent if she is at the clinic)
= look_blessing
{ look_blessing == 1:
    DIR: Blessing by the lamp, a newborn tied against her chest. She hums four notes, then the same four. # look:tari:blessing # cam:close:blessing # music:blessing
    { item_wristband:
        DIR: A paper band on his wrist, cut down to fit. The same band is in Tari's ledger. # cam:close:wristband # beat
    }
    BLESSING: Tari. His father has not seen him. He is across, on the pump.
    BLESSING: The whole road was dark. I followed your lamp down.
}
+ {not on_board(BLESSING) && seats_taken() < 3} [Seat her and the child # seat:blessing]
    ~ take_seat(n11_seat1, n11_seat2, n11_seat3, BLESSING)
    BLESSING: Thank you. He will not cry. He does not know how yet.
+ {on_board(BLESSING)} [Ask her to wait # unseat:blessing]
    ~ leave_seat(n11_seat1, n11_seat2, n11_seat3, BLESSING)
    BLESSING: We will wait. He is patient. He gets it from me.
+ [Look at somebody else # go:back]
- -> hub

// ---------------------------------------------------------------------
=== boarding ===
~ n11_carried = on_board(TARI2)
DIR: Tari rings the bell. Twice. It sounds loud with the town dark. # phase:boarding # save:boarding # sfx:bell_twice # cam:seats
{ on_board(ESE):
    DIR: Nurse Ese steps down in her socks, shoes in the carton. # act:ese:board
    LEDGER: N. Ese. One ticket. One empty carton. # fare:ese # sfx:pencil
}
{ on_board(FELIX):
    DIR: Felix boards, and the waders squelch all the way to his seat. # act:felix:board # sfx:waders
    FELIX: Sorry. It is lobby water. It is clean. Cleaner than the lagoon.
    LEDGER: Felix. Staff pass. Brought some of the lobby with him. # fare:felix # sfx:pencil
}
{ on_board(EBI):
    DIR: Papa Ebi hands down the cooler first, then himself. # act:ebi:board
    LEDGER: Papa Ebi. One ticket. Two fish, riding free. # fare:ebi # sfx:pencil
}
{ on_board(BLESSING):
    DIR: Blessing steps down sideways, one hand under the child's head. # act:blessing:board
    LEDGER: Blessing. One ticket. The child rides free. # fare:blessing # sfx:pencil
}
{ n11_carried:
    -> third_fare
}
DIR: On the mooring post, the passenger watches the boat load. Nobody else looks that way. # look:tari2:tari # cam:close:tari2
TARI: I will be back before light.
OTHER TARI: I know. Go. You'll be late. # beat
DIR: The engine starts. # sfx:engine_start
-> crossing

= third_fare
DIR: The pencil stops over the third line. # cam:ledger # look:tari:tari2
OTHER TARI: Don't write a name. Write "one, soaked". It is what I wrote.
LEDGER: Third seat. One, soaked. # fare:tari2 # sfx:pencil
* [You have not paid.]
    TARI: You have not paid.
    OTHER TARI: I have paid. # beat
    LEDGER: No fare taken. Says it is paid. # sfx:pencil
* [Where are you going?]
    TARI: Where am I taking you?
    OTHER TARI: Across and back. Same as every night.
    TARI: Nobody rides across and back.
    OTHER TARI: You do.
* [(Say nothing.) # silence]
    DIR: Tari writes nothing more. The passenger nods at the page. # beat
    OTHER TARI: Good. Less to explain to yourself later. # look:tari2:ledger
-
DIR: The engine starts. The passenger's hand goes flat to the wood, to feel it run. # sfx:engine_start # act:tari2:palm_on_wood
-> crossing

// ---------------------------------------------------------------------
=== crossing ===
DIR: Patience leaves the jetty. Behind, one kerosene lamp. No other light on the shore. # phase:crossing # save:crossing # do:cast_off # route:5 # clock:2340 # cam:helm
{ town_radio == RADIO_STRANGER:
    ANNOUNCER: This is Radio Kelewe. The time is eleven forty. Power supply is normal. # radio
    ANNOUNCER: Gate Nine reports normal levels. Gate Nine has reported normal levels since records began. # radio
- else:
    SUNNY: Midnight Sunny. Eleven forty. No power since four. If you hear me, greet your battery. # radio # music:sunny
    { town_boats:
        SUNNY: One lamp is leaving the jetty. Nine more sit behind it, like chicks. # radio
    - else:
        SUNNY: One lamp is leaving the jetty. Tonight it is the only light on the water. # radio
    }
}
{ n11_carried:
    OTHER TARI: Log. Left side. Now. # act:tari2:point
    DIR: Tari turns the wheel before thinking. A log slides past where the bow would have been. # sfx:log_scrape # cam:log
    DIR: Nobody else had seen it. The passenger had not looked up. # look:tari:tari2 # beat
- else:
    SOUND: A log knocks along the hull, bow to stern. Nobody saw it coming. # sfx:log_knock
    DIR: Tari looks back. Under the jetty lamp, the figure on the post has not moved. # look:tari:astern # cam:jetty_far # beat
}
{ on_board(ESE):
    -> ese_talk
}
-> after_ese

= ese_talk
DIR: Nurse Ese does not sleep. # cam:close:ese # route:14 # music:ese
{ n11_carried:
    ESE: You. In the cap. Show me those hands.
    DIR: The passenger holds them out, palms up. Raw in two lines, straight across. # act:tari2:show_hands # cam:close:hands
    ESE: Rope. Hours of it. What were you pulling?
    OTHER TARI: A boat.
    ESE: One boat does not do this.
    OTHER TARI: It was a long night. # beat
- else:
    ESE: That one you put down on the jetty. Hands like raw meat. I offered to dress them.
    ESE: They said, "Later, Ese." By my name. I have never treated that person. # beat
}
* [You need sleep, Ese.]
    TARI: You need sleep, Ese.
    ESE: I need a second nurse. Sleep is what I do instead of having one.
* [If many came at once?]
    TARI: If many people came to you at once. Tomorrow, say.
    ESE: Four beds. I have counted them every way. It is always four.
    { town_school:
        ESE: But there is a dry floor on the hill now. I sent my spare kit up this evening.
    }
* [(Say nothing.) # silence]
    DIR: Tari steers. Ese watches the dark shore go. # beat
    ESE: Good. Don't ask me how I am. I might answer. # look:ese:tari
-
{ smooth():
    ESE: I delivered that boy by torch. He did not cry. # act:ese:soften
    ESE: He looked at me as if I owed him money.
- else:
    DIR: Ese folds the carton flat and sits on it to keep it dry. # act:ese:sit_on_carton
}
-> after_ese

= after_ese
{ on_board(FELIX):
    -> felix_talk
}
-> after_felix

= felix_talk
DIR: Felix sits with his torch between his knees, switched off, to save it. # cam:close:felix # route:24
{ n11_carried:
    FELIX: Pilot. Your friend is dripping more than me. And I work inside water.
- else:
    FELIX: That person you left on the post. Family? Same back as you.
}
FELIX: Night guard hears things. The wall of that lobby is ticking. Like a clock that is losing.
* [What do you guard now?]
    TARI: What is left for you to guard?
    FELIX: The chandelier. It is the only thing still dry. I look up all night.
* [Don't go in tomorrow night.]
    TARI: Tomorrow night, don't go to work.
    FELIX: And the salary?
    DIR: Tari does not answer. Felix looks at Tari for some time. # beat
    FELIX: You are serious. Okay. I think slowly, but I think.
* [(Say nothing.) # silence]
    DIR: Tari listens for the pump across the water. It is still going. # sfx:pump_far # beat
    FELIX: You hear it too. Good. My wife says it is in my head. # look:felix:tari
-
{ smooth():
    FELIX: I cannot swim, you know. I told them at the interview. # losable
    FELIX: They said, "Felix, the resort is on land." # losable
- else:
    DIR: Felix switches the torch on, looks at the water, and switches it off again. # act:felix:torch
}
-> after_felix

= after_felix
{ on_board(EBI):
    -> ebi_talk
}
-> after_ebi

= ebi_talk
{ n11_carried:
    DIR: Papa Ebi sits facing back, facing the third seat. He looks at the cap for a long time. # cam:close:ebi # route:34 # look:ebi:tari2.cap # music:ebi
    PAPA EBI: I knew a man who wore his cap that low. When he did not want to be asked.
    OTHER TARI: Did you ask him?
    PAPA EBI: No. I was a coward with good manners. # beat
- else:
    DIR: Papa Ebi sits facing back, watching the jetty lamp get small. # cam:close:ebi # route:34 # look:ebi:jetty_lamp # music:ebi
    PAPA EBI: Your father put one off this boat once. Wet like that one. Cap low.
    PAPA EBI: Next morning he said, "Ebi, I should have asked." Asked what, he never said. # beat
}
* [What was he like, near the end?]
    TARI: What was he like? Near the end.
    PAPA EBI: Tired. Kind. Counting something. Like you, this week.
* [You crossed for two fish.]
    TARI: You are crossing at midnight for two fish.
    PAPA EBI: A man who stops going out has started dying. So I go out.
* [(Say nothing.) # silence]
    DIR: Tari keeps both hands on the wheel. # beat:long
    PAPA EBI: Don't entertain me. I have been bored by experts. # look:ebi:tari
-
{ smooth():
    PAPA EBI: The year of the big water, the fish went deep like this. Three days before.
    PAPA EBI: I told Preye. He said, "I know, Ebi. I have my own fish."
- else:
    DIR: Papa Ebi puts one foot on the cooler lid and holds it down. # act:ebi:foot_on_cooler
}
-> after_ebi

= after_ebi
{ on_board(BLESSING):
    -> blessing_talk
}
-> radio_mid

= blessing_talk
DIR: The child is awake. He does not cry. He looks at the lamp, and goes on looking. # cam:close:baby # route:42 # act:baby:watch_lamp # music:blessing
{ n11_carried:
    DIR: Then at the cap in the third seat. One small hand comes out. The passenger gives it a finger. # act:baby:hold_finger # look:tari2:baby
    BLESSING: He does not go to strangers. He was born today. Everybody is a stranger.
    OTHER TARI: He has a strong grip.
    BLESSING: You sound like Tari. Has anybody told you?
    OTHER TARI: People say. # beat
}
* [Has his father seen him?]
    TARI: Has his father seen him?
    BLESSING: Tonight. He will stand under the landing lamp. So he is the first thing we see.
* [You should be lying down.]
    TARI: You should be lying down.
    BLESSING: I lay down. From four until five. It was enough.
* [(Say nothing.) # silence]
    DIR: Tari slows the engine a little, for the child. # sfx:engine_slow # beat
    BLESSING: You are quiet tonight, Tari. It is fine. He is also quiet. # look:blessing:tari
-
{ smooth():
    BLESSING: If his father agrees, I am calling him Patience. # act:blessing:rock
    BLESSING: His father will not agree. So I have not asked him.
- else:
    DIR: She turns her back to the spray and makes a roof of herself. # act:blessing:shelter_child
}
-> radio_mid

= radio_mid
{ town_radio == RADIO_STRANGER:
    ANNOUNCER: The Far Shore Resort will open as planned. Guests are advised to bring boots. # radio # route:52 # clock:2352
- else:
    SUNNY: Water report. Gate Nine says normal. I have stopped saying it with them. # radio # route:52 # clock:2352
    SUNNY: If you have a hill near you, go and look at it tonight. Only look. Know the way. # radio
}
{ n11_carried:
    { smooth():
        DIR: The passenger's eyes close. One hand stays on the rail, turning a little, in time with Tari's on the wheel. # act:tari2:steer_asleep # cam:close:tari2 # beat
    - else:
        OTHER TARI: You take this stretch too fast. Every night.
        TARI: Every night?
        DIR: The passenger looks at the water and does not answer. # act:tari2:look_away # beat
    }
    OTHER TARI: Slow now. It is just ahead. You will want both hands free.
- else:
    DIR: The third seat holds somebody tonight, like any night. Tari keeps looking at it anyway. # look:tari:third_seat # beat
}
DIR: Ahead, the fog. A wall across the water, where it always is. # cam:bow # route:68 # sfx:engine_muffle
{ town_radio == RADIO_STRANGER:
    ANNOUNCER: The time is eleven fifty-eight. Tomorrow's programmes will be as foll— # radio # clock:2358
- else:
    SUNNY: Eleven fifty-eight, Kelewe. And tomorrow night I want every one of you to— # radio # clock:2358
}
-> fog

// ---------------------------------------------------------------------
=== fog ===
SOUND: The radio stops. No hiss. Nothing at all. # phase:fog # save:fog # radio:cut # do:enter_fog # route:72 # music:none
DIR: The ledger, open on Tari's knee. Three fares. The pencil. # do:open_ledger # cam:ledger
* {on_board(TARI2)} [The third seat # mark:tari2]
    ~ n11_mark = TARI2
    ~ n11_right = true
    DIR: A small mark beside "one, soaked". # sfx:pencil
    OTHER TARI: You still press too hard. # look:tari2:ledger
* {on_board(ESE)} [Nurse Ese # mark:ese]
    ~ n11_mark = ESE
    DIR: A small mark beside her name. # sfx:pencil
    ESE: If that is my bill, send it to the ministry.
* {on_board(FELIX)} [Felix # mark:felix]
    ~ n11_mark = FELIX
    DIR: A small mark beside his name. # sfx:pencil
    FELIX: Is that about the catfish? I can explain the catfish.
* {on_board(EBI)} [Papa Ebi # mark:ebi]
    ~ n11_mark = EBI
    DIR: A small mark beside his name. # sfx:pencil
    PAPA EBI: Mark me twice. I am old. One may not hold.
* {on_board(BLESSING)} [Blessing # mark:blessing]
    ~ n11_mark = BLESSING
    DIR: A small mark beside her name. # sfx:pencil
    BLESSING: Mark him too. He is also a passenger. # look:blessing:ledger
* [Leave the page as it is # mark:none]
    DIR: Tari closes the book on the pencil. # sfx:book_close # beat
    { n11_carried:
        OTHER TARI: Some nights I left it too.
    }
-
DIR: The others go still, the way people do in here. The engine sounds far off. # cam:wide_fog # do:close_ledger # beat:long
{ not n11_carried:
    DIR: Tari counts, without meaning to. Somewhere near ninety, the fog begins to thin. # beat:long
    -> out_of_fog
}
OTHER TARI: Now. Ask. # act:tari2:lift_brim # cam:two_faces
TARI: Ask what?
OTHER TARI: You have a list in your head. It is my list. Three of them fit before the far side.
-> questions ->
OTHER TARI: That is three. # act:tari2:lower_brim
TARI: I have more.
OTHER TARI: I know. So did I. # beat
-> out_of_fog

= out_of_fog
DIR: The fog ends like a curtain. The Far Shore: one lamp on the landing, and the pump. # do:leave_fog # route:88 # cam:bow # sfx:pump
{ town_radio == RADIO_STRANGER:
    ANNOUNCER: —and that concludes tomorrow's programmes. # radio:on # radio
- else:
    SUNNY: —so now you know. Sleep, if you still can. # radio:on # radio
}
-> shore

// ---------------------------------------------------------------------
// Three questions, six on offer. A tunnel: entered from the fog when the
// passenger is aboard, and from dawn when they were left on the jetty.
// Everything is kept in n11_q1..3, so a resume loses nothing.
// ---------------------------------------------------------------------
= questions
{ asked_count() >= 3:
    ->->
}
{ asked_count() == 2:
    OTHER TARI: One more. Choose it well. I did not.
}
+ {not asked(Q_FATHER)} [What did my father count? # ask:father]
    -> q_father
+ {not asked(Q_GATE)} [Who was at the gate? # ask:gate]
    -> q_gate
+ {not asked(Q_WARISO)} [Did Wariso say it? # ask:wariso]
    -> q_wariso
+ {not asked(Q_DAUDA)} [Where was Dauda? # ask:dauda]
    -> q_dauda
+ {not asked(Q_NENGI)} [Did the child get out? # ask:nengi]
    -> q_nengi
+ {not asked(Q_END)} [How does it end? # ask:end]
    -> q_end

= q_father
~ note_q(Q_FATHER)
TARI: What did my father count?
OTHER TARI: What you count. One fare too many. Eleven nights of it.
OTHER TARI: Then a line with nothing on it. # beat
{ proof_ledger:
    OTHER TARI: You have let somebody read his book. Good. I kept it in the locker, like a sin.
- else:
    OTHER TARI: He did not write it to be hidden. Leave his book open on Dauda's counter tonight.
    OTHER TARI: I kept it in the locker. Like a sin.
}
~ proof_ledger = true
-> questions

= q_gate
~ note_q(Q_GATE)
TARI: Who was at the gate?
{
- not trust_gate:
    // (A sacked Boma always has trust_gate: only the photographs sack her.)
    OTHER TARI: Boma. On shift, alone, with an order in her pocket telling her to wait.
    OTHER TARI: She never knew me well enough to hear me. That takes longer than one night.
    OTHER TARI: I am sorry. That one I cannot hand you. # beat
- boma_goes_anyway:
    OTHER TARI: Boma. Because I had asked her to be. Keep that as it is.
    OTHER TARI: The child ran for her. The child is fast. # beat
- boma_job == BOMA_SACKED:
    OTHER TARI: Nobody who knew the wheel. Boma was two streets away, with her bag packed.
    OTHER TARI: I never asked her. I thought a sacked woman owed me nothing.
    OTHER TARI: She would have come. Send word tonight. # beat
    ~ boma_goes_anyway = true
- else:
    OTHER TARI: Boma. On shift, with an order in her pocket telling her to wait for a phone call.
    OTHER TARI: Tell her tonight she need not wait for it. She will take it from you. # beat
    ~ boma_goes_anyway = true
}
-> questions

= q_wariso
~ note_q(Q_WARISO)
TARI: Did Wariso say it?
{
- proof_wariso:
    OTHER TARI: He said it. You are already holding it. Stop keeping it safe.
    OTHER TARI: A thing like that is no use in a locker. # beat
- wariso_state == WARISO_SHAKEN:
    OTHER TARI: He wrote it. At the end, on his own roof, in my book.
    DIR: The passenger takes off the cap. Inside the band, a folded page. It goes on the ledger. # act:tari2:page_from_cap # cam:close:page # sfx:paper_crisp
    ~ proof_wariso = true
    LEDGER: A page torn from a ledger like this one. Wariso's hand, three names. Dated tomorrow. # sfx:pencil
    OTHER TARI: It was no use to me by then. It may be some use a day early. # beat
- else:
    OTHER TARI: No. He said "the small one" until the stairs were wet. Then he said nothing.
    OTHER TARI: Don't spend tomorrow on him. I did. # beat
}
-> questions

= q_dauda
~ note_q(Q_DAUDA)
TARI: Where was Dauda?
OTHER TARI: On the Old Jetty. Holding my rope. # beat
TARI: He did not cross?
{ trust_dauda:
    OTHER TARI: He said somebody has to hold the rope. I did not argue. I always argue.
- else:
    OTHER TARI: We were not speaking. He held the rope, I took it, nobody said anything.
}
OTHER TARI: Go and sit with him before morning. I checked the fuel instead. # beat
-> questions

= q_nengi
~ note_q(Q_NENGI)
TARI: Did the child get out?
DIR: The passenger looks at the boards for a while. # act:tari2:look_down # beat:long
OTHER TARI: Yes.
OTHER TARI: She argued the whole way. She was the last one I had to argue with.
OTHER TARI: She asked me for something. I said yes. I would say it again. # beat
-> questions

= q_end
~ note_q(Q_END)
TARI: How does it end?
OTHER TARI: If I tell you, you'll stop looking. # beat:long
TARI: Looking for what?
OTHER TARI: Ask me something I can carry.
-> questions

// ---------------------------------------------------------------------
=== shore ===
DIR: The Far Shore landing. Water over the three lowest steps. One lamp. # phase:shore # save:shore # do:dock # route:100 # cam:landing
{ on_board(ESE):
    ESE: Don't wait. I will come back at six with the pump boys and a full carton. # act:ese:leave
}
{ on_board(FELIX):
    FELIX: Chandelier, I am coming. Pilot, I am still thinking. Slowly. # act:felix:leave # sfx:waders
}
{ on_board(EBI):
    PAPA EBI: Two fish, delivered. Greet your passenger for me. I did not get the name. # act:ebi:leave
}
{ on_board(BLESSING):
    DIR: A man stands under the landing lamp, pump grease to both elbows. He does not come down. # cam:close:landing_lamp # look:blessing:husband
    BLESSING: See your father. On time. Mark the day.
    DIR: He holds his arms out wrong. She climbs to him and corrects them. # act:blessing:leave # beat
}
{ n11_carried:
    TARI: Far Shore. Last stop.
    OTHER TARI: Not mine. I never get down here. Neither do you.
    DIR: Tari turns Patience round. The passenger is already facing the way home. # do:cast_off # cam:shore_back # route:90
- else:
    DIR: Tari turns Patience round at once. Somebody is waiting on a mooring post. # do:cast_off # cam:shore_back # route:90
}
-> dawn

// ---------------------------------------------------------------------
=== dawn ===
DIR: The Old Jetty again. The kerosene lamp is low. Dauda at the booth, awake, facing the other way. # phase:dawn # save:dawn # route:0 # clock:0335 # cam:booth
{ not n11_carried:
    -> on_the_post
}
DIR: The passenger stays in the third seat, eyes shut, cap low. # look:tari:tari2
-> errands

// Left on the jetty: the three questions are asked here.
= on_the_post
DIR: The passenger is still on the mooring post, under the lamp. The boards under it are wet. # look:tari:tari2 # cam:close:tari2
OTHER TARI: You came back. I knew. It is different to see it.
TARI: You knew my nurse's name. You know my cleat.
OTHER TARI: Sit. You have a list in your head. It is my list. Three, before it is light. # act:tari2:lift_brim # cam:two_faces
-> fog.questions ->
OTHER TARI: That is three. # act:tari2:lower_brim
TARI: I have more.
OTHER TARI: I know. So did I. # beat
-> errands

// What the answers set, Tari does before anything else.
= errands
{ asked(Q_FATHER):
    DIR: Tari lays the Captain's old ledger open on the booth counter, a stone on the page. # act:tari:leave_old_ledger # show:old_ledger_on_counter
}
{ asked(Q_GATE) && boma_goes_anyway:
    DIR: Tari writes four words on a ticket stub and gives it to Tonye, for Boma. # act:tari:send_word
}
OTHER TARI: An hour before light. Enough for one thing. I know which one I did.
* [Go and sit with Dauda # dawn:mend]
    -> do_mend
* [Ready the boat # dawn:prepare]
    -> do_prepare
* [Sleep # dawn:rest]
    -> do_rest

= do_mend
~ temp already = trust_dauda
~ n11_dawn = N11_MEND
~ trust_dauda = true
DIR: The booth. Dauda does not turn round. He moves along the bench instead. # cam:booth # act:dauda:make_room
{ already:
    DAUDA: You came to say something.
    TARI: No. To sit.
    DAUDA: Good. I am tired of people who come to say something.
- else:
    TARI: I made you say it. The other night. I should not have.
    DAUDA: You made me break a promise to you. Who do I report you to? You?
    DAUDA: Sit. The tea is cold. That is your punishment. # beat
}
{ asked(Q_DAUDA):
    TARI: Tomorrow night, if I tell you to get in the boat.
    DAUDA: Somebody has to hold the rope.
    DIR: Tari has heard that sentence once already tonight. # look:tari:dauda # beat:long
- else:
    DIR: They pass the lid back and forth. Neither of them mentions tomorrow. # act:dauda:pour_tea # beat:long
}
DIR: On the boat, the fuel can stays half full. Nobody sleeps. # cam:fuel_can
OTHER TARI: I checked the fuel instead. Twice. # look:tari2:booth
-> after_action

= do_prepare
~ n11_dawn = N11_PREPARE
DIR: Tari fills the tank, then the spare can, from the booth's drum. Greases the wheel. Pumps the bilge dry. # act:tari:fuel_boat # cam:fuel_can # sfx:fuel_pour
DAUDA: That drum is for the booth generator.
TARI: Write it down.
DIR: Dauda writes, with the biro in his fist. He underlines one word twice. # act:dauda:write_debt
LEDGER: Owed to the booth: one drum of diesel. Tari. # sfx:pencil
DIR: He shuts the booth. Neither of them has crossed the ten steps between. # sfx:shutter # beat
OTHER TARI: I did that. But not the spare can. Good. # look:tari2:fuel_can
-> after_action

= do_rest
~ n11_dawn = N11_REST
DIR: Tari lies down along the first two seats, the ledger for a pillow. # act:tari:lie_down # cam:seats
OTHER TARI: Sleep. I did not. Look at me.
DIR: The fuel can stays half full. The booth lamp goes out without anybody crossing to it. # cam:booth # beat
{ n11_carried:
    DIR: Tari sleeps. In the third seat, somebody keeps the watch. # cam:helm_dawn # beat:long
- else:
    DIR: Tari sleeps. On the mooring post above, somebody keeps the watch. # cam:helm_dawn # beat:long
}
-> after_action

= after_action
~ temp before = halima_state
~ halima_may_return()
{ before != halima_state:
    DAUDA: Tari! The booth phone. That inspector is on the road back. With signatures. # act:dauda:call_out
}
-> lastbeat

// ---------------------------------------------------------------------
=== lastbeat ===
DIR: First grey light. The jetty lamp is still burning, small in the grey. # phase:lastbeat # save:lastbeat # cam:helm_dawn # music:none
DIR: The other one stands under it on the jetty, the Captain's cap pulled low, looking up at the flame. # act:tari2:look_at_lamp # cam:close:tari2
TARI: You never said where you got on.
OTHER TARI: I waited at the jetty until the lamp went out. Nobody came. # beat:long
~ clue_lamp_out = true
LEDGER: "Until the lamp went out." It is burning now. # clue:lamp_out # sfx:pencil
TITLE: Nobody from Tomorrow # card:next
-> END
