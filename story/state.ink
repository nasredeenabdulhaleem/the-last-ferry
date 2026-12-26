// =====================================================================
// THE LAST FERRY: story state
// The ONE place for every named story value. Every night file starts with
//     INCLUDE state.ink
//     INCLUDE ledger.ink
// The variable names and types in this file ARE the save schema: the engine
// copies every global from the save into each night's story at start, and
// back out at every save point. Read story/README.md ("State and saves")
// before changing anything here.
//
// Rules for this file
//   * Only int and bool variables. No strings, lists or divert targets.
//   * Never rename, remove or retype a variable. Add new ones only at the
//     bottom, under "ADDED LATER", with a default that means "nothing yet".
//   * Ink is the only writer of story state. The engine writes only the
//     variables in section 1 (ENGINE INPUTS).
//   * Every comment says: meaning | who sets it | what reads it.
// =====================================================================

// Bump only when an existing variable changes name, type or meaning.
// Adding a variable does NOT need a bump (old saves simply get its default).
// set: nobody at run time | read: engine save loader
VAR story_schema = 1

// ---------------------------------------------------------------------
// 1. ENGINE INPUTS (the only story variables the engine may write)
// ---------------------------------------------------------------------

CONST ROUGH = 0
CONST SMOOTH = 1

// How the boat is riding right now. The engine sets it before every
// Continue() during the crossing, with hysteresis so it does not flicker.
// Outside the crossing it is SMOOTH.
// set: engine | read: any crossing or fog line through smooth() / rough()
VAR ride = SMOOTH

// How the whole crossing went. The engine sets it once, when it sees
// "# phase:fog": SMOOTH if at least half the crossing was smooth.
// set: engine | read: fog, shore and dawn of the SAME night (flavour only).
// begin_night() puts it back to SMOOTH, and no recap reads it: nothing in
// the story needs last night's ride. (If one ever does, add ride_last
// under ADDED LATER and copy it in begin_night() before the reset.)
VAR ride_overall = SMOOTH

// ---------------------------------------------------------------------
// 2. WHERE WE ARE
// ---------------------------------------------------------------------

// The night being played, 1 to 12. 13 = the epilogue.
// set: begin_night() at the top of each night file | read: everything
VAR night = 1

// ---------------------------------------------------------------------
// 3. PEOPLE (ids used by seats, marks and choice tags)
//    The lower-case tag id of a person is in the comment. Use exactly it
//    in # act, # look, # music, hotspot, seat and mark tags.
// ---------------------------------------------------------------------

CONST NOBODY = 0
CONST RISI = 1        // risi      Mama Risi
CONST DAUDA = 2       // dauda     Dauda
CONST GIRL = 3        // girl      the hooded girl of night 1 (Nengi, aged 10)
CONST NENGI = 4       // nengi     Nengi, aged 9, nights 4 to 12
CONST KUNLE = 5       // kunle     tonight's Kunle
CONST KUNLE2 = 6      // kunle2    Kunle from tomorrow (muddy suit, night 3)
CONST IFEOMA = 7      // ifeoma    Ifeoma
CONST ESE = 8         // ese       Nurse Ese
CONST BOMA = 9        // boma      Boma
CONST HALIMA = 10     // halima    tonight's Halima
CONST HALIMA2 = 11    // halima2   Halima from tomorrow (night 6)
CONST SUNNY = 12      // sunny     Midnight Sunny (a voice only until night 7)
CONST WARISO = 13     // wariso    Mr Wariso (from tomorrow on night 8)
CONST BLESSING = 14   // blessing  tonight's Blessing, pregnant
CONST BLESSING2 = 15  // blessing2 Blessing from tomorrow, with the newborn
CONST TARI2 = 16      // tari2     Tari from tomorrow (night 11)
// Jetty regulars: the people who fill the bench so that there is a real
// choice of seats. Not in the bible's table; see README "Jetty regulars".
CONST EBI = 17        // ebi       Papa Ebi, old fisherman, sells his catch across
CONST ZAINAB = 18     // zainab    Corper Zainab, teaches at the school on the hill
CONST FELIX = 19      // felix     Felix, night guard at the resort
CONST TONYE = 20      // tonye     Tonye, 17, runs his uncle's small boat by day

