/**
 * Team Playbook & Water Polo Technique Library
 *
 * Every play includes:
 *   - traditionalName + coach-customizable teamCallName
 *   - overallDescription, whenToUse, bestAgainst
 *   - multi-step animated frames with per-step narration
 *   - full position-by-position breakdown (Offense O1-O6 & Defense X1-X6/GK):
 *     role, positioning, assignment, and core technique
 *
 * Also includes general water polo techniques & interactive zone-blocking geometry.
 */

export const INITIAL_PLAYBOOK_PLAYS = [
  {
    id: "pb-42-weak-post",
    traditionalName: "4-2 Man-Up: Weak-Side Post Split",
    teamCallName: "California",
    category: "6-on-5",
    side: "offense",
    formation: "4-2",
    overallDescription: "Classic USA 4-2 man-up (1-2-3 on 2m, 4-5-6 on perimeter). A fast perimeter swing from #4 to #5 forces the bottom center defender (X5) to slide across the cage, leaving #2 (Near Left Post) wide open on the weak side for a quick inside finish.",
    whenToUse: "Early-to-mid exclusion clock (16s–8s left) right after establishing the 4-2 shell, whenever the defense plays a standard 3-2 box with a sliding bottom defender.",
    bestAgainst: "Aggressive ball-side shifting 5-on-6 defenses that over-commit X5 to front the strong-side post (#3) as soon as the ball crosses the midline.",
    steps: [
      {
        title: "Step 1: Establish 4-2 & Draw Shift",
        description: "Left Flat (#4) holds the ball at 5.5m with hips up, threatening a shot to freeze X2 while #2 and #3 seal 2m depth inside the posts.",
        ballHolder: "O4",
        offense: [{id:"O1",num:"1",x:14,y:15},{id:"O2",num:"2",x:38,y:15},{id:"O3",num:"3",x:62,y:15},{id:"O4",num:"4",x:33,y:36},{id:"O5",num:"5",x:66,y:36},{id:"O6",num:"6",x:86,y:15}],
        defense: [{id:"X1",num:"X1",x:22,y:19},{id:"X2",num:"X2",x:37,y:28},{id:"X3",num:"X3",x:60,y:27},{id:"X4",num:"X4",x:78,y:18},{id:"X5",num:"X5",x:46,y:16}]
      },
      {
        title: "Step 2: Crisp Cross-Midline Swing (#4 → #5)",
        description: "#4 snaps a flat dry pass across to #5 (Right Flat). As the ball crosses midline, X5 slides hard right to front #3 (Right Post), vacating the weak-side post.",
        ballHolder: "O5",
        passFrom: "O4",
        passTo: "O5",
        offense: [{id:"O1",num:"1",x:14,y:15},{id:"O2",num:"2",x:37,y:14},{id:"O3",num:"3",x:62,y:15},{id:"O4",num:"4",x:33,y:35},{id:"O5",num:"5",x:65,y:34},{id:"O6",num:"6",x:86,y:15}],
        defense: [{id:"X1",num:"X1",x:22,y:18},{id:"X2",num:"X2",x:43,y:29},{id:"X3",num:"X3",x:64,y:28},{id:"X4",num:"X4",x:80,y:17},{id:"X5",num:"X5",x:59,y:15}]
      },
      {
        title: "Step 3: Pump & Cross-Post Feed (#5 → #2 → Goal)",
        description: "#5 pumps high once to pin X3 and the goalkeeper near-post, then fires a crisp pass across to #2 on the weak post for an instant one-touch bar-in finish.",
        ballHolder: "O2",
        passFrom: "O5",
        passTo: "O2",
        shotTo: { x: 46, y: 6.5 },
        offense: [{id:"O1",num:"1",x:14,y:15},{id:"O2",num:"2",x:39,y:13.5},{id:"O3",num:"3",x:63,y:15},{id:"O4",num:"4",x:34,y:34},{id:"O5",num:"5",x:64,y:33},{id:"O6",num:"6",x:86,y:15}],
        defense: [{id:"X1",num:"X1",x:33,y:18},{id:"X2",num:"X2",x:46,y:22},{id:"X3",num:"X3",x:64,y:30},{id:"X4",num:"X4",x:75,y:18},{id:"X5",num:"X5",x:49,y:15}]
      }
    ],
    positionBreakdown: {
      offense: [
        { id: "O1", label: "#1 Left Wing", positioning: "2m line, wide left near the lane rope.", assignment: "Hold width to stretch X1 away from #2; stay ready for a quick dump if X1 crashes onto #2.", technique: "Keep ball-ready base with outside shoulder angled toward the cage so X1 cannot turn their back." },
        { id: "O2", label: "#2 Near Left Post", positioning: "Inside left goal post at 2 meters.", assignment: "Step out 1 meter toward the ball as #5 catches, seal X5 on your back, and finish one-touch.", technique: "Two-hand catch-and-redirect or quick eggbeater rise — never bring the ball under water before shooting." },
        { id: "O3", label: "#3 Far Right Post", positioning: "Inside right goal post at 2 meters.", assignment: "Sell the strong-side post threat so X5 MUST commit to fronting you.", technique: "Show a high target hand above the water as #5 catches to force X5's slide." },
        { id: "O4", label: "#4 Left Flat", positioning: "5.5m left perimeter.", assignment: "Threaten a high-percentage shot to pin X2, then fire a crisp dry pass to #5.", technique: "Elevate on strong eggbeater before passing so X2 cannot drop early into the post lane." },
        { id: "O5", label: "#5 Right Flat", positioning: "5.5m right perimeter.", assignment: "Primary decision-maker: pump once to freeze GK & X3, read X5's slide, and thread the cross-post pass to #2.", technique: "High-release pump fake with eyes on the far top corner before snapping the wrist pass to #2." },
        { id: "O6", label: "#6 Right Wing", positioning: "2m line, wide right.", assignment: "Pin X4 wide on the right wing so they cannot pinch into the passing lane.", technique: "Hold high hips and threaten the near-wing pop shot if X4 cheats inside." }
      ],
      defense: [
        { id: "X1", label: "X1 (Left Bottom)", positioning: "Inside passing lane between #1 and #2.", assignment: "If X5 slides right, pinch slightly toward #2's passing lane while keeping #1 in peripheral vision.", technique: "Right arm high to zone-block #1's cross-cage angle while ready to lung-steal a soft pass to #2." },
        { id: "X2", label: "X2 (Left Top)", positioning: "Split lane between #4 and #2.", assignment: "Once #4 passes to #5, drop 1.5m into the diagonal passing lane to #2 with hands up.", technique: "Explosive scull-back with inside arm raised high to take away the cross-post window." },
        { id: "X3", label: "X3 (Right Top)", positioning: "Pressuring #5 at 5m.", assignment: "Zone-block #5's strong-side (near-post) corner without biting on the first pump.", technique: "Keep hips high, raise your LEFT arm (inside/near-side arm) straight up to seal the near corner so GK owns far corner." },
        { id: "X4", label: "X4 (Right Bottom)", positioning: "Between #6 and #3.", assignment: "Deny #6's pop shot while staying ready to help if #5 dumps wide.", technique: "Keep hips angled toward #5 and #6 simultaneously — never stare only at the ball." },
        { id: "X5", label: "X5 (Center Bottom)", positioning: "Fronting the strong-side post.", assignment: "Delay sliding too early — hold midline until #5 commits, or communicate the switch with X2.", technique: "Stay light on your hips so you can push off either leg on the pass flight." },
        { id: "GK", label: "GK (Goalkeeper)", positioning: "1m off goal line, tracking ball angle.", assignment: "Trust X3's near-side block on #5, then explode laterally across the cage on the pass flight to #2.", technique: "Push off the strong-side post with a full lateral lunge the instant #5 releases the pass." }
      ]
    }
  },
  {
    id: "pb-33-skip-wing",
    traditionalName: "3-3 Man-Up: Cross-Cage Skip to Weak Wing",
    teamCallName: "Skip-5",
    category: "6-on-5",
    side: "offense",
    formation: "3-3",
    overallDescription: "In a 3-3 umbrella man-up, rapid ball movement to the Left Wing (#1) pulls the entire 5-man defense ball-side. When the weak-side bottom defender (X5) pinches inside to help on the 2m center, #1 fires a flat cross-cage skip pass to #5 for an uncontested catch-and-shoot.",
    whenToUse: "Against tight 5-on-6 box defenses that collapse aggressively toward the ball side and pinch weak-side wings inside to protect 2m.",
    bestAgainst: "Teams that play a narrow, passive box or double-team the 2m post on 6-on-5.",
    steps: [
      {
        title: "Step 1: Umbrella Swing (#3 → #2 → #1)",
        description: "Point (#3) swings quickly through Left Flat (#2) down to Left Wing (#1). Defense shifts hard left to seal the strong side.",
        ballHolder: "O1",
        passFrom: "O2",
        passTo: "O1",
        offense: [{id:"O1",num:"1",x:15,y:17},{id:"O2",num:"2",x:29,y:35},{id:"O3",num:"3",x:49,y:42},{id:"O4",num:"4",x:71,y:35},{id:"O5",num:"5",x:84,y:16},{id:"O6",num:"6",x:48,y:16}],
        defense: [{id:"X1",num:"X1",x:21,y:18},{id:"X2",num:"X2",x:31,y:29},{id:"X3",num:"X3",x:44,y:20},{id:"X4",num:"X4",x:64,y:30},{id:"X5",num:"X5",x:54,y:16}]
      },
      {
        title: "Step 2: Eyes Near-Post, Zip the Skip (#1 → #5)",
        description: "#1 elevates and fakes a near-post shot or center dump to freeze X1 and the goalkeeper, then fires a crisp flat skip pass across the cage to #5.",
        ballHolder: "O5",
        passFrom: "O1",
        passTo: "O5",
        offense: [{id:"O1",num:"1",x:15,y:17},{id:"O2",num:"2",x:29,y:35},{id:"O3",num:"3",x:50,y:41},{id:"O4",num:"4",x:71,y:34},{id:"O5",num:"5",x:82,y:15},{id:"O6",num:"6",x:48,y:16}],
        defense: [{id:"X1",num:"X1",x:21,y:18},{id:"X2",num:"X2",x:34,y:28},{id:"X3",num:"X3",x:47,y:18},{id:"X4",num:"X4",x:65,y:26},{id:"X5",num:"X5",x:68,y:16}]
      },
      {
        title: "Step 3: Catch-and-Shoot Far Bar (#5 → Goal)",
        description: "#5 steps down toward 2m with hand already cocked and fires a quick-release shot before X5 can close the gap or the GK can reset.",
        ballHolder: "O5",
        shotTo: { x: 55, y: 6.5 },
        offense: [{id:"O1",num:"1",x:15,y:17},{id:"O2",num:"2",x:29,y:35},{id:"O3",num:"3",x:50,y:41},{id:"O4",num:"4",x:71,y:34},{id:"O5",num:"5",x:80,y:14},{id:"O6",num:"6",x:48,y:16}],
        defense: [{id:"X1",num:"X1",x:21,y:18},{id:"X2",num:"X2",x:34,y:28},{id:"X3",num:"X3",x:47,y:18},{id:"X4",num:"X4",x:65,y:26},{id:"X5",num:"X5",x:73,y:16}]
      }
    ],
    positionBreakdown: {
      offense: [
        { id: "O1", label: "#1 Left Wing", positioning: "2m line, left wing.", assignment: "Pump near-post to freeze GK and X1, then snap a flat cross-cage skip pass to #5's outside hand.", technique: "Keep the pass flat and fast (not a high rainbow) so X5 and GK have zero recovery time." },
        { id: "O2", label: "#2 Left Flat", positioning: "5m left flat.", assignment: "Quick-touch swing to #1 to keep the defense moving laterally.", technique: "Pass on the first rise — never hold the ball 2 seconds on a swing." },
        { id: "O3", label: "#3 Point", positioning: "6m center point.", assignment: "Initiate the swing and hold high to keep X3/X4 honest.", technique: "Stay square to the cage as a shot threat." },
        { id: "O4", label: "#4 Right Flat", positioning: "5m right flat.", assignment: "Step up slightly to occupy X4 so X4 cannot drop onto #5.", technique: "Keep eyes on #1 as a secondary skip option." },
        { id: "O5", label: "#5 Right Wing", positioning: "2m line, wide right (ideal for a left-hander!).", assignment: "Creep 1m inside as the ball reaches #1, catch high, and shoot immediately.", technique: "Receive with hips already loaded in eggbeater so you shoot on 0 pumps." },
        { id: "O6", label: "#6 Center Post", positioning: "2m center.", assignment: "Occupy X3 and draw X5's pinch inside.", technique: "Seal inside water without drifting into #5's skip lane." }
      ],
      defense: [
        { id: "X1", label: "X1 (Left Wing Def)", positioning: "Pressuring #1 at 2m.", assignment: "Block #1's near-post shot and pressure their release without fouling.", technique: "Raise your RIGHT arm (near-post arm) high and keep your left hand active in the skip lane." },
        { id: "X5", label: "X5 (Weak-Side Bottom)", positioning: "Split between #6 and #5.", assignment: "Read #1's shoulders — explode out to #5 the instant #1 cocks for the skip!", technique: "Two explosive freestyle strokes out, then pop vertical with LEFT arm high to block #5's far-side shot." },
        { id: "GK", label: "GK (Goalkeeper)", positioning: "Protecting near post on #1, then exploding right.", assignment: "Anticipate the skip when #1 looks across cage and launch full-body across to the right post.", technique: "Stay high in the water on #1's pump so your lateral push is immediate." }
      ]
    }
  },
  {
    id: "pb-hc-mdrop-punish",
    traditionalName: "6-on-6 Offense: Punishing the Deep M-Drop",
    teamCallName: "Walk-In 3",
    category: "half-court",
    side: "offense",
    formation: "3-3",
    overallDescription: "When the opposing defense drops X3 straight back off the Point (#3) into a deep M-zone to double-team your 2m center (#6), #3 walks into the open 6-meter shooting lane and fires a high-percentage outside shot before X3 can recover out.",
    whenToUse: "Whenever the opponent drops from the top (Point / #3) to deny your dominant 2m center.",
    bestAgainst: "Zone / M-Drop defenses with a dominant center defender who still demands top-down help.",
    steps: [
      {
        title: "Step 1: Swing to Point (#4 → #3)",
        description: "Right Flat (#4) swings to Point (#3) as X3 drops all the way back to 3.5m to smother 2m center (#6).",
        ballHolder: "O3",
        passFrom: "O4",
        passTo: "O3",
        offense: [{id:"O1",num:"1",x:16,y:20},{id:"O2",num:"2",x:26,y:38},{id:"O3",num:"3",x:50,y:46},{id:"O4",num:"4",x:74,y:38},{id:"O5",num:"5",x:84,y:20},{id:"O6",num:"6",x:50,y:17}],
        defense: [{id:"X1",num:"X1",x:20,y:22},{id:"X2",num:"X2",x:29,y:35},{id:"X3",num:"X3",x:50,y:25},{id:"X4",num:"X4",x:71,y:35},{id:"X5",num:"X5",x:80,y:22},{id:"X6",num:"X6",x:50,y:13}]
      },
      {
        title: "Step 2: Walk In to 6m & Rip (#3 → Goal)",
        description: "#3 takes two strong breaststroke/freestyle kicks forward to 6 meters, uses one crisp pump to drop the goalie, and rips a bar-in shot.",
        ballHolder: "O3",
        shotTo: { x: 44.5, y: 6.5 },
        offense: [{id:"O1",num:"1",x:16,y:20},{id:"O2",num:"2",x:26,y:38},{id:"O3",num:"3",x:50,y:36},{id:"O4",num:"4",x:74,y:38},{id:"O5",num:"5",x:84,y:20},{id:"O6",num:"6",x:50,y:17}],
        defense: [{id:"X1",num:"X1",x:20,y:22},{id:"X2",num:"X2",x:30,y:35},{id:"X3",num:"X3",x:50,y:29},{id:"X4",num:"X4",x:70,y:35},{id:"X5",num:"X5",x:80,y:22},{id:"X6",num:"X6",x:50,y:13}]
      }
    ],
    positionBreakdown: {
      offense: [
        { id: "O3", label: "#3 Point", positioning: "Top perimeter (7–8m), walking into 6m.", assignment: "Punish the M-drop by stepping inside to 6m with zero hesitation and shooting over X3's late closeout.", technique: "Keep ball behind your ear on the walk-in; one high pump to test the GK, then snap down into the top corner." },
        { id: "O6", label: "#6 Center", positioning: "2m center.", assignment: "Hold your seal cleanly without drifting into #3's shooting lane.", technique: "Stay low and wide so you pin BOTH X6 and X3 deep." },
        { id: "O2", label: "#2 Left Flat", positioning: "5.5m left flat.", assignment: "Hold width so X2 cannot slide over to field-block #3.", technique: "Keep hips square as a quick release option if X2 leaves you." },
        { id: "O4", label: "#4 Right Flat", positioning: "5.5m right flat.", assignment: "Feed #3 cleanly and hold X4 wide.", technique: "Put the ball on #3's dry hand so they can walk straight in." }
      ],
      defense: [
        { id: "X3", label: "X3 (Point Dropper)", positioning: "Dropping into 3.5m lane, then lunging out.", assignment: "If you drop to help on #6, you MUST sprint back out the instant the ball swings to #3 and zone-block one side of the cage.", technique: "Explode out with two fast strokes, pop hips high, and raise ONE arm straight up to take away the shooter's strong side (left corner for a righty)." },
        { id: "X6", label: "X6 (2m Center Def)", positioning: "Behind #6 at 2m.", assignment: "Communicate loudly ('DROP!' / 'OUT!') so X3 knows when to release back to #3.", technique: "Maintain hips-high leverage behind #6 so X3 doesn't have to over-commit." }
      ]
    }
  },
  {
    id: "pb-hc-press-backdoor",
    traditionalName: "6-on-6 Press Break: Backdoor Drive vs. Overplay",
    teamCallName: "Backdoor-2",
    category: "half-court",
    side: "offense",
    formation: "3-3",
    overallDescription: "Against an aggressive full-press where defenders overplay the perimeter passing lanes, the Left Flat (#2) executes a sharp V-cut toward the ball, seals their defender's hip, and explodes backdoor toward the cage for a wet entry pass and 1-on-0 finish.",
    whenToUse: "When the opposing team presses tight past 6 meters and denies dry perimeter passes.",
    bestAgainst: "High-pressure full-press defenses that lunge into passing lanes and turn their hips away from the goal.",
    steps: [
      {
        title: "Step 1: V-Cut Setup (#2 Engages X2)",
        description: "Point (#3) holds the ball under light pressure while #2 swims 1.5m up toward #3 to bait X2 into overplaying the passing lane.",
        ballHolder: "O3",
        offense: [{id:"O1",num:"1",x:15,y:20},{id:"O2",num:"2",x:28,y:39},{id:"O3",num:"3",x:50,y:47},{id:"O4",num:"4",x:72,y:39},{id:"O5",num:"5",x:85,y:20},{id:"O6",num:"6",x:56,y:17}],
        defense: [{id:"X1",num:"X1",x:19,y:21},{id:"X2",num:"X2",x:33,y:41},{id:"X3",num:"X3",x:50,y:42.5},{id:"X4",num:"X4",x:69,y:35},{id:"X5",num:"X5",x:80,y:21},{id:"X6",num:"X6",x:56,y:13}]
      },
      {
        title: "Step 2: Seal Hip & Explode Backdoor (#2 Drives)",
        description: "#2 plants inside water, pushes off X2's hip, and sprints straight into the open weak-side lane toward 3 meters.",
        ballHolder: "O3",
        offense: [{id:"O1",num:"1",x:14,y:20},{id:"O2",num:"2",x:31,y:24},{id:"O3",num:"3",x:50,y:46},{id:"O4",num:"4",x:72,y:39},{id:"O5",num:"5",x:85,y:20},{id:"O6",num:"6",x:59,y:17}],
        defense: [{id:"X1",num:"X1",x:19,y:21},{id:"X2",num:"X2",x:34,y:32},{id:"X3",num:"X3",x:50,y:42},{id:"X4",num:"X4",x:69,y:35},{id:"X5",num:"X5",x:80,y:21},{id:"X6",num:"X6",x:59,y:13}]
      },
      {
        title: "Step 3: Soft Wet Lead Pass & Finish (#3 → #2 → Goal)",
        description: "#3 drops a soft wet pass 1 meter in front of #2's right shoulder so #2 scoops it in stride and finishes 1-on-0 past the goalkeeper.",
        ballHolder: "O2",
        passFrom: "O3",
        passTo: "O2",
        shotTo: { x: 46, y: 6.5 },
        offense: [{id:"O1",num:"1",x:14,y:20},{id:"O2",num:"2",x:34,y:18},{id:"O3",num:"3",x:50,y:46},{id:"O4",num:"4",x:72,y:39},{id:"O5",num:"5",x:85,y:20},{id:"O6",num:"6",x:60,y:17}],
        defense: [{id:"X1",num:"X1",x:20,y:20},{id:"X2",num:"X2",x:36,y:25},{id:"X3",num:"X3",x:50,y:42},{id:"X4",num:"X4",x:69,y:35},{id:"X5",num:"X5",x:80,y:21},{id:"X6",num:"X6",x:60,y:13}]
      }
    ],
    positionBreakdown: {
      offense: [
        { id: "O2", label: "#2 Left Flat (Driver)", positioning: "Left flat → driving diagonally to 3m.", assignment: "Bait X2 up the lane, win inside water, and sprint hard to the open water ahead of the left post.", technique: "Keep your head up on every 2nd stroke so you see #3's release and scoop the wet pass cleanly." },
        { id: "O3", label: "#3 Point (Passer)", positioning: "Top 7m.", assignment: "Read X2's overplay and lead #2 with a soft wet pass into open water (never behind their head!).", technique: "Backspin touch pass landing 1m in front of the driver's shoulder." },
        { id: "O6", label: "#6 Center", positioning: "Clear to right post.", assignment: "Slide 2m right to vacate the left driving lane so X6 cannot switch onto #2.", technique: "Engage X6 on the right post so they stay glued to you." }
      ],
      defense: [
        { id: "X2", label: "X2 (Press Defender)", positioning: "Pressing #2.", assignment: "Stay goal-side of #2's hips — never lunge past their shoulder into the passing lane.", technique: "Hips up, hand in the lane, ready to swivel into freestyle sprint on the first step." },
        { id: "X1", label: "X1 (Weak Wing Help)", positioning: "Left wing.", assignment: "If X2 gets beaten inside, yell 'SWITCH!' and stunt into #2's path to force a pass out.", technique: "Explode laterally with hands high to discourage the wet entry." }
      ]
    }
  },
  {
    id: "pb-def-5on6-rotate",
    traditionalName: "5-on-6 Man-Down: Weak-Side Skip Rotation",
    teamCallName: "Box-Rotate",
    category: "5-on-6",
    side: "defense",
    formation: "3-3",
    overallDescription: "Textbook 5-on-6 man-down rotation. As the offense swings to the Left Flat (#2) looking for the cross-cage skip to Right Wing (#5), X5 explodes off the weak post to field-block #5 while X3 sinks back to protect the 2m post.",
    whenToUse: "Every 5-on-6 man-down against a 3-3 umbrella offense with a dangerous weak-side wing shooter.",
    bestAgainst: "Teams that rely on fast cross-cage skip passes to their weak-side wing (especially left-handed #5 shooters).",
    steps: [
      {
        title: "Step 1: Compact 5-Man Box on Swing",
        description: "Offense swings to Left Flat (#2). X2 steps up to zone-block #2's strong side while X5 pinches near the weak post to guard 2m.",
        ballHolder: "O2",
        offense: [{id:"O1",num:"1",x:19,y:18},{id:"O2",num:"2",x:33,y:37},{id:"O3",num:"3",x:50,y:44},{id:"O4",num:"4",x:67,y:37},{id:"O5",num:"5",x:81,y:18},{id:"O6",num:"6",x:45,y:16}],
        defense: [{id:"X1",num:"X1",x:27,y:20},{id:"X2",num:"X2",x:35,y:31},{id:"X3",num:"X3",x:50,y:31},{id:"X4",num:"X4",x:63,y:29},{id:"X5",num:"X5",x:62,y:18}]
      },
      {
        title: "Step 2: Read Shoulders & Explode Out (X5 → #5)",
        description: "The instant #2 cocks to skip cross-cage, X5 explodes out to #5 with LEFT arm high to take away the far corner while X3 sinks straight back to 2m.",
        ballHolder: "O5",
        passFrom: "O2",
        passTo: "O5",
        offense: [{id:"O1",num:"1",x:19,y:17},{id:"O2",num:"2",x:33,y:36},{id:"O3",num:"3",x:50,y:43},{id:"O4",num:"4",x:68,y:36},{id:"O5",num:"5",x:82,y:17},{id:"O6",num:"6",x:46,y:15}],
        defense: [{id:"X1",num:"X1",x:28,y:20},{id:"X2",num:"X2",x:35,y:32},{id:"X3",num:"X3",x:49,y:24},{id:"X4",num:"X4",x:65,y:31},{id:"X5",num:"X5",x:76,y:18}]
      }
    ],
    positionBreakdown: {
      defense: [
        { id: "X5", label: "X5 (Weak Bottom)", positioning: "Split post/wing → exploding to #5.", assignment: "Leave on the passer's wind-up, close out to #5's shooting arm, and zone-block the far corner.", technique: "Sprint 2 strokes, then pop vertical with LEFT arm straight up (taking away far/cross-cage side) while GK seals near post." },
        { id: "X3", label: "X3 (Top Middle)", positioning: "5m center → sinking to 2m.", assignment: "The second X5 explodes out, sink back to front #6 so the offense cannot dump inside.", technique: "Keep hands active in the water to deflect bounce passes into 2m." },
        { id: "X2", label: "X2 (Ball-Side Top)", positioning: "Pressuring #2 at 5m.", assignment: "Zone-block #2's near-side corner with your RIGHT arm high so they are forced to skip.", technique: "Never drop your hips on #2's pump fake." },
        { id: "GK", label: "GK (Goalkeeper)", positioning: "Tracking ball flight across cage.", assignment: "Seal the near post on #5 while trusting X5's zone block on the cross-cage corner.", technique: "Loudly call 'X5 OUT!' as soon as #2 looks across." }
      ],
      offense: [
        { id: "O2", label: "#2 Left Flat", positioning: "5m left.", assignment: "Look off X5 before snapping the skip to #5.", technique: "Quick wrist release before X5 can read your shoulders." },
        { id: "O5", label: "#5 Right Wing", positioning: "2m right wing.", assignment: "Shoot on the catch before X5 completes the closeout.", technique: "Load your eggbeater while the ball is in the air." }
      ]
    }
  },
  {
    id: "pb-trans-3on2",
    traditionalName: "Transition Counter: 3-on-2 Middle Drive & Kick",
    teamCallName: "Fast-3",
    category: "transition",
    side: "offense",
    formation: "3-3",
    overallDescription: "On a 3-on-2 counterattack, the middle ball carrier (#3) drives straight at the center cage to force the top defender (X3) to commit, then dishes a soft wet pass to the wide-open wing (#1) for an easy 1-on-0 finish.",
    whenToUse: "Immediately after a steal, shot block, or goalkeeper outlet pass when you have a 3-on-2 numbers advantage.",
    bestAgainst: "Teams that crash too many players on offense and get caught flat-footed in transition.",
    steps: [
      {
        title: "Step 1: Attack the Center Cage (#3 Drives)",
        description: "#3 attacks straight down the center lane toward 5m while #1 and #5 sprint wide in the outside lanes.",
        ballHolder: "O3",
        offense: [{id:"O1",num:"1",x:22,y:44},{id:"O3",num:"3",x:50,y:46},{id:"O5",num:"5",x:78,y:44}],
        defense: [{id:"X3",num:"X3",x:50,y:34},{id:"X5",num:"X5",x:66,y:30}]
      },
      {
        title: "Step 2: Force X3 to Commit & Dish Wide (#3 → #1 → Goal)",
        description: "X3 steps up to stop #3 at 5m while X5 shades toward #5. #3 pops a wet pass to #1 on the left wing for a clean 1-on-0 finish.",
        ballHolder: "O1",
        passFrom: "O3",
        passTo: "O1",
        shotTo: { x: 47, y: 6.5 },
        offense: [{id:"O1",num:"1",x:26,y:22},{id:"O3",num:"3",x:50,y:32},{id:"O5",num:"5",x:75,y:24}],
        defense: [{id:"X3",num:"X3",x:50,y:27},{id:"X5",num:"X5",x:69,y:22}]
      }
    ],
    positionBreakdown: {
      offense: [
        { id: "O3", label: "#3 Middle Carrier", positioning: "Center lane attacking 5m.", assignment: "Drive straight at the cage to force X3 to commit — never drift wide into a defender.", technique: "Keep head up on every 2nd stroke and pick up the ball cleanly at 6m to read the defense." },
        { id: "O1", label: "#1 Left Wing Finisher", positioning: "Wide left lane → cutting at 45° to 3m.", assignment: "Stay wide until 5m so X3 cannot guard both you and #3, then angle in to finish.", technique: "One crisp fake to drop the GK, then place it high." },
        { id: "O5", label: "#5 Right Wing", positioning: "Wide right lane.", assignment: "Pin X5 wide to keep the left lane completely open.", technique: "Crash the rebound if #1 shoots." }
      ],
      defense: [
        { id: "X3", label: "X3 (Top Back Defender)", positioning: "Center 5m.", assignment: "Force #3 to pass by stunting at the ball, then immediately drop to help.", technique: "Keep hips between the ball and the cage — never commit an exclusion foul in transition." },
        { id: "X5", label: "X5 (Back Wing Defender)", positioning: "Protecting strong-side wing.", assignment: "Communicate which wing you own so GK knows where the shot is coming from.", technique: "Sprint back on your stomach, then turn hips up at 5m." }
      ]
    }
  }
];

