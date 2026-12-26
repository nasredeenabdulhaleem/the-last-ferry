// =====================================================================
// THE TRUE LAST SCENE: EXACT CHANGE
// Loaded after night 12 only if epilogue_open(): the player looked again
// at the banknote, made the promise, and did not leave alone.
//
// One year later. THE PLAYER IS NENGI, aged 10. She walks down the jetty
// into the fog and out of it into night 1, on the other side of every
// line: the Tari on board has never seen her. Night 1's own lines are
// reused word for word wherever they recur (night01.ink is the source;
// if a line changes there, change it here).
//
// Shape: the eight knot names in order, so the engine and the checker
// need nothing new. What they hold here (see story/notes/n12.md):
//   recap     black; the new note; the title card of night 1 again
//   jetty     her jetty, a year on (by ending); the fog; night 1's jetty
//   boarding  night 1's boarding, from the third seat
//   crossing  night 1's crossing, shortened
//   fog       night 1's fog, with night 1's own mark (n01_mark)
//   shore     night 1's Far Shore, to the last line
//   dawn      NOT dawn: she waits on the Far Shore. The second engine.
//   lastbeat  the third engine, the whistle, black
//
// She speaks as NENGI: here (she was GIRL: on night 1). Her acting tags
// keep night 1's id "girl": it is the same model, hood and boots.
// The player never steers: nothing here reads ride, and nothing is losable.
// The ledger is Tari's: no "# do:open_ledger" anywhere in this file.
//
// Reads: ending, n01_fish, n01_kind_to_girl, n01_mark, clue_knows_boat,
//        item_cap. Sets: epilogue_past (true from the fog walk: the picture is night 1's
//        town, see state.ink). begin_night(13) sets night = 13.
// =====================================================================

INCLUDE state.ink
INCLUDE ledger.ink

~ begin_night(13)
-> recap

// ---------------------------------------------------------------------
=== recap ===
DIR: Black. Boots on planks. Stiff new rubber, a size too big. # phase:recap # save:recap # cam:black # sfx:boots_squeak
DIR: A child's hands unfold a banknote. Stiff, sharp at the corners. # cam:close:note # sfx:paper_crisp
DIR: Small print in the corner: the year it was printed. This year. # cam:note_year # beat:long
DIR: She folds it into her fist. Nengi, ten now, hood up. # act:girl:fold_note # cam:close:girl
TITLE: Exact Change # card:night
-> jetty

// ---------------------------------------------------------------------
=== jetty ===
{
- ending == END_MORNING:
    DIR: The Old Jetty, a year on. A new lamp. On the booth shutter, BACK SOON, chalked over fresh. # phase:jetty # save:jetty # cam:jetty_wide # clock:2340
- ending == END_EVERYBODY_OUT:
    DIR: What is left of the Old Jetty. The old posts, and new planks somebody keeps nailing on. # phase:jetty # save:jetty # cam:jetty_wide # clock:2340
- else:
    DIR: What is left of the Old Jetty. The old posts, and four planks. # phase:jetty # save:jetty # cam:jetty_wide # clock:2340
}
DIR: Tonight the fog is lying on the end of it. # cam:wide_fog # beat
NENGI: Good evening, Tari. It's me. I brought new money. # act:girl:rehearse
DIR: She says it to the fog, the way she has said it to the ceiling all year. # beat
-> ready