// ---------------------------------------------------------------------
// 4. THE TWO HIDDEN SCORES
//    Never store the totals. Use proof(), trust(), gate_reachable().
//    A score flag is only ever set to true. Nothing sets one back to false.
//    Each flag has at least two routes on different nights (README table).
// ---------------------------------------------------------------------

// PROOF, 0 to 4.
// How strong Boma's evidence is: 0 none, 1 the gate log, 2 photographs.
// Counts as one Proof when it is 1 or more.
// set: night 5 dawn (photos 2, log 1), night 6 dawn SEND (+1), night 10
//      (seat Boma, +1) | read: proof(), nights 6 to 12
VAR boma_evidence = 0
// Halima's report can be read by people who matter.
// set: night 6 dawn HIDE; night 7 dawn WARN_NOW (he reads it on air); top of
//      night 10's jetty if town_wedding is WED_LEFT (Ifeoma carries it out)
// read: proof(), nights 7 to 12
VAR proof_halima = false
// Wariso has admitted the order, on record or in his own hand.
// set: night 8 dawn RECORD; night 10 if wariso_state is SHAKEN and he is
//      seated; night 11 question Q_WARISO if wariso_state is SHAKEN
// read: proof(), nights 9 to 12
VAR proof_wariso = false
// Somebody else has seen what Captain Preye's old ledger counts.
// set: night 6 (show Halima), night 7 (show Sunny), night 9 (show Dauda),
//      night 11 question Q_FATHER | read: proof(), nights 7 to 12
VAR proof_ledger = false

// TRUST, 0 to 5. "Will leave when Tari says leave."
// set: night 2 dawn WARN; night 5 (give back the burned key); night 10 (seat her)
VAR trust_risi = false
// set: night 3 dawn LETTER or WAIT; night 7 (seat Kunle); night 10 (seat either)
VAR trust_couple = false
// Boma and Nengi.
// set: night 4 dawn (any of the three); night 5 dawn PHOTOS or LOG; night 10
//      (seat Nengi)
VAR trust_gate = false
// set: night 7 dawn WARN_NOW or TRANSMITTER; top of night 9's jetty if
//      night 7 was WAIT and proof() is 2 or more; night 10 (seat Sunny)
VAR trust_sunny = false
// set: night 9 dawn TRUST_SELF; night 9 dawn TELL if dauda_bond is 3 or more;
//      night 11 dawn (mend it)
VAR trust_dauda = false

// Small moments with Dauda, 0 and up. At most +1 a night, through
// bond_dauda(). Nights 1 to 8 must each offer at least one chance.
// set: bond_dauda() | read: night 9 dawn, flavour anywhere
VAR dauda_bond = 0
// The last night dauda_bond went up (keeps it to +1 a night).
// set: bond_dauda() | read: bond_dauda()
VAR dauda_bond_night = 0

// WHO CAN REACH THE GATE
CONST BOMA_OPERATOR = 0   // still night operator at Gate Nine
CONST BOMA_SACKED = 1     // sacked (night 5 PHOTOS)
CONST BOMA_KEYS = 2       // kept quiet, trusted with the keys (night 5 QUIET)
// set: night 5 dawn; night 8 dawn WATCH turns SACKED back to OPERATOR
// read: gate_reachable(), nights 6 to 12
VAR boma_job = BOMA_OPERATOR
// Sacked or not, Boma will go to the gate when Tari asks.
// set: night 10 (seat Boma or Nengi) or night 11 question Q_GATE, and only
//      if trust_gate is true | read: gate_reachable()
VAR boma_goes_anyway = false
CONST HALIMA_NOT_YET = 0  // has not arrived (before night 6)
CONST HALIMA_IN_TOWN = 1  // stayed in Kelewe (night 6 WARN or SEND)
CONST HALIMA_RECALLED = 2 // called back to the capital (night 6 HIDE, or nothing)
CONST HALIMA_RETURNED = 3 // came back with authority
// set: night 6 dawn; RECALLED becomes RETURNED at the top of night 10's
//      jetty when town_wedding is WED_LEFT, and at the end of night 10 and
//      of night 11 when proof() is 3 or more (call halima_may_return())
// read: gate_reachable(), nights 7 to 12
VAR halima_state = HALIMA_NOT_YET

