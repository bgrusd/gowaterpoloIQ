import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createRequire } from "node:module";
import {
  solveHomographyDLT,
  applyHomography,
  projectKeyBeatDetectionsToPool,
  deepAnalyzePlayClip
} from "../services/geminiVideoService.js";

const require = createRequire(import.meta.url);
const ts = require("/Users/brandongrusd/gowaterpoloiq-app/node_modules/typescript");
const homographySource = fs.readFileSync(
  "/Users/brandongrusd/gowaterpoloiq-app/src/components/film/homography.ts",
  "utf8"
);
const homographyJs = ts.transpileModule(homographySource, {
  compilerOptions: {
    module: ts.ModuleKind.ESNext,
    target: ts.ScriptTarget.ES2022
  }
}).outputText;
const homography = await import(
  `data:text/javascript;base64,${Buffer.from(homographyJs).toString("base64")}`
);

const FULL_COURT_DST = [
  { x: 4, y: 64 },
  { x: 4, y: 4 },
  { x: 96, y: 4 },
  { x: 96, y: 64 }
];

const FULL_COURT_CAL = {
  attackDirection: "right-cage",
  courtMode: "full",
  goalSideLeft: { u: 0.04, v: 0.78 },
  goalSideRight: { u: 0.14, v: 0.24 },
  sixRight: { u: 0.86, v: 0.24 },
  sixLeft: { u: 0.96, v: 0.78 }
};

function buildFullCourtUvMapper(cal) {
  const srcQuad = [cal.goalSideLeft, cal.goalSideRight, cal.sixRight, cal.sixLeft];
  const Hinv = solveHomographyDLT(FULL_COURT_DST, srcQuad);
  assert.ok(Hinv, "full-court inverse homography should solve cleanly");
  return (poolX, poolY) => {
    const uv = applyHomography(Hinv, { x: poolX, y: poolY });
    assert.ok(uv, "inverse projection should succeed");
    return { u: uv.x, v: uv.y };
  };
}

