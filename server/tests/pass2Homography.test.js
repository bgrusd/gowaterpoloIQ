import test from "node:test";
import assert from "node:assert/strict";
import {
  solveHomographyDLT,
  applyHomography,
  isValidCourtQuad,
  metricXToBoardX,
  boardXToMetricX,
  metricYToBoardY,
  boardYToMetricY,
  projectKeyBeatDetectionsToPool,
  resolveSavedCourtCalibration,
  deepAnalyzePlayClip
} from "../services/geminiVideoService.js";

const CANONICAL_DST = [
  { x: 3.8, y: 6.5 },
  { x: 96.2, y: 6.5 },
  { x: 96.2, y: 40.0 },
  { x: 3.8, y: 40.0 }
];

const LEFT_CAGE_CAL = {
  attackDirection: "left-cage",
  goalSideLeft: { u: 0.06, v: 0.62 },
  goalSideRight: { u: 0.30, v: 0.24 },
  sixLeft: { u: 0.60, v: 0.78 },
  sixRight: { u: 0.80, v: 0.29 }
};

const RIGHT_CAGE_CAL = {
  attackDirection: "right-cage",
  goalSideLeft: { u: 0.68, v: 0.24 },
  goalSideRight: { u: 0.94, v: 0.60 },
  sixLeft: { u: 0.20, v: 0.29 },
  sixRight: { u: 0.42, v: 0.76 }
};

function buildPoolToUvMapper(cal) {
  const srcQuad = [cal.goalSideLeft, cal.goalSideRight, cal.sixRight, cal.sixLeft];
  const Hinv = solveHomographyDLT(CANONICAL_DST, srcQuad);
  assert.ok(Hinv, "inverse homography should solve cleanly for valid test quad");
  return (poolX, poolY) => {
    const uv = applyHomography(Hinv, {
      x: boardXToMetricX(poolX),
      y: boardYToMetricY(poolY)
    });
    assert.ok(uv, "inverse projection should succeed");
    return { u: uv.x, v: uv.y };
  };
}

test("solveHomographyDLT & applyHomography accurately map angled left-cage and right-cage quads", () => {
  for (const [label, cal] of [
    ["left-cage", LEFT_CAGE_CAL],
    ["right-cage", RIGHT_CAGE_CAL]
  ]) {
    const srcPts = [cal.goalSideLeft, cal.goalSideRight, cal.sixRight, cal.sixLeft];
    const H = solveHomographyDLT(srcPts, CANONICAL_DST);
    assert.ok(Array.isArray(H) && H.length === 9, `${label}: H must be 9-element matrix`);

    // Verify all 4 corners project to canonical half-pool corners within < 0.1 units
    for (let i = 0; i < 4; i++) {
      const projected = applyHomography(H, srcPts[i]);
      assert.ok(projected, `${label}: corner ${i} must project`);
      assert.ok(
        Math.abs(projected.x - CANONICAL_DST[i].x) < 0.1,
        `${label}: corner ${i} x error too large (${projected.x} vs ${CANONICAL_DST[i].x})`
      );
      assert.ok(
        Math.abs(projected.y - CANONICAL_DST[i].y) < 0.1,
        `${label}: corner ${i} y error too large (${projected.y} vs ${CANONICAL_DST[i].y})`
      );
    }

    // Verify interior points (goal center, 2m center, 5m point, left wing, right wing) project accurately
    const poolToUv = buildPoolToUvMapper(cal);
    const interiorSamples = [
      { name: "goal center", x: 50, y: 6.5 },
      { name: "2m center", x: 50, y: 15.5 },
      { name: "5m point", x: 50, y: 34.0 },
      { name: "left wing", x: 16, y: 18 },
      { name: "right wing", x: 84, y: 18 }
    ];
    for (const s of interiorSamples) {
      const uv = poolToUv(s.x, s.y);
      const backRaw = applyHomography(H, uv);
      assert.ok(backRaw, `${label}: interior ${s.name} must project`);
      const back = { x: metricXToBoardX(backRaw.x), y: metricYToBoardY(backRaw.y) };
      assert.ok(
        Math.abs(back.x - s.x) < 0.1 && Math.abs(back.y - s.y) < 0.1,
        `${label}: ${s.name} expected (${s.x}, ${s.y}), got (${back.x}, ${back.y})`
      );
    }
  }

  // Collinear / singular points must return null
  const collinear = [
    { u: 0.1, v: 0.1 },
    { u: 0.3, v: 0.3 },
    { u: 0.5, v: 0.5 },
    { u: 0.7, v: 0.7 }
  ];
  assert.equal(solveHomographyDLT(collinear, CANONICAL_DST), null);

  // applyHomography returns null when |w| < 1e-6
  const zeroWMatrix = [1, 0, 0, 0, 1, 0, 1, 0, -0.5];
  assert.equal(applyHomography(zeroWMatrix, { x: 0.5, y: 0.2 }), null);
});

