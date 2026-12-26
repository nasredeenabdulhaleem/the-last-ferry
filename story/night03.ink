// =====================================================================
// NIGHT 3: THE WRONG SUIT
// From tomorrow: Kunle (KUNLE2), in tomorrow's wedding suit, muddy.
// For him the wedding was today and Ifeoma never came.
// The twist: tonight's Ifeoma is waiting for the same boat with a packed
// bag. She takes the bow seat, he takes the stern, the engine box is
// between them. Neither sees or hears the other. The player sees both.
// Waiting: Kunle, Ifeoma, Papa Ebi, Tonye. Three seats, so at least one
// of the couple is always aboard. Dauda stays at the booth.
// Reads: n02_dawn, n02_mark, n01_mark, town_shop (recap, jetty, Dauda,
//        the first line of the crossing).
// Sets: n03_seat1..3 (Ifeoma is moved to seat 1 and Kunle to seat 3 at
//       the bell), n03_carried, n03_ifeoma_aboard, n03_mark, n03_right,
//       n03_dawn, town_wedding, trust_couple (LETTER or WAIT),
//       item_letter (true when he hands it over; false again on LETTER),
//       clue_muddy_suit, clue_third_step (both always, by the shore),
//       clue_packed_bag (if noticed), dauda_bond (+1).
// The letter always reaches Tari: at the Far Shore if he crossed, at the
// bell if he was left. So all three dawn actions are always offered.
// Dawn is where Ifeoma is: the Far Shore landing if she crossed, the Old
// Jetty if she was left. The last beat is always the Old Jetty steps.
// If Kunle is told she is there (crossing), he shuts down until the fog.
// =====================================================================

INCLUDE state.ink
INCLUDE ledger.ink

~ begin_night(3)
-> recap

=== function on_board(who) ===
~ return has_seat(n03_seat1, n03_seat2, n03_seat3, who)

=== function seats_taken() ===
~ return seats_used(n03_seat1, n03_seat2, n03_seat3)

// Kunle is aboard and has not been told where she is.
// Only for use inside the crossing (it reads visit counts).
=== function kunle_talks() ===
~ return on_board(KUNLE2) && not crossing.kunle_talk.told_bow && not crossing.kunle_talk.told_jetty

// ---------------------------------------------------------------------
// Sets nothing.
// ---------------------------------------------------------------------
=== recap ===
SUNNY: Kelewe! Midnight Sunny, with last night's report. # phase:recap # save:recap # cam:black # radio:on # radio # music:sunny
{
- n02_dawn == N02_WARN:
    SUNNY: Mama Risi says the pilot knocked at three in the morning to greet her stove. # radio
    SUNNY: She found a kerosene rag under the burner. She is frying tonight. Go and buy. # radio
- n02_dawn == N02_STOVE:
    SUNNY: Mama Risi says a thief entered her shop last night and stole nothing. # radio
    SUNNY: Turned off her stove and left. Kelewe thieves are now safety officers. # radio
- town_shop == SHOP_BURNED:
    SUNNY: No joke first tonight. Mama Risi's shop burned before morning. Nobody was hurt. # radio # beat
    SUNNY: She is talking of a new place uphill. If you have a spare pot, you know her. # radio
- else:
    SUNNY: A quiet one. Even the dogs had nothing to say. # radio
}
{
- n02_mark == NOBODY:
    SUNNY: I hear the father's book stayed shut in the fog. Passengers notice these things. # radio
- n01_mark == NOBODY:
    SUNNY: I hear the pilot has started marking the father's book in the fog. # radio
- else:
    SUNNY: I hear the pilot marked the father's book in the fog again. Passengers are asking why. # radio
}
SUNNY: Lost property. One key, found on Patience. Describe it to Dauda and it is yours. # radio
SUNNY: Now. Tomorrow is the day. I have ironed my shirt. Kunle, I am coming to eat. # radio
SUNNY: Eleven thirty-five, dry sky. Patience is the last boat. # radio
TITLE: The Wrong Suit # card:night
-> jetty

// ---------------------------------------------------------------------
=== jetty ===
{ town_shop == SHOP_BURNED:
    DIR: The Old Jetty. Up the bank, a gap in the lights. Beyond it the hall, strung with bulbs. # phase:jetty # save:jetty # cam:jetty_wide # clock:2335 # route:0
- else:
    DIR: The Old Jetty. Up the bank, Mama Risi's lamp. Beyond it the hall, strung with bulbs. # phase:jetty # save:jetty # cam:jetty_wide # clock:2335 # route:0
}
{
- n02_dawn == N02_WARN:
    MAMA RISI: Tari! Tell your crying friend her fish is waiting! It will not wait long! # act:risi:shout_from_bank # sfx:frying_far
- n02_dawn == N02_STOVE:
    MAMA RISI: Tari! If you see my thief, say thank you! And next time, knock! # act:risi:shout_from_bank # sfx:frying_far
- town_shop == SHOP_BURNED:
    SOUND: No oil hissing up the bank tonight. No radio. # sfx:bank_quiet # beat
}
DIR: The lagoon sits on the lowest jetty step, where it has sat all week. # cam:jetty_steps # sfx:water_lap
DIR: Four people are waiting, none of them together. Dauda is in the booth. # cam:over_tari
-> hub

