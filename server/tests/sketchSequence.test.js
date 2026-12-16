import test from "node:test";
import assert from "node:assert/strict";
import workerApp from "../../worker/index.js";
import { invalidateCache } from "../services/workerDataService.js";
import {
  assignWaterPoloNumberByZone,
  convertSketchImageToPlay
} from "../services/geminiVideoService.js";

async function withNoGeminiEnv(fn) {
  const prevGeminiKey = process.env.GEMINI_API_KEY;
  const prevGoogleAiKey = process.env.GOOGLE_AI_KEY;
  const prevRawGeminiKey = process.env.GEMINI_RAW_API_KEY;
  delete process.env.GEMINI_API_KEY;
  delete process.env.GOOGLE_AI_KEY;
  delete process.env.GEMINI_RAW_API_KEY;
  try {
    return await fn();
  } finally {
    if (prevGeminiKey !== undefined) process.env.GEMINI_API_KEY = prevGeminiKey;
    if (prevGoogleAiKey !== undefined) process.env.GOOGLE_AI_KEY = prevGoogleAiKey;
    if (prevRawGeminiKey !== undefined) process.env.GEMINI_RAW_API_KEY = prevRawGeminiKey;
  }
}

function makeCirclePoints(cx, cy, r = 3.2, steps = 12) {
  const pts = [];
  for (let i = 0; i <= steps; i++) {
    const theta = (i / steps) * Math.PI * 2;
    pts.push({
      x: Number((cx + Math.cos(theta) * r).toFixed(2)),
      y: Number((cy + Math.sin(theta) * r).toFixed(2))
    });
  }
  return pts;
}

test("Chronological 3-beat grouping: pauseBeforeMs >= 650 advances beats, < 650 groups simultaneous actors, and chains advance", async () => {
  await withNoGeminiEnv(async () => {
    const play = await convertSketchImageToPlay({
      apiKey: "",
      formation: "6-on-5 (4-2)",
      title: "3-Beat Timing Drill",
      offense: [
        { id: "O1", num: "1", x: 14, y: 15 },
        { id: "O2", num: "2", x: 38, y: 15 },
        { id: "O5", num: "5", x: 66, y: 36 },
        { id: "O6", num: "6", x: 86, y: 15 }
      ],
      defense: [{ id: "X1", num: "X1", x: 22, y: 18 }],
      // Deliberately provide seq out of order and mix explicit pauseBeforeMs with timestamp-derived pause
      strokes: [
        {
          seq: 2,
          color: "#38D6F5",
          startedAtMs: 1650,
          endedAtMs: 2050,
          pauseBeforeMs: 250,
          shapeHint: "line-motion",
          points: [
            { x: 86, y: 15 },
            { x: 76, y: 18 }
          ]
        },
        {
          seq: 1,
          color: "#38D6F5",
          startedAtMs: 1000,
          endedAtMs: 1400,
          pauseBeforeMs: 0,
          shapeHint: "line-motion",
          points: [
            { x: 14, y: 15 },
            { x: 22, y: 16 }
          ]
        },
        {
          seq: 3,
          color: "#FACC15",
          startedAtMs: 3250,
          endedAtMs: 3600,
          // Missing pauseBeforeMs: computed as 3250 - 2050 = 1200ms (>= 650 -> Beat 2)
          shapeHint: "line-motion",
          points: [
            { x: 38, y: 15 },
            { x: 66, y: 36 }
          ]
        },
        {
          seq: 4,
          color: "#FACC15",
          startedAtMs: 3800,
          endedAtMs: 4100,
          pauseBeforeMs: 200,
          // Rapid chain starting right where O2 -> O5 pass ended (< 650ms, yet chain -> Beat 3)
          points: [
            { x: 66, y: 36 },
            { x: 58, y: 20 },
            { x: 50, y: 6.5 }
          ]
        }
      ]
    });

    assert.equal(play.aiMode, "stroke-geometry");
    assert.equal(play.actions.length, 4);

    // Beat 1: O1 and O6 swim simultaneously (pauseBeforeMs: 250 < 650, different actors)
    assert.equal(play.actions[0].beat, 1);
    assert.equal(play.actions[0].actorId, "O1");
    assert.equal(play.actions[0].kind, "move");

    assert.equal(play.actions[1].beat, 1);
    assert.equal(play.actions[1].actorId, "O6");
    assert.equal(play.actions[1].kind, "move");

    // Beat 2: O2 passes to O5 after 1200ms pause
    assert.equal(play.actions[2].beat, 2);
    assert.equal(play.actions[2].actorId, "O2");
    assert.equal(play.actions[2].kind, "pass");
    assert.equal(play.actions[2].toId, "O5");

    // Beat 3: O5 shoots along curved waypoints
    assert.equal(play.actions[3].beat, 3);
    assert.equal(play.actions[3].actorId, "O5");
    assert.equal(play.actions[3].kind, "shot");
    assert.equal(play.actions[3].toId, "GOAL");
    assert.equal(play.actions[3].points.length, 3);
  });
});

