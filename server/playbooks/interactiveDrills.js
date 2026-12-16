/**
 * 32 Interactive Water Polo Tactical Drills
 * (16 distinct high-IQ tactical families × 2 mirrored orientations: L / R)
 *
 * Modes (4 families × 2 = 8 drills each):
 *  1. gameMode: "position"   (interaction: "drag-position") — single & double cap spacing
 *  2. gameMode: "draw-cut"   (interaction: "draw-path")     — swim/drive/recovery path drawing
 *  3. gameMode: "sequence"   (interaction: "sequence")      — 3-step live possessions w/ reactionMoves
 *  4. gameMode: "pass-craft" (interaction: "pass-type")     — target + wet/dry/skip/lob pass craft
 *
 * Normalized pool coordinate system (top-center cage):
 *  - Goal mouth: x = 50, y ~ 4..6.5 | GK: x ~ 47..53, y = 10
 *  - 2M line: y ~ 20 | 5M line: y ~ 45 | 6M line: y ~ 56
 *  - All field caps strictly within x in [6..94], y in [10..92]
 */

const SWAP_33_MAP = {
  O1: "O5", O5: "O1", O2: "O4", O4: "O2", O3: "O3", O6: "O6",
  X1: "X5", X5: "X1", X2: "X4", X4: "X2", X3: "X3", X6: "X6",
  GK: "GK", GOAL: "GOAL"
};

const SWAP_42_MAP = {
  O1: "O6", O6: "O1", O2: "O3", O3: "O2", O4: "O5", O5: "O4",
  X1: "X4", X4: "X1", X2: "X3", X3: "X2", X5: "X5",
  GK: "GK", GOAL: "GOAL"
};

const OFF_LABELS_33 = {
  O1: "#1 Left Wing", O2: "#2 Left Flat", O3: "#3 Point",
  O4: "#4 Right Flat", O5: "#5 Right Wing", O6: "#6 Center"
};

const OFF_LABELS_42 = {
  O1: "#1 Left Wing", O2: "#2 Left Post", O3: "#3 Right Post",
  O4: "#4 Left Flat", O5: "#5 Right Flat", O6: "#6 Right Wing"
};

const DEF_LABELS = {
  X1: "X1 (Left Wing Def)", X2: "X2 (Left Flat Def)", X3: "X3 (Point / Top Def)",
  X4: "X4 (Right Flat Def)", X5: "X5 (Right Wing / Bottom Def)", X6: "X6 (2m Center Def)",
  GK: "GK (Goalkeeper)"
};

const DEF_LABELS_42 = {
  X1: "X1 (Left Wing Def)", X2: "X2 (Left Flat Def)", X3: "X3 (Right Flat Def)",
  X4: "X4 (Right Wing Def)", X5: "X5 (Bottom Post Def)",
  GK: "GK (Goalkeeper)"
};

function round1(n) {
  return Number(Number(n).toFixed(1));
}

function mirrorX(x) {
  return round1(100 - Number(x));
}

function swapId(id, map) {
  return map[id] || id;
}

function swapText(str, map, formation) {
  if (!str) return str;
  let out = String(str)
    .replace(/\bLeft\b/g, "__TMP_DIR_R__")
    .replace(/\bRight\b/g, "Left")
    .replace(/__TMP_DIR_R__/g, "Right")
    .replace(/\bleft\b/g, "__tmp_dir_r__")
    .replace(/\bright\b/g, "left")
    .replace(/__tmp_dir_r__/g, "right");

  // Swap #1..#6 cap references safely using placeholder tokens
  out = out.replace(/#([1-6])\b/g, (_, d) => {
    const mapped = swapId(`O${d}`, map);
    return `__OFF_${mapped.slice(1)}__`;
  }).replace(/__OFF_([1-6])__/g, "#$1");

  // Swap X1..X6 defender references safely
  out = out.replace(/\bX([1-6])\b/g, (_, d) => {
    const mapped = swapId(`X${d}`, map);
    return `__DEF_${mapped.slice(1)}__`;
  }).replace(/__DEF_([1-6])__/g, "X$1");

  // Swap N-spot references safely
  out = out.replace(/\b([1-6])-spot\b/g, (_, d) => {
    const mapped = swapId(`O${d}`, map);
    return `__SPOT_${mapped.slice(1)}__`;
  }).replace(/__SPOT_([1-6])__/g, "$1-spot");

  // Swap left-hand / right-hand phrasing if present
  if (formation === "4-2") {
    out = out.replace(/\bstrong post\b/gi, m => m);
  }
  return out;
}

function mirrorPlayers(list, map) {
  return (list || []).map(p => {
    const nid = swapId(p.id, map);
    const nnum = nid.startsWith("O") ? nid.slice(1) : nid;
    return { id: nid, num: nnum, x: mirrorX(p.x), y: round1(p.y) };
  });
}

function mirrorBallEvents(events, map) {
  return (events || []).map(ev => {
    const copy = { ...ev };
    if (copy.holder) copy.holder = swapId(copy.holder, map);
    if (copy.from) copy.from = swapId(copy.from, map);
    if (copy.to) copy.to = swapId(copy.to, map);
    if (copy.toPoint) copy.toPoint = { x: mirrorX(copy.toPoint.x), y: round1(copy.toPoint.y) };
    return copy;
  });
}

function mirrorReasons(reasons, map, formation) {
  const out = {};
  for (const [k, v] of Object.entries(reasons || {})) {
    out[swapId(k, map)] = swapText(v, map, formation);
  }
  return out;
}

function buildTargetOptions(formation, side, offList, defList, ballCarrierId, allowGoal = false) {
  if (side === "defense") {
    const lblMap = formation === "4-2" ? DEF_LABELS_42 : DEF_LABELS;
    const opts = (defList || []).map(p => ({ id: p.id, label: lblMap[p.id] || p.num }));
    if (!opts.some(o => o.id === "GK")) opts.push({ id: "GK", label: DEF_LABELS.GK });
    return opts;
  }
  const offMap = formation === "4-2" ? OFF_LABELS_42 : OFF_LABELS_33;
  const opts = (offList || []).map(p => {
    const base = offMap[p.id] || `#${p.num}`;
    return { id: p.id, label: p.id === ballCarrierId ? `${base} (Ball)` : base };
  });
  if (allowGoal) {
    opts.push({ id: "GOAL", label: "Cage (Shoot)" });
  }
  return opts;
}

function enforceInteractiveGeometry(offList, defList) {
  const off = (offList || []).map(p => ({ ...p }));
  const def = (defList || []).map(p => ({ ...p }));
  const all = [...off, ...def];
  for (const p of all) {
    p.x = Math.max(8, Math.min(92, Number(p.x)));
    p.y = Math.max(12.5, Math.min(88, Number(p.y)));
  }
  for (let iter = 0; iter < 8; iter++) {
    let moved = false;
    for (let i = 0; i < all.length; i++) {
      for (let j = i + 1; j < all.length; j++) {
        const a = all[i];
        const b = all[j];
        const sameTeam = a.id[0] === b.id[0];
        const minDist = sameTeam ? 6.0 : 4.9;
        let dx = b.x - a.x;
        let dy = b.y - a.y;
        let dist = Math.hypot(dx, dy);
        if (dist < minDist) {
          if (dist < 0.01) { dx = 0.5; dy = 0.5; dist = Math.hypot(dx, dy); }
          const push = (minDist - dist) / 2 + 0.08;
          const ux = dx / dist;
          const uy = dy / dist;
          a.x = Math.max(8, Math.min(92, a.x - ux * push));
          a.y = Math.max(12.5, Math.min(88, a.y - uy * push));
          b.x = Math.max(8, Math.min(92, b.x + ux * push));
          b.y = Math.max(12.5, Math.min(88, b.y + uy * push));
          moved = true;
        }
      }
    }
    if (!moved) break;
  }
  for (const p of all) {
    p.x = round1(p.x);
    p.y = round1(p.y);
  }
  return { off, def };
}

function buildDrillObject(spec, orientation) {
  const isR = orientation === "R";
  const map = spec.formation === "4-2" ? SWAP_42_MAP : SWAP_33_MAP;

  const id = `${spec.idBase}${orientation}`;
  const title = isR ? `${swapText(spec.title, map, spec.formation)} (Right)` : `${spec.title} (Left)`;
  const blindTitle = isR
    ? `${swapText(spec.blindTitle, map, spec.formation)} · R`
    : `${spec.blindTitle} · L`;
  const conceptName = isR ? swapText(spec.conceptName || spec.title, map, spec.formation) : (spec.conceptName || spec.title);
  const context = isR ? swapText(spec.context, map, spec.formation) : spec.context;
  const question = isR ? swapText(spec.question, map, spec.formation) : spec.question;
  const whyPrompt = isR ? swapText(spec.whyPrompt, map, spec.formation) : spec.whyPrompt;
  const whyOptions = (spec.whyOptions || []).slice(0, 4).map(o => (isR ? swapText(o, map, spec.formation) : o));
  const correctWhyIndex = Math.max(0, Math.min(whyOptions.length - 1, spec.correctWhyIndex || 0));
  const whyExplanation = isR ? swapText(spec.whyExplanation, map, spec.formation) : spec.whyExplanation;
  const actualPlaySummary = isR ? swapText(spec.actualPlaySummary, map, spec.formation) : spec.actualPlaySummary;
  const coachingNote = isR ? swapText(spec.coachingNote, map, spec.formation) : spec.coachingNote;

  const rawOffense = isR ? mirrorPlayers(spec.offense, map) : spec.offense.map(p => ({ ...p }));
  const rawDefense = isR ? mirrorPlayers(spec.defense, map) : spec.defense.map(p => ({ ...p }));
  const gFreeze = enforceInteractiveGeometry(rawOffense, rawDefense);
  const offense = gFreeze.off;
  const defense = gFreeze.def;
  const gk = isR
    ? { id: "GK", num: "GK", x: mirrorX(spec.gk.x), y: round1(spec.gk.y) }
    : { id: "GK", num: "GK", x: round1(spec.gk.x), y: round1(spec.gk.y) };

  const ballCarrierId = isR ? swapId(spec.ballCarrierId, map) : spec.ballCarrierId;
  const correctTargetId = isR ? swapId(spec.correctTargetId, map) : spec.correctTargetId;
  const wrongReasons = isR ? mirrorReasons(spec.wrongReasons, map, spec.formation) : { ...spec.wrongReasons };

  const gStart = enforceInteractiveGeometry(
    isR ? mirrorPlayers(spec.buildup.offenseStart, map) : spec.buildup.offenseStart,
    isR ? mirrorPlayers(spec.buildup.defenseStart, map) : spec.buildup.defenseStart
  );
  const buildup = {
    duration: spec.buildup.duration || 2.6,
    offenseStart: gStart.off,
    offenseFreeze: offense.map(p => ({ ...p })),
    defenseStart: gStart.def,
    defenseFreeze: defense.map(p => ({ ...p })),
    ballEvents: isR ? mirrorBallEvents(spec.buildup.ballEvents, map) : spec.buildup.ballEvents.map(e => ({ ...e }))
  };

  const gEnd = enforceInteractiveGeometry(
    isR ? mirrorPlayers(spec.reveal.offenseEnd, map) : spec.reveal.offenseEnd,
    isR ? mirrorPlayers(spec.reveal.defenseEnd, map) : spec.reveal.defenseEnd
  );
  const reveal = {
    offenseEnd: gEnd.off,
    defenseEnd: gEnd.def,
    ballEvents: isR ? mirrorBallEvents(spec.reveal.ballEvents, map) : spec.reveal.ballEvents.map(e => ({ ...e })),
    highlightZone: spec.reveal.highlightZone
      ? {
          x: isR ? mirrorX(spec.reveal.highlightZone.x) : round1(spec.reveal.highlightZone.x),
          y: round1(spec.reveal.highlightZone.y),
          r: spec.reveal.highlightZone.r,
          label: isR ? swapText(spec.reveal.highlightZone.label, map, spec.formation) : spec.reveal.highlightZone.label
        }
      : null
  };

  const defenseOptions = whyOptions.map((label, idx) => ({
    id: `${id}_why_${idx}`,
    label
  }));
  const correctDefenseId = `${id}_why_${correctWhyIndex}`;

  const targetOptions = buildTargetOptions(
    spec.formation,
    spec.side,
    offense,
    defense,
    ballCarrierId,
    Boolean(spec.allowGoal || correctTargetId === "GOAL")
  );

  // Build interactive-specific properties
  const interactiveFields = {};

  if (spec.movePlayerId) {
    interactiveFields.movePlayerId = isR ? swapId(spec.movePlayerId, map) : spec.movePlayerId;
  }
  if (typeof spec.targetX === "number") {
    interactiveFields.targetX = isR ? mirrorX(spec.targetX) : round1(spec.targetX);
  }
  if (typeof spec.targetY === "number") {
    interactiveFields.targetY = round1(spec.targetY);
  }
  if (typeof spec.tolerance === "number") {
    interactiveFields.tolerance = spec.tolerance;
  }
  if (Array.isArray(spec.moveTargets)) {
    interactiveFields.moveTargets = spec.moveTargets.map(mt => ({
      playerId: isR ? swapId(mt.playerId, map) : mt.playerId,
      targetX: isR ? mirrorX(mt.targetX) : round1(mt.targetX),
      targetY: round1(mt.targetY),
      tolerance: mt.tolerance,
      label: isR ? swapText(mt.label, map, spec.formation) : mt.label
    }));
  }
  if (Array.isArray(spec.pathWaypoints)) {
    interactiveFields.pathWaypoints = spec.pathWaypoints.map(wp => ({
      x: isR ? mirrorX(wp.x) : round1(wp.x),
      y: round1(wp.y)
    }));
  }
  if (typeof spec.minDefenderClearance === "number") {
    interactiveFields.minDefenderClearance = spec.minDefenderClearance;
  }
  if (spec.requiredPassType) {
    interactiveFields.requiredPassType = spec.requiredPassType;
    interactiveFields.allowedPassTypes = spec.allowedPassTypes || ["wet", "dry", "skip", "lob"];
    if (spec.passTypeReasons) {
      interactiveFields.passTypeReasons = Object.fromEntries(
        Object.entries(spec.passTypeReasons).map(([k, v]) => [k, isR ? swapText(v, map, spec.formation) : v])
      );
    }
  }

  let chainSteps = null;
  if (Array.isArray(spec.chainSteps)) {
    chainSteps = spec.chainSteps.map((st, idx) => {
      const stCorrect = isR ? swapId(st.correctTargetId, map) : st.correctTargetId;
      const isLast = idx === spec.chainSteps.length - 1;
      const gStepStart = enforceInteractiveGeometry(
        isR ? mirrorPlayers(st.offenseStart, map) : st.offenseStart,
        isR ? mirrorPlayers(st.defenseStart, map) : st.defenseStart
      );
      const gStepAfter = enforceInteractiveGeometry(
        isR ? mirrorPlayers(st.offenseAfter, map) : st.offenseAfter,
        isR ? mirrorPlayers(st.defenseAfter, map) : st.defenseAfter
      );
      const mapped = {
        stepNum: st.stepNum || idx + 1,
        prompt: isR ? swapText(st.prompt, map, spec.formation) : st.prompt,
        interaction: st.interaction,
        carrierId: isR ? swapId(st.carrierId, map) : st.carrierId,
        correctTargetId: stCorrect,
        correctId: stCorrect,
        allowGoal: Boolean(st.allowGoal || stCorrect === "GOAL"),
        wrongReasons: isR ? mirrorReasons(st.wrongReasons, map, spec.formation) : { ...(st.wrongReasons || {}) },
        offenseStart: gStepStart.off,
        defenseStart: gStepStart.def,
        offenseAfter: gStepAfter.off,
        defenseAfter: gStepAfter.def,
        reactionMoves: (st.reactionMoves || []).map(rm => ({
          id: isR ? swapId(rm.id, map) : rm.id,
          toX: isR ? mirrorX(rm.toX) : round1(rm.toX),
          toY: round1(rm.toY)
        }))
      };
      if (st.movePlayerId) mapped.movePlayerId = isR ? swapId(st.movePlayerId, map) : st.movePlayerId;
      if (typeof st.targetX === "number") mapped.targetX = isR ? mirrorX(st.targetX) : round1(st.targetX);
      if (typeof st.targetY === "number") mapped.targetY = round1(st.targetY);
      if (typeof st.tolerance === "number") mapped.tolerance = st.tolerance;
      if (Array.isArray(st.pathWaypoints)) {
        mapped.pathWaypoints = st.pathWaypoints.map(wp => ({
          x: isR ? mirrorX(wp.x) : round1(wp.x),
          y: round1(wp.y)
        }));
      }
      if (typeof st.minDefenderClearance === "number") mapped.minDefenderClearance = st.minDefenderClearance;
      if (st.passType) mapped.passType = st.passType;
      if (st.passEvent) {
        mapped.passEvent = {
          from: isR ? swapId(st.passEvent.from, map) : st.passEvent.from,
          to: isR ? swapId(st.passEvent.to, map) : st.passEvent.to,
          ...(st.passEvent.passType ? { passType: st.passEvent.passType } : {})
        };
      }
      if (st.shotPoint) {
        mapped.shotPoint = { x: isR ? mirrorX(st.shotPoint.x) : round1(st.shotPoint.x), y: round1(st.shotPoint.y) };
      }
      if (isLast) {
        mapped.whyPrompt = whyPrompt;
        mapped.whyOptions = whyOptions;
        mapped.correctWhyIndex = correctWhyIndex;
      }
      return mapped;
    });
  }

  return {
    id,
    familyKey: spec.familyKey,
    orientation,
    isInteractive: true,
    gameMode: spec.gameMode,
    interaction: spec.interaction,
    difficulty: spec.difficulty,
    status: "published",
    side: spec.side,
    formation: spec.formation,
    category: spec.category,
    pillar: spec.pillar,
    source: "GoWaterPolo IQ · Interactive Tactical Lab",
    title,
    blindTitle,
    conceptName,
    context,
    question,
    prompt: question,
    shotClock: spec.shotClock,
    shotClockFreeze: spec.shotClock,
    shotClockStart: Math.min(30, spec.shotClock + 3),
    offense,
    defense,
    gk,
    ballCarrierId,
    ballCarrierAtFreeze: ballCarrierId,
    correctTargetId,
    targetOptions,
    wrongReasons,
    whyPrompt,
    whyOptions,
    correctWhyIndex,
    defenseOptions,
    correctDefenseId,
    whyExplanation,
    actualPlaySummary,
    coachingNote,
    keywords: [
      "interactive",
      spec.gameMode,
      spec.interaction,
      spec.category,
      spec.side,
      orientation.toLowerCase()
    ],
    ...interactiveFields,
    chainSteps,
    buildup,
    reveal
  };
}

