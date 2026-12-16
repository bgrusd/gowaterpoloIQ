import test from "node:test";
import assert from "node:assert/strict";
import {
  capDrillWhyOptions,
  generate250TacticalDrills
} from "../playbooks/tacticalLibrary250.js";
import {
  capDrillWhyOptions as dbCapDrillWhyOptions,
  hydrateDrillWith2D
} from "../db.js";
import {
  LEVEL_TIERS,
  buildFbCfg,
  computeLevelProgress,
  createKvHelpers,
  invalidateCache,
  loadUserProfile,
  recordUserAttempt,
  resetUserProgress
} from "../services/workerDataService.js";
import workerApp from "../../worker/index.js";

test("generate250TacticalDrills produces >= 250 drills with <= 4 options, difficulty tags, valid defense targets, and 6 trap families", () => {
  const drills = generate250TacticalDrills();
  assert.ok(drills.length >= 250, `Expected >= 250 drills, got ${drills.length}`);

  const validDiffs = new Set(["varsity", "all-american", "olympic"]);
  const seenDiffs = new Set();
  const trapCounts = new Map();
  const trapKeys = [
    "off-trap-bait-wing",
    "off-2m-offside-trap",
    "off-handedness-split",
    "off-shotclock-crunch-block",
    "off-crash-decoy-drive",
    "off-6on5-high-low-seam"
  ];
  for (const k of trapKeys) trapCounts.set(k, 0);

  for (const d of drills) {
    assert.ok(validDiffs.has(d.difficulty), `Drill ${d.id} missing valid difficulty: ${d.difficulty}`);
    seenDiffs.add(d.difficulty);

    assert.ok(Array.isArray(d.defenseOptions), `Drill ${d.id} missing defenseOptions`);
    assert.ok(
      d.defenseOptions.length >= 2 && d.defenseOptions.length <= 4,
      `Drill ${d.id} has ${d.defenseOptions.length} defenseOptions (expected 2..4)`
    );
    assert.ok(
      d.defenseOptions.some(o => o.id === d.correctDefenseId),
      `Drill ${d.id} correctDefenseId "${d.correctDefenseId}" missing from defenseOptions`
    );

    if (Array.isArray(d.whyOptions)) {
      assert.ok(d.whyOptions.length <= 4, `Drill ${d.id} whyOptions > 4`);
    }

    if (d.side === "defense") {
      assert.match(
        d.correctTargetId,
        /^(X[1-6]|GK)$/,
        `Defense drill ${d.id} has invalid correctTargetId: ${d.correctTargetId}`
      );
      assert.ok(
        d.targetOptions.some(t => t.id === d.correctTargetId),
        `Defense drill ${d.id} missing correctTargetId in targetOptions`
      );
    }

    if (trapCounts.has(d.familyKey)) {
      trapCounts.set(d.familyKey, trapCounts.get(d.familyKey) + 1);
      if (d.familyKey === "off-2m-offside-trap") {
        assert.equal(d.difficulty, "olympic");
        const offsideCap = d.buildup.offenseFreeze.find(p => p.id === "O6");
        assert.ok(offsideCap && offsideCap.y < 14, `Expected offside O6 y < 14, got ${offsideCap?.y}`);
      }
      if (d.familyKey === "off-shotclock-crunch-block") {
        assert.equal(d.difficulty, "olympic");
        assert.equal(d.shotClockFreeze, 4);
        assert.equal(d.correctTargetId, "O3");
      }
    }
  }

  assert.equal(seenDiffs.size, 3, "Expected all three difficulties (varsity, all-american, olympic)");
  let totalTrapDrills = 0;
  for (const k of trapKeys) {
    const count = trapCounts.get(k);
    assert.equal(count, 10, `Expected 10 variants for ${k}, got ${count}`);
    totalTrapDrills += count;
  }
  assert.equal(totalTrapDrills, 60);
});

