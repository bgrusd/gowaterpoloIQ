import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  buildCompactLeaderboardEntry,
  buildFbCfg,
  composeFullName,
  createKvHelpers,
  formatPrivacyDisplayName,
  invalidateCache,
  loadAllTeams,
  loadGlobalLeaderboardDoc,
  loadUserProfile,
  saveUserProfile,
  splitFullName,
  syncUserToGlobalLeaderboard
} from "../services/workerDataService.js";
import { fromFsDoc, toFsFields } from "../services/firebaseService.js";
import workerApp from "../../worker/index.js";
import { createAppServer } from "../index.js";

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

test("splitFullName handles empty, single-token, standard, and multi-space names", () => {
  assert.deepEqual(splitFullName(""), { firstName: "", lastName: "" });
  assert.deepEqual(splitFullName("   "), { firstName: "", lastName: "" });
  assert.deepEqual(splitFullName(null), { firstName: "", lastName: "" });
  assert.deepEqual(splitFullName("Auren"), { firstName: "Auren", lastName: "" });
  assert.deepEqual(splitFullName("  Auren  "), { firstName: "Auren", lastName: "" });
  assert.deepEqual(splitFullName("Auren Grusd"), { firstName: "Auren", lastName: "Grusd" });
  assert.deepEqual(splitFullName("  Auren   van   Grusd  "), {
    firstName: "Auren",
    lastName: "van Grusd"
  });
});

test("composeFullName joins non-empty parts cleanly or returns trimmed fallback", () => {
  assert.equal(composeFullName("Auren", "Grusd"), "Auren Grusd");
  assert.equal(composeFullName("  Mary Kate ", " De La Cruz "), "Mary Kate De La Cruz");
  assert.equal(composeFullName("Auren", ""), "Auren");
  assert.equal(composeFullName("", "Grusd"), "Grusd");
  assert.equal(composeFullName("", "", "  Player Fallback  "), "Player Fallback");
  assert.equal(composeFullName(undefined, undefined, ""), "");
});

test("formatPrivacyDisplayName handles explicit split names, multi-word names, single-word names, and legacy strings", () => {
  assert.equal(formatPrivacyDisplayName({ firstName: "Auren", lastName: "" }), "Auren");
  assert.equal(formatPrivacyDisplayName({ firstName: "Auren", lastName: "Grusd" }), "Auren G.");
  assert.equal(formatPrivacyDisplayName({ firstName: "Auren", lastName: "grusd" }), "Auren G.");
  assert.equal(
    formatPrivacyDisplayName({
      firstName: "Mary Kate",
      lastName: "De La Cruz",
      name: "Mary Kate De La Cruz"
    }),
    "Mary Kate D."
  );
  assert.equal(formatPrivacyDisplayName({ name: "Auren Grusd" }), "Auren G.");
  assert.equal(formatPrivacyDisplayName({ name: "Auren" }), "Auren");
  assert.equal(formatPrivacyDisplayName("Auren Grusd"), "Auren G.");
  assert.equal(formatPrivacyDisplayName("Auren"), "Auren");
  assert.equal(formatPrivacyDisplayName(""), "");
});