test("Blank canvas: extracts O (auto-inferred circle-o & dot), X (x-mark & intersecting slash pair), ball marker, and motion arrows", async () => {
  await withNoGeminiEnv(async () => {
    const play = await convertSketchImageToPlay({
      apiKey: "",
      blankCanvas: true,
      formation: "6-on-5 (4-2)",
      title: "Blank Whiteboard Counter",
      strokes: [
        // Auto-inferred circle-o (no shapeHint!) in Left Wing zone -> O1
        {
          seq: 1,
          color: "#38D6F5",
          startedAtMs: 0,
          endedAtMs: 400,
          points: makeCirclePoints(16, 20, 3.0)
        },
        // Explicit dot in Center 2M zone -> O6
        {
          seq: 2,
          color: "#111827",
          startedAtMs: 550,
          endedAtMs: 600,
          shapeHint: "dot",
          points: [{ x: 50, y: 18 }]
        },
        // Intersecting short slash pair (no shapeHint!) near Center O6 -> X6
        {
          seq: 3,
          color: "#EF4444",
          startedAtMs: 800,
          endedAtMs: 950,
          points: [
            { x: 46, y: 14 },
            { x: 52, y: 20 }
          ]
        },
        {
          seq: 4,
          color: "#EF4444",
          startedAtMs: 1050,
          endedAtMs: 1200,
          points: [
            { x: 46, y: 20 },
            { x: 52, y: 14 }
          ]
        },
        // Explicit x-mark in Goal Mouth -> GK
        {
          seq: 5,
          color: "#EF4444",
          startedAtMs: 1350,
          endedAtMs: 1550,
          shapeHint: "x-mark",
          points: [
            { x: 48, y: 7 },
            { x: 52, y: 11 },
            { x: 50, y: 9 }
          ]
        },
        // Starting ball marker near O1 (must NOT create a 3rd offensive cap)
        {
          seq: 6,
          color: "#FACC15",
          startedAtMs: 1700,
          endedAtMs: 1800,
          shapeHint: "ball",
          points: [{ x: 17, y: 21 }]
        },
        // Beat 1: O6 drives curved release path
        {
          seq: 7,
          color: "#38D6F5",
          startedAtMs: 2600,
          endedAtMs: 3000,
          pauseBeforeMs: 800,
          points: [
            { x: 50, y: 18 },
            { x: 58, y: 14 },
            { x: 64, y: 17 }
          ]
        },
        // Beat 2: O1 passes yellow ball to O6's new live position (64, 17)
        {
          seq: 8,
          color: "#FACC15",
          startedAtMs: 3900,
          endedAtMs: 4200,
          pauseBeforeMs: 900,
          points: [
            { x: 16, y: 20 },
            { x: 64, y: 17 }
          ]
        },
        // Beat 3: O6 shoots into goal
        {
          seq: 9,
          color: "#FACC15",
          startedAtMs: 5100,
          endedAtMs: 5350,
          pauseBeforeMs: 900,
          points: [
            { x: 64, y: 17 },
            { x: 50, y: 6.5 }
          ]
        }
      ]
    });

    // Must NOT fall back to 6-on-5 default caps on blankCanvas
    assert.equal(play.offense.length, 2);
    assert.deepEqual(
      play.offense.map(p => p.id),
      ["O1", "O6"]
    );
    assert.equal(play.defense.length, 2);
    assert.deepEqual(
      play.defense.map(p => p.id),
      ["X6", "GK"]
    );

    // Ball marker snaps initialBallHolder to nearest offensive cap O1
    assert.equal(play.initialBallHolder, "O1");

    // 3 motion actions across 3 beats
    assert.equal(play.actions.length, 3);
    assert.equal(play.actions[0].beat, 1);
    assert.equal(play.actions[0].kind, "move");
    assert.equal(play.actions[0].actorId, "O6");
    assert.equal(play.actions[0].points.length, 3);

    assert.equal(play.actions[1].beat, 2);
    assert.equal(play.actions[1].kind, "pass");
    assert.equal(play.actions[1].actorId, "O1");
    assert.equal(play.actions[1].toId, "O6");

    assert.equal(play.actions[2].beat, 3);
    assert.equal(play.actions[2].kind, "shot");
    assert.equal(play.actions[2].actorId, "O6");
    assert.equal(play.actions[2].toId, "GOAL");
  });
});