test("homography full-court math accurately projects half-tank (50, 34) and full-tank landmarks", () => {
  const {
    FULL_POOL_COURT_LINES,
    FULL_POOL_LANDMARKS,
    getFullCourtPresetsUV,
    getCalibrationLandmarks,
    projectUvToPool,
    projectPoolToUv,
    projectTracePinsToPool,
    projectPoolPlayersToTracePins,
    solveFromVisibleLandmarks,
    computeCourtWireframePoints,
    isValidCourtQuad
  } = homography;

  assert.equal(FULL_POOL_COURT_LINES.leftGoalX, 4);
  assert.equal(FULL_POOL_COURT_LINES.halfX, 50);
  assert.equal(FULL_POOL_COURT_LINES.rightGoalX, 96);
  assert.equal(FULL_POOL_COURT_LINES.farY, 4);
  assert.equal(FULL_POOL_COURT_LINES.nearY, 64);
  assert.deepEqual(FULL_POOL_LANDMARKS.goalSideLeft, { x: 4, y: 64 });
  assert.deepEqual(FULL_POOL_LANDMARKS.sixRight, { x: 96, y: 4 });

  for (const dir of ["right-cage", "left-cage"]) {
    const preset = getFullCourtPresetsUV(dir);
    assert.equal(isValidCourtQuad(preset), true, `${dir} full-court preset must be a valid convex quad`);

    // Project Half-Tank center (x=50, y=34) -> UV -> back to pool
    const halfUv = projectPoolToUv({ x: 50, y: 34 }, preset, "full");
    assert.ok(halfUv && halfUv.x > 0.3 && halfUv.x < 0.7 && halfUv.y > 0.3 && halfUv.y < 0.7);
    const halfPool = projectUvToPool(halfUv, preset, "full");
    assert.ok(halfPool, "half-tank UV must project back to pool");
    assert.ok(Math.abs(halfPool.x - 50) < 0.1, `expected halfX=50, got ${halfPool.x}`);
    assert.ok(Math.abs(halfPool.y - 34) < 0.1, `expected centerY=34, got ${halfPool.y}`);

    // Test Left Goal, Right Goal, 6m, and Sideline round-trips
    const checkPoints = [
      { x: 4, y: 34 },
      { x: 96, y: 34 },
      { x: 50, y: 4 },
      { x: 50, y: 64 },
      { x: 26.08, y: 34 },
      { x: 73.92, y: 34 }
    ];
    for (const pt of checkPoints) {
      const uv = projectPoolToUv(pt, preset, "full");
      assert.ok(uv, `point (${pt.x},${pt.y}) should project to UV`);
      const back = projectUvToPool(uv, preset, "full");
      assert.ok(
        back && Math.abs(back.x - pt.x) < 0.1 && Math.abs(back.y - pt.y) < 0.1,
        `${dir}: round-trip (${pt.x},${pt.y}) -> (${back?.x},${back?.y})`
      );
    }

    // Wireframe includes HALF line, both goal mouths, and right-side lines in full mode
    const wf = computeCourtWireframePoints(preset, 960, 540, 1, "full");
    assert.ok(wf && wf.courtMode === "full");
    assert.ok(wf.halfLine && wf.halfCenter && wf.rightGoalMouth && wf.rightSixLine);
  }

  // Solve homography from 4+ visible full-court landmarks (with perspective skew)
  const skewedCorners = {
    goalSideLeft: { x: 0.02, y: 0.80 },
    goalSideRight: { x: 0.16, y: 0.22 },
    sixLeft: { x: 0.98, y: 0.76 },
    sixRight: { x: 0.84, y: 0.24 }
  };
  const fullLandmarks = getCalibrationLandmarks("right-cage", "full");
  assert.ok(fullLandmarks.some((l) => l.id === "half_center"));
  assert.ok(fullLandmarks.some((l) => l.id === "left_6m_far"));
  assert.ok(fullLandmarks.some((l) => l.id === "right_6m_near"));

  const sampleIds = ["left_goal_far", "left_goal_near", "half_far", "half_near", "half_center", "right_6m_far"];
  const samples = sampleIds.map((id) => {
    const lm = fullLandmarks.find((l) => l.id === id);
    const uv = projectPoolToUv(lm.pool, skewedCorners, "full");
    return { landmarkId: id, uv, pool: lm.pool };
  });
  const solved = solveFromVisibleLandmarks(samples, "right-cage", "full");
  assert.ok(solved, "solveFromVisibleLandmarks should solve full-court landmarks");
  assert.ok(solved.rmsPoolError < 0.2, `expected low RMS error, got ${solved.rmsPoolError}`);
  const solvedHalf = projectUvToPool(
    projectPoolToUv({ x: 50, y: 34 }, skewedCorners, "full"),
    solved.corners,
    "full"
  );
  assert.ok(
    solvedHalf && Math.abs(solvedHalf.x - 50) < 0.25 && Math.abs(solvedHalf.y - 34) < 0.25,
    `solved full-court homography should recover (50, 34), got (${solvedHalf?.x}, ${solvedHalf?.y})`
  );

  // Players & ball round-trip cleanly in full mode via projectPoolPlayersToTracePins / projectTracePinsToPool
  const players = [
    { id: "GK", team: "gk", label: "GK", x: 7, y: 34, hasBall: false },
    { id: "O3", team: "offense", label: "3", x: 50, y: 34, hasBall: true },
    { id: "O5", team: "offense", label: "5", x: 78, y: 18, hasBall: false },
    { id: "X5", team: "defense", label: "X5", x: 82, y: 24, hasBall: false }
  ];
  const pins = projectPoolPlayersToTracePins(players, { x: 51, y: 34 }, skewedCorners, "full");
  assert.equal(pins.length, 5);
  const backPool = projectTracePinsToPool(pins, skewedCorners, "full");
  const o3Back = backPool.players.find((p) => p.id === "O3");
  assert.ok(o3Back && Math.abs(o3Back.x - 50) < 0.5 && Math.abs(o3Back.y - 34) < 0.5);
  assert.equal(backPool.ballHolderId, "O3");

  // Half-court default remains unchanged
  const halfPreset = getFullCourtPresetsUV("right-cage");
  assert.ok(halfPreset.sixLeft.x > 0.9);
  const halfWf = computeCourtWireframePoints(homography.getPresetCornersUV("right-cage"), 960, 540);
  assert.ok(halfWf && halfWf.courtMode === "half" && !halfWf.halfLine);
});

