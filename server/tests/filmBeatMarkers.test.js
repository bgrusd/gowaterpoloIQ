import test from "node:test";
import assert from "node:assert/strict";
import {
  sanitizeBeatMarkers,
  deriveBeatMarkersFromKeyBeats,
  mergeAiUpgradePreservingUserWork,
  mergeRescanTimelinePreservingUserWork
} from "../services/filmLibraryService.js";
import workerApp from "../../worker/index.js";
import { invalidateCache } from "../services/workerDataService.js";

function createTestKv() {
  const backing = new Map();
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

async function signTestToken({ email, uid, role = "coach", secret }) {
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

test("sanitizeBeatMarkers sorts chronologically, clamps negatives, rounds to 1 decimal, sanitizes labels, dedupes, and caps at 24", () => {
  const longLabel = `  <b>Cross-Cage\u0007   Skip   Finish</b> ${"X".repeat(60)}  `;
  const result = sanitizeBeatMarkers([
    { id: "m-late", timestampSec: 18.36, label: "Cross-Cage Finish", source: "coach" },
    { id: "", timestampSec: -3.7, label: "  <script>Setup</script>\n ", source: "unknown" },
    { id: "m-dup-time-label", timestampSec: 0, label: "scriptSetup/script", source: "ai" },
    { id: "m-empty", timestampSec: 5, label: "   <>  ", source: "coach" },
    { id: "m-nan", timestampSec: "not-a-number", label: "Drive", source: "coach" },
    { id: "m-dup-id", timestampSec: 4.24, label: "Lead Pass", source: "ai" },
    { id: "m-dup-id-2", timestampSec: 4.22, label: "lead pass", source: "coach" },
    { id: "m-dup-id", timestampSec: 8.149, label: longLabel, source: "coach" }
  ]);

  // "m-empty" and "m-nan" are skipped; "m-dup-id-2" dedupes on (42, "lead pass")
  assert.equal(result[0].timestampSec, 0);
  assert.equal(result[0].label, "scriptSetup/script");
  assert.equal(result[0].source, "ai");
  assert.ok(result[0].id.length > 0);

  assert.equal(result[1].timestampSec, 4.2);
  assert.equal(result[1].label, "Lead Pass");
  assert.equal(result[1].source, "ai");
  assert.equal(result[1].id, "m-dup-id");

  assert.equal(result[2].timestampSec, 8.1);
  assert.equal(result[2].source, "coach");
  assert.ok(result[2].label.length <= 48);
  assert.ok(!result[2].label.includes("<") && !result[2].label.includes(">"));
  assert.ok(!result[2].label.includes("\u0007"));
  // Colliding id "m-dup-id" gets disambiguated
  assert.notEqual(result[2].id, result[1].id);
  assert.ok(result[2].id.startsWith("m-dup-id-"));

  assert.equal(result[3].timestampSec, 18.4);
  assert.equal(result[3].label, "Cross-Cage Finish");
  assert.equal(result[3].source, "coach");

  // Enforce max 24 items, sorted chronologically
  const thirtyMarkers = Array.from({ length: 30 }, (_, i) => ({
    id: `bulk-${30 - i}`,
    timestampSec: 30 - i + 0.04,
    label: `Beat ${30 - i}`,
    source: i % 2 === 0 ? "coach" : "ai"
  }));
  const capped = sanitizeBeatMarkers(thirtyMarkers);
  assert.equal(capped.length, 24);
  assert.equal(capped[0].timestampSec, 1);
  assert.equal(capped[23].timestampSec, 24);
});

test("deriveBeatMarkersFromKeyBeats converts Pass 2 keyBeatDetections with fallback labels", () => {
  const markers = deriveBeatMarkersFromKeyBeats(
    [
      { timestampSec: 46.8, beatLabel: "Shot / Finish" },
      { timestampSec: 34.14, beatLabel: "" },
      { beatLabel: "Mid-Drive" },
      { timestampSec: 40.2, beatLabel: "Lead Pass" }
    ],
    38
  );

  assert.equal(markers.length, 4);
  assert.deepEqual(
    markers.map((m) => ({ ts: m.timestampSec, label: m.label, source: m.source })),
    [
      { ts: 34.1, label: "Beat 2", source: "ai" },
      { ts: 38, label: "Mid-Drive", source: "ai" },
      { ts: 40.2, label: "Lead Pass", source: "ai" },
      { ts: 46.8, label: "Shot / Finish", source: "ai" }
    ]
  );

  const firstMissingLabel = deriveBeatMarkersFromKeyBeats([{ timestampSec: 12.2 }], 10);
  assert.equal(firstMissingLabel[0].label, "Setup");
  assert.equal(firstMissingLabel[0].source, "ai");
  assert.equal(firstMissingLabel[0].timestampSec, 12.2);
});

test("mergeAiUpgradePreservingUserWork and mergeRescanTimelinePreservingUserWork preserve coach beatMarkers", () => {
  const existingClip = {
    id: "kf-ai-10",
    origin: "ai",
    tSec: 60,
    playStartSec: 60,
    outcomeSec: 76,
    label: "6-on-5 Goal",
    beatMarkers: [
      { id: "coach-1", timestampSec: 61.5, label: "Setup", source: "coach" },
      { id: "coach-2", timestampSec: 68.2, label: "Cross-Cage Finish", source: "coach" }
    ]
  };

  const pass2Upgrade = {
    playStartSec: 60,
    outcomeSec: 76,
    hdVerified: true,
    keyBeatDetections: [
      { timestampSec: 62, beatLabel: "AI Entry" },
      { timestampSec: 70, beatLabel: "AI Shot" }
    ]
  };

  const upgraded = mergeAiUpgradePreservingUserWork(existingClip, pass2Upgrade);
  assert.deepEqual(upgraded.beatMarkers, existingClip.beatMarkers);
  assert.deepEqual(upgraded.keyBeatDetections, pass2Upgrade.keyBeatDetections);

  // Rescan with shifted AI clip still preserves beatMarkers (including explicitly emptied [])
  const emptiedClip = {
    id: "kf-ai-20",
    origin: "ai",
    tSec: 110,
    playStartSec: 110,
    outcomeSec: 126,
    label: "Counter",
    beatMarkers: []
  };
  const rescanned = mergeRescanTimelinePreservingUserWork(
    [existingClip, emptiedClip],
    [
      { playStartSec: 62, outcomeSec: 77, label: "Fresh AI 6v5", keyBeatDetections: [{ timestampSec: 63, beatLabel: "Pass" }] },
      { playStartSec: 111, outcomeSec: 127, label: "Fresh AI Counter" }
    ]
  );
  assert.equal(rescanned.length, 2);
  assert.deepEqual(rescanned[0].beatMarkers, existingClip.beatMarkers);
  assert.deepEqual(rescanned[1].beatMarkers, []);
});

test("POST and PATCH /api/ai/film-play persist beatMarkers without creating empty coach revisions and preserve them across later edits", async () => {
  const { backing, appStore } = createTestKv();
  const env = {
    APP_ACCESS_KEY: "test-access-key",
    SESSION_SIGNING_SECRET: "beat-marker-test-secret",
    APP_STORE: appStore
  };
  invalidateCache();

  const coachToken = await signTestToken({
    email: "coach.beats@club.org",
    uid: "uid-coach-beats",
    role: "coach",
    secret: env.SESSION_SIGNING_SECRET
  });

  const videoId = "yt_beats_test_1";
  backing.set(
    `timeline:${videoId}`,
    JSON.stringify({
      videoId,
      youtubeUrl: `https://www.youtube.com/watch?v=${videoId}`,
      title: "Beat Marker Film",
      keyframes: [
        {
          id: "kf-pass2-1",
          origin: "ai",
          tSec: 20,
          playStartSec: 20,
          endSec: 36,
          outcomeSec: 36,
          outcome: "6-on-5 Goal",
          label: "6-on-5 Goal",
          callout: "Weakside skip finish",
          keyBeatDetections: [
            { timestampSec: 21, beatLabel: "Setup" },
            { timestampSec: 28, beatLabel: "Lead Pass" }
          ],
          tactical2D: { formation: "6v5 4-2", players: [{ id: "O1", x: 20, y: 30 }], actions: [] }
        }
      ]
    })
  );

  // 1. Coach saves ONLY beatMarkers via PATCH -> should NOT create an empty coach revision
  const patchBeatsRes = await workerApp.fetch(
    new Request("https://iq.gowaterpolo.com/api/ai/film-play", {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        "X-GWP-App-Key": "test-access-key",
        Authorization: `Bearer ${coachToken}`
      },
      body: JSON.stringify({
        videoId,
        keyframeIdx: 0,
        id: "kf-pass2-1",
        patch: {
          beatMarkers: [
            { id: "coach-b2", timestampSec: 31.46, label: "  Cross-Cage Finish  ", source: "coach" },
            { id: "ai-b1", timestampSec: 21, label: "Setup", source: "ai" }
          ]
        }
      })
    }),
    env
  );
  assert.equal(patchBeatsRes.status, 200);
  const patchBeatsJson = await patchBeatsRes.json();
  assert.equal(patchBeatsJson.play.revisions, undefined);
  assert.equal(patchBeatsJson.play.beatMarkers.length, 2);
  assert.equal(patchBeatsJson.play.beatMarkers[0].timestampSec, 21);
  assert.equal(patchBeatsJson.play.beatMarkers[1].timestampSec, 31.5);
  assert.equal(patchBeatsJson.play.beatMarkers[1].label, "Cross-Cage Finish");
  assert.equal(patchBeatsJson.play.keyBeatDetections.length, 2);

  // 2. Subsequent unrelated edit to label & tactical2D STILL preserves beatMarkers
  const patchLabelRes = await workerApp.fetch(
    new Request("https://iq.gowaterpolo.com/api/ai/film-play", {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        "X-GWP-App-Key": "test-access-key",
        Authorization: `Bearer ${coachToken}`
      },
      body: JSON.stringify({
        videoId,
        keyframeIdx: 0,
        id: "kf-pass2-1",
        patch: {
          label: "4-2 Quick Skip",
          tactical2D: { formation: "6v5 4-2", players: [{ id: "O1", x: 35, y: 22 }], actions: [] }
        }
      })
    }),
    env
  );
  assert.equal(patchLabelRes.status, 200);
  const patchLabelJson = await patchLabelRes.json();
  assert.equal(patchLabelJson.play.label, "4-2 Quick Skip");
  assert.equal(patchLabelJson.play.revisions.length, 1);
  assert.deepEqual(patchLabelJson.play.beatMarkers, patchBeatsJson.play.beatMarkers);
  assert.equal(patchLabelJson.play.keyBeatDetections.length, 2);

  // 3. POST /api/ai/film-play with beatMarkers sanitizes and persists them
  const postRes = await workerApp.fetch(
    new Request("https://iq.gowaterpolo.com/api/ai/film-play", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-GWP-App-Key": "test-access-key",
        Authorization: `Bearer ${coachToken}`
      },
      body: JSON.stringify({
        videoId,
        tSec: 90,
        endSec: 105,
        outcome: "Counter Goal",
        beatMarkers: [
          { id: "c-2", timestampSec: 99.94, label: "<b>Shot</b>", source: "coach" },
          { id: "c-1", timestampSec: 92.12, label: "Lead Pass", source: "coach" }
        ]
      })
    }),
    env
  );
  assert.equal(postRes.status, 201);
  const postJson = await postRes.json();
  assert.equal(postJson.play.beatMarkers.length, 2);
  assert.equal(postJson.play.beatMarkers[0].timestampSec, 92.1);
  assert.equal(postJson.play.beatMarkers[1].label, "bShot/b");
});
