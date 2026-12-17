import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  invalidateCache,
  sanitizePlaybookCollection
} from "../services/workerDataService.js";
import workerApp from "../../worker/index.js";
import { createAppServer } from "../index.js";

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

function buildSeededEnv() {
  const secret = "playbook-collections-test-secret";
  const teams = [
    {
      id: "team-u12",
      name: "Sharks U12",
      coachUid: "uid-coach-1",
      assistantCoachUids: [],
      memberUids: ["uid-coach-1", "uid-u12-player"],
      players: [{ id: "p-u12", uid: "uid-u12-player", name: "Leo Kim", capNum: "3" }],
      createdAt: 1000
    },
    {
      id: "team-u14",
      name: "Sharks U14",
      coachUid: "uid-coach-1",
      assistantCoachUids: [],
      memberUids: ["uid-coach-1", "uid-u14-player-a", "uid-u14-player-b"],
      players: [
        { id: "p-u14-a", uid: "uid-u14-player-a", name: "Maya Patel", capNum: "7" },
        { id: "p-u14-b", uid: "uid-u14-player-b", name: "Noah Reyes", capNum: "9" }
      ],
      createdAt: 2000
    }
  ];
  const { backing, appStore } = createMockKv({
    teams,
    playbookCollections: [],
    playbookCustomPlays: [],
    "user:uid-coach-1": { uid: "uid-coach-1", name: "Coach Brandon", role: "coach", activeTeamId: "team-u12" },
    "user:uid-u14-player-a": { uid: "uid-u14-player-a", name: "Maya Patel", role: "player", activeTeamId: "team-u14" },
    "user:uid-u14-player-b": { uid: "uid-u14-player-b", name: "Noah Reyes", role: "player", activeTeamId: "team-u14" },
    "user:uid-u12-player": { uid: "uid-u12-player", name: "Leo Kim", role: "player", activeTeamId: "team-u12" }
  });
  const env = {
    APP_ACCESS_KEY: secret,
    SESSION_SIGNING_SECRET: secret,
    APP_STORE: appStore
  };
  invalidateCache();
  return { env, backing, secret };
}

test("sanitizePlaybookCollection trims fields, dedupes IDs, defaults color, and preserves provenance", () => {
  const longName = "  " + "A".repeat(80) + "  ";
  const longAge = "  " + "U14 Boys Varsity Elite Division".repeat(2) + "  ";
  const longDesc = "  " + "D".repeat(300) + "  ";
  const col = sanitizePlaybookCollection(
    {
      id: "pbc-custom-1",
      name: longName,
      ageGroup: longAge,
      description: longDesc,
      color: "",
      assignedTeamIds: ["team-u14", " team-u14 ", "", "team-u12"],
      playIds: ["play-1", "play-2", "play-1", "  "],
      createdAt: 1700000000000
    },
    { uid: "uid-coach-1", email: "coach@club.org" },
    { name: "Coach Brandon" }
  );

  assert.equal(col.id, "pbc-custom-1");
  assert.equal(col.name.length, 64);
  assert.equal(col.ageGroup.length, 24);
  assert.equal(col.description.length, 240);
  assert.ok(col.color && col.color.length > 0);
  assert.equal(col.coachUid, "uid-coach-1");
  assert.equal(col.coachName, "Coach Brandon");
  assert.deepEqual(col.assignedTeamIds, ["team-u14", "team-u12"]);
  assert.deepEqual(col.playIds, ["play-1", "play-2"]);
  assert.equal(col.createdAt, 1700000000000);
  assert.ok(col.updatedAt >= 1700000000000);
});