= hub
+ [The man on the jetty steps # hotspot:kunle2]
    -> look_kunle
+ [The woman behind the booth # hotspot:ifeoma]
    -> look_ifeoma
+ [Papa Ebi, with his cooler # hotspot:ebi]
    -> look_ebi
+ [Tonye, holding a hanger # hotspot:tonye]
    -> look_tonye
+ {not look_dauda} [Dauda, in the booth # hotspot:dauda]
    -> look_dauda
+ {seats_taken() == 3} [Ring the bell # hotspot:bell]
    -> boarding

// ---- Kunle (from tomorrow) --------------------------------------------
= look_kunle
{ not seen_kunle:
    -> seen_kunle
}
-> ask_kunle

= seen_kunle
DIR: At the top of the jetty steps, a man in a suit scrapes mud off his shoe with a stick. # look:tari:kunle2 # cam:close:kunle2 # sfx:mud_scrape # music:kunle
KUNLE: Tari. Thank God. I need the Far Shore tonight.
* [Is that the wedding suit?]
    TARI: Kunle. Is that not the wedding suit?
    KUNLE: It was. # beat
    -> suit_clue ->
* [What happened to you?]
    TARI: What happened to you?
    KUNLE: I walked the whole bank road. Twice. Somebody must have seen her.
* [(Say nothing.) # silence]
    DIR: Mud to the knee. A crushed flower in the buttonhole. Tailor's thread still on one cuff. # look:tari:kunle2.suit # beat
    -> suit_clue ->
    KUNLE: Don't count the damage. The tailor will count it for me.
- -> ask_kunle

// Written once, wherever the suit is first taken in.
= suit_clue
{ not clue_muddy_suit:
    ~ clue_muddy_suit = true
    LEDGER: Kunle is in his wedding suit, a day early. Mud to the knee. # clue:muddy_suit # sfx:pencil
}
->->

= ask_kunle
+ {not on_board(KUNLE2) && seats_taken() < 3} [Give him a seat # seat:kunle2]
    ~ take_seat(n03_seat1, n03_seat2, n03_seat3, KUNLE2)
    KUNLE: Thank you. I will sit at the back. I am not fit to be looked at.
+ {on_board(KUNLE2)} [Ask him to wait # unseat:kunle2]
    ~ leave_seat(n03_seat1, n03_seat2, n03_seat3, KUNLE2)
    KUNLE: Tari. Please. Not tonight.
+ [Look at somebody else # go:back]
- -> hub

// ---- Ifeoma (tonight's) -------------------------------------------------
= look_ifeoma
{ not seen_ifeoma:
    -> seen_ifeoma
}
-> ask_ifeoma

= seen_ifeoma
DIR: Behind the booth, where the lamp does not reach, a woman sits on a travelling bag. Scarf pulled low. # look:tari:ifeoma # cam:close:ifeoma # music:ifeoma
IFEOMA: Please. Don't say my name loud. This week everybody knows my name.
* [The wedding is tomorrow.]
    TARI: The wedding is tomorrow.
    IFEOMA: I know what tomorrow is. The radio tells me every night.
* [That is a big bag.]
    TARI: That is a big bag for one night.
    IFEOMA: It is not for one night. # beat
    -> bag_clue ->
* [(Say nothing.) # silence]
    DIR: The bag's zip is straining. A kettle handle sticks out of one end. # look:tari:ifeoma.bag # sfx:zip_strain # beat
    -> bag_clue ->
    IFEOMA: Thank you for not asking. The first bus is at five. I checked.
- -> ask_ifeoma

= bag_clue
{ not clue_packed_bag:
    ~ clue_packed_bag = true
    LEDGER: Ifeoma's bag is packed for more than a night. Even the kettle. # clue:packed_bag # sfx:pencil
}
->->

= ask_ifeoma
+ {not on_board(IFEOMA) && seats_taken() < 3} [Give her a seat # seat:ifeoma]
    ~ take_seat(n03_seat1, n03_seat2, n03_seat3, IFEOMA)
    IFEOMA: The front seat. Please. Facing the water.
+ {on_board(IFEOMA)} [Ask her to wait # unseat:ifeoma]
    ~ leave_seat(n03_seat1, n03_seat2, n03_seat3, IFEOMA)
    IFEOMA: Please. There is no other boat tonight.
+ [Look at somebody else # go:back]
- -> hub

// ---- Papa Ebi: wet to the knee, honestly --------------------------------
= look_ebi
{ not seen_ebi:
    -> seen_ebi
}
-> ask_ebi

= seen_ebi
DIR: Papa Ebi on his crate, trousers wet to the knee. The cooler between his feet is scratching. # look:tari:ebi # cam:close:ebi # sfx:crabs_scratch
PAPA EBI: Pilot. Tonight the cargo is alive. Don't put your hand.
* [What is alive?]
    TARI: What is alive?
    PAPA EBI: Sixty crabs. The bride's mother wants pepper soup that can fight back.
* [You are wet to the knee.]
    TARI: You are wet to the knee.
    PAPA EBI: Crab does not walk into a cooler. Somebody must enter the mangrove and beg.
* [(Say nothing.) # silence]
    DIR: Tari listens to the cooler. # beat
    PAPA EBI: Yes, it is scratching. In their position you would also scratch.
- -> ask_ebi

= ask_ebi
+ {not on_board(EBI) && seats_taken() < 3} [Give him a seat # seat:ebi]
    ~ take_seat(n03_seat1, n03_seat2, n03_seat3, EBI)
    PAPA EBI: Good. A wedding without crab is only a meeting.
+ {on_board(EBI)} [Ask him to wait # unseat:ebi]
    ~ leave_seat(n03_seat1, n03_seat2, n03_seat3, EBI)
    PAPA EBI: Hm. Tell that to sixty crabs.
+ [Look at somebody else # go:back]
- -> hub

// ---- Tonye: wedding clothes too, clean and on a hanger -------------------
= look_tonye
{ not seen_tonye:
    -> seen_tonye
}
-> ask_tonye

= seen_tonye
DIR: Tonye, barefoot, shoes tied round his neck. He holds a suit jacket on a hanger, in tailor's plastic. # look:tari:tonye # cam:close:tonye # sfx:plastic_rustle
TONYE: Pilot! Nobody should touch it. It is for tomorrow. I am ushering.
* [Why are your shoes on your neck?]
    TARI: Why are your shoes on your neck?
    TONYE: They are also for tomorrow. Tonight the feet are free.
* [Your uncle has a boat.]
    TARI: Your uncle has a boat. Why pay me?
    TONYE: Uncle measures the fuel with a stick. At night I am a passenger.
* [(Say nothing.) # silence]
    DIR: Tari looks at the jacket through the plastic. # look:tari:tonye.jacket # beat
    TONYE: Brother Kunle paid for six. Same cloth as his own. His is at the tailor's till morning.
- -> ask_tonye

= ask_tonye
+ {not on_board(TONYE) && seats_taken() < 3} [Give him a seat # seat:tonye]
    ~ take_seat(n03_seat1, n03_seat2, n03_seat3, TONYE)
    TONYE: Yes! The jacket says thank you.
+ {on_board(TONYE)} [Ask him to wait # unseat:tonye]
    ~ leave_seat(n03_seat1, n03_seat2, n03_seat3, TONYE)
    TONYE: Ah, Pilot. And I greeted you so well.
+ [Look at somebody else # go:back]
- -> hub

// ---- Dauda: what last night left behind ----------------------------------
= look_dauda
DIR: Dauda at the booth window, the cash tin open in front of him. # look:tari:dauda # cam:close:dauda
{
- n02_dawn == N02_WARN:
    DAUDA: Mama Risi sent this down. For the one who cried, she says. You will know. # act:dauda:give_parcel # show:fish_parcel
    DAUDA: Who cried?
- n02_dawn == N02_STOVE:
    DAUDA: Mama Risi has bought a second padlock. For the thief who steals nothing.
- town_shop == SHOP_BURNED:
    DAUDA: Mama Risi came down at eleven, wrapper on her head. I sold her a ticket.
    DAUDA: I looked up to give her change. No Mama Risi. The change is still here. # act:dauda:touch_coins # beat
- else:
    DAUDA: Four tickets. A wedding is good for business.
}
* [Have you seen Kunle tonight?]
    TARI: Have you seen Kunle tonight?
    DAUDA: At nine. Up a ladder at the hall, hanging bulbs. Clean as a new plate.
* [Who bought tickets?]
    TARI: Who bought tickets?
    DAUDA: Ebi. Tonye. And one woman who paid double so that I forget her face.
    DAUDA: I have forgotten it. It was Ifeoma.
* [(Say nothing.) # silence]
    DIR: Tari says nothing. Dauda shuts the cash tin. # sfx:tin_shut # beat
    DAUDA: You have that look. The book look. I am not asking.
- -> hub

// ---------------------------------------------------------------------
=== boarding ===
// The bow seat is hers and the stern seat is his, whatever order the
// player chose them in. (Seat 1 is the bow, seat 3 the stern.)
~ temp swap = NOBODY
{ n03_seat2 == IFEOMA:
    ~ swap = n03_seat1
    ~ n03_seat1 = IFEOMA
    ~ n03_seat2 = swap
}
{ n03_seat3 == IFEOMA:
    ~ swap = n03_seat1
    ~ n03_seat1 = IFEOMA
    ~ n03_seat3 = swap
}
{ n03_seat1 == KUNLE2:
    ~ swap = n03_seat3
    ~ n03_seat3 = KUNLE2
    ~ n03_seat1 = swap
}
{ n03_seat2 == KUNLE2:
    ~ swap = n03_seat3
    ~ n03_seat3 = KUNLE2
    ~ n03_seat2 = swap
}
~ n03_carried = on_board(KUNLE2)
~ n03_ifeoma_aboard = on_board(IFEOMA)
DIR: Tari rings the bell. Twice. # phase:boarding # save:boarding # sfx:bell_twice # cam:seats
{ on_board(IFEOMA):
    DIR: Ifeoma is down the steps before the bell stops. She takes the bow seat, facing the water. # act:ifeoma:board
    LEDGER: Ifeoma. One ticket, paid double. One bag, heavy. # fare:ifeoma # sfx:pencil
- else:
    DIR: Ifeoma sits back down on her bag behind the booth. She does not argue. # act:ifeoma:sit_back
    IFEOMA: Tonye's uncle crosses at six. I can wait for six.
}
{ on_board(EBI):
    PAPA EBI: Careful with this cooler. Tonight it can bite. # act:ebi:board # sfx:crabs_scratch
    LEDGER: Papa Ebi. One ticket. Sixty crabs, alive, for the wedding. # fare:ebi # sfx:pencil
- else:
    PAPA EBI: Go. The crabs and I will discuss it. # act:ebi:wave
}
{ on_board(TONYE):
    TONYE: Pilot, the jacket must hang. It must not fold. # act:tonye:board # sfx:plastic_rustle
    TARI: Hang it on the lamp hook. If it falls in, you follow it.
    LEDGER: Tonye. One ticket. One usher's jacket, on a hanger. # fare:tonye # sfx:pencil
- else:
    TONYE: No wahala, Pilot. Uncle's boat goes at six. The jacket and I will sleep standing. # act:tonye:wave
}
{ on_board(KUNLE2):
    -> kunle_boards
}
-> kunle_stays

= kunle_boards
DIR: Kunle comes down last and drops onto the stern seat, behind the engine box. # act:kunle2:board # music:kunle
DIR: He leaves a print of mud on every step. # cam:close:steps # sfx:shoes_squelch
LEDGER: Kunle. One ticket. The money is damp. # fare:kunle2 # sfx:pencil
{ on_board(TONYE):
    TONYE: Brother! Why are you wearing it today? It is for tomorrow! # look:tonye:kunle2
    KUNLE: Tomorrow. Tonye, I beg you. Not tonight.
- else:
    PAPA EBI: Young man. Nobody wears tomorrow's cloth today. It calls bad luck. # look:ebi:kunle2
    KUNLE: Papa, the bad luck has come and gone already.
}
-> jetty.suit_clue ->
{ on_board(IFEOMA):
    DIR: In the bow, Ifeoma pulls her scarf lower. The engine box stands between them. # act:ifeoma:scarf_low # cam:bow_to_stern # beat
}
-> rope

// He was left on the jetty. The letter and the third step still arrive.
= kunle_stays
DIR: Kunle stands at the top of the steps, the stick still in his hand. # act:kunle2:stand # music:kunle
KUNLE: You carried her last night and you will not carry me?
TARI: I carried who?
KUNLE: Don't. You told me yourself, this afternoon. Bow seat. One bag. She didn't talk.
{ on_board(IFEOMA):
    DIR: The bow seat. One bag. Ifeoma's back, very straight, in the dark. # cam:rack_to_bow # beat
}
-> jetty.suit_clue ->
KUNLE: Then take this. You see everybody who leaves this town. # act:kunle2:give_letter
-> letter ->
KUNLE: And report this jetty to somebody. Water to the third step tonight. My good shoes.
-> third_step ->
DIR: He sits down on the top step and goes back to the mud. He does not look at the water. # act:kunle2:sit # sfx:mud_scrape # beat
-> rope

// The letter comes into the ledger. Used here and at the Far Shore.
= letter
DIR: A wedding programme, folded in four, soft with damp. Biro on the back of it. # cam:close:letter # sfx:paper_soft
~ item_letter = true
LEDGER: One letter, written on a wedding programme. For Ifeoma. # item:letter # sfx:pencil
->->

= third_step
{ not clue_third_step:
    ~ clue_third_step = true
    LEDGER: Kunle says the water was at the third step tonight. # clue:third_step # sfx:pencil
}
->->

= rope
DIR: Dauda comes down to throw off the rope himself. # act:dauda:cast_rope # sfx:rope_drop
DAUDA: Bring my boat back in one piece.
TARI: Your boat?
DAUDA: I sell the tickets. That is shares.
~ bond_dauda()
DIR: The engine starts. # sfx:engine_start
-> crossing

// ---------------------------------------------------------------------
=== crossing ===
{ town_shop == SHOP_BURNED:
    DIR: Patience leaves the jetty. Astern, the hall lit for tomorrow, and a dark gap where the shop lamp was. # phase:crossing # save:crossing # do:cast_off # route:5 # clock:2340 # cam:helm
- else:
    DIR: Patience leaves the jetty. Astern, the hall lit for tomorrow, and Mama Risi's lamp below it. # phase:crossing # save:crossing # do:cast_off # route:5 # clock:2340 # cam:helm
}
SUNNY: Midnight Sunny on Radio Kelewe, keeping you company till the water sleeps. # radio # music:sunny
SUNNY: Eleven forty. One lamp on the lagoon. Drive well, Tari. # radio
{ rough():
    { on_board(EBI):
        PAPA EBI: Pilot! If this lid opens, you will not have three passengers. You will have sixty-three. # act:ebi:hold_cooler
    - else:
        TONYE: The jacket! Pilot, the jacket is swinging! # act:tonye:catch_jacket
    }
}
{ on_board(KUNLE2):
    -> kunle_talk
}
-> kunle_absent

// He is aboard, in the stern.
= kunle_talk
DIR: Kunle sits bent over by the engine box, elbows on his knees. The mud is drying on the suit. # cam:close:kunle2 # route:14
KUNLE: You carried her last night. You told me so yourself, this afternoon.
KUNLE: Bow seat. One bag. She did not talk. That was all you had for me.
{ on_board(IFEOMA):
    DIR: The bow seat. One bag. Ifeoma's back, very straight, in the dark. # cam:rack_to_bow # beat
- else:
    DIR: The bow seat. No bag. No woman. # cam:rack_to_bow # beat
}
* (told_bow) {on_board(IFEOMA)} [She is in the bow seat. Now.]
    TARI: She is in the bow seat. Now. One bag.
    -> kunle_told
* (told_jetty) {not on_board(IFEOMA)} [She was on the jetty tonight.]
    TARI: She was on the jetty tonight. Behind the booth. One bag.
    -> kunle_told
* [I don't remember this afternoon.]
    TARI: I don't remember this afternoon.
    KUNLE: Lucky you. I will remember it till I die. The chairs. The rice going cold.
* [Maybe tonight she talks.]
    TARI: Maybe tonight she talks.
    KUNLE: Tonight she is two hundred kilometres up that road. Don't comfort me, Tari.
* [(Say nothing.) # silence]
    DIR: Tari looks at the bow, then back at the wheel. # look:tari:bow # beat
    KUNLE: You see? The same face you made this afternoon. A locked door.
- -> ifeoma_part

= kunle_told
DIR: He does not look up. His hands stop moving. # act:kunle2:freeze # beat:long
KUNLE: I looked in every seat of every bus today. I have finished looking. Don't.
DIR: He puts his head down on his arms. # act:kunle2:head_down # music:none
-> ifeoma_part

// He was left on the jetty. Aboard: Ifeoma, Tonye, Papa Ebi.
= kunle_absent
DIR: Tonye and Papa Ebi lean together by the engine box. In the bow, Ifeoma watches the water. # cam:stern_pair # route:14
TONYE: Pilot. That man on the steps. That was Brother Kunle?
PAPA EBI: In the wedding suit. Mud to the knee. I greeted him. He looked through me.
TONYE: It cannot be the suit. His is at the tailor's till morning. I saw it hanging.
* [He gave me a letter.]
    TARI: He gave me a letter. For her.
    PAPA EBI: For the bride? He will see her tomorrow. What needs a letter tonight?
* [You are sure about the tailor?]
    TARI: You are sure about the tailor?
    TONYE: I collected mine at six. His was on the next nail. Clean. With the flower.
* [(Say nothing.) # silence]
    DIR: Tari looks at the bow, where the engine keeps their talk from her. # look:tari:ifeoma # beat
    PAPA EBI: Preye's child. When you go quiet like that, I check my pockets.
- -> ifeoma_part

= ifeoma_part
{ not on_board(IFEOMA):
    -> radio_one
}
{ on_board(KUNLE2):
    -> ifeoma_asks
}
-> ifeoma_alone

// Both aboard. She asks about the man she cannot see.
= ifeoma_asks
DIR: In the bow, Ifeoma speaks without turning her head. Only Tari can hear her. # cam:close:ifeoma # route:24
IFEOMA: The man at the back. Is he sick? He smells like the swamp.
* [He has had a long day.]
    TARI: He has had a long day.
    IFEOMA: Then we are two. Tell him sorry from me. No. Don't tell him anything.
* [He is looking for somebody.]
    TARI: He is looking for somebody.
    IFEOMA: I hope he finds her. # beat
    IFEOMA: I hope she wants to be found.
* [(Say nothing.) # silence]
    DIR: Tari steers. # beat
    IFEOMA: You are right. It is not my business. Tonight nothing is my business.
- -> radio_one

= ifeoma_alone
DIR: In the bow, Ifeoma speaks without turning her head. Only Tari can hear her. # cam:close:ifeoma # route:24
IFEOMA: Is anybody on this boat looking at me?
* [Nobody is looking.]
    TARI: Nobody is looking.
    IFEOMA: Good. All week I have been a programme on the radio.
* [Only the crabs.]
    TARI: Only the crabs.
    IFEOMA: Sixty. My mother ordered them. I counted out the money myself. # act:ifeoma:short_laugh
* [(Say nothing.) # silence]
    DIR: Tari steers. # beat
    IFEOMA: You don't ask. Even when I was small, you never asked. I liked that.
- -> radio_one

= radio_one
SUNNY: Dedication time, and it is the last one. Kunle says: Ifeoma, tomorrow. # radio # route:32 # clock:2346
SUNNY: Ifeoma has still not replied. Madam, the whole lagoon has sewn aso-ebi. # radio
{ on_board(KUNLE2):
    { kunle_talks():
        KUNLE: Why is he playing that one? That was yesterday. Tari, switch it off.
        DIR: Nobody switches it off. # beat
    - else:
        DIR: In the stern, Kunle's shoulders move once. He does not lift his head. # act:kunle2:flinch # beat
    }
}
{ on_board(IFEOMA):
    DIR: In the bow, Ifeoma puts both hands over her ears. # act:ifeoma:cover_ears # beat
}
{ on_board(TONYE):
    TONYE: I am ushering table four. If the bride's side misbehaves, I am ready. # losable
}
{ on_board(EBI):
    -> ebi_talk ->
}
{ on_board(TONYE):
    -> tonye_talk ->
}
-> kunle_turn

= ebi_talk
SOUND: Scratching, from inside the cooler. # sfx:crabs_scratch # route:40
PAPA EBI: They know where they are going. Crab is not a fool.
DIR: The lid lifts a finger's width. One claw comes out and tests the air. # act:crab:claw_out # cam:close:cooler
* [Papa. Your cargo is leaving.]
    TARI: Papa. Your cargo is leaving.
    PAPA EBI: Let it try. Water on that side, pepper soup on this side.
* [Sixty crabs, for one wedding?]
    TARI: Sixty crabs, for one wedding?
    PAPA EBI: The mother counted the guests. Then she added the ones who will just come.
* [(Say nothing.) # silence]
    DIR: Tari watches the claw feel the air and go back in. # beat
    PAPA EBI: You see? It has thought about it. That is more than most people do.
-
{ smooth():
    PAPA EBI: Your father ate crab with his hands only. He said a fork insults the crab. # losable
}
->->

= tonye_talk
DIR: Tonye holds the hanger high, so the jacket swings clear of everything. # act:tonye:hold_jacket_high # route:46 # cam:close:tonye
TONYE: Pilot, when will you let me drive this one? I drive Uncle's every day.
* [When you can pay for what you hit.]
    TARI: When you can pay for what you hit.
    TONYE: I have never hit anything. The jetty moved.
* [What did you carry today?]
    TARI: What did your uncle's boat carry today?
    TONYE: Chairs. Four hundred chairs for the hall. I counted them like money.
* [(Say nothing.) # silence]
    DIR: Tari shifts one hand on the wheel so he can see how it sits. # act:tari:show_grip # beat
    TONYE: Like that? Loose? I have been holding ours like a cutlass.
-
{ smooth():
    TONYE: Uncle says the water is heavier this year. He feels it in the rope. I feel nothing. # losable
}
->->

// His turn: open if the ride is kind, shut if he was told.
= kunle_turn
{ not on_board(KUNLE2):
    -> ifeoma_turn
}
{ not kunle_talks():
    -> kunle_shut
}
{ smooth():
    -> kunle_opens
}
-> kunle_quiet

= kunle_opens
KUNLE: I asked her on the radio first, you know. Before I asked her face. # act:kunle2:soften # music:kunle # route:52
KUNLE: She laughed. I counted the laugh as yes. Then I bought the rice.
-> kunle_front

= kunle_quiet
DIR: The boat slams. Kunle grips the engine box and looks at his shoes. # act:kunle2:grip_box # sfx:hull_slap # route:52
KUNLE: It's fine. Today has been like this from morning.
-> kunle_front

= kunle_shut
DIR: Kunle has not lifted his head from his arms. # cam:close:kunle2 # route:52 # beat:long
{ on_board(TONYE):
    TONYE: Pilot, what did you tell him? He was at least talking before.
- else:
    PAPA EBI: Pilot. Whatever you told that young man, it was too heavy for him.
}
-> ifeoma_turn

// Both aboard: he notices the woman in the bow, and does not go to her.
= kunle_front
{ not on_board(IFEOMA):
    -> ifeoma_turn
}
KUNLE: That woman in front. She is alone? She is holding that bag like a child. # look:kunle2:ifeoma # cam:stern_to_bow
* [She is tired. Leave her.]
    TARI: She is tired. Leave her.
    KUNLE: I will leave her. I am no help to anybody tonight.
* [Go and ask her yourself.]
    TARI: Go and ask her yourself.
    DIR: He half rises. The boat tips. He sits down again. # act:kunle2:half_rise # beat
    KUNLE: No. Look at me. I would frighten her.
* [(Say nothing.) # silence]
    DIR: Tari keeps both hands on the wheel. # beat:long
    KUNLE: Ifeoma would have gone to sit with her by now. She cannot see a person alone.
- -> ifeoma_turn

= ifeoma_turn
{ not on_board(IFEOMA):
    -> radio_two
}
{ smooth():
    -> ifeoma_opens
}
-> ifeoma_quiet

= ifeoma_opens
IFEOMA: He is a good man, Tari. Write that in your book. That is the whole problem. # act:ifeoma:soften # music:ifeoma # route:58
IFEOMA: How do you say "wait" to a good man, with the whole town clapping?
-> radio_two

= ifeoma_quiet
DIR: Spray comes over the bow. Ifeoma pulls the bag onto her knees and shuts her eyes. # act:ifeoma:hug_bag # sfx:spray # route:58 # beat
-> radio_two

= radio_two
SUNNY: Water report. Gate Nine says normal. I have stopped arguing with Gate Nine. # radio # route:62 # clock:2354
SUNNY: Sleep early, Kelewe. Tomorrow we dance. # radio
DIR: Ahead, the fog. The same wall in the same place. # cam:bow # route:68 # sfx:engine_muffle
{ on_board(TONYE):
    TONYE: Uncle will not enter it. Not for double fare. He goes round by the mangrove.
- else:
    PAPA EBI: There it is. Preye never slowed for it. Not once.
}
SUNNY: Eleven fifty-eight. And to the bride, wherever you are liste— # radio # clock:2358
-> fog

// ---------------------------------------------------------------------
=== fog ===
SOUND: The radio stops. No hiss. Nothing at all. # phase:fog # save:fog # radio:cut # do:enter_fog # route:72 # music:none
{ on_board(TONYE):
    TONYE: It always dies here. Uncle says: inside it, don't whistle.
- else:
    PAPA EBI: Now we will hear ourselves. Nobody enjoys that.
}
DIR: Tari opens the book. Three fares. The pencil. # do:open_ledger # cam:ledger
* {on_board(KUNLE2)} [Kunle # mark:kunle2]
    ~ n03_mark = KUNLE2
    ~ n03_right = true
    DIR: A small mark beside his name. # sfx:pencil
    KUNLE: Write it well. One groom. Not used.
* {on_board(IFEOMA)} [Ifeoma # mark:ifeoma]
    ~ n03_mark = IFEOMA
    DIR: A small mark beside her name. # sfx:pencil
    IFEOMA: Please. Not my name. Write "a woman".
    TARI: The book does not talk.
    IFEOMA: In Kelewe? Everything talks.
* {on_board(EBI)} [Papa Ebi # mark:ebi]
    ~ n03_mark = EBI
    DIR: A small mark beside his name. # sfx:pencil
    PAPA EBI: Mark the crabs also. Sixty passengers, not one ticket.
* {on_board(TONYE)} [Tonye # mark:tonye]
    ~ n03_mark = TONYE
    DIR: A small mark beside his name. # sfx:pencil
    TONYE: Pilot, what did I do? The jacket is innocent.
* [Leave the page as it is # mark:none]
    DIR: Tari closes the book on the pencil. # sfx:book_close
    { on_board(EBI):
        PAPA EBI: Preye also took his time, some nights.
    - else:
        TONYE: You opened it only to look? My teacher does that. Then somebody fails.
    }
-
DIR: Nobody speaks. The engine sounds as if it belongs to another boat. # cam:wide_fog # beat:long
{ on_board(KUNLE2) && on_board(IFEOMA):
    -> hum_both
}
{ on_board(KUNLE2):
    -> hum_kunle
}
-> hum_ifeoma

// The near miss.
= hum_both
SOUND: From the bow, very low, a woman humming. Three notes, round and round. # sfx:ifeoma_hum # music:ifeoma
DIR: In the stern, Kunle lifts his head. # act:kunle2:lift_head # cam:stern_to_bow # beat:long
KUNLE: You hear that?
* [I hear the engine.]
    TARI: I hear the engine.
    KUNLE: Yes. The engine. All day I have been hearing her in everything.
* [Somebody is humming.]
    TARI: Somebody is humming.
    KUNLE: She hums when she is afraid. So. Somebody else is afraid tonight.
* [(Say nothing.) # silence]
    DIR: The humming stops by itself. # music:none # beat:long
    KUNLE: Gone. It is always gone when I listen properly.
-
DIR: He does not get up. In the bow, Ifeoma has not turned round. # cam:wide_fog # beat
-> fog_out

= hum_kunle
KUNLE: She hums when she is afraid. Three notes. All day I have been hearing it. # act:kunle2:lift_head
* [How does it go?]
    TARI: How does it go?
    DIR: He tries. He cannot get past the second note. # act:kunle2:try_hum # sfx:kunle_hum_breaks # beat
* [You will hear it again.]
    TARI: You will hear it again.
    KUNLE: You sound sure. This afternoon you were not sure of anything.
* [(Say nothing.) # silence]
    DIR: Tari lets the fog go by. # beat:long
    KUNLE: Even this fog is not as quiet as that hall was.
- -> fog_out

= hum_ifeoma
SOUND: From the bow, very low, a woman humming. Three notes, round and round. # sfx:ifeoma_hum # music:ifeoma
IFEOMA: Sorry. I do that when I am afraid. He says it is how he finds me in the market.
* [Are you afraid?]
    TARI: Are you afraid?
    IFEOMA: Of the bus? No. Of how easy it was to pack? Yes.
* [It is a good sound.]
    TARI: It is a good sound.
    IFEOMA: Don't be kind. If you are kind I will turn back, and never know.
* [(Say nothing.) # silence]
    DIR: Tari lets the fog go by. # beat:long
    IFEOMA: Thank you. The fog also does not ask.
- -> fog_out

= fog_out
DIR: The fog ends like a curtain. The Far Shore lights are close. # do:leave_fog # route:88 # cam:bow
SUNNY: —so iron your clothes, Kelewe, and sleep. Good night. # radio:on # radio
-> shore

// ---------------------------------------------------------------------
=== shore ===
DIR: The Far Shore landing. Wet steps, one new lamp. Up the road, the motor park, dark. # phase:shore # save:shore # do:dock # route:100 # cam:landing
{ on_board(KUNLE2):
    -> shore_kunle
}
-> shore_rest

= shore_kunle
DIR: Kunle is over the side before the rope is tied. Then he stops and comes back. # act:kunle2:jump_off # sfx:shoes_squelch
KUNLE: Tari. If you carry her back this way before I find her. # act:kunle2:give_letter
-> boarding.letter ->
KUNLE: And report that jetty of yours. Water to the third step tonight. My good shoes.
-> boarding.third_step ->
DIR: He runs up the road toward the motor park. He does not once look at the boat. # act:kunle2:run_off # cam:road # beat
{ on_board(IFEOMA):
    DIR: In the bow, Ifeoma has not moved. She is waiting for everybody to be gone. # cam:close:ifeoma # beat
}
-> shore_rest

= shore_rest
{ on_board(EBI):
    PAPA EBI: Sixty crabs. Fifty-nine. One is under your seat, Pilot. It is yours now. # act:ebi:leave
}
{ on_board(TONYE):
    TONYE: Good night, Pilot! Table four! Don't forget! # act:tonye:leave
}
{ on_board(IFEOMA):
    -> shore_ifeoma
}
DIR: The landing empties. Tari turns Patience for home. # do:cast_off # cam:bow_to_town # route:90
-> dawn

= shore_ifeoma
DIR: Ifeoma stands at last, the bag on her shoulder, and looks up the dark road. # act:ifeoma:stand # cam:close:ifeoma
IFEOMA: The motor park is shut.
TARI: It opens at half past four. The first bus is at five.
IFEOMA: Then I will sit here under the lamp. You go home.
* [The boat can sit a while.]
    TARI: The boat can sit a while.
    IFEOMA: You don't wait. Everybody knows that about you.
    TARI: Everybody knows too much.
* [Have you eaten?]
    TARI: Have you eaten?
    IFEOMA: All week they have fed me. Fittings, tastings. I am not hungry for a year.
* [(Say nothing.) # silence]
    DIR: Tari loops the rope back over the post and sits down on the gunwale. # act:tari:tie_up # beat
    IFEOMA: Tari does not wait. Ask anybody.
    DIR: Tari waits. # beat
-
DIR: Patience stays tied up under the lamp. # cam:landing # beat
-> dawn

// ---------------------------------------------------------------------
// One action, always the same three, wherever she is.
// LETTER  they marry. trust_couple. Her desk in the capital goes to
//         somebody else, and nobody carries word out of Kelewe.
// WAIT    they postpone. trust_couple. The letter stays unread in the book.
// NOTHING she leaves. Tomorrow's Kunle happens. She is help from outside.
// ---------------------------------------------------------------------
=== dawn ===
{ n03_ifeoma_aboard:
    -> dawn_far
}
-> dawn_near

= dawn_far
DIR: Half past four. The Far Shore landing. Patience has not cast off. # phase:dawn # save:dawn # route:100 # clock:0430 # cam:landing
DIR: Ifeoma sits on her bag on the top step. Up the road, the motor park gate scrapes open. # sfx:gate_scrape
IFEOMA: You did not have to stay.
TARI: The engine was tired.
IFEOMA: That engine was coughing before I was born. It does not get tired.
-> dawn_talk

= dawn_near
DIR: Half past four. The Old Jetty. Ifeoma is asleep on her bag, against the booth. # phase:dawn # save:dawn # route:0 # clock:0430 # cam:booth
DIR: Somebody has put Dauda's jacket over her. Dauda stands well away, counting tickets he has already counted. # act:dauda:pretend_count
IFEOMA: Is it morning? Tonye's uncle crosses at six. I can still catch a bus. # act:ifeoma:wake
-> dawn_talk

= dawn_talk
IFEOMA: There is a desk in the capital with my name on it. They wrote to me. Me.
IFEOMA: I have not told Kunle. Each time I open my mouth, Sunny reads another dedication.
IFEOMA: So don't tell me to go back. All week people have told me things. Nobody asked.
DIR: His letter is in the ledger, under tonight's page. # do:open_ledger # cam:ledger # beat
* [Give her Kunle's letter # dawn:letter]
    -> give_letter
* [Tell her somebody will wait # dawn:wait]
    -> say_wait
* [Say nothing. Let her go # dawn:nothing]
    -> say_nothing

= give_letter
~ n03_dawn = N03_LETTER
~ town_wedding = WED_MARRIED
~ trust_couple = true
~ item_letter = false
DIR: Tari holds out the folded programme. # act:tari:give_letter # drop:letter
IFEOMA: That is our programme. Where did you... This is his writing.
DIR: She reads it by the lamp. Once. Then again, slower. # act:ifeoma:read # beat:long
IFEOMA: "I should have asked you before I asked the radio."
IFEOMA: When did he write this? He was hanging bulbs all evening.
TARI: He looked like a man who had walked a long way.
IFEOMA: He hates walking. # act:ifeoma:laugh_wet # beat
DIR: She takes an envelope with an office crest from the bag, and folds it very small. # act:ifeoma:fold_envelope # beat
IFEOMA: The desk will find somebody else. Desks always do.
{ n03_ifeoma_aboard:
    IFEOMA: Take me back across, Tari. Before the town wakes up and counts me.
- else:
    IFEOMA: Help me with this bag. I want to be in my mother's house before she wakes.
}
-> lastbeat

= say_wait
~ n03_dawn = N03_WAIT
~ town_wedding = WED_POSTPONED
~ trust_couple = true
TARI: Somebody will wait for you. Longer than is good for him.
IFEOMA: Did he send you?
TARI: No.
DIR: She looks at Tari's face for a long time. # look:ifeoma:tari # beat:long
IFEOMA: You are not a person who says things. So. # beat
IFEOMA: Then I will not run, and I will not be carried. I will tell him myself.
IFEOMA: Not tomorrow. Rice for four hundred. His mother will never greet me again.
DIR: The letter stays in the book, unread. # do:close_ledger # sfx:book_close # beat
{ n03_ifeoma_aboard:
    IFEOMA: Take me back across. Slowly. I need the whole lagoon to find the words.
- else:
    IFEOMA: Help me with this bag. I have to find the words before he wakes.
}
-> lastbeat

= say_nothing
~ n03_dawn = N03_NOTHING
~ town_wedding = WED_LEFT
DIR: Tari closes the ledger on the letter. # do:close_ledger # sfx:book_close # beat
IFEOMA: Thank you. You are the only one in Kelewe with nothing to say.
IFEOMA: I owe this boat one. If Kelewe ever needs somebody in the capital.
{ n03_ifeoma_aboard:
    DIR: She shoulders the bag and walks up the road. At the gate, a bus coughs awake. # act:ifeoma:leave # sfx:bus_start # beat:long
- else:
    DIR: Grey light. Tonye's uncle's boat noses in. She is aboard before the rope is thrown. # act:ifeoma:leave # sfx:small_engine # beat:long
}
-> lastbeat

// ---------------------------------------------------------------------
// The bible's beat: he said the third step. Tonight it is the first.
// ---------------------------------------------------------------------
=== lastbeat ===
DIR: First light. Tari ties Patience up at the Old Jetty steps. # phase:lastbeat # save:lastbeat # route:0 # cam:jetty_steps # music:none
{
- n03_dawn == N03_LETTER:
    SOUND: Up the bank, a generator starts at the hall. Somebody is testing a microphone. # sfx:generator_start
- n03_dawn == N03_WAIT:
    DIR: Up the bank, two people sit on the hall steps, a little apart, talking. Nobody is hanging bulbs. # cam:hall_long # beat
- else:
    DIR: Up the bank, Kunle is on a ladder at the hall, hanging the last bulbs. He is whistling. # cam:hall_long # sfx:whistling_far # beat
}
{ n03_carried:
    DIR: His mud is still on the jetty steps. One print on each, dry now. # cam:close:steps
}
DIR: Tari looks down. The water lies on the first step. The second is dry. The third has dust on it. # look:tari:steps # cam:close:steps # sfx:water_lap # beat:long
LEDGER: Third step, he said. Tonight it is at the first. # sfx:pencil # beat:long
TITLE: Yellow Boots # card:next
-> END
