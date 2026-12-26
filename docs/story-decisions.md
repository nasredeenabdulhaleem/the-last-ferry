# Story decisions: where the bible did not work in play

**Spoilers. This file gives away every night, all four endings and the last scene.**

`docs/story.md` (the bible) is untouched. This is the list of places where the writers could not follow it as written, or had to invent something it does not say. Each entry has four lines: what the bible says, what went wrong in play, what the story does now, and where to edit if you want it another way.

Language and culture questions (Pidgin, customs, plausible details) are not here. They are in `story/CHECK.md`.

If you change a route to a score, also change `story/check/scoring-model.mjs` and run it, then `npm run story:check`.

---

## A. The whole game

### 1. Why Dauda crosses on night 1
- **Bible:** Dauda is one of the three fares on night 1. No reason given.
- **Problem:** He sells the tickets. A ticket seller who rides his own last boat needs a reason, or the player wonders.
- **Now:** "The resort owes the booth three weeks." He goes to collect, and comes back with "They said come back tomorrow." The debt runs on: paid half on night 2, back to three weeks by night 8.
- **To change:** `night01.ink` jetty (`look_dauda`) and shore; `night02.ink` `look_dauda`; `night08.ink` `look_dauda` and dawn.

### 2. How the player learns to mark a fare
- **Bible:** In the fog the player marks who is from tomorrow.
- **Problem:** On night 1 nobody can tell the player a rule without explaining the game.
- **Now:** Dauda remembers a habit: "Your father used to open the book here... Then one small mark." The ledger opens with a pencil. Any mark, or none, is accepted on every night, and no score depends on it.
- **To change:** `night01.ink` `fog`. The "right mark never gates anything" rule is in `story/README.md`, "Scores and endings", point 4.

