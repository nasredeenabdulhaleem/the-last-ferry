// =====================================================================
// NIGHT 9: WHAT YOU TOLD ME NOT TO SAY
// A storm: the hardest steering in the game. From tomorrow: Dauda, hands
// bandaged, refusing to talk, because tomorrow's Tari made him promise.
// (He has been told, so he knows where he is, and by the rule he has
// stopped talking.) Tonight's Dauda is up the hill roping boats; his note
// is on the shuttered booth, and tomorrow's Dauda sits under it.
// Waiting: Dauda, Mr Wariso (tonight's, now really soaked, really in one
// shoe: last night's passenger, before he was one), Corper Zainab, Tonye.
// Reads:  town_radio, n07_dawn, proof() (trust_sunny route), n08_carried,
//         n08_mark, n08_dawn, wariso_state, item_watch, dauda_bond.
// Sets:   n09_*, trust_sunny (top of jetty: night 7 WAIT and proof >= 2),
//         trust_dauda (TRUST_SELF; or TELL with dauda_bond >= 3),
//         proof_ledger (showing Dauda the old ledger, at dawn, any route),
//         clue_bandages, clue_promise (both always set by dawn),
//         clue_wet_cap + item_cap (last beat, always).
//
// HOW TALK SURVIVES THE STORM (the ride will be ROUGH most of the night)
//   * The rough branch is the main branch. Smooth is the rare prize.
//   * Everything the story needs is said in a scripted gap between gusts,
//     in lines of a few words, never # losable, never smooth-only.
//   * # losable is only for shouting: wave calls, counting, complaints.
//   * Replies in the storm are orders of two or three words. Silence is
//     steering, and Dauda thanks Tari for it.
//   * The fog is flat calm: the storm stops at its edge. The ledger and the
//     mark get the only quiet minute of the crossing.
//   * The talk that matters (the promise, the old ledger, the cap) is at
//     dawn, after the weather, where the ride cannot touch it.
//   * Holding her smooth through the peak earns one thing nobody needs
//     later: Dauda on the night Captain Preye rang the bell for nobody.
// =====================================================================

INCLUDE state.ink
INCLUDE ledger.ink

~ begin_night(9)
-> recap

=== function on_board(who) ===
~ return has_seat(n09_seat1, n09_seat2, n09_seat3, who)

=== function seats_taken() ===
~ return seats_used(n09_seat1, n09_seat2, n09_seat3)

// ---------------------------------------------------------------------
// The radio tells night 8 back. Sets nothing.
// ---------------------------------------------------------------------
=== recap ===
{ town_radio == RADIO_STRANGER:
    ANNOUNCER: This is Radio Kelewe. The time is eleven thirty-five. # phase:recap # save:recap # cam:black # radio:on # radio
    SOUND: Thunder, very close. The announcer waits for it to finish. # sfx:thunder_close
    ANNOUNCER: Weather. Tonight will be dry and calm across the lagoon. # radio
    ANNOUNCER: Far Shore Resort opened last night. The lobby is closed today for polishing. # radio
    { n08_carried:
        ANNOUNCER: A report of a man crossing on the ferry in one shoe is false. He had two. # radio
    - else:
        ANNOUNCER: A report of a man left at the Old Jetty in one shoe is false. He had two. # radio
    }
    { n08_dawn == N08_RECORD:
        ANNOUNCER: The resort made no statement last night. To anybody. # radio
    }
    { n08_dawn == N08_WATCH:
        ANNOUNCER: Mr Wariso wishes it known that he owns one watch. # radio
    }
    { n08_dawn == N08_DREAM:
        ANNOUNCER: Mr Wariso wishes it known that he slept well. # radio
    }
    ANNOUNCER: Ferry passengers may expect a smooth crossing. # radio # beat
- else:
    { town_radio == RADIO_PIRATE:
        SOUND: Hiss, and rain on a tin roof. A voice very close to the microphone. # phase:recap # save:recap # cam:black # radio:on # radio:static # sfx:radio_tuning
        SUNNY: Can you hear me? This small machine does not like rain. # radio
        SUNNY: If I go quiet, it is the weather. Probably the weather. # radio
    - else:
        SUNNY: Eleven thirty-five. Midnight Sunny. That noise is not my stomach. # phase:recap # save:recap # cam:black # radio:on # radio # sfx:thunder_far
        SUNNY: Rain since evening. If your roof is talking, answer it. # radio
    }
    SUNNY: Last night, the big opening. Lanterns. Speech. Dry sand. # radio
    { n08_carried:
        SUNNY: They say a second big man crossed on Patience. One shoe. How many do we have? # radio
    - else:
        SUNNY: They say a big man sat on the jetty bench all night. One shoe. # radio
    }
    { n08_mark == WARISO:
        SUNNY: They say the pilot's pencil found him. # radio
    }
    { n08_dawn == N08_RECORD:
        SUNNY: They say the pilot sat with him till light. A small machine sat between them. # radio
    }
    { n08_dawn == N08_WATCH:
        SUNNY: They say Patience crossed twice. And one balcony lamp never went off. # radio
    }
    { n08_dawn == N08_DREAM:
        SUNNY: They say the pilot told him: go home, sleep. And he went. # radio
    }
    { town_radio == RADIO_PIRATE:
        SUNNY: The clean voice says tonight is calm. Look out of your window. # radio # beat
    - else:
        SUNNY: Tonight, on paper: the resort lobby is closed for cleaning. With buckets, I hear. # radio # beat
    }
    SUNNY: If you must cross, hold something. Tari, hold everything. # radio
}
TITLE: What You Told Me Not to Say # card:night
-> jetty