= ready
+ {not again} [Say it once more # go:again]
    -> again
+ [Walk into the fog # go:walk]
    -> walk

= again
NENGI: Good evening, Tari. It's me. # act:girl:rehearse # beat
-> ready

= walk
DIR: She walks. The planks go on longer than there are planks. # act:girl:walk_fog # cam:wide_fog # sfx:boots_squeak
NENGI: One. Two. Three. # act:girl:count_lips
SOUND: An engine, ticking over. Close. # sfx:engine_idle
MAMA RISI: Tari! Bring this boat closer. My legs have closed for today.
NENGI: Ninety-nine. One hundred.
~ epilogue_past = true
DIR: The Old Jetty. One lamp. Patience at the end, engine ticking over. # cam:jetty_wide # clock:2335 # route:0
DIR: She is standing at the very end of it. Nobody saw her come. # cam:close:girl # beat
-> hub

= hub
+ {not look_risi} [Mama Risi, on the bench # hotspot:risi]
    -> look_risi
+ {not look_dauda} [Dauda, at the ticket booth # hotspot:dauda]
    -> look_dauda
+ {not look_boat} [The boat # hotspot:boat]
    -> look_boat
+ [Tari # hotspot:tari]
    -> look_tari

= look_risi
DIR: Mama Risi on the bench, a covered basket on her knees. Up the bank, her shop lamp still burns. # look:girl:risi # cam:close:risi
DIR: Nengi pulls her hood lower. Mama Risi knows every child in Kelewe. # act:girl:hood_down # beat
-> hub

= look_dauda
DIR: Dauda drags the booth shutter down, the cash tin under his arm. # look:girl:dauda # cam:close:dauda # sfx:shutter
DAUDA: Two tickets all night. Two! I should have been a pastor.
DIR: He looks straight at her. Then at her boots. Then he is busy with the padlock. # look:dauda:girl.boots # beat
-> hub

= look_boat
DIR: Patience. Not a scratch on her. Three seats, and nobody on the engine box. # look:girl:boat # cam:seats
DIR: She touches the boat's rail with one finger, then takes the finger back. # act:girl:touch_rail # beat
-> hub

= look_tari
DIR: Tari, coiling a rope. Bare-headed. Dry. Tari looks up. # look:tari:girl # cam:close:tari
TARI: Good evening.
* [It's me.]
    DIR: She has it ready. Tari's face is polite, and only polite. # beat:long
    NENGI: Good evening. # act:girl:look_up
* [Good evening.]
    NENGI: Good evening. # act:girl:look_up
    DIR: She looks at Tari a moment too long. Then down at her boots. # beat
* [(Say nothing.) # silence]
    DIR: A whole year of words, and not one of them comes. # beat:long
    TARI: Are you crossing, or only looking?
    NENGI: Crossing.
-
DIR: Tari nods, and goes back to the rope. # act:tari:coil_rope # beat:long
-> boarding

// ---------------------------------------------------------------------
=== boarding ===
DIR: Tari rings the bell. Twice, the way it has always been rung. # phase:boarding # save:boarding # sfx:bell_twice # cam:seats
DAUDA: Three seats, three people. God is organised tonight. # act:dauda:board
MAMA RISI: God should organise this boat. My waist. # act:risi:board
TARI: The boat is older than your waist, Mama.
MAMA RISI: You see your mouth? No fish for you.
{ n01_fish:
    TARI: Sorry, Mama.
    MAMA RISI: Hm. We will see by the other side.
- else:
    TARI: I'll survive.
    MAMA RISI: Survive, then. # act:risi:hug_basket
}
TARI: Dauda. Ticket.
DAUDA: I am the ticket.
DIR: She steps down without help and takes the third seat. # act:girl:board # sfx:boots_squeak # music:girl
DIR: She holds out the banknote with both hands. # act:girl:offer_note # cam:close:note
TARI: That's too much. You have smaller?
NENGI: No.
* [Don't change it.]
    TARI: I can't change this. Not tonight.
    NENGI: Don't change it.
    DIR: She puts it in Tari's hand and closes the fingers over it. # act:girl:press_note
* [Thank you.]
    DIR: Tari takes it. Stiff, like a page from a new exercise book. # act:tari:take_note # sfx:paper_crisp
    NENGI: Thank you. # act:girl:small_nod
* [(Say nothing.) # silence]
    DIR: Tari waits. So does she. # beat:long
    DIR: She lays the note on the open ledger herself and smooths it flat. # act:girl:lay_note # sfx:paper_crisp
    DIR: Tari looks at the hands, then at her. Then picks up the pencil. # look:tari:girl # beat
-
LEDGER: Child, hooded. One new note. No change given. # fare:girl # sfx:pencil
DIR: She reads it upside down, twice. # look:girl:ledger # beat
TARI: You're travelling alone?
NENGI: Not really.
DIR: The engine starts. She puts her palm flat on the wood, as if to check that it is real. # sfx:engine_start # act:girl:palm_on_wood
MAMA RISI: Whose child is this?
DAUDA: ...Nobody's. Leave her. # look:dauda:girl.boots # cam:dauda_to_boots
-> crossing

// ---------------------------------------------------------------------
=== crossing ===
DIR: Patience leaves the jetty. Dark water, one lamp, the town lights sliding back. # phase:crossing # save:crossing # do:cast_off # route:5 # clock:2340 # cam:third_seat
SUNNY: This is Midnight Sunny on Radio Kelewe, keeping you company till the water sleeps. # radio:on # radio # music:sunny
SUNNY: Eleven forty. One lamp is leaving the jetty. Captain Preye's child at the wheel. # radio
SUNNY: Drive well, Tari. # radio
MAMA RISI: He can see us?
DAUDA: He can see a lamp. The rest is mouth.
-> looks

= looks
+ {not look_town} [The town, behind # hotspot:town]
    -> look_town
+ {not look_hands} [Tari's hands # hotspot:tari_hands]
    -> look_hands
+ {not look_box} [The engine box # hotspot:engine_box]
    -> look_box
+ [Sit still # go:on]
    -> talk

= look_town
DIR: Kelewe, sliding back. Mama Risi's shop lamp. The clinic. The red light on the mast. # look:girl:town # cam:shore_back
{ ending == END_MORNING:
    DIR: She knows every one of them. # beat
- else:
    DIR: She looks until her eyes water, and then goes on looking. # beat:long
}
-> looks

= look_hands
DIR: Tari's hands on the wheel. Steady. No cap on the hook beside them. # look:girl:tari.hands # cam:close:tari # route:30
DIR: Tari feels it, and looks round. Nengi looks at the water. # look:tari:girl # beat
-> looks

= look_box
DIR: Dauda lays a hand on the engine box and feels it run. # act:dauda:hand_on_engine # look:girl:engine_box # music:dauda
DAUDA: Listen to that. Twenty-two years, and it still coughs like him.
DIR: Her place, when she was nine. She keeps to the third seat. # beat
-> looks

= talk
DIR: She sits very straight, hood up, watching Tari's hands on the wheel. # cam:close:girl # look:girl:tari.hands # route:50 # clock:2350
{ clue_knows_boat:
    TARI: Are you cold? There's a blanket under the—
    DIR: She has already lifted the seat locker. She did not look for the latch. # act:girl:open_locker # sfx:locker
    LEDGER: She knew where the blanket is kept. # sfx:pencil
    MAMA RISI: Ah-ah. This one knows your boat.
    NENGI: Thank you.
- else:
    { n01_kind_to_girl:
        DIR: Tari lets her be. # beat:long
        NENGI: You don't have to talk. I only like the engine. # act:girl:palm_on_wood
    - else:
        TARI: What's your name?
        DIR: She looks at Dauda. Dauda looks at the water. # look:girl:dauda # look:dauda:water # beat
        NENGI: Not yet.
        MAMA RISI: Not yet? Is the name still coming by road?
    }
}
SUNNY: Water report. Gate Nine says the river is normal. So we too say normal. # radio # route:60 # clock:2354
DIR: In her pocket, her hand closes on the tin whistle. # act:girl:hand_to_pocket # beat
+ [Play two notes # go:whistle]
    SOUND: A tin whistle. Two thin notes, somewhere close. # sfx:tin_whistle_faint
    MAMA RISI: Who is whistling on water at night? You want to call something? # look:risi:dark
    DIR: The child's hand goes to her pocket and stays there. # act:girl:hand_to_pocket # beat
+ [Leave it in the pocket # go:keep]
    DIR: She holds it, and does not play. # beat
-
DIR: Ahead, the fog. A wall across the water. It does not drift and it does not thin. # cam:bow # route:68 # sfx:engine_muffle
DAUDA: There it is. Same place as when I was a boy.
MAMA RISI: Fog that cannot move. Even the fog in this town is lazy.
SUNNY: The time is eleven fifty-eight, and Kelewe, let me tell you one thi— # radio # clock:2358
-> fog

// ---------------------------------------------------------------------
// Night 1's fog. The mark is the one the player made on night 1.
// ---------------------------------------------------------------------
=== fog ===
SOUND: The radio stops. No hiss. Nothing at all. # phase:fog # save:fog # radio:cut # do:enter_fog # route:72 # music:none
MAMA RISI: Every night, this same spot. That station needs a taller mast.
DAUDA: Your father used to open the book here. # look:dauda:ledger
DAUDA: Every night, inside the fog. He would look at all of us. Then one small mark.
TARI: A mark for what?
DAUDA: He never said. I was a ticket boy. I did not question captains.
DIR: The ledger, open on Tari's knee. Three fares. The pencil. # cam:ledger
{
- n01_mark == GIRL:
    DIR: A small mark beside the third fare. The child watches the pencil. # sfx:pencil # look:girl:ledger
    NENGI: You press too hard. It goes through the page.
    DIR: Tari turns the page. It has gone through. # act:tari:turn_page # beat
- n01_mark == RISI:
    DIR: A small mark beside her name. # sfx:pencil
    MAMA RISI: What are you writing about me there?
    TARI: Your waist.
    MAMA RISI: Write it well. It has suffered.
- n01_mark == DAUDA:
    DIR: A small mark beside his name. # sfx:pencil
    DAUDA: Me? I did not even pay.
    TARI: That's why.
- else:
    DIR: Tari closes the book on the pencil. # sfx:book_close
    DAUDA: Hm. Some nights he took his time too.
}
DIR: Nobody speaks. The engine sounds far off, as if it belongs to another boat. # cam:wide_fog # beat:long
+ [Listen # go:listen]
    SOUND: It does belong to another boat. A second engine, somewhere in the fog, keeping time. # sfx:engine_second_far # beat:long
    DIR: Nobody else on board turns a head. # cam:seats
+ [Count # go:count]
    DIR: Under the hood, the child's lips are moving. # act:girl:count_lips # cam:close:girl
-
NENGI: Ninety-nine. One hundred.
DIR: The fog ends like a curtain. The Far Shore lights are close. # do:leave_fog # route:88 # cam:bow
SUNNY: —and that is all the news there is. Sleep well, if you can. # radio:on # radio
MAMA RISI: Which news? He said nothing.
DAUDA: It's the mast. You said so yourself.
-> shore

// ---------------------------------------------------------------------
=== shore ===
DIR: The Far Shore landing. Wet concrete steps, one new lamp, the resort dark behind its fence. # phase:shore # save:shore # do:dock # route:100 # cam:landing
MAMA RISI: Thank God for land. Dauda, carry this basket. # act:risi:stand
DAUDA: I am not staff.
MAMA RISI: You did not pay. Carry.
{ n01_fish:
    DIR: She leaves a small newspaper parcel on the ledger. # act:risi:leave_fish # show:fish_parcel
    MAMA RISI: Don't thank me. It's the burnt one.
- else:
    MAMA RISI: Tomorrow, Tari. If your mouth behaves.
}
DAUDA: Ten minutes. Don't leave me in this place. # act:dauda:leave_with_basket
DIR: They go up the steps. The child has not moved from her seat. # cam:close:girl # beat
{ clue_knows_boat:
    DIR: She folds the blanket in three and puts it back in the locker. # act:girl:fold_blanket # show:blanket_folded
}
TARI: Mind the step. It's slippery.
NENGI: I know.
DIR: She gets off, then turns round. # act:girl:step_off # sfx:boots_squeak # act:girl:turn
* [You said you'd wait for me.]
    NENGI: You said you'd wait for me.
* [(Say nothing.) # silence]
    DIR: She nearly goes up the steps with it unsaid. Tari is already reaching for the rope. # beat:long
    NENGI: You said you'd wait for me.
-
TARI: I think you have the wrong boat.
NENGI: No. # act:girl:almost_smile
TARI: Wait for you where?
NENGI: Here.
DIR: She sits on the mooring post, facing the fog. Her boots do not reach the ground. # act:girl:sit_post # cam:landing
DAUDA: Tomorrow! They said come back tomorrow. Am I a debt collector or a calendar? # act:dauda:return
TARI: That child. We can't leave her here.
NENGI: Go. You'll be late.
TARI: Late for what?
DIR: She does not answer. # beat
DAUDA: She is not lost. Start the engine. # look:dauda:girl
TARI: You know her?
DAUDA: No. # look:dauda:water # beat
DIR: Patience pulls away. Tari grows small at the wheel, still looking back. Nengi does not wave. # do:cast_off # cam:shore_back # route:90
SOUND: A tin whistle over the water. Two thin notes. Then the engine covers it. # sfx:tin_whistle_far # act:girl:play_whistle
-> dawn

// ---------------------------------------------------------------------
// Not dawn. The Far Shore, a little after midnight. She waits, and the
// waiting never times out. The third "Wait" brings the second engine.
// ---------------------------------------------------------------------
=== dawn ===
DIR: The landing. One lamp. A child on a mooring post. The fog. # phase:dawn # save:dawn # cam:landing # music:none
-> hub

= hub
+ {not look_boots} [Her boots # hotspot:boots]
    -> look_boots
+ {not look_road} [The road behind her # hotspot:road]
    -> look_road
+ [Wait # go:wait]
    -> wait

= look_boots
DIR: New boots. Bought a size too big, to last. They still do not reach the ground. # look:girl:girl.boots # sfx:boots_squeak # beat
-> hub

= look_road
{
- ending == END_MORNING:
    DIR: Behind her, the road out. Home is the other way, across the water, with its lights on. # look:girl:road # cam:road_out
- ending == END_EVERYBODY_OUT:
    DIR: Behind her, up the road, the lights of the new houses. A whole hillside of them. # look:girl:road # cam:road_out
- else:
    DIR: Behind her, up the road, the lights of the new houses. She could count them. # look:girl:road # cam:road_out
}
DIR: Her mother thinks she is asleep. # beat
-> hub

= wait
{ wait > 2:
    -> second
}
{ wait == 1:
    NENGI: Three hundred and sixty-five. # act:girl:count_lips # beat:long
- else:
    SOUND: Water on the steps. The lamp, humming. Nothing else. # sfx:water_step # beat:long
}
-> hub

= second
SOUND: An engine, inside the fog. Not going away. Coming. # sfx:engine_second # beat:long
DIR: She stands up on the mooring post. # act:girl:stand_on_post # cam:close:girl
DIR: A lamp. Then a bow. Patience comes out of the fog, scratched from end to end, one lamp left. # show:patience_scratched # cam:wide_fog # route:88
DIR: Dauda is asleep in the third seat, mouth open, a bundle in his arms. # show:dauda_asleep # cam:seats
{ item_cap:
    DIR: Tari at the wheel, soaked, in Captain Preye's cap. Tari sees the boots first. # look:tari:girl.boots # cam:close:tari # beat:long
- else:
    DIR: Tari at the wheel, soaked to the skin. Tari sees the boots first. # look:tari:girl.boots # cam:close:tari # beat:long
}
TARI: Sorry. # beat
TARI: Am I late?
* [No.]
    NENGI: No. # act:girl:almost_smile
* [You owe me change.]
    NENGI: You owe me change.
    DIR: Tari laughs. In the third seat, Dauda does not even stir. # act:tari:laugh # beat
* [(Say nothing.) # silence]
    DIR: She steps down without help and puts her palm flat on the wood. # act:girl:board # act:girl:palm_on_wood # beat:long
    DIR: Tari breathes out, as after a whole crossing. # look:tari:girl
-
-> lastbeat

// ---------------------------------------------------------------------
=== lastbeat ===
SOUND: Behind them, deep in the fog, a third engine starts. # phase:lastbeat # save:lastbeat # sfx:engine_third # cam:wide_fog # beat
DIR: Tari turns round. In the third seat, Dauda's eyes are open. # look:tari:fog # act:dauda:wake
SOUND: Somebody is whistling. Five notes of an old tune. # sfx:preye_tune_five # beat:long
SOUND: Then the sixth. # sfx:preye_tune_sixth
DIR: Black. # cam:black
TITLE: The Last Ferry # card:next
-> END