test("Spatial water polo zone numbering (#1..#6, X6, GK) & arrowhead tick absorption", async () => {
  // Direct spatial helper verification across all 6 offensive zones + GK + matching defender
  const usedO = new Set();
  assert.equal(assignWaterPoloNumberByZone(15, 20, usedO, { team: "O" }), "1");
  assert.equal(assignWaterPoloNumberByZone(26, 40, usedO, { team: "O" }), "2");
  assert.equal(assignWaterPoloNumberByZone(50, 44, usedO, { team: "O" }), "3");
  assert.equal(assignWaterPoloNumberByZone(74, 40, usedO, { team: "O" }), "4");
  assert.equal(assignWaterPoloNumberByZone(85, 20, usedO, { team: "O" }), "5");
  assert.equal(assignWaterPoloNumberByZone(50, 18, usedO, { team: "O" }), "6");
  // Duplicate coordinate deduplicates cleanly to nearest unused zone ("3" at x=50,y=44 is closer to 50,18 than wings)
  assert.equal(assignWaterPoloNumberByZone(50, 18, new Set(["6"]), { team: "O" }), "3");
  assert.equal(assignWaterPoloNumberByZone(50, 18, new Set(["6", "3", "2", "4", "5"]), { team: "O" }), "1");

  const usedX = new Set();
  assert.equal(assignWaterPoloNumberByZone(50, 8, usedX, { team: "X", offenseCaps: [{ id: "O6", num: "6", x: 50, y: 18 }] }), "GK");
  assert.equal(assignWaterPoloNumberByZone(50, 22, usedX, { team: "X", offenseCaps: [{ id: "O6", num: "6", x: 50, y: 18 }] }), "6");

  // Full blank-canvas sketch with #1..#6, GK, X6, and two arrowhead barbs (< 10u, < 7u from tip, < 1500ms)
  await withNoGeminiEnv(async () => {
    const play = await convertSketchImageToPlay({
      apiKey: "",
      blankCanvas: true,
      title: "6-Cap Zones + Arrowhead Absorption",
      strokes: [
        { seq: 1, shapeHint: "circle-o", color: "#38D6F5", points: makeCirclePoints(16, 20) }, // #1
        { seq: 2, shapeHint: "circle-o", color: "#38D6F5", points: makeCirclePoints(28, 40) }, // #2
        { seq: 3, shapeHint: "circle-o", color: "#38D6F5", points: makeCirclePoints(50, 44) }, // #3
        { seq: 4, shapeHint: "circle-o", color: "#38D6F5", points: makeCirclePoints(72, 40) }, // #4
        { seq: 5, shapeHint: "circle-o", color: "#38D6F5", points: makeCirclePoints(84, 20) }, // #5
        { seq: 6, shapeHint: "circle-o", color: "#38D6F5", points: makeCirclePoints(50, 18) }, // #6
        { seq: 7, shapeHint: "x-mark", color: "#EF4444", points: [{ x: 48, y: 7 }, { x: 52, y: 11 }] }, // GK
        { seq: 8, shapeHint: "x-mark", color: "#EF4444", points: [{ x: 48, y: 21 }, { x: 52, y: 23 }] }, // X6 guarding O6
        // Pass from O3 (50, 44) -> O6 (50, 18)
        {
          seq: 9,
          color: "#FACC15",
          startedAtMs: 2000,
          endedAtMs: 2400,
          points: [
            { x: 50, y: 44 },
            { x: 50, y: 18 }
          ]
        },
        // Two short arrowhead barbs drawn right at tip (50, 18) within < 1500ms
        {
          seq: 10,
          color: "#FACC15",
          startedAtMs: 2550,
          endedAtMs: 2700,
          points: [
            { x: 47, y: 22 },
            { x: 50, y: 18 }
          ]
        },
        {
          seq: 11,
          color: "#FACC15",
          startedAtMs: 2800,
          endedAtMs: 2950,
          points: [
            { x: 53, y: 22 },
            { x: 50, y: 18 }
          ]
        },
        // Tiny stray dot near tip within < 1500ms must also be absorbed, NOT spawn O7!
        {
          seq: 12,
          color: "#FACC15",
          startedAtMs: 3100,
          endedAtMs: 3120,
          points: [{ x: 50.5, y: 18.5 }]
        }
      ]
    });

    assert.deepEqual(
      play.offense.map(p => p.num),
      ["1", "2", "3", "4", "5", "6"]
    );
    assert.deepEqual(
      play.defense.map(p => p.id),
      ["GK", "X6"]
    );
    // Arrowhead barbs and tip dot must NOT become stray actions or extra caps!
    assert.equal(play.actions.length, 1);
    assert.equal(play.actions[0].kind, "pass");
    assert.equal(play.actions[0].actorId, "O3");
    assert.equal(play.actions[0].toId, "O6");
  });
});

