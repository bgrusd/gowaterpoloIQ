import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  AGE_GROUPS,
  DIVISIONS,
  buildTacticalFormatPromptBlock,
  defaultPlayersPerSideForAgeGroup,
  normalizeAgeGroup,
  normalizeDivision,
  normalizePlayersPerSide,
  parseLegacyTeamMetadata
} from "../utils/waterPoloFormat.js";
import {
  invalidateCache,
  loadUserProfile,
  sanitizePlaybookCollection,
  saveUserProfile
} from "../services/workerDataService.js";
import { createKvHelpers } from "../services/workerDataService.js";
import { INITIAL_PLAYBOOK_PLAYS } from "../playbooks/teamPlaybookData.js";
import {
  applyAutoDefensiveAndGoalieShift,
  buildWhiteboardPlayFromText,
  convertSketchImageToPlay,
  deepAnalyzePlayClip,
  detectFramePlayersAndCourt,
  explainPlayWithGemini,
  extractTacticalGameTimeline,
  reviewWhiteboardPlayWithGemini,
  sliceCoachPlayToDrillsWithGemini,
  spotlightCapInPlayWithGemini
} from "../services/geminiVideoService.js";
import workerApp from "../../worker/index.js";

function createMockKv(seed = {}) {
  const backing = new Map();
  for (const [k, v] of Object.entries(seed)) {
    backing.set(k, typeof v === "string" ? v : JSON.stringify(v));
  }
  return {
    backing,
    appStore: {
      async get(key, type) {
        const val = backing.get(key);
        if (val === undefined) return null;
        return type === "json" ? JSON.parse(val) : val;
      },
      async put(key, val) {
        backing.set(key, typeof val === "string" ? val : JSON.stringify(val));
      },
      async delete(key) {
        backing.delete(key);
      }
    }
  };
}

async function signBearerToken({ email, uid, role = "player", secret }) {
  const payload = { email, uid, role, exp: Date.now() + 3600_000 };
  const payloadB64 = Buffer.from(JSON.stringify(payload), "utf8")
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sigBuf = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(payloadB64));
  const sigB64 = Buffer.from(new Uint8Array(sigBuf))
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
  return `${payloadB64}.${sigB64}`;
}

test("waterPoloFormat helpers normalize divisions, age groups, playersPerSide, and build prompt blocks", () => {
  assert.deepEqual(DIVISIONS, ["Girls", "Boys", "Women", "Men", "Co-Ed"]);
  assert.ok(AGE_GROUPS.includes("10U") && AGE_GROUPS.includes("12U"));

  assert.equal(defaultPlayersPerSideForAgeGroup("10U"), 5);
  assert.equal(defaultPlayersPerSideForAgeGroup("under-10"), 5);
  assert.equal(defaultPlayersPerSideForAgeGroup("12U"), 6);
  assert.equal(defaultPlayersPerSideForAgeGroup("under 12"), 6);
  assert.equal(defaultPlayersPerSideForAgeGroup("14U"), 7);
  assert.equal(defaultPlayersPerSideForAgeGroup("Varsity"), 7);
  assert.equal(defaultPlayersPerSideForAgeGroup(""), 7);

  assert.equal(normalizeDivision("girl"), "Girls");
  assert.equal(normalizeDivision("BOYS"), "Boys");
  assert.equal(normalizeDivision("female"), "Women");
  assert.equal(normalizeDivision("male"), "Men");
  assert.equal(normalizeDivision("coed"), "Co-Ed");
  assert.equal(normalizeDivision("unknown"), "");

  assert.equal(normalizeAgeGroup("10u"), "10U");
  assert.equal(normalizeAgeGroup("12u"), "12U");
  assert.equal(normalizeAgeGroup("varsity"), "Varsity");

  assert.equal(normalizePlayersPerSide(5, "14U"), 5);
  assert.equal(normalizePlayersPerSide(6, "10U"), 6);
  assert.equal(normalizePlayersPerSide(99, "10U"), 5);
  assert.equal(normalizePlayersPerSide(undefined, "12U"), 6);

  assert.deepEqual(parseLegacyTeamMetadata({ level: "12U Girls", gender: "" }), {
    ageGroup: "12U",
    division: "Girls",
    playersPerSide: 6
  });

  const block10u = buildTacticalFormatPromptBlock({ ageGroup: "10U", division: "Girls", playersPerSide: 5 });
  assert.match(block10u, /10U Girls/);
  assert.match(block10u, /4 Field Players \+ GK/);
  assert.match(block10u, /O1\.\.O4/);
  assert.match(block10u, /NEVER invent or reference O5, O6, X5, or X6/);

  const block12u = buildTacticalFormatPromptBlock({ ageGroup: "12U", division: "Boys", playersPerSide: 6 });
  assert.match(block12u, /12U Boys/);
  assert.match(block12u, /5 Field Players \+ GK/);
  assert.match(block12u, /O1\.\.O5/);
  assert.match(block12u, /NEVER invent or reference O6 or X6/);

  const block14u = buildTacticalFormatPromptBlock({ ageGroup: "14U", division: "Co-Ed", playersPerSide: 7 });
  assert.match(block14u, /14U Co-Ed/);
  assert.match(block14u, /Standard 7v7: 6 Field Players \+ GK/);

  assert.equal(buildTacticalFormatPromptBlock({}), "");
});

