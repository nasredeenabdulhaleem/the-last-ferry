// =====================================================================
// NIGHT 4: YELLOW BOOTS
// From tomorrow: Nurse Ese (ESE). Her sleeves are wet from cooling a
// fever all of tomorrow: a child pulled from the water at Gate Nine
// before light. That child is Nengi, who rides tonight for the first time.
// Nengi boards every time. She runs down the jetty after the bell and sits
// on the engine box: she never takes one of the three seats.
// Seats: three of Ese, Corper Zainab, Felix, Papa Ebi, and Kunle. Dauda
// stays ashore. Kunle waits only if Ifeoma took the road out: he is now
// the man night 3 carried, in the same suit, saying the same first words.
// Reads: town_wedding, town_shop (recap, jetty, one radio line).
// Sets: n04_*, clue_wet_sleeves, clue_yellow_boots, item_coins,
//       clue_coins (ledger/n04.ink), dauda_bond (+1 if the player goes to him),
//       dawn: trust_gate (CARRY, WARN_BOMA, KEEP_NENGI), town_nengi
//       (NENGI_CLINIC on NOTHING).
// The before-dawn choice is made at the Far Shore landing, not at the Old
// Jetty: it is the only place it can be made.
// Second-play secrets: "next year's size", Dauda at the boots, "Not 'child'"
// (night 1: "Not yet"), counting in the fog, "new money".
// =====================================================================

INCLUDE state.ink
INCLUDE ledger.ink

~ begin_night(4)
-> recap

=== function on_board(who) ===
~ return has_seat(n04_seat1, n04_seat2, n04_seat3, who)

=== function seats_taken() ===
~ return seats_used(n04_seat1, n04_seat2, n04_seat3)

// Kunle waits for the boat unless there was a wedding, or one is still coming.
=== function kunle_waits() ===
~ return town_wedding != WED_MARRIED && town_wedding != WED_POSTPONED

// ---------------------------------------------------------------------
// The radio tells yesterday back. Sets nothing.
// ---------------------------------------------------------------------
=== recap ===
SUNNY: Midnight Sunny, Radio Kelewe. Eleven thirty-five, and I am carrying gist. # phase:recap # save:recap # cam:black # radio:on # radio
{
- town_wedding == WED_MARRIED:
    SUNNY: Kunle and Ifeoma are married! She came late. The pastor came later. # radio
    SUNNY: I hear a letter crossed the lagoon before she did. Tari, I am not calling names. # radio
- town_wedding == WED_POSTPONED:
    SUNNY: The wedding has shifted. Not cancelled. Shifted. The rice has entered freezer. # radio
    SUNNY: Ifeoma says she needs time. Kunle says he will wait. Somebody told her he would. # radio
- town_wedding == WED_LEFT:
    SUNNY: No wedding today. The hall was swept and the bride took the morning bus. # radio
    SUNNY: Kunle, my brother. Tonight every song is for you. Even the adverts. # radio
- else:
    SUNNY: The hall was swept today and nobody danced. I don't have the full story. # radio
}
{ town_shop == SHOP_BURNED:
    SUNNY: Third night with no lamp on Mama Risi's corner. The shore is missing a tooth. # radio
- else:
    SUNNY: If hunger is doing you at this hour, Mama Risi's lamp is still on. # radio
}
SUNNY: No rain for two weeks, and the jetty is losing steps. Gate Nine says normal. I only read. # radio
TITLE: Yellow Boots # card:night
-> jetty

// ---------------------------------------------------------------------
=== jetty ===
DIR: The Old Jetty. The lagoon has taken two steps and is resting on the third. # phase:jetty # save:jetty # cam:jetty_wide # clock:2335 # route:0
DIR: Four people on the bench. Dauda at his window. Tari checks the fuel and looks them over. # cam:over_tari
{ kunle_waits():
    DIR: At the top of the steps, a man in a muddy suit works at his shoe with a stick. # cam:jetty_steps
}
SOUND: Up the bank, a tin whistle. Two notes, the second one wrong. # sfx:tin_whistle_far
-> hub