// ---------------------------------------------------------------------
// 5. THE TOWN: state the picture shows
//    The engine reads these at the start of every night and whenever they
//    change (it observes them). The story reads the same variables: there
//    is no second copy of any of this.
// ---------------------------------------------------------------------

CONST SHOP_LIT = 0     // Mama Risi's shop lamp glows on the shore
CONST SHOP_BURNED = 1  // a gap in the lights
// set: night 2 dawn | read: picture, recap, nights 3 to 12
VAR town_shop = SHOP_LIT
// The shop was saved, so Mama Risi kept the lease and lives by the water.
// On night 12 she has to be fetched. (The cost of saving the shop.)
// set: night 2 dawn (WARN or STOVE) | read: nights 10 and 12
VAR risi_by_water = false

// Jetty steps under water, 1 to 7. Fixed by the night, not by choices.
// set: begin_night() from water_for() | read: picture, night 3 last beat
VAR town_water = 1

CONST RADIO_SUNNY = 0      // Midnight Sunny on Radio Kelewe
CONST RADIO_STRANGER = 1   // a stiff stranger who gets details wrong
CONST RADIO_PIRATE = 2     // Sunny on the hidden transmitter, thin and hissy
// set: night 7 dawn | read: picture, every recap from night 8
VAR town_radio = RADIO_SUNNY

CONST WED_NOT_YET = 0
CONST WED_MARRIED = 1     // night 3 LETTER: bunting and lights at the hall
CONST WED_POSTPONED = 2   // night 3 WAIT
CONST WED_LEFT = 3        // night 3 NOTHING: Ifeoma took the road out
// set: night 3 dawn | read: picture, recap, nights 4 to 12.
// WED_LEFT means Ifeoma is help from outside later.
VAR town_wedding = WED_NOT_YET

CONST NENGI_FINE = 0
CONST NENGI_CLINIC = 1     // night 4 nothing done: in the clinic nights 5 to 7
CONST NENGI_RECOVERED = 2  // out of the clinic from night 8
// set: night 4 dawn; night 8 begin (CLINIC becomes RECOVERED)
// read: picture (clinic window lit late), nights 5 to 12
VAR town_nengi = NENGI_FINE

CONST RESORT_BUILDING = 0  // work lights, scaffolding
CONST RESORT_PARTY = 1     // night 8: balcony lit, the toast
CONST RESORT_FLOODED = 2   // from night 9: the lobby dark, "the small one"
// set: begin of nights 8 and 9 | read: picture
VAR town_resort = RESORT_BUILDING

// Night 10 before dawn. Each is a light on the water or the hill on night 12.
// set: night 10 dawn | read: picture, night 12, endings
VAR town_boats = false     // boats gathered at the Old Jetty
VAR town_school = false    // the school on high ground is open and lit
VAR town_clinic = false    // Blessing is at the clinic, not at home

// How many people wait at the jetty: 0 empty, 1 the usual few, 2 dozens.
// set: begin_night() (2 on night 10, 0 on night 12) | read: picture
VAR town_crowd = 1

// ---------------------------------------------------------------------
// 6. LEDGER OBJECTS
//    true = it is in the ledger and can be examined (ledger.ink).
//    Objects never leave the ledger once in, unless the comment says so.
// ---------------------------------------------------------------------