// ---------------------------------------------------------------------
=== jetty ===
// Owed at the start of night 9 (README route table, trust_sunny second route).
{ n07_dawn == N07_WAIT && proof() >= 2:
    ~ trust_sunny = true
}
DIR: The Old Jetty in a storm. Rain goes sideways through the lamp. Water at the sixth step. # phase:jetty # save:jetty # cam:jetty_wide # clock:2335 # route:0 # sfx:storm_full
DIR: The booth is shuttered. Four people shelter under its awning, shoulder to shoulder. # cam:booth_awning
DIR: A note behind the booth glass, in Dauda's capitals: GONE TO ROPE THE BOATS. PAY TARI. # look:tari:booth_note # show:booth_note
DIR: Dauda is sitting directly under it. # look:tari:dauda # beat
-> hub

= hub
+ [Dauda, under his own note # hotspot:dauda]
    -> look_dauda
+ [Mr Wariso, in one shoe # hotspot:wariso]
    -> look_wariso
+ [Corper Zainab, in a life jacket # hotspot:zainab]
    -> look_zainab
+ [Tonye, with a bucket # hotspot:tonye]
    -> look_tonye
+ {seats_taken() == 3} [Ring the bell # hotspot:bell]
    -> boarding

= look_dauda
{ not seen_dauda:
    -> seen_dauda
}
-> ask_dauda

= seen_dauda
DIR: Dauda on the bench, arms folded tight, hands under his armpits. He does not get up. # look:tari:dauda # cam:close:dauda
TARI: Your note says you have gone.
DIR: He looks up at it. He reads it like something a stranger wrote. # look:dauda:booth_note # beat
DAUDA: Then I have gone.
* [Then who is sitting here?]
    TARI: Then who is sitting here?
    DAUDA: A passenger. Sell me a seat.
* [Are the boats roped?]
    TARI: Are the boats roped?
    DAUDA: Ask him when he comes down. # beat
    DAUDA: Ask me. Ask me tomorrow.
* [(Say nothing.) # silence]
    DIR: Tari sits down beside him, out of the rain. # act:tari:sit_bench # beat:long
    DAUDA: Don't sit close. You will ask. I know you.
-
DIR: He takes his hands out to wipe his face. Both are bandaged to the wrist. # act:dauda:show_hands # cam:close:dauda.hands
~ clue_bandages = true
LEDGER: Dauda. Both hands bandaged to the wrist. He will not say how. # clue:bandages # sfx:pencil
TARI: Your hands.
DAUDA: Hands. # act:dauda:hide_hands
-> ask_dauda

= ask_dauda
+ {not on_board(DAUDA) && seats_taken() < 3} [Give him a seat # seat:dauda]
    ~ take_seat(n09_seat1, n09_seat2, n09_seat3, DAUDA)
+ {on_board(DAUDA)} [Ask him to wait # unseat:dauda]
    ~ leave_seat(n09_seat1, n09_seat2, n09_seat3, DAUDA)
+ [Look at somebody else # go:back]
- -> hub

= look_wariso
{ not seen_wariso:
    -> seen_wariso
}
-> ask_wariso

// Tonight's Wariso. Unless he was shown the watch last night he has never
// met Tari, and he says what last night's passenger said, word for word.
= seen_wariso
DIR: Mr Wariso under the awning's drip, soaked to the collar. One polished shoe. One wet sock. # look:tari:wariso.feet # cam:close:wariso # sfx:wet_sock_step
{ wariso_state == WARISO_SHAKEN:
    DIR: He wears two steel watches, one on each wrist. Only one of them is going. # look:tari:wariso.wrists
    WARISO: Pilot. I have not slept since you stood on my balcony.
    WARISO: I knew it was coming. I put sandbags. It still took my shoe.
- else:
    WARISO: You are the pilot. Good. I must be across before midnight.
    WARISO: My wallet is in a car that is now a boat. Take this. # act:wariso:unbuckle_watch
    DIR: A heavy steel watch on his palm, ticking. # cam:close:watch # beat
    { item_watch:
        DIR: The same watch lies stopped in Tari's ledger, two minutes to twelve. # look:tari:ledger
    }
    { wariso_state == WARISO_RECORDED:
        DIR: The same voice is on a tape in the ledger, saying other things. # look:tari:ledger
    }
}
* [Pay me on Friday.]
    TARI: Pay me on Friday.
    WARISO: Friday. Everybody says Friday to me now.
* [Was it a big one?]
    TARI: The water. Was it a big one?
    WARISO: The engineer says small. He was eating groundnut when he said it.
* [(Say nothing.) # silence]
    DIR: Tari looks at the wet sock a moment too long. # look:tari:wariso.feet # beat
    WARISO: Yes, yes. One shoe. Ask my lobby.
- -> ask_wariso

= ask_wariso
+ {not on_board(WARISO) && seats_taken() < 3} [Give him a seat # seat:wariso]
    ~ take_seat(n09_seat1, n09_seat2, n09_seat3, WARISO)
+ {on_board(WARISO)} [Ask him to wait # unseat:wariso]
    ~ leave_seat(n09_seat1, n09_seat2, n09_seat3, WARISO)
+ [Look at somebody else # go:back]
- -> hub

= look_zainab
{ not seen_zainab:
    -> seen_zainab
}
-> ask_zainab

= seen_zainab
DIR: Corper Zainab in a life jacket buckled to the chin, her books in a nylon bag. # look:tari:zainab # cam:close:zainab
ZAINAB: Tari. Is it safe?
TARI: It is a boat.
ZAINAB: That is not an answer. My mother bought me this jacket. I laughed at her.
DIR: Her lips go on moving after she stops talking. # act:zainab:count_lips # beat
ZAINAB: I am counting. If I count, I don't think.
-> ask_zainab

= ask_zainab
+ {not on_board(ZAINAB) && seats_taken() < 3} [Give her a seat # seat:zainab]
    ~ take_seat(n09_seat1, n09_seat2, n09_seat3, ZAINAB)
+ {on_board(ZAINAB)} [Ask her to wait # unseat:zainab]
    ~ leave_seat(n09_seat1, n09_seat2, n09_seat3, ZAINAB)
+ [Look at somebody else # go:back]
- -> hub

= look_tonye
{ not seen_tonye:
    -> seen_tonye
}
-> ask_tonye

= seen_tonye
DIR: Tonye, seventeen, soaked and grinning, a bailing bucket in one hand. A strip of cloth round the other palm. # look:tari:tonye # cam:close:tonye
TONYE: Captain! Carry me. I will bail. Free.
TARI: Don't call me that. What happened to your hand?
TONYE: Rope. Small thing. Mr Dauda and me roped nine boats at six.
TONYE: His own hands were fine then. I don't know which rope did that. # look:tonye:dauda
TONYE: Papa Ebi looked at the sky at four and went home. That man can read.
-> ask_tonye

= ask_tonye
+ {not on_board(TONYE) && seats_taken() < 3} [Give him a seat # seat:tonye]
    ~ take_seat(n09_seat1, n09_seat2, n09_seat3, TONYE)
+ {on_board(TONYE)} [Ask him to wait # unseat:tonye]
    ~ leave_seat(n09_seat1, n09_seat2, n09_seat3, TONYE)
+ [Look at somebody else # go:back]
- -> hub

// ---------------------------------------------------------------------
=== boarding ===
~ n09_carried = on_board(DAUDA)
DIR: Tari rings the bell. Twice. The wind takes the second one. # phase:boarding # save:boarding # sfx:bell_twice_wind # cam:seats
{ on_board(TONYE):
    DIR: Tonye jumps down and starts bailing before anybody asks. # act:tonye:board_bail
    LEDGER: Tonye. No fare. Hired, with bucket. # fare:tonye # sfx:pencil
- else:
    TONYE: I will stand here and catch your rope when you come back! # act:tonye:wave_bucket
}
{ on_board(ZAINAB):
    ZAINAB: If I fall in, save the books first. No. Save me first. # act:zainab:board
    LEDGER: Corper Zainab. Paid cash. Wearing her own life jacket. # fare:zainab # sfx:pencil
- else:
    ZAINAB: Good. God has answered my mother. I will sleep in the staff room. # act:zainab:go_up
}
{ on_board(WARISO):
    DIR: Wariso steps down in his one shoe and sits as if the seat were his. # act:wariso:board # sfx:wet_sock_step
    LEDGER: Mr Wariso. On credit till Friday. One shoe. It is raining this time. # fare:wariso # sfx:pencil
- else:
    WARISO: Then I will sit. I am learning to wait for people. # act:wariso:sit_bench
}
{ n09_carried:
    -> board_dauda
}
-> board_left

= board_dauda
DIR: Dauda steps down last. He does not take the bow rope. He has always taken the bow rope. # act:dauda:board_no_rope # music:dauda
DIR: With the side of his wrist he tips coins from his pocket onto the ledger. Exact. # act:dauda:tip_coins # sfx:coins
* [Since when do you pay?]
    TARI: Since when do you pay?
    DAUDA: Write it down. So the book knows I was here.
* [Who wrapped those?]
    TARI: Who wrapped those?
    DAUDA: Ese.
    TARI: When?
    DIR: He looks at the rain. # look:dauda:rain # beat
* [(Say nothing.) # silence]
    DIR: Tari casts off the bow rope alone. # act:tari:cast_bow_rope # beat
    DAUDA: Good. You can do it without me.
-
LEDGER: Dauda. Paid in full, exact. He has never paid before. # fare:dauda # sfx:pencil
-> board_done

= board_left
DIR: Dauda stays on the bench under the note. He lifts one wrapped hand. It is not quite a wave. # act:dauda:lift_hand
DAUDA: Go. I will be here when you come back. That one I can tell you.
-> board_done

= board_done
DIR: The engine starts on the third try. # sfx:engine_start_hard
-> crossing

// ---------------------------------------------------------------------
=== crossing ===
DIR: Patience leaves the jetty and the lagoon hits her side-on. Ahead, no lights at all. # phase:crossing # save:crossing # do:cast_off # route:5 # clock:2340 # cam:helm_storm # sfx:storm_full
{
- town_radio == RADIO_STRANGER:
    ANNOUNCER: —calm conditions. Radio Kelewe wishes all ferry passengers a pleasant— # radio # radio:static
- town_radio == RADIO_PIRATE:
    SUNNY: —your lamp jumping, Tari. Don't answer me. Drive. # radio # radio:static
- else:
    SUNNY: —one lamp has left the jetty. Tari, are you mad? Good. Drive. # radio # radio:static
    { n07_dawn == N07_WAIT && trust_sunny:
        SUNNY: Kelewe, paper has reached me. Tomorrow I read it to you. All of it. # radio
    }
}
SOUND: A wave comes over the bow and runs the length of the boat. # sfx:wave_over_bow
{ on_board(TONYE):
    TONYE: Big one coming! Left side! Left! # act:tonye:bail # losable
}
{ on_board(ZAINAB):
    ZAINAB: Forty-one. Forty-two. Forty— # act:zainab:eyes_shut # losable
}
{ on_board(WARISO):
    WARISO: I will pay for this. I mean it both ways. # act:wariso:grip_seat # losable
}
* [Hold on!]
    TARI: Hold on!
    { n09_carried:
        DIR: Dauda hooks both elbows through the seat rail. He cannot grip it. # act:dauda:hook_elbows
        DAUDA: I am holding.
    - else:
        TONYE: Holding, Captain!
        TARI: Don't call me that.
    }
* [Heads down!]
    TARI: Heads down!
    DIR: Spray goes over them in one sheet. # sfx:spray_sheet
    { n09_carried:
        DIR: Dauda does not duck. He is watching Tari's hands on the wheel. # look:dauda:tari.hands
    - else:
        ZAINAB: My head has been down since the jetty.
    }
* [(Say nothing.) # silence]
    DIR: Tari says nothing and takes the next wave on the shoulder of the bow. # act:tari:fight_wheel # beat
    { n09_carried:
        DAUDA: Good. Don't talk. Drive.
    - else:
        TONYE: See that? See how the Captain took it?
    }
-
{ n09_carried:
    -> dauda_one
}
-> others_one

// A gap between gusts. Nothing here is losable.
= dauda_one
DIR: A gap between gusts. Dauda holds his wrapped hands up out of the spray. # route:22 # cam:close:dauda
* [What happened to your hands?]
    TARI: What happened to your hands?
    DAUDA: Rope.
    TARI: Which rope?
    DAUDA: Ask me another thing.
* [You've not insulted me tonight.]
    TARI: You have not insulted me once tonight.
    DAUDA: I am saving it.
    DIR: He nearly smiles. It does not arrive. # act:dauda:almost_smile # beat
* [(Say nothing.) # silence]
    DIR: Tari steers. Dauda watches the wheel, not the water. # beat:long
    DAUDA: Loosen your hands. You hold it like him. Like it will run.
-
DAUDA: I promised somebody I would keep my mouth shut tonight.
TARI: Who?
DAUDA: You. # look:dauda:tari # beat:long
~ clue_promise = true
LEDGER: Dauda says I made him promise. I have asked him for nothing. # clue:promise # sfx:pencil
TARI: I never—
DAUDA: Not yet. # look:dauda:water
-> peak

= others_one
TONYE: Captain, Mr Dauda's hands. At six they were fine. I was beside him. # route:22
ZAINAB: He did not answer my greeting. Dauda! Who greets even goats.
WARISO: A man sitting under his own notice. I thought only I did that.
* [He said he'd be there.]
    TARI: He said he will be there when we get back.
    TONYE: He said it like somebody reading it.
* [Bail, Tonye.]
    TARI: Bail, Tonye.
    TONYE: I can bail and talk! My uncle says it is my only gift.
* [(Say nothing.) # silence]
    DIR: Tari looks back once. The jetty lamp is already gone in the rain. # look:tari:astern # beat
    ZAINAB: You are worried. You don't say it. But the boat is going faster.
- -> peak

// The hardest steering in the game. The rough branch is the expected one.
= peak
DIR: The middle of the lagoon. The wind turns and comes from everywhere at once. # route:40 # clock:2348 # sfx:storm_peak # cam:bow_storm
SOUND: The engine coughs, catches, coughs again. # sfx:engine_cough
{ rough():
    DIR: Patience drops off a wave and lands hard. Everything loose slides. # sfx:hull_slam # act:tari:fight_wheel
    { on_board(ZAINAB):
        ZAINAB: Ninety— God. Ninety. # losable
    }
- else:
    DIR: Tari finds the line between two waves and holds Patience on it. The boat stops fighting. # act:tari:hold_line
    { on_board(TONYE):
        TONYE: How? How are you doing that? Teach me that.
    }
}
* [Shout the waves to me!]
    TARI: Somebody shout the waves to me!
    { on_board(TONYE):
        TONYE: Left! Left! Now nothing. Now left again!
    - else:
        ZAINAB: From that side! I think that is left!
    }
* [Nobody move.]
    TARI: Nobody move.
    { on_board(WARISO):
        WARISO: I could not move if you paid me. Nobody is paying me.
    - else:
        ZAINAB: I have not moved since the jetty.
    }
* [(Say nothing.) # silence]
    DIR: Tari steers. Nothing else. A long minute of it. # act:tari:fight_wheel # beat:long
    { n09_carried:
        DIR: A wrapped hand rests on Tari's shoulder, light as a glove. Then it is gone. # act:dauda:hand_on_shoulder
    - else:
        TONYE: We are through the worst. Captain? We are through?
    }
-
{ n09_carried && smooth():
    -> dauda_opens
}
{ n09_carried:
    -> dauda_quiet
}
{ smooth():
    -> others_open
}
-> others_quiet

// The prize for holding her smooth through the peak. Nothing later needs it.
= dauda_opens
DAUDA: You held her. In this. # look:dauda:tari # route:52 # music:dauda
DAUDA: The night of the big flood, he rang the bell twice. The jetty was empty.
DAUDA: Only me, at the window. He rang for nobody. And he went.
* [You never told me that.]
    TARI: You never told me that.
    DAUDA: You never drove like that before.
* [Why ring it for nobody?]
    TARI: Why ring it for nobody?
    DAUDA: He said the bell is for whoever is coming. That is all he said.
* [(Say nothing.) # silence]
    DIR: Tari keeps the bow on nothing, on the dark. # beat:long
    DAUDA: That one is not inside the promise. That one is mine.
- -> radio_two

= dauda_quiet
DIR: Dauda slides off the seat and sits on the deck boards, his back against the engine box. # act:dauda:sit_deck # route:52
DAUDA: Lower is better. He taught me that. # beat
-> radio_two

= others_open
TONYE: My uncle says only two people ever held this crossing in a storm. # route:52
WARISO: Who was the first?
DIR: Tonye looks at Tari, and then very hard at his bucket. # look:tonye:tari # beat
ZAINAB: Tonye. Bail.
-> radio_two

= others_quiet
DIR: Nobody talks. Zainab counts. Tonye bails. Wariso has both arms round the seat post. # route:52 # beat
WARISO: If I drown on a ferry, three banks will laugh.
-> radio_two

= radio_two
{
- town_radio == RADIO_STRANGER:
    ANNOUNCER: —ter report. Normal. Far Shore Resort regrets its lobby is closed for polishing. # radio # route:60 # clock:2354
- town_radio == RADIO_PIRATE:
    SUNNY: —sixth step. I said sixth. And the resort has no lights at all. # radio # route:60 # clock:2354
- else:
    SUNNY: —ter report. Sixth step at the Old Jetty. Resort lobby, closed. That is on paper now. # radio # route:60 # clock:2354
}
DIR: Ahead, the fog. The rain stops at its edge as if at a wall. The waves do not go in. # cam:bow # route:68
{ n09_carried:
    DIR: Dauda gets back onto his seat and sits up straight, facing it. # act:dauda:sit_straight # beat
- else:
    ZAINAB: Why is that one not moving? Everything else is moving.
}
{
- town_radio == RADIO_STRANGER:
    ANNOUNCER: The time is eleven fifty-eight, and conditions on the lagoon remain ca— # radio # clock:2358
- town_radio == RADIO_PIRATE:
    SUNNY: Eleven fifty-eight. Hold something, Kelewe. Hold some— # radio # clock:2358
- else:
    SUNNY: Eleven fifty-eight. Hold something, Kelewe, because here it co— # radio # clock:2358
}
-> fog

// ---------------------------------------------------------------------
// Flat calm. The only quiet minute of the crossing.
// ---------------------------------------------------------------------
=== fog ===
SOUND: The radio stops. The storm stops with it. No wind. No rain. # phase:fog # save:fog # radio:cut # do:enter_fog # route:72 # music:none # sfx:storm_cut
DIR: Flat water. The lamp burns straight up. The canopy drips for a moment, then that stops too. # cam:wide_fog # beat
{ on_board(ZAINAB):
    ZAINAB: Is it over?
    TARI: No. It is waiting outside.
- else:
    TONYE: Captain. Where did the weather go?
    TARI: Nowhere. Keep bailing.
}
{ n09_carried:
    DAUDA: The book. # look:dauda:ledger
}
DIR: The ledger, damp at the corners. Three fares. The pencil. # do:open_ledger # cam:ledger
* {on_board(DAUDA)} [Dauda # mark:dauda]
    ~ n09_mark = DAUDA
    ~ n09_right = true
    DIR: A small mark beside his name. Dauda watches the pencil all the way. # sfx:pencil # look:dauda:ledger
    DAUDA: Press hard. Let it go through the page.
    DIR: He nods once, like a man whose receipt has been stamped. # act:dauda:nod # beat
* {on_board(WARISO)} [Mr Wariso # mark:wariso]
    ~ n09_mark = WARISO
    DIR: A small mark beside his name. # sfx:pencil
    WARISO: What is that? Interest?
    TARI: A count.
    WARISO: Everybody is counting me this week.
* {on_board(ZAINAB)} [Corper Zainab # mark:zainab]
    ~ n09_mark = ZAINAB
    DIR: A small mark beside her name. # sfx:pencil
    ZAINAB: Don't write that I was afraid.
    TARI: I wrote that you counted.
    ZAINAB: Then write the number. Four hundred and six.
* {on_board(TONYE)} [Tonye # mark:tonye]
    ~ n09_mark = TONYE
    DIR: A small mark beside his name. # sfx:pencil
    TONYE: Is that my wages?
    TARI: It is a mark.
    TONYE: Then mark two. I bailed for two.
* [Leave the page as it is # mark:none]
    DIR: Tari closes the book on the pencil. # sfx:book_close
    { n09_carried:
        DAUDA: Fine. The book can wait.
    - else:
        WARISO: You write nothing? My accountant also stopped writing.
    }
-
DIR: Nobody speaks. The engine sounds far off, as if it belongs to another boat. # beat:long
{ n09_carried:
    DIR: Dauda turns his hands over under the lamp. The bandage is a day old, grey at the edges. # act:dauda:turn_hands # cam:close:dauda.hands
    DAUDA: I forgot how quiet it is in here. # beat
- else:
    DIR: Tonye stops bailing and listens. There is nothing to hear. # act:tonye:listen # beat
}
DIR: The fog ends like a curtain. The storm is waiting where they left it. # do:leave_fog # route:88 # cam:bow_storm # sfx:storm_full
{
- town_radio == RADIO_STRANGER:
    ANNOUNCER: —lm. Good night. # radio:on # radio
- town_radio == RADIO_PIRATE:
    SUNNY: —thing. Still here. Still here. # radio:on # radio
- else:
    SUNNY: —mes. There. Did your feet feel it? # radio:on # radio
}
-> shore

// ---------------------------------------------------------------------
=== shore ===
DIR: The Far Shore landing. The new lamp is out. The resort stands black, one candle moving behind the lobby glass. # phase:shore # save:shore # do:dock # route:100 # cam:landing_storm
DIR: Last night's banner hangs by one corner and slaps the wall. # sfx:banner_slap
{ on_board(ZAINAB):
    ZAINAB: Never again, Tari. Never. # act:zainab:step_off
    TARI: Tomorrow, then.
    ZAINAB: Tomorrow.
}
{ on_board(TONYE):
    TONYE: Captain. If you ever need a second boat. I am only saying. # act:tonye:step_off
}
{ on_board(WARISO):
    DIR: Wariso wades to his own steps, holding his shoe above the water. # act:wariso:wade
    WARISO: Friday, pilot. I mean it this time.
}
{ n09_carried:
    -> shore_dauda
}
-> shore_alone

= shore_dauda
DIR: Dauda has not moved from his seat. # cam:close:dauda # beat
TARI: You are not getting off.
DAUDA: There is nothing for me this side. Take me home.
* [The resort still owes you.]
    TARI: The resort still owes the booth.
    DAUDA: Let them owe. # beat
* [Then hold the rope.]
    TARI: Then be useful. Hold the rope.
    DIR: He lifts the wrapped hands, shows them, lowers them. # act:dauda:show_hands # beat
    DAUDA: Don't be sorry. Be quick.
* [(Say nothing.) # silence]
    DIR: Tari casts off without a word. # beat:long
    DAUDA: Thank you. For not asking. I know it is harder than the storm.
-
DIR: Patience turns back into the weather with one passenger. # do:cast_off # cam:shore_back # route:90
-> dawn

= shore_alone
DIR: Everybody is off. Tari bails the last of the water alone. Dauda always bails. # act:tari:bail # beat
SOUND: Thunder, further off now, going inland. # sfx:thunder_far
DIR: Patience turns for the Old Jetty. # do:cast_off # cam:shore_back # route:90
-> dawn

// ---------------------------------------------------------------------
// One action from two. The old ledger (proof_ledger) is offered first, on
// every route, as talk: it is not the before-dawn action.
// ---------------------------------------------------------------------
=== dawn ===
DIR: The Old Jetty. The storm has blown itself out. Everything drips. Water at the sixth step. # phase:dawn # save:dawn # route:0 # clock:0410 # cam:bench
{ n09_carried:
    DIR: Dauda sits on the bench under his own note. Tari sits at the other end. # act:dauda:sit_bench
- else:
    DIR: Dauda is on the bench under his own note, exactly where he said he would be. # look:tari:dauda
    DAUDA: You came back. That one I knew.
}
{ not clue_bandages:
    DIR: His hands lie open on his knees, bandaged to the wrist. # look:tari:dauda.hands # cam:close:dauda.hands
    ~ clue_bandages = true
    LEDGER: Dauda. Both hands bandaged to the wrist. He will not say how. # clue:bandages # sfx:pencil
}
DIR: Up the hill, one window is lit at the clinic. # look:tari:clinic_window # cam:clinic_window
TARI: Somebody is with Ese at this hour.
DAUDA: Leave him. It only hurts while she is cleaning it. # look:dauda:hands # beat
{ not clue_promise:
    DAUDA: Don't ask me things tonight. I promised somebody.
    TARI: Who?
    DAUDA: You. # look:dauda:tari # beat:long
    ~ clue_promise = true
    LEDGER: Dauda says I made him promise. I have asked him for nothing. # clue:promise # sfx:pencil
    TARI: I never—
    DAUDA: Not yet.
}
DIR: Under Tari's arm, wrapped in oilcloth against the rain: Captain Preye's old ledger. # cam:close:old_ledger
* [Show him the old ledger.]
    ~ proof_ledger = true
    DIR: Tari opens it on the bench between them. Eleven strange fares. One blank line. # act:tari:open_old_ledger # cam:ledger_close
    DIR: Dauda bends close. He cannot turn the pages. Tari turns them for him. # act:tari:turn_page # beat
    DAUDA: I was at the window all those nights. None of these bought a ticket.
    DAUDA: The twelfth night I sold nothing. He asked me twice. Nobody, Dauda? Nobody?
    LEDGER: Dauda has read the old book. He was at the window all twelve nights. # sfx:pencil
* [Do they hurt?]
    TARI: Do they hurt?
    DAUDA: Only when I count money. So God is merciful.
* [(Say nothing.) # silence]
    DIR: They sit. The gutter empties itself onto the boards. # sfx:gutter_drip # beat:long
    DAUDA: You did this as a child. Sat quiet until I told you things.
    DAUDA: It worked every time. Not tonight.
-
DAUDA: Now you will ask me. You told me you would.
DAUDA: You also told me what to do when you ask.
TARI: What?
DAUDA: Refuse.
* [Make him tell # dawn:tell]
    -> dawn_tell
* [Let him keep the promise # dawn:trust]
    -> dawn_trust

= dawn_tell
~ n09_dawn = N09_TELL
TARI: Whoever you promised, it was me. So I am letting you off.
DAUDA: You cannot. You are not that one yet.
TARI: Dauda.
DIR: He looks at his hands for a long time. # look:dauda:hands # beat:long
DAUDA: Everybody leaves. You don't. # beat:long
TARI: Leaves where?
DAUDA: That is all of it. That is everything I was carrying.
{ dauda_bond >= 3:
    ~ trust_dauda = true
    DAUDA: I am not angry. I have known you since you could not reach the bell.
    DIR: He knocks his shoulder against Tari's, once. # act:dauda:shoulder_bump
- else:
    DAUDA: All my life I kept my word to your family. Until one night with you.
    DIR: He moves to the far end of the bench. # act:dauda:move_away # beat
}
-> lastbeat

= dawn_trust
~ n09_dawn = N09_TRUST_SELF
~ trust_dauda = true
TARI: Then refuse. If I told you to keep it, I had a reason.
DIR: Dauda lets out a breath he seems to have held since the jetty. # act:dauda:breathe_out # beat
DAUDA: You said you would be stubborn in the right direction. For once.
TARI: Is it heavy?
DAUDA: It is. Leave it with me. I have the shoulders.
DAUDA: Now insult me. I have missed it.
TARI: You look terrible.
DAUDA: There. Better.
-> lastbeat

// ---------------------------------------------------------------------
=== lastbeat ===
DIR: First light. The lagoon lies flat, full of branches. The note on the booth has dried and curled. # phase:lastbeat # save:lastbeat # cam:jetty_dawn # music:none
DIR: Dauda stands. With his wrists, he works a nylon bag out from inside his shirt. # act:dauda:draw_bag # sfx:nylon_rustle
{ n09_dawn == N09_TELL && dauda_bond < 3:
    DAUDA: This one I was told to give. So I am giving.
- else:
    DAUDA: This one is not inside the promise.
}
DIR: The bag is dry. Tari unties it. Inside, a pilot's cap, the badge worn smooth. # act:tari:untie_bag # cam:close:cap
DIR: Inside the band, in marking ink: PREYE. # cam:cap_band
TARI: This went with him.
DAUDA: Yes. # beat
DIR: Water runs out of the cap, over Tari's fingers, onto the boards. # sfx:water_drip # beat
~ item_cap = true
~ clue_wet_cap = true
LEDGER: Capt. Preye's cap. Twenty-two years gone. The bag was dry. The cap is still wet. # item:cap # clue:wet_cap # sfx:pencil # beat:long
TITLE: Full Boat # card:next
-> END