test("isValidCourtQuad validates convex normalized quads and rejects degenerate/collinear/twisted ones", () => {
  assert.equal(isValidCourtQuad(LEFT_CAGE_CAL), true);
  assert.equal(isValidCourtQuad(RIGHT_CAGE_CAL), true);
  assert.equal(isValidCourtQuad(null), false);
  assert.equal(isValidCourtQuad({}), false);

  // Collinear / zero-area quad
  assert.equal(
    isValidCourtQuad({
      goalSideLeft: { u: 0.1, v: 0.5 },
      goalSideRight: { u: 0.3, v: 0.5 },
      sixRight: { u: 0.7, v: 0.5 },
      sixLeft: { u: 0.9, v: 0.5 }
    }),
    false
  );

  // Bowtie / twisted quad (sixLeft & sixRight swapped)
  assert.equal(
    isValidCourtQuad({
      goalSideLeft: LEFT_CAGE_CAL.goalSideLeft,
      goalSideRight: LEFT_CAGE_CAL.goalSideRight,
      sixLeft: LEFT_CAGE_CAL.sixRight,
      sixRight: LEFT_CAGE_CAL.sixLeft
    }),
    false
  );

  // Moderately off-screen extrapolated near corners are valid for zoomed cameras
  assert.equal(
    isValidCourtQuad({
      ...LEFT_CAGE_CAL,
      sixLeft: { u: -0.18, v: 1.22 }
    }),
    true
  );

  // Far out-of-bounds UV coordinate (> 1.85) must still reject
  assert.equal(
    isValidCourtQuad({
      ...LEFT_CAGE_CAL,
      sixRight: { u: 2.2, v: 0.3 }
    }),
    false
  );
});