test("POST/PATCH /api/coach/teams, PATCH /api/profile, POST /api/playbook, and sanitizePlaybookCollection persist division, ageGroup, and playersPerSide", async () => {
  const secret = "youth-divisions-test-secret";
  const { appStore } = createMockKv({
    teams: [],
    playbookCustomPlays: [],
    "user:uid-coach-youth": { uid: "uid-coach-youth", name: "Coach Dana", role: "coach", email: "dana@club.org" },
    "user:uid-athlete-youth": { uid: "uid-athlete-youth", name: "Sam Lee", role: "player", email: "sam@club.org" }
  });
  const env = {
    APP_ACCESS_KEY: secret,
    SESSION_SIGNING_SECRET: secret,
    APP_STORE: appStore
  };
  invalidateCache();

  const coachToken = await signBearerToken({ email: "dana@club.org", uid: "uid-coach-youth", role: "coach", secret });
  const athleteToken = await signBearerToken({ email: "sam@club.org", uid: "uid-athlete-youth", role: "player", secret });
  const coachHeaders = { "Content-Type": "application/json", Authorization: `Bearer ${coachToken}` };
  const athleteHeaders = { "Content-Type": "application/json", Authorization: `Bearer ${athleteToken}` };

  // 1) POST /api/coach/teams with 10U Girls
  const createTeamRes = await workerApp.fetch(
    new Request("https://iq.gowaterpolo.com/api/coach/teams", {
      method: "POST",
      headers: coachHeaders,
      body: JSON.stringify({
        name: "Wave 10U",
        club: "Wave Aquatics",
        ageGroup: "10u",
        division: "girl",
        level: "Gold"
      })
    }),
    env
  );
  assert.equal(createTeamRes.status, 201);
  const createdJson = await createTeamRes.json();
  assert.equal(createdJson.team.ageGroup, "10U");
  assert.equal(createdJson.team.division, "Girls");
  assert.equal(createdJson.team.level, "Gold");
  assert.equal(createdJson.team.playersPerSide, 5);

  // 2) PATCH /api/coach/teams/:teamId updates to 12U Boys & 6 playersPerSide
  const patchTeamRes = await workerApp.fetch(
    new Request(`https://iq.gowaterpolo.com/api/coach/teams/${createdJson.team.id}`, {
      method: "PATCH",
      headers: coachHeaders,
      body: JSON.stringify({
        name: "Wave 12U",
        ageGroup: "12u",
        division: "boy",
        level: "Platinum",
        playersPerSide: 6
      })
    }),
    env
  );
  assert.equal(patchTeamRes.status, 200);
  const patchedJson = await patchTeamRes.json();
  assert.equal(patchedJson.team.name, "Wave 12U");
  assert.equal(patchedJson.team.ageGroup, "12U");
  assert.equal(patchedJson.team.division, "Boys");
  assert.equal(patchedJson.team.level, "Platinum");
  assert.equal(patchedJson.team.playersPerSide, 6);

  // 3) PATCH /api/profile persists division & ageGroup and reloads cleanly
  const patchProfileRes = await workerApp.fetch(
    new Request("https://iq.gowaterpolo.com/api/profile", {
      method: "PATCH",
      headers: athleteHeaders,
      body: JSON.stringify({
        ageGroup: "10u",
        division: "female"
      })
    }),
    env
  );
  assert.equal(patchProfileRes.status, 200);
  const profileJson = await patchProfileRes.json();
  assert.equal(profileJson.profile.ageGroup, "10U");
  assert.equal(profileJson.profile.division, "Women");

  invalidateCache();
  const kv = createKvHelpers(new Map());
  const reloadedProfile = await loadUserProfile(env, { projectId: "" }, kv, { uid: "uid-athlete-youth", email: "sam@club.org" }, () => ({}));
  assert.equal(reloadedProfile.ageGroup, "10U");
  assert.equal(reloadedProfile.division, "Women");

  // Direct saveUserProfile check with Firestore mergeFields
  const firestoreDocs = new Map();
  const patchMasks = [];
  const origFetch = globalThis.fetch;
  globalThis.fetch = async (url, init = {}) => {
    const u = String(url);
    const idx = u.indexOf("/documents/");
    if (idx >= 0) {
      const [rawPath, rawQuery = ""] = u.slice(idx + "/documents/".length).split("?");
      const docPath = decodeURIComponent(rawPath);
      const method = String(init.method || "GET").toUpperCase();
      if (method === "GET") {
        const doc = firestoreDocs.get(docPath);
        if (!doc) return new Response("Not Found", { status: 404 });
        return new Response(JSON.stringify(doc), { status: 200 });
      }
      if (method === "PATCH") {
        const params = new URLSearchParams(rawQuery);
        patchMasks.push({ docPath, mask: params.getAll("updateMask.fieldPaths") });
        const body = JSON.parse(init.body || "{}");
        firestoreDocs.set(docPath, { name: docPath, fields: body.fields || {} });
        return new Response(JSON.stringify({ name: docPath, fields: body.fields || {} }), { status: 200 });
      }
    }
    return origFetch(url, init);
  };
  try {
    await saveUserProfile(
      env,
      { projectId: "test-proj", apiKey: "test-key" },
      kv,
      { uid: "uid-athlete-youth", email: "sam@club.org" },
      { ageGroup: "12u", division: "coed" },
      () => [],
      () => ({})
    );
    const userMask = patchMasks.find((m) => m.docPath === "users/uid-athlete-youth");
    assert.ok(userMask?.mask.includes("division"));
    assert.ok(userMask?.mask.includes("ageGroup"));
  } finally {
    globalThis.fetch = origFetch;
  }

  // 4) POST /api/playbook preserves optional ageGroup & explicit playersPerSide
  const customPlayRes = await workerApp.fetch(
    new Request("https://iq.gowaterpolo.com/api/playbook", {
      method: "POST",
      headers: coachHeaders,
      body: JSON.stringify({
        teamId: createdJson.team.id,
        teamCallName: "Mini Drive",
        traditionalName: "10U Box Cut",
        category: "10U 4-on-4",
        ageGroup: "10u",
        playersPerSide: 5
      })
    }),
    env
  );
  assert.equal(customPlayRes.status, 201);
  const customPlayJson = await customPlayRes.json();
  assert.equal(customPlayJson.play.ageGroup, "10U");
  assert.equal(customPlayJson.play.playersPerSide, 5);

  const invalidPpsPlayRes = await workerApp.fetch(
    new Request("https://iq.gowaterpolo.com/api/playbook", {
      method: "POST",
      headers: coachHeaders,
      body: JSON.stringify({
        teamId: createdJson.team.id,
        teamCallName: "Standard",
        traditionalName: "Standard Play",
        playersPerSide: 99
      })
    }),
    env
  );
  assert.equal(invalidPpsPlayRes.status, 201);
  const invalidPpsJson = await invalidPpsPlayRes.json();
  assert.equal(invalidPpsJson.play.playersPerSide, undefined);

  // 5) sanitizePlaybookCollection preserves optional division & explicit playersPerSide
  const col = sanitizePlaybookCollection(
    { name: "10U Girls Core", ageGroup: "10U", division: "girl", playersPerSide: 5 },
    { uid: "uid-coach-youth", email: "dana@club.org" },
    { name: "Coach Dana" }
  );
  assert.equal(col.division, "Girls");
  assert.equal(col.playersPerSide, 5);

  const colInvalid = sanitizePlaybookCollection(
    { name: "Open", division: "bad", playersPerSide: 8 },
    { uid: "uid-coach-youth", email: "dana@club.org" },
    { name: "Coach Dana" }
  );
  assert.equal("division" in colInvalid, false);
  assert.equal("playersPerSide" in colInvalid, false);
});