// =========================================================================
// 16 INTERACTIVE TACTICAL FAMILIES (4 MODES × 4 FAMILIES × L/R = 32 DRILLS)
// =========================================================================

const INTERACTIVE_FAMILIES = [
  // -----------------------------------------------------------------------
  // MODE 1: gameMode = "position" (interaction: "drag-position") — 4 families
  // -----------------------------------------------------------------------
  {
    idBase: "wp-int-pos-1",
    familyKey: "int-pos-wing-balance",
    gameMode: "position",
    interaction: "drag-position",
    difficulty: "varsity",
    side: "offense",
    formation: "3-3",
    category: "half-court",
    pillar: "Press Counters & Drives",
    title: "6-on-6 Wing Balance: Stretch Weak-Side Help vs Press",
    blindTitle: "6-on-6 Half-Court Spacing Lab",
    conceptName: "Weak-Side Wing Balance vs Press",
    context: "6-on-6 front court. Ball moves to #2 on the left flat while #6 works at 2m. Right wing (#5) drifted up to the 4m perimeter, letting X5 guard both #5 and help onto 2m.",
    question: "Drag #5 into the proper 2m weak-side wing balance spot to stretch X5.",
    shotClock: 16,
    offense: [
      { id: "O1", num: "1", x: 15, y: 19 },
      { id: "O2", num: "2", x: 28, y: 37 },
      { id: "O3", num: "3", x: 50, y: 47 },
      { id: "O4", num: "4", x: 70, y: 39 },
      { id: "O5", num: "5", x: 80, y: 33 },
      { id: "O6", num: "6", x: 47, y: 17 }
    ],
    defense: [
      { id: "X1", num: "X1", x: 19, y: 21 },
      { id: "X2", num: "X2", x: 31, y: 35 },
      { id: "X3", num: "X3", x: 50, y: 43 },
      { id: "X4", num: "X4", x: 69, y: 35 },
      { id: "X5", num: "X5", x: 74, y: 24 },
      { id: "X6", num: "X6", x: 51, y: 14 }
    ],
    gk: { x: 48, y: 10 },
    ballCarrierId: "O2",
    correctTargetId: "O5",
    movePlayerId: "O5",
    targetX: 85,
    targetY: 18,
    tolerance: 7.5,
    moveTargets: [
      { playerId: "O5", targetX: 85, targetY: 18, tolerance: 7.5, label: "Drop #5 to 2m Right Wing" }
    ],
    wrongReasons: {
      O1: "#1 is already properly spaced on the strong-side 2m wing.",
      O2: "#2 has the ball on the left flat and needs weak-side width before passing.",
      O3: "#3 holds point balance high so X3 cannot crash down onto 2m freely.",
      O4: "#4 is spaced at the right flat; #5 is the wing crowding upward.",
      O6: "#6 already holds strong inside seal at 2m."
    },
    whyPrompt: "Why must #5 sink down to the weak-side 2m wing spot?",
    whyOptions: [
      "It forces X5 to choose between defending a 2m skip threat and crashing onto center #6",
      "It pulls #5 out of bounds to clear the shot clock",
      "It invites X5 to double-team #2 on the strong-side flat",
      "It crowds the right flat next to #4 so they can set a perimeter screen"
    ],
    correctWhyIndex: 0,
    whyExplanation: "When the weak-side wing floats up to 4m, one defender (X5) can choke both the perimeter lane and weak-side 2m help. Sinking #5 down to the 2m line pins X5 wide and creates either a 1-on-1 center seal or an open cross-cage skip.",
    actualPlaySummary: "#5 drops cleanly to the 2m wing corner, stretching X5 out of the middle and opening the weak-side seam.",
    coachingNote: "Wings live near the 2m line on offense — never float high into the flat lane where one defender can guard two attackers.",
    buildup: {
      duration: 2.4,
      offenseStart: [
        { id: "O1", num: "1", x: 15, y: 19 }, { id: "O2", num: "2", x: 28, y: 39 },
        { id: "O3", num: "3", x: 50, y: 48 }, { id: "O4", num: "4", x: 70, y: 39 },
        { id: "O5", num: "5", x: 80, y: 33 }, { id: "O6", num: "6", x: 48, y: 18 }
      ],
      defenseStart: [
        { id: "X1", num: "X1", x: 19, y: 21 }, { id: "X2", num: "X2", x: 31, y: 36 },
        { id: "X3", num: "X3", x: 50, y: 44 }, { id: "X4", num: "X4", x: 69, y: 36 },
        { id: "X5", num: "X5", x: 74, y: 24 }, { id: "X6", num: "X6", x: 51, y: 14 }
      ],
      ballEvents: [{ t: 0, holder: "O3" }, { t: 0.4, from: "O3", to: "O2", duration: 0.3 }, { t: 0.8, holder: "O2" }]
    },
    reveal: {
      offenseEnd: [
        { id: "O1", num: "1", x: 15, y: 19 }, { id: "O2", num: "2", x: 28, y: 37 },
        { id: "O3", num: "3", x: 50, y: 47 }, { id: "O4", num: "4", x: 70, y: 39 },
        { id: "O5", num: "5", x: 85, y: 18 }, { id: "O6", num: "6", x: 47, y: 17 }
      ],
      defenseEnd: [
        { id: "X1", num: "X1", x: 19, y: 21 }, { id: "X2", num: "X2", x: 31, y: 35 },
        { id: "X3", num: "X3", x: 50, y: 43 }, { id: "X4", num: "X4", x: 69, y: 35 },
        { id: "X5", num: "X5", x: 80, y: 19 }, { id: "X6", num: "X6", x: 51, y: 14 }
      ],
      ballEvents: [{ t: 0, holder: "O2" }, { t: 0.35, from: "O2", to: "O5", duration: 0.35 }, { t: 0.78, from: "O5", toPoint: { x: 54, y: 6.5 }, duration: 0.22, isShot: true }],
      highlightZone: { x: 85, y: 18, r: 8.5, label: "Weak Wing Balance" }
    }
  },
  {
    idBase: "wp-int-pos-2",
    familyKey: "int-pos-6on5-relocate",
    gameMode: "position",
    interaction: "drag-position",
    difficulty: "all-american",
    side: "offense",
    formation: "4-2",
    category: "6-on-5",
    pillar: "6-on-5 Powerplay",
    title: "6-on-5 4-2 Double Relocation: Pop Flat & Seal Weak Post",
    blindTitle: "6-on-5 Man-Up Spacing Lab",
    conceptName: "6-on-5 Post Relocation on Perimeter Shift",
    context: "4-2 powerplay. Ball swings to #4 on the left flat. Right flat (#5) slid too far toward midline while weak post (#3) is buried behind X5.",
    question: "Drag BOTH #5 out to the 5-spot flat and #3 inside to seal the weak-side post pocket.",
    shotClock: 14,
    offense: [
      { id: "O1", num: "1", x: 14, y: 15 },
      { id: "O2", num: "2", x: 38, y: 15 },
      { id: "O3", num: "3", x: 56, y: 20 },
      { id: "O4", num: "4", x: 33, y: 35 },
      { id: "O5", num: "5", x: 54, y: 38 },
      { id: "O6", num: "6", x: 86, y: 15 }
    ],
    defense: [
      { id: "X1", num: "X1", x: 22, y: 18 },
      { id: "X2", num: "X2", x: 38, y: 28 },
      { id: "X3", num: "X3", x: 61, y: 27 },
      { id: "X4", num: "X4", x: 79, y: 18 },
      { id: "X5", num: "X5", x: 46, y: 15 }
    ],
    gk: { x: 47, y: 10 },
    ballCarrierId: "O4",
    correctTargetId: "O3",
    movePlayerId: "O5",
    targetX: 67,
    targetY: 35,
    tolerance: 7.5,
    moveTargets: [
      { playerId: "O5", targetX: 67, targetY: 35, tolerance: 7.5, label: "Pop #5 to 5-Spot" },
      { playerId: "O3", targetX: 62, targetY: 14, tolerance: 7.5, label: "Seal #3 Weak Post" }
    ],
    wrongReasons: {
      O1: "#1 stays anchored on the strong-side 2m wing.",
      O2: "#2 occupies X5 on the strong-side post.",
      O4: "#4 holds the ball at the left flat waiting for weak-side spacing to open.",
      O6: "#6 stretches X4 wide on the weak-side wing."
    },
    whyPrompt: "Why must #5 pop wide to the 5-spot while #3 seals the weak post?",
    whyOptions: [
      "Stacking #5 and #3 at midline lets one defender guard both players",
      "Pulling #5 to the midline blocks #4's shooting angle",
      "Popping #5 widens X3's closeout lane while #3 steps inside X5 for a high-low post finish",
      "Dropping #3 behind X5 hides the post from the referee"
    ],
    correctWhyIndex: 2,
    whyExplanation: "In a 4-2 powerplay, when #5 drifts toward midline, X3 can stunt at #4 and still recover. Popping #5 to the 5-spot forces X3 wide and opens the diagonal seam to #3 sealing inside at the weak post.",
    actualPlaySummary: "#5 pops wide to draw X3 out while #3 steps inside onto the weak post pocket, receiving a crisp cross-seam feed for a quick bar-in shot.",
    coachingNote: "Every perimeter shift in 6-on-5 requires opposite-side flat width and an active post step inside the bottom defender.",
    buildup: {
      duration: 2.5,
      offenseStart: [
        { id: "O1", num: "1", x: 14, y: 15 }, { id: "O2", num: "2", x: 38, y: 15 },
        { id: "O3", num: "3", x: 56, y: 20 }, { id: "O4", num: "4", x: 34, y: 37 },
        { id: "O5", num: "5", x: 54, y: 38 }, { id: "O6", num: "6", x: 86, y: 15 }
      ],
      defenseStart: [
        { id: "X1", num: "X1", x: 23, y: 18 }, { id: "X2", num: "X2", x: 38, y: 29 },
        { id: "X3", num: "X3", x: 60, y: 28 }, { id: "X4", num: "X4", x: 79, y: 18 },
        { id: "X5", num: "X5", x: 47, y: 15 }
      ],
      ballEvents: [{ t: 0, holder: "O1" }, { t: 0.4, from: "O1", to: "O4", duration: 0.3 }, { t: 0.8, holder: "O4" }]
    },
    reveal: {
      offenseEnd: [
        { id: "O1", num: "1", x: 14, y: 15 }, { id: "O2", num: "2", x: 38, y: 15 },
        { id: "O3", num: "3", x: 62, y: 14 }, { id: "O4", num: "4", x: 33, y: 35 },
        { id: "O5", num: "5", x: 67, y: 35 }, { id: "O6", num: "6", x: 86, y: 15 }
      ],
      defenseEnd: [
        { id: "X1", num: "X1", x: 22, y: 18 }, { id: "X2", num: "X2", x: 39, y: 27 },
        { id: "X3", num: "X3", x: 64, y: 29 }, { id: "X4", num: "X4", x: 79, y: 18 },
        { id: "X5", num: "X5", x: 50, y: 15 }
      ],
      ballEvents: [{ t: 0, holder: "O4" }, { t: 0.3, from: "O4", to: "O3", duration: 0.3 }, { t: 0.7, from: "O3", toPoint: { x: 54, y: 6.5 }, duration: 0.22, isShot: true }],
      highlightZone: { x: 62, y: 14, r: 8.5, label: "Weak Post Seal" }
    }
  },
  {
    idBase: "wp-int-pos-3",
    familyKey: "int-pos-mdrop-align",
    gameMode: "position",
    interaction: "drag-position",
    difficulty: "all-american",
    side: "defense",
    formation: "3-3",
    category: "half-court",
    pillar: "2m Center Defense & Drop Timing",
    title: "Defense M-Drop: Point Gap & Weak-Side 2m Slide",
    blindTitle: "6-on-6 Defense Alignment Lab",
    conceptName: "M-Drop Gap Alignment vs 2M Center",
    context: "DEFENSE IQ (6-on-6). Ball moves to #2 on the left flat while center #6 seals X6 inside. Point defender X3 and weak wing defender X5 are pressed too wide, leaving #6 completely exposed.",
    question: "Drag X3 into the M-drop passing-lane gap and slide X5 into weak-side 2m help.",
    shotClock: 15,
    offense: [
      { id: "O1", num: "1", x: 16, y: 20 },
      { id: "O2", num: "2", x: 29, y: 37 },
      { id: "O3", num: "3", x: 50, y: 47 },
      { id: "O4", num: "4", x: 71, y: 38 },
      { id: "O5", num: "5", x: 84, y: 20 },
      { id: "O6", num: "6", x: 47, y: 17 }
    ],
    defense: [
      { id: "X1", num: "X1", x: 20, y: 22 },
      { id: "X2", num: "X2", x: 31, y: 34 },
      { id: "X3", num: "X3", x: 50, y: 43 },
      { id: "X4", num: "X4", x: 70, y: 35 },
      { id: "X5", num: "X5", x: 80, y: 21 },
      { id: "X6", num: "X6", x: 51, y: 14 }
    ],
    gk: { x: 48, y: 10 },
    ballCarrierId: "O2",
    correctTargetId: "X3",
    movePlayerId: "X3",
    targetX: 43,
    targetY: 27,
    tolerance: 8,
    moveTargets: [
      { playerId: "X3", targetX: 43, targetY: 27, tolerance: 8, label: "Drop X3 to M-Zone Gap" },
      { playerId: "X5", targetX: 64, targetY: 18, tolerance: 8, label: "Slide X5 Weak-Side Help" }
    ],
    wrongReasons: {
      X1: "X1 must stay connected to #1 on the strong-side wing to prevent a quick 2m dump.",
      X2: "X2 pressures the ball carrier #2 so #2 cannot step in and throw an easy lob.",
      X4: "X4 holds the weak-side flat lane so #4 cannot shoot off a simple swing.",
      X6: "X6 fights behind #6 without fouling; X6 relies on X3 and X5 to close the entry window.",
      GK: "Goalkeeper holds near-post cage angle against #2."
    },
    whyPrompt: "Why do X3 and X5 both shift inside on the M-drop against a sealed center?",
    whyOptions: [
      "So X1 and X4 can double-team the point shooter",
      "X3 blocks the direct #2-to-#6 passing lane while X5 protects weak-side 2m behind X6",
      "To force #6 to swim out to the 6-meter line",
      "So X6 can leave center entirely to press the point"
    ],
    correctWhyIndex: 1,
    whyExplanation: "In an M-drop, X3 drops hips into the diagonal #2-to-#6 entry lane while weak wing defender X5 slides off the far corner toward 2m help — creating a two-layer wall without surrendering an easy weak-side goal.",
    actualPlaySummary: "X3 drops cleanly into the #2-to-#6 lane while X5 pinches off the weak wing, shutting down both the direct wet entry and the lob.",
    coachingNote: "An M-drop is never a one-defender job: point drops into the entry seam while the weak-side bottom defender protects behind center.",
    buildup: {
      duration: 2.4,
      offenseStart: [
        { id: "O1", num: "1", x: 16, y: 20 }, { id: "O2", num: "2", x: 29, y: 39 },
        { id: "O3", num: "3", x: 50, y: 48 }, { id: "O4", num: "4", x: 71, y: 39 },
        { id: "O5", num: "5", x: 84, y: 20 }, { id: "O6", num: "6", x: 48, y: 18 }
      ],
      defenseStart: [
        { id: "X1", num: "X1", x: 20, y: 22 }, { id: "X2", num: "X2", x: 31, y: 35 },
        { id: "X3", num: "X3", x: 50, y: 44 }, { id: "X4", num: "X4", x: 70, y: 35 },
        { id: "X5", num: "X5", x: 80, y: 21 }, { id: "X6", num: "X6", x: 51, y: 14 }
      ],
      ballEvents: [{ t: 0, holder: "O3" }, { t: 0.4, from: "O3", to: "O2", duration: 0.3 }, { t: 0.8, holder: "O2" }]
    },
    reveal: {
      offenseEnd: [
        { id: "O1", num: "1", x: 16, y: 20 }, { id: "O2", num: "2", x: 29, y: 37 },
        { id: "O3", num: "3", x: 50, y: 47 }, { id: "O4", num: "4", x: 71, y: 38 },
        { id: "O5", num: "5", x: 84, y: 20 }, { id: "O6", num: "6", x: 47, y: 17 }
      ],
      defenseEnd: [
        { id: "X1", num: "X1", x: 20, y: 22 }, { id: "X2", num: "X2", x: 31, y: 34 },
        { id: "X3", num: "X3", x: 43, y: 27 }, { id: "X4", num: "X4", x: 70, y: 35 },
        { id: "X5", num: "X5", x: 64, y: 18 }, { id: "X6", num: "X6", x: 51, y: 14 }
      ],
      ballEvents: [{ t: 0, holder: "O2" }, { t: 0.35, from: "O2", to: "O6", duration: 0.3 }, { t: 0.72, holder: "X3" }],
      highlightZone: { x: 43, y: 27, r: 9, label: "M-Drop Seam Intercept" }
    }
  },
  {
    idBase: "wp-int-pos-4",
    familyKey: "int-pos-counter-width",
    gameMode: "position",
    interaction: "drag-position",
    difficulty: "varsity",
    side: "offense",
    formation: "counter",
    category: "transition",
    pillar: "Transition & Counterattack",
    title: "Counterattack Spacing: Widen Right Sprint Lane on 3-on-2",
    blindTitle: "Transition Counterattack Spacing Lab",
    conceptName: "Counterattack Wide Lane Sprint Width",
    context: "3-on-2 counterattack! #3 leads the middle lane with #1 wide left, but #5 drifted narrow into the middle channel right beside X5.",
    question: "Drag #5 wide into the right sideline counter lane to break X5's 1-on-2 coverage.",
    shotClock: 22,
    offense: [
      { id: "O1", num: "1", x: 22, y: 27 },
      { id: "O2", num: "2", x: 41, y: 64 },
      { id: "O3", num: "3", x: 46, y: 44 },
      { id: "O5", num: "5", x: 56, y: 31 }
    ],
    defense: [
      { id: "X3", num: "X3", x: 38, y: 29 },
      { id: "X5", num: "X5", x: 62, y: 25 },
      { id: "X2", num: "X2", x: 44, y: 58 }
    ],
    gk: { x: 49, y: 10 },
    ballCarrierId: "O3",
    correctTargetId: "O5",
    movePlayerId: "O5",
    targetX: 78,
    targetY: 24,
    tolerance: 8,
    moveTargets: [
      { playerId: "O5", targetX: 78, targetY: 24, tolerance: 8, label: "Widen #5 to Right Lane" }
    ],
    wrongReasons: {
      O1: "#1 is already holding wide left-lane spacing.",
      O2: "#2 is the trailer behind the counterattack.",
      O3: "#3 controls the middle ball-handler lane and needs #5 wide to create a 2-on-1."
    },
    whyPrompt: "Why must #5 sprint wide toward the right sideline instead of clustering near the middle?",
    whyOptions: [
      "It slows down the counterattack so the trailer can catch up",
      "It lets the goalkeeper cover both wings simultaneously",
      "It forces X5 to either guard the wide post or step to the ball, guaranteeing an open 1-on-0",
      "It puts #5 offside inside the 2-meter line"
    ],
    correctWhyIndex: 2,
    whyExplanation: "When two counterattackers run narrow in the same lane, one defender can stall both. Sprinting #5 wide to the right wing stretches X5 laterally so #3 can either walk in or dish for an open 1-on-0.",
    actualPlaySummary: "#5 sprints wide into the right lane, pulling X5 away from the middle and opening a clean 2-on-1 finish.",
    coachingNote: "Fill the three counter lanes wide — never crowd the middle ball handler.",
    buildup: {
      duration: 2.4,
      offenseStart: [
        { id: "O1", num: "1", x: 21, y: 50 }, { id: "O2", num: "2", x: 40, y: 76 },
        { id: "O3", num: "3", x: 46, y: 60 }, { id: "O5", num: "5", x: 58, y: 50 }
      ],
      defenseStart: [
        { id: "X3", num: "X3", x: 39, y: 42 }, { id: "X5", num: "X5", x: 63, y: 38 },
        { id: "X2", num: "X2", x: 44, y: 70 }
      ],
      ballEvents: [{ t: 0, holder: "O3" }, { t: 0.9, holder: "O3" }]
    },
    reveal: {
      offenseEnd: [
        { id: "O1", num: "1", x: 22, y: 22 }, { id: "O2", num: "2", x: 42, y: 54 },
        { id: "O3", num: "3", x: 46, y: 35 }, { id: "O5", num: "5", x: 78, y: 20 }
      ],
      defenseEnd: [
        { id: "X3", num: "X3", x: 36, y: 26 }, { id: "X5", num: "X5", x: 63, y: 24 },
        { id: "X2", num: "X2", x: 44, y: 49 }
      ],
      ballEvents: [{ t: 0, holder: "O3" }, { t: 0.35, from: "O3", to: "O5", duration: 0.3 }, { t: 0.75, from: "O5", toPoint: { x: 54, y: 6.5 }, duration: 0.22, isShot: true }],
      highlightZone: { x: 78, y: 24, r: 9, label: "Wide Counter Lane" }
    }
  },

  // -----------------------------------------------------------------------
  // MODE 2: gameMode = "draw-cut" (interaction: "draw-path") — 4 families
  // -----------------------------------------------------------------------
  {
    idBase: "wp-int-cut-1",
    familyKey: "int-cut-give-go",
    gameMode: "draw-cut",
    interaction: "draw-path",
    difficulty: "varsity",
    side: "offense",
    formation: "3-3",
    category: "half-court",
    pillar: "Press Counters & Drives",
    title: "1-2 Give-and-Go: Backdoor Drive Under X1 Overplay",
    blindTitle: "6-on-6 Drive & Cut Lab",
    conceptName: "1-2 Give-and-Go Backdoor Drive Under Overplay",
    context: "6-on-6 front court. #1 just passed up to #2 on the left flat. X1 lunged up the passing lane to overplay the return pass while center #6 cleared right.",
    question: "Draw #1's backdoor swim path around X1's outside hip into the vacated 2m slot.",
    shotClock: 15,
    offense: [
      { id: "O1", num: "1", x: 15, y: 21 },
      { id: "O2", num: "2", x: 29, y: 39 },
      { id: "O3", num: "3", x: 50, y: 47 },
      { id: "O4", num: "4", x: 72, y: 38 },
      { id: "O5", num: "5", x: 85, y: 20 },
      { id: "O6", num: "6", x: 56, y: 18 }
    ],
    defense: [
      { id: "X1", num: "X1", x: 22, y: 28 },
      { id: "X2", num: "X2", x: 32, y: 35 },
      { id: "X3", num: "X3", x: 50, y: 43 },
      { id: "X4", num: "X4", x: 70, y: 35 },
      { id: "X5", num: "X5", x: 80, y: 21 },
      { id: "X6", num: "X6", x: 58, y: 14 }
    ],
    gk: { x: 48, y: 10 },
    ballCarrierId: "O2",
    correctTargetId: "O1",
    movePlayerId: "O1",
    targetX: 35,
    targetY: 16,
    tolerance: 8,
    pathWaypoints: [
      { x: 14, y: 16 },
      { x: 25, y: 14 }
    ],
    minDefenderClearance: 6.0,
    wrongReasons: {
      O2: "#2 is the passer waiting for #1 to gain inside water.",
      O3: "#3 keeps top perimeter balance.",
      O4: "#4 holds right-flat spacing.",
      O5: "#5 holds weak-side wing width.",
      O6: "#6 cleared to the right post specifically to open the left slot for #1."
    },
    whyPrompt: "Why does swimming behind X1 toward the 2m slot beat the overplay?",
    whyOptions: [
      "Because X1's hips are turned up-pool, giving #1 inside water for a weighted lead pass",
      "Because swimming directly into X1's chest draws an automatic penalty shot",
      "Because #2 should hold the ball for a 6-meter perimeter lob",
      "Because #6 is about to screen X2 at the 5-meter line"
    ],
    correctWhyIndex: 0,
    whyExplanation: "When a wing defender overplays high in the passing lane, their hips face up-pool. Driving behind them along the 2m arc uses the vacated center slot for a clean wet lead pass ahead of the stroke.",
    actualPlaySummary: "#1 drops hips behind X1, sprints across the 2m line into the vacated slot, and receives a crisp wet lead pass for a one-touch finish.",
    coachingNote: "Pass and move immediately: if your defender jumps the passing lane, swim behind their back hip into open water.",
    buildup: {
      duration: 2.5,
      offenseStart: [
        { id: "O1", num: "1", x: 15, y: 21 }, { id: "O2", num: "2", x: 29, y: 39 },
        { id: "O3", num: "3", x: 50, y: 47 }, { id: "O4", num: "4", x: 72, y: 38 },
        { id: "O5", num: "5", x: 85, y: 20 }, { id: "O6", num: "6", x: 56, y: 18 }
      ],
      defenseStart: [
        { id: "X1", num: "X1", x: 19, y: 23 }, { id: "X2", num: "X2", x: 32, y: 35 },
        { id: "X3", num: "X3", x: 50, y: 43 }, { id: "X4", num: "X4", x: 70, y: 35 },
        { id: "X5", num: "X5", x: 80, y: 21 }, { id: "X6", num: "X6", x: 58, y: 14 }
      ],
      ballEvents: [{ t: 0, holder: "O1" }, { t: 0.35, from: "O1", to: "O2", duration: 0.3 }, { t: 0.75, holder: "O2" }]
    },
    reveal: {
      offenseEnd: [
        { id: "O1", num: "1", x: 35, y: 16 }, { id: "O2", num: "2", x: 29, y: 37 },
        { id: "O3", num: "3", x: 50, y: 47 }, { id: "O4", num: "4", x: 72, y: 38 },
        { id: "O5", num: "5", x: 85, y: 20 }, { id: "O6", num: "6", x: 56, y: 18 }
      ],
      defenseEnd: [
        { id: "X1", num: "X1", x: 26, y: 22 }, { id: "X2", num: "X2", x: 32, y: 34 },
        { id: "X3", num: "X3", x: 50, y: 42 }, { id: "X4", num: "X4", x: 70, y: 35 },
        { id: "X5", num: "X5", x: 80, y: 21 }, { id: "X6", num: "X6", x: 58, y: 14 }
      ],
      ballEvents: [{ t: 0, holder: "O2" }, { t: 0.3, from: "O2", to: "O1", duration: 0.32 }, { t: 0.72, from: "O1", toPoint: { x: 46, y: 6.5 }, duration: 0.22, isShot: true }],
      highlightZone: { x: 35, y: 16, r: 8.5, label: "Backdoor Slot Finish" }
    }
  },
  {
    idBase: "wp-int-cut-2",
    familyKey: "int-cut-6on5-pop-seal",
    gameMode: "draw-cut",
    interaction: "draw-path",
    difficulty: "all-american",
    side: "offense",
    formation: "4-2",
    category: "6-on-5",
    pillar: "6-on-5 Powerplay",
    title: "6-on-5 Motion: 4-5 Wing Pop-Out & Weak-Side Post Seal",
    blindTitle: "6-on-5 Motion Cut Lab",
    conceptName: "4-5 Wing Pop-Out & Weak-Side Post Seal",
    context: "6-on-5 shifting from 3-3 into 4-2! Ball is on #4 at the left flat while #6 pops out to the right flat and #5 cuts from the right flat seam into the weak-side post pocket.",
    question: "Draw #5's curved cut around the perimeter defenders to seal the weak-side 2m post.",
    shotClock: 13,
    offense: [
      { id: "O1", num: "1", x: 14, y: 15 },
      { id: "O2", num: "2", x: 38, y: 15 },
      { id: "O3", num: "3", x: 52, y: 42 },
      { id: "O4", num: "4", x: 31, y: 35 },
      { id: "O5", num: "5", x: 72, y: 34 },
      { id: "O6", num: "6", x: 86, y: 22 }
    ],
    defense: [
      { id: "X1", num: "X1", x: 22, y: 18 },
      { id: "X2", num: "X2", x: 37, y: 27 },
      { id: "X3", num: "X3", x: 56, y: 27 },
      { id: "X4", num: "X4", x: 82, y: 24 },
      { id: "X5", num: "X5", x: 47, y: 15 }
    ],
    gk: { x: 47, y: 10 },
    ballCarrierId: "O4",
    correctTargetId: "O5",
    movePlayerId: "O5",
    targetX: 61,
    targetY: 14,
    tolerance: 7.5,
    pathWaypoints: [
      { x: 74, y: 25 },
      { x: 69, y: 16 }
    ],
    minDefenderClearance: 6.0,
    wrongReasons: {
      O1: "#1 stays locked on the strong wing to hold X1.",
      O2: "#2 pins X5 on the strong-side post.",
      O3: "#3 holds high perimeter spacing.",
      O4: "#4 is the ball handler looking to feed the weak-post seal.",
      O6: "#6 pops wide to occupy X4 on the right flank."
    },
    whyPrompt: "Why does #5 swim wide around X3 and X4's gap to seal the weak post?",
    whyOptions: [
      "To set a moving pick on the goalkeeper inside the 2m line",
      "Clearing X3 wide lets #5 slip behind X5 into an open 2m post pocket opposite the ball",
      "To move closer to #6 so both attackers share the wing",
      "Because #4 cannot pass across the 5-meter line in 6-on-5"
    ],
    correctWhyIndex: 1,
    whyExplanation: "As #6 pops up toward the wing/flat lane to occupy X4, #5 dives through the wide gap outside X3 and hooks inside onto the weak post. Because X5 is occupied with #2, #5 arrives cleanly on the back post.",
    actualPlaySummary: "#5 clears X3's reach along the outside seam and seals inside onto the weak 2m post for an instant catch-and-shoot.",
    coachingNote: "On 4-5 powerplay motion, clear the perimeter block wide before hooking back inside to seal the weak post.",
    buildup: {
      duration: 2.5,
      offenseStart: [
        { id: "O1", num: "1", x: 14, y: 15 }, { id: "O2", num: "2", x: 38, y: 15 },
        { id: "O3", num: "3", x: 52, y: 42 }, { id: "O4", num: "4", x: 31, y: 36 },
        { id: "O5", num: "5", x: 72, y: 35 }, { id: "O6", num: "6", x: 86, y: 18 }
      ],
      defenseStart: [
        { id: "X1", num: "X1", x: 22, y: 18 }, { id: "X2", num: "X2", x: 37, y: 28 },
        { id: "X3", num: "X3", x: 56, y: 27 }, { id: "X4", num: "X4", x: 81, y: 21 },
        { id: "X5", num: "X5", x: 47, y: 15 }
      ],
      ballEvents: [{ t: 0, holder: "O3" }, { t: 0.4, from: "O3", to: "O4", duration: 0.3 }, { t: 0.8, holder: "O4" }]
    },
    reveal: {
      offenseEnd: [
        { id: "O1", num: "1", x: 14, y: 15 }, { id: "O2", num: "2", x: 38, y: 15 },
        { id: "O3", num: "3", x: 52, y: 42 }, { id: "O4", num: "4", x: 31, y: 35 },
        { id: "O5", num: "5", x: 61, y: 14 }, { id: "O6", num: "6", x: 85, y: 26 }
      ],
      defenseEnd: [
        { id: "X1", num: "X1", x: 22, y: 18 }, { id: "X2", num: "X2", x: 38, y: 26 },
        { id: "X3", num: "X3", x: 58, y: 26 }, { id: "X4", num: "X4", x: 80, y: 24 },
        { id: "X5", num: "X5", x: 49, y: 15 }
      ],
      ballEvents: [{ t: 0, holder: "O4" }, { t: 0.3, from: "O4", to: "O5", duration: 0.32 }, { t: 0.72, from: "O5", toPoint: { x: 54, y: 6.5 }, duration: 0.22, isShot: true }],
      highlightZone: { x: 61, y: 14, r: 8.5, label: "Weak-Post Seal" }
    }
  },
  {
    idBase: "wp-int-cut-3",
    familyKey: "int-cut-inside-recovery",
    gameMode: "draw-cut",
    interaction: "draw-path",
    difficulty: "olympic",
    side: "defense",
    formation: "counter",
    category: "transition",
    pillar: "Transition & Counter Defense",
    title: "Transition Defense: Inside Water Recovery Angle vs Breakaway",
    blindTitle: "Transition Defense Recovery Lab",
    conceptName: "Inside Water Recovery Angle on Counter",
    context: "DEFENSE IQ (Counter Defense). #1 has a half-body lead sprinting down the left lane as ball handler #3 looks to hit the breakaway. Chasing directly at #1's hip loses the race.",
    question: "Draw X1's inside-water sprint angle to beat #1 back to the cage mouth.",
    shotClock: 20,
    offense: [
      { id: "O1", num: "1", x: 18, y: 35 },
      { id: "O3", num: "3", x: 52, y: 49 },
      { id: "O5", num: "5", x: 78, y: 34 }
    ],
    defense: [
      { id: "X1", num: "X1", x: 25, y: 52 },
      { id: "X3", num: "X3", x: 56, y: 34 },
      { id: "X5", num: "X5", x: 72, y: 24 }
    ],
    gk: { x: 49, y: 10 },
    ballCarrierId: "O3",
    correctTargetId: "X1",
    movePlayerId: "X1",
    targetX: 30,
    targetY: 18,
    tolerance: 8,
    pathWaypoints: [
      { x: 31, y: 39 },
      { x: 32, y: 27 }
    ],
    minDefenderClearance: 6.0,
    wrongReasons: {
      X3: "X3 must slow #3's middle ball advance; X3 cannot abandon #3 for the left wing.",
      X5: "X5 covers #5 on the weak-side counter lane.",
      GK: "Goalkeeper holds cage depth until the field defender recovers inside."
    },
    whyPrompt: "Why must X1 sprint an inside angle toward the post rather than swimming straight at #1?",
    whyOptions: [
      "Swimming straight at #1 lets #1 cross X1's face and commit an exclusion foul",
      "Because #1 is required to stop at the 5-meter line",
      "Taking the shortest diagonal line to the goal post restores inside water and cuts off the pass lane",
      "Because X3 will switch onto #1 from mid-pool"
    ],
    correctWhyIndex: 2,
    whyExplanation: "Chasing an attacker's outside shoulder guarantees trailing behind or drawing an exclusion. Sprinting the chord straight toward the near goal post puts X1 between #1 and the cage, taking away the direct wet outlet.",
    actualPlaySummary: "X1 sprints the inside chord cleanly back to the 2m post, forcing #3 to pull the counterattack out.",
    coachingNote: "Never chase a counterattacker's hip — sprint the shortest line to the near goal post to reclaim inside water.",
    buildup: {
      duration: 2.3,
      offenseStart: [
        { id: "O1", num: "1", x: 20, y: 58 }, { id: "O3", num: "3", x: 52, y: 68 },
        { id: "O5", num: "5", x: 78, y: 56 }
      ],
      defenseStart: [
        { id: "X1", num: "X1", x: 26, y: 70 }, { id: "X3", num: "X3", x: 55, y: 52 },
        { id: "X5", num: "X5", x: 73, y: 42 }
      ],
      ballEvents: [{ t: 0, holder: "O3" }, { t: 0.9, holder: "O3" }]
    },
    reveal: {
      offenseEnd: [
        { id: "O1", num: "1", x: 21, y: 21 }, { id: "O3", num: "3", x: 52, y: 38 },
        { id: "O5", num: "5", x: 77, y: 23 }
      ],
      defenseEnd: [
        { id: "X1", num: "X1", x: 30, y: 18 }, { id: "X3", num: "X3", x: 55, y: 29 },
        { id: "X5", num: "X5", x: 72, y: 20 }
      ],
      ballEvents: [{ t: 0, holder: "O3" }, { t: 0.35, from: "O3", to: "O1", duration: 0.3 }, { t: 0.72, holder: "X1" }],
      highlightZone: { x: 30, y: 18, r: 9, label: "Inside Water Recovery" }
    }
  },
  {
    idBase: "wp-int-cut-4",
    familyKey: "int-cut-counter-seam",
    gameMode: "draw-cut",
    interaction: "draw-path",
    difficulty: "all-american",
    side: "offense",
    formation: "counter",
    category: "transition",
    pillar: "Transition & Counterattack",
    title: "Counter Crossing Drive: Slice Through the Split Seam",
    blindTitle: "Transition Counter Seam Lab",
    conceptName: "Counter Crossing Swim into Open Seam",
    context: "Fast counter! Ball handler #3 attacks down the left-middle channel while defenders X3 and X5 split wide to contain the wings, leaving a gaping vertical seam down the middle-right.",
    question: "Draw #4's crossing swim from trailer into the open middle-right seam for a feed.",
    shotClock: 21,
    offense: [
      { id: "O1", num: "1", x: 18, y: 26 },
      { id: "O3", num: "3", x: 40, y: 45 },
      { id: "O4", num: "4", x: 64, y: 58 },
      { id: "O5", num: "5", x: 84, y: 25 }
    ],
    defense: [
      { id: "X1", num: "X1", x: 24, y: 29 },
      { id: "X3", num: "X3", x: 44, y: 30 },
      { id: "X5", num: "X5", x: 74, y: 27 }
    ],
    gk: { x: 48, y: 10 },
    ballCarrierId: "O3",
    correctTargetId: "O4",
    movePlayerId: "O4",
    targetX: 56,
    targetY: 20,
    tolerance: 8,
    pathWaypoints: [
      { x: 61, y: 44 },
      { x: 59, y: 32 }
    ],
    minDefenderClearance: 6.5,
    wrongReasons: {
      O1: "#1 is marked closely on the left sideline by X1.",
      O3: "#3 draws X3 wide to open the middle crossing seam for #4.",
      O5: "#5 pins X5 wide on the right wing."
    },
    whyPrompt: "Why does #4's crossing swim into the middle seam break the defense?",
    whyOptions: [
      "It puts two attackers inside X1's lane on the left sideline",
      "It forces #3 to pass backward to mid-pool",
      "It ensures the defense can set up a compact M-drop",
      "X3 is occupied with #3 and X5 is pinned by #5, leaving the central slot completely undefended"
    ],
    correctWhyIndex: 3,
    whyExplanation: "With the wings pinning X1 and X5 wide and #3 engaging X3 left of center, the vertical seam between X3 and X5 is wide open. A full-speed trailer swim through that gap produces a 1-on-0 finish.",
    actualPlaySummary: "#4 explodes through the central seam between X3 and X5, catching #3's lead pass in stride for a bar-down goal.",
    coachingNote: "Counter trailers shouldn't jog behind the ball — read the defenders' split and sprint through the open vertical seam.",
    buildup: {
      duration: 2.4,
      offenseStart: [
        { id: "O1", num: "1", x: 18, y: 48 }, { id: "O3", num: "3", x: 40, y: 64 },
        { id: "O4", num: "4", x: 65, y: 76 }, { id: "O5", num: "5", x: 84, y: 47 }
      ],
      defenseStart: [
        { id: "X1", num: "X1", x: 24, y: 44 }, { id: "X3", num: "X3", x: 44, y: 46 },
        { id: "X5", num: "X5", x: 74, y: 43 }
      ],
      ballEvents: [{ t: 0, holder: "O3" }, { t: 0.9, holder: "O3" }]
    },
    reveal: {
      offenseEnd: [
        { id: "O1", num: "1", x: 18, y: 24 }, { id: "O3", num: "3", x: 40, y: 41 },
        { id: "O4", num: "4", x: 56, y: 20 }, { id: "O5", num: "5", x: 84, y: 24 }
      ],
      defenseEnd: [
        { id: "X1", num: "X1", x: 24, y: 27 }, { id: "X3", num: "X3", x: 45, y: 29 },
        { id: "X5", num: "X5", x: 74, y: 25 }
      ],
      ballEvents: [{ t: 0, holder: "O3" }, { t: 0.3, from: "O3", to: "O4", duration: 0.3 }, { t: 0.72, from: "O4", toPoint: { x: 53, y: 6.5 }, duration: 0.22, isShot: true }],
      highlightZone: { x: 56, y: 20, r: 9, label: "Central Counter Seam" }
    }
  },

  // -----------------------------------------------------------------------
  // MODE 3: gameMode = "sequence" (chainSteps + reactionMoves) — 4 families
  // -----------------------------------------------------------------------
  {
    idBase: "wp-int-seq-1",
    familyKey: "int-seq-flatten-entry",
    gameMode: "sequence",
    interaction: "sequence",
    difficulty: "all-american",
    side: "offense",
    formation: "3-3",
    category: "half-court",
    pillar: "Center Entry & Seal",
    title: "3-Step Press Attack: Flatten Wing -> Wet Entry -> Weak-Side Skip",
    blindTitle: "6-on-6 Live Sequence Lab",
    conceptName: "Flatten Press -> Collapse -> Entry -> Skip Finish",
    context: "6-on-6 vs press. #2 has the ball on the left flat, but #1 floated too high, letting X1 stunt inside onto #6. Execute the full 3-step sequence as the defense reacts.",
    question: "Step 1: Drag #1 down to flatten X1, then read the entry pass and double-team kick-out.",
    shotClock: 16,
    offense: [
      { id: "O1", num: "1", x: 16, y: 29 },
      { id: "O2", num: "2", x: 29, y: 37 },
      { id: "O3", num: "3", x: 50, y: 47 },
      { id: "O4", num: "4", x: 71, y: 38 },
      { id: "O5", num: "5", x: 85, y: 19 },
      { id: "O6", num: "6", x: 47, y: 17 }
    ],
    defense: [
      { id: "X1", num: "X1", x: 24, y: 25 },
      { id: "X2", num: "X2", x: 32, y: 34 },
      { id: "X3", num: "X3", x: 50, y: 43 },
      { id: "X4", num: "X4", x: 69, y: 35 },
      { id: "X5", num: "X5", x: 79, y: 21 },
      { id: "X6", num: "X6", x: 51, y: 14 }
    ],
    gk: { x: 48, y: 10 },
    ballCarrierId: "O2",
    correctTargetId: "O5",
    wrongReasons: {
      O1: "#1 already flattened X1 in Step 1 — read the collapse on #6.",
      O2: "#2 already fed #6; the ball is now at 2m facing a double-team.",
      O3: "#3 is covered by X3 up top.",
      O4: "#4 is guarded by X4 on the right flat.",
      O6: "#6 is double-teamed by X5 and X6 — kick out to the abandoned weak wing."
    },
    whyPrompt: "Why does flattening #1 first unlock the skip pass to #5 two moves later?",
    whyOptions: [
      "Flattening #1 pulls X1 out of the entry lane so #6 gets the ball, forcing weak-side X5 to crash and leave #5 open",
      "Flattening #1 puts the goalkeeper out of position on the near post",
      "Because X2 leaves #2 to double-team #1 in the corner",
      "Because #6 is not allowed to shoot from 2 meters in 6-on-6"
    ],
    correctWhyIndex: 0,
    whyExplanation: "Spacing creates the entry, and the entry creates the collapse. Pulling X1 out to the 2m wing opens the wet pass to #6, which forces X5 to crash inside and leaves #5 wide open cross-cage.",
    actualPlaySummary: "#1 flattens X1 to the goal line, #2 hits #6 inside, and #6 skips out of the X5 crash to #5 for an uncontested bar-in finish.",
    coachingNote: "Wing depth unlocks 2m entry, and 2m pressure unlocks the weak-side skip.",
    chainSteps: [
      {
        stepNum: 1,
        prompt: "Step 1 of 3 — Drag #1 down to the 2m wing corner to flatten X1 out of the center lane.",
        interaction: "drag-position",
        carrierId: "O2",
        movePlayerId: "O1",
        targetX: 14,
        targetY: 16,
        tolerance: 7.5,
        correctTargetId: "O1",
        correctId: "O1",
        wrongReasons: {
          O2: "#2 waits with the ball until #1 clears X1 out of the entry lane.",
          O6: "#6 already holds inside seal; clear the strong-side wing first."
        },
        offenseStart: [
          { id: "O1", num: "1", x: 16, y: 29 }, { id: "O2", num: "2", x: 29, y: 37 },
          { id: "O3", num: "3", x: 50, y: 47 }, { id: "O4", num: "4", x: 71, y: 38 },
          { id: "O5", num: "5", x: 85, y: 19 }, { id: "O6", num: "6", x: 47, y: 17 }
        ],
        defenseStart: [
          { id: "X1", num: "X1", x: 24, y: 25 }, { id: "X2", num: "X2", x: 32, y: 34 },
          { id: "X3", num: "X3", x: 50, y: 43 }, { id: "X4", num: "X4", x: 69, y: 35 },
          { id: "X5", num: "X5", x: 79, y: 21 }, { id: "X6", num: "X6", x: 51, y: 14 }
        ],
        reactionMoves: [
          { id: "X1", toX: 19, toY: 17 },
          { id: "X4", toX: 66, toY: 32 }
        ],
        offenseAfter: [
          { id: "O1", num: "1", x: 14, y: 16 }, { id: "O2", num: "2", x: 29, y: 37 },
          { id: "O3", num: "3", x: 50, y: 47 }, { id: "O4", num: "4", x: 71, y: 38 },
          { id: "O5", num: "5", x: 85, y: 19 }, { id: "O6", num: "6", x: 47, y: 17 }
        ],
        defenseAfter: [
          { id: "X1", num: "X1", x: 19, y: 17 }, { id: "X2", num: "X2", x: 32, y: 34 },
          { id: "X3", num: "X3", x: 50, y: 43 }, { id: "X4", num: "X4", x: 66, y: 32 },
          { id: "X5", num: "X5", x: 79, y: 21 }, { id: "X6", num: "X6", x: 51, y: 14 }
        ]
      },
      {
        stepNum: 2,
        prompt: "Step 2 of 3 — X1 flattened out! Tap the open 2m entry target.",
        interaction: "pass",
        carrierId: "O2",
        correctTargetId: "O6",
        correctId: "O6",
        passType: "wet",
        passEvent: { from: "O2", to: "O6", passType: "wet" },
        wrongReasons: {
          O1: "Passing to #1 lets X1 stay tight; #6 has a clean 1-on-1 wet entry window.",
          O3: "Resetting to #3 wastes the 2m window #1 just created.",
          O4: "Swinging cross-top lets X1 recover inside.",
          O5: "Skip pass is guarded by X5 before #6 touches the ball."
        },
        offenseStart: [
          { id: "O1", num: "1", x: 14, y: 16 }, { id: "O2", num: "2", x: 29, y: 37 },
          { id: "O3", num: "3", x: 50, y: 47 }, { id: "O4", num: "4", x: 71, y: 38 },
          { id: "O5", num: "5", x: 85, y: 19 }, { id: "O6", num: "6", x: 47, y: 17 }
        ],
        defenseStart: [
          { id: "X1", num: "X1", x: 19, y: 17 }, { id: "X2", num: "X2", x: 32, y: 34 },
          { id: "X3", num: "X3", x: 50, y: 43 }, { id: "X4", num: "X4", x: 66, y: 32 },
          { id: "X5", num: "X5", x: 79, y: 21 }, { id: "X6", num: "X6", x: 51, y: 14 }
        ],
        reactionMoves: [
          { id: "X5", toX: 59, toY: 16 },
          { id: "X4", toX: 60, toY: 28 }
        ],
        offenseAfter: [
          { id: "O1", num: "1", x: 14, y: 16 }, { id: "O2", num: "2", x: 29, y: 37 },
          { id: "O3", num: "3", x: 50, y: 47 }, { id: "O4", num: "4", x: 71, y: 38 },
          { id: "O5", num: "5", x: 85, y: 19 }, { id: "O6", num: "6", x: 47, y: 17 }
        ],
        defenseAfter: [
          { id: "X1", num: "X1", x: 19, y: 17 }, { id: "X2", num: "X2", x: 32, y: 34 },
          { id: "X3", num: "X3", x: 50, y: 43 }, { id: "X4", num: "X4", x: 60, y: 28 },
          { id: "X5", num: "X5", x: 59, y: 16 }, { id: "X6", num: "X6", x: 51, y: 14 }
        ]
      },
      {
        stepNum: 3,
        prompt: "Step 3 of 3 — X5 crashed hard onto 2m! Tap the wide-open shooter for the finish.",
        interaction: "pass",
        carrierId: "O6",
        correctTargetId: "O5",
        correctId: "O5",
        allowGoal: true,
        passType: "dry",
        passEvent: { from: "O6", to: "O5", passType: "dry" },
        wrongReasons: {
          O1: "X1 is tight on #1; look opposite to the side X5 just vacated.",
          O2: "X2 is pressed on #2; #5 is completely unmarked on the weak wing.",
          O3: "#3 is guarded high by X3.",
          O4: "X4 is closer to #4 than X5 is to #5 — hit #5 at 2m.",
          GOAL: "Shooting through a triple-crash draws a turnover or block — kick it out!"
        },
        offenseStart: [
          { id: "O1", num: "1", x: 14, y: 16 }, { id: "O2", num: "2", x: 29, y: 37 },
          { id: "O3", num: "3", x: 50, y: 47 }, { id: "O4", num: "4", x: 71, y: 38 },
          { id: "O5", num: "5", x: 85, y: 19 }, { id: "O6", num: "6", x: 47, y: 17 }
        ],
        defenseStart: [
          { id: "X1", num: "X1", x: 19, y: 17 }, { id: "X2", num: "X2", x: 32, y: 34 },
          { id: "X3", num: "X3", x: 50, y: 43 }, { id: "X4", num: "X4", x: 60, y: 28 },
          { id: "X5", num: "X5", x: 59, y: 16 }, { id: "X6", num: "X6", x: 51, y: 14 }
        ],
        reactionMoves: [
          { id: "X5", toX: 73, toY: 18 }
        ],
        offenseAfter: [
          { id: "O1", num: "1", x: 14, y: 16 }, { id: "O2", num: "2", x: 29, y: 37 },
          { id: "O3", num: "3", x: 50, y: 47 }, { id: "O4", num: "4", x: 71, y: 38 },
          { id: "O5", num: "5", x: 85, y: 19 }, { id: "O6", num: "6", x: 47, y: 17 }
        ],
        defenseAfter: [
          { id: "X1", num: "X1", x: 19, y: 17 }, { id: "X2", num: "X2", x: 32, y: 34 },
          { id: "X3", num: "X3", x: 50, y: 43 }, { id: "X4", num: "X4", x: 63, y: 28 },
          { id: "X5", num: "X5", x: 73, toY: undefined, y: 18 }, { id: "X6", num: "X6", x: 51, y: 14 }
        ].map(p => ({ id: p.id, num: p.num, x: p.x, y: p.y }))
      }
    ],
    buildup: {
      duration: 2.5,
      offenseStart: [
        { id: "O1", num: "1", x: 16, y: 29 }, { id: "O2", num: "2", x: 29, y: 39 },
        { id: "O3", num: "3", x: 50, y: 48 }, { id: "O4", num: "4", x: 71, y: 38 },
        { id: "O5", num: "5", x: 85, y: 19 }, { id: "O6", num: "6", x: 47, y: 18 }
      ],
      defenseStart: [
        { id: "X1", num: "X1", x: 24, y: 25 }, { id: "X2", num: "X2", x: 32, y: 35 },
        { id: "X3", num: "X3", x: 50, y: 44 }, { id: "X4", num: "X4", x: 69, y: 35 },
        { id: "X5", num: "X5", x: 79, y: 21 }, { id: "X6", num: "X6", x: 51, y: 14 }
      ],
      ballEvents: [{ t: 0, holder: "O3" }, { t: 0.4, from: "O3", to: "O2", duration: 0.3 }, { t: 0.8, holder: "O2" }]
    },
    reveal: {
      offenseEnd: [
        { id: "O1", num: "1", x: 14, y: 16 }, { id: "O2", num: "2", x: 29, y: 37 },
        { id: "O3", num: "3", x: 50, y: 47 }, { id: "O4", num: "4", x: 71, y: 38 },
        { id: "O5", num: "5", x: 85, y: 19 }, { id: "O6", num: "6", x: 47, y: 17 }
      ],
      defenseEnd: [
        { id: "X1", num: "X1", x: 19, y: 17 }, { id: "X2", num: "X2", x: 32, y: 34 },
        { id: "X3", num: "X3", x: 50, y: 43 }, { id: "X4", num: "X4", x: 63, y: 28 },
        { id: "X5", num: "X5", x: 73, y: 18 }, { id: "X6", num: "X6", x: 51, y: 14 }
      ],
      ballEvents: [
        { t: 0, holder: "O2" },
        { t: 0.22, from: "O2", to: "O6", duration: 0.28 },
        { t: 0.55, from: "O6", to: "O5", duration: 0.26 },
        { t: 0.85, from: "O5", toPoint: { x: 54, y: 6.5 }, duration: 0.2, isShot: true }
      ],
      highlightZone: { x: 85, y: 19, r: 9, label: "Weak Wing Finish" }
    }
  },
  {
    idBase: "wp-int-seq-2",
    familyKey: "int-seq-6on5-drive-goal",
    gameMode: "sequence",
    interaction: "sequence",
    difficulty: "olympic",
    side: "offense",
    formation: "4-2",
    category: "6-on-5",
    pillar: "6-on-5 Powerplay",
    title: "6-on-5 3-Step Attack: Draw-Cut -> Help Collapse -> Weak Post GOAL",
    blindTitle: "6-on-5 Live Sequence Lab",
    conceptName: "6-on-5 Drive Draw Cut -> Help -> Weak Post -> GOAL",
    context: "Olympic 6-on-5. #5 holds the ball on the right flat while #4 threatens a strong-side drive cut to pull defensive help off the weak post (#3).",
    question: "Execute the 3-step sequence: draw #4's cut, feed the open weak post, and finish on cage.",
    shotClock: 13,
    allowGoal: true,
    offense: [
      { id: "O1", num: "1", x: 14, y: 15 },
      { id: "O2", num: "2", x: 38, y: 15 },
      { id: "O3", num: "3", x: 62, y: 14 },
      { id: "O4", num: "4", x: 33, y: 36 },
      { id: "O5", num: "5", x: 67, y: 35 },
      { id: "O6", num: "6", x: 86, y: 15 }
    ],
    defense: [
      { id: "X1", num: "X1", x: 22, y: 18 },
      { id: "X2", num: "X2", x: 36, y: 28 },
      { id: "X3", num: "X3", x: 64, y: 27 },
      { id: "X4", num: "X4", x: 79, y: 18 },
      { id: "X5", num: "X5", x: 51, y: 15 }
    ],
    gk: { x: 51, y: 10 },
    ballCarrierId: "O5",
    correctTargetId: "O3",
    wrongReasons: {
      O1: "#1 is marked by X1 on the far wing.",
      O2: "#2 seals strong-side while #3 opens on the weak post.",
      O4: "#4 already completed the decoy draw cut.",
      O5: "#5 has a blocked shot lane from X3.",
      O6: "#6 holds X4 wide on the right wing."
    },
    whyPrompt: "Why did #4's draw-cut create a 1-on-0 finish at the weak post?",
    whyOptions: [
      "Because the goalkeeper swam out to guard #4 at the 5-meter line",
      "Because #5 shot through two defenders",
      "Because #1 screened X4 on the opposite side",
      "Because X5 abandoned the weak post to help X2 contain #4's 3-meter drive"
    ],
    correctWhyIndex: 3,
    whyExplanation: "A disciplined 6-on-5 drive forces the bottom defender (X5) to pinch ball-side. The instant X5 commits to #4's cut, #5 whips the pass across to #3 sealing inside at 2m for a bar-in goal.",
    actualPlaySummary: "#4 cuts hard into the slot to pull X5, #5 fires cross-seam to #3, and #3 buries the quick shot past the sliding keeper.",
    coachingNote: "Use decoy drives in 6-on-5 to bend the bottom defender's hips — then punish the vacated back post.",
    chainSteps: [
      {
        stepNum: 1,
        prompt: "Step 1 of 3 — Draw #4's decoy drive cut into the left slot to pull X2 and X5.",
        interaction: "draw-path",
        carrierId: "O5",
        movePlayerId: "O4",
        pathWaypoints: [{ x: 35, y: 28 }],
        targetX: 39,
        targetY: 20,
        tolerance: 7.5,
        minDefenderClearance: 5.0,
        correctTargetId: "O4",
        correctId: "O4",
        wrongReasons: {
          O5: "Move #4 first to bend the defense before passing."
        },
        offenseStart: [
          { id: "O1", num: "1", x: 14, y: 15 }, { id: "O2", num: "2", x: 38, y: 15 },
          { id: "O3", num: "3", x: 62, y: 14 }, { id: "O4", num: "4", x: 33, y: 36 },
          { id: "O5", num: "5", x: 67, y: 35 }, { id: "O6", num: "6", x: 86, y: 15 }
        ],
        defenseStart: [
          { id: "X1", num: "X1", x: 22, y: 18 }, { id: "X2", num: "X2", x: 36, y: 28 },
          { id: "X3", num: "X3", x: 64, y: 27 }, { id: "X4", num: "X4", x: 79, y: 18 },
          { id: "X5", num: "X5", x: 51, y: 15 }
        ],
        reactionMoves: [
          { id: "X2", toX: 40, toY: 23 },
          { id: "X5", toX: 45, toY: 16 }
        ],
        offenseAfter: [
          { id: "O1", num: "1", x: 14, y: 15 }, { id: "O2", num: "2", x: 38, y: 15 },
          { id: "O3", num: "3", x: 62, y: 14 }, { id: "O4", num: "4", x: 39, y: 20 },
          { id: "O5", num: "5", x: 67, y: 35 }, { id: "O6", num: "6", x: 86, y: 15 }
        ],
        defenseAfter: [
          { id: "X1", num: "X1", x: 22, y: 18 }, { id: "X2", num: "X2", x: 40, y: 23 },
          { id: "X3", num: "X3", x: 64, y: 27 }, { id: "X4", num: "X4", x: 79, y: 18 },
          { id: "X5", num: "X5", x: 45, y: 16 }
        ]
      },
      {
        stepNum: 2,
        prompt: "Step 2 of 3 — X5 pinched onto #4's drive! Swing the pass to the open post.",
        interaction: "pass",
        carrierId: "O5",
        correctTargetId: "O3",
        correctId: "O3",
        passType: "dry",
        passEvent: { from: "O5", to: "O3", passType: "dry" },
        wrongReasons: {
          O1: "Cross-pool pass takes too long while #3 is standing alone at 2m.",
          O2: "X5 just pinched right next to #2!",
          O4: "X2 and X5 both collapsed onto #4 — don't force the decoy.",
          O6: "X4 covers #6 on the wing while #3 is wide open in front of the cage."
        },
        offenseStart: [
          { id: "O1", num: "1", x: 14, y: 15 }, { id: "O2", num: "2", x: 38, y: 15 },
          { id: "O3", num: "3", x: 62, y: 14 }, { id: "O4", num: "4", x: 39, y: 20 },
          { id: "O5", num: "5", x: 67, y: 35 }, { id: "O6", num: "6", x: 86, y: 15 }
        ],
        defenseStart: [
          { id: "X1", num: "X1", x: 22, y: 18 }, { id: "X2", num: "X2", x: 40, y: 23 },
          { id: "X3", num: "X3", x: 64, y: 27 }, { id: "X4", num: "X4", x: 79, y: 18 },
          { id: "X5", num: "X5", x: 45, y: 16 }
        ],
        reactionMoves: [
          { id: "X3", toX: 61, toY: 21 },
          { id: "X5", toX: 52, toY: 16 }
        ],
        offenseAfter: [
          { id: "O1", num: "1", x: 14, y: 15 }, { id: "O2", num: "2", x: 38, y: 15 },
          { id: "O3", num: "3", x: 61, y: 13.5 }, { id: "O4", num: "4", x: 39, y: 20 },
          { id: "O5", num: "5", x: 67, y: 35 }, { id: "O6", num: "6", x: 86, y: 15 }
        ],
        defenseAfter: [
          { id: "X1", num: "X1", x: 22, y: 18 }, { id: "X2", num: "X2", x: 41, y: 22 },
          { id: "X3", num: "X3", x: 61, y: 21 }, { id: "X4", num: "X4", x: 79, y: 18 },
          { id: "X5", num: "X5", x: 52, y: 16 }
        ]
      },
      {
        stepNum: 3,
        prompt: "Step 3 of 3 — #3 catches inside with the keeper late! Tap the Cage to finish.",
        interaction: "shoot",
        carrierId: "O3",
        correctTargetId: "GOAL",
        correctId: "GOAL",
        allowGoal: true,
        shotPoint: { x: 54, y: 6.5 },
        wrongReasons: {
          O1: "No extra pass needed — you are 2 meters in front of an open cage!",
          O2: "Don't pass across X5 when you already have an open 2m finish.",
          O5: "Never reset backward from an uncontested 2m post catch.",
          O6: "Finish immediately on the cage before X4/X3 recover!"
        },
        offenseStart: [
          { id: "O1", num: "1", x: 14, y: 15 }, { id: "O2", num: "2", x: 38, y: 15 },
          { id: "O3", num: "3", x: 61, y: 13.5 }, { id: "O4", num: "4", x: 39, y: 20 },
          { id: "O5", num: "5", x: 67, y: 35 }, { id: "O6", num: "6", x: 86, y: 15 }
        ],
        defenseStart: [
          { id: "X1", num: "X1", x: 22, y: 18 }, { id: "X2", num: "X2", x: 41, y: 22 },
          { id: "X3", num: "X3", x: 61, y: 21 }, { id: "X4", num: "X4", x: 79, y: 18 },
          { id: "X5", num: "X5", x: 52, y: 16 }
        ],
        reactionMoves: [],
        offenseAfter: [
          { id: "O1", num: "1", x: 14, y: 15 }, { id: "O2", num: "2", x: 38, y: 15 },
          { id: "O3", num: "3", x: 61, y: 13.5 }, { id: "O4", num: "4", x: 39, y: 20 },
          { id: "O5", num: "5", x: 67, y: 35 }, { id: "O6", num: "6", x: 86, y: 15 }
        ],
        defenseAfter: [
          { id: "X1", num: "X1", x: 22, y: 18 }, { id: "X2", num: "X2", x: 41, y: 22 },
          { id: "X3", num: "X3", x: 61, y: 21 }, { id: "X4", num: "X4", x: 79, y: 18 },
          { id: "X5", num: "X5", x: 52, y: 16 }
        ]
      }
    ],
    buildup: {
      duration: 2.5,
      offenseStart: [
        { id: "O1", num: "1", x: 14, y: 15 }, { id: "O2", num: "2", x: 38, y: 15 },
        { id: "O3", num: "3", x: 62, y: 14 }, { id: "O4", num: "4", x: 33, y: 37 },
        { id: "O5", num: "5", x: 67, y: 36 }, { id: "O6", num: "6", x: 86, y: 15 }
      ],
      defenseStart: [
        { id: "X1", num: "X1", x: 22, y: 18 }, { id: "X2", num: "X2", x: 36, y: 29 },
        { id: "X3", num: "X3", x: 64, y: 28 }, { id: "X4", num: "X4", x: 79, y: 18 },
        { id: "X5", num: "X5", x: 51, y: 15 }
      ],
      ballEvents: [{ t: 0, holder: "O4" }, { t: 0.4, from: "O4", to: "O5", duration: 0.3 }, { t: 0.8, holder: "O5" }]
    },
    reveal: {
      offenseEnd: [
        { id: "O1", num: "1", x: 14, y: 15 }, { id: "O2", num: "2", x: 38, y: 15 },
        { id: "O3", num: "3", x: 61, y: 13.5 }, { id: "O4", num: "4", x: 39, y: 20 },
        { id: "O5", num: "5", x: 67, y: 35 }, { id: "O6", num: "6", x: 86, y: 15 }
      ],
      defenseEnd: [
        { id: "X1", num: "X1", x: 22, y: 18 }, { id: "X2", num: "X2", x: 41, y: 22 },
        { id: "X3", num: "X3", x: 61, y: 21 }, { id: "X4", num: "X4", x: 79, y: 18 },
        { id: "X5", num: "X5", x: 52, y: 16 }
      ],
      ballEvents: [
        { t: 0, holder: "O5" },
        { t: 0.25, from: "O5", to: "O3", duration: 0.28 },
        { t: 0.65, from: "O3", toPoint: { x: 54, y: 6.5 }, duration: 0.22, isShot: true }
      ],
      highlightZone: { x: 61, y: 13.5, r: 9, label: "6-on-5 Weak Post Goal" }
    }
  },
  {
    idBase: "wp-int-seq-3",
    familyKey: "int-seq-crash-recover-steal",
    gameMode: "sequence",
    interaction: "sequence",
    difficulty: "olympic",
    side: "defense",
    formation: "3-3",
    category: "half-court",
    pillar: "Crash & Zone Recovery",
    title: "Defense 3-Step: Crash Step -> Closeout Recovery -> Steal Lane",
    blindTitle: "6-on-6 Defense Sequence Lab",
    conceptName: "Weak-Side Crash -> Ball Reversal -> Closeout -> Steal Lane",
    context: "DEFENSE IQ (6-on-6). #2 catches on the left flat eyeing #6 at 2m. Execute the weak-side crash, recover on the ball reversal, and jump the outlet passing lane.",
    question: "Execute the 3-step defensive sequence: crash X4, recover onto #4, then jump the bailout lane.",
    shotClock: 14,
    offense: [
      { id: "O1", num: "1", x: 16, y: 20 },
      { id: "O2", num: "2", x: 28, y: 36 },
      { id: "O3", num: "3", x: 50, y: 46 },
      { id: "O4", num: "4", x: 73, y: 36 },
      { id: "O5", num: "5", x: 85, y: 18 },
      { id: "O6", num: "6", x: 49, y: 17 }
    ],
    defense: [
      { id: "X1", num: "X1", x: 20, y: 21 },
      { id: "X2", num: "X2", x: 31, y: 34 },
      { id: "X3", num: "X3", x: 50, y: 42 },
      { id: "X4", num: "X4", x: 70, y: 34 },
      { id: "X5", num: "X5", x: 80, y: 20 },
      { id: "X6", num: "X6", x: 51, y: 14 }
    ],
    gk: { x: 48, y: 10 },
    ballCarrierId: "O2",
    correctTargetId: "X4",
    wrongReasons: {
      X1: "X1 holds #1 on the strong wing.",
      X2: "X2 pressures #2 at the ball.",
      X3: "X3 stays connected to #3 at the point.",
      X6: "X6 battles behind #6 without fouling.",
      GK: "Goalkeeper holds near-post position."
    },
    whyPrompt: "Why does X4's crash-and-recover set up X5's steal on the wing?",
    whyOptions: [
      "Crashing denies the 2m entry; recovering on #4 takes away the 5m shot and funnels #4 into a predictable bailout to #5",
      "Because X4 stays in the 2m zone and lets #4 shoot freely",
      "Because #5 steps out of bounds on the reversal",
      "Because X6 leaves center to guard the wing"
    ],
    correctWhyIndex: 0,
    whyExplanation: "Great team defense pairs a stunt/crash with an aggressive high-hip closeout. When X4 denies 2m and immediately recovers onto #4's shooting arm, #4 is forced into a rushed wing bailout that X5 reads and intercepts.",
    actualPlaySummary: "X4 crashes to deter the 2m feed, recovers onto #4 on the reversal, and X5 jumps the forced wing pass for a breakaway steal.",
    coachingNote: "Crash with high hips so you can explode back out on the ball reversal and funnel the perimeter into a wing trap.",
    chainSteps: [
      {
        stepNum: 1,
        prompt: "Step 1 of 3 — Drag weak-side flat defender X4 into the 2m crash step to shut down #6.",
        interaction: "drag-position",
        carrierId: "O2",
        movePlayerId: "X4",
        targetX: 58,
        targetY: 25,
        tolerance: 8,
        correctTargetId: "X4",
        correctId: "X4",
        wrongReasons: {
          X1: "Ball-side wing X1 stays on #1.",
          X2: "X2 keeps pressure on the ball."
        },
        offenseStart: [
          { id: "O1", num: "1", x: 16, y: 20 }, { id: "O2", num: "2", x: 28, y: 36 },
          { id: "O3", num: "3", x: 50, y: 46 }, { id: "O4", num: "4", x: 73, y: 36 },
          { id: "O5", num: "5", x: 85, y: 18 }, { id: "O6", num: "6", x: 49, y: 17 }
        ],
        defenseStart: [
          { id: "X1", num: "X1", x: 20, y: 21 }, { id: "X2", num: "X2", x: 31, y: 34 },
          { id: "X3", num: "X3", x: 50, y: 42 }, { id: "X4", num: "X4", x: 70, y: 34 },
          { id: "X5", num: "X5", x: 80, y: 20 }, { id: "X6", num: "X6", x: 51, y: 14 }
        ],
        reactionMoves: [
          { id: "O3", toX: 50, toY: 45 },
          { id: "O4", toX: 73, toY: 35 }
        ],
        offenseAfter: [
          { id: "O1", num: "1", x: 16, y: 20 }, { id: "O2", num: "2", x: 28, y: 36 },
          { id: "O3", num: "3", x: 50, y: 45 }, { id: "O4", num: "4", x: 73, y: 35 },
          { id: "O5", num: "5", x: 85, y: 18 }, { id: "O6", num: "6", x: 49, y: 17 }
        ],
        defenseAfter: [
          { id: "X1", num: "X1", x: 20, y: 21 }, { id: "X2", num: "X2", x: 31, y: 34 },
          { id: "X3", num: "X3", x: 50, y: 42 }, { id: "X4", num: "X4", x: 58, y: 25 },
          { id: "X5", num: "X5", x: 80, y: 20 }, { id: "X6", num: "X6", x: 51, y: 14 }
        ]
      },
      {
        stepNum: 2,
        prompt: "Step 2 of 3 — Ball reversed through #3 to #4! Recover X4 out to close down #4's shot.",
        interaction: "drag-position",
        carrierId: "O4",
        movePlayerId: "X4",
        targetX: 70,
        targetY: 32,
        tolerance: 8,
        correctTargetId: "X4",
        correctId: "X4",
        wrongReasons: {
          X5: "Recover X4 back onto #4 first so X5 can stay poised to jump the wing lane."
        },
        offenseStart: [
          { id: "O1", num: "1", x: 16, y: 20 }, { id: "O2", num: "2", x: 28, y: 36 },
          { id: "O3", num: "3", x: 50, y: 45 }, { id: "O4", num: "4", x: 73, y: 35 },
          { id: "O5", num: "5", x: 85, y: 18 }, { id: "O6", num: "6", x: 49, y: 17 }
        ],
        defenseStart: [
          { id: "X1", num: "X1", x: 20, y: 21 }, { id: "X2", num: "X2", x: 31, y: 34 },
          { id: "X3", num: "X3", x: 50, y: 42 }, { id: "X4", num: "X4", x: 58, y: 25 },
          { id: "X5", num: "X5", x: 80, y: 20 }, { id: "X6", num: "X6", x: 51, y: 14 }
        ],
        reactionMoves: [
          { id: "O5", toX: 85, toY: 18 }
        ],
        offenseAfter: [
          { id: "O1", num: "1", x: 16, y: 20 }, { id: "O2", num: "2", x: 28, y: 36 },
          { id: "O3", num: "3", x: 50, y: 45 }, { id: "O4", num: "4", x: 73, y: 35 },
          { id: "O5", num: "5", x: 85, y: 18 }, { id: "O6", num: "6", x: 49, y: 17 }
        ],
        defenseAfter: [
          { id: "X1", num: "X1", x: 20, y: 21 }, { id: "X2", num: "X2", x: 31, y: 34 },
          { id: "X3", num: "X3", x: 50, y: 42 }, { id: "X4", num: "X4", x: 70, y: 32 },
          { id: "X5", num: "X5", x: 80, y: 20 }, { id: "X6", num: "X6", x: 51, y: 14 }
        ]
      },
      {
        stepNum: 3,
        prompt: "Step 3 of 3 — #4 is pressured and telegraphs a bailout to #5! Tap the defender who jumps the lane.",
        interaction: "pass",
        carrierId: "O4",
        correctTargetId: "X5",
        correctId: "X5",
        wrongReasons: {
          X1: "X1 is across the pool guarding #1.",
          X2: "X2 is on the left flat.",
          X3: "X3 guards #3 at point.",
          X4: "X4 already closed out #4's shooting arm — X5 jumps the wing outlet.",
          X6: "X6 stays anchored on #6 at 2m."
        },
        offenseStart: [
          { id: "O1", num: "1", x: 16, y: 20 }, { id: "O2", num: "2", x: 28, y: 36 },
          { id: "O3", num: "3", x: 50, y: 45 }, { id: "O4", num: "4", x: 73, y: 35 },
          { id: "O5", num: "5", x: 85, y: 18 }, { id: "O6", num: "6", x: 49, y: 17 }
        ],
        defenseStart: [
          { id: "X1", num: "X1", x: 20, y: 21 }, { id: "X2", num: "X2", x: 31, y: 34 },
          { id: "X3", num: "X3", x: 50, y: 42 }, { id: "X4", num: "X4", x: 70, y: 32 },
          { id: "X5", num: "X5", x: 80, y: 20 }, { id: "X6", num: "X6", x: 51, y: 14 }
        ],
        reactionMoves: [
          { id: "X5", toX: 77, toY: 27 }
        ],
        offenseAfter: [
          { id: "O1", num: "1", x: 16, y: 20 }, { id: "O2", num: "2", x: 28, y: 36 },
          { id: "O3", num: "3", x: 50, y: 45 }, { id: "O4", num: "4", x: 73, y: 35 },
          { id: "O5", num: "5", x: 85, y: 18 }, { id: "O6", num: "6", x: 49, y: 17 }
        ],
        defenseAfter: [
          { id: "X1", num: "X1", x: 20, y: 21 }, { id: "X2", num: "X2", x: 31, y: 34 },
          { id: "X3", num: "X3", x: 50, y: 42 }, { id: "X4", num: "X4", x: 70, y: 32 },
          { id: "X5", num: "X5", x: 77, y: 27 }, { id: "X6", num: "X6", x: 51, y: 14 }
        ]
      }
    ],
    buildup: {
      duration: 2.5,
      offenseStart: [
        { id: "O1", num: "1", x: 16, y: 20 }, { id: "O2", num: "2", x: 28, y: 38 },
        { id: "O3", num: "3", x: 50, y: 47 }, { id: "O4", num: "4", x: 73, y: 37 },
        { id: "O5", num: "5", x: 85, y: 19 }, { id: "O6", num: "6", x: 49, y: 18 }
      ],
      defenseStart: [
        { id: "X1", num: "X1", x: 20, y: 21 }, { id: "X2", num: "X2", x: 31, y: 35 },
        { id: "X3", num: "X3", x: 50, y: 43 }, { id: "X4", num: "X4", x: 70, y: 35 },
        { id: "X5", num: "X5", x: 80, y: 20 }, { id: "X6", num: "X6", x: 51, y: 14 }
      ],
      ballEvents: [{ t: 0, holder: "O3" }, { t: 0.4, from: "O3", to: "O2", duration: 0.3 }, { t: 0.8, holder: "O2" }]
    },
    reveal: {
      offenseEnd: [
        { id: "O1", num: "1", x: 16, y: 20 }, { id: "O2", num: "2", x: 28, y: 36 },
        { id: "O3", num: "3", x: 50, y: 45 }, { id: "O4", num: "4", x: 73, y: 35 },
        { id: "O5", num: "5", x: 85, y: 18 }, { id: "O6", num: "6", x: 49, y: 17 }
      ],
      defenseEnd: [
        { id: "X1", num: "X1", x: 20, y: 21 }, { id: "X2", num: "X2", x: 31, y: 34 },
        { id: "X3", num: "X3", x: 50, y: 42 }, { id: "X4", num: "X4", x: 70, y: 32 },
        { id: "X5", num: "X5", x: 77, y: 27 }, { id: "X6", num: "X6", x: 51, y: 14 }
      ],
      ballEvents: [
        { t: 0, holder: "O2" },
        { t: 0.25, from: "O2", to: "O3", duration: 0.2 },
        { t: 0.48, from: "O3", to: "O4", duration: 0.2 },
        { t: 0.72, from: "O4", to: "O5", duration: 0.2 },
        { t: 0.9, holder: "X5" }
      ],
      highlightZone: { x: 77, y: 27, r: 9, label: "X5 Lane Steal" }
    }
  },
  {
    idBase: "wp-int-seq-4",
    familyKey: "int-seq-counter-outlet",
    gameMode: "sequence",
    interaction: "sequence",
    difficulty: "varsity",
    side: "offense",
    formation: "counter",
    category: "transition",
    pillar: "Transition & Counterattack",
    title: "Counter 3-Step: Sprint Lane -> Wet Outlet -> Far-Post Finish",
    blindTitle: "Transition Counter Sequence Lab",
    conceptName: "Counter Lane Sprint Drag -> Outlet Wet Pass -> Far-Post Finish",
    context: "Turnover at mid-pool! #3 has the ball ready to outlet while #1 breaks past X1 on the left lane and #5 sprints the far lane.",
    question: "Execute the counter: sprint #1 into open water, fire the wet outlet, then hit the far-post finish.",
    shotClock: 24,
    offense: [
      { id: "O1", num: "1", x: 24, y: 55 },
      { id: "O3", num: "3", x: 48, y: 60 },
      { id: "O5", num: "5", x: 74, y: 46 }
    ],
    defense: [
      { id: "X1", num: "X1", x: 30, y: 47 },
      { id: "X5", num: "X5", x: 60, y: 33 }
    ],
    gk: { x: 49, y: 10 },
    ballCarrierId: "O3",
    correctTargetId: "O5",
    wrongReasons: {
      O1: "#1 draws the goalie and X5 inside — finish to #5 on the far post!",
      O3: "#3 is trailing at mid-pool."
    },
    whyPrompt: "Why does #1 hit #5 on the far post after catching the wet outlet?",
    whyOptions: [
      "Because X1 already recovered in front of #1",
      "Because #1 drew both X5 and the goalkeeper toward the near post, leaving #5 1-on-0 on the cage",
      "Because a pass across the 5-meter line resets the shot clock",
      "Because #5 is closer to mid-pool than #1"
    ],
    correctWhyIndex: 1,
    whyExplanation: "Sprinting #1 past X1 earns the wet outlet pass, which forces the last defender (X5) and goalie to collapse near-post. One extra cross-cage pass gives #5 an empty-net far-post finish.",
    actualPlaySummary: "#1 bursts up the left lane for #3's wet outlet, draws X5 and the keeper, and slips a back-post pass to #5 for an empty-cage goal.",
    coachingNote: "Sprint the outside lane first to earn the outlet, then reward the opposite lane when the last defender slides.",
    chainSteps: [
      {
        stepNum: 1,
        prompt: "Step 1 of 3 — Drag #1 up the left counter lane past X1 into the 2m attack pocket.",
        interaction: "drag-position",
        carrierId: "O3",
        movePlayerId: "O1",
        pathWaypoints: [{ x: 19, y: 37 }],
        targetX: 22,
        targetY: 20,
        tolerance: 8,
        correctTargetId: "O1",
        correctId: "O1",
        wrongReasons: {
          O3: "Sprint #1 forward into open water before #3 releases the outlet."
        },
        offenseStart: [
          { id: "O1", num: "1", x: 24, y: 55 }, { id: "O3", num: "3", x: 48, y: 60 },
          { id: "O5", num: "5", x: 74, y: 46 }
        ],
        defenseStart: [
          { id: "X1", num: "X1", x: 30, y: 47 }, { id: "X5", num: "X5", x: 60, y: 33 }
        ],
        reactionMoves: [
          { id: "X1", toX: 28, toY: 31 },
          { id: "X5", toX: 54, toY: 23 },
          { id: "O5", toX: 75, toY: 18 }
        ],
        offenseAfter: [
          { id: "O1", num: "1", x: 22, y: 20 }, { id: "O3", num: "3", x: 48, y: 54 },
          { id: "O5", num: "5", x: 75, y: 18 }
        ],
        defenseAfter: [
          { id: "X1", num: "X1", x: 28, y: 31 }, { id: "X5", num: "X5", x: 54, y: 23 }
        ]
      },
      {
        stepNum: 2,
        prompt: "Step 2 of 3 — #1 broke clear! Tap #1 to fire the wet outlet ahead of their stroke.",
        interaction: "pass",
        carrierId: "O3",
        correctTargetId: "O1",
        correctId: "O1",
        passType: "wet",
        passEvent: { from: "O3", to: "O1", passType: "wet" },
        wrongReasons: {
          O5: "X5 sits in the direct lane to #5 right now — hit #1 first to pull X5."
        },
        offenseStart: [
          { id: "O1", num: "1", x: 22, y: 20 }, { id: "O3", num: "3", x: 48, y: 54 },
          { id: "O5", num: "5", x: 75, y: 18 }
        ],
        defenseStart: [
          { id: "X1", num: "X1", x: 28, y: 31 }, { id: "X5", num: "X5", x: 54, y: 23 }
        ],
        reactionMoves: [
          { id: "X5", toX: 40, toY: 18 }
        ],
        offenseAfter: [
          { id: "O1", num: "1", x: 22, y: 20 }, { id: "O3", num: "3", x: 48, y: 50 },
          { id: "O5", num: "5", x: 75, y: 18 }
        ],
        defenseAfter: [
          { id: "X1", num: "X1", x: 28, y: 28 }, { id: "X5", num: "X5", x: 40, y: 18 }
        ]
      },
      {
        stepNum: 3,
        prompt: "Step 3 of 3 — X5 and the goalie slid toward #1! Tap the open far-post teammate.",
        interaction: "pass",
        carrierId: "O1",
        correctTargetId: "O5",
        correctId: "O5",
        allowGoal: true,
        passType: "dry",
        passEvent: { from: "O1", to: "O5", passType: "dry" },
        wrongReasons: {
          O3: "Trailing #3 is far behind the play while #5 is wide open on the back post.",
          GOAL: "With X5 sliding right into your shot lane, slip the extra pass to #5 for an empty cage!"
        },
        offenseStart: [
          { id: "O1", num: "1", x: 22, y: 20 }, { id: "O3", num: "3", x: 48, y: 50 },
          { id: "O5", num: "5", x: 75, y: 18 }
        ],
        defenseStart: [
          { id: "X1", num: "X1", x: 28, y: 28 }, { id: "X5", num: "X5", x: 40, y: 18 }
        ],
        reactionMoves: [],
        offenseAfter: [
          { id: "O1", num: "1", x: 22, y: 20 }, { id: "O3", num: "3", x: 48, y: 50 },
          { id: "O5", num: "5", x: 75, y: 18 }
        ],
        defenseAfter: [
          { id: "X1", num: "X1", x: 28, y: 28 }, { id: "X5", num: "X5", x: 40, y: 18 }
        ]
      }
    ],
    buildup: {
      duration: 2.3,
      offenseStart: [
        { id: "O1", num: "1", x: 24, y: 70 }, { id: "O3", num: "3", x: 48, y: 74 },
        { id: "O5", num: "5", x: 74, y: 64 }
      ],
      defenseStart: [
        { id: "X1", num: "X1", x: 30, y: 60 }, { id: "X5", num: "X5", x: 60, y: 48 }
      ],
      ballEvents: [{ t: 0, holder: "O3" }, { t: 0.9, holder: "O3" }]
    },
    reveal: {
      offenseEnd: [
        { id: "O1", num: "1", x: 22, y: 20 }, { id: "O3", num: "3", x: 48, y: 50 },
        { id: "O5", num: "5", x: 75, y: 18 }
      ],
      defenseEnd: [
        { id: "X1", num: "X1", x: 28, y: 28 }, { id: "X5", num: "X5", x: 40, y: 18 }
      ],
      ballEvents: [
        { t: 0, holder: "O3" },
        { t: 0.25, from: "O3", to: "O1", duration: 0.3 },
        { t: 0.58, from: "O1", to: "O5", duration: 0.28 },
        { t: 0.88, from: "O5", toPoint: { x: 54, y: 6.5 }, duration: 0.2, isShot: true }
      ],
      highlightZone: { x: 75, y: 18, r: 9, label: "Far-Post Counter Tap-In" }
    }
  },

  // -----------------------------------------------------------------------
  // MODE 4: gameMode = "pass-craft" (interaction: "pass-type") — 4 families
  // -----------------------------------------------------------------------
  {
    idBase: "wp-int-pass-1",
    familyKey: "int-pass-wet-entry",
    gameMode: "pass-craft",
    interaction: "pass-type",
    difficulty: "varsity",
    side: "offense",
    formation: "3-3",
    category: "half-court",
    pillar: "Center Entry & Seal",
    title: "Pass Craft: Wet Entry Ahead of Fronted 2M Center",
    blindTitle: "6-on-6 Pass Technique Lab",
    conceptName: "Wet Entry Pass Ahead of Fronted 2M Set",
    context: "6-on-6 front court. Center #6 sealed X6 onto the far hip with clean water in front of #6's ball-side shoulder while X2 pressures #2.",
    question: "Tap the open target AND select the exact pass technique (Wet, Dry, Skip, or Lob) to feed 2m.",
    shotClock: 16,
    offense: [
      { id: "O1", num: "1", x: 15, y: 19 },
      { id: "O2", num: "2", x: 29, y: 36 },
      { id: "O3", num: "3", x: 50, y: 47 },
      { id: "O4", num: "4", x: 72, y: 38 },
      { id: "O5", num: "5", x: 85, y: 20 },
      { id: "O6", num: "6", x: 47, y: 17 }
    ],
    defense: [
      { id: "X1", num: "X1", x: 19, y: 21 },
      { id: "X2", num: "X2", x: 32, y: 33 },
      { id: "X3", num: "X3", x: 50, y: 43 },
      { id: "X4", num: "X4", x: 70, y: 35 },
      { id: "X5", num: "X5", x: 81, y: 21 },
      { id: "X6", num: "X6", x: 52, y: 14 }
    ],
    gk: { x: 48, y: 10 },
    ballCarrierId: "O2",
    correctTargetId: "O6",
    requiredPassType: "wet",
    allowedPassTypes: ["wet", "dry", "skip", "lob"],
    passTypeReasons: {
      dry: "A dry pass forces #6 to reach high out of their hip seal, letting X6 swim around or sink them underwater.",
      skip: "A hard skip bounce into 2m ricochets uncontrollably and gives X6 time to grab it.",
      lob: "A high lob hangs in the air too long, letting X3 or X4 crash down before #6 touches the ball."
    },
    wrongReasons: {
      O1: "#1 is tightly covered on the wing while #6 holds an unhelped 1-on-1 seal.",
      O2: "#2 should deliver the entry pass, not force a low-percentage press shot.",
      O3: "Resetting to #3 wastes the clean inside seal #6 already won.",
      O4: "Swinging across to #4 risks a press steal.",
      O5: "Cross-pool pass ignores the prime 1-on-1 center matchup."
    },
    whyPrompt: "Why is a WET pass into the water ahead of #6's ball-side shoulder mandatory here?",
    whyOptions: [
      "Because wet passes travel faster than skip shots across the pool",
      "Because it lets #6 hold X6 off with the opposite shoulder and scoop/turn cleanly without losing leverage",
      "Because dry passes are illegal inside the 5-meter line",
      "Because X2 is guarding the underwater lane"
    ],
    correctWhyIndex: 1,
    whyExplanation: "Placing a soft wet pass on the water 1m in front of #6's ball-side shoulder lets the center keep one arm/shoulder sealing X6 while stepping forward into the ball for an instant turn or exclusion.",
    actualPlaySummary: "#2 drops a weighted wet pass onto the water just ahead of #6's ball-side reach; #6 steps into it and earns a clean turn shot.",
    coachingNote: "Feed 2m centers on the water in front of their ball-side shoulder — never behind their head.",
    buildup: {
      duration: 2.4,
      offenseStart: [
        { id: "O1", num: "1", x: 15, y: 19 }, { id: "O2", num: "2", x: 29, y: 38 },
        { id: "O3", num: "3", x: 50, y: 47 }, { id: "O4", num: "4", x: 72, y: 38 },
        { id: "O5", num: "5", x: 85, y: 20 }, { id: "O6", num: "6", x: 49, y: 18 }
      ],
      defenseStart: [
        { id: "X1", num: "X1", x: 19, y: 21 }, { id: "X2", num: "X2", x: 32, y: 34 },
        { id: "X3", num: "X3", x: 50, y: 43 }, { id: "X4", num: "X4", x: 70, y: 35 },
        { id: "X5", num: "X5", x: 81, y: 21 }, { id: "X6", num: "X6", x: 52, y: 14 }
      ],
      ballEvents: [{ t: 0, holder: "O3" }, { t: 0.4, from: "O3", to: "O2", duration: 0.3 }, { t: 0.8, holder: "O2" }]
    },
    reveal: {
      offenseEnd: [
        { id: "O1", num: "1", x: 15, y: 19 }, { id: "O2", num: "2", x: 29, y: 36 },
        { id: "O3", num: "3", x: 50, y: 47 }, { id: "O4", num: "4", x: 72, y: 38 },
        { id: "O5", num: "5", x: 85, y: 20 }, { id: "O6", num: "6", x: 45, y: 15 }
      ],
      defenseEnd: [
        { id: "X1", num: "X1", x: 19, y: 21 }, { id: "X2", num: "X2", x: 32, y: 33 },
        { id: "X3", num: "X3", x: 50, y: 43 }, { id: "X4", num: "X4", x: 70, y: 35 },
        { id: "X5", num: "X5", x: 81, y: 21 }, { id: "X6", num: "X6", x: 51, y: 14 }
      ],
      ballEvents: [{ t: 0, holder: "O2" }, { t: 0.25, from: "O2", to: "O6", duration: 0.3, passType: "wet" }, { t: 0.7, from: "O6", toPoint: { x: 46, y: 6.5 }, duration: 0.22, isShot: true }],
      highlightZone: { x: 44, y: 18, r: 8, label: "Wet Entry Pocket" }
    }
  },
  {
    idBase: "wp-int-pass-2",
    familyKey: "int-pass-skip-bounce",
    gameMode: "pass-craft",
    interaction: "pass-type",
    difficulty: "all-american",
    side: "offense",
    formation: "4-2",
    category: "6-on-5",
    pillar: "6-on-5 Powerplay",
    title: "Pass Craft: Cross-Cage Skip Bounce Under Stunt & Block Arms",
    blindTitle: "6-on-5 Pass Technique Lab",
    conceptName: "Cross-Cage Skip Bounce Under Stunt & Shotblock Arms",
    context: "4-2 powerplay. #1 holds the ball on the left wing while X1 and X2 raise high shot-block arms across the top air lane. X4 pinched inside on #3, abandoning #6 on the opposite wing.",
    question: "Tap the open weak-side wing AND choose the pass craft that slips under X1/X2's raised arms.",
    shotClock: 11,
    offense: [
      { id: "O1", num: "1", x: 15, y: 16 },
      { id: "O2", num: "2", x: 38, y: 15 },
      { id: "O3", num: "3", x: 61, y: 15 },
      { id: "O4", num: "4", x: 33, y: 35 },
      { id: "O5", num: "5", x: 67, y: 35 },
      { id: "O6", num: "6", x: 86, y: 15 }
    ],
    defense: [
      { id: "X1", num: "X1", x: 21, y: 19 },
      { id: "X2", num: "X2", x: 34, y: 26 },
      { id: "X3", num: "X3", x: 63, y: 28 },
      { id: "X4", num: "X4", x: 68, y: 17 },
      { id: "X5", num: "X5", x: 49, y: 15 }
    ],
    gk: { x: 47, y: 10 },
    ballCarrierId: "O1",
    correctTargetId: "O6",
    requiredPassType: "skip",
    allowedPassTypes: ["wet", "dry", "skip", "lob"],
    passTypeReasons: {
      dry: "A flat dry pass hits straight into X1 or X2's raised shot-block arms.",
      lob: "A high arc lob gives X4 and the goalkeeper plenty of time to recover across the cage.",
      wet: "A regular short wet pass doesn't carry all the way across the cage to #6."
    },
    wrongReasons: {
      O1: "Shooting from a tight wing angle goes directly into X1's high block and the near-post keeper.",
      O2: "X5 and X2 have the strong post squeezed tight.",
      O3: "X4 pinched directly onto #3, which is why #6 is wide open!",
      O4: "Swinging back up to #4 lets X4 recover cleanly to the right wing.",
      O5: "#5 is covered by X3; #6 is closer to the goal mouth and completely unmarked."
    },
    whyPrompt: "Why does a cross-cage SKIP pass beat raised block arms better than a lob or dry pass?",
    whyOptions: [
      "Because skip passes are impossible for a goalkeeper to see",
      "It bounces off the water past defenders' hips at high speed before X4 or the keeper can slide",
      "Because #6 must catch the ball underwater on a skip pass",
      "Because dry passes cannot cross the midline in 6-on-5"
    ],
    correctWhyIndex: 1,
    whyExplanation: "When blockers jump high in the air lane, the space below their elbows is wide open. A flat skip pass bounces crisply off the water under their hands and arrives at #6 before X4 or the keeper can recover.",
    actualPlaySummary: "#1 pumps high to lift X1's hands, then fires a sharp cross-cage skip pass under the block to #6 for an instant bar-in finish.",
    coachingNote: "Pump high to raise the defender's arms, then skip pass low under their elbows.",
    buildup: {
      duration: 2.5,
      offenseStart: [
        { id: "O1", num: "1", x: 15, y: 16 }, { id: "O2", num: "2", x: 38, y: 15 },
        { id: "O3", num: "3", x: 61, y: 15 }, { id: "O4", num: "4", x: 33, y: 36 },
        { id: "O5", num: "5", x: 67, y: 35 }, { id: "O6", num: "6", x: 86, y: 15 }
      ],
      defenseStart: [
        { id: "X1", num: "X1", x: 22, y: 19 }, { id: "X2", num: "X2", x: 35, y: 27 },
        { id: "X3", num: "X3", x: 63, y: 28 }, { id: "X4", num: "X4", x: 74, y: 17 },
        { id: "X5", num: "X5", x: 49, y: 15 }
      ],
      ballEvents: [{ t: 0, holder: "O4" }, { t: 0.4, from: "O4", to: "O1", duration: 0.3 }, { t: 0.8, holder: "O1" }]
    },
    reveal: {
      offenseEnd: [
        { id: "O1", num: "1", x: 15, y: 16 }, { id: "O2", num: "2", x: 38, y: 15 },
        { id: "O3", num: "3", x: 61, y: 15 }, { id: "O4", num: "4", x: 33, y: 35 },
        { id: "O5", num: "5", x: 67, y: 35 }, { id: "O6", num: "6", x: 85, y: 14.5 }
      ],
      defenseEnd: [
        { id: "X1", num: "X1", x: 21, y: 19 }, { id: "X2", num: "X2", x: 35, y: 26 },
        { id: "X3", num: "X3", x: 63, y: 28 }, { id: "X4", num: "X4", x: 76, y: 17 },
        { id: "X5", num: "X5", x: 49, y: 15 }
      ],
      ballEvents: [{ t: 0, holder: "O1", pump: true }, { t: 0.28, from: "O1", to: "O6", duration: 0.3, passType: "skip" }, { t: 0.72, from: "O6", toPoint: { x: 54, y: 6.5 }, duration: 0.22, isShot: true }],
      highlightZone: { x: 85, y: 15, r: 9, label: "Cross-Cage Skip Target" }
    }
  },
  {
    idBase: "wp-int-pass-3",
    familyKey: "int-pass-lob-counter",
    gameMode: "pass-craft",
    interaction: "pass-type",
    difficulty: "olympic",
    side: "offense",
    formation: "counter",
    category: "transition",
    pillar: "Transition & Counterattack",
    title: "Pass Craft: High Arc Lob Over Point Press Into Counter Seam",
    blindTitle: "Transition Pass Technique Lab",
    conceptName: "High Arc Lob Over Aggressive Point Press Into Counter Seam",
    context: "Early transition! #3 has the ball at 6m under heavy chest-to-chest press from X3. Meanwhile #1 slipped behind X1 into deep water near the 2m post, with X1 sitting directly in the low passing lane.",
    question: "Tap the deep breakaway target AND choose the pass craft that clears both X3 and X1.",
    shotClock: 20,
    offense: [
      { id: "O1", num: "1", x: 24, y: 21 },
      { id: "O2", num: "2", x: 36, y: 48 },
      { id: "O3", num: "3", x: 50, y: 52 },
      { id: "O4", num: "4", x: 67, y: 44 },
      { id: "O5", num: "5", x: 82, y: 26 }
    ],
    defense: [
      { id: "X1", num: "X1", x: 32, y: 31 },
      { id: "X2", num: "X2", x: 38, y: 43 },
      { id: "X3", num: "X3", x: 50, y: 47 },
      { id: "X4", num: "X4", x: 66, y: 39 },
      { id: "X5", num: "X5", x: 77, y: 24 }
    ],
    gk: { x: 49, y: 10 },
    ballCarrierId: "O3",
    correctTargetId: "O1",
    requiredPassType: "lob",
    allowedPassTypes: ["wet", "dry", "skip", "lob"],
    passTypeReasons: {
      dry: "A flat dry pass flies straight into X3's press or X1's outstretched hand in the lane.",
      skip: "A low skip pass cannot clear X1 sitting directly between #3 and #1.",
      wet: "A short wet pass stops far short of #1 and gets scooped by X1."
    },
    wrongReasons: {
      O2: "#2 is pressed by X2 on the perimeter.",
      O3: "Attempting a 6m shot through tight X3 press is a low-percentage heave.",
      O4: "#4 is tightly checked by X4.",
      O5: "#5 is covered tightly on the right wing by X5."
    },
    whyPrompt: "Why is a high-arc LOB the only pass that reaches #1 cleanly here?",
    whyOptions: [
      "Because lob passes always bounce twice before reaching the wing",
      "Because #1 is guarded by the goalkeeper at the 5-meter line",
      "Because X1 is positioned inside the flat lane — arcing the ball over X1 drops it behind them where only #1 can swim onto it",
      "Because dry passes cannot be thrown past 5 meters"
    ],
    correctWhyIndex: 2,
    whyExplanation: "When a trailing defender sits in the direct line between the passer and a deep cutter, any flat or skipped ball gets tipped. Dropping a soft high-arc lob over X1's head lands into clean 2m water for #1's 1-on-0 finish.",
    actualPlaySummary: "#3 elevates under press and lofts a soft lob over X1's fingertips; #1 tracks it down at 2m and scores 1-on-0.",
    coachingNote: "When a defender sits in the lane behind a cutter, use height — drop the lob softly into the space behind their shoulders.",
    buildup: {
      duration: 2.3,
      offenseStart: [
        { id: "O1", num: "1", x: 24, y: 33 }, { id: "O2", num: "2", x: 36, y: 52 },
        { id: "O3", num: "3", x: 50, y: 56 }, { id: "O4", num: "4", x: 67, y: 48 },
        { id: "O5", num: "5", x: 82, y: 29 }
      ],
      defenseStart: [
        { id: "X1", num: "X1", x: 32, y: 36 }, { id: "X2", num: "X2", x: 38, y: 47 },
        { id: "X3", num: "X3", x: 50, y: 50 }, { id: "X4", num: "X4", x: 66, y: 42 },
        { id: "X5", num: "X5", x: 77, y: 27 }
      ],
      ballEvents: [{ t: 0, holder: "O3" }, { t: 0.9, holder: "O3" }]
    },
    reveal: {
      offenseEnd: [
        { id: "O1", num: "1", x: 25, y: 17 }, { id: "O2", num: "2", x: 36, y: 48 },
        { id: "O3", num: "3", x: 50, y: 52 }, { id: "O4", num: "4", x: 67, y: 44 },
        { id: "O5", num: "5", x: 82, y: 26 }
      ],
      defenseEnd: [
        { id: "X1", num: "X1", x: 31, y: 27 }, { id: "X2", num: "X2", x: 38, y: 43 },
        { id: "X3", num: "X3", x: 50, y: 47 }, { id: "X4", num: "X4", x: 66, y: 39 },
        { id: "X5", num: "X5", x: 77, y: 24 }
      ],
      ballEvents: [{ t: 0, holder: "O3" }, { t: 0.25, from: "O3", to: "O1", duration: 0.36, passType: "lob" }, { t: 0.72, from: "O1", toPoint: { x: 46, y: 6.5 }, duration: 0.22, isShot: true }],
      highlightZone: { x: 24, y: 19, r: 9, label: "Lob Breakaway Pocket" }
    }
  },
  {
    idBase: "wp-int-pass-4",
    familyKey: "int-pass-dry-swing",
    gameMode: "pass-craft",
    interaction: "pass-type",
    difficulty: "varsity",
    side: "offense",
    formation: "3-3",
    category: "half-court",
    pillar: "Press Counters & Drives",
    title: "Pass Craft: Crisp Dry Swing Around Tight Perimeter Drop",
    blindTitle: "6-on-6 Pass Technique Lab",
    conceptName: "Quick Crisp Dry Swing Around Tight Perimeter Drop",
    context: "6-on-6 front court. #2 has the ball at left flat while X3 sagged deep into an M-drop toward 2m, leaving point shooter #3 wide open at 5.5m with time to catch-and-shoot.",
    question: "Tap the uncontested perimeter shooter AND choose the pass craft for an instant catch-and-shoot.",
    shotClock: 14,
    offense: [
      { id: "O1", num: "1", x: 16, y: 20 },
      { id: "O2", num: "2", x: 28, y: 37 },
      { id: "O3", num: "3", x: 52, y: 46 },
      { id: "O4", num: "4", x: 73, y: 38 },
      { id: "O5", num: "5", x: 84, y: 20 },
      { id: "O6", num: "6", x: 49, y: 17 }
    ],
    defense: [
      { id: "X1", num: "X1", x: 20, y: 21 },
      { id: "X2", num: "X2", x: 32, y: 33 },
      { id: "X3", num: "X3", x: 45, y: 27 },
      { id: "X4", num: "X4", x: 71, y: 35 },
      { id: "X5", num: "X5", x: 80, y: 21 },
      { id: "X6", num: "X6", x: 51, y: 14 }
    ],
    gk: { x: 48, y: 10 },
    ballCarrierId: "O2",
    correctTargetId: "O3",
    requiredPassType: "dry",
    allowedPassTypes: ["wet", "dry", "skip", "lob"],
    passTypeReasons: {
      wet: "A wet pass forces #3 to pick the ball up off the water, giving X3 an extra second to close out and block.",
      lob: "A high lob floats slowly and lets X3 recover straight into #3's shooting arm.",
      skip: "A skip bounce slows the catch-and-shoot release and risks an awkward hop."
    },
    wrongReasons: {
      O1: "#1 is marked by X1 with no interior advantage.",
      O2: "Shooting from #2 fires into X2's closeout when #3 is wide open center-cage.",
      O4: "#4 is covered tightly by X4.",
      O5: "#5 is guarded by X5.",
      O6: "X3 dropped directly into the 2m passing lane — throwing into #6 feeds the drop trap!"
    },
    whyPrompt: "Why must #2 hit #3 with a crisp DRY hand-to-hand pass against the drop?",
    whyOptions: [
      "Because wet passes are only used in 6-on-5",
      "Because a dry pass moves the goalkeeper to the opposite post",
      "So #3 has time to swim backward to the 7-meter line",
      "So #3 catches in the air with elbow already cocked for a rapid release before X3 closes out"
    ],
    correctWhyIndex: 3,
    whyExplanation: "When a defender drops off a perimeter shooter, the window closes in under 1.5 seconds. A crisp dry pass straight to the shooter's catching hand allows an immediate catch-and-shoot before X3 recovers.",
    actualPlaySummary: "#2 snaps a crisp dry pass right into #3's hand; #3 rises immediately and buries a bar-down shot over X3's late closeout.",
    coachingNote: "Feed perimeter shooters dry in the air so they never waste time picking the ball up off the water.",
    buildup: {
      duration: 2.4,
      offenseStart: [
        { id: "O1", num: "1", x: 16, y: 20 }, { id: "O2", num: "2", x: 28, y: 38 },
        { id: "O3", num: "3", x: 52, y: 47 }, { id: "O4", num: "4", x: 73, y: 38 },
        { id: "O5", num: "5", x: 84, y: 20 }, { id: "O6", num: "6", x: 49, y: 18 }
      ],
      defenseStart: [
        { id: "X1", num: "X1", x: 20, y: 21 }, { id: "X2", num: "X2", x: 32, y: 34 },
        { id: "X3", num: "X3", x: 48, y: 35 }, { id: "X4", num: "X4", x: 71, y: 35 },
        { id: "X5", num: "X5", x: 80, y: 21 }, { id: "X6", num: "X6", x: 51, y: 14 }
      ],
      ballEvents: [{ t: 0, holder: "O1" }, { t: 0.4, from: "O1", to: "O2", duration: 0.3 }, { t: 0.8, holder: "O2" }]
    },
    reveal: {
      offenseEnd: [
        { id: "O1", num: "1", x: 16, y: 20 }, { id: "O2", num: "2", x: 28, y: 37 },
        { id: "O3", num: "3", x: 51, y: 41 }, { id: "O4", num: "4", x: 73, y: 38 },
        { id: "O5", num: "5", x: 84, y: 20 }, { id: "O6", num: "6", x: 49, y: 17 }
      ],
      defenseEnd: [
        { id: "X1", num: "X1", x: 20, y: 21 }, { id: "X2", num: "X2", x: 32, y: 33 },
        { id: "X3", num: "X3", x: 48, y: 33 }, { id: "X4", num: "X4", x: 71, y: 35 },
        { id: "X5", num: "X5", x: 80, y: 21 }, { id: "X6", num: "X6", x: 51, y: 14 }
      ],
      ballEvents: [{ t: 0, holder: "O2" }, { t: 0.25, from: "O2", to: "O3", duration: 0.25, passType: "dry" }, { t: 0.65, from: "O3", toPoint: { x: 46, y: 6.5 }, duration: 0.22, isShot: true }],
      highlightZone: { x: 51, y: 42, r: 9, label: "Dry Catch-and-Shoot" }
    }
  }
];

export function generate32InteractiveDrills() {
  const drills = [];
  for (const fam of INTERACTIVE_FAMILIES) {
    drills.push(buildDrillObject(fam, "L"));
    drills.push(buildDrillObject(fam, "R"));
  }
  return drills;
}

export const generateInteractiveDrills = generate32InteractiveDrills;
export const INTERACTIVE_DRILLS = generate32InteractiveDrills();
