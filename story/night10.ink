// =====================================================================
// NIGHT 10: FULL BOAT
// The catch-up night. Dozens wait, three seats, each seat can mend one thing.
// From tomorrow: BLESSING2, with a newborn. Tonight's Blessing (BLESSING) is
// on the same jetty, still pregnant. Both speak as "BLESSING:"; the tag id
// (blessing / blessing2) says which. They never speak in the same scene.
//
// Reads: town_radio, n09_carried, n09_dawn, town_wedding, town_shop,
//        risi_by_water, boma_job, trust_gate, wariso_state, halima_state,
//        item_sunny_note, trust_dauda.
// Sets, top of jetty:  proof_halima and HALIMA_RECALLED -> HALIMA_RETURNED,
//                      both only if town_wedding is WED_LEFT.
// Sets, at the bell (boarding), from the seats alone:
//        n10_carried; trust_risi (Risi); trust_couple (Kunle or Ifeoma);
//        trust_gate (Nengi); trust_sunny (Sunny); boma_evidence +1 (Boma);
//        boma_goes_anyway (Boma or Nengi, if trust_gate);
//        proof_wariso (Wariso, if WARISO_SHAKEN).
// Sets later: n10_mark, n10_right (fog); n10_dawn and town_boats /
//        town_school / town_clinic (dawn); halima_may_return() (end of dawn);
//        clue_newborn, clue_wristband, clue_only_light, item_wristband.
// Neither the ride, the mark nor carrying Blessing gates any of it.
// She rides back with Tari (nobody meets her at the Far Shore), so the last
// beat is at the Old Jetty at first light whether or not she was carried.
// =====================================================================

INCLUDE state.ink
INCLUDE ledger.ink

~ begin_night(10)
-> recap

=== function on_board(who) ===
~ return has_seat(n10_seat1, n10_seat2, n10_seat3, who)

=== function seats_taken() ===
~ return seats_used(n10_seat1, n10_seat2, n10_seat3)

// ---------------------------------------------------------------------
// The radio tells night 9 back. Sets nothing.
// ---------------------------------------------------------------------
=== recap ===
{ town_radio == RADIO_STRANGER:
    ANNOUNCER: This is Radio Kelewe. Here is the summary for yesterday. # phase:recap # save:recap # cam:black # radio:on # radio
    ANNOUNCER: There was light rain. The ferry, Patient, did not operate. # radio
    { n09_carried:
        ANNOUNCER: A ticket officer, Mr Dauda, did not cross the lagoon and sustained no injuries. # radio
    - else:
        ANNOUNCER: A ticket officer, Mr Dauda, did not stand on the jetty and sustained no injuries. # radio
    }
    { n09_dawn == N09_TELL:
        ANNOUNCER: Nobody was heard arguing at the ticket booth at four this morning. # radio
    - else:
        ANNOUNCER: Nobody was seen sharing a flask at the ticket booth at four this morning. # radio
    }
    ANNOUNCER: There is no queue at the Old Jetty. Residents are advised not to join it. # radio
    ANNOUNCER: Midnight Sunny is on leave. He sends his regards. # radio # beat
- else:
    { town_radio == RADIO_PIRATE:
        SUNNY: You found me. Good. Don't tell anybody the number. # phase:recap # save:recap # cam:black # radio:on # radio:static # radio
    - else:
        SUNNY: Kelewe. You people really don't sleep. Neither does this water. # phase:recap # save:recap # cam:black # radio:on # radio
    }
    SUNNY: Last night, rain like judgment. One lamp crossed anyway. You know the lamp. # radio
    { n09_carried:
        SUNNY: They say Dauda crossed in it, both hands tied in white cloth. Dauda says he was in bed. # radio
    - else:
        SUNNY: They say Dauda stood on the jetty in it, both hands tied in white. Dauda says he was in bed. # radio
    }
    { n09_dawn == N09_TELL:
        SUNNY: And at four this morning, two people at the ticket booth, not greeting. I name nobody. # radio
    - else:
        SUNNY: And at four this morning, two people at the ticket booth, sharing one flask. I name nobody. # radio
    }
    SUNNY: Tonight I hear the Old Jetty has a queue. A queue! In Kelewe! # radio
    { town_radio == RADIO_PIRATE:
        SUNNY: I am leaving this machine to talk by itself. I want to see it. # radio
    - else:
        SUNNY: I am putting on a long tape and going to see it with my own eyes. # radio
    }
    SUNNY: Three seats, my people. Three. # radio # beat
}
TITLE: Full Boat # card:night
-> jetty

// ---------------------------------------------------------------------
=== jetty ===
// Owed at the start of the night: Ifeoma, who left on night 3, has carried
// the report out, and the inspector is on her way back.
{ town_wedding == WED_LEFT:
    ~ proof_halima = true
    { halima_state == HALIMA_RECALLED:
        ~ halima_state = HALIMA_RETURNED
    }
}
DIR: The Old Jetty. Lanterns from the booth to the road. Bundles, basins, sleeping children. # phase:jetty # save:jetty # cam:jetty_wide # clock:2332 # route:0
DIR: Patience at the end, engine ticking over. Three seats. Sixty people looking at them. # cam:over_tari
DAUDA: Sixty-one names. I stopped at sixty-one. The biro finished. # act:dauda:hold_up_list
{ town_wedding == WED_LEFT:
    DAUDA: And Kunle has a letter from the capital. Go and hear it. I am tired of hearing it.
}
-> hub

