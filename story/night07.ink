// =====================================================================
// NIGHT 7: DEAD AIR
// On the jetty: Midnight Sunny in person for the first time (from
// tomorrow: taken off the air this afternoon, as he remembers it, for the
// question tonight's Sunny asks on the radio during this crossing), Kunle,
// Corper Zainab, Tonye. Dauda at the booth. Four people, three seats.
// The radio plays tonight's Sunny, live, all the way across. The man on
// the boat thinks it is his tapes, until the radio takes a phone call.
// He rides there and back (he has nowhere else to be at midnight), or
// waits on the bench: he is at the Old Jetty before dawn in every case,
// with a station key nobody remembered to take from him.
// Reads:  n06_dawn, n06_both, n06_saw_each_other, n06_carried,
//         halima_state, item_report, town_wedding.
// Sets:   n07_*, clue_dead_air, clue_spare_voice (if carried),
//         clue_sunny_times, item_sunny_note, item_transmitter
//         (TRANSMITTER), town_radio, trust_sunny, proof_halima (WARN_NOW),
//         trust_couple (Kunle seated), proof_ledger (show him the old
//         ledger, before dawn, offered every time), dauda_bond (+1).
// Lines by SUNNY tagged # radio are tonight's Sunny in the studio. Lines
// by SUNNY without it are the man on the jetty.
// =====================================================================

INCLUDE state.ink
INCLUDE ledger.ink

~ begin_night(7)
-> recap

=== function on_board(who) ===
~ return has_seat(n07_seat1, n07_seat2, n07_seat3, who)

=== function seats_taken() ===
~ return seats_used(n07_seat1, n07_seat2, n07_seat3)

// ---------------------------------------------------------------------
// Tonight's Sunny, in his chair, tells night 6 back as town talk.
// ---------------------------------------------------------------------
=== recap ===
SUNNY: ...and that record was for the night nurses. Nurse Ese, drink water. # phase:recap # save:recap # cam:black # radio:on # radio
SUNNY: Eleven thirty-five. Kelewe yesterday, as Sunny heard it. # radio
{ n06_both:
    SUNNY: Dauda says he sold the inspector one ticket and counted two inspectors. Dauda, sleep earlier. # radio
    { n06_saw_each_other:
        SUNNY: They say the two of them looked at each other and nobody greeted. Family matters. # radio
    }
- else:
    { n06_carried:
        SUNNY: Our inspector missed the last boat on her first night. Madam, Tari does not wait. # radio
    - else:
        SUNNY: A woman sat on the jetty bench till morning, a file on her knee. # radio
        SUNNY: Some say she resembled the inspector. The inspector was across the water, asleep. # radio
    }
}
{
- n06_dawn == N06_HIDE:
    SUNNY: The inspector has been called back to the capital. One day in Kelewe. One. # radio
    SUNNY: Her report is receiving attention. That is the phrase they gave me. # radio
- n06_dawn == N06_WARN:
    SUNNY: The inspector was called home today. She has not gone. # radio
    SUNNY: She is sitting in Kelewe with a full file and no office. Greet her. # radio
- n06_dawn == N06_SEND:
    SUNNY: The inspector was seen with our Boma, before the gate office opened its door. # radio
    SUNNY: The gate office is not smiling. Sunny is only reporting the face. # radio
- else:
    SUNNY: The inspector has been to Gate Nine. Nobody will say what she found. # radio
}
SUNNY: Me, I have one question about that gate. I will ask it tonight. Stay near your radio. # radio
TITLE: Dead Air # card:night
-> jetty

// ---------------------------------------------------------------------
=== jetty ===
DIR: The Old Jetty. Water over the fourth step. The booth radio is on, loud, the way Dauda likes it. # phase:jetty # save:jetty # cam:jetty_wide # clock:2335 # route:0
SUNNY: ...so don't touch that dial, Kelewe. Midnight Sunny is going nowhere. # radio
DIR: Four people waiting. One, a small man in a cardigan, is staring at the booth radio. # cam:over_tari # look:sunny:radio
DAUDA: Tari. He said "good evening" and I knew. Midnight Sunny. In person. # act:dauda:beckon
DIR: The small man lifts one hand, like somebody admitting to something. # act:sunny:raise_hand # music:sunny
DAUDA: Then who is that in my radio?
SUNNY: Tape. When they remove the man, they play the tape. I made plenty of tape.
-> hub

