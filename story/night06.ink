// =====================================================================
// NIGHT 6: THE SAME WOMAN
// On the jetty: Halima (tonight's, just arrived), Halima from tomorrow
// (OTHER HALIMA, her report already buried), Papa Ebi, Felix. Dauda at
// the booth. Four people, three seats: the player leaves one behind, so
// at least one Halima always crosses.
//   - leave a regular  -> both women aboard: keep them from seeing each
//                         other (boarding order, three moments, the ride)
//   - leave tomorrow's -> n06_carried false; tonight's Halima tells her
//                         plan; tomorrow's waits on the bench till dawn
//   - leave tonight's  -> tomorrow's Halima tells what was done to her
// Seeing each other is never a failure: n06_saw_each_other, tonight's
// Halima believes sooner, tomorrow's goes silent until the trip home.
// Tomorrow's Halima is at the Old Jetty before dawn in every case (no car
// came for her at the Far Shore, or she never left the bench).
// Reads:  n05_dawn, n05_carried, n05_key_returned, town_nengi, boma_job.
// Sets:   n06_*, clue_two_halimas, clue_dry_file, clue_ticket_date,
//         item_ticket, item_report (HIDE), halima_state, proof_halima
//         (HIDE), boma_evidence +1 (SEND), proof_ledger (show her the old
//         ledger, before dawn, offered every time), dauda_bond (+1).
// =====================================================================

INCLUDE state.ink
INCLUDE ledger.ink

~ begin_night(6)
-> recap

=== function on_board(who) ===
~ return has_seat(n06_seat1, n06_seat2, n06_seat3, who)

=== function seats_taken() ===
~ return seats_used(n06_seat1, n06_seat2, n06_seat3)

=== function both() ===
~ return on_board(HALIMA) && on_board(HALIMA2)

// The regular who is aboard when both women are.
=== function third() ===
{ on_board(EBI):
    ~ return EBI
}
~ return FELIX

// Somebody sits between the two women (seats are a row: 1, 2, 3).
=== function between() ===
~ return n06_seat2 != HALIMA && n06_seat2 != HALIMA2

=== function seat_between() ===
~ temp t = third()
~ n06_seat1 = HALIMA
~ n06_seat2 = t
~ n06_seat3 = HALIMA2

=== function seat_together() ===
~ temp t = third()
~ n06_seat1 = HALIMA
~ n06_seat2 = HALIMA2
~ n06_seat3 = t

// ---------------------------------------------------------------------
// Sunny tells night 5 back as town talk. He knows what people saw, not
// what Tari did before dawn; the gate office's announcement gives it away.
// ---------------------------------------------------------------------
=== recap ===
SUNNY: ...so the goat is found. The owner should come to the station, with apology. # phase:recap # save:recap # cam:black # radio:on # radio
SUNNY: Eleven thirty-five. Kelewe yesterday, as Sunny heard it. # radio
{
- n05_dawn == N05_PHOTOS:
    SUNNY: Gate Nine has a new night operator from today. The gate office gave no reason. # radio
    SUNNY: Sunny phoned to ask for one. Sunny is still holding the phone. # radio
- n05_dawn == N05_LOG:
    SUNNY: Gate Nine says its log book is complete. Every page. Nobody asked them. # radio
    SUNNY: When a place answers before you ask, Sunny writes it down. # radio
- n05_dawn == N05_QUIET:
    SUNNY: Gate Nine thanks its night operator for loyal service. A whole announcement, for loyalty. # radio
    SUNNY: Fourteen years in this chair. Nobody has announced me. # radio
- else:
    SUNNY: Gate Nine says the river is normal. Gate Nine always says normal. # radio
}
{ n05_carried:
    SUNNY: Somebody swears Boma crossed on the last boat. The gate says she never left her post. # radio
- else:
    SUNNY: Somebody swears Boma stood on the jetty past midnight. The gate says she never left her post. # radio
}
{ n05_key_returned:
    SUNNY: Mama Risi says somebody returned her property. She won't say what. She has told everybody. # radio
}
{ town_nengi == NENGI_CLINIC:
    SUNNY: Greetings to one small girl in Nurse Ese's clinic. Stop questioning the nurse. Sleep. # radio
}
SUNNY: Last boat in five minutes. I hear it is carrying government tonight. # radio
TITLE: The Same Woman # card:night
-> jetty

// ---------------------------------------------------------------------
=== jetty ===
DIR: The Old Jetty. The water is over the fourth step. Patience rides high against the posts. # phase:jetty # save:jetty # cam:jetty_wide # clock:2335 # route:0
DIR: Four people tonight. Two of them stand the same way, a jetty's length apart. # cam:over_tari
-> hub

