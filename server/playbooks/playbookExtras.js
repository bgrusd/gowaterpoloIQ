/**
 * Authentic Water Polo Playbook Modules:
 *   1. Tactical Situations (2m Center Defense & Switch Rules, 5-Lane Transition & Counter,
 *      Opening Sprint, 6m Direct Shot, End-of-Quarter Stall, 7-on-6 Emergency Rules)
 *   2. Default Editable Team Terminology / Call-Word Glossary
 *   3. Starter Opponent Scout / Game-Plan Folders
 *   4. Goalkeeper & Field-Blocker Cage-Split Geometry
 */

export const TACTICAL_SITUATIONS = [
  {
    id: "sit-2m-def",
    category: "2m Defense & Switches",
    title: "2m Center Defense: Fronting vs. Behind & Drop Triggers",
    summary: "Control inside water without gifting an exclusion. Your body position depends on where the ball is on the perimeter and whether a teammate is dropping.",
    keyRules: [
      "Ball at 1 or 5 (Wings): Front or 3/4-side on the ball-side hip to deny the direct wet entry lane.",
      "Ball at 2, 3, or 4 (Flats/Point): Stay high on hips behind center — keep hands visible above water when the entry arrives.",
      "Drop Trigger: The instant the perimeter defender (X2, X3, or X4) commits to a drop, hole-D slides strictly behind center to funnel the ball into the double team.",
      "Never wrap both arms around center when beaten inside — release clean and trust the drop or goalie rather than conceding a 5m penalty."
    ],
    calls: ["\"Drop 3!\" — Point drops deep onto 2m", "\"I'm behind!\" — Center D holds goal-side", "\"Hands up!\" — Entry pass in the air"]
  },
  {
    id: "sit-drive-switch",
    category: "2m Defense & Switches",
    title: "Pick & Drive Switch Rules (\"Switch!\" vs. \"Through!\")",
    summary: "Clear 1-word communication prevents the #1 cause of easy backdoor goals and inside-water exclusions.",
    keyRules: [
      "Call \"SWITCH!\" early whenever an attacker drives across a teammate's shoulder below the 5m line and gains inside water.",
      "The defender whose attacker is setting the pick absorbs the driver on the goal-side hip while the trailing defender pops out cleanly onto the shooter.",
      "Call \"THROUGH!\" (stay with your player) when above 6m and you have clean outside-to-inside lane separation with no screen contact.",
      "Goalie is the quarterback: if two field defenders hesitate on a cross-drive, goalie yells \"SWITCH!\" immediately."
    ],
    calls: ["\"Switch!\" — Trade assignments on goal-side", "\"Through!\" — Fight over top, no switch", "\"Pick right!\" — Early screen warning"]
  },
  {
    id: "sit-counter-off",
    category: "Transition & Counter",
    title: "5-Lane Counterattack Offense (3-on-2 & 2-on-1 Reads)",
    summary: "Create high-percentage man-advantage goals in the first 6 seconds after a steal, block, or missed shot.",
    keyRules: [
      "Early Release: Weak-side wing sprints the instant a perimeter shot leaves the opponent's hand (do not watch the ball hit the water).",
      "Fill All 5 Lanes: Left sideline, Left seam, Middle (ball-handler/post), Right seam, Right sideline — never let two attackers swim in the same lane.",
      "Middle Ball-Handler Attacks the Front Defender: Force the front defender to commit before dishing dry to the open wing at 4m.",
      "Trailer Fills the 5m Slot: If the defense packs the 2m posts, the trailing 4th attacker steps into the open 5m middle lane for a catch-and-shoot."
    ],
    calls: ["\"Release!\" — Weak-side wing goes early", "\"Wide!\" — Stretch lanes to the lane lines", "\"Trailer!\" — Late shooter open at 5m"]
  },
  {
    id: "sit-counter-def",
    category: "Transition & Counter",
    title: "Transition Defense Priorities (Stop Ball -> Protect Post)",
    summary: "When caught outnumbered on a counterattack (2-on-3 or 1-on-2), protect the highest-percentage scoring zones first.",
    keyRules: [
      "Priority 1 — Stop the Ball: Closest defender gets hips up in front of the ball carrier around 6m to halt their momentum.",
      "Priority 2 — Protect the Middle / 2m Post: Second defender drops to the 2.5m line directly in front of the cage to take away the easy post dump.",
      "Priority 3 — Force the Wide Low-Angle Pass: Make them pass to the far wing so trailing defenders have 2 extra seconds to recover.",
      "Never foul from behind inside 6m on a breakaway — that is an automatic 5m penalty shot."
    ],
    calls: ["\"I got ball!\" — Stop the middle driver", "\"I got post!\" — Protect 2m front of cage", "\"No foul!\" — Hands clean inside 6m"]
  },
  {
    id: "sit-special-sprint",
    category: "Special Situations",
    title: "Opening Sprint & First-Possession Setup",
    summary: "Win the first possession cleanly and punish slow defensive matchups in the opening 10 seconds.",
    keyRules: [
      "Sprinter swims straight through the ball (eyes up in final 3 strokes) and tips back cleanly to the trailing outlet — never swipe sideways.",
      "Trailer holds 4m behind the sprinter on the strong side to receive the tip and immediately look for a cherry-picking wing.",
      "Opposite-side wings release immediately into 1 and 5 lanes once possession is secured so center can seal deep at 2m."
    ],
    calls: ["\"Tip right!\" — Direction of sprint outlet", "\"Back!\" — Lost sprint, drop immediately"]
  },
  {
    id: "sit-special-6m",
    category: "Special Situations",
    title: "6m Direct Shot, End-of-Quarter & 7-on-6 Emergency",
    summary: "Master dead-ball geometry and clock management when a game is on the line.",
    keyRules: [
      "6m Direct Shot (Outside 6m Foul): Must be one continuous motion without a fake or hesitation. Shooter drops hips back cleanly behind 6m, picks up ball on the back hip, and shoots over/around the static blocker.",
      "Protecting a 1-Goal Lead (Final 25s): Spread into a wide 5-out perimeter, keep ball away from sidelines/corners where double-teams trap, and draw ordinary fouls outside 6m instead of forcing low-percentage entries.",
      "7-on-6 (Goalie Pulled): Goalie fills the weak-side post or point spot for a 4-3 umbrella. If a shot is blocked or turned over, the closest two perimeter players sprint immediately to press the opposing goalie so they cannot launch a full-pool empty-net heave."
    ],
    calls: ["\"Outside 6!\" — Direct shot live", "\"No corner!\" — Keep ball off the wall", "\"Press goalie!\" — Stop full-pool heave"]
  }
];

