/**
 * Complete 60-Play Standard Water Polo Playbook Library:
 *   - 10 Standard 6-on-6 Front Court Offense
 *   - 10 Standard 6-on-6 Front Court Defense
 *   - 12 Standard 6-on-5 Man-Up Offense (4-2 USA, 3-3 & Rotations)
 *   - 10 Standard 5-on-6 Man-Down Defense
 *   - 3  7-on-6 Offense Variations (Goalie-Up / Extra Attacker)
 *   - 3  7-on-6 Defense Variations
 *   - 5  Free Pass, Timeout & 2m Side-Out Specials
 *   - 4  5-on-5 Front Court Sets (2 Offense + 2 Defense)
 *   - 4  5-on-4 Front Court Sets (2 Offense + 2 Defense)
 *   - 2  Counterattack / Transition Sets
 *   Total: 63 authentic animated plays, all tagged isStandard: true.
 */

// Base formations (USA Water Polo standard numbering)
const FORM_33_OFF = [
  { id: "O1", num: "1", x: 15, y: 21 },
  { id: "O2", num: "2", x: 28, y: 39 },
  { id: "O3", num: "3", x: 50, y: 46 },
  { id: "O4", num: "4", x: 72, y: 39 },
  { id: "O5", num: "5", x: 85, y: 21 },
  { id: "O6", num: "6", x: 50, y: 17 }
];
const FORM_33_DEF = [
  { id: "X1", num: "X1", x: 21, y: 20 },
  { id: "X2", num: "X2", x: 32, y: 34 },
  { id: "X3", num: "X3", x: 50, y: 39 },
  { id: "X4", num: "X4", x: 68, y: 34 },
  { id: "X5", num: "X5", x: 79, y: 20 },
  { id: "X6", num: "X6", x: 50, y: 13.5 }
];

// Standard USA 4-2 Man-Up: 1=L Wing, 2=L Post, 3=R Post, 4=L Flat, 5=R Flat, 6=R Wing
const FORM_42_OFF = [
  { id: "O1", num: "1", x: 14, y: 15 },
  { id: "O2", num: "2", x: 38, y: 15 },
  { id: "O3", num: "3", x: 62, y: 15 },
  { id: "O4", num: "4", x: 33, y: 36 },
  { id: "O5", num: "5", x: 66, y: 36 },
  { id: "O6", num: "6", x: 86, y: 15 }
];
const FORM_42_DEF = [
  { id: "X1", num: "X1", x: 22, y: 18 },
  { id: "X2", num: "X2", x: 38, y: 28 },
  { id: "X3", num: "X3", x: 61, y: 28 },
  { id: "X4", num: "X4", x: 78, y: 18 },
  { id: "X5", num: "X5", x: 50, y: 16 }
];

// 7-on-6 Extra Attacker (GK joins as O7 at Top/Slot)
const FORM_76_OFF = [
  { id: "O1", num: "1", x: 14, y: 16 },
  { id: "O2", num: "2", x: 38, y: 15 },
  { id: "O3", num: "3", x: 62, y: 15 },
  { id: "O4", num: "4", x: 26, y: 37 },
  { id: "O5", num: "5", x: 74, y: 37 },
  { id: "O6", num: "6", x: 86, y: 16 },
  { id: "O7", num: "7", x: 50, y: 44 }
];
const FORM_76_DEF = [
  { id: "X1", num: "X1", x: 22, y: 19 },
  { id: "X2", num: "X2", x: 35, y: 30 },
  { id: "X3", num: "X3", x: 50, y: 33 },
  { id: "X4", num: "X4", x: 65, y: 30 },
  { id: "X5", num: "X5", x: 78, y: 19 },
  { id: "X6", num: "X6", x: 50, y: 15 }
];

// 5-on-5 (Double Exclusion — open water 4 perimeter + 1 center)
const FORM_55_OFF = [
  { id: "O1", num: "1", x: 18, y: 22 },
  { id: "O2", num: "2", x: 34, y: 40 },
  { id: "O4", num: "4", x: 66, y: 40 },
  { id: "O5", num: "5", x: 82, y: 22 },
  { id: "O6", num: "6", x: 50, y: 17 }
];
const FORM_55_DEF = [
  { id: "X1", num: "X1", x: 24, y: 21 },
  { id: "X2", num: "X2", x: 38, y: 34 },
  { id: "X4", num: "X4", x: 62, y: 34 },
  { id: "X5", num: "X5", x: 76, y: 21 },
  { id: "X6", num: "X6", x: 50, y: 13.5 }
];

// 5-on-4 (Double Exclusion + 1 Man-Up — 3-2 spread vs 2-2 box)
const FORM_54_OFF = [
  { id: "O1", num: "1", x: 16, y: 17 },
  { id: "O2", num: "2", x: 38, y: 16 },
  { id: "O3", num: "3", x: 62, y: 16 },
  { id: "O4", num: "4", x: 36, y: 38 },
  { id: "O5", num: "5", x: 64, y: 38 }
];
const FORM_54_DEF = [
  { id: "X1", num: "X1", x: 26, y: 19 },
  { id: "X2", num: "X2", x: 40, y: 29 },
  { id: "X3", num: "X3", x: 60, y: 29 },
  { id: "X4", num: "X4", x: 74, y: 19 }
];

function cloneWithShifts(base, shifts = {}) {
  return base.map(p => {
    const s = shifts[p.id];
    if (!s) return { ...p };
    return {
      ...p,
      x: Number(Math.max(11, Math.min(89, s.x ?? (p.x + (s.dx || 0)))).toFixed(1)),
      y: Number(Math.max(12, Math.min(54, s.y ?? (p.y + (s.dy || 0)))).toFixed(1))
    };
  });
}

function makeStandardPlay(spec) {
  const baseOff = spec.baseOff || FORM_33_OFF;
  const baseDef = spec.baseDef || FORM_33_DEF;
  const steps = spec.steps.map(st => ({
    title: st.title,
    description: st.description,
    ballHolder: st.ballHolder,
    passFrom: st.passFrom || undefined,
    passTo: st.passTo || undefined,
    passType: st.passType || undefined,
    shotTo: st.shotTo || undefined,
    gk: st.gk || undefined,
    options: st.options || undefined,
    offense: cloneWithShifts(baseOff, st.offShifts || {}),
    defense: cloneWithShifts(baseDef, st.defShifts || {})
  }));

  const defaultOffPos = baseOff.map(p => ({
    id: p.id,
    label: `#${p.num} Offense`,
    positioning: `Starts in ${spec.formation} at (${p.x}, ${p.y}).`,
    assignment: spec.posNotes?.[p.id] || "Hold crisp spacing to stretch the defense, stay ball-ready, and punish over-rotations.",
    technique: "Keep hips high on eggbeater, eyes on the help defender, and hands ready above water."
  }));
  const defaultDefPos = baseDef.map(p => ({
    id: p.id,
    label: `${p.num} Defense`,
    positioning: `Defends ${spec.formation} matchup near (${p.x}, ${p.y}).`,
    assignment: spec.posNotes?.[p.id] || "Protect inside water, track ball-side shifts, and communicate switches loudly with GK.",
    technique: "Stay light on hips and lock your assigned zone-blocking arm straight up at 12 o'clock on any release."
  }));

  return {
    id: spec.id,
    isStandard: true,
    traditionalName: spec.traditionalName,
    teamCallName: spec.teamCallName,
    category: spec.category,
    side: spec.side,
    formation: spec.formation,
    overallDescription: spec.overallDescription,
    whenToUse: spec.whenToUse,
    bestAgainst: spec.bestAgainst,
    steps,
    positionBreakdown: {
      offense: defaultOffPos,
      defense: defaultDefPos
    }
  };
}