= hub
+ [Nurse Ese, at the end of the bench # hotspot:ese]
    -> look_ese
+ [Corper Zainab, with her books # hotspot:zainab]
    -> look_zainab
+ [Felix, in his guard's uniform # hotspot:felix]
    -> look_felix
+ [Papa Ebi, with his cooler # hotspot:ebi]
    -> look_ebi
+ {not look_dauda} [Dauda, at the ticket window # hotspot:dauda]
    -> look_dauda
+ {kunle_waits()} [The man on the jetty steps # hotspot:kunle]
    -> look_kunle
+ {seats_taken() == 3} [Ring the bell # hotspot:bell]
    -> boarding

// ---- Nurse Ese: from tomorrow ----
= look_ese
{ not seen_ese:
    -> seen_ese
}
-> ask_ese

= seen_ese
DIR: Nurse Ese, upright at the end of the bench, bag on her knees. She has not noticed Tari. # look:tari:ese # cam:close:ese
DIR: Her sleeves are dark to the elbow. A drop falls from one cuff onto the dry boards. # look:tari:ese.sleeves # sfx:drip
* [Your sleeves are wet, Nurse.]
    TARI: Your sleeves are wet, Nurse.
    ESE: Are they? # act:ese:look_at_sleeves
    ESE: I have been cooling a fever since morning. Water and cloth. Water and cloth.
    ~ clue_wet_sleeves = true
    LEDGER: Nurse Ese. Sleeves wet to the elbow. No rain for two weeks. # clue:wet_sleeves # sfx:pencil
* [Long day?]
    TARI: Long day?
    ESE: Two days. I think it is two. I stopped counting during the first one.
* [(Say nothing.) # silence]
    DIR: Tari waits. The nurse studies her own hands as if they belong to a patient. # beat
    ESE: Tari. Sorry. I did not see you. I am not seeing anything tonight.
-
DIR: Up the bank, the clinic window is lit. A shadow crosses the blind. # look:tari:clinic # cam:clinic_window
-> ask_ese

= ask_ese
+ {not on_board(ESE) && seats_taken() < 3} [Give her a seat # seat:ese]
    ~ take_seat(n04_seat1, n04_seat2, n04_seat3, ESE)
+ {on_board(ESE)} [Ask her to wait # unseat:ese]
    ~ leave_seat(n04_seat1, n04_seat2, n04_seat3, ESE)
+ [Look at somebody else # go:back]
- -> hub

// ---- Corper Zainab ----
= look_zainab
{ not seen_zainab:
    -> seen_zainab
}
-> ask_zainab

= seen_zainab
DIR: Corper Zainab, exercise books tied with string. On one foot a rubber slipper, on the other a sandal. # look:tari:zainab # cam:close:zainab
ZAINAB: Don't look at my feet. There was no light when I dressed.
* [What are the books?]
    TARI: What are the books?
    ZAINAB: Compositions. "What I Will Be." Thirty-one children, thirty doctors.
    TARI: And the last one?
    ZAINAB: A gate operator. She has drawn the gate. It has teeth.
* [You're going home late.]
    TARI: You're going home late.
    ZAINAB: The headmaster likes meetings. He calls one whenever he is lonely.
* [(Say nothing.) # silence]
    DIR: Tari looks at the feet anyway. # look:tari:zainab.feet # beat
    ZAINAB: I said don't look. One is mine. The other is my roommate's. We will settle it.
- -> ask_zainab

= ask_zainab
+ {not on_board(ZAINAB) && seats_taken() < 3} [Give her a seat # seat:zainab]
    ~ take_seat(n04_seat1, n04_seat2, n04_seat3, ZAINAB)
+ {on_board(ZAINAB)} [Ask her to wait # unseat:zainab]
    ~ leave_seat(n04_seat1, n04_seat2, n04_seat3, ZAINAB)
+ [Look at somebody else # go:back]
- -> hub

// ---- Felix ----
= look_felix
{ not seen_felix:
    -> seen_felix
}
-> ask_felix

= seen_felix
DIR: Felix in his guard's uniform, trousers wet to the knee, boots hung round his neck by the laces. # look:tari:felix # cam:close:felix
FELIX: Third step, Tari! I came down like every night and the lagoon collected my legs.
* [The water came up today.]
    TARI: The water came up today.
    FELIX: Today today. Yesterday I sat on that same step and ate groundnut.
* [Boots round your neck?]
    TARI: Boots round your neck?
    FELIX: Oga will forgive wet trousers. Wet boots, never. Uniform is uniform.
* [(Say nothing.) # silence]
    DIR: Tari looks at the dripping trouser legs. # look:tari:felix.trousers # beat
    FELIX: Don't write it in your book. It will dry before the resort gate.
- -> ask_felix

= ask_felix
+ {not on_board(FELIX) && seats_taken() < 3} [Give him a seat # seat:felix]
    ~ take_seat(n04_seat1, n04_seat2, n04_seat3, FELIX)
+ {on_board(FELIX)} [Ask him to wait # unseat:felix]
    ~ leave_seat(n04_seat1, n04_seat2, n04_seat3, FELIX)
+ [Look at somebody else # go:back]
- -> hub

// ---- Papa Ebi ----
= look_ebi
{ not seen_ebi:
    -> seen_ebi
}
-> ask_ebi

= seen_ebi
DIR: Papa Ebi on an upturned crate, a cooler between his feet. Water runs from one corner of it. # look:tari:ebi # cam:close:ebi # sfx:drip
PAPA EBI: Tari. Six croaker and one barracuda that fought me. The resort cook is waiting.
* [Your cooler is leaking.]
    TARI: Your cooler is leaking.
    PAPA EBI: Ice. I buy it as stone. This heat returns it as water.
    PAPA EBI: Rain is not the only way a thing gets wet, my child.
* [The water is high, Papa.]
    TARI: The water is high, Papa.
    PAPA EBI: High and warm. The fish are standing far out, like guests outside a bad party.
* [(Say nothing.) # silence]
    DIR: Tari tests the mooring rope with one hand. # act:tari:test_rope # beat
    PAPA EBI: Your father also greeted with rope. "Good evening" was extra.
- -> ask_ebi

= ask_ebi
+ {not on_board(EBI) && seats_taken() < 3} [Give him a seat # seat:ebi]
    ~ take_seat(n04_seat1, n04_seat2, n04_seat3, EBI)
+ {on_board(EBI)} [Ask him to wait # unseat:ebi]
    ~ leave_seat(n04_seat1, n04_seat2, n04_seat3, EBI)
+ [Look at somebody else # go:back]
- -> hub

// ---- Dauda: stays ashore tonight. The night's small moment with him. ----
= look_dauda
DIR: Dauda at his window, counting ticket stubs into a tin. He has counted them before. # look:tari:dauda # cam:close:dauda
DAUDA: Look at this tin. Tonight I am a rich man.
~ bond_dauda()
* [Third step, Dauda.]
    TARI: Third step, Dauda.
    DAUDA: I have eyes. # beat
    DAUDA: The last time it sat on that step, I still had hair.
    TARI: Which year?
    DAUDA: A year with hair. Go and ring your bell.
* [Rich enough to buy me tea?]
    TARI: Rich enough to buy me tea?
    DAUDA: With this? I can buy you the smell.
    TARI: Mama Risi says smelling is free.
    DAUDA: Then it is already yours. Take it and go.
* [(Say nothing.) # silence]
    DIR: Tari leans on the booth beside him. They watch the water sit on the step. # beat:long
    DAUDA: Mm. Don't say it. I have also seen it.
-
DAUDA: And tell me. The nurse is here, and the clinic lamp is on. So who is holding the clinic? # look:dauda:clinic
-> hub

// ---- Kunle: only if Ifeoma took the road out. The picture and his first
// line are night 3's, word for word. Tonight he is not from anywhere. ----
= look_kunle
{ not seen_kunle:
    -> seen_kunle
}
-> ask_kunle

= seen_kunle
DIR: At the top of the jetty steps, a man in a suit scrapes mud off his shoe with a stick. # look:tari:kunle # cam:close:kunle # sfx:mud_scrape # music:kunle
KUNLE: Tari. Good. You are still running. I need the Far Shore tonight.
* [You said that last night.]
    TARI: You said that last night. Those same words.
    KUNLE: Last night I was ironing this suit. # beat
    KUNLE: Don't play with me today, Tari. Please.
* [The water. Third step.]
    TARI: The water is at the third step.
    KUNLE: I know. My good shoes. Somebody should report this jetty.
    DIR: Tari stops with the rope half coiled. # act:tari:stop # beat
* [(Say nothing.) # silence]
    DIR: The same mud, the same stick, the same step as last night. Tari looks too long. # beat:long
    KUNLE: What? Have you never seen a man lose a wife before breakfast?
- -> ask_kunle

= ask_kunle
+ {not on_board(KUNLE) && seats_taken() < 3} [Give him a seat # seat:kunle]
    ~ take_seat(n04_seat1, n04_seat2, n04_seat3, KUNLE)
+ {on_board(KUNLE)} [Ask him to wait # unseat:kunle]
    ~ leave_seat(n04_seat1, n04_seat2, n04_seat3, KUNLE)
+ [Look at somebody else # go:back]
- -> hub

// ---------------------------------------------------------------------
=== boarding ===
~ n04_carried = on_board(ESE)
DIR: Tari rings the bell. Twice. # phase:boarding # save:boarding # sfx:bell_twice # cam:seats
{ on_board(EBI):
    PAPA EBI: Cooler first. Then the old man. That is the order of importance. # act:ebi:board
    LEDGER: Papa Ebi. One ticket. One cooler, leaking. # fare:ebi # sfx:pencil
- else:
    PAPA EBI: Go, go. The fish will keep till the morning boat. The cook will not.
}
{ on_board(ZAINAB):
    ZAINAB: Is there a seat where a person can mark books? # act:zainab:board
    TARI: There is a seat.
    LEDGER: Corper Zainab. One ticket. Thirty-one compositions. # fare:zainab # sfx:pencil
- else:
    ZAINAB: It's fine. I will mark on the bench. Dauda has a lamp and no conversation.
}
{ on_board(FELIX):
    FELIX: I will sit near the engine. Let it iron these trousers. # act:felix:board
    LEDGER: Felix, resort guard. One ticket. Wet to the knee. Boots dry. # fare:felix # sfx:pencil
- else:
    FELIX: Tari! My shift!
    DAUDA: Your trousers needed the rest. Sit down.
}
{
- on_board(KUNLE):
    DIR: Kunle drops onto the stern seat, behind the engine box. # act:kunle:board
    LEDGER: Kunle. One ticket. The money is damp. # fare:kunle # sfx:pencil
- kunle_waits():
    KUNLE: Go, then. I only wanted to look at the road she took.
}
{ on_board(ESE):
    DIR: Ese steps down without looking where. She sits facing the bow and shuts her eyes. # act:ese:board # act:ese:sleep
    LEDGER: Nurse Ese. One ticket. Asleep before I tore it. # fare:ese # sfx:pencil
- else:
    DIR: Ese has not moved from the bench. She did not hear the bell. # look:tari:ese
}
DIR: Tari lifts the rope off the post. # act:tari:lift_rope
SOUND: Boots on the planks. Squeaking. Fast. # sfx:boots_squeak # music:nengi
NENGI: Wait! Wait wait wait! # act:nengi:run # cam:jetty_run
DIR: A girl of nine, a food flask hugged to her chest. Stiff rubber boots, a size too big. # look:tari:nengi.boots # sfx:boots_squeak
DAUDA: Ticket! Small madam! Ticket!
NENGI: I'll pay the pilot! Mummy says pay the person doing the work!
* [Hold the boat.]
    DIR: Tari drops the rope back over the post. # act:tari:hold_rope
    NENGI: Thank you. Sunny said you don't wait. # act:nengi:jump_aboard
    TARI: Sunny talks.
* [We're full. Three seats.]
    TARI: We're full. Three seats.
    NENGI: I'm not a seat. I'm small.
    DIR: She has already jumped. # act:nengi:jump_aboard
* [(Say nothing.) # silence]
    DIR: Tari stands with the rope in one hand. Not casting off. Not tying up. # beat
    NENGI: You're waiting. I can see you waiting. # act:nengi:jump_aboard
-
DIR: She lands on the engine box and sits there as if it has her name on it. # act:nengi:sit_engine_box # sfx:boots_squeak
DIR: Dauda has come to the edge with his ticket roll. He looks at her boots. He stops. # look:dauda:nengi.boots # cam:dauda_to_boots # beat
DAUDA: Those boots are too big for you.
NENGI: They're next year's size. Mummy says feet are not loyal.
DIR: Dauda does not laugh. He looks at Tari, then at the water. # look:dauda:tari # look:dauda:water # beat
DAUDA: Engine box. She weighs like bread. Go.
LEDGER: Child, rubber boots, too big. Engine box. Says she will pay the pilot. # fare:nengi # sfx:pencil
{ n04_carried:
    DIR: In the bow seat Ese sleeps on, chin on her chest. # cam:close:ese # sfx:engine_start
- else:
    DIR: On the bench, Ese has lifted her head at the squeak. She is staring at the child's boots. # look:ese:nengi.boots # cam:close:ese
    DIR: She stands. One hand goes to her mouth. # act:ese:stand
    ESE: Tari! That child. Those boots—
    SOUND: The engine starts and takes the rest. # sfx:engine_start
    ~ clue_yellow_boots = true
    LEDGER: Nurse Ese shouted after us. Something about the child's boots. # clue:yellow_boots # sfx:pencil
}
-> crossing

// ---------------------------------------------------------------------
=== crossing ===
DIR: Patience leaves the jetty. Dauda stands at the edge longer than he needs to. # phase:crossing # save:crossing # do:cast_off # route:5 # clock:2340 # cam:helm
SUNNY: Eleven forty. One lamp on the water. And tonight, Kelewe, Patience waited for somebody. # radio # music:sunny
SUNNY: Tari, I saw that. Don't spoil your name. # radio
NENGI: He saw me! I'm on the radio! # act:nengi:point_radio
{ rough():
    NENGI: Driver! The stew is leaning! Hold the boat! # act:nengi:hug_flask
}
{ not n04_carried:
    NENGI: Why was Nurse Ese shouting at my boots?
    TARI: I didn't hear all of it.
    NENGI: She gave me injection last year. Maybe she remembered that I kicked her.
}
NENGI: Are you the captain? # route:12
TARI: Pilot.
NENGI: What's the difference?
* [Captains have caps.]
    TARI: Captains have caps.
    NENGI: Where's yours?
    TARI: It went with the last captain. # beat
    NENGI: I'll help you look. I find things. I found a crab in my boot once.
* [A captain shouts more.]
    TARI: A captain shouts more.
    NENGI: I can shout for you. I'm loud. Ask anybody at school.
    { on_board(ZAINAB):
        ZAINAB: Ask me. # losable
    }
* [(Say nothing.) # silence]
    DIR: Tari steers. # beat
    NENGI: You don't know. It's fine. I'll ask Sunny. He knows everything.
-
NENGI: What are you always writing in that book?
TARI: Who is on the boat.
NENGI: Am I on the boat?
DIR: Tari turns the ledger so the child can read it. # act:tari:show_ledger # cam:ledger
NENGI: "Child." That is not a name. Write Nengi. N, E, N, G, I.
LEDGER: Nengi. Not "child". She spelled it for me. # sfx:pencil
{ on_board(ZAINAB):
    -> zainab_reads
}
-> others

= zainab_reads
DIR: Zainab holds one exercise book up to the lamp. # act:zainab:read_book # route:20
ZAINAB: Nengi. Since you are here. "When I am big I will work Gate Nine like my mummy."
NENGI: Aunty! Don't read it!
ZAINAB: "And I will open it when I like, not when they say." Who is "they"? # losable
NENGI: It's a composition. You said compositions don't have to be true. # losable
ZAINAB: I said they have to be spelled. # losable
-> others

= others
{ on_board(FELIX):
    FELIX: Small madam, that box is hot o. You will cook before your rice. # route:24 # losable
    NENGI: It's warm, not hot. I checked with my hand first. I'm not a baby.
}
{ on_board(EBI):
    NENGI: Papa, your box is crying. # look:nengi:cooler # sfx:drip # route:26
    PAPA EBI: It is ice, small one. It misses the factory. # losable
}
{ on_board(KUNLE):
    NENGI: Uncle, why is your fine suit dirty? # look:nengi:kunle # route:28
    KUNLE: I walked a road.
    NENGI: Did the road win?
    KUNLE: Today, yes. # beat
}
-> dinner

= dinner
DIR: She keeps both arms round the flask. Steam leaks at the lid. # look:tari:flask # cam:close:nengi # route:30 # clock:2346
NENGI: It's Mummy's dinner. She is on the gate till morning. I cooked the rice.
NENGI: I used to walk round by the low road. It is under water since Monday.
* [You cooked it yourself?]
    TARI: You cooked it yourself?
    NENGI: Rice is easy. You just don't forget it. Stew is harder. Stew, you have to believe.
* [Every night? Alone?]
    TARI: Every night? Alone?
    NENGI: Not alone. With the food.
    NENGI: Mummy can't leave the board. If she leaves it, the river will know.
* [(Say nothing.) # silence]
    DIR: Tari eases the throttle so the box shakes less. # act:tari:ease_throttle # beat
    NENGI: You slowed down for the stew. I felt it. Thank you.
-
{ smooth():
    -> nengi_opens
- else:
    -> nengi_quiet
}

= nengi_opens
NENGI: Can I tell you a thing? Mummy says the gate is fine. # act:nengi:lean_in # music:nengi
NENGI: She says it two times. "It's fine, it's fine." When they say it two times, it's not true.
* [Who taught you that?]
    TARI: Who taught you that?
    NENGI: Nobody. I counted. Grown-ups say true things once.
* [The gate is fine.]
    TARI: The gate is fine.
    DIR: She waits. Tari does not say it again. # beat
    NENGI: Okay. You said it one time. # act:nengi:nod
* [(Say nothing.) # silence]
    DIR: Tari looks upstream, where the gate would be. # look:tari:gate # beat:long
    NENGI: You're doing the face. Mummy does the face.
- -> whistle

= nengi_quiet
NENGI: I can't talk now. I'm holding the stew with my whole body. # act:nengi:hug_flask
DIR: She presses her cheek to the lid and shuts her mouth tight. # beat
-> whistle

= whistle
DIR: Upstream, far off, a row of small lamps across the dark. Gate Nine. # cam:upstream # route:42 # clock:2350
NENGI: That's the gate. Watch. # act:nengi:lift_whistle
SOUND: The tin whistle. Two notes, loud. The second one is nearly right. # sfx:tin_whistle
{
- on_board(EBI):
    PAPA EBI: Ah! Nobody whistles on water at night. You want to call something?
- on_board(FELIX):
    FELIX: Ah-ah! Whistle on water? At night? You want to call something?
- else:
    ZAINAB: Nengi! Not on water, not at night. You will call something.
}
NENGI: I'm not calling something. I'm calling Mummy.
DIR: At the gate, one lamp goes dark. Then on. Dark. Then on. # cam:upstream # show:gate_lamp_blink # beat
NENGI: She heard me.
* [From here?]
    TARI: From here?
    NENGI: She blinks it at ten to twelve anyway. But today she heard me. I know.
* [What do two blinks mean?]
    TARI: What do two blinks mean?
    NENGI: Two means come. One means go back. She has never done one.
* [(Say nothing.) # silence]
    DIR: Tari watches the lamp until it is steady again. # beat
    NENGI: You can wave. She can't see you, but you can wave.
-
DIR: The engine box is warm. Her questions come slower. # route:50 # cam:close:nengi
NENGI: I'm not sleeping. I'm only resting my— # act:nengi:nod_off
DIR: Tari takes the blanket from the seat locker and lays it over the child. One boot sticks out. # act:tari:blanket # sfx:locker # show:boot_out
{ n04_carried:
    -> ese_wakes
}
-> without_ese

// ---- Ese aboard: what she saw tomorrow. None of the clue is losable. ----
= ese_wakes
DIR: In the bow seat Ese sits up as if somebody has called her name. Her cuffs drip. # act:ese:wake # sfx:drip # cam:close:ese # route:55
ESE: Sorry. Did I sleep? I only closed my eyes at the jetty.
{
- town_wedding == WED_MARRIED:
    ESE: Since that wedding yesterday I have not sat down once.
- town_wedding == WED_POSTPONED:
    ESE: Since they shifted that wedding yesterday I have not sat down once.
- else:
    ESE: Since that bride took the bus yesterday I have not sat down once.
}
TARI: That was today.
ESE: Today? # beat
ESE: Then it is the longest today God ever made.
{ not clue_wet_sleeves:
    ESE: Water and cloth since morning, to bring a fever down. These sleeves refuse to dry. # act:ese:look_at_sleeves
    ~ clue_wet_sleeves = true
    LEDGER: Nurse Ese. Sleeves wet to the elbow. No rain for two weeks. # clue:wet_sleeves # sfx:pencil
}
ESE: They brought me a child before light. From the gate. Out of the water. # act:ese:hold_cuffs # music:ese
ESE: Rubber boots. The stiff yellow kind. One was still on her foot.
~ clue_yellow_boots = true
LEDGER: Nurse Ese: a child pulled from the water at the gate. Yellow rubber boots. # clue:yellow_boots # sfx:pencil
DIR: She talks to the water ahead. Behind her, one boot sticks out of the blanket. # cam:ese_to_boot # look:tari:nengi.boots # beat
* [Is the child alive?]
    TARI: Is the child alive?
    ESE: She is fighting me over medicine. That is alive.
* [Whose child?]
    TARI: Whose child?
    ESE: I don't carry names out of the clinic. Not even on water.
* [(Say nothing.) # silence]
    DIR: Tari says nothing. The engine fills the gap. # beat:long
    ESE: You don't ask. Good. Everybody has been asking me all day.
-
{ smooth():
    ESE: With that fever, one question, over and over. "Who will carry the food?" # act:ese:soften
    ESE: I told her, somebody. I don't know who I meant.
    DIR: Tari looks at the flask on the engine box. # look:tari:flask # beat:long
- else:
    ESE: Mind the water, Tari. I have seen enough water for one day. # act:ese:grip_seat
    DIR: She folds her arms over the wet cuffs and says no more. # beat
}
-> radio_two

// ---- Ese left on the jetty: the boat talks about her instead. ----
= without_ese
{ on_board(ZAINAB):
    ZAINAB: That nurse greets everybody. Tonight I said good evening twice. # route:55
}
{ on_board(FELIX):
    FELIX: And her sleeves. Wet like a washerwoman. Where did she see rain?
}
{ on_board(EBI):
    PAPA EBI: She walked past my cooler like a person asleep.
}
* {not clue_wet_sleeves} [Her sleeves were wet.]
    TARI: Her sleeves were wet. To the elbow. And no rain for two weeks.
    ~ clue_wet_sleeves = true
    LEDGER: Nurse Ese, left on the jetty. Sleeves wet to the elbow. No rain. # clue:wet_sleeves # sfx:pencil
    NENGI: Maybe she was washing a big thing. # act:nengi:mumble
* {clue_wet_sleeves} [Cooling a fever, she said.]
    TARI: She said she was cooling a fever. Since morning.
    NENGI: Whose? Nobody in my class is sick. I would know. # act:nengi:mumble
* [She knew those boots.]
    TARI: She knew those boots.
    NENGI: Everybody knows them. They're loud. # act:nengi:mumble
* [(Say nothing.) # silence]
    DIR: Tari looks back at the blanket. One boot sticks out of it. # look:tari:nengi.boots # beat:long
    NENGI: I can feel you looking. I'm resting. # act:nengi:mumble
-
-> radio_two

= radio_two
SUNNY: Water report. Gate Nine says normal. I have said it. Don't quote me. # radio # route:62 # clock:2354
{
- town_wedding == WED_MARRIED:
    SUNNY: For Mr and Mrs Kunle, one slow song. Dance in your house. I can't see you. # radio
- town_wedding == WED_POSTPONED:
    SUNNY: For Kunle, who is waiting: one patient song. # radio
- else:
    SUNNY: For Kunle, one song. For whoever is on that bus, the same song. # radio
    { on_board(KUNLE):
        KUNLE: Switch it off, Tari. I beg you.
        DIR: Tari turns it low. Not off. # act:tari:radio_low
    }
}
DIR: Ahead, the fog. The same wall in the same place. # cam:bow # route:68 # sfx:engine_muffle
{ on_board(FELIX):
    FELIX: Every night I enter this thing, I check my pockets after. # losable
}
SUNNY: The time is eleven fifty-eight, and if you are just joining u— # radio # clock:2358
-> fog

// ---------------------------------------------------------------------
=== fog ===
SOUND: The radio stops. No hiss. # phase:fog # save:fog # radio:cut # do:enter_fog # route:72 # music:none
DIR: Under the blanket, the child sits up. # act:nengi:wake # cam:close:nengi
NENGI: Who switched off Sunny?
{ n04_carried:
    DIR: At the child's voice the nurse's hands go still. She does not turn round. # act:ese:freeze # beat
}
NENGI: I've never been inside it. From the low road it is only a wall.
* [Count. It ends by a hundred.]
    TARI: Count. It ends by a hundred.
    NENGI: Who told you?
    TARI: Somebody counted it for me once.
    NENGI: One. Two. Three. # act:nengi:count
* [It's only fog.]
    TARI: It's only fog.
    NENGI: Fog moves. This one is standing. I'll count how long it stands. One. Two. # act:nengi:count
* [(Say nothing.) # silence]
    DIR: Tari reaches back and rests one hand on the blanket. # act:tari:hand_on_blanket # beat
    NENGI: I'm not afraid. I'm counting. One. Two. Three. # act:nengi:count
-
DIR: The ledger, open on Tari's knee. Four fares tonight. The pencil. # do:open_ledger # cam:ledger
{ on_board(EBI):
    PAPA EBI: Like the father. Book open in the fog. # look:ebi:ledger
}
* {on_board(ESE)} [Nurse Ese # mark:ese]
    ~ n04_mark = ESE
    ~ n04_right = true
    DIR: A small mark beside the nurse. She is holding her wet cuffs in her fists. # sfx:pencil # look:tari:ese.sleeves
    ESE: They will not dry. I don't understand it.
* {on_board(ZAINAB)} [Corper Zainab # mark:zainab]
    ~ n04_mark = ZAINAB
    DIR: A small mark beside the teacher. # sfx:pencil
    ZAINAB: Did you just mark me? I mark people for a living. I know that wrist.
    TARI: Then you know not to ask the score.
* {on_board(FELIX)} [Felix # mark:felix]
    ~ n04_mark = FELIX
    DIR: A small mark beside the guard. # sfx:pencil
    FELIX: What is that? I paid o.
    TARI: You paid.
    FELIX: Then rub it. I don't like my name carrying a mark.
* {on_board(EBI)} [Papa Ebi # mark:ebi]
    ~ n04_mark = EBI
    DIR: A small mark beside the old man. # sfx:pencil
    PAPA EBI: Your father marked me once. I was only seasick.
    PAPA EBI: Even captains guess.
* {on_board(KUNLE)} [Kunle # mark:kunle]
    ~ n04_mark = KUNLE
    DIR: A small mark beside the bridegroom. # sfx:pencil
    KUNLE: Mark me. Everybody else has, today.
* [Nengi # mark:nengi]
    ~ n04_mark = NENGI
    DIR: A small mark beside "Nengi". The counting stops. # sfx:pencil # look:nengi:ledger
    NENGI: What did you put on my name?
    TARI: A dot.
    NENGI: What is the dot for?
    TARI: I'm still finding out.
    NENGI: Okay. Where was I? I'll say forty. Forty.
* [Leave the page as it is # mark:none]
    DIR: Tari closes the book on the pencil. # sfx:book_close
    NENGI: Thirty-one. You didn't write anything. Thirty-two.
-
DIR: Nobody speaks. Only the child, counting under her breath. # cam:wide_fog # beat:long
NENGI: Ninety-eight. Ninety-nine. One hun—
DIR: The fog ends like a curtain. The Far Shore lights are close. # do:leave_fog # route:88 # cam:bow
NENGI: It listened!
SUNNY: —so that is the time. Hold your people. Goodnight, Kelewe. # radio:on # radio
-> shore

// ---------------------------------------------------------------------
=== shore ===
DIR: The Far Shore landing. Wet steps, the new lamp. To the left the gate road goes off into the dark. # phase:shore # save:shore # do:dock # route:100 # cam:landing
{ on_board(EBI):
    PAPA EBI: Cooler first. # act:ebi:leave
}
{ on_board(FELIX):
    FELIX: Dry! Look at that. God and engine heat. # act:felix:leave
}
{ on_board(KUNLE):
    KUNLE: Don't leave me here, Tari. I am only going to look at the road. # act:kunle:leave
}
{ on_board(ZAINAB):
    ZAINAB: Nengi. Spelling tomorrow. "Operator" has no K in it. # act:zainab:leave
    NENGI: I know!
}
{ n04_carried:
    -> ese_sees
}
-> dawn

= ese_sees
DIR: Ese stands, turns to pick up her bag, and sees the engine box. # act:ese:stand # look:ese:nengi # cam:close:ese
DIR: The child is swinging her legs. The boots knock on the wood. One, two. One, two. # sfx:boots_knock # look:ese:nengi.boots # beat:long
NENGI: Good evening, Nurse. You slept the whole way.
DIR: Ese looks at the boots. At her own wet sleeves. At the boots. # act:ese:look_at_sleeves # beat
ESE: Good evening.
DIR: She goes up the steps fast, holding her cuffs. She does not look back. # act:ese:leave_fast # cam:landing
NENGI: What did I do?
* [Nothing. She's tired.]
    TARI: Nothing. She's tired.
    NENGI: She looked at my boots like they owe her money.
* [I think she likes your boots.]
    TARI: I think she likes your boots.
    NENGI: Everybody likes them. They're loud.
* [(Say nothing.) # silence]
    DIR: Tari watches the nurse until the lamp loses her. # look:tari:ese # beat:long
    NENGI: Grown-ups are strange at night. It's fine. I'm used to it.
- -> dawn

// ---------------------------------------------------------------------
// One action, at the landing. All four are offered whatever was seated or
// marked. Three of them keep her off the walkway and earn trust_gate.
// ---------------------------------------------------------------------
=== dawn ===
DIR: The landing empties. Nengi climbs down with the flask and faces the gate road. No lamps on it. # phase:dawn # save:dawn # clock:0045 # cam:gate_road
NENGI: It's not far. The road finishes, then the gate, then Mummy.
TARI: And how do you cross the gate?
NENGI: On the iron. You hold the rail. One part has no rail, so you hold your breath.
{ clue_yellow_boots:
    DIR: Tari looks at the child's boots. Stiff rubber. A size too big. # look:tari:nengi.boots # beat
}
+ [Carry the dinner up yourself # dawn:carry]
    -> carry
+ [Walk her up. Call Boma down # dawn:warn_boma]
    -> warn_boma
+ [Keep her on the boat tonight # dawn:keep_nengi]
    -> keep_nengi
+ [Let her go # dawn:nothing]
    -> nothing

= carry
~ n04_dawn = N04_CARRY
~ trust_gate = true
~ town_nengi = NENGI_FINE
TARI: Give me the flask. I'm walking up with you.
NENGI: It's my work.
TARI: Tonight it's two people's work.
DIR: Gate Nine. Nine iron shutters, one narrow walkway, the river leaning on all of it. # cam:gate_nine # sfx:river_press # clock:0110
DIR: Tari crosses with the flask. In the middle the rail is gone and the iron is wet. # act:tari:cross_walkway # cam:walkway
BOMA: Who is that? Where is my child? # act:boma:at_door # cam:gatehouse_door
TARI: On the bank, guarding my torch. This is yours.
DIR: Boma takes the flask. She looks at the gap in the rail, then at Tari's wet shoes. # look:boma:walkway # beat
BOMA: Thank you. Don't make it a habit. She will think she is not needed.
DIR: On the bank Nengi holds the torch very straight and looks at neither of them. # act:nengi:sulk # cam:bank
-> lastbeat

= warn_boma
~ n04_dawn = N04_WARN_BOMA
~ trust_gate = true
~ town_nengi = NENGI_FINE
TARI: I'll walk you up. I want a word with your mother.
NENGI: Did I do something?
TARI: No. The rail did.
DIR: Gate Nine. Nine iron shutters, one narrow walkway, the river leaning on all of it. # cam:gate_nine # sfx:river_press # clock:0110
DIR: Tari keeps the child on the bank and beats the walkway bell. # act:tari:ring_gate_bell # sfx:gate_bell
BOMA: Nengi? Who is that with you? # act:boma:cross_walkway # cam:walkway
TARI: Tari, from the ferry. Your rail is gone in the middle. She says she holds her breath.
BOMA: I reported that rail in March. And in June. # beat
TARI: Then come down for the food. Don't let her cross it.
BOMA: And leave the board? Four minutes away, and they will write it against me.
DIR: She looks at the child. Then at the gap. # look:boma:nengi # look:boma:walkway # beat:long
BOMA: Let them write.
-> lastbeat

= keep_nengi
~ n04_dawn = N04_KEEP_NENGI
~ trust_gate = true
~ town_nengi = NENGI_FINE
TARI: You are not crossing that tonight. Ride back with me.
NENGI: And Mummy's food?
TARI: We'll send word.
NENGI: Send word doesn't have stew in it.
DIR: The Old Jetty, late. Dauda at the booth telephone, holding it away from his ear. # cam:booth # route:0 # clock:0150 # sfx:phone_shout
DAUDA: Yes, madam. On the ferry. Safe. No, madam. Yes. I will tell the pilot that.
DAUDA: She says she ate dry bread and fear. She is coming at first light.
DAUDA: For the child. And for you.
NENGI: You owe Mummy one rice. # act:nengi:yawn
-> lastbeat

= nothing
~ n04_dawn = N04_NOTHING
~ town_nengi = NENGI_CLINIC
TARI: Hold the rail.
NENGI: I always hold.
DIR: She goes. Three steps up the gate road, the flask in both arms. # act:nengi:walk_gate_road # sfx:boots_squeak # beat
-> lastbeat

// ---------------------------------------------------------------------
=== lastbeat ===
SOUND: Boots, squeaking, coming back. # phase:lastbeat # save:lastbeat # sfx:boots_squeak # music:nengi
NENGI: Wait. I didn't pay.
DIR: She unknots a handkerchief and counts small coins into Tari's palm. They are warm. # act:nengi:count_coins # sfx:coins # cam:close:coins
NENGI: Eight. Nine. Ten. These ones are old. Everybody has touched them.
~ item_coins = true
LEDGER: Nengi. Engine box. Ten small coins. Kept apart from the takings. # item:coins # sfx:pencil
NENGI: When I'm bigger I'll pay you with new money. # beat:long
{
- n04_dawn == N04_CARRY || n04_dawn == N04_WARN_BOMA:
    DIR: Boma holds out a hand. They cross the iron together, slowly. Under them the gate ticks, once. # act:boma:lead_across # cam:walkway # sfx:gate_tick
- n04_dawn == N04_KEEP_NENGI:
    DIR: She is asleep on the booth bench before Dauda finds his jacket. He looks at the boots a long time. # act:dauda:cover_nengi # look:dauda:nengi.boots
    DIR: Upstream, the gate lamp goes dark, and on again. Once. # cam:upstream # show:gate_lamp_blink_once # beat
- else:
    DIR: She goes up the gate road alone. The squeak carries a long way. # act:nengi:walk_gate_road # cam:gate_road # sfx:boots_squeak
    DIR: Then the road bends, and it stops. # music:none # beat:long
}
TITLE: Gate Nine # card:next
-> END
