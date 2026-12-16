import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { generate250TacticalDrills } from "../playbooks/tacticalLibrary250.js";
import {
  ACHIEVEMENT_DEFINITIONS,
  ACHIEVEMENT_IDS,
  LEADERBOARD_CATEGORIES,
  buildFbCfg,
  createKvHelpers,
  getLeaderboardData,
  getOpaqueLeaderboardId,
  invalidateCache,
  loadGlobalLeaderboardDoc,
  loadUserProfile,
  normalizeCategory,
  normalizeGameMode,
  recordUserAttempt,
  resetUserProgress,
  saveUserProfile
} from "../services/workerDataService.js";
import { fromFsDoc, toFsFields } from "../services/firebaseService.js";
import workerApp from "../../worker/index.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function createMockKv() {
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

test("normalizeCategory maps aliases cleanly to the 5 canonical categories", () => {
  assert.deepEqual(LEADERBOARD_CATEGORIES, ["all", "6-on-5", "6-on-6", "counter", "defense"]);
  assert.equal(normalizeCategory("all"), "all");
  assert.equal(normalizeCategory("6-on-5"), "6-on-5");
  assert.equal(normalizeCategory("6v5"), "6-on-5");
  assert.equal(normalizeCategory("Man-Up Powerplay"), "6-on-5");
  assert.equal(normalizeCategory("half-court"), "6-on-6");
  assert.equal(normalizeCategory("6v6"), "6-on-6");
  assert.equal(normalizeCategory("half-court", "defense"), "defense");
  assert.equal(normalizeCategory("5-on-6"), "defense");
  assert.equal(normalizeCategory("man-down"), "defense");
  assert.equal(normalizeCategory("defense"), "defense");
  assert.equal(normalizeCategory("transition"), "counter");
  assert.equal(normalizeCategory("Counterattack"), "counter");
});