test("projectKeyBeatDetectionsToPool projects counter-attack beats, preserves real positions, and derives swim/pass/shot actions", () => {
  const poolToUv = buildPoolToUvMapper(RIGHT_CAGE_CAL);
  const mkPin = (id, team, x, y, confidence = 0.92) => {
    const { u, v } = poolToUv(x, y);
    return { id, team, u, v, confidence };
  };

  const beats = [
    {
      timestampSec: 120,
      beatLabel: "Setup",
      ballCarrierId: "O3",
      detections: [
        mkPin("O1", "offense", 18, 52),
        mkPin("O3", "offense", 48, 58),
        mkPin("O5", "offense", 80, 46),
        mkPin("X3", "defense", 46, 36),
        mkPin("X5", "defense", 68, 32),
        mkPin("GK", "gk", 50, 7),
        mkPin("BALL", "ball", 48, 57)
      ]
    },
    {
      timestampSec: 123,
      beatLabel: "Action 1",
      ballCarrierId: "O3",
      detections: [
        mkPin("O1", "offense", 16, 28),
        mkPin("O3", "offense", 46, 44),
        mkPin("O5", "offense", 82, 22),
        mkPin("X3", "defense", 47, 29),
        mkPin("X5", "defense", 70, 23),
        mkPin("GK", "gk", 50, 7),
        mkPin("BALL", "ball", 46, 43)
      ]
    },
    {
      timestampSec: 125,
      beatLabel: "Trigger Pass",
      ballCarrierId: "O5",
      detections: [
        mkPin("O1", "offense", 16, 26),
        mkPin("O3", "offense", 46, 42),
        mkPin("O5", "offense", 82, 20),
        mkPin("X3", "defense", 48, 28),
        mkPin("X5", "defense", 72, 21),
        mkPin("GK", "gk", 53, 7),
        mkPin("BALL", "ball", 81, 20)
      ]
    },
    {
      timestampSec: 127,
      beatLabel: "Shot / Outcome",
      ballCarrierId: "IN_FLIGHT",
      detections: [
        mkPin("O1", "offense", 16, 26),
        mkPin("O3", "offense", 46, 42),
        mkPin("O5", "offense", 81, 19),
        mkPin("X3", "defense", 48, 28),
        mkPin("X5", "defense", 74, 20),
        mkPin("GK", "gk", 54, 7),
        mkPin("BALL", "ball", 57, 7)
      ]
    }
  ];

  const result = projectKeyBeatDetectionsToPool(beats, RIGHT_CAGE_CAL, {
    formation: "Transition 3-on-2",
    defenseScheme: "Transition Recovery",
    ballHolder: "O3"
  });

  assert.equal(result.usedHomography, true);
  assert.equal(result.projectedCount, 6);
  assert.equal(result.ballHolder, "O3");

  // Verify real projected positions replaced the static template preset (template would be O1=(24,32), O3=(50,36), O5=(76,32))
  const o1 = result.offense.find((p) => p.id === "O1");
  const o3 = result.offense.find((p) => p.id === "O3");
  const o5 = result.offense.find((p) => p.id === "O5");
  const x3 = result.defense.find((p) => p.id === "X3");
  assert.ok(o1 && Math.abs(o1.x - 18) < 1 && Math.abs(o1.y - 52) < 1, `O1 should be near (18,52), got (${o1?.x},${o1?.y})`);
  assert.ok(o3 && Math.abs(o3.x - 48) < 1 && Math.abs(o3.y - 58) < 1, `O3 should be near (48,58), got (${o3?.x},${o3?.y})`);
  assert.ok(o5 && Math.abs(o5.x - 80) < 1 && Math.abs(o5.y - 46) < 1, `O5 should be near (80,46), got (${o5?.x},${o5?.y})`);
  assert.ok(x3 && Math.abs(x3.x - 46) < 1 && Math.abs(x3.y - 36) < 1, `X3 should be near (46,36), got (${x3?.x},${x3?.y})`);

  // Verify poolX & poolY are attached onto every detection in enrichedBeats
  assert.equal(result.enrichedBeats.length, 4);
  for (const beat of result.enrichedBeats) {
    for (const d of beat.detections) {
      assert.ok(Number.isFinite(d.poolX) && d.poolX >= 4 && d.poolX <= 96);
      assert.ok(Number.isFinite(d.poolY) && d.poolY >= 4 && d.poolY <= 78);
    }
  }

  // Verify derivedActions contain swim drives, cross-pool pass O3 -> O5, and shot O5 -> GOAL
  const swims = result.derivedActions.filter((a) => a.type === "swim");
  const passes = result.derivedActions.filter((a) => a.type === "pass");
  const shots = result.derivedActions.filter((a) => a.type === "shot");
  assert.ok(swims.length >= 3, `Expected >= 3 swim drives, got ${swims.length}`);
  assert.ok(
    passes.some((p) => p.fromId === "O3" && p.toId === "O5"),
    "Expected derived pass from O3 to O5"
  );
  assert.ok(
    shots.some((s) => s.fromId === "O5" && s.toId === "GOAL" && s.toY <= 14 && s.toX >= 34 && s.toX <= 66),
    "Expected derived shot from O5 into goal mouth"
  );
});

