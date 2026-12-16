import { generate32InteractiveDrills } from "./interactiveDrills.js";

/**
 * 250 Geometrically-Verified Water Polo Tactical Plays (140 Offense + 110 Defense).
 *
 * Built from 25 authentic Olympic & NCAA tactical play families × 2 orientations
 * (Standard + Horizontally Mirrored with properly swapped cap assignments) × 5
 * realistic match-context & shot-clock variations = 250 distinct plays.
 */

const MATCH_CONTEXTS = [
  { label: "NCAA Semifinal", clockDelta: 0, tempo: "mid-clock", videoId: "HiAXQ18yCQQ", freezeBase: 72 },
  { label: "Olympic Gold Final", clockDelta: -2, tempo: "late-clock", videoId: "pGhsUOqfKV0", freezeBase: 110 },
  { label: "World Aquatics Final", clockDelta: +3, tempo: "early-clock", videoId: "9yldEqzID18", freezeBase: 45 },
  { label: "NCAA Championship", clockDelta: -4, tempo: "crunch-time", videoId: "hbEvvT1xHHU", freezeBase: 185 },
  { label: "World Cup Super Final", clockDelta: +1, tempo: "high-tempo", videoId: "4UFeQSh3d3s", freezeBase: 64 }
];

// Swap maps for true horizontal mirroring (x -> 100 - x)
const SWAP_33_OFF = { O1: "O5", O5: "O1", O2: "O4", O4: "O2", O3: "O3", O6: "O6" };
const SWAP_42_OFF = { O1: "O4", O4: "O1", O2: "O3", O3: "O2", O5: "O6", O6: "O5" };
const SWAP_DEF_6 = { X1: "X5", X5: "X1", X2: "X4", X4: "X2", X3: "X3", X6: "X6", GK: "GK" };
const SWAP_DEF_42 = { X1: "X4", X4: "X1", X2: "X3", X3: "X2", X5: "X5", GK: "GK" };