### 3. Four invented jetty regulars
- **Bible:** One passenger from tomorrow each night, and the named cast.
- **Problem:** Three seats mean nothing unless more than three people are waiting.
- **Now:** Papa Ebi (fisherman), Corper Zainab (teacher), Felix (resort guard), Tonye (17, his uncle's boat). Ordinary, never from tomorrow. Each matters once: Felix knows the balcony on night 8, Ebi has a boat and Zainab the school keys on night 10, Tonye is a second boat on nights 10 and 12. On night 12 Felix holds the order at the gate.
- **To change:** `story/README.md`, "Jetty regulars"; ids in `story/state.ink` section 3. Removing one means rewriting every jetty.

### 4. "Hand it in as a fake" goes to Dauda
- **Bible:** Night 1 before dawn: keep the note, or hand it in as a fake.
- **Problem:** Hand it in to whom, at half past three?
- **Now:** Tari gives it to Dauda, who says he will carry it "to the bank people". The note stays examinable all game either way (the last night needs it).
- **To change:** `night01.ink` `dawn`.

### 5. The year on the banknote
- **Bible:** The note carries next year's date.
- **Problem:** Naming a real currency or a year dates the game and invites checking.
- **Now:** An invented note. "Small print in the corner: the year it was printed." The ledger says "Year on the note is next year's." No number is ever shown in text; the picture must show one.
- **To change:** `story/ledger.ink` `examine_banknote`.

### 6. Old proof: how the old ledger is earned
- **Bible:** The old ledger is one of the four proofs.
- **Problem:** A book in a locker proves nothing until somebody who counts sees it.
- **Now:** `proof_ledger` is earned by showing it to somebody: Halima on night 6, Sunny on night 7, Dauda on night 9, or by asking tomorrow's Tari "What did my father count?" on night 11.
- **To change:** route table in `story/README.md`; the "Show ... the old ledger" replies in `night06.ink`, `night07.ink`, `night09.ink`; `q_father` in `night11.ink`.

### 7. Boma's proof comes in two strengths
- **Bible:** Night 5: photographs (strong proof, costs her the job) or the log (some proof, she keeps it).
- **Problem:** A yes/no proof flag cannot hold "some".
- **Now:** `boma_evidence` is 0, 1 or 2. Photographs give 2, the log 1, and 1 is enough to count as a proof. More can be added on night 6 (send Halima to her) and night 10 (seat her).
- **To change:** `add_evidence()` and `proof()` in `story/state.ink`.

### 8. Somebody must always be able to reach the gate
- **Bible:** Morning needs Boma or Halima able to reach the gate.
- **Problem:** Two early choices (photographs on night 5, hiding the report on night 6) could remove both women for good. One choice would then lock the best ending.
- **Now:** Several ways back: night 8's watch gives a sacked Boma her post; seating Boma or Nengi on night 10 sends her anyway; a night 11 question does the same; Halima returns if proof reaches 3 or if Ifeoma left town on night 3 and carried word out.
- **To change:** `gate_reachable()`, `halima_may_return()` in `story/state.ink`; the last row of the route table in `story/README.md`.

### 9. Dauda's trust has a slow second road
- **Bible:** Night 9: make him tell (costs the friendship) or trust him.
- **Problem:** One choice on one night decided a whole trust point.
- **Now:** `dauda_bond` counts small kindnesses to him, one chance a night on nights 1 to 8. With 3 or more, even "make him tell" keeps his trust. Night 11's "go and sit with Dauda" is the catch-up.
- **To change:** `bond_dauda()` in `story/state.ink`; `night09.ink` `dawn`.

### 10. Night 11: the actions and the questions
- **Bible:** Tari meets tomorrow's Tari, who answers three questions.
- **Problem:** The bible does not list the questions or a before-dawn action.
- **Now:** Six questions, any three: my father, the gate, Wariso, Dauda, the child, the end. Three can repair a missing proof or the gate. Before dawn: sit with Dauda (trust), ready the boat (one more trip on night 12), or sleep (nothing changes; Tari is less tired).
- **To change:** `night11.ink` `fog` (the `# ask:` choices) and `dawn`.

### 11. The water has a table
- **Bible:** The water rises through the game. Night 3: third step tomorrow, first tonight.
- **Problem:** Six writers needed the same number each night.
- **Now:** `water_for(night)`: nights 1 to 3 the first step, 4 and 5 the third, 6 and 7 the fourth, 8 the fifth, 9 the sixth (storm), 10 the fifth, 11 the sixth, 12 the seventh. Fixed by the calendar, never by choices.
- **To change:** `water_for()` in `story/state.ink`, and the lines that name a step (search "step" in each night).

### 12. The wedding date
- **Bible:** Night 3's Kunle comes from "tomorrow" in a wedding suit.
- **Problem:** The radio dedications needed a countdown from night 1.
- **Now:** The wedding is the day after night 3. Sunny counts "three days to go" (night 1), "two days" (night 2). Night 7 says "three days married", night 10 "one week".
- **To change:** the dedications in `night01.ink`, `night02.ink`, `night07.ink`; `look_couple` in `night10.ink`.

### 13. Nengi rides on the engine box
- **Bible:** Night 4: Nengi crosses with Nurse Ese.
- **Problem:** Three seats, and the night's choice is who gets them. A child cannot take one, and cannot be left.
- **Now:** She pays in small coins and sits on the engine box, on night 4 and again all through night 12. She is never a seat choice.
- **To change:** `night04.ink` `boarding`; `night12.ink`.

### 14. The station has a name
- **Bible:** Names only Midnight Sunny.
- **Problem:** He needs a sign-on.
- **Now:** "Radio Kelewe". The stranger who replaces him says "Radio Kelewa" every time, and gets other names wrong ("the ferry Patient", "one Terry").
- **To change:** search `Kelewa` in `story/`.

---

## B. Night by night

### Night 3: two dawns
- **Bible:** Before dawn at the Old Jetty.
- **Problem:** If Ifeoma crossed, she is on the Far Shore with a bus at five; the talk has to happen there.
- **Now:** The before-dawn scene is at the Far Shore landing if she crossed, at the Old Jetty if she did not.
- **To change:** `night03.ink` `dawn` (`dawn_far`, `dawn_near`).

### Night 3: the suit is his own
- **Bible:** "A muddy wedding suit."
- **Problem:** Night 7's writer made it a suit hired by the day; night 3 had it sewn by a tailor.
- **Now:** Sewn, and not yet paid for. On night 7 he carries it across because the tailor wants "money or suit by morning".
- **To change:** `night07.ink` `seen_kunle`, `kunle_talk`.

### Nights 4 and 5: the dawn is not at the Old Jetty
- **Bible:** Before dawn at the Old Jetty.
- **Problem:** Night 4's action is on the gate road (carry her over, warn Boma, or keep her). Night 5's is at Gate Nine with Boma.
- **Now:** Both dawns are on the Far Shore side and come home afterwards. The engine is told where by `# route` and `# cam`.
- **To change:** `night04.ink` and `night05.ink`, `dawn`.

### Night 4: the gate-lamp signal
- **Bible:** Not there.
- **Problem:** Nengi needed a way to know her mother is at the gate, and night 5 a way to show Boma is still on shift.
- **Now:** Boma blinks the gate lamp twice at ten to twelve ("Two means come. One means go back."). It returns on nights 5 and 12.
- **To change:** `night04.ink` `crossing` (search "Two means come"); `night05.ink` `crossing`.

### Night 5: Captain Preye's handwriting
- **Bible:** "Eleven strange fares in a row. The twelfth line is blank."
- **Problem:** A page has to say something.
- **Now:** Invented entries in his hand: "One fare too many. I did not see him board." ... "This one knew my name." ... "I know this one." Then "12." and nothing. "I know this one" hints at who his eleventh was. Cut it if that is too much.
- **To change:** `night05.ink` `lastbeat`; `story/ledger.ink` `examine_old_page`; `story/ledger/n05.ink`.

### Night 5: where the old ledger was
- **Bible:** Does not say.
- **Now:** Dauda kept it under the ticket rolls for 22 years and hands it over before light.
- **To change:** `night05.ink`, end of `dawn`.

### Night 5: the Water Authority
- **Bible:** Boma "has been told to keep quiet".
- **Problem:** Told by whom?
- **Now:** An invented "Water Authority" with an office on the resort road. On night 12 Felix stands at the gate holding the order to keep it shut.
- **To change:** `night05.ink` `crossing`; `night12.ink` `crossing.gate`.

### Night 6: tomorrow's Halima has to come back
- **Bible:** The last beat needs her looking at the date on a ticket after the crossing.
- **Problem:** She got off at the Far Shore.
- **Now:** No car is waiting for her (it was ordered for tomorrow), so she rides back. Or she never left the bench. Either way she is at the Old Jetty before dawn.
- **To change:** `night06.ink` `shore`, `dawn`.

### Night 6: the date on the ticket
- **Bible:** "Looks at the date on the ticket."
- **Problem:** The story never names a date.
- **Now:** Dauda date-stamps every ticket. Hers is stamped tomorrow. Tari gives her a receipt off tonight's roll; she lays the two side by side.
- **To change:** `night06.ink` `lastbeat`.

### Night 6: the two Halimas can see each other
- **Bible:** Seat one or both.
- **Problem:** "Both" needed something to play.
- **Now:** Three moments in the crossing where a reply (or a rough ride, if they sit side by side) lets one turn round. Two slips and they see each other. It is not a failure: tonight's Halima believes sooner; tomorrow's goes silent until the trip home.
- **To change:** `night06.ink` `crossing`; `n06_saw_each_other` in `story/state.ink`.

### Night 7: when Sunny was taken off the air
- **Bible:** "Taken off the air for asking about the gate."
- **Problem:** If it has already happened, tonight's radio is silent.
- **Now:** Tonight's Sunny asks the question on air during the crossing. Tomorrow's Sunny, in the boat, is the man who was "rested" for it. The player hears the cause from one and the result from the other.
- **To change:** `night07.ink` `crossing`.

### Night 7: the recorder and the transmitter
- **Bible:** Night 8 needs a way to record Wariso; night 7 offers "the old transmitter".
- **Now:** On night 8 Dauda brings a small recorder "from Sunny" at the top of the jetty. The transmitter is hidden under *Patience*'s stern boards on night 7.
- **Left open:** Later lines have Sunny's "small machine" talking "under a bucket" (nights 10, 11). The ledger now says somebody fetches it each dusk and returns it each dawn. If you want one clear hiding place, pick one.
- **To change:** `story/ledger/n07.ink`; `look_sunny` in `night10.ink`; recap of `night11.ink`.

### Night 8: there are two Warisos in view
- **Bible:** Wariso from tomorrow, soaked.
- **Now:** Tonight's Wariso is on his balcony across the water, receiving the watch the soaked one offers for a seat. Felix, his guard, sees both. Wariso from tomorrow believes he is dreaming.
- **To change:** `night08.ink` `crossing` (`balcony`), `dawn`.

### Night 9: the storm turns the ride rule round
- **Bible / contract:** A smooth ride opens people up; rough loses jokes.
- **Problem:** In a storm almost every player rides rough.
- **Now:** Rough is the fully written branch. What matters is said in gaps between gusts and can never be lost. Smooth earns one extra memory from Dauda that no later night needs. The fog is flat calm.
- **To change:** `night09.ink` `crossing`.

### Night 9 and 10: the promise
- **Bible:** Dauda refuses to talk "because tomorrow's Tari made him promise".
- **Problem:** Then night 10's Tari has to ask for that promise before the crossing, or the loop does not close.
- **Now:** On night 10's jetty, one of the replies to Dauda is "Promise me something." It is a choice; a player who does not take it leaves the loop open.
- **To change:** `night10.ink` `seen_dauda`. Make the four lines unconditional there if you want it always closed.

### Night 10: three dawn actions, each with a bill
- **Bible:** Organise the boats, open the school, or carry Blessing to the clinic.
- **Now:** Boats: Papa Ebi loses a day's fishing. School: Zainab risks her posting and her certificate. Clinic: Ese gets a patient and no second nurse.
- **To change:** `night10.ink` `dawn`.

### Night 10: the catch-up night
- **Bible:** Dozens waiting, three seats.
- **Now:** Each seat mends one thing: Risi, the couple, Nengi, Sunny (trust); Boma (evidence); Wariso (proof, if he saw the watch). This is by design, so that no single earlier night locks an ending.
- **To change:** `night10.ink` `boarding`; the "Catch-up" column of the route table.

### Night 10 and 11: the baby
- **Bible:** Blessing from tomorrow, with a newborn.
- **Now:** A boy, born at four in the afternoon on the day of night 11, during a power cut, at the clinic. The clue is a paper wristband cut down to fit. Night 12's writer had a girl; the edit made him a boy everywhere.
- **To change:** search "son", "boy" in `night10.ink`, `night11.ink`, `night12.ink`.

### Night 11: tomorrow's Tari can be put off the boat
- **Bible:** The third seat is already taken.
- **Problem:** The contract lets the player leave any passenger from tomorrow behind.
- **Now:** The passenger starts in seat 3. The player may ask them to get down; the three questions are then asked on the jetty before dawn.
- **To change:** `night11.ink` `jetty` (`seen_tari2`).

### Night 11: neither Tari is he or she
- **Now:** In stage directions the one from tomorrow is "the passenger" or "the other one". Others say "that one", "your friend". The second-play secret: they are wearing Captain Preye's cap.

---

## C. Night 12 and the last scene

### Trips between 11:40 and 11:58
- **Bible:** "Trip after trip through rising water."
- **Problem:** The lagoon is an hour wide.
- **Now:** The wheelhouse clock stays at 11:40 until Tari turns back, then ticks once to 11:58. Nengi: "Your clock is wrong." Nobody explains it.
- **To change:** `# clock` tags in `night12.ink`.

### "The answer is in the ledger"
- **Bible:** The player stands on the empty jetty until they understand.
- **Problem:** A player may never open the ledger, and would stand there for ever.
- **Now:** Two ways forward. Look again at the night-1 banknote (the ledger is a thing to look at on the jetty, with the note showing). Or ring the bell and wait. Only the first opens the true last scene.
- **To change:** `night12.ink` `jetty`.

### Leaving alone
- **Bible:** The Empty Jetty: "the player chooses to leave alone".
- **Problem:** Nobody leaves a child who has just run to them.
- **Now:** Offered only before she comes, only after the bell, and it takes two choices. Once the note has been looked at it is refused.
- **To change:** `night12.ink` `jetty.leave`.

### No seats on night 12
- **Bible:** Three Seats: "Tari saves who they can."
- **Now:** No seat choice and no seat variables. Who comes, which boats help and which doors stay shut all follow from the trust and proof already earned.
- **To change:** `night12.ink` `boarding`, `crossing`.

### Morning is decided on stage, at the gate
- **Now:** Felix holds the order not to open. In turn: nobody may touch the wheel (gate not reachable); or he reads the proof and it is not enough; or he unlocks it and there are too few hands; or it opens.
- **To change:** `night12.ink` `crossing.gate`. The conditions themselves are `ending_now()` in `story/state.ink`.

### Why Tari goes back at 11:58
- **Now:** Dauda gives his own place away twice. Tari goes back for him. The last scene's Dauda, asleep in the third seat, is the answer.

### The promise is a choice
- **Now:** One of three replies at the last landing. A timed-out choice is silence, so the true last scene has to be chosen: look again at the note, and make the promise.
- **To change:** `night12.ink` `crossing.far_last`; `epilogue_open()` in `story/state.ink`.

### The five-note tune
- **Bible:** The last sound is a whistle.
- **Problem:** It had nothing to answer.
- **Now:** Invented. Tari whistles five notes of a tune and cannot find the sixth. In the last scene the whistle from the fog gives five, then the sixth.
- **To change:** search "five notes" in `night12.ink` and `epilogue.ink`.

### The Empty Jetty's last picture
- **Now:** Boots and a tin whistle far behind the boat, and somebody small at the end of the jetty. Too strong? Your call.
- **To change:** `night12.ink`, the `alone` stitches.

### The last scene: how she gets onto night 1's jetty
- **Bible:** "She walks down the jetty."
- **Problem:** Night 1's Dauda says "That small one never passed my window."
- **Now:** She walks into the fog on her own jetty, a year on, counting to a hundred, and comes out at the end of night 1's.
- **To change:** `epilogue.ink` `jetty.walk`.

### The last scene replays more than the end of night 1
- **Now:** Jetty, boarding, a shortened crossing, the fog (with the player's own night-1 mark), the shore: about ten minutes, from her seat. The crossing is the part to cut if it drags.
- **Two branches night 1 did not save:** what Tari first said to the child, and Tari's answer to "You said you'd wait for me." The last scene uses "Good evening." and "Wait for you where?".
- **A reply after "Am I late?"** ("No." / "You owe me change." / silence). The bible goes straight to the third engine. Easy to cut: `epilogue.ink` `dawn.second`.

---

## D. Decisions made in the story edit

These were taken when the twelve nights were joined. Each is a judgment; reverse any of them.

- **Length.** Nights 2 to 12 were cut from 12–15 minutes to about 11–12 for a player who looks at everybody once. The cuts were to the regulars: their reply sets became fixed lines. On nights 6, 7 and 8 Dauda's jetty look also lost its reply set (his bond still rises). On night 4 three small reply sets with Nengi became fixed lines, so the gate-lamp signal is now always heard. Night 12 is still about 14 minutes; going lower means dropping the low-street trip (Blessing, Mama Risi's key), or shortening the empty jetty.
- **Night 12, who names the baby.** The reply set was cut; Nengi now says "Call him after the boat."
- **Dauda's alibi.** Night 10's radio said "Dauda says he was in bed." Night 9 had him tying down boats, so it now says "tying boats".
- **Sunny's looks and years.** Night 7's small man in a cardigan, fourteen years on air, everywhere.
- **Zainab's class.** Forty children, every night.
- **Captain Preye's cap** hangs on the hook by the wheel from night 9 and never dries.
- **Sunny pays a promise.** If he waited for proof on night 7 and was trusted by night 9, he says "Tomorrow I read it to you." Night 10's recap now says he did.
- **"Twelve years"** at the wheel (night 11) was a guess the bible does not support. The number is gone.
- **Two theme-stating lines** were cut from night 8 (Papa Ebi) and one fog-explaining line from night 6.