test("projectKeyBeatDetectionsToPool normalizes missing/duplicated IDs spatially and blends ONLY off-camera template caps", () => {
  const poolToUv = buildPoolToUvMapper(LEFT_CAGE_CAL);
  const mkPin = (id, team, x, y, confidence = 0.85) => {
    const { u, v } = poolToUv(x, y);
    return { id, team, u, v, confidence };
  };

  // Unlabeled / duplicated offense caps + unlabeled defense caps (O2, O4, O5 off-camera)
  const beats = [
    {
      timestampSec: 40,
      beatLabel: "Setup",
      detections: [
        mkPin("", "offense", 50, 17, 0.9), // near 2m center -> O6
        mkPin("O1", "offense", 14, 22, 0.92), // explicit O1 -> stays O1
        mkPin("O1", "offense", 53, 44, 0.80), // duplicate O1 -> spatially normalized to next perimeter slot
        mkPin("", "defense", 19, 21, 0.88), // near O1 -> X1
        mkPin("", "defense", 50, 14, 0.88), // near O6 -> X6
        mkPin("", "defense", 50, 7, 0.90) // inside goal mouth -> promoted to GK
      ]
    }
  ];

  const result = projectKeyBeatDetectionsToPool(beats, LEFT_CAGE_CAL, {
    formation: "6-on-6 Half-Court",
    defenseScheme: "Deep M-Drop",
    ballHolder: "O1"
  });

  assert.equal(result.usedHomography, true);
  const setupDets = result.enrichedBeats[0].detections;
  assert.ok(setupDets.some((d) => d.id === "GK" && d.team === "gk"), "goal mouth defender should normalize to GK");
  assert.ok(setupDets.some((d) => d.id === "O6" && Math.abs(d.poolY - 17) < 1), "2m center should normalize to O6");
  assert.ok(setupDets.some((d) => d.id === "X1"), "defender near O1 should normalize to X1");
  assert.ok(setupDets.some((d) => d.id === "X6"), "defender near O6 should normalize to X6");

  // Visible O1 & O6 preserve real projected positions; absent O4/O5 are blended from template
  const o1 = result.offense.find((p) => p.id === "O1");
  const o6 = result.offense.find((p) => p.id === "O6");
  const o5 = result.offense.find((p) => p.id === "O5");
  assert.ok(o1 && Math.abs(o1.x - 14) < 1 && Math.abs(o1.y - 22) < 1);
  assert.ok(o6 && Math.abs(o6.x - 50) < 1 && Math.abs(o6.y - 17) < 1);
  assert.ok(o5 && o5.x === 85 && o5.y === 21, "missing off-camera O5 should blend from template");
});

test("projectKeyBeatDetectionsToPool falls back gracefully when courtCalibration is null or degenerate", () => {
  const sampleBeats = [
    {
      timestampSec: 15,
      beatLabel: "Setup",
      detections: [
        { id: "O1", team: "offense", u: 0.2, v: 0.5 },
        { id: "O3", team: "offense", u: 0.5, v: 0.5 },
        { id: "O5", team: "offense", u: 0.8, v: 0.5 }
      ]
    }
  ];

  // Null calibration
  const resNull = projectKeyBeatDetectionsToPool(sampleBeats, null, {
    formation: "6-on-6 Half-Court",
    defenseScheme: "Full Press",
    ballHolder: "O3"
  });
  assert.equal(resNull.usedHomography, false);
  assert.equal(resNull.projectedCount, 0);
  assert.deepEqual(resNull.derivedActions, []);
  assert.equal(resNull.offense.length, 6);
  assert.equal(resNull.defense.length, 6);

  // Degenerate (collinear / zero-area) calibration
  const collinearCal = {
    attackDirection: "left-cage",
    goalSideLeft: { u: 0.2, v: 0.4 },
    goalSideRight: { u: 0.4, v: 0.4 },
    sixLeft: { u: 0.6, v: 0.4 },
    sixRight: { u: 0.8, v: 0.4 }
  };
  const resDegenerate = projectKeyBeatDetectionsToPool(sampleBeats, collinearCal, {
    formation: "Transition 3-on-2",
    defenseScheme: "Transition Recovery",
    ballHolder: "O3"
  });
  assert.equal(resDegenerate.usedHomography, false);
  assert.equal(resDegenerate.projectedCount, 0);
  assert.equal(resDegenerate.offense.length, 3);
  assert.equal(resDegenerate.defense.length, 2);
});