= hub
+ {not look_dauda} [Dauda, at the ticket window # hotspot:dauda]
    -> look_dauda
+ [The inspector, under the lamp # hotspot:halima]
    -> look_halima
+ [The woman at the dark end # hotspot:halima2]
    -> look_halima2
+ [Papa Ebi, on the bench # hotspot:ebi]
    -> look_ebi
+ [Felix, by the bell post # hotspot:felix]
    -> look_felix
+ {seats_taken() == 3} [Ring the bell # hotspot:bell]
    -> boarding

= look_dauda
DIR: Dauda at the window, the date stamp in his hand. He is not stamping anything. # look:tari:dauda # cam:close:dauda
DAUDA: Tari. How many inspectors did the capital send us?
* [One, I heard.]
    TARI: One, I heard.
    DAUDA: I sold her one ticket. One. Now look down my jetty and count.
    TARI: Maybe she has a sister.
    DAUDA: With the same broken bag? Sisters share, but not like that.
* [You sold two tickets?]
    TARI: You sold two tickets?
    DAUDA: One. I stamped it myself. The other one never passed my window.
    DAUDA: Like that child, the first night. # look:dauda:water # beat
* [(Say nothing.) # silence]
    DIR: Tari looks from the lamp to the dark end, and back. # look:tari:halima2 # beat
    DAUDA: Good. You have seen it too. I am not going mad alone.
- -> hub

// Whichever of the two the player looks at second.
= twice
{ clue_two_halimas:
    ->->
}
~ clue_two_halimas = true
~ clue_dry_file = true
DIR: Tari looks from one woman to the other. The same bag, the same missing wheel. # look:tari:halima # look:tari:halima2 # cam:jetty_wide # beat
LEDGER: The inspector is on my jetty twice. Same bag, one wheel gone. # clue:two_halimas # sfx:pencil
LEDGER: One file flat and new. One thick, stamped, swollen with damp. # clue:dry_file # sfx:pencil
->->

= look_halima
{ not seen_halima:
    -> seen_halima
}
-> ask_halima

= seen_halima
DIR: A woman under the lamp, counting her change twice. A bag with one wheel gone. A flat new file. # look:tari:halima # look:tari:halima.file # cam:close:halima
HALIMA: Good evening. Inspector Sani, from the Ministry. You are the pilot?
* [I am. Welcome to Kelewe.]
    TARI: I am. Welcome to Kelewe.
    HALIMA: Thank you. Eleven hours of road. Your town is far from everything.
    TARI: We like it like that.
* [Inspector of what?]
    TARI: Inspector of what?
    HALIMA: Gates. Dams. Anything that holds water back and asks to be trusted.
    HALIMA: Tomorrow, your Gate Nine. Tonight, a bed across the water.
* [(Say nothing.) # silence]
    DIR: Tari nods. She looks the boat over, plank by plank. # look:halima:boat # beat
    HALIMA: Three seats. No life jackets. I am not inspecting. Only looking.
-
{ seen_halima2:
    -> twice ->
}
-> ask_halima

= ask_halima
+ {not on_board(HALIMA) && seats_taken() < 3} [Give her a seat # seat:halima]
    ~ take_seat(n06_seat1, n06_seat2, n06_seat3, HALIMA)
    HALIMA: Thank you. I shall need a receipt. # act:halima:small_nod
+ {on_board(HALIMA)} [Ask her to wait # unseat:halima]
    ~ leave_seat(n06_seat1, n06_seat2, n06_seat3, HALIMA)
    HALIMA: I see. Then I shall stand here and be patient, like your boat.
+ [Look at somebody else # go:back]
- -> hub

= look_halima2
{ not seen_halima2:
    -> seen_halima2
}
-> ask_halima2

= seen_halima2
DIR: Past the lamp, a woman with her back to the jetty. Dried mud to the ankles. # look:tari:halima2 # cam:close:halima2
DIR: A bag with one wheel gone. A thick file, its cover swollen and stamped. # look:tari:halima2.file
OTHER HALIMA: Pilot. Good evening. I am going to the road.
* [The road, at this hour?]
    TARI: The road, at this hour?
    OTHER HALIMA: A car is coming to the landing at half past twelve.
    OTHER HALIMA: They were very quick to arrange it.
* [Do I know you, madam?]
    TARI: Do I know you, madam?
    OTHER HALIMA: You carried me last night. You still owe me a receipt.
    TARI: Last night.
    OTHER HALIMA: I do not forget what I am owed. # beat
* [(Say nothing.) # silence]
    DIR: Tari waits. She does not turn from the water. # beat
    OTHER HALIMA: Four steps under. I measured it this morning. Nobody wanted the number.
-
{ seen_halima:
    -> twice ->
}
-> ask_halima2

= ask_halima2
+ {not on_board(HALIMA2) && seats_taken() < 3} [Give her a seat # seat:halima2]
    ~ take_seat(n06_seat1, n06_seat2, n06_seat3, HALIMA2)
    OTHER HALIMA: The same seat as last night, if nobody minds. # act:halima2:small_nod
+ {on_board(HALIMA2)} [Ask her to wait # unseat:halima2]
    ~ leave_seat(n06_seat1, n06_seat2, n06_seat3, HALIMA2)
    OTHER HALIMA: Then I wait. I have been made to wait all day. I am trained now.
+ [Look at somebody else # go:back]
- -> hub

= look_ebi
{ not seen_ebi:
    -> seen_ebi
}
-> ask_ebi

= seen_ebi
DIR: Papa Ebi on the bench, a cooler between his feet. Water runs from under it across the planks. # look:tari:ebi # cam:close:ebi # sfx:drip
PAPA EBI: Tari. Good evening. Don't look at my cooler like that.
* [It's leaking, Papa.]
    TARI: It's leaking, Papa.
    PAPA EBI: It is crying. The fish inside were too handsome to die.
* [What did you catch?]
    TARI: What did you catch?
    PAPA EBI: Croaker. Six. The resort cook will say four are small. He always says four.
* [(Say nothing.) # silence]
    DIR: Tari watches the water find its way between the planks. # beat
    PAPA EBI: Is this how your father taught you to greet elders? With eyes?
- -> ask_ebi

= ask_ebi
+ {not on_board(EBI) && seats_taken() < 3} [Give him a seat # seat:ebi]
    ~ take_seat(n06_seat1, n06_seat2, n06_seat3, EBI)
    PAPA EBI: Good. Carry the cooler for me. No? Okay. # act:ebi:lift_cooler
+ {on_board(EBI)} [Ask him to wait # unseat:ebi]
    ~ leave_seat(n06_seat1, n06_seat2, n06_seat3, EBI)
    PAPA EBI: Me? Wait? I was crossing this water before you had teeth.
+ [Look at somebody else # go:back]
- -> hub

= look_felix
{ not seen_felix:
    -> seen_felix
}
-> ask_felix

= seen_felix
DIR: Felix by the bell post in his guard uniform. The name stitched over the pocket says EMEKA. # look:tari:felix # look:tari:felix.shirt # cam:close:felix
FELIX: Evening, Tari. If I'm late again, they will cut my pay again.
* [Who is Emeka?]
    TARI: Who is Emeka?
    FELIX: Hm? # act:felix:look_at_pocket
    FELIX: Ah. That one needs sitting down. I will explain on the water.
* [Late for what? It's all fence.]
    TARI: Late for what? It's all fence over there.
    FELIX: A fence needs guarding more than a house. A house has people.
* [(Say nothing.) # silence]
    DIR: Tari looks at the pocket. Felix covers it with his cap. # act:felix:cover_pocket # beat
    FELIX: You see? No talk. Just understanding. That is why I like this boat.
- -> ask_felix

= ask_felix
+ {not on_board(FELIX) && seats_taken() < 3} [Give him a seat # seat:felix]
    ~ take_seat(n06_seat1, n06_seat2, n06_seat3, FELIX)
    FELIX: God bless you. Tonight they cut nothing. # act:felix:cap_on
+ {on_board(FELIX)} [Ask him to wait # unseat:felix]
    ~ leave_seat(n06_seat1, n06_seat2, n06_seat3, FELIX)
    FELIX: Tari! My pay!
+ [Look at somebody else # go:back]
- -> hub

// ---------------------------------------------------------------------
=== boarding ===
~ n06_carried = on_board(HALIMA2)
~ n06_both = both()
DIR: Tari rings the bell. Twice. # phase:boarding # save:boarding # sfx:bell_twice # cam:seats
{ not on_board(EBI):
    PAPA EBI: Go, go. The ice is finishing anyway. These fish will swim home by themselves. # act:ebi:wave_off
}
{ not on_board(FELIX):
    FELIX: They will cut my pay! And this is not even my shirt! Mine is on the line! # act:felix:hands_up
}
{ not on_board(HALIMA):
    HALIMA: You are leaving a government inspector on a jetty. # look:halima:tari
    DAUDA: Madam, my sister has a room. Clean. Small. Mostly clean.
    HALIMA: I shall need a receipt for that also.
}
{ not on_board(HALIMA2):
    DIR: The woman at the dark end does not come forward. She watches the seats fill. # look:halima2:boat # beat
    OTHER HALIMA: Go. The car was only a courtesy. Nobody is waiting for what I have.
}
{ both():
    -> board_both
}
-> board_fares

// Both women aboard. Who sits where is the first thing Tari can do about it.
= board_both
DIR: Two women lift two bags with one wheel gone. Neither has looked along the jetty yet. # cam:jetty_wide # beat
DIR: Ten steps to the boat. Three seats in a row. # look:tari:seats
* [The middle seat for him.]
    ~ seat_between()
    { on_board(EBI):
        TARI: Papa Ebi. Middle seat. You and the cooler.
        PAPA EBI: In the middle, like a chief. I accept.
    - else:
        TARI: Felix. Middle seat. Quick.
        FELIX: Between two madams. My mother would be proud.
    }
    DIR: One woman to each end. A broad back between them. # cam:seats
* [Ladies together. More room.]
    ~ seat_together()
    TARI: Ladies together, please. It balances the boat.
    DIR: They sit side by side, each bent over her own file. A hand's width apart. # cam:seats # beat
* [(Say nothing.) # silence]
    DIR: Tari lets them come as they come. # beat
    { between():
        DIR: They take an end each. The third fare drops into the middle seat without being asked. # cam:seats
    - else:
        DIR: They come down one behind the other and sit side by side. Neither looks up. # cam:seats
    }
- -> board_fares

= board_fares
{ on_board(HALIMA):
    DIR: The inspector steps down reading her own ticket. Tari tears it. # act:halima:board # sfx:ticket_tear
    HALIMA: Half a ticket is not a receipt.
    TARI: It's what the boat gives.
    LEDGER: H. Sani, inspector. One ticket. Wants a receipt. # fare:halima # sfx:pencil
}
{ on_board(HALIMA2):
    DIR: The woman from the dark end steps down with her eyes on the wet plank. # act:halima2:board
    DIR: Her ticket is ready in her hand. Tari tears it without reading it. # act:tari:tear_ticket # sfx:ticket_tear
    { on_board(HALIMA):
        LEDGER: H. Sani. One ticket. Second of that name tonight. # fare:halima2 # sfx:pencil
    - else:
        LEDGER: H. Sani. One ticket. Mud on her shoes. A dry night. # fare:halima2 # sfx:pencil
    }
}
{ on_board(EBI):
    PAPA EBI: Hold my hand, Tari. Not the cooler. Me. # act:ebi:board
    LEDGER: Papa Ebi. One ticket. One cooler, leaking. # fare:ebi # sfx:pencil
}
{ on_board(FELIX):
    FELIX: Staff pass. Don't tear it o. They count the corners. # act:felix:board
    LEDGER: Felix. Resort pass. Wearing another man's name. # fare:felix # sfx:pencil
}
DIR: The engine starts. Up at the booth, Dauda has stopped pretending not to watch. # sfx:engine_start # look:dauda:boat
-> crossing

// ---------------------------------------------------------------------
=== crossing ===
DIR: Patience leaves the jetty. Dark water, one lamp, the town lights sliding back. # phase:crossing # save:crossing # do:cast_off # route:5 # clock:2340 # cam:helm
{ not both():
    { on_board(HALIMA):
        DIR: At the dark end of the jetty the other woman stands with her bag, watching them go. # cam:shore_back # look:halima2:boat
    - else:
        DIR: Under the jetty lamp the inspector stands with her bag, writing something down. # cam:shore_back # look:halima:boat
    }
    { not clue_two_halimas:
        ~ clue_two_halimas = true
        LEDGER: One inspector aboard. The same woman still on my jetty. # clue:two_halimas # sfx:pencil
    }
}
SUNNY: This is Midnight Sunny on Radio Kelewe, keeping you company till the water sleeps. # radio # music:sunny
SUNNY: Eleven forty. One lamp leaving the jetty, riding high. The lagoon is fat tonight. # radio
{ rough():
    DIR: The bow slaps down. Everybody finds something to hold. # sfx:hull_slap
}
{ on_board(EBI):
    -> ebi_talk ->
}
{ on_board(FELIX):
    -> felix_talk ->
}
SUNNY: News. Kelewe has a visitor. Inspector Halima Sani, from the capital, arrived this afternoon. # radio # route:30 # clock:2346
SUNNY: Inspector, look well at our Gate Nine. Then come and tell Sunny. # radio
{ both():
    -> two_aboard
}
{ on_board(HALIMA):
    -> tonights
}
-> tomorrows

= ebi_talk
DIR: Papa Ebi lifts the cooler lid and looks in, as if the fish might have left. # act:ebi:check_cooler # route:12 # music:ebi
PAPA EBI: Ice. One block at noon. By midnight I am carrying the lagoon back to the lagoon.
* [Then sell before noon.]
    TARI: Then sell before noon.
    PAPA EBI: The cook only buys at night. He says night fish is fresher. He went to school for that. # losable
* [The water is high for fishing.]
    TARI: The water is high for fishing.
    PAPA EBI: High and sweet. River water. The croaker don't like it. They told me.
    PAPA EBI: Twenty-two years since it tasted like this. # look:ebi:water # beat
* [(Say nothing.) # silence]
    DIR: Tari keeps the bow on the far lights. # beat
    PAPA EBI: Your father also never laughed at my jokes. But he smiled with one side.
- ->->

= felix_talk
DIR: Felix smooths the shirt pocket with the wrong name on it. # act:felix:touch_pocket # route:20 # music:felix
FELIX: Emeka is day shift. My own shirt is on the line, still wet. So tonight I am Emeka.
* [Does Emeka know?]
    TARI: Does Emeka know?
    FELIX: Emeka is wearing my slippers since March. We are balanced. # losable
* [What do you guard, at night?]
    TARI: What do you guard, at night?
    FELIX: Sand. Oga Wariso says the sand must be dry for opening. I guard dry sand.
    FELIX: This week the beach wall is sweating. I reported it. They said guard, don't report.
* [(Say nothing.) # silence]
    DIR: Tari glances at the pocket, then back at the water. # look:tari:felix.shirt # beat
    FELIX: Don't write Emeka in your book o. Write Felix. Emeka did not pay.
- ->->

// --- Only tonight's Halima aboard. The other is still on the jetty. ------
= tonights
HALIMA: On the radio already. I have not even unpacked. # act:halima:look_at_radio
HALIMA: Who told him? I informed the gate office and nobody else.
* [In Kelewe, that is everybody.]
    TARI: In Kelewe, that is everybody.
    HALIMA: I am beginning to see that. # act:halima:almost_smile
* [What will you look for?]
    TARI: What will you look for, at the gate?
    HALIMA: What they do not show me. They will walk me along the top. I shall ask for the stairs.
* [(Say nothing.) # silence]
    DIR: Tari steers. The inspector opens the flat file and squares a blank form on her knee. # act:halima:open_file # beat
    HALIMA: Nine pages, all empty. By tomorrow night they will be full. You will see.
-
{ smooth():
    -> tonights_opens
- else:
    -> tonights_quiet
}

= tonights_opens
HALIMA: My director chose me for this himself. Go and be thorough, he said. # act:halima:soften # music:halima # route:45
HALIMA: Then he said: whatever you find, leave it with me. He is a careful man.
* [Careful about what?]
    TARI: Careful about what?
    HALIMA: About paper. Where it goes. Who reads it first. # beat
    HALIMA: I had not thought of that as a question until you asked it.
* [And if you find something?]
    TARI: And if you find something?
    HALIMA: Then I write it down. That is the whole of my job. The rest is other people's.
* [(Say nothing.) # silence]
    DIR: Tari says nothing. Behind them the jetty lamp is a small point. # beat:long
    HALIMA: That woman on your jetty. She had a bag like mine. # look:halima:shore_back
    HALIMA: I am more tired than I thought.
- -> radio_two

= tonights_quiet
DIR: The bow slaps down. She shuts the file on her forms and holds it flat with both hands. # act:halima:grip_file # route:45
HALIMA: I was told this crossing was calm.
TARI: Who told you?
HALIMA: My director. He has never been here. # beat
-> radio_two

// --- Only tomorrow's Halima aboard. Tonight's is still on the jetty. -----
= tomorrows
OTHER HALIMA: This afternoon. # look:halima2:radio # beat
OTHER HALIMA: Your radio is a day behind. I arrived yesterday. I have finished here.
* [Finished? In one day?]
    TARI: Finished? In one day?
    OTHER HALIMA: They showed me very little. I looked at the rest.
    OTHER HALIMA: Nine pages by six o'clock. Stamped received by ten past.
* [Sunny usually has it right.]
    TARI: Sunny usually has it right.
    OTHER HALIMA: Then somebody sent him yesterday's paper. Paper goes where it is sent.
* [(Say nothing.) # silence]
    DIR: Tari looks at the radio, then at her. She is looking at the mud on her shoes. # look:tari:halima2 # beat
    OTHER HALIMA: Gate mud. I went down the stairs. They did not want me on the stairs.
-
DIR: She keeps the thick file on her knee, one hand flat on the stamp. # act:halima2:hand_on_file # cam:close:halima2 # route:45
OTHER HALIMA: They phoned my director before I had capped my pen. Leave it with me, he said.
{ smooth():
    -> tomorrows_opens
- else:
    -> tomorrows_quiet
}

= tomorrows_opens
OTHER HALIMA: He did not ask what I found. Not one question about the gate. # act:halima2:soften # music:halima
OTHER HALIMA: He asked who else had read it.
* [What did you find?]
    TARI: What did you find?
    OTHER HALIMA: Enough. # beat
    OTHER HALIMA: You live below it. You should hear it from somebody with authority. Tonight I have none.
* [And who else had read it?]
    TARI: And who else had read it?
    OTHER HALIMA: Nobody. I told him so. I heard him breathe out. # beat
    OTHER HALIMA: Nineteen years I have worked for that man.
* [(Say nothing.) # silence]
    DIR: Tari holds the boat steady and lets the engine fill the gap. # beat:long
    OTHER HALIMA: Thank you. Everybody today had something to say to me. # look:halima2:water
- -> radio_two

= tomorrows_quiet
DIR: Spray comes over the side. She puts the file inside her shawl, against her body. # act:halima2:shield_file
OTHER HALIMA: Let it get wet. They have the original. They can keep that one dry.
-> radio_two

// --- Both aboard. Three moments: the name, the light, the voice. --------
// A reply that turns the inspector round is one slip. Silence is a slip
// only when the two sit side by side. A rough ride is one more when they
// do. Two slips and they see each other. With somebody between them, a
// player who only steers and listens keeps them apart.
= two_aboard
~ temp slips = 0
DIR: Two heads come up at the name. # act:halima:look_up # act:halima2:look_up # cam:seats # beat
HALIMA: On the radio already. I have not even unpacked.
OTHER HALIMA: This afternoon. # look:halima2:radio
DIR: Said low, to herself. But it is the same voice, and the inspector's pen stops. # act:halima:pen_stops # beat
* [Sunny reads whatever they send.]
    TARI: Inspector. Sunny reads whatever the gate office sends him.
    HALIMA: Then the gate office talks too much. I shall note it. # act:halima:write
    DIR: The pen moves again. She does not look round.
* [Which of you is the inspector?]
    ~ slips = slips + 1
    TARI: Sorry. Which of you is the inspector?
    HALIMA: I am.
    OTHER HALIMA: I am. # beat
    { on_board(EBI):
        PAPA EBI: Two inspectors! Then one of you should inspect this ice.
    - else:
        FELIX: Two inspectors. Emeka's shirt is not ready for this.
    }
    DIR: The inspector half turns in her seat. The other woman is looking at the water. # act:halima:half_turn # beat
* [(Say nothing.) # silence]
    { between():
        DIR: The inspector tilts her head. Between the two women, a broad back shifts and settles. # beat
        HALIMA: Hm. I thought somebody spoke.
    - else:
        ~ slips = slips + 1
        DIR: The inspector tilts her head, the way one listens for an echo. # act:halima:listen # beat
        HALIMA: Did you speak, madam?
        DIR: The woman beside her shakes her head, face to the water. # act:halima2:shake_head
    }
-
HALIMA: Pilot. Is there more light? These forms were printed for younger eyes. # act:halima:squint # route:40 # clock:2349
* [Hand her the torch.]
    DIR: Tari passes the torch along. A small circle on a blank form, and nothing else. # act:tari:pass_torch # sfx:torch_click
    HALIMA: Thank you. Nine pages, all empty. By tomorrow night they will be full.
* [Turn the lamp up.]
    ~ slips = slips + 1
    DIR: Tari turns up the lamp. The whole boat comes out of the dark. # act:tari:lamp_up # sfx:lamp_hiss
    OTHER HALIMA: Too bright, pilot. I have had enough light on me today. # act:halima2:pull_scarf
    DIR: Tari turns it down again. The inspector has looked up at the voice. # act:halima:look_up # beat
* [(Say nothing.) # silence]
    DIR: Tari is slow to answer. The inspector stands and reaches for the lamp herself. # act:halima:reach_lamp # beat
    { between():
        { on_board(EBI):
            PAPA EBI: Madam, sit. You will enter my cooler.
        - else:
            FELIX: Madam, sit down, abeg. I cannot swim in Emeka's shirt.
        }
        DIR: She sits. She reads in the half dark, the page close to her face.
    - else:
        ~ slips = slips + 1
        DIR: Her sleeve brushes the other woman's shoulder. Both say sorry. Together. # beat
    }
-
DIR: Two files on two knees. One flat and blank. One swollen, a round stamp on its cover. # look:tari:halima.file # look:tari:halima2.file # cam:close:files
OTHER HALIMA: Pilot. Is the landing lit? A car is meeting me. They were quick to arrange it. # look:halima2:tari
HALIMA: Pilot. For my notes. How high is the water on your jetty tonight? # act:halima:pen_ready # route:55 # clock:2352
DIR: At the other end of the row, a breath is drawn to answer. # act:halima2:draw_breath # cam:close:halima2
* [Four steps. I counted.]
    TARI: Four steps. I counted when I tied up.
    HALIMA: Four. Thank you. # act:halima:write
    OTHER HALIMA: Four. # beat
    DIR: Under the engine. Nobody hears it but Tari.
* [Ask her. She measured it.]
    ~ slips = slips + 1
    TARI: Ask the lady with the file. She measured it.
    OTHER HALIMA: Four steps. The ticket seller's chalk says three, two nights back.
    DIR: The inspector turns to thank her. The lamp is behind them both. A scarf, a shape. # act:halima:turn # beat
    HALIMA: Thank you, madam. You measure it yourself?
    OTHER HALIMA: Somebody must.
* [(Say nothing.) # silence]
    OTHER HALIMA: Four steps. The ticket seller's chalk says three, two nights back.
    { between():
        DIR: The inspector writes it down. The middle seat is in her way; she does not turn. # act:halima:write # beat
        HALIMA: Four. Thank you.
    - else:
        ~ slips = slips + 1
        DIR: The inspector turns to the voice at her shoulder. A scarf. A cheek. The lamp behind. # act:halima:turn # beat
        HALIMA: Thank you. You have a careful way of speaking.
    }
-
{ rough() && not between():
    ~ slips = slips + 1
    DIR: The boat drops off a wave. Two hands grab the same rail, side by side. # act:halima:grab_rail # act:halima2:grab_rail # sfx:hull_slap
    DIR: The same watch on each wrist. The same crack across each glass. # cam:close:hands # beat
}
{ slips >= 2:
    -> seen
}
-> unseen

= seen
~ n06_saw_each_other = true
DIR: The lamp swings on its hook. For one moment it lights both faces. # sfx:lamp_swing # cam:seats # beat
DIR: The inspector looks at the woman. The woman looks at the inspector. # look:halima:halima2 # look:halima2:halima # music:none # beat:long
HALIMA: That is my bag.
DIR: Nobody answers her. # beat
HALIMA: That is my file. That is my handwriting on the label.
DIR: The other woman shuts her eyes and keeps them shut. Her hand goes flat on the stamp. # act:halima2:close_eyes
* [Inspector. Look at me.]
    TARI: Inspector. Look at me. Not at her.
    HALIMA: I am looking. I am always looking. That is the difficulty.
* [It's the lamp. It doubles things.]
    TARI: It's the lamp. On water it doubles things.
    HALIMA: Do not manage me, pilot. I have been managed by experts.
* [(Say nothing.) # silence]
    DIR: Tari keeps both hands on the wheel and does not pretend. # beat:long
    HALIMA: Thank you for not explaining. I could not bear an explanation.
-
DIR: She takes a blank form and writes one line on it. The hand is steady. The pen is not. # act:halima:write
HALIMA: I shall write down what I saw. Tomorrow I shall decide what it was.
{ on_board(EBI):
    PAPA EBI: I have seen twins. Twins greet each other. # losable
- else:
    FELIX: I saw nothing. I am Emeka tonight. Emeka saw nothing. # losable
}
-> radio_two

= unseen
DIR: The inspector caps her pen. She holds very still, head a little to one side. # act:halima:listen # beat
HALIMA: There is an echo on this boat.
TARI: It's the engine box. It repeats things.
HALIMA: Hm. # act:halima:write
-> radio_two

= radio_two
SUNNY: Water report. Gate Nine says the river is normal. Four steps under is the new normal. # radio # route:60 # clock:2354
SUNNY: And Far Shore Resort says: dry sand, cold drinks, opening soon. Paid advert. Sunny only reads. # radio
{ on_board(FELIX):
    FELIX: Dry sand. I am the one keeping it dry. Let them put my name. # losable
}
{ on_board(EBI):
    PAPA EBI: Normal. When I was a boy, normal was one step. # losable
}
DIR: Ahead, the fog. A wall across the water, in the same place as every night. # cam:bow # route:68 # sfx:engine_muffle
{ on_board(HALIMA):
    HALIMA: Is that weather? It is not moving.
    TARI: It doesn't.
    HALIMA: Everything moves, pilot. I shall note that it is slow.
}
{ on_board(HALIMA2) && not n06_saw_each_other:
    OTHER HALIMA: Last night I counted to a hundred in there. I wanted to know how wide it was.
}
SUNNY: The time is eleven fifty-eight. Inspector, if you are on the water, Sunny has one quest— # radio # clock:2358
-> fog

// ---------------------------------------------------------------------
=== fog ===
SOUND: The radio stops. No hiss. Nothing at all. # phase:fog # save:fog # radio:cut # do:enter_fog # route:72 # music:none
{ n06_saw_each_other:
    DIR: In the fog the two women sit like one woman and a mirror. Neither speaks. # cam:seats # beat:long
- else:
    { on_board(HALIMA):
        HALIMA: I cannot see my own hand.
    }
    { both():
        DIR: At the other end of the row, a hand lies flat on a stamped file. # cam:close:halima2 # beat
    }
    { on_board(HALIMA2) && not on_board(HALIMA):
        OTHER HALIMA: One. Two. Three. # act:halima2:count_lips
        DIR: She goes on under her breath, as if the fog were a thing that could be measured. # beat
    }
}
DIR: The ledger, open on Tari's knee. Three fares. The pencil. # do:open_ledger # cam:ledger
* {on_board(HALIMA)} [H. Sani, the inspector # mark:halima]
    ~ n06_mark = HALIMA
    DIR: A small mark beside her name. She hears the pencil. # sfx:pencil # look:halima:ledger
    { n06_saw_each_other:
        HALIMA: Yes. Mark me. Tonight I would mark me too.
    - else:
        HALIMA: You are writing about me. I know the sound. I make it all day.
        TARI: Only the fare.
        HALIMA: It is never only the fare.
    }
* {on_board(HALIMA2)} [H. Sani, with the stamped file # mark:halima2]
    ~ n06_mark = HALIMA2
    ~ n06_right = true
    DIR: A small mark beside her name. Her eyes follow the pencil. # sfx:pencil # look:halima2:ledger
    { n06_saw_each_other:
        DIR: She has opened her eyes. She watches the pencil, says nothing, and nods once. # act:halima2:nod # beat
    - else:
        OTHER HALIMA: You keep a register. Good. Somebody on this water should.
        OTHER HALIMA: Does anybody read it?
        TARI: Only me.
        OTHER HALIMA: Then it is safer than mine.
    }
* {on_board(EBI)} [Papa Ebi # mark:ebi]
    ~ n06_mark = EBI
    DIR: A small mark beside his name. # sfx:pencil
    PAPA EBI: What is that? If it is debt, I paid.
    TARI: It's for the leaking.
    PAPA EBI: Then mark the lagoon. It started it.
* {on_board(FELIX)} [Felix # mark:felix]
    ~ n06_mark = FELIX
    DIR: A small mark beside his name. # sfx:pencil
    FELIX: Don't mark me. Mark Emeka. It is his shirt.
* [Leave the page as it is # mark:none]
    DIR: Tari closes the book on the pencil. Three fares, no mark. # sfx:book_close # beat
-
DIR: Nobody speaks. The engine sounds far off, as if it belongs to another boat. # cam:wide_fog # beat:long
DIR: The fog ends like a curtain. The Far Shore lights are close. # do:leave_fog # route:88 # cam:bow
SUNNY: —and that is all the news there is. Sleep well, if you can. # radio:on # radio
{ on_board(HALIMA):
    HALIMA: He had a question for me. I did not hear it.
    TARI: Nobody ever does.
- else:
    OTHER HALIMA: He was asking for me. Nobody has told him I am finished here.
}
-> shore

// ---------------------------------------------------------------------
=== shore ===
DIR: The Far Shore landing. Wet concrete steps, one lamp, the resort dark behind its fence. # phase:shore # save:shore # do:dock # route:100 # cam:landing
{ on_board(EBI):
    PAPA EBI: Well done, Tari. If the cook says four are small, I will send him to you. # act:ebi:leave
}
{ on_board(FELIX):
    FELIX: Eleven minutes late. If they cut pay tonight, they are cutting Emeka. # act:felix:leave
}
{ on_board(HALIMA):
    HALIMA: The resort is giving me a room. Mr Wariso insisted. There is fruit, I am told. # act:halima:step_off
    { n06_saw_each_other:
        DIR: On the steps she stops and looks back at the boat. At the other seat. # look:halima:halima2 # beat
        HALIMA: Tomorrow I inspect a gate. Then I shall come and ask you what I saw.
        TARI: I may not know, madam.
        HALIMA: Then we shall both write it down. # act:halima:leave
    - else:
        HALIMA: My receipt, pilot. Tomorrow. I do not forget what I am owed. # act:halima:leave
    }
}
{ on_board(HALIMA2):
    { n06_saw_each_other:
        -> no_car_silent
    - else:
        -> no_car
    }
}
-> shore_end

= no_car
{ on_board(HALIMA):
    DIR: The other woman is slow with her bag. When she looks up, the path is empty. # act:halima2:step_off # beat
- else:
    DIR: The other woman steps onto the landing with her bag. # act:halima2:step_off
}
DIR: The road beyond the lamp is empty. No car. No lights coming. # cam:landing_road # beat
OTHER HALIMA: Half past twelve, they said.
{ on_board(FELIX):
    FELIX: Car? Madam, nobody booked any car tonight. I open that gate. I would know. # act:felix:call_back
}
* [Maybe it is late.]
    TARI: Maybe it is late.
    OTHER HALIMA: They were not late with anything else today.
* [Come back with me.]
    TARI: Come back with me. The jetty has a bench, at least.
    OTHER HALIMA: You are kind. I shall need a second receipt.
* [(Say nothing.) # silence]
    DIR: Tari waits, the engine ticking. She looks up the road for a long time. # beat:long
    OTHER HALIMA: No. I do not think it is coming.
-
DIR: She steps back down and sits where she sat before, the file on her knee. # act:halima2:board
-> shore_end

= no_car_silent
DIR: The other woman waits until the path is empty. Then she steps onto the landing. # act:halima2:step_off # beat
DIR: The road beyond the lamp is empty. No car. She looks up it for a long time. # cam:landing_road # beat:long
DIR: She comes back down without a word and sits where she sat before. # act:halima2:board
-> shore_end

= shore_end
DIR: Patience pulls away from the landing. # do:cast_off # cam:shore_back # route:90
{ on_board(HALIMA2):
    DIR: One passenger for the trip home. Tari does not write a second fare. # beat
- else:
    DIR: An empty boat for the trip home. Far ahead, the jetty lamp, and a bench. # beat
}
-> dawn

// ---------------------------------------------------------------------
// Tomorrow's Halima is here in every case. Tonight's is asleep somewhere
// in Kelewe and will pass Dauda's window in the morning: everybody does.
// ---------------------------------------------------------------------
=== dawn ===
DIR: The Old Jetty again. Every window dark. Dauda dozes against the booth, the date stamp in his lap. # phase:dawn # save:dawn # route:0 # clock:0340 # cam:booth
{ n06_carried:
    DIR: The woman from the dark end has not left her seat. The file is squared on her knee. # cam:close:halima2
    { n06_saw_each_other:
        DIR: Somewhere on the way back she began to speak again. Not about that. # beat
    }
- else:
    DIR: The woman from the dark end is on the bench where Tari left her. She has not slept. # cam:close:halima2
    DIR: The file is squared on her knee.
    OTHER HALIMA: No car came. I walked to the end of your jetty and back. Forty times.
}
{ not on_board(HALIMA):
    DAUDA: The inspector is at my sister's. She inspected the mattress first. # act:dauda:wake
}
OTHER HALIMA: Nine pages on your gate. Stamped received in ten minutes.
OTHER HALIMA: Then my director phoned. Leave it with me, he said. Come home.
OTHER HALIMA: So it is with him. That is where reports go to rest. # beat
OTHER HALIMA: I kept my copy. I always keep my copy. # act:halima2:open_file
DIR: Dauda beckons Tari to the booth. Low, so that she will not hear. # act:dauda:beckon # cam:close:dauda
DAUDA: Tonight I sold one ticket and counted two. I am not asking. I only counted. # look:dauda:halima2
~ bond_dauda()
* [Thank you for not asking.]
    TARI: Thank you for not asking.
    DAUDA: Your father used to say that. I used to hate it.
* [What would you do with her?]
    TARI: What would you do with her?
    DAUDA: Me? Give her tea. After tea, I don't know. Nobody knows after tea.
* [(Say nothing.) # silence]
    DIR: Tari leans on the booth beside him. They watch her square the file again. # beat:long
    DAUDA: Mm. Go. That is not a woman you keep waiting.
-
DIR: Tari sits down across from her. The ledger, and under it the older book. # cam:ledger
OTHER HALIMA: You keep two registers.
* [Show her the old ledger.]
    ~ proof_ledger = true
    TARI: The bottom one was my father's. Read it. You count better than I do.
    DIR: She reads it the way she must read a gate. Line by line, one finger moving. # act:halima2:read_old_ledger # beat:long
    OTHER HALIMA: Eleven nights with a mark. Then a blank line. Then no more pages.
    OTHER HALIMA: Somebody should sign that this was seen. # act:halima2:uncap_pen
    DIR: Under the blank line she writes, small and square: Seen and counted. H. Sani. # act:halima2:sign_old_ledger # sfx:pen # show:old_ledger_signed
* [It's only old fares.]
    TARI: Old fares. My father's. Nothing for the Ministry.
    OTHER HALIMA: Everything is for the Ministry. But not tonight. Keep your book.
* [(Say nothing.) # silence]
    DIR: Tari lays a hand on both books and leaves it there. # beat
    OTHER HALIMA: I understand. I also have a file that nobody may open. # look:halima2:file
-
OTHER HALIMA: Two hours to the first boat. And nothing left to inspect. # do:open_ledger # cam:ledger # beat
* [Keep her copy on the boat # dawn:hide]
    ~ n06_dawn = N06_HIDE
    ~ proof_halima = true
    ~ halima_state = HALIMA_RECALLED
    TARI: Leave your copy with me. Nobody inspects a ferry.
    OTHER HALIMA: It is a government document.
    TARI: So is the one in his drawer.
    DIR: She thinks about it for exactly as long as it deserves. Then she slides nine pages across. # act:halima2:give_report # beat
    ~ item_report = true
    LEDGER: Kept for H. Sani: her copy, nine pages. Seat locker, under the blanket. # item:report # sfx:pencil
    DAUDA: And the other one? The one who has not written it yet?
    TARI: She writes it. She hands it in. She goes home.
    DAUDA: Hm. So we keep the paper and lose the woman. # beat
* [Leave his name for the inspector # dawn:warn]
    ~ n06_dawn = N06_WARN
    ~ halima_state = HALIMA_IN_TOWN
    TARI: Write it down for me. Who you gave it to. What he said.
    OTHER HALIMA: For whom?
    TARI: For somebody who has not handed hers in yet.
    DIR: She looks at Tari for a long moment. Then she writes two lines and folds the paper once. # act:halima2:write_note # beat:long
    DIR: Tari carries it up to the booth and puts it under Dauda's stamp. # act:tari:leave_note
    TARI: When the inspector passes your window, give her this. Say nothing.
    { n06_saw_each_other:
        DAUDA: Her own handwriting. After last night she will read it once and believe it.
    - else:
        DAUDA: Her own handwriting. She will know it. Whether she obeys it is another matter.
    }
    DAUDA: And when she keeps it in her bag? Who pays an inspector with no office?
    TARI: Nobody. # beat
* [Send the inspector to Boma first # dawn:send]
    ~ n06_dawn = N06_SEND
    ~ halima_state = HALIMA_IN_TOWN
    ~ add_evidence()
    TARI: At the gate. Did you meet the night operator? Boma.
    OTHER HALIMA: They kept the operators away from me. I should have insisted. # beat
    TARI: Dauda. When the inspector passes your window, walk her to Boma. Before the gate office.
    { town_nengi == NENGI_CLINIC:
        DAUDA: Boma is at the clinic every morning. Beside the child's bed.
        TARI: Then walk her to the clinic.
    - else:
        DAUDA: Me, walk government through the market? People will say I am arrested.
    }
    { boma_job == BOMA_SACKED:
        DAUDA: Boma has no post left to lose. But they will still see who knocks on her door.
    - else:
        DAUDA: They told Boma to keep quiet. Now you are sending an inspector to her door.
        TARI: I know.
        DAUDA: I hope she forgives you faster than I would. # beat
    }
-
-> lastbeat

// ---------------------------------------------------------------------
=== lastbeat ===
DIR: The sky behind the town is going grey. She stands, the bag at her feet. # phase:lastbeat # save:lastbeat # cam:jetty_dawn # music:none
OTHER HALIMA: Now. My receipt. The Ministry refunds nothing without paper.
{ n06_carried:
    DIR: Tari tears a ticket off tonight's roll and holds it out. # act:tari:give_ticket # sfx:ticket_tear
- else:
    TARI: You never crossed. But here. For the bench.
    DIR: Tari tears a ticket off tonight's roll and holds it out. # act:tari:give_ticket # sfx:ticket_tear
}
DIR: She reads it, as she reads everything. Then she stops. # look:halima2:ticket # beat
OTHER HALIMA: Your stamp is wrong. This is yesterday's date.
TARI: Dauda sets it every evening. He has never once been wrong.
DIR: She takes her own ticket from the file and lays it beside the new one. # act:halima2:lay_ticket # cam:close:tickets
DIR: The same booth. The same stamp. The dates one day apart. # beat:long
~ clue_ticket_date = true
~ item_ticket = true
LEDGER: Two tickets, H. Sani. Hers is stamped tomorrow. She saw it before I did. # clue:ticket_date # item:ticket # sfx:pencil
DIR: She looks at the water, at the place where the fog stands. Then at Tari. # look:halima2:fog # look:halima2:tari # beat:long
OTHER HALIMA: I am not the first you have carried.
TARI: I don't know who I carry.
OTHER HALIMA: Then count us. # beat
OTHER HALIMA: Count how many of us still come. # beat:long
TITLE: Dead Air # card:next
-> END