// Night 1. The girl's new banknote, dated next year. Stays all game.
// Examined again on night 12 it sets looked_again_note.
VAR item_banknote = false
// Night 1 last beat. A loose page in Captain Preye's hand.
VAR item_old_page = false
// Night 2 last beat. Mama Risi's burned key, left on the seat.
// Leaves the ledger if it is given back to her on night 5.
VAR item_burned_key = false
// Night 3. Kunle's letter. In the ledger only if it was NOT given to Ifeoma.
VAR item_letter = false
// Night 4. Nengi's small coins, kept apart from the takings.
VAR item_coins = false
// Night 5 dawn PHOTOS. Boma's photographs, hidden on the boat.
VAR item_photos = false
// Night 5 dawn LOG. The copied page of the gate log.
VAR item_gate_log = false
// Night 5 last beat. Captain Preye's old ledger, the whole book.
VAR item_old_ledger = false
// Night 6. The ticket tomorrow's Halima read the date on.
VAR item_ticket = false
// Night 6 dawn HIDE. The copy of Halima's report.
VAR item_report = false
// Night 7. Sunny's note of when the water rises.
VAR item_sunny_note = false
// Night 7 dawn TRANSMITTER. The spare transmitter, hidden on the boat.
VAR item_transmitter = false
// Night 8. Wariso's watch, offered for a seat.
// Leaves the ledger on night 8 dawn WATCH (shown to tonight's Wariso).
VAR item_watch = false
// Night 8 dawn RECORD. What he admitted, on Sunny's small recorder.
VAR item_recording = false
// Night 9 last beat. Captain Preye's cap, still wet.
VAR item_cap = false
// Night 10. The newborn's clinic wristband, dated tomorrow.
VAR item_wristband = false

// ---------------------------------------------------------------------
// 7. CLUES
//    Set to true on the same line as its "# clue:<id>" tag (the id is the
//    name without "clue_"). A clue is something the player noticed, so it
//    may be false at the end of its night. Later nights may read these but
//    must never need one for a score.
// ---------------------------------------------------------------------

VAR clue_note_date = false     // n1: the banknote's year is next year
VAR clue_no_ticket = false     // n1: the girl never passed the ticket booth
VAR clue_knows_boat = false    // n1: she found the seat locker without looking
VAR clue_smoke_smell = false   // n2: Mama Risi smells of smoke
VAR clue_shop_lit = false      // n2: her shop is glowing behind her, unburned
VAR clue_burned_key = false    // n2: the key is burned, the lock is not
VAR clue_muddy_suit = false    // n3: a wedding suit, a day early, muddy
VAR clue_third_step = false    // n3: he says the water was at the third step
VAR clue_packed_bag = false    // n3: Ifeoma's bag is packed for more than a night
VAR clue_wet_sleeves = false   // n4: Ese's sleeves are wet to the elbow
VAR clue_yellow_boots = false  // n4: she speaks of a child in yellow boots
VAR clue_coins = false         // n4: "new money" (second-play secret)
VAR clue_sack_letter = false   // n5: Boma's letter is dated tomorrow
VAR clue_gate_cracks = false   // n5: the cracks, as she describes them
VAR clue_eleven_fares = false  // n5: eleven strange fares, the twelfth blank
VAR clue_two_halimas = false   // n6: the same woman twice on one jetty
VAR clue_dry_file = false      // n6: one file is stamped, the other not yet
VAR clue_ticket_date = false   // n6: she reads the date on the ticket
VAR clue_dead_air = false      // n7: the radio is playing; the host is on board
VAR clue_sunny_times = false   // n7: the water rises at 11:58 every night
VAR clue_spare_voice = false   // n7: he does not know tonight's news
VAR clue_one_shoe = false      // n8: soaked, one shoe, on a dry night
VAR clue_balcony = false       // n8: tonight's Wariso is on the balcony
VAR clue_small_one = false     // n8: "that was only the small one"
VAR clue_bandages = false      // n9: Dauda's hands are bandaged
VAR clue_wet_cap = false       // n9: the cap is still wet after 22 years
VAR clue_promise = false       // n9: tomorrow's Tari made him promise
VAR clue_newborn = false       // n10: Blessing with a newborn, and pregnant
VAR clue_wristband = false     // n10: the wristband is dated tomorrow
VAR clue_only_light = false    // n10: "yours was the only light on the water"
VAR clue_fathers_cap = false   // n11: tomorrow's Tari wears the cap (secret)
VAR clue_lamp_out = false      // n11: "until the lamp went out"

// ---------------------------------------------------------------------
// 8. EACH NIGHT'S OUTCOME
//    nNN_seat1..3  who sat in the three seats (person ids, NOBODY = empty)
//    nNN_carried   the passenger from tomorrow was on board
//    nNN_mark      who the player marked in the fog (NOBODY = left blank)
//    nNN_right     the mark was right
//    nNN_dawn      the before-dawn action (constants below; 0 = not yet)
//    set: that night's file | read: later recaps, the ledger's past pages,
//    later nights
// ---------------------------------------------------------------------