export const INITIAL_GLOSSARY_TERMS = [
  { id: "gl-1", term: "Crash / Slough", category: "Defense", definition: "A perimeter defender (usually X1 or X5 from the wing) sprints straight into 2m center to double-team and steal the entry pass, temporarily leaving their wing open." },
  { id: "gl-2", term: "M-Drop", category: "Defense", definition: "Both flat defenders (X2 and X4) sag deep toward 2m while wings and point stay higher, forming an 'M' shape that suffocates center while daring perimeter skips." },
  { id: "gl-3", term: "2-4 Drop", category: "Defense", definition: "Controlled zone drop from the 2-spot and 4-spot flats to help on center while keeping hands ready to zone-block outside shots." },
  { id: "gl-4", term: "3-Drop (Point Drop)", category: "Defense", definition: "Point defender (X3) drops straight back into the middle lane to deny center entries while forcing the ball to the flats." },
  { id: "gl-5", term: "Inside Water", category: "Offense & Defense", definition: "Holding body position between your opponent and the goal cage. On offense, inside water draws exclusions and 5m penalties; on defense, losing it is dangerous." },
  { id: "gl-6", term: "Dry Pass vs. Wet Pass", category: "Offense", definition: "Dry pass goes hand-to-hand in the air (fast 6-on-5 ball movement); wet pass lands on the water slightly ahead of the attacker (center entries and drives)." },
  { id: "gl-7", term: "Skip Pass", category: "Offense", definition: "A high-velocity pass fired across multiple positions (e.g., 1 to 5 or 4 to 1) to beat a shifting zone or man-down rotation." },
  { id: "gl-8", term: "Near-Post Block (Zone Block)", category: "Defense & Goalie", definition: "Field defender elevates on eggbeater and extends one arm vertically to take away the near-side corner of the cage while the goalkeeper owns the cross-cage side." },
  { id: "gl-9", term: "4-2 Man-Up (USA Numbering)", category: "6-on-5", definition: "Standard powerplay with 4 players on the 2m line (1=L Wing, 2=L Post, 3=R Post, 6=R Wing) and 2 shooters up top (4=L Flat, 5=R Flat)." },
  { id: "gl-10", term: "3-3 Man-Up (Umbrella)", category: "6-on-5", definition: "Powerplay with 3 players along 2m (1=L Wing, 6=Center, 5=R Wing) and 3 perimeter shooters (2=L Flat, 3=Point, 4=R Flat)." },
  { id: "gl-11", term: "Pop / Release", category: "Offense", definition: "Explosive backward breaststroke kick away from a pressing defender to create 1.5m of separation for a clean dry catch." },
  { id: "gl-12", term: "Rub / Pick", category: "Offense", definition: "A teammate swims across a defender's hip line to impede pursuit, forcing a defensive switch or freeing a driver into inside water." },
  { id: "gl-13", term: "Ball-Side / Strong Side", category: "General", definition: "The half of the pool where the ball currently sits. Weak side is the opposite side where help defenders sag off." },
  { id: "gl-14", term: "Exclusion (20-Second Ejection)", category: "Rules", definition: "Major foul (holding, sinking, pulling back) that sends the defender to the corner re-entry box for 20 seconds, creating a 6-on-5 powerplay." },
  { id: "gl-15", term: "5-Meter Penalty", category: "Rules", definition: "Awarded when a defender commits a foul inside 6m that prevents a probable goal (e.g., pulling down a shooter from behind with inside water)." },
  { id: "gl-16", term: "Outlet Pass", category: "Transition", definition: "The goalkeeper's first pass immediately after a save or turnover to launch the counterattack down the weak-side lane." }
];