test("resolveSavedCourtCalibration prioritizes explicit override -> manual view -> video -> keyframe -> AI view", () => {
  const traceEntry = {
    views: [
      { source: "ai", attackDirection: "left-cage", corners: LEFT_CAGE_CAL, cornersFromPreset: false, createdAt: 200 },
      { source: "manual", attackDirection: "right-cage", corners: RIGHT_CAGE_CAL, cornersFromPreset: false, createdAt: 100 }
    ]
  };
  const manualPicked = resolveSavedCourtCalibration({ traceEntry });
  assert.equal(manualPicked?.attackDirection, "right-cage");

  const overridePicked = resolveSavedCourtCalibration({ overrideCal: LEFT_CAGE_CAL, traceEntry });
  assert.equal(overridePicked?.attackDirection, "left-cage");

  const fromKf = resolveSavedCourtCalibration({
    keyframes: [{ courtCalibration: LEFT_CAGE_CAL }]
  });
  assert.equal(fromKf?.attackDirection, "left-cage");
});

test("deepAnalyzePlayClip uses tightened window, 3.0 fps, visual-first prompt, saved calibration prior, and homography projection (v3)", async () => {
  const poolToUv = buildPoolToUvMapper(LEFT_CAGE_CAL);
  const mkPin = (id, team, x, y) => {
    const { u, v } = poolToUv(x, y);
    return { id, team, u, v, confidence: 0.9 };
  };

  let capturedBody = null;
  const origFetch = globalThis.fetch;
  globalThis.fetch = async (_url, init) => {
    capturedBody = JSON.parse(init.body);
    const mockJson = {
      attackDirection: "left-cage",
      quarter: "Q2",
      playStartSec: 100,
      outcomeSec: 112,
      verifiedFormation: "Transition 3-on-2",
      verifiedDefenseScheme: "Transition Recovery",
      verifiedOutcome: "Goal",
      offenseCapColor: "white",
      ballHolder: "O3",
      verifiedCallout: "O3 drives down the middle and feeds O1 on the left wing for the bar-in finish.",
      confidence: "high",
      playSequence: [],
      courtCalibration: null,
      keyBeatDetections: [
        {
          timestampSec: 100,
          beatLabel: "Setup",
          ballCarrierId: "O3",
          detections: [
            mkPin("O1", "offense", 16, 50),
            mkPin("O3", "offense", 50, 56),
            mkPin("O5", "offense", 82, 48),
            mkPin("X3", "defense", 48, 36),
            mkPin("X5", "defense", 72, 34),
            mkPin("BALL", "ball", 50, 55)
          ]
        },
        {
          timestampSec: 106,
          beatLabel: "Trigger Pass",
          ballCarrierId: "O1",
          detections: [
            mkPin("O1", "offense", 14, 24),
            mkPin("O3", "offense", 50, 40),
            mkPin("O5", "offense", 80, 26),
            mkPin("X3", "defense", 49, 28),
            mkPin("X5", "defense", 74, 24),
            mkPin("BALL", "ball", 15, 24)
          ]
        },
        {
          timestampSec: 112,
          beatLabel: "Shot / Outcome",
          ballCarrierId: "IN_FLIGHT",
          detections: [
            mkPin("O1", "offense", 14, 22),
            mkPin("O3", "offense", 50, 38),
            mkPin("O5", "offense", 80, 25),
            mkPin("X3", "defense", 49, 27),
            mkPin("X5", "defense", 74, 24),
            mkPin("BALL", "ball", 44, 7)
          ]
        }
      ]
    };
    return new Response(
      JSON.stringify({
        candidates: [{ content: { parts: [{ text: JSON.stringify(mockJson) }] } }]
      }),
      { status: 200, headers: { "Content-Type": "application/json" } }
    );
  };

  try {
    const res = await deepAnalyzePlayClip(
      { videoId: "vid_test_p2", youtubeUrl: "https://www.youtube.com/watch?v=vid_test_p2", title: "Test Match" },
      {
        playStartSec: 100,
        outcomeSec: 112,
        savedCourtCalibration: LEFT_CAGE_CAL,
        apiKey: "test-key"
      }
    );

    // Tightened window [100-2, 112+3] = [98, 115] and default fps 3.0
    const vidPart = capturedBody.contents[0].parts[0];
    const promptText = capturedBody.contents[0].parts[1].text;
    assert.equal(vidPart.videoMetadata.startOffset, "98s");
    assert.equal(vidPart.videoMetadata.endOffset, "115s");
    assert.equal(vidPart.videoMetadata.fps, 3);
    assert.match(promptText, /DO NOT rely on announcer commentary/i);
    assert.match(promptText, /SAVED CAMERA COURT CALIBRATION PRIOR/i);

    // Output uses savedCourtCalibration fallback + homography projection + derived actions + v3
    assert.equal(res.extractionVersion, 3);
    assert.equal(res.projectionSource, "homography-projected");
    assert.equal(res.fpsUsed, 3);
    assert.ok(res.courtCalibration);
    const o1 = res.offense.find((p) => p.id === "O1");
    assert.ok(o1 && Math.abs(o1.x - 16) < 1 && Math.abs(o1.y - 50) < 1);
    assert.ok(res.actions.some((a) => a.type === "pass" && a.fromId === "O3" && a.toId === "O1"));
    assert.ok(res.actions.some((a) => a.type === "shot" && a.fromId === "O1" && a.toId === "GOAL"));
  } finally {
    globalThis.fetch = origFetch;
  }
});