export const EXTRA_STANDARD_PLAYS = [
  // ==================== 6-ON-6 FRONT COURT OFFENSE (to reach 10 total) ====================
  makeStandardPlay({
    id: "pb-66-off-45-overload",
    traditionalName: "6-on-6 Offense: 4–5 Side Overload & Switch",
    teamCallName: "Right Flood",
    category: "6-on-6 Offense",
    side: "offense",
    formation: "3-3",
    overallDescription: "Flooding the right side with #4 and #5 pulls two defenders into a tight switch while #6 seals inside water on the right post for an easy wet entry.",
    whenToUse: "Early-to-mid shot clock when you want to isolate a strong right-side shooter or lefty on the 4/5 side.",
    bestAgainst: "Passive man-to-man teams that hesitate to switch on perimeter exchanges.",
    steps: [
      { title: "Step 1: #3 Swings to #4 While #5 Clears Up", description: "#3 passes right to #4 as #5 exchanges high, forcing X4 and X5 to communicate a switch while GK shades right.", ballHolder: "O4", passFrom: "O3", passTo: "O4", passType: "dry", gk: { x: 54.5, y: 9.4 }, offShifts: { O5: { x: 80, y: 31 }, O6: { x: 56, y: 17 } }, defShifts: { X4: { x: 69, y: 35 }, X5: { x: 76, y: 27 } } },
      { title: "Step 2: Wet Feed to #6 Sealing Right Post → Left Corner", description: "As X4/X5 tangle on the exchange, #4 drops a crisp wet pass onto #6's right hand for a power sweep into the open left corner away from GK.", ballHolder: "O6", passFrom: "O4", passTo: "O6", passType: "wet", shotTo: { x: 40.5, y: 3.8 }, gk: { x: 53.5, y: 9.1 }, options: [{ from: "O4", to: "O5", passType: "dry", note: "If X4/X5 switch cleanly and drop into #6's lane, hit #5 high at 5m for the open right-side rip." }], offShifts: { O1: { x: 15, y: 20 }, O2: { x: 29, y: 38 }, O3: { x: 50, y: 44.5 }, O4: { x: 70, y: 35 }, O5: { x: 78, y: 28 }, O6: { x: 57, y: 16 } }, defShifts: { X4: { x: 68, y: 33 }, X5: { x: 75, y: 28 }, X6: { x: 54, y: 13.5 } } }
    ],
    posNotes: { O4: "Read X4/X5 switch; shoot if they sag or drop a wet entry to #6.", O5: "Exchange cleanly to pull X5 away from the 2m passing lane.", O6: "Seal X6 on your left hip to open the right-side wet window." }
  }),
  makeStandardPlay({
    id: "pb-66-off-cross-drive-lob",
    traditionalName: "6-on-6 Offense: Cross-Drive Pop & Lob",
    teamCallName: "Scissors",
    category: "6-on-6 Offense",
    side: "offense",
    formation: "3-3",
    overallDescription: "#2 and #4 execute a synchronized X-drive across the middle, clearing #6 Center or creating a pop-out mismatch for a lob over the trailing defender.",
    whenToUse: "Mid-clock 6-on-6 when static perimeter passing isn't generating movement.",
    bestAgainst: "Tight pressing defenses that chase drivers across midline.",
    steps: [
      { title: "Step 1: #2 & #4 Cross-Drive Through the Middle", description: "#3 holds at the point while #2 and #4 cross underneath at 4m, creating natural traffic for X2 and X4.", ballHolder: "O3", gk: { x: 50, y: 9.5 }, offShifts: { O2: { x: 52, y: 28 }, O4: { x: 46, y: 31 }, O6: { x: 50, y: 15.5 } }, defShifts: { X2: { x: 48, y: 27 }, X4: { x: 50, y: 30 } } },
      { title: "Step 2: #2 Pops Open on Right Post — Cross-Corner Lob Finish", description: "#2 clears traffic onto the right post with inside water; #3 lofts a touch pass over X2 for a one-touch finish into the open left corner away from GK.", ballHolder: "O2", passFrom: "O3", passTo: "O2", passType: "lob", shotTo: { x: 40.5, y: 3.8 }, gk: { x: 53.0, y: 9.2 }, options: [{ from: "O3", to: "O4", passType: "wet", note: "If X2 stays with #2 across midline, hit #4 popping into the open left-side window." }], offShifts: { O1: { x: 15, y: 20 }, O2: { x: 63, y: 17 }, O3: { x: 50, y: 44.5 }, O4: { x: 35, y: 24 }, O5: { x: 81, y: 22 }, O6: { x: 42, y: 17 } }, defShifts: { X2: { x: 59, y: 21 }, X4: { x: 39, y: 25 } } }
    ],
    posNotes: { O2: "Rub tight off #4's hip to lose X2 and pop into the right post.", O3: "Hold ball dry at 6m and loft the pass as soon as #2 clears midline." }
  }),
  makeStandardPlay({
    id: "pb-66-off-weak-wheel",
    traditionalName: "6-on-6 Offense: Weak-Side Wheel Rotation",
    teamCallName: "Wheel Left",
    category: "6-on-6 Offense",
    side: "offense",
    formation: "3-3",
    overallDescription: "Continuous clockwise wheel motion rotates #1 up to flat, #2 to point, and #3 to weak-side drive, breaking down sticky press matchups.",
    whenToUse: "Early in the possession against a full-court or tight half-court press.",
    bestAgainst: "Man-to-man press defenses that lose track of weak-side cutters.",
    steps: [
      { title: "Step 1: Ball at #4 — Left Side Wheels Up", description: "#4 holds right flat (GK shaded right) while #1 pops up to #2's spot and #2 drives hard through the weak side.", ballHolder: "O4", gk: { x: 54.5, y: 9.4 }, offShifts: { O1: { x: 24, y: 35 }, O2: { x: 36, y: 21 }, O3: { x: 46, y: 46 } }, defShifts: { X1: { x: 26, y: 32 }, X2: { x: 34, y: 25 } } },
      { title: "Step 2: Skip Across to #2 Driving Inside Water → Open Left Corner", description: "#4 fires a cross-pool wet lead to #2 slashing into the left post ahead of X2; #2 finishes into the open left corner before GK recovers.", ballHolder: "O2", passFrom: "O4", passTo: "O2", passType: "wet", shotTo: { x: 40.5, y: 3.8 }, gk: { x: 51.5, y: 9.2 }, options: [{ from: "O4", to: "O3", passType: "dry", note: "If X2 recovers ahead of #2, reset cleanly up to #3 Point to keep the wheel moving." }], offShifts: { O1: { x: 27, y: 39 }, O2: { x: 37, y: 15 }, O3: { x: 50, y: 45 }, O4: { x: 71, y: 37.5 }, O5: { x: 82, y: 22 }, O6: { x: 53, y: 17 } }, defShifts: { X1: { x: 29, y: 36 }, X2: { x: 33, y: 19 } } }
    ],
    posNotes: { O2: "Drive with inside water the instant #1 clears up to fill your spot.", O4: "Keep head up across the pool to spot #2's inside lane." }
  }),
  makeStandardPlay({
    id: "pb-66-off-12-pop-wet",
    traditionalName: "6-on-6 Offense: 1–2 Pop-Out & Wet Entry",
    teamCallName: "Pop-Set",
    category: "6-on-6 Offense",
    side: "offense",
    formation: "3-3",
    overallDescription: "#1 pops out from the wing to receive a clean release pass from #2 under press, instantly changing the entry angle to #6 Center so X6 is caught on the wrong hip.",
    whenToUse: "Whenever #6 is fronted from the top and you need a low wing entry angle.",
    bestAgainst: "Point-drop (3-drop) defenses that block top-down center entries.",
    steps: [
      { title: "Step 1: #1 Pops Out to Change Entry Angle", description: "#2 swings down to #1 popping cleanly to 3.5m on the left wing, pulling GK to the left post and forcing X6 to reposition.", ballHolder: "O1", passFrom: "O2", passTo: "O1", passType: "dry", gk: { x: 43, y: 8.9 }, offShifts: { O1: { x: 16, y: 24 }, O6: { x: 48, y: 17 } }, defShifts: { X1: { x: 22, y: 24 }, X3: { x: 50, y: 27 } } },
      { title: "Step 2: Low-Angle Wet Entry to #6 → Open Right Corner", description: "#1 drops a soft wet pass underneath X3's drop onto #6's left hand for an immediate sweep into the open right corner away from GK.", ballHolder: "O6", passFrom: "O1", passTo: "O6", passType: "wet", shotTo: { x: 59.5, y: 3.8 }, gk: { x: 46.5, y: 9.1 }, options: [{ from: "O1", to: "O2", passType: "dry", note: "If X3 drops all the way onto #6's left shoulder, kick back out to #2 stepping into the 5m slot." }], offShifts: { O1: { x: 16, y: 22 }, O2: { x: 29, y: 37.5 }, O3: { x: 50, y: 45 }, O4: { x: 71, y: 37.5 }, O5: { x: 83, y: 21 }, O6: { x: 46, y: 16 } }, defShifts: { X1: { x: 21, y: 22 }, X3: { x: 48, y: 24 }, X6: { x: 50, y: 13.5 } } }
    ],
    posNotes: { O1: "Pop out hard to get separation from X1, then feed #6 low and wet.", O6: "Spin onto X6's left hip as the ball swings to #1." }
  }),

  // ==================== 6-ON-6 FRONT COURT DEFENSE (to reach 10 total) ====================
  makeStandardPlay({
    id: "pb-66-def-mdrop-counter",
    traditionalName: "6-on-6 Defense: M-Drop & Recover to Zone Block",
    teamCallName: "M-Zone",
    category: "6-on-6 Defense",
    side: "defense",
    formation: "3-3",
    overallDescription: "Classic M-Drop: X2 and X4 drop into the 2m passing lanes to form an 'M' while X1, X3, and X5 hold perimeter depth, then recover explosively into zone blocks on swings.",
    whenToUse: "Default team defense against strong 2m centers.",
    bestAgainst: "Center-entry offenses without elite flat shooters.",
    steps: [
      { title: "Step 1: X2 & X4 Drop Into the 'M' Lanes", description: "Ball at #3 Point. X2 and X4 slough back to 3m on either side of #6 Center to kill every entry angle.", ballHolder: "O3", gk: { x: 50, y: 9.6 }, defShifts: { X2: { x: 39, y: 24 }, X4: { x: 61, y: 24 }, X3: { x: 50, y: 38 } } },
      { title: "Step 2: Ball Swings to #2 — X2 Explodes Out to Block", description: "As #3 swings to #2, X2 bursts out with 2 strokes and locks RIGHT arm up to seal the near corner while GK takes far corner.", ballHolder: "O2", passFrom: "O3", passTo: "O2", passType: "dry", gk: { x: 47.0, y: 9.3 }, defShifts: { X2: { x: 33, y: 31 }, X4: { x: 58, y: 22 }, X3: { x: 47, y: 36 } } }
    ],
    posNotes: { X2: "Slough on time, explode out on the pass flight, and lock RIGHT arm at 12 o'clock.", X4: "Hold weak-side 2m help while X2 closes out." }
  }),
  makeStandardPlay({
    id: "pb-66-def-3drop-slough",
    traditionalName: "6-on-6 Defense: 3-Drop Point Slough & Help",
    teamCallName: "3-Slough",
    category: "6-on-6 Defense",
    side: "defense",
    formation: "3-3",
    overallDescription: "X3 drops straight back off #3 Point to double-team #6 Center while X1, X2, X4, and X5 stay tight on the wings and flats.",
    whenToUse: "When the opponent's #3 Point is a passer rather than a lethal outside shooter.",
    bestAgainst: "Offenses that rely on wing/flat entries to 2m.",
    steps: [
      { title: "Step 1: X3 Drops Straight Onto 2m Center", description: "X3 sinks back to 2.5m directly in front of #6 Center while flats stay tight on #2 and #4.", ballHolder: "O2", gk: { x: 45.5, y: 9.4 }, defShifts: { X3: { x: 50, y: 24 }, X2: { x: 31, y: 35 }, X4: { x: 68, y: 35 } } },
      { title: "Step 2: Ball Swings to #3 — X3 Recovers to Zone Block", description: "#2 swings to #3; X3 explodes up onto #3's shooting shoulder while X2/X4 pinch inside arms into the lane.", ballHolder: "O3", passFrom: "O2", passTo: "O3", passType: "dry", gk: { x: 50.0, y: 9.5 }, defShifts: { X3: { x: 50, y: 34 }, X2: { x: 36, y: 33 }, X4: { x: 64, y: 33 } } }
    ],
    posNotes: { X3: "Control the center lane, then lunge straight onto #3's shooting arm on any walk-in." }
  }),
  makeStandardPlay({
    id: "pb-66-def-gapping",
    traditionalName: "6-on-6 Defense: Split-Zone Gapping vs. Drives",
    teamCallName: "Gap-Zone",
    category: "6-on-6 Defense",
    side: "defense",
    formation: "3-3",
    overallDescription: "Perimeter defenders split the gaps between adjacent attackers so every drive hits a wall and every skip pass faces a raised hand.",
    whenToUse: "Against fast, driving teams that run constant picks and wheel rotations.",
    bestAgainst: "Drive-heavy offenses.",
    steps: [
      { title: "Step 1: Defenders Split the Perimeter Gaps", description: "X1–X5 position half a body into the passing seams, seeing both ball and man.", ballHolder: "O3", gk: { x: 50, y: 9.6 }, defShifts: { X1: { x: 24, y: 24 }, X2: { x: 39, y: 34 }, X3: { x: 55, y: 34 }, X4: { x: 71, y: 26 }, X5: { x: 76, y: 19 } } },
      { title: "Step 2: Close Out on #4 Shot with Zone Block", description: "When #3 swings to #4, X4 closes out to #4's shoulder with LEFT arm high while X3 plugs the middle seam.", ballHolder: "O4", passFrom: "O3", passTo: "O4", passType: "dry", gk: { x: 53.5, y: 9.3 }, defShifts: { X4: { x: 68, y: 33 }, X3: { x: 56, y: 31 }, X2: { x: 42, y: 29 } } }
    ],
    posNotes: { X4: "Stay in the gap until release, then elevate cleanly with LEFT arm high." }
  }),
  makeStandardPlay({
    id: "pb-66-def-switch-picks",
    traditionalName: "6-on-6 Defense: Switch-Everything Pick Defense",
    teamCallName: "Switch-All",
    category: "6-on-6 Defense",
    side: "defense",
    formation: "3-3",
    overallDescription: "On any perimeter pick-and-roll, defenders call 'SWITCH!' early and trade matchups seamlessly without giving up inside water.",
    whenToUse: "Against disciplined pick-and-roll teams.",
    bestAgainst: "2-3 and 3-4 perimeter pick sets.",
    steps: [
      { title: "Step 1: Offense Sets High Pick (#3 on X2)", description: "#2 dribbles off #3's pick; X3 steps up immediately and calls 'SWITCH!' loud enough for the whole pool.", ballHolder: "O2", gk: { x: 46.5, y: 9.4 }, offShifts: { O2: { x: 35, y: 40 }, O3: { x: 44, y: 38 } }, defShifts: { X2: { x: 38, y: 35 }, X3: { x: 47, y: 36 } } },
      { title: "Step 2: Clean Switch Seals the Slot", description: "X3 picks up #2 in the slot with arm up; X2 drops inside water onto #3 rolling toward 3m.", ballHolder: "O2", gk: { x: 48.5, y: 9.4 }, offShifts: { O2: { x: 44, y: 36 }, O3: { x: 39, y: 28 } }, defShifts: { X3: { x: 46, y: 31 }, X2: { x: 40, y: 24 } } }
    ],
    posNotes: { X3: "Call the switch BEFORE contact and step right into #2's lane.", X2: "Immediately seal inside water on #3's roll." }
  }),
  makeStandardPlay({
    id: "pb-66-def-front-2m",
    traditionalName: "6-on-6 Defense: Fronting 2m Center with Weak-Side Help",
    teamCallName: "Front-6",
    category: "6-on-6 Defense",
    side: "defense",
    formation: "3-3",
    overallDescription: "X6 aggressively fronts #6 Center on the ball-side hip while the weak-side flat defender (X4) drops behind to steal any over-the-top lob.",
    whenToUse: "When your 2m defender is smaller/quicker than the opposing center.",
    bestAgainst: "Heavy post-up centers who rely on direct wet entries.",
    steps: [
      { title: "Step 1: X6 Fronts #6 on Ball-Side Hip", description: "Ball at #2 Left Flat. X6 spins around to front #6 while X4 drops deep behind #6 to cover the lob.", ballHolder: "O2", gk: { x: 45.5, y: 9.4 }, defShifts: { X6: { x: 46, y: 20 }, X4: { x: 56, y: 17 }, X2: { x: 31, y: 35 } } },
      { title: "Step 2: X4 Steals the Over-the-Top Lob", description: "#2 tries to lob over X6; X4 reads the arc and snatches the ball cleanly to start the counter.", ballHolder: "X4", passFrom: "O2", passTo: "X4", passType: "lob", gk: { x: 49.0, y: 9.4 }, defShifts: { X6: { x: 46, y: 20 }, X4: { x: 52, y: 15 } } }
    ],
    posNotes: { X6: "Fight for front position before the ball arrives.", X4: "Drop behind #6 whenever X6 fronts to eliminate the lob." }
  }),
  makeStandardPlay({
    id: "pb-66-def-15-drop-counter",
    traditionalName: "6-on-6 Defense: 1–5 Wing Drop & Counter Release",
    teamCallName: "Wing-Slough",
    category: "6-on-6 Defense",
    side: "defense",
    formation: "3-3",
    overallDescription: "Weak-side wing defender (X5) drops onto 2m center when the ball is on the left, then explodes up-pool into a 1-on-0 counterattack the instant a steal or block happens.",
    whenToUse: "When the opposing weak-side wing isn't a deep shooting threat.",
    bestAgainst: "Slow-transition half-court offenses.",
    steps: [
      { title: "Step 1: X5 Sloughs Off Weak Wing Onto #6", description: "Ball at #2; X5 pinches inside to help X6 while X1–X4 stay tight on the ball side.", ballHolder: "O2", gk: { x: 45.5, y: 9.4 }, defShifts: { X5: { x: 59, y: 17 }, X2: { x: 31, y: 35 }, X1: { x: 20, y: 20 } } },
      { title: "Step 2: Steal & Instant Counter Release", description: "X5 pokes away the entry pass and immediately sprints up-pool ahead of #5.", ballHolder: "X5", passFrom: "O2", passTo: "X5", passType: "wet", gk: { x: 50.0, y: 9.5 }, defShifts: { X5: { x: 64, y: 28 } } }
    ],
    posNotes: { X5: "Pinch on the left-side entry, then flip onto your stomach for the counter the instant possession changes." }
  }),
  makeStandardPlay({
    id: "pb-66-def-clock-trap",
    traditionalName: "6-on-6 Defense: High Press Shot-Clock Trap",
    teamCallName: "Red Press",
    category: "6-on-6 Defense",
    side: "defense",
    formation: "3-3",
    overallDescription: "With under 8 seconds on the shot clock, all 5 perimeter defenders push out to 7m, forcing a desperate low-percentage heave or 30-second violation.",
    whenToUse: "Last 8 seconds of the shot clock when protecting a lead.",
    bestAgainst: "Teams that burn clock looking for a late perimeter foul.",
    steps: [
      { title: "Step 1: Push Perimeter Out Beyond 7m", description: "All perimeter defenders press chest-to-chest, denying easy swings and refusing to give up a 6m direct foul.", ballHolder: "O3", gk: { x: 50, y: 9.6 }, defShifts: { X1: { x: 18, y: 23 }, X2: { x: 30, y: 40 }, X3: { x: 50, y: 47 }, X4: { x: 70, y: 40 }, X5: { x: 82, y: 23 } } },
      { title: "Step 2: High-Hands Zone Block at Buzzer", description: "With 2 seconds left, X3 locks both hips high and forces an off-balance lob into the goalie's hands.", ballHolder: "O3", gk: { x: 50, y: 9.5 }, defShifts: { X3: { x: 50, y: 43 }, X2: { x: 33, y: 37 }, X4: { x: 67, y: 37 } } }
    ],
    posNotes: { X3: "Keep hands visible and NEVER commit a careless foul outside 6m." }
  }),
  makeStandardPlay({
    id: "pb-66-def-double-post",
    traditionalName: "6-on-6 Defense: Double-Post Zone-Split Defense",
    teamCallName: "Split-2",
    category: "6-on-6 Defense",
    side: "defense",
    formation: "4-2",
    overallDescription: "When the offense runs a Double-Post (4-2 in 6-on-6), the two top defenders sag into the passing seams while the two bottom defenders stay goal-side of both posts.",
    whenToUse: "Immediately whenever an opponent drops a second attacker into 2m.",
    bestAgainst: "Double-post / 4-2 front-court sets.",
    steps: [
      { title: "Step 1: Bottom Defenders Stay Goal-Side on Both Posts", description: "X1 and X6 hold inside goal-side position on both 2m posts while X3/X4 sag into the entry lanes.", ballHolder: "O4", gk: { x: 53.5, y: 9.4 }, offShifts: { O1: { x: 38, y: 17 }, O2: { x: 18, y: 25 }, O3: { x: 36, y: 40 }, O4: { x: 64, y: 40 }, O5: { x: 82, y: 25 }, O6: { x: 62, y: 17 } }, defShifts: { X1: { x: 39, y: 14 }, X2: { x: 24, y: 25 }, X3: { x: 42, y: 31 }, X4: { x: 60, y: 33 }, X5: { x: 76, y: 24 }, X6: { x: 61, y: 14 } } },
      { title: "Step 2: X3 Intercepts Cross-Post Entry", description: "When #4 tries to thread the needle across to #1, X3's sagging lane position produces an easy tip/steal.", ballHolder: "X3", passFrom: "O4", passTo: "X3", passType: "wet", gk: { x: 50.0, y: 9.5 }, offShifts: { O1: { x: 38, y: 17 }, O2: { x: 18, y: 25 }, O3: { x: 36, y: 40 }, O4: { x: 64, y: 40 }, O5: { x: 82, y: 25 }, O6: { x: 62, y: 17 } }, defShifts: { X3: { x: 47, y: 27 }, X4: { x: 62, y: 34 } } }
    ],
    posNotes: { X3: "Own the diagonal seam between the weak flat and opposite post." }
  }),

  // ==================== 6-ON-5 MAN-UP OFFENSE (to reach 10 total) ====================
  makeStandardPlay({
    id: "pb-65-off-45-walkin",
    traditionalName: "4-2 Man-Up: 4–5 Walk-In High-Low",
    teamCallName: "Walk-5",
    category: "6-on-5 Offense",
    side: "offense",
    formation: "4-2",
    baseOff: FORM_42_OFF,
    baseDef: FORM_42_DEF,
    overallDescription: "#5 walks in aggressively to 4m on the right flat, forcing X3 to step out and X5 to shade right — opening either a 4m rip or an automatic drop-down to #3 Post.",
    whenToUse: "When the 5-on-6 box sags deep to protect the 2m posts.",
    bestAgainst: "Passive 3-2 man-down boxes.",
    steps: [
      { title: "Step 1: #4 Swings to #5 Walking In", description: "#4 hits #5 on the move; #5 attacks straight down the right flat lane to 4.5m while GK shifts right and #6 steps out off 2m.", ballHolder: "O5", passFrom: "O4", passTo: "O5", passType: "dry", gk: { x: 53.5, y: 9.3 }, offShifts: { O5: { x: 63, y: 30 }, O6: { x: 82, y: 18 }, O4: { x: 34, y: 35.5 } }, defShifts: { X3: { x: 60, y: 25 }, X5: { x: 54, y: 16 } } },
      { title: "Step 2: Drop to #3 Post → Open Left Corner", description: "As X3 lunges up and GK shades right onto #5, #5 drops a crisp pass to #3 sealing X5 for an uncontested finish back into the open left corner.", ballHolder: "O3", passFrom: "O5", passTo: "O3", passType: "wet", shotTo: { x: 40.5, y: 3.8 }, gk: { x: 55.5, y: 9.1 }, options: [{ from: "O5", to: "O6", passType: "dry", note: "If X5 holds #3 Post and X4 pinches inside, kick wide to #6 stepping out off 2m (great lefty angle / righty step-out)." }], offShifts: { O1: { x: 15, y: 16 }, O2: { x: 38.5, y: 14.5 }, O3: { x: 62, y: 13.5 }, O4: { x: 35, y: 35 }, O5: { x: 62, y: 28 }, O6: { x: 79.5, y: 19.5 } }, defShifts: { X3: { x: 61, y: 26 }, X5: { x: 52, y: 15 } } }
    ],
    posNotes: { O5: "Walk in with high hips until X3 commits, then drop cleanly to #3 or kick to #6.", O6: "Step out to y:19.5 as a live shooting outlet (ideal lefty catch-and-shoot or righty step-out)." }
  }),
  makeStandardPlay({
    id: "pb-65-off-63-tip",
    traditionalName: "4-2 Man-Up: Quick 6-to-3 Near-Post Tip",
    teamCallName: "Quick-3",
    category: "6-on-5 Offense",
    side: "offense",
    formation: "4-2",
    baseOff: FORM_42_OFF,
    baseDef: FORM_42_DEF,
    overallDescription: "Fast ball reversal to #6 Right Wing (stepping off 2m for a righty passing/shooting angle or lefty snap) pulls X4 and GK wide; #6 immediately snaps a quick interior pass to #3 for a one-touch redirect into the open left corner.",
    whenToUse: "Early in the exclusion while the defense is still setting up.",
    bestAgainst: "Slow-recovering bottom defenders.",
    steps: [
      { title: "Step 1: #5 Dumps Wide to #6 Stepping Out", description: "#5 hits #6 stepping off the 2m line into a realistic shooting/passing pocket, pulling X4 wide and pinning GK on the right post.", ballHolder: "O6", passFrom: "O5", passTo: "O6", passType: "dry", gk: { x: 57.5, y: 8.9 }, offShifts: { O1: { x: 15, y: 16 }, O4: { x: 34, y: 35.5 }, O5: { x: 65, y: 34.5 }, O6: { x: 80, y: 18.5 } }, defShifts: { X4: { x: 80, y: 17 }, X5: { x: 53, y: 16 } } },
      { title: "Step 2: #6 Snaps Quick Tip Pass to #3 → Left Corner", description: "#6 fakes high to keep GK pinned on the right post, then zips a flat pass to #3 for a one-touch redirect across into the open left corner.", ballHolder: "O3", passFrom: "O6", passTo: "O3", passType: "dry", shotTo: { x: 40.5, y: 3.8 }, gk: { x: 56.0, y: 9.0 }, options: [{ from: "O6", to: "O5", passType: "dry", note: "If X5 fronts #3 Post early, kick back up to #5 Right Flat for the quick swing to #4/#2." }], offShifts: { O1: { x: 15.5, y: 16.5 }, O2: { x: 39, y: 14.5 }, O3: { x: 60, y: 13.5 }, O4: { x: 35, y: 35 }, O5: { x: 64, y: 34 }, O6: { x: 79, y: 19 } }, defShifts: { X4: { x: 81, y: 17 }, X5: { x: 54, y: 15 } } }
    ],
    posNotes: { O6: "Step out to y:18.5–19 for a clean righty angle (lefty advantage right on the post), eyes on the cage before snapping to #3." }
  }),
  makeStandardPlay({
    id: "pb-65-off-33-point-walkin",
    traditionalName: "3-3 Man-Up: Top Point Walk-In & Drive",
    teamCallName: "Point-Hammer",
    category: "6-on-5 Offense",
    side: "offense",
    formation: "3-3",
    baseOff: FORM_33_OFF,
    baseDef: FORM_42_DEF,
    overallDescription: "In a 3-3 umbrella man-up, #3 Point walks straight into the seam between the two top defenders for a high-power 5m strike into the open right corner or kick to either wing.",
    whenToUse: "When the 5-on-6 top defenders split wide to cover #2 and #4.",
    bestAgainst: "Wide-splitting 3-2 man-down boxes.",
    steps: [
      { title: "Step 1: #2 & #4 Stretch Wide — #3 Walks In", description: "#2 and #4 pull X2 and X3 wide while wings hold depth, opening a huge center highway for #3 Point.", ballHolder: "O3", gk: { x: 50, y: 9.5 }, offShifts: { O1: { x: 14.5, y: 19.5 }, O2: { x: 24, y: 37 }, O3: { x: 50, y: 36 }, O4: { x: 76, y: 37 }, O5: { x: 84, y: 19.5 }, O6: { x: 52.5, y: 16.5 } }, defShifts: { X2: { x: 32, y: 30 }, X3: { x: 68, y: 30 } } },
      { title: "Step 2: #3 Elevates & Rips Open Right Corner", description: "With X2 closing left and GK shading slightly left, #3 elevates on a strong eggbeater and buries the open right corner.", ballHolder: "O3", shotTo: { x: 59.5, y: 3.8 }, gk: { x: 47.5, y: 9.3 }, options: [{ from: "O3", to: "O5", passType: "dry", note: "If X2 and X3 pinch together on #3's drive, dish wide to #5 stepping out off 2m on the right wing." }], offShifts: { O1: { x: 14, y: 19 }, O2: { x: 26, y: 38 }, O3: { x: 50, y: 32 }, O4: { x: 74, y: 38 }, O5: { x: 80, y: 20 }, O6: { x: 53, y: 16.5 } }, defShifts: { X2: { x: 38, y: 29 }, X3: { x: 62, y: 29 } } }
    ],
    posNotes: { O3: "Attack the seam with speed and rip opposite the GK's lean before X2/X3 can pinch.", O5: "Step off 2m to y:20 so #3 has a clean right-side skip option." }
  }),
  makeStandardPlay({
    id: "pb-65-off-33-backdoor-2",
    traditionalName: "3-3 Man-Up: Umbrella Backdoor Cut from #2",
    teamCallName: "Slide-2",
    category: "6-on-5 Offense",
    side: "offense",
    formation: "3-3",
    baseOff: FORM_33_OFF,
    baseDef: FORM_42_DEF,
    overallDescription: "From 3-3, #2 fakes a perimeter swing then dives into the left post to convert into a surprise 4-2 look mid-possession, catching the box and GK shaded right.",
    whenToUse: "Mid-clock 6-on-5 to disrupt a comfortable 5-on-6 box.",
    bestAgainst: "Static zone man-down defenses.",
    steps: [
      { title: "Step 1: Ball Swings Right — #2 Slides Into Left Post", description: "#3 swings to #4 (drawing GK right) while #2 cuts hard into the open left post space.", ballHolder: "O4", passFrom: "O3", passTo: "O4", passType: "dry", gk: { x: 54.5, y: 9.3 }, offShifts: { O2: { x: 37, y: 16 }, O5: { x: 82, y: 20 }, O6: { x: 61, y: 16 } }, defShifts: { X3: { x: 65, y: 29 }, X5: { x: 56, y: 16 } } },
      { title: "Step 2: #4 Fires Cross-Cage to #2 Cutting In → Left Corner", description: "#4 hits #2 flashing unattended on the weak post for an instant finish into the open left corner while GK pushes late across cage.", ballHolder: "O2", passFrom: "O4", passTo: "O2", passType: "dry", shotTo: { x: 40.5, y: 3.8 }, gk: { x: 51.5, y: 9.2 }, options: [{ from: "O4", to: "O5", passType: "dry", note: "If X2 tracks #2's backdoor cut, dump down to #5 stepping out off the right wing." }], offShifts: { O1: { x: 15, y: 20 }, O2: { x: 39, y: 14 }, O3: { x: 47, y: 44 }, O4: { x: 70, y: 36.5 }, O5: { x: 80, y: 20.5 }, O6: { x: 62, y: 16 } }, defShifts: { X2: { x: 42, y: 26 }, X5: { x: 54, y: 15 } } }
    ],
    posNotes: { O2: "Time your cut the instant #3 releases the pass to #4.", O5: "Step off 2m to y:20.5 to hold X4/X5 honest as an outlet." }
  }),
  makeStandardPlay({
    id: "pb-65-off-late-flat-rip",
    traditionalName: "4-2 Man-Up: Late-Clock 5m Flat Rip",
    teamCallName: "Hammer-4",
    category: "6-on-5 Offense",
    side: "offense",
    formation: "4-2",
    baseOff: FORM_42_OFF,
    baseDef: FORM_42_DEF,
    overallDescription: "With 5 seconds left on the exclusion, quick 1-touch ball movement from #6 → #5 → #4 catches X2 and GK mid-slide so #4 fires a clean 5m rip into the open far right corner.",
    whenToUse: "Last 6 seconds of the 6-on-5 exclusion.",
    bestAgainst: "Defenses collapsing onto the posts late in the clock.",
    steps: [
      { title: "Step 1: Rapid Swing (#6 → #5 → #4)", description: "#5 catches and releases instantly to #4 before X2 or GK can recover across midline.", ballHolder: "O4", passFrom: "O5", passTo: "O4", passType: "dry", gk: { x: 52.5, y: 9.3 }, offShifts: { O4: { x: 35, y: 33 }, O5: { x: 65, y: 35 }, O6: { x: 82, y: 17.5 } }, defShifts: { X2: { x: 45, y: 28 }, X3: { x: 60, y: 27 } } },
      { title: "Step 2: #4 One-Timer Far Corner Over Recovering Blocker", description: "#4 shoots in rhythm across X2's sliding shoulder into the open far right corner while GK is still shifting left.", ballHolder: "O4", shotTo: { x: 59.5, y: 3.8 }, gk: { x: 48.0, y: 9.3 }, options: [{ from: "O4", to: "O2", passType: "wet", note: "If X2 recovers high with a big zone block, drop a late-clock wet dump to #2 on the near post." }], offShifts: { O1: { x: 15, y: 16.5 }, O2: { x: 39, y: 14.5 }, O3: { x: 61, y: 14.5 }, O4: { x: 35, y: 31 }, O5: { x: 64, y: 34.5 }, O6: { x: 80, y: 18.5 } }, defShifts: { X2: { x: 41, y: 28 } } }
    ],
    posNotes: { O4: "Square your shoulders BEFORE the ball arrives so you can rip far-corner on one touch." }
  }),
  makeStandardPlay({
    id: "pb-65-off-1in-6out",
    traditionalName: "4-2 Man-Up: 1-In / 6-Out Clockwise Rotation",
    teamCallName: "1-In / 6-Out",
    category: "6-on-5 Offense",
    side: "offense",
    formation: "4-2",
    baseOff: FORM_42_OFF,
    baseDef: FORM_42_DEF,
    overallDescription: "Dynamic 6-on-5 rotation out of a 4-2 shell: #1 drives inside 2m with the ball pulling X1 and X5 left, while #6 rotates out to the right flat/perimeter and #4/#5 rotate clockwise. Creates an immediate cross-cage kick-out to #6 (or post dump / top reset).",
    whenToUse: "Mid-clock 6-on-5 when a static 4-2 shell stalls or when X1/X5 play tight to the left post.",
    bestAgainst: "Man-oriented 5-on-6 boxes that over-rotate to follow ball-side wing drives.",
    steps: [
      { title: "Step 1: #4 Feeds #1 Wing — Rotation Triggered", description: "#4 swings down to #1 on the left wing (GK hugs left strong post) while #6 pushes off the right wing to initiate the clockwise rotation.", ballHolder: "O1", passFrom: "O4", passTo: "O1", passType: "dry", gk: { x: 42.0, y: 8.8 }, offShifts: { O1: { x: 15, y: 16 }, O4: { x: 31, y: 35 }, O5: { x: 63, y: 37 }, O6: { x: 84, y: 18 } }, defShifts: { X1: { x: 21, y: 17.5 }, X5: { x: 44, y: 15.5 } } },
      { title: "Step 2: #1 Drives Inside 2m — #4/#5/#6 Rotate Clockwise", description: "#1 attacks inside 2m with the ball pulling X1 and X5 hard left. Simultaneously #4 rotates clockwise up the left flat, #5 rotates to top-center, and #6 rotates out to the open right flat/perimeter shooting pocket.", ballHolder: "O1", gk: { x: 43.5, y: 8.9 }, offShifts: { O1: { x: 31, y: 15 }, O2: { x: 46, y: 15 }, O3: { x: 63, y: 14.5 }, O4: { x: 23, y: 31 }, O5: { x: 50, y: 38 }, O6: { x: 73, y: 28 } }, defShifts: { X1: { x: 28, y: 17.5 }, X2: { x: 33, y: 28 }, X3: { x: 61, y: 29 }, X4: { x: 75, y: 21 }, X5: { x: 42, y: 15.5 } } },
      { title: "Step 3: Cross-Cage Kick-Out (#1 → #6 → Open Right Corner)", description: "#1 zips a flat cross-cage skip out to #6 stepping into the right perimeter pocket (ideal right-handed angle); #6 buries the open right corner before GK can recover across — or reads the post dump / reset.", ballHolder: "O6", passFrom: "O1", passTo: "O6", passType: "skip", shotTo: { x: 59.5, y: 3.8 }, gk: { x: 50.5, y: 9.2 }, options: [{ from: "O6", to: "O3", passType: "wet", note: "Post dump read: if X3/X4 fly out to block #6's perimeter catch, drop a crisp wet pass to #3 sealing on the right post." }, { from: "O6", to: "O5", passType: "dry", note: "Reset read: if the defense recovers early into a 3-2 box, swing cleanly up to #5 at top center to restart the 6-on-5." }], offShifts: { O1: { x: 31, y: 15 }, O2: { x: 46, y: 15 }, O3: { x: 63, y: 14.5 }, O4: { x: 22, y: 30 }, O5: { x: 50, y: 38 }, O6: { x: 72, y: 26 } }, defShifts: { X1: { x: 29, y: 17 }, X2: { x: 34, y: 28 }, X3: { x: 63, y: 27 }, X4: { x: 74, y: 22 }, X5: { x: 51, y: 15.5 } } }
    ],
    posNotes: {
      O1: "Attack inside 2m under control with hips up — force X1 and X5 to collapse before skipping across to #6.",
      O2: "Slide across toward midline as #1 drives in to occupy X5 and keep #3's weak post clean.",
      O3: "Hold right-post inside water ready for #6's wet dump if X4 flies out.",
      O4: "Rotate clockwise into the left flat/wing relief lane so #1 always has a safe backward outlet.",
      O5: "Rotate clockwise to top center (y:38) as the reset valve and secondary shooter.",
      O6: "Push out off 2m into the right perimeter pocket (x:72, y:26) with hips loaded — shoot immediately or hit #3/#5."
    }
  }),
  makeStandardPlay({
    id: "pb-65-off-6in-1out",
    traditionalName: "4-2 Man-Up: 6-In / 1-Out Counter-Clockwise Rotation",
    teamCallName: "6-In / 1-Out",
    category: "6-on-5 Offense",
    side: "offense",
    formation: "4-2",
    baseOff: FORM_42_OFF,
    baseDef: FORM_42_DEF,
    overallDescription: "Mirror 6-on-5 rotation: #6 drives inside 2m with the ball on the right side pulling X4 and X5, while #1 rotates out to the left perimeter and #5/#4 rotate counter-clockwise — opening a weak-side skip to #1, a #2 post dump, or a top reset.",
    whenToUse: "When the defense over-protects the left side or when you want to set up your right-handed #1 shooter in the left flat/perimeter pocket.",
    bestAgainst: "Ball-side collapsing 5-on-6 boxes.",
    steps: [
      { title: "Step 1: #5 Feeds #6 Wing — Mirror Rotation Triggered", description: "#5 swings down to #6 on the right wing (GK hugs right strong post) while #1 pushes off the left wing to begin the counter-clockwise rotation.", ballHolder: "O6", passFrom: "O5", passTo: "O6", passType: "dry", gk: { x: 58.0, y: 8.8 }, offShifts: { O6: { x: 85, y: 16 }, O5: { x: 69, y: 35 }, O4: { x: 37, y: 37 }, O1: { x: 16, y: 18 } }, defShifts: { X4: { x: 79, y: 17.5 }, X5: { x: 56, y: 15.5 } } },
      { title: "Step 2: #6 Drives Inside 2m — #5/#4/#1 Rotate Counter-Clockwise", description: "#6 attacks inside 2m with the ball pulling X4 and X5 hard right. Simultaneously #5 rotates counter-clockwise to the right flat, #4 rotates to top-center, and #1 rotates out to the open left perimeter shooting pocket.", ballHolder: "O6", gk: { x: 56.5, y: 8.9 }, offShifts: { O6: { x: 69, y: 15 }, O3: { x: 54, y: 15 }, O2: { x: 37, y: 14.5 }, O5: { x: 77, y: 31 }, O4: { x: 50, y: 38 }, O1: { x: 27, y: 28 } }, defShifts: { X4: { x: 72, y: 17.5 }, X3: { x: 67, y: 28 }, X2: { x: 39, y: 29 }, X1: { x: 25, y: 21 }, X5: { x: 58, y: 15.5 } } },
      { title: "Step 3: Weak-Side Skip (#6 → #1 → Open Left Corner)", description: "#6 zips a flat cross-cage skip to #1 stepping into the left perimeter pocket; #1 buries the open left corner before GK can recover across — or reads the #2 post dump / #4 top reset.", ballHolder: "O1", passFrom: "O6", passTo: "O1", passType: "skip", shotTo: { x: 40.5, y: 3.8 }, gk: { x: 49.5, y: 9.2 }, options: [{ from: "O1", to: "O2", passType: "wet", note: "Post dump read: if X1/X2 fly out onto #1, drop a crisp wet pass to #2 sealing X5 on the left post." }, { from: "O1", to: "O4", passType: "dry", note: "Reset read: if the defense recovers cleanly, swing up to #4 at top center to restart the 6-on-5." }], offShifts: { O6: { x: 69, y: 15 }, O3: { x: 54, y: 15 }, O2: { x: 37, y: 14.5 }, O5: { x: 78, y: 30 }, O4: { x: 50, y: 38 }, O1: { x: 28, y: 26 } }, defShifts: { X4: { x: 71, y: 17 }, X3: { x: 66, y: 28 }, X2: { x: 37, y: 27 }, X1: { x: 26, y: 22 }, X5: { x: 49, y: 15.5 } } }
    ],
    posNotes: {
      O6: "Drive inside 2m with head up to pull X4/X5 before snapping the weak-side skip across to #1.",
      O3: "Slide across toward midline as #6 drives in to occupy X5 and keep #2's weak post open.",
      O2: "Hold left-post inside water ready for #1's wet dump if X1 closes out aggressively.",
      O5: "Rotate counter-clockwise into the right flat relief lane as a safe backward outlet.",
      O4: "Rotate counter-clockwise to top center (y:38) as the reset valve.",
      O1: "Rotate out off 2m into the left perimeter pocket (x:28, y:26) with hips high — bury the left corner or dump to #2."
    }
  }),

  // ==================== 5-ON-6 MAN-DOWN DEFENSE (to reach 10 total) ====================
  makeStandardPlay({
    id: "pb-56-def-wing-press-bait",
    traditionalName: "5-on-6 Defense: 3-2 Box Wing Press & Bait",
    teamCallName: "Bait-1",
    category: "5-on-6 Defense",
    side: "defense",
    formation: "4-2",
    baseOff: FORM_42_OFF,
    baseDef: FORM_42_DEF,
    overallDescription: "X1 pressures #1 Wing aggressively while X2 sits in the diagonal lane to bait and steal the forced pass back to #4 or #2.",
    whenToUse: "Against young or rushed 6-on-5 units.",
    bestAgainst: "4-2 offenses that telegraph wing passes.",
    steps: [
      { title: "Step 1: X1 Pressures #1 — X2 Hawks Diagonal Lane", description: "Ball at #1; X1 closes out high while X2 shades into the passing lane to #4 and #2.", ballHolder: "O1", gk: { x: 42.0, y: 8.8 }, defShifts: { X1: { x: 19, y: 16 }, X2: { x: 32, y: 26 }, X5: { x: 43, y: 15 } } },
      { title: "Step 2: X2 Steals the Pressured Pass", description: "#1 tries to force a pass back to #4; X2 lunges cleanly into the lane for the steal.", ballHolder: "X2", passFrom: "O1", passTo: "X2", passType: "dry", gk: { x: 44.0, y: 9.2 }, defShifts: { X2: { x: 26, y: 26 } } }
    ],
    posNotes: { X1: "Pressure without fouling; force a high arc pass.", X2: "Read #1's shoulders and jump the lane." }
  }),
  makeStandardPlay({
    id: "pb-56-def-23-blocker-shell",
    traditionalName: "5-on-6 Defense: 2-3 Shot-Blocker Shell vs. 4-2",
    teamCallName: "2-3 Wall",
    category: "5-on-6 Defense",
    side: "defense",
    formation: "4-2",
    baseOff: FORM_42_OFF,
    baseDef: FORM_42_DEF,
    overallDescription: "Two top defenders (X2, X3) lock onto the 4–5 flats to take away outside shots while three bottom defenders (X1, X5, X4) form an impenetrable 2m wall.",
    whenToUse: "Against teams with lethal 5m flat shooters.",
    bestAgainst: "Perimeter-shooting 4-2 man-up squads.",
    steps: [
      { title: "Step 1: High 2-3 Shell Locks Onto #4 & #5", description: "X2 and X3 stay high at 4.5m to zone-block #4 and #5; X1, X5, X4 guard the entire 2m line.", ballHolder: "O4", gk: { x: 46.0, y: 9.4 }, defShifts: { X2: { x: 35, y: 31 }, X3: { x: 64, y: 31 }, X1: { x: 24, y: 16 }, X5: { x: 48, y: 15.5 }, X4: { x: 76, y: 16 } } },
      { title: "Step 2: Synchronized Zone Block on #4 Release", description: "X2 locks RIGHT arm up at 12 o'clock to take left half of cage; GK owns right half.", ballHolder: "O4", gk: { x: 47.0, y: 9.3 }, defShifts: { X2: { x: 34, y: 32 }, X5: { x: 46, y: 15 } } }
    ],
    posNotes: { X2: "Stay disciplined on the pump fake — block near half only." }
  }),
  makeStandardPlay({
    id: "pb-56-def-split-post-switch",
    traditionalName: "5-on-6 Defense: Split-Post Switch vs. X-Cross",
    teamCallName: "Post-Switch",
    category: "5-on-6 Defense",
    side: "defense",
    formation: "4-2",
    baseOff: FORM_42_OFF,
    baseDef: FORM_42_DEF,
    overallDescription: "Counters the 2-Post Cross (X-Play) by keeping X5 square at midline and handing off crossing posts cleanly with X1 and X4.",
    whenToUse: "Whenever the 6-on-5 posts cross in front of the cage.",
    bestAgainst: "4-2 X-Cross / post-exchange plays.",
    steps: [
      { title: "Step 1: Posts Cross — X5 Holds Midline", description: "As #2 and #3 cross, X5 refuses to chase and calls 'STAY HOME!' while bumping the crossing post.", ballHolder: "O4", gk: { x: 46.0, y: 9.4 }, offShifts: { O2: { x: 48, y: 16 }, O3: { x: 52, y: 14 } }, defShifts: { X5: { x: 50, y: 15.5 }, X1: { x: 27, y: 16 }, X4: { x: 73, y: 16 } } },
      { title: "Step 2: Hand Off Cleanly — Zero Open Post", description: "X5 picks up the ball-side post (#3) while X4 seals the far post (#2), forcing a perimeter reset.", ballHolder: "O4", gk: { x: 46.0, y: 9.4 }, offShifts: { O2: { x: 61, y: 15 }, O3: { x: 39, y: 15 } }, defShifts: { X5: { x: 44, y: 15.5 }, X4: { x: 70, y: 16 } } }
    ],
    posNotes: { X5: "Hold midline and communicate loudly — never get screened." }
  }),
  makeStandardPlay({
    id: "pb-56-def-14-pinch",
    traditionalName: "5-on-6 Defense: High-Hands 1–4 Pinch on Near Post",
    teamCallName: "Pinch-Box",
    category: "5-on-6 Defense",
    side: "defense",
    formation: "4-2",
    baseOff: FORM_42_OFF,
    baseDef: FORM_42_DEF,
    overallDescription: "Both wing defenders (X1, X4) pinch 1m inside with high hands to choke off all post feeds while daring wide-angle wing shots.",
    whenToUse: "Against dominant 2m post finishers.",
    bestAgainst: "Post-heavy 4-2 man-up teams.",
    steps: [
      { title: "Step 1: X1 & X4 Pinch Inside Passing Lanes", description: "X1 and X4 shade closer to #2 and #3 posts, forming a tight interior fortress.", ballHolder: "O5", gk: { x: 54.0, y: 9.4 }, defShifts: { X1: { x: 29, y: 16 }, X4: { x: 71, y: 16 }, X5: { x: 54, y: 15.5 } } },
      { title: "Step 2: Recover Out on Wing Dump", description: "When #5 dumps to #6, X4 explodes out with LEFT arm high to seal the short side while GK hugs the right post.", ballHolder: "O6", passFrom: "O5", passTo: "O6", passType: "dry", gk: { x: 57.5, y: 8.9 }, defShifts: { X4: { x: 79, y: 16 }, X5: { x: 58, y: 15.5 } } }
    ],
    posNotes: { X4: "Pinch to kill the post feed, then recover straight out to seal short side." }
  }),
  makeStandardPlay({
    id: "pb-56-def-late-pushout",
    traditionalName: "5-on-6 Defense: Late-Clock Perimeter Push-Out",
    teamCallName: "Push-5",
    category: "5-on-6 Defense",
    side: "defense",
    formation: "4-2",
    baseOff: FORM_42_OFF,
    baseDef: FORM_42_DEF,
    overallDescription: "With 5 seconds left in the exclusion, X2 and X3 push out hard on #4 and #5 while the excluded defender sprints back into the play.",
    whenToUse: "Final 5 seconds of a 20-second exclusion.",
    bestAgainst: "Late-clock perimeter shooters.",
    steps: [
      { title: "Step 1: X2 & X3 Push Out to 5.5m", description: "As the exclusion clock hits :04, top defenders push up to take away clean 5m looks.", ballHolder: "O4", gk: { x: 46.0, y: 9.4 }, defShifts: { X2: { x: 34, y: 33 }, X3: { x: 64, y: 33 } } },
      { title: "Step 2: Force Desperation Shot as 6th Defender Enters", description: "X2 elevates straight up on #4's release, deflecting the shot into the goalie's zone.", ballHolder: "O4", gk: { x: 46.5, y: 9.4 }, defShifts: { X2: { x: 34, y: 34 } } }
    ],
    posNotes: { X2: "Know the exclusion clock — push out at :05 so #4 can't step in." }
  }),
  makeStandardPlay({
    id: "pb-56-def-antiskip-33",
    traditionalName: "5-on-6 Defense: Anti-Skip Flat Drop vs. 3-3",
    teamCallName: "No-Skip",
    category: "5-on-6 Defense",
    side: "defense",
    formation: "3-3",
    baseOff: FORM_33_OFF,
    baseDef: FORM_42_DEF,
    overallDescription: "Against a 3-3 umbrella, the weak-side bottom defender refuses to over-pinch, staying home on #5 Wing so the cross-cage skip is completely dead.",
    whenToUse: "Against teams that love the 1-to-5 cross-cage skip.",
    bestAgainst: "3-3 umbrella man-up offenses.",
    steps: [
      { title: "Step 1: Ball at #1 — X4 Stays Home on #5 Wing", description: "X5 handles #6 Center alone while X4 holds outside position in the skip lane to #5 and GK hugs left post.", ballHolder: "O1", gk: { x: 42.0, y: 8.8 }, defShifts: { X1: { x: 21, y: 19 }, X5: { x: 48, y: 16 }, X4: { x: 74, y: 18 }, X2: { x: 33, y: 30 }, X3: { x: 60, y: 29 } } },
      { title: "Step 2: X4 Deflects Cross-Cage Skip", description: "#1 tries the cross-cage skip anyway; X4 elevates high and knocks it down.", ballHolder: "X4", passFrom: "O1", passTo: "X4", passType: "skip", gk: { x: 46.5, y: 9.2 }, defShifts: { X4: { x: 76, y: 17 } } }
    ],
    posNotes: { X4: "Do NOT pinch onto #6 — own the weak-side skip lane." }
  }),
  makeStandardPlay({
    id: "pb-56-def-shortside-trap",
    traditionalName: "5-on-6 Defense: Goalie-Led Short-Side Trap",
    teamCallName: "Short-Trap",
    category: "5-on-6 Defense",
    side: "defense",
    formation: "4-2",
    baseOff: FORM_42_OFF,
    baseDef: FORM_42_DEF,
    overallDescription: "Coordinated GK + wing blocker trap: X1 seals the cross-cage far post while GK hugs the short side, giving #1 Wing nowhere to score.",
    whenToUse: "Whenever the offense forces shots from tight 2m wing angles.",
    bestAgainst: "Wing-shooting 6-on-5 teams.",
    steps: [
      { title: "Step 1: #1 Attacks Tight Wing Angle", description: "GK hugs left post; X1 raises RIGHT arm straight up to erase the cross-cage far corner.", ballHolder: "O1", gk: { x: 42.0, y: 8.8 }, defShifts: { X1: { x: 21, y: 16 }, X5: { x: 45, y: 15.5 } } },
      { title: "Step 2: Easy Goalie Save & Outlet", description: "#1 has zero angle and fires right into GK's chest on the near post.", ballHolder: "O1", gk: { x: 42.0, y: 8.8 }, defShifts: { X1: { x: 20, y: 16 } } }
    ],
    posNotes: { X1: "Take away the cross-cage bar-in shot; trust GK on the near post." }
  }),
  makeStandardPlay({
    id: "pb-56-def-x5-bait",
    traditionalName: "5-on-6 Defense: X5 Midline Hold & Bait-Steal",
    teamCallName: "Hawk-5",
    category: "5-on-6 Defense",
    side: "defense",
    formation: "4-2",
    baseOff: FORM_42_OFF,
    baseDef: FORM_42_DEF,
    overallDescription: "X5 fakes a hard slide toward #3 Post on the 4→5 swing, then snaps back to steal #5's cross-post feed to #2.",
    whenToUse: "When you scout that the opponent ALWAYS runs the 4→5→2 weak-post split.",
    bestAgainst: "Predictable 4-2 weak-post split teams.",
    steps: [
      { title: "Step 1: X5 Fakes Slide Right on #4 → #5 Swing", description: "X5 takes one fake step toward #3, baiting #5 to throw the cross-post pass to #2.", ballHolder: "O5", passFrom: "O4", passTo: "O5", passType: "dry", gk: { x: 54.0, y: 9.3 }, defShifts: { X5: { x: 54, y: 16 } } },
      { title: "Step 2: X5 Snaps Back & Intercepts Pass to #2", description: "The instant #5 cocks their arm, X5 explodes back left and steals the pass cleanly.", ballHolder: "X5", passFrom: "O5", passTo: "X5", passType: "dry", gk: { x: 51.0, y: 9.2 }, defShifts: { X5: { x: 44, y: 15.5 } } }
    ],
    posNotes: { X5: "Sell one stroke right, keep hips loaded to explode back left." }
  }),
  makeStandardPlay({
    id: "pb-56-def-post-crash",
    traditionalName: "5-on-6 Defense: Recovery Crash on 2m Post Entry",
    teamCallName: "Crash-Post",
    category: "5-on-6 Defense",
    side: "defense",
    formation: "4-2",
    baseOff: FORM_42_OFF,
    baseDef: FORM_42_DEF,
    overallDescription: "If a pass slips through to #2 Post, X1 and X5 crash simultaneously with hands straight up (never grabbing) to smother the shot without drawing a 5m penalty.",
    whenToUse: "Emergency 2m post recovery in 5-on-6.",
    bestAgainst: "Interior 2m post finishers.",
    steps: [
      { title: "Step 1: Pass Reaches #2 Post", description: "#5 feeds #2 on the left post; X1 and X5 immediately close in with hands visible above water while GK lunges left.", ballHolder: "O2", passFrom: "O5", passTo: "O2", passType: "wet", gk: { x: 46.5, y: 9.1 }, defShifts: { X1: { x: 31, y: 15.5 }, X5: { x: 44, y: 15 } } },
      { title: "Step 2: Hands-Up Double Wall Forces Bad Shot", description: "X1 and X5 elevate cleanly without fouling, forcing #2 to shoot into the block.", ballHolder: "O2", gk: { x: 45.0, y: 9.0 }, defShifts: { X1: { x: 34, y: 15 }, X5: { x: 42, y: 15 } } }
    ],
    posNotes: { X1: "Crash with HANDS UP — pulling back gives up a 5m penalty!" }
  }),

  // ==================== 7-ON-6 SPECIALS (3 OFFENSE + 3 DEFENSE) ====================
  makeStandardPlay({
    id: "pb-76-off-43-overload",
    traditionalName: "7-on-6 Offense: Goalie-Up 4-3 Weak-Side Wing Overload",
    teamCallName: "7-Up Wing",
    category: "7-on-6 Special",
    side: "offense",
    formation: "7-on-6",
    baseOff: FORM_76_OFF,
    baseDef: FORM_76_DEF,
    overallDescription: "Trailing by 1 in the final minute, the goalkeeper (O7) joins the attack at the top of the 4-3 shell. Rapid swings overload the 6-man defense and free #6 on the weak wing.",
    whenToUse: "Final 45 seconds when trailing by 1 goal (empty net behind you — NO turnovers!).",
    bestAgainst: "Standard 6-man zone shells.",
    steps: [
      { title: "Step 1: Extra Attacker (O7) Orchestrates Top of 4-3", description: "O7 holds safely at 7m, drawing X3 up while #4 and #5 stretch the flats wide.", ballHolder: "O7", gk: { x: 50.0, y: 9.5 }, offShifts: { O7: { x: 50, y: 42 }, O6: { x: 84, y: 17.5 } }, defShifts: { X3: { x: 50, y: 34 } } },
      { title: "Step 2: Swing Left to #4 → Skip Across to #6 Wing → Right Corner", description: "O7 swings left to #4 to shift the whole 6-man box and GK left, then #4 zips a flat skip to #6 stepping off 2m (great lefty angle / righty step-out) to bury the open right corner before GK recovers.", ballHolder: "O6", passFrom: "O4", passTo: "O6", passType: "skip", shotTo: { x: 59.8, y: 3.8 }, gk: { x: 48.5, y: 9.2 }, options: [{ from: "O6", to: "O3", passType: "wet", note: "If X5 flies out late and GK reaches the right post, drop a wet pass to #3 sealing on the right post." }], offShifts: { O1: { x: 15, y: 17 }, O2: { x: 39, y: 14.5 }, O3: { x: 62, y: 14.5 }, O4: { x: 28, y: 36 }, O5: { x: 72, y: 35 }, O6: { x: 79.5, y: 19.5 }, O7: { x: 50, y: 43 } }, defShifts: { X1: { x: 20, y: 18 }, X2: { x: 31, y: 31 }, X5: { x: 74, y: 19 } } }
    ],
    posNotes: { O7: "Protect possession at all costs — a turnover means an empty-net goal!", O6: "Stay wide at 2m and finish immediately on the skip." }
  }),
  makeStandardPlay({
    id: "pb-76-off-double-center",
    traditionalName: "7-on-6 Offense: Double-Center High-Low",
    teamCallName: "7-Twin",
    category: "7-on-6 Special",
    side: "offense",
    formation: "7-on-6",
    baseOff: FORM_76_OFF,
    baseDef: FORM_76_DEF,
    overallDescription: "Uses the 7th attacker to keep 5 perimeter passers outside while TWO posts (#2 and #3) seal deep at 2m, creating an impossible 2-on-1 for X6.",
    whenToUse: "Last-minute 7-on-6 when you want a high-percentage 2m finish or exclusion.",
    bestAgainst: "Perimeter-chasing 7-on-6 defenses.",
    steps: [
      { title: "Step 1: O7 Feeds #5 Right Flat", description: "O7 swings to #5 (pulling GK right) while #2 and #3 pin X6 deep at 2m.", ballHolder: "O5", passFrom: "O7", passTo: "O5", passType: "dry", gk: { x: 54.5, y: 9.3 }, defShifts: { X4: { x: 69, y: 32 }, X6: { x: 56, y: 15 } } },
      { title: "Step 2: #5 Lobs Weak Post to #2 → Open Left Corner", description: "With X6 and GK pulled right onto #3, #5 threads the cross-post feed to #2 for a point-blank finish into the open left corner.", ballHolder: "O2", passFrom: "O5", passTo: "O2", passType: "lob", shotTo: { x: 40.5, y: 3.8 }, gk: { x: 51.5, y: 9.2 }, options: [{ from: "O5", to: "O6", passType: "dry", note: "If X1/X2 collapse onto #2's weak-side post, kick wide to #6 stepping out off 2m." }], offShifts: { O1: { x: 15, y: 16.5 }, O2: { x: 39, y: 13.5 }, O3: { x: 63, y: 15 }, O4: { x: 28, y: 36.5 }, O5: { x: 73, y: 35.5 }, O6: { x: 80, y: 19 } }, defShifts: { X6: { x: 54, y: 15 } } }
    ],
    posNotes: { O2: "Seal inside water on the weak post as soon as ball swings to #5." }
  }),
  makeStandardPlay({
    id: "pb-76-off-gk-walkin",
    traditionalName: "7-on-6 Offense: Extra Attacker Walk-In & Skip",
    teamCallName: "7-Hammer",
    category: "7-on-6 Special",
    side: "offense",
    formation: "7-on-6",
    baseOff: FORM_76_OFF,
    baseDef: FORM_76_DEF,
    overallDescription: "If the defense ignores the goalkeeper (O7) at the point to cover all 6 field players, O7 walks straight into 5m and forces a defender to step out, opening #3 Post.",
    whenToUse: "When the opponent guards your 6 field players 1-on-1 and dares the goalie to walk in.",
    bestAgainst: "Man-oriented 7-on-6 defenses.",
    steps: [
      { title: "Step 1: O7 Walks Straight Into the Open 5m Slot", description: "O7 dribbles cleanly down the center seam until X3 is forced to step out.", ballHolder: "O7", gk: { x: 50.0, y: 9.4 }, offShifts: { O7: { x: 50, y: 34 } }, defShifts: { X3: { x: 50, y: 29 } } },
      { title: "Step 2: Drop Pass to #3 Post → Open Right Corner", description: "The instant X3 steps up and GK shades left toward #2, O7 drops a simple pass to #3 sealing at 2m for a tap-in into the open right corner.", ballHolder: "O3", passFrom: "O7", passTo: "O3", passType: "wet", shotTo: { x: 59.5, y: 3.8 }, gk: { x: 47.5, y: 9.2 }, options: [{ from: "O7", to: "O2", passType: "wet", note: "If X6 shades right onto #3 Post, drop the opposite post pass to #2." }], offShifts: { O1: { x: 15, y: 16.5 }, O2: { x: 38, y: 14.5 }, O3: { x: 60, y: 13.5 }, O4: { x: 27, y: 36 }, O5: { x: 73, y: 36 }, O6: { x: 81, y: 18.5 } }, defShifts: { X6: { x: 46, y: 15 } } }
    ],
    posNotes: { O7: "Walk in with confidence until a defender commits, then make the easy pass." }
  }),
  makeStandardPlay({
    id: "pb-76-def-noskip-wall",
    traditionalName: "7-on-6 Defense: Compact 6-Man Shell & No-Skip Wall",
    teamCallName: "6-Fortress",
    category: "7-on-6 Special",
    side: "defense",
    formation: "7-on-6",
    baseOff: FORM_76_OFF,
    baseDef: FORM_76_DEF,
    overallDescription: "Pack 6 defenders into a tight 3-3 shell inside 5m, conceding harmless 8m passes to the goalie (O7) while taking away EVERY 2m post feed and cross-cage skip.",
    whenToUse: "Protecting a 1-goal lead in the final minute against 7-on-6.",
    bestAgainst: "7-on-6 wing overload and double-post sets.",
    steps: [
      { title: "Step 1: Compact 6-Man Shell Inside 5m", description: "All 6 defenders stay tight inside 5m with hands up, refusing to chase O7 out to 8m.", ballHolder: "O7", gk: { x: 50.0, y: 9.6 }, defShifts: { X1: { x: 24, y: 18 }, X2: { x: 36, y: 28 }, X3: { x: 50, y: 29 }, X4: { x: 64, y: 28 }, X5: { x: 76, y: 18 }, X6: { x: 50, y: 14.5 } } },
      { title: "Step 2: Zone Block Forced Perimeter Shot", description: "When #4 is forced to shoot over the wall, X2 locks RIGHT arm high while GK owns the far half.", ballHolder: "O4", passFrom: "O7", passTo: "O4", passType: "dry", gk: { x: 45.0, y: 9.4 }, defShifts: { X2: { x: 32, y: 31 } } }
    ],
    posNotes: { X3: "Stay disciplined at 5m — do NOT chase O7 out to mid-pool." }
  }),
  makeStandardPlay({
    id: "pb-76-def-trap-emptynet",
    traditionalName: "7-on-6 Defense: Trap Extra Attacker & Empty-Net Counter",
    teamCallName: "Empty-Net",
    category: "7-on-6 Special",
    side: "defense",
    formation: "7-on-6",
    baseOff: FORM_76_OFF,
    baseDef: FORM_76_DEF,
    overallDescription: "Aggressive late-clock gamble: X3 jumps O7's pass lane to force a steal and immediately launches a full-pool shot into the opponent's empty cage.",
    whenToUse: "When the opposing goalkeeper (O7) handles the ball nervously under clock pressure.",
    bestAgainst: "Slow-passing 7-on-6 setups.",
    steps: [
      { title: "Step 1: X3 Baits Pass to O7 & Jumps Lane", description: "X3 fakes sagging, then explodes into the passing lane as #4 tries to reset to O7.", ballHolder: "O4", gk: { x: 45.0, y: 9.4 }, defShifts: { X3: { x: 43, y: 37 }, X2: { x: 30, y: 34 } } },
      { title: "Step 2: Steal & Instant Full-Pool Empty-Net Lob", description: "X3 intercepts the reset pass, pops hips high, and launches a clean full-pool shot into the empty net!", ballHolder: "X3", passFrom: "O4", passTo: "X3", passType: "dry", gk: { x: 50.0, y: 9.5 }, defShifts: { X3: { x: 41, y: 41 } } }
    ],
    posNotes: { X3: "Check for empty net immediately on any steal — shoot from anywhere past mid-pool!" }
  }),
  makeStandardPlay({
    id: "pb-76-def-double-collapse",
    traditionalName: "7-on-6 Defense: Double-Post Collapse & Zone-Block Perimeter",
    teamCallName: "Collapse-6",
    category: "7-on-6 Special",
    side: "defense",
    formation: "7-on-6",
    baseOff: FORM_76_OFF,
    baseDef: FORM_76_DEF,
    overallDescription: "Protects both 2m posts with X1, X6, and X5 while X2, X3, X4 rotate as a 3-man zone-blocking triangle against the perimeter shooters.",
    whenToUse: "Against 7-on-6 double-center sets.",
    bestAgainst: "Interior 7-on-6 post offenses.",
    steps: [
      { title: "Step 1: 3-Bottom / 3-Top Synced Shell", description: "X1, X6, X5 lock down both posts; X2, X3, X4 track the ball across the 5m arc.", ballHolder: "O5", gk: { x: 55.0, y: 9.4 }, defShifts: { X1: { x: 30, y: 16 }, X6: { x: 50, y: 15 }, X5: { x: 70, y: 16 }, X4: { x: 68, y: 32 }, X3: { x: 52, y: 31 }, X2: { x: 36, y: 30 } } },
      { title: "Step 2: Double Zone-Block Wall on #5", description: "X4 locks LEFT arm high while X3 shades into the cross-post lane and GK seals far half.", ballHolder: "O5", gk: { x: 54.5, y: 9.3 }, defShifts: { X4: { x: 70, y: 33 }, X3: { x: 55, y: 27 } } }
    ],
    posNotes: { X4: "Force #5 to shoot over your locked LEFT arm — no post dumps!" }
  }),

  // ==================== 2M SIDE-OUT SPECIAL (added to Free Pass / Timeout) ====================
  makeStandardPlay({
    id: "pb-2m-sideout-flash",
    traditionalName: "2m Side-Out: Near-Post Backdoor Flash",
    teamCallName: "Side-Flash",
    category: "Free Pass / Timeout",
    side: "offense",
    formation: "3-3",
    overallDescription: "On a 2m side-out throw from the left sideline, #2 sets a quick rub for #6 flashing toward the near post while #3 pulls X3 high, opening a rapid 2-second catch-and-shoot.",
    whenToUse: "Any 2m side-out / corner restart when the defense sets up slowly.",
    bestAgainst: "Ball-watching defenders on 2m restarts.",
    steps: [
      { title: "Step 1: #1 Sets on 2m Sideline — #6 Fakes High & Flashes", description: "#1 puts the ball in play on the 2m line (drawing GK to the left strong post) as #6 fakes toward #2 then cuts hard back to the near post.", ballHolder: "O1", gk: { x: 42.0, y: 8.8 }, offShifts: { O1: { x: 11.5, y: 16 }, O6: { x: 42, y: 19 }, O2: { x: 32, y: 30 } }, defShifts: { X1: { x: 18, y: 17 }, X6: { x: 46, y: 16 } } },
      { title: "Step 2: Crisp Wet Entry to #6 → Open Right Corner", description: "#1 snaps a low wet pass onto #6's inside hand; #6 freezes GK near-post and redirects across into the open right corner.", ballHolder: "O6", passFrom: "O1", passTo: "O6", passType: "wet", shotTo: { x: 59.5, y: 3.8 }, gk: { x: 44.0, y: 9.0 }, options: [{ from: "O1", to: "O2", passType: "dry", note: "If X6 stays on #6's inside shoulder, pop the restart pass up to #2 stepping into 5m." }], offShifts: { O1: { x: 11.5, y: 16 }, O2: { x: 28, y: 37 }, O3: { x: 49, y: 44 }, O6: { x: 38, y: 15 } }, defShifts: { X6: { x: 44, y: 15 } } }
    ],
    posNotes: { O1: "Put the ball in play immediately — don't give the defense 3 seconds to organize!", O6: "Sell the step outward before exploding to the near post." }
  }),

  // ==================== 5-ON-5 FRONT COURT SETS (2 OFFENSE + 2 DEFENSE) ====================
  makeStandardPlay({
    id: "pb-55-off-wing-iso",
    traditionalName: "5-on-5 Offense: Open-Water Wing Isolation Drive",
    teamCallName: "Iso-5",
    category: "5-on-5 Sets",
    side: "offense",
    formation: "5-on-5",
    baseOff: FORM_55_OFF,
    baseDef: FORM_55_DEF,
    overallDescription: "After a double exclusion, the pool is wide open. Clear #6 slightly right so #1 has huge open water to beat X1 1-on-1 into the left post.",
    whenToUse: "Double exclusion (5-on-5) when you have a fast wing driver.",
    bestAgainst: "Slow-footed perimeter defenders in open water.",
    steps: [
      { title: "Step 1: Clear Right Side — #1 Isolates X1", description: "#2 holds left flat while #6 shifts right, creating a massive empty left lane for #1.", ballHolder: "O2", gk: { x: 46.0, y: 9.4 }, offShifts: { O6: { x: 58, y: 17 }, O1: { x: 16, y: 24 } }, defShifts: { X6: { x: 57, y: 14 }, X1: { x: 21, y: 24 } } },
      { title: "Step 2: #1 Explodes Inside Water & Finishes Far Right Corner", description: "#1 beats X1 inside and receives a crisp wet lead from #2, drawing GK left and finishing into the open right corner.", ballHolder: "O1", passFrom: "O2", passTo: "O1", passType: "wet", shotTo: { x: 59.5, y: 3.8 }, gk: { x: 44.5, y: 9.0 }, options: [{ from: "O2", to: "O6", passType: "wet", note: "If X6 slides across to double #1's drive, feed #6 wide open on the right post." }], offShifts: { O1: { x: 34, y: 15 }, O4: { x: 67, y: 38 }, O5: { x: 81, y: 22 }, O6: { x: 60, y: 17 } }, defShifts: { X1: { x: 28, y: 19 } } }
    ],
    posNotes: { O1: "Attack X1's inside hip — there is ZERO weak-side help in 5-on-5!" }
  }),
  makeStandardPlay({
    id: "pb-55-off-spread-2m",
    traditionalName: "5-on-5 Offense: 4-Out Spread & 2m Center Seal",
    teamCallName: "Spread-6",
    category: "5-on-5 Sets",
    side: "offense",
    formation: "5-on-5",
    baseOff: FORM_55_OFF,
    baseDef: FORM_55_DEF,
    overallDescription: "Spread all 4 perimeter players wide at 6m so any help drop onto #6 Center leaves a massive 5m walk-in shot.",
    whenToUse: "5-on-5 when your 2m center has a size advantage over X6.",
    bestAgainst: "Teams that try to drop in 5-on-5.",
    steps: [
      { title: "Step 1: Wide 4-Out Spacing Stretches Defense", description: "#2 and #4 hold wide flats; #6 seals X6 squarely at 2.5m.", ballHolder: "O4", gk: { x: 54.0, y: 9.4 }, offShifts: { O2: { x: 28, y: 40 }, O4: { x: 72, y: 40 } }, defShifts: { X2: { x: 36, y: 31 }, X4: { x: 66, y: 34 } } },
      { title: "Step 2: Clean Wet Entry to #6 → Open Left Corner", description: "With no help defender nearby and GK shaded right, #4 feeds #6 cleanly for an uncontested sweep into the open left corner.", ballHolder: "O6", passFrom: "O4", passTo: "O6", passType: "wet", shotTo: { x: 40.5, y: 3.8 }, gk: { x: 52.5, y: 9.2 }, options: [{ from: "O4", to: "O5", passType: "dry", note: "If X5 pinches inside onto #6, swing down to #5 stepping out on the right wing." }], offShifts: { O1: { x: 17, y: 21 }, O4: { x: 69, y: 38 }, O5: { x: 80, y: 21 }, O6: { x: 51, y: 16 } }, defShifts: { X6: { x: 48, y: 13.5 } } }
    ],
    posNotes: { O6: "Stay centered in the wide open pool and demand the wet entry." }
  }),
  makeStandardPlay({
    id: "pb-55-def-tight-switch",
    traditionalName: "5-on-5 Defense: Tight Press & No-Help Switch",
    teamCallName: "Lock-5",
    category: "5-on-5 Sets",
    side: "defense",
    formation: "5-on-5",
    baseOff: FORM_55_OFF,
    baseDef: FORM_55_DEF,
    overallDescription: "In 5-on-5 open water, play chest-to-chest press on the perimeter while X6 fronts #6, forcing the ball carrier to pick up the ball outside 6m.",
    whenToUse: "5-on-5 double exclusion against drive-heavy teams.",
    bestAgainst: "5-on-5 isolation drives.",
    steps: [
      { title: "Step 1: Full Press Denies Easy Entry", description: "All 4 perimeter defenders stay goal-side of their man with active hips.", ballHolder: "O2", gk: { x: 46.0, y: 9.4 }, defShifts: { X1: { x: 22, y: 21 }, X2: { x: 35, y: 36 }, X4: { x: 65, y: 36 }, X5: { x: 78, y: 21 } } },
      { title: "Step 2: Zone Block Forced 6m Shot", description: "X2 elevates straight up with RIGHT arm high on #2's late-clock attempt while GK owns the far half.", ballHolder: "O2", gk: { x: 47.0, y: 9.3 }, defShifts: { X2: { x: 35, y: 35 } } }
    ],
    posNotes: { X1: "Stay goal-side — never get beat inside in 5-on-5!" }
  }),
  makeStandardPlay({
    id: "pb-55-def-gap-zone",
    traditionalName: "5-on-5 Defense: Gap-and-Recover Zone",
    teamCallName: "5-Gap",
    category: "5-on-5 Sets",
    side: "defense",
    formation: "5-on-5",
    baseOff: FORM_55_OFF,
    baseDef: FORM_55_DEF,
    overallDescription: "X2 and X4 sag slightly into the 2m passing seams to protect #6 Center, ready to explode out into zone blocks on any perimeter catch.",
    whenToUse: "5-on-5 against a dominant 2m center.",
    bestAgainst: "4-out spread center-entry sets.",
    steps: [
      { title: "Step 1: X2 & X4 Sag Into Center Seams", description: "Both flat defenders drop 2m toward #6 to cut off wet entries.", ballHolder: "O2", gk: { x: 46.0, y: 9.4 }, defShifts: { X2: { x: 39, y: 28 }, X4: { x: 61, y: 28 } } },
      { title: "Step 2: X4 Recovers Out on Swing to #4", description: "As #2 swings to #4, X4 explodes out with LEFT arm high to seal the near post while GK tracks across.", ballHolder: "O4", passFrom: "O2", passTo: "O4", passType: "dry", gk: { x: 53.5, y: 9.3 }, defShifts: { X4: { x: 64, y: 33 }, X2: { x: 43, y: 25 } } }
    ],
    posNotes: { X4: "Drop to kill the center feed, then sprint out on the pass flight." }
  }),

  // ==================== 5-ON-4 FRONT COURT SETS (2 OFFENSE + 2 DEFENSE) ====================
  makeStandardPlay({
    id: "pb-54-off-diamond-skip",
    traditionalName: "5-on-4 Offense: Wide 3-2 Skip to Weak Post",
    teamCallName: "5-4 Skip",
    category: "5-on-4 Sets",
    side: "offense",
    formation: "5-on-4",
    baseOff: FORM_54_OFF,
    baseDef: FORM_54_DEF,
    overallDescription: "In 5-on-4 (double exclusion + 1), there is HUGE space in front of the cage. A quick #4 → #5 swing collapses the 2-2 box right and leaves #2 Post wide open.",
    whenToUse: "Any 5-on-4 advantage.",
    bestAgainst: "2-2 man-down boxes.",
    steps: [
      { title: "Step 1: #4 Swings Across to #5", description: "#4 zips a crisp dry pass to #5, pulling X3, X4, and GK hard right.", ballHolder: "O5", passFrom: "O4", passTo: "O5", passType: "dry", gk: { x: 54.0, y: 9.4 }, defShifts: { X3: { x: 63, y: 28 }, X4: { x: 70, y: 18 }, X1: { x: 34, y: 18 } } },
      { title: "Step 2: #5 Fires Cross-Post to #2 → Open Left Corner", description: "With no 5th defender to cover midline, #2 is completely open on the left post to bury the open left corner while GK pushes late across cage.", ballHolder: "O2", passFrom: "O5", passTo: "O2", passType: "dry", shotTo: { x: 40.5, y: 3.8 }, gk: { x: 51.0, y: 9.2 }, options: [{ from: "O5", to: "O3", passType: "wet", note: "If X1 recovers across to #2, dump immediately to #3 sealing on the strong-side right post." }], offShifts: { O1: { x: 15, y: 17 }, O2: { x: 39, y: 13.5 }, O3: { x: 63, y: 15.5 }, O4: { x: 37, y: 36.5 }, O5: { x: 64, y: 36.5 } }, defShifts: { X1: { x: 32, y: 17 } } }
    ],
    posNotes: { O5: "One crisp pump fake pins X3 and GK — then hit #2 immediately." }
  }),
  makeStandardPlay({
    id: "pb-54-off-high-low-pop",
    traditionalName: "5-on-4 Offense: Quick High-Low #4-to-#2 Pop",
    teamCallName: "5-4 Pop",
    category: "5-on-4 Sets",
    side: "offense",
    formation: "5-on-4",
    baseOff: FORM_54_OFF,
    baseDef: FORM_54_DEF,
    overallDescription: "#4 walks straight into the open 4m lane, drawing X2 up and immediately popping a quick pass down to #2 on the left post.",
    whenToUse: "Fast 5-on-4 strike before the 4 defenders organize.",
    bestAgainst: "Sagged 2-2 boxes.",
    steps: [
      { title: "Step 1: #4 Walks In to 4.5m", description: "#4 attacks down the left seam, forcing X2 to step up and pulling GK left.", ballHolder: "O4", gk: { x: 46.5, y: 9.3 }, offShifts: { O4: { x: 37, y: 31 } }, defShifts: { X2: { x: 39, y: 26 } } },
      { title: "Step 2: Quick Drop to #2 Post → Open Right Corner", description: "#4 drops cleanly to #2 sealing X1; #2 redirects across into the open right corner away from GK.", ballHolder: "O2", passFrom: "O4", passTo: "O2", passType: "wet", shotTo: { x: 59.5, y: 3.8 }, gk: { x: 45.5, y: 9.1 }, options: [{ from: "O4", to: "O5", passType: "dry", note: "If X3 drops into the post lane, swing across to #5 for an open right-flat strike." }], offShifts: { O1: { x: 15, y: 17 }, O2: { x: 39, y: 13.5 }, O3: { x: 63, y: 15.5 }, O4: { x: 36, y: 34 }, O5: { x: 65, y: 36 } }, defShifts: { X1: { x: 31, y: 17 } } }
    ],
    posNotes: { O4: "Attack aggressively — shoot if X2 doesn't step out, dump to #2 if they do." }
  }),
  makeStandardPlay({
    id: "pb-54-def-22-box",
    traditionalName: "5-on-4 Defense: Compact 2-2 Box Rotation",
    teamCallName: "Box-4",
    category: "5-on-4 Sets",
    side: "defense",
    formation: "5-on-4",
    baseOff: FORM_54_OFF,
    baseDef: FORM_54_DEF,
    overallDescription: "Stay ultra-compact in a 2-2 box protecting the 2m posts first, forcing the offense to shoot over high zone blocks from outside 5m.",
    whenToUse: "Default 5-on-4 survival defense.",
    bestAgainst: "5-on-4 post-entry offenses.",
    steps: [
      { title: "Step 1: Compact 2-2 Box Seals Both Posts", description: "X1 and X4 lock inside the posts while X2 and X3 split the top lanes.", ballHolder: "O4", gk: { x: 46.5, y: 9.4 }, defShifts: { X1: { x: 35, y: 16 }, X4: { x: 65, y: 16 }, X2: { x: 41, y: 28 }, X3: { x: 59, y: 28 } } },
      { title: "Step 2: Shift Together on Swing to #5", description: "All 4 defenders and GK slide together as one unit on the pass flight, keeping hands high.", ballHolder: "O5", passFrom: "O4", passTo: "O5", passType: "dry", gk: { x: 53.5, y: 9.4 }, defShifts: { X3: { x: 63, y: 29 }, X2: { x: 47, y: 27 }, X1: { x: 40, y: 16 }, X4: { x: 67, y: 16 } } }
    ],
    posNotes: { X1: "Protect the 2m posts first — make them beat your goalie from 6m." }
  }),
  makeStandardPlay({
    id: "pb-54-def-high-hands-bait",
    traditionalName: "5-on-4 Defense: High-Hands Lane Bait & Shot Block",
    teamCallName: "Bait-4",
    category: "5-on-4 Sets",
    side: "defense",
    formation: "5-on-4",
    baseOff: FORM_54_OFF,
    baseDef: FORM_54_DEF,
    overallDescription: "Top defenders stay active in the diagonal seams to deflect cross-post passes and force rushed late-clock perimeter shots.",
    whenToUse: "5-on-4 when trailing or needing a momentum steal.",
    bestAgainst: "Predictable 5-on-4 cross-post swings.",
    steps: [
      { title: "Step 1: X2 & X3 Stay High in Diagonal Seams", description: "Ball at #5; X2 drops directly into the diagonal seam to #2 Post.", ballHolder: "O5", gk: { x: 53.5, y: 9.4 }, defShifts: { X3: { x: 63, y: 30 }, X2: { x: 47, y: 23 }, X1: { x: 34, y: 16 }, X4: { x: 66, y: 16 } } },
      { title: "Step 2: X2 Tips the Cross-Post Pass", description: "#5 fires the diagonal pass to #2; X2's high hand deflects it cleanly.", ballHolder: "X2", passFrom: "O5", passTo: "X2", passType: "dry", gk: { x: 50.0, y: 9.5 }, defShifts: { X2: { x: 49, y: 22 } } }
    ],
    posNotes: { X2: "Own the diagonal seam whenever the ball is on the opposite flat." }
  })
];
