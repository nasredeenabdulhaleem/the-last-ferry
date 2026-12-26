// =====================================================================
// NIGHT 12: NOBODY FROM TOMORROW
// The jetty at 11:40 is empty. The player may stand there for as long as
// they like. Then Nengi comes running: the gate is going.
//
// This night does NOT have the usual shape. It still passes through the
// eight knots in order, each with its phase and save. What each one is
// tonight (see story/notes/n12.md for the full list of deviations):
//   recap     the radio tells night 11 back, by town_radio
//   jetty     nobody. A hub that never times out. The bell. The note.
//             Leaving alone is offered here, and only here.
//   boarding  Nengi, Dauda, and whoever the bell brings
//   crossing  the last crossings: first load, the low street, Gate Nine,
//             the Old Jetty, the promise. Ends on the 11:58 radio cut.
//   fog       Tari alone, going back for Dauda
//   shore     the Far Shore, without Tari: what the gate does
//   dawn      morning. No action to choose: there is no tomorrow to change.
//   lastbeat  one image, then the ending's name as the card
// The road not taken (left_alone) runs through the same eight knots by
// each knot's "alone" stitch.
//
// Reads: nearly everything in state.ink (this is where it is all paid).
// Sets:  n12_stood, made_promise, left_alone, ending, item_banknote (true
//        again: the note never leaves). looked_again_note is set by
//        ledger.ink (examine_banknote on night 12).
// Scores: none. Nothing tonight can add or take away a point.
// No stitch is gated on state: every state branch is an inline block, so
// the checker's default walk reaches every knot, stitch and choice.
// =====================================================================

INCLUDE state.ink
INCLUDE ledger.ink

~ begin_night(12)
-> recap

// One of night 11's three questions was this one.
=== function asked(q) ===
~ return n11_q1 == q || n11_q2 == q || n11_q3 == q

// Boma is at the wheel of Gate Nine tonight.
=== function boma_at_gate() ===
~ return boma_job != BOMA_SACKED || boma_goes_anyway

// Halima is in Kelewe tonight.
=== function halima_near() ===
~ return halima_state == HALIMA_IN_TOWN || halima_state == HALIMA_RETURNED

// Mama Risi answered the bell from her shop by the water.
=== function risi_came() ===
~ return risi_by_water && trust_risi

// ---------------------------------------------------------------------
// The radio tells night 11 back. Sets nothing.
// ---------------------------------------------------------------------
=== recap ===
DIR: Black. A radio set warming up. # phase:recap # save:recap # cam:black # radio:on
{ town_radio == RADIO_STRANGER:
    ANNOUNCER: This is Radio Kelewe. The time is eleven thirty-five. # radio
    ANNOUNCER: Last night the ferry Patients crossed as normal, with four passengers. # radio
    { n11_carried:
        ANNOUNCER: A relative of the operator rode in the third seat. A cousin, we understand. # radio
    - else:
        ANNOUNCER: A relative of the operator was left ashore. A cousin, we understand. # radio
    }
    {
    - n11_dawn == N11_MEND:
        ANNOUNCER: The operator, one Terry, later disturbed a ticket seller at home. Over money, we understand. # radio
    - n11_dawn == N11_PREPARE:
        ANNOUNCER: The operator, one Terry, was seen storing fuel. Residents should not store fuel. # radio
    - else:
        ANNOUNCER: The operator, one Terry, then slept. This station commends rest. # radio
    }
    ANNOUNCER: Gate Nine reports that the river is normal. # radio
    ANNOUNCER: The last ferry leaves at eleven forty. It is expected to be empty. # radio # beat
- else:
    { town_radio == RADIO_PIRATE:
        SUNNY: This is Midnight Sunny, on no station at all. If you can hear me, you are close. # radio # radio:static
    - else:
        SUNNY: Kelewe. It is Midnight Sunny. I will not play a record tonight. # radio # music:sunny
    }
    { n11_carried:
        SUNNY: Last night Patience carried somebody in the third seat with the pilot's own face. # radio
    - else:
        SUNNY: Last night somebody with the pilot's own face was left standing on the jetty. # radio
    }
    SUNNY: So people say. I only repeat. # radio
    { asked(Q_FATHER):
        SUNNY: Questions were asked on that boat. One was for a father. # radio
    }
    { asked(Q_GATE):
        SUNNY: One question was about who stands at the gate. # radio
    }
    { asked(Q_WARISO):
        SUNNY: One was about a rich man's mouth. # radio
    }
    { asked(Q_DAUDA):
        SUNNY: One was about Dauda. Dauda, they are asking of you. # radio
    }
    { asked(Q_NENGI):
        SUNNY: One was about a child. # radio
    }
    { asked(Q_END):
        SUNNY: One was how it ends. I hear that one got no answer. # radio
    }
    { n11_right:
        SUNNY: And one small pencil mark, in the right place. # radio
    }
    {
    - n11_dawn == N11_MEND:
        SUNNY: Before light, the pilot walked up to Dauda's door. I hear the door opened. # radio
    - n11_dawn == N11_PREPARE:
        SUNNY: Before light, somebody was carrying fuel cans down the jetty. Plenty. # radio
    - n11_dawn == N11_REST:
        SUNNY: Before light, the boat was dark. Even pilots sleep. Good. # radio
    }
    SUNNY: Eleven thirty-five. If you are crossing tonight, Patience is the last boat. # radio
    { trust_sunny:
        SUNNY: Tari does not wait. Ask anybody. Tonight, I think, Tari will wait. # radio
    - else:
        SUNNY: Tari does not wait. Ask anybody. # radio
    }
    SUNNY: No dedications tonight. Nobody has written. # radio # beat
}
TITLE: Nobody from Tomorrow # card:night
-> jetty

// ---------------------------------------------------------------------
// The empty jetty. Every choice here waits: nothing times out.
// "Wait" can be chosen for ever. The bell, or the note, brings Nengi.
// ---------------------------------------------------------------------
=== jetty ===
~ item_banknote = true
DIR: The Old Jetty. One lamp. Patience at the end, engine ticking over. # phase:jetty # save:jetty # cam:jetty_wide # clock:2340 # route:0
{ town_boats:
    DIR: Nine small boats tied along the piles, their lamps dark. Nobody in them. # show:boats_moored
}
DIR: Nobody is waiting. Tari coils a rope and looks at the bench anyway. # cam:over_tari # beat:long
-> hub