// NIGHT 1: Exact Change. Seats are fixed: Mama Risi, Dauda, the girl.
// "Right" is the girl (she is from next year, not tomorrow).
VAR n01_seat1 = NOBODY
VAR n01_seat2 = NOBODY
VAR n01_seat3 = NOBODY
VAR n01_carried = false
VAR n01_mark = NOBODY
VAR n01_right = false
CONST N01_KEEP = 1      // kept the note
CONST N01_HAND_IN = 2   // handed it in as a fake; Dauda slipped it back
VAR n01_dawn = 0
// Mama Risi left fish for Tari. read: night 2 (she mentions it)
VAR n01_fish = false
// Tari was gentle with the girl (blanket, or a kind word).
// read: night 12 promise, epilogue (one line changes)
VAR n01_kind_to_girl = false
// Dauda told Tari that Captain Preye marked the book in the fog.
// Always true after night 1's fog. read: nights 2 and 5
VAR n01_father_marked = false

// NIGHT 2: Smoke. From tomorrow: RISI.
VAR n02_seat1 = NOBODY
VAR n02_seat2 = NOBODY
VAR n02_seat3 = NOBODY
VAR n02_carried = false
VAR n02_mark = NOBODY
VAR n02_right = false
CONST N02_WARN = 1      // warned her: shop saved, trust_risi, risi_by_water
CONST N02_STOVE = 2     // checked the stove: shop saved, she never knows
CONST N02_NOTHING = 3   // shop burns; she gives up the lease and moves uphill
VAR n02_dawn = 0

// NIGHT 3: The Wrong Suit. From tomorrow: KUNLE2.
VAR n03_seat1 = NOBODY
VAR n03_seat2 = NOBODY
VAR n03_seat3 = NOBODY
VAR n03_carried = false
VAR n03_mark = NOBODY
VAR n03_right = false
CONST N03_LETTER = 1    // gave Ifeoma his letter: WED_MARRIED, trust_couple
CONST N03_WAIT = 2      // "somebody will wait for you": WED_POSTPONED, trust_couple
CONST N03_NOTHING = 3   // WED_LEFT: Ifeoma becomes help from outside
VAR n03_dawn = 0
// Ifeoma (tonight's) was also on the boat. read: night 3 dawn text, recap
VAR n03_ifeoma_aboard = false

// NIGHT 4: Yellow Boots. From tomorrow: ESE. Nengi boards every time
// (she does not take one of the three seats: she sits on the engine box).
VAR n04_seat1 = NOBODY
VAR n04_seat2 = NOBODY
VAR n04_seat3 = NOBODY
VAR n04_carried = false
VAR n04_mark = NOBODY
VAR n04_right = false
CONST N04_CARRY = 1     // carried the dinner to the gate yourself
CONST N04_WARN_BOMA = 2 // warned Boma
CONST N04_KEEP_NENGI = 3 // kept Nengi on the boat
CONST N04_NOTHING = 4   // NENGI_CLINIC for nights 5 to 7; she recovers
VAR n04_dawn = 0

// NIGHT 5: Gate Nine. From tomorrow: BOMA.
VAR n05_seat1 = NOBODY
VAR n05_seat2 = NOBODY
VAR n05_seat3 = NOBODY
VAR n05_carried = false
VAR n05_mark = NOBODY
VAR n05_right = false
CONST N05_PHOTOS = 1    // boma_evidence 2, BOMA_SACKED, trust_gate
CONST N05_LOG = 2       // boma_evidence 1, stays BOMA_OPERATOR, trust_gate
CONST N05_QUIET = 3     // no proof yet, BOMA_KEYS
VAR n05_dawn = 0
// Tari gave Mama Risi her burned key back. read: recap, night 10
VAR n05_key_returned = false