export const WATER_POLO_TECHNIQUES = [
  {
    id: "tech-zone-blocking",
    category: "Defense · Field Blocking",
    title: "Zone Blocking & Which Arm to Raise",
    summary: "Field players and the goalkeeper split the goal 50/50. Never try to block the whole cage — seal your assigned corner with ONE high vertical arm so your goalie owns the other half with 100% certainty.",
    keyPoints: [
      "From the Left Side (#1 Wing / #2 Left Flat): Field blocker raises their RIGHT arm (near-side / cross-cage arm depending on team rule, standard USA rule: take the shooter's strong/near corner) straight up — GK owns the opposite half.",
      "From Point (#3 Center): For a right-handed shooter, raise your RIGHT arm to seal the left corner (their natural cross-body power side); GK takes the right corner.",
      "From the Right Side (#4 Right Flat / #5 Right Wing): Raise your LEFT arm high to seal the near-side/short-side post; GK covers the far cross-cage corner.",
      "Technique: Keep hips high in eggbeater, block arm locked straight up at 12 o'clock (never reaching sideways off-balance), and keep your off-hand sculling hard to stay elevated."
    ]
  },
  {
    id: "tech-wet-vs-dry",
    category: "Offense · Passing",
    title: "Wet Entry vs. Dry Pass Decision Rule",
    summary: "Knowing when to put the ball on the water vs. in the hand prevents 70% of half-court turnovers.",
    keyPoints: [
      "Dry Pass (Hand-to-Hand): Use on perimeter swings and 6-on-5 skips when the defender is off the passer and you want an immediate catch-and-shoot.",
      "Wet Pass (Into Open Water): ALWAYS use when feeding a 2m center or a backdoor driver! Land the ball 1 meter away from the defender on the attacker's sealed/open side so they turn into it cleanly.",
      "Never throw a dry pass straight at a 2m center's head while a defender is pressing their back."
    ]
  },
  {
    id: "tech-2m-seal",
    category: "Offense · 2m Center",
    title: "2m Center Inside-Water Seal & Step-Out",
    summary: "Great 2m centers win the play BEFORE the ball arrives by establishing inside position and showing a clear target hand.",
    keyPoints: [
      "Stay 2.5m–3m from the cage (never drifting inside 2m offside) with hips horizontal and legs wide.",
      "Pin the defender on one hip, then seal with your free shoulder and raise your opposite hand slightly above the water to tell the perimeter passer EXACTLY where to drop the wet pass.",
      "When the defender fronts you, immediately spin off their hip toward the weak post for the over-the-top lob."
    ]
  },
  {
    id: "tech-mdrop-footwork",
    category: "Defense · Help & Recovery",
    title: "M-Drop Timing & Hip-Turn Recovery",
    summary: "Dropping on time steals 2m entries; recovering on time prevents 6m walk-in goals.",
    keyPoints: [
      "Drop ONLY when the ball is on the wing/flat threatening a 2m entry — never camp at 3m when the ball is already at Point (#3).",
      "Keep your hips facing the ball and center simultaneously (45° angle) so you can see both.",
      "The instant the passer begins swinging back to your player, explode out with 2 hard freestyle strokes and pop straight up into a zone block."
    ]
  },
  {
    id: "tech-goalie-split",
    category: "Defense · Goalkeeper",
    title: "Goalkeeper Cage-Split & Communication",
    summary: "A loud goalkeeper turns 5 field defenders into one synchronized wall.",
    keyPoints: [
      "Call the block side loudly BEFORE the shooter elevates ('TAKE NEAR!', 'BLOCK LEFT!').",
      "Cheat 15–20cm toward your owned half of the cage once your field blocker has their arm locked up.",
      "Stay light on your eggbeater on the first pump fake — lunge only when the shooter's wrist breaks."
    ]
  }
];