test("recordUserAttempt accumulates per-category stats, gameModeStats, blitzClears, personal records, and unlocks all 13 achievements", async () => {
  const memStore = new Map();
  const kv = createKvHelpers(memStore);
  const env = {};
  const fbCfg = buildFbCfg(env);
  const actor = { uid: "uid-ach-tester", email: "ach@test.local", role: "player", isAdmin: false, teamIds: [] };
  const seedProfile = () => ({ id: "uid-ach-tester", name: "Ach Tester", capNum: "4", position: "Driver", handedness: "right" });
  const seedTeams = () => [];

  invalidateCache();

  assert.equal(ACHIEVEMENT_DEFINITIONS.length, 13);
  assert.equal(ACHIEVEMENT_IDS.length, 13);

  // 1) First correct read (slow >= 2500ms so speed-demon doesn't unlock yet) in 6-on-5 (varsity) -> first-read
  const r1 = await recordUserAttempt(
    env,
    fbCfg,
    kv,
    actor,
    { drillId: "d-01", category: "6v5", difficulty: "varsity", gameMode: "read", correct: true, elapsedMs: 3100 },
    seedTeams,
    seedProfile
  );
  assert.deepEqual(r1.newlyUnlockedAchievements, ["first-read"]);
  assert.deepEqual(r1.achievements, ["first-read"]);
  assert.equal(r1.fastestReadMs, 3100);
  assert.equal(r1.categoryStats["6-on-5"].correctCount, 1);
  assert.equal(r1.categoryStats["6-on-5"].totalAttempts, 1);
  assert.equal(r1.categoryStats["6-on-5"].accuracyPct, 100);
  assert.equal(r1.categoryStats.all.correctCount, 1);
  assert.equal(r1.personalRecords.olympicClears, 0);
  assert.equal(r1.personalRecords.playmakerClears, 0);
  assert.equal(r1.personalRecords.blitzClears, 0);
  assert.deepEqual(r1.personalRecords.gameModeStats.read, {
    correctCount: 1,
    totalAttempts: 1,
    fastestMs: 3100
  });

  // 2-5) 4 more fast 6-on-5 correct reads (< 2500ms) -> streak=5 unlocks hot-hand, speed-demon, six-on-five
  let lastRes;
  for (let i = 0; i < 4; i++) {
    lastRes = await recordUserAttempt(
      env,
      fbCfg,
      kv,
      actor,
      { drillId: `d-65-${i}`, category: "man-up", difficulty: "all-american", correct: true, reactionMs: 1400 - i * 100 },
      seedTeams,
      seedProfile
    );
  }
  assert.equal(lastRes.stats.bestStreak, 5);
  assert.equal(lastRes.fastestReadMs, 1100);
  assert.equal(lastRes.categoryStats["6-on-5"].correctCount, 5);
  assert.equal(lastRes.gameModeStats.read.correctCount, 5);
  assert.equal(lastRes.gameModeStats.read.totalAttempts, 5);
  assert.equal(lastRes.gameModeStats.read.fastestMs, 1100);
  assert.ok(lastRes.achievements.includes("first-read"));
  assert.ok(lastRes.achievements.includes("hot-hand"));
  assert.ok(lastRes.achievements.includes("speed-demon"));
  assert.ok(lastRes.achievements.includes("six-on-five"));
  assert.ok(lastRes.newlyUnlockedAchievements.includes("hot-hand"));
  assert.ok(lastRes.newlyUnlockedAchievements.includes("six-on-five"));

  // 6-10) 5 defense (5-on-6) correct reads in playmaker/multi-step mode -> unlocks lockdown + playmaker + olympic-brain
  for (let i = 0; i < 5; i++) {
    lastRes = await recordUserAttempt(
      env,
      fbCfg,
      kv,
      actor,
      {
        drillId: `d-def-${i}`,
        category: "5-on-6",
        side: "defense",
        difficulty: i < 3 ? "olympic" : "varsity",
        gameMode: "playmaker",
        multiStep: true,
        correct: true,
        reactionMs: 1800
      },
      seedTeams,
      seedProfile
    );
  }
  assert.equal(lastRes.categoryStats.defense.correctCount, 5);
  assert.equal(lastRes.personalRecords.playmakerClears, 5);
  assert.equal(lastRes.personalRecords.olympicClears, 3);
  assert.ok(lastRes.achievements.includes("lockdown"));
  assert.ok(lastRes.achievements.includes("playmaker"));
  assert.ok(lastRes.achievements.includes("olympic-brain"));

  // Wrong attempt updates totalAttempts & accuracyPct without inflating correctCount, fastestReadMs, or blitzClears
  const miss = await recordUserAttempt(
    env,
    fbCfg,
    kv,
    actor,
    { drillId: "d-miss", category: "counter", gameMode: "position", countdownMode: true, correct: false, reactionMs: 950 },
    seedTeams,
    seedProfile
  );
  assert.equal(miss.categoryStats.counter.totalAttempts, 1);
  assert.equal(miss.categoryStats.counter.correctCount, 0);
  assert.equal(miss.categoryStats.counter.accuracyPct, 0);
  assert.equal(miss.categoryStats.counter.fastestMs, null);
  assert.equal(miss.personalRecords.gameModeStats.position.totalAttempts, 1);
  assert.equal(miss.personalRecords.gameModeStats.position.correctCount, 0);
  assert.equal(miss.personalRecords.gameModeStats.position.fastestMs, null);
  assert.equal(miss.personalRecords.blitzClears, 0);
  assert.equal(miss.fastestReadMs, 1100);
  assert.equal(miss.stats.streak, 0);
  assert.equal(miss.stats.bestStreak, 10);
  assert.deepEqual(miss.newlyUnlockedAchievements, []);

  // 11-15) 5 counter clears in "position" mode with countdownMode: true -> counter-jet, balance-master, buzzer-beater
  for (let i = 0; i < 5; i++) {
    lastRes = await recordUserAttempt(
      env,
      fbCfg,
      kv,
      actor,
      {
        drillId: `d-pos-${i}`,
        category: "counter",
        gameMode: "position",
        countdownMode: true,
        correct: true,
        reactionMs: 1600 - i * 100
      },
      seedTeams,
      seedProfile
    );
  }
  assert.equal(lastRes.categoryStats.counter.correctCount, 5);
  assert.equal(lastRes.personalRecords.blitzClears, 5);
  assert.deepEqual(lastRes.personalRecords.gameModeStats.position, {
    correctCount: 5,
    totalAttempts: 6,
    fastestMs: 1200
  });
  assert.ok(lastRes.achievements.includes("counter-jet"));
  assert.ok(lastRes.achievements.includes("balance-master"));
  assert.ok(lastRes.achievements.includes("buzzer-beater"));

  // 16-20) 5 "draw-cut" clears -> lane-cutter
  for (let i = 0; i < 5; i++) {
    lastRes = await recordUserAttempt(
      env,
      fbCfg,
      kv,
      actor,
      {
        drillId: `d-dc-${i}`,
        category: "6-on-6",
        gameMode: "draw-cut",
        correct: true,
        reactionMs: 1900 - i * 50
      },
      seedTeams,
      seedProfile
    );
  }
  assert.deepEqual(lastRes.personalRecords.gameModeStats["draw-cut"], {
    correctCount: 5,
    totalAttempts: 5,
    fastestMs: 1700
  });
  assert.ok(lastRes.achievements.includes("lane-cutter"));

  // 21-25) 5 "pass-craft" clears -> pass-artisan + film-room (25 total correct)
  for (let i = 0; i < 5; i++) {
    lastRes = await recordUserAttempt(
      env,
      fbCfg,
      kv,
      actor,
      {
        drillId: `d-pc-${i}`,
        category: "6-on-6",
        gameMode: "pass-craft",
        correct: true,
        reactionMs: 1500
      },
      seedTeams,
      seedProfile
    );
  }
  assert.deepEqual(lastRes.personalRecords.gameModeStats["pass-craft"], {
    correctCount: 5,
    totalAttempts: 5,
    fastestMs: 1500
  });
  assert.equal(lastRes.categoryStats.all.correctCount, 25);
  assert.equal(lastRes.categoryStats["6-on-6"].correctCount, 10);
  assert.ok(lastRes.achievements.includes("pass-artisan"));
  assert.ok(lastRes.achievements.includes("film-room"));
  assert.equal(lastRes.achievements.length, ACHIEVEMENT_DEFINITIONS.length);
  assert.deepEqual(
    [...lastRes.achievements].sort(),
    [
      "balance-master",
      "buzzer-beater",
      "counter-jet",
      "film-room",
      "first-read",
      "hot-hand",
      "lane-cutter",
      "lockdown",
      "olympic-brain",
      "pass-artisan",
      "playmaker",
      "six-on-five",
      "speed-demon"
    ]
  );

  // Persists cleanly on reload
  invalidateCache();
  const reloaded = await loadUserProfile(env, fbCfg, kv, actor, seedProfile);
  assert.equal(reloaded.fastestReadMs, 1100);
  assert.equal(reloaded.olympicClears, 3);
  assert.equal(reloaded.playmakerClears, 5);
  assert.equal(reloaded.blitzClears, 5);
  assert.equal(reloaded.personalRecords.blitzClears, 5);
  assert.equal(reloaded.personalRecords.gameModeStats.position.correctCount, 5);
  assert.equal(reloaded.personalRecords.gameModeStats["draw-cut"].correctCount, 5);
  assert.equal(reloaded.personalRecords.gameModeStats["pass-craft"].correctCount, 5);
  assert.equal(reloaded.categoryStats.all.correctCount, 25);
  assert.equal(reloaded.achievements.length, 13);
});