test("All 6 built-in 10U & 12U youth plays have exact player counts and non-empty neural audio MP3s + manifest entries", () => {
  const expected = [
    { id: "pb-10u-4v4-box-drive", ageGroup: "10U", playersPerSide: 5, off: 4, def: 4, side: "offense" },
    { id: "pb-10u-4v3-manup", ageGroup: "10U", playersPerSide: 5, off: 4, def: 3, side: "offense" },
    { id: "pb-10u-3v4-def", ageGroup: "10U", playersPerSide: 5, off: 4, def: 3, side: "defense" },
    { id: "pb-12u-5v5-umbrella", ageGroup: "12U", playersPerSide: 6, off: 5, def: 5, side: "offense" },
    { id: "pb-12u-5v4-manup", ageGroup: "12U", playersPerSide: 6, off: 5, def: 4, side: "offense" },
    { id: "pb-12u-4v5-def", ageGroup: "12U", playersPerSide: 6, off: 5, def: 4, side: "defense" }
  ];

  const manifestPath = "/Users/brandongrusd/gowaterpoloiq-app/src/data/playbookVoiceManifest.ts";
  const manifestText = fs.existsSync(manifestPath) ? fs.readFileSync(manifestPath, "utf8") : "";

  for (const spec of expected) {
    const play = INITIAL_PLAYBOOK_PLAYS.find((p) => p.id === spec.id);
    assert.ok(play, `Missing built-in youth play: ${spec.id}`);
    assert.equal(play.ageGroup, spec.ageGroup);
    assert.equal(play.playersPerSide, spec.playersPerSide);
    assert.equal(play.side, spec.side);
    assert.equal(play.isStandard, true);
    assert.ok(Array.isArray(play.steps) && play.steps.length === 3, `${spec.id} should have 3 steps`);

    for (const [idx, step] of play.steps.entries()) {
      assert.equal(step.offense.length, spec.off, `${spec.id} step ${idx + 1} offense count`);
      assert.equal(step.defense.length, spec.def, `${spec.id} step ${idx + 1} defense count`);
      assert.ok(step.gk && Number.isFinite(step.gk.x) && Number.isFinite(step.gk.y), `${spec.id} step ${idx + 1} gk`);
    }

    assert.ok(play.positionBreakdown?.offense?.length >= spec.off);
    assert.ok(play.positionBreakdown?.defense?.length >= spec.def);

    const mp3Path = path.resolve(`/Users/brandongrusd/gowaterpoloIQ/public/audio/playbook/${spec.id}.mp3`);
    assert.ok(fs.existsSync(mp3Path), `Missing MP3 file: ${mp3Path}`);
    const stats = fs.statSync(mp3Path);
    assert.ok(stats.size > 1024, `MP3 file too small (${stats.size} bytes): ${mp3Path}`);

    if (manifestText) {
      assert.ok(manifestText.includes(`"${spec.id}"`), `Manifest missing ${spec.id}`);
    }
  }
});