test("deepAnalyzePlayClip falls back cleanly to template-fallback on degenerate calibration and retries at 2.0 fps on 3.0 fps error", async () => {
  const seenFps = [];
  const origFetch = globalThis.fetch;
  globalThis.fetch = async (_url, init) => {
    const body = JSON.parse(init.body);
    const fps = body.contents[0].parts[0].videoMetadata.fps;
    seenFps.push(fps);
    if (fps > 2.0) {
      return new Response(JSON.stringify({ error: { message: "FPS too high" } }), { status: 400 });
    }
    const mockJson = {
      attackDirection: "right-cage",
      quarter: "Q3",
      playStartSec: 200,
      outcomeSec: 210,
      verifiedFormation: "6-on-6 Half-Court",
      verifiedDefenseScheme: "Deep M-Drop",
      verifiedOutcome: "Goal",
      offenseCapColor: "dark",
      ballHolder: "O3",
      verifiedCallout: "Point skips to left wing for the quick catch-and-shoot.",
      confidence: "medium",
      playSequence: [
        { beat: 1, kind: "pass", from: "O3", to: "O1", passType: "skip" },
        { beat: 2, kind: "shot", from: "O1", to: "GOAL", passType: "shot" }
      ],
      courtCalibration: {
        attackDirection: "right-cage",
        goalSideLeft: { u: 0.2, v: 0.5 },
        goalSideRight: { u: 0.4, v: 0.5 },
        sixLeft: { u: 0.6, v: 0.5 },
        sixRight: { u: 0.8, v: 0.5 }
      },
      keyBeatDetections: [
        {
          timestampSec: 200,
          beatLabel: "Setup",
          ballCarrierId: "O3",
          detections: [{ id: "O3", team: "offense", u: 0.5, v: 0.5, confidence: 0.8 }]
        }
      ]
    };
    return new Response(
      JSON.stringify({
        candidates: [{ content: { parts: [{ text: JSON.stringify(mockJson) }] } }]
      }),
      { status: 200, headers: { "Content-Type": "application/json" } }
    );
  };

  try {
    const res = await deepAnalyzePlayClip(
      { videoId: "vid_test_fb", youtubeUrl: "https://www.youtube.com/watch?v=vid_test_fb", title: "Fallback Match" },
      { playStartSec: 200, outcomeSec: 210, apiKey: "test-key" }
    );
    assert.equal(seenFps[0], 3);
    assert.equal(seenFps[seenFps.length - 1], 2);
    assert.equal(res.fpsUsed, 2);
    assert.equal(res.extractionVersion, 3);
    assert.equal(res.projectionSource, "template-fallback");
    assert.equal(res.courtCalibration, undefined);
    assert.equal(res.offense.length, 6);
    assert.equal(res.defense.length, 6);
    assert.equal(res.actions.length, 2);
  } finally {
    globalThis.fetch = origFetch;
  }
});