test("Coach creates multi-team PlaybookCollections and team-u14 player sees only U14 Offense & its coach plays", async () => {
  const { env, secret } = buildSeededEnv();
  const coachToken = await signBearerToken({ email: "coach@club.org", uid: "uid-coach-1", role: "coach", secret });
  const u14PlayerToken = await signBearerToken({ email: "maya@club.org", uid: "uid-u14-player-a", role: "player", secret });

  const coachHeaders = { "Content-Type": "application/json", Authorization: `Bearer ${coachToken}` };
  const u14Headers = { "Content-Type": "application/json", Authorization: `Bearer ${u14PlayerToken}` };

  // Coach creates U12 Fundamentals (assigned to team-u12)
  const u12Res = await workerApp.fetch(
    new Request("https://iq.gowaterpolo.com/api/playbook/collections", {
      method: "POST",
      headers: coachHeaders,
      body: JSON.stringify({
        name: "U12 Fundamentals",
        ageGroup: "12U",
        description: "Core spacing and dry passes",
        color: "#0284c7",
        assignedTeamIds: ["team-u12"]
      })
    }),
    env
  );
  assert.equal(u12Res.status, 201);
  const u12Json = await u12Res.json();
  assert.equal(u12Json.ok, true);
  assert.equal(u12Json.collection.name, "U12 Fundamentals");
  assert.deepEqual(u12Json.collection.assignedTeamIds, ["team-u12"]);

  // Coach creates U14 Offense (assigned to team-u14)
  const u14Res = await workerApp.fetch(
    new Request("https://iq.gowaterpolo.com/api/playbook/collections", {
      method: "POST",
      headers: coachHeaders,
      body: JSON.stringify({
        name: "U14 Offense",
        ageGroup: "14U",
        description: "6-on-5 and perimeter drives",
        color: "#f97316",
        assignedTeamIds: ["team-u14"]
      })
    }),
    env
  );
  assert.equal(u14Res.status, 201);
  const u14Json = await u14Res.json();
  assert.equal(u14Json.ok, true);
  assert.equal(u14Json.collection.name, "U14 Offense");

  // Coach saves one play into U12 Fundamentals and one play into U14 Offense
  const u12PlayRes = await workerApp.fetch(
    new Request("https://iq.gowaterpolo.com/api/playbook", {
      method: "POST",
      headers: coachHeaders,
      body: JSON.stringify({
        teamCallName: "U12 Basic Arc",
        traditionalName: "12U Perimeter Pass",
        teamId: "team-u12",
        playbookIds: [u12Json.collection.id]
      })
    }),
    env
  );
  assert.equal(u12PlayRes.status, 201);
  const { play: u12Play } = await u12PlayRes.json();

  const u14PlayRes = await workerApp.fetch(
    new Request("https://iq.gowaterpolo.com/api/playbook", {
      method: "POST",
      headers: coachHeaders,
      body: JSON.stringify({
        teamCallName: "U14 Hammer",
        traditionalName: "4-2 Weak Post",
        playbookIds: [u14Json.collection.id]
      })
    }),
    env
  );
  assert.equal(u14PlayRes.status, 201);
  const { play: u14Play } = await u14PlayRes.json();
  assert.equal(u14Play.authorRole, "coach");
  assert.equal(u14Play.ownerUid, "uid-coach-1");

  // Player on team-u14 calls GET /api/playbook
  const playerPbRes = await workerApp.fetch(
    new Request("https://iq.gowaterpolo.com/api/playbook", {
      method: "GET",
      headers: u14Headers
    }),
    env
  );
  assert.equal(playerPbRes.status, 200);
  const playerPb = await playerPbRes.json();
  const colNames = playerPb.collections.map((c) => c.name);
  assert.deepEqual(colNames, ["U14 Offense"]);
  assert.equal(colNames.includes("U12 Fundamentals"), false);

  const playIds = playerPb.plays.map((p) => p.id);
  assert.equal(playIds.includes(u14Play.id), true, "team-u14 player must see U14 Offense coach play");
  assert.equal(playIds.includes(u12Play.id), false, "team-u14 player must NOT see U12 Fundamentals coach play");

  // Player cannot assign a collection to team-u14 (403)
  const forbiddenColRes = await workerApp.fetch(
    new Request("https://iq.gowaterpolo.com/api/playbook/collections", {
      method: "POST",
      headers: u14Headers,
      body: JSON.stringify({ name: "Rogue Playbook", assignedTeamIds: ["team-u14"] })
    }),
    env
  );
  assert.equal(forbiddenColRes.status, 403);
});