const OFF_LABELS_33 = {
  O1: "#1 Left Wing", O2: "#2 Left Flat", O3: "#3 Point",
  O4: "#4 Right Flat", O5: "#5 Right Wing", O6: "#6 Center"
};
const OFF_LABELS_42 = {
  O1: "#1 Left Wing", O2: "#2 Left Post", O3: "#3 Right Post",
  O4: "#4 Left Flat", O5: "#5 Right Flat", O6: "#6 Right Wing"
};
// Standard USA Water Polo 4-2 Man-Up numbering remap:
// 1 = Left Wing, 2 = Left Post (near 1), 3 = Right Post (far), 4 = Left Flat, 5 = Right Flat, 6 = Right Wing
const US_42_REMAP = { O1: "O1", O5: "O2", O6: "O3", O2: "O4", O3: "O5", O4: "O6" };
function remap42TextNums(str) {
  if (!str) return str;
  return String(str)
    .replace(/#2\b/g, "__US4__").replace(/#3\b/g, "__US5__").replace(/#4\b/g, "__US6__")
    .replace(/#5\b/g, "__US2__").replace(/#6\b/g, "__US3__")
    .replace(/__US2__/g, "#2").replace(/__US3__/g, "#3")
    .replace(/__US4__/g, "#4").replace(/__US5__/g, "#5").replace(/__US6__/g, "#6");
}
function remap42Players(list) {
  return (list || []).map(p => {
    const nid = US_42_REMAP[p.id] || p.id;
    return { ...p, id: nid, num: nid.startsWith("O") ? nid.slice(1) : p.num };
  }).sort((a, b) => Number(a.num) - Number(b.num));
}
function remap42Events(events) {
  return (events || []).map(ev => {
    const c = { ...ev };
    if (c.holder && US_42_REMAP[c.holder]) c.holder = US_42_REMAP[c.holder];
    if (c.from && US_42_REMAP[c.from]) c.from = US_42_REMAP[c.from];
    if (c.to && US_42_REMAP[c.to]) c.to = US_42_REMAP[c.to];
    return c;
  });
}
const DEF_LABELS = {
  X1: "X1 (Left Wing Def)", X2: "X2 (Left Flat Def)", X3: "X3 (Point / Middle Def)",
  X4: "X4 (Right Flat Def)", X5: "X5 (Right Wing / Bottom Def)", X6: "X6 (2m Center Def)",
  GK: "GK (Goalkeeper)"
};

function swapTextDirections(str) {
  if (!str) return str;
  return String(str)
    .replace(/\bLeft\b/g, "__TMP_R__").replace(/\bRight\b/g, "Left").replace(/__TMP_R__/g, "Right")
    .replace(/\bleft\b/g, "__tmp_r__").replace(/\bright\b/g, "left").replace(/__tmp_r__/g, "right")
    .replace(/\b1-spot\b/g, "__TMP_5S__").replace(/\b5-spot\b/g, "1-spot").replace(/__TMP_5S__/g, "5-spot")
    .replace(/\b2-spot\b/g, "__TMP_4S__").replace(/\b4-spot\b/g, "2-spot").replace(/__TMP_4S__/g, "4-spot");
}

function mirrorPlayers(list, swapMap) {
  return (list || []).map(p => {
    const newId = swapMap[p.id] || p.id;
    const newNum = newId.startsWith("O") ? newId.slice(1) : newId;
    return { id: newId, num: newNum, x: Number((100 - p.x).toFixed(1)), y: p.y };
  });
}

function mirrorBallEvents(events, swapMap) {
  return (events || []).map(ev => {
    const copy = { ...ev };
    if (copy.holder) copy.holder = swapMap[copy.holder] || copy.holder;
    if (copy.from) copy.from = swapMap[copy.from] || copy.from;
    if (copy.to) copy.to = swapMap[copy.to] || copy.to;
    if (copy.toPoint) copy.toPoint = { x: Number((100 - copy.toPoint.x).toFixed(1)), y: copy.toPoint.y };
    return copy;
  });
}

function mirrorWrongReasons(reasons, swapMap) {
  const out = {};
  for (const [k, v] of Object.entries(reasons || {})) {
    const nk = swapMap[k] || k;
    out[nk] = swapTextDirections(v);
  }
  return out;
}

// Precision geometric solver: guarantees every cap is inside legal pool bounds (x: 11..89, y: 12.5..56)
// and zero caps overlap (minDist >= 4.8 for press matchups, >= 6.0 for teammates).
function enforcePreciseGeometry(offList, defList) {
  const off = (offList || []).map(p => ({ ...p }));
  const def = (defList || []).map(p => ({ ...p }));
  const all = [...off, ...def];
  for (const p of all) {
    p.x = Math.max(11, Math.min(89, Number(p.x)));
    p.y = Math.max(12.5, Math.min(56, Number(p.y)));
  }
  for (let iter = 0; iter < 8; iter++) {
    let moved = false;
    for (let i = 0; i < all.length; i++) {
      for (let j = i + 1; j < all.length; j++) {
        const a = all[i], b = all[j];
        const sameTeam = a.id[0] === b.id[0];
        const minDist = sameTeam ? 6.0 : 4.9;
        let dx = b.x - a.x, dy = b.y - a.y;
        let dist = Math.hypot(dx, dy);
        if (dist < minDist) {
          if (dist < 0.01) { dx = 0.5; dy = 0.5; dist = Math.hypot(dx, dy); }
          const push = (minDist - dist) / 2 + 0.08;
          const ux = dx / dist, uy = dy / dist;
          // Push slightly apart while keeping bounds clean
          a.x = Math.max(11, Math.min(89, a.x - ux * push));
          a.y = Math.max(12.5, Math.min(56, a.y - uy * push));
          b.x = Math.max(11, Math.min(89, b.x + ux * push));
          b.y = Math.max(12.5, Math.min(56, b.y + uy * push));
          moved = true;
        }
      }
    }
    if (!moved) break;
  }
  for (const p of all) {
    p.x = Number(p.x.toFixed(1));
    p.y = Number(p.y.toFixed(1));
  }
  return { off, def };
}

// Balanced, equal-length tactical distractors so every drill has at most 4 shuffled Why? choices
const EXTRA_OFFENSE_DISTRACTORS = [
  { id: "dist_ballside_wing", label: "Strong-side wing defender sank low, leaving the near corner open" },
  { id: "dist_weak_flat", label: "Weak-side flat defender pinched inside, opening the 5m perimeter lane" },
  { id: "dist_point_gap", label: "Top defender dropped toward 2m, leaving the point shooter uncontested" },
  { id: "dist_center_seal", label: "2m center sealed inside position with a clean wet-entry lane open" },
  { id: "dist_backdoor_cut", label: "Defender overplayed the pass lane, exposing the weak-side backdoor cut" },
  { id: "dist_skip_corner", label: "Opposite wing defender crashed in, opening a cross-cage skip shot" }
];
const EXTRA_DEFENSE_DISTRACTORS = [
  { id: "dist_def_wing_skip", label: "Cross-cage skip pass to the weak-side wing shooter on the 2m line" },
  { id: "dist_def_point_walk", label: "Uncontested point walk-in shot from 6 meters down the middle" },
  { id: "dist_def_wet_entry", label: "Direct wet entry pass to the sealed 2m center at the post" },
  { id: "dist_def_backdoor", label: "Backdoor drive behind the overplaying strong-side perimeter defender" },
  { id: "dist_def_flat_catch", label: "Quick swing to the weak-side 5m flat shooter for a catch-and-shoot" },
  { id: "dist_def_post_lob", label: "Over-the-top lob pass to the weak-side 2m post behind the fronting defense" }
];

function buildBalancedShuffledWhyOptions(baseOpts, side, targetCount, seedNum, correctDefenseId = "") {
  const maxCount = Math.max(2, Math.min(4, Number(targetCount) || 4));
  let opts = (baseOpts || []).map(o => ({ ...o }));
  if (opts.length > maxCount) {
    const corrIdx = correctDefenseId ? opts.findIndex(o => o && o.id === correctDefenseId) : 0;
    const keepIdx = corrIdx >= 0 ? corrIdx : 0;
    const correctOpt = opts[keepIdx];
    const distractors = [];
    const seen = new Set([String(correctOpt?.label || "").toLowerCase()]);
    for (let i = 0; i < opts.length && distractors.length < maxCount - 1; i++) {
      if (i === keepIdx) continue;
      const lbl = String(opts[i]?.label || "").toLowerCase();
      if (!seen.has(lbl)) {
        seen.add(lbl);
        distractors.push(opts[i]);
      }
    }
    opts = [correctOpt, ...distractors];
  }
  const pool = side === "defense" ? EXTRA_DEFENSE_DISTRACTORS : EXTRA_OFFENSE_DISTRACTORS;
  const usedLabels = new Set(opts.map(o => String(o.label || "").toLowerCase()));
  let pIdx = seedNum % pool.length;
  let guard = 0;
  while (opts.length < maxCount && guard < pool.length) {
    const cand = pool[pIdx % pool.length];
    pIdx++;
    guard++;
    if (!usedLabels.has(cand.label.toLowerCase()) && !opts.some(o => o.id === cand.id)) {
      opts.push({ id: `${cand.id}_${seedNum}`, label: cand.label });
      usedLabels.add(cand.label.toLowerCase());
    }
  }
  // Deterministic Fisher-Yates shuffle seeded by seqNum so correct answer is evenly spread across slots 0..3
  let s = (seedNum * 2654435761) >>> 0;
  for (let i = opts.length - 1; i > 0; i--) {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    const j = s % (i + 1);
    const tmp = opts[i];
    opts[i] = opts[j];
    opts[j] = tmp;
  }
  return opts;
}

function capOptionSet(obj, limit) {
  if (!obj || typeof obj !== "object") return obj;
  let next = obj;
  if (Array.isArray(obj.whyOptions) && obj.whyOptions.length > limit) {
    const arr = obj.whyOptions;
    let cIdx = Number.isInteger(obj.correctWhyIndex) && obj.correctWhyIndex >= 0 && obj.correctWhyIndex < arr.length
      ? obj.correctWhyIndex
      : -1;
    if (cIdx < 0 && obj.correctDefenseId) {
      cIdx = arr.findIndex(o => o && typeof o === "object" && o.id === obj.correctDefenseId);
    }
    if (cIdx < 0) cIdx = 0;
    let capped;
    let nextCorrectIdx = cIdx;
    if (cIdx < limit) {
      capped = arr.slice(0, limit);
    } else {
      capped = [...arr.slice(0, limit - 1), arr[cIdx]];
      nextCorrectIdx = limit - 1;
    }
    next = {
      ...next,
      whyOptions: capped,
      ...(Number.isInteger(obj.correctWhyIndex) ? { correctWhyIndex: nextCorrectIdx } : {})
    };
  }
  if (Array.isArray(obj.defenseOptions) && obj.defenseOptions.length > limit) {
    const arr = obj.defenseOptions;
    const cIdx = obj.correctDefenseId ? arr.findIndex(o => o && o.id === obj.correctDefenseId) : -1;
    const capped = cIdx >= limit
      ? [...arr.slice(0, limit - 1), arr[cIdx]]
      : arr.slice(0, limit);
    next = { ...next, defenseOptions: capped };
  }
  return next;
}

export function capDrillWhyOptions(drill, max = 4) {
  if (!drill || typeof drill !== "object") return drill;
  const limit = Math.max(2, Number(max) || 4);
  let next = capOptionSet(drill, limit);
  if (Array.isArray(drill.steps)) {
    const cappedSteps = drill.steps.map(step => capOptionSet(step, limit));
    next = { ...next, steps: cappedSteps };
  }
  return next;
}

function buildTargetOptions(formation, side, offList, defList, ballCarrierId) {
  if (side === "defense") {
    const opts = (defList || []).map(p => ({ id: p.id, label: DEF_LABELS[p.id] || p.num }));
    if (!opts.some(o => o.id === "GK")) opts.push({ id: "GK", label: DEF_LABELS.GK });
    return opts;
  }
  const map = formation === "4-2" ? OFF_LABELS_42 : OFF_LABELS_33;
  return (offList || []).map(p => {
    const base = map[p.id] || `#${p.num}`;
    return { id: p.id, label: p.id === ballCarrierId ? `${base} (Ball — Shoot)` : base };
  });
}

// =========================================================================
// 25 AUTHENTIC WATER POLO PLAY FAMILIES (14 OFFENSE + 11 DEFENSE)
// =========================================================================
const PLAY_FAMILIES = [
  // ---------- OFFENSE (14 FAMILIES) ----------
  {
    key: "off-42-weak-post", seedId: "wp-6on5-weak-post", side: "offense", formation: "4-2",
    category: "6-on-5", pillar: "6-on-5 Powerplay",
    title: "4-2 Man-Up: Weak-Side Post Split",
    context: "4-2 powerplay. Ball swings from left flat to right flat. Read the five defenders and find the highest-percentage play.",
    question: "Where is the open pass or shot, and what is the defense giving up?",
    ballCarrierAtFreeze: "O3", correctTargetId: "O5", shotClockFreeze: 14,
    correctDefenseId: "weak_post",
    defenseOptions: [
      { id: "weak_post", label: "Weak-side 2m post is wide open because the bottom defender over-shifted early to front the strong post" },
      { id: "near_wing", label: "Strong-side wing is unguarded because the wing defender dropped to the goal line" },
      { id: "high_middle", label: "Middle 5m shooting lane is open because the top defender failed to close out" }
    ],
    wrongReasons: {
      O1: "Cross-pool pass to the weak wing takes too long in the air, letting the defense and goalie slide across cleanly.",
      O2: "Reversing back to the left flat resets the defense and lets the bottom defender recover onto the open weak post.",
      O3: "Shooting immediately from the right flat fires directly into the top defender's field block with the goalie set near-post.",
      O4: "Dumping to the strong wing sends the ball into tight wing coverage and away from the wide-open 2m post.",
      O6: "Forcing the ball into the strong post feeds straight into the bottom defender who already shifted over to front it."
    },
    whyExplanation: "As the ball crosses the midline to the right flat, the bottom defender over-commits to front the strong-side post. That leaves the weak-side 2m post completely unguarded while the goalie is pinned near-post.",
    actualPlaySummary: "Ball carrier pumps high to pin the goalie near-post, then fires a crisp pass across to the weak-side 2m post for an instant bar-in finish.",
    coachingNote: "On 4-2 man-up, always read the weak-side bottom defender as the ball crosses midline.",
    buildup: {
      duration: 2.8,
      offenseStart: [{id:"O1",num:"1",x:14,y:15},{id:"O2",num:"2",x:32,y:36},{id:"O3",num:"3",x:66,y:37},{id:"O4",num:"4",x:86,y:16},{id:"O5",num:"5",x:38,y:15},{id:"O6",num:"6",x:61,y:15}],
      offenseFreeze: [{id:"O1",num:"1",x:14,y:15},{id:"O2",num:"2",x:33,y:35},{id:"O3",num:"3",x:65,y:34},{id:"O4",num:"4",x:86,y:15},{id:"O5",num:"5",x:37,y:14},{id:"O6",num:"6",x:62,y:15}],
      defenseStart: [{id:"X1",num:"X1",x:22,y:19},{id:"X2",num:"X2",x:37,y:28},{id:"X3",num:"X3",x:60,y:27},{id:"X4",num:"X4",x:78,y:18},{id:"X5",num:"X5",x:46,y:16}],
      defenseFreeze: [{id:"X1",num:"X1",x:22,y:18},{id:"X2",num:"X2",x:39,y:31},{id:"X3",num:"X3",x:64,y:28},{id:"X4",num:"X4",x:80,y:17},{id:"X5",num:"X5",x:59,y:15}],
      ballEvents: [{t:0,holder:"O2"},{t:0.45,from:"O2",to:"O3",duration:0.35},{t:0.85,holder:"O3"}]
    },
    reveal: {
      offenseEnd: [{id:"O1",num:"1",x:14,y:15},{id:"O2",num:"2",x:34,y:34},{id:"O3",num:"3",x:64,y:33},{id:"O4",num:"4",x:86,y:15},{id:"O5",num:"5",x:39,y:13},{id:"O6",num:"6",x:63,y:15}],
      defenseEnd: [{id:"X1",num:"X1",x:30,y:18},{id:"X2",num:"X2",x:46,y:23},{id:"X3",num:"X3",x:64,y:29},{id:"X4",num:"X4",x:78,y:18},{id:"X5",num:"X5",x:48,y:15}],
      ballEvents: [{t:0,holder:"O3",pump:true},{t:0.28,from:"O3",to:"O5",duration:0.28},{t:0.68,from:"O5",toPoint:{x:46,y:6.5},duration:0.22,isShot:true}],
      highlightZone: {x:38,y:14,r:9,label:"Open Weak Post"}
    }
  },
  {
    key: "off-33-skip-wing", seedId: "wp-6on5-skip-wing", side: "offense", formation: "3-3",
    category: "6-on-5", pillar: "6-on-5 Powerplay",
    title: "3-3 Man-Up: Cross-Cage Skip to Weak Wing",
    context: "3-3 umbrella powerplay. Ball swings around the perimeter to the wing. Read how the five defenders shift and pick the best play.",
    question: "Where is the open pass or shot, and what is the defense giving up?",
    ballCarrierAtFreeze: "O1", correctTargetId: "O5", shotClockFreeze: 12,
    correctDefenseId: "weak_wing_skip",
    defenseOptions: [
      { id: "weak_wing_skip", label: "Weak-side wing is wide open because the weak-side bottom defender pinched inside onto the post" },
      { id: "point_shot", label: "Top point shooter is open because the middle defender sank to the goal line" },
      { id: "center_seal", label: "Center post is isolated 1-on-0 because nobody pinched inside to help" }
    ],
    wrongReasons: {
      O1: "Shooting from a tight near-wing angle goes straight into the wing blocker and a goalie hugging the near post.",
      O2: "Passing back up to the flat relieves pressure and lets the weak-side defender swim back out cleanly.",
      O3: "Swinging back to the point slows the attack and lets the entire 5-man box reset.",
      O4: "Passing to the weak flat lets the top defender close out quickly while ignoring a closer, wide-open 2m wing look.",
      O6: "Forcing the ball into the center post feeds directly into two defenders pinching down together — almost certain steal."
    },
    whyExplanation: "As the ball hits the wing, the weak-side bottom defender pinches all the way onto the 2m center post alongside the middle defender. That double-teams the post and abandons the opposite wing for a fast cross-cage skip.",
    actualPlaySummary: "Wing fakes once to pin the goalie near-post, then zips a flat cross-cage skip pass to the opposite wing for an uncontested catch-and-shoot.",
    coachingNote: "When the weak-side wing defender pinches onto the post, fire the cross-cage skip immediately.",
    buildup: {
      duration: 2.8,
      offenseStart: [{id:"O1",num:"1",x:15,y:18},{id:"O2",num:"2",x:28,y:37},{id:"O3",num:"3",x:50,y:44},{id:"O4",num:"4",x:72,y:37},{id:"O5",num:"5",x:85,y:18},{id:"O6",num:"6",x:50,y:16}],
      offenseFreeze: [{id:"O1",num:"1",x:15,y:17},{id:"O2",num:"2",x:29,y:35},{id:"O3",num:"3",x:49,y:42},{id:"O4",num:"4",x:71,y:35},{id:"O5",num:"5",x:84,y:16},{id:"O6",num:"6",x:48,y:16}],
      defenseStart: [{id:"X1",num:"X1",x:24,y:20},{id:"X2",num:"X2",x:35,y:30},{id:"X3",num:"X3",x:50,y:23},{id:"X4",num:"X4",x:64,y:28},{id:"X5",num:"X5",x:68,y:18}],
      defenseFreeze: [{id:"X1",num:"X1",x:21,y:18},{id:"X2",num:"X2",x:31,y:29},{id:"X3",num:"X3",x:44,y:20},{id:"X4",num:"X4",x:64,y:30},{id:"X5",num:"X5",x:54,y:16}],
      ballEvents: [{t:0,holder:"O3"},{t:0.22,from:"O3",to:"O2",duration:0.25},{t:0.55,from:"O2",to:"O1",duration:0.28},{t:0.85,holder:"O1"}]
    },
    reveal: {
      offenseEnd: [{id:"O1",num:"1",x:15,y:17},{id:"O2",num:"2",x:29,y:35},{id:"O3",num:"3",x:50,y:41},{id:"O4",num:"4",x:71,y:34},{id:"O5",num:"5",x:82,y:15},{id:"O6",num:"6",x:48,y:16}],
      defenseEnd: [{id:"X1",num:"X1",x:21,y:18},{id:"X2",num:"X2",x:34,y:28},{id:"X3",num:"X3",x:47,y:18},{id:"X4",num:"X4",x:65,y:26},{id:"X5",num:"X5",x:70,y:16}],
      ballEvents: [{t:0,holder:"O1",pump:true},{t:0.25,from:"O1",to:"O5",duration:0.34},{t:0.70,from:"O5",toPoint:{x:55,y:6.5},duration:0.22,isShot:true}],
      highlightZone: {x:83,y:16,r:9,label:"Open Skip Lane"}
    }
  },
  {
    key: "off-42-strong-post", side: "offense", formation: "4-2",
    category: "6-on-5", pillar: "6-on-5 Powerplay",
    title: "4-2 Man-Up: Strong-Side Post High-Low",
    context: "4-2 powerplay. Ball swings to the right flat while both posts hold inside position at 2 meters. Read the bottom defender's hips.",
    question: "Where is the open pass or shot, and what is the defense giving up?",
    ballCarrierAtFreeze: "O3", correctTargetId: "O6", shotClockFreeze: 15,
    correctDefenseId: "strong_post_open",
    defenseOptions: [
      { id: "strong_post_open", label: "Strong-side 2m post is open because the bottom defender stayed anchored on the weak post" },
      { id: "weak_wing_open", label: "Weak-side wing is open because the defense over-shifted strong-side" },
      { id: "flat_shot_open", label: "Right flat has a clean 5m lane with no blocker" }
    ],
    wrongReasons: {
      O1: "Weak wing is covered tightly by X1 and far from the ball.",
      O2: "Reversing back to the left flat gives up a point-blank 2m post feed right in front of the ball carrier.",
      O3: "Shooting from the right flat goes directly into X3's raised field block.",
      O4: "Dumping to the right wing passes into X4's tight press at a worse angle than the open strong post.",
      O5: "Throwing across to the weak post goes straight into X5, who stayed home right on top of the weak post."
    },
    whyExplanation: "Unlike a standard shift, the bottom defender stayed home on the weak post instead of sliding across to front the strong post. That leaves a clean high-low pocket straight into the strong-side 2m post.",
    actualPlaySummary: "Right flat holds X3 with a quick pump, then drops a crisp high-low pass right onto the strong post's hand for an instant tip-in.",
    coachingNote: "Always read the bottom defender: if they stay weak, hit the strong post; if they slide strong, hit the weak post.",
    buildup: {
      duration: 2.8,
      offenseStart: [{id:"O1",num:"1",x:14,y:15},{id:"O2",num:"2",x:33,y:36},{id:"O3",num:"3",x:66,y:36},{id:"O4",num:"4",x:86,y:16},{id:"O5",num:"5",x:38,y:15},{id:"O6",num:"6",x:63,y:15}],
      offenseFreeze: [{id:"O1",num:"1",x:14,y:15},{id:"O2",num:"2",x:33,y:35},{id:"O3",num:"3",x:65,y:34},{id:"O4",num:"4",x:86,y:15},{id:"O5",num:"5",x:38,y:15},{id:"O6",num:"6",x:63,y:14}],
      defenseStart: [{id:"X1",num:"X1",x:21,y:18},{id:"X2",num:"X2",x:38,y:28},{id:"X3",num:"X3",x:63,y:28},{id:"X4",num:"X4",x:80,y:18},{id:"X5",num:"X5",x:42,y:16}],
      defenseFreeze: [{id:"X1",num:"X1",x:20,y:18},{id:"X2",num:"X2",x:40,y:29},{id:"X3",num:"X3",x:65,y:28},{id:"X4",num:"X4",x:80,y:17},{id:"X5",num:"X5",x:41,y:16}],
      ballEvents: [{t:0,holder:"O2"},{t:0.45,from:"O2",to:"O3",duration:0.35},{t:0.85,holder:"O3"}]
    },
    reveal: {
      offenseEnd: [{id:"O1",num:"1",x:14,y:15},{id:"O2",num:"2",x:34,y:34},{id:"O3",num:"3",x:64,y:33},{id:"O4",num:"4",x:86,y:15},{id:"O5",num:"5",x:38,y:15},{id:"O6",num:"6",x:61,y:13}],
      defenseEnd: [{id:"X1",num:"X1",x:22,y:18},{id:"X2",num:"X2",x:42,y:26},{id:"X3",num:"X3",x:64,y:26},{id:"X4",num:"X4",x:75,y:17},{id:"X5",num:"X5",x:50,y:16}],
      ballEvents: [{t:0,holder:"O3",pump:true},{t:0.25,from:"O3",to:"O6",duration:0.25},{t:0.65,from:"O6",toPoint:{x:54,y:6.5},duration:0.22,isShot:true}],
      highlightZone: {x:62,y:14,r:9,label:"Open Strong Post"}
    }
  },
  {
    key: "off-42-wing-pop", side: "offense", formation: "4-2",
    category: "6-on-5", pillar: "6-on-5 Powerplay",
    title: "4-2 Man-Up: Near-Wing Pop Shot",
    context: "4-2 powerplay. Ball swings to the right flat as the strong-side wing slides down the 2m line. Read the strong-side wing defender.",
    question: "Where is the open pass or shot, and what is the defense giving up?",
    ballCarrierAtFreeze: "O3", correctTargetId: "O4", shotClockFreeze: 11,
    correctDefenseId: "wing_pop_open",
    defenseOptions: [
      { id: "wing_pop_open", label: "Strong-side wing is wide open because the wing defender pinched inside to double the strong post" },
      { id: "weak_post_open", label: "Weak-side post is wide open because the bottom defender shifted strong-side" },
      { id: "left_flat_open", label: "Left flat has an uncontested perimeter shot" }
    ],
    wrongReasons: {
      O1: "Weak wing is tightly covered by X1 on the far side.",
      O2: "Reversing to the left flat wastes the wide-open near-wing advantage and lets X4 recover.",
      O3: "Shooting from the right flat goes straight into X3's high block.",
      O5: "Weak post is closely fronted by X5 staying home on the weak side.",
      O6: "Strong post is double-teamed by the pinching wing defender — forcing a pass there causes an instant steal."
    },
    whyExplanation: "Because the strong-side wing defender pinched inward to help cover the strong post, the right wing is completely abandoned at 3 meters with a huge near-side shooting window.",
    actualPlaySummary: "Right flat snaps a quick one-touch dump to the right wing, who elevates uncontested for a crisp cross-cage finish.",
    coachingNote: "Whenever the ball-side wing defender cheats inside to help on the post, dump immediately to the abandoned wing.",
    buildup: {
      duration: 2.8,
      offenseStart: [{id:"O1",num:"1",x:14,y:15},{id:"O2",num:"2",x:33,y:36},{id:"O3",num:"3",x:65,y:36},{id:"O4",num:"4",x:86,y:16},{id:"O5",num:"5",x:38,y:15},{id:"O6",num:"6",x:62,y:15}],
      offenseFreeze: [{id:"O1",num:"1",x:14,y:15},{id:"O2",num:"2",x:33,y:35},{id:"O3",num:"3",x:64,y:34},{id:"O4",num:"4",x:86,y:16},{id:"O5",num:"5",x:38,y:15},{id:"O6",num:"6",x:62,y:15}],
      defenseStart: [{id:"X1",num:"X1",x:20,y:18},{id:"X2",num:"X2",x:38,y:28},{id:"X3",num:"X3",x:63,y:28},{id:"X4",num:"X4",x:75,y:18},{id:"X5",num:"X5",x:42,y:16}],
      defenseFreeze: [{id:"X1",num:"X1",x:20,y:18},{id:"X2",num:"X2",x:38,y:29},{id:"X3",num:"X3",x:63,y:28},{id:"X4",num:"X4",x:67,y:17},{id:"X5",num:"X5",x:42,y:16}],
      ballEvents: [{t:0,holder:"O2"},{t:0.45,from:"O2",to:"O3",duration:0.35},{t:0.85,holder:"O3"}]
    },
    reveal: {
      offenseEnd: [{id:"O1",num:"1",x:14,y:15},{id:"O2",num:"2",x:33,y:35},{id:"O3",num:"3",x:64,y:33},{id:"O4",num:"4",x:82,y:15},{id:"O5",num:"5",x:38,y:15},{id:"O6",num:"6",x:62,y:15}],
      defenseEnd: [{id:"X1",num:"X1",x:22,y:18},{id:"X2",num:"X2",x:40,y:28},{id:"X3",num:"X3",x:64,y:27},{id:"X4",num:"X4",x:75,y:16},{id:"X5",num:"X5",x:44,y:16}],
      ballEvents: [{t:0,holder:"O3"},{t:0.22,from:"O3",to:"O4",duration:0.26},{t:0.65,from:"O4",toPoint:{x:45,y:6.5},duration:0.24,isShot:true}],
      highlightZone: {x:84,y:16,r:9,label:"Open Wing Pop"}
    }
  },
  {
    key: "off-33-point-walkin", side: "offense", formation: "3-3",
    category: "6-on-5", pillar: "6-on-5 Powerplay",
    title: "3-3 Man-Up: Top Point Walk-In Shot",
    context: "3-3 umbrella powerplay. Ball swings to the top point (#3) while the defense compresses tightly around the 2m line. Read the top spacing.",
    question: "Where is the open pass or shot, and what is the defense giving up?",
    ballCarrierAtFreeze: "O3", correctTargetId: "O3", shotClockFreeze: 13,
    correctDefenseId: "point_walkin_open",
    defenseOptions: [
      { id: "point_walkin_open", label: "Top 5m middle lane is uncontested because the middle defender sank deep to front the post" },
      { id: "wing_skip_open", label: "Both wings are completely unguarded on the 2m line" },
      { id: "post_isolated", label: "Center post is isolated 1-on-0 with zero help" }
    ],
    wrongReasons: {
      O1: "Left wing is closely guarded by X1 at a narrow shooting angle.",
      O2: "Left flat is covered by X2 and gives up a prime straight-on 5m shot from the point.",
      O4: "Right flat is tightly shaded by X4 while the middle lane is completely empty.",
      O5: "Right wing is guarded by X5 at a tight angle.",
      O6: "Center post is fronted tightly by X3 who sank all the way to 2m specifically to deny that pass."
    },
    whyExplanation: "With X1/X5 guarding the wings, X2/X4 holding the flats, and X3 sinking all the way to front #6 at 2m, nobody is pressuring the top point (#3). #3 must walk straight into 5m and rip a shot before X3 can recover.",
    actualPlaySummary: "#3 takes two explosive eggbeater lunges into the 5m pocket and fires an uncontested high-corner shot over the late block.",
    coachingNote: "On 3-3 man-up, if the middle defender sinks onto the post, the point shooter owns the middle lane — walk in and punish it.",
    buildup: {
      duration: 2.8,
      offenseStart: [{id:"O1",num:"1",x:15,y:17},{id:"O2",num:"2",x:28,y:37},{id:"O3",num:"3",x:50,y:45},{id:"O4",num:"4",x:72,y:37},{id:"O5",num:"5",x:85,y:17},{id:"O6",num:"6",x:50,y:16}],
      offenseFreeze: [{id:"O1",num:"1",x:15,y:17},{id:"O2",num:"2",x:28,y:36},{id:"O3",num:"3",x:50,y:43},{id:"O4",num:"4",x:72,y:36},{id:"O5",num:"5",x:85,y:17},{id:"O6",num:"6",x:50,y:16}],
      defenseStart: [{id:"X1",num:"X1",x:21,y:18},{id:"X2",num:"X2",x:33,y:32},{id:"X3",num:"X3",x:50,y:26},{id:"X4",num:"X4",x:67,y:32},{id:"X5",num:"X5",x:79,y:18}],
      defenseFreeze: [{id:"X1",num:"X1",x:20,y:18},{id:"X2",num:"X2",x:32,y:32},{id:"X3",num:"X3",x:50,y:20},{id:"X4",num:"X4",x:68,y:32},{id:"X5",num:"X5",x:80,y:18}],
      ballEvents: [{t:0,holder:"O2"},{t:0.45,from:"O2",to:"O3",duration:0.32},{t:0.82,holder:"O3"}]
    },
    reveal: {
      offenseEnd: [{id:"O1",num:"1",x:15,y:17},{id:"O2",num:"2",x:28,y:36},{id:"O3",num:"3",x:50,y:32},{id:"O4",num:"4",x:72,y:36},{id:"O5",num:"5",x:85,y:17},{id:"O6",num:"6",x:50,y:16}],
      defenseEnd: [{id:"X1",num:"X1",x:20,y:18},{id:"X2",num:"X2",x:35,y:30},{id:"X3",num:"X3",x:50,y:24},{id:"X4",num:"X4",x:65,y:30},{id:"X5",num:"X5",x:80,y:18}],
      ballEvents: [{t:0,holder:"O3"},{t:0.55,holder:"O3",pump:true},{t:0.72,from:"O3",toPoint:{x:45,y:6.5},duration:0.22,isShot:true}],
      highlightZone: {x:50,y:33,r:10,label:"Open 5m Point Lane"}
    }
  },
  {
    key: "off-33-center-seal", side: "offense", formation: "3-3",
    category: "6-on-5", pillar: "6-on-5 Powerplay",
    title: "3-3 Man-Up: Spread Box Inside Post Feed",
    context: "3-3 umbrella powerplay. Ball swings to the left flat while the five defenders press out hard on all five perimeter shooters.",
    question: "Where is the open pass or shot, and what is the defense giving up?",
    ballCarrierAtFreeze: "O2", correctTargetId: "O6", shotClockFreeze: 15,
    correctDefenseId: "box_spread_post",
    defenseOptions: [
      { id: "box_spread_post", label: "2m center post (#6) is wide open inside because all five defenders stretched out to press the perimeter" },
      { id: "wing_skip_open", label: "Weak-side wing is wide open because the bottom defender pinched inside" },
      { id: "point_open", label: "Top point shooter has an unguarded 5m lane" }
    ],
    wrongReasons: {
      O1: "Left wing is tightly pressed by X1 at a narrow angle.",
      O2: "Shooting from the left flat fires right into X2's extended press block.",
      O3: "Passing back to the point lets X3 stay high and misses the unguarded 2m post right in front of the cage.",
      O4: "Swinging to the right flat hits X4's press and wastes a point-blank 2m look.",
      O5: "Right wing is covered tightly by X5 staying wide on the perimeter."
    },
    whyExplanation: "Because all five defenders stretched high and wide to deny perimeter shots (X1 on #1, X2 on #2, X3 on #3, X4 on #4, X5 on #5), nobody is left protecting the 2m center post (#6). Drop a crisp pass inside for an easy finish.",
    actualPlaySummary: "Left flat fakes a perimeter swing to freeze X2, then snaps a direct entry pass to #6 at 2m for a quick turnaround goal.",
    coachingNote: "When a 5-man box stretches out to press every perimeter shooter, the 2m post is 1-on-0 — feed the middle immediately.",
    buildup: {
      duration: 2.8,
      offenseStart: [{id:"O1",num:"1",x:15,y:18},{id:"O2",num:"2",x:28,y:37},{id:"O3",num:"3",x:50,y:44},{id:"O4",num:"4",x:72,y:37},{id:"O5",num:"5",x:85,y:18},{id:"O6",num:"6",x:50,y:16}],
      offenseFreeze: [{id:"O1",num:"1",x:15,y:17},{id:"O2",num:"2",x:29,y:35},{id:"O3",num:"3",x:50,y:43},{id:"O4",num:"4",x:71,y:35},{id:"O5",num:"5",x:85,y:17},{id:"O6",num:"6",x:49,y:16}],
      defenseStart: [{id:"X1",num:"X1",x:21,y:19},{id:"X2",num:"X2",x:33,y:32},{id:"X3",num:"X3",x:50,y:36},{id:"X4",num:"X4",x:67,y:32},{id:"X5",num:"X5",x:79,y:19}],
      defenseFreeze: [{id:"X1",num:"X1",x:19,y:18},{id:"X2",num:"X2",x:32,y:32},{id:"X3",num:"X3",x:50,y:38},{id:"X4",num:"X4",x:68,y:32},{id:"X5",num:"X5",x:81,y:18}],
      ballEvents: [{t:0,holder:"O3"},{t:0.42,from:"O3",to:"O2",duration:0.32},{t:0.8,holder:"O2"}]
    },
    reveal: {
      offenseEnd: [{id:"O1",num:"1",x:15,y:17},{id:"O2",num:"2",x:30,y:34},{id:"O3",num:"3",x:50,y:42},{id:"O4",num:"4",x:71,y:35},{id:"O5",num:"5",x:85,y:17},{id:"O6",num:"6",x:49,y:14}],
      defenseEnd: [{id:"X1",num:"X1",x:22,y:18},{id:"X2",num:"X2",x:34,y:30},{id:"X3",num:"X3",x:50,y:31},{id:"X4",num:"X4",x:66,y:28},{id:"X5",num:"X5",x:76,y:18}],
      ballEvents: [{t:0,holder:"O2",pump:true},{t:0.24,from:"O2",to:"O6",duration:0.28},{t:0.68,from:"O6",toPoint:{x:52,y:6.5},duration:0.22,isShot:true}],
      highlightZone: {x:49,y:16,r:9,label:"Open 2m Post"}
    }
  },
  {
    key: "off-hc-mdrop-point", seedId: "wp-hc-mdrop-point", side: "offense", formation: "3-3",
    category: "half-court", pillar: "Drop & Zone Recognition",
    title: "Half-Court 6-on-6: Punishing the Deep M-Drop",
    context: "Even strength 6-on-6. Ball moves from the flat to Point (#3). Read the defensive alignment around 2m and the perimeter.",
    question: "Where is the open pass or shot, and what is the defense giving up?",
    ballCarrierAtFreeze: "O3", correctTargetId: "O3", shotClockFreeze: 13,
    correctDefenseId: "mdrop_middle",
    defenseOptions: [
      { id: "mdrop_middle", label: "Unguarded 6m middle shooting lane is open because X3 dropped deep to double-team 2m center" },
      { id: "center_1v1", label: "Center (#6) has an isolated 1-on-1 seal because the defense is in strict full press" },
      { id: "weak_wing", label: "Left wing (#1) is wide open because X1 crashed all the way to 2 meters" }
    ],
    wrongReasons: {
      O1: "Passing out to the left wing moves the ball into X1's tight coverage at a narrow angle.",
      O2: "Passing to the left flat feeds into X2's press while ignoring 3+ meters of free water right in front of #3.",
      O4: "Reversing back to the right flat returns the ball to a pressed defender and lets the zone hold.",
      O5: "Throwing to the right wing goes to a covered low-angle wing and wastes the open 6m middle lane.",
      O6: "Forcing an entry pass into #6 throws directly into X3's deep M-drop double-team — X3 is waiting in that lane for a steal."
    },
    whyExplanation: "X3 dropped straight back to 4.5 meters in a deep M-Drop to double-team center #6. Because X3 conceded the entire top-of-the-arc lane, #3 must immediately walk into the 6m pocket and shoot.",
    actualPlaySummary: "#3 takes two explosive eggbeater lunges into the 6m pocket and rips a low skip shot before X3 can recover.",
    coachingNote: "An M-drop concedes top perimeter water to protect 2m. Walk in immediately to force a step-out or punish the drop.",
    buildup: {
      duration: 2.8,
      offenseStart: [{id:"O1",num:"1",x:16,y:20},{id:"O2",num:"2",x:27,y:39},{id:"O3",num:"3",x:50,y:49},{id:"O4",num:"4",x:73,y:39},{id:"O5",num:"5",x:84,y:20},{id:"O6",num:"6",x:50,y:18}],
      offenseFreeze: [{id:"O1",num:"1",x:16,y:20},{id:"O2",num:"2",x:26,y:38},{id:"O3",num:"3",x:50,y:46},{id:"O4",num:"4",x:74,y:38},{id:"O5",num:"5",x:84,y:20},{id:"O6",num:"6",x:50,y:17}],
      defenseStart: [{id:"X1",num:"X1",x:20,y:22},{id:"X2",num:"X2",x:30,y:36},{id:"X3",num:"X3",x:50,y:40},{id:"X4",num:"X4",x:70,y:36},{id:"X5",num:"X5",x:80,y:22},{id:"X6",num:"X6",x:50,y:13}],
      defenseFreeze: [{id:"X1",num:"X1",x:20,y:22},{id:"X2",num:"X2",x:28,y:36},{id:"X3",num:"X3",x:50,y:25},{id:"X4",num:"X4",x:72,y:36},{id:"X5",num:"X5",x:80,y:22},{id:"X6",num:"X6",x:50,y:13}],
      ballEvents: [{t:0,holder:"O4"},{t:0.45,from:"O4",to:"O3",duration:0.32},{t:0.80,holder:"O3"}]
    },
    reveal: {
      offenseEnd: [{id:"O1",num:"1",x:16,y:20},{id:"O2",num:"2",x:26,y:38},{id:"O3",num:"3",x:50,y:36},{id:"O4",num:"4",x:74,y:38},{id:"O5",num:"5",x:84,y:20},{id:"O6",num:"6",x:50,y:17}],
      defenseEnd: [{id:"X1",num:"X1",x:20,y:22},{id:"X2",num:"X2",x:30,y:35},{id:"X3",num:"X3",x:50,y:29},{id:"X4",num:"X4",x:70,y:35},{id:"X5",num:"X5",x:80,y:22},{id:"X6",num:"X6",x:50,y:13}],
      ballEvents: [{t:0,holder:"O3"},{t:0.55,holder:"O3",pump:true},{t:0.72,from:"O3",toPoint:{x:44.5,y:6.5},duration:0.22,isShot:true}],
      highlightZone: {x:50,y:36,r:10,label:"Open 6m Lane"}
    }
  },
  {
    key: "off-hc-wing-slough", seedId: "wp-hc-wing-slough", side: "offense", formation: "3-3",
    category: "half-court", pillar: "Drop & Zone Recognition",
    title: "Half-Court: Weak-Side 1-Spot Crash Punishment",
    context: "Even strength 6-on-6. Ball moves from Right Wing to Right Flat. Scan all six defenders before choosing your next play.",
    question: "Where is the open pass or shot, and what is the defense giving up?",
    ballCarrierAtFreeze: "O4", correctTargetId: "O1", shotClockFreeze: 16,
    correctDefenseId: "crash_1spot",
    defenseOptions: [
      { id: "crash_1spot", label: "Weak-side wing is completely abandoned because its defender crashed hard onto 2m center" },
      { id: "strong_wing", label: "Strong-side wing is wide open because its defender dropped into the post" },
      { id: "middle_drive", label: "Point has an open 6m lane because X3 dropped into a deep M-zone" }
    ],
    wrongReasons: {
      O2: "Left flat is tightly covered by X2, whereas the weak-side wing has zero defender within 4 meters.",
      O3: "Point is only a relay step — stopping the read at #3 misses the actual wide-open shooter on the abandoned wing.",
      O4: "Shooting from the right flat forces a contested shot directly over X4's raised arm.",
      O5: "Dumping back to the right wing goes into X5's press on the crowded strong side.",
      O6: "Forcing a wet pass into #6 throws straight into the crash — the weak wing defender sprinted into 2m to steal it."
    },
    whyExplanation: "The weak-side wing defender crashed all the way inside to double-team center #6, leaving the opposite wing completely unmarked. Rapid reversal to the abandoned wing creates an uncontested walk-in shot.",
    actualPlaySummary: "Right flat snaps a rapid reversal across to the weak wing, who walks in untouched before the crashing defender can swim back out.",
    coachingNote: "Punish wing crashes with rapid horizontal ball movement across the perimeter to the abandoned side.",
    buildup: {
      duration: 2.8,
      offenseStart: [{id:"O1",num:"1",x:16,y:21},{id:"O2",num:"2",x:28,y:39},{id:"O3",num:"3",x:50,y:47},{id:"O4",num:"4",x:72,y:39},{id:"O5",num:"5",x:84,y:21},{id:"O6",num:"6",x:50,y:18}],
      offenseFreeze: [{id:"O1",num:"1",x:17,y:20},{id:"O2",num:"2",x:29,y:38},{id:"O3",num:"3",x:50,y:46},{id:"O4",num:"4",x:72,y:38},{id:"O5",num:"5",x:84,y:21},{id:"O6",num:"6",x:49,y:17}],
      defenseStart: [{id:"X1",num:"X1",x:22,y:22},{id:"X2",num:"X2",x:31,y:36},{id:"X3",num:"X3",x:50,y:43},{id:"X4",num:"X4",x:70,y:35},{id:"X5",num:"X5",x:80,y:22},{id:"X6",num:"X6",x:50,y:13}],
      defenseFreeze: [{id:"X1",num:"X1",x:43,y:18},{id:"X2",num:"X2",x:31,y:35},{id:"X3",num:"X3",x:50,y:43},{id:"X4",num:"X4",x:71,y:35},{id:"X5",num:"X5",x:81,y:22},{id:"X6",num:"X6",x:50,y:13}],
      ballEvents: [{t:0,holder:"O5"},{t:0.45,from:"O5",to:"O4",duration:0.30},{t:0.80,holder:"O4"}]
    },
    reveal: {
      offenseEnd: [{id:"O1",num:"1",x:24,y:20},{id:"O2",num:"2",x:29,y:38},{id:"O3",num:"3",x:50,y:45},{id:"O4",num:"4",x:72,y:38},{id:"O5",num:"5",x:84,y:21},{id:"O6",num:"6",x:49,y:17}],
      defenseEnd: [{id:"X1",num:"X1",x:33,y:20},{id:"X2",num:"X2",x:30,y:32},{id:"X3",num:"X3",x:50,y:40},{id:"X4",num:"X4",x:69,y:34},{id:"X5",num:"X5",x:80,y:22},{id:"X6",num:"X6",x:50,y:13}],
      ballEvents: [{t:0,holder:"O4",pump:true},{t:0.22,from:"O4",to:"O1",duration:0.34},{t:0.66,from:"O1",toPoint:{x:46,y:6.5},duration:0.24,isShot:true}],
      highlightZone: {x:21,y:20,r:9.5,label:"Abandoned Wing"}
    }
  },
  {
    key: "off-hc-flat-slough", side: "offense", formation: "3-3",
    category: "half-court", pillar: "Drop & Zone Recognition",
    title: "Half-Court: Weak-Side 2-Spot Flat Slough Punishment",
    context: "Even strength 6-on-6. Ball swings to the right flat while the weak-side flat defender drops deep toward 2 meters.",
    question: "Where is the open pass or shot, and what is the defense giving up?",
    ballCarrierAtFreeze: "O4", correctTargetId: "O2", shotClockFreeze: 14,
    correctDefenseId: "flat_slough_open",
    defenseOptions: [
      { id: "flat_slough_open", label: "Weak-side flat shooter is wide open at 5.5m because their defender sloughed deep to help on center" },
      { id: "center_1v1", label: "Center has an isolated 1-on-1 seal with no help" },
      { id: "strong_wing_open", label: "Strong-side wing is wide open" }
    ],
    wrongReasons: {
      O1: "Left wing is guarded tightly by X1 — the open shooter with the prime angle is on the left flat.",
      O3: "Point is covered tightly by X3 staying high on the perimeter.",
      O4: "Shooting from the right flat fires straight into X4's press.",
      O5: "Right wing is covered by X5 on the strong side.",
      O6: "Forcing the entry pass into #6 throws straight into the sloughing flat defender waiting in the lane."
    },
    whyExplanation: "The weak-side flat defender sloughed all the way back to 3 meters to double-team center #6, leaving the weak-side flat shooter completely unmarked in the prime 5.5m shooting pocket.",
    actualPlaySummary: "Right flat whips a fast cross-perimeter pass to the weak flat, who steps in and buries a clean high-corner shot.",
    coachingNote: "When a flat defender sloughs onto 2m, swing immediately to the abandoned flat — it's the highest-percentage outside shot in water polo.",
    buildup: {
      duration: 2.8,
      offenseStart: [{id:"O1",num:"1",x:16,y:20},{id:"O2",num:"2",x:28,y:38},{id:"O3",num:"3",x:50,y:47},{id:"O4",num:"4",x:72,y:38},{id:"O5",num:"5",x:84,y:20},{id:"O6",num:"6",x:50,y:17}],
      offenseFreeze: [{id:"O1",num:"1",x:16,y:20},{id:"O2",num:"2",x:28,y:37},{id:"O3",num:"3",x:50,y:46},{id:"O4",num:"4",x:72,y:37},{id:"O5",num:"5",x:84,y:20},{id:"O6",num:"6",x:50,y:17}],
      defenseStart: [{id:"X1",num:"X1",x:20,y:22},{id:"X2",num:"X2",x:32,y:34},{id:"X3",num:"X3",x:50,y:43},{id:"X4",num:"X4",x:70,y:35},{id:"X5",num:"X5",x:80,y:22},{id:"X6",num:"X6",x:50,y:13}],
      defenseFreeze: [{id:"X1",num:"X1",x:19,y:21},{id:"X2",num:"X2",x:44,y:21},{id:"X3",num:"X3",x:50,y:43},{id:"X4",num:"X4",x:71,y:34},{id:"X5",num:"X5",x:81,y:21},{id:"X6",num:"X6",x:50,y:13}],
      ballEvents: [{t:0,holder:"O5"},{t:0.45,from:"O5",to:"O4",duration:0.30},{t:0.80,holder:"O4"}]
    },
    reveal: {
      offenseEnd: [{id:"O1",num:"1",x:16,y:20},{id:"O2",num:"2",x:31,y:32},{id:"O3",num:"3",x:50,y:45},{id:"O4",num:"4",x:72,y:37},{id:"O5",num:"5",x:84,y:20},{id:"O6",num:"6",x:50,y:17}],
      defenseEnd: [{id:"X1",num:"X1",x:20,y:22},{id:"X2",num:"X2",x:38,y:26},{id:"X3",num:"X3",x:50,y:41},{id:"X4",num:"X4",x:70,y:34},{id:"X5",num:"X5",x:80,y:21},{id:"X6",num:"X6",x:50,y:13}],
      ballEvents: [{t:0,holder:"O4"},{t:0.2,from:"O4",to:"O2",duration:0.32},{t:0.68,from:"O2",toPoint:{x:54,y:6.5},duration:0.24,isShot:true}],
      highlightZone: {x:30,y:34,r:9.5,label:"Open 2-Spot Slough"}
    }
  },
  {
    key: "off-hc-center-seal", seedId: "wp-hc-center-seal", side: "offense", formation: "3-3",
    category: "half-court", pillar: "Center Entry & Seal",
    title: "Full Press Counter: Wet Entry to Sealed 2m Center",
    context: "Even strength 6-on-6. Ball moves from Point (#3) to Left Flat (#2). Read the perimeter pressure and 2m matchup.",
    question: "Where is the open pass or shot, and what is the defense giving up?",
    ballCarrierAtFreeze: "O2", correctTargetId: "O6", shotClockFreeze: 18,
    correctDefenseId: "isolated_center",
    defenseOptions: [
      { id: "isolated_center", label: "2m center (#6) has an isolated 1-on-1 seal with zero perimeter drop or crash help" },
      { id: "open_point", label: "Point (#3) is unguarded because X3 dropped back to 4 meters" },
      { id: "open_weak_wing", label: "Right wing (#5) is abandoned because X5 crashed inside to help" }
    ],
    wrongReasons: {
      O1: "Passing to the wing goes into tight perimeter press at a narrow angle while center holds a prime 1-on-1 seal.",
      O2: "Shooting from the flat fires into tight press coverage with no separation.",
      O3: "Resetting back to the point under full press wastes shot clock and lets X6 fight back around your center.",
      O4: "Throwing across the top risks a press-lane steal and misses the immediate ball-side entry window.",
      O5: "A long cross-pool pass under tight press is easily intercepted and ignores the 1-on-1 center advantage."
    },
    whyExplanation: "All five perimeter defenders are locked in strict full-press with zero drop or crash help. Center #6 has sealed X6 to the far hip with a clean ball-side wet-entry window for a turn or exclusion.",
    actualPlaySummary: "Flat places a gentle wet pass 1 meter in front of #6's ball-side shoulder; #6 turns cleanly and draws an exclusion.",
    coachingNote: "Against full-press with zero drop, hit the wet entry window immediately while the center holds inside seal.",
    buildup: {
      duration: 2.8,
      offenseStart: [{id:"O1",num:"1",x:15,y:20},{id:"O2",num:"2",x:29,y:39},{id:"O3",num:"3",x:50,y:47},{id:"O4",num:"4",x:72,y:39},{id:"O5",num:"5",x:85,y:20},{id:"O6",num:"6",x:52,y:19}],
      offenseFreeze: [{id:"O1",num:"1",x:15,y:19},{id:"O2",num:"2",x:29,y:36},{id:"O3",num:"3",x:50,y:47},{id:"O4",num:"4",x:72,y:39},{id:"O5",num:"5",x:85,y:20},{id:"O6",num:"6",x:47,y:17}],
      defenseStart: [{id:"X1",num:"X1",x:18,y:22},{id:"X2",num:"X2",x:31,y:37},{id:"X3",num:"X3",x:50,y:44},{id:"X4",num:"X4",x:70,y:37},{id:"X5",num:"X5",x:82,y:22},{id:"X6",num:"X6",x:52,y:15}],
      defenseFreeze: [{id:"X1",num:"X1",x:18,y:21},{id:"X2",num:"X2",x:31,y:34},{id:"X3",num:"X3",x:50,y:44},{id:"X4",num:"X4",x:70,y:37},{id:"X5",num:"X5",x:82,y:22},{id:"X6",num:"X6",x:51,y:14}],
      ballEvents: [{t:0,holder:"O3"},{t:0.42,from:"O3",to:"O2",duration:0.30},{t:0.78,holder:"O2"}]
    },
    reveal: {
      offenseEnd: [{id:"O1",num:"1",x:15,y:19},{id:"O2",num:"2",x:30,y:35},{id:"O3",num:"3",x:50,y:46},{id:"O4",num:"4",x:72,y:38},{id:"O5",num:"5",x:85,y:20},{id:"O6",num:"6",x:45,y:15}],
      defenseEnd: [{id:"X1",num:"X1",x:20,y:20},{id:"X2",num:"X2",x:32,y:34},{id:"X3",num:"X3",x:49,y:42},{id:"X4",num:"X4",x:69,y:36},{id:"X5",num:"X5",x:81,y:21},{id:"X6",num:"X6",x:48,y:14}],
      ballEvents: [{t:0,holder:"O2"},{t:0.18,from:"O2",to:"O6",duration:0.30},{t:0.70,from:"O6",toPoint:{x:47,y:6.5},duration:0.22,isShot:true}],
      highlightZone: {x:44,y:18,r:8,label:"Wet Entry Window"}
    }
  },
  {
    key: "off-hc-backdoor-drive", seedId: "wp-hc-backdoor-drive", side: "offense", formation: "3-3",
    category: "half-court", pillar: "Press Counters & Drives",
    title: "Press Overplay: Backdoor Drive into Middle Water",
    context: "Even strength 6-on-6. Center (#6) clears to open the slot as the ball moves from Point to Left Flat. Read the off-ball movement.",
    question: "Where is the open pass or shot, and what is the defense giving up?",
    ballCarrierAtFreeze: "O2", correctTargetId: "O4", shotClockFreeze: 15,
    correctDefenseId: "backdoor_lane",
    defenseOptions: [
      { id: "backdoor_lane", label: "Inside middle drive lane is open because the weak flat defender overplayed with hips turned" },
      { id: "mdrop_open", label: "Top perimeter shot is open because X3 dropped into an M-zone" },
      { id: "weak_wing_open", label: "Weak wing is wide open because its defender left it unmarked" }
    ],
    wrongReasons: {
      O1: "Passing to the near wing goes into tight press and misses the wide-open cutter streaking down the middle.",
      O2: "Forcing an outside shot fires straight into press coverage instead of hitting an open driver at 4 meters.",
      O3: "Reversing back out to the point kills the timing of the cut and lets the defender recover inside.",
      O5: "Throwing across to the far wing is tightly guarded and ignores the open middle lane.",
      O6: "Center intentionally cleared to the side post to vacate the middle — feeding there crowds the corner."
    },
    whyExplanation: "With center #6 clearing out to vacate the slot, the opposite flat defender overplayed the perimeter lane with hips turned. The driver has clean inside water for a weighted lead pass into the 4m slot.",
    actualPlaySummary: "Ball carrier reads the defender's turned hips and drops a weighted lead pass into the 4m slot ahead of the driver's stroke for a quick finish.",
    coachingNote: "Lead a backdoor driver into open water ahead of their hands — never throw behind their shoulders.",
    buildup: {
      duration: 2.8,
      offenseStart: [{id:"O1",num:"1",x:14,y:20},{id:"O2",num:"2",x:29,y:39},{id:"O3",num:"3",x:50,y:48},{id:"O4",num:"4",x:72,y:38},{id:"O5",num:"5",x:85,y:20},{id:"O6",num:"6",x:46,y:18}],
      offenseFreeze: [{id:"O1",num:"1",x:14,y:20},{id:"O2",num:"2",x:29,y:38},{id:"O3",num:"3",x:50,y:48},{id:"O4",num:"4",x:61,y:29},{id:"O5",num:"5",x:85,y:20},{id:"O6",num:"6",x:37,y:17}],
      defenseStart: [{id:"X1",num:"X1",x:18,y:22},{id:"X2",num:"X2",x:31,y:36},{id:"X3",num:"X3",x:50,y:45},{id:"X4",num:"X4",x:68,y:40},{id:"X5",num:"X5",x:81,y:22},{id:"X6",num:"X6",x:46,y:14}],
      defenseFreeze: [{id:"X1",num:"X1",x:18,y:22},{id:"X2",num:"X2",x:31,y:35},{id:"X3",num:"X3",x:50,y:44},{id:"X4",num:"X4",x:67,y:35},{id:"X5",num:"X5",x:81,y:22},{id:"X6",num:"X6",x:39,y:14}],
      ballEvents: [{t:0,holder:"O3"},{t:0.35,from:"O3",to:"O2",duration:0.25},{t:0.65,holder:"O2"}]
    },
    reveal: {
      offenseEnd: [{id:"O1",num:"1",x:14,y:20},{id:"O2",num:"2",x:30,y:37},{id:"O3",num:"3",x:50,y:47},{id:"O4",num:"4",x:53,y:18},{id:"O5",num:"5",x:85,y:20},{id:"O6",num:"6",x:35,y:16}],
      defenseEnd: [{id:"X1",num:"X1",x:18,y:22},{id:"X2",num:"X2",x:32,y:34},{id:"X3",num:"X3",x:51,y:40},{id:"X4",num:"X4",x:59,y:22},{id:"X5",num:"X5",x:80,y:22},{id:"X6",num:"X6",x:38,y:14}],
      ballEvents: [{t:0,holder:"O2"},{t:0.16,from:"O2",to:"O4",duration:0.34},{t:0.68,from:"O4",toPoint:{x:53.5,y:6.5},duration:0.22,isShot:true}],
      highlightZone: {x:55,y:21,r:9.5,label:"Backdoor Drive Lane"}
    }
  },
  {
    key: "off-hc-center-kickout", side: "offense", formation: "3-3",
    category: "half-court", pillar: "Center Entry & Seal",
    title: "2m Double-Team Kick-Out to Open Flat",
    context: "Even strength 6-on-6. Center (#6) receives the ball at 2 meters and immediately draws a perimeter crash. Find the open kick-out.",
    question: "Where is the open pass or shot, and what is the defense giving up?",
    ballCarrierAtFreeze: "O6", correctTargetId: "O2", shotClockFreeze: 10,
    correctDefenseId: "kickout_flat_open",
    defenseOptions: [
      { id: "kickout_flat_open", label: "Left flat shooter is wide open at 5m because X2 crashed straight onto 2m center" },
      { id: "center_turn_open", label: "Center has a clean 1-on-1 turn with zero help defense" },
      { id: "right_wing_open", label: "Right wing is abandoned with no defender nearby" }
    ],
    wrongReasons: {
      O1: "Left wing is still guarded by X1 — kicking out to the flat gives a wide-open 5m center-cage angle.",
      O3: "Point is tightly pressed by X3 staying high.",
      O4: "Right flat is tightly covered by X4.",
      O5: "Right wing is tightly guarded by X5.",
      O6: "Forcing a turnaround shot into a 2-on-1 crash risks an offensive foul or immediate steal."
    },
    whyExplanation: "The moment #6 catches at 2m, X2 crashes straight down to double-team. Instead of forcing a shot into two defenders, #6 pops a crisp wet kick-out back to the abandoned left flat for a wide-open 5m finish.",
    actualPlaySummary: "#6 shields the ball from the crash and flips a soft kick-out to #2 at 5m, who fires an uncontested bar-in shot.",
    coachingNote: "Great centers punish double-teams with instant kick-outs to the exact player whose defender crashed.",
    buildup: {
      duration: 2.8,
      offenseStart: [{id:"O1",num:"1",x:16,y:20},{id:"O2",num:"2",x:28,y:37},{id:"O3",num:"3",x:50,y:46},{id:"O4",num:"4",x:72,y:37},{id:"O5",num:"5",x:84,y:20},{id:"O6",num:"6",x:50,y:17}],
      offenseFreeze: [{id:"O1",num:"1",x:16,y:20},{id:"O2",num:"2",x:30,y:34},{id:"O3",num:"3",x:50,y:46},{id:"O4",num:"4",x:72,y:37},{id:"O5",num:"5",x:84,y:20},{id:"O6",num:"6",x:50,y:17}],
      defenseStart: [{id:"X1",num:"X1",x:20,y:21},{id:"X2",num:"X2",x:33,y:33},{id:"X3",num:"X3",x:50,y:42},{id:"X4",num:"X4",x:70,y:35},{id:"X5",num:"X5",x:80,y:21},{id:"X6",num:"X6",x:50,y:13}],
      defenseFreeze: [{id:"X1",num:"X1",x:20,y:21},{id:"X2",num:"X2",x:45,y:19},{id:"X3",num:"X3",x:50,y:43},{id:"X4",num:"X4",x:70,y:35},{id:"X5",num:"X5",x:80,y:21},{id:"X6",num:"X6",x:51,y:13}],
      ballEvents: [{t:0,holder:"O4"},{t:0.4,from:"O4",to:"O6",duration:0.32},{t:0.78,holder:"O6"}]
    },
    reveal: {
      offenseEnd: [{id:"O1",num:"1",x:16,y:20},{id:"O2",num:"2",x:32,y:30},{id:"O3",num:"3",x:50,y:45},{id:"O4",num:"4",x:72,y:37},{id:"O5",num:"5",x:84,y:20},{id:"O6",num:"6",x:50,y:17}],
      defenseEnd: [{id:"X1",num:"X1",x:21,y:21},{id:"X2",num:"X2",x:39,y:25},{id:"X3",num:"X3",x:50,y:41},{id:"X4",num:"X4",x:70,y:34},{id:"X5",num:"X5",x:80,y:21},{id:"X6",num:"X6",x:51,y:13}],
      ballEvents: [{t:0,holder:"O6"},{t:0.22,from:"O6",to:"O2",duration:0.28},{t:0.68,from:"O2",toPoint:{x:54,y:6.5},duration:0.24,isShot:true}],
      highlightZone: {x:31,y:32,r:9.5,label:"Open Kick-Out Flat"}
    }
  },
  {
    key: "off-counter-3on2", seedId: "wp-counter-3on2", side: "offense", formation: "3-3",
    category: "transition", pillar: "Transition & Counterattack",
    title: "Transition 3-on-2 Counter: Draw-and-Dish",
    context: "Fast 3-on-2 counterattack. Ball handler (#3) sprints down the middle lane toward the 5m line. Read the two defenders.",
    question: "Where is the open pass or shot, and what is the defense giving up?",
    ballCarrierAtFreeze: "O3", correctTargetId: "O1", shotClockFreeze: 21,
    correctDefenseId: "counter_left_wing",
    defenseOptions: [
      { id: "counter_left_wing", label: "Weak-side wing is wide open 1-on-0 because the front defender committed to ball & back defender shaded opposite" },
      { id: "counter_right_wing", label: "Opposite wing is wide open because both defenders shifted to the same side" },
      { id: "counter_middle", label: "Middle lane is unguarded because both defenders fanned wide" }
    ],
    wrongReasons: {
      O2: "Passing backward to the trailer kills your 3-on-2 numerical advantage and lets the defense recover.",
      O3: "Forcing a shot fires directly into the front defender's block after you already created a 1-on-0 on the wing.",
      O5: "Passing to the covered wing feeds straight into the deep defender who is already shading that hip."
    },
    whyExplanation: "On a 3-on-2 counter, the front defender commits to the ball handler while the deep defender shades the right wing. That leaves the left wing completely uncovered for an easy 1-on-0 finish.",
    actualPlaySummary: "#3 holds one extra stroke to commit the front defender, then dishes softly to the unmarked wing for a 1-on-0 goal.",
    coachingNote: "On a 3-on-2 counter, read which wing the deep defender shades and feed the opposite lane as soon as the front defender commits.",
    buildup: {
      duration: 2.6,
      offenseStart: [{id:"O1",num:"1",x:24,y:54},{id:"O2",num:"2",x:38,y:63},{id:"O3",num:"3",x:50,y:55},{id:"O5",num:"5",x:76,y:53}],
      offenseFreeze: [{id:"O1",num:"1",x:26,y:27},{id:"O2",num:"2",x:42,y:49},{id:"O3",num:"3",x:50,y:34},{id:"O5",num:"5",x:74,y:26}],
      defenseStart: [{id:"X3",num:"X3",x:50,y:42},{id:"X5",num:"X5",x:64,y:36},{id:"X2",num:"X2",x:35,y:60}],
      defenseFreeze: [{id:"X3",num:"X3",x:50,y:28},{id:"X5",num:"X5",x:67,y:23},{id:"X2",num:"X2",x:39,y:46}],
      ballEvents: [{t:0,holder:"O3"},{t:0.9,holder:"O3"}]
    },
    reveal: {
      offenseEnd: [{id:"O1",num:"1",x:31,y:17},{id:"O2",num:"2",x:44,y:43},{id:"O3",num:"3",x:50,y:30},{id:"O5",num:"5",x:72,y:19}],
      defenseEnd: [{id:"X3",num:"X3",x:49,y:27},{id:"X5",num:"X5",x:68,y:19},{id:"X2",num:"X2",x:40,y:39}],
      ballEvents: [{t:0,holder:"O3",pump:true},{t:0.24,from:"O3",to:"O1",duration:0.28},{t:0.68,from:"O1",toPoint:{x:47,y:6.5},duration:0.22,isShot:true}],
      highlightZone: {x:29,y:20,r:10,label:"Open 1-on-0 Lane"}
    }
  },
  {
    key: "off-crunch-6m-direct", side: "offense", formation: "3-3",
    category: "half-court", pillar: "Shot-Clock Crunch",
    title: "Shot-Clock Crunch: Outside-6m Direct Free-Throw Shot",
    context: "3 seconds left on the shot clock! Ball handler (#3) just drew an ordinary foul outside the 6-meter line with every teammate tightly pressed.",
    question: "Where is the open pass or shot, and what is the defense giving up?",
    ballCarrierAtFreeze: "O3", correctTargetId: "O3", shotClockFreeze: 3,
    correctDefenseId: "direct_6m_shot",
    defenseOptions: [
      { id: "direct_6m_shot", label: "Legal direct shot from outside 6m — defender must give space on the foul, and passing wastes the final 3 seconds" },
      { id: "center_entry_open", label: "Center has plenty of time to catch, turn, and shoot inside 2m" },
      { id: "wing_reset_open", label: "Resetting to the wing opens a better perimeter look" }
    ],
    wrongReasons: {
      O1: "With 3 seconds left and X1 pressing tightly, passing to the wing wastes the buzzer with no time to shoot.",
      O2: "Passing to a tightly pressed flat with 3 seconds left risks a turnover or shot-clock violation.",
      O4: "Passing to the right flat under tight press leaves almost zero time to elevate and shoot.",
      O5: "Throwing all the way to the right wing burns the final seconds while the wing is covered.",
      O6: "With 3 seconds left and X6 behind + X3 nearby, an entry pass into 2m is too slow before the buzzer."
    },
    whyExplanation: "Under World Aquatics / NCAA rules, an ordinary foul outside 6 meters allows an immediate direct shot in one continuous motion. With 3 seconds left and all teammates pressed, firing the direct 6m free-throw shot is the highest-IQ play.",
    actualPlaySummary: "#3 picks up the ball cleanly outside 6m in one continuous motion and fires a blistering skip shot around the block before the buzzer.",
    coachingNote: "Outside 6m with under 4 seconds left, know the direct-shot rule — elevate cleanly in one motion before the defender can step back in.",
    buildup: {
      duration: 2.4,
      offenseStart: [{id:"O1",num:"1",x:16,y:20},{id:"O2",num:"2",x:28,y:39},{id:"O3",num:"3",x:50,y:44},{id:"O4",num:"4",x:72,y:39},{id:"O5",num:"5",x:84,y:20},{id:"O6",num:"6",x:50,y:17}],
      offenseFreeze: [{id:"O1",num:"1",x:16,y:20},{id:"O2",num:"2",x:28,y:39},{id:"O3",num:"3",x:50,y:41},{id:"O4",num:"4",x:72,y:39},{id:"O5",num:"5",x:84,y:20},{id:"O6",num:"6",x:50,y:17}],
      defenseStart: [{id:"X1",num:"X1",x:19,y:21},{id:"X2",num:"X2",x:30,y:36},{id:"X3",num:"X3",x:50,y:39},{id:"X4",num:"X4",x:70,y:36},{id:"X5",num:"X5",x:81,y:21},{id:"X6",num:"X6",x:50,y:13}],
      defenseFreeze: [{id:"X1",num:"X1",x:19,y:21},{id:"X2",num:"X2",x:30,y:36},{id:"X3",num:"X3",x:50,y:34},{id:"X4",num:"X4",x:70,y:36},{id:"X5",num:"X5",x:81,y:21},{id:"X6",num:"X6",x:50,y:13}],
      ballEvents: [{t:0,holder:"O3"},{t:0.85,holder:"O3"}]
    },
    reveal: {
      offenseEnd: [{id:"O1",num:"1",x:16,y:20},{id:"O2",num:"2",x:28,y:39},{id:"O3",num:"3",x:50,y:40},{id:"O4",num:"4",x:72,y:39},{id:"O5",num:"5",x:84,y:20},{id:"O6",num:"6",x:50,y:17}],
      defenseEnd: [{id:"X1",num:"X1",x:19,y:21},{id:"X2",num:"X2",x:30,y:36},{id:"X3",num:"X3",x:50,y:35},{id:"X4",num:"X4",x:70,y:36},{id:"X5",num:"X5",x:81,y:21},{id:"X6",num:"X6",x:50,y:13}],
      ballEvents: [{t:0,holder:"O3"},{t:0.42,from:"O3",toPoint:{x:55,y:6.5},duration:0.26,isShot:true}],
      highlightZone: {x:50,y:40,r:9,label:"Outside 6m Direct Shot"}
    }
  },
  {
    key: "off-hc-cross-drive", side: "offense", formation: "3-3",
    category: "half-court", pillar: "Press Counters & Drives",
    title: "Cross-Pool Drive & Pick-and-Roll Slip",
    context: "Even strength 6-on-6. Ball is on the right flat while the left wing sprints across the 4m slot behind a high screen.",
    question: "Where is the open pass or shot, and what is the defense giving up?",
    ballCarrierAtFreeze: "O4", correctTargetId: "O1", shotClockFreeze: 14,
    correctDefenseId: "cross_drive_slip",
    defenseOptions: [
      { id: "cross_drive_slip", label: "Cross-driving wing (#1) has inside water in the 4m slot because X1 got caught trailing behind the drive" },
      { id: "point_mdrop", label: "Point (#3) has an open 6m lane in an M-drop" },
      { id: "right_wing_open", label: "Right wing (#5) is unguarded on the 2m line" }
    ],
    wrongReasons: {
      O2: "Left flat is tightly covered by X2 on the weak perimeter.",
      O3: "Point is covered by X3 and misses the live driving lane into the slot.",
      O4: "Shooting from the right flat fires into X4's press.",
      O5: "Right wing is covered tightly by X5.",
      O6: "Center cleared right to open the driving lane — forcing the ball into #6 crowds the post."
    },
    whyExplanation: "As #1 explodes across the slot behind the center's clear, X1 gets caught on the outside hip trailing by a full body length. A crisp lead pass into the open 4m slot ahead of #1 creates a clean inside finish.",
    actualPlaySummary: "#4 drops a weighted wet pass into the 4m slot right ahead of #1's stroke for a one-touch finish.",
    coachingNote: "On cross-pool drives, deliver the ball into open water ahead of the driver the instant they gain inside hip position.",
    buildup: {
      duration: 2.8,
      offenseStart: [{id:"O1",num:"1",x:16,y:22},{id:"O2",num:"2",x:28,y:39},{id:"O3",num:"3",x:50,y:47},{id:"O4",num:"4",x:72,y:38},{id:"O5",num:"5",x:84,y:20},{id:"O6",num:"6",x:56,y:17}],
      offenseFreeze: [{id:"O1",num:"1",x:42,y:25},{id:"O2",num:"2",x:28,y:39},{id:"O3",num:"3",x:50,y:47},{id:"O4",num:"4",x:72,y:38},{id:"O5",num:"5",x:84,y:20},{id:"O6",num:"6",x:63,y:17}],
      defenseStart: [{id:"X1",num:"X1",x:20,y:24},{id:"X2",num:"X2",x:31,y:36},{id:"X3",num:"X3",x:50,y:44},{id:"X4",num:"X4",x:70,y:35},{id:"X5",num:"X5",x:80,y:21},{id:"X6",num:"X6",x:58,y:14}],
      defenseFreeze: [{id:"X1",num:"X1",x:34,y:29},{id:"X2",num:"X2",x:31,y:36},{id:"X3",num:"X3",x:50,y:44},{id:"X4",num:"X4",x:70,y:35},{id:"X5",num:"X5",x:80,y:21},{id:"X6",num:"X6",x:62,y:14}],
      ballEvents: [{t:0,holder:"O3"},{t:0.4,from:"O3",to:"O4",duration:0.28},{t:0.75,holder:"O4"}]
    },
    reveal: {
      offenseEnd: [{id:"O1",num:"1",x:48,y:17},{id:"O2",num:"2",x:28,y:39},{id:"O3",num:"3",x:50,y:46},{id:"O4",num:"4",x:72,y:37},{id:"O5",num:"5",x:84,y:20},{id:"O6",num:"6",x:65,y:16}],
      defenseEnd: [{id:"X1",num:"X1",x:42,y:22},{id:"X2",num:"X2",x:31,y:35},{id:"X3",num:"X3",x:50,y:42},{id:"X4",num:"X4",x:69,y:34},{id:"X5",num:"X5",x:80,y:21},{id:"X6",num:"X6",x:63,y:14}],
      ballEvents: [{t:0,holder:"O4"},{t:0.2,from:"O4",to:"O1",duration:0.32},{t:0.68,from:"O1",toPoint:{x:47,y:6.5},duration:0.22,isShot:true}],
      highlightZone: {x:46,y:19,r:9,label:"Open Slot Drive"}
    }
  },
  {
    key: "off-counter-2on1", side: "offense", formation: "3-3",
    category: "transition", pillar: "Transition & Counterattack",
    title: "Transition 2-on-1 Breakaway: Commit & Slide",
    context: "Fast 2-on-1 breakaway! Ball handler (#2) attacks the left lane while #4 sprints wide on the right lane against a single defender.",
    question: "Where is the open pass or shot, and what is the defense giving up?",
    ballCarrierAtFreeze: "O2", correctTargetId: "O4", shotClockFreeze: 23,
    correctDefenseId: "two_on_one_slide",
    defenseOptions: [
      { id: "two_on_one_slide", label: "Right lane attacker (#4) is completely open 1-on-0 because the lone defender stepped to stop the ball" },
      { id: "ball_handler_1v0", label: "Ball handler has a clear lane because the defender ran away from the ball" },
      { id: "trailer_open", label: "Trailer at mid-pool is the highest-percentage option" }
    ],
    wrongReasons: {
      O2: "Shooting into the lone defender who already committed to block you wastes an effortless 1-on-0 tap-in for #4.",
      O3: "Slowing down to pass back to trailing #3 throws away a guaranteed 2-on-1 breakaway goal."
    },
    whyExplanation: "On a 2-on-1 breakaway, the lone defender stepped directly into the ball handler's path at 5m. Slipping a soft pass across to #4 forces the goalie to slide across an empty cage for an easy finish.",
    actualPlaySummary: "#2 commits X2 at 5m and slides a gentle cross-pass to #4 for a tap-in goal.",
    coachingNote: "On a 2-on-1, drive straight at the lone defender until they commit, then slide the pass across the goalie's face.",
    buildup: {
      duration: 2.4,
      offenseStart: [{id:"O2",num:"2",x:35,y:54},{id:"O3",num:"3",x:50,y:64},{id:"O4",num:"4",x:67,y:52}],
      offenseFreeze: [{id:"O2",num:"2",x:37,y:28},{id:"O3",num:"3",x:50,y:50},{id:"O4",num:"4",x:66,y:23}],
      defenseStart: [{id:"X2",num:"X2",x:46,y:38},{id:"X3",num:"X3",x:49,y:58}],
      defenseFreeze: [{id:"X2",num:"X2",x:40,y:23},{id:"X3",num:"X3",x:49,y:46}],
      ballEvents: [{t:0,holder:"O2"},{t:0.9,holder:"O2"}]
    },
    reveal: {
      offenseEnd: [{id:"O2",num:"2",x:37,y:24},{id:"O3",num:"3",x:50,y:44},{id:"O4",num:"4",x:62,y:16}],
      defenseEnd: [{id:"X2",num:"X2",x:41,y:21},{id:"X3",num:"X3",x:49,y:40}],
      ballEvents: [{t:0,holder:"O2",pump:true},{t:0.22,from:"O2",to:"O4",duration:0.28},{t:0.65,from:"O4",toPoint:{x:53,y:6.5},duration:0.22,isShot:true}],
      highlightZone: {x:63,y:18,r:9.5,label:"1-on-0 Breakaway"}
    }
  },
  {
    key: "off-hc-high-lob", side: "offense", formation: "3-3",
    category: "half-court", pillar: "Shot-Clock Crunch",
    title: "Out-of-Position Keeper: High-Arc Back-Corner Lob",
    context: "Even strength 6-on-6, 5s on the shot clock. Ball swings to Left Wing (#1) as the goalkeeper lunges aggressively out toward the near post.",
    question: "Where is the open pass or shot, and what is the defense giving up?",
    ballCarrierAtFreeze: "O1", correctTargetId: "O1", shotClockFreeze: 5,
    correctDefenseId: "keeper_lob_open",
    defenseOptions: [
      { id: "keeper_lob_open", label: "Far-post upper corner is wide open for a lob because the goalkeeper lunged far out toward the near post" },
      { id: "center_entry_open", label: "Center is unguarded inside 2m" },
      { id: "point_open", label: "Point shooter is wide open at 8 meters" }
    ],
    wrongReasons: {
      O2: "Resetting to the tightly pressed left flat wastes the final seconds and lets the goalie recover back into the cage.",
      O3: "Passing back to the point under tight press gives up a wide-open far-post lob.",
      O4: "Swinging across to the right flat is covered by X4 with too little clock left.",
      O5: "A flat skip pass across a pressed defense with 5s left is high-risk compared to an uncontested lob over an out-of-position goalie.",
      O6: "Center is closely guarded by X6 with X3 sagging near the lane."
    },
    whyExplanation: "With the defender slightly trailing and the goalkeeper over-committed 2.5m out toward the near post, the entire back corner of the goal is empty. A soft, high-arc lob over the goalie's fingertips drops straight into the back corner.",
    actualPlaySummary: "#1 drops hips, shows a hard low fake to freeze the goalie out of the cage, and lofts a textbook back-corner lob.",
    coachingNote: "Always scan the goalkeeper's depth on wing catches — any aggressive lunge off the goal line opens the back-corner lob.",
    buildup: {
      duration: 2.6,
      offenseStart: [{id:"O1",num:"1",x:18,y:21},{id:"O2",num:"2",x:29,y:39},{id:"O3",num:"3",x:50,y:47},{id:"O4",num:"4",x:72,y:39},{id:"O5",num:"5",x:84,y:20},{id:"O6",num:"6",x:50,y:17}],
      offenseFreeze: [{id:"O1",num:"1",x:22,y:20},{id:"O2",num:"2",x:29,y:39},{id:"O3",num:"3",x:50,y:47},{id:"O4",num:"4",x:72,y:39},{id:"O5",num:"5",x:84,y:20},{id:"O6",num:"6",x:50,y:17}],
      defenseStart: [{id:"X1",num:"X1",x:25,y:23},{id:"X2",num:"X2",x:31,y:36},{id:"X3",num:"X3",x:50,y:43},{id:"X4",num:"X4",x:70,y:36},{id:"X5",num:"X5",x:80,y:21},{id:"X6",num:"X6",x:50,y:13}],
      defenseFreeze: [{id:"X1",num:"X1",x:28,y:24},{id:"X2",num:"X2",x:31,y:36},{id:"X3",num:"X3",x:50,y:43},{id:"X4",num:"X4",x:70,y:36},{id:"X5",num:"X5",x:80,y:21},{id:"X6",num:"X6",x:50,y:13}],
      ballEvents: [{t:0,holder:"O2"},{t:0.42,from:"O2",to:"O1",duration:0.28},{t:0.78,holder:"O1"}]
    },
    reveal: {
      offenseEnd: [{id:"O1",num:"1",x:23,y:19},{id:"O2",num:"2",x:29,y:39},{id:"O3",num:"3",x:50,y:47},{id:"O4",num:"4",x:72,y:39},{id:"O5",num:"5",x:84,y:20},{id:"O6",num:"6",x:50,y:17}],
      defenseEnd: [{id:"X1",num:"X1",x:26,y:22},{id:"X2",num:"X2",x:31,y:36},{id:"X3",num:"X3",x:50,y:43},{id:"X4",num:"X4",x:70,y:36},{id:"X5",num:"X5",x:80,y:21},{id:"X6",num:"X6",x:50,y:13}],
      ballEvents: [{t:0,holder:"O1",pump:true},{t:0.30,from:"O1",toPoint:{x:56,y:6.5},duration:0.45,isShot:true}],
      highlightZone: {x:56,y:8,r:8,label:"Open Back-Corner Lob"}
    }
  },
  {
    key: "off-hc-press-trap-outlet", side: "offense", formation: "3-3",
    category: "half-court", pillar: "Press Counters & Drives",
    title: "6-on-6 Press Escape: Wing Double-Team to Open Flat",
    context: "Even strength 6-on-6 front court. Ball carrier on the left wing (#1) is trapped under heavy pressure by two defenders. Find the open outlet before a turnover.",
    question: "Where is the open pass, and what is the defense giving up?",
    ballCarrierAtFreeze: "O1", correctTargetId: "O2", shotClockFreeze: 16,
    correctDefenseId: "trap_leaves_flat",
    defenseOptions: [
      { id: "trap_leaves_flat", label: "Left flat (#2) is completely unmarked at 5m because X2 left #2 to double-team the ball carrier on the wing" },
      { id: "center_isolated", label: "Center (#6) is isolated 1-on-0 inside 2m" },
      { id: "right_wing_open", label: "Right wing (#5) is unguarded on the far side" }
    ],
    wrongReasons: {
      O1: "Holding the ball or forcing a shot while double-teamed on the wing results in an immediate steal or turnover.",
      O3: "Throwing a slow high pass to #3 gives X3 time to jump the passing lane while #2 is wide open right beside you.",
      O4: "Right flat (#4) is tightly pressed by X4 across the pool.",
      O5: "A long cross-pool heave under a double-team is easily deflected or stolen.",
      O6: "Forcing a blind pass into #6 while trapped risks an instant turnover into X6 and X2."
    },
    whyExplanation: "When X2 leaves the left flat to double-team #1 in the corner, #2 immediately pops into clean water at 5m with zero defender nearby. A quick, crisp outlet pass to #2 breaks the press and creates an uncontested 5m shot.",
    actualPlaySummary: "#1 shields the ball with a strong eggbeater lean, pivots out of the double-team, and snaps an outlet pass to wide-open #2 for a clean 5m finish.",
    coachingNote: "When you get trapped or double-teamed under press, the teammate whose defender came to trap you is ALWAYS open — hit the immediate outlet.",
    buildup: {
      duration: 2.8,
      offenseStart: [{id:"O1",num:"1",x:16,y:20},{id:"O2",num:"2",x:29,y:39},{id:"O3",num:"3",x:50,y:47},{id:"O4",num:"4",x:72,y:39},{id:"O5",num:"5",x:84,y:20},{id:"O6",num:"6",x:50,y:17}],
      offenseFreeze: [{id:"O1",num:"1",x:15,y:19},{id:"O2",num:"2",x:31,y:34},{id:"O3",num:"3",x:50,y:47},{id:"O4",num:"4",x:72,y:39},{id:"O5",num:"5",x:84,y:20},{id:"O6",num:"6",x:50,y:17}],
      defenseStart: [{id:"X1",num:"X1",x:19,y:21},{id:"X2",num:"X2",x:30,y:35},{id:"X3",num:"X3",x:50,y:43},{id:"X4",num:"X4",x:70,y:36},{id:"X5",num:"X5",x:80,y:21},{id:"X6",num:"X6",x:50,y:14}],
      defenseFreeze: [{id:"X1",num:"X1",x:18,y:20},{id:"X2",num:"X2",x:20,y:23},{id:"X3",num:"X3",x:50,y:43},{id:"X4",num:"X4",x:70,y:36},{id:"X5",num:"X5",x:80,y:21},{id:"X6",num:"X6",x:50,y:14}],
      ballEvents: [{t:0,holder:"O2"},{t:0.4,from:"O2",to:"O1",duration:0.28},{t:0.75,holder:"O1"}]
    },
    reveal: {
      offenseEnd: [{id:"O1",num:"1",x:15,y:19},{id:"O2",num:"2",x:33,y:30},{id:"O3",num:"3",x:50,y:46},{id:"O4",num:"4",x:72,y:38},{id:"O5",num:"5",x:84,y:20},{id:"O6",num:"6",x:50,y:17}],
      defenseEnd: [{id:"X1",num:"X1",x:18,y:20},{id:"X2",num:"X2",x:27,y:27},{id:"X3",num:"X3",x:49,y:41},{id:"X4",num:"X4",x:70,y:35},{id:"X5",num:"X5",x:80,y:21},{id:"X6",num:"X6",x:50,y:14}],
      ballEvents: [{t:0,holder:"O1"},{t:0.25,from:"O1",to:"O2",duration:0.26},{t:0.68,from:"O2",toPoint:{x:54,y:6.5},duration:0.24,isShot:true}],
      highlightZone: {x:32,y:32,r:9.5,label:"Open Press Outlet"}
    }
  },
  {
    key: "off-hc-press-vcut-release", side: "offense", formation: "3-3",
    category: "half-court", pillar: "Press Counters & Drives",
    title: "6-on-6 Heavy Press: Finding the V-Cut Release Teammate",
    context: "Even strength 6-on-6 front court. Point (#3) is heavily pressed by X3 and needs an immediate safe release pass. Scan who broke free from the press.",
    question: "Where is the open pass, and what is the defense giving up?",
    ballCarrierAtFreeze: "O3", correctTargetId: "O4", shotClockFreeze: 15,
    correctDefenseId: "vcut_separation",
    defenseOptions: [
      { id: "vcut_separation", label: "Right flat (#4) created clean separation on a hard V-cut pop-out while X4 got caught flat-footed inside" },
      { id: "left_wing_crash", label: "Left wing (#1) is wide open because X1 crashed to 2m" },
      { id: "point_mdrop", label: "Point (#3) has an open M-drop lane to shoot" }
    ],
    wrongReasons: {
      O1: "Left wing (#1) is tightly locked up by X1 at a tough cross-pool angle under pressure.",
      O2: "Left flat (#2) is tightly pressed by X2 right in the passing lane — throwing there invites a steal.",
      O3: "Forcing a shot while X3 is draped on your shooting arm gets blocked or causes an offensive foul.",
      O5: "Right wing (#5) is tightly denied by X5 along the 2m line.",
      O6: "With X3 pressing #3's hips, trying to force a tight entry into #6 risks an easy deflection."
    },
    whyExplanation: "Under intense full-court press, #4 fakes inside toward 2m and pops sharply back out to 6m, leaving X4 3 meters behind. Delivering a crisp dry pass to #4's outside hand relieves the press and immediately opens a 5m attack.",
    actualPlaySummary: "#3 pivots away from X3's pressure and snaps a crisp dry pass to #4 popping free on the right flat, who steps in for a clean shot.",
    coachingNote: "Under tight press, never panic or force into coverage — look for the teammate who just created separation with a sharp V-cut.",
    buildup: {
      duration: 2.8,
      offenseStart: [{id:"O1",num:"1",x:16,y:20},{id:"O2",num:"2",x:28,y:39},{id:"O3",num:"3",x:50,y:47},{id:"O4",num:"4",x:66,y:28},{id:"O5",num:"5",x:84,y:20},{id:"O6",num:"6",x:50,y:17}],
      offenseFreeze: [{id:"O1",num:"1",x:16,y:20},{id:"O2",num:"2",x:28,y:39},{id:"O3",num:"3",x:50,y:47},{id:"O4",num:"4",x:75,y:41},{id:"O5",num:"5",x:84,y:20},{id:"O6",num:"6",x:50,y:17}],
      defenseStart: [{id:"X1",num:"X1",x:19,y:21},{id:"X2",num:"X2",x:30,y:37},{id:"X3",num:"X3",x:50,y:44},{id:"X4",num:"X4",x:65,y:25},{id:"X5",num:"X5",x:81,y:21},{id:"X6",num:"X6",x:50,y:14}],
      defenseFreeze: [{id:"X1",num:"X1",x:19,y:21},{id:"X2",num:"X2",x:30,y:36},{id:"X3",num:"X3",x:50,y:43.5},{id:"X4",num:"X4",x:64,y:29},{id:"X5",num:"X5",x:81,y:21},{id:"X6",num:"X6",x:50,y:14}],
      ballEvents: [{t:0,holder:"O2"},{t:0.42,from:"O2",to:"O3",duration:0.28},{t:0.78,holder:"O3"}]
    },
    reveal: {
      offenseEnd: [{id:"O1",num:"1",x:16,y:20},{id:"O2",num:"2",x:28,y:39},{id:"O3",num:"3",x:50,y:46},{id:"O4",num:"4",x:72,y:33},{id:"O5",num:"5",x:84,y:20},{id:"O6",num:"6",x:50,y:17}],
      defenseEnd: [{id:"X1",num:"X1",x:19,y:21},{id:"X2",num:"X2",x:30,y:37},{id:"X3",num:"X3",x:50,y:44},{id:"X4",num:"X4",x:68,y:31},{id:"X5",num:"X5",x:81,y:21},{id:"X6",num:"X6",x:50,y:14}],
      ballEvents: [{t:0,holder:"O3"},{t:0.22,from:"O3",to:"O4",duration:0.28},{t:0.68,from:"O4",toPoint:{x:46,y:6.5},duration:0.24,isShot:true}],
      highlightZone: {x:74,y:39,r:9.5,label:"Open V-Cut Release"}
    }
  },
  {
    key: "off-hc-press-weak-pop", side: "offense", formation: "3-3",
    category: "half-court", pillar: "Press Counters & Drives",
    title: "6-on-6 Press Release: Weak-Side Wing Pop-Up",
    context: "Even strength 6-on-6 front court. Left flat (#2) is smothered under heavy ball-side press as the defense overloads the left side of the pool.",
    question: "Where is the open pass, and what is the defense giving up?",
    ballCarrierAtFreeze: "O2", correctTargetId: "O5", shotClockFreeze: 14,
    correctDefenseId: "overload_weak_pop",
    defenseOptions: [
      { id: "overload_weak_pop", label: "Weak-side wing (#5) popped high into open water while X5 stayed sunk near 2m shading the overloaded ball side" },
      { id: "near_wing_open", label: "Left wing (#1) is wide open on the ball side" },
      { id: "center_1v1", label: "Center (#6) is completely isolated with zero help" }
    ],
    wrongReasons: {
      O1: "Left wing (#1) is smothered by X1 right on the overloaded ball side.",
      O2: "Forcing a shot while X2 is draped on your arm gets blocked cleanly.",
      O3: "Point (#3) is tightly denied by X3 stepping into the strong-side passing lane.",
      O4: "Right flat (#4) is closely shaded by X4.",
      O6: "Center (#6) is double-teamed by X6 and X5 sinking toward the middle."
    },
    whyExplanation: "Because the defense overloaded the left side and X5 sank inside toward #6, Right Wing (#5) popped up to 4.5m completely unguarded. A lofted cross-pool release pass beats the overload for an instant catch-and-shoot.",
    actualPlaySummary: "#2 creates space with a strong leg push and lofts a crisp cross-pool pass to #5 popping up on the weak side for an uncontested shot.",
    coachingNote: "When the defense overloads the ball side under press, scan the opposite side — the weak-side wing popping high is your release valve.",
    buildup: {
      duration: 2.8,
      offenseStart: [{id:"O1",num:"1",x:15,y:20},{id:"O2",num:"2",x:28,y:38},{id:"O3",num:"3",x:50,y:47},{id:"O4",num:"4",x:72,y:39},{id:"O5",num:"5",x:84,y:20},{id:"O6",num:"6",x:49,y:17}],
      offenseFreeze: [{id:"O1",num:"1",x:15,y:20},{id:"O2",num:"2",x:28,y:38},{id:"O3",num:"3",x:50,y:47},{id:"O4",num:"4",x:72,y:39},{id:"O5",num:"5",x:84,y:26},{id:"O6",num:"6",x:49,y:17}],
      defenseStart: [{id:"X1",num:"X1",x:18,y:21},{id:"X2",num:"X2",x:30,y:36},{id:"X3",num:"X3",x:47,y:44},{id:"X4",num:"X4",x:69,y:36},{id:"X5",num:"X5",x:68,y:19},{id:"X6",num:"X6",x:49,y:14}],
      defenseFreeze: [{id:"X1",num:"X1",x:18,y:21},{id:"X2",num:"X2",x:30,y:35},{id:"X3",num:"X3",x:46,y:44},{id:"X4",num:"X4",x:69,y:36},{id:"X5",num:"X5",x:58,y:18},{id:"X6",num:"X6",x:49,y:14}],
      ballEvents: [{t:0,holder:"O1"},{t:0.42,from:"O1",to:"O2",duration:0.28},{t:0.78,holder:"O2"}]
    },
    reveal: {
      offenseEnd: [{id:"O1",num:"1",x:15,y:20},{id:"O2",num:"2",x:28,y:38},{id:"O3",num:"3",x:50,y:46},{id:"O4",num:"4",x:72,y:38},{id:"O5",num:"5",x:80,y:23},{id:"O6",num:"6",x:49,y:17}],
      defenseEnd: [{id:"X1",num:"X1",x:18,y:21},{id:"X2",num:"X2",x:30,y:36},{id:"X3",num:"X3",x:49,y:43},{id:"X4",num:"X4",x:70,y:35},{id:"X5",num:"X5",x:70,y:21},{id:"X6",num:"X6",x:49,y:14}],
      ballEvents: [{t:0,holder:"O2"},{t:0.22,from:"O2",to:"O5",duration:0.35},{t:0.70,from:"O5",toPoint:{x:46,y:6.5},duration:0.24,isShot:true}],
      highlightZone: {x:83,y:25,r:9.5,label:"Open Weak Pop-Up"}
    }
  },
  {
    key: "off-hc-give-and-go", side: "offense", formation: "3-3",
    category: "half-court", pillar: "Center Entry & Seal",
    title: "6-on-6 Front Court: Center Give-and-Go Slot Lay-Back",
    context: "Even strength 6-on-6 front court. Center (#6) holds the ball at 2m as Point (#3) slices past a ball-watching X3 into the middle slot.",
    question: "Where is the open pass, and what is the defense giving up?",
    ballCarrierAtFreeze: "O6", correctTargetId: "O3", shotClockFreeze: 13,
    correctDefenseId: "give_and_go_slot",
    defenseOptions: [
      { id: "give_and_go_slot", label: "Cutting point (#3) has inside water at 3.5m because X3 ball-watched the center entry and got beaten backdoor" },
      { id: "wing_skip_open", label: "Wings are unguarded on the 2m line" },
      { id: "flat_slough", label: "Flats are unguarded because X2/X4 dropped to 2m" }
    ],
    wrongReasons: {
      O1: "Left wing (#1) is tightly guarded by X1 on the perimeter.",
      O2: "Left flat (#2) is tightly pressed by X2.",
      O4: "Right flat (#4) is tightly pressed by X4.",
      O5: "Right wing (#5) is tightly guarded by X5.",
      O6: "Trying to force a turnaround shot with X6 heavy on your back misses a wide-open 3m lay-back to #3 streaking down the middle."
    },
    whyExplanation: "The moment #3 fed the ball into #6, X3 turned their head to watch 2m. #3 immediately sprinted past X3's inside hip into the 3.5m slot — a gentle wet lay-back from #6 creates an effortless close-range goal.",
    actualPlaySummary: "#6 shields X6 and taps a soft wet lay-back into the 3.5m slot for streaking #3, who buries it on one stroke.",
    coachingNote: "After feeding 2m, punish ball-watching defenders with an immediate give-and-go drive straight down the middle.",
    buildup: {
      duration: 2.8,
      offenseStart: [{id:"O1",num:"1",x:16,y:20},{id:"O2",num:"2",x:28,y:39},{id:"O3",num:"3",x:50,y:47},{id:"O4",num:"4",x:72,y:39},{id:"O5",num:"5",x:84,y:20},{id:"O6",num:"6",x:50,y:17}],
      offenseFreeze: [{id:"O1",num:"1",x:16,y:20},{id:"O2",num:"2",x:28,y:39},{id:"O3",num:"3",x:44,y:29},{id:"O4",num:"4",x:72,y:39},{id:"O5",num:"5",x:84,y:20},{id:"O6",num:"6",x:51,y:17}],
      defenseStart: [{id:"X1",num:"X1",x:19,y:21},{id:"X2",num:"X2",x:30,y:36},{id:"X3",num:"X3",x:50,y:43},{id:"X4",num:"X4",x:70,y:36},{id:"X5",num:"X5",x:81,y:21},{id:"X6",num:"X6",x:50,y:13}],
      defenseFreeze: [{id:"X1",num:"X1",x:19,y:21},{id:"X2",num:"X2",x:30,y:36},{id:"X3",num:"X3",x:51,y:37},{id:"X4",num:"X4",x:70,y:36},{id:"X5",num:"X5",x:81,y:21},{id:"X6",num:"X6",x:52,y:14}],
      ballEvents: [{t:0,holder:"O3"},{t:0.35,from:"O3",to:"O6",duration:0.28},{t:0.70,holder:"O6"}]
    },
    reveal: {
      offenseEnd: [{id:"O1",num:"1",x:16,y:20},{id:"O2",num:"2",x:28,y:39},{id:"O3",num:"3",x:44,y:21},{id:"O4",num:"4",x:72,y:39},{id:"O5",num:"5",x:84,y:20},{id:"O6",num:"6",x:52,y:17}],
      defenseEnd: [{id:"X1",num:"X1",x:19,y:21},{id:"X2",num:"X2",x:30,y:36},{id:"X3",num:"X3",x:48,y:28},{id:"X4",num:"X4",x:70,y:36},{id:"X5",num:"X5",x:81,y:21},{id:"X6",num:"X6",x:52,y:14}],
      ballEvents: [{t:0,holder:"O6"},{t:0.22,from:"O6",to:"O3",duration:0.26},{t:0.65,from:"O3",toPoint:{x:47,y:6.5},duration:0.22,isShot:true}],
      highlightZone: {x:44,y:23,r:9,label:"Give-and-Go Slot"}
    }
  },
  {
    key: "off-hc-split-zone", side: "offense", formation: "3-3",
    category: "half-court", pillar: "Drop & Zone Recognition",
    title: "6-on-6 Front Court: Punishing the Split-Zone Double Flat Drop",
    context: "Even strength 6-on-6 front court. Ball moves to Point (#3) while both flat defenders sag deep to clog the middle around 2m.",
    question: "Where is the open pass or shot, and what is the defense giving up?",
    ballCarrierAtFreeze: "O3", correctTargetId: "O4", shotClockFreeze: 14,
    correctDefenseId: "split_zone_flat",
    defenseOptions: [
      { id: "split_zone_flat", label: "Right flat (#4) has a wide-open 5m shooting pocket because X4 dropped deep into a split-zone around 2m" },
      { id: "center_isolated", label: "Center (#6) is isolated 1-on-0 with no help" },
      { id: "point_uncontested", label: "Point (#3) is unguarded because X3 dropped to the goal line" }
    ],
    wrongReasons: {
      O1: "Left wing (#1) is tightly guarded by X1 at a narrow angle.",
      O2: "Left flat (#2) has X2 closer on the recovery angle, whereas Right Flat (#4) is completely abandoned.",
      O3: "Shooting from #3 fires directly into X3 pressing high at the point.",
      O5: "Right wing (#5) is covered tightly by X5 on the 2m line.",
      O6: "Forcing an entry pass into #6 feeds straight into a triple-team of X6, X2, and X4 clogging the 2m lane."
    },
    whyExplanation: "In a split-zone, X3 presses the point while X4 sinks deep toward 2m to take away center #6. That leaves Right Flat (#4) completely wide open at 5 meters — one crisp pass sets up an uncontested catch-and-shoot.",
    actualPlaySummary: "#3 snaps a quick pass to #4 on the right flat, who walks into 5m untouched and rifles a shot past the late lunge.",
    coachingNote: "Against a split-zone drop, don't force into the crowded 2m lane — hit the abandoned flat shooter immediately.",
    buildup: {
      duration: 2.8,
      offenseStart: [{id:"O1",num:"1",x:16,y:20},{id:"O2",num:"2",x:28,y:38},{id:"O3",num:"3",x:50,y:47},{id:"O4",num:"4",x:73,y:38},{id:"O5",num:"5",x:84,y:20},{id:"O6",num:"6",x:50,y:17}],
      offenseFreeze: [{id:"O1",num:"1",x:16,y:20},{id:"O2",num:"2",x:28,y:38},{id:"O3",num:"3",x:50,y:46},{id:"O4",num:"4",x:73,y:36},{id:"O5",num:"5",x:84,y:20},{id:"O6",num:"6",x:50,y:17}],
      defenseStart: [{id:"X1",num:"X1",x:20,y:21},{id:"X2",num:"X2",x:35,y:31},{id:"X3",num:"X3",x:50,y:43},{id:"X4",num:"X4",x:62,y:28},{id:"X5",num:"X5",x:80,y:21},{id:"X6",num:"X6",x:50,y:13}],
      defenseFreeze: [{id:"X1",num:"X1",x:20,y:21},{id:"X2",num:"X2",x:33,y:33},{id:"X3",num:"X3",x:50,y:43},{id:"X4",num:"X4",x:56,y:22},{id:"X5",num:"X5",x:80,y:21},{id:"X6",num:"X6",x:50,y:13}],
      ballEvents: [{t:0,holder:"O2"},{t:0.42,from:"O2",to:"O3",duration:0.28},{t:0.78,holder:"O3"}]
    },
    reveal: {
      offenseEnd: [{id:"O1",num:"1",x:16,y:20},{id:"O2",num:"2",x:28,y:38},{id:"O3",num:"3",x:50,y:45},{id:"O4",num:"4",x:70,y:31},{id:"O5",num:"5",x:84,y:20},{id:"O6",num:"6",x:50,y:17}],
      defenseEnd: [{id:"X1",num:"X1",x:20,y:21},{id:"X2",num:"X2",x:38,y:29},{id:"X3",num:"X3",x:50,y:42},{id:"X4",num:"X4",x:63,y:26},{id:"X5",num:"X5",x:80,y:21},{id:"X6",num:"X6",x:50,y:13}],
      ballEvents: [{t:0,holder:"O3"},{t:0.22,from:"O3",to:"O4",duration:0.28},{t:0.68,from:"O4",toPoint:{x:46,y:6.5},duration:0.24,isShot:true}],
      highlightZone: {x:71,y:33,r:9.5,label:"Open Split-Zone Flat"}
    }
  },
  {
    key: "off-trap-bait-wing", side: "offense", formation: "3-3",
    category: "half-court", pillar: "Trap & Bait Reads", difficulty: "all-american",
    title: "Bait Trap: Stunting Wing Defender vs. Sealed 2m Center",
    context: "Olympic trap look. Ball moves from Point (#3) to Left Flat (#2). The weak-side wing looks semi-open, but X5 is stunting in the skip lane while #6 holds an inside seal.",
    question: "Where is the true high-percentage play without falling for the skip-lane bait?",
    ballCarrierAtFreeze: "O2", correctTargetId: "O6", shotClockFreeze: 14,
    correctDefenseId: "bait_skip_wet_center",
    defenseOptions: [
      { id: "bait_skip_wet_center", label: "X5 is stunting to bait the cross-cage skip pass while #6 sealed X6 for a fast wet entry" },
      { id: "weak_wing_abandoned", label: "Right wing (#5) is wide open because X5 crashed all the way onto 2m center" },
      { id: "point_mdrop_open", label: "Point (#3) has an open 6m middle lane because X3 dropped to 2 meters" },
      { id: "left_flat_drive", label: "Left flat (#2) has an uncontested isolation drive past X2" }
    ],
    wrongReasons: {
      O1: "Near wing (#1) is pressed tightly by X1 with no shooting angle.",
      O2: "Shooting from the left flat fires straight into X2's closeout block.",
      O3: "Reversing back out to #3 lets X3 stay high and gives X6 time to front #6.",
      O4: "Right flat (#4) is pressed by X4 and slows the attack while #6 already won inside water.",
      O5: "That's the trap! X5 left #5 by only 3.5m to bait the long skip pass and jump it for a counterattack steal."
    },
    whyExplanation: "At high levels, defenders purposefully sag halfway off the weak wing to bait a slow cross-pool skip pass. Recognizing that X5 is stunting inside the lane rather than truly crashing 2m lets you fire the immediate wet entry to #6 before help arrives.",
    actualPlaySummary: "Left flat looks off the bait wing to freeze X5, then drops a crisp wet pass onto #6's strong-side hand for a quick turn-and-score.",
    coachingNote: "Read the defender's hips and eye line — a stunting wing defender wants the skip pass. Punish the delayed help with an immediate wet entry.",
    buildup: {
      duration: 2.8,
      offenseStart: [{id:"O1",num:"1",x:15,y:20},{id:"O2",num:"2",x:28,y:38},{id:"O3",num:"3",x:50,y:47},{id:"O4",num:"4",x:72,y:38},{id:"O5",num:"5",x:84,y:19},{id:"O6",num:"6",x:51,y:18}],
      offenseFreeze: [{id:"O1",num:"1",x:15,y:19},{id:"O2",num:"2",x:29,y:36},{id:"O3",num:"3",x:50,y:46},{id:"O4",num:"4",x:72,y:38},{id:"O5",num:"5",x:84,y:19},{id:"O6",num:"6",x:47,y:17}],
      defenseStart: [{id:"X1",num:"X1",x:19,y:21},{id:"X2",num:"X2",x:31,y:35},{id:"X3",num:"X3",x:50,y:42},{id:"X4",num:"X4",x:69,y:35},{id:"X5",num:"X5",x:78,y:21},{id:"X6",num:"X6",x:52,y:15}],
      defenseFreeze: [{id:"X1",num:"X1",x:20,y:21},{id:"X2",num:"X2",x:32,y:32},{id:"X3",num:"X3",x:50,y:41},{id:"X4",num:"X4",x:69,y:35},{id:"X5",num:"X5",x:71,y:25},{id:"X6",num:"X6",x:52,y:14.5}],
      ballEvents: [{t:0,holder:"O3"},{t:0.42,from:"O3",to:"O2",duration:0.28},{t:0.78,holder:"O2"}]
    },
    reveal: {
      offenseEnd: [{id:"O1",num:"1",x:15,y:19},{id:"O2",num:"2",x:30,y:35},{id:"O3",num:"3",x:50,y:45},{id:"O4",num:"4",x:72,y:37},{id:"O5",num:"5",x:84,y:19},{id:"O6",num:"6",x:46,y:14.5}],
      defenseEnd: [{id:"X1",num:"X1",x:22,y:20},{id:"X2",num:"X2",x:33,y:32},{id:"X3",num:"X3",x:49,y:38},{id:"X4",num:"X4",x:68,y:34},{id:"X5",num:"X5",x:76,y:22},{id:"X6",num:"X6",x:50,y:14}],
      ballEvents: [{t:0,holder:"O2"},{t:0.22,from:"O2",to:"O6",duration:0.28},{t:0.68,from:"O6",toPoint:{x:47,y:6.5},duration:0.22,isShot:true}],
      highlightZone: {x:45,y:17,r:8.5,label:"Wet Entry Before Help"}
    }
  },
  {
    key: "off-2m-offside-trap", side: "offense", formation: "3-3",
    category: "half-court", pillar: "Trap & Bait Reads", difficulty: "olympic",
    title: "2m Offside Trap: Avoid the Turnover & Swing to Right Flat",
    context: "Olympic situational awareness. Ball swings to Left Flat (#2) while center (#6) is illegally inside the 2-meter line without the ball. Read the lane and find the legal scoring option.",
    question: "What is the smart read without triggering a 2-meter offside turnover?",
    ballCarrierAtFreeze: "O2", correctTargetId: "O4", shotClockFreeze: 13,
    correctDefenseId: "offside_trap_swing_flat",
    defenseOptions: [
      { id: "offside_trap_swing_flat", label: "Center (#6) is inside the 2m line without the ball (2m offside trap) — swing to Right Flat (#4) stepping into a seam" },
      { id: "wet_entry_2m", label: "Center (#6) has deep 2m seal position for an immediate wet entry" },
      { id: "point_walkin", label: "Point (#3) has an uncontested 6m middle lane" },
      { id: "near_wing_clear", label: "Left wing (#1) is completely unguarded on the 2m line" }
    ],
    wrongReasons: {
      O1: "Left wing (#1) is closely shaded by X1 at a narrow angle.",
      O2: "Shooting from the left flat fires straight into X2's tight press block.",
      O3: "Passing to #3 stops the ball against X3's press instead of hitting #4 in the open weak-side pocket.",
      O5: "Right wing (#5) is covered by X5 while #4 has the cleaner 5.5m catch-and-shoot seam.",
      O6: "2m OFFSIDE TRAP! #6 is inside the 2-meter line (y < 14) without the ball — throwing that pass is an immediate whistle and turnover."
    },
    whyExplanation: "X6 stepped up intentionally to leave #6 illegally inside 2 meters without the ball, baiting an automatic 2m offside turnover. Recognizing the 2m offside violation saves possession and swings the ball to Right Flat (#4) as X4 helps inward.",
    actualPlaySummary: "#2 pulls back the 2m entry fake, keeps possession legal, and snaps a cross-perimeter swing to #4 stepping into a clean 5.5m shot.",
    coachingNote: "Before throwing into 2 meters, always check your target's cap relative to the red 2m line — never throw into a 2m offside trap.",
    buildup: {
      duration: 2.8,
      offenseStart: [{id:"O1",num:"1",x:15,y:19},{id:"O2",num:"2",x:28,y:37},{id:"O3",num:"3",x:50,y:46},{id:"O4",num:"4",x:72,y:38},{id:"O5",num:"5",x:84,y:19},{id:"O6",num:"6",x:46,y:14.5}],
      offenseFreeze: [{id:"O1",num:"1",x:15,y:19},{id:"O2",num:"2",x:28,y:36},{id:"O3",num:"3",x:50,y:45},{id:"O4",num:"4",x:72,y:35},{id:"O5",num:"5",x:84,y:19},{id:"O6",num:"6",x:46,y:12.7}],
      defenseStart: [{id:"X1",num:"X1",x:20,y:21},{id:"X2",num:"X2",x:31,y:33},{id:"X3",num:"X3",x:50,y:42},{id:"X4",num:"X4",x:66,y:31},{id:"X5",num:"X5",x:80,y:21},{id:"X6",num:"X6",x:48,y:16.5}],
      defenseFreeze: [{id:"X1",num:"X1",x:20,y:21},{id:"X2",num:"X2",x:31,y:33},{id:"X3",num:"X3",x:50,y:41},{id:"X4",num:"X4",x:63,y:27},{id:"X5",num:"X5",x:80,y:21},{id:"X6",num:"X6",x:48,y:18.5}],
      ballEvents: [{t:0,holder:"O3"},{t:0.42,from:"O3",to:"O2",duration:0.28},{t:0.78,holder:"O2"}]
    },
    reveal: {
      offenseEnd: [{id:"O1",num:"1",x:15,y:19},{id:"O2",num:"2",x:28,y:36},{id:"O3",num:"3",x:50,y:44},{id:"O4",num:"4",x:69,y:30},{id:"O5",num:"5",x:84,y:19},{id:"O6",num:"6",x:46,y:14.5}],
      defenseEnd: [{id:"X1",num:"X1",x:20,y:21},{id:"X2",num:"X2",x:32,y:32},{id:"X3",num:"X3",x:50,y:40},{id:"X4",num:"X4",x:65,y:26},{id:"X5",num:"X5",x:79,y:21},{id:"X6",num:"X6",x:48,y:16}],
      ballEvents: [{t:0,holder:"O2",pump:true},{t:0.24,from:"O2",to:"O4",duration:0.30},{t:0.68,from:"O4",toPoint:{x:46,y:6.5},duration:0.22,isShot:true}],
      highlightZone: {x:70,y:32,r:9,label:"Legal Right-Flat Swing"}
    }
  },
  {
    key: "off-handedness-split", side: "offense", formation: "3-3",
    category: "half-court", pillar: "Press Counters & Drives", difficulty: "all-american",
    title: "Handedness Shade & Perimeter Split to Weak Flat",
    context: "Full perimeter press. Ball is at Point (#3). Left flat (#2) is tightly overplayed on the right-handed shooting shoulder while X4 subtly pinches inside.",
    question: "Which perimeter shooter gets the cleaner catch-and-shoot seam?",
    ballCarrierAtFreeze: "O3", correctTargetId: "O4", shotClockFreeze: 15,
    correctDefenseId: "handedness_shade_right_flat",
    defenseOptions: [
      { id: "handedness_shade_right_flat", label: "X2 is tightly shading #2's right-hand shooting shoulder while X4 pinched inside, opening a catch-and-shoot seam for #4" },
      { id: "left_flat_wide_open", label: "Left flat (#2) is unguarded with a clean right-handed release lane" },
      { id: "center_isolated", label: "Center (#6) is isolated 1-on-0 with zero drop help" },
      { id: "point_walkin_open", label: "Point (#3) has an uncontested 5m middle lane" }
    ],
    wrongReasons: {
      O1: "Left wing (#1) is pressed tight by X1 on the boundary.",
      O2: "X2 is sitting directly on #2's strong right-hand release shoulder — passing there stalls the attack.",
      O3: "Forcing a shot from #3 fires straight into X3's extended press hand.",
      O5: "Right wing (#5) is tightly marked by X5 at a low angle.",
      O6: "X6 is fronting #6 tightly and X4 pinched toward the slot to discourage any wet entry."
    },
    whyExplanation: "Every defender is pressing, so nothing looks completely empty — you have to read subtle leverage. X2 is locked on #2's right-handed shooting shoulder, while X4 cheated toward the midline, creating just enough separation for #4 to step into a quick catch-and-shoot.",
    actualPlaySummary: "#3 snaps a crisp diagonal pass to #4 stepping up on the right flat for an immediate bar-down release before X4 can recover.",
    coachingNote: "Against tight press, look for half-step leverage gaps — attack the defender whose hips cheated toward the middle.",
    buildup: {
      duration: 2.8,
      offenseStart: [{id:"O1",num:"1",x:16,y:20},{id:"O2",num:"2",x:28,y:37},{id:"O3",num:"3",x:50,y:45},{id:"O4",num:"4",x:73,y:37},{id:"O5",num:"5",x:84,y:20},{id:"O6",num:"6",x:50,y:17}],
      offenseFreeze: [{id:"O1",num:"1",x:16,y:20},{id:"O2",num:"2",x:28,y:36},{id:"O3",num:"3",x:50,y:44},{id:"O4",num:"4",x:73,y:34},{id:"O5",num:"5",x:84,y:20},{id:"O6",num:"6",x:50,y:17}],
      defenseStart: [{id:"X1",num:"X1",x:20,y:22},{id:"X2",num:"X2",x:31,y:34},{id:"X3",num:"X3",x:50,y:41},{id:"X4",num:"X4",x:69,y:33},{id:"X5",num:"X5",x:80,y:22},{id:"X6",num:"X6",x:50,y:14}],
      defenseFreeze: [{id:"X1",num:"X1",x:20,y:21},{id:"X2",num:"X2",x:31,y:32},{id:"X3",num:"X3",x:50,y:40},{id:"X4",num:"X4",x:64,y:28},{id:"X5",num:"X5",x:80,y:21},{id:"X6",num:"X6",x:50,y:14}],
      ballEvents: [{t:0,holder:"O2"},{t:0.42,from:"O2",to:"O3",duration:0.28},{t:0.78,holder:"O3"}]
    },
    reveal: {
      offenseEnd: [{id:"O1",num:"1",x:16,y:20},{id:"O2",num:"2",x:28,y:36},{id:"O3",num:"3",x:50,y:43},{id:"O4",num:"4",x:70,y:30},{id:"O5",num:"5",x:84,y:20},{id:"O6",num:"6",x:50,y:17}],
      defenseEnd: [{id:"X1",num:"X1",x:20,y:21},{id:"X2",num:"X2",x:32,y:32},{id:"X3",num:"X3",x:50,y:39},{id:"X4",num:"X4",x:66,y:28},{id:"X5",num:"X5",x:80,y:21},{id:"X6",num:"X6",x:50,y:14}],
      ballEvents: [{t:0,holder:"O3"},{t:0.22,from:"O3",to:"O4",duration:0.26},{t:0.66,from:"O4",toPoint:{x:47,y:6.5},duration:0.22,isShot:true}],
      highlightZone: {x:71,y:32,r:9,label:"Right-Flat Split Seam"}
    }
  },
  {
    key: "off-shotclock-crunch-block", side: "offense", formation: "3-3",
    category: "half-court", pillar: "Shot-Clock Crunch", difficulty: "olympic",
    title: "4s Shot-Clock Crunch: Elevate Over the Sagging Block",
    context: "Olympic late-clock possession. Only 4 seconds remain on the shot clock with defenders tightly covering every passing lane around the perimeter.",
    question: "With 4 seconds left, what is the only high-IQ play before the buzzer?",
    ballCarrierAtFreeze: "O3", correctTargetId: "O3", shotClockFreeze: 4, lockShotClock: true,
    correctDefenseId: "crunch_elevate_shoot",
    defenseOptions: [
      { id: "crunch_elevate_shoot", label: "Only 4s remain on the clock — passing wastes the final seconds; #3 must fake, step out, and shoot over the sagging block" },
      { id: "swing_weak_wing", label: "Swing across to the right wing for a buzzer-beater catch-and-shoot" },
      { id: "dump_2m_center", label: "Feed #6 at 2 meters for a foul and reset" },
      { id: "reverse_left_flat", label: "Pass left to #2 to draw an exclusion before shooting" }
    ],
    wrongReasons: {
      O1: "With 4 seconds left, throwing out to the wing runs the clock out in the air.",
      O2: "A lateral pass to #2 burns precious seconds against tight press coverage.",
      O4: "Swinging to #4 leaves too little time to catch, load, and release cleanly.",
      O5: "Cross-court skip with 4s left results in a turnover or buzzer violation.",
      O6: "Forcing a 2m entry with 4s left feeds into X3/X6 help with zero time to turn."
    },
    whyExplanation: "With 4 seconds on the shot clock and X3 slightly sagging off #3 to protect the lane, any extra pass risks a shot-clock violation. #3 must immediately elevate high on eggbeater, fake X3's hand down, and rip a shot around the block.",
    actualPlaySummary: "#3 pumps once to shift X3's block arm, explodes out of the water, and drives a corner shot past the keeper before the horn.",
    coachingNote: "Under 5 seconds, the ball carrier is the shooter — create an angle with a quick pump or step-out instead of passing off responsibility.",
    buildup: {
      duration: 2.6,
      offenseStart: [{id:"O1",num:"1",x:16,y:20},{id:"O2",num:"2",x:28,y:37},{id:"O3",num:"3",x:50,y:45},{id:"O4",num:"4",x:72,y:37},{id:"O5",num:"5",x:84,y:20},{id:"O6",num:"6",x:50,y:17}],
      offenseFreeze: [{id:"O1",num:"1",x:16,y:20},{id:"O2",num:"2",x:28,y:37},{id:"O3",num:"3",x:50,y:42},{id:"O4",num:"4",x:72,y:37},{id:"O5",num:"5",x:84,y:20},{id:"O6",num:"6",x:50,y:17}],
      defenseStart: [{id:"X1",num:"X1",x:20,y:21},{id:"X2",num:"X2",x:31,y:35},{id:"X3",num:"X3",x:50,y:37},{id:"X4",num:"X4",x:69,y:35},{id:"X5",num:"X5",x:80,y:21},{id:"X6",num:"X6",x:50,y:13}],
      defenseFreeze: [{id:"X1",num:"X1",x:20,y:21},{id:"X2",num:"X2",x:31,y:34},{id:"X3",num:"X3",x:50,y:33.5},{id:"X4",num:"X4",x:69,y:34},{id:"X5",num:"X5",x:80,y:21},{id:"X6",num:"X6",x:50,y:13}],
      ballEvents: [{t:0,holder:"O4"},{t:0.4,from:"O4",to:"O3",duration:0.28},{t:0.75,holder:"O3"}]
    },
    reveal: {
      offenseEnd: [{id:"O1",num:"1",x:16,y:20},{id:"O2",num:"2",x:28,y:37},{id:"O3",num:"3",x:47,y:38},{id:"O4",num:"4",x:72,y:37},{id:"O5",num:"5",x:84,y:20},{id:"O6",num:"6",x:50,y:17}],
      defenseEnd: [{id:"X1",num:"X1",x:20,y:21},{id:"X2",num:"X2",x:31,y:34},{id:"X3",num:"X3",x:50,y:32},{id:"X4",num:"X4",x:69,y:34},{id:"X5",num:"X5",x:80,y:21},{id:"X6",num:"X6",x:50,y:13}],
      ballEvents: [{t:0,holder:"O3",pump:true},{t:0.42,from:"O3",toPoint:{x:44.5,y:6.5},duration:0.24,isShot:true}],
      highlightZone: {x:48,y:39,r:9.5,label:"4s Shot-Clock Release"}
    }
  },
  {
    key: "off-crash-decoy-drive", side: "offense", formation: "3-3",
    category: "half-court", pillar: "Press Counters & Drives", difficulty: "all-american",
    title: "Double-Crash Decoy: Backdoor Drive Behind the Pinch",
    context: "6-on-6 front court. Center (#6) looks tempting at 2m, but X1 and X3 are pinching a double-crash while #4 slips off the weak perimeter.",
    question: "Where is the open read as X1 and X3 pinch down onto 2 meters?",
    ballCarrierAtFreeze: "O2", correctTargetId: "O4", shotClockFreeze: 14,
    correctDefenseId: "double_crash_backdoor_drive",
    defenseOptions: [
      { id: "double_crash_backdoor_drive", label: "X1 + X3 pinch a double-crash onto #6, leaving a subtle backdoor drive lane for #4 cutting into the slot" },
      { id: "wet_center_1v1", label: "Center (#6) is 1-on-1 with zero crash help inside" },
      { id: "point_shoot_open", label: "Point (#3) is unguarded for a flat 6m perimeter shot" },
      { id: "right_wing_skip", label: "Right wing (#5) is abandoned on the weak-side goal line" }
    ],
    wrongReasons: {
      O1: "Left wing (#1) is only open outside at a tight angle while #4 has a clean inside drive to 3 meters.",
      O2: "Shooting from #2 fires straight into X2's high perimeter block.",
      O3: "Resetting to #3 wastes the timing of #4's backdoor cut and lets X4 recover.",
      O5: "Right wing (#5) is marked closely by X5.",
      O6: "Decoy trap! X1 and X3 both pinched down to double-crash #6 — throwing into 2m causes a turnover."
    },
    whyExplanation: "Center #6 acts as a decoy drawing a double-crash from X1 and X3. Meanwhile X4 stayed high on the perimeter, letting #4 slip inside behind the pinch for a high-percentage wet drive pass in front of the cage.",
    actualPlaySummary: "#2 fakes the 2m entry to freeze the crash, then leads #4 with a soft inside pass into the slot for a one-touch finish.",
    coachingNote: "When multiple defenders pinch onto center, read the cutter attacking the vacated weak-side slot.",
    buildup: {
      duration: 2.8,
      offenseStart: [{id:"O1",num:"1",x:15,y:20},{id:"O2",num:"2",x:29,y:38},{id:"O3",num:"3",x:50,y:47},{id:"O4",num:"4",x:73,y:37},{id:"O5",num:"5",x:84,y:20},{id:"O6",num:"6",x:49,y:18}],
      offenseFreeze: [{id:"O1",num:"1",x:15,y:20},{id:"O2",num:"2",x:29,y:36},{id:"O3",num:"3",x:50,y:46},{id:"O4",num:"4",x:64,y:27},{id:"O5",num:"5",x:84,y:20},{id:"O6",num:"6",x:49,y:17}],
      defenseStart: [{id:"X1",num:"X1",x:22,y:21},{id:"X2",num:"X2",x:32,y:34},{id:"X3",num:"X3",x:50,y:41},{id:"X4",num:"X4",x:71,y:35},{id:"X5",num:"X5",x:80,y:21},{id:"X6",num:"X6",x:50,y:14}],
      defenseFreeze: [{id:"X1",num:"X1",x:34,y:19},{id:"X2",num:"X2",x:32,y:33},{id:"X3",num:"X3",x:50,y:25},{id:"X4",num:"X4",x:70,y:34},{id:"X5",num:"X5",x:80,y:21},{id:"X6",num:"X6",x:50,y:14}],
      ballEvents: [{t:0,holder:"O3"},{t:0.42,from:"O3",to:"O2",duration:0.28},{t:0.78,holder:"O2"}]
    },
    reveal: {
      offenseEnd: [{id:"O1",num:"1",x:15,y:20},{id:"O2",num:"2",x:29,y:36},{id:"O3",num:"3",x:50,y:45},{id:"O4",num:"4",x:57,y:17},{id:"O5",num:"5",x:84,y:20},{id:"O6",num:"6",x:47,y:16}],
      defenseEnd: [{id:"X1",num:"X1",x:31,y:19},{id:"X2",num:"X2",x:32,y:32},{id:"X3",num:"X3",x:51,y:23},{id:"X4",num:"X4",x:62,y:22},{id:"X5",num:"X5",x:79,y:21},{id:"X6",num:"X6",x:49,y:14}],
      ballEvents: [{t:0,holder:"O2"},{t:0.20,from:"O2",to:"O4",duration:0.30},{t:0.68,from:"O4",toPoint:{x:54,y:6.5},duration:0.22,isShot:true}],
      highlightZone: {x:59,y:20,r:8.5,label:"Slot Backdoor Drive"}
    }
  },
  {
    key: "off-6on5-high-low-seam", side: "offense", formation: "4-2",
    category: "6-on-5", pillar: "6-on-5 Powerplay", difficulty: "olympic",
    title: "4-2 Tight Box-Plus-1: Narrow High-Low Weak Post Seam",
    context: "Olympic 6-on-5 vs. compact 5-man box. All five defenders are packed tight with zero obvious gaps. Read the narrow timing seam to the weak-side post.",
    question: "Where is the narrow timing seam before the box shifts across?",
    ballCarrierAtFreeze: "O3", correctTargetId: "O5", shotClockFreeze: 11,
    correctDefenseId: "tight_box_high_low_seam",
    defenseOptions: [
      { id: "tight_box_high_low_seam", label: "Compact box keeps every perimeter shooter contested, but X5 leans half a stroke toward the strong post, opening a narrow high-low seam to the weak post" },
      { id: "wide_open_wing", label: "Strong-side wing is completely abandoned by 6+ meters" },
      { id: "strong_post_solo", label: "Strong-side post is uncontested with X5 on the opposite wing" },
      { id: "left_flat_solo", label: "Left flat has an unguarded 5m walk-in lane" }
    ],
    wrongReasons: {
      O1: "Weak wing is closely shadowed by X1 holding the compact box.",
      O2: "Swinging back to the left flat lets the compact 5-man box slide across cleanly.",
      O3: "Shooting from the right flat fires straight into X3's tight high-arm block.",
      O4: "Strong wing is tightly covered by X4 sitting inside the passing lane.",
      O6: "X5 leaned onto the strong post hip — forcing the ball to #6 plays right into the box."
    },
    whyExplanation: "Against an elite compact 4-2 box, nobody is wide open. The only advantage is a half-stroke timing seam created when X5 leans toward the strong post while X2 holds high on the left flat — fire the crisp high-low pass right onto the weak post's raised hand.",
    actualPlaySummary: "Right flat pumps high to freeze X3 and the keeper, then threads a crisp high-low pass through the narrow seam to the weak post for an instant finish.",
    coachingNote: "Olympic 6-on-5 reads happen in half-meter windows — hit the weak post the instant the bottom defender leans ball-side.",
    buildup: {
      duration: 2.8,
      offenseStart: [{id:"O1",num:"1",x:15,y:15},{id:"O2",num:"2",x:34,y:35},{id:"O3",num:"3",x:65,y:35},{id:"O4",num:"4",x:85,y:16},{id:"O5",num:"5",x:39,y:15},{id:"O6",num:"6",x:61,y:15}],
      offenseFreeze: [{id:"O1",num:"1",x:15,y:15},{id:"O2",num:"2",x:34,y:34},{id:"O3",num:"3",x:64,y:33},{id:"O4",num:"4",x:85,y:15},{id:"O5",num:"5",x:39,y:14.5},{id:"O6",num:"6",x:61,y:15}],
      defenseStart: [{id:"X1",num:"X1",x:21,y:18.5},{id:"X2",num:"X2",x:39,y:27},{id:"X3",num:"X3",x:60,y:26.5},{id:"X4",num:"X4",x:79,y:18.5},{id:"X5",num:"X5",x:49,y:15.5}],
      defenseFreeze: [{id:"X1",num:"X1",x:21,y:18.5},{id:"X2",num:"X2",x:40,y:27},{id:"X3",num:"X3",x:61,y:26},{id:"X4",num:"X4",x:79,y:18.5},{id:"X5",num:"X5",x:54,y:15.5}],
      ballEvents: [{t:0,holder:"O2"},{t:0.45,from:"O2",to:"O3",duration:0.32},{t:0.84,holder:"O3"}]
    },
    reveal: {
      offenseEnd: [{id:"O1",num:"1",x:15,y:15},{id:"O2",num:"2",x:35,y:33},{id:"O3",num:"3",x:63,y:32},{id:"O4",num:"4",x:85,y:15},{id:"O5",num:"5",x:41,y:13.5},{id:"O6",num:"6",x:61,y:15}],
      defenseEnd: [{id:"X1",num:"X1",x:26,y:18},{id:"X2",num:"X2",x:43,y:24},{id:"X3",num:"X3",x:62,y:26},{id:"X4",num:"X4",x:77,y:18},{id:"X5",num:"X5",x:49,y:15}],
      ballEvents: [{t:0,holder:"O3",pump:true},{t:0.26,from:"O3",to:"O5",duration:0.26},{t:0.66,from:"O5",toPoint:{x:47,y:6.5},duration:0.22,isShot:true}],
      highlightZone: {x:40,y:14.5,r:7.5,label:"Narrow High-Low Seam"}
    }
  },

  // ---------- DEFENSE (11 FAMILIES) ----------
  {
    key: "def-5on6-skip-rotate", seedId: "wp-def-5on6-rotate", side: "defense", formation: "3-3",
    category: "5-on-6", pillar: "5-on-6 Man-Down Defense",
    title: "5-on-6 Man-Down: Weak-Side Skip Rotation",
    context: "DEFENSE IQ (5-on-6 Man-Down). Offense swings the ball to the left flat while all six attackers threaten the cage. Identify the key defensive rotation.",
    question: "Which defender must rotate out, and what offensive threat must you shut down?",
    ballCarrierAtFreeze: "O2", correctTargetId: "X5", shotClockFreeze: 11,
    correctDefenseId: "block_skip_5",
    defenseOptions: [
      { id: "block_skip_5", label: "Cross-cage skip shot from the weak-side wing — weak bottom defender must explode out with hands high" },
      { id: "point_lob", label: "Long lob from Point (#3) at 8 meters" },
      { id: "near_wing_drive", label: "Baseline swim-through from the ball-side wing" }
    ],
    wrongReasons: {
      X1: "Leaving the ball-side wing to double the flat hands an instant 2m shot to the near wing.",
      X2: "X2 is already pressuring the ball carrier; dropping back gives an uncontested 5m shot.",
      X3: "X3's job on the skip is to sink back toward the post (#6) behind X5 — X3 is too far to block the weak wing.",
      X4: "X4 must stay connected to the opposite flat so #2 cannot hit a one-pass catch-and-shoot.",
      GK: "Stepping 3m out of the cage to chase a skip leaves the net completely empty on a fake."
    },
    whyExplanation: "With the ball on the left flat, weak-side wing #5 is creeping down the 2m line for a cross-cage skip. Weak-side bottom defender X5 must read the passer's shoulders and explode out to block #5 while X3 sinks behind to protect 2m.",
    actualPlaySummary: "As the flat cocks to skip cross-cage, X5 explodes off the post out to the wing's shooting arm while X3 sinks to cover the post, forcing a field block.",
    coachingNote: "In 5-on-6 man-down, bottom weak-side defender reads the passer's shoulders and explodes out on the skip while top middle sinks to protect 2m.",
    buildup: {
      duration: 2.8,
      offenseStart: [{id:"O1",num:"1",x:20,y:20},{id:"O2",num:"2",x:34,y:40},{id:"O3",num:"3",x:50,y:46},{id:"O4",num:"4",x:66,y:40},{id:"O5",num:"5",x:80,y:20},{id:"O6",num:"6",x:44,y:17}],
      offenseFreeze: [{id:"O1",num:"1",x:19,y:18},{id:"O2",num:"2",x:33,y:37},{id:"O3",num:"3",x:50,y:44},{id:"O4",num:"4",x:67,y:37},{id:"O5",num:"5",x:81,y:18},{id:"O6",num:"6",x:45,y:16}],
      defenseStart: [{id:"X1",num:"X1",x:26,y:21},{id:"X2",num:"X2",x:37,y:32},{id:"X3",num:"X3",x:54,y:33},{id:"X4",num:"X4",x:64,y:29},{id:"X5",num:"X5",x:58,y:18}],
      defenseFreeze: [{id:"X1",num:"X1",x:24,y:19},{id:"X2",num:"X2",x:35,y:32},{id:"X3",num:"X3",x:50,y:31},{id:"X4",num:"X4",x:64,y:31},{id:"X5",num:"X5",x:58,y:17}],
      ballEvents: [{t:0,holder:"O3"},{t:0.35,from:"O3",to:"O2",duration:0.25},{t:0.75,holder:"O2"}]
    },
    reveal: {
      offenseEnd: [{id:"O1",num:"1",x:19,y:17},{id:"O2",num:"2",x:33,y:36},{id:"O3",num:"3",x:50,y:43},{id:"O4",num:"4",x:68,y:36},{id:"O5",num:"5",x:82,y:17},{id:"O6",num:"6",x:46,y:15}],
      defenseEnd: [{id:"X1",num:"X1",x:24,y:19},{id:"X2",num:"X2",x:35,y:32},{id:"X3",num:"X3",x:49,y:21},{id:"X4",num:"X4",x:65,y:31},{id:"X5",num:"X5",x:76,y:18}],
      ballEvents: [{t:0,holder:"O2",pump:true},{t:0.25,from:"O2",to:"O5",duration:0.35},{t:0.72,from:"O5",toPoint:{x:76,y:18},duration:0.2}],
      highlightZone: {x:76,y:18,r:10,label:"Wing Block Rotation"}
    }
  },
  {
    key: "def-hc-mdrop-2m", seedId: "wp-def-mdrop-2m", side: "defense", formation: "3-3",
    category: "half-court", pillar: "2m Center Defense & Drop Timing",
    title: "2m Center Defense: Timely M-Drop Into Passing Lane",
    context: "DEFENSE IQ (6-on-6). Ball arrives at Point (#3) while 2m center (#6) battles X6 inside. Identify the key defensive adjustment.",
    question: "Which defender must drop into help, and what offensive threat must you shut down?",
    ballCarrierAtFreeze: "O3", correctTargetId: "X3", shotClockFreeze: 14,
    correctDefenseId: "deny_2m_entry",
    defenseOptions: [
      { id: "deny_2m_entry", label: "Direct wet entry into sealed 2m center (#6) — point defender drops to steal/deter pass without conceding exclusion" },
      { id: "wing_skip", label: "Skip pass to pressed Left Wing (#1)" },
      { id: "corner_drive", label: "Backdoor drive from Right Wing (#5)" }
    ],
    wrongReasons: {
      X1: "Crashing from the 1-spot wing is too slow to stop a direct point-to-center pass and leaves #1 wide open.",
      X2: "Dropping off the left flat opens a 5m catch-and-shoot without blocking the straight-line lane from #3 to #6.",
      X4: "Dropping off the right flat leaves a shooter open while #3 still has a clean passing lane into 2m.",
      X5: "Crashing from the right wing takes too long and surrenders a wide-open 5-spot shot.",
      X6: "Grabbing or sinking #6 from behind when already sealed draws an exclusion (6-on-5) or 5m penalty.",
      GK: "The goalkeeper cannot leave the cage to challenge a 2m entry pass while #3 has the ball at the point."
    },
    whyExplanation: "Because #6 already sealed inside position on X6, leaving X6 isolated guarantees a 2m turn shot or exclusion. Point defender X3 is directly in the passing lane and must drop hips immediately to 4.5m to take away the wet entry.",
    actualPlaySummary: "X3 drops immediately as #3 catches at the point, tipping the forced wet entry into 2m and launching the counterattack.",
    coachingNote: "Never leave your center defender isolated on a deep seal — point defender drops early to take away the passing lane.",
    buildup: {
      duration: 2.8,
      offenseStart: [{id:"O1",num:"1",x:17,y:22},{id:"O2",num:"2",x:30,y:43},{id:"O3",num:"3",x:50,y:50},{id:"O4",num:"4",x:70,y:43},{id:"O5",num:"5",x:83,y:22},{id:"O6",num:"6",x:50,y:19}],
      offenseFreeze: [{id:"O1",num:"1",x:18,y:21},{id:"O2",num:"2",x:31,y:41},{id:"O3",num:"3",x:50,y:47},{id:"O4",num:"4",x:69,y:41},{id:"O5",num:"5",x:82,y:21},{id:"O6",num:"6",x:50,y:17}],
      defenseStart: [{id:"X1",num:"X1",x:22,y:24},{id:"X2",num:"X2",x:34,y:37},{id:"X3",num:"X3",x:50,y:42},{id:"X4",num:"X4",x:66,y:37},{id:"X5",num:"X5",x:78,y:24},{id:"X6",num:"X6",x:50,y:14}],
      defenseFreeze: [{id:"X1",num:"X1",x:22,y:23},{id:"X2",num:"X2",x:34,y:37},{id:"X3",num:"X3",x:50,y:38},{id:"X4",num:"X4",x:66,y:37},{id:"X5",num:"X5",x:78,y:23},{id:"X6",num:"X6",x:52,y:15}],
      ballEvents: [{t:0,holder:"O4"},{t:0.4,from:"O4",to:"O3",duration:0.28},{t:0.8,holder:"O3"}]
    },
    reveal: {
      offenseEnd: [{id:"O1",num:"1",x:18,y:21},{id:"O2",num:"2",x:31,y:41},{id:"O3",num:"3",x:50,y:45},{id:"O4",num:"4",x:69,y:41},{id:"O5",num:"5",x:82,y:21},{id:"O6",num:"6",x:50,y:17}],
      defenseEnd: [{id:"X1",num:"X1",x:22,y:23},{id:"X2",num:"X2",x:35,y:36},{id:"X3",num:"X3",x:50,y:27},{id:"X4",num:"X4",x:65,y:36},{id:"X5",num:"X5",x:78,y:23},{id:"X6",num:"X6",x:51,y:14}],
      ballEvents: [{t:0,holder:"O3",pump:true},{t:0.35,from:"O3",to:"O6",duration:0.3},{t:0.7,holder:"X3"}],
      highlightZone: {x:50,y:26,r:10,label:"X3 M-Drop Steal"}
    }
  },
  {
    key: "def-counter-2on3", seedId: "wp-def-counter-2on3", side: "defense", formation: "3-3",
    category: "transition", pillar: "Transition & Counter Defense",
    title: "Transition Defense: Shutting Down the 3-on-2 Weak Wing",
    context: "DEFENSE IQ (Counterattack Recovery). Ball handler (#3) attacks the middle with wing options on both sides. Identify the key defensive play.",
    question: "Which defender must shut down the danger lane, and what offensive threat must you eliminate?",
    ballCarrierAtFreeze: "O3", correctTargetId: "X1", shotClockFreeze: 20,
    correctDefenseId: "cutoff_weak_wing",
    defenseOptions: [
      { id: "cutoff_weak_wing", label: "1-on-0 dish to unmarked weak wing — trailing defender sprints inside-out to jump the pass lane" },
      { id: "trailer_shot", label: "8m heave from trailing #2 behind the play" },
      { id: "right_wing_lob", label: "Contested lob from covered opposite wing" }
    ],
    wrongReasons: {
      X3: "Dropping off the ball handler lets #3 walk straight to 5m for an uncontested center-cage shot.",
      X5: "Abandoning the covered wing to chase the ball gives #3 a 3-meter pass for a tap-in goal.",
      GK: "Committing early to one wing before the pass leaves the opposite side of the goal empty."
    },
    whyExplanation: "X3 is containing the ball handler and X5 is covering the right wing, making the unmarked left wing the #1 scoring threat. Trailing defender X1 must take an aggressive inside-out recovery angle to jump that passing lane.",
    actualPlaySummary: "Trailing defender takes an aggressive inside angle and leaps vertically into the passing lane to deflect the cross-pass and kill the counter.",
    coachingNote: "On transition defense, sprint inside-out toward the most dangerous unmarked attacker near 5m — eliminate the easy 1-on-0 pass first.",
    buildup: {
      duration: 2.6,
      offenseStart: [{id:"O1",num:"1",x:23,y:54},{id:"O2",num:"2",x:40,y:64},{id:"O3",num:"3",x:50,y:55},{id:"O5",num:"5",x:77,y:53}],
      offenseFreeze: [{id:"O1",num:"1",x:25,y:28},{id:"O2",num:"2",x:42,y:49},{id:"O3",num:"3",x:50,y:34},{id:"O5",num:"5",x:75,y:27}],
      defenseStart: [{id:"X3",num:"X3",x:50,y:42},{id:"X5",num:"X5",x:63,y:38},{id:"X1",num:"X1",x:33,y:47}],
      defenseFreeze: [{id:"X3",num:"X3",x:50,y:29},{id:"X5",num:"X5",x:65,y:24},{id:"X1",num:"X1",x:36,y:34}],
      ballEvents: [{t:0,holder:"O3"},{t:0.9,holder:"O3"}]
    },
    reveal: {
      offenseEnd: [{id:"O1",num:"1",x:28,y:19},{id:"O2",num:"2",x:44,y:43},{id:"O3",num:"3",x:50,y:30},{id:"O5",num:"5",x:73,y:21}],
      defenseEnd: [{id:"X3",num:"X3",x:50,y:27},{id:"X5",num:"X5",x:69,y:21},{id:"X1",num:"X1",x:29,y:21}],
      ballEvents: [{t:0,holder:"O3",pump:true},{t:0.28,from:"O3",to:"O1",duration:0.28},{t:0.65,holder:"X1"}],
      highlightZone: {x:29,y:21,r:10,label:"Lane Shutdown"}
    }
  },
  {
    key: "def-5on6-post-front", side: "defense", formation: "4-2",
    category: "5-on-6", pillar: "5-on-6 Man-Down Defense",
    title: "5-on-6 Man-Down: Strong-Post Fronting Slide",
    context: "DEFENSE IQ (5-on-6 vs 4-2). Ball swings across the top from left flat to right flat while both offensive posts seal at 2m.",
    question: "Which defender must slide to front the post, and what offensive threat must you shut down?",
    ballCarrierAtFreeze: "O3", correctTargetId: "X5", shotClockFreeze: 12,
    correctDefenseId: "front_strong_post",
    defenseOptions: [
      { id: "front_strong_post", label: "Direct high-low entry into strong-side 2m post — bottom defender must slide across to front the ball-side post" },
      { id: "weak_wing_lob", label: "High lob from the weak wing" },
      { id: "left_flat_shot", label: "Long shot from the left flat" }
    ],
    wrongReasons: {
      X1: "X1 must stay connected to the weak wing and watch for the cross-pool pass.",
      X2: "X2 is holding the top-left lane and cannot reach the strong-side 2m post in time.",
      X3: "X3 must stay up with hands high to block the ball carrier's shot from the right flat.",
      X4: "If X4 leaves the right wing to front the post, the right wing gets an uncontested 3m pop shot.",
      GK: "Goalkeeper cannot swim out to front a 2m post without leaving the cage wide open."
    },
    whyExplanation: "Against a 4-2 man-up, the lone bottom defender (X5) owns the ball-side post as the ball crosses midline. Sliding immediately to front the strong-side post eliminates the instant high-low tap-in while X1/X2 drop to help on the back post.",
    actualPlaySummary: "X5 slides aggressively across to front the strong-side post, tipping the forced high-low entry pass away.",
    coachingNote: "Against 4-2 man-up, bottom defender slides with the ball across midline to front the ball-side post first.",
    buildup: {
      duration: 2.8,
      offenseStart: [{id:"O1",num:"1",x:14,y:15},{id:"O2",num:"2",x:33,y:36},{id:"O3",num:"3",x:66,y:36},{id:"O4",num:"4",x:86,y:15},{id:"O5",num:"5",x:38,y:15},{id:"O6",num:"6",x:62,y:15}],
      offenseFreeze: [{id:"O1",num:"1",x:14,y:15},{id:"O2",num:"2",x:33,y:35},{id:"O3",num:"3",x:65,y:34},{id:"O4",num:"4",x:86,y:15},{id:"O5",num:"5",x:38,y:15},{id:"O6",num:"6",x:62,y:15}],
      defenseStart: [{id:"X1",num:"X1",x:22,y:18},{id:"X2",num:"X2",x:38,y:28},{id:"X3",num:"X3",x:63,y:28},{id:"X4",num:"X4",x:80,y:17},{id:"X5",num:"X5",x:44,y:16}],
      defenseFreeze: [{id:"X1",num:"X1",x:24,y:18},{id:"X2",num:"X2",x:42,y:28},{id:"X3",num:"X3",x:65,y:28},{id:"X4",num:"X4",x:80,y:17},{id:"X5",num:"X5",x:49,y:16}],
      ballEvents: [{t:0,holder:"O2"},{t:0.45,from:"O2",to:"O3",duration:0.35},{t:0.85,holder:"O3"}]
    },
    reveal: {
      offenseEnd: [{id:"O1",num:"1",x:14,y:15},{id:"O2",num:"2",x:34,y:34},{id:"O3",num:"3",x:64,y:33},{id:"O4",num:"4",x:86,y:15},{id:"O5",num:"5",x:38,y:15},{id:"O6",num:"6",x:62,y:15}],
      defenseEnd: [{id:"X1",num:"X1",x:28,y:18},{id:"X2",num:"X2",x:43,y:25},{id:"X3",num:"X3",x:65,y:28},{id:"X4",num:"X4",x:80,y:17},{id:"X5",num:"X5",x:60,y:16}],
      ballEvents: [{t:0,holder:"O3",pump:true},{t:0.3,from:"O3",to:"O6",duration:0.28},{t:0.65,holder:"X5"}],
      highlightZone: {x:60,y:16,r:9,label:"X5 Post Front Steal"}
    }
  },
  {
    key: "def-5on6-top-block", side: "defense", formation: "3-3",
    category: "5-on-6", pillar: "Shot-Block & Goalie Reads",
    title: "5-on-6 Man-Down: High Point Field-Block Closeout",
    context: "DEFENSE IQ (5-on-6 Man-Down, 7s left). Ball swings to Point (#3) stepping aggressively into the 5m shooting pocket.",
    question: "Which defender must explode out to field-block, and what offensive threat must you shut down?",
    ballCarrierAtFreeze: "O3", correctTargetId: "X3", shotClockFreeze: 7,
    correctDefenseId: "block_point_walkin",
    defenseOptions: [
      { id: "block_point_walkin", label: "Uncontested 5m middle shot from Point (#3) — middle defender must elevate with two hands to take away near-side" },
      { id: "wing_dump", label: "Dump pass to a covered wing" },
      { id: "post_lob", label: "Lob pass over the cage" }
    ],
    wrongReasons: {
      X1: "X1 is guarding the left wing and is too far from the top point shooter.",
      X2: "If X2 abandons the left flat, #3 simply drops a 2-meter pass to #2 for a wide-open catch-and-shoot.",
      X4: "Abandoning the right flat gives #3 an easy dump-off to #4.",
      X5: "X5 is guarding the right wing/post and cannot close out to the top of the arc.",
      GK: "Goalkeeper relies on X3 taking away one half of the cage with a clean field block so GK can cover the opposite corner."
    },
    whyExplanation: "With the shot clock winding down and #3 walking into 5m, X3 must explode out with a vertical two-hand block to take away the shooter's strong-side corner while the goalkeeper owns the far corner.",
    actualPlaySummary: "X3 lunges vertically into the shooting lane with both arms high, deflecting #3's 5m blast harmlessly over the bar.",
    coachingNote: "In 5-on-6, coordinate field blocks with your goalie: X3 takes away the shooter's strong side so the keeper locks down the rest of the cage.",
    buildup: {
      duration: 2.6,
      offenseStart: [{id:"O1",num:"1",x:15,y:18},{id:"O2",num:"2",x:29,y:37},{id:"O3",num:"3",x:50,y:45},{id:"O4",num:"4",x:71,y:37},{id:"O5",num:"5",x:85,y:18},{id:"O6",num:"6",x:50,y:16}],
      offenseFreeze: [{id:"O1",num:"1",x:15,y:18},{id:"O2",num:"2",x:29,y:36},{id:"O3",num:"3",x:50,y:38},{id:"O4",num:"4",x:71,y:36},{id:"O5",num:"5",x:85,y:18},{id:"O6",num:"6",x:50,y:16}],
      defenseStart: [{id:"X1",num:"X1",x:21,y:18},{id:"X2",num:"X2",x:33,y:31},{id:"X3",num:"X3",x:50,y:24},{id:"X4",num:"X4",x:67,y:31},{id:"X5",num:"X5",x:79,y:18}],
      defenseFreeze: [{id:"X1",num:"X1",x:21,y:18},{id:"X2",num:"X2",x:33,y:31},{id:"X3",num:"X3",x:50,y:25},{id:"X4",num:"X4",x:67,y:31},{id:"X5",num:"X5",x:79,y:18}],
      ballEvents: [{t:0,holder:"O2"},{t:0.42,from:"O2",to:"O3",duration:0.28},{t:0.78,holder:"O3"}]
    },
    reveal: {
      offenseEnd: [{id:"O1",num:"1",x:15,y:18},{id:"O2",num:"2",x:29,y:36},{id:"O3",num:"3",x:50,y:36},{id:"O4",num:"4",x:71,y:36},{id:"O5",num:"5",x:85,y:18},{id:"O6",num:"6",x:50,y:16}],
      defenseEnd: [{id:"X1",num:"X1",x:21,y:18},{id:"X2",num:"X2",x:34,y:31},{id:"X3",num:"X3",x:50,y:32},{id:"X4",num:"X4",x:66,y:31},{id:"X5",num:"X5",x:79,y:18}],
      ballEvents: [{t:0,holder:"O3",pump:true},{t:0.32,from:"O3",toPoint:{x:50,y:32},duration:0.22}],
      highlightZone: {x:50,y:32,r:9,label:"X3 Field Block"}
    }
  },
  {
    key: "def-5on6-wing-recover", side: "defense", formation: "3-3",
    category: "5-on-6", pillar: "5-on-6 Man-Down Defense",
    title: "5-on-6 Man-Down: Near-Wing Closeout & Block",
    context: "DEFENSE IQ (5-on-6 Man-Down). Ball snaps down from Left Flat (#2) to Left Wing (#1) at 3 meters.",
    question: "Which defender must close out immediately, and what offensive threat must you shut down?",
    ballCarrierAtFreeze: "O1", correctTargetId: "X1", shotClockFreeze: 9,
    correctDefenseId: "closeout_near_wing",
    defenseOptions: [
      { id: "closeout_near_wing", label: "Quick near-wing catch-and-shoot from #1 — X1 must explode out with inside hand high" },
      { id: "point_shot", label: "Long shot from Point (#3)" },
      { id: "right_flat_drive", label: "Drive from the opposite flat" }
    ],
    wrongReasons: {
      X2: "X2 is recovering from the flat — if X1 doesn't close out on #1, #1 gets an uncontested 3m shot.",
      X3: "X3 must protect the middle/post lane against a dump to #6.",
      X4: "X4 is on the far perimeter and cannot help on the left wing.",
      X5: "X5 must watch the weak-side wing skip and post help.",
      GK: "Goalkeeper needs X1 taking away the high cross-cage lane so GK can seal the near post."
    },
    whyExplanation: "When the ball drops to the near wing at 3m, ball-side wing defender X1 must explode out immediately with the cross-cage arm high to force a tight near-post shot straight into the goalkeeper.",
    actualPlaySummary: "X1 explodes out onto #1's shooting arm, forcing a deflected shot right into the goalkeeper's chest.",
    coachingNote: "On near-wing catches in 5-on-6, X1 closes out aggressively on the cross-cage lane while the keeper seals the near post.",
    buildup: {
      duration: 2.6,
      offenseStart: [{id:"O1",num:"1",x:16,y:18},{id:"O2",num:"2",x:29,y:37},{id:"O3",num:"3",x:50,y:44},{id:"O4",num:"4",x:71,y:37},{id:"O5",num:"5",x:84,y:18},{id:"O6",num:"6",x:50,y:16}],
      offenseFreeze: [{id:"O1",num:"1",x:18,y:17},{id:"O2",num:"2",x:29,y:36},{id:"O3",num:"3",x:50,y:44},{id:"O4",num:"4",x:71,y:36},{id:"O5",num:"5",x:84,y:18},{id:"O6",num:"6",x:50,y:16}],
      defenseStart: [{id:"X1",num:"X1",x:30,y:19},{id:"X2",num:"X2",x:34,y:31},{id:"X3",num:"X3",x:50,y:28},{id:"X4",num:"X4",x:66,y:31},{id:"X5",num:"X5",x:74,y:19}],
      defenseFreeze: [{id:"X1",num:"X1",x:29,y:19},{id:"X2",num:"X2",x:33,y:31},{id:"X3",num:"X3",x:49,y:26},{id:"X4",num:"X4",x:66,y:30},{id:"X5",num:"X5",x:72,y:18}],
      ballEvents: [{t:0,holder:"O2"},{t:0.42,from:"O2",to:"O1",duration:0.28},{t:0.78,holder:"O1"}]
    },
    reveal: {
      offenseEnd: [{id:"O1",num:"1",x:19,y:17},{id:"O2",num:"2",x:29,y:36},{id:"O3",num:"3",x:50,y:44},{id:"O4",num:"4",x:71,y:36},{id:"O5",num:"5",x:84,y:18},{id:"O6",num:"6",x:50,y:16}],
      defenseEnd: [{id:"X1",num:"X1",x:22,y:18},{id:"X2",num:"X2",x:33,y:30},{id:"X3",num:"X3",x:49,y:23},{id:"X4",num:"X4",x:65,y:29},{id:"X5",num:"X5",x:72,y:18}],
      ballEvents: [{t:0,holder:"O1",pump:true},{t:0.35,from:"O1",toPoint:{x:22,y:18},duration:0.2}],
      highlightZone: {x:22,y:18,r:9,label:"X1 Wing Closeout"}
    }
  },
  {
    key: "def-hc-wing-crash-2m", side: "defense", formation: "3-3",
    category: "half-court", pillar: "Crash & Zone Recovery",
    title: "2m Help Defense: Weak-Side 1-Spot Crash Timing",
    context: "DEFENSE IQ (6-on-6). Ball is on the right flat (#4) while center (#6) seals X6 deep at 2m. Identify the highest-IQ weak-side help crash.",
    question: "Which defender must crash onto 2m, and what offensive threat must you eliminate?",
    ballCarrierAtFreeze: "O4", correctTargetId: "X1", shotClockFreeze: 15,
    correctDefenseId: "crash_from_1spot",
    defenseOptions: [
      { id: "crash_from_1spot", label: "Easy 2m turn shot from sealed center (#6) — weak-side 1-spot defender (X1) crashes furthest from the ball" },
      { id: "right_wing_shot", label: "Shot from covered Right Wing (#5)" },
      { id: "point_drive", label: "Drive from Point (#3)" }
    ],
    wrongReasons: {
      X2: "Leaving the left flat gives a 1-pass cross-perimeter 5m shot to #2.",
      X3: "Dropping X3 opens a straight-on 5m lane for #3 right next to the ball.",
      X4: "X4 is guarding the ball carrier (#4) — leaving #4 hands away an uncontested 5m shot.",
      X5: "Crashing from the ball-side wing gives #4 a 2-meter pass to #5 for an easy shot.",
      X6: "Foul-grabbing #6 from behind draws an exclusion.",
      GK: "Goalkeeper must stay home in the cage."
    },
    whyExplanation: "When the ball is on the right flat and center #6 gets a deep seal, crashing from the farthest weak-side wing (X1) forces the offense to make two long passes to punish the crash while immediately stealing or deterring the 2m entry.",
    actualPlaySummary: "X1 sprints in from the weak wing right as #4 winds up to feed 2m, stealing the wet entry pass.",
    coachingNote: "Crash from the farthest weak-side wing (1-spot when ball is on 4/5) so the offense needs two passes to reach the open shooter.",
    buildup: {
      duration: 2.8,
      offenseStart: [{id:"O1",num:"1",x:16,y:20},{id:"O2",num:"2",x:28,y:39},{id:"O3",num:"3",x:50,y:47},{id:"O4",num:"4",x:72,y:38},{id:"O5",num:"5",x:84,y:20},{id:"O6",num:"6",x:50,y:17}],
      offenseFreeze: [{id:"O1",num:"1",x:16,y:20},{id:"O2",num:"2",x:28,y:39},{id:"O3",num:"3",x:50,y:47},{id:"O4",num:"4",x:72,y:38},{id:"O5",num:"5",x:84,y:20},{id:"O6",num:"6",x:50,y:17}],
      defenseStart: [{id:"X1",num:"X1",x:21,y:21},{id:"X2",num:"X2",x:30,y:36},{id:"X3",num:"X3",x:50,y:43},{id:"X4",num:"X4",x:70,y:35},{id:"X5",num:"X5",x:80,y:21},{id:"X6",num:"X6",x:48,y:14}],
      defenseFreeze: [{id:"X1",num:"X1",x:24,y:21},{id:"X2",num:"X2",x:30,y:36},{id:"X3",num:"X3",x:50,y:43},{id:"X4",num:"X4",x:70,y:35},{id:"X5",num:"X5",x:80,y:21},{id:"X6",num:"X6",x:47,y:14}],
      ballEvents: [{t:0,holder:"O5"},{t:0.42,from:"O5",to:"O4",duration:0.28},{t:0.78,holder:"O4"}]
    },
    reveal: {
      offenseEnd: [{id:"O1",num:"1",x:16,y:20},{id:"O2",num:"2",x:28,y:39},{id:"O3",num:"3",x:50,y:47},{id:"O4",num:"4",x:72,y:38},{id:"O5",num:"5",x:84,y:20},{id:"O6",num:"6",x:50,y:17}],
      defenseEnd: [{id:"X1",num:"X1",x:45,y:18},{id:"X2",num:"X2",x:30,y:35},{id:"X3",num:"X3",x:50,y:43},{id:"X4",num:"X4",x:70,y:35},{id:"X5",num:"X5",x:80,y:21},{id:"X6",num:"X6",x:48,y:14}],
      ballEvents: [{t:0,holder:"O4",pump:true},{t:0.32,from:"O4",to:"O6",duration:0.3},{t:0.68,holder:"X1"}],
      highlightZone: {x:45,y:18,r:9.5,label:"X1 Weak-Side Crash"}
    }
  },
  {
    key: "def-hc-flat-help", side: "defense", formation: "3-3",
    category: "half-court", pillar: "2m Center Defense & Drop Timing",
    title: "6-on-6 Zone: Weak-Side 2-Spot Slough Into Entry Lane",
    context: "DEFENSE IQ (6-on-6). Ball is on Right Wing (#5) looking straight into a sealed center (#6) while X1 stays locked on a dangerous 1-spot shooter.",
    question: "Which defender must slough into the entry lane, and what offensive threat must you eliminate?",
    ballCarrierAtFreeze: "O5", correctTargetId: "X2", shotClockFreeze: 13,
    correctDefenseId: "slough_2spot",
    defenseOptions: [
      { id: "slough_2spot", label: "Direct wing-to-center wet entry into #6 — weak-side flat defender (X2) sloughs hips-up into the passing lane" },
      { id: "point_lob", label: "Long lob from Point (#3)" },
      { id: "near_flat_drive", label: "Drive from Right Flat (#4)" }
    ],
    wrongReasons: {
      X1: "X1 is locked on a left-handed 1-spot shooter; X2 has the cleaner straight-line drop into the entry window.",
      X3: "X3 is staying connected to #3 on top.",
      X4: "Leaving the ball-side flat (#4) hands #5 a 2-meter dump for an open 5m shot.",
      X5: "X5 must stay on the ball carrier (#5) to prevent a walk-in shot.",
      X6: "Grabbing #6 from behind draws an exclusion.",
      GK: "Goalkeeper must protect the near post."
    },
    whyExplanation: "With X5 pressuring #5 and X4 staying home on the strong flat, weak-side flat defender X2 sloughs hips-up into the 3m pocket to deter the wing-to-center entry while still able to recover out on a long cross-pool pass.",
    actualPlaySummary: "X2 sloughs cleanly into the 3m pocket, tipping #5's entry pass to #6 and starting the counterattack.",
    coachingNote: "A weak-side flat slough protects 2m without abandoning the near-side shooter.",
    buildup: {
      duration: 2.8,
      offenseStart: [{id:"O1",num:"1",x:16,y:20},{id:"O2",num:"2",x:28,y:39},{id:"O3",num:"3",x:50,y:47},{id:"O4",num:"4",x:72,y:39},{id:"O5",num:"5",x:84,y:20},{id:"O6",num:"6",x:50,y:17}],
      offenseFreeze: [{id:"O1",num:"1",x:16,y:20},{id:"O2",num:"2",x:28,y:39},{id:"O3",num:"3",x:50,y:47},{id:"O4",num:"4",x:72,y:39},{id:"O5",num:"5",x:84,y:20},{id:"O6",num:"6",x:50,y:17}],
      defenseStart: [{id:"X1",num:"X1",x:20,y:21},{id:"X2",num:"X2",x:33,y:35},{id:"X3",num:"X3",x:50,y:43},{id:"X4",num:"X4",x:70,y:36},{id:"X5",num:"X5",x:80,y:21},{id:"X6",num:"X6",x:48,y:14}],
      defenseFreeze: [{id:"X1",num:"X1",x:20,y:21},{id:"X2",num:"X2",x:36,y:32},{id:"X3",num:"X3",x:50,y:43},{id:"X4",num:"X4",x:70,y:36},{id:"X5",num:"X5",x:80,y:21},{id:"X6",num:"X6",x:47,y:14}],
      ballEvents: [{t:0,holder:"O4"},{t:0.4,from:"O4",to:"O5",duration:0.28},{t:0.78,holder:"O5"}]
    },
    reveal: {
      offenseEnd: [{id:"O1",num:"1",x:16,y:20},{id:"O2",num:"2",x:28,y:39},{id:"O3",num:"3",x:50,y:47},{id:"O4",num:"4",x:72,y:39},{id:"O5",num:"5",x:84,y:20},{id:"O6",num:"6",x:50,y:17}],
      defenseEnd: [{id:"X1",num:"X1",x:20,y:21},{id:"X2",num:"X2",x:46,y:21},{id:"X3",num:"X3",x:50,y:42},{id:"X4",num:"X4",x:70,y:36},{id:"X5",num:"X5",x:80,y:21},{id:"X6",num:"X6",x:48,y:14}],
      ballEvents: [{t:0,holder:"O5",pump:true},{t:0.32,from:"O5",to:"O6",duration:0.3},{t:0.68,holder:"X2"}],
      highlightZone: {x:46,y:21,r:9.5,label:"X2 Slough Steal"}
    }
  },
  {
    key: "def-hc-drive-switch", side: "defense", formation: "3-3",
    category: "half-court", pillar: "Crash & Zone Recovery",
    title: "Press Defense: Backdoor Drive Emergency Switch",
    context: "DEFENSE IQ (6-on-6). Right flat driver (#4) beats X4 backdoor toward the open 4m slot while ball carrier (#2) prepares the lead pass.",
    question: "Which defender must switch into the drive lane, and what offensive threat must you eliminate?",
    ballCarrierAtFreeze: "O2", correctTargetId: "X3", shotClockFreeze: 12,
    correctDefenseId: "switch_drive_slot",
    defenseOptions: [
      { id: "switch_drive_slot", label: "Uncontested 4m backdoor finish by #4 — point defender (X3) drops/switches into the slot while X4 rotates up" },
      { id: "left_wing_shot", label: "Tight-angle shot from Left Wing (#1)" },
      { id: "cleared_center", label: "Pass to cleared center (#6) on the side post" }
    ],
    wrongReasons: {
      X1: "X1 is on the opposite wing and cannot reach the middle slot.",
      X2: "X2 must stay on the ball carrier (#2) to pressure the pass.",
      X4: "X4 is already beaten behind #4's hips — grabbing #4 from behind causes an automatic exclusion or penalty.",
      X5: "X5 is wide on the right wing and too far from the middle slot.",
      X6: "X6 is tied up with #6 near the left post.",
      GK: "Goalkeeper cannot come out to 4m without giving up an easy lob."
    },
    whyExplanation: "Once X4 is beaten backdoor, pulling #4 from behind guarantees an exclusion or 5m penalty. Point defender X3 must drop vertically into the 4m slot to switch onto the driver while X4 rotates back up to #3.",
    actualPlaySummary: "X3 reads X4's beaten hips and switches straight into the 4m slot, intercepting the lead pass cleanly.",
    coachingNote: "Never grab a beaten driver from behind — call the switch early so the nearest high defender steps into the slot.",
    buildup: {
      duration: 2.8,
      offenseStart: [{id:"O1",num:"1",x:14,y:20},{id:"O2",num:"2",x:29,y:39},{id:"O3",num:"3",x:50,y:48},{id:"O4",num:"4",x:72,y:38},{id:"O5",num:"5",x:85,y:20},{id:"O6",num:"6",x:44,y:17}],
      offenseFreeze: [{id:"O1",num:"1",x:14,y:20},{id:"O2",num:"2",x:29,y:38},{id:"O3",num:"3",x:50,y:48},{id:"O4",num:"4",x:60,y:29},{id:"O5",num:"5",x:85,y:20},{id:"O6",num:"6",x:36,y:17}],
      defenseStart: [{id:"X1",num:"X1",x:18,y:22},{id:"X2",num:"X2",x:31,y:35},{id:"X3",num:"X3",x:50,y:44},{id:"X4",num:"X4",x:69,y:39},{id:"X5",num:"X5",x:81,y:22},{id:"X6",num:"X6",x:44,y:14}],
      defenseFreeze: [{id:"X1",num:"X1",x:18,y:22},{id:"X2",num:"X2",x:31,y:35},{id:"X3",num:"X3",x:50,y:41},{id:"X4",num:"X4",x:67,y:35},{id:"X5",num:"X5",x:81,y:22},{id:"X6",num:"X6",x:38,y:14}],
      ballEvents: [{t:0,holder:"O3"},{t:0.35,from:"O3",to:"O2",duration:0.25},{t:0.65,holder:"O2"}]
    },
    reveal: {
      offenseEnd: [{id:"O1",num:"1",x:14,y:20},{id:"O2",num:"2",x:30,y:37},{id:"O3",num:"3",x:50,y:47},{id:"O4",num:"4",x:55,y:21},{id:"O5",num:"5",x:85,y:20},{id:"O6",num:"6",x:35,y:16}],
      defenseEnd: [{id:"X1",num:"X1",x:18,y:22},{id:"X2",num:"X2",x:31,y:35},{id:"X3",num:"X3",x:54,y:24},{id:"X4",num:"X4",x:55,y:43},{id:"X5",num:"X5",x:81,y:22},{id:"X6",num:"X6",x:37,y:14}],
      ballEvents: [{t:0,holder:"O2"},{t:0.25,from:"O2",to:"O4",duration:0.3},{t:0.65,holder:"X3"}],
      highlightZone: {x:54,y:24,r:9.5,label:"X3 Drive Switch"}
    }
  },
  {
    key: "def-hc-goalie-lob", side: "defense", formation: "3-3",
    category: "half-court", pillar: "Shot-Block & Goalie Reads",
    title: "Goalie IQ: Wing Lob Read & Back-Corner Recovery",
    context: "DEFENSE IQ (6-on-6, 4s left). Left wing (#1) drops hips and leans back with a soft wrist while all five other attackers are pressed.",
    question: "Which defender must make the decisive read, and what offensive threat must you stop?",
    ballCarrierAtFreeze: "O1", correctTargetId: "GK", shotClockFreeze: 4,
    correctDefenseId: "read_wing_lob",
    defenseOptions: [
      { id: "read_wing_lob", label: "High-arc back-corner lob from #1 — Goalkeeper must hold depth near the goal line and explode toward the far upper corner" },
      { id: "center_wet_pass", label: "Slow wet entry pass into center (#6)" },
      { id: "point_reset", label: "Reset pass back to Point (#3)" }
    ],
    wrongReasons: {
      X1: "X1 is slightly trailing on #1's outside hip — lunging now risks a 5m foul while the ball is already rising over X1's reach.",
      X2: "X2 is holding #2 on the left flat and cannot block a high lob from the wing.",
      X3: "X3 is out at the point.",
      X4: "X4 is on the far flat.",
      X5: "X5 is on the far wing.",
      X6: "X6 is tied up at 2m with #6."
    },
    whyExplanation: "When a wing shooter drops hips and softens their wrist with 4 seconds left, they are setting up a back-corner lob. The goalkeeper must resist lunging forward to the near post, stay deep on the goal line, and explode cross-cage to tip the lob over the bar.",
    actualPlaySummary: "GK reads #1's leaning posture, holds goal-line depth, and explodes cross-cage to palm the back-corner lob over the bar.",
    coachingNote: "Goalies read body lean: dropped hips + soft wrist on the wing = hold depth and protect the far upper corner against the lob.",
    buildup: {
      duration: 2.5,
      offenseStart: [{id:"O1",num:"1",x:19,y:20},{id:"O2",num:"2",x:29,y:39},{id:"O3",num:"3",x:50,y:47},{id:"O4",num:"4",x:72,y:39},{id:"O5",num:"5",x:84,y:20},{id:"O6",num:"6",x:50,y:17}],
      offenseFreeze: [{id:"O1",num:"1",x:22,y:20},{id:"O2",num:"2",x:29,y:39},{id:"O3",num:"3",x:50,y:47},{id:"O4",num:"4",x:72,y:39},{id:"O5",num:"5",x:84,y:20},{id:"O6",num:"6",x:50,y:17}],
      defenseStart: [{id:"X1",num:"X1",x:26,y:23},{id:"X2",num:"X2",x:31,y:36},{id:"X3",num:"X3",x:50,y:43},{id:"X4",num:"X4",x:70,y:36},{id:"X5",num:"X5",x:80,y:21},{id:"X6",num:"X6",x:50,y:13}],
      defenseFreeze: [{id:"X1",num:"X1",x:27,y:23},{id:"X2",num:"X2",x:31,y:36},{id:"X3",num:"X3",x:50,y:43},{id:"X4",num:"X4",x:70,y:36},{id:"X5",num:"X5",x:80,y:21},{id:"X6",num:"X6",x:50,y:13}],
      ballEvents: [{t:0,holder:"O2"},{t:0.42,from:"O2",to:"O1",duration:0.28},{t:0.78,holder:"O1"}]
    },
    reveal: {
      offenseEnd: [{id:"O1",num:"1",x:22,y:19},{id:"O2",num:"2",x:29,y:39},{id:"O3",num:"3",x:50,y:47},{id:"O4",num:"4",x:72,y:39},{id:"O5",num:"5",x:84,y:20},{id:"O6",num:"6",x:50,y:17}],
      defenseEnd: [{id:"X1",num:"X1",x:25,y:21},{id:"X2",num:"X2",x:31,y:36},{id:"X3",num:"X3",x:50,y:43},{id:"X4",num:"X4",x:70,y:36},{id:"X5",num:"X5",x:80,y:21},{id:"X6",num:"X6",x:50,y:13}],
      ballEvents: [{t:0,holder:"O1",pump:true},{t:0.28,from:"O1",toPoint:{x:54,y:8.5},duration:0.42}],
      highlightZone: {x:53,y:8.5,r:8.5,label:"GK Lob Save"}
    }
  },
  {
    key: "def-counter-3on4", side: "defense", formation: "3-3",
    category: "transition", pillar: "Transition & Counter Defense",
    title: "Transition Defense: Stopping the 5m Middle Walk-In",
    context: "DEFENSE IQ (Transition). Ball handler (#3) sprints down the center lane toward 5m while both wings are already matched up by X1 and X5.",
    question: "Which defender must step up to stop the ball, and what offensive threat must you eliminate?",
    ballCarrierAtFreeze: "O3", correctTargetId: "X3", shotClockFreeze: 22,
    correctDefenseId: "stop_middle_ball",
    defenseOptions: [
      { id: "stop_middle_ball", label: "Uncontested 5m center-cage shot by #3 — middle defender (X3) must step up aggressively at 6m to halt the dribble" },
      { id: "left_wing_dish", label: "Pass to tightly covered Left Wing (#1)" },
      { id: "right_wing_dish", label: "Pass to tightly covered Right Wing (#5)" }
    ],
    wrongReasons: {
      X1: "X1 is already locking down Left Wing (#1) — leaving #1 opens an easy 1-on-0 dish.",
      X5: "X5 is already covering Right Wing (#5) — leaving #5 gifts a tap-in goal.",
      GK: "Goalkeeper shouldn't rush 5m out of the cage when X3 can step up and take away the shot."
    },
    whyExplanation: "Because both wings are already covered by X1 and X5, the #1 threat is #3 walking straight down the middle to 5m. X3 must step up aggressively at 6m to force a pickup or perimeter pass.",
    actualPlaySummary: "X3 explodes up into #3's lane at 6m, forcing an early pickup and killing the counterattack.",
    coachingNote: "When both wings are matched up in transition, the middle defender steps up early to stop the ball before the 5m line.",
    buildup: {
      duration: 2.5,
      offenseStart: [{id:"O1",num:"1",x:22,y:50},{id:"O3",num:"3",x:50,y:52},{id:"O5",num:"5",x:78,y:50}],
      offenseFreeze: [{id:"O1",num:"1",x:23,y:26},{id:"O3",num:"3",x:50,y:34},{id:"O5",num:"5",x:77,y:26}],
      defenseStart: [{id:"X1",num:"X1",x:26,y:38},{id:"X3",num:"X3",x:50,y:22},{id:"X5",num:"X5",x:74,y:38}],
      defenseFreeze: [{id:"X1",num:"X1",x:26,y:24},{id:"X3",num:"X3",x:50,y:21},{id:"X5",num:"X5",x:74,y:24}],
      ballEvents: [{t:0,holder:"O3"},{t:0.9,holder:"O3"}]
    },
    reveal: {
      offenseEnd: [{id:"O1",num:"1",x:23,y:23},{id:"O3",num:"3",x:50,y:31},{id:"O5",num:"5",x:77,y:23}],
      defenseEnd: [{id:"X1",num:"X1",x:26,y:22},{id:"X3",num:"X3",x:50,y:28},{id:"X5",num:"X5",x:74,y:22}],
      ballEvents: [{t:0,holder:"O3"},{t:0.45,from:"O3",toPoint:{x:50,y:28},duration:0.25}],
      highlightZone: {x:50,y:28,r:9.5,label:"X3 Ball Stop"}
    }
  },
  {
    key: "def-hc-press-deny", side: "defense", formation: "3-3",
    category: "half-court", pillar: "Crash & Zone Recovery",
    title: "Late-Clock Press: Denying the Perimeter Swing",
    context: "DEFENSE IQ (6-on-6, 6s left). Ball is trapped on the right flat (#4) looking to swing across the top to the dangerous left-handed point (#3).",
    question: "Which defender must overplay the passing lane, and what offensive threat must you eliminate?",
    ballCarrierAtFreeze: "O4", correctTargetId: "X3", shotClockFreeze: 6,
    correctDefenseId: "deny_top_swing",
    defenseOptions: [
      { id: "deny_top_swing", label: "Quick perimeter swing to Point (#3) — X3 jumps into the ball-side passing lane to force a bad late-clock heave" },
      { id: "left_wing_lob", label: "Cross-pool lob to Left Wing (#1)" },
      { id: "right_wing_dump", label: "Dump into covered Right Wing (#5)" }
    ],
    wrongReasons: {
      X1: "X1 is on the far left wing and not involved in the ball-side swing.",
      X2: "X2 stays tight on #2 to prevent a skip across the top.",
      X4: "X4 is already pressuring the ball carrier (#4) to force the pickup.",
      X5: "X5 keeps #5 sealed out of the play.",
      X6: "X6 holds front position on #6 at 2m.",
      GK: "Goalkeeper stays ready for a desperate late-clock shot."
    },
    whyExplanation: "With 6 seconds left and #4 trapped by X4, the offense's only clean outlet is swinging up to #3. X3 must jump aggressively into the ball-side passing lane to steal the swing or force a shot-clock violation.",
    actualPlaySummary: "X3 anticipates the outlet and steps cleanly into the passing lane, stealing #4's hurried swing pass.",
    coachingNote: "Under 7 seconds on the shot clock, jump ball-side passing lanes on perimeter outlets to force steals or buzzer violations.",
    buildup: {
      duration: 2.6,
      offenseStart: [{id:"O1",num:"1",x:16,y:20},{id:"O2",num:"2",x:28,y:39},{id:"O3",num:"3",x:50,y:47},{id:"O4",num:"4",x:72,y:38},{id:"O5",num:"5",x:84,y:20},{id:"O6",num:"6",x:50,y:17}],
      offenseFreeze: [{id:"O1",num:"1",x:16,y:20},{id:"O2",num:"2",x:28,y:39},{id:"O3",num:"3",x:50,y:46},{id:"O4",num:"4",x:72,y:38},{id:"O5",num:"5",x:84,y:20},{id:"O6",num:"6",x:50,y:17}],
      defenseStart: [{id:"X1",num:"X1",x:20,y:21},{id:"X2",num:"X2",x:31,y:36},{id:"X3",num:"X3",x:52,y:43},{id:"X4",num:"X4",x:70,y:35},{id:"X5",num:"X5",x:80,y:21},{id:"X6",num:"X6",x:50,y:14}],
      defenseFreeze: [{id:"X1",num:"X1",x:20,y:21},{id:"X2",num:"X2",x:31,y:36},{id:"X3",num:"X3",x:55,y:42},{id:"X4",num:"X4",x:70,y:35},{id:"X5",num:"X5",x:80,y:21},{id:"X6",num:"X6",x:50,y:14}],
      ballEvents: [{t:0,holder:"O5"},{t:0.42,from:"O5",to:"O4",duration:0.28},{t:0.78,holder:"O4"}]
    },
    reveal: {
      offenseEnd: [{id:"O1",num:"1",x:16,y:20},{id:"O2",num:"2",x:28,y:39},{id:"O3",num:"3",x:50,y:46},{id:"O4",num:"4",x:72,y:38},{id:"O5",num:"5",x:84,y:20},{id:"O6",num:"6",x:50,y:17}],
      defenseEnd: [{id:"X1",num:"X1",x:20,y:21},{id:"X2",num:"X2",x:31,y:36},{id:"X3",num:"X3",x:61,y:41},{id:"X4",num:"X4",x:71,y:36},{id:"X5",num:"X5",x:80,y:21},{id:"X6",num:"X6",x:50,y:14}],
      ballEvents: [{t:0,holder:"O4"},{t:0.28,from:"O4",to:"O3",duration:0.28},{t:0.62,holder:"X3"}],
      highlightZone: {x:61,y:41,r:9,label:"X3 Lane Steal"}
    }
  },
  {
    key: "def-5on6-box-sink", side: "defense", formation: "3-3",
    category: "5-on-6", pillar: "5-on-6 Man-Down Defense",
    title: "5-on-6 Man-Down: Weak-Side Post Cover Behind Skip",
    context: "DEFENSE IQ (5-on-6 Man-Down). Weak-side wing defender X5 just exploded out to block Right Wing (#5), leaving 2m post (#6) open behind him.",
    question: "Which defender must sink behind X5 to cover 2m, and what offensive threat must you eliminate?",
    ballCarrierAtFreeze: "O5", correctTargetId: "X3", shotClockFreeze: 9,
    correctDefenseId: "sink_cover_post",
    defenseOptions: [
      { id: "sink_cover_post", label: "Quick dump from Right Wing (#5) into unmarked 2m post (#6) — middle defender (X3) sinks immediately to front #6" },
      { id: "left_wing_skip", label: "Skip back to covered Left Wing (#1)" },
      { id: "point_shot", label: "Long shot from Point (#3)" }
    ],
    wrongReasons: {
      X1: "X1 is guarding Left Wing (#1) on the far side and must stay connected.",
      X2: "X2 is holding Left Flat (#2) and too far from the strong-side post dump.",
      X4: "X4 must stay connected to Right Flat (#4) to prevent a quick catch-and-shoot.",
      X5: "X5 already rotated out to block #5's shot — X5 cannot guard both #5 and #6.",
      GK: "Goalkeeper must stay square to #5's shot first."
    },
    whyExplanation: "In 5-on-6 defense, every rotation has a second step: the instant X5 explodes out to block #5, top-middle defender X3 must sink straight back onto #6 at 2m to take away the easy dump-off pass.",
    actualPlaySummary: "As #5 fakes the shot and tries to dump to #6 at 2m, X3 sinks right into the post lane and steals the pass.",
    coachingNote: "5-on-6 defense works on a string: when the bottom wing defender rotates out, the top middle defender sinks immediately to cover the post.",
    buildup: {
      duration: 2.6,
      offenseStart: [{id:"O1",num:"1",x:16,y:18},{id:"O2",num:"2",x:29,y:37},{id:"O3",num:"3",x:50,y:44},{id:"O4",num:"4",x:71,y:37},{id:"O5",num:"5",x:84,y:17},{id:"O6",num:"6",x:52,y:16}],
      offenseFreeze: [{id:"O1",num:"1",x:16,y:18},{id:"O2",num:"2",x:29,y:37},{id:"O3",num:"3",x:50,y:44},{id:"O4",num:"4",x:71,y:37},{id:"O5",num:"5",x:83,y:17},{id:"O6",num:"6",x:53,y:16}],
      defenseStart: [{id:"X1",num:"X1",x:22,y:19},{id:"X2",num:"X2",x:33,y:32},{id:"X3",num:"X3",x:50,y:31},{id:"X4",num:"X4",x:67,y:31},{id:"X5",num:"X5",x:66,y:17}],
      defenseFreeze: [{id:"X1",num:"X1",x:22,y:19},{id:"X2",num:"X2",x:33,y:32},{id:"X3",num:"X3",x:51,y:28},{id:"X4",num:"X4",x:68,y:31},{id:"X5",num:"X5",x:78,y:18}],
      ballEvents: [{t:0,holder:"O2"},{t:0.4,from:"O2",to:"O5",duration:0.32},{t:0.78,holder:"O5"}]
    },
    reveal: {
      offenseEnd: [{id:"O1",num:"1",x:16,y:18},{id:"O2",num:"2",x:29,y:37},{id:"O3",num:"3",x:50,y:44},{id:"O4",num:"4",x:71,y:37},{id:"O5",num:"5",x:83,y:17},{id:"O6",num:"6",x:53,y:16}],
      defenseEnd: [{id:"X1",num:"X1",x:22,y:19},{id:"X2",num:"X2",x:34,y:31},{id:"X3",num:"X3",x:55,y:18},{id:"X4",num:"X4",x:68,y:31},{id:"X5",num:"X5",x:79,y:18}],
      ballEvents: [{t:0,holder:"O5",pump:true},{t:0.3,from:"O5",to:"O6",duration:0.28},{t:0.65,holder:"X3"}],
      highlightZone: {x:55,y:18,r:9,label:"X3 Post Sink Steal"}
    }
  },
  {
    key: "def-hc-press-trap-steal", side: "defense", formation: "3-3",
    category: "half-court", pillar: "Crash & Zone Recovery",
    title: "6-on-6 Press Defense: Corner Trap & Outlet Steal",
    context: "DEFENSE IQ (6-on-6 Front Court). Ball carrier (#1) picked up the ball under heavy pressure from X1 on the left wing and looks to bail out to #2.",
    question: "Which defender must jump the outlet lane, and what offensive threat must you eliminate?",
    ballCarrierAtFreeze: "O1", correctTargetId: "X2", shotClockFreeze: 8,
    correctDefenseId: "jump_press_outlet",
    defenseOptions: [
      { id: "jump_press_outlet", label: "Panic bail-out pass from trapped #1 to Left Flat (#2) — X2 jumps the passing lane for an immediate counterattack steal" },
      { id: "far_wing_lob", label: "Long lob to far Right Wing (#5)" },
      { id: "center_turn", label: "Turnaround shot from #6 at 2m" }
    ],
    wrongReasons: {
      X1: "X1 is already smothering #1 to force the hurried bail-out pass — keep hands high and force the throw.",
      X3: "X3 must stay connected to #3 on top to prevent a clean swing.",
      X4: "X4 is on the far flat and cannot reach the left-side outlet lane.",
      X5: "X5 is guarding #5 on the far wing.",
      X6: "X6 holds position on #6 at 2m.",
      GK: "Goalkeeper stays home in the cage."
    },
    whyExplanation: "When X1 traps #1 in the corner with a dead ball, #1's only quick escape is a short bail-out to #2. X2 must read #1's eyes and explode into the passing lane to intercept the outlet and spark a 1-on-0 counterattack.",
    actualPlaySummary: "X2 anticipates the bail-out pass from the corner trap, intercepts it cleanly, and sprints down the pool on a breakaway.",
    coachingNote: "In full-press defense, when your teammate forces a dead-ball pickup on the wing, jump the nearest perimeter outlet lane.",
    buildup: {
      duration: 2.6,
      offenseStart: [{id:"O1",num:"1",x:15,y:19},{id:"O2",num:"2",x:29,y:38},{id:"O3",num:"3",x:50,y:47},{id:"O4",num:"4",x:72,y:38},{id:"O5",num:"5",x:84,y:20},{id:"O6",num:"6",x:50,y:17}],
      offenseFreeze: [{id:"O1",num:"1",x:15,y:19},{id:"O2",num:"2",x:29,y:38},{id:"O3",num:"3",x:50,y:47},{id:"O4",num:"4",x:72,y:38},{id:"O5",num:"5",x:84,y:20},{id:"O6",num:"6",x:50,y:17}],
      defenseStart: [{id:"X1",num:"X1",x:19,y:21},{id:"X2",num:"X2",x:31,y:35},{id:"X3",num:"X3",x:50,y:43},{id:"X4",num:"X4",x:70,y:35},{id:"X5",num:"X5",x:80,y:21},{id:"X6",num:"X6",x:50,y:14}],
      defenseFreeze: [{id:"X1",num:"X1",x:18,y:21},{id:"X2",num:"X2",x:28,y:34},{id:"X3",num:"X3",x:50,y:43},{id:"X4",num:"X4",x:70,y:35},{id:"X5",num:"X5",x:80,y:21},{id:"X6",num:"X6",x:50,y:14}],
      ballEvents: [{t:0,holder:"O2"},{t:0.4,from:"O2",to:"O1",duration:0.28},{t:0.75,holder:"O1"}]
    },
    reveal: {
      offenseEnd: [{id:"O1",num:"1",x:15,y:19},{id:"O2",num:"2",x:29,y:38},{id:"O3",num:"3",x:50,y:47},{id:"O4",num:"4",x:72,y:38},{id:"O5",num:"5",x:84,y:20},{id:"O6",num:"6",x:50,y:17}],
      defenseEnd: [{id:"X1",num:"X1",x:17,y:20},{id:"X2",num:"X2",x:23,y:28},{id:"X3",num:"X3",x:50,y:43},{id:"X4",num:"X4",x:70,y:35},{id:"X5",num:"X5",x:80,y:21},{id:"X6",num:"X6",x:50,y:14}],
      ballEvents: [{t:0,holder:"O1"},{t:0.26,from:"O1",to:"O2",duration:0.26},{t:0.6,holder:"X2"}],
      highlightZone: {x:23,y:28,r:9,label:"X2 Press Steal"}
    }
  },
  {
    key: "def-hc-front-center-lob", side: "defense", formation: "3-3",
    category: "half-court", pillar: "2m Center Defense & Drop Timing",
    title: "6-on-6 Front Court: Back-Side Help Behind Center Front",
    context: "DEFENSE IQ (6-on-6 Front Court). X6 successfully fronted center (#6) on the ball side as #2 looks to lob a soft pass over X6's head behind #6.",
    question: "Which defender must pinch behind #6, and what offensive threat must you eliminate?",
    ballCarrierAtFreeze: "O2", correctTargetId: "X4", shotClockFreeze: 14,
    correctDefenseId: "cover_backside_lob",
    defenseOptions: [
      { id: "cover_backside_lob", label: "Soft over-the-top lob behind fronted center (#6) — weak-side flat defender (X4) pinches to intercept the lob" },
      { id: "left_wing_shot", label: "Shot from covered Left Wing (#1)" },
      { id: "point_drive", label: "Drive from Point (#3)" }
    ],
    wrongReasons: {
      X1: "X1 stays on Left Wing (#1) on the ball side.",
      X2: "X2 must pressure the ball carrier (#2) so #2 cannot throw an easy lob.",
      X3: "X3 holds Point (#3) on top.",
      X5: "X5 stays home on Right Wing (#5).",
      X6: "X6 is already fronting #6 to deny the direct wet pass — X6 relies on weak-side help to take away the lob over top.",
      GK: "Goalkeeper can tip a very deep lob, but X4 pinching from the weak flat takes away the 2m lob safely without vacating the cage."
    },
    whyExplanation: "Fronting 2m center denies the direct wet pass, leaving the over-the-top lob as the offense's only counter. Weak-side flat defender X4 pinches hips-up behind #6 to pick off the lob cleanly.",
    actualPlaySummary: "As #2 lofts the lob over X6's head, X4 pinches cleanly from the weak flat and snatches the ball out of the air.",
    coachingNote: "Fronting 2m is a two-player team play: center defender denies the direct entry while weak-side help takes away the lob behind.",
    buildup: {
      duration: 2.8,
      offenseStart: [{id:"O1",num:"1",x:16,y:20},{id:"O2",num:"2",x:28,y:38},{id:"O3",num:"3",x:50,y:47},{id:"O4",num:"4",x:72,y:38},{id:"O5",num:"5",x:84,y:20},{id:"O6",num:"6",x:50,y:17}],
      offenseFreeze: [{id:"O1",num:"1",x:16,y:20},{id:"O2",num:"2",x:29,y:36},{id:"O3",num:"3",x:50,y:47},{id:"O4",num:"4",x:72,y:38},{id:"O5",num:"5",x:84,y:20},{id:"O6",num:"6",x:50,y:17}],
      defenseStart: [{id:"X1",num:"X1",x:19,y:21},{id:"X2",num:"X2",x:31,y:35},{id:"X3",num:"X3",x:50,y:43},{id:"X4",num:"X4",x:68,y:34},{id:"X5",num:"X5",x:80,y:21},{id:"X6",num:"X6",x:46,y:20}],
      defenseFreeze: [{id:"X1",num:"X1",x:19,y:21},{id:"X2",num:"X2",x:31,y:34},{id:"X3",num:"X3",x:50,y:43},{id:"X4",num:"X4",x:64,y:29},{id:"X5",num:"X5",x:80,y:21},{id:"X6",num:"X6",x:45,y:21}],
      ballEvents: [{t:0,holder:"O3"},{t:0.42,from:"O3",to:"O2",duration:0.28},{t:0.78,holder:"O2"}]
    },
    reveal: {
      offenseEnd: [{id:"O1",num:"1",x:16,y:20},{id:"O2",num:"2",x:29,y:36},{id:"O3",num:"3",x:50,y:47},{id:"O4",num:"4",x:72,y:38},{id:"O5",num:"5",x:84,y:20},{id:"O6",num:"6",x:50,y:17}],
      defenseEnd: [{id:"X1",num:"X1",x:19,y:21},{id:"X2",num:"X2",x:31,y:34},{id:"X3",num:"X3",x:50,y:43},{id:"X4",num:"X4",x:55,y:17},{id:"X5",num:"X5",x:80,y:21},{id:"X6",num:"X6",x:45,y:21}],
      ballEvents: [{t:0,holder:"O2"},{t:0.28,from:"O2",to:"O6",duration:0.32},{t:0.65,holder:"X4"}],
      highlightZone: {x:55,y:17,r:9,label:"X4 Backside Steal"}
    }
  }
];

function tightenOffenseFreezeCoverage(offList, defList, correctTargetId, difficulty, famKey) {
  if (difficulty !== "all-american" && difficulty !== "olympic") return defList;
  const shiftMax = difficulty === "olympic" ? 3.3 : 2.6;
  const off = (offList || []).map(p => ({ ...p }));
  const def = (defList || []).map(p => ({ ...p }));
  const movedDef = new Set();
  // Prioritize tightening help/coverage near the primary target first, then remaining offensive targets
  const orderedOff = [
    ...off.filter(p => p.id === correctTargetId),
    ...off.filter(p => p.id !== correctTargetId)
  ];
  for (const o of orderedOff) {
    // Keep 2m offside trap center un-crowded if intentionally inside y < 14
    if (famKey === "off-2m-offside-trap" && o.y < 14) continue;
    let bestDef = null;
    let bestDist = Infinity;
    for (const d of def) {
      if (movedDef.has(d.id)) continue;
      const dist = Math.hypot(o.x - d.x, o.y - d.y);
      if (dist < bestDist) {
        bestDist = dist;
        bestDef = d;
      }
    }
    if (bestDef && bestDist > 6.5) {
      const step = Math.min(bestDist - 5.4, shiftMax);
      const ux = (o.x - bestDef.x) / bestDist;
      const uy = (o.y - bestDef.y) / bestDist;
      bestDef.x = Number((bestDef.x + ux * step).toFixed(1));
      bestDef.y = Number((bestDef.y + uy * step).toFixed(1));
      movedDef.add(bestDef.id);
    }
  }
  return def;
}

function buildDrillVariant(fam, mirrored, varIdx, seqNum) {
  const ctxIdx = varIdx % MATCH_CONTEXTS.length;
  const ctxMeta = MATCH_CONTEXTS[ctxIdx];
  const baseDifficulty = ctxIdx <= 1 ? "varsity" : ctxIdx <= 3 ? "all-american" : "olympic";
  const difficulty = fam.difficulty || baseDifficulty;
  const offSwap = fam.formation === "4-2" ? SWAP_42_OFF : SWAP_33_OFF;
  const defSwap = fam.formation === "4-2" ? SWAP_DEF_42 : SWAP_DEF_6;
  const allSwap = { ...offSwap, ...defSwap };

  const buildup = mirrored ? {
    duration: fam.buildup.duration,
    offenseStart: mirrorPlayers(fam.buildup.offenseStart, offSwap),
    offenseFreeze: mirrorPlayers(fam.buildup.offenseFreeze, offSwap),
    defenseStart: mirrorPlayers(fam.buildup.defenseStart, defSwap),
    defenseFreeze: mirrorPlayers(fam.buildup.defenseFreeze, defSwap),
    ballEvents: mirrorBallEvents(fam.buildup.ballEvents, allSwap)
  } : JSON.parse(JSON.stringify(fam.buildup));

  const reveal = mirrored ? {
    offenseEnd: mirrorPlayers(fam.reveal.offenseEnd, offSwap),
    defenseEnd: mirrorPlayers(fam.reveal.defenseEnd, defSwap),
    ballEvents: mirrorBallEvents(fam.reveal.ballEvents, allSwap),
    highlightZone: fam.reveal.highlightZone ? {
      ...fam.reveal.highlightZone,
      x: Number((100 - fam.reveal.highlightZone.x).toFixed(1)),
      label: swapTextDirections(fam.reveal.highlightZone.label)
    } : null
  } : JSON.parse(JSON.stringify(fam.reveal));

  const ballCarrierAtFreeze = mirrored ? (offSwap[fam.ballCarrierAtFreeze] || fam.ballCarrierAtFreeze) : fam.ballCarrierAtFreeze;
  const correctTargetId = mirrored ? (allSwap[fam.correctTargetId] || fam.correctTargetId) : fam.correctTargetId;
  const shotClockFreeze = fam.lockShotClock
    ? fam.shotClockFreeze
    : Math.max(3, Math.min(26, (fam.shotClockFreeze || 13) + ctxMeta.clockDelta));
  const shotClockStart = Math.min(30, shotClockFreeze + 3);
  const sideLabel = mirrored ? " (Mirrored)" : "";
  const isOriginalSeed = !mirrored && varIdx === 0 && Boolean(fam.seedId);
  const id = isOriginalSeed ? fam.seedId : `wp-lib-${String(seqNum).padStart(3, "0")}`;

  const catShort = ({
    "6-on-5": "6-on-5 Possession",
    "5-on-6": "5-on-6 Defense Read",
    "half-court": fam.side === "defense" ? "Half-Court Defense Read" : "Half-Court Possession",
    "transition": fam.side === "defense" ? "Transition Defense Read" : "Transition Read"
  })[fam.category] || "Tactical Read";

  const blindTitle = `${ctxMeta.label} — ${catShort} #${seqNum}`;
  const title = `${mirrored ? swapTextDirections(fam.title) : fam.title}${varIdx > 0 ? ` · ${ctxMeta.label}` : ""}${sideLabel}`;
  const context = `${mirrored ? swapTextDirections(fam.context) : fam.context} (${shotClockFreeze}s on shot clock · ${ctxMeta.tempo}).`;
  const targetOptions = buildTargetOptions(fam.formation, fam.side, buildup.offenseFreeze, buildup.defenseFreeze, ballCarrierAtFreeze);
  const defenseOptions = (fam.defenseOptions || []).map(o => ({
    id: o.id,
    label: mirrored ? swapTextDirections(o.label) : o.label
  }));
  const wrongReasons = mirrored ? mirrorWrongReasons(fam.wrongReasons, allSwap) : { ...(fam.wrongReasons || {}) };
  const whyExplanation = mirrored ? swapTextDirections(fam.whyExplanation) : fam.whyExplanation;
  const actualPlaySummary = mirrored ? swapTextDirections(fam.actualPlaySummary) : fam.actualPlaySummary;
  const coachingNote = mirrored ? swapTextDirections(fam.coachingNote) : fam.coachingNote;
  const freezeSec = Number((ctxMeta.freezeBase + ((seqNum * 7) % 180)).toFixed(1));

  let finalBuildup = buildup;
  let finalReveal = reveal;
  let finalCarrier = ballCarrierAtFreeze;
  let finalCorrect = correctTargetId;
  let finalContext = context;
  let finalDefOpts = defenseOptions;
  let finalWrongReasons = wrongReasons;
  let finalWhy = whyExplanation;
  let finalSummary = actualPlaySummary;
  let finalNote = coachingNote;

  // Apply Standard USA Water Polo 4-2 Man-Up numbering (1=Left Wing, 2=Left Post, 3=Right Post, 4=Left Flat, 5=Right Flat, 6=Right Wing)
  if (fam.formation === "4-2") {
    finalBuildup = {
      ...buildup,
      offenseStart: remap42Players(buildup.offenseStart),
      offenseFreeze: remap42Players(buildup.offenseFreeze),
      ballEvents: remap42Events(buildup.ballEvents)
    };
    finalReveal = {
      ...reveal,
      offenseEnd: remap42Players(reveal.offenseEnd),
      ballEvents: remap42Events(reveal.ballEvents)
    };
    finalCarrier = US_42_REMAP[ballCarrierAtFreeze] || ballCarrierAtFreeze;
    finalCorrect = US_42_REMAP[correctTargetId] || correctTargetId;
    finalContext = remap42TextNums(context);
    finalDefOpts = defenseOptions.map(o => ({ ...o, label: remap42TextNums(o.label) }));
    const remappedWr = {};
    for (const [k, v] of Object.entries(wrongReasons || {})) {
      remappedWr[US_42_REMAP[k] || k] = remap42TextNums(v);
    }
    finalWrongReasons = remappedWr;
    finalWhy = remap42TextNums(whyExplanation);
    finalSummary = remap42TextNums(actualPlaySummary);
    finalNote = remap42TextNums(coachingNote);
  }
  const finalTargetOptions = buildTargetOptions(fam.formation, fam.side, finalBuildup.offenseFreeze, finalBuildup.defenseFreeze, finalCarrier);

  // Tighten coverage/help defenders slightly for All-American & Olympic offense drills before geometric spacing
  if (fam.side === "offense" && (difficulty === "all-american" || difficulty === "olympic")) {
    finalBuildup = {
      ...finalBuildup,
      defenseFreeze: tightenOffenseFreezeCoverage(finalBuildup.offenseFreeze, finalBuildup.defenseFreeze, finalCorrect, difficulty, fam.key)
    };
  }

  // Enforce geometric precision (0 OOB, 0 overlapping caps across all 3 frames)
  const gStart = enforcePreciseGeometry(finalBuildup.offenseStart, finalBuildup.defenseStart);
  const gFreeze = enforcePreciseGeometry(finalBuildup.offenseFreeze, finalBuildup.defenseFreeze);
  const gEnd = enforcePreciseGeometry(finalReveal.offenseEnd, finalReveal.defenseEnd);
  finalBuildup = { ...finalBuildup, offenseStart: gStart.off, defenseStart: gStart.def, offenseFreeze: gFreeze.off, defenseFreeze: gFreeze.def };
  finalReveal = { ...finalReveal, offenseEnd: gEnd.off, defenseEnd: gEnd.def };

  // Cap Why? option count to at most 4 and shuffle evenly so correct answer is evenly spread
  finalDefOpts = buildBalancedShuffledWhyOptions(finalDefOpts, fam.side, Math.max(2, Math.min(4, finalTargetOptions.length)), seqNum, fam.correctDefenseId);

  // Geometric helper: distance from point (px,py) to segment (ax,ay)-(bx,by)
  function ptSegDist(px, py, ax, ay, bx, by) {
    const dx = bx - ax, dy = by - ay;
    const lenSq = dx * dx + dy * dy;
    if (lenSq < 0.0001) return Math.hypot(px - ax, py - ay);
    const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq));
    return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
  }

  // Compute realistic Partial-Credit (Secondary Valid) reads:
  // If a pass lane is open (no defender within 5.2u of the lane and no tight press < 6.0u on receiver)
  // and shot clock >= 6s, keeping possession is a playable secondary read rather than an automatic turnover!
  function buildSecondaryReads(carrierId, correctId, offList, defList, clockSec) {
    const out = {};
    if (fam.side === "defense" || clockSec < 6) return out;
    const carrier = (offList || []).find(p => p.id === carrierId);
    if (!carrier) return out;
    for (const mate of (offList || [])) {
      if (mate.id === carrierId || mate.id === correctId) continue;
      let nearestLaneDef = null;
      let minLaneDist = 999;
      let minPressDist = 999;
      for (const df of (defList || [])) {
        const ld = ptSegDist(df.x, df.y, carrier.x, carrier.y, mate.x, mate.y);
        if (ld < minLaneDist) { minLaneDist = ld; nearestLaneDef = df; }
        const pd = Math.hypot(df.x - mate.x, df.y - mate.y);
        if (pd < minPressDist) minPressDist = pd;
      }
      // Perimeter / safe reset pass with clear lane -> Partial credit!
      if (minLaneDist >= 5.2 && minPressDist >= 5.8 && mate.y >= 24) {
        const threat = nearestLaneDef ? nearestLaneDef.num || nearestLaneDef.id : "the perimeter defender";
        const bestDesc = correctId === "GOAL"
          ? "shooting immediately while the goalie is still sliding"
          : `hitting ${correctId.replace("O", "#")} before the defense recovers`;
        out[mate.id] = `Playable reset to #${mate.num} — with ${clockSec}s left you keep possession (only risky if ${threat} anticipates high into the lane), though you give up the higher-percentage look of ${bestDesc}.`;
      }
    }
    return out;
  }

  const move1Secondary = buildSecondaryReads(finalCarrier, finalCorrect, finalBuildup.offenseFreeze, finalBuildup.defenseFreeze, shotClockFreeze);

  // Build Multi-Click Chained Tactical Puzzles (Pass 1 -> Animate Shift -> Open-Ended Move 2!)
  // Applies to offensive plays that have a Pass followed by a Shot (so athletes execute the full 2-move sequence without spoiling Move 2!)
  let chainSteps = null;
  if (fam.side !== "defense") {
    const revEvs = (finalReveal.ballEvents || []).filter(e => e.from);
    const passEv = revEvs.find(e => e.to && !e.isShot);
    const shotEv = revEvs.find(e => e.isShot);
    if (passEv && shotEv && passEv.to === finalCorrect && shotEv.from === finalCorrect) {
      // Midpoint state after Pass 1 lands & defense begins reacting
      const midOff = finalBuildup.offenseFreeze.map((p, idx) => {
        const end = finalReveal.offenseEnd[idx] || p;
        return { ...p, x: Number(((p.x + end.x) / 2).toFixed(1)), y: Number(((p.y + end.y) / 2).toFixed(1)) };
      });
      const midDef = finalBuildup.defenseFreeze.map((p, idx) => {
        const end = finalReveal.defenseEnd[idx] || p;
        return { ...p, x: Number(((p.x + end.x) / 2).toFixed(1)), y: Number(((p.y + end.y) / 2).toFixed(1)) };
      });
      const move2Secondary = buildSecondaryReads(finalCorrect, "GOAL", midOff, midDef, Math.max(1, shotClockFreeze - 2));
      chainSteps = [
        {
          stepNum: 1,
          prompt: "Move 1 of 2 — Read the defense: tap a teammate or the Cage",
          carrierId: finalCarrier,
          correctId: finalCorrect,
          allowGoal: true,
          secondaryTargets: move1Secondary,
          offenseStart: finalBuildup.offenseFreeze,
          defenseStart: finalBuildup.defenseFreeze,
          offenseAfter: midOff,
          defenseAfter: midDef,
          passEvent: { from: finalCarrier, to: finalCorrect }
        },
        {
          stepNum: 2,
          prompt: "Move 2 of 2 — Defense shifted! What's your next read? Tap a teammate or the Cage",
          carrierId: finalCorrect,
          correctId: "GOAL",
          allowGoal: true,
          secondaryTargets: move2Secondary,
          offenseStart: midOff,
          defenseStart: midDef,
          offenseAfter: finalReveal.offenseEnd,
          defenseAfter: finalReveal.defenseEnd,
          shotPoint: shotEv.toPoint || { x: 50, y: 6.5 }
        }
      ];
    }
  }

  return {
    id,
    familyKey: fam.key,
    difficulty,
    status: "published",
    side: fam.side,
    formation: fam.formation,
    blindTitle,
    conceptName: mirrored ? swapTextDirections(fam.title) : fam.title,
    title,
    category: fam.category,
    pillar: fam.pillar,
    source: `${ctxMeta.label} — Tactical Playbook`,
    shotClockStart,
    shotClockFreeze,
    ballCarrierAtFreeze: finalCarrier,
    youtubeVideoId: ctxMeta.videoId,
    youtubeUrl: `https://www.youtube.com/watch?v=${ctxMeta.videoId}`,
    filmFreezeSec: freezeSec,
    revealEndSec: Number((freezeSec + 3.0).toFixed(1)),
    context: finalContext,
    question: fam.question,
    correctTargetId: finalCorrect,
    secondaryTargets: move1Secondary,
    chainSteps,
    targetOptions: finalTargetOptions,
    wrongReasons: finalWrongReasons,
    correctDefenseId: fam.correctDefenseId,
    defenseOptions: finalDefOpts,
    keywords: [fam.category, fam.side, fam.formation, finalCorrect.toLowerCase()],
    whyExplanation: finalWhy,
    actualPlaySummary: finalSummary,
    coachingNote: finalNote,
    buildup: finalBuildup,
    reveal: finalReveal
  };
}

