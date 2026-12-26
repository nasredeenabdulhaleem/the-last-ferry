// =====================================================================
// NIGHT 2: SMOKE
// From tomorrow: Mama Risi (RISI). For her the shop burned "last night",
// which is tonight, in the small hours. Tonight's Mama Risi is in her shop
// up the bank the whole time, frying. The two never meet.
// Waiting: Mama Risi, Papa Ebi, Corper Zainab, Felix. Three seats.
// Dauda stays at the booth; the shop up the bank can be looked at.
// Reads: n01_mark, n01_dawn (recap), n01_fish (one line at boarding).
// Sets: n02_seat1..3, n02_carried, n02_mark, n02_right, n02_dawn,
//       town_shop, risi_by_water, trust_risi (WARN only), dauda_bond (+1),
//       clue_smoke_smell, clue_shop_lit, clue_burned_key, item_burned_key.
// Scores: trust_risi on WARN. Offered whatever the seats, mark or ride.
// If she is told her lamp is on (crossing), she shuts down until the fog:
// that is rule 3, shown and never said.
// =====================================================================

INCLUDE state.ink
INCLUDE ledger.ink

~ begin_night(2)
-> recap

=== function on_board(who) ===
~ return has_seat(n02_seat1, n02_seat2, n02_seat3, who)

=== function seats_taken() ===
~ return seats_used(n02_seat1, n02_seat2, n02_seat3)

// Mama Risi is aboard and has not been told about her lamp.
// Only for use inside the crossing (it reads a visit count).
=== function risi_talks() ===
~ return on_board(RISI) && not crossing.shop_carried.told

// ---------------------------------------------------------------------
// Sunny's source is Dauda, who talks. Sets nothing.
// ---------------------------------------------------------------------
=== recap ===
SUNNY: Kelewe! Midnight Sunny. For those who slept early, last night's report. # phase:recap # save:recap # cam:black # radio:on # radio # music:sunny
SUNNY: Patience carried three. Mama Risi, Dauda, and one small somebody in a hood. # radio
{
- n01_mark == RISI:
    SUNNY: My source at the ticket booth says the pilot wrote Mama Risi's waist in the book. # radio
- n01_mark == DAUDA:
    SUNNY: My source at the ticket booth got a pencil mark beside his name. He is still complaining. # radio
- n01_mark == GIRL:
    SUNNY: In the fog, the pilot marked the small one in the book. The way the father marked. # radio
- else:
    SUNNY: In the fog, the pilot opened the father's book. And closed it again. # radio
}
{ n01_dawn == N01_HAND_IN:
    SUNNY: One banknote went to the bank people as a fake. My source will not swear it arrived. # radio
- else:
    SUNNY: One banknote, too clean for Kelewe, is sleeping in that ledger. Not in the tin. # radio
}
SUNNY: The small somebody stayed on the Far Shore. Nobody has come asking for her. Nobody. # radio # beat
SUNNY: Tonight. Eleven thirty-five, dry sky, not one cloud. Patience is the last boat. # radio
TITLE: Smoke # card:night
-> jetty

// ---------------------------------------------------------------------
=== jetty ===
DIR: The Old Jetty. A dry night, no wind. Up the bank, Mama Risi's shop lamp burns as always. # phase:jetty # save:jetty # cam:jetty_wide # clock:2335 # route:0
DIR: Four people are waiting. Dauda is in his booth with the ticket roll. # cam:over_tari
-> hub