// NIGHT 6: The Same Woman. From tomorrow: HALIMA2.
VAR n06_seat1 = NOBODY
VAR n06_seat2 = NOBODY
VAR n06_seat3 = NOBODY
VAR n06_carried = false
VAR n06_mark = NOBODY
VAR n06_right = false
CONST N06_HIDE = 1      // proof_halima, item_report; HALIMA_RECALLED
CONST N06_WARN = 2      // HALIMA_IN_TOWN; the report waits for another route
CONST N06_SEND = 3      // HALIMA_IN_TOWN, boma_evidence +1, she knows the gate
VAR n06_dawn = 0
// Both Halimas were seated. read: night 6 crossing, recap
VAR n06_both = false
// They saw each other (the player failed to keep them apart). Nothing is
// lost by it: tonight's Halima simply believes sooner. read: night 6, recap
VAR n06_saw_each_other = false

// NIGHT 7: Dead Air. From tomorrow: SUNNY.
VAR n07_seat1 = NOBODY
VAR n07_seat2 = NOBODY
VAR n07_seat3 = NOBODY
VAR n07_carried = false
VAR n07_mark = NOBODY
VAR n07_right = false
CONST N07_WARN_NOW = 1     // he warns the town tonight: RADIO_STRANGER, trust_sunny
CONST N07_WAIT = 2         // he waits for proof: stays RADIO_SUNNY
CONST N07_TRANSMITTER = 3  // RADIO_PIRATE, item_transmitter, trust_sunny
VAR n07_dawn = 0

// NIGHT 8: The Man Who Owned the Far Shore. From tomorrow: WARISO.
VAR n08_seat1 = NOBODY
VAR n08_seat2 = NOBODY
VAR n08_seat3 = NOBODY
VAR n08_carried = false
VAR n08_mark = NOBODY
VAR n08_right = false
CONST N08_RECORD = 1    // proof_wariso, item_recording, WARISO_RECORDED
CONST N08_WATCH = 2     // WARISO_SHAKEN; a sacked Boma gets her post back
CONST N08_DREAM = 3     // WARISO_DREAM: he is spared; nothing gained
VAR n08_dawn = 0
CONST WARISO_UNKNOWN = 0
CONST WARISO_RECORDED = 1
CONST WARISO_SHAKEN = 2
CONST WARISO_DREAM = 3
// set: night 8 dawn | read: nights 9 to 12
VAR wariso_state = WARISO_UNKNOWN

// NIGHT 9: What You Told Me Not to Say. From tomorrow: DAUDA.
VAR n09_seat1 = NOBODY
VAR n09_seat2 = NOBODY
VAR n09_seat3 = NOBODY
VAR n09_carried = false
VAR n09_mark = NOBODY
VAR n09_right = false
CONST N09_TELL = 1        // made him tell: "Everybody leaves. You don't."
CONST N09_TRUST_SELF = 2  // let him keep the promise: trust_dauda
VAR n09_dawn = 0

// NIGHT 10: Full Boat. From tomorrow: BLESSING2.
// The catch-up night: seating a person here earns their missing trust.
VAR n10_seat1 = NOBODY
VAR n10_seat2 = NOBODY
VAR n10_seat3 = NOBODY
VAR n10_carried = false
VAR n10_mark = NOBODY
VAR n10_right = false
CONST N10_BOATS = 1     // town_boats
CONST N10_SCHOOL = 2    // town_school
CONST N10_CLINIC = 3    // town_clinic
VAR n10_dawn = 0

// NIGHT 11: The Third Seat. From tomorrow: TARI2, who STARTS in seat 3
// (night 11's jetty sets n11_seat3 = TARI2) and, like every from-tomorrow
// passenger, may be taken off and left behind (n11_carried = false).
VAR n11_seat1 = NOBODY
VAR n11_seat2 = NOBODY
VAR n11_seat3 = NOBODY
VAR n11_carried = false
VAR n11_mark = NOBODY
VAR n11_right = false
// Three questions, from at least six on offer. 0 = not asked yet.
CONST Q_FATHER = 1    // "What did my father count?"   -> proof_ledger
CONST Q_GATE = 2      // "Who was at the gate?"        -> boma_goes_anyway (needs trust_gate)
CONST Q_WARISO = 3    // "Did Wariso say it?"          -> proof_wariso (needs WARISO_SHAKEN)
CONST Q_DAUDA = 4     // "Where was Dauda?"            -> flavour; opens the mend at dawn
CONST Q_NENGI = 5     // "Did the child get out?"      -> flavour
CONST Q_END = 6       // "How does it end?"            -> "If I tell you, you'll stop looking."
VAR n11_q1 = 0
VAR n11_q2 = 0
VAR n11_q3 = 0
CONST N11_MEND = 1      // went to Dauda before dawn: trust_dauda
CONST N11_PREPARE = 2   // readied the boat; fuel for one more trip on night 12
CONST N11_REST = 3      // slept. Nothing changes. Tari is less tired on night 12.
VAR n11_dawn = 0