test("loadUserProfile & saveUserProfile persist split names, sync team rosters, and redact last names on global leaderboard", async () => {
  const { backing, appStore } = createMockKv();
  const kv = createKvHelpers(new Map());
  const originalFetch = globalThis.fetch;

  const firestoreDocs = new Map();
  const patchMasks = [];

  globalThis.fetch = async (url, init = {}) => {
    const u = String(url);
    const method = String(init.method || "GET").toUpperCase();
    const marker = "/documents/";
    const idx = u.indexOf(marker);
    if (idx >= 0) {
      const [rawPath, rawQuery = ""] = u.slice(idx + marker.length).split("?");
      const docPath = decodeURIComponent(rawPath);
      if (method === "GET") {
        if (docPath === "teams") {
          const teams = [];
          for (const [k, v] of firestoreDocs.entries()) {
            if (k.startsWith("teams/")) teams.push({ name: k, fields: toFsFields(v) });
          }
          return new Response(JSON.stringify({ documents: teams }), { status: 200 });
        }
        const stored = firestoreDocs.get(docPath);
        if (!stored) return new Response("Not found", { status: 404 });
        return new Response(JSON.stringify({ name: docPath, fields: toFsFields(stored) }), { status: 200 });
      }
      if (method === "PATCH") {
        const params = new URLSearchParams(rawQuery);
        const mask = params.getAll("updateMask.fieldPaths");
        patchMasks.push({ docPath, mask });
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
      APP_STORE: appStore,
      FIREBASE_PROJECT_ID: "gwp-iq-test",
      FIREBASE_API_KEY: "fake-api-key"
    };
    const fbCfg = buildFbCfg(env);
    invalidateCache();

    // Seed legacy user doc with ONLY `name` (no firstName/lastName) and matching roster entry by previous name
    const uid = "uid-split-01";
    firestoreDocs.set(`users/${uid}`, {
      uid,
      id: uid,
      email: "marykate@example.com",
      role: "player",
      name: "Auren Grusd",
      capNum: "7",
      position: "Driver",
      handedness: "right",
      xp: 350,
      iqRating: 1300
    });
    firestoreDocs.set("teams/team-varsity", {
      id: "team-varsity",
      name: "Varsity Squad",
      coachUid: "coach-1",
      memberUids: [uid],
      players: [
        {
          id: "pl-1",
          name: "Auren Grusd",
          capNum: "7",
          position: "Driver",
          handedness: "right"
        }
      ],
      createdAt: 1000
    });

    const actor = { uid, email: "marykate@example.com", role: "player", isAdmin: false, teamIds: ["team-varsity"] };

    // 1) loadUserProfile backfills firstName & lastName from legacy name
    const backfilled = await loadUserProfile(env, fbCfg, kv, actor, () => ({}));
    assert.equal(backfilled.name, "Auren Grusd");
    assert.equal(backfilled.firstName, "Auren");
    assert.equal(backfilled.lastName, "Grusd");

    // 2) saveUserProfile with explicit multi-word firstName & lastName
    const saved = await saveUserProfile(
      env,
      fbCfg,
      kv,
      actor,
      { firstName: "Mary Kate", lastName: "De La Cruz", capNum: "12" },
      () => [],
      () => ({})
    );
    assert.equal(saved.firstName, "Mary Kate");
    assert.equal(saved.lastName, "De La Cruz");
    assert.equal(saved.name, "Mary Kate De La Cruz");

    // Verify Firestore mergeFields included firstName & lastName
    const userMask = patchMasks.find((m) => m.docPath === `users/${uid}`);
    assert.ok(userMask);
    assert.ok(userMask.mask.includes("firstName"));
    assert.ok(userMask.mask.includes("lastName"));
    assert.ok(userMask.mask.includes("name"));

    // Reload after cache clear to verify Firestore persistence
    invalidateCache();
    const reloaded = await loadUserProfile(env, fbCfg, kv, actor, () => ({}));
    assert.equal(reloaded.firstName, "Mary Kate");
    assert.equal(reloaded.lastName, "De La Cruz");
    assert.equal(reloaded.name, "Mary Kate De La Cruz");

    // Verify team roster entry was matched via prevName & synced with firstName, lastName, name
    const teams = await loadAllTeams(env, fbCfg, kv, () => []);
    const rosterEntry = teams[0].players[0];
    assert.equal(rosterEntry.name, "Mary Kate De La Cruz");
    assert.equal(rosterEntry.firstName, "Mary Kate");
    assert.equal(rosterEntry.lastName, "De La Cruz");
    assert.equal(rosterEntry.capNum, "12");
    assert.equal(rosterEntry.uid, uid);

    // Verify global leaderboard doc stores ONLY privacy display name ("Mary Kate D.") and never full last name
    const lbDoc = await loadGlobalLeaderboardDoc(env, fbCfg, kv, { bypassCache: true });
    assert.equal(lbDoc.entries.length, 1);
    assert.equal(lbDoc.entries[0].name, "Mary Kate D.");
    const rawGlobalFs = JSON.stringify(firestoreDocs.get("leaderboards/global"));
    const rawGlobalKv = backing.get("leaderboard:global") || "";
    assert.equal(rawGlobalFs.includes("De La Cruz"), false);
    assert.equal(rawGlobalKv.includes("De La Cruz"), false);
    assert.equal(rawGlobalFs.includes("firstName"), false);
    assert.equal(rawGlobalFs.includes("lastName"), false);

    // 3) Legacy caller passing only `body.name` splits cleanly
    const legacySaved = await saveUserProfile(
      env,
      fbCfg,
      kv,
      actor,
      { name: "  Taylor   Swift  " },
      () => [],
      () => ({})
    );
    assert.equal(legacySaved.firstName, "Taylor");
    assert.equal(legacySaved.lastName, "Swift");
    assert.equal(legacySaved.name, "Taylor Swift");

    const updatedGlobal = await syncUserToGlobalLeaderboard(env, fbCfg, kv, legacySaved, teams);
    assert.equal(updatedGlobal.entries[0].name, "Taylor S.");
    assert.equal(JSON.stringify(updatedGlobal).includes("Swift"), false);

    // 4) Clearing lastName keeps single-token name synced
    const clearedLast = await saveUserProfile(
      env,
      fbCfg,
      kv,
      actor,
      { lastName: "" },
      () => [],
      () => ({})
    );
    assert.equal(clearedLast.firstName, "Taylor");
    assert.equal(clearedLast.lastName, "");
    assert.equal(clearedLast.name, "Taylor");

    const entry = buildCompactLeaderboardEntry(clearedLast, "Varsity Squad");
    assert.equal(entry.name, "Taylor");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Worker team roster add/update & leaderboard routes normalize split names and respect scope privacy", async () => {
  const { backing, appStore } = createMockKv();
  const env = {
    APP_ACCESS_KEY: "worker-test-secret",
    SESSION_SIGNING_SECRET: "worker-test-secret",
    APP_STORE: appStore
  };
  invalidateCache();

  const coachToken = await signBearerToken({
    email: "coach@club.org",
    uid: "uid-coach-1",
    role: "admin",
    secret: env.SESSION_SIGNING_SECRET
  });
  const playerToken = await signBearerToken({
    email: "mk@club.org",
    uid: "uid-mk-1",
    role: "player",
    secret: env.SESSION_SIGNING_SECRET
  });

  const coachHeaders = { "Content-Type": "application/json", Authorization: `Bearer ${coachToken}` };
  const playerHeaders = { "Content-Type": "application/json", Authorization: `Bearer ${playerToken}` };

  // Create team
  const createTeamRes = await workerApp.fetch(
    new Request("https://iq.gowaterpolo.com/api/coach/teams", {
      method: "POST",
      headers: coachHeaders,
      body: JSON.stringify({ name: "Sharks 16U" })
    }),
    env
  );
  assert.equal(createTeamRes.status, 201);
  const { team } = await createTeamRes.json();

  // Add roster player using split firstName/lastName only (no name field)
  const addSplitRes = await workerApp.fetch(
    new Request(`https://iq.gowaterpolo.com/api/coach/teams/${team.id}/players`, {
      method: "POST",
      headers: coachHeaders,
      body: JSON.stringify({ firstName: "Mary Kate", lastName: "De La Cruz", capNum: "4" })
    }),
    env
  );
  assert.equal(addSplitRes.status, 201);
  const addSplitJson = await addSplitRes.json();
  assert.equal(addSplitJson.player.firstName, "Mary Kate");
  assert.equal(addSplitJson.player.lastName, "De La Cruz");
  assert.equal(addSplitJson.player.name, "Mary Kate De La Cruz");

  // Add roster player using legacy `name` only
  const addLegacyRes = await workerApp.fetch(
    new Request(`https://iq.gowaterpolo.com/api/coach/teams/${team.id}/players`, {
      method: "POST",
      headers: coachHeaders,
      body: JSON.stringify({ name: "Lucas Vance", capNum: "9" })
    }),
    env
  );
  assert.equal(addLegacyRes.status, 201);
  const addLegacyJson = await addLegacyRes.json();
  assert.equal(addLegacyJson.player.firstName, "Lucas");
  assert.equal(addLegacyJson.player.lastName, "Vance");
  assert.equal(addLegacyJson.player.name, "Lucas Vance");

  // Update player via PATCH using firstName/lastName
  const patchPlRes = await workerApp.fetch(
    new Request(`https://iq.gowaterpolo.com/api/coach/teams/${team.id}/players/${addLegacyJson.player.id}`, {
      method: "PATCH",
      headers: coachHeaders,
      body: JSON.stringify({ firstName: "Luca", lastName: "Vance-Cruz" })
    }),
    env
  );
  assert.equal(patchPlRes.status, 200);
  const patchPlJson = await patchPlRes.json();
  assert.equal(patchPlJson.player.firstName, "Luca");
  assert.equal(patchPlJson.player.lastName, "Vance-Cruz");
  assert.equal(patchPlJson.player.name, "Luca Vance-Cruz");

  // Update player profile via PATCH /api/profile -> syncs onto matched roster & formats global leaderboard
  const profPatchRes = await workerApp.fetch(
    new Request("https://iq.gowaterpolo.com/api/profile", {
      method: "PATCH",
      headers: playerHeaders,
      body: JSON.stringify({ firstName: "Mary Kate", lastName: "De La Cruz", capNum: "4", activeTeamId: team.id })
    }),
    env
  );
  assert.equal(profPatchRes.status, 200);
  const profPatchJson = await profPatchRes.json();
  assert.equal(profPatchJson.profile.firstName, "Mary Kate");
  assert.equal(profPatchJson.profile.lastName, "De La Cruz");
  assert.equal(profPatchJson.profile.name, "Mary Kate De La Cruz");

  // Verify roster entry synced in KV after cache clear
  invalidateCache();
  const teamsRes = await workerApp.fetch(
    new Request("https://iq.gowaterpolo.com/api/coach/teams", { headers: coachHeaders }),
    env
  );
  const teamsJson = await teamsRes.json();
  const updatedTeam = teamsJson.teams.find((t) => t.id === team.id);
  const mkOnRoster = updatedTeam.players.find((p) => p.capNum === "4");
  assert.equal(mkOnRoster.uid, "uid-mk-1");
  assert.equal(mkOnRoster.name, "Mary Kate De La Cruz");
  assert.equal(mkOnRoster.firstName, "Mary Kate");
  assert.equal(mkOnRoster.lastName, "De La Cruz");

  // Verify global leaderboard hides full last name while team leaderboard keeps full name
  const globalLbRes = await workerApp.fetch(
    new Request("https://iq.gowaterpolo.com/api/leaderboard?scope=global", { headers: playerHeaders }),
    env
  );
  const globalLb = await globalLbRes.json();
  assert.equal(globalLb.myEntry.name, "Mary Kate D.");
  assert.equal(JSON.stringify(globalLb).includes("De La Cruz"), false);
  assert.equal((backing.get("leaderboard:global") || "").includes("De La Cruz"), false);

  const teamLbRes = await workerApp.fetch(
    new Request("https://iq.gowaterpolo.com/api/leaderboard?scope=team", { headers: playerHeaders }),
    env
  );
  const teamLb = await teamLbRes.json();
  assert.equal(teamLb.myEntry.name, "Mary Kate De La Cruz");
});

test("server/index.js PATCH /api/profile handlers & roster routes persist split names", async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "gowaterpoloiq-names-"));
  const { server } = createAppServer({ dbPath: path.join(tmpDir, "store.json") });
  await new Promise((resolve) => server.listen(0, resolve));
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;

  try {
    // Authenticated session PATCH /api/profile (line ~703)
    const login = await fetch(`${base}/api/auth/demo`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ role: "athlete" })
    }).then((r) => r.json());
    const authHeaders = {
      "Content-Type": "application/json",
      Authorization: `Bearer ${login.token}`
    };

    const patchSplit = await fetch(`${base}/api/profile`, {
      method: "PATCH",
      headers: authHeaders,
      body: JSON.stringify({ firstName: "Mary Kate", lastName: "De La Cruz" })
    }).then((r) => r.json());
    assert.equal(patchSplit.user.firstName, "Mary Kate");
    assert.equal(patchSplit.user.lastName, "De La Cruz");
    assert.equal(patchSplit.user.name, "Mary Kate De La Cruz");

    const patchLegacy = await fetch(`${base}/api/profile`, {
      method: "PATCH",
      headers: authHeaders,
      body: JSON.stringify({ name: "Auren Grusd" })
    }).then((r) => r.json());
    assert.equal(patchLegacy.user.firstName, "Auren");
    assert.equal(patchLegacy.user.lastName, "Grusd");
    assert.equal(patchLegacy.user.name, "Auren Grusd");

    // Team add/update player routes in server/index.js
    const addPlayer = await fetch(`${base}/api/coach/teams/team-varsity/players`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ firstName: "Jordan", lastName: "Lee", capNum: "15" })
    }).then((r) => r.json());
    assert.equal(addPlayer.player.firstName, "Jordan");
    assert.equal(addPlayer.player.lastName, "Lee");
    assert.equal(addPlayer.player.name, "Jordan Lee");

    const patchPlayer = await fetch(`${base}/api/coach/teams/team-varsity/players/${addPlayer.player.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Jordan Lee-Smith" })
    }).then((r) => r.json());
    assert.equal(patchPlayer.player.firstName, "Jordan");
    assert.equal(patchPlayer.player.lastName, "Lee-Smith");
    assert.equal(patchPlayer.player.name, "Jordan Lee-Smith");
  } finally {
    server.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