test("Gemini live prompt enrichment includes imageBase64, pen-lift beat breakdown, O/X extraction, and ball marker", async () => {
  const prevFetch = globalThis.fetch;
  let capturedBody = null;

  globalThis.fetch = async (url, opts) => {
    capturedBody = JSON.parse(opts.body);
    return new Response(
      JSON.stringify({
        candidates: [
          {
            content: {
              parts: [
                {
                  text: JSON.stringify({
                    title: "Extracted Blank Counter",
                    side: "offense",
                    category: "half-court",
                    formation: "Blank Whiteboard",
                    shotClock: 18,
                    initialBallHolder: "O1",
                    coachingNote: "Wing enters to center on beat 2.",
                    branchingReads: [],
                    offense: [
                      { id: "O1", num: "1", x: 16, y: 20 },
                      { id: "O6", num: "6", x: 50, y: 18 }
                    ],
                    defense: [{ id: "X6", num: "X6", x: 50, y: 22 }],
                    actions: [
                      {
                        beat: 1,
                        kind: "move",
                        actorId: "O6",
                        toId: null,
                        passType: null,
                        points: [
                          { x: 50, y: 18 },
                          { x: 58, y: 15 }
                        ]
                      }
                    ]
                  })
                }
              ]
            }
          }
        ]
      }),
      { status: 200, headers: { "Content-Type": "application/json" } }
    );
  };

  try {
    const play = await convertSketchImageToPlay({
      apiKey: "test-fake-key",
      blankCanvas: true,
      imageBase64: "data:image/png;base64,iVBORw0KGgo=",
      title: "Prompt Check",
      strokes: [
        { seq: 1, shapeHint: "circle-o", startedAtMs: 0, endedAtMs: 300, color: "#38D6F5", points: makeCirclePoints(16, 20) },
        { seq: 2, shapeHint: "circle-o", startedAtMs: 450, endedAtMs: 750, color: "#38D6F5", points: makeCirclePoints(50, 18) },
        { seq: 3, shapeHint: "x-mark", startedAtMs: 900, endedAtMs: 1100, color: "#EF4444", points: [{ x: 48, y: 21 }, { x: 52, y: 23 }] },
        { seq: 4, shapeHint: "ball", startedAtMs: 1200, endedAtMs: 1250, color: "#FACC15", points: [{ x: 16, y: 20 }] },
        {
          seq: 5,
          shapeHint: "curved-motion",
          startedAtMs: 2100,
          endedAtMs: 2500,
          pauseBeforeMs: 850,
          color: "#38D6F5",
          points: [
            { x: 50, y: 18 },
            { x: 55, y: 14 },
            { x: 58, y: 15 }
          ]
        },
        {
          seq: 6,
          shapeHint: "line-motion",
          startedAtMs: 3400,
          endedAtMs: 3750,
          pauseBeforeMs: 900,
          color: "#FACC15",
          points: [
            { x: 16, y: 20 },
            { x: 58, y: 15 }
          ]
        }
      ]
    });

    assert.equal(play.aiMode, "live-gemini");
    assert.ok(capturedBody);
    const parts = capturedBody.contents[0].parts;
    assert.equal(parts[0].inlineData.data, "iVBORw0KGgo=");
    const promptText = parts[1].text;
    assert.ok(promptText.includes("BLANK_CANVAS"));
    assert.ok(promptText.includes("EXTRACTED OFFENSE CAP O1"));
    assert.ok(promptText.includes("EXTRACTED DEFENSE CAP X6"));
    assert.ok(promptText.includes("shape=ball"));
    assert.ok(promptText.includes("initialBallHolder near O1"));
    assert.ok(promptText.includes("BEAT 1"));
    assert.ok(promptText.includes("NEW BEAT 2"));
  } finally {
    globalThis.fetch = prevFetch;
  }
});