// NIGHT 12: Nobody from Tomorrow. No seats to choose, no mark, no dawn.
// The player stood on the empty jetty until Nengi came. True on every
// route where the bell is rung; it stays false only if Tari leaves alone
// (left_alone) before she arrives.
// set: night 12 jetty | read: nothing yet (kept for the engine and credits)
VAR n12_stood = false

// ---------------------------------------------------------------------
// 9. THE ENDING AND THE TRUE LAST SCENE
// ---------------------------------------------------------------------

// The player looked again at the night-1 banknote on night 12.
// set: ledger.ink examine_banknote when night is 12 | read: night 12, epilogue gate
VAR looked_again_note = false
// Tari made the promise to Nengi ("Next year. Same night, same boat.").
// set: night 12 | read: epilogue gate
VAR made_promise = false
// The player chose to leave alone.
// set: night 12 | read: ending_now()
VAR left_alone = false

CONST END_NONE = 0
CONST END_MORNING = 1
CONST END_EVERYBODY_OUT = 2
CONST END_THREE_SEATS = 3
CONST END_EMPTY_JETTY = 4
// The ending reached. set: night 12, from ending_now() | read: epilogue, engine
VAR ending = END_NONE

// ---------------------------------------------------------------------
// ADDED LATER
// New variables go here, newest last, with the same three-part comment and
// the night that added them. Defaults must mean "nothing yet".
// ---------------------------------------------------------------------

// Added by the story edit, for the epilogue. True from the moment Nengi
// walks out of the fog into night 1 of a year ago. While it is true the
// picture is NIGHT 1's town: every town_* value at its state.ink default
// (water 1, shop standing, resort building, the usual few on the jetty),
// whatever the save holds. The saved town_* values are not touched.
// set: epilogue.ink (jetty.walk); begin_night() puts it back to false
// read: engine (picture). No story line reads it.
VAR epilogue_past = false


// =====================================================================
// FUNCTIONS (shared by every night; none of them prints text)
// =====================================================================

// Call once at the very top of each night file, before "-> recap".
=== function begin_night(n) ===
~ night = n
~ epilogue_past = false
~ ride = SMOOTH
~ ride_overall = SMOOTH
~ town_water = water_for(n)
{
- n == 10:
    ~ town_crowd = 2
- n == 12:
    ~ town_crowd = 0
- else:
    ~ town_crowd = 1
}
{ n >= 8 && town_nengi == NENGI_CLINIC:
    ~ town_nengi = NENGI_RECOVERED
}
{ n == 8:
    ~ town_resort = RESORT_PARTY
}
{ n >= 9:
    ~ town_resort = RESORT_FLOODED
}
// The epilogue opens a year on, on what is left of the jetty: nobody
// waiting, and the water where the ending left it. (Its night-1 stretch
// is drawn from epilogue_past, not from these.)
{ n == 13:
    ~ town_crowd = 0
    { ending == END_MORNING:
        ~ town_water = 1
    - else:
        ~ town_water = 7
    }
}

// Jetty steps under water for each night. Night 3's Kunle (from night 4's
// evening) saw the third step; the water has reached the first on night 3.
=== function water_for(n) ===
{
- n <= 3:
    ~ return 1
- n <= 5:
    ~ return 3
- n <= 7:
    ~ return 4
- n == 8:
    ~ return 5
- n == 9:
    ~ return 6
- n == 10:
    ~ return 5
- n == 11:
    ~ return 6
- else:
    ~ return 7
}

=== function smooth() ===
~ return ride == SMOOTH

=== function rough() ===
~ return ride == ROUGH