test("metricXToBoardX spreads metric goal posts proportionally and GK outside goal mouth is clamped", () => {
  assert.ok(Math.abs(metricXToBoardX(43.07) - 37) < 0.05);
  assert.ok(Math.abs(metricXToBoardX(56.93) - 63) < 0.05);
  assert.ok(Math.abs(metricXToBoardX(50) - 50) < 0.05);

  const offscreenLeftCal = {
    attackDirection: "left-cage",
    goalSideLeft: { u: 0.04, v: 0.56 },
    goalSideRight: { u: 0.32, v: 0.24 },
    sixLeft: { u: -0.12, v: 1.18 },
    sixRight: { u: 0.80, v: 0.28 }
  };
  assert.equal(isValidCourtQuad(offscreenLeftCal), true);

  const poolToUv = buildPoolToUvMapper(offscreenLeftCal);
  const pLeft = poolToUv(37, 15.5);
  const pRight = poolToUv(63, 15.5);
  const pCenterO6 = poolToUv(50, 17);
  const strayGkUv = poolToUv(12, 54);
  const result = projectKeyBeatDetectionsToPool(
    [
      {
        timestampSec: 50,
        beatLabel: "Setup",
        detections: [
          { id: "O2", team: "offense", u: pLeft.u, v: pLeft.v, confidence: 0.9 },
          { id: "O4", team: "offense", u: pRight.u, v: pRight.v, confidence: 0.9 },
          { id: "O6", team: "offense", u: pCenterO6.u, v: pCenterO6.v, confidence: 0.9 },
          { id: "GK", team: "gk", u: strayGkUv.u, v: strayGkUv.v, confidence: 0.88 }
        ]
      }
    ],
    offscreenLeftCal,
    { formation: "6-on-6 Half-Court", defenseScheme: "Half-Court Defense" }
  );

  assert.equal(result.usedHomography, true);
  const o2 = result.offense.find((p) => p.id === "O2");
  const o4 = result.offense.find((p) => p.id === "O4");
  assert.ok(o2 && Math.abs(o2.x - 37) < 0.8, `expected O2 near 37, got ${o2?.x}`);
  assert.ok(o4 && Math.abs(o4.x - 63) < 0.8, `expected O4 near 63, got ${o4?.x}`);

  const gkDet = result.enrichedBeats[0].detections.find((d) => d.team === "gk");
  assert.ok(
    gkDet && gkDet.poolX >= 39 && gkDet.poolX <= 61 && gkDet.poolY >= 5.5 && gkDet.poolY <= 12.5,
    `expected GK clamped into goal mouth, got (${gkDet?.poolX}, ${gkDet?.poolY})`
  );
});