test("POST /api/attempts forwards countdownMode & sequence gameMode stats and unlocks playmaker via sequence", async () => {
  const { appStore } = createMockKv();
  const env = {
    APP_ACCESS_KEY: "worker-mode-secret",
    SESSION_SIGNING_SECRET: "worker-mode-secret",
    APP_STORE: appStore
  };
  invalidateCache();

  assert.equal(normalizeGameMode("read"), "read");
  assert.equal(normalizeGameMode("position"), "position");
  assert.equal(normalizeGameMode("draw-cut"), "draw-cut");
  assert.equal(normalizeGameMode("sequence"), "sequence");
  assert.equal(normalizeGameMode("pass-craft"), "pass-craft");

  const token = await signBearerToken({
    email: "seq@club.org",
    uid: "uid-seq-001",
    role: "player",
    secret: env.SESSION_SIGNING_SECRET
  });
  const headers = { "Content-Type": "application/json", Authorization: `Bearer ${token}` };

  let lastJson;
  for (let i = 0; i < 5; i++) {
    const res = await workerApp.fetch(
      new Request("https://iq.gowaterpolo.com/api/attempts", {
        method: "POST",
        headers,
        body: JSON.stringify({
          drillId: `seq-${i}`,
          category: "6-on-6",
          gameMode: "sequence",
          countdownMode: i < 2,
          correct: true,
          reactionMs: 2600 - i * 100
        })
      }),
      env
    );
    assert.equal(res.status, 200);
    lastJson = await res.json();
  }

  assert.equal(lastJson.blitzClears, 2);
  assert.equal(lastJson.personalRecords.blitzClears, 2);
  assert.deepEqual(lastJson.personalRecords.gameModeStats.sequence, {
    correctCount: 5,
    totalAttempts: 5,
    fastestMs: 2200
  });
  assert.ok(lastJson.achievements.includes("playmaker"));
  assert.equal(lastJson.achievements.includes("buzzer-beater"), false);

  const profRes = await workerApp.fetch(
    new Request("https://iq.gowaterpolo.com/api/profile", { headers }),
    env
  );
  const profJson = await profRes.json();
  assert.equal(profJson.profile.personalRecords.blitzClears, 2);
  assert.equal(profJson.profile.personalRecords.gameModeStats.sequence.correctCount, 5);

  const resetRes = await workerApp.fetch(
    new Request("https://iq.gowaterpolo.com/api/progress/reset", { method: "POST", headers }),
    env
  );
  assert.equal(resetRes.status, 200);

  const afterResetRes = await workerApp.fetch(
    new Request("https://iq.gowaterpolo.com/api/profile", { headers }),
    env
  );
  const afterResetJson = await afterResetRes.json();
  assert.equal(afterResetJson.profile.personalRecords.blitzClears, 0);
  assert.deepEqual(afterResetJson.profile.personalRecords.gameModeStats, {});
  assert.deepEqual(afterResetJson.profile.achievements, []);
});