= hub
+ [Mama Risi, under the lamp # hotspot:risi]
    -> look_risi
+ [Papa Ebi, with his cooler # hotspot:ebi]
    -> look_ebi
+ [Corper Zainab, with her books # hotspot:zainab]
    -> look_zainab
+ [Felix, in uniform # hotspot:felix]
    -> look_felix
+ {not look_dauda} [Dauda, in the booth # hotspot:dauda]
    -> look_dauda
+ {not look_shop} [The shop, up the bank # hotspot:shop]
    -> look_shop
+ {seats_taken() == 3} [Ring the bell # hotspot:bell]
    -> boarding

// ---- Mama Risi (from tomorrow) --------------------------------------
= look_risi
{ not seen_risi:
    -> seen_risi
}
-> ask_risi

= seen_risi
DIR: Mama Risi under the jetty lamp, a wrapper over her head. No basket. Her back is to the bank. # look:tari:risi # cam:close:risi # music:risi
MAMA RISI: Tari. You are still running? After everything?
* [After what, Mama?]
    TARI: After what, Mama?
    MAMA RISI: After what. Hear this child. # beat
    MAMA RISI: Twenty-six years, Tari. Finished before the cock could crow.
* [No basket tonight?]
    TARI: No basket tonight?
    MAMA RISI: Basket of what? Fire has fried everything I own.
    MAMA RISI: Even the basket.
* [(Say nothing.) # silence]
    DIR: Tari steps closer. Her wrapper smells of burnt plastic and wet ash. # beat
    { not clue_smoke_smell:
        ~ clue_smoke_smell = true
        LEDGER: Mama Risi smells of smoke. House smoke, not kitchen. # clue:smoke_smell # sfx:pencil
    }
    MAMA RISI: Don't look at me like that. I have cried finish.
- -> ask_risi

= ask_risi
+ {not on_board(RISI) && seats_taken() < 3} [Give her a seat # seat:risi]
    ~ take_seat(n02_seat1, n02_seat2, n02_seat3, RISI)
    MAMA RISI: I will sit facing front. Don't let me see that bank.
+ {on_board(RISI)} [Ask her to wait # unseat:risi]
    ~ leave_seat(n02_seat1, n02_seat2, n02_seat3, RISI)
    MAMA RISI: Wait for what? Hm. Do your work, Tari.
+ [Look at somebody else # go:back]
- -> hub

// ---- Papa Ebi: smoked fish. The innocent smoke. ----------------------
= look_ebi
{ not seen_ebi:
    -> seen_ebi
}
-> ask_ebi

= seen_ebi
DIR: Papa Ebi on an upturned crate, a cooler tied shut with rope between his feet. # look:tari:ebi # cam:close:ebi
PAPA EBI: Pilot. Catfish, smoked this afternoon. The resort cook is waiting for it.
* [At midnight?]
    TARI: The cook buys fish at midnight?
    PAPA EBI: Cook buys when Ebi comes. Ebi comes when the fish is ready.
* [It smells like a bush fire.]
    TARI: That cooler smells like a bush fire.
    PAPA EBI: Mangrove wood. Sweet smoke. You young people cannot tell smoke from smoke.
* [(Say nothing.) # silence]
    DIR: Tari nods at the cooler and says nothing. # beat
    PAPA EBI: Good. You don't talk. Fish also doesn't talk. We will travel well.
- -> ask_ebi

= ask_ebi
+ {not on_board(EBI) && seats_taken() < 3} [Give him a seat # seat:ebi]
    ~ take_seat(n02_seat1, n02_seat2, n02_seat3, EBI)
    PAPA EBI: The fish thanks you. I also.
+ {on_board(EBI)} [Ask him to wait # unseat:ebi]
    ~ leave_seat(n02_seat1, n02_seat2, n02_seat3, EBI)
    PAPA EBI: Me, wait? Hm. The fish is smoked. It can wait.
+ [Look at somebody else # go:back]
- -> hub

// ---- Corper Zainab: the wet umbrella on a dry night ------------------
= look_zainab
{ not seen_zainab:
    -> seen_zainab
}
-> ask_zainab

= seen_zainab
DIR: Corper Zainab in khaki, a pile of exercise books on her knees. Beside her an umbrella drips on the planks. # look:tari:zainab # cam:close:zainab # sfx:drip
ZAINAB: Good evening. Please, this is the last boat? I cannot miss it again.
* [That umbrella is wet.]
    TARI: That umbrella is wet. It has not rained in a week.
    ZAINAB: Primary Four spilled palm oil on it. I washed it at the school tap.
* [Again?]
    TARI: Again?
    ZAINAB: Last week I marked scripts till twelve. I slept on two desks.
    ZAINAB: Two hundred and eleven days of service left. I am counting.
* [(Say nothing.) # silence]
    DIR: Tari looks at the pile of books. # look:tari:zainab.books # beat
    ZAINAB: Forty compositions. "My Town." Thirty-eight of them are about this ferry.
- -> ask_zainab

= ask_zainab
+ {not on_board(ZAINAB) && seats_taken() < 3} [Give her a seat # seat:zainab]
    ~ take_seat(n02_seat1, n02_seat2, n02_seat3, ZAINAB)
    ZAINAB: Thank you. God bless you. I will not touch anything.
+ {on_board(ZAINAB)} [Ask her to wait # unseat:zainab]
    ~ leave_seat(n02_seat1, n02_seat2, n02_seat3, ZAINAB)
    ZAINAB: Oh. All right. I understand.
+ [Look at somebody else # go:back]
- -> hub

// ---- Felix: a fire extinguisher, going to the wrong shore ------------
= look_felix
{ not seen_felix:
    -> seen_felix
}
-> ask_felix

= seen_felix
DIR: Felix in his guard uniform, cap dead straight. He holds a fire extinguisher like a baby. # look:tari:felix # cam:close:felix
FELIX: Evening, Pilot. This one is resort property. It travels on my lap.
* [Where is the fire?]
    TARI: Where is the fire?
    FELIX: No fire. Inspection. Every wall must carry one before opening night.
* [You filled it on this side?]
    TARI: You came all this way to fill it?
    FELIX: Old Jetty side is cheaper. Please, Oga Wariso must not hear that.
* [(Say nothing.) # silence]
    DIR: Tari looks at the extinguisher. Felix turns its gauge to the lamp. # act:felix:show_gauge # beat
    FELIX: Full. I checked the needle. Twice.
- -> ask_felix

= ask_felix
+ {not on_board(FELIX) && seats_taken() < 3} [Give him a seat # seat:felix]
    ~ take_seat(n02_seat1, n02_seat2, n02_seat3, FELIX)
    FELIX: Thank you, Pilot. We will both behave.
+ {on_board(FELIX)} [Ask him to wait # unseat:felix]
    ~ leave_seat(n02_seat1, n02_seat2, n02_seat3, FELIX)
    FELIX: No problem. I am trained to stand.
+ [Look at somebody else # go:back]
- -> hub

// ---- Dauda (not crossing tonight) ------------------------------------
= look_dauda
DIR: Dauda in the booth, the ticket roll hooked on his thumb. # look:tari:dauda # cam:close:dauda
DAUDA: Three tickets. Ebi, the corper, the guard. Tonight I am a rich man.
* [Three? Four are waiting.]
    TARI: Three? Mama Risi is holding a ticket.
    DAUDA: Not from this window. Maybe she fried one.
    DIR: He looks along the jetty at her, and the joke leaves his face. # look:dauda:risi # beat
    DAUDA: Why is she crying?
* [You're not crossing tonight?]
    TARI: You're not crossing tonight?
    DAUDA: The resort paid half. I am half satisfied. I will sleep here, fully.
* [(Say nothing.) # silence]
    DIR: Tari leans on the booth. Dauda tears off one ticket and hands it over. # act:dauda:give_ticket # beat
    DAUDA: Souvenir. Now stop thinking about that child. She is fine.
- -> hub

// ---- The shop (tonight's Mama Risi is inside it) ----------------------
= look_shop
DIR: Up the bank, the shop. Shutter half down, lamp on, the same as every night. # look:tari:shop # cam:shop_long
SOUND: Oil hissing in a pan. Somebody inside is singing along with a radio. # sfx:frying_far
{ not clue_shop_lit:
    ~ clue_shop_lit = true
    LEDGER: Risi's shop is lit. Somebody is frying inside. # clue:shop_lit # sfx:pencil
}
-> hub

// ---------------------------------------------------------------------
=== boarding ===
~ n02_carried = on_board(RISI)
DIR: Tari rings the bell. Twice. # phase:boarding # save:boarding # sfx:bell_twice # cam:seats
{ on_board(EBI):
    PAPA EBI: Help me with this cooler. Gently. It has travelled more than you. # act:ebi:board
    LEDGER: Papa Ebi. One ticket. One cooler, smoked catfish. # fare:ebi # sfx:pencil
}
{ on_board(ZAINAB):
    ZAINAB: Please, where do I sit? I don't want to disturb the balance. # act:zainab:board
    TARI: It's a ferry, not a canoe. Sit.
    LEDGER: Corper Zainab. One ticket. Forty exercise books. One wet umbrella. # fare:zainab # sfx:pencil
}
{ on_board(FELIX):
    FELIX: Permission to board with equipment. # act:felix:board
    TARI: Granted. If it goes off, you are swimming.
    LEDGER: Felix. One ticket. One fire extinguisher, resort property. # fare:felix # sfx:pencil
}
{ on_board(RISI):
    -> risi_boards
}
-> risi_stays

= risi_boards
{ not on_board(EBI):
    PAPA EBI: Go, go. The fish and I will sleep here. Smoked fish is patient. # act:ebi:wave
}
{ not on_board(ZAINAB):
    ZAINAB: It's fine. I washed this umbrella for nothing. Two desks again. # act:zainab:wave
}
{ not on_board(FELIX):
    FELIX: No problem, Pilot. Tonight I will guard the jetty instead. # act:felix:salute
}
DIR: Mama Risi comes down last and sits facing the bow, her back to the town. # act:risi:board # music:risi
DIR: Tari tears her ticket. Dauda's paper, Dauda's stamp. The date is rubbed black with soot. # act:tari:tear_ticket # sfx:ticket_tear
LEDGER: M. Risi. One ticket, sooty. No basket. # fare:risi # sfx:pencil
{ on_board(EBI):
    PAPA EBI: Who is burning? That one is not my fish. # act:ebi:sniff
    PAPA EBI: My fish is wood smoke. That is house smoke.
- else:
    FELIX: Please, is something burning? I am equipped. # act:felix:raise_extinguisher
    ZAINAB: It's not the boat. It's... sorry, Ma. # look:zainab:risi
}
{ not clue_smoke_smell:
    ~ clue_smoke_smell = true
    LEDGER: Mama Risi smells of smoke. House smoke, not kitchen. # clue:smoke_smell # sfx:pencil
}
MAMA RISI: Smell me well. It is all I carried out.
* [Sorry, Mama.]
    TARI: Sorry, Mama.
    MAMA RISI: Sorry for what? Did you light it? # beat
* [Carried out of where?]
    TARI: Carried out of where?
    MAMA RISI: Of where. # look:risi:tari
    MAMA RISI: Tari, I cannot explain my own life to you tonight.
* [(Say nothing.) # silence]
    DIR: Tari gives her a hand down to the seat instead. # act:tari:offer_hand # beat
    MAMA RISI: Good. Talking will not build it back.
-
{ n01_fish:
    MAMA RISI: Two nights ago I gave you fish. The burnt one. Now look at the two of us.
- else:
    MAMA RISI: Two nights ago I refused you fish. See how God has answered me.
}
TARI: That was last night, Mama.
MAMA RISI: Last night I was carrying buckets. Don't teach me my nights. # beat
DIR: The engine starts. # sfx:engine_start
-> crossing

= risi_stays
DIR: Mama Risi does not argue. She comes to the edge of the jetty. # act:risi:come_to_edge # music:risi
MAMA RISI: Then carry this across for me. The landlord's boy meets the last boat.
DIR: A knotted handkerchief, heavy in the middle. It smells of burnt plastic and wet ash. # act:risi:give_bundle # show:risi_bundle
PAPA EBI: That one is not my fish. My fish is wood smoke. That is house smoke. # act:ebi:sniff
{ not clue_smoke_smell:
    ~ clue_smoke_smell = true
    LEDGER: Mama Risi smells of smoke. House smoke, not kitchen. # clue:smoke_smell # sfx:pencil
}
MAMA RISI: Don't open it. I have looked at it enough.
* [Go home and sleep, Mama.]
    TARI: Go home and sleep, Mama.
    MAMA RISI: Home is standing. It is the shop I cannot pass. # beat
* [What is it?]
    TARI: What is it?
    MAMA RISI: Twenty-six years. See how small it folds.
* [(Say nothing.) # silence]
    DIR: Tari puts the bundle on the shelf by the wheel. # act:tari:shelve_bundle # beat
    MAMA RISI: Thank you. You, at least, don't ask.
-
DIR: She walks back up the jetty, looking at her feet and not at the bank. # act:risi:walk_away # beat
DIR: The engine starts. # sfx:engine_start
-> crossing

// ---------------------------------------------------------------------
=== crossing ===
DIR: Patience leaves the jetty. Flat water. Astern, the town lights and one shop lamp. # phase:crossing # save:crossing # do:cast_off # route:5 # clock:2340 # cam:helm
SUNNY: Midnight Sunny on Radio Kelewe, keeping you company till the water sleeps. # radio # music:sunny
SUNNY: Eleven forty. One lamp on the lagoon. Drive well, Tari. # radio
{ rough():
    { on_board(EBI):
        PAPA EBI: Easy, Pilot. This fish has died once already. # act:ebi:hold_cooler
    - else:
        FELIX: Pilot, please. This thing is under pressure. # act:felix:hug_extinguisher
    }
}
{ n02_carried:
    -> shop_carried
}
-> shop_others

// She is aboard. The lamp is behind her head and she will not turn.
= shop_carried
DIR: Mama Risi sits rigid, facing the bow. Behind her head, small and steady, her own shop lamp. # cam:risi_and_shore # route:12
MAMA RISI: Nobody should tell me how it looks from the water. I have seen it from land.
* (told) [Mama. Your lamp is on.]
    TARI: Mama. Your lamp is on. I can see it from here.
    DIR: She does not turn. Her hands go still in her lap. # act:risi:freeze # beat:long
    MAMA RISI: I carried the ash out myself, Tari. With these hands.
    MAMA RISI: Don't do that to me.
    DIR: She pulls the wrapper down over her face. # act:risi:cover_face # music:none
* [What happened, Mama?]
    TARI: What happened, Mama?
    MAMA RISI: Last night. Small hours. They say stove. I say I turned it off.
    MAMA RISI: Even you came with a bucket. Late. But you came.
    TARI: Me?
    MAMA RISI: Who else in Kelewe walks like that?
* [(Say nothing.) # silence]
    DIR: Tari looks back at the lamp, then at her. # look:tari:shop # beat
    MAMA RISI: Yes. Look at it for me. Then tell me nothing.
-
{ not clue_shop_lit:
    ~ clue_shop_lit = true
    LEDGER: Her shop lamp is on behind her. She will not turn round. # clue:shop_lit # sfx:pencil
}
-> radio_one

// She was left on the jetty. All three regulars are aboard.
= shop_others
FELIX: That woman on the bench. That was Mama Risi? # route:12
ZAINAB: She said everything burned. I did not know what to say to her.
PAPA EBI: Burned? Corper, turn your head. # look:ebi:shop
DIR: Astern, among the town lights, the shop lamp. Small and steady. # cam:shore_back # look:tari:shop # beat
{ not clue_shop_lit:
    ~ clue_shop_lit = true
    LEDGER: Risi says her shop burned. Her shop lamp is on. # clue:shop_lit # sfx:pencil
}
FELIX: I bought fish from her on my way down. Twenty minutes ago. She was laughing.
* [She gave me something to carry.]
    TARI: She gave me something to carry across.
    PAPA EBI: I smelled it. Pilot, don't carry what you cannot name.
* [People cry for many reasons.]
    TARI: People cry for many reasons.
    ZAINAB: She was not crying like many reasons. She was crying like one.
* [(Say nothing.) # silence]
    DIR: Tari looks at the bundle on the shelf, then at the water. # beat
    PAPA EBI: Hm. Preye's child. The mouth is locked like the father's.
- -> radio_one

= radio_one
SUNNY: Dedication time. Kunle says: Ifeoma, two days to go. # radio # route:26 # clock:2345
SUNNY: Ifeoma has still not replied. Kunle, my brother, buy more credit. # radio
{ risi_talks():
    MAMA RISI: Two days? It is tomorrow. This Sunny cannot count.
    { on_board(ZAINAB):
        ZAINAB: Day after tomorrow, Ma. The whole school is invited.
    - else:
        PAPA EBI: Day after tomorrow, Mama. I am supplying the fish.
    }
    MAMA RISI: Is it? # beat
    MAMA RISI: Since the fire my days are not standing in line.
- else:
    { on_board(ZAINAB):
        ZAINAB: The whole school is invited. I have nothing to wear but khaki. # losable
    }
}
{ on_board(EBI):
    -> ebi_talk ->
}
{ on_board(ZAINAB):
    -> zainab_talk ->
}
{ on_board(FELIX):
    -> felix_talk ->
}
-> risi_turn

= ebi_talk
DIR: Papa Ebi keeps one foot on the cooler, as if it might leave without him. # act:ebi:foot_on_cooler # route:34 # cam:close:ebi
PAPA EBI: Forty years I have crossed this water. With your father, mostly.
PAPA EBI: He charged me for the fish also. One fare for Ebi, one for the catch. # losable
* [Fish is cargo.]
    TARI: Fish is cargo. He was right.
    PAPA EBI: You see? The blood does not lie. # losable
    { risi_talks():
        MAMA RISI: Charge him, Tari. That cooler is sitting better than me.
    }
* [Did he ever turn back?]
    TARI: Did he ever turn back? For somebody?
    PAPA EBI: Preye? Once. For a woman's slipper. Then he charged her double.
* [(Say nothing.) # silence]
    DIR: Tari watches the water ahead. # beat
    PAPA EBI: Mm. He drove like that too. As if the water was reading to him.
- ->->

= zainab_talk
DIR: Zainab tilts an exercise book to the lamp, red pen ready. # act:zainab:mark_book # route:42 # cam:close:zainab
ZAINAB: "My town is Kelewe. It has one ferry and the ferry has one Tari." Seven over ten.
* [Only seven?]
    TARI: Only seven?
    ZAINAB: He spelled ferry with one R. I cannot reward that.
* [What do they write about the fog?]
    TARI: What do they write about the fog?
    ZAINAB: One says God's curtain. One says it is where the boat goes to think.
* [(Say nothing.) # silence]
    DIR: She waits for an opinion, gets none, and marks it herself. # sfx:pen_tick # beat
    ZAINAB: Seven. You are right. It must not enter the child's head.
-
{ smooth():
    ZAINAB: Where I come from there is no water. Only road. Here even my dreams are wet. # losable
}
->->

= felix_talk
DIR: Felix polishes the extinguisher's gauge with his cuff. # act:felix:polish_gauge # route:50 # cam:close:felix
FELIX: Opening night, even governors will come. Oga Wariso says everything must be dry and shining.
* [Dry?]
    TARI: Dry?
    FELIX: The beach. The car park. He hates wet sand. Don't ask me why.
* [Is the guard invited?]
    TARI: And the night guard? Is he invited?
    FELIX: I am invited to stand at the gate. In a new cap.
* [(Say nothing.) # silence]
    DIR: Tari says nothing. Felix sits up straighter, as if that was a question. # beat
    FELIX: You don't believe me. Come and see the chandeliers. From outside.
-
{ smooth():
    FELIX: Between us. Every morning we pump water out of that car park before he comes. # act:felix:lower_voice
    FELIX: It was not there last month.
- else:
    DIR: A wave slaps the hull. Felix shuts his mouth and hugs the extinguisher. # act:felix:hug_extinguisher # sfx:hull_slap
}
{ risi_talks():
    MAMA RISI: Carry that thing to my shop. You are one night late. # look:risi:felix # beat
}
->->

// Her turn: open if the ride is kind, shut if she was told.
= risi_turn
{ not n02_carried:
    -> radio_two
}
{ shop_carried.told:
    -> risi_shut
}
{ smooth():
    -> risi_opens
}
-> risi_quiet

= risi_opens
MAMA RISI: The landlord has been begging me. A new shop, uphill, by the school. # act:risi:soften # music:risi # route:58
MAMA RISI: I said never. I was on that corner before the jetty had a lamp.
MAMA RISI: Now I am carrying him his key. Maybe God moves some people by fire.
* [You would leave the corner?]
    TARI: You would leave the corner?
    MAMA RISI: The corner has left me. # beat
    MAMA RISI: Uphill, customers will arrive tired. Tired people buy more.
* [Uphill is far from the boats.]
    TARI: Uphill is far from the boats.
    MAMA RISI: And far from you. Who will insult your driving?
* [(Say nothing.) # silence]
    DIR: Tari keeps the boat level. # beat:long
    MAMA RISI: You are carrying me like eggs tonight. I have noticed. Thank you.
- -> radio_two

= risi_quiet
MAMA RISI: Tari, abeg. I have been shaken enough since yesterday. # act:risi:grip_seat # route:58
DIR: She holds the seat with both hands and closes her eyes. # beat
-> radio_two

= risi_shut
DIR: Mama Risi has not moved. Under the wrapper, she breathes as if she is counting it. # cam:close:risi # route:58 # beat:long
{ on_board(EBI):
    PAPA EBI: Pilot. You have shut her like a door. # look:ebi:tari
- else:
    ZAINAB: She is shaking. What did you say to her? # look:zainab:risi
}
-> radio_two

= radio_two
SUNNY: Water report. Gate Nine says normal. Gate Nine always says normal. # radio # route:62 # clock:2354
SUNNY: Nothing else to report. No fight, no fire, no birth. Kelewe, you are boring me. # radio
{ n02_carried:
    { shop_carried.told:
        DIR: Under the wrapper, nothing. Not even at the word. # beat
    - else:
        MAMA RISI: No fire. Hm. This radio is deaf. # beat
    }
- else:
    FELIX: No fire. So this one is still decoration. # act:felix:pat_extinguisher # losable
}
DIR: Ahead, the fog. The same wall in the same place. # cam:bow # route:68 # sfx:engine_muffle
{ on_board(ZAINAB):
    ZAINAB: It is always there. Even at noon. I can see it from the school.
- else:
    PAPA EBI: There. In my whole life it has not moved one metre.
}
SUNNY: Eleven fifty-eight on the dot, and if you are just joining u— # radio # clock:2358
-> fog

// ---------------------------------------------------------------------
// Dauda is not aboard to remember the habit. Tari has it now.
// ---------------------------------------------------------------------
=== fog ===
SOUND: The radio stops. No hiss. Nothing at all. # phase:fog # save:fog # radio:cut # do:enter_fog # route:72 # music:none
{ n02_carried:
    MAMA RISI: The same spot as the last time. I told them: taller mast.
- else:
    ZAINAB: Every night? It just stops?
    PAPA EBI: Every night. Since before you were posted anywhere.
}
DIR: Dauda is not here to say it. Tari opens the book anyway. Three fares. The pencil. # do:open_ledger # cam:ledger
* {on_board(RISI)} [Mama Risi # mark:risi]
    ~ n02_mark = RISI
    ~ n02_right = true
    DIR: A small mark beside her name. # sfx:pencil
    MAMA RISI: What are you writing? Write: no shop, no basket, and she still paid.
* {on_board(EBI)} [Papa Ebi # mark:ebi]
    ~ n02_mark = EBI
    DIR: A small mark beside his name. # sfx:pencil
    PAPA EBI: You are marking me? Mark the fish. The fish is the passenger.
* {on_board(ZAINAB)} [Corper Zainab # mark:zainab]
    ~ n02_mark = ZAINAB
    DIR: A small mark beside her name. # sfx:pencil
    ZAINAB: Is that a register? Present.
* {on_board(FELIX)} [Felix # mark:felix]
    ~ n02_mark = FELIX
    DIR: A small mark beside his name. # sfx:pencil
    FELIX: Is it the extinguisher? It is not contraband. I have the receipt.
* [Leave the page as it is # mark:none]
    DIR: Tari closes the book on the pencil. # sfx:book_close
    { n02_carried:
        MAMA RISI: Your father also wrote slowly. Then one day he wrote nothing.
    - else:
        PAPA EBI: Preye's child, Preye's book. Some nights he only looked.
    }
-
DIR: Nobody speaks. The engine sounds as if it belongs to another boat. # cam:wide_fog # beat:long
{ n02_carried:
    -> fog_key
}
-> fog_bundle

= fog_key
DIR: Mama Risi has taken something from her wrapper. She turns it over and over. # act:risi:turn_key # cam:close:risi_hands # sfx:key_scrape
DIR: A door key. The metal is blistered. Its plastic tag has melted to a bead. # cam:close:key
MAMA RISI: I locked it. I know I locked it. No thief could enter. Only fire.
* [Whose key is that?]
    TARI: Whose key is that?
    MAMA RISI: The landlord's, by morning. For twenty-six years it was mine.
* [You locked it. I believe you.]
    TARI: You locked it. I believe you.
    MAMA RISI: Thank you. Nobody else has said that today.
* [(Say nothing.) # silence]
    DIR: Tari lets the fog go by. # beat:long
    MAMA RISI: Hear how quiet. Even fire makes more noise than this place.
-
DIR: She closes her fist round the key. # act:risi:close_fist
-> fog_out

= fog_bundle
DIR: The handkerchief on the shelf by the wheel. In the fog its smell fills the boat. # cam:close:bundle
PAPA EBI: Pilot. What did that woman give you?
* [Something for her landlord.]
    TARI: Something for her landlord.
    PAPA EBI: Then her landlord has a problem. That is a burnt thing.
* [I didn't open it.]
    TARI: I didn't open it. She asked me not to.
    FELIX: If it smokes, I am ready. # act:felix:raise_extinguisher
    ZAINAB: Felix. Please.
* [(Say nothing.) # silence]
    DIR: Tari keeps both hands on the wheel. # beat:long
    ZAINAB: I can't stop smelling it. It smells like a house.
- -> fog_out

= fog_out
DIR: The fog ends like a curtain. The Far Shore lights are close. # do:leave_fog # route:88 # cam:bow
SUNNY: —and that is Kelewe tonight. Nothing burning, nothing drowning. Sleep well. # radio:on # radio
-> shore

// ---------------------------------------------------------------------
=== shore ===
DIR: The Far Shore landing. Wet steps, one new lamp, the resort dark behind its fence. # phase:shore # save:shore # do:dock # route:100 # cam:landing
{ on_board(EBI):
    PAPA EBI: The cook is at the fence already. You see? Fish keeps time. # act:ebi:leave
}
{ on_board(FELIX):
    FELIX: Thank you, Pilot. One wall is now safe. # act:felix:leave
}
{ on_board(ZAINAB):
    ZAINAB: Good night. I will tell Primary Four the ferry says hello. # act:zainab:leave
}
{ n02_carried:
    -> shore_risi
}
-> shore_bundle

= shore_risi
DIR: Mama Risi stands last. She looks at the steps, the fence, anywhere but back across the water. # act:risi:stand # cam:close:risi
DIR: Behind her, across the lagoon, the town lights. Hers is among them. # cam:risi_and_far_town # beat
MAMA RISI: My cousin's house tonight. The landlord in the morning.
* [I'll go and look at the shop.]
    TARI: When I get back, I will go and look at the shop.
    MAMA RISI: Look at what? Don't step on the roofing sheets. They are still hot.
* [Sleep, Mama.]
    TARI: Sleep, Mama.
    MAMA RISI: I will lie down. Sleep is another matter.
* [(Say nothing.) # silence]
    DIR: Tari holds out a hand. She takes it, climbing out. # act:tari:offer_hand # beat
    MAMA RISI: Ehn. The hands still have manners.
-
DIR: She goes up the steps slowly. She does not look back once. # act:risi:leave # beat
-> shore_end

= shore_bundle
DIR: The landing empties. No landlord's boy. Nobody waiting for anything. # cam:landing # beat
TARI: Hello? Something here from Mama Risi.
DIR: Up the steps a dog lifts its head, and puts it down again. # sfx:dog_sigh
DIR: Tari sets the bundle back on the shelf by the wheel. # act:tari:shelve_bundle
-> shore_end

= shore_end
DIR: Patience turns for home. Ahead, the town, and one steady lamp up the bank. # do:cast_off # cam:bow_to_town # route:90
-> dawn

// ---------------------------------------------------------------------
// Every action is offered, whoever sat and whatever was marked.
// WARN    shop saved, she trusts Tari, she keeps the corner by the water.
// STOVE   shop saved, she never knows, she keeps the corner by the water.
// NOTHING shop burns, she gives up the lease and moves uphill.
// ---------------------------------------------------------------------
=== dawn ===
DIR: The Old Jetty, ten past three. Dauda is asleep in the booth with the shutter open. # phase:dawn # save:dawn # route:0 # clock:0310 # cam:booth
TARI: Dauda.
DAUDA: I am awake. I am guarding. # act:dauda:wake
{ n02_carried:
    TARI: Mama Risi crossed with me. She says her shop burned down last night.
    DAUDA: I saw her enter your boat. Then at midnight I went up for bread. # beat
    DAUDA: She sold me bread, Tari. In the shop. She shortchanged me.
- else:
    DAUDA: Your Mama Risi walked up this jetty and I blinked. No Mama Risi.
    DAUDA: Then at midnight I went up for bread. She sold it to me. Singing. # beat
    TARI: She told me her shop burned down last night.
}
DIR: They both look up the bank. The lamp. The shutter, half down. # look:tari:shop # look:dauda:shop # cam:shop_long # beat:long
TARI: She said the small hours. She said the stove.
DAUDA: The small hours is now.
~ bond_dauda()
DAUDA: Your father came off that water with stories too. By the third one I stopped laughing.
* [Do you believe me?]
    TARI: Do you believe me?
    DAUDA: I believe my bread. I believe my change is short. The rest, I am considering.
* [Maybe I'm only tired.]
    TARI: Maybe I am only tired.
    DAUDA: Tired people don't smell smoke on a dry night.
* [(Say nothing.) # silence]
    DIR: Tari keeps looking at the lamp. # beat
    DAUDA: Don't look at me. I only sell tickets. You are the one that carries people.
-
DIR: Up the bank, the lamp does not flicker. # cam:shop_long # beat
* [Knock, and tell her # dawn:warn]
    -> warn
* [Go round the back to the stove # dawn:stove]
    -> stove
* [Leave it. Go to sleep # dawn:nothing]
    -> nothing

= warn
~ n02_dawn = N02_WARN
~ town_shop = SHOP_LIT
~ risi_by_water = true
~ trust_risi = true
DIR: Tari climbs the bank and knocks on the shutter. # act:tari:knock # sfx:knock_shutter # cam:shop_front
MAMA RISI: We are closed! Even God is closed!
DIR: The shutter goes up a hand. Mama Risi, flour to the elbow, no wrapper on her head. # act:risi:open_shutter # music:risi
MAMA RISI: Tari? No credit after three.
TARI: Mama. Check your stove. Please.
MAMA RISI: My stove has served me twenty-six years. Go and check your boat.
TARI: Mama.
DIR: She looks at Tari's face. Then she goes to look. # beat:long
DIR: She comes back holding a rag by two fingers. It drips kerosene. # act:risi:hold_rag # sfx:drip
MAMA RISI: Under the burner. One spark, and by morning... # beat
MAMA RISI: Who told you?
TARI: Somebody who cried all the way across.
MAMA RISI: Then I owe her fish. Not the burnt one.
MAMA RISI: And tell the landlord's boy to keep his uphill paper. I am not leaving this corner.
-> lastbeat

= stove
~ n02_dawn = N02_STOVE
~ town_shop = SHOP_LIT
~ risi_by_water = true
DIR: Round the back, the hatch is open a hand. Inside, a radio hisses between stations. # cam:shop_back # sfx:radio_hiss
DIR: Mama Risi is asleep in her chair, chin on her chest, flour to the elbow. # look:tari:risi # act:risi:asleep
DIR: The stove is still lit, low. Under the burner, a rag, dark with kerosene. # cam:close:stove
DIR: Tari reaches in. Turns the knob. Lifts the rag out by two fingers. # act:tari:stove_off # sfx:stove_click
MAMA RISI: ...exact change... # act:risi:stir_in_sleep # beat
DIR: She does not wake. Tari pulls the hatch shut. # sfx:hatch
DAUDA: You did not wake her.
TARI: She would ask who told me.
DAUDA: So she will never know what she owes you. # beat
DAUDA: Like father, like pilot.
-> lastbeat

= nothing
~ n02_dawn = N02_NOTHING
TARI: A woman cried on the jetty. That is all I know. I am going to sleep.
DAUDA: Hm. # beat
DAUDA: Then sleep fast.
DIR: Tari lies down on the seat lockers, boots on. Up the bank, the lamp burns. # act:tari:lie_down # beat:long
~ town_shop = SHOP_BURNED
SOUND: Before first light, shouting up the bank. Buckets. # sfx:fire_far
-> lastbeat

// ---------------------------------------------------------------------
// The bible's beat: the burned key is still on the boat in the morning.
// If the shop was saved, it is not burned. If not, the key was burned
// before the fire began.
// ---------------------------------------------------------------------
=== lastbeat ===
DIR: First grey light over the Old Jetty. # phase:lastbeat # save:lastbeat # cam:helm_dawn # music:none
{ n02_dawn == N02_NOTHING:
    DIR: Up the bank, smoke stands where the lamp was. The bucket line is going home. # cam:shop_long
    DIR: Tari comes down to the boat, wet to the knee, carrying an empty bucket. # act:tari:return_bucket # beat
- else:
    DIR: Tari steps down into Patience to close the ledger. # act:tari:board
}
{ n02_carried:
    DIR: On the seat where she sat, something small. A door key, blistered, its tag melted to a bead. # cam:close:seat # sfx:key_scrape
- else:
    DIR: On the shelf, the handkerchief has come undone. A door key, blistered, its tag melted to a bead. # cam:close:bundle # sfx:key_scrape
}
~ item_burned_key = true
LEDGER: One door key, left on the boat. Burned. # item:burned_key # sfx:pencil
~ clue_burned_key = true
{ n02_dawn == N02_NOTHING:
    DIR: Tari closes a hand round it. It is cold. It has been cold all night. # act:tari:hold_key # beat
    LEDGER: It was on my boat before the fire began. # clue:burned_key # beat:long
- else:
    DIR: Tari holds it up against the bank. The shop: shutter down, padlock bright, not a mark on it. # act:tari:hold_key_up # cam:key_and_shop # beat
    { n02_dawn == N02_WARN:
        SOUND: Up the bank, Mama Risi is singing over her broom. # sfx:risi_singing_far
    }
    LEDGER: Her key is burned. Her shop is not. # clue:burned_key # beat:long
}
TITLE: The Wrong Suit # card:next
-> END