test("Context-aware Gemini AI prompts & worker routes thread tacticalContext and enforce small-sided cap constraints", async () => {
  const capturedPrompts = [];
  const origFetch = globalThis.fetch;

  globalThis.fetch = async (url, init = {}) => {
    const u = String(url);
    if (u.includes("generativelanguage.googleapis.com") || u.includes("aiplatform.googleapis.com")) {
      const body = JSON.parse(init.body || "{}");
      const parts = body?.contents?.[0]?.parts || [];
      const textPart = parts.map((p) => p.text || "").join("\n");
      capturedPrompts.push(textPart);

      // Return an intentionally oversized 6v6 payload for text-to-play / frame detection to verify capping!
      if (textPart.includes("converting a coach's spoken or typed play description")) {
        return new Response(
          JSON.stringify({
            candidates: [
              {
                content: {
                  parts: [
                    {
                      text: JSON.stringify({
                        title: "10U Box Cut",
                        side: "offense",
                        category: "half-court",
                        formation: "4-2",
                        shotClock: 18,
                        initialBallHolder: "O1",
                        offense: [
                          { id: "O1", num: "1", x: 18, y: 18 },
                          { id: "O2", num: "2", x: 35, y: 34 },
                          { id: "O3", num: "3", x: 65, y: 34 },
                          { id: "O4", num: "4", x: 82, y: 18 },
                          { id: "O5", num: "5", x: 50, y: 17 },
                          { id: "O6", num: "6", x: 50, y: 45 }
                        ],
                        defense: [
                          { id: "X1", num: "X1", x: 22, y: 20 },
                          { id: "X2", num: "X2", x: 36, y: 30 },
                          { id: "X3", num: "X3", x: 64, y: 30 },
                          { id: "X4", num: "X4", x: 78, y: 20 },
                          { id: "X5", num: "X5", x: 50, y: 14 },
                          { id: "X6", num: "X6", x: 50, y: 40 }
                        ],
                        actions: [
                          { beat: 1, kind: "pass", actorId: "O1", toId: "O4", passType: "dry" },
                          { beat: 2, kind: "pass", actorId: "O5", toId: "O6", passType: "dry" }
                        ],
                        coachingNote: "Keep wide spacing."
                      })
                    }
                  ]
                }
              }
            ]
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }

      if (textPart.includes("locate EVERY visible water polo player")) {
        return new Response(
          JSON.stringify({
            candidates: [
              {
                content: {
                  parts: [
                    {
                      text: JSON.stringify({
                        attackDirection: "left-cage",
                        courtCorners: {
                          goalSideLeft: { u: 0.05, v: 0.70 },
                          goalSideRight: { u: 0.45, v: 0.22 },
                          sixLeft: { u: 0.68, v: 0.82 },
                          sixRight: { u: 0.86, v: 0.30 }
                        },
                        detections: [
                          { id: "O1", team: "offense", box_2d: [200, 200, 240, 240], confidence: 0.9 },
                          { id: "O2", team: "offense", box_2d: [300, 300, 340, 340], confidence: 0.9 },
                          { id: "O3", team: "offense", box_2d: [400, 400, 440, 440], confidence: 0.9 },
                          { id: "O4", team: "offense", box_2d: [500, 500, 540, 540], confidence: 0.9 },
                          { id: "O5", team: "offense", box_2d: [600, 600, 640, 640], confidence: 0.9 },
                          { id: "O6", team: "offense", box_2d: [700, 700, 740, 740], confidence: 0.9 },
                          { id: "X1", team: "defense", box_2d: [210, 210, 250, 250], confidence: 0.9 },
                          { id: "X2", team: "defense", box_2d: [310, 310, 350, 350], confidence: 0.9 },
                          { id: "X3", team: "defense", box_2d: [410, 410, 450, 450], confidence: 0.9 },
                          { id: "X4", team: "defense", box_2d: [510, 510, 550, 550], confidence: 0.9 },
                          { id: "X5", team: "defense", box_2d: [610, 610, 650, 650], confidence: 0.9 },
                          { id: "GK", team: "gk", box_2d: [150, 150, 190, 190], confidence: 0.95 }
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
      }

      if (textPart.includes("logging ONLY VISUALLY CONFIRMED key plays")) {
        return new Response(
          JSON.stringify({
            candidates: [
              {
                content: {
                  parts: [
                    {
                      text: JSON.stringify({
                        plays: [
                          {
                            playStartRelSec: 10,
                            outcomeRelSec: 22,
                            quarter: "Q1",
                            outcome: "Goal",
                            formation: "Half-Court",
                            defenseScheme: "Half-Court Defense",
                            ballHolder: "O1",
                            callout: "White #1 finishes inside."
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
      }

      return new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      verdict: "Clean spacing",
                      strengths: ["Good movement"],
                      suggestions: ["Keep wide"],
                      issues: [],
                      recommendedPauses: [],
                      overall: "Good 10U concept.",
                      whenToUse: "Early clock.",
                      bestAgainst: "Press.",
                      steps: [{ index: 1, title: "Step 1", text: "Pass across." }],
                      positionBreakdown: { offense: [], defense: [] },
                      capId: "O1",
                      roleTitle: "#1 Wing",
                      summary: "Cut backdoor.",
                      prompt: "Who is open?",
                      whyPrompt: "Why?",
                      whyOptions: ["A", "B", "C", "D"],
                      correctWhyIndex: 0,
                      wrongReasons: {},
                      whyExplanation: "Open lane.",
                      coachingNote: "Heads up.",
                      playStartSec: 10,
                      outcomeSec: 22,
                      verifiedFormation: "Half-Court",
                      verifiedDefenseScheme: "Half-Court Defense",
                      verifiedOutcome: "Goal",
                      description: "Nice finish.",
                      verifiedCallout: "Nice finish.",
                      playSequence: [{ beat: 1, kind: "shot", from: "O1", to: "GOAL" }],
                      keyBeatDetections: []
                    })
                  }
                ]
              }
            }
          ]
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }
    return origFetch(url, init);
  };

  try {
    const ctx10u = { ageGroup: "10U", division: "Girls", playersPerSide: 5 };
    const ctx12u = { ageGroup: "12U", division: "Boys", playersPerSide: 6 };

    // 1. buildWhiteboardPlayFromText caps offense/defense at 4 for 10U and injects 4v4/4v3 numbering
    const built10u = await buildWhiteboardPlayFromText({
      apiKey: "fake-key",
      description: "Box drive",
      formation: "4-on-4",
      tacticalContext: ctx10u
    });
    assert.equal(built10u.offense.length, 4);
    assert.equal(built10u.defense.length, 4);
    const coachActions10u = built10u.actions.filter((a) => !a.autoGenerated);
    assert.equal(coachActions10u.length, 1); // O5 -> O6 action stripped!
    assert.ok(built10u.actions.every((a) => !/^(O5|O6|X5|X6)$/.test(a.actorId) && !/^(O5|O6|X5|X6)$/.test(a.toId || "")));
    assert.match(capturedPrompts[0], /Small-Sided 5v5: 4 Field Players \+ GK/);
    assert.match(capturedPrompts[0], /STANDARD 10U SMALL-SIDED WATER POLO NUMBERING/);
    assert.match(capturedPrompts[0], /AUTOMATIC DEFENSIVE SHIFT & GOALIE TRACKING/);

    // 12U caps at 5
    const built12u = await buildWhiteboardPlayFromText({
      apiKey: "fake-key",
      description: "Junior arc",
      formation: "5-on-5",
      tacticalContext: ctx12u
    });
    assert.equal(built12u.offense.length, 5);
    assert.equal(built12u.defense.length, 5);
    assert.match(capturedPrompts[1], /Small-Sided 6v6: 5 Field Players \+ GK/);
    assert.match(capturedPrompts[1], /STANDARD 12U SMALL-SIDED WATER POLO NUMBERING/);

    // 2. convertSketchImageToPlay deterministic fallback respects 4v3 man-up for 10U
    const sketch10u = await convertSketchImageToPlay({
      apiKey: "",
      formation: "4-on-3 Man-Up",
      tacticalContext: ctx10u,
      strokes: [
        { seq: 1, color: "#FACC15", points: [{ x: 33, y: 36 }, { x: 67, y: 36 }] }
      ]
    });
    assert.equal(sketch10u.offense.length, 4);
    assert.equal(sketch10u.defense.length, 3);

    // 3. review, explain, spotlight, slice, timeline, deepAnalyze, detectFramePlayersAndCourt all inject tacticalBlock
    const samplePlay = {
      title: "Box Drive",
      formation: "4v4",
      offense: built10u.offense,
      defense: built10u.defense,
      actions: built10u.actions
    };
    const countBefore = capturedPrompts.length;
    await reviewWhiteboardPlayWithGemini({ apiKey: "fake-key", play: samplePlay, tacticalContext: ctx10u });
    await explainPlayWithGemini({ apiKey: "fake-key", play: samplePlay, tacticalContext: ctx10u });
    await spotlightCapInPlayWithGemini({ apiKey: "fake-key", play: samplePlay, capId: "O1", tacticalContext: ctx10u });
    await sliceCoachPlayToDrillsWithGemini({ apiKey: "fake-key", play: samplePlay, tacticalContext: ctx10u });
    const fakeVideo = { videoId: "dQw4w9WgXcQ", youtubeUrl: "https://www.youtube.com/watch?v=dQw4w9WgXcQ", title: "10U Match", durationSec: 300 };
    const tl = await extractTacticalGameTimeline(fakeVideo, { apiKey: "fake-key", depth: "quick", tacticalContext: ctx10u });
    assert.ok(tl.keyframes[0].offense.length <= 4);
    await deepAnalyzePlayClip(fakeVideo, { apiKey: "fake-key", tSec: 12, tacticalContext: ctx10u });
    const detected = await detectFramePlayersAndCourt(fakeVideo, { apiKey: "fake-key", timestampSec: 12, tacticalContext: ctx10u });
    const detOff = detected.detections.filter((d) => d.team === "offense");
    const detDef = detected.detections.filter((d) => d.team === "defense");
    assert.equal(detOff.length, 4);
    assert.equal(detDef.length, 4);

    for (let i = countBefore; i < capturedPrompts.length; i++) {
      assert.match(capturedPrompts[i], /SQUAD & WATER POLO FORMAT CONTEXT \(10U Girls/);
    }

    // 4. Worker route auto-derives tacticalContext from film's tagged team when not in body
    const secret = "worker-ctx-secret";
    const { appStore } = createMockKv({
      teams: [
        {
          id: "team-10u-girls",
          name: "Sharks 10U Girls",
          ageGroup: "10U",
          division: "Girls",
          playersPerSide: 5,
          coachUid: "uid-c1",
          memberUids: ["uid-c1"],
          players: []
        }
      ],
      filmCatalog: {
        "dQw4w9WgXcQ": {
          videoId: "dQw4w9WgXcQ",
          youtubeUrl: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
          title: "10U Girls Scrimmage",
          visibility: "team",
          teamId: "team-10u-girls",
          ownerUid: "uid-c1"
        }
      },
      "user:uid-c1": { uid: "uid-c1", name: "Coach", role: "coach", activeTeamId: "team-10u-girls", teamIds: ["team-10u-girls"] }
    });
    invalidateCache();
    const env = {
      APP_ACCESS_KEY: secret,
      SESSION_SIGNING_SECRET: secret,
      GEMINI_API_KEY: "fake-key",
      APP_STORE: appStore
    };
    const token = await signBearerToken({ email: "c1@club.org", uid: "uid-c1", role: "coach", secret });
    const beforeWorkerPromptIdx = capturedPrompts.length;
    const tlRes = await workerApp.fetch(
      new Request("https://iq.gowaterpolo.com/api/ai/film-timeline", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          videoId: "dQw4w9WgXcQ",
          youtubeUrl: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
          depth: "quick",
          forceReanalyze: true,
          autoHd: false
        })
      }),
      env
    );
    assert.equal(tlRes.status, 200);
    assert.ok(capturedPrompts.length > beforeWorkerPromptIdx);
    assert.match(capturedPrompts[beforeWorkerPromptIdx], /10U Girls — Small-Sided 5v5: 4 Field Players \+ GK/);
  } finally {
    globalThis.fetch = origFetch;
  }
});

test("applyAutoDefensiveAndGoalieShift handles 4-2 ball swing, preserves explicit coach defender moves, and respects 10U/12U rosters", () => {
  // Case 1: 4-2 O1 -> O4 -> O5 -> O6 ball swing with NO defensive moves
  const off42 = [
    { id: "O1", num: "1", x: 14, y: 15 },
    { id: "O2", num: "2", x: 38, y: 15 },
    { id: "O3", num: "3", x: 62, y: 15 },
    { id: "O4", num: "4", x: 33, y: 36 },
    { id: "O5", num: "5", x: 66, y: 36 },
    { id: "O6", num: "6", x: 86, y: 15 }
  ];
  const def42 = [
    { id: "X1", num: "X1", x: 22, y: 18 },
    { id: "X2", num: "X2", x: 39, y: 30 },
    { id: "X3", num: "X3", x: 63, y: 28 },
    { id: "X4", num: "X4", x: 80, y: 17 },
    { id: "X5", num: "X5", x: 49, y: 16 }
  ];
  const swingActions = [
    { id: "p1", beat: 1, kind: "pass", actorId: "O1", toId: "O4", passType: "dry", points: [{ x: 14, y: 15 }, { x: 33, y: 36 }] },
    { id: "p2", beat: 2, kind: "pass", actorId: "O4", toId: "O5", passType: "dry", points: [{ x: 33, y: 36 }, { x: 66, y: 36 }] },
    { id: "p3", beat: 3, kind: "pass", actorId: "O5", toId: "O6", passType: "dry", points: [{ x: 66, y: 36 }, { x: 86, y: 15 }] }
  ];

  const case1 = applyAutoDefensiveAndGoalieShift({
    offense: off42,
    defense: def42,
    actions: swingActions,
    initialBallHolder: "O1",
    formation: "4-2"
  });

  // Sorted by beat and original actions come first within each beat
  for (let i = 1; i < case1.length; i++) {
    assert.ok(case1[i].beat >= case1[i - 1].beat);
  }
  const gkMoves1 = case1.filter((a) => a.actorId === "GK");
  assert.equal(gkMoves1.length, 3, "GK should track across all 3 pass beats");
  for (const gm of gkMoves1) {
    assert.equal(gm.kind, "move");
    assert.equal(gm.autoGenerated, true);
    const end = gm.points[gm.points.length - 1];
    assert.ok(end.x >= 42.5 && end.x <= 57.5, `GK x=${end.x} within goal mouth`);
    assert.ok(end.y >= 8.5 && end.y <= 9.6, `GK y=${end.y} within goal mouth`);
  }
  assert.ok(gkMoves1[0].points[1].x < 50, "Beat 1 ball left-of-center -> GK tracks left");
  assert.ok(gkMoves1[1].points[1].x > 50, "Beat 2 ball right-of-center -> GK tracks right");
  assert.ok(gkMoves1[2].points[1].x > gkMoves1[1].points[1].x, "Beat 3 wing swing -> GK tracks further right");

  const x5Moves1 = case1.filter((a) => a.actorId === "X5");
  assert.ok(x5Moves1.length >= 2, "Bottom center post defender X5 shifts across beats");
  assert.ok(x5Moves1.every((m) => m.autoGenerated === true && m.kind === "move"));
  const x5Last = x5Moves1[x5Moves1.length - 1].points[1];
  assert.ok(x5Last.x > 52, `X5 should slide toward strong-side right post (got x=${x5Last.x})`);

  // Case 2: Explicit coach move for X5 on Beat 2 -> preserved verbatim, ZERO duplicate X5 moves added on Beat 2
  const explicitX5Beat2 = {
    id: "coach-x5-b2",
    beat: 2,
    kind: "move",
    actorId: "X5",
    toId: null,
    passType: null,
    points: [{ x: 46, y: 17 }, { x: 59, y: 15 }]
  };
  const case2 = applyAutoDefensiveAndGoalieShift({
    offense: off42,
    defense: def42,
    actions: [...swingActions, explicitX5Beat2],
    initialBallHolder: "O1",
    formation: "4-2"
  });

  const beat2X5 = case2.filter((a) => a.beat === 2 && a.actorId === "X5");
  assert.equal(beat2X5.length, 1, "Zero duplicate X5 moves on Beat 2");
  assert.equal(beat2X5[0].id, "coach-x5-b2");
  assert.equal(beat2X5[0].autoGenerated, undefined);
  assert.deepEqual(beat2X5[0].points, [{ x: 46, y: 17 }, { x: 59, y: 15 }]);
  assert.ok(case2.some((a) => a.beat === 2 && a.actorId === "GK" && a.autoGenerated === true));

  // Case 3: Youth 10U 4v3 and 12U 5v4 plays -> only touch existing defenders + GK, zero hallucinated caps
  const off10u = [
    { id: "O1", num: "1", x: 32, y: 16 },
    { id: "O2", num: "2", x: 68, y: 16 },
    { id: "O3", num: "3", x: 32, y: 36 },
    { id: "O4", num: "4", x: 68, y: 36 }
  ];
  const def10u = [
    { id: "X1", num: "X1", x: 36, y: 27 },
    { id: "X2", num: "X2", x: 64, y: 27 },
    { id: "X3", num: "X3", x: 50, y: 16 }
  ];
  const case10u = applyAutoDefensiveAndGoalieShift({
    offense: off10u,
    defense: def10u,
    actions: [
      { id: "u10-p1", beat: 1, kind: "pass", actorId: "O3", toId: "O4", passType: "dry", points: [{ x: 32, y: 36 }, { x: 68, y: 36 }] }
    ],
    initialBallHolder: "O3",
    formation: "4-on-3"
  });
  const allowed10u = new Set(["O1", "O2", "O3", "O4", "X1", "X2", "X3", "GK"]);
  assert.ok(case10u.every((a) => allowed10u.has(a.actorId)), "10U 4v3 has zero hallucinated caps");
  assert.ok(case10u.some((a) => a.autoGenerated && a.actorId === "GK"));
  assert.ok(case10u.some((a) => a.autoGenerated && /^X[1-3]$/.test(a.actorId)));

  const off12u = [
    { id: "O1", num: "1", x: 16, y: 18 },
    { id: "O2", num: "2", x: 34, y: 34 },
    { id: "O3", num: "3", x: 50, y: 42 },
    { id: "O4", num: "4", x: 66, y: 34 },
    { id: "O5", num: "5", x: 84, y: 18 }
  ];
  const def12u = [
    { id: "X1", num: "X1", x: 35, y: 29 },
    { id: "X2", num: "X2", x: 65, y: 29 },
    { id: "X3", num: "X3", x: 36, y: 17 },
    { id: "X4", num: "X4", x: 64, y: 17 }
  ];
  const case12u = applyAutoDefensiveAndGoalieShift({
    offense: off12u,
    defense: def12u,
    actions: [
      { id: "u12-p1", beat: 1, kind: "pass", actorId: "O1", toId: "O2", passType: "dry", points: [{ x: 16, y: 18 }, { x: 34, y: 34 }] },
      { id: "u12-p2", beat: 2, kind: "pass", actorId: "O2", toId: "O4", passType: "dry", points: [{ x: 34, y: 34 }, { x: 66, y: 34 }] }
    ],
    initialBallHolder: "O1",
    formation: "5-on-4"
  });
  const allowed12u = new Set(["O1", "O2", "O3", "O4", "O5", "X1", "X2", "X3", "X4", "GK"]);
  assert.ok(case12u.every((a) => allowed12u.has(a.actorId)), "12U 5v4 has zero hallucinated caps");
  assert.ok(case12u.some((a) => a.autoGenerated && a.actorId === "GK"));
  assert.ok(case12u.some((a) => a.autoGenerated && /^X[1-4]$/.test(a.actorId)));

  // Even-strength drive: paired defender shadows goal-side (~70% recovery)
  const evenOff = [
    { id: "O1", num: "1", x: 15, y: 21 },
    { id: "O2", num: "2", x: 28, y: 39 },
    { id: "O3", num: "3", x: 50, y: 46 },
    { id: "O4", num: "4", x: 72, y: 39 }
  ];
  const evenDef = [
    { id: "X1", num: "X1", x: 21, y: 22 },
    { id: "X2", num: "X2", x: 32, y: 35 },
    { id: "X3", num: "X3", x: 50, y: 40 },
    { id: "X4", num: "X4", x: 68, y: 35 }
  ];
  const evenRes = applyAutoDefensiveAndGoalieShift({
    offense: evenOff,
    defense: evenDef,
    actions: [
      { id: "ev-d1", beat: 1, kind: "move", actorId: "O2", toId: null, passType: null, points: [{ x: 28, y: 39 }, { x: 40, y: 24 }] }
    ],
    initialBallHolder: "O3",
    formation: "4-on-4"
  });
  const x2Shadow = evenRes.find((a) => a.actorId === "X2" && a.autoGenerated);
  assert.ok(x2Shadow, "Even-strength drive triggers X2 goal-side shadow");
  assert.ok(x2Shadow.points[1].y < 28 && x2Shadow.points[1].y >= 19.5, "X2 recovers ~70% toward goal-side anchor without collapsing 100%");
  assert.ok(x2Shadow.points[1].x > 32 && x2Shadow.points[1].x <= 42, "X2 shifts ~70% toward drive lane");
});
