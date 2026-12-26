// =====================================================================
// NIGHT 1: EXACT CHANGE
// On board (fixed): Mama Risi, Dauda, the hooded girl.
// The girl breaks the rule: she is from next year. Nobody says so.
// Sets: n01_*, item_banknote, item_old_page, clue_note_date (ledger.ink),
//       clue_no_ticket, clue_knows_boat, dauda_bond (+1).
// Scores: none. Nothing on this night can help or hurt an ending.
// Second-play secrets: the tin whistle (crossing if smooth; always at the
// Far Shore), Dauda looking at her boots, "You press too hard",
// "Go. You'll be late."
// =====================================================================

INCLUDE state.ink
INCLUDE ledger.ink

~ begin_night(1)
-> recap

// ---------------------------------------------------------------------
// Night 1 has nothing to recap. A cold open on the radio, then the title.
// ---------------------------------------------------------------------
=== recap ===
SUNNY: ...and that was for everybody still awake in Kelewe. You people don't sleep. # phase:recap # save:recap # cam:black # radio:on # radio
SUNNY: Eleven thirty-five. If you are crossing tonight, Patience is the last boat. # radio
SUNNY: Tari does not wait. Ask anybody. # radio
TITLE: Exact Change # card:night
-> jetty

// ---------------------------------------------------------------------
=== jetty ===
DIR: The Old Jetty. One lamp. Patience at the end, engine ticking over. # phase:jetty # save:jetty # cam:jetty_wide # clock:2335 # route:0
DIR: Three people are waiting. Tari coils a rope and looks them over. # cam:over_tari
-> hub