test("Worker POST /api/coach/sketch-to-play forwards blankCanvas and enriched stroke telemetry cleanly", async () => {
  await withNoGeminiEnv(async () => {
    invalidateCache();
    const env = {
      APP_ACCESS_KEY: "sketch-test-app-key",
      SESSION_SIGNING_SECRET: "sketch-test-secret"
    };

    const res = await workerApp.fetch(
      new Request("https://iq.gowaterpolo.com/api/coach/sketch-to-play", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-GWP-App-Key": "sketch-test-app-key"
        },
        body: JSON.stringify({
          title: "Worker Blank Sketch",
          formation: "6-on-5 (4-2)",
          blankCanvas: true,
          strokes: [
            {
              seq: 1,
              color: "#38D6F5",
              shapeHint: "circle-o",
              startedAtMs: 0,
              endedAtMs: 300,
              points: makeCirclePoints(15, 20)
            },
            {
              seq: 2,
              color: "#38D6F5",
              shapeHint: "circle-o",
              startedAtMs: 450,
              endedAtMs: 750,
              points: makeCirclePoints(85, 20)
            },
            {
              seq: 3,
              color: "#EF4444",
              shapeHint: "x-mark",
              startedAtMs: 900,
              endedAtMs: 1100,
              points: [
                { x: 18, y: 18 },
                { x: 22, y: 22 }
              ]
            },
            {
              seq: 4,
              color: "#FACC15",
              shapeHint: "ball",
              startedAtMs: 1200,
              endedAtMs: 1240,
              points: [{ x: 15, y: 20 }]
            },
            {
              seq: 5,
              color: "#38D6F5",
              shapeHint: "curved-motion",
              startedAtMs: 2200,
              endedAtMs: 2600,
              pauseBeforeMs: 960,
              points: [
                { x: 85, y: 20 },
                { x: 78, y: 12 },
                { x: 68, y: 14 }
              ]
            },
            {
              seq: 6,
              color: "#FACC15",
              shapeHint: "line-motion",
              startedAtMs: 3500,
              endedAtMs: 3800,
              pauseBeforeMs: 900,
              points: [
                { x: 15, y: 20 },
                { x: 68, y: 14 }
              ]
            }
          ]
        })
      }),
      env
    );

    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.aiMode, "stroke-geometry");
    assert.equal(data.offense.length, 2);
    assert.deepEqual(
      data.offense.map(p => p.id),
      ["O1", "O5"]
    );
    assert.deepEqual(
      data.defense.map(p => p.id),
      ["X1"]
    );
    assert.equal(data.initialBallHolder, "O1");
    assert.equal(data.actions.length, 2);
    assert.equal(data.actions[0].beat, 1);
    assert.equal(data.actions[0].actorId, "O5");
    assert.equal(data.actions[0].points.length, 3);
    assert.equal(data.actions[1].beat, 2);
    assert.equal(data.actions[1].kind, "pass");
    assert.equal(data.actions[1].actorId, "O1");
    assert.equal(data.actions[1].toId, "O5");
  });
});
