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

import { EXTRA_STANDARD_PLAYS } from "./standardPlaybook60.js";

const BASE_PLAYBOOK_PLAYS = [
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
        gk: { x: 45.5, y: 9.4 },
        offense: [{id:"O1",num:"1",x:14,y:15.5},{id:"O2",num:"2",x:38,y:15},{id:"O3",num:"3",x:62,y:15},{id:"O4",num:"4",x:33,y:36},{id:"O5",num:"5",x:66,y:36},{id:"O6",num:"6",x:84,y:17}],
        defense: [{id:"X1",num:"X1",x:22,y:19},{id:"X2",num:"X2",x:37,y:28},{id:"X3",num:"X3",x:60,y:27},{id:"X4",num:"X4",x:78,y:18},{id:"X5",num:"X5",x:46,y:16}]
      },
      {
        title: "Step 2: Crisp Cross-Midline Swing (#4 → #5)",
        description: "#4 snaps a flat dry pass across to #5 (Right Flat). As the ball crosses midline, X5 slides hard right to front #3 (Right Post), vacating the weak-side post while #6 steps off 2m as a release outlet.",
        ballHolder: "O5",
        passFrom: "O4",
        passTo: "O5",
        passType: "dry",
        gk: { x: 54.5, y: 9.3 },
        offense: [{id:"O1",num:"1",x:15,y:16},{id:"O2",num:"2",x:37,y:14},{id:"O3",num:"3",x:62,y:15},{id:"O4",num:"4",x:34,y:34.5},{id:"O5",num:"5",x:65,y:34},{id:"O6",num:"6",x:81.5,y:18.5}],
        defense: [{id:"X1",num:"X1",x:22,y:18},{id:"X2",num:"X2",x:43,y:29},{id:"X3",num:"X3",x:64,y:28},{id:"X4",num:"X4",x:80,y:17},{id:"X5",num:"X5",x:59,y:15}]
      },
      {
        title: "Step 3: Pump & Cross-Post Feed (#5 → #2 → Open Left Corner)",
        description: "#5 pumps high once to pin X3 and the goalkeeper near-post, then fires a crisp pass across to #2 on the weak post for an instant one-touch finish into the open left corner before GK can recover across.",
        ballHolder: "O2",
        passFrom: "O5",
        passTo: "O2",
        passType: "dry",
        shotTo: { x: 40.5, y: 3.8 },
        gk: { x: 51.5, y: 9.2 },
        options: [
          { from: "O5", to: "O6", passType: "dry", note: "If X2 drops into the cross-post lane to #2, kick wide to #6 stepping off 2m for an open catch-and-shoot (note lefty advantage or righty step-out)." }
        ],
        offense: [{id:"O1",num:"1",x:16,y:16.5},{id:"O2",num:"2",x:39,y:13.5},{id:"O3",num:"3",x:63,y:15},{id:"O4",num:"4",x:35,y:33.5},{id:"O5",num:"5",x:64,y:33},{id:"O6",num:"6",x:79.5,y:19.5}],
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
        description: "Point (#3) swings quickly through Left Flat (#2) down to Left Wing (#1). Defense shifts hard left while GK hugs the left strong post; perimeter teammates (#2, #3, #4, #5) shift subtly with the ball.",
        ballHolder: "O1",
        passFrom: "O2",
        passTo: "O1",
        passType: "dry",
        gk: { x: 42, y: 8.8 },
        offense: [{id:"O1",num:"1",x:15,y:17},{id:"O2",num:"2",x:28,y:35},{id:"O3",num:"3",x:48,y:42},{id:"O4",num:"4",x:70,y:36},{id:"O5",num:"5",x:84,y:18},{id:"O6",num:"6",x:48,y:16}],
        defense: [{id:"X1",num:"X1",x:21,y:18},{id:"X2",num:"X2",x:31,y:29},{id:"X3",num:"X3",x:44,y:20},{id:"X4",num:"X4",x:64,y:30},{id:"X5",num:"X5",x:54,y:16}]
      },
      {
        title: "Step 2: Eyes Near-Post, Zip Flat Skip (#1 → #5)",
        description: "#1 elevates and fakes a near-post shot to freeze X1 and the GK, then zips a flat cross-cage skip pass to #5 stepping into the shooting pocket off 2m (ideal lefty angle; a righty steps out to y:18.5 to open their shoulder) as GK pushes late across cage.",
        ballHolder: "O5",
        passFrom: "O1",
        passTo: "O5",
        passType: "skip",
        gk: { x: 48.5, y: 9.2 },
        offense: [{id:"O1",num:"1",x:16,y:17.5},{id:"O2",num:"2",x:30,y:36},{id:"O3",num:"3",x:51,y:41},{id:"O4",num:"4",x:72,y:33.5},{id:"O5",num:"5",x:79,y:18.5},{id:"O6",num:"6",x:49,y:16}],
        defense: [{id:"X1",num:"X1",x:21,y:18},{id:"X2",num:"X2",x:34,y:28},{id:"X3",num:"X3",x:47,y:18},{id:"X4",num:"X4",x:65,y:26},{id:"X5",num:"X5",x:68,y:16}]
      },
      {
        title: "Step 3: Catch-and-Shoot Near Right Corner (or Reset to #3)",
        description: "Clean catch-and-shoot: #5 buries the ball into the open near-side right corner while the GK is still recovering across. Bobble/recovery read: if #5 bobbles the catch and GK reaches the right post, reset cleanly up to #3 Point to restart the 6-on-5.",
        ballHolder: "O5",
        shotTo: { x: 60.2, y: 3.8 },
        gk: { x: 52.5, y: 9.4 },
        options: [
          { from: "O5", to: "O3", passType: "dry", note: "Bobble/recovery read: if #5 bobbles the catch and GK recovers to the right post, reset cleanly up to #3 Point to restart the 6-on-5." }
        ],
        offense: [{id:"O1",num:"1",x:16.5,y:18},{id:"O2",num:"2",x:31,y:36.5},{id:"O3",num:"3",x:53,y:40.5},{id:"O4",num:"4",x:71,y:34.5},{id:"O5",num:"5",x:79,y:18.5},{id:"O6",num:"6",x:49,y:16}],
        defense: [{id:"X1",num:"X1",x:21,y:18},{id:"X2",num:"X2",x:34,y:28},{id:"X3",num:"X3",x:47,y:18},{id:"X4",num:"X4",x:65,y:26},{id:"X5",num:"X5",x:73,y:16}]
      }
    ],
    positionBreakdown: {
      offense: [
        { id: "O1", label: "#1 Left Wing", positioning: "2m line, left wing.", assignment: "Pump near-post to freeze GK on the left post and X1, then snap a flat cross-cage skip pass to #5's outside hand.", technique: "Keep the pass flat and fast (not a high rainbow) so X5 and GK have zero recovery time." },
        { id: "O2", label: "#2 Left Flat", positioning: "5m left flat.", assignment: "Quick-touch swing to #1, then shift slightly up and right as the ball skips to keep balance.", technique: "Pass on the first rise — never hold the ball 2 seconds on a swing." },
        { id: "O3", label: "#3 Point (Reset Valve)", positioning: "6m center point.", assignment: "Initiate the swing and shift into a clean reset lane above #5 in case #5 bobbles the catch or GK recovers.", technique: "Stay square to the cage as both a shot threat and a high-hand reset target." },
        { id: "O4", label: "#4 Right Flat", positioning: "5m right flat.", assignment: "Step up slightly to occupy X4 and clear the shooting pocket for #5.", technique: "Avoid drifting into #5's skip lane; keep eyes on #5 for a quick give-and-go." },
        { id: "O5", label: "#5 Right Wing", positioning: "Stepping off 2m into shooting pocket (x:79, y:18.5).", assignment: "Step out into the shooting pocket as #1 cocks: catch-and-shoot immediately into the open near-side right corner before GK recovers, OR reset cleanly to #3 Point if you bobble.", technique: "Left-handers have a natural inside-out angle here; right-handers step out to y:18.5–20 to open the shooting shoulder on 0 pumps." },
        { id: "O6", label: "#6 Center Post", positioning: "2m center.", assignment: "Occupy X3 and draw X5's pinch inside.", technique: "Seal inside water without drifting into #5's skip lane." }
      ],
      defense: [
        { id: "X1", label: "X1 (Left Wing Def)", positioning: "Pressuring #1 at 2m.", assignment: "Block #1's near-post shot and pressure their release without fouling.", technique: "Raise your RIGHT arm (near-post arm) high and keep your left hand active in the skip lane." },
        { id: "X5", label: "X5 (Weak-Side Bottom)", positioning: "Split between #6 and #5.", assignment: "Read #1's shoulders — explode out to #5 the instant #1 cocks for the skip!", technique: "Two explosive freestyle strokes out, then pop vertical with LEFT arm high to take away #5's near/far corner." },
        { id: "GK", label: "GK (Goalkeeper)", positioning: "Hugging left post (x:42) on #1, then pushing late to right post.", assignment: "Stay square on the left strong post while #1 threatens, then launch explosively right the instant #1 releases the skip.", technique: "Push off high on the pass flight; if #5 bobbles, recover all the way to the right post to force the reset to #3." }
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
        passType: "dry",
        gk: { x: 50, y: 9.6 },
        offense: [{id:"O1",num:"1",x:16,y:20},{id:"O2",num:"2",x:26,y:38},{id:"O3",num:"3",x:50,y:46},{id:"O4",num:"4",x:74,y:38},{id:"O5",num:"5",x:84,y:20},{id:"O6",num:"6",x:50,y:17}],
        defense: [{id:"X1",num:"X1",x:20,y:22},{id:"X2",num:"X2",x:29,y:35},{id:"X3",num:"X3",x:50,y:25},{id:"X4",num:"X4",x:71,y:35},{id:"X5",num:"X5",x:80,y:22},{id:"X6",num:"X6",x:50,y:13}]
      },
      {
        title: "Step 2: Walk In to 6m & Rip Open Left Corner (#3 → Goal)",
        description: "#3 takes two strong kicks forward to 6m as perimeter teammates widen to hold X2/X4, then rips past X3's late block into the open left corner away from GK.",
        ballHolder: "O3",
        shotTo: { x: 40.5, y: 3.8 },
        gk: { x: 52.2, y: 9.4 },
        options: [
          { from: "O3", to: "O2", passType: "dry", note: "If X2 cheats inside to help X3 on #3's walk-in, swing immediately to #2 for an open left-flat shot." }
        ],
        offense: [{id:"O1",num:"1",x:14.5,y:19},{id:"O2",num:"2",x:24,y:36.5},{id:"O3",num:"3",x:50,y:36},{id:"O4",num:"4",x:76,y:36.5},{id:"O5",num:"5",x:85,y:19},{id:"O6",num:"6",x:52.5,y:16.5}],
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
        gk: { x: 50, y: 9.6 },
        offense: [{id:"O1",num:"1",x:15,y:20},{id:"O2",num:"2",x:28,y:39},{id:"O3",num:"3",x:50,y:47},{id:"O4",num:"4",x:72,y:39},{id:"O5",num:"5",x:85,y:20},{id:"O6",num:"6",x:56,y:17}],
        defense: [{id:"X1",num:"X1",x:19,y:21},{id:"X2",num:"X2",x:33,y:41},{id:"X3",num:"X3",x:50,y:42.5},{id:"X4",num:"X4",x:69,y:35},{id:"X5",num:"X5",x:80,y:21},{id:"X6",num:"X6",x:56,y:13}]
      },
      {
        title: "Step 2: Seal Hip & Explode Backdoor (#2 Drives)",
        description: "#2 plants inside water, pushes off X2's hip, and sprints straight into the open weak-side lane toward 3 meters while #4/#5 shift subtly to hold weak-side defenders.",
        ballHolder: "O3",
        gk: { x: 47.5, y: 9.4 },
        offense: [{id:"O1",num:"1",x:14,y:20},{id:"O2",num:"2",x:31,y:24},{id:"O3",num:"3",x:50,y:46},{id:"O4",num:"4",x:73,y:38},{id:"O5",num:"5",x:84,y:21},{id:"O6",num:"6",x:59,y:17}],
        defense: [{id:"X1",num:"X1",x:19,y:21},{id:"X2",num:"X2",x:34,y:32},{id:"X3",num:"X3",x:50,y:42},{id:"X4",num:"X4",x:69,y:35},{id:"X5",num:"X5",x:80,y:21},{id:"X6",num:"X6",x:59,y:13}]
      },
      {
        title: "Step 3: Soft Wet Lead Pass & Far-Corner Finish (#3 → #2 → Goal)",
        description: "#3 drops a soft wet pass 1m in front of #2's right shoulder so #2 scoops it in stride, freezes GK near-post, and finishes cross-cage into the open right corner.",
        ballHolder: "O2",
        passFrom: "O3",
        passTo: "O2",
        passType: "wet",
        shotTo: { x: 59.5, y: 3.8 },
        gk: { x: 44.5, y: 9.0 },
        options: [
          { from: "O2", to: "O6", passType: "wet", note: "If X1 stunts into #2's driving lane and GK stays high, slip a backdoor wet pass across to #6 sealing on the right post." }
        ],
        offense: [{id:"O1",num:"1",x:14,y:20},{id:"O2",num:"2",x:34,y:18},{id:"O3",num:"3",x:50,y:46},{id:"O4",num:"4",x:74,y:37.5},{id:"O5",num:"5",x:83,y:21.5},{id:"O6",num:"6",x:60,y:17}],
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
        gk: { x: 45, y: 9.3 },
        offense: [{id:"O1",num:"1",x:19,y:18},{id:"O2",num:"2",x:33,y:37},{id:"O3",num:"3",x:50,y:44},{id:"O4",num:"4",x:67,y:37},{id:"O5",num:"5",x:81,y:18},{id:"O6",num:"6",x:45,y:16}],
        defense: [{id:"X1",num:"X1",x:27,y:20},{id:"X2",num:"X2",x:35,y:31},{id:"X3",num:"X3",x:50,y:31},{id:"X4",num:"X4",x:63,y:29},{id:"X5",num:"X5",x:62,y:18}]
      },
      {
        title: "Step 2: Read Shoulders & Explode Out (X5 → #5)",
        description: "The instant #2 cocks to skip cross-cage, X5 explodes out to #5 (stepping off 2m) with LEFT arm high to take away the far corner while GK seals near post and X3 sinks straight back to 2m.",
        ballHolder: "O5",
        passFrom: "O2",
        passTo: "O5",
        passType: "skip",
        gk: { x: 53.5, y: 9.1 },
        offense: [{id:"O1",num:"1",x:19,y:17},{id:"O2",num:"2",x:33,y:36},{id:"O3",num:"3",x:51,y:42.5},{id:"O4",num:"4",x:69,y:34.5},{id:"O5",num:"5",x:80,y:19.5},{id:"O6",num:"6",x:46,y:15}],
        defense: [{id:"X1",num:"X1",x:28,y:20},{id:"X2",num:"X2",x:35,y:32},{id:"X3",num:"X3",x:49,y:24},{id:"X4",num:"X4",x:65,y:31},{id:"X5",num:"X5",x:75,y:19}]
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
        gk: { x: 50, y: 9.6 },
        offense: [{id:"O1",num:"1",x:22,y:44},{id:"O3",num:"3",x:50,y:46},{id:"O5",num:"5",x:78,y:44}],
        defense: [{id:"X3",num:"X3",x:50,y:34},{id:"X5",num:"X5",x:66,y:30}]
      },
      {
        title: "Step 2: Force X3 to Commit & Dish Wide (#3 → #1 → Far Corner)",
        description: "X3 steps up to stop #3 at 5m while X5 shades toward #5. #3 pops a wet pass to #1 on the left wing, who draws GK near-post and buries the open right corner.",
        ballHolder: "O1",
        passFrom: "O3",
        passTo: "O1",
        passType: "wet",
        shotTo: { x: 59.5, y: 3.8 },
        gk: { x: 44.5, y: 9.0 },
        options: [
          { from: "O3", to: "O5", passType: "wet", note: "If X3 shades left toward #1 instead of stepping to #3, dish weak-side to #5 cutting to the right post." }
        ],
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
  },
  // ---------- ADDITIONAL 14 STANDARD WATER POLO PLAYBOOK TEMPLATES (20 TOTAL) ----------
  {
    id: "pb-free-pass-2spot",
    isStandard: true,
    traditionalName: "Free Pass from the 2-Spot: Quick Pick & Slip",
    teamCallName: "Free-2 Pick",
    category: "Free Pass / Timeout",
    side: "offense",
    formation: "3-3",
    overallDescription: "After drawing an ordinary foul outside 6m at the 2-spot, #2 immediately picks up the ball while #1 sets a tight inside pick on X2 or slips backdoor. Forces a split-second switch error for a clean 6m direct shot or wet backdoor dump.",
    whenToUse: "Anytime #2 draws an ordinary foul at 6–7m with 5–12 seconds on the shot clock and X2 drops a hand or turns their head.",
    bestAgainst: "Aggressive pressing defenses that lunge on the whistle or fail to communicate switches on quick free passes.",
    steps: [
      {
        title: "Step 1: Foul Drawn at 6.5m — Immediate Put-In-Play",
        description: "#2 draws the ordinary foul outside 6m, pops hips up immediately, and puts the ball in play with a quick hand-drop while #1 starts a sharp inside cut.",
        ballHolder: "O2",
        gk: { x: 45, y: 9.4 },
        offense: [{id:"O1",num:"1",x:15,y:21},{id:"O2",num:"2",x:28,y:40},{id:"O3",num:"3",x:50,y:46},{id:"O4",num:"4",x:72,y:39},{id:"O5",num:"5",x:84,y:21},{id:"O6",num:"6",x:50,y:17}],
        defense: [{id:"X1",num:"X1",x:21,y:21},{id:"X2",num:"X2",x:31,y:35},{id:"X3",num:"X3",x:50,y:40},{id:"X4",num:"X4",x:69,y:35},{id:"X5",num:"X5",x:79,y:21},{id:"X6",num:"X6",x:50,y:13.5}]
      },
      {
        title: "Step 2: #1 Slips Inside Water Behind X1",
        description: "#2 elevates as if shooting the direct 6m free throw, freezing X2 and X1. #1 explodes across X1's face into open inside water at 3m.",
        ballHolder: "O2",
        gk: { x: 45.5, y: 9.2 },
        offense: [{id:"O1",num:"1",x:27,y:17},{id:"O2",num:"2",x:29,y:38},{id:"O3",num:"3",x:49,y:44},{id:"O4",num:"4",x:73,y:37.5},{id:"O5",num:"5",x:84,y:21},{id:"O6",num:"6",x:54,y:17}],
        defense: [{id:"X1",num:"X1",x:23,y:23},{id:"X2",num:"X2",x:31,y:34},{id:"X3",num:"X3",x:49,y:39},{id:"X4",num:"X4",x:69,y:34},{id:"X5",num:"X5",x:79,y:21},{id:"X6",num:"X6",x:53,y:13.5}]
      },
      {
        title: "Step 3: Wet Lead Pass to #1 for Far-Corner Finish",
        description: "#2 drops a soft wet pass 1m ahead of #1 into open inside water. #1 gathers on the swim, freezes GK near-post, and finishes across into the open right corner before X6 recovers.",
        ballHolder: "O1",
        passFrom: "O2",
        passTo: "O1",
        passType: "wet",
        shotTo: { x: 59.5, y: 3.8 },
        gk: { x: 44.0, y: 9.0 },
        options: [
          { from: "O2", to: "O3", passType: "dry", note: "If X1 stays hip-to-hip and denies #1's slip, reset cleanly up to #3 Point." }
        ],
        offense: [{id:"O1",num:"1",x:33,y:15},{id:"O2",num:"2",x:30,y:37},{id:"O3",num:"3",x:49,y:43},{id:"O4",num:"4",x:74,y:36.5},{id:"O5",num:"5",x:83,y:21.5},{id:"O6",num:"6",x:57,y:17}],
        defense: [{id:"X1",num:"X1",x:26,y:20},{id:"X2",num:"X2",x:32,y:33},{id:"X3",num:"X3",x:49,y:38},{id:"X4",num:"X4",x:69,y:34},{id:"X5",num:"X5",x:79,y:21},{id:"X6",num:"X6",x:55,y:14}]
      }
    ],
    positionBreakdown: {
      offense: [
        { id: "O2", label: "#2 Free-Pass Taker", positioning: "6.5m left flat.", assignment: "Sell the direct 6m shot to freeze X2, then lead #1 with a wet pass into inside water.", technique: "Keep ball behind ear on a high eggbeater so both direct shot and wet dump look identical." },
        { id: "O1", label: "#1 Wing Slipper", positioning: "2m left wing -> slashing to 3m left post.", assignment: "Time your cut on the whistle so you gain inside water while X1 stares at the ball.", technique: "Three explosive freestyle strokes with head up for the wet lead." },
        { id: "O6", label: "#6 Center", positioning: "2m center -> clearing slightly right.", assignment: "Pull X6 two meters right so the left post lane is wide open for #1.", technique: "Seal X6 on your right hip to prevent help." }
      ],
      defense: [
        { id: "X2", label: "X2 (Foul Committer)", positioning: "35u left flat.", assignment: "Immediately get hands up (no second foul!) and zone-block the direct 6m shot.", technique: "Keep hips high and call 'WATCH THE DRIVE!' to X1." },
        { id: "X1", label: "X1 (Wing Defender)", positioning: "Inside water on #1.", assignment: "Never ball-watch on a free pass — keep hand on #1's hip to deny inside water.", technique: "Turn hips early and ride #1 toward the corner." }
      ]
    }
  },
  {
    id: "pb-timeout-goalie-free-pass",
    isStandard: true,
    traditionalName: "Free Pass After Timeout by the Goalie (7-on-6 Release)",
    teamCallName: "Goalie Special",
    category: "Free Pass / Timeout",
    side: "offense",
    formation: "3-3",
    overallDescription: "Classic post-timeout special play when the offense starts with a free pass from the goalkeeper (or half-court restart with GK pushing up). Creates a surprise overload or immediate long-ball release to a sprinting wing before the defense locks matchups.",
    whenToUse: "After a timeout with 8–20 seconds left in a quarter or trailing by 1 late in the 4th quarter.",
    bestAgainst: "Defenses that settle too slowly after a timeout or lose track of the weak-side sprinter on the whistle.",
    steps: [
      {
        title: "Step 1: Post-Timeout Stack & Goalie Free Pass Setup",
        description: "Offense stacks #1 and #2 tight on the left side while #5 hides wide right. Goalie/restart passer (#3 at mid-pool) holds the ball on the whistle.",
        ballHolder: "O3",
        gk: { x: 50, y: 9.6 },
        offense: [{id:"O1",num:"1",x:24,y:28},{id:"O2",num:"2",x:30,y:34},{id:"O3",num:"3",x:50,y:54},{id:"O4",num:"4",x:70,y:38},{id:"O5",num:"5",x:86,y:32},{id:"O6",num:"6",x:46,y:19}],
        defense: [{id:"X1",num:"X1",x:28,y:25},{id:"X2",num:"X2",x:34,y:31},{id:"X3",num:"X3",x:50,y:44},{id:"X4",num:"X4",x:68,y:34},{id:"X5",num:"X5",x:80,y:27},{id:"X6",num:"X6",x:48,y:15}]
      },
      {
        title: "Step 2: Double Cross-Pick & Weak-Side Release",
        description: "#4 sets a legal pick for #5 curling into the right post while #1 and #2 clear hard left, pulling X1/X2 away from the cage.",
        ballHolder: "O3",
        gk: { x: 52.5, y: 9.4 },
        offense: [{id:"O1",num:"1",x:15,y:18},{id:"O2",num:"2",x:28,y:38},{id:"O3",num:"3",x:50,y:49},{id:"O4",num:"4",x:74,y:36},{id:"O5",num:"5",x:67,y:18},{id:"O6",num:"6",x:44,y:18}],
        defense: [{id:"X1",num:"X1",x:21,y:20},{id:"X2",num:"X2",x:33,y:33},{id:"X3",num:"X3",x:50,y:41},{id:"X4",num:"X4",x:72,y:32},{id:"X5",num:"X5",x:76,y:24},{id:"X6",num:"X6",x:47,y:15}]
      },
      {
        title: "Step 3: Long Pinpoint Lob to #5 Inside Water",
        description: "The restart passer lofts a high-arc pass over X4/X5 right onto #5's open inside hand for a 1-on-0 finish into the open left corner away from GK.",
        ballHolder: "O5",
        passFrom: "O3",
        passTo: "O5",
        passType: "lob",
        shotTo: { x: 40.5, y: 3.8 },
        gk: { x: 54.5, y: 9.0 },
        options: [
          { from: "O3", to: "O4", passType: "dry", note: "If X4 and X5 switch early onto #5's curl, hit #4 popping into the 5m right flat." }
        ],
        offense: [{id:"O1",num:"1",x:15,y:18},{id:"O2",num:"2",x:28,y:38},{id:"O3",num:"3",x:50,y:47},{id:"O4",num:"4",x:74,y:35},{id:"O5",num:"5",x:63,y:15},{id:"O6",num:"6",x:44,y:18}],
        defense: [{id:"X1",num:"X1",x:21,y:20},{id:"X2",num:"X2",x:33,y:33},{id:"X3",num:"X3",x:50,y:39},{id:"X4",num:"X4",x:71,y:30},{id:"X5",num:"X5",x:71,y:20},{id:"X6",num:"X6",x:50,y:14}]
      }
    ],
    positionBreakdown: {
      offense: [
        { id: "O3", label: "GK / Restart Passer", positioning: "Mid-pool restart line.", assignment: "Read X5's trail on the pick — fire the instant #5 clears #4's shoulder.", technique: "High-release wrist flick with soft touch so #5 catches in stride." },
        { id: "O5", label: "#5 Weak-Side Cutter", positioning: "Wide right -> curling hard to right post.", assignment: "Rub tight off #4's hip to lose X5 and show a high target hand at 3m.", technique: "Sell a step outward before exploding inside." },
        { id: "O4", label: "#4 Pick Setter", positioning: "Right flat 5.5m.", assignment: "Hold stationary water to screen X5 cleanly without committing an offensive foul.", technique: "Keep hands visible above water so referees never call a moving pick." }
      ],
      defense: [
        { id: "X4", label: "X4 (Flat Defender)", positioning: "Right flat.", assignment: "Call 'SWITCH!' loudly the instant #5 curls off #4.", technique: "Drop hips immediately to take #5's inside lane." },
        { id: "X5", label: "X5 (Wing Defender)", positioning: "Trailing #5.", assignment: "Communicate the switch and bump out onto #4 so nobody is left unguarded.", technique: "Never chase blindly around the outside of a post-timeout pick." }
      ]
    }
  },
  {
    id: "pb-42-16-skip-post",
    isStandard: true,
    traditionalName: "4-2 Man-Up: 1-to-6 Skip & Far-Post Dump",
    teamCallName: "Ocean Skip",
    category: "6-on-5",
    side: "offense",
    formation: "4-2",
    overallDescription: "In USA 4-2 man-up, #1 (Left Wing) attacks the goal line to pull the entire defense left, then fires a skip pass to #6 (Right Wing) who immediately feeds #3 (Right Post) or shoots.",
    whenToUse: "When the 5-on-6 defense shifts aggressively toward the ball-side wing on 6-on-5.",
    bestAgainst: "Over-shifting wing-press 5-on-6 units.",
    steps: [
      {
        title: "Step 1: #1 Walks In on Left Wing",
        description: "#1 walks in toward the left post with hips high, forcing X1, X5, and the GK (hugging left post) to collapse left while #6 prepares to step out on the weak wing.",
        ballHolder: "O1",
        gk: { x: 42.5, y: 8.8 },
        offense: [{id:"O1",num:"1",x:16,y:15},{id:"O2",num:"2",x:38,y:15},{id:"O3",num:"3",x:62,y:15},{id:"O4",num:"4",x:33,y:36},{id:"O5",num:"5",x:66,y:36},{id:"O6",num:"6",x:84,y:16.5}],
        defense: [{id:"X1",num:"X1",x:23,y:17},{id:"X2",num:"X2",x:38,y:28},{id:"X3",num:"X3",x:58,y:28},{id:"X4",num:"X4",x:74,y:19},{id:"X5",num:"X5",x:44,y:15}]
      },
      {
        title: "Step 2: Cross-Pool Skip (#1 → #6)",
        description: "#1 zips a flat skip pass across to #6 stepping off 2m into a clean shooting pocket (righty step-out / lefty advantage) while GK pushes late across cage.",
        ballHolder: "O6",
        passFrom: "O1",
        passTo: "O6",
        passType: "skip",
        gk: { x: 49.5, y: 9.2 },
        offense: [{id:"O1",num:"1",x:16,y:15.5},{id:"O2",num:"2",x:38.5,y:14.5},{id:"O3",num:"3",x:62,y:14.5},{id:"O4",num:"4",x:34,y:35},{id:"O5",num:"5",x:65,y:34},{id:"O6",num:"6",x:79.5,y:18.5}],
        defense: [{id:"X1",num:"X1",x:24,y:17},{id:"X2",num:"X2",x:40,y:28},{id:"X3",num:"X3",x:62,y:27},{id:"X4",num:"X4",x:75,y:17},{id:"X5",num:"X5",x:52,y:15}]
      },
      {
        title: "Step 3: #6 Pumps GK & Lobs #3 Post Back Across",
        description: "#6 fakes the near-side shot to force GK onto the right post, then floats a touch lob over X4 to #3 on the right post for a point-blank finish back into the open left corner.",
        ballHolder: "O3",
        passFrom: "O6",
        passTo: "O3",
        passType: "lob",
        shotTo: { x: 40.5, y: 3.8 },
        gk: { x: 56.5, y: 9.0 },
        options: [
          { from: "O6", to: "O5", passType: "dry", note: "If X4 stops short and X5 stays glued to #3 Post, reset out to #5 Right Flat to restart the swing." }
        ],
        offense: [{id:"O1",num:"1",x:16.5,y:16},{id:"O2",num:"2",x:39,y:14.5},{id:"O3",num:"3",x:61,y:13.5},{id:"O4",num:"4",x:35,y:34.5},{id:"O5",num:"5",x:64,y:33.5},{id:"O6",num:"6",x:79,y:18.5}],
        defense: [{id:"X1",num:"X1",x:25,y:17},{id:"X2",num:"X2",x:42,y:28},{id:"X3",num:"X3",x:64,y:26},{id:"X4",num:"X4",x:76,y:16},{id:"X5",num:"X5",x:55,y:15}]
      }
    ],
    positionBreakdown: {
      offense: [
        { id: "O1", label: "#1 Left Wing", positioning: "2m left wing.", assignment: "Walk in to freeze X1 & GK, then fire a flat skip to #6.", technique: "Keep ball dry and high so you can skip on one motion." },
        { id: "O6", label: "#6 Right Wing", positioning: "2m right wing.", assignment: "Catch ready to shoot; if X4 closes out hard, lob cleanly to #3.", technique: "Eyes on near corner before floating the pass to #3." },
        { id: "O3", label: "#3 Far Right Post", positioning: "2m right post.", assignment: "Hold X5 on your back and finish one-touch.", technique: "Two-hand guide shot — never pull the ball under." }
      ],
      defense: [
        { id: "X4", label: "X4 (Right Wing Def)", positioning: "Right wing lane.", assignment: "Close out under control with LEFT arm up so #6 cannot both shoot and lob.", technique: "Stop 1m short of #6 instead of flying past." }
      ]
    }
  },
  {
    id: "pb-42-near-post-lob",
    isStandard: true,
    traditionalName: "4-2 Man-Up: Near-Post Pop & Over-the-Top Lob",
    teamCallName: "Pop-2",
    category: "6-on-5",
    side: "offense",
    formation: "4-2",
    overallDescription: "When the defense presses #4 and fronts #2 hard, #1 steps out from the wing to open a high-angle lob right over X1's head to #2 popping to the near post.",
    whenToUse: "Against fronting 5-on-6 defenses that deny flat entry passes to the 2-post.",
    bestAgainst: "High-fronting bottom defenders.",
    steps: [
      {
        title: "Step 1: #4 Feeds #1 on the Wing",
        description: "#4 swings to #1 while X1 steps up to press #1, X5 fronts #2, and GK hugs the left strong post.",
        ballHolder: "O1",
        passFrom: "O4",
        passTo: "O1",
        passType: "dry",
        gk: { x: 42.5, y: 8.8 },
        offense: [{id:"O1",num:"1",x:15,y:17},{id:"O2",num:"2",x:38,y:15},{id:"O3",num:"3",x:62,y:15},{id:"O4",num:"4",x:33,y:36},{id:"O5",num:"5",x:66,y:36},{id:"O6",num:"6",x:84,y:17.5}],
        defense: [{id:"X1",num:"X1",x:22,y:18},{id:"X2",num:"X2",x:36,y:28},{id:"X3",num:"X3",x:61,y:28},{id:"X4",num:"X4",x:78,y:18},{id:"X5",num:"X5",x:44,y:17}]
      },
      {
        title: "Step 2: #2 Spins Off X5's Hip for Far-Corner Lob Finish",
        description: "#2 seals X5 high and pops 1m toward the goal line while perimeter players shift; #1 lofts a touch lob over X1/X5 into #2's hand to redirect into the open right corner away from GK.",
        ballHolder: "O2",
        passFrom: "O1",
        passTo: "O2",
        passType: "lob",
        shotTo: { x: 59.5, y: 3.8 },
        gk: { x: 44.5, y: 8.9 },
        options: [
          { from: "O1", to: "O4", passType: "dry", note: "If X5 stays behind #2 to deny the spin-out lob, reset cleanly up to #4 Left Flat." }
        ],
        offense: [{id:"O1",num:"1",x:16,y:17},{id:"O2",num:"2",x:40,y:13},{id:"O3",num:"3",x:63,y:14.5},{id:"O4",num:"4",x:33,y:34.5},{id:"O5",num:"5",x:65,y:35},{id:"O6",num:"6",x:81.5,y:18.5}],
        defense: [{id:"X1",num:"X1",x:22,y:18},{id:"X2",num:"X2",x:38,y:27},{id:"X3",num:"X3",x:61,y:28},{id:"X4",num:"X4",x:78,y:18},{id:"X5",num:"X5",x:44,y:18}]
      }
    ],
    positionBreakdown: {
      offense: [
        { id: "O1", label: "#1 Left Wing", positioning: "2m left wing.", assignment: "Wait for #2 to seal X5 high, then loft a soft lob onto #2's far shoulder.", technique: "High elbow release with backspin." },
        { id: "O2", label: "#2 Left Post", positioning: "2m left post.", assignment: "Step up into X5's chest, then seal and spin toward the cage.", technique: "Keep one hand free to redirect the lob." }
      ],
      defense: [
        { id: "X5", label: "X5 (Center Bottom)", positioning: "Fronting #2.", assignment: "Never let #2 get behind you on the goal-line side — keep one hip on the goal line.", technique: "Use peripheral vision to track #1's release." }
      ]
    }
  },
  {
    id: "pb-42-post-cross",
    isStandard: true,
    traditionalName: "4-2 Man-Up: 2-Post Cross (X-Play)",
    teamCallName: "X-Cross",
    category: "6-on-5",
    side: "offense",
    formation: "4-2",
    overallDescription: "Both 2m posts (#2 and #3) cross simultaneously in front of the cage, creating a natural rub on X5 and opening an instant pocket pass from #4 or #5.",
    whenToUse: "Mid-clock 6-on-5 when static 4-2 passing isn't moving the bottom defender.",
    bestAgainst: "Man-oriented or sticky bottom-post defenders.",
    steps: [
      {
        title: "Step 1: #4 Holds Top — Posts Initiate Cross",
        description: "#4 holds at 5m while #2 and #3 swim across each other at 2.5m.",
        ballHolder: "O4",
        gk: { x: 45.5, y: 9.4 },
        offense: [{id:"O1",num:"1",x:14,y:16},{id:"O2",num:"2",x:44,y:16},{id:"O3",num:"3",x:56,y:14},{id:"O4",num:"4",x:34,y:36},{id:"O5",num:"5",x:66,y:36},{id:"O6",num:"6",x:85,y:17}],
        defense: [{id:"X1",num:"X1",x:22,y:18},{id:"X2",num:"X2",x:37,y:28},{id:"X3",num:"X3",x:62,y:28},{id:"X4",num:"X4",x:78,y:18},{id:"X5",num:"X5",x:50,y:16}]
      },
      {
        title: "Step 2: #3 Emerges Open on Left Post (#4 → #3 → Left Corner)",
        description: "X5 and GK drift right tracking #2's cut as #3 pops free on the left post; #4 fires a crisp wet pass for an instant finish into the open left corner.",
        ballHolder: "O3",
        passFrom: "O4",
        passTo: "O3",
        passType: "wet",
        shotTo: { x: 40.5, y: 3.8 },
        gk: { x: 51.5, y: 9.3 },
        options: [
          { from: "O4", to: "O5", passType: "dry", note: "If X5 switches cleanly onto #3, swing immediately across to #5 Right Flat." }
        ],
        offense: [{id:"O1",num:"1",x:15,y:16.5},{id:"O2",num:"2",x:61,y:15},{id:"O3",num:"3",x:39,y:14},{id:"O4",num:"4",x:34,y:34},{id:"O5",num:"5",x:65,y:34.5},{id:"O6",num:"6",x:82.5,y:18}],
        defense: [{id:"X1",num:"X1",x:24,y:18},{id:"X2",num:"X2",x:39,y:27},{id:"X3",num:"X3",x:62,y:28},{id:"X4",num:"X4",x:77,y:18},{id:"X5",num:"X5",x:54,y:16}]
      }
    ],
    positionBreakdown: {
      offense: [
        { id: "O3", label: "#3 Crossing Post", positioning: "Right post -> crossing to Left post.", assignment: "Cut underneath #2 cleanly and pop hips up at the left post.", technique: "Show target hand as soon as you clear midline." },
        { id: "O4", label: "#4 Left Flat", positioning: "5m left flat.", assignment: "Time your pass to hit #3 the instant they clear X5.", technique: "Keep ball dry until the lane opens." }
      ],
      defense: [
        { id: "X5", label: "X5 (Bottom Center)", positioning: "2m midline.", assignment: "Stay square at midline and hand off the cross instead of chasing one post.", technique: "Communicate loudly with X1 and X4." }
      ]
    }
  },
  {
    id: "pb-6m-direct-dump",
    isStandard: true,
    traditionalName: "6m Direct Foul: Fake-Shot & Dump to 2m",
    teamCallName: "Foul-Dump",
    category: "Free Pass / Timeout",
    side: "offense",
    formation: "3-3",
    overallDescription: "When #3 draws a foul right outside 6m, everyone expects a direct shot. #3 loads up on a high eggbeater, draws X3 and X6's eyes, and snaps a quick wet entry to #6 Center.",
    whenToUse: "Ordinary foul at 6–6.5m when #6 has inside position on X6.",
    bestAgainst: "Defenses that freeze and put two hands up expecting a direct 6m blast.",
    steps: [
      {
        title: "Step 1: Foul at 6m — #3 Loads Direct Shot",
        description: "#3 puts the ball in play immediately and raises the ball high as if firing a direct 6m shot.",
        ballHolder: "O3",
        gk: { x: 50, y: 9.5 },
        offense: [{id:"O1",num:"1",x:15,y:21},{id:"O2",num:"2",x:28,y:39},{id:"O3",num:"3",x:50,y:43},{id:"O4",num:"4",x:72,y:39},{id:"O5",num:"5",x:85,y:21},{id:"O6",num:"6",x:50,y:17}],
        defense: [{id:"X1",num:"X1",x:21,y:21},{id:"X2",num:"X2",x:32,y:35},{id:"X3",num:"X3",x:50,y:37},{id:"X4",num:"X4",x:68,y:35},{id:"X5",num:"X5",x:79,y:21},{id:"X6",num:"X6",x:50,y:13.5}]
      },
      {
        title: "Step 2: Wet Dump to #6 Center for Sweep Shot",
        description: "While X3 jumps straight up and GK cheats right, #3 drops a crisp wet pass onto #6's right hand for a quick sweep into the open left corner.",
        ballHolder: "O6",
        passFrom: "O3",
        passTo: "O6",
        passType: "wet",
        shotTo: { x: 40.5, y: 3.8 },
        gk: { x: 52.5, y: 9.2 },
        options: [
          { from: "O6", to: "O2", passType: "dry", note: "If X2 and X4 crash onto #6 Center, kick out to #2 stepping into the 5m left flat." }
        ],
        offense: [{id:"O1",num:"1",x:15,y:20},{id:"O2",num:"2",x:28,y:37.5},{id:"O3",num:"3",x:50,y:42},{id:"O4",num:"4",x:72,y:37.5},{id:"O5",num:"5",x:84,y:20},{id:"O6",num:"6",x:49,y:16.5}],
        defense: [{id:"X1",num:"X1",x:21,y:21},{id:"X2",num:"X2",x:33,y:34},{id:"X3",num:"X3",x:50,y:36},{id:"X4",num:"X4",x:67,y:34},{id:"X5",num:"X5",x:79,y:21},{id:"X6",num:"X6",x:52,y:14}]
      }
    ],
    positionBreakdown: {
      offense: [
        { id: "O3", label: "#3 Point", positioning: "6m center.", assignment: "Sell the direct shot with eyes on the top corner, then snap a wet pass to #6's free shoulder.", technique: "Drop wrist cleanly without telegraphing." },
        { id: "O6", label: "#6 Center", positioning: "2m center.", assignment: "Seal X6 on your hip the second the foul whistle blows.", technique: "Keep hips horizontal and finish with a quick backhand or sweep." }
      ],
      defense: [
        { id: "X6", label: "X6 (Center Defender)", positioning: "Behind #6.", assignment: "Never relax on a 6m foul — stay heavy on #6's hip to deny the quick dump.", technique: "Keep one hand ready to poke the wet entry." }
      ]
    }
  },
  {
    id: "pb-corner-throw-buzzer",
    isStandard: true,
    traditionalName: "Corner Throw: Quick-Hitter / Buzzer Beater",
    teamCallName: "Corner Flash",
    category: "Free Pass / Timeout",
    side: "offense",
    formation: "3-3",
    overallDescription: "On a 2m corner throw with low clock, #1 puts the ball in play immediately while #4 flashes hard into the high slot for an instant catch-and-shoot.",
    whenToUse: "2m corner throw with 2–5 seconds left on the shot clock or quarter clock.",
    bestAgainst: "Defenses that get caught watching the corner thrower.",
    steps: [
      {
        title: "Step 1: #1 Sets at 2m Corner — #4 Times Flash",
        description: "#1 holds at the 2m corner (drawing GK to the left post) while #4 fakes low and flashes hard toward the 5m slot.",
        ballHolder: "O1",
        gk: { x: 42, y: 8.8 },
        offense: [{id:"O1",num:"1",x:12,y:15},{id:"O2",num:"2",x:26,y:36},{id:"O3",num:"3",x:48,y:44},{id:"O4",num:"4",x:68,y:32},{id:"O5",num:"5",x:84,y:19},{id:"O6",num:"6",x:48,y:17}],
        defense: [{id:"X1",num:"X1",x:19,y:17},{id:"X2",num:"X2",x:30,y:32},{id:"X3",num:"X3",x:48,y:38},{id:"X4",num:"X4",x:68,y:27},{id:"X5",num:"X5",x:78,y:19},{id:"X6",num:"X6",x:48,y:14}]
      },
      {
        title: "Step 2: Crisp Dry Pass to #4 for Open Right-Corner One-Timer",
        description: "#1 hits #4 in stride at 5.5m; #4 fires an instant one-touch shot into the open right corner before GK or X4 can recover across.",
        ballHolder: "O4",
        passFrom: "O1",
        passTo: "O4",
        passType: "dry",
        shotTo: { x: 59.5, y: 3.8 },
        gk: { x: 47.5, y: 9.2 },
        options: [
          { from: "O1", to: "O3", passType: "dry", note: "If X4 stays attached to #4's hip, hit #3 Point flashing down the middle seam." }
        ],
        offense: [{id:"O1",num:"1",x:12,y:15},{id:"O2",num:"2",x:26,y:35},{id:"O3",num:"3",x:47,y:43},{id:"O4",num:"4",x:58,y:36},{id:"O5",num:"5",x:83,y:20},{id:"O6",num:"6",x:49,y:17}],
        defense: [{id:"X1",num:"X1",x:19,y:17},{id:"X2",num:"X2",x:32,y:32},{id:"X3",num:"X3",x:49,y:38},{id:"X4",num:"X4",x:64,y:28},{id:"X5",num:"X5",x:78,y:19},{id:"X6",num:"X6",x:48,y:14}]
      }
    ],
    positionBreakdown: {
      offense: [
        { id: "O1", label: "#1 Corner Thrower", positioning: "2m left corner.", assignment: "Put the ball in play fast and lead #4 dry into their shooting hand.", technique: "Quick release without stepping offside." },
        { id: "O4", label: "#4 Flash Shooter", positioning: "Right flat -> flashing into slot.", assignment: "Pop hips high on the catch and release immediately.", technique: "Catch with shooting hand already loaded." }
      ],
      defense: [
        { id: "X4", label: "X4 (Flat Defender)", positioning: "Tracking #4.", assignment: "Stay attached to #4's hip on the flash and get your zone-block arm up.", technique: "Never turn your head away from your cutter on a corner throw." }
      ]
    }
  },
  {
    id: "pb-hc-wing-drive",
    isStandard: true,
    traditionalName: "6-on-6 Offense: Inside-Water Wing Drive",
    teamCallName: "Jet Drive",
    category: "half-court",
    side: "offense",
    formation: "3-3",
    overallDescription: "Classic front-court drive play: #2 passes to #3 while #1 wins inside water against a high-pressing X1 and drives straight to the left post for a wet pass or exclusion.",
    whenToUse: "Whenever X1 overplays the passing lane on the wing.",
    bestAgainst: "Tight man-to-man press defenses.",
    steps: [
      {
        title: "Step 1: #2 Swings to #3 — #1 Sets Up Press",
        description: "#2 passes up to #3 at the point while #1 takes one step out to bait X1 high.",
        ballHolder: "O3",
        passFrom: "O2",
        passTo: "O3",
        passType: "dry",
        gk: { x: 50, y: 9.6 },
        offense: [{id:"O1",num:"1",x:15,y:24},{id:"O2",num:"2",x:28,y:39},{id:"O3",num:"3",x:50,y:46},{id:"O4",num:"4",x:72,y:39},{id:"O5",num:"5",x:85,y:22},{id:"O6",num:"6",x:54,y:17}],
        defense: [{id:"X1",num:"X1",x:19,y:26},{id:"X2",num:"X2",x:32,y:36},{id:"X3",num:"X3",x:50,y:40},{id:"X4",num:"X4",x:68,y:36},{id:"X5",num:"X5",x:79,y:22},{id:"X6",num:"X6",x:54,y:13.5}]
      },
      {
        title: "Step 2: #1 Explodes Inside Water & Finishes Far Corner",
        description: "#1 hooks inside water past X1 toward the left post; #3 delivers a soft wet lead pass and #1 finishes cross-cage into the open right corner away from GK.",
        ballHolder: "O1",
        passFrom: "O3",
        passTo: "O1",
        passType: "wet",
        shotTo: { x: 59.5, y: 3.8 },
        gk: { x: 44.5, y: 9.0 },
        options: [
          { from: "O1", to: "O6", passType: "wet", note: "If X6 slides over to stop #1's drive, slip a short wet pass to #6 wide open at the right post." }
        ],
        offense: [{id:"O1",num:"1",x:33,y:15},{id:"O2",num:"2",x:24,y:36},{id:"O3",num:"3",x:49,y:44},{id:"O4",num:"4",x:73,y:38},{id:"O5",num:"5",x:84,y:21},{id:"O6",num:"6",x:58,y:17}],
        defense: [{id:"X1",num:"X1",x:28,y:19},{id:"X2",num:"X2",x:30,y:34},{id:"X3",num:"X3",x:49,y:39},{id:"X4",num:"X4",x:68,y:36},{id:"X5",num:"X5",x:79,y:22},{id:"X6",num:"X6",x:57,y:14}]
      }
    ],
    positionBreakdown: {
      offense: [
        { id: "O1", label: "#1 Wing Driver", positioning: "Left wing -> slashing to left post.", assignment: "Gain inside water on X1 and sprint hard to 2.5m.", technique: "Keep hips on top of the water and never slow down before the catch." },
        { id: "O3", label: "#3 Point Passer", positioning: "Point 6m.", assignment: "Lead #1 with a wet pass 1m ahead of their inside hand.", technique: "High-hip release with eyes scanning the left post." }
      ],
      defense: [
        { id: "X1", label: "X1 (Wing Defender)", positioning: "Pressing #1.", assignment: "Stay on the goal-side hip — never let #1 cross your face into inside water.", technique: "Flip onto stomach immediately if beaten and avoid pulling back (exclusion)." }
      ]
    }
  },
  {
    id: "pb-hc-center-kickout",
    isStandard: true,
    traditionalName: "6-on-6 Offense: 3-to-6 Center Entry & Kick-Out",
    teamCallName: "Inside-Out",
    category: "half-court",
    side: "offense",
    formation: "3-3",
    overallDescription: "Feeding #6 Center collapses the defense into a double-team. #6 immediately kicks the ball back out to the unguarded perimeter shooter (#4) for a clean 5m walk-in shot.",
    whenToUse: "Against crash-happy defenses that automatically double #6 on every entry.",
    bestAgainst: "Aggressive M-drop and crash-to-set teams.",
    steps: [
      {
        title: "Step 1: Wet Entry from #3 to #6 Center",
        description: "#3 delivers a clean wet pass into #6 Center, immediately triggering X4 to crash down onto #6.",
        ballHolder: "O6",
        passFrom: "O3",
        passTo: "O6",
        passType: "wet",
        gk: { x: 50, y: 9.4 },
        offense: [{id:"O1",num:"1",x:15,y:21},{id:"O2",num:"2",x:28,y:39},{id:"O3",num:"3",x:50,y:46},{id:"O4",num:"4",x:72,y:39},{id:"O5",num:"5",x:85,y:21},{id:"O6",num:"6",x:50,y:17}],
        defense: [{id:"X1",num:"X1",x:21,y:21},{id:"X2",num:"X2",x:33,y:34},{id:"X3",num:"X3",x:50,y:39},{id:"X4",num:"X4",x:60,y:25},{id:"X5",num:"X5",x:79,y:21},{id:"X6",num:"X6",x:50,y:13.5}]
      },
      {
        title: "Step 2: Quick Kick-Out (#6 → #4) for Cross-Cage Open Corner",
        description: "#6 feels X4 crashing from the right flat and pops a crisp kick-out pass to #4 stepping in; #4 rips cross-cage into the open left corner away from GK.",
        ballHolder: "O4",
        passFrom: "O6",
        passTo: "O4",
        passType: "dry",
        shotTo: { x: 40.5, y: 3.8 },
        gk: { x: 51.8, y: 9.2 },
        options: [
          { from: "O4", to: "O5", passType: "dry", note: "If X4 recovers high onto #4, swing one extra pass down to #5 stepping off the right wing." }
        ],
        offense: [{id:"O1",num:"1",x:15.5,y:20},{id:"O2",num:"2",x:29,y:38},{id:"O3",num:"3",x:50,y:44.5},{id:"O4",num:"4",x:68,y:34},{id:"O5",num:"5",x:82,y:21.5},{id:"O6",num:"6",x:50,y:17}],
        defense: [{id:"X1",num:"X1",x:21,y:21},{id:"X2",num:"X2",x:34,y:34},{id:"X3",num:"X3",x:50,y:38},{id:"X4",num:"X4",x:62,y:26},{id:"X5",num:"X5",x:79,y:21},{id:"X6",num:"X6",x:50,y:13.5}]
      }
    ],
    positionBreakdown: {
      offense: [
        { id: "O6", label: "#6 Center", positioning: "2m center.", assignment: "Protect the ball on the crash, read which flat defender dropped, and kick out fast.", technique: "Keep ball dry away from the crasher's reaching hand." },
        { id: "O4", label: "#4 Right Flat", positioning: "Right flat -> stepping into 5m.", assignment: "Step 1m closer with hips up as soon as X4 crashes so you can shoot on the catch.", technique: "One-step elevation into a high-corner finish." }
      ],
      defense: [
        { id: "X4", label: "X4 (Crash Defender)", positioning: "Dropping off #4.", assignment: "If #6 keeps control, sprint back out immediately with arms high to contest #4.", technique: "Two explosive strokes back out into a zone block." }
      ]
    }
  },
  {
    id: "pb-hc-pick-roll-2",
    isStandard: true,
    traditionalName: "6-on-6 Offense: Pick-and-Roll at the 2-Spot",
    teamCallName: "2-Roll",
    category: "half-court",
    side: "offense",
    formation: "3-3",
    overallDescription: "#3 sets a high perimeter pick on X2, freeing #2 to walk into the middle for a high-percentage 5m shot or dump to #3 rolling inside.",
    whenToUse: "Against tight press teams that struggle with perimeter switches.",
    bestAgainst: "Strict man-to-man press defenses.",
    steps: [
      {
        title: "Step 1: #3 Sets Pick for #2 Ball-Carrier",
        description: "#2 dribbles toward the middle as #3 holds stationary water on X2's inside hip.",
        ballHolder: "O2",
        gk: { x: 46, y: 9.4 },
        offense: [{id:"O1",num:"1",x:15,y:21},{id:"O2",num:"2",x:34,y:40},{id:"O3",num:"3",x:44,y:38},{id:"O4",num:"4",x:72,y:39},{id:"O5",num:"5",x:85,y:21},{id:"O6",num:"6",x:54,y:17}],
        defense: [{id:"X1",num:"X1",x:21,y:21},{id:"X2",num:"X2",x:37,y:36},{id:"X3",num:"X3",x:48,y:36},{id:"X4",num:"X4",x:68,y:35},{id:"X5",num:"X5",x:79,y:21},{id:"X6",num:"X6",x:54,y:13.5}]
      },
      {
        title: "Step 2: #2 Walks Into Open Slot & Fires Far Corner",
        description: "X2 gets caught on the pick; #2 walks cleanly into the 5m slot and rips cross-cage into the open right corner away from GK.",
        ballHolder: "O2",
        shotTo: { x: 59.5, y: 3.8 },
        gk: { x: 47.5, y: 9.3 },
        options: [
          { from: "O2", to: "O3", passType: "wet", note: "If X3 steps up hard to wall off #2's slot shot, drop a wet pass to #3 rolling inside." }
        ],
        offense: [{id:"O1",num:"1",x:15,y:20},{id:"O2",num:"2",x:45,y:34},{id:"O3",num:"3",x:39,y:28},{id:"O4",num:"4",x:73,y:37.5},{id:"O5",num:"5",x:84,y:21},{id:"O6",num:"6",x:56,y:17}],
        defense: [{id:"X1",num:"X1",x:21,y:21},{id:"X2",num:"X2",x:38,y:34},{id:"X3",num:"X3",x:49,y:34},{id:"X4",num:"X4",x:68,y:35},{id:"X5",num:"X5",x:79,y:21},{id:"X6",num:"X6",x:55,y:13.5}]
      }
    ],
    positionBreakdown: {
      offense: [
        { id: "O2", label: "#2 Ball-Carrier", positioning: "Left flat -> driving middle.", assignment: "Brush shoulder-to-shoulder off #3's pick and elevate immediately.", technique: "Keep head up to read whether X3 switches." },
        { id: "O3", label: "#3 Screener", positioning: "Point -> rolling to 3m.", assignment: "Hold legal stationary water, then roll inside if X3 jumps #2.", technique: "Keep hands above water on contact." }
      ],
      defense: [
        { id: "X3", label: "X3 (Help Defender)", positioning: "Point.", assignment: "Call 'SWITCH!' early and step directly into #2's shooting lane.", technique: "Stay balanced so you can block #2's shot." }
      ]
    }
  },
  {
    id: "pb-hc-double-post",
    isStandard: true,
    traditionalName: "6-on-6 Offense: Double-Post Split Offense",
    teamCallName: "Twin Towers",
    category: "half-court",
    side: "offense",
    formation: "4-2",
    overallDescription: "Bringing a second attacker into 2m creates a 4-2 double-post look in 6-on-6, neutralizing a single 2m drop and forcing the defense to cover two inside sealers at once.",
    whenToUse: "When the opponent's 3-drop or M-drop is shutting down your single 2m center.",
    bestAgainst: "Heavy single-center drop defenses.",
    steps: [
      {
        title: "Step 1: #1 Drives In to Form Double Post",
        description: "#1 slides into the left post alongside #6 on the right post, stretching X6 and forcing a second defender deep.",
        ballHolder: "O4",
        gk: { x: 53.5, y: 9.4 },
        offense: [{id:"O1",num:"1",x:38,y:17},{id:"O2",num:"2",x:18,y:25},{id:"O3",num:"3",x:36,y:40},{id:"O4",num:"4",x:64,y:40},{id:"O5",num:"5",x:82,y:25},{id:"O6",num:"6",x:62,y:17}],
        defense: [{id:"X1",num:"X1",x:39,y:14},{id:"X2",num:"X2",x:23,y:24},{id:"X3",num:"X3",x:38,y:34},{id:"X4",num:"X4",x:62,y:34},{id:"X5",num:"X5",x:77,y:24},{id:"X6",num:"X6",x:61,y:14}]
      },
      {
        title: "Step 2: Wet Feed to Weak-Side Post (#4 → #1 → Left Corner)",
        description: "#4 looks right at #6, then snaps a crisp wet entry to #1 sealing X1 on the left post for an instant finish into the open left corner before GK can recover across.",
        ballHolder: "O1",
        passFrom: "O4",
        passTo: "O1",
        passType: "wet",
        shotTo: { x: 40.5, y: 3.8 },
        gk: { x: 51.5, y: 9.2 },
        options: [
          { from: "O4", to: "O6", passType: "wet", note: "If X3 drops into the cross-post lane to #1, feed #6 directly on the strong-side right post." }
        ],
        offense: [{id:"O1",num:"1",x:40,y:16},{id:"O2",num:"2",x:18,y:24},{id:"O3",num:"3",x:36,y:38.5},{id:"O4",num:"4",x:64,y:38.5},{id:"O5",num:"5",x:81,y:24},{id:"O6",num:"6",x:62,y:17}],
        defense: [{id:"X1",num:"X1",x:42,y:14},{id:"X2",num:"X2",x:24,y:24},{id:"X3",num:"X3",x:39,y:32},{id:"X4",num:"X4",x:62,y:33},{id:"X5",num:"X5",x:77,y:24},{id:"X6",num:"X6",x:61,y:14}]
      }
    ],
    positionBreakdown: {
      offense: [
        { id: "O1", label: "#1 Left Post", positioning: "Left post 2.5m.", assignment: "Seal X1 on your inside hip and demand the wet pass.", technique: "Keep wide eggbeater base and high target hand." },
        { id: "O4", label: "#4 Right Flat", positioning: "Right flat 5m.", assignment: "Read which post has cleaner inside water and feed immediately.", technique: "Look off the help defender before passing." }
      ],
      defense: [
        { id: "X3", label: "X3 (Top Help)", positioning: "Left perimeter.", assignment: "Drop into the seam between #3 and #1 to deter the cross-entry.", technique: "Keep hips angled to see both posts." }
      ]
    }
  },
  {
    id: "pb-counter-2on1-outlet",
    isStandard: true,
    traditionalName: "Counterattack: 2-on-1 Goalie Outlet Finish",
    teamCallName: "Rocket 2-1",
    category: "counterattack",
    side: "offense",
    formation: "counter",
    overallDescription: "Fast 2-on-1 transition launched off a goalkeeper save. Wide lane spacing forces the lone defender to commit to one attacker, creating an automatic dump-and-score.",
    whenToUse: "Immediately after a goalkeeper block or perimeter steal.",
    bestAgainst: "Slow-recovering offenses caught deep at 2m.",
    steps: [
      {
        title: "Step 1: Goalie Outlets to #2 Sprinting Left Lane",
        description: "#2 sprints wide left while #4 sprints wide right, stretching the lone defender X3 across the middle.",
        ballHolder: "O2",
        gk: { x: 45, y: 9.4 },
        offense: [{id:"O2",num:"2",x:28,y:44},{id:"O4",num:"4",x:72,y:42}],
        defense: [{id:"X3",num:"X3",x:46,y:34}]
      },
      {
        title: "Step 2: Draw X3 & Zip Across to #4 for Open Right Corner",
        description: "#2 attacks straight at the left post to commit X3 and pull GK left, then snaps a crisp dry pass across to #4 for an easy finish into the open right corner.",
        ballHolder: "O4",
        passFrom: "O2",
        passTo: "O4",
        passType: "dry",
        shotTo: { x: 59.5, y: 3.8 },
        gk: { x: 47.5, y: 9.2 },
        options: [
          { from: "O4", to: "O2", passType: "dry", note: "If GK sells out early to the right post, slip a late give-and-go back across to #2 on the left post." }
        ],
        offense: [{id:"O2",num:"2",x:34,y:26},{id:"O4",num:"4",x:64,y:22}],
        defense: [{id:"X3",num:"X3",x:40,y:24}]
      }
    ],
    positionBreakdown: {
      offense: [
        { id: "O2", label: "#2 Left Carrier", positioning: "Left lane attacking 4m.", assignment: "Force X3 to commit fully before releasing the pass to #4.", technique: "Pick up the ball cleanly at 5m with eyes on X3." },
        { id: "O4", label: "#4 Weak-Side Finisher", positioning: "Right lane cutting at 45°.", assignment: "Stay wide until 5m, then angle toward the right post for a one-touch finish.", technique: "Keep hips high on the catch — don't sink!" }
      ],
      defense: [
        { id: "X3", label: "X3 (Lone Back Defender)", positioning: "Center 5m.", assignment: "Fake at #2 to slow the drive, then stay in the passing lane to force a tough angle.", technique: "Never foul from behind in a 2-on-1 (penalty!)." }
      ]
    }
  },
  {
    id: "pb-def-24-slough",
    isStandard: true,
    traditionalName: "Team Defense: 2-4 Slough & Crash on 2m",
    teamCallName: "2-4 Wall",
    category: "defense",
    side: "defense",
    formation: "3-3",
    overallDescription: "Both flat defenders (X2 and X4) drop deep into the 2m passing lanes to shut down a dominant center, forming a synchronized team zone-block wall on perimeter shots.",
    whenToUse: "Against teams with an elite 2m center and average perimeter shooting.",
    bestAgainst: "Center-heavy half-court offenses.",
    steps: [
      {
        title: "Step 1: X2 & X4 Slough Deep Into 2m Lanes",
        description: "As #3 holds the ball at the point, X2 and X4 drop back to 3m to surround #6 Center and take away every wet entry.",
        ballHolder: "O3",
        gk: { x: 50, y: 9.6 },
        offense: [{id:"O1",num:"1",x:15,y:21},{id:"O2",num:"2",x:28,y:39},{id:"O3",num:"3",x:50,y:46},{id:"O4",num:"4",x:72,y:39},{id:"O5",num:"5",x:85,y:21},{id:"O6",num:"6",x:50,y:17}],
        defense: [{id:"X1",num:"X1",x:21,y:20},{id:"X2",num:"X2",x:42,y:23},{id:"X3",num:"X3",x:50,y:37},{id:"X4",num:"X4",x:58,y:23},{id:"X5",num:"X5",x:79,y:20},{id:"X6",num:"X6",x:50,y:13.5}]
      },
      {
        title: "Step 2: Ball Swings to #2 — X2 Explodes Out to Zone Block",
        description: "When #3 swings to #2, X2 explodes out with 2 hard strokes and locks their RIGHT arm straight up to seal the near corner while GK takes far corner.",
        ballHolder: "O2",
        passFrom: "O3",
        passTo: "O2",
        passType: "dry",
        gk: { x: 47.0, y: 9.3 },
        offense: [{id:"O1",num:"1",x:15,y:21},{id:"O2",num:"2",x:29,y:37},{id:"O3",num:"3",x:50,y:45},{id:"O4",num:"4",x:72,y:39},{id:"O5",num:"5",x:85,y:21},{id:"O6",num:"6",x:50,y:17}],
        defense: [{id:"X1",num:"X1",x:21,y:20},{id:"X2",num:"X2",x:35,y:30},{id:"X3",num:"X3",x:48,y:36},{id:"X4",num:"X4",x:58,y:22},{id:"X5",num:"X5",x:79,y:20},{id:"X6",num:"X6",x:50,y:13.5}]
      }
    ],
    positionBreakdown: {
      offense: [
        { id: "O2", label: "#2 Left Flat", positioning: "Left flat 5m.", assignment: "Walk in aggressively to punish X2's drop and shoot high corner.", technique: "Elevate before X2 can set their hips." }
      ],
      defense: [
        { id: "X2", label: "X2 (Left Flat Dropper)", positioning: "3m lane -> closing out to #2.", assignment: "Deny #6 entry, then explode out on the pass flight and lock your RIGHT arm up.", technique: "Never lunge sideways — pop straight up at 12 o'clock." },
        { id: "X4", label: "X4 (Right Flat Dropper)", positioning: "3m weak-side lane.", assignment: "Hold the 2m help while X2 recovers out to the ball.", technique: "Keep hips angled 45° to see both #6 and #4." }
      ]
    }
  },
  {
    id: "pb-def-press-12-steal",
    isStandard: true,
    traditionalName: "Team Defense: Press & Steal on the 1–2 Lane",
    teamCallName: "Trap 1-2",
    category: "defense",
    side: "defense",
    formation: "3-3",
    overallDescription: "High-energy full press that forces the ball onto the left wing (#1) and anticipates the bail-out pass back up to #2 for an instant transition steal.",
    whenToUse: "When trailing late or facing a team that gets rattled by tight perimeter pressure.",
    bestAgainst: "Teams with slow ball-handlers on the wings.",
    steps: [
      {
        title: "Step 1: Full Press Pins #1 on the Left Wing",
        description: "X1 presses tight on #1's strong shoulder while X2 sits right in the passing lane between #1 and #2.",
        ballHolder: "O1",
        gk: { x: 42, y: 8.8 },
        offense: [{id:"O1",num:"1",x:15,y:20},{id:"O2",num:"2",x:28,y:39},{id:"O3",num:"3",x:50,y:46},{id:"O4",num:"4",x:72,y:39},{id:"O5",num:"5",x:85,y:20},{id:"O6",num:"6",x:50,y:17}],
        defense: [{id:"X1",num:"X1",x:18,y:22},{id:"X2",num:"X2",x:25,y:33},{id:"X3",num:"X3",x:48,y:42},{id:"X4",num:"X4",x:70,y:36},{id:"X5",num:"X5",x:81,y:21},{id:"X6",num:"X6",x:50,y:14}]
      },
      {
        title: "Step 2: X2 Jumps the Bail-Out Pass & Launches Counter",
        description: "As #1 tries to lob back out to #2 under pressure, X2 explodes into the lane, steals the pass, and sprints the other way.",
        ballHolder: "X2",
        passFrom: "O1",
        passTo: "X2",
        passType: "dry",
        gk: { x: 44, y: 9.2 },
        offense: [{id:"O1",num:"1",x:15,y:20},{id:"O2",num:"2",x:29,y:40},{id:"O3",num:"3",x:50,y:46},{id:"O4",num:"4",x:72,y:39},{id:"O5",num:"5",x:85,y:20},{id:"O6",num:"6",x:50,y:17}],
        defense: [{id:"X1",num:"X1",x:18,y:22},{id:"X2",num:"X2",x:23,y:31},{id:"X3",num:"X3",x:48,y:43},{id:"X4",num:"X4",x:70,y:37},{id:"X5",num:"X5",x:81,y:21},{id:"X6",num:"X6",x:50,y:14}]
      }
    ],
    positionBreakdown: {
      offense: [
        { id: "O1", label: "#1 Pressed Wing", positioning: "Left wing.", assignment: "Create space with a quick leg-drive away from X1 before passing — never throw soft passes up the line.", technique: "Keep ball protected on outside hip." }
      ],
      defense: [
        { id: "X1", label: "X1 (Ball Presser)", positioning: "Chest-to-chest on #1.", assignment: "Take away the easy entry to #6 and force #1 to pick up the ball.", technique: "Active hips — no reaching fouls." },
        { id: "X2", label: "X2 (Lane Hawk)", positioning: "Shaded between #1 and #2.", assignment: "Read #1's eyes and explode through the pass the instant they wind up.", technique: "Push off hard with hips already turned up-pool." }
      ]
    }
  },
  {
    id: "fc-4v3-counter",
    isStandard: true,
    courtMode: "full",
    traditionalName: "4-on-3 Counter Attack",
    teamCallName: "Outlet Sweep",
    category: "Counter",
    side: "offense",
    formation: "4-on-3 Counter",
    overallDescription: "Four-on-three full-court transition attack triggered by a defensive stop. An early outlet sweeps across half-tank to the sprinting weak-side lane, forcing the three recovering defenders to collapse toward the goal and opening a back-post tap-in.",
    whenToUse: "Immediately after a shot block, steal, or goalkeeper save when four attackers outnumber three recovering defenders up the pool.",
    bestAgainst: "Teams whose perimeter shooters crash too deep on offense and leave weak-side transition lanes uncovered.",
    steps: [
      {
        title: "Step 1: Secure Outlet & Fill Four Lanes",
        description: "#1 secures the outlet in the backcourt while #2, #3, and #5 sprint wide into four distinct transition lanes across half-tank.",
        ballHolder: "O1",
        gk: { x: 92, y: 34 },
        offense: [
          { id: "O1", num: "1", x: 12, y: 24 },
          { id: "O2", num: "2", x: 28, y: 16 },
          { id: "O3", num: "3", x: 34, y: 34 },
          { id: "O5", num: "5", x: 42, y: 52 }
        ],
        defense: [
          { id: "X2", num: "X2", x: 46, y: 22 },
          { id: "X3", num: "X3", x: 54, y: 34 },
          { id: "X4", num: "X4", x: 48, y: 44 }
        ]
      },
      {
        title: "Step 2: Cross-Tank Outlet Sweep (#1 → #5)",
        description: "#1 snaps a crisp outlet sweep past half-tank to #5 sprinting the wide right lane while #2 and #3 push ahead of the recovering defenders.",
        ballHolder: "O5",
        passFrom: "O1",
        passTo: "O5",
        passType: "dry",
        gk: { x: 92, y: 35.5 },
        offense: [
          { id: "O1", num: "1", x: 36, y: 26 },
          { id: "O2", num: "2", x: 58, y: 16 },
          { id: "O3", num: "3", x: 60, y: 34 },
          { id: "O5", num: "5", x: 64, y: 51 }
        ],
        defense: [
          { id: "X2", num: "X2", x: 66, y: 24 },
          { id: "X3", num: "X3", x: 70, y: 35 },
          { id: "X4", num: "X4", x: 62, y: 44 }
        ]
      },
      {
        title: "Step 3: Drive Post & Weak-Side Feed (#5 → #2)",
        description: "#5 drives hard toward the right post to commit X4 and X3, then drops a soft wet feed across to #2 finishing at the weak post.",
        ballHolder: "O2",
        passFrom: "O5",
        passTo: "O2",
        passType: "wet",
        shotTo: { x: 95.5, y: 31.2 },
        gk: { x: 92, y: 35 },
        options: [
          { from: "O5", to: "O3", passType: "dry", note: "If X3 drops early onto #2, slip the ball back to #3 trailing at the 5m center slot." }
        ],
        offense: [
          { id: "O1", num: "1", x: 62, y: 28 },
          { id: "O2", num: "2", x: 84, y: 23 },
          { id: "O3", num: "3", x: 76, y: 35 },
          { id: "O5", num: "5", x: 82, y: 43 }
        ],
        defense: [
          { id: "X2", num: "X2", x: 77, y: 22 },
          { id: "X3", num: "X3", x: 80, y: 32 },
          { id: "X4", num: "X4", x: 83, y: 39 }
        ]
      }
    ],
    positionBreakdown: {
      offense: [
        { id: "O1", label: "#1 Backcourt Outlet", positioning: "Left backcourt near 8m.", assignment: "Elevate cleanly and hit #5 across half-tank before defenders recover.", technique: "Look weak side early and release a flat wrist pass." },
        { id: "O2", label: "#2 Weak-Side Post", positioning: "Top lane sprinting to back post.", assignment: "Stay wide until 5m, then angle inside X2 for the one-touch finish.", technique: "Show a high target hand above the water." },
        { id: "O3", label: "#3 Center Trailer", positioning: "Middle lane trailing at 5m.", assignment: "Freeze X3 in the middle and stay ready for the slot kickout.", technique: "Keep hips high on eggbeater in the 5m pocket." },
        { id: "O5", label: "#5 Right Sprint Wing", positioning: "Wide bottom lane.", assignment: "Attack the right post aggressively to draw X4 and feed #2.", technique: "Threaten the near shot with eyes up before dropping the wet pass." }
      ],
      defense: [
        { id: "X2", label: "X2 (Left Recovering)", positioning: "Chasing #2 on inside line.", assignment: "Sprint to inside water between #2 and the goal.", technique: "Swim on your stomach until 5m, then turn hips up." },
        { id: "X3", label: "X3 (Middle Protector)", positioning: "Center 5m lane.", assignment: "Slow the ball without fouling and communicate the weak-side switch.", technique: "Keep hips light to drop into the cross-goal lane." },
        { id: "X4", label: "X4 (Ball-Side Defender)", positioning: "Closing out on #5.", assignment: "Force #5 to the outside angle and protect the near post.", technique: "Zone-block the near corner with your inside arm high." }
      ]
    }
  },
  {
    id: "fc-3v2-release",
    isStandard: true,
    courtMode: "full",
    traditionalName: "3-on-2 Release Counter",
    teamCallName: "Early Wing Release",
    category: "Counter",
    side: "offense",
    formation: "3-on-2 Counter",
    overallDescription: "Rapid three-on-two counterattack built on an early wing release. The releasing wing sprints ahead of the ball, collects the long wet lead pass past half-tank, and draws the top defender to set up an uncontested far-post finish.",
    whenToUse: "On a perimeter steal or goalkeeper read when a wing leaves half a second early as the opponent shoots.",
    bestAgainst: "Half-court offenses that fail to drop their safety defender back to half-tank on perimeter shots.",
    steps: [
      {
        title: "Step 1: Early Release & Backcourt Gather",
        description: "#3 gathers the loose ball in the backcourt while #1 sprints early up the top sideline and #5 fills the wide right lane.",
        ballHolder: "O3",
        gk: { x: 92, y: 34 },
        offense: [
          { id: "O1", num: "1", x: 40, y: 14 },
          { id: "O3", num: "3", x: 16, y: 34 },
          { id: "O5", num: "5", x: 30, y: 52 }
        ],
        defense: [
          { id: "X3", num: "X3", x: 52, y: 32 },
          { id: "X4", num: "X4", x: 44, y: 44 }
        ]
      },
      {
        title: "Step 2: Wet Lead Pass Over Half-Tank (#3 → #1)",
        description: "#3 lofts a clean wet lead pass over half-tank into #1's sprint lane while #3 and #5 race into the middle and right slots.",
        ballHolder: "O1",
        passFrom: "O3",
        passTo: "O1",
        passType: "wet",
        gk: { x: 91.5, y: 31.5 },
        offense: [
          { id: "O1", num: "1", x: 68, y: 15 },
          { id: "O3", num: "3", x: 56, y: 34 },
          { id: "O5", num: "5", x: 64, y: 50 }
        ],
        defense: [
          { id: "X3", num: "X3", x: 72, y: 26 },
          { id: "X4", num: "X4", x: 74, y: 40 }
        ]
      },
      {
        title: "Step 3: Draw Near Post & Cross-Goal Finish (#1 → #5)",
        description: "#1 attacks the left post to commit X3 and the goalkeeper, then snaps a crisp cross-goal pass to #5 for an open right-corner finish.",
        ballHolder: "O5",
        passFrom: "O1",
        passTo: "O5",
        passType: "dry",
        shotTo: { x: 95.5, y: 36.8 },
        gk: { x: 91.5, y: 31.8 },
        options: [
          { from: "O1", to: "O3", passType: "wet", note: "If X4 drops wide onto #5 early, dump back inside to #3 driving the center seam." }
        ],
        offense: [
          { id: "O1", num: "1", x: 84, y: 21 },
          { id: "O3", num: "3", x: 76, y: 33 },
          { id: "O5", num: "5", x: 85, y: 45 }
        ],
        defense: [
          { id: "X3", num: "X3", x: 83, y: 24 },
          { id: "X4", num: "X4", x: 79, y: 37 }
        ]
      }
    ],
    positionBreakdown: {
      offense: [
        { id: "O1", label: "#1 Early Release Wing", positioning: "Top sideline releasing across half-tank.", assignment: "Win the sprint lane, pick up the wet lead pass, and commit X3 at 4m.", technique: "Keep ball on outside hip until ready to pass across." },
        { id: "O3", label: "#3 Center Passer", positioning: "Middle lane trailer.", assignment: "Deliver the long wet lead pass ahead of #1, then crash the center seam.", technique: "Drop the ball two meters in front of #1's hand." },
        { id: "O5", label: "#5 Weak-Side Finisher", positioning: "Wide bottom lane cutting to 3m.", assignment: "Hold width until 5m, then finish one-touch into the far corner.", technique: "Keep hips high on the catch before the goalkeeper slides." }
      ],
      defense: [
        { id: "X3", label: "X3 (Top Safety)", positioning: "Half-tank -> left post.", assignment: "Delay #1's drive without conceding an exclusion foul.", technique: "Angle hips toward the ball and middle lane." },
        { id: "X4", label: "X4 (Recovering Defender)", positioning: "Sprinting back to center 4m.", assignment: "Split the passing lane between #3 and #5.", technique: "Look over your inside shoulder to locate #5 early." }
      ]
    }
  },
  {
    id: "fc-2v1-breakaway",
    isStandard: true,
    courtMode: "full",
    traditionalName: "2-on-1 Breakaway Counter",
    teamCallName: "Lane Commit & Tap-In",
    category: "Counter",
    side: "offense",
    formation: "2-on-1 Breakaway",
    overallDescription: "Pure two-on-one full-pool breakaway emphasizing wide lane separation across half-tank before angling in at 5 meters. The ball carrier attacks the lone defender straight on to force a commit, then pops a gentle wet tap-in pass to the weak-side partner.",
    whenToUse: "After an interception or goalie outlet when two attackers break free up-pool against one trailing defender.",
    bestAgainst: "Aggressive pressing defenses that gamble for perimeter steals and lose backside coverage.",
    steps: [
      {
        title: "Step 1: Break Out & Stretch Both Lanes",
        description: "#2 breaks out up the left lane while #4 sprints wide down the right lane, stretching lone defender X3 across the middle.",
        ballHolder: "O2",
        gk: { x: 92, y: 34 },
        offense: [
          { id: "O2", num: "2", x: 18, y: 24 },
          { id: "O4", num: "4", x: 24, y: 46 }
        ],
        defense: [
          { id: "X3", num: "X3", x: 48, y: 34 }
        ]
      },
      {
        title: "Step 2: Hold Width Past Half-Tank",
        description: "Crossing half-tank, #2 and #4 hold wide spacing past X3 so the lone defender cannot cover both lanes simultaneously.",
        ballHolder: "O2",
        gk: { x: 92, y: 32.5 },
        offense: [
          { id: "O2", num: "2", x: 62, y: 20 },
          { id: "O4", num: "4", x: 64, y: 50 }
        ],
        defense: [
          { id: "X3", num: "X3", x: 70, y: 32 }
        ]
      },
      {
        title: "Step 3: Commit X3 & Wet Tap-In (#2 → #4)",
        description: "#2 drives straight at the left post to commit X3 and pull the goalkeeper left, then pops a soft wet tap-in pass to #4 for an easy right-corner goal.",
        ballHolder: "O4",
        passFrom: "O2",
        passTo: "O4",
        passType: "wet",
        shotTo: { x: 95.5, y: 36.5 },
        gk: { x: 91.5, y: 31.8 },
        options: [
          { from: "O4", to: "O2", passType: "dry", note: "If the goalkeeper over-commits early to #4, slip a late give-and-go back to #2." }
        ],
        offense: [
          { id: "O2", num: "2", x: 84, y: 24 },
          { id: "O4", num: "4", x: 86, y: 42 }
        ],
        defense: [
          { id: "X3", num: "X3", x: 83, y: 27 }
        ]
      }
    ],
    positionBreakdown: {
      offense: [
        { id: "O2", label: "#2 Left Carrier", positioning: "Left lane driving to 4m.", assignment: "Force X3 to commit fully to the ball before releasing the wet tap-in pass.", technique: "Pick up the ball cleanly at 5m with head up." },
        { id: "O4", label: "#4 Right Finisher", positioning: "Right lane cutting at 45 degrees.", assignment: "Stay wide through half-tank, then angle inside for a one-touch tap-in.", technique: "Keep hips high on eggbeater — never sink on the catch." }
      ],
      defense: [
        { id: "X3", label: "X3 (Lone Back Defender)", positioning: "Center 5m lane.", assignment: "Stunt at #2 to slow the drive while guarding the cross-lane pass.", technique: "Never foul from behind on a 2-on-1 breakaway." }
      ]
    }
  },
  {
    id: "fc-press-break",
    isStandard: true,
    courtMode: "full",
    traditionalName: "Full-Court Press Break",
    teamCallName: "Back-Pick Release",
    category: "Counter",
    side: "offense",
    formation: "Full-Court Press Break",
    overallDescription: "Structured press-breaker against a tight full-pool man-to-man press. A midfield back-pick frees the weak-side driver across half-tank for a safe wet release pass, turning pressure into an immediate front-court scoring opportunity.",
    whenToUse: "When the opponent locks into a full-pool press after a goal or timeout to deny your outlet and bleed the shot clock.",
    bestAgainst: "Aggressive man-to-man presses that over-play the ball side and fail to switch midfield picks.",
    steps: [
      {
        title: "Step 1: Protect Outlet & Set Midfield Pick",
        description: "#1 protects the ball from X1 in the backcourt while #2 establishes inside position near half-tank as #4 sets up X4 for a back-pick.",
        ballHolder: "O1",
        gk: { x: 92, y: 34 },
        offense: [
          { id: "O1", num: "1", x: 12, y: 20 },
          { id: "O2", num: "2", x: 38, y: 32 },
          { id: "O4", num: "4", x: 34, y: 46 },
          { id: "O6", num: "6", x: 74, y: 34 }
        ],
        defense: [
          { id: "X1", num: "X1", x: 18, y: 22 },
          { id: "X2", num: "X2", x: 42, y: 31 },
          { id: "X4", num: "X4", x: 38, y: 46 },
          { id: "X6", num: "X6", x: 78, y: 34 }
        ]
      },
      {
        title: "Step 2: Back-Pick Screen & Wet Release (#1 → #4)",
        description: "#2 sets a clean midfield pick on X4 so #4 breaks open past half-tank, receiving a safe wet release pass from #1.",
        ballHolder: "O4",
        passFrom: "O1",
        passTo: "O4",
        passType: "wet",
        gk: { x: 91.5, y: 35 },
        offense: [
          { id: "O1", num: "1", x: 18, y: 21 },
          { id: "O2", num: "2", x: 44, y: 40 },
          { id: "O4", num: "4", x: 64, y: 44 },
          { id: "O6", num: "6", x: 78, y: 34 }
        ],
        defense: [
          { id: "X1", num: "X1", x: 24, y: 23 },
          { id: "X2", num: "X2", x: 54, y: 34 },
          { id: "X4", num: "X4", x: 45, y: 43 },
          { id: "X6", num: "X6", x: 82, y: 35 }
        ]
      },
      {
        title: "Step 3: Attack Front Court & Feed Center (#4 → #6)",
        description: "#4 drives into the right flat to pull X6 off two meters, then drops a wet entry pass to #6 sealing inside water for a quick sweep shot.",
        ballHolder: "O6",
        passFrom: "O4",
        passTo: "O6",
        passType: "wet",
        shotTo: { x: 95.5, y: 32.5 },
        gk: { x: 91.5, y: 33.2 },
        options: [
          { from: "O4", to: "O2", passType: "dry", note: "If X2 stays collapsed inside on #6, swing across to #2 stepping into the left flat." }
        ],
        offense: [
          { id: "O1", num: "1", x: 48, y: 24 },
          { id: "O2", num: "2", x: 70, y: 24 },
          { id: "O4", num: "4", x: 80, y: 45 },
          { id: "O6", num: "6", x: 86, y: 31 }
        ],
        defense: [
          { id: "X1", num: "X1", x: 55, y: 25 },
          { id: "X2", num: "X2", x: 72, y: 27 },
          { id: "X4", num: "X4", x: 74, y: 44 },
          { id: "X6", num: "X6", x: 82, y: 38 }
        ]
      }
    ],
    positionBreakdown: {
      offense: [
        { id: "O1", label: "#1 Pressed Outlet", positioning: "Backcourt left wing.", assignment: "Create separation with a leg-drive away from X1 and deliver the wet release to #4.", technique: "Keep the ball shielded on your outside hip." },
        { id: "O2", label: "#2 Midfield Screener", positioning: "Center lane near half-tank.", assignment: "Set a stationary legal screen on X4, then release to the weak flat.", technique: "Hold horizontal body alignment without grabbing." },
        { id: "O4", label: "#4 Release Driver", positioning: "Right lane breaking past half-tank.", assignment: "Sprint off #2's pick, collect the wet release, and attack the right flat.", technique: "Explode with two hard strokes as soon as X4 touches the pick." },
        { id: "O6", label: "#6 Deep Center", positioning: "2m center spot.", assignment: "Hold inside position on X6 and show a clear target hand as #4 attacks.", technique: "Seal with your outside hip and finish on the turn." }
      ],
      defense: [
        { id: "X1", label: "X1 (Ball Presser)", positioning: "Chest-to-chest on #1.", assignment: "Force a high lob or sideline pass without reaching in.", technique: "Mirror hips and keep active hands." },
        { id: "X2", label: "X2 (Midfield Help)", positioning: "Near half-tank center.", assignment: "Call out the back-pick early and switch onto #4.", technique: "Communicate the switch before #4 clears the screen." },
        { id: "X4", label: "X4 (Chasing Defender)", positioning: "Pressing #4.", assignment: "Fight over the top of #2's pick or switch cleanly with X2.", technique: "Turn hips early to avoid getting sealed." },
        { id: "X6", label: "X6 (Center Guard)", positioning: "Fronting or riding #6 at 2m.", assignment: "Hold center position until perimeter help arrives.", technique: "Keep inside arm high to contest the wet entry." }
      ]
    }
  },
  {
    id: "fc-transition-drop",
    isStandard: true,
    courtMode: "full",
    traditionalName: "Transition Drop & Recovery",
    teamCallName: "Mid-Lane Stunt",
    category: "Defense",
    side: "defense",
    formation: "Transition Drop",
    overallDescription: "Coordinated transition defense against a fast-breaking counterattack. The center defender stunts at the ball handler near half-tank to delay the advance, buying time for trailing defenders to sprint back inside water and lock into a compact 5m shell.",
    whenToUse: "Whenever your team loses possession in the front court and faces an even or outnumbered transition rush.",
    bestAgainst: "Middle-lane transition attacks that depend on drawing one defender early to hit streaking wings.",
    steps: [
      {
        title: "Step 1: Middle Containment & Inside Sprint Angles",
        description: "As #3 pushes across half-tank flanked by #1 and #5, X3 contains the middle lane while X1, X5, and X2 sprint back on inside-water angles.",
        ballHolder: "O3",
        gk: { x: 92, y: 34 },
        offense: [
          { id: "O1", num: "1", x: 44, y: 16 },
          { id: "O2", num: "2", x: 28, y: 28 },
          { id: "O3", num: "3", x: 40, y: 34 },
          { id: "O5", num: "5", x: 44, y: 52 }
        ],
        defense: [
          { id: "X1", num: "X1", x: 40, y: 22 },
          { id: "X2", num: "X2", x: 64, y: 34 },
          { id: "X3", num: "X3", x: 54, y: 34 },
          { id: "X5", num: "X5", x: 42, y: 46 }
        ]
      },
      {
        title: "Step 2: Mid-Lane Stunt Delays Ball Carrier",
        description: "X3 stunts aggressively at #3 near half-tank without fouling, forcing #3 to pick up the ball while X1 and X5 recover inside #1 and #5.",
        ballHolder: "O3",
        gk: { x: 92, y: 34 },
        offense: [
          { id: "O1", num: "1", x: 66, y: 16 },
          { id: "O2", num: "2", x: 52, y: 29 },
          { id: "O3", num: "3", x: 58, y: 34 },
          { id: "O5", num: "5", x: 66, y: 52 }
        ],
        defense: [
          { id: "X1", num: "X1", x: 70, y: 22 },
          { id: "X2", num: "X2", x: 78, y: 34 },
          { id: "X3", num: "X3", x: 64, y: 34 },
          { id: "X5", num: "X5", x: 70, y: 46 }
        ]
      },
      {
        title: "Step 3: Flatten into 5m Shell & Zone Block (#3 → #1)",
        description: "Forced to swing wide to #1, the offense runs into a set 5m shell as X1 closes out with a high zone-block arm and the goalkeeper owns the far corner.",
        ballHolder: "O1",
        passFrom: "O3",
        passTo: "O1",
        passType: "dry",
        gk: { x: 92, y: 31.5 },
        offense: [
          { id: "O1", num: "1", x: 78, y: 18 },
          { id: "O2", num: "2", x: 68, y: 29 },
          { id: "O3", num: "3", x: 70, y: 34 },
          { id: "O5", num: "5", x: 80, y: 48 }
        ],
        defense: [
          { id: "X1", num: "X1", x: 83, y: 21 },
          { id: "X2", num: "X2", x: 86, y: 34 },
          { id: "X3", num: "X3", x: 77, y: 32 },
          { id: "X5", num: "X5", x: 82, y: 44 }
        ]
      }
    ],
    positionBreakdown: {
      offense: [
        { id: "O1", label: "#1 Left Counter Wing", positioning: "Top lane attacking 5m.", assignment: "Hold width until the defense flattens, then attack X1's closeout.", technique: "Keep hips high on catch to threaten the quick skip." },
        { id: "O3", label: "#3 Middle Ball Handler", positioning: "Center lane crossing half-tank.", assignment: "Read X3's stunt early before picking up the ball.", technique: "Keep head up on every second stroke." },
        { id: "O5", label: "#5 Right Counter Wing", positioning: "Bottom lane.", assignment: "Sprint wide to stretch X5 away from the 2m lane.", technique: "Be ready for the cross-pool skip if X5 over-helps." }
      ],
      defense: [
        { id: "X1", label: "X1 (Left Wing Recover)", positioning: "Inside lane recovering to left 5m.", assignment: "Beat #1 to inside water, then pop straight up to block near corner.", technique: "Two hard strokes inside, then lock your block arm at 12 o'clock." },
        { id: "X2", label: "X2 (2m Safety)", positioning: "Center 2m pocket.", assignment: "Protect the front of the goal until X3 and X1 settle the perimeter.", technique: "Keep hips light and direct traffic loudly." },
        { id: "X3", label: "X3 (Point Stunt Defender)", positioning: "Half-tank middle lane.", assignment: "Fake at #3 to force an early pickup, then drop into the 6m passing lane.", technique: "Stunt with hips back — never reach or foul in transition." },
        { id: "X5", label: "X5 (Right Wing Recover)", positioning: "Inside lane recovering to right 5m.", assignment: "Sprint inside #5 and seal the weak-side post.", technique: "Check over your inside shoulder to track #5's cut." }
      ]
    }
  },
  {
    id: "pb-10u-4v4-box-drive",
    traditionalName: "10U 4v4 Box & Backdoor Drive",
    teamCallName: "Box Drive",
    category: "10U 4-on-4",
    side: "offense",
    formation: "4v4 Box",
    ageGroup: "10U",
    playersPerSide: 5,
    overallDescription: "Simple 10U 4-on-4 spacing in a wide 2-2 box. When defenders press tight at five meters, swinging the ball from #3 to #4 opens a clean backdoor lane for #1 to drive inside and catch a wet pass in front of the goal.",
    whenToUse: "Early in the shot clock against tight 10U press defense when all four field players start spaced wide.",
    bestAgainst: "Aggressive defenders who overplay the passing lanes and lose sight of the weak-side wing.",
    steps: [
      {
        title: "Step 1: Set Wide 4v4 Box (#3 Ball)",
        description: "All four attackers hold wide box spacing while #3 threatens the goal at 5m to keep X3 honest.",
        ballHolder: "O3",
        gk: { x: 47, y: 9.4 },
        offense: [
          { id: "O1", num: "1", x: 18, y: 18 },
          { id: "O2", num: "2", x: 82, y: 18 },
          { id: "O3", num: "3", x: 33, y: 36 },
          { id: "O4", num: "4", x: 67, y: 36 }
        ],
        defense: [
          { id: "X1", num: "X1", x: 23, y: 20 },
          { id: "X2", num: "X2", x: 77, y: 20 },
          { id: "X3", num: "X3", x: 35, y: 31 },
          { id: "X4", num: "X4", x: 65, y: 31 }
        ]
      },
      {
        title: "Step 2: Swing Across & Backdoor Cut (#3 → #4)",
        description: "#3 snaps a crisp dry pass across to #4 while #1 sells a step out toward the perimeter, then seals X1's hip and sprints backdoor toward 2m.",
        ballHolder: "O4",
        passFrom: "O3",
        passTo: "O4",
        passType: "dry",
        gk: { x: 53, y: 9.4 },
        offense: [
          { id: "O1", num: "1", x: 35, y: 15.5 },
          { id: "O2", num: "2", x: 83, y: 19 },
          { id: "O3", num: "3", x: 33, y: 36 },
          { id: "O4", num: "4", x: 67, y: 35 }
        ],
        defense: [
          { id: "X1", num: "X1", x: 25, y: 23 },
          { id: "X2", num: "X2", x: 77, y: 21 },
          { id: "X3", num: "X3", x: 40, y: 30 },
          { id: "X4", num: "X4", x: 65, y: 29 }
        ]
      },
      {
        title: "Step 3: Wet Entry & Inside Finish (#4 → #1 → Left Corner)",
        description: "#4 drops a soft wet pass into open water ahead of #1's driving hand, and #1 collects and finishes cleanly into the near left corner.",
        ballHolder: "O1",
        passFrom: "O4",
        passTo: "O1",
        passType: "wet",
        shotTo: { x: 41.5, y: 3.8 },
        gk: { x: 51, y: 9.2 },
        options: [
          { from: "O4", to: "O2", passType: "dry", note: "If X2 pinches inside to help on the drive, dump wide to #2 on the right wing." }
        ],
        offense: [
          { id: "O1", num: "1", x: 41, y: 13.5 },
          { id: "O2", num: "2", x: 82, y: 19 },
          { id: "O3", num: "3", x: 34, y: 36 },
          { id: "O4", num: "4", x: 65, y: 34 }
        ],
        defense: [
          { id: "X1", num: "X1", x: 32, y: 20 },
          { id: "X2", num: "X2", x: 75, y: 21 },
          { id: "X3", num: "X3", x: 44, y: 28 },
          { id: "X4", num: "X4", x: 63, y: 28 }
        ]
      }
    ],
    positionBreakdown: {
      offense: [
        { id: "O1", label: "#1 Left Wing", positioning: "Wide left at 2.5m, cutting across the post.", assignment: "Take two steps toward #3, seal X1's outside hip, and sprint inside for the wet pass.", technique: "Keep your head up on the drive so you see the ball land in front of you." },
        { id: "O2", label: "#2 Right Wing", positioning: "Wide right wing near the lane line.", assignment: "Hold width to keep X2 out of the middle lane and stay ready for a dump pass.", technique: "Keep hips high and eyes on #4." },
        { id: "O3", label: "#3 Left Flat", positioning: "5m left perimeter.", assignment: "Threaten a shot to freeze X3, then deliver a flat dry pass to #4.", technique: "Pick the ball up underneath and snap a crisp wrist pass." },
        { id: "O4", label: "#4 Right Flat", positioning: "5m right perimeter.", assignment: "Catch ready to feed #1's backdoor cut into open water ahead of their lane.", technique: "Put the wet pass one meter in front of #1, away from X1." }
      ],
      defense: [
        { id: "X1", label: "X1 (Left Wing Def)", positioning: "Pressuring #1 on the left wing.", assignment: "Keep your body between #1 and the goal — never let them cross your face.", technique: "Drop your hips fast on the fake before turning inside." },
        { id: "X2", label: "X2 (Right Wing Def)", positioning: "Between #2 and the center lane.", assignment: "Stay connected to #2 while watching the weak-side cut.", technique: "Keep one hand active in the passing lane." },
        { id: "X3", label: "X3 (Left Top Def)", positioning: "Pressuring #3 at 5m.", assignment: "Pressure the pass without lunging past #3.", technique: "Slide toward the midline once the pass leaves #3's hand." },
        { id: "X4", label: "X4 (Right Top Def)", positioning: "Closing out on #4.", assignment: "Press #4's passing hand up high to force a slower lob.", technique: "Raise your near-side arm straight up." },
        { id: "GK", label: "GK (Goalkeeper)", positioning: "Tracking ball angle off the goal line.", assignment: "Anticipate the backdoor wet pass and attack the ball before #1 can rise.", technique: "Push off laterally with strong eggbeater." }
      ]
    }
  },
  {
    id: "pb-10u-4v3-manup",
    traditionalName: "10U 4v3 Man-Up: 2-2 Weak Post",
    teamCallName: "Mini 2-2",
    category: "10U 4-on-3 Man-Up",
    side: "offense",
    formation: "2-2 Man-Up",
    ageGroup: "10U",
    playersPerSide: 5,
    overallDescription: "Clean 10U 4-on-3 powerplay in a 2-2 box against a 3-defender triangle. Moving the ball from #3 to #4 forces the lone bottom defender (X3) to slide across the goal, leaving #1 wide open on the weak post for an easy finish.",
    whenToUse: "Every 10U 4-on-3 exclusion right after setting the 2-2 box.",
    bestAgainst: "Triangle 3-on-4 man-down defenses where X3 over-commits to fronting the ball-side post.",
    steps: [
      {
        title: "Step 1: Set 2-2 Box vs. Triangle (#3 Ball)",
        description: "#1 and #2 hold 2m depth inside the posts while #3 threatens a 5m shot to pin X1.",
        ballHolder: "O3",
        gk: { x: 47, y: 9.4 },
        offense: [
          { id: "O1", num: "1", x: 35, y: 15.5 },
          { id: "O2", num: "2", x: 65, y: 15.5 },
          { id: "O3", num: "3", x: 33, y: 36 },
          { id: "O4", num: "4", x: 67, y: 36 }
        ],
        defense: [
          { id: "X1", num: "X1", x: 36, y: 27 },
          { id: "X2", num: "X2", x: 63, y: 27 },
          { id: "X3", num: "X3", x: 48, y: 16 }
        ]
      },
      {
        title: "Step 2: Crisp Cross-Box Swing (#3 → #4)",
        description: "#3 swings a flat dry pass to #4. Bottom defender X3 slides hard right to cover #2, opening the left post.",
        ballHolder: "O4",
        passFrom: "O3",
        passTo: "O4",
        passType: "dry",
        gk: { x: 53.5, y: 9.3 },
        offense: [
          { id: "O1", num: "1", x: 36, y: 14.5 },
          { id: "O2", num: "2", x: 65, y: 15.5 },
          { id: "O3", num: "3", x: 34, y: 35 },
          { id: "O4", num: "4", x: 66, y: 34.5 }
        ],
        defense: [
          { id: "X1", num: "X1", x: 42, y: 27 },
          { id: "X2", num: "X2", x: 64, y: 27 },
          { id: "X3", num: "X3", x: 60, y: 15.5 }
        ]
      },
      {
        title: "Step 3: Pump & Cross-Post Finish (#4 → #1 → Left Corner)",
        description: "#4 pumps once to freeze X2 and the goalkeeper, then snaps a dry pass to #1 on the weak post for an instant finish.",
        ballHolder: "O1",
        passFrom: "O4",
        passTo: "O1",
        passType: "dry",
        shotTo: { x: 41, y: 3.8 },
        gk: { x: 52, y: 9.2 },
        options: [
          { from: "O4", to: "O2", passType: "wet", note: "If X3 holds the middle instead of sliding, feed #2 on the strong post." }
        ],
        offense: [
          { id: "O1", num: "1", x: 37, y: 13.5 },
          { id: "O2", num: "2", x: 65, y: 15.5 },
          { id: "O3", num: "3", x: 35, y: 34 },
          { id: "O4", num: "4", x: 65, y: 33.5 }
        ],
        defense: [
          { id: "X1", num: "X1", x: 46, y: 23 },
          { id: "X2", num: "X2", x: 64, y: 29 },
          { id: "X3", num: "X3", x: 52, y: 15.5 }
        ]
      }
    ],
    positionBreakdown: {
      offense: [
        { id: "O1", label: "#1 Weak Post", positioning: "2m line inside the left post.", assignment: "Step out one meter toward the ball as #4 catches and finish on one touch.", technique: "Keep your catch hand high above the water." },
        { id: "O2", label: "#2 Strong Post", positioning: "2m line inside the right post.", assignment: "Show a high target hand to force X3 to slide across to you.", technique: "Hold inside position without drifting too close to the goal." },
        { id: "O3", label: "#3 Left Perimeter", positioning: "5m left perimeter.", assignment: "Threaten a shot first, then make a flat dry swing pass to #4.", technique: "Elevate on strong eggbeater before passing." },
        { id: "O4", label: "#4 Right Perimeter", positioning: "5m right perimeter.", assignment: "Pump once to hold X2 and the goalie, then feed #1 on the open weak post.", technique: "Look at the near corner on your pump before passing across." }
      ],
      defense: [
        { id: "X1", label: "X1 (Left Top)", positioning: "Splitting lane between #3 and #1.", assignment: "Drop into the diagonal lane to #1 as soon as #3 passes to #4.", technique: "Scull back fast with inside arm raised." },
        { id: "X2", label: "X2 (Right Top)", positioning: "Pressuring #4 at 5m.", assignment: "Zone-block #4's near corner without biting on the pump.", technique: "Keep your left arm straight up and hips high." },
        { id: "X3", label: "X3 (Bottom Post Def)", positioning: "Guarding both 2m posts.", assignment: "Hold the midline as long as possible before sliding on the pass.", technique: "Stay light on your hips to push either way." },
        { id: "GK", label: "GK (Goalkeeper)", positioning: "1m off goal line.", assignment: "Trust X2's near-side block and lunge across the instant #4 passes to #1.", technique: "Explode laterally off your right leg." }
      ]
    }
  },
  {
    id: "pb-10u-3v4-def",
    traditionalName: "10U 3v4 Man-Down: Triangle Zone",
    teamCallName: "Mini Box",
    category: "10U 3-on-4 Defense",
    side: "defense",
    formation: "Triangle Zone",
    ageGroup: "10U",
    playersPerSide: 5,
    overallDescription: "Disciplined 10U 3-on-4 man-down defense using a tight triangle shell. Top defenders X1 and X2 pressure the perimeter and take away near-side corners while X3 protects both 2m posts and X1 drops into the cross-post lane.",
    whenToUse: "Every 10U 3-on-4 man-down possession to prevent easy inside post goals.",
    bestAgainst: "2-2 box man-up offenses looking for quick cross-post feeds.",
    steps: [
      {
        title: "Step 1: Compact Triangle vs. 2-2 Box",
        description: "X1 pressures #3 with near-side arm high, X2 protects the weak lane, and X3 sits centered between #1 and #2.",
        ballHolder: "O3",
        gk: { x: 46, y: 9.4 },
        offense: [
          { id: "O1", num: "1", x: 35, y: 15.5 },
          { id: "O2", num: "2", x: 65, y: 15.5 },
          { id: "O3", num: "3", x: 33, y: 36 },
          { id: "O4", num: "4", x: 67, y: 36 }
        ],
        defense: [
          { id: "X1", num: "X1", x: 35, y: 29 },
          { id: "X2", num: "X2", x: 56, y: 26 },
          { id: "X3", num: "X3", x: 46, y: 16 }
        ]
      },
      {
        title: "Step 2: Synchronized Shift & Lane Drop (#3 → #4)",
        description: "As #3 swings to #4, X2 explodes out to zone-block #4's near corner, X3 slides to front #2, and X1 drops into the diagonal post lane.",
        ballHolder: "O4",
        passFrom: "O3",
        passTo: "O4",
        passType: "dry",
        gk: { x: 53.5, y: 9.3 },
        offense: [
          { id: "O1", num: "1", x: 35, y: 15.5 },
          { id: "O2", num: "2", x: 65, y: 15.5 },
          { id: "O3", num: "3", x: 33, y: 36 },
          { id: "O4", num: "4", x: 67, y: 35 }
        ],
        defense: [
          { id: "X1", num: "X1", x: 45, y: 24 },
          { id: "X2", num: "X2", x: 65, y: 29 },
          { id: "X3", num: "X3", x: 58, y: 16 }
        ]
      },
      {
        title: "Step 3: Zone-Block Near & Goalie Owns Far (#4 Shot Saved)",
        description: "With X1 sealing the pass to #1 and X2 locking up the near corner, #4 is forced into a contested far-corner shot saved cleanly by the goalkeeper.",
        ballHolder: "O4",
        shotTo: { x: 43, y: 8.8 },
        gk: { x: 48, y: 9.1 },
        offense: [
          { id: "O1", num: "1", x: 35, y: 15.5 },
          { id: "O2", num: "2", x: 65, y: 15.5 },
          { id: "O3", num: "3", x: 33, y: 36 },
          { id: "O4", num: "4", x: 66, y: 34 }
        ],
        defense: [
          { id: "X1", num: "X1", x: 46, y: 22 },
          { id: "X2", num: "X2", x: 65, y: 30 },
          { id: "X3", num: "X3", x: 57, y: 16 }
        ]
      }
    ],
    positionBreakdown: {
      defense: [
        { id: "X1", label: "X1 (Left Top Defender)", positioning: "Pressuring #3 → dropping to post lane.", assignment: "Block #3's near corner on ball-side, then sink into the passing lane to #1 when the ball swings.", technique: "Keep hips high and off-ball arm up in the lane." },
        { id: "X2", label: "X2 (Right Top Defender)", positioning: "Weak-side lane → exploding to #4.", assignment: "Close out fast on the pass to #4 and raise your left arm straight up to seal the near post.", technique: "Two fast strokes out, then pop vertical without fouling." },
        { id: "X3", label: "X3 (Bottom Center Defender)", positioning: "Centered between the two 2m posts.", assignment: "Stay calm on the midline, front the ball-side post, and keep hands active against bounce passes.", technique: "Slide laterally with wide eggbeater legs." },
        { id: "GK", label: "GK (Goalkeeper)", positioning: "1m off goal line.", assignment: "Call the near-side block loudly and own the open cross-cage corner.", technique: "Wait for the shooter's wrist release before lunging." }
      ],
      offense: [
        { id: "O1", label: "#1 Left Post", positioning: "2m left post.", assignment: "Look for a narrow window behind X1.", technique: "Hold inside position." },
        { id: "O2", label: "#2 Right Post", positioning: "2m right post.", assignment: "Pin X3 ball-side.", technique: "Keep shoulders square to the ball." },
        { id: "O3", label: "#3 Left Perimeter", positioning: "5m left.", assignment: "Swing quickly to #4.", technique: "Flat dry pass." },
        { id: "O4", label: "#4 Right Perimeter", positioning: "5m right.", assignment: "Read X2's closeout and X1's drop.", technique: "Elevate high on catch." }
      ]
    }
  },
  {
    id: "pb-12u-5v5-umbrella",
    traditionalName: "12U 5v5 Arc: Center Entry & Pop",
    teamCallName: "Junior Arc",
    category: "12U 5-on-5",
    side: "offense",
    formation: "4-1 Arc",
    ageGroup: "12U",
    playersPerSide: 6,
    overallDescription: "Foundational 12U 5-on-5 half-court offense with four perimeter attackers around one 2m center (#5). Swinging from #2 to #3 opens the wet entry into #5, forcing a double-team drop that leaves #2 open for the pop-out catch-and-shoot.",
    whenToUse: "Standard 12U 5-on-5 half-court possessions when your 2m center establishes strong inside position.",
    bestAgainst: "Defenses that aggressively double-team or crash onto the 2m center on every entry pass.",
    steps: [
      {
        title: "Step 1: Swing Perimeter & Seal 2m (#2 → #3)",
        description: "#2 swings a crisp dry pass across to #3 on the right flat while #5 seals X5 on the right hip at 2m.",
        ballHolder: "O3",
        passFrom: "O2",
        passTo: "O3",
        passType: "dry",
        gk: { x: 52, y: 9.4 },
        offense: [
          { id: "O1", num: "1", x: 16, y: 20 },
          { id: "O2", num: "2", x: 34, y: 38 },
          { id: "O3", num: "3", x: 66, y: 38 },
          { id: "O4", num: "4", x: 84, y: 20 },
          { id: "O5", num: "5", x: 50, y: 17 }
        ],
        defense: [
          { id: "X1", num: "X1", x: 21, y: 22 },
          { id: "X2", num: "X2", x: 36, y: 33 },
          { id: "X3", num: "X3", x: 64, y: 33 },
          { id: "X4", num: "X4", x: 79, y: 22 },
          { id: "X5", num: "X5", x: 48, y: 14 }
        ]
      },
      {
        title: "Step 2: Wet Entry to 2m & Draw Crash (#3 → #5)",
        description: "#3 drops a clean wet pass to #5's open right side. X2 crashes deep to double-team #5 while #2 steps into the 5.5m pocket.",
        ballHolder: "O5",
        passFrom: "O3",
        passTo: "O5",
        passType: "wet",
        gk: { x: 50, y: 9.3 },
        offense: [
          { id: "O1", num: "1", x: 15, y: 19 },
          { id: "O2", num: "2", x: 35, y: 34 },
          { id: "O3", num: "3", x: 67, y: 36 },
          { id: "O4", num: "4", x: 84, y: 19 },
          { id: "O5", num: "5", x: 52, y: 17 }
        ],
        defense: [
          { id: "X1", num: "X1", x: 21, y: 21 },
          { id: "X2", num: "X2", x: 44, y: 23 },
          { id: "X3", num: "X3", x: 65, y: 32 },
          { id: "X4", num: "X4", x: 79, y: 21 },
          { id: "X5", num: "X5", x: 49, y: 14 }
        ]
      },
      {
        title: "Step 3: Kick-Out Pop & Catch-and-Shoot (#5 → #2 → Goal)",
        description: "Reading X2's double-team, #5 pops a dry pass out to #2 stepping into the 5.5m pocket for an uncontested shot into the open left corner.",
        ballHolder: "O2",
        passFrom: "O5",
        passTo: "O2",
        passType: "dry",
        shotTo: { x: 41, y: 3.8 },
        gk: { x: 51.5, y: 9.2 },
        options: [
          { from: "O5", to: "GOAL", passType: "shot", note: "If X2 stays home on #2, #5 turns inside X5 for a quick step-out sweep shot." }
        ],
        offense: [
          { id: "O1", num: "1", x: 15, y: 19 },
          { id: "O2", num: "2", x: 36, y: 33 },
          { id: "O3", num: "3", x: 67, y: 36 },
          { id: "O4", num: "4", x: 84, y: 19 },
          { id: "O5", num: "5", x: 52, y: 17 }
        ],
        defense: [
          { id: "X1", num: "X1", x: 21, y: 21 },
          { id: "X2", num: "X2", x: 42, y: 26 },
          { id: "X3", num: "X3", x: 65, y: 32 },
          { id: "X4", num: "X4", x: 79, y: 21 },
          { id: "X5", num: "X5", x: 50, y: 14 }
        ]
      }
    ],
    positionBreakdown: {
      offense: [
        { id: "O1", label: "#1 Left Wing", positioning: "2m line wide left.", assignment: "Hold width so X1 cannot pinch onto #2 or #5.", technique: "Keep ball-ready base facing #5." },
        { id: "O2", label: "#2 Left Flat", positioning: "5.5m left perimeter.", assignment: "Swing to #3, watch X2 crash, and step into the shooting pocket for #5's kick-out.", technique: "Load your legs before catching so you shoot on zero pumps." },
        { id: "O3", label: "#3 Right Flat", positioning: "5.5m right perimeter.", assignment: "Receive from #2 and drop a crisp wet entry pass to #5's sealed right hand.", technique: "Place the ball 1m off #5's open shoulder." },
        { id: "O4", label: "#4 Right Wing", positioning: "2m line wide right.", assignment: "Stretch X4 wide to keep the strong-side post lane clean.", technique: "Stay active as a reset outlet." },
        { id: "O5", label: "#5 Center", positioning: "2m center.", assignment: "Seal X5 on your hip for the wet entry; read X2's drop and pop the ball cleanly out to #2.", technique: "Keep your head up and use your off-hand to protect inside water." }
      ],
      defense: [
        { id: "X1", label: "X1 (Left Wing Def)", positioning: "Pressuring #1.", assignment: "Stay between #1 and the ball without drifting too far inside.", technique: "Keep hips high." },
        { id: "X2", label: "X2 (Left Flat Dropper)", positioning: "5m left → crashing to #5.", assignment: "If you crash onto #5, recover out immediately when #5 picks up the ball.", technique: "Explode back out with two freestyle strokes and block near post." },
        { id: "X3", label: "X3 (Right Flat Def)", positioning: "Pressuring #3.", assignment: "Force a high, slow entry pass into #5.", technique: "Press #3's passing shoulder." },
        { id: "X4", label: "X4 (Right Wing Def)", positioning: "Pressuring #4.", assignment: "Deny #4's backdoor cut while watching #5.", technique: "Hold inside-water leverage." },
        { id: "X5", label: "X5 (2m Center Def)", positioning: "Behind #5 at 2m.", assignment: "Communicate the drop early and fight for front hip control.", technique: "Stay hips-high behind #5 without fouling." },
        { id: "GK", label: "GK (Goalkeeper)", positioning: "Tracking ball movement.", assignment: "Ready for #5's turn, then push laterally on the kick-out to #2.", technique: "Stay balanced in eggbeater until the pass releases." }
      ]
    }
  },
  {
    id: "pb-12u-5v4-manup",
    traditionalName: "12U 5v4 Man-Up: 3-2 Back Post",
    teamCallName: "Junior 3-2",
    category: "12U 5-on-4 Man-Up",
    side: "offense",
    formation: "3-2 Man-Up",
    ageGroup: "12U",
    playersPerSide: 6,
    overallDescription: "High-percentage 12U 5-on-4 powerplay using a 3-2 umbrella against a 2-2 box. Rapid ball movement from Left Flat (#2) through Point (#3) to Right Flat (#4) pulls the box right and opens #1 crashing the weak back post.",
    whenToUse: "Standard 12U 5-on-4 man-up possessions against a compact 2-2 box defense.",
    bestAgainst: "4-defender boxes that over-shift toward the perimeter ball side.",
    steps: [
      {
        title: "Step 1: Set 3-2 Umbrella & Swing (#2 → #3)",
        description: "#2 starts left flat and snaps a crisp dry pass up to Point (#3) while #1 and #5 hold 2m post depth.",
        ballHolder: "O3",
        passFrom: "O2",
        passTo: "O3",
        passType: "dry",
        gk: { x: 50, y: 9.4 },
        offense: [
          { id: "O1", num: "1", x: 18, y: 17 },
          { id: "O2", num: "2", x: 34, y: 34 },
          { id: "O3", num: "3", x: 50, y: 42 },
          { id: "O4", num: "4", x: 66, y: 34 },
          { id: "O5", num: "5", x: 82, y: 17 }
        ],
        defense: [
          { id: "X1", num: "X1", x: 35, y: 29 },
          { id: "X2", num: "X2", x: 65, y: 29 },
          { id: "X3", num: "X3", x: 36, y: 17 },
          { id: "X4", num: "X4", x: 64, y: 17 }
        ]
      },
      {
        title: "Step 2: Hit Right Flat & Pull Box Right (#3 → #4)",
        description: "#3 swings immediately to #4. X2 steps out to zone-block #4 while X3 and X4 shift right, leaving #1 stepping into the weak back post.",
        ballHolder: "O4",
        passFrom: "O3",
        passTo: "O4",
        passType: "dry",
        gk: { x: 54, y: 9.3 },
        offense: [
          { id: "O1", num: "1", x: 36, y: 14.5 },
          { id: "O2", num: "2", x: 33, y: 35 },
          { id: "O3", num: "3", x: 51, y: 41 },
          { id: "O4", num: "4", x: 66, y: 33.5 },
          { id: "O5", num: "5", x: 82, y: 18 }
        ],
        defense: [
          { id: "X1", num: "X1", x: 44, y: 29 },
          { id: "X2", num: "X2", x: 65, y: 29 },
          { id: "X3", num: "X3", x: 51, y: 16.5 },
          { id: "X4", num: "X4", x: 70, y: 17 }
        ]
      },
      {
        title: "Step 3: Pump & Cross-Post Finish (#4 → #1 → Left Corner)",
        description: "#4 pumps high to freeze X2 and the goalkeeper, then fires a flat pass across to #1 on the weak back post for a one-touch finish.",
        ballHolder: "O1",
        passFrom: "O4",
        passTo: "O1",
        passType: "dry",
        shotTo: { x: 41, y: 3.8 },
        gk: { x: 52, y: 9.2 },
        options: [
          { from: "O4", to: "O5", passType: "dry", note: "If X4 drops inside off #5, kick wide to #5 on the right wing for an open shot." }
        ],
        offense: [
          { id: "O1", num: "1", x: 38, y: 13.5 },
          { id: "O2", num: "2", x: 33, y: 35 },
          { id: "O3", num: "3", x: 51, y: 41 },
          { id: "O4", num: "4", x: 65, y: 33 },
          { id: "O5", num: "5", x: 81, y: 18.5 }
        ],
        defense: [
          { id: "X1", num: "X1", x: 47, y: 24 },
          { id: "X2", num: "X2", x: 65, y: 30 },
          { id: "X3", num: "X3", x: 49, y: 16 },
          { id: "X4", num: "X4", x: 72, y: 17.5 }
        ]
      }
    ],
    positionBreakdown: {
      offense: [
        { id: "O1", label: "#1 Weak Back Post", positioning: "2m left wing → sliding inside left post.", assignment: "Time your step-in toward the left post as #3 passes to #4 and finish on one touch.", technique: "Keep your torso facing #4 with a high target hand." },
        { id: "O2", label: "#2 Left Flat", positioning: "5m left flat.", assignment: "Move the ball quickly to #3 and hold spacing to keep X1 from dropping early.", technique: "Pass off the water cleanly without extra pumps." },
        { id: "O3", label: "#3 Point", positioning: "6m center point.", assignment: "Quick-touch swing from #2 to #4 to beat the defensive slide.", technique: "Catch and release in one fluid motion." },
        { id: "O4", label: "#4 Right Flat", positioning: "5m right flat.", assignment: "Pump once to hold X2 and the goalkeeper, then thread the cross-post pass to #1.", technique: "High release so X1's trailing arm cannot tip the pass." },
        { id: "O5", label: "#5 Right Wing", positioning: "2m right wing.", assignment: "Hold X4 wide on the right wing so the post lane stays open.", technique: "Stay ready for a quick dump if X4 pinches inside." }
      ],
      defense: [
        { id: "X1", label: "X1 (Left Top)", positioning: "5m left → dropping into diagonal lane.", assignment: "Drop into the cross-post passing lane to #1 as soon as the ball reaches #4.", technique: "Scull backward with inside arm raised." },
        { id: "X2", label: "X2 (Right Top)", positioning: "Pressuring #4 at 5m.", assignment: "Zone-block #4's near-side corner without biting on the first pump.", technique: "Lock your left block arm straight up." },
        { id: "X3", label: "X3 (Left Bottom)", positioning: "Protecting 2m posts.", assignment: "Stay connected to #1's post cut rather than over-chasing right.", technique: "Keep hips square and eyes on the ball." },
        { id: "X4", label: "X4 (Right Bottom)", positioning: "Between #5 and the midline.", assignment: "Cover #5 on the right wing while communicating the weak-side cut.", technique: "Keep active hands in the water." },
        { id: "GK", label: "GK (Goalkeeper)", positioning: "1m off goal line.", assignment: "Trust X2's near-side block and explode across to the left post on the pass.", technique: "Push off laterally the instant #4 releases." }
      ]
    }
  },
  {
    id: "pb-12u-4v5-def",
    traditionalName: "12U 4v5 Man-Down: 2-2 Box Shift",
    teamCallName: "Junior Box",
    category: "12U 4-on-5 Defense",
    side: "defense",
    formation: "2-2 Box",
    ageGroup: "12U",
    playersPerSide: 6,
    overallDescription: "Coordinated 12U 4-on-5 man-down defense using a tight 2-2 box against a 3-2 umbrella. All four defenders shift together on the ball flight so the top ball-side defender zone-blocks the near corner while the weak-side top defender drops into the diagonal post lane.",
    whenToUse: "Every 12U 4-on-5 man-down possession to seal 2m and force low-percentage perimeter shots.",
    bestAgainst: "3-2 umbrella powerplays that rely on cross-flat skips to create open looks.",
    steps: [
      {
        title: "Step 1: Compact 2-2 Box on Left Swing (#3 → #2)",
        description: "As #3 swings to #2, X1 steps out to zone-block #2's near corner while X3 fronts #1 and X2 protects the middle lane.",
        ballHolder: "O2",
        passFrom: "O3",
        passTo: "O2",
        passType: "dry",
        gk: { x: 45.5, y: 9.4 },
        offense: [
          { id: "O1", num: "1", x: 18, y: 17 },
          { id: "O2", num: "2", x: 34, y: 34 },
          { id: "O3", num: "3", x: 50, y: 42 },
          { id: "O4", num: "4", x: 66, y: 34 },
          { id: "O5", num: "5", x: 82, y: 17 }
        ],
        defense: [
          { id: "X1", num: "X1", x: 35, y: 29 },
          { id: "X2", num: "X2", x: 55, y: 28 },
          { id: "X3", num: "X3", x: 28, y: 18 },
          { id: "X4", num: "X4", x: 66, y: 18 }
        ]
      },
      {
        title: "Step 2: Box Shift on Cross-Flat Skip (#2 → #4)",
        description: "#2 skips across to #4. X2 explodes out to zone-block #4's near corner, X4 fronts #5, X3 protects center, and X1 drops into the post lane.",
        ballHolder: "O4",
        passFrom: "O2",
        passTo: "O4",
        passType: "skip",
        gk: { x: 53.5, y: 9.3 },
        offense: [
          { id: "O1", num: "1", x: 18, y: 17 },
          { id: "O2", num: "2", x: 34, y: 34 },
          { id: "O3", num: "3", x: 50, y: 42 },
          { id: "O4", num: "4", x: 66, y: 34 },
          { id: "O5", num: "5", x: 82, y: 17 }
        ],
        defense: [
          { id: "X1", num: "X1", x: 46, y: 25 },
          { id: "X2", num: "X2", x: 65, y: 29 },
          { id: "X3", num: "X3", x: 38, y: 17 },
          { id: "X4", num: "X4", x: 72, y: 18 }
        ]
      },
      {
        title: "Step 3: Seal Near & Funnel Shot to GK (#4 Shot Saved)",
        description: "With inside lanes closed by X1 and X3 and near-side sealed by X2, #4 shoots across cage directly into the goalkeeper's owned far corner.",
        ballHolder: "O4",
        shotTo: { x: 43, y: 8.8 },
        gk: { x: 48, y: 9.1 },
        offense: [
          { id: "O1", num: "1", x: 18, y: 17 },
          { id: "O2", num: "2", x: 34, y: 34 },
          { id: "O3", num: "3", x: 50, y: 42 },
          { id: "O4", num: "4", x: 66, y: 34 },
          { id: "O5", num: "5", x: 82, y: 17 }
        ],
        defense: [
          { id: "X1", num: "X1", x: 47, y: 23 },
          { id: "X2", num: "X2", x: 65, y: 30 },
          { id: "X3", num: "X3", x: 40, y: 17 },
          { id: "X4", num: "X4", x: 73, y: 18 }
        ]
      }
    ],
    positionBreakdown: {
      defense: [
        { id: "X1", label: "X1 (Left Top)", positioning: "Pressuring #2 → dropping into diagonal post lane.", assignment: "Block #2's near post on ball-side, then sink into the middle passing lane on the skip to #4.", technique: "Keep your eyes on #4's shoulders while protecting 2m." },
        { id: "X2", label: "X2 (Right Top)", positioning: "Mid-lane help → closing out on #4.", assignment: "Sprint out on the skip flight and lock your left arm straight up to seal #4's near corner.", technique: "Do not jump early on pump fakes — stay tall on eggbeater." },
        { id: "X3", label: "X3 (Left Bottom)", positioning: "2m left → sliding toward midline.", assignment: "Front #1 early, then pinch toward the center post as the ball moves to #4.", technique: "Keep one hand active in the bounce-pass lane." },
        { id: "X4", label: "X4 (Right Bottom)", positioning: "2m right.", assignment: "Deny #5 inside position on the right wing without fouling.", technique: "Keep inside-water leverage between #5 and the goal." },
        { id: "GK", label: "GK (Goalkeeper)", positioning: "Tracking skip across goal.", assignment: "Communicate X2's near-side block loudly and own the far cross-cage corner.", technique: "Push off balanced on your legs as the ball crosses midline." }
      ],
      offense: [
        { id: "O1", label: "#1 Left Wing", positioning: "2m left.", assignment: "Hold depth.", technique: "Keep hips high." },
        { id: "O2", label: "#2 Left Flat", positioning: "5m left.", assignment: "Fire a flat skip to #4.", technique: "Quick release." },
        { id: "O3", label: "#3 Point", positioning: "6m center.", assignment: "Swing quickly to #2.", technique: "Square shoulders." },
        { id: "O4", label: "#4 Right Flat", positioning: "5m right.", assignment: "Attack X2's closeout.", technique: "High pump." },
        { id: "O5", label: "#5 Right Wing", positioning: "2m right.", assignment: "Stretch X4 wide.", technique: "Show target hand." }
      ]
    }
  }
];

function normalizeStandardCategory(p) {
  let cat = p.category;
  if (cat === "6-on-5") cat = "6-on-5 Offense";
  else if (cat === "5-on-6") cat = "5-on-6 Defense";
  else if (cat === "half-court") cat = p.side === "defense" ? "6-on-6 Defense" : "6-on-6 Offense";
  else if (cat === "defense") cat = "6-on-6 Defense";
  else if (cat === "transition" || cat === "counterattack") cat = "Counterattack";
  return { ...p, isStandard: true, category: cat };
}

export const INITIAL_PLAYBOOK_PLAYS = [
  ...BASE_PLAYBOOK_PLAYS.map(normalizeStandardCategory),
  ...EXTRA_STANDARD_PLAYS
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
