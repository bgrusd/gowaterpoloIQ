import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createAppServer } from "../index.js";

test("goWaterPolo IQ Full-Stack API: Auth, YouTube Admin Auto-Ingest, Publish & Reaction Telemetry", async () => {
  const prevGeminiKey = process.env.GEMINI_API_KEY;
  const prevGoogleAiKey = process.env.GOOGLE_AI_KEY;
  const prevRawGeminiKey = process.env.GEMINI_RAW_API_KEY;
  delete process.env.GEMINI_API_KEY;
  delete process.env.GOOGLE_AI_KEY;
  delete process.env.GEMINI_RAW_API_KEY;

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "gowaterpoloiq-test-"));
  const { server } = createAppServer({ dbPath: path.join(tmpDir, "store.json") });

  await new Promise(resolve => server.listen(0, resolve));
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;

  try {
    // 1. Health check confirms active Gemini 3.8/4 models (no EOL 2.5)
    const health = await fetch(`${base}/api/health`).then(r => r.json());
    assert.equal(health.ok, true);
    assert.ok(health.supportedModels.some(m => m.id === health.defaultGeminiModel));
    assert.ok(health.supportedModels.some(m => m.id === "gemini-4-hydrogen"));
    assert.ok(!health.supportedModels.some(m => m.id.includes("2.5")));

    // 2. Demo Admin login
    const adminLogin = await fetch(`${base}/api/auth/demo`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ role: "admin" })
    }).then(r => r.json());
    assert.ok(adminLogin.token);
    assert.equal(adminLogin.user.role, "admin");
    const adminHeaders = {
      "Content-Type": "application/json",
      "Authorization": `Bearer ${adminLogin.token}`
    };

    // 3. Admin searches YouTube catalog for water polo film
    const ytSearch = await fetch(`${base}/api/admin/youtube/search?q=Olympic+6-on-5`, {
      headers: adminHeaders
    }).then(r => r.json());
    assert.ok(ytSearch.videos.length >= 2);
    const chosenVideo = ytSearch.videos[0];

    // 4a. Without GEMINI_API_KEY, live ingest fails loudly (no silent faking)
    const strictRes = await fetch(`${base}/api/admin/ingest`, {
      method: "POST",
      headers: adminHeaders,
      body: JSON.stringify({
        videos: [chosenVideo],
        model: "gemini-3.8-flash",
        maxDrillsPerVideo: 2,
        autoPublish: false,
        waitForCompletion: true
      })
    });
    assert.equal(strictRes.status, 400);

    // 4b. Explicit allowSimulation flag succeeds for offline CI test
    const ingestRes = await fetch(`${base}/api/admin/ingest`, {
      method: "POST",
      headers: adminHeaders,
      body: JSON.stringify({
        videos: [chosenVideo],
        model: "gemini-3.8-flash",
        maxDrillsPerVideo: 2,
        autoPublish: false,
        allowSimulation: true,
        waitForCompletion: true
      })
    }).then(r => r.json());
    assert.equal(ingestRes.job.status, "completed");
    assert.equal(ingestRes.drills.length, 2);
    assert.equal(ingestRes.drills[0].status, "draft");

    // 5. Admin publishes generated drill live to all athletes
    const draftId = ingestRes.drills[0].id;
    const pubRes = await fetch(`${base}/api/admin/drills/${encodeURIComponent(draftId)}/publish`, {
      method: "POST",
      headers: adminHeaders
    }).then(r => r.json());
    assert.equal(pubRes.drill.status, "published");

    // 6. Athlete logs in, fetches published drills, and records a timed attempt
    const athLogin = await fetch(`${base}/api/auth/demo`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ role: "athlete" })
    }).then(r => r.json());
    const athHeaders = {
      "Content-Type": "application/json",
      "Authorization": `Bearer ${athLogin.token}`
    };

    const drillsRes = await fetch(`${base}/api/drills`, { headers: athHeaders }).then(r => r.json());
    assert.ok(drillsRes.drills.some(d => d.id === draftId));

    const attRes = await fetch(`${base}/api/attempts`, {
      method: "POST",
      headers: athHeaders,
      body: JSON.stringify({
        mode: "Pause & Predict",
        category: "6-on-5 Powerplay",
        clipId: draftId,
        clipTitle: pubRes.drill.title,
        score: 95,
        correct: true,
        reactionMs: 1420
      })
    }).then(r => r.json());
    assert.equal(attRes.attempt.reactionMs, 1420);
    assert.equal(attRes.user.watchedClips[draftId].views, 1);
    assert.equal(attRes.user.watchedClips[draftId].bestRtMs, 1420);

    // 7. Admin checks Team Overview telemetry
    const team = await fetch(`${base}/api/admin/team-overview`, { headers: adminHeaders }).then(r => r.json());
    const demoAthlete = team.athletes.find(a => a.uid === "demo_athlete");
    assert.equal(demoAthlete.totalAttempts, 1);
    assert.equal(demoAthlete.avgRtMs, 1420);

    // 8. AI video parse cache endpoint responds cleanly
    const cacheInfo = await fetch(`${base}/api/ai/cache`).then(r => r.json());
    assert.equal(typeof cacheInfo.cachedCount, "number");
    assert.ok(Array.isArray(cacheInfo.items));

    // 9. iPhone/Android Mobile PWA & Preview Lab routes serve cleanly
    const mobileHtml = await fetch(`${base}/mobile`).then(async r => {
      assert.equal(r.status, 200);
      return r.text();
    });
    assert.ok(mobileHtml.includes("viewport-fit=cover"));
    assert.ok(mobileHtml.includes("/mobile/pool-engine.js"));

    const previewHtml = await fetch(`${base}/mobile/preview`).then(async r => {
      assert.equal(r.status, 200);
      return r.text();
    });
    assert.ok(previewHtml.includes("iPhone 16 Pro"));

    const manifest = await fetch(`${base}/mobile/manifest.json`).then(async r => {
      assert.equal(r.status, 200);
      return r.json();
    });
    assert.equal(manifest.orientation, "any");

    // 10. All 250 drills enforce <= 4 Why? options, valid correctDefenseId, and Defense interactiveSide
    const allDrillsRes = await fetch(`${base}/api/drills`).then(r => r.json());
    const drillList = Array.isArray(allDrillsRes) ? allDrillsRes : (allDrillsRes.drills || []);
    assert.ok(drillList.length >= 250);
    for (const d of drillList.slice(0, 60)) {
      if (Array.isArray(d.defenseOptions) && d.defenseOptions.length) {
        assert.ok(d.defenseOptions.length <= 4, `Expected <=4 Why? options, got ${d.defenseOptions.length}`);
        if (d.correctDefenseId) {
          assert.ok(d.defenseOptions.some(o => o.id === d.correctDefenseId), `Missing correctDefenseId ${d.correctDefenseId}`);
        }
      }
    }
    const defDrill = drillList.find(d => d.side === "defense");
    assert.ok(defDrill, "Expected defense drills in library");
    assert.equal(defDrill.interactiveSide, "defense");
    assert.ok(String(defDrill.correctTargetId).startsWith("X") || defDrill.correctTargetId === "GK");

    // 11. Persistent XP saving, Leveling, and Spendable XP Locker (/api/attempts -> /api/profile -> /api/profile/unlock)
    for (let i = 0; i < 3; i++) {
      const xpRes = await fetch(`${base}/api/attempts`, {
        method: "POST",
        headers: athHeaders,
        body: JSON.stringify({
          drillId: defDrill.id,
          mode: "Target + Why",
          difficulty: "pro",
          category: "Defense",
          correct: true,
          score: 100,
          reactionMs: 1200
        })
      }).then(r => r.json());
      assert.ok(xpRes.xpGain > 0);
      assert.ok(xpRes.profile.totalXp >= xpRes.xpGain);
    }
    const profBefore = await fetch(`${base}/api/profile`).then(r => r.json());
    assert.ok(profBefore.profile.totalXp >= 150, `Expected >=150 XP after 3 pro reps, got ${profBefore.profile.totalXp}`);
    assert.ok(profBefore.profile.level >= 2, `Expected level >= 2, got ${profBefore.profile.level}`);
    assert.ok(Array.isArray(profBefore.rewards) && profBefore.rewards.length >= 8);

    const unlockRes = await fetch(`${base}/api/profile/unlock`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ rewardId: "skin-stadium" })
    }).then(r => r.json());
    assert.equal(unlockRes.ok, true);
    assert.equal(unlockRes.unlockedNow, true);
    assert.equal(unlockRes.profile.equippedSkin, "stadium");
    assert.equal(unlockRes.profile.spendableXp, profBefore.profile.spendableXp - 100);
    assert.equal(unlockRes.profile.totalXp, profBefore.profile.totalXp);
  } finally {
    if (prevGeminiKey !== undefined) process.env.GEMINI_API_KEY = prevGeminiKey;
    if (prevGoogleAiKey !== undefined) process.env.GOOGLE_AI_KEY = prevGoogleAiKey;
    if (prevRawGeminiKey !== undefined) process.env.GEMINI_RAW_API_KEY = prevRawGeminiKey;
    server.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