test("Player personal plays (visibility: private, authorRole: player) are private to owner and hidden from teammates", async () => {
  const { env, secret } = buildSeededEnv();
  const playerAToken = await signBearerToken({ email: "maya@club.org", uid: "uid-u14-player-a", role: "player", secret });
  const playerBToken = await signBearerToken({ email: "noah@club.org", uid: "uid-u14-player-b", role: "player", secret });

  const playerAHeaders = { "Content-Type": "application/json", Authorization: `Bearer ${playerAToken}` };
  const playerBHeaders = { "Content-Type": "application/json", Authorization: `Bearer ${playerBToken}` };

  // Player A cannot publish a team play (403)
  const teamAttemptRes = await workerApp.fetch(
    new Request("https://iq.gowaterpolo.com/api/playbook", {
      method: "POST",
      headers: playerAHeaders,
      body: JSON.stringify({
        teamCallName: "Unauthorized Team Play",
        teamId: "team-u14",
        visibility: "team"
      })
    }),
    env
  );
  assert.equal(teamAttemptRes.status, 403);

  // Player A saves a personal play (visibility: private, authorRole: player)
  const personalRes = await workerApp.fetch(
    new Request("https://iq.gowaterpolo.com/api/playbook", {
      method: "POST",
      headers: playerAHeaders,
      body: JSON.stringify({
        teamCallName: "Maya Backhand Lob",
        traditionalName: "Personal 1-Spot Read",
        visibility: "private",
        authorRole: "player",
        teamId: "team-u14"
      })
    }),
    env
  );
  assert.equal(personalRes.status, 201);
  const { play: personalPlay } = await personalRes.json();
  assert.equal(personalPlay.visibility, "private");
  assert.equal(personalPlay.authorRole, "player");
  assert.equal(personalPlay.ownerUid, "uid-u14-player-a");
  assert.equal(personalPlay.authorName, "Maya Patel");

  // Player A sees their own personal play
  const aPbRes = await workerApp.fetch(
    new Request("https://iq.gowaterpolo.com/api/playbook", { method: "GET", headers: playerAHeaders }),
    env
  );
  const aPb = await aPbRes.json();
  assert.equal(aPb.plays.some((p) => p.id === personalPlay.id), true);

  // Teammate Player B on team-u14 does NOT see Player A's personal play
  const bPbRes = await workerApp.fetch(
    new Request("https://iq.gowaterpolo.com/api/playbook", { method: "GET", headers: playerBHeaders }),
    env
  );
  const bPb = await bPbRes.json();
  assert.equal(bPb.plays.some((p) => p.id === personalPlay.id), false);
});

test("POST /api/playbook persists filmLink and auto-appends new play ID into owned playbookIds collections", async () => {
  const { env, secret } = buildSeededEnv();
  const coachToken = await signBearerToken({ email: "coach@club.org", uid: "uid-coach-1", role: "coach", secret });
  const coachHeaders = { "Content-Type": "application/json", Authorization: `Bearer ${coachToken}` };

  // Create two collections owned by the coach
  const col1Res = await workerApp.fetch(
    new Request("https://iq.gowaterpolo.com/api/playbook/collections", {
      method: "POST",
      headers: coachHeaders,
      body: JSON.stringify({ name: "U14 Offense", assignedTeamIds: ["team-u14"] })
    }),
    env
  );
  const { collection: col1 } = await col1Res.json();

  const col2Res = await workerApp.fetch(
    new Request("https://iq.gowaterpolo.com/api/playbook/collections", {
      method: "POST",
      headers: coachHeaders,
      body: JSON.stringify({ name: "Tournament Specials", assignedTeamIds: ["team-u14", "team-u12"] })
    }),
    env
  );
  const { collection: col2 } = await col2Res.json();

  // Save a play with filmLink + playbookIds pointing to both collections
  const playRes = await workerApp.fetch(
    new Request("https://iq.gowaterpolo.com/api/playbook", {
      method: "POST",
      headers: coachHeaders,
      body: JSON.stringify({
        teamCallName: "Skip Fire",
        traditionalName: "6-on-5 Weak Wing Skip",
        playbookIds: [col1.id, col2.id],
        filmLink: {
          videoId: "dQw4w9WgXcQ",
          youtubeUrl: "https://youtu.be/dQw4w9WgXcQ?t=42",
          title: "Q3 Man-Up Skip Goal",
          timestampSec: 42
        }
      })
    }),
    env
  );
  assert.equal(playRes.status, 201);
  const { play } = await playRes.json();
  assert.deepEqual(play.filmLink, {
    videoId: "dQw4w9WgXcQ",
    youtubeUrl: "https://youtu.be/dQw4w9WgXcQ?t=42",
    title: "Q3 Man-Up Skip Goal",
    timestampSec: 42
  });
  assert.deepEqual(play.playbookIds, [col1.id, col2.id]);

  // Verify GET /api/playbook returns persisted filmLink and both collections contain play.id
  const pbRes = await workerApp.fetch(
    new Request("https://iq.gowaterpolo.com/api/playbook", { method: "GET", headers: coachHeaders }),
    env
  );
  const pb = await pbRes.json();
  const savedPlay = pb.plays.find((p) => p.id === play.id);
  assert.ok(savedPlay, "created play must be returned by GET /api/playbook");
  assert.deepEqual(savedPlay.filmLink, {
    videoId: "dQw4w9WgXcQ",
    youtubeUrl: "https://youtu.be/dQw4w9WgXcQ?t=42",
    title: "Q3 Man-Up Skip Goal",
    timestampSec: 42
  });

  const updatedCol1 = pb.collections.find((c) => c.id === col1.id);
  const updatedCol2 = pb.collections.find((c) => c.id === col2.id);
  assert.equal(updatedCol1.playIds.includes(play.id), true);
  assert.equal(updatedCol2.playIds.includes(play.id), true);
});