= hub
+ {not look_dauda} [Dauda, at the ticket booth # hotspot:dauda]
    -> look_dauda
+ {not look_risi} [Mama Risi, on the bench # hotspot:risi]
    -> look_risi
+ {not look_girl} [The child at the end of the jetty # hotspot:girl]
    -> look_girl
+ [Ring the bell # hotspot:bell]
    -> boarding

= look_dauda
DIR: Dauda drags the booth shutter down, the cash tin under his arm. # look:tari:dauda # cam:close:dauda # sfx:shutter
DAUDA: Two tickets all night. Two! I should have been a pastor.
* [Two? I count three people.]
    TARI: Two? I count three people.
    DAUDA: Mama Risi. And me.
    TARI: You sold yourself a ticket.
    DAUDA: With discount.
    DAUDA: That small one never passed my window. I would remember. # look:dauda:girl
    ~ clue_no_ticket = true
    LEDGER: The child has no ticket. Dauda never saw her come. # clue:no_ticket # sfx:pencil
* [You're closing early.]
    TARI: You're closing early.
    DAUDA: I'm crossing with you. The resort owes the booth three weeks.
    TARI: At midnight.
    DAUDA: Debt does not sleep. Why should the debtor?
* [(Say nothing.) # silence]
    DIR: Tari goes on coiling the rope. # beat
    DAUDA: Fine. Don't greet me. I am only your oldest friend. # look:dauda:tari
- -> hub

= look_risi
DIR: Mama Risi on the bench, a covered basket on her knees. Up the bank, her shop lamp still burns. # look:tari:risi # cam:close:risi
MAMA RISI: Tari! Bring this boat closer. My legs have closed for today.
* [The boat is where it is, Mama.]
    TARI: The boat is where it is, Mama.
    MAMA RISI: Just like your father. The jetty must come to him.
* [What's in the basket?]
    TARI: What's in the basket?
    MAMA RISI: Fish, for the night people at the resort. They don't price. They just pay.
    TARI: And for the pilot?
    MAMA RISI: The pilot can smell it. Smelling is free.
* [(Say nothing.) # silence]
    DIR: Tari looks past her, at the lit shop. # look:tari:shop # beat
    MAMA RISI: Yes, I left the lamp. Let thief think I'm inside.
- -> hub

= look_girl
DIR: A child at the very end of the jetty, hood up. She faces the boat, not the water. # look:tari:girl # cam:close:girl
DIR: Stiff rubber boots, a size too big. They squeak when she shifts her feet. # look:tari:girl.boots # sfx:boots_squeak
* [Good evening.]
    TARI: Good evening.
    GIRL: Good evening. # act:girl:look_up
    DIR: She looks at Tari a moment too long. Then down at her boots. # beat
* [Are you crossing?]
    TARI: Are you crossing, or only looking?
    GIRL: Crossing.
    TARI: Who is with you?
    DIR: She shakes her head. # act:girl:shake_head # beat
* [(Say nothing.) # silence]
    DIR: Tari says nothing. The child does not seem to mind. # beat
    DIR: She touches the boat's rail with one finger, then takes the finger back. # act:girl:touch_rail
- -> hub

// ---------------------------------------------------------------------
=== boarding ===
~ n01_seat1 = RISI
~ n01_seat2 = DAUDA
~ n01_seat3 = GIRL
~ n01_carried = true
DIR: Tari rings the bell. Twice, the way it has always been rung. # phase:boarding # save:boarding # sfx:bell_twice # cam:seats
DAUDA: Three seats, three people. God is organised tonight. # act:dauda:board
MAMA RISI: God should organise this boat. My waist. # act:risi:board
TARI: The boat is older than your waist, Mama.
MAMA RISI: You see your mouth? No fish for you.
* [Sorry, Mama.]
    TARI: Sorry, Mama.
    MAMA RISI: Hm. We will see by the other side.
    ~ n01_fish = true
* [I'll survive.]
    TARI: I'll survive.
    MAMA RISI: Survive, then. # act:risi:hug_basket
* [(Say nothing.) # silence]
    DIR: Tari holds out a hand to help her down instead. # act:tari:offer_hand # beat
    MAMA RISI: Ehn. At least the hands have manners.
    ~ n01_fish = true
-
DIR: Tari tears her ticket in half. # act:tari:tear_ticket # sfx:ticket_tear
LEDGER: M. Risi. One ticket. One basket. # fare:risi # sfx:pencil
TARI: Dauda. Ticket.
DAUDA: I am the ticket.
LEDGER: Dauda. No ticket. Says he is the ticket. # fare:dauda # sfx:pencil
MAMA RISI: Dauda, you too are crossing? Who will sell ticket?
DAUDA: To who? The fish?
DIR: The child steps down without help and takes the third seat. # act:girl:board # sfx:boots_squeak # music:girl
DIR: She holds out a banknote with both hands. # act:girl:offer_note # cam:close:note
TARI: That's too much. You have smaller?
GIRL: No.
* [I can't change this.]
    TARI: I can't change this. Not tonight.
    GIRL: Don't change it.
    DIR: She puts it in Tari's hand and closes the fingers over it. # act:girl:press_note
* [Take the note.]
    DIR: Tari takes it. Stiff, like a page from a new exercise book. # act:tari:take_note # sfx:paper_crisp
    GIRL: Thank you. # act:girl:small_nod
* [(Say nothing.) # silence]
    DIR: Tari waits. So does she. # beat:long
    DIR: She lays the note on the open ledger herself and smooths it flat. # act:girl:lay_note # sfx:paper_crisp
-
~ item_banknote = true
LEDGER: Child, hooded. One new note. No change given. # fare:girl # item:banknote # sfx:pencil
TARI: You're travelling alone?
GIRL: Not really.
DIR: The engine starts. She puts her palm flat on the wood, as if to check that it is real. # sfx:engine_start # act:girl:palm_on_wood
MAMA RISI: Whose child is this?
DAUDA: ...Nobody's. Leave her. # look:dauda:girl.boots # cam:dauda_to_boots
-> crossing

// ---------------------------------------------------------------------
=== crossing ===
DIR: Patience leaves the jetty. Dark water, one lamp, the town lights sliding back. # phase:crossing # save:crossing # do:cast_off # route:5 # clock:2340 # cam:helm
SUNNY: This is Midnight Sunny on Radio Kelewe, keeping you company till the water sleeps. # radio # music:sunny
SUNNY: Eleven forty. One lamp is leaving the jetty. Captain Preye's child at the wheel. # radio
SUNNY: Drive well, Tari. # radio
MAMA RISI: He can see us?
DAUDA: He can see a lamp. The rest is mouth.
{ rough():
    MAMA RISI: Tari! Are you driving this boat, or is it driving you? # act:risi:grip_seat
    DAUDA: Leave the pilot. Water is not flat like your counter.
}
MAMA RISI: Twenty-six years I have fried fish on that shore. Now my best customers are across. # route:15
MAMA RISI: Resort people. Uniform, name tag, no time to cook. # losable
* [Then move the shop across.]
    TARI: Then move the shop across.
    MAMA RISI: And leave my corner? I was there before that jetty had a lamp.
    DAUDA: Before the lagoon had water. # losable
    MAMA RISI: Dauda, I will remember this when you are hungry. # losable
* [The resort is not even open.]
    TARI: The resort is not even open.
    MAMA RISI: Open or not, they are painting day and night. Paint makes people hungry.
* [(Say nothing.) # silence]
    DIR: Tari watches the water. # beat
    MAMA RISI: You see? You talk to this family, they are counting waves. # look:risi:tari
-
{ smooth():
    -> risi_opens
- else:
    -> risi_quiet
}

= risi_opens
MAMA RISI: He bought bread from me every night, you know. Captain Preye. # act:risi:soften # music:risi
MAMA RISI: Exact change. Always. That man hated to owe anybody.
* [He never told me that.]
    TARI: He never told me that.
    MAMA RISI: He never told anybody anything. That was his whole problem.
* [Did he owe anybody?]
    TARI: And did he? Owe anybody?
    MAMA RISI: Hm. # look:risi:dauda
    DIR: Dauda is suddenly very interested in the cash tin. # act:dauda:check_tin # beat
* [(Say nothing.) # silence]
    DIR: Tari keeps both hands on the wheel. # beat:long
    MAMA RISI: Sorry. Bread at midnight. Don't mind me. # look:risi:water
- -> radio_one

= risi_quiet
MAMA RISI: Abeg, hold this boat steady. My fish is dancing. # act:risi:hug_basket
DIR: She goes quiet and holds the basket with both arms. # beat
-> radio_one

= radio_one
SUNNY: Dedication time. Kunle says: Ifeoma, three days to go. # radio # route:30 # clock:2346
SUNNY: Ifeoma has not replied. Ifeoma, the whole lagoon is waiting. # radio
MAMA RISI: That girl has sense. Let her think.
DAUDA: Think what? The rice is already bought. # losable
-> dauda_talk

= dauda_talk
DIR: Dauda lays a hand on the engine box and feels it run. # act:dauda:hand_on_engine # route:40 # music:dauda
DAUDA: Listen to that. Twenty-two years, and it still coughs like him.
~ bond_dauda()
* [You miss him.]
    TARI: You miss him.
    DAUDA: I miss arguing with him. It is not the same thing.
    DAUDA: Anyway. The resort money. That is what I am thinking about.
* [It coughs because it's old.]
    TARI: It coughs because it is old. Like the two of you.
    DAUDA: Old? I am mature. Like palm wine.
    MAMA RISI: Palm wine that is mature is vinegar.
* [(Say nothing.) # silence]
    DIR: Tari listens to the engine. # beat:long
    DAUDA: Mm. You go quiet like him too. # look:dauda:tari
    DAUDA: It's fine. Somebody on this boat should be quiet.
    MAMA RISI: I heard that. # losable
- -> girl_talk

= girl_talk
DIR: The child sits very straight, hood up, watching Tari's hands on the wheel. # cam:close:girl # look:girl:tari.hands # route:50 # clock:2350
* [Are you cold?]
    TARI: Are you cold? There's a blanket under the—
    DIR: She has already lifted the seat locker. She did not look for the latch. # act:girl:open_locker # sfx:locker
    ~ clue_knows_boat = true
    ~ n01_kind_to_girl = true
    LEDGER: She knew where the blanket is kept. # clue:knows_boat # sfx:pencil
    MAMA RISI: Ah-ah. This one knows your boat.
    GIRL: Thank you.
* [What's your name?]
    TARI: What's your name?
    DIR: She looks at Dauda. Dauda looks at the water. # look:girl:dauda # look:dauda:water # beat
    GIRL: Not yet.
    MAMA RISI: Not yet? Is the name still coming by road?
* [(Say nothing.) # silence]
    DIR: Tari lets her be. # beat:long
    GIRL: You don't have to talk. I only like the engine. # act:girl:palm_on_wood
    ~ n01_kind_to_girl = true
- -> radio_two

= radio_two
SUNNY: Water report. Gate Nine says the river is normal. So we too say normal. # radio # route:60 # clock:2354
SUNNY: Now a word from Far Shore Resort. Opening soon. Where the sand is always dry. # radio
SUNNY: That one is paid advert. Don't quote me. # radio
DAUDA: They can pay for advert. They cannot pay Dauda. # losable
{ smooth():
    SOUND: A tin whistle. Two thin notes, somewhere close. # sfx:tin_whistle_faint
    MAMA RISI: Who is whistling on water at night? You want to call something? # look:risi:dark
    DIR: The child's hand goes to her pocket and stays there. # act:girl:hand_to_pocket # beat
}
DIR: Ahead, the fog. A wall across the water. It does not drift and it does not thin. # cam:bow # route:68 # sfx:engine_muffle
DAUDA: There it is. Same place as when I was a boy.
MAMA RISI: Fog that cannot move. Even the fog in this town is lazy.
SUNNY: The time is eleven fifty-eight, and Kelewe, let me tell you one thi— # radio # clock:2358
-> fog

// ---------------------------------------------------------------------
// The player has not been told any rule. Dauda remembers a habit; the
// ledger opens; the pencil is there. Any mark, or none, is fine.
// ---------------------------------------------------------------------
=== fog ===
SOUND: The radio stops. No hiss. Nothing at all. # phase:fog # save:fog # radio:cut # do:enter_fog # route:72 # music:none
MAMA RISI: Every night, this same spot. That station needs a taller mast.
DAUDA: Your father used to open the book here. # look:dauda:ledger
DAUDA: Every night, inside the fog. He would look at all of us. Then one small mark.
TARI: A mark for what?
DAUDA: He never said. I was a ticket boy. I did not question captains.
~ n01_father_marked = true
DIR: The ledger, open on Tari's knee. Three fares. The pencil. # do:open_ledger # cam:ledger
* [Mama Risi # mark:risi]
    ~ n01_mark = RISI
    DIR: A small mark beside her name. # sfx:pencil
    MAMA RISI: What are you writing about me there?
    TARI: Your waist.
    MAMA RISI: Write it well. It has suffered.
* [Dauda # mark:dauda]
    ~ n01_mark = DAUDA
    DIR: A small mark beside his name. # sfx:pencil
    DAUDA: Me? I did not even pay.
    TARI: That's why.
* [The child # mark:girl]
    ~ n01_mark = GIRL
    ~ n01_right = true
    DIR: A small mark beside the third fare. The child watches the pencil. # sfx:pencil # look:girl:ledger
    GIRL: You press too hard. It goes through the page.
    DIR: Tari turns the page. It has gone through. # act:tari:turn_page # beat
* [Leave the page as it is # mark:none]
    DIR: Tari closes the book on the pencil. # sfx:book_close
    DAUDA: Hm. Some nights he took his time too.
-
DIR: Nobody speaks. The engine sounds far off, as if it belongs to another boat. # cam:wide_fog # beat:long
DIR: Under the hood, the child's lips are moving. # act:girl:count_lips # cam:close:girl
GIRL: Ninety-nine. One hundred.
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
    DIR: The blanket is back in the locker, folded the way Tari folds it. # show:blanket_folded
}
TARI: Mind the step. It's slippery.
GIRL: I know.
DIR: She gets off, then turns round. # act:girl:step_off # sfx:boots_squeak # act:girl:turn
GIRL: You said you'd wait for me.
TARI: I think you have the wrong boat.
GIRL: No. # act:girl:almost_smile
* [Wait for you where?]
    TARI: Wait for you where?
    GIRL: Here.
* [Is somebody coming for you?]
    TARI: Is somebody coming for you?
    GIRL: Yes.
    TARI: When?
    GIRL: Soon. # beat
* [(Say nothing.) # silence]
    DIR: Tari has no answer. She nods, as if that is the right one. # act:girl:nod # beat:long
-
DIR: She sits on the mooring post, facing the fog. Her boots do not reach the ground. # act:girl:sit_post # cam:landing
DAUDA: Tomorrow! They said come back tomorrow. Am I a debt collector or a calendar? # act:dauda:return
TARI: That child. We can't leave her here.
GIRL: Go. You'll be late.
TARI: Late for what?
DIR: She does not answer. # beat
DAUDA: She is not lost. Start the engine. # look:dauda:girl
TARI: You know her?
DAUDA: No. # look:dauda:water # beat
DIR: Patience pulls away. The child grows small on the landing. She does not wave. # do:cast_off # cam:shore_back # route:90
SOUND: A tin whistle over the water. Two thin notes. Then the engine covers it. # sfx:tin_whistle_far
-> dawn

// ---------------------------------------------------------------------
=== dawn ===
DIR: The Old Jetty again. Every window dark. Tari and Dauda count the takings by torch. # phase:dawn # save:dawn # route:0 # clock:0340 # cam:booth
DAUDA: One ticket. One me. And this. # act:dauda:hold_note_to_light
DAUDA: Too clean. Money in Kelewe is never this clean.
{ clue_note_date:
    TARI: Look at the year on it.
    DIR: Dauda looks. He takes a long time. # look:dauda:banknote # beat:long
    DAUDA: Printer's mistake.
    TARI: You believe that?
    DAUDA: I believe I am tired.
- else:
    DIR: He turns it over, stops, and sets it down very gently on the ledger. # look:dauda:banknote # beat
    DAUDA: Look at it well before you sleep. That is all I will say.
}
DIR: The note lies on the open ledger. # do:open_ledger # cam:ledger
* [Keep the note # dawn:keep]
    ~ n01_dawn = N01_KEEP
    TARI: I'll keep it. She may come back for her change.
    DAUDA: She won't.
    TARI: You sound sure.
    DAUDA: I sound sleepy. Keep it in the book. Not in the tin.
* [Hand it in as a fake # dawn:hand_in]
    ~ n01_dawn = N01_HAND_IN
    TARI: It's a fake. Hand it in with the takings.
    DAUDA: A fake. # beat
    DAUDA: Fine. I will carry it to the bank people myself.
    DIR: He folds it into his shirt pocket. Not into the tin. # act:dauda:pocket_note
-
DAUDA: Sleep, Tari. Night is coming again.
-> lastbeat

// ---------------------------------------------------------------------
=== lastbeat ===
DIR: First grey light. Tari alone on Patience, closing the ledger. # phase:lastbeat # save:lastbeat # cam:helm_dawn # music:none
{ n01_dawn == N01_HAND_IN:
    DIR: Something is in the pocket inside the back cover. The note, pressed flat. # show:note_in_pocket # sfx:paper_crisp
    DIR: Up the jetty, Dauda locks the booth. He does not look round. # look:tari:dauda # sfx:shutter # beat
- else:
    DIR: Tari slides the note into the pocket inside the back cover. # act:tari:pocket_note # sfx:paper_crisp
}
DIR: There is something else in the pocket. A loose page, soft as cloth. # act:tari:draw_page # cam:ledger_close
~ item_old_page = true
LEDGER: M.V. Patience. Capt. Preye. Last boat. # hand:preye # item:old_page
DIR: Three names in his hand. A small pencil mark beside one of them. # beat
LEDGER: One fare too many again tonight. # hand:preye # beat:long
TITLE: Smoke # card:next
-> END