= hub
{ looked_again_note:
    -> understands
}
+ {not look_bench} [The bench # hotspot:bench]
    -> look_bench
+ {not look_booth} [The ticket booth # hotspot:booth]
    -> look_booth
+ {not look_steps} [The steps # hotspot:steps]
    -> look_steps
+ {not look_seats} [The three seats # hotspot:seats]
    -> look_seats
+ {not look_town} [The lights up the bank # hotspot:town]
    -> look_town
+ {not look_radio} [The radio # hotspot:radio]
    -> look_radio
+ {not look_book} [The ledger # hotspot:ledger]
    -> look_book
+ {not rang} [Ring the bell # hotspot:bell]
    -> rang
+ [Wait # go:wait]
    -> wait

= look_bench
DIR: The bench. The boards are worn pale where Mama Risi sits. # look:tari:bench # cam:close:bench
{ trust_risi:
    DIR: A newspaper parcel, left in her place. Still warm. # show:fish_parcel
    { n01_fish:
        TARI: The burnt one. Of course.
    - else:
        TARI: So my mouth behaved.
    }
- else:
    DIR: No basket. No smell of fish. Tari sits a moment in Mama Risi's place. # act:tari:sit_bench # beat
}
-> hub

= look_booth
DIR: The booth. Shutter down, padlock on. Chalked across it in Dauda's capitals: BACK SOON. # look:tari:booth # cam:close:booth # show:chalk_back_soon
{ trust_dauda:
    DIR: And under it, smaller: TARI. DON'T GO WITHOUT ME. # show:chalk_dont_go
}
{ dauda_bond >= 3:
    DIR: On the sill, a flask and two cups. One of them has been used. # show:flask_two_cups
}
TARI: No tickets all night. He should have been a pastor.
-> hub

= look_steps
DIR: The jetty steps. Seven are under water. The eighth is wet. # look:tari:steps # cam:steps
SOUND: Water, slapping the eighth step. # sfx:water_step
TARI: Seven.
-> hub

= look_seats
DIR: Three seats. Nobody in them. # look:tari:seats # cam:seats
{ n11_carried:
    DIR: The third is still dark with water, in the shape of somebody sitting. # show:seat_three_wet
}
{ item_cap:
    DIR: Captain Preye's cap hangs on its hook by the wheel. Still not dry. # show:cap_on_hook
}
DIR: Tari wipes the third seat with a sleeve, as for a passenger. # act:tari:wipe_seat # beat
-> hub

= look_town
DIR: Kelewe, up the bank. Tari counts what is lit. # look:tari:town # cam:town_lights
{ town_shop == SHOP_LIT:
    DIR: Mama Risi's shop lamp. # cam:close:shop
- else:
    DIR: The gap where Mama Risi's shop lamp was. # cam:close:shop
}
{ town_wedding == WED_MARRIED:
    DIR: The wedding hall. The bunting is still up. One bulb left on.
}
{ town_clinic:
    DIR: The clinic window, lit late.
}
{ town_school:
    DIR: High on the hill, the school, every classroom lit.
}
DIR: The red light on the radio mast. # beat
TARI: Still there.
-> hub

= look_radio
DIR: Tari turns the radio up. # act:tari:radio_knob # look:tari:radio
{
- town_radio == RADIO_STRANGER:
    ANNOUNCER: The price of diesel is unchanged. The river is normal. The time is eleven forty. # radio
- town_radio == RADIO_PIRATE:
    SUNNY: If you can hear me, you are close. Stay close. That is the whole programme. # radio # radio:static
- else:
    SUNNY: I have no record for tonight. I will just sit here with you, Kelewe. # radio
}
DIR: Tari turns it down again, but not off. # act:tari:radio_knob
-> hub

= look_book
DIR: The ledger, open on the wheelhouse shelf at tonight's page. # look:tari:ledger # cam:ledger # do:open_ledger
LEDGER: Night twelve. 11:40. No fares. # sfx:pencil
{ item_old_ledger:
    DIR: Beside it his old book, open at eleven strange fares. The twelfth line is blank. # show:old_ledger_open
}
DIR: Tari thumbs back through eleven nights of small marks. # act:tari:thumb_pages # beat
DIR: Something stiff in the pocket inside the back cover. # show:note_in_pocket # sfx:paper_crisp
+ [Close the book # go:back]
    DIR: Tari closes the ledger, and leaves a hand on it. # do:close_ledger # sfx:book_close
- -> hub

= rang
{ looked_again_note:
    -> understands
}
DIR: Tari rings the bell. Twice, the way it has always been rung. # sfx:bell_twice # cam:jetty_wide
DIR: The sound goes up the bank and comes back. # beat:long
SOUND: Somewhere up the bank, a dog. Then not even that. # sfx:dog_far # beat
-> nobody

// After the bell. Still no timer: the three choices wait for ever.
= nobody
+ [Wait # go:wait]
    -> wait
+ [Look round the jetty again # go:back]
    -> hub
+ [Cast off alone # go:leave]
    -> leave

= wait
{ looked_again_note:
    -> understands
}
{ rang:
    -> nengi
}
{ stopping:
    - SOUND: Water under the planks. The engine, ticking over. # sfx:water_planks # beat:long
    - DIR: A moth goes round the jetty lamp. It is in no hurry either. # cam:lamp # beat:long
    - SOUND: Tari whistles. Five notes of an old tune. The sixth will not come. # sfx:preye_tune_five # beat:long
    - DIR: The wheelhouse clock says eleven forty. It said so some time ago. # cam:clock # beat:long
    - DIR: The jetty lamp dips, steadies, dips. Then it is out. # sfx:lamp_out # hide:jetty_lamp # beat:long
    - TARI: Until the lamp went out. # beat:long
    - DIR: Only the boat's lamp now. Tari stands in it. # cam:jetty_wide # beat:long
    - DIR: The water. The dark. The bench. # beat:long
}
-> hub

= leave
{ looked_again_note:
    -> understands
}
DIR: Tari unties the bow line and stands holding it. # act:tari:untie # cam:over_tari # beat
+ [Let go of the rope # go:leave]
    { looked_again_note:
        -> understands
    }
    ~ left_alone = true
    -> boarding
+ [Tie it again # go:back]
    DIR: Tari makes the line fast. The same knot as every night. # act:tari:tie # beat
    -> nobody

// The player looked again at the first night's banknote (ledger.ink).
= understands
DIR: Tari holds the note up to the boat's lamp. The year in the corner. # act:tari:note_to_lamp # cam:note_year # beat
{ n01_dawn == N01_HAND_IN:
    TARI: I called this a fake.
- else:
    TARI: She never came back for her change.
}
DIR: Tari looks down the empty jetty. Then at the third seat. # look:tari:seats # beat:long
TARI: "You said you'd wait for me." # beat
TARI: Said it when?
-> nengi

= nengi
~ n12_stood = true
SOUND: Boots on the planks. Running. A squeak at every step. # sfx:boots_squeak_run # cam:jetty_wide
DIR: A child comes out of the dark. Stiff rubber boots, a size too big. # act:nengi:run # music:nengi
NENGI: Tari! Tari!
DIR: She runs straight into Tari's legs and holds on. # act:nengi:hold_tari # cam:close:nengi
NENGI: The gate. It's singing. Mama says it's going. # beat
{ boma_at_gate():
    NENGI: She's on the wheel. She said run to the boat and don't look back.
- else:
    NENGI: She heard it from the house. She's knocking every door on our road.
}
{
- n04_dawn == N04_KEEP_NENGI:
    NENGI: She said the boat is the safe place. Like that other night.
- n04_dawn == N04_CARRY:
    NENGI: She said you know the way. You carried the dinner once.
- n04_dawn == N04_WARN_BOMA:
    NENGI: She said you warned her one time. Now she is warning you.
}
{ town_nengi == NENGI_RECOVERED:
    DIR: She coughs from the run, deep, the cough she brought home from the clinic. # act:nengi:cough
    NENGI: I'm fine. Nurse Ese says I'm strong now.
}
* [How long do we have?]
    TARI: How long do we have?
    NENGI: She didn't say a number. She says numbers when it's fine.
    { item_sunny_note:
        TARI: Eleven fifty-eight. It is always eleven fifty-eight.
    }
* [You ran all that way?]
    TARI: You ran all that way? In those boots?
    NENGI: I didn't look back. Not one time. # sfx:boots_squeak
* [(Say nothing.) # silence]
    DIR: Tari is already reaching for the bell rope. # act:tari:reach_bell # beat
    NENGI: You believe me? Just like that? # look:nengi:tari
-
{ asked(Q_NENGI):
    DIR: Tari looks her over. Two boots, ten fingers, all there. # look:tari:nengi # beat
}
DIR: Tari rings the bell. Not twice. On and on, like a fire. # sfx:bell_alarm # cam:town_lights
{
- trust() >= 3:
    DIR: Up the bank, a window. Another. Then the whole street. # show:windows_many
- trust() >= 1:
    DIR: A window. Another, far along. The dark between them stays dark. # show:windows_few
- else:
    DIR: One window opens. Somebody looks out. It closes. # show:windows_one
}
-> boarding

// ---------------------------------------------------------------------
=== boarding ===
{ left_alone:
    -> alone
}
~ ending = ending_now()
DIR: Nengi climbs onto the engine box and sits, one palm flat on the warm lid. # phase:boarding # save:boarding # act:nengi:sit_engine_box # cam:seats
LEDGER: Nengi. Engine box. No charge. # fare:nengi # sfx:pencil
NENGI: You press too hard. # look:nengi:ledger
{ n01_right:
    TARI: So I've been told.
- else:
    TARI: The pencil is blunt.
}
{ item_coins:
    NENGI: I didn't bring money. You still have my coins?
    TARI: In the book. Kept apart.
}
DIR: A torch comes bouncing down the bank road. Dauda, running like a man who never runs. # act:dauda:run_torch # cam:jetty_wide # music:dauda
{ trust_dauda:
    DAUDA: I heard it! I was already knocking doors. Half of them called me mad.
    { trust() >= 3:
        DAUDA: The other half are behind me.
    - else:
        DAUDA: The other half did not open.
    }
- else:
    DAUDA: Tari! That bell! You want the whole town to hate you?
    DIR: He sees the child. He sees the steps. He stops. # look:dauda:nengi # beat
    DAUDA: ...Fine. What do you need?
}
{ n11_dawn == N11_MEND:
    DAUDA: Yesterday you came to my door. Tonight I come to your boat. We are even.
}
TARI: Stay on the jetty. Send me anybody who cannot climb the hill.
DAUDA: So tonight I am the ticket in truth.
{
- town_radio == RADIO_STRANGER:
    ANNOUNCER: The bell at the jetty is a private matter. Residents should remain indoors. # radio
    { trust_sunny:
        DIR: Up the street, a big voice with no microphone. Sunny, shouting at every door. # act:sunny:shout_street
        SUNNY: Kelewe! They took my station! They forgot my mouth! Go to the jetty!
    }
- town_radio == RADIO_PIRATE:
    SUNNY: That bell is Patience. If you can hear it, go down. Follow the lamp. # radio # radio:static
- trust_sunny:
    SUNNY: Kelewe, that bell is Patience. Get up. Go to the jetty. Go now. # radio
- else:
    SUNNY: Somebody is ringing a bell at the jetty. # radio
    SUNNY: Water report. Gate Nine says the river is normal. So we too say normal. # radio
    DIR: Dauda looks at the radio as if it owes him money. # look:dauda:radio # beat
}
{ risi_came():
    DIR: Mama Risi comes down the bank with her basket, four neighbours behind her. # act:risi:board
    { n02_dawn == N02_WARN:
        MAMA RISI: You warned me of fire. For water I did not wait to hear it twice.
    - else:
        MAMA RISI: You say go, I go. But my basket is coming.
    }
    LEDGER: M. Risi. One basket. Four neighbours. # fare:risi # sfx:pencil
}
{ trust_couple:
    {
    - town_wedding == WED_MARRIED:
        DIR: Kunle and Ifeoma, rings on, carrying her grandmother between them in a plastic chair. # act:kunle:board
        KUNLE: Mind my wife's grandmother.
        IFEOMA: He has said "my wife" forty times today. # losable
        LEDGER: Kunle. Ifeoma. One grandmother, in a chair. # fare:kunle # sfx:pencil
    - town_wedding == WED_LEFT:
        DIR: Kunle, alone, with two old men from his street. # act:kunle:board
        KUNLE: She sent word from outside. She said bring them, she has buses.
        LEDGER: Kunle. Two elders. Says she is waiting across. # fare:kunle # sfx:pencil
    - else:
        DIR: Kunle and Ifeoma, carrying her grandmother between them in a plastic chair. # act:kunle:board
        IFEOMA: We will marry on dry ground. I have decided.
        KUNLE: She has decided. # losable
        LEDGER: Kunle. Ifeoma. One grandmother, in a chair. # fare:kunle # sfx:pencil
    }
}
{ town_boats:
    DIR: Along the piles, lamp after lamp is lit. Papa Ebi stands up in the first boat. # show:boats_lit # act:ebi:stand_in_boat
    PAPA EBI: Nine boats, Tari! You gathered us. Now use us.
- else:
    DIR: Papa Ebi comes down with his cooler, as on any night. # act:ebi:board
    PAPA EBI: You are ringing like harmattan fire. For one old man and his fish?
    LEDGER: Papa Ebi. One cooler. Thinks I am early. # fare:ebi # sfx:pencil
}
DIR: A small boat bumps the jetty. Tonye, standing, an oar in one hand. # act:tonye:arrive # show:tonye_boat
TONYE: Tari! My uncle's boat has fuel. Small, but it has. Where do I go?
TARI: Behind my lamp. Don't pass me.
{ trust() >= 3:
    DAUDA: Three seats, and half of Kelewe. God is not organised tonight.
- else:
    DAUDA: Three seats. Tonight they are enough. That is the sad part.
}
-> crossing

= alone
~ ending = ending_now()
DIR: Tari lets go of the rope. It slides off the post and into the water. # phase:boarding # save:boarding # sfx:rope_drop # cam:over_tari
LEDGER: Night twelve. Left at 11:41. Nobody aboard. # sfx:pencil
-> crossing

// ---------------------------------------------------------------------
// The last crossings. Save points at each leg. Nothing below reads a
// visit count from an earlier leg.
// ---------------------------------------------------------------------
=== crossing ===
{ left_alone:
    -> alone
}
DIR: Patience leaves the jetty, low in the water. Dauda's torch gets small behind her. # phase:crossing # save:crossing # do:cast_off # route:10 # cam:helm
{ town_boats:
    DIR: Nine lamps swing out after her in a line. # show:boats_follow # cam:shore_back
    PAPA EBI: Slowly, Tari! These are old boats behind you! # losable
- else:
    DIR: One small boat follows. Tonye, steering with his knee and bailing with a pot. # show:tonye_follows # cam:shore_back
}
{ rough():
    DIR: Patience slams a wave. Nengi grabs the engine box with both arms. # act:nengi:grip_box
    { risi_came():
        MAMA RISI: Tari! Are you driving this boat, or is it driving you?
    }
}
TARI: Nengi. Do something for me. Count everybody we carry tonight.
{ item_ticket:
    TARI: A woman once told me to count. I am only now starting.
}
NENGI: One. That's me. # act:nengi:count_fingers
DIR: Ahead, the fog. A wall across the water. It does not drift and it does not thin. # cam:bow # route:66 # sfx:engine_muffle
NENGI: I have never been inside it.
TARI: Count to a hundred. Slowly. When you finish, we are through.
DIR: The fog closes over the lamp. # do:enter_fog # route:72 # cam:wide_fog
NENGI: One. Two. Three. # act:nengi:count_lips
{
- town_radio == RADIO_STRANGER:
    ANNOUNCER: There is no cause for alarm. Bells are not an official signal. # radio
- trust_sunny || town_radio == RADIO_PIRATE:
    SUNNY: I am still here, Kelewe. I am not going anywhere. Keep moving. # radio
- else:
    SUNNY: Still normal, I am told. I am only reading what is put in front of me. # radio
}
NENGI: Your clock is wrong. It says eleven forty. # cam:clock
TARI: It has said that since you came.
SOUND: Tari whistles five notes of an old tune, and stops where it always stops. # sfx:preye_tune_five
{ smooth():
    -> whistle_opens
- else:
    -> whistle_quiet
}

= whistle_opens
NENGI: What's the rest? # look:nengi:tari
* [I never heard the rest.]
    TARI: I never heard the rest. He only whistled it going away from me.
    NENGI: Who?
    TARI: Count.
* [You have a whistle. Find it.]
    TARI: You have a whistle. You find the rest.
    SOUND: A tin whistle. Five notes, nearly right. # sfx:tin_whistle_five # act:nengi:play_whistle
    { risi_came():
        MAMA RISI: Who is whistling on water at night? You want to call something? # losable
    }
* [(Say nothing.) # silence]
    DIR: Tari steers. The five notes hang there. # beat:long
    NENGI: You don't know it. It's fine. I don't know all my songs too. # look:nengi:tari
- -> far_one

= whistle_quiet
DIR: Nengi has stopped counting. She is holding on. # act:nengi:grip_box # beat
TARI: Where were you?
NENGI: Forty. Forty-one.
-> far_one

= far_one
NENGI: Ninety-nine. One hundred.
DIR: The fog ends like a curtain. The Far Shore landing. Wet steps, one new lamp. # do:leave_fog # route:100 # cam:landing
{ ifeoma_outside():
    DIR: Headlights on the road above. Two buses, engines running. Ifeoma on the step with a list. # show:buses # act:ifeoma:wave_list
    IFEOMA: Tari! I left by this road. I know where it goes. Send them up!
}
{ halima_state == HALIMA_RETURNED:
    DIR: A ministry truck goes by on the road, fast, towards the gate. A woman in the cab. # show:ministry_truck
}
{
- wariso_state == WARISO_SHAKEN:
    DIR: The resort floodlights are on, pointed at the water. Wariso on the landing in a life jacket. # show:resort_floodlights # act:wariso:wave_boats
    WARISO: Take my launches! All four! I kept the watch where I can see it.
    DIR: Four white launches push off past Patience, towards the town. # show:launches_out
- wariso_state == WARISO_RECORDED:
    DIR: The resort gate is chained. No car behind it. No lights. # show:resort_chained
- wariso_state == WARISO_DREAM:
    DIR: On a resort balcony, a man in a dressing gown with a torch. He does not come down. # show:wariso_balcony
    WARISO: Tari! Is that you? Is it the big one?
    TARI: Come down and see.
    DIR: The torch goes out. # beat
}
{ not ifeoma_outside() && wariso_state != WARISO_SHAKEN:
    DIR: The road out climbs into the dark. Nobody is waiting at the top of it. # cam:road_out
}
DIR: They climb out. Nengi does not. # cam:seats
NENGI: Mama said stay with Tari.
-> low_street

= low_street
DIR: Back through the fog. The Old Jetty side, and past it, the low street. Water in the road. # save:crossing.low_street # route:5 # cam:low_street
{ town_clinic:
    DIR: The clinic steps. Ese has Blessing ready in a chair, the baby tied to her chest. # act:ese:wave_torch # cam:clinic_steps
    ESE: You said be at the clinic. We are at the clinic. Lift.
- else:
    DIR: Blessing's house. Water at the sill. Ese is passing a bundle out through the window. # act:ese:pass_baby # cam:blessing_window
    ESE: The child first! Tari, take the child first!
    DIR: Tari takes the baby. Nengi holds out her arms for it, very serious. # act:tari:take_baby # act:nengi:hold_baby
}
BLESSING: Good evening, Tari. Sorry for the trouble. # act:blessing:board
{ clue_only_light && not town_boats:
    BLESSING: One lamp on the water again. I knew it would be yours.
}
LEDGER: Blessing. Nurse Ese. One daughter, a day old. # fare:blessing # sfx:pencil
NENGI: Does the baby count?
BLESSING: She counts double. Ask my back.
{ town_nengi == NENGI_RECOVERED:
    ESE: This one. I pumped half the lagoon out of her. Now she is counting babies.
    NENGI: I said thank you already. # losable
}
{ risi_by_water && not trust_risi:
    DIR: Mama Risi's corner. Water over the doorstep. Inside, she is lifting sacks onto the counter. # cam:close:shop # act:risi:lift_sacks
    MAMA RISI: I am not leaving my corner for small water. Go and carry sick people.
    { item_burned_key:
        DIR: Tari wades in and puts a key on her counter. Black, and bent by heat. # act:tari:key_on_counter # show:burned_key
        TARI: Your key, Mama. From the night this shop burned.
        MAMA RISI: This shop never burned.
        TARI: No. It didn't.
        DIR: She tries it in her own lock. It turns. # act:risi:try_key # sfx:lock_turn # beat:long
        MAMA RISI: ...Carry my basket. And don't talk to me.
        LEDGER: M. Risi. One basket. Not talking to me. # fare:risi # sfx:pencil
    - else:
        DIR: The water lifts her stove off its blocks and turns it gently round. # sfx:water_step # beat
        MAMA RISI: Twenty-six years. Fine. Carry my basket. Don't look at my face.
        LEDGER: M. Risi. One basket. Not looking at her face. # fare:risi # sfx:pencil
    }
}
{ risi_came():
    DIR: Mama Risi's corner, shut and bolted. She has left the lamp burning inside. # cam:close:shop
}
{ not risi_by_water:
    { trust_risi:
        DIR: High above the low street, Mama Risi's new place, every lamp lit, the door wide open. # show:risi_hill_open
    - else:
        DIR: High above the low street, Mama Risi's new place. Dark. The door shut. # show:risi_hill_shut
    }
}
{ rough():
    ESE: Tari! She has stitches! Find me one flat piece of water!
    BLESSING: I'm fine. Ese is the one shouting. # losable
}
BLESSING: She has no name yet. They say wait seven days. # act:blessing:rock_baby # music:blessing # route:40 # cam:helm
* [Seven days is long, tonight.]
    TARI: Seven days is long, tonight.
    BLESSING: That's what I told her. She is thinking about it.
* [Call her after the boat.]
    TARI: Call her after the boat.
    BLESSING: Patience? She came two weeks early.
    ESE: Three. I counted. # losable
* [(Say nothing.) # silence]
    DIR: Tari keeps the bow into the current. # beat
    BLESSING: It's fine. Drive. She can't hear a name over this engine anyway. # look:blessing:tari
-
DIR: The Far Shore again. Ese lifts Blessing out. Nengi hands the baby up last. # route:100 # cam:landing
{ ifeoma_outside():
    IFEOMA: Front seat for the mother! Move, move, she is one day old!
- else:
    ESE: Up the road. Slowly. I will carry the bag, you carry the child.
}
-> gate

= gate
DIR: Upstream. The channel narrows. Gate Nine, a black wall across the river, one work light. # save:crossing.gate # route:0 # cam:gate_wide
SOUND: Iron under strain. One long low note, and water talking through the cracks. # sfx:gate_groan
NENGI: That's the singing. I told you.
DIR: Felix, the resort guard, at the wheel-house door in a rain cape. A paper in a plastic sleeve. # act:felix:hold_order # show:gate_order
FELIX: Evening, Tari. They moved me up here. The resort has nothing left to guard.
{ boma_at_gate():
    {
    - boma_job == BOMA_KEYS:
        DIR: Boma on the gantry, a ring of keys at her belt, both hands on the chained wheel. # act:boma:pull_wheel # cam:close:boma
        BOMA: They gave me every key in this place. Except the one for this.
    - boma_job == BOMA_SACKED:
        DIR: Boma on the gantry in a house wrapper. Behind her, the fence is cut. # act:boma:pull_wheel # cam:close:boma
        BOMA: They changed my lock. They forgot the fence.
    - else:
        DIR: Boma on the gantry in her overalls, both hands on the chained wheel. # act:boma:pull_wheel # cam:close:boma
        { n05_dawn == N05_PHOTOS:
            BOMA: Your Wariso gave me back my post. Look at the post.
        - else:
            BOMA: Every night I wrote "cracks" in that log. Every night.
        }
    }
- else:
    DIR: The gantry is empty. Boma is on the gate road below it, a bag on her head, a torch. # act:boma:wave_torch # cam:close:boma
    BOMA: I am sacked, Tari. I cannot even climb my own ladder.
}
{ halima_state == HALIMA_IN_TOWN:
    DIR: Halima at the foot of the ladder, a file under her arm, her shoes in her hand. # act:halima:wait_ladder
    { n06_dawn == N06_SEND:
        HALIMA: Boma showed me this gate crack by crack. I can find them in the dark.
    - else:
        HALIMA: I stayed. I am told that was unwise. Good evening, Tari.
    }
}
{ halima_state == HALIMA_RETURNED:
    DIR: The ministry truck, on the gate road, lights on. Halima climbs down with two engineers. # act:halima:climb_down # show:ministry_truck
    HALIMA: They called me back to the capital. I came back with signatures.
}
{ n06_saw_each_other && halima_near():
    HALIMA: I have met myself on your boat. A gate does not frighten me. # losable
}
BOMA: You brought my child up here. # look:boma:nengi
* [She would not get off.]
    TARI: She would not get off. I tried, at the far side.
    BOMA: I told her stay with Tari. She listens on the wrong days.
* [Tell me what you need.]
    TARI: Tell me what you need.
    BOMA: Hands. And one person to stop telling me it is normal.
* [(Say nothing.) # silence]
    DIR: Tari throws her the bow line. # act:tari:throw_line # beat
    BOMA: Hm. Preye's child. You people tie the boat first, then talk. # look:boma:tari
-
DIR: Tari opens the ledger on the rail, under Felix's torch. # do:open_ledger # cam:ledger
{ boma_evidence >= 2:
    DIR: Boma's photographs, crack by crack, each with a ruler in it. # show:proof_photos
}
{ boma_evidence == 1:
    DIR: A page of the gate log, in Boma's own figures. # show:proof_log
}
{ proof_halima:
    DIR: Halima's report, the one that was buried. Every page initialled. # show:proof_report
}
{ proof_wariso:
    DIR: Wariso's order to keep the gate shut, in his own words. # show:proof_wariso
}
{ proof_ledger:
    DIR: Captain Preye's old ledger, open at what he counted. # show:proof_old_ledger
}
{ proof() == 0:
    DIR: Tonight's page of fares. Nothing else to show him. # beat
}
{ not gate_reachable():
    FELIX: Paper or no paper. Who here is allowed to touch that wheel?
    DIR: Boma looks at her hands. # act:boma:look_hands # beat
    FELIX: Then I cannot. I am sorry. I am truly sorry.
- else:
    { proof() < 3:
        DIR: Felix reads what there is. He reads it twice. # act:felix:read # beat:long
        FELIX: It is not enough, Tari. The order is signed three times.
        BOMA: He is not wrong. That is the worst of it.
    - else:
        DIR: Felix reads all of it. Slowly. Then he takes a key from round his neck. # act:felix:read # beat:long
        FELIX: I can read. People forget.
        SOUND: A chain comes off the wheel and goes down through the gantry. # sfx:chain_off
        { trust() < 3:
            DIR: Three pairs of hands on a wheel built for twelve. It moves a finger's width. # act:boma:pull_wheel # beat
            BOMA: It needs twelve. Where is everybody?
            TARI: Asleep.
        - else:
            DIR: Torches on the gate road. The people who got up when the bell rang. # show:torches_gate_road
            DIR: Hands on the wheel, and more hands over those. # cam:close:wheel
            SOUND: The wheel turns. The gate lifts a hand's width. The river starts to go through it. # sfx:gate_open
            BOMA: Slowly! Slowly, or we drown them ourselves!
        }
    }
}
{ ending == END_MORNING:
    BOMA: Nengi. Go with Tari. I stay with this until it is down.
    NENGI: Mama.
    BOMA: I will find you by the road. Go.
    { halima_near():
        HALIMA: I will stay too. Somebody has to write down the time.
    }
- else:
    SOUND: Above them, the concrete. A crack like a slap. # sfx:gate_crack # beat
    BOMA: Everybody off. Felix, you too. Leave the paper.
    FELIX: The paper comes with me. # losable
    DIR: Boma lifts Nengi's chin, looks at her, and sits down beside the engine box. # act:boma:board # look:boma:nengi
    { halima_near():
        LEDGER: Boma. Halima. Felix. One order, signed three times. # fare:boma # sfx:pencil
        HALIMA: Why is the child counting us?
        TARI: You told me to.
        HALIMA: I did not.
        TARI: Not this one of you. # losable
    - else:
        LEDGER: Boma. Felix. One order, signed three times. # fare:boma # sfx:pencil
    }
}
-> last

= last
DIR: The Old Jetty. Water over the planks now. Dauda at the end, torch in his teeth, both arms full. # save:crossing.last # route:0 # cam:jetty_wide
{ town_school:
    DIR: On the hill, the school, lit like a ship. A line of torches climbing to it. # show:torches_hill
    ZAINAB: School is open! Follow the torches! Small ones in front!
}
{ town_boats:
    DIR: The nine boats are loading, three at a time. # show:boats_loading
    PAPA EBI: Next! Sit down, don't greet anybody, sit down! # losable
}
{ not town_school && not town_boats:
    { trust() >= 3:
        DIR: A long line of people on the hill path, mattresses on their heads. # show:hill_path_many
    - else:
        DIR: Six people on the jetty, and Dauda. Behind them, shut doors. # show:jetty_few
    }
}
{ n11_dawn == N11_PREPARE:
    DIR: Tari tips the last spare can into the tank. One more run: a man and three goats, off a roof. # act:tari:pour_fuel # sfx:fuel_pour # show:roof_goats
    LEDGER: One man. Three goats. The goats did not pay. # fare:roof # sfx:pencil
- else:
    SOUND: The fuel needle is on its pin. The engine coughs, twice, and catches. # sfx:engine_cough # cam:fuel_gauge
    DAUDA: Listen to that. It still coughs like him. # losable
}
{ n11_dawn == N11_REST:
    DAUDA: You slept last night. I can see it. I hate you.
- else:
    DIR: Tari throws the stern line and misses the post. Twice. # act:tari:miss_post
    DAUDA: When did you last sleep?
    TARI: I'll sleep next year.
}
DIR: Dauda hands down two old sisters, and a sewing machine between them. # act:dauda:hand_down # cam:seats
LEDGER: Two sisters. One sewing machine, seated. # fare:sisters # sfx:pencil
DAUDA: The machine is sitting. I am standing. This town.
DAUDA: Take them. I will come with Tonye. Or the one after. # look:dauda:tari
{ n09_dawn == N09_TELL:
    TARI: You told me how this goes.
    DAUDA: I told you what you told me. Don't put it on my head.
}
{ n09_dawn == N09_TRUST_SELF:
    DAUDA: You never made me say it. I am still not saying it.
}
* [Get in the boat, Dauda.]
    TARI: Get in the boat, Dauda.
    DAUDA: And who sends these ones up the hill? The fish?
* [I'm coming back for you.]
    TARI: I'm coming back for you. Ten minutes.
    DAUDA: Don't leave me in this place. # beat
* [(Say nothing.) # silence]
    DIR: Tari holds out a hand to pull him aboard. He puts a bundle in it. # act:tari:offer_hand # beat
    DAUDA: Mm. Quiet like him. # look:dauda:tari
-
DAUDA: Go. You'll be late. # act:dauda:push_off
DIR: Patience pulls away. Dauda does not wave. He is already turning to the next one. # do:cast_off # route:20 # cam:shore_back
TARI: You're asleep sitting up. Blanket, under the third seat. Lift the latch, don't pull.
DIR: She pulls it. Then she lifts it, and goes under the blanket to the nose. # act:nengi:open_locker # sfx:locker
{ smooth():
    -> father_opens
- else:
    -> father_quiet
}

= father_opens
NENGI: Mama says the fog took your father. # look:nengi:fog # route:50
* [That is what they say.]
    TARI: That is what they say.
    NENGI: But they found the boat. So it gave the boat back.
    TARI: It gave the boat back.
* [He took the boat in himself.]
    TARI: He took the boat in himself. Nobody made him.
    NENGI: To get somebody?
    DIR: Tari looks at the third seat. # look:tari:seats # beat
* [(Say nothing.) # silence]
    DIR: Tari watches the fog come. # beat:long
    NENGI: Sorry. Mama says I ask until people are tired. # look:nengi:tari
- -> far_last

= father_quiet
DIR: Spray comes over the bow. The blanket goes right over her head. # act:nengi:under_blanket # route:50
TARI: Count.
-> far_last

= far_last
NENGI: Ninety-nine. One hundred. # route:100 # cam:landing # do:dock
TARI: Mind the step. It's slippery.
DIR: She slips anyway. Tari catches her by the hood. # act:nengi:slip # act:tari:catch_hood # sfx:boots_squeak
DIR: Tari folds the blanket in three and puts it back in the locker. She watches how. # act:tari:fold_blanket # look:nengi:tari.hands
DIR: A small boat comes out of the fog. Tonye. Full to the gunwale. # show:tonye_arrives # cam:bow
TONYE: He put two more in his own place! He said tell Tari: the next one!
NENGI: You're going back. # look:nengi:tari
TARI: Dauda is still on the jetty.
NENGI: Then I'm coming. Mama said stay with Tari. # act:nengi:hold_rail
* [Next year. Same night, same boat.]
    ~ made_promise = true
    TARI: Go with them. Next year. Same night, same boat. I'll wait for you. # beat
    NENGI: Next year I'll be ten.
    { n01_kind_to_girl:
        TARI: The blanket will be under the seat. You know the latch now.
    - else:
        TARI: Bring a coat. It is cold on the water.
    }
    NENGI: And new money. I said I would pay you with new money.
    TARI: Small change is fine.
    DIR: She lets go of the rail. One finger last. # act:nengi:let_go # beat:long
* [I'm only going back for Dauda.]
    TARI: I'm only going back for Dauda. Count to a hundred. Twice.
    NENGI: You said a hundred is the whole fog.
    DIR: Ese comes down the steps and lifts her off the rail, still arguing. # act:ese:lift_nengi
    NENGI: One. Two. I'm counting slowly!
* [(Say nothing.) # silence]
    DIR: Tari unpeels her fingers from the rail, one at a time. # act:tari:unpeel_fingers # beat:long
    NENGI: You won't even say it? # look:nengi:tari
    DIR: Ese comes down the steps and takes her by the shoulders. # act:ese:hold_nengi # beat
-
{ item_cap:
    DIR: Tari takes Captain Preye's cap off its hook and puts it on. It is still wet. # act:tari:cap_on # cam:close:tari
}
DIR: Patience backs off the landing and turns her lamp to the fog. # do:cast_off # route:90 # cam:shore_back
SOUND: A tin whistle over the water. Two thin notes. Then the engine covers it. # sfx:tin_whistle_far
SOUND: The wheelhouse clock ticks. Once. # sfx:clock_tick # cam:clock # route:70
{ town_radio == RADIO_STRANGER:
    ANNOUNCER: The time is eleven fifty-eight. Residents are reminded that the river is nor— # radio # clock:2358
- else:
    SUNNY: The time is eleven fifty-eight, and Kelewe, let me tell you one thi— # radio # clock:2358
}
-> fog

// The road not taken. The lights go out one by one behind the boat.
= alone
DIR: Patience leaves the jetty. Dark water, one lamp, the town lights sliding back. # phase:crossing # save:crossing # do:cast_off # route:5 # cam:helm
{ town_radio == RADIO_STRANGER:
    ANNOUNCER: The last ferry has departed. It carried no passengers. This is normal. # radio
- else:
    SUNNY: One lamp is leaving the jetty. Early. I did not hear anybody board. # radio
    SUNNY: Tari. Is anybody with you? # radio # beat
}
* [Nobody came.]
    TARI: Nobody came.
    DIR: The radio cannot hear. It waits anyway. # beat
* [Turn the radio down.]
    DIR: Tari turns the radio down, but not off. # act:tari:radio_knob # beat
* [(Say nothing.) # silence]
    DIR: Tari steers. # beat:long
-
{ town_radio == RADIO_STRANGER:
    ANNOUNCER: We now return to music. # radio
- else:
    SUNNY: Hm. Fine. Drive well, Tari. # radio
}
DIR: Behind the boat, Kelewe. Tari does not turn round. The lights do it without being watched. # cam:shore_back # route:30
{ town_school:
    DIR: The school on the hill goes dark. # hide:light_school # beat
}
{ town_clinic:
    DIR: The clinic window goes dark. # hide:light_clinic # beat
}
{ town_wedding == WED_MARRIED:
    DIR: The one bulb at the wedding hall goes dark. # hide:light_hall # beat
}
{ town_shop == SHOP_LIT:
    DIR: Mama Risi's shop lamp goes dark. # hide:light_shop # beat
}
DIR: The red light on the radio mast goes dark. # hide:light_mast # beat # route:50
SOUND: Boots on planks, a long way back. A tin whistle. Two thin notes. # sfx:tin_whistle_far # sfx:boots_squeak_run
DIR: At the very end of the jetty, somebody small has stopped running. # cam:jetty_far # beat:long
DIR: Then the dark has the jetty as well. # hide:jetty_lamp # route:68
{ town_radio == RADIO_STRANGER:
    ANNOUNCER: The time is eleven fifty-eight. Residents are reminded that the river is nor— # radio # clock:2358
- else:
    SUNNY: The time is eleven fifty-eight, and Kelewe, let me tell you one thi— # radio # clock:2358
}
-> fog

// ---------------------------------------------------------------------
// 11:58. Tari turns back into the fog. No mark is stored tonight: the
// two marks below change one line and nothing else.
// ---------------------------------------------------------------------
=== fog ===
{ left_alone:
    -> alone
}
SOUND: The radio stops. No hiss. Nothing at all. # phase:fog # save:fog # radio:cut # do:enter_fog # route:72 # music:none
DIR: Tari alone at the wheel. The ledger, open on one knee. Tonight's fares. The pencil. # do:open_ledger # cam:ledger
LEDGER: 11:58. Dauda. No ticket. Still says he is the ticket. # fare:dauda # sfx:pencil
+ [Nengi # mark:nengi]
    DIR: A small mark beside her name. It goes through the page. # sfx:pencil # act:tari:turn_page # beat
+ [Leave the page as it is # mark:none]
    DIR: Tari closes the book on the pencil. # sfx:book_close # beat
-
DIR: Three empty seats. The engine sounds far off, as if it belongs to another boat. # cam:wide_fog # beat:long
SOUND: Five notes, whistled. Then only the fog. # sfx:preye_tune_five # beat:long
-> shore

= alone
SOUND: The radio stops. No hiss. Nothing at all. # phase:fog # save:fog # radio:cut # do:enter_fog # route:72 # music:none
DIR: The ledger on the shelf, open at tonight's page. Tari does not pick up the pencil. # cam:ledger # beat:long
DIR: Three empty seats. The engine. The fog. # cam:wide_fog # beat:long
-> shore

// ---------------------------------------------------------------------
// The Far Shore, without Tari.
// ---------------------------------------------------------------------
=== shore ===
{ left_alone:
    -> alone
}
DIR: The Far Shore landing. Everybody Patience carried, standing on the steps, facing the water. # phase:shore # save:shore # cam:landing # route:100
DIR: Out on the lagoon, one lamp goes into the fog. # cam:lamp_into_fog # beat:long
{ ending == END_MORNING:
    SOUND: Far upstream, Gate Nine. Not a crack. A long, steady pour. # sfx:gate_open_far
    DIR: The lagoon comes up the landing steps. One. Two. # cam:steps # beat
    NENGI: Three.
    DIR: It stays at three. # beat:long
    DIR: Across the water, the lights of Kelewe. All of them. # cam:town_far
    BLESSING: It stopped.
    ESE: Don't say it loud.
- else:
    SOUND: Far upstream, Gate Nine lets go. A sound like a long wall lying down. # sfx:gate_fail_far # beat
    DIR: Across the water, the lights of Kelewe go out from the left, in a row. # cam:town_far # hide:town_lights # beat:long
    { ending == END_EVERYBODY_OUT:
        { town_school:
            DIR: Above where they were, the school stays lit. Round it, more torches than anybody can count. # show:torches_hill
        - else:
            DIR: Above where they were, the hill. More torches than anybody can count. # show:torches_hill
        }
        { town_boats:
            DIR: And lamps still coming across the water. Seven. Eight. Nine. # show:boats_arrive
        }
        BLESSING: Is that everybody?
        ESE: Count again.
    - else:
        DIR: Above where they were, the hill. A few torches. Far apart. # show:torches_hill_few
        BLESSING: Where is everybody?
        DIR: Ese turns the baby's face away from the water. # act:ese:turn_baby # beat
    }
}
{ made_promise:
    DIR: Nengi stands at the edge, lips moving. She gets to a hundred. # act:nengi:count_lips # cam:close:nengi # beat
- else:
    NENGI: A hundred. Two hundred. # act:nengi:count_lips # cam:close:nengi
    NENGI: Tari said a hundred is the whole fog.
}
DIR: The fog. No lamp comes out of it. # cam:wide_fog # beat:long
-> dawn

= alone
DIR: The Far Shore landing. Wet concrete steps, one new lamp. Tari ties up and climbs out. # phase:shore # save:shore # do:dock # route:100 # cam:landing
{ ifeoma_outside():
    DIR: Headlights on the road above. Two buses, engines running. Ifeoma comes down with a list. # show:buses
    IFEOMA: Tari! Where are they? How many are you bringing?
    DIR: Tari looks at the boat. So does she. # look:ifeoma:seats # beat:long
- else:
    DIR: The road out climbs into the dark. Nobody is at the top of it. # cam:road_out # beat
}
SOUND: Far upstream, Gate Nine lets go. A sound like a long wall lying down. # sfx:gate_fail_far # beat:long
-> dawn

// ---------------------------------------------------------------------
// Morning. There is nothing to choose: no tomorrow is left to change.
// ---------------------------------------------------------------------
=== dawn ===
{ left_alone:
    -> alone
}
{
- ending == END_MORNING:
    DIR: Morning. Water lies across every doorstep in Kelewe, and no further. # phase:dawn # save:dawn # cam:town_morning # clock:0600
    { town_shop == SHOP_LIT:
        DIR: Mama Risi sweeps the lagoon off her shop step with a short broom. # act:risi:sweep_step
        MAMA RISI: Even the water in this town is lazy. It reached my door and got tired.
    - else:
        DIR: Mama Risi stands in the gap where her shop was, measuring it with her feet. # act:risi:pace_plot
        MAMA RISI: See how clean it left my corner. I am taking it back.
    }
    {
    - town_wedding == WED_MARRIED:
        DIR: Kunle hangs the wedding bunting out to dry. Ifeoma tells him where. # act:kunle:hang_bunting
    - town_wedding == WED_POSTPONED:
        KUNLE: Saturday?
        IFEOMA: Saturday. Wear the dry suit.
    - town_wedding == WED_LEFT:
        DIR: A bus comes back down the road into town. Ifeoma gets off it with her bag. # act:ifeoma:return
    }
    { wariso_state == WARISO_SHAKEN:
        DIR: Wariso, on the resort steps with a mop, among his own cleaners. No shoes at all. # act:wariso:mop
    }
    { town_radio == RADIO_STRANGER:
        ANNOUNCER: The river is normal. The river was always normal. # radio
        { trust_sunny:
            DIR: Sunny, on the jetty steps, listens on somebody's small set. He laughs until he must sit down. # act:sunny:laugh
        }
    - else:
        { town_radio == RADIO_PIRATE:
            SUNNY: Good morning, Kelewe. Nobody is telling me what to say. # radio # radio:static
            SUNNY: The river is normal. # radio # beat
        - else:
            SUNNY: Good morning, Kelewe. I am told to say the river is normal. # radio
            SUNNY: This morning I will say it. # radio # beat
        }
    }
    DIR: Boma walks down the gate road in last night's clothes and sits on the jetty steps. # act:boma:sit_steps
    BOMA: Nengi. Come and eat.
    DIR: The booth. The shutter is down. In chalk: BACK SOON. # cam:close:booth # show:chalk_back_soon # beat
- ending == END_EVERYBODY_OUT:
    DIR: Morning. Where Kelewe was, the lagoon. The radio mast stands in it, and one roof. # phase:dawn # save:dawn # cam:town_morning # clock:0600
    DIR: On the high ground, people. Walking between the groups, touching heads, counting. # cam:hill_morning
    { trust_risi:
        MAMA RISI: I am counting my customers. Three of you owe me. Don't hide.
    - else:
        MAMA RISI: Nobody should count me. I counted myself. I am here.
    }
    { ifeoma_outside():
        DIR: Ifeoma goes down the line of buses with her list, ticking. # act:ifeoma:tick_list
    }
    { halima_near():
        HALIMA: Give me a number. Not "plenty". A number.
    }
    { wariso_state == WARISO_SHAKEN:
        DIR: Wariso sits among his own staff, in a borrowed wrapper. Somebody hands him tea. # act:wariso:take_tea
    }
    { town_radio == RADIO_PIRATE:
        SUNNY: This is Midnight Sunny on no station. Say your name when I point at you. # radio # radio:static
    }
    { town_radio != RADIO_PIRATE:
        { trust_sunny:
            SUNNY: Say your name loudly when I point at you! I have no microphone!
        - else:
            DIR: Sunny sits a little apart, holding a microphone with no wire on it. # act:sunny:hold_dead_mic
        }
    }
    NENGI: I ran out of fingers. Mama, lend me yours.
    DIR: Boma gives her both hands. # act:boma:give_hands # beat
    BOMA: Start with us.
- else:
    DIR: Morning. Where Kelewe was, the lagoon. The radio mast stands in it, and one roof. # phase:dawn # save:dawn # cam:town_morning # clock:0600
    DIR: On the Far Shore road, a few blankets. The baby is the loudest thing there. # cam:road_morning
    { risi_by_water:
        DIR: Mama Risi opens her basket and shares out what is in it. She does not take money. # act:risi:share_fish
    - else:
        DIR: A canoe comes over from the hill. Mama Risi is in the bow with a pot. # act:risi:bring_pot
    }
    { ifeoma_outside():
        DIR: Two buses with their doors open. Most of the seats are empty. # show:buses
    }
    { halima_near():
        HALIMA: Give me a number.
    }
    NENGI: I can count us on my hands.
    DIR: Boma closes the hands in hers. # act:boma:close_hands # beat
    BOMA: Then count again tomorrow. Somebody may walk in.
}
-> lastbeat

= alone
DIR: Morning. Tari on the mooring post at the Far Shore, facing the fog. # phase:dawn # save:dawn # cam:landing # clock:0600
DIR: Behind the fog there is nothing to see. Tari looks anyway. # cam:wide_fog # beat:long
-> lastbeat

// ---------------------------------------------------------------------
=== lastbeat ===
{ left_alone:
    -> alone
}
{ made_promise:
    DIR: Nengi sits on the mooring post, facing the fog. Her boots do not reach the ground. # phase:lastbeat # save:lastbeat # act:nengi:sit_post # cam:mooring_post # music:none
    NENGI: One. # beat:long
- else:
    DIR: Nengi stands by the mooring post, facing the fog, until somebody calls her. # phase:lastbeat # save:lastbeat # act:nengi:stand_post # cam:mooring_post # music:none
    DIR: She goes. She looks back twice. # act:nengi:look_back # beat:long
}
DIR: The fog. It does not drift and it does not thin. # cam:wide_fog # beat:long
{
- ending == END_MORNING:
    TITLE: Morning # card:next
- ending == END_EVERYBODY_OUT:
    TITLE: Everybody Out # card:next
- else:
    TITLE: Three Seats # card:next
}
-> END

= alone
DIR: The ledger, open on the wheelhouse shelf. The twelfth page. One line, and under it nothing. # phase:lastbeat # save:lastbeat # cam:ledger_close # music:none
{ item_old_ledger:
    DIR: Beside it, his old book. The twelfth line there is blank too. # show:old_ledger_open # beat
}
DIR: Something stiff in the pocket inside the back cover. Nobody takes it out. # show:note_in_pocket # beat:long
TITLE: The Empty Jetty # card:next
-> END