test("Single-doc leaderboards/global: 1-doc reads/writes, 60s cache, KV fallback, and 200-entry cap", async () => {
  const { appStore } = createMockKv();
  const kv = createKvHelpers(new Map());
  const originalFetch = globalThis.fetch;

  const firestoreDocs = new Map();
  const fetchCalls = [];
  let failLeaderboardFirestore = false;

  globalThis.fetch = async (url, init = {}) => {
    const u = String(url);
    const method = String(init.method || "GET").toUpperCase();
    fetchCalls.push({ method, url: u });

    const marker = "/documents/";
    const idx = u.indexOf(marker);
    if (idx >= 0) {
      const docPath = decodeURIComponent(u.slice(idx + marker.length).split("?")[0]);
      if (docPath === "leaderboards/global" && failLeaderboardFirestore) {
        return new Response(JSON.stringify({ error: { message: "unavailable" } }), { status: 503 });
      }
      if (method === "GET") {
        const stored = firestoreDocs.get(docPath);
        if (!stored) return new Response("Not found", { status: 404 });
        return new Response(JSON.stringify({ name: docPath, fields: toFsFields(stored) }), { status: 200 });
      }
      if (method === "PATCH") {
        const body = JSON.parse(init.body || "{}");
        const parsed = fromFsDoc({ fields: body.fields || {} });
        const prev = firestoreDocs.get(docPath) || {};
        firestoreDocs.set(docPath, { ...prev, ...parsed });
        return new Response(JSON.stringify({ name: docPath, fields: body.fields || {} }), { status: 200 });
      }
    }
    return new Response("Not found", { status: 404 });
  };

  try {
    const env = {
      APP_ACCESS_KEY: "secret-key",
      APP_STORE: appStore,
      FIREBASE_PROJECT_ID: "gwp-iq-test",
      FIREBASE_API_KEY: "fake-api-key"
    };
    const fbCfg = buildFbCfg(env);
    invalidateCache();

    // Seed 205 entries in Firestore single doc to verify 200-entry cap on upsert
    const seedEntries = Array.from({ length: 205 }, (_, i) => ({
      id: `ath-seed-${i}`,
      name: `Seed Athlete ${i}`,
      capNumber: String((i % 13) + 1),
      position: "Driver",
      team: "Club",
      correctCount: 5 + (i % 10),
      totalAttempts: 20,
      accuracyPct: 50,
      avgReactionMs: 1600,
      fastestMs: 1200,
      xp: 100 + i * 5,
      streak: 1,
      bestStreak: 2,
      iqRating: 1250,
      rankTitle: "Rookie",
      badges: ["first-read"],
      categoryStats: {}
    }));
    firestoreDocs.set("leaderboards/global", { entries: seedEntries, updatedAt: Date.now() - 10_000 });

    const actor = { uid: "uid-fs-user", email: "fs@secret-email.com", role: "player", isAdmin: false, teamIds: [] };
    await saveUserProfile(env, fbCfg, kv, actor, { name: "FS Athlete", capNum: "8" }, () => [], () => ({}));
    await recordUserAttempt(
      env,
      fbCfg,
      kv,
      actor,
      { drillId: "fs-d1", category: "6-on-5", correct: true, reactionMs: 1050, xpEarned: 150 },
      () => [],
      () => ({ id: "uid-fs-user", name: "FS Athlete", capNum: "8" })
    );

    // Ensure no user collection scan occurred
    const listUserCalls = fetchCalls.filter((c) => c.method === "GET" && c.url.endsWith("/documents/users"));
    assert.equal(listUserCalls.length, 0);

    // Single-doc leaderboards/global stored <= 200 entries and zero email/uid leakage
    const storedLb = firestoreDocs.get("leaderboards/global");
    assert.ok(storedLb);
    assert.equal(storedLb.entries.length, 200);
    assert.equal(JSON.stringify(storedLb).includes("fs@secret-email.com"), false);
    assert.equal(JSON.stringify(storedLb).includes("uid-fs-user"), false);
    assert.equal(JSON.stringify(storedLb).includes("FS Athlete"), false);
    const myOpaque = getOpaqueLeaderboardId("uid-fs-user");
    assert.ok(storedLb.entries.some((e) => e.id === myOpaque && e.name === "FS A."));

    // 60-second in-memory cache test: first read after cache clear hits Firestore once, second hits 0 times
    invalidateCache("leaderboard:global");
    const readsBefore = fetchCalls.filter((c) => c.method === "GET" && c.url.includes("leaderboards/global")).length;
    const lb1 = await loadGlobalLeaderboardDoc(env, fbCfg, kv);
    const lb2 = await loadGlobalLeaderboardDoc(env, fbCfg, kv);
    const readsAfter = fetchCalls.filter((c) => c.method === "GET" && c.url.includes("leaderboards/global")).length;
    assert.equal(readsAfter - readsBefore, 1, "Expected exactly 1 Firestore read due to 60s cache");
    assert.equal(lb1.entries.length, 200);
    assert.equal(lb2.entries.length, 200);

    // KV fallback when Firestore is unavailable
    invalidateCache("leaderboard:global");
    failLeaderboardFirestore = true;
    const kvFallback = await loadGlobalLeaderboardDoc(env, fbCfg, kv);
    assert.equal(kvFallback.entries.length, 200);
    assert.ok(kvFallback.entries.some((e) => e.id === myOpaque));
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("GET /api/leaderboard supports scope=team vs scope=global, real per-category stats, byXp, myRank/percentiles, and opt-out privacy", async () => {
  const { backing, appStore } = createMockKv();
  const env = {
    APP_ACCESS_KEY: "worker-test-secret",
    SESSION_SIGNING_SECRET: "worker-test-secret",
    APP_STORE: appStore
  };
  invalidateCache();

  const aliceToken = await signBearerToken({
    email: "alice.private@club.org",
    uid: "uid-alice-001",
    role: "player",
    secret: env.SESSION_SIGNING_SECRET
  });
  const bobToken = await signBearerToken({
    email: "bob.private@club.org",
    uid: "uid-bob-002",
    role: "player",
    secret: env.SESSION_SIGNING_SECRET
  });

  const aliceHeaders = { "Content-Type": "application/json", Authorization: `Bearer ${aliceToken}` };
  const bobHeaders = { "Content-Type": "application/json", Authorization: `Bearer ${bobToken}` };

  // Update Alice & Bob profiles
  await workerApp.fetch(
    new Request("https://iq.gowaterpolo.com/api/profile", {
      method: "PATCH",
      headers: aliceHeaders,
      body: JSON.stringify({ name: "Alice Driver", capNum: "5", position: "Driver" })
    }),
    env
  );
  await workerApp.fetch(
    new Request("https://iq.gowaterpolo.com/api/profile", {
      method: "PATCH",
      headers: bobHeaders,
      body: JSON.stringify({ name: "Bob Center", capNum: "9", position: "2m Center" })
    }),
    env
  );

  // Alice does 3 fast 6-on-5 reads (total XP 450)
  for (let i = 0; i < 3; i++) {
    await workerApp.fetch(
      new Request("https://iq.gowaterpolo.com/api/attempts", {
        method: "POST",
        headers: aliceHeaders,
        body: JSON.stringify({ drillId: `a-65-${i}`, category: "6-on-5", correct: true, reactionMs: 950, xpEarned: 150 })
      }),
      env
    );
  }

  // Bob does 2 defense reads (total XP 200) and 1 counter read (XP 100 -> 300 total)
  for (let i = 0; i < 2; i++) {
    await workerApp.fetch(
      new Request("https://iq.gowaterpolo.com/api/attempts", {
        method: "POST",
        headers: bobHeaders,
        body: JSON.stringify({ drillId: `b-def-${i}`, category: "defense", correct: true, reactionMs: 1400, xpEarned: 100 })
      }),
      env
    );
  }
  await workerApp.fetch(
    new Request("https://iq.gowaterpolo.com/api/attempts", {
      method: "POST",
      headers: bobHeaders,
      body: JSON.stringify({ drillId: "b-ctr-1", category: "counter", correct: true, reactionMs: 1100, xpEarned: 100 })
    }),
    env
  );

  // Check Global Leaderboard (all) as Bob
  const globalAllRes = await workerApp.fetch(
    new Request("https://iq.gowaterpolo.com/api/leaderboard?scope=global&category=all", { headers: bobHeaders }),
    env
  );
  assert.equal(globalAllRes.status, 200);
  const globalAll = await globalAllRes.json();

  assert.equal(globalAll.scope, "global");
  assert.equal(globalAll.category, "all");
  assert.equal(globalAll.totalParticipants, 2);
  assert.equal(globalAll.optedOut, false);
  assert.equal(globalAll.byXp[0].name, "Alice D.");
  assert.equal(globalAll.byXp[0].xp, 450);
  assert.equal(globalAll.byXp[1].name, "Bob C.");
  assert.equal(globalAll.byXp[1].xp, 300);
  assert.equal(globalAll.bySpeed[0].name, "Alice D.");
  assert.equal(globalAll.myEntry.isCurrentUser, true);
  assert.equal(globalAll.myRank.byXp, 2);
  assert.equal(globalAll.myRank.percentileXp, 100);
  // Tied on 3 correct, Alice has 950ms vs Bob avg (1400+1400+1100)/3=1300 -> Alice #1, Bob #2
  assert.equal(globalAll.myRank.byCorrect, 2);

  // Zero email/uid/full-last-name leakage anywhere in response or KV leaderboard:global
  const rawPayload = JSON.stringify(globalAll);
  const rawKvGlobal = backing.get("leaderboard:global") || "";
  for (const sensitive of ["alice.private@club.org", "bob.private@club.org", "uid-alice-001", "uid-bob-002", "Alice Driver", "Bob Center"]) {
    assert.equal(rawPayload.includes(sensitive), false, `Leaked ${sensitive} in /api/leaderboard`);
    assert.equal(rawKvGlobal.includes(sensitive), false, `Leaked ${sensitive} in leaderboard:global`);
  }

  // Per-category global query: category=defense -> Bob has 2 correct, Alice has 0
  const globalDefRes = await workerApp.fetch(
    new Request("https://iq.gowaterpolo.com/api/leaderboard?scope=global&category=defense", { headers: bobHeaders }),
    env
  );
  const globalDef = await globalDefRes.json();
  assert.equal(globalDef.category, "defense");
  assert.equal(globalDef.byCorrect[0].name, "Bob C.");
  assert.equal(globalDef.byCorrect[0].correctCount, 2);
  assert.equal(globalDef.byCorrect[1].name, "Alice D.");
  assert.equal(globalDef.byCorrect[1].correctCount, 0);
  assert.equal(globalDef.myRank.byCorrect, 1);
  assert.equal(globalDef.myRank.percentileCorrect, 50);

  // Opt out Bob via PATCH /api/profile -> removes Bob from public leaderboards/global
  const optOutRes = await workerApp.fetch(
    new Request("https://iq.gowaterpolo.com/api/profile", {
      method: "PATCH",
      headers: bobHeaders,
      body: JSON.stringify({ showOnGlobalLeaderboard: false })
    }),
    env
  );
  assert.equal(optOutRes.status, 200);
  const optOutJson = await optOutRes.json();
  assert.equal(optOutJson.profile.showOnGlobalLeaderboard, false);

  // Alice no longer sees Bob on global leaderboard
  const aliceViewRes = await workerApp.fetch(
    new Request("https://iq.gowaterpolo.com/api/leaderboard?scope=global&category=all", { headers: aliceHeaders }),
    env
  );
  const aliceView = await aliceViewRes.json();
  assert.equal(aliceView.totalParticipants, 1);
  assert.equal(aliceView.byCorrect.length, 1);
  assert.equal(aliceView.byCorrect[0].name, "Alice D.");
  assert.equal(aliceView.byCorrect.some((e) => e.name === "Bob C." || e.name === "Bob Center"), false);

  // Bob's own global request still returns optedOut: true, private myEntry + myRank, without adding Bob to public rankings
  const bobSelfRes = await workerApp.fetch(
    new Request("https://iq.gowaterpolo.com/api/leaderboard?scope=global&category=all", { headers: bobHeaders }),
    env
  );
  const bobSelf = await bobSelfRes.json();
  assert.equal(bobSelf.optedOut, true);
  assert.equal(bobSelf.totalParticipants, 1);
  assert.equal(bobSelf.byCorrect.some((e) => e.name === "Bob C." || e.name === "Bob Center"), false);
  assert.equal(bobSelf.myEntry.name, "Bob C.");
  assert.equal(bobSelf.myEntry.isCurrentUser, true);
  assert.equal(bobSelf.myRank.byXp, 2);
  assert.equal(bobSelf.myRank.percentileXp, 100);

  // Team scope still works cleanly for admin/squad & solo player before joining a squad
  const teamRes = await workerApp.fetch(
    new Request("https://iq.gowaterpolo.com/api/leaderboard?scope=team&category=6-on-5", { headers: aliceHeaders }),
    env
  );
  assert.equal(teamRes.status, 200);
  const teamData = await teamRes.json();
  assert.equal(teamData.scope, "team");
  assert.equal(teamData.category, "6-on-5");
  assert.ok(teamData.myEntry.name === "Alice Driver");
  assert.equal(teamData.myEntry.correctCount, 3);
  assert.ok(teamData.myRank.byCorrect >= 1);
});

test("Tactical library (and optional interactiveDrills.js) map cleanly to leaderboard categories and difficulties", async () => {
  const drills = generate250TacticalDrills();
  const validCategories = new Set(LEADERBOARD_CATEGORIES);
  for (const d of drills) {
    const mapped = normalizeCategory(d.category, d.side);
    assert.ok(validCategories.has(mapped), `Unexpected mapped category ${mapped} for drill ${d.id}`);
    assert.notEqual(mapped, "all", `Drill ${d.id} (${d.category}) should map to a concrete category`);
  }

  const interactivePath = path.resolve(__dirname, "../playbooks/interactiveDrills.js");
  if (fs.existsSync(interactivePath)) {
    const mod = await import(interactivePath);
    const list =
      (typeof mod.generate32InteractiveDrills === "function" && mod.generate32InteractiveDrills()) ||
      (typeof mod.generateInteractiveDrills === "function" && mod.generateInteractiveDrills()) ||
      mod.INTERACTIVE_DRILLS ||
      [];
    assert.ok(Array.isArray(list) && list.length >= 32, "Expected >= 32 exported interactive drills");
    const modes = new Set();
    for (const d of list) {
      assert.ok(d.id, "Interactive drill must have id");
      assert.ok(d.gameMode && d.gameMode !== "read", `Interactive drill ${d.id} must have non-read gameMode`);
      modes.add(d.gameMode);
      const mapped = normalizeCategory(d.category, d.side);
      assert.ok(validCategories.has(mapped) && mapped !== "all", `Interactive drill ${d.id} category must map cleanly`);
    }
    assert.deepEqual(
      [...modes].sort(),
      ["draw-cut", "pass-craft", "position", "sequence"]
    );
  }
});