test("Pass 2 parser & prompt preserve courtMode: full, stepDescriptions, and crisp broadcast beatLabels", async () => {
  const poolToUv = buildFullCourtUvMapper(FULL_COURT_CAL);
  const mkPin = (id, team, x, y) => {
    const { u, v } = poolToUv(x, y);
    return { id, team, u, v, confidence: 0.93 };
  };

  let capturedPrompt = "";
  const origFetch = globalThis.fetch;
  globalThis.fetch = async (_url, init) => {
    const body = JSON.parse(init.body);
    capturedPrompt = body.contents[0].parts[1].text;
    const mockJson = {
      attackDirection: "right-cage",
      courtMode: "full",
      quarter: "Q3",
      playStartSec: 310,
      outcomeSec: 322,
      verifiedFormation: "Transition 3-on-2",
      verifiedDefenseScheme: "Transition Recovery",
      verifiedOutcome: "Goal",
      offenseCapColor: "white",
      ballHolder: "GK",
      description: "Goalie launches a long outlet pass to #3 breaking across half, leading #5 for the cross-cage finish.",
      verifiedCallout: "GK outlet sparks a full-tank 3-on-2 counter finished by #5 at the right post.",
      stepDescriptions: [
        "Goalie fires a crisp outlet pass to #3 surging across the half-tank line.",
        "#3 carries past half and hits #5 sprinting down the far wing.",
        "#5 drives inside 5 meters and buries a cross-cage finish."
      ],
      confidence: "high",
      playSequence: [
        { beat: 1, kind: "pass", from: "GK", to: "O3", passType: "dry" },
        { beat: 2, kind: "pass", from: "O3", to: "O5", passType: "skip" },
        { beat: 3, kind: "shot", from: "O5", to: "GOAL", passType: "shot" }
      ],
      courtCalibration: {
        attackDirection: "right-cage",
        courtMode: "full",
        goalSideLeft: FULL_COURT_CAL.goalSideLeft,
        goalSideRight: FULL_COURT_CAL.goalSideRight,
        sixLeft: FULL_COURT_CAL.sixLeft,
        sixRight: FULL_COURT_CAL.sixRight
      },
      keyBeatDetections: [
        {
          timestampSec: 310,
          beatLabel: "GK Outlet Pass",
          ballCarrierId: "GK",
          detections: [
            mkPin("GK", "gk", 6, 34),
            mkPin("O3", "offense", 44, 34),
            mkPin("O5", "offense", 56, 16),
            mkPin("X5", "defense", 66, 22),
            mkPin("BALL", "ball", 7, 34)
          ]
        },
        {
          timestampSec: 315,
          beatLabel: "Lead Counter Pass",
          ballCarrierId: "O3",
          detections: [
            mkPin("GK", "gk", 6, 34),
            mkPin("O3", "offense", 52, 32),
            mkPin("O5", "offense", 74, 16),
            mkPin("X5", "defense", 78, 22),
            mkPin("BALL", "ball", 52, 32)
          ]
        },
        {
          timestampSec: 319,
          beatLabel: "Weak-Side Drive",
          ballCarrierId: "O5",
          detections: [
            mkPin("GK", "gk", 6, 34),
            mkPin("O3", "offense", 62, 34),
            mkPin("O5", "offense", 86, 20),
            mkPin("X5", "defense", 83, 25),
            mkPin("BALL", "ball", 85, 20)
          ]
        },
        {
          timestampSec: 322,
          beatLabel: "Cross-Cage Finish",
          ballCarrierId: "IN_FLIGHT",
          detections: [
            mkPin("GK", "gk", 6, 34),
            mkPin("O3", "offense", 64, 34),
            mkPin("O5", "offense", 87, 22),
            mkPin("X5", "defense", 85, 26),
            mkPin("BALL", "ball", 95, 36)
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
      { videoId: "vid_full_test", youtubeUrl: "https://www.youtube.com/watch?v=vid_full_test", title: "Counter Test" },
      { playStartSec: 310, outcomeSec: 322, apiKey: "test-key" }
    );

    assert.match(capturedPrompt, /"courtMode":\s*"half \| full"/);
    assert.match(capturedPrompt, /x:\s*4\.\.96/);
    assert.match(capturedPrompt, /y:\s*4\.\.64/);
    assert.match(capturedPrompt, /"stepDescriptions"/);
    assert.match(capturedPrompt, /GK Outlet Pass/);

    assert.equal(res.courtMode, "full");
    assert.equal(res.tactical2D?.courtMode, "full");
    assert.equal(res.courtCalibration?.courtMode, "full");
    assert.equal(res.projectionSource, "homography-projected");
    assert.equal(res.stepDescriptions.length, 3);
    assert.deepEqual(res.tactical2D?.stepDescriptions, res.stepDescriptions);
    assert.match(res.description, /Goalie launches a long outlet pass/);

    assert.deepEqual(
      res.keyBeatDetections.map((b) => b.beatLabel),
      ["GK Outlet Pass", "Lead Counter Pass", "Weak-Side Drive", "Cross-Cage Finish"]
    );

    const o3 = res.offense.find((p) => p.id === "O3");
    const o5 = res.offense.find((p) => p.id === "O5");
    assert.ok(o3 && Math.abs(o3.x - 44) < 1 && Math.abs(o3.y - 34) < 1);
    assert.ok(o5 && Math.abs(o5.x - 56) < 1 && Math.abs(o5.y - 16) < 1);
    assert.ok(res.actions.some((a) => a.type === "shot" && a.toId === "GOAL" && a.toX >= 90));
  } finally {
    globalThis.fetch = origFetch;
  }
});

test("Pass 2 parser defaults courtMode to half when omitted, caps verbose beatLabels, and synthesizes stepDescriptions", async () => {
  const origFetch = globalThis.fetch;
  globalThis.fetch = async () => {
    const mockJson = {
      attackDirection: "left-cage",
      quarter: "Q1",
      playStartSec: 40,
      outcomeSec: 50,
      verifiedFormation: "6-on-6 Half-Court",
      verifiedDefenseScheme: "Deep M-Drop",
      verifiedOutcome: "Goal",
      offenseCapColor: "dark",
      ballHolder: "O3",
      verifiedCallout: "Point skips weak side to #1 for the catch-and-shoot finish.",
      confidence: "medium",
      playSequence: [
        { beat: 1, kind: "pass", from: "O3", to: "O1", passType: "skip" },
        { beat: 2, kind: "shot", from: "O1", to: "GOAL", passType: "shot" }
      ],
      keyBeatDetections: [
        {
          timestampSec: 41,
          beatLabel: "Very Verbose Unnecessary Broadcast Beat Description Beyond Four Words",
          ballCarrierId: "O3",
          detections: [{ id: "O3", team: "offense", u: 0.5, v: 0.5, confidence: 0.9 }]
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
      { videoId: "vid_half_def", youtubeUrl: "https://www.youtube.com/watch?v=vid_half_def", title: "Half Default" },
      { playStartSec: 40, outcomeSec: 50, apiKey: "test-key" }
    );

    assert.equal(res.courtMode, "half");
    assert.equal(res.tactical2D?.courtMode, "half");
    assert.equal(res.keyBeatDetections[0].beatLabel.split(/\s+/).length <= 4, true);
    assert.equal(res.stepDescriptions.length, 2);
    assert.match(res.stepDescriptions[0], /#3 delivers a skip pass to #1/);
    assert.match(res.stepDescriptions[1], /#1 fires a shot on goal/);
  } finally {
    globalThis.fetch = origFetch;
  }
});