// Seats. Pass the night's own three variables:
//     ~ take_seat(n02_seat1, n02_seat2, n02_seat3, RISI)
// Returns false if the boat is full or the person is already seated.
=== function take_seat(ref s1, ref s2, ref s3, who) ===
{ s1 == who || s2 == who || s3 == who:
    ~ return false
}
{ s1 == NOBODY:
    ~ s1 = who
    ~ return true
}
{ s2 == NOBODY:
    ~ s2 = who
    ~ return true
}
{ s3 == NOBODY:
    ~ s3 = who
    ~ return true
}
~ return false

=== function leave_seat(ref s1, ref s2, ref s3, who) ===
{ s1 == who:
    ~ s1 = NOBODY
}
{ s2 == who:
    ~ s2 = NOBODY
}
{ s3 == who:
    ~ s3 = NOBODY
}

=== function has_seat(s1, s2, s3, who) ===
~ return s1 == who || s2 == who || s3 == who

=== function seats_used(s1, s2, s3) ===
~ temp c = 0
{ s1 != NOBODY:
    ~ c = c + 1
}
{ s2 != NOBODY:
    ~ c = c + 1
}
{ s3 != NOBODY:
    ~ c = c + 1
}
~ return c

// A small good moment with Dauda. Safe to call more than once a night.
=== function bond_dauda() ===
{ dauda_bond_night != night:
    ~ dauda_bond = dauda_bond + 1
    ~ dauda_bond_night = night
}

// Boma's evidence grows by one, never past 2.
=== function add_evidence() ===
{ boma_evidence < 2:
    ~ boma_evidence = boma_evidence + 1
}

=== function proof() ===
~ temp p = 0
{ boma_evidence >= 1:
    ~ p = p + 1
}
{ proof_halima:
    ~ p = p + 1
}
{ proof_wariso:
    ~ p = p + 1
}
{ proof_ledger:
    ~ p = p + 1
}
~ return p

=== function trust() ===
~ temp t = 0
{ trust_risi:
    ~ t = t + 1
}
{ trust_couple:
    ~ t = t + 1
}
{ trust_gate:
    ~ t = t + 1
}
{ trust_sunny:
    ~ t = t + 1
}
{ trust_dauda:
    ~ t = t + 1
}
~ return t

// Boma or Halima can reach the gate.
=== function gate_reachable() ===
{ boma_job != BOMA_SACKED:
    ~ return true
}
{ boma_goes_anyway:
    ~ return true
}
{ halima_state == HALIMA_IN_TOWN || halima_state == HALIMA_RETURNED:
    ~ return true
}
~ return false

// Halima comes back with authority once the proof is strong enough.
// Call at the end of night 10's and night 11's dawn.
=== function halima_may_return() ===
{ halima_state == HALIMA_RECALLED && proof() >= 3:
    ~ halima_state = HALIMA_RETURNED
}

// Ifeoma left town on night 3 and can help from outside.
=== function ifeoma_outside() ===
~ return town_wedding == WED_LEFT

// How many fog marks were right so far (flavour and the ledger's tally only;
// never a condition for a score or an ending).
=== function marks_right() ===
~ temp m = 0
{ n01_right:
    ~ m = m + 1
}
{ n02_right:
    ~ m = m + 1
}
{ n03_right:
    ~ m = m + 1
}
{ n04_right:
    ~ m = m + 1
}
{ n05_right:
    ~ m = m + 1
}
{ n06_right:
    ~ m = m + 1
}
{ n07_right:
    ~ m = m + 1
}
{ n08_right:
    ~ m = m + 1
}
{ n09_right:
    ~ m = m + 1
}
{ n10_right:
    ~ m = m + 1
}
{ n11_right:
    ~ m = m + 1
}
~ return m

// The ending the scores give right now. Night 12 stores it in "ending".
=== function ending_now() ===
{ left_alone:
    ~ return END_EMPTY_JETTY
}
{ proof() >= 3 && trust() >= 3 && gate_reachable():
    ~ return END_MORNING
}
{ trust() >= 3:
    ~ return END_EVERYBODY_OUT
}
~ return END_THREE_SEATS

// The true last scene is unlocked.
=== function epilogue_open() ===
~ return looked_again_note && made_promise && not left_alone