= hub
+ {not look_dauda} [Dauda, at the ticket window # hotspot:dauda]
    -> look_dauda
+ [Midnight Sunny, by the booth radio # hotspot:sunny]
    -> look_sunny
+ [Kunle, with a suit bag # hotspot:kunle]
    -> look_kunle
+ [Corper Zainab, on the bench # hotspot:zainab]
    -> look_zainab
+ [Tonye, on the top step # hotspot:tonye]
    -> look_tonye
+ {seats_taken() == 3} [Ring the bell # hotspot:bell]
    -> boarding

= look_dauda
DIR: Dauda leans out of the booth window, chin on his fist, studying the small man. # look:tari:dauda # look:dauda:sunny # cam:close:dauda
DAUDA: Fourteen years that voice has kept me awake. I thought he would be fat.
{ n06_dawn == N06_HIDE:
    DAUDA: And your inspector crossed at six with Tonye's uncle. She did not wait for night.
}
* [He says they rested him.]
    TARI: He says they have rested him.
    DAUDA: A voice that is resting does not come out of my radio at the same time.
* [Did he buy a ticket?]
    TARI: Did he buy a ticket?
    DAUDA: He came with one in his hand. Not from my window. I let him. It is Sunny.
* [(Say nothing.) # silence]
    DIR: Tari looks at the radio, then at the man beside it. # look:tari:radio # look:tari:sunny # beat
    DAUDA: Last night two of one inspector. Tonight a man and his own voice.
    DAUDA: I am not counting, Tari. You count. It is your boat.
- -> hub

= look_sunny
{ not seen_sunny:
    -> seen_sunny
}
-> ask_sunny

= seen_sunny
DIR: Smaller than his voice. A cardigan in this heat, a flask, a pencil behind one ear. # look:tari:sunny # cam:close:sunny
SUNNY: Fourteen years I have said "one lamp leaving the jetty". I never once stood on the jetty.
* [Why tonight?]
    TARI: Why tonight?
    SUNNY: Tonight I am free. Since four o'clock, very free. They call it rest.
    SUNNY: I asked one question about one gate. On air. Apparently that is tiring.
* [You sound taller on the radio.]
    TARI: You sound taller on the radio.
    SUNNY: Radio adds six inches. It is why I chose it.
* [(Say nothing.) # silence]
    DIR: Tari looks at him, then at the radio, then at him. # look:tari:radio # beat
    SUNNY: Yes. That is me also. Don't think about it. I am trying not to.
- -> ask_sunny

= ask_sunny
+ {not on_board(SUNNY) && seats_taken() < 3} [Give him a seat # seat:sunny]
    ~ take_seat(n07_seat1, n07_seat2, n07_seat3, SUNNY)
    SUNNY: Kelewe, I am boarding the lamp. Sorry. Habit. # act:sunny:small_bow
+ {on_board(SUNNY)} [Ask him to wait # unseat:sunny]
    ~ leave_seat(n07_seat1, n07_seat2, n07_seat3, SUNNY)
    SUNNY: No problem. Today I am an expert in being asked to wait outside.
+ [Look at somebody else # go:back]
- -> hub

= look_kunle
{ not seen_kunle:
    -> seen_kunle
}
-> ask_kunle

= seen_kunle
DIR: Kunle, a suit bag over his shoulder, held high off the wet planks. # look:tari:kunle # cam:close:kunle
{
- town_wedding == WED_MARRIED:
    KUNLE: Tari! Three days a husband. Look at this finger. It has weight now. # act:kunle:show_ring
- town_wedding == WED_POSTPONED:
    KUNLE: Evening, Tari. No, there is no new date. Everybody asks. Thank you for not asking.
- town_wedding == WED_LEFT:
    KUNLE: Evening, Tari. Don't ask me anything about buses.
- else:
    KUNLE: Evening, Tari.
}
* [What's in the bag?]
    TARI: What's in the bag?
    KUNLE: The suit. It is hired. The man at the Far Shore park wants it back by morning.
* [How is Ifeoma?]
    TARI: How is Ifeoma?
    {
    - town_wedding == WED_MARRIED:
        KUNLE: Asleep. She said, return that suit before they charge another day. So.
    - town_wedding == WED_POSTPONED:
        KUNLE: Thinking. Still thinking. I am learning to like the sound of it.
    - town_wedding == WED_LEFT:
        KUNLE: Somewhere with network, I hope. She has not called. # beat
    - else:
        KUNLE: She is fine. I think. I will ask her.
    }
* [(Say nothing.) # silence]
    DIR: Tari takes the bottom of the suit bag and lifts it clear of a wet post. # act:tari:lift_bag # beat
    KUNLE: Thank you. If mud touches this thing, I have bought it.
- -> ask_kunle

= ask_kunle
+ {not on_board(KUNLE) && seats_taken() < 3} [Give him a seat # seat:kunle]
    ~ take_seat(n07_seat1, n07_seat2, n07_seat3, KUNLE)
    KUNLE: Thank you. Far from the engine, please. Oil. # act:kunle:hold_bag
+ {on_board(KUNLE)} [Ask him to wait # unseat:kunle]
    ~ leave_seat(n07_seat1, n07_seat2, n07_seat3, KUNLE)
    KUNLE: It's okay. The suit and I are used to waiting.
+ [Look at somebody else # go:back]
- -> hub

= look_zainab
{ not seen_zainab:
    -> seen_zainab
}
-> ask_zainab

= seen_zainab
DIR: Corper Zainab on the bench in her khaki, exercise books on her knees. Her trouser hems are dark with water. # look:tari:zainab # look:tari:zainab.hems # cam:close:zainab
ZAINAB: Good evening. Please don't shake the jetty. I'm marking.
* [Marking, at midnight?]
    TARI: Marking, at midnight?
    ZAINAB: Primary Four. Forty-one compositions on "My Town". Thirty-eight begin with the lagoon.
* [Your trousers are wet, Corper.]
    TARI: Your trousers are wet, Corper.
    ZAINAB: I know. Don't ask yet. I am still annoyed about it.
* [(Say nothing.) # silence]
    DIR: Tari reads the top composition upside down. # look:tari:zainab.books # beat
    ZAINAB: "Kelewe is small but it has a ferry." You are in it. Seven out of ten.
- -> ask_zainab

= ask_zainab
+ {not on_board(ZAINAB) && seats_taken() < 3} [Give her a seat # seat:zainab]
    ~ take_seat(n07_seat1, n07_seat2, n07_seat3, ZAINAB)
    ZAINAB: Thank you. I'll mark on the way. Drive straight. # act:zainab:gather_books
+ {on_board(ZAINAB)} [Ask her to wait # unseat:zainab]
    ~ leave_seat(n07_seat1, n07_seat2, n07_seat3, ZAINAB)
    ZAINAB: Ah. Just when my day was improving.
+ [Look at somebody else # go:back]
- -> hub

= look_tonye
{ not seen_tonye:
    -> seen_tonye
}
-> ask_tonye

= seen_tonye
DIR: Tonye on the top step, an outboard propeller in his lap, wrapped in a wet sack. His hair is dripping. # look:tari:tonye # cam:close:tonye # sfx:drip
TONYE: Evening, Tari. Before you ask: no.
* [No what?]
    TARI: No what?
    TONYE: No, I'm not taking your passengers. Uncle's boat is day only. He said so twice.
* [You've been swimming.]
    TARI: You've been swimming.
    TONYE: Diving. There's a difference. Swimming is when you want to.
* [(Say nothing.) # silence]
    DIR: Tari looks at the propeller. Tonye turns it over to hide the bent blade. # act:tonye:hide_blade # beat
    TONYE: It fell. Things fall. Don't tell my uncle it fell twice.
- -> ask_tonye

= ask_tonye
+ {not on_board(TONYE) && seats_taken() < 3} [Give him a seat # seat:tonye]
    ~ take_seat(n07_seat1, n07_seat2, n07_seat3, TONYE)
    TONYE: Thanks. I'll hold it. It won't touch your seat. # act:tonye:hug_propeller
+ {on_board(TONYE)} [Ask him to wait # unseat:tonye]
    ~ leave_seat(n07_seat1, n07_seat2, n07_seat3, TONYE)
    TONYE: Okay. No, it's fine. Okay.
+ [Look at somebody else # go:back]
- -> hub

// ---------------------------------------------------------------------
=== boarding ===
~ n07_carried = on_board(SUNNY)
{ on_board(KUNLE):
    ~ trust_couple = true
}
DIR: Tari rings the bell. Twice. # phase:boarding # save:boarding # sfx:bell_twice # cam:seats
{ not on_board(SUNNY):
    SUNNY: Go well. I will listen from here. For once I can hear how it sounds outside.
    DIR: He sits down on the bench, close to the booth radio. # act:sunny:sit_bench
}
{ not on_board(KUNLE):
    KUNLE: No wahala. The suit can sleep in Dauda's booth. I will pay the extra day. # act:kunle:wave_off
}
{ not on_board(ZAINAB):
    ZAINAB: The school tap burst and I mopped two classrooms. Now I walk round. Fine. # act:zainab:stand
}
{ not on_board(TONYE):
    TONYE: I dived for this thing at dusk. I can dry here. Go. # act:tonye:wave_off
}
{ on_board(SUNNY):
    DIR: The small man steps down carefully, flask first. He holds out a ticket Dauda never sold. # act:sunny:board
    SUNNY: Don't tear it too hard. It is my first.
    LEDGER: M. Sunny. One ticket. Smaller than he sounds. # fare:sunny # sfx:ticket_tear # sfx:pencil
}
{ on_board(KUNLE):
    KUNLE: The suit sits on my knee. It is not a passenger. Don't charge it. # act:kunle:board
    LEDGER: Kunle. One ticket. One suit, hired, travelling free. # fare:kunle # sfx:pencil
}
{ on_board(ZAINAB):
    ZAINAB: If these books enter the lagoon, Primary Four will celebrate. Hold my elbow. # act:zainab:board
    LEDGER: Corper Zainab. One ticket. Forty-one compositions. Wet hems. # fare:zainab # sfx:pencil
}
{ on_board(TONYE):
    TONYE: Don't write the propeller. If it is in a book, my uncle can find it. # act:tonye:board
    LEDGER: Tonye. One ticket. One item he asked me not to write. # fare:tonye # sfx:pencil
}
DIR: The engine starts. On the booth sill the radio goes on talking in the small man's voice. # sfx:engine_start # look:dauda:radio
-> crossing

// ---------------------------------------------------------------------
=== crossing ===
DIR: Patience leaves the jetty. Dark water, one lamp, the town lights sliding back. # phase:crossing # save:crossing # do:cast_off # route:5 # clock:2340 # cam:helm
SUNNY: This is Midnight Sunny on Radio Kelewe, keeping you company till the water sleeps. # radio # music:sunny
SUNNY: Eleven forty. One lamp leaving the jetty. # radio
~ clue_dead_air = true
{ n07_carried:
    DIR: In his seat the small man says it with the radio, word for word, not quite aloud. # act:sunny:mouth_along # cam:close:sunny # beat
    LEDGER: Sunny is on the radio. Sunny is also in my boat, holding a flask. # clue:dead_air # sfx:pencil
    SUNNY: Listen to him. Smooth. I should have paid that man more.
- else:
    DIR: On the jetty the small man sits by the booth radio, lips moving with the voice. # cam:shore_back # act:sunny:mouth_along # beat
    LEDGER: Sunny is on the radio. Sunny is also on my jetty, listening to it. # clue:dead_air # sfx:pencil
}
{ rough():
    DIR: The bow slaps down. Everybody finds something to hold. # sfx:hull_slap
}
{ on_board(ZAINAB):
    -> zainab_talk ->
}
{
- town_wedding == WED_MARRIED:
    SUNNY: Dedication. To Kunle and Ifeoma, three days married. Sunny ate the rice. It was correct. # radio # route:25 # clock:2345
- town_wedding == WED_POSTPONED:
    SUNNY: Dedication. Kunle says: Ifeoma, take your time. Sunny says: not too much time. # radio # route:25 # clock:2345
- town_wedding == WED_LEFT:
    SUNNY: No dedication from Kunle tonight. First time in three weeks. Kunle, we noticed. # radio # route:25 # clock:2345
- else:
    SUNNY: No dedications tonight. Sunny has something else on his mind. # radio # route:25 # clock:2345
}
{ on_board(KUNLE):
    -> kunle_talk ->
}
{ on_board(TONYE):
    -> tonye_talk ->
}
SUNNY: Hold on. A caller, at this hour! Madam, you are on Radio Kelewe. # radio # route:45 # clock:2350 # sfx:phone_ring
{ n07_carried:
    SUNNY: She says Midnight Sunny is on the last boat. Madam. I am in my chair. In slippers. # radio
- else:
    SUNNY: She says Midnight Sunny is sitting at the Old Jetty. Madam. I am in my chair. # radio
}
SUNNY: Kelewe, greet my twin for me. Tell him to come and read the two o'clock news. # radio
{ n07_carried:
    -> sunny_hears
}
ZAINAB: But he is at the jetty. We all greeted him.
KUNLE: Then who is in the chair?
TONYE: Radio people. They record everything. Even the phone calls.
DIR: Nobody answers that. Behind them the jetty lamp is very small. # cam:shore_back # beat
-> the_question

= zainab_talk
DIR: Zainab marks by the lamp, books sliding on her knees. # act:zainab:mark_books # route:12 # music:zainab
ZAINAB: The school tap burst at closing. I mopped two classrooms. Hence the trousers.
* [Nobody else could mop?]
    TARI: Nobody else could mop?
    ZAINAB: The headmaster supervised. He supervised very hard. # losable
* [What do they write about us?]
    TARI: What do they write, about the town?
    ZAINAB: The lagoon. The ferry. Mama Risi's fish. One boy wrote only "the water is coming up".
    ZAINAB: I gave him four out of ten. Too short. # beat
* [(Say nothing.) # silence]
    DIR: Tari holds the boat level, so the books stay on her knees. # beat
    ZAINAB: Thank you. You are the first person today to make my work easier.
- ->->

= kunle_talk
DIR: Kunle sits with the suit bag across his knees, like a sleeping child. # act:kunle:hold_bag # route:30 # music:kunle
{
- town_wedding == WED_MARRIED:
    KUNLE: Married three days, and already sent on errands at midnight. I am not complaining. I am reporting.
- town_wedding == WED_POSTPONED:
    KUNLE: Somebody told her a person would wait for her. She won't say who. So I am waiting.
- town_wedding == WED_LEFT:
    KUNLE: I wore it one day. For nothing. The man will still charge me for the mud.
- else:
    KUNLE: A hired suit is a serious thing. It knows it is going back.
}
KUNLE: Tari. Four steps under. You see this water more than anybody. Should a person worry?
* [I'd keep a bag by the door.]
    TARI: I would keep one bag by the door. That's all.
    KUNLE: One bag. Okay. If you ever say carry it, I carry it. No argument.
* [Ask the gate. Not me.]
    TARI: Ask Gate Nine. I only drive across.
    KUNLE: The gate says normal. You did not say normal. I heard that.
* [(Say nothing.) # silence]
    DIR: Tari looks at the water against the hull and does not answer quickly. # beat:long
    KUNLE: Okay. That face is an answer. If you ever say move, we move.
- ->->

= tonye_talk
DIR: Tonye unwraps the propeller and tries to bend the blade back with his hands. # act:tonye:bend_blade # route:38 # music:tonye
TONYE: It came off by the channel marker at dusk. I dived four times before I found it.
* [By the marker? At dusk?]
    TARI: You dived by the marker? At dusk?
    TONYE: It's deep there now. Deeper than last month. My ears told me. # beat
* [Your uncle will see that blade.]
    TARI: Your uncle will see that blade.
    TONYE: Not if it is straight by morning. Don't watch. It bends better alone. # losable
* [(Say nothing.) # silence]
    DIR: Tari reaches back one-handed and holds the hub steady while he pulls. # act:tari:hold_propeller # beat
    TONYE: Thanks. When I have my own boat I will do the night run. You can sleep.
- ->->

// The radio has just answered something that happened tonight.
= sunny_hears
DIR: The small man has stopped mouthing the words. # act:sunny:stop_mouthing # cam:close:sunny # beat
SUNNY: I never said that. That is not tape.
SUNNY: Nobody phoned me about any twin. I remember every caller. It is all I have.
~ clue_spare_voice = true
LEDGER: The radio took a phone call about tonight. He says he never said those words. # clue:spare_voice # sfx:pencil
* [It sounds like you.]
    TARI: It sounds like you.
    SUNNY: It sounds like me on a good night. That is what is worrying me.
* [Maybe they found another voice.]
    TARI: Maybe they found another voice.
    SUNNY: In one afternoon? With my laugh? # beat
    SUNNY: They kept a spare. Fourteen years, and there was a spare.
* [(Say nothing.) # silence]
    DIR: Tari watches him listen. He listens with his whole back. # beat:long
    SUNNY: Don't look at me like that. I am one person. I checked this morning.
-
{ smooth():
    -> sunny_opens
- else:
    -> sunny_quiet
}

= sunny_opens
SUNNY: From the studio window I can see this lamp. Every night. # act:sunny:soften # music:sunny
SUNNY: I say the time, and you go into that fog, and you are gone.
SUNNY: Fourteen years I thought: Sunny, your voice is too strong. You are deleting boats.
DIR: He laughs at that. Then he unscrews the flask and does not drink. # act:sunny:open_flask # beat
-> the_question

= sunny_quiet
DIR: The boat thumps down. He holds the flask against his chest with both hands. # act:sunny:grip_flask
SUNNY: On radio the water is always calm. I see now that I was guessing.
-> the_question

// Tonight's Sunny asks it, live. It is the question that costs him the chair.
= the_question
SUNNY: Now. Kelewe. I said I had a question. # radio # route:60 # clock:2355
{
- halima_state == HALIMA_RECALLED:
    SUNNY: An inspector came for one day and was called home. What did she see at Gate Nine? # radio
- halima_state == HALIMA_IN_TOWN:
    SUNNY: An inspector is sitting in this town with a full file. Why will nobody read it? # radio
- else:
    SUNNY: Four steps under at the jetty, and the gate says normal. Normal for who? # radio
}
SUNNY: Gate Nine, I am asking on air, so nobody can say I did not ask. # radio
{ n07_carried:
    DIR: The small man has shut his eyes. His lips move with every word of this one. # act:sunny:mouth_along # cam:close:sunny # beat
    SUNNY: That one. That is the one they rested me for.
    SUNNY: It was a good question. Listen to how he asks it. No fear.
}
{ on_board(ZAINAB):
    ZAINAB: Finally. Somebody with a microphone. # losable
}
{ on_board(KUNLE):
    KUNLE: He should not say that on radio. They will remember it was him. # losable
}
DIR: Ahead, the fog. A wall across the water, in the same place as every night. # cam:bow # route:68 # sfx:engine_muffle
{ n07_carried:
    SUNNY: So that is it. From my window it looks like a wall. From here, also a wall.
}
SUNNY: The time is eleven fifty-eight, and Gate Nine, I am still wai— # radio # clock:2358
-> fog

// ---------------------------------------------------------------------
=== fog ===
SOUND: The radio stops. No hiss. Nothing at all. # phase:fog # save:fog # radio:cut # do:enter_fog # route:72 # music:none
{ n07_carried:
    SUNNY: So this is where I go. # beat
    DIR: He looks at his watch, takes the pencil from behind his ear, and writes in a small notebook. # act:sunny:write_notebook # cam:close:sunny
    TARI: What are you writing?
    SUNNY: The time. I write it every night. Tonight I am writing it from the other side.
- else:
    ZAINAB: Every night he stops there. In the middle of a word.
    TONYE: My uncle says the fog eats radio. He says it eats compass also.
    KUNLE: Your uncle says many things.
}
DIR: The ledger, open on Tari's knee. Three fares. The pencil. # do:open_ledger # cam:ledger
* {on_board(SUNNY)} [M. Sunny # mark:sunny]
    ~ n07_mark = SUNNY
    ~ n07_right = true
    DIR: A small mark beside his name. He watches the pencil with interest. # sfx:pencil # look:sunny:ledger
    SUNNY: You are writing me down. Good. Sunny with a Y. People forget.
* {on_board(KUNLE)} [Kunle # mark:kunle]
    ~ n07_mark = KUNLE
    DIR: A small mark beside his name. # sfx:pencil
    KUNLE: Is that for the suit? I told you, it is not a passenger.
* {on_board(ZAINAB)} [Corper Zainab # mark:zainab]
    ~ n07_mark = ZAINAB
    DIR: A small mark beside her name. # sfx:pencil
    ZAINAB: Are you marking me? Out of ten?
    TARI: Seven.
    ZAINAB: Fair.
* {on_board(TONYE)} [Tonye # mark:tonye]
    ~ n07_mark = TONYE
    DIR: A small mark beside his name. # sfx:pencil
    TONYE: What's that? If it is about the propeller, I deny it.
* [Leave the page as it is # mark:none]
    DIR: Tari closes the book on the pencil. Three fares, no mark. # sfx:book_close # beat
    { n07_carried:
        SUNNY: Dead air. In my work that is the worst thing. Here it looks like policy.
    }
-
DIR: Nobody speaks. The engine sounds far off, as if it belongs to another boat. # cam:wide_fog # beat:long
{ n07_carried:
    SUNNY: Fourteen years I blamed the mast. # beat
}
DIR: The fog ends like a curtain. The Far Shore lights are close. # do:leave_fog # route:88 # cam:bow
SUNNY: —and that is all the news there is. Sleep well, if you can. # radio:on # radio
{ n07_carried:
    SUNNY: He read the whole news in there. To nobody. Every night, to nobody.
- else:
    TONYE: You see? It ate the news.
}
-> shore

// ---------------------------------------------------------------------
=== shore ===
DIR: The Far Shore landing. Wet concrete steps, one lamp, the resort dark behind its fence. # phase:shore # save:shore # do:dock # route:100 # cam:landing
{ on_board(ZAINAB):
    ZAINAB: Thank you, Tari. Thirty more to mark. # act:zainab:leave
}
{ on_board(TONYE):
    TONYE: If my uncle asks, that blade was always like that. # act:tonye:leave
}
{ on_board(KUNLE):
    KUNLE: The suit man opens at six. I will sleep on his step. # act:kunle:leave
}
{ n07_carried:
    -> sunny_stays
}
-> shore_end

= sunny_stays
DIR: The small man has not stood up. # cam:close:sunny # beat
SUNNY: Is it allowed to go back? I only wanted to be on the lamp.
* [It's allowed. Same price.]
    TARI: It's allowed. It's the same price.
    SUNNY: Then one return. Charge it to Radio Kelewe. Let them rest that also.
* [Nowhere to be?]
    TARI: You have nowhere to be?
    SUNNY: At midnight I have always had exactly one place to be. # beat
    SUNNY: I am discovering the others. So far there is this boat.
* [(Say nothing.) # silence]
    DIR: Tari casts off without asking for a second fare. # act:tari:cast_off # beat
    SUNNY: Thank you. I will mention you on air. When there is air.
- -> shore_end

= shore_end
DIR: Patience turns for home. # do:cast_off # cam:shore_back # route:90
SUNNY: Twelve fifteen. The lamp is coming home. Somebody is still awake with me. # radio
-> dawn

// ---------------------------------------------------------------------
// The man from the jetty is here in every case: he rode back, or he never
// left the bench. Tonight his key still opens the station.
// ---------------------------------------------------------------------
=== dawn ===
DIR: The Old Jetty. One window still lit, high on the bank: the station. Then that goes dark too. # phase:dawn # save:dawn # route:0 # clock:0340 # cam:booth # radio:off
{ n07_carried:
    DIR: Sunny climbs out stiffly and stands looking up at the dark window. # act:sunny:step_off # look:sunny:station
- else:
    DIR: Sunny is on the bench where Tari left him, the booth radio silent beside him. # cam:close:sunny # look:sunny:station
}
SUNNY: He signed off clean. No last word. I always wanted a last word.
SUNNY: They took my pass at four o'clock. They forgot the generator-house key. # act:sunny:show_key
DIR: Dauda has three cups out. He has given the small man the good one. # act:dauda:pour_tea # cam:close:dauda
DAUDA: That voice was in my radio till two. The owner of the voice was not in the station.
DAUDA: I sell tickets, Tari. Tell me something simple.
~ bond_dauda()
* [He thinks it was a tape.]
    TARI: He thinks it was a tape.
    DAUDA: And you?
    TARI: I think he needs it to be a tape.
    DAUDA: Then it was a tape. I can also think.
* [I have nothing simple.]
    TARI: I have nothing simple.
    DAUDA: Your father would have invented something, so I could sleep. You just say it.
    DAUDA: I prefer it. Small.
* [(Say nothing.) # silence]
    DIR: Tari takes the tea and drinks it standing beside him. # beat:long
    DAUDA: Fine. Drink. Tea does not need explaining.
-
DIR: Sunny lays his small notebook on the booth sill beside the ledger. Two books of small numbers. # act:sunny:notebook_on_sill # cam:ledger
SUNNY: The painted post under my window. Each night the water takes one more mark.
SUNNY: I write down the time. Habit. Look at it when you are alone.
DIR: He tears the page out and tucks it under the ledger's cover. # act:sunny:leave_note # sfx:paper
SUNNY: You also write things down at night. We are a dying people.
* [Show him the old ledger.]
    ~ proof_ledger = true
    TARI: This one was my father's. Twenty-two years ago. Read the last page.
    DIR: He reads with the pencil, touching each line, the way he must read the news. # act:sunny:read_old_ledger # beat:long
    SUNNY: Eleven nights with a mark. Then a blank line.
    SUNNY: I was a boy that week. We heard the flood on my father's radio. Then no radio.
* [It's only fares.]
    TARI: Only fares. Who crossed, who paid.
    SUNNY: That is all news is. Who crossed, who paid. Keep your book.
* [(Say nothing.) # silence]
    DIR: Tari's hand stays flat on the ledger. # beat
    SUNNY: Private. I respect it. I had a drawer like that at the station.
-
SUNNY: So. This key works until somebody remembers it. What do I do with tonight? # do:open_ledger # cam:ledger # beat
* [Go on air now. Warn them # dawn:warn_now]
    ~ n07_dawn = N07_WARN_NOW
    ~ town_radio = RADIO_STRANGER
    ~ trust_sunny = true
    ~ proof_halima = true
    TARI: Go up there now. Put the mast on. Tell them about the gate.
    SUNNY: At four in the morning? With what? A feeling and a wet jetty?
    { item_report:
        DIR: Tari lifts the seat locker and takes out nine pages. # act:tari:take_report # sfx:locker
        TARI: With this. An inspector wrote it. They buried the other copy.
    - else:
        TARI: With the inspector's report. She is still in Kelewe, and it is still in her bag.
        DAUDA: I know which door. I will knock. # act:dauda:go
    }
    SUNNY: They will change that lock by breakfast. You know that. # beat
    SUNNY: Fine. If it is my last programme, let it have news in it.
    DIR: He goes up the bank fast, for a small man. A light comes on in the high window. # act:sunny:go_to_station # cam:station_window # beat:long
    SUNNY: Kelewe. Wake up. This is Midnight Sunny, at the wrong hour, with the right paper. # radio # radio:on
    SUNNY: Gate Nine is cracked. I am reading from an inspector's report. Page one. # radio
    DIR: Along the shore one window lights. Then another. Not many. # cam:town_dark # beat
    DAUDA: Half of them will think they dreamed it.
    TARI: Half is something.
    SOUND: The voice stops in the middle of page four. A hum. Then somebody else. # radio:static # sfx:radio_hum
    ANNOUNCER: This is Radio Kelewa. Normal programmes resume at six. Kindly disregard the foregoing. # radio
    DAUDA: Kelewa. # beat
* [Not yet. Wait for proof # dawn:wait]
    ~ n07_dawn = N07_WAIT
    TARI: Not yet. One question got you rested. The next one will get you buried.
    TARI: Go up and leave a letter on the manager's desk. You withdraw it. You were tired.
    SUNNY: Withdraw. # beat
    SUNNY: You want Midnight Sunny to say sorry to a gate.
    TARI: I want you in that chair when I bring you paper.
    DIR: He turns the key over in his hand for a while. # act:sunny:turn_key # beat:long
    SUNNY: I will write it in my good handwriting. They will frame it.
    SUNNY: And every night I will read "the river is normal", and you will hear my teeth.
    DIR: He goes up the bank slowly. In the high window, a small light, a short time. # act:sunny:go_to_station # cam:station_window # beat
    DAUDA: So the town sleeps well tonight. And tomorrow night. I hope you can count nights, Tari.
* [Bring the old transmitter down # dawn:transmitter]
    ~ n07_dawn = N07_TRANSMITTER
    ~ town_radio = RADIO_PIRATE
    ~ trust_sunny = true
    TARI: Is there anything in that station that still talks, and that nobody counts?
    SUNNY: The old transmitter. In the generator house, under a tarpaulin, since the new mast. # beat
    SUNNY: Tari. That is government property.
    TARI: So is the gate.
    DIR: They carry it down between them in the dark. It is heavy, and it smells of dust. # act:sunny:carry_transmitter # act:tari:carry_transmitter # sfx:heavy_set_down
    ~ item_transmitter = true
    LEDGER: One transmitter, old. Not a fare. Under the stern boards, in a fish sack. # item:transmitter # sfx:pencil
    DAUDA: I did not see this. I am telling you now, so that we agree.
    SUNNY: It will reach the market. Maybe the clinic. Not the hill. And it hisses.
    SUNNY: If they find it on this boat, it is your licence they take. I have none left.
    DIR: He clips two wires to the boat's battery. The booth radio coughs. # act:sunny:clip_wires # sfx:radio_hum
    SUNNY: Testing. One lamp. One lamp. # radio # radio:static
    DAUDA: Ah. He is inside my radio again. Thinner.
-
-> lastbeat

// ---------------------------------------------------------------------
=== lastbeat ===
DIR: First grey light. Tari alone on Patience, with the ledger and the page Sunny left. # phase:lastbeat # save:lastbeat # cam:helm_dawn # music:none
DIR: Small neat pencil. A column of dates. A column of times. # cam:ledger_close # sfx:paper
~ item_sunny_note = true
LEDGER: Sunny's note. The time the water takes a new mark, each night. # item:sunny_note # sfx:pencil
DIR: Tari reads down the column of times. # beat
DIR: 11:58. 11:58. 11:58. To the bottom of the page. # cam:note_times # beat:long
DIR: Tari turns back through the ledger. Night after night, the line where the fog is entered. # act:tari:turn_pages # beat
~ clue_sunny_times = true
LEDGER: The water rises at 11:58. Every night. The minute we go into the fog. # clue:sunny_times # sfx:pencil # beat:long
TITLE: The Man Who Owned the Far Shore # card:next
-> END