test("capDrillWhyOptions caps 6-option whyOptions, defenseOptions, and steps while preserving correct answers", () => {
  assert.equal(capDrillWhyOptions, dbCapDrillWhyOptions);

  const rawDrill = {
    id: "custom-6-opt",
    side: "offense",
    whyOptions: ["Opt 0", "Opt 1", "Opt 2", "Opt 3", "Correct Opt 4", "Opt 5"],
    correctWhyIndex: 4,
    correctDefenseId: "opt_5",
    defenseOptions: [
      { id: "opt_0", label: "Zero" },
      { id: "opt_1", label: "One" },
      { id: "opt_2", label: "Two" },
      { id: "opt_3", label: "Three" },
      { id: "opt_4", label: "Four" },
      { id: "opt_5", label: "Five (Correct)" }
    ],
    steps: [
      {
        whyOptions: ["S0", "S1", "S2", "S3", "S4", "S5 Correct"],
        correctWhyIndex: 5
      },
      {
        whyOptions: ["A0", "A1 Correct", "A2", "A3", "A4", "A5"],
        correctWhyIndex: 1
      }
    ]
  };

  const capped = capDrillWhyOptions(rawDrill, 4);
  assert.equal(capped.whyOptions.length, 4);
  assert.equal(capped.whyOptions[capped.correctWhyIndex], "Correct Opt 4");

  assert.equal(capped.defenseOptions.length, 4);
  assert.ok(capped.defenseOptions.some(o => o.id === "opt_5"));

  assert.equal(capped.steps[0].whyOptions.length, 4);
  assert.equal(capped.steps[0].whyOptions[capped.steps[0].correctWhyIndex], "S5 Correct");

  assert.equal(capped.steps[1].whyOptions.length, 4);
  assert.equal(capped.steps[1].whyOptions[capped.steps[1].correctWhyIndex], "A1 Correct");

  const hydrated = hydrateDrillWith2D({
    id: "custom-hydrate-6",
    side: "offense",
    templateKey: "6on5-skip-wing",
    whyOptions: ["W0", "W1", "W2", "W3", "W4 Correct", "W5"],
    correctWhyIndex: 4
  });
  assert.equal(hydrated.whyOptions.length, 4);
  assert.equal(hydrated.whyOptions[hydrated.correctWhyIndex], "W4 Correct");
});

test("Worker /api/drills caps custom stored drills and library drills to <= 4 options", async () => {
  const customSixOptDrill = {
    id: "custom-kv-6opt",
    title: "Custom 6-Opt Drill",
    side: "offense",
    status: "published",
    whyOptions: ["D0", "D1", "D2", "D3", "D4 Correct", "D5"],
    correctWhyIndex: 4,
    correctDefenseId: "c_5",
    defenseOptions: [
      { id: "c_0", label: "C0" },
      { id: "c_1", label: "C1" },
      { id: "c_2", label: "C2" },
      { id: "c_3", label: "C3" },
      { id: "c_4", label: "C4" },
      { id: "c_5", label: "C5 Correct" }
    ]
  };
  const kvBacking = new Map([["customDrills", JSON.stringify([customSixOptDrill])]]);
  const env = {
    APP_ACCESS_KEY: "test-app-key",
    APP_STORE: {
      async get(key, type) {
        const val = kvBacking.get(key);
        if (val === undefined) return null;
        return type === "json" ? JSON.parse(val) : val;
      },
      async put(key, val) {
        kvBacking.set(key, val);
      }
    }
  };
  invalidateCache();

  const req = new Request("https://iq.gowaterpolo.com/api/drills", {
    headers: { "X-GWP-App-Key": "test-app-key" }
  });
  const res = await workerApp.fetch(req, env);
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.ok(Array.isArray(data.drills) && data.drills.length >= 251);

  const custom = data.drills.find(d => d.id === "custom-kv-6opt");
  assert.ok(custom);
  assert.equal(custom.whyOptions.length, 4);
  assert.equal(custom.whyOptions[custom.correctWhyIndex], "D4 Correct");
  assert.equal(custom.defenseOptions.length, 4);
  assert.ok(custom.defenseOptions.some(o => o.id === "c_5"));

  for (const d of data.drills) {
    if (Array.isArray(d.whyOptions)) assert.ok(d.whyOptions.length <= 4);
    if (Array.isArray(d.defenseOptions)) assert.ok(d.defenseOptions.length <= 4);
  }

  // Also test Worker /api/attempts -> /api/profile -> /api/progress/reset XP persistence round-trip
  const postAttempt = await workerApp.fetch(
    new Request("https://iq.gowaterpolo.com/api/attempts", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-GWP-App-Key": "test-app-key"
      },
      body: JSON.stringify({
        drillId: "wp-lib-001",
        category: "6-on-5",
        correct: true,
        reactionMs: 1100,
        xpEarned: 150
      })
    }),
    env
  );
  assert.equal(postAttempt.status, 200);
  const attJson = await postAttempt.json();
  assert.equal(attJson.stats.xp, 150);
  assert.equal(attJson.stats.level, 2);
  assert.equal(attJson.stats.rankTitle, "Starter");
  assert.equal(attJson.stats.bestStreak, 1);
  assert.deepEqual(attJson.stats.completedDrills["wp-lib-001"], { correct: true, bestMs: 1100 });

  const profRes = await workerApp.fetch(
    new Request("https://iq.gowaterpolo.com/api/profile", {
      headers: { "X-GWP-App-Key": "test-app-key" }
    }),
    env
  );
  assert.equal(profRes.status, 200);
  const profJson = await profRes.json();
  assert.equal(profJson.profile.xp, 150);
  assert.equal(profJson.profile.level, 2);
  assert.equal(profJson.profile.rankTitle, "Starter");
  assert.deepEqual(profJson.profile.completedDrills["wp-lib-001"], { correct: true, bestMs: 1100 });
});