test("DELETE /api/playbook/collections/:id verifies ownership and removes collection cleanly", async () => {
  const { env, secret } = buildSeededEnv();
  const coachToken = await signBearerToken({ email: "coach@club.org", uid: "uid-coach-1", role: "coach", secret });
  const playerToken = await signBearerToken({ email: "maya@club.org", uid: "uid-u14-player-a", role: "player", secret });
  const coachHeaders = { "Content-Type": "application/json", Authorization: `Bearer ${coachToken}` };
  const playerHeaders = { "Content-Type": "application/json", Authorization: `Bearer ${playerToken}` };

  const createRes = await workerApp.fetch(
    new Request("https://iq.gowaterpolo.com/api/playbook/collections", {
      method: "POST",
      headers: coachHeaders,
      body: JSON.stringify({ name: "Temporary Scrimmage Pack", assignedTeamIds: ["team-u14"] })
    }),
    env
  );
  assert.equal(createRes.status, 201);
  const { collection } = await createRes.json();

  // Non-owner player cannot delete coach's collection (403)
  const forbiddenDel = await workerApp.fetch(
    new Request(`https://iq.gowaterpolo.com/api/playbook/collections/${encodeURIComponent(collection.id)}`, {
      method: "DELETE",
      headers: playerHeaders
    }),
    env
  );
  assert.equal(forbiddenDel.status, 403);

  // Coach owner deletes collection cleanly
  const delRes = await workerApp.fetch(
    new Request(`https://iq.gowaterpolo.com/api/playbook/collections/${encodeURIComponent(collection.id)}`, {
      method: "DELETE",
      headers: coachHeaders
    }),
    env
  );
  assert.equal(delRes.status, 200);
  const delJson = await delRes.json();
  assert.equal(delJson.ok, true);
  assert.equal(delJson.collections.some((c) => c.id === collection.id), false);

  // Confirm GET /api/playbook no longer returns deleted collection
  const pbRes = await workerApp.fetch(
    new Request("https://iq.gowaterpolo.com/api/playbook", { method: "GET", headers: coachHeaders }),
    env
  );
  const pb = await pbRes.json();
  assert.equal(pb.collections.some((c) => c.id === collection.id), false);
});

test("Local Node server (/api/playbook & /api/playbook/collections) maintains parity with Worker", async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "gwp-pbc-"));
  const dbPath = path.join(tmpDir, "store.json");
  const { server } = createAppServer({ dbPath, port: 0 });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const addr = server.address();
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  try {
    // Create collection
    const colRes = await fetch(`${baseUrl}/api/playbook/collections`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "U14 Offense",
        ageGroup: "14U",
        assignedTeamIds: ["team-u14"]
      })
    });
    assert.equal(colRes.status, 201);
    const { collection } = await colRes.json();
    assert.equal(collection.name, "U14 Offense");

    // Save play with filmLink + playbookIds
    const playRes = await fetch(`${baseUrl}/api/playbook`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        teamCallName: "Local Skip",
        playbookIds: [collection.id],
        filmLink: {
          videoId: "abc123xyz",
          youtubeUrl: "https://youtu.be/abc123xyz?t=15",
          title: "Clip 1",
          timestampSec: 15
        }
      })
    });
    assert.equal(playRes.status, 201);
    const { play } = await playRes.json();
    assert.equal(play.filmLink.videoId, "abc123xyz");
    assert.equal(play.filmLink.timestampSec, 15);

    // GET /api/playbook includes collections with play.id appended
    const getRes = await fetch(`${baseUrl}/api/playbook`);
    assert.equal(getRes.status, 200);
    const pb = await getRes.json();
    const matchedCol = pb.collections.find((c) => c.id === collection.id);
    assert.ok(matchedCol);
    assert.equal(matchedCol.playIds.includes(play.id), true);

    // DELETE /api/playbook/collections/:id
    const delRes = await fetch(`${baseUrl}/api/playbook/collections/${encodeURIComponent(collection.id)}`, {
      method: "DELETE"
    });
    assert.equal(delRes.status, 200);
    const delJson = await delRes.json();
    assert.equal(delJson.collections.some((c) => c.id === collection.id), false);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