export const INITIAL_GAME_PLANS = [
  {
    id: "gp-starter-1",
    title: "Weekend Scout: vs. Press & Drop Teams",
    opponent: "Tournament Scout",
    dateLabel: "Upcoming Match",
    notes: "Attack their aggressive 1-5 press with backdoor drives and quick skips. On defense, stay high in 2-4 Drop whenever their #6 seals deep, and force their #4 lefty to shoot cross-cage through our left-arm block.",
    playIds: ["pb-42-weak-post", "pb-hc-press-backdoor", "pb-def-24-slough"],
    createdAt: Date.now()
  }
];

export const INITIAL_MATCHUP_STRATEGIES = [
  {
    id: "strat-strong-set",
    focus: "defense",
    opponentTrait: "Strong 2m Center / Dominant Set",
    headline: "Suffocate Inside Water & Outrun Their Recovery",
    overview: "Take away the deep 2m entry lane without conceding early exclusions or 5m penalties, then make their heavy center sprint back in transition.",
    zoneScheme: "m-drop",
    defensiveStrategy: {
      label: "Deny Entry & Drop Into Help",
      keys: [
        "Play ball-side hips when the ball is at 1 or 5; fight high behind center when the ball moves up top to 2, 3, or 4.",
        "Trigger M-Drop or 2-4 Slough early whenever their center seals deep at 2m, and funnel entries into the double-team.",
        "Use 3-Drop from the point to clog direct center entries and force skips over the top through raised near-post zone arms.",
        "Never wrap both arms when beaten inside — release clean and trust your goalkeeper + drop support rather than giving up a 5m penalty."
      ],
      playIds: ["pb-def-24-slough", "pb-66-def-mdrop-counter", "pb-66-def-3drop-slough", "pb-66-def-front-2m"]
    },
    offensiveStrategy: {
      label: "Sprint Transition & Attack Their Center's Legs",
      keys: [
        "Release weak-side wings the instant a perimeter shot leaves their shooter's hand to create 3-on-2 and 2-on-1 counters before their center crosses mid-pool.",
        "Run quick backdoor drives at their center defender when they overplay the perimeter so their bigs pick up early fouls."
      ],
      playIds: ["pb-trans-3on2", "pb-counter-2on1-outlet", "pb-hc-press-backdoor"]
    }
  },
  {
    id: "strat-elite-shooters",
    focus: "defense",
    opponentTrait: "Elite Perimeter Shooters & Lefty 4-Spot",
    headline: "Take Away Catch-and-Shoot Rhythm & Punish Their Legs",
    overview: "Eliminate clean catch-and-shoot looks on the strong side and force their primary perimeter scorers to defend constant inside-water movement.",
    zoneScheme: "single",
    defensiveStrategy: {
      label: "High-Hand Press & Passing-Lane Disruption",
      keys: [
        "Press up on the shooting shoulder around 5m–6m, especially on a left-handed #4 flat, forcing them to put the ball on the water.",
        "Jump the 1-to-2 and 4-to-5 passing lanes to break ball reversal speed and bait tipped steals.",
        "Execute coordinated late-clock traps when the shot clock drops under 7 seconds, sealing the near post with the correct zone-block arm."
      ],
      playIds: ["pb-def-press-12-steal", "pb-66-def-clock-trap", "pb-66-def-15-drop-counter"]
    },
    offensiveStrategy: {
      label: "Drive at Their Shooters & Overload the Strong Side",
      keys: [
        "Attack their top perimeter scorers with inside-water wing drives and 2-spot pick-and-rolls to tire their legs and draw exclusions.",
        "Run 4–5 side overloads to force switches onto smaller perimeter shooters down near 2m."
      ],
      playIds: ["pb-hc-wing-drive", "pb-hc-pick-roll-2", "pb-66-off-45-overload"]
    }
  },
  {
    id: "strat-driving-team",
    focus: "defense",
    opponentTrait: "Fast Driving & High-Movement Pick Team",
    headline: "Communicate Switches Early & Pound Them at 2m",
    overview: "Slow down high-tempo motion offenses with disciplined lane gapping and crisp switches, then enforce physical half-court half-pool control.",
    zoneScheme: "gapping",
    defensiveStrategy: {
      label: "Split-Zone Gapping & Early Switch Calls",
      keys: [
        "Hold split-zone gaps toward the ball side to take away driving seams while staying close enough to contest outside catch-and-shoots.",
        "Call 'SWITCH!' loudly below the 5m line on every rub or screen so drivers never turn the corner for inside water.",
        "Call 'THROUGH!' above 6m to fight over top when there is clean separation."
      ],
      playIds: ["pb-66-def-gapping", "pb-66-def-switch-picks", "pb-66-def-double-post"]
    },
    offensiveStrategy: {
      label: "Establish Physical 2m Seals & Double-Post Splits",
      keys: [
        "Slow their track-meet tempo by sealing deep at 2m and running disciplined center entries with kick-outs.",
        "Bring a second post inside for Double-Post Splits against smaller speed-oriented defenders."
      ],
      playIds: ["pb-hc-center-kickout", "pb-hc-double-post", "pb-66-off-12-pop-wet"]
    }
  },
  {
    id: "strat-double-post",
    focus: "defense",
    opponentTrait: "Double-Post / Two-Center Offense",
    headline: "Split the Inside Seams & Stretch Them in Open Water",
    overview: "Prevent easy high-low post dumps without surrendering uncontested perimeter shots, then out-swim a two-big lineup down the pool.",
    zoneScheme: "2-4-drop",
    defensiveStrategy: {
      label: "Double-Post Zone-Split Shell",
      keys: [
        "Flat defenders split the inside passing seams between the two posts, keeping hips up and eyes locked on ball release.",
        "Rotate rapidly with the M-Drop recovery rule whenever the ball swings back outside to the 3 point or flats."
      ],
      playIds: ["pb-66-def-double-post", "pb-66-def-mdrop-counter"]
    },
    offensiveStrategy: {
      label: "Push 5-Lane Counters & Wide Wheel Rotations",
      keys: [
        "Punish their heavy two-center alignment in transition with 5-lane 3-on-2 counterattacks off every stop.",
        "Run wide weak-side wheel rotations in the front court to pull both bigs out of comfort zones."
      ],
      playIds: ["pb-trans-3on2", "pb-66-off-weak-wheel"]
    }
  },
  {
    id: "strat-beat-mdrop",
    focus: "offense",
    opponentTrait: "Opponent Runs Deep M-Drop or 2-4 Zone",
    headline: "Move the Drop with Crisp Ball Speed & Attack Seams",
    overview: "Stop forcing crowded wet passes into a double-teamed center. Force the zone to shift horizontally before attacking the open shooter or post seam.",
    zoneScheme: "m-drop",
    defensiveStrategy: {
      label: "Contain Long-Rebound Transition Counters",
      keys: [
        "Stay balanced up top on perimeter shots so a blocked shot never turns into a 2-on-1 breakaway the other way.",
        "Drop the 1–5 wings cleanly into counter release protection as the shot clock winds down."
      ],
      playIds: ["pb-66-def-15-drop-counter", "pb-66-def-mdrop-counter"]
    },
    offensiveStrategy: {
      label: "Walk-In Threats, Weak-Side Wheels & 6m Fake-Dumps",
      keys: [
        "Walk the ball hard toward 5m at the dropping flat defender until they step out, then either rip near-corner or slip inside to center.",
        "Use crisp dry swing passes and Weak-Side Wheel timing to out-pace zone recoveries, or draw an outside foul for a 6m fake-and-dump."
      ],
      playIds: ["pb-hc-mdrop-punish", "pb-66-off-weak-wheel", "pb-66-off-cross-drive-lob", "pb-6m-direct-dump"]
    }
  },
  {
    id: "strat-beat-press",
    focus: "offense",
    opponentTrait: "Opponent Runs Full-Pool Aggressive Press",
    headline: "Punish Overplay with Backdoor Cuts & Pop Releases",
    overview: "Turn an opponent's tight ball-denial press against them by creating clean inside water, drawing exclusions, and isolating wings in open water.",
    zoneScheme: "single",
    defensiveStrategy: {
      label: "Protect Against Live-Ball Turnover Breaks",
      keys: [
        "When facing a high-pressure press opponent, keep our own switches sharp so quick counter-swings never catch us out of position.",
        "Stay disciplined with late shot-clock traps after scoring."
      ],
      playIds: ["pb-66-def-switch-picks", "pb-66-def-clock-trap"]
    },
    offensiveStrategy: {
      label: "Backdoor Drives, 2-Spot Picks & 1–2 Pop-Out Entries",
      keys: [
        "Explode backdoor the instant a perimeter defender overplays the passing lane or drops their hips toward the ball.",
        "Set rub picks at the 2-spot and pop out strongly off the 1–2 wall to open crisp wet entries to center."
      ],
      playIds: ["pb-hc-press-backdoor", "pb-hc-pick-roll-2", "pb-hc-wing-drive", "pb-66-off-45-overload", "pb-66-off-12-pop-wet"]
    }
  },
  {
    id: "strat-manup-chess",
    focus: "special",
    opponentTrait: "6-on-5 Powerplay & 5-on-6 Man-Down Matchup",
    headline: "Read the Shell Early & Dictate Post Angles",
    overview: "Championship games are won on special teams. Match your 6-on-5 attack directly to their defensive shell and anchor your 5-on-6 rotations.",
    zoneScheme: "2-4-drop",
    defensiveStrategy: {
      label: "5-on-6 Shell Rotations & High-Hands Post Pinch",
      keys: [
        "Run the 2-3 Shot-Blocker Shell or High-Hands 1–4 Pinch against 4-2 post teams to take away quick tip-ins.",
        "Switch seamlessly on 2-post X-crosses and use Anti-Skip Flat Drops when opponents shift into a 3-3 umbrella."
      ],
      playIds: ["pb-def-5on6-rotate", "pb-56-def-23-blocker-shell", "pb-56-def-14-pinch", "pb-56-def-antiskip-33", "pb-56-def-split-post-switch"]
    },
    offensiveStrategy: {
      label: "4-2 Post Splits, Skips & 3-3 Umbrella Walk-Ins",
      keys: [
        "Attack passive 3-2 boxes with 4-2 Weak-Side Post Splits, 1-to-6 cross-pool skips, and 2-post X-crosses.",
        "Shift into a 3-3 umbrella when defenders pinch tight on the posts to open walk-in lanes at 4, 3, and 2."
      ],
      playIds: ["pb-42-weak-post", "pb-42-16-skip-post", "pb-42-post-cross", "pb-33-skip-wing", "pb-65-off-45-walkin"]
    }
  },
  {
    id: "strat-late-game",
    focus: "special",
    opponentTrait: "Late-Game 7-on-6, Timeout & Buzzer Scenarios",
    headline: "Execute Dead-Ball Sets & Guard the Empty Net",
    overview: "Stay poised with under a minute left in a quarter or game through pre-called timeout plays, goalie-up overloads, and empty-net defense.",
    zoneScheme: "m-drop",
    defensiveStrategy: {
      label: "No-Skip 6-Man Shell & Empty-Net Goalie Press",
      keys: [
        "Lock into a compact 6-man No-Skip Wall or Double-Post Collapse against 7-on-6 to force low-angle perimeter attempts.",
        "On any save or turnover, press their goalie immediately if empty net or launch a high-arc counter."
      ],
      playIds: ["pb-76-def-noskip-wall", "pb-76-def-trap-emptynet", "pb-76-def-double-collapse"]
    },
    offensiveStrategy: {
      label: "Goalie Free Pass, 7-on-6 4-3 Overload & Buzzer Quick-Hitters",
      keys: [
        "Deploy Goalie Free Pass after timeout or 7-on-6 4-3 Wing Overloads when trailing late and needing an immediate goal.",
        "Use Double-Center High-Low spacing, Corner Throw quick-hitters, and 2m Side-Out flashes against tight late clocks."
      ],
      playIds: ["pb-timeout-goalie-free-pass", "pb-76-off-43-overload", "pb-76-off-double-center", "pb-corner-throw-buzzer", "pb-2m-sideout-flash"]
    }
  }
];