test("computeLevelProgress, recordUserAttempt, loadUserProfile, and resetUserProgress persist XP, levels, bestStreak & completedDrills", async () => {
  assert.equal(LEVEL_TIERS.length, 6);
  assert.deepEqual(LEVEL_TIERS.map(t => [t.level, t.title, t.minXp]), [
    [1, "Rookie", 0],
    [2, "Starter", 150],
    [3, "Varsity", 400],
    [4, "Captain", 800],
    [5, "All-American", 1400],
    [6, "Olympian", 2400]
  ]);

  assert.deepEqual(computeLevelProgress(0), {
    level: 1,
    rankTitle: "Rookie",
    nextXp: 150,
    progress: 0,
    perks: ["Varsity Film & Drills"]
  });
  assert.equal(computeLevelProgress(75).progress, 0.5);
  assert.equal(computeLevelProgress(150).level, 2);
  assert.equal(computeLevelProgress(150).rankTitle, "Starter");
  assert.equal(computeLevelProgress(400).level, 3);
  assert.equal(computeLevelProgress(800).level, 4);
  assert.equal(computeLevelProgress(1400).level, 5);
  assert.deepEqual(computeLevelProgress(2600), {
    level: 6,
    rankTitle: "Olympian",
    nextXp: null,
    progress: 1,
    perks: ["Olympic Gold Crown"]
  });

  const memStore = new Map();
  const kv = createKvHelpers(memStore);
  const env = {};
  const fbCfg = buildFbCfg(env);
  const actor = { uid: "test-athlete-xp", email: "xp@test.local", role: "player", isAdmin: false, teamIds: [] };
  const seedProfile = () => ({ id: "test-athlete-xp", name: "XP Tester", capNum: "7", position: "Driver", handedness: "right" });
  const seedTeams = () => [];

  invalidateCache();
  const initial = await loadUserProfile(env, fbCfg, kv, actor, seedProfile);
  assert.equal(initial.xp, 0);
  assert.equal(initial.streak, 0);
  assert.equal(initial.bestStreak, 0);
  assert.equal(initial.level, 1);
  assert.equal(initial.rankTitle, "Rookie");
  assert.deepEqual(initial.completedDrills, {});

  // 1) Correct attempt with clamped xpEarned (200 -> 150)
  const r1 = await recordUserAttempt(
    env,
    fbCfg,
    kv,
    actor,
    { drillId: "wp-lib-001", category: "6-on-5", correct: true, reactionMs: 1200, xpEarned: 200 },
    seedTeams,
    seedProfile
  );
  assert.equal(r1.ok, true);
  assert.equal(r1.stats.xp, 150);
  assert.equal(r1.stats.streak, 1);
  assert.equal(r1.stats.bestStreak, 1);
  assert.equal(r1.stats.level, 2);
  assert.equal(r1.stats.rankTitle, "Starter");
  assert.deepEqual(r1.stats.completedDrills["wp-lib-001"], { correct: true, bestMs: 1200 });

  // 2) Correct attempt without xpEarned uses fallback (50) and updates bestMs
  const r2 = await recordUserAttempt(
    env,
    fbCfg,
    kv,
    actor,
    { drillId: "wp-lib-001", category: "6-on-5", correct: true, reactionMs: 900 },
    seedTeams,
    seedProfile
  );
  assert.equal(r2.stats.xp, 200);
  assert.equal(r2.stats.streak, 2);
  assert.equal(r2.stats.bestStreak, 2);
  assert.deepEqual(r2.stats.completedDrills["wp-lib-001"], { correct: true, bestMs: 900 });

  // 3) Incorrect attempt resets streak, keeps bestStreak=2, fallback 15 XP, preserves correct: true
  const r3 = await recordUserAttempt(
    env,
    fbCfg,
    kv,
    actor,
    { drillId: "wp-lib-001", category: "6-on-5", correct: false, reactionMs: 1800 },
    seedTeams,
    seedProfile
  );
  assert.equal(r3.stats.xp, 215);
  assert.equal(r3.stats.streak, 0);
  assert.equal(r3.stats.bestStreak, 2);
  assert.deepEqual(r3.stats.completedDrills["wp-lib-001"], { correct: true, bestMs: 900 });

  // 4) Reload profile after cache invalidation to verify KV persistence
  invalidateCache();
  const reloaded = await loadUserProfile(env, fbCfg, kv, actor, seedProfile);
  assert.equal(reloaded.xp, 215);
  assert.equal(reloaded.streak, 0);
  assert.equal(reloaded.bestStreak, 2);
  assert.equal(reloaded.level, 2);
  assert.equal(reloaded.rankTitle, "Starter");
  assert.deepEqual(reloaded.completedDrills["wp-lib-001"], { correct: true, bestMs: 900 });

  // 5) Reset clears XP, streak, bestStreak, and completedDrills
  await resetUserProgress(env, fbCfg, kv, actor);
  invalidateCache();
  const afterReset = await loadUserProfile(env, fbCfg, kv, actor, seedProfile);
  assert.equal(afterReset.xp, 0);
  assert.equal(afterReset.streak, 0);
  assert.equal(afterReset.bestStreak, 0);
  assert.deepEqual(afterReset.completedDrills, {});
});