= hub
+ [Dauda, with the list # hotspot:dauda]
    -> look_dauda
+ [Mama Risi, working the queue # hotspot:risi]
    -> look_risi
+ [Kunle, on a suitcase # hotspot:kunle]
    -> look_couple
+ {town_wedding != WED_LEFT} [Ifeoma, beside him # hotspot:ifeoma]
    -> look_couple
+ [Nengi, held by the wrist # hotspot:nengi]
    -> look_gate
+ [Boma, holding her # hotspot:boma]
    -> look_gate
+ [The man with the headphones # hotspot:sunny]
    -> look_sunny
+ [Mr Wariso, at the back # hotspot:wariso]
    -> look_wariso
+ [Blessing, on a basin # hotspot:blessing]
    -> look_blessing
+ [The woman by the lamp # hotspot:blessing2]
    -> look_blessing2
+ [The rest of the queue # hotspot:crowd]
    -> look_crowd
+ {seats_taken() == 3} [Ring the bell # hotspot:bell]
    -> boarding

// -- Dauda ------------------------------------------------------------
= look_dauda
{ not seen_dauda:
    -> seen_dauda
}
DIR: Dauda turns a page of the list with the side of his hand. # look:tari:dauda
DAUDA: Still sixty-one. Still three. Choose, my friend.
-> hub

= seen_dauda
DIR: Dauda at the booth, an exercise book open on the shutter ledge. # look:tari:dauda # cam:close:dauda
DIR: Both his hands are bandaged. He holds the biro like a spoon. # look:tari:dauda.hands
DAUDA: Everybody has a number. Nobody likes their number.
* [What happened to your hands?]
    TARI: What happened to your hands?
    DAUDA: Hands are hands. Look at the list.
    DIR: He puts them under the ledge. # act:dauda:hide_hands # beat
* [Who is number one?]
    TARI: Who is number one?
    DAUDA: Me. I wrote the list.
    TARI: You're not crossing.
    DAUDA: I know. But I am number one.
* [(Say nothing.) # silence]
    DIR: Tari reads the list upside down. # beat
    DAUDA: Don't read it like that. Half of them paid me groundnut to move up. # look:dauda:tari
-
DAUDA: Fourteen is giving me headache. I call fourteen, two people answer.
{ not trust_dauda:
    DIR: He goes back to the list before Tari has turned away. # beat
}
-> hub

// -- Mama Risi --------------------------------------------------------
= look_risi
{ look_risi == 1:
    DIR: Mama Risi walks the queue with a basin on her head. She is selling, not waiting. # look:tari:risi # cam:close:risi
    MAMA RISI: Sixty hungry people in one place. Tari, this is not queue. This is market.
    { town_shop == SHOP_BURNED:
        MAMA RISI: No shop, no problem. My head is the shop now.
    - else:
        MAMA RISI: I locked the shop and carried the shop to the customers.
    }
    MAMA RISI: But those resort boys have pumped water two days. Who is feeding them? One seat.
}
+ {not on_board(RISI) && seats_taken() < 3} [Seat Mama Risi # seat:risi]
    ~ take_seat(n10_seat1, n10_seat2, n10_seat3, RISI)
    MAMA RISI: Ehen. Somebody hold this basin while I enter.
+ {on_board(RISI)} [Ask Mama Risi to wait # unseat:risi]
    ~ leave_seat(n10_seat1, n10_seat2, n10_seat3, RISI)
    MAMA RISI: Me? Wait? Fine. Your passengers will buy fish from somebody else.
+ [Look at somebody else # go:back]
- -> hub

// -- Kunle and Ifeoma (Kunle alone if she left on night 3) -------------
= look_couple
{ look_couple == 1:
    {
    - town_wedding == WED_LEFT:
        DIR: Kunle alone on a suitcase, a letter folded small in his fist. # look:tari:kunle # cam:close:kunle
        KUNLE: She wrote. From the capital. Three pages, and none of them about me.
        KUNLE: She found that inspector's office. The report is on a big table now.
        { halima_state == HALIMA_RETURNED:
            KUNLE: She says the inspector is coming back. With signatures this time.
        }
        KUNLE: I am going to her. This time I will carry the bag.
    - town_wedding == WED_MARRIED:
        DIR: Kunle and Ifeoma on one suitcase. She wears his jacket. He holds both their shoes. # look:tari:kunle # cam:close:kunle
        KUNLE: One week married. Our honeymoon is this queue.
        IFEOMA: Numbers forty and forty-one. We were nineteen. He kept letting people pass.
        KUNLE: They had children!
        IFEOMA: Everybody has children, Kunle. That is how there are sixty of us.
    - else:
        DIR: Kunle and Ifeoma, one at each end of the same suitcase. # look:tari:kunle # cam:close:kunle
        KUNLE: We are still postponed.
        IFEOMA: We are still talking. It is a different thing.
        KUNLE: She says it is a different thing.
    }
    { town_wedding != WED_LEFT:
        IFEOMA: If there is one seat, take him. He cannot swim.
        KUNLE: Take her. She can, and she will still drown arguing.
    }
}
+ {not on_board(KUNLE) && seats_taken() < 3} [Seat Kunle # seat:kunle]
    ~ take_seat(n10_seat1, n10_seat2, n10_seat3, KUNLE)
    KUNLE: Me? Thank you. Thank you. I will not touch anything.
+ {on_board(KUNLE)} [Ask Kunle to wait # unseat:kunle]
    ~ leave_seat(n10_seat1, n10_seat2, n10_seat3, KUNLE)
    KUNLE: No, no. It's fine. I am used to waiting.
+ {town_wedding != WED_LEFT && not on_board(IFEOMA) && seats_taken() < 3} [Seat Ifeoma # seat:ifeoma]
    ~ take_seat(n10_seat1, n10_seat2, n10_seat3, IFEOMA)
    IFEOMA: Good. Somebody on that boat should be able to count.
+ {on_board(IFEOMA)} [Ask Ifeoma to wait # unseat:ifeoma]
    ~ leave_seat(n10_seat1, n10_seat2, n10_seat3, IFEOMA)
    IFEOMA: Then choose well. I will be checking.
+ [Look at somebody else # go:back]
- -> hub

// -- Boma and Nengi ---------------------------------------------------
= look_gate
{ look_gate == 1:
    DIR: Boma holds Nengi by the wrist. Nengi leans the other way, like a goat on a rope. # look:tari:nengi # cam:close:nengi
    DIR: Stiff rubber boots, a size too big. A tin whistle on a string round her neck. # look:tari:nengi.boots # sfx:boots_squeak
    BOMA: Take her across. My sister is at the junction with a torch. Only her.
    NENGI: I am not going without you. I have said it four times. Should I say five?
    { boma_job == BOMA_SACKED:
        BOMA: They took my pass. They did not take my eyes. I am staying near that gate.
    - else:
        BOMA: I have a shift. Somebody has to sit with that wheel tonight.
    }
    BOMA: Tari. Please. # look:boma:tari # beat
}
+ {not on_board(NENGI) && seats_taken() < 3} [Seat Nengi # seat:nengi]
    ~ take_seat(n10_seat1, n10_seat2, n10_seat3, NENGI)
    NENGI: Fine. But I am sitting where I can see her window. # sfx:boots_squeak
+ {on_board(NENGI)} [Ask Nengi to wait # unseat:nengi]
    ~ leave_seat(n10_seat1, n10_seat2, n10_seat3, NENGI)
    NENGI: I told you. I didn't even want it.
+ {not on_board(BOMA) && seats_taken() < 3} [Seat Boma # seat:boma]
    ~ take_seat(n10_seat1, n10_seat2, n10_seat3, BOMA)
    BOMA: Me. Hm. Then I have something to show you on the way.
+ {on_board(BOMA)} [Ask Boma to wait # unseat:boma]
    ~ leave_seat(n10_seat1, n10_seat2, n10_seat3, BOMA)
    BOMA: I did not ask for it. Give it to a child.
+ [Look at somebody else # go:back]
- -> hub

// -- Midnight Sunny ---------------------------------------------------
= look_sunny
{ look_sunny == 1:
    DIR: A broad man with headphones round his neck, plugged into nothing. People turn when he talks. # look:tari:sunny # cam:close:sunny
    SUNNY: Captain Preye's child! In the flesh! Every night I describe that lamp. # music:sunny
    SUNNY: Nobody told me it smells of diesel.
    {
    - town_radio == RADIO_STRANGER:
        SUNNY: They gave my chair to a man who reads. Reads! So I have time.
    - town_radio == RADIO_PIRATE:
        SUNNY: My small machine is talking by itself, under a bucket. Don't ask which bucket.
    - else:
        SUNNY: The station is playing a tape. Forty minutes of me. I am very good tonight.
    }
    SUNNY: I want to see that lobby. A radio man who has not seen is a gossip.
}
+ {not on_board(SUNNY) && seats_taken() < 3} [Seat Midnight Sunny # seat:sunny]
    ~ take_seat(n10_seat1, n10_seat2, n10_seat3, SUNNY)
    SUNNY: Ladies and gentlemen, he boards. The crowd goes wild.
    DIR: The crowd does not go wild. # beat
+ {on_board(SUNNY)} [Ask Sunny to wait # unseat:sunny]
    ~ leave_seat(n10_seat1, n10_seat2, n10_seat3, SUNNY)
    SUNNY: Cut off again. I am getting used to it.
+ [Look at somebody else # go:back]
- -> hub

// -- Mr Wariso --------------------------------------------------------
= look_wariso
{ look_wariso == 1:
    DIR: Mr Wariso at the very back, trousers rolled, good shoes in one hand. # look:tari:wariso # cam:close:wariso
    { wariso_state == WARISO_SHAKEN:
        DIR: He keeps turning the watch on his wrist, as if it might say something else. # act:wariso:turn_watch
        WARISO: Sixty-one. I asked your friend for the last number. He was happy to give it.
        WARISO: My staff are across. I have things to say to them. Tonight, before I change my mind.
    - else:
        WARISO: My launch is under my own jetty. So. I am number sixty-one.
        WARISO: Name a price for all three seats. I will not insult you with a small one.
        WARISO: Forty staff across. If I am not there by morning, they will say Wariso ran.
    }
}
+ {not on_board(WARISO) && seats_taken() < 3} [Seat Mr Wariso # seat:wariso]
    ~ take_seat(n10_seat1, n10_seat2, n10_seat3, WARISO)
    WARISO: Thank you. One seat. Yes. One is correct.
+ {on_board(WARISO)} [Ask Mr Wariso to wait # unseat:wariso]
    ~ leave_seat(n10_seat1, n10_seat2, n10_seat3, WARISO)
    WARISO: Of course. Sixty-one is sixty-one.
+ [Look at somebody else # go:back]
- -> hub

// -- Tonight's Blessing: she will not take a seat ----------------------
= look_blessing
{ not seen_blessing:
    -> seen_blessing
}
DIR: Blessing shells another groundnut and hums. She waves Tari on. # look:tari:blessing # act:blessing:wave_on
-> hub

= seen_blessing
DIR: Blessing, very pregnant, on an upturned basin, shelling groundnuts into her lap. # look:tari:blessing # cam:close:blessing
DIR: She hums while she works. Four notes, then the same four. # music:blessing
BLESSING: Tari. Cancel my name. Fourteen. Give it to somebody with small children.
* [You should be the first across.]
    TARI: You should be the first across. The hospital road—
    BLESSING: Ese says first babies are slow. I believe her.
    BLESSING: This one is not in a hurry. He takes after me.
* [Where is your husband?]
    TARI: Where is your husband?
    BLESSING: Across, on the pump, since the lobby. He sends groundnut. That is how I know he's alive.
* [(Say nothing.) # silence]
    DIR: Tari looks at the basin, then at the boat. # beat
    BLESSING: Don't count me, Tari. I can see you counting. # look:blessing:tari
    BLESSING: I will go home and put my feet up. The room is close.
-
DIR: One hand goes to the small of her back. She does not notice it go. # act:blessing:hand_to_back
{ look_blessing2 && not clue_newborn:
    DIR: Tari looks up the jetty, at the woman by the lamp. Then back at the basin. # look:tari:blessing2 # beat
    ~ clue_newborn = true
    LEDGER: Number fourteen, Blessing, twice. One still carrying. One with the child in her arms. # clue:newborn # sfx:pencil
}
-> hub

// -- Blessing from tomorrow -------------------------------------------
= look_blessing2
{ look_blessing2 == 1:
    DIR: By the lamp, a woman with a newborn tied against her chest. # look:tari:blessing2 # cam:close:blessing2
    DIR: She hums to it. Four notes, then the same four. # music:blessing
    DIR: One hand rests at the small of her back, out of habit. # act:blessing2:hand_to_back
    BLESSING: Tari. Number fourteen. Don't let Dauda cancel it.
    BLESSING: His father is across, on the pump. He has not seen him yet.
    BLESSING: He came this afternoon. Ese said first babies are slow. Ese lied.
    { seen_blessing && not clue_newborn:
        DIR: Tari looks down the jetty, at the basin. Then back at the lamp. # look:tari:blessing # beat
        ~ clue_newborn = true
        LEDGER: Number fourteen, Blessing, twice. One still carrying. One with the child in her arms. # clue:newborn # sfx:pencil
    }
}
-> ask_blessing2

= ask_blessing2
+ {not on_board(BLESSING2) && seats_taken() < 3} [Seat her and the child # seat:blessing2]
    ~ take_seat(n10_seat1, n10_seat2, n10_seat3, BLESSING2)
    BLESSING: Thank you. He will not cry. He does not know how yet.
+ {on_board(BLESSING2)} [Ask her to wait # unseat:blessing2]
    ~ leave_seat(n10_seat1, n10_seat2, n10_seat3, BLESSING2)
    BLESSING: We will wait. He has only been here since afternoon. He is patient.
+ [Look at somebody else # go:back]
- -> hub

// -- The regulars -----------------------------------------------------
= look_crowd
{ look_crowd > 1:
    DIR: The queue. Nobody has moved up. Nobody has gone home. # cam:queue
    -> hub
}
DIR: Papa Ebi, asleep on his cooler, a paddle across his knees. # cam:queue # look:tari:ebi
PAPA EBI: I am not sleeping. I am guarding fish with my eyes closed.
DIR: Corper Zainab marks exercise books by torch, the school keys round her neck. # look:tari:zainab # sfx:keys
ZAINAB: Thirty-eight. I have marked forty scripts waiting. "Name our state capital." Nine wrote Kelewe.
DIR: Tonye works the line in a life jacket, though he is on dry planks. # look:tari:tonye
TONYE: Express canoe! No list, no number! Life jacket is extra! It's my uncle's.
-> hub

// ---------------------------------------------------------------------
// The seats are final at the bell. Everything a seat mends is set here,
// from the seats alone, so no ride, mark or reply can lose it.
// ---------------------------------------------------------------------
=== boarding ===
~ n10_carried = on_board(BLESSING2)
{ on_board(RISI):
    ~ trust_risi = true
}
{ on_board(KUNLE) || on_board(IFEOMA):
    ~ trust_couple = true
}
{ on_board(NENGI):
    ~ trust_gate = true
}
{ on_board(SUNNY):
    ~ trust_sunny = true
}
{ on_board(BOMA):
    ~ add_evidence()
}
{ (on_board(BOMA) || on_board(NENGI)) && trust_gate:
    ~ boma_goes_anyway = true
}
{ on_board(WARISO) && wariso_state == WARISO_SHAKEN:
    ~ proof_wariso = true
}
DIR: Tari rings the bell. Twice. Sixty faces turn. # phase:boarding # save:boarding # sfx:bell_twice # cam:seats
DAUDA: Three numbers! When I call you, you go. When I don't, you don't. # act:dauda:read_list
{ on_board(RISI):
    DIR: Mama Risi comes down basin first. # act:risi:board
    MAMA RISI: Shift. The fish sits. I will manage the edge.
    LEDGER: M. Risi. One basin. Paid in fish, again. # fare:risi # sfx:pencil
}
{ on_board(KUNLE):
    DIR: Kunle steps down holding his suitcase to his chest. # act:kunle:board
    { on_board(IFEOMA):
        KUNLE: Two seats out of three. People will say we bribed somebody.
    - else:
        { town_wedding == WED_LEFT:
            KUNLE: If she asks, say I did not cry. On the boat. Say on the boat.
        - else:
            KUNLE: She pushed me. You all saw it. My own Ifeoma pushed me.
        }
    }
    LEDGER: Kunle. One ticket. One suitcase, held like a baby. # fare:kunle # sfx:pencil
}
{ on_board(IFEOMA):
    DIR: Ifeoma steps down and tests the seat with her hand before she sits. # act:ifeoma:board
    { on_board(KUNLE):
        IFEOMA: To bribe, you need money. Sit down, Kunle.
    - else:
        IFEOMA: Kunle. Keep our place in the queue. Don't let anybody pass. Anybody.
    }
    LEDGER: Ifeoma. One ticket. Counted her change twice. # fare:ifeoma # sfx:pencil
}
{ on_board(NENGI):
    DIR: Nengi jumps the last step. She pays in small coins, one at a time. # act:nengi:board # sfx:boots_squeak # sfx:coins
    LEDGER: Nengi. Small coins. Correct. She watched me count. # fare:nengi # sfx:pencil
}
{ on_board(BOMA):
    DIR: Boma comes down with a canvas bag held flat, like a tray. # act:boma:board
    { boma_job == BOMA_SACKED:
        BOMA: Don't write "gate" beside my name. I don't have a gate.
    - else:
        BOMA: Write that I paid. I don't want anybody saying the gate rides free.
    }
    LEDGER: Boma. One ticket. One bag she will not put down. # fare:boma # sfx:pencil
}
{ on_board(SUNNY):
    DIR: Midnight Sunny boards with both arms out, like a man on a wire. # act:sunny:board
    SUNNY: It moves! Nobody said it moves before it starts!
    LEDGER: M. Sunny. No ticket. Offered a dedication. # fare:sunny # sfx:pencil
}
{ on_board(WARISO):
    DIR: Mr Wariso sits and puts his shoes on, slowly, both laces. # act:wariso:board
    WARISO: Full fare. Write it down. I would like it written.
    LEDGER: Wariso. One ticket, full price. No watch. # fare:wariso # sfx:pencil
}
{ on_board(BLESSING2):
    DIR: The woman from the lamp steps down sideways, one hand under the child's head. # act:blessing2:board
    DAUDA: Fourteen! Blessing!
    BLESSING: Yes.
    DIR: Far down the jetty, on a basin, somebody else looks up. Then goes back to her groundnuts. # look:blessing:dauda # beat
    LEDGER: Blessing. One ticket. The child rides free. # fare:blessing2 # sfx:pencil
}
DIR: The rest of the list sits back down. Nobody shouts. # cam:queue # beat
* [I'll come back for them.]
    TARI: Tell them I'll come back.
    DAUDA: With which boat? This same three seats?
    DAUDA: I will tell them. They will not believe me. But I will tell them.
* [Give me the list.]
    TARI: Give me the list.
    DIR: Dauda tears out the page with his teeth and the flat of one hand. # act:dauda:tear_page
    DAUDA: Fifty-eight names. Don't lose it. Some of them paid groundnut.
    LEDGER: Dauda's list, folded in. Fifty-eight names not carried. # sfx:pencil
* [(Say nothing.) # silence]
    DIR: Tari looks along the jetty, face by face. # look:tari:queue # beat:long
    DAUDA: Don't do that. Drive. I will stay with them. # look:dauda:tari
-
DIR: The engine starts. # sfx:engine_start
-> crossing

// ---------------------------------------------------------------------
=== crossing ===
DIR: Patience leaves the jetty. Behind, a row of lanterns that does not get shorter. # phase:crossing # save:crossing # do:cast_off # route:5 # clock:2340 # cam:helm
{ town_radio == RADIO_STRANGER:
    ANNOUNCER: This is Radio Kelewe. The time is eleven forty-five. # radio
    ANNOUNCER: Water levels are normal. Residents near the lagoon should remain near the lagoon. # radio
- else:
    SUNNY: This is Midnight Sunny, on tape. If you are hearing this, I am in a queue. # radio # music:sunny
    SUNNY: Eleven forty, if nobody has touched the machine. One lamp should be leaving. # radio
}
{ rough():
    DIR: The bow slaps down. Everybody finds something to hold. # sfx:hull_slap
}
{ on_board(RISI):
    -> risi_talk
}
-> after_risi

= risi_talk
DIR: Mama Risi rides with the basin on her knees, counting wraps of fish with one finger. # cam:close:risi # route:12 # music:risi
MAMA RISI: Twelve boys on that pump. Twelve wraps. Wariso can owe me. Hunger cannot.
{ on_board(WARISO):
    WARISO: I will pay you, madam. In full. # losable
    MAMA RISI: With what? I heard your lobby is now fish pond. # losable
}
* [You could have sold it all there.]
    TARI: You could have sold every wrap on that jetty.
    MAMA RISI: And these boys? Customer you don't feed today does not know you tomorrow.
* [And who is feeding you?]
    TARI: And who is feeding you, Mama?
    MAMA RISI: Me? I taste as I fry. Why do you think this waist is like this?
* [(Say nothing.) # silence]
    DIR: Tari trims the lamp. # beat
    MAMA RISI: You gave me a seat when rich man was begging. I saw it. # look:risi:tari
    MAMA RISI: I am not saying thank you. I am saying I saw it.
-
{ smooth():
    MAMA RISI: The last big water, I carried my mother up that hill on my back. # act:risi:soften
    MAMA RISI: The whole way, she complained of my shoulder bones.
- else:
    MAMA RISI: Abeg, steady! This basin is my pension. # act:risi:hug_basin
}
MAMA RISI: Tari. The day you say, Mama, carry your pot and go.
TARI: You'll argue.
MAMA RISI: I will argue while I am going. # beat
{ risi_by_water:
    MAMA RISI: But knock loud. That shop is right on the water, and I sleep like stone.
}
-> after_risi

= after_risi
{ on_board(KUNLE):
    -> kunle_talk
}
-> after_kunle

= kunle_talk
DIR: Kunle sits with the suitcase on his knees, both arms round it. # cam:close:kunle # route:20
{ town_wedding == WED_LEFT:
    KUNLE: I am going to stand outside that ministry with her. Then we come back.
    KUNLE: With my cousin's lorry. He owes me. I was his best man. # music:kunle
- else:
    KUNLE: My cousin has a lorry on the other side. He owes me. I was his best man. # music:kunle
    KUNLE: Tomorrow I park it at the junction. For anybody. Facing out.
}
* [Can you drive a lorry?]
    TARI: Can you drive a lorry?
    KUNLE: I can learn before the junction. It is a straight road.
    { on_board(IFEOMA):
        IFEOMA: It is not a straight road. I will drive. # losable
    }
* [Facing out.]
    TARI: Facing out.
    KUNLE: You've seen that queue. Nobody there is going on holiday.
* [(Say nothing.) # silence]
    DIR: Tari watches the water ahead. # beat
    KUNLE: You think I can't do it. Everybody thinks. It is fine. # look:kunle:tari
    KUNLE: I thought I couldn't get married also.
-
{ smooth():
    { town_wedding == WED_MARRIED:
        KUNLE: You know she read my vows first and corrected them? In biro.
    - else:
        KUNLE: You know I wrote her eleven letters before one good one? Eleven.
    }
- else:
    DIR: A wave comes over the side. Kunle lifts the suitcase clear and takes it in the lap. # act:kunle:save_suitcase
}
KUNLE: Tell me when, Tari. Only that. I will have the engine running.
-> after_kunle

= after_kunle
{ on_board(IFEOMA):
    -> ifeoma_talk
}
-> after_ifeoma

= ifeoma_talk
DIR: Ifeoma has an exercise book open on her knee, a torch in her teeth. # cam:close:ifeoma # route:26 # music:ifeoma
IFEOMA: Eleven houses on my street with somebody who cannot walk fast. I have written them.
IFEOMA: Old Pa Dokubo is two of the eleven. He counts for his chair.
* [Why are you writing it?]
    TARI: Why are you writing it?
    IFEOMA: Because nobody else has a list. Dauda has a queue. It is not the same.
* [Who carries Pa Dokubo?]
    TARI: Who carries Pa Dokubo?
    { on_board(KUNLE):
        IFEOMA: Kunle. He doesn't know yet.
        KUNLE: I know now.
    - else:
        IFEOMA: Kunle. He doesn't know yet. He will be honoured.
    }
* [(Say nothing.) # silence]
    DIR: Tari holds the lamp nearer her page. # act:tari:hold_lamp # beat
    IFEOMA: Thank you. You're the first person tonight who has not told me to rest. # look:ifeoma:tari
-
{ smooth():
    IFEOMA: I packed a bag once, you know. To leave all of this. # look:ifeoma:water
    IFEOMA: It is still packed. Now it has first aid in it.
- else:
    IFEOMA: If this page gets wet I start again. So drive like you love me. # act:ifeoma:cover_page
}
IFEOMA: When you say go, I knock on eleven doors. I have timed it. Nine minutes.
-> after_ifeoma

= after_ifeoma
{ on_board(NENGI):
    -> nengi_talk
}
-> after_nengi

= nengi_talk
DIR: Nengi kneels on the seat, backwards, looking upstream. One small lamp, far off. # cam:close:nengi # route:32 # look:nengi:gate_lamp # music:nengi
{ on_board(BOMA):
    NENGI: That is your window, Mummy. You left the lamp on. You say I waste kerosene.
    BOMA: Sit properly.
- else:
    NENGI: That is her window. If the lamp is on, she is sitting with the wheel.
}
NENGI: How many can Patience carry if they are small?
TARI: Three seats.
NENGI: I am half. So, six of me.
* [Six of you would sink us.]
    TARI: Six of you would sink us with questions alone.
    NENGI: Questions don't weigh. I asked my teacher.
* [Did your mother send you?]
    TARI: Why did she want you across so badly?
    NENGI: She listens to the gate at night. She says it has started talking back. # beat
* [(Say nothing.) # silence]
    DIR: Tari lets her kneel. # beat
    NENGI: You don't shout "sit down". Everybody shouts "sit down". # look:nengi:tari
-
{ smooth():
    SOUND: Two thin notes on a tin whistle. She tries a third and gives up. # sfx:tin_whistle # act:nengi:play_whistle
    TARI: Where did you learn that?
    NENGI: Nowhere. It was already in the whistle.
- else:
    DIR: Nengi sits down fast and holds the whistle in her fist. # act:nengi:grip_whistle # sfx:boots_squeak
}
NENGI: If you ever ring that bell for a real thing, I will run and tell her. I am fast.
{ boma_goes_anyway:
    { on_board(BOMA):
        BOMA: She is fast. And I will go to the wheel. Pass or no pass.
    - else:
        NENGI: She will go to the wheel. Even locked. She knows where the other key sleeps.
    }
}
-> after_nengi

= after_nengi
{ on_board(BOMA):
    -> boma_talk
}
-> radio_mid

= boma_talk
DIR: Boma opens the canvas bag on her knees. A strip of glass, glued to a card. Snapped in two. # cam:close:boma # route:38 # act:boma:show_glass # music:boma
BOMA: Tell-tale. You glue glass across a crack. If the crack moves, the glass breaks.
BOMA: I glued this one on Monday. It broke on Wednesday.
LEDGER: Boma: glass tell-tale from Gate Nine, on a card. Glued Monday. Broken Wednesday. Her signature. # sfx:pencil
* [How wide is the crack?]
    TARI: How wide is it now?
    BOMA: Monday, a razor blade. Today, my small finger. # act:boma:show_finger
* [What will they do to you?]
    TARI: What will they do to you for this?
    { boma_job == BOMA_SACKED:
        BOMA: Sack me again? Let them try. I am curious.
    - else:
        BOMA: What they do. I have stopped counting it before it happens.
    }
* [(Say nothing.) # silence]
    DIR: Tari takes the card and puts it inside the ledger's back cover. # act:tari:keep_card # beat
    BOMA: Good. Don't say sorry. Everybody says sorry and nobody takes the card. # look:boma:tari
-
{ boma_job == BOMA_KEYS:
    BOMA: They gave me the keys so I would be quiet. Heavy keys. # sfx:keys
}
{ smooth():
    BOMA: Your father brought the gate crew across, the year it was built. He never charged us.
    BOMA: He said a gate was a kind of ferry. I still don't know what he meant.
- else:
    DIR: Boma closes the bag and holds it shut with both hands. # act:boma:close_bag
}
{ boma_goes_anyway:
    BOMA: The night you send for me, I will be at that wheel. Whatever my letter says.
- else:
    BOMA: I can't promise you the wheel, Tari. I have a child. I can only promise the card.
}
-> radio_mid

= radio_mid
{ town_radio == RADIO_STRANGER:
    ANNOUNCER: A correction. The time earlier was eleven forty-one. The time now is eleven fifty. # radio # route:44 # clock:2350
    ANNOUNCER: The Far Shore Resort will open as planned. The date will be announced after it. # radio
- else:
    SUNNY: Dedication. From me, to whoever is driving. I can't see you from inside a tape. # radio # route:44 # clock:2350
    SUNNY: But I know you. You are going slowly so nobody notices you are worried. # radio
}
{ on_board(SUNNY):
    -> sunny_talk
}
-> after_sunny

= sunny_talk
DIR: Midnight Sunny sits bolt upright, one hand on each gunwale. # cam:close:sunny # route:48 # act:sunny:grip_both
{ town_radio == RADIO_STRANGER:
    SUNNY: Eleven fifty? It is eleven fifty-two! The man cannot read a clock in his own studio.
- else:
    SUNNY: Listen to him. So relaxed. That man recorded this sitting on a chair.
}
* [First time on the water?]
    TARI: First time on the water?
    SUNNY: Twenty years I have talked to this lagoon. Tonight it is answering. I don't like its tone.
* [You talk less in person.]
    TARI: You talk less in person.
    SUNNY: In the studio, nothing moves. I am saving my mouth for screaming.
* [(Say nothing.) # silence]
    DIR: Tari steers. Sunny watches Tari's hands, and his lips move. # look:sunny:tari.hands # beat
    SUNNY: Sorry. I am describing you. Habit. You come out well.
-
{ smooth():
    SUNNY: I cannot swim, you know. Twenty years of water reports. # act:sunny:loosen
    SUNNY: Don't tell them. Let them think I walk on it.
- else:
    SUNNY: Oh. Oh, no. Tell my listeners I was brave. Lie to them. # act:sunny:grip_both
}
{ item_sunny_note:
    SUNNY: It is nearly that minute. The one in my notebook. You know the one. # look:sunny:fog
}
SUNNY: Tari. When it is time, will I hear it from you? Not from them. From you.
TARI: From me.
SUNNY: Then I say it once, plain. No jingle. On whatever still has a battery. # beat
-> after_sunny

= after_sunny
{ on_board(WARISO):
    -> wariso_talk
}
-> after_wariso

= wariso_talk
DIR: Mr Wariso looks at the Far Shore. No balcony lights. A pump thudding somewhere under them. # cam:close:wariso # route:54 # look:wariso:resort # sfx:pump_far # music:wariso
{ wariso_state == WARISO_SHAKEN:
    WARISO: I told them to keep it shut until opening night. Me. Nobody above me.
    WARISO: Give me your pencil. Quickly. Before I become a businessman again.
    DIR: He writes in the ledger, four lines, and signs with all three of his names. # act:wariso:write_ledger # sfx:pencil
    LEDGER: Wariso wrote four lines here and signed them. I have not changed a word. # sfx:pencil
- else:
    WARISO: Forty salaries. People count the lobby. Nobody counts forty salaries.
    WARISO: The opening is the loan. The loan is the salaries. You see how it is tied.
}
* [The gate, Mr Wariso.]
    TARI: The gate, Mr Wariso.
    { wariso_state == WARISO_SHAKEN:
        WARISO: Yes. I have written it. Let me not also say it.
    - else:
        WARISO: The gate is the government's gate. I only asked them a question. # look:wariso:water
    }
* [Who waits for you across?]
    TARI: Who is waiting for you across?
    WARISO: The night staff. They have not been paid since the water. They are still pumping.
    WARISO: I would have gone home. I have thought about that a lot today.
* [(Say nothing.) # silence]
    DIR: Tari gives him nothing. He nods slowly, as if at a fair price. # beat:long
    WARISO: You people think I enjoy this. I built it facing the water. I liked the water. # look:wariso:water
-
{ smooth():
    WARISO: My father sold kerosene from a canoe. Just there. I can see the exact place. # act:wariso:point
- else:
    DIR: Spray comes over. He lets it, and keeps his good shoes flat on the boards. # act:wariso:sit_still
}
-> after_wariso

= after_wariso
{ on_board(BLESSING2):
    -> blessing_talk
}
-> without_her

// She is aboard.
= blessing_talk
DIR: The child sleeps against her. One fist is out. A paper band round the wrist, cut down to fit. # cam:close:wristband # route:60 # clock:2354 # music:blessing
BLESSING: Ese had only big-people bands. She cut this one with the cord scissors.
{ on_board(RISI):
    MAMA RISI: Blessing! When did you deliver? I sold you groundnut this evening, with that stomach!
    BLESSING: This afternoon, Mama.
    MAMA RISI: This afternoon. Hm. Then one of us is tired. # look:risi:tari
}
{ on_board(NENGI):
    NENGI: I saw you on the jetty. You were fat.
    BLESSING: That was before.
    NENGI: Before was ten minutes ago. # beat
}
* [Read the band.]
    DIR: A clinic stamp. Her name. A date in Ese's square hand. # look:tari:wristband # cam:close:wristband
    ~ clue_wristband = true
    LEDGER: Clinic band on the child's wrist. Ese's hand. The date on it is tomorrow's. # clue:wristband # sfx:pencil
    BLESSING: She writes like a carpenter. But it is correct. I was there.
* [What is his name?]
    TARI: What is his name?
    BLESSING: Not yet. His father has to look at him first. Then we will know.
* [(Say nothing.) # silence]
    DIR: The small fist opens on Tari's sleeve and stays there. # act:baby:hold_sleeve # beat:long
    BLESSING: He likes the engine. He was quiet in labour also. I was the one shouting.
-
{ smooth():
    BLESSING: The light went at four. All of Kelewe. Ese finished the cord by torch. # act:blessing2:rock
    BLESSING: She said, push. I said, I am thinking about it.
- else:
    DIR: She turns her back to the spray and makes a roof of herself. # act:blessing2:shelter_child
}
BLESSING: He said he will stand under the landing lamp. So that he is the first thing we see.
-> fog_ahead

// She was left on the jetty. Somebody on board has seen two of her.
= without_her
{
- on_board(RISI):
    MAMA RISI: That woman by the lamp with the baby. I asked whose. She said, "Mama, it's me." # route:60 # clock:2354
    MAMA RISI: I sold Blessing groundnut this evening, still carrying. My eyes are not that old.
- on_board(NENGI):
    NENGI: There are two Auntie Blessings on the jetty. One with a baby, one with a stomach. # route:60 # clock:2354
    NENGI: I counted twice. I always count twice.
- on_board(SUNNY):
    SUNNY: I announced Blessing's baby shower on Sunday. Tonight a woman with her face has a baby. # route:60 # clock:2354
    SUNNY: Either I need glasses, or I need leave.
- on_board(IFEOMA):
    IFEOMA: Blessing was behind me in the queue, pregnant. And in front, with a baby. # route:60 # clock:2354
    IFEOMA: I have not slept well. I am telling myself that.
- on_board(KUNLE):
    KUNLE: Does Blessing have a twin? There is a baby back there. Nobody tells me anything. # route:60 # clock:2354
}
SOUND: Far behind, from the jetty, a newborn cries. Once. # sfx:newborn_far # route:62
-> fog_ahead

= fog_ahead
DIR: Ahead, the fog. A wall across the water, where it always is. # cam:bow # route:68 # sfx:engine_muffle
{ town_radio == RADIO_STRANGER:
    ANNOUNCER: The time is eleven fifty-seven. Correction. The time is elev— # radio # clock:2358
- else:
    SUNNY: By my guess it is eleven fifty-eight. I recorded this at six, so don't qu— # radio # clock:2358
}
-> fog

// ---------------------------------------------------------------------
=== fog ===
SOUND: The radio stops. No hiss. Nothing at all. # phase:fog # save:fog # radio:cut # do:enter_fog # route:72 # music:none
{ on_board(SUNNY):
    SUNNY: That is the minute. I wrote it down seven nights. I never sat inside it. # look:sunny:fog
}
DIR: The ledger, open on Tari's knee. Three fares. The pencil. # do:open_ledger # cam:ledger
* {on_board(RISI)} [Mama Risi # mark:risi]
    ~ n10_mark = RISI
    DIR: A small mark beside her name. # sfx:pencil
    MAMA RISI: You are writing me again? Write that I paid in fish.
* {on_board(KUNLE)} [Kunle # mark:kunle]
    ~ n10_mark = KUNLE
    DIR: A small mark beside his name. # sfx:pencil
    KUNLE: Is that for bad behaviour?
    TARI: Not yet.
* {on_board(IFEOMA)} [Ifeoma # mark:ifeoma]
    ~ n10_mark = IFEOMA
    DIR: A small mark beside her name. # sfx:pencil
    IFEOMA: You keep a list too. Good. What is yours for?
    TARI: I'm still deciding.
* {on_board(NENGI)} [Nengi # mark:nengi]
    ~ n10_mark = NENGI
    DIR: A small mark beside her name. # sfx:pencil
    NENGI: Is that a tick or a cross? A tick is better. # look:nengi:ledger
* {on_board(BOMA)} [Boma # mark:boma]
    ~ n10_mark = BOMA
    DIR: A small mark beside her name. # sfx:pencil
    BOMA: If that book is going to anybody, spell my name correctly.
* {on_board(SUNNY)} [Midnight Sunny # mark:sunny]
    ~ n10_mark = SUNNY
    DIR: A small mark beside his name. # sfx:pencil
    SUNNY: A mark! Am I in trouble, or in history?
* {on_board(WARISO)} [Mr Wariso # mark:wariso]
    ~ n10_mark = WARISO
    DIR: A small mark beside his name. # sfx:pencil
    WARISO: I have been in worse books.
* {on_board(BLESSING2)} [Blessing # mark:blessing2]
    ~ n10_mark = BLESSING2
    ~ n10_right = true
    DIR: A small mark beside her name. # sfx:pencil
    BLESSING: Mark him too. He is also a passenger. # look:blessing2:ledger
* [Leave the page as it is # mark:none]
    DIR: Tari closes the book on the pencil. # sfx:book_close # beat
-
DIR: Nobody speaks. The engine sounds far off, as if it belongs to another boat. # cam:wide_fog # do:close_ledger # beat:long
{ on_board(BLESSING2):
    DIR: The child wakes. He does not cry. He looks at the lamp, and goes on looking. # cam:close:baby # act:baby:watch_lamp
    BLESSING: See him. He knows that lamp already. # beat
- else:
    DIR: Tari looks back. Sixty lanterns should show through anything. Nothing shows. # look:tari:astern # beat
}
DIR: The fog ends like a curtain. The Far Shore is close and almost dark. # do:leave_fog # route:88 # cam:bow
{ town_radio == RADIO_STRANGER:
    ANNOUNCER: —and that concludes the bulletin. There was nothing further. # radio:on # radio
- else:
    SUNNY: —and that is my time. Turn the tape over, somebody. # radio:on # radio
}
-> shore

// ---------------------------------------------------------------------
=== shore ===
DIR: The Far Shore landing. Water over the two lowest steps. One lamp. The pump, thudding. # phase:shore # save:shore # do:dock # route:100 # cam:landing # sfx:pump
{ on_board(RISI):
    MAMA RISI: Twelve wraps. If the boys count eleven, I know which pilot ate. # act:risi:leave
}
{ on_board(KUNLE):
    KUNLE: The junction. Tomorrow. Facing out. Don't forget me, Tari. # act:kunle:leave
}
{ on_board(IFEOMA):
    IFEOMA: Nine minutes, eleven doors. Tell Kunle I have gone to see the lorry myself. # act:ifeoma:leave
}
{ on_board(NENGI):
    DIR: A torch swings at the top of the steps. Nengi goes up backwards, watching the boat. # act:nengi:leave # sfx:boots_squeak
    NENGI: Don't change anything till I'm back!
}
{ on_board(BOMA):
    DIR: Boma takes the upstream path without a torch. She knows it. # act:boma:leave
}
{ on_board(SUNNY):
    SUNNY: Land. I will never again say "calm waters" on air. # act:sunny:leave
}
{ on_board(WARISO):
    DIR: Six people in resort uniform stand up from the wall as he climbs. They waited. # act:wariso:leave # look:wariso:staff
    WARISO: They are still here. # beat
}
{ on_board(BLESSING2):
    -> nobody_under_the_lamp
}
DIR: Tari turns Patience round. The landing lamp shows the wet steps and nothing else. # do:cast_off # cam:shore_back # route:90
-> dawn

= nobody_under_the_lamp
DIR: She does not stand. She looks at the lamp on its post, and the wet step under it. # cam:close:blessing2 # look:blessing2:landing_lamp # beat:long
BLESSING: He said he would stand there.
* [He may be on the pump.]
    TARI: He may be on the pump. You hear it.
    BLESSING: He may. He is never where he says. I knew that when I married him.
* [Does he know about the child?]
    TARI: Does he know the child has come?
    BLESSING: Ese sent a boy across at five. With a note. In her carpenter writing.
    DIR: Tari says nothing about the basin, or the groundnuts. # beat
* [(Say nothing.) # silence]
    DIR: Tari keeps the engine running and waits with her. # beat:long
    BLESSING: Thank you. Most people would have said something. # look:blessing2:tari
-
BLESSING: Carry us back. I am not climbing that road in the dark with him.
BLESSING: He can meet his son in daylight. It will teach him.
DIR: Tari turns Patience round. She does not look at the lamp again. # do:cast_off # cam:shore_back # route:90
-> dawn

// ---------------------------------------------------------------------
=== dawn ===
DIR: The Old Jetty again. Fifty-eight people asleep on their bundles. Dauda awake among them. # phase:dawn # save:dawn # route:0 # clock:0330 # cam:booth
{ n10_carried:
    DIR: Blessing stays in the third seat, the child at her breast. # act:blessing2:feed
    BLESSING: Go and do what you are doing. He is eating. We are not in a hurry.
}
DAUDA: Fifty-eight. Tomorrow night they are here again, plus their cousins. And you have three seats.
TARI: Then not only this boat.
DAUDA: Ebi has a boat. Tonye has his uncle's. Seven more are sleeping on the fish beach. # look:dauda:ebi
DAUDA: That corper has keys to the school on the hill. Dry floor for two hundred. # look:dauda:zainab
DAUDA: And Blessing walked home to that room by the water. Ese said slow. Ese has been wrong.
DAUDA: One of them, before morning. Not three badly.
* [Wake the boats # dawn:boats]
    -> do_boats
* [Open the school # dawn:school]
    -> do_school
* [Walk Blessing to the clinic # dawn:clinic]
    -> do_clinic

= do_boats
~ n10_dawn = N10_BOATS
~ town_boats = true
DIR: Tari shakes Papa Ebi's shoulder. He comes up holding the paddle like a spear. # act:tari:wake_ebi # cam:close:ebi
PAPA EBI: My boat is for fish.
TARI: Fish can wait one day. Bring the boat.
TONYE: My uncle will kill me. He will actually kill me.
TARI: Tell him Captain Preye's child took it. He can come and kill me.
DIR: By first light, nine boats lie along the Old Jetty, each with a lamp on a pole. # cam:jetty_wide # show:boats_gathered # beat
PAPA EBI: Nine boats and no fish. Write that in your book, pilot.
-> after_action

= do_school
~ n10_dawn = N10_SCHOOL
~ town_school = true
DIR: Zainab is awake before Tari reaches her, the keys already in her fist. # act:zainab:stand # cam:close:zainab # sfx:keys
ZAINAB: The principal has the only permission. I have the only keys.
TARI: What happens to you if you open it?
ZAINAB: They cancel my posting. One year of service, no certificate. My mother will faint.
ZAINAB: Don't look like that. I asked myself already, and I said yes.
DIR: Up the hill, a door. Then a window, lit. Then all six windows. # cam:hill # show:school_lit # beat
ZAINAB: Tell them no shoes in the classrooms. I am still a teacher.
-> after_action

= do_clinic
~ n10_dawn = N10_CLINIC
~ town_clinic = true
DIR: A room by the water, the door open. Blessing sits on the bed, awake, both hands on her back. # cam:blessing_room # look:tari:blessing
BLESSING: It is only my back. It has been only my back since two o'clock.
TARI: We are going to Ese. Slowly, if you like.
BLESSING: I said I am not in a hurry.
DIR: The clinic. Four beds, four patients. Nurse Ese looks at Blessing, then at her own cot. # cam:clinic # act:ese:strip_cot
ESE: That one is mine. Fine. I was not using it.
ESE: Tari. Next time you bring me somebody, bring a second nurse also.
DIR: The clinic window stays lit. Blessing's room by the water is dark, with the door shut. # show:clinic_lit # beat
{ not clue_newborn:
    ~ clue_newborn = true
    LEDGER: Blessing, at the clinic, still carrying. And Blessing with the child, number fourteen. # clue:newborn # sfx:pencil
}
-> after_action

= after_action
DIR: The booth. Dauda pours tea from a flask into the lid, holding it between two bandaged hands. # cam:booth # act:dauda:pour_tea
DAUDA: Everybody on that list wants to leave. Not one has asked if you are leaving.
TARI: Somebody has to bring the boat back.
{ n09_dawn == N09_TELL:
    DIR: Dauda looks at the water. Tari has heard him say it another way. # look:dauda:water # beat
}
* [Promise me something.]
    TARI: If I ever ask you how this ends for me, don't tell me.
    DAUDA: How would I know how it ends?
    TARI: Promise.
    DAUDA: I promise. Since when do you ask me for promise? # beat
    DIR: Tari looks at his bandaged hands and does not answer. # look:tari:dauda.hands
* [Drink your tea.]
    TARI: Drink your tea.
    DAUDA: I am drinking. You are the one holding an empty lid.
* [(Say nothing.) # silence]
    DIR: They sit. The flask goes back and forth. # beat:long
    DAUDA: Fine. We will not talk about it. We are good at that. # look:dauda:tari
-
~ temp before = halima_state
~ halima_may_return()
{ before != halima_state:
    DAUDA: One more thing. The booth phone rang at two. That inspector is on the road back.
    DAUDA: She said to tell you: with signatures.
}
-> lastbeat

// ---------------------------------------------------------------------
// The bible's line. For her it is the morning after tomorrow night.
// ---------------------------------------------------------------------
=== lastbeat ===
DIR: First grey light. Lanterns still burn all along the jetty, and out on the water. # phase:lastbeat # save:lastbeat # cam:helm_dawn # music:none
{ n10_carried:
    DIR: Blessing stands up from the third seat, the child tied to her chest again. # act:blessing2:stand # cam:close:blessing2
- else:
    DIR: The woman from the lamp is still on the bench. She comes down the steps to the boat. # act:blessing2:come_down # cam:close:blessing2
    DIR: She lifts the child's hand and touches it to the rail, the way people greet. # act:blessing2:child_greets_boat
}
DIR: Something small drops on the boards. A paper band, cut down to fit a wrist like a twig. # sfx:paper_drop # cam:close:wristband
~ item_wristband = true
LEDGER: One clinic band. Left on the boat. # item:wristband # sfx:pencil
DIR: She looks out over the lagoon, at every lit canoe, and does not seem to see them. # look:blessing2:water # beat
BLESSING: Last night yours was the only light on the water. # beat:long
~ clue_only_light = true
LEDGER: "Last night," she said. I did not ask her which. # clue:only_light # sfx:pencil
TITLE: The Third Seat # card:next
-> END