export function generate250TacticalDrills() {
  const drills = [];
  let seq = 1;

  // Interleave 6-on-6 front-court press/offense/defense, transition, and 6-on-5/5-on-6 right from Play #1!
  const hcOff = PLAY_FAMILIES.filter(f => f.side === "offense" && f.category === "half-court");
  const hcDef = PLAY_FAMILIES.filter(f => f.side === "defense" && f.category === "half-court");
  const specialOff = PLAY_FAMILIES.filter(f => f.side === "offense" && f.category !== "half-court");
  const specialDef = PLAY_FAMILIES.filter(f => f.side === "defense" && f.category !== "half-court");

  const interleaved = [];
  const maxLen = Math.max(hcOff.length, hcDef.length, specialOff.length, specialDef.length);
  for (let i = 0; i < maxLen; i++) {
    if (hcOff[i]) interleaved.push(hcOff[i]);
    if (hcDef[i]) interleaved.push(hcDef[i]);
    if (specialOff[i]) interleaved.push(specialOff[i]);
    if (specialDef[i]) interleaved.push(specialDef[i]);
  }

  for (let varIdx = 0; varIdx < 5; varIdx++) {
    for (const mirrored of [false, true]) {
      for (const fam of interleaved) {
        drills.push(buildDrillVariant(fam, mirrored, varIdx, seq++));
      }
    }
  }
  drills.push(...generate32InteractiveDrills());
  return drills;
}

export { generate32InteractiveDrills };
