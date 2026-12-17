import test from "node:test";
import assert from "node:assert/strict";
import workerApp from "../../worker/index.js";
import { invalidateCache } from "../services/workerDataService.js";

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
      },
      async delete(key) {
        backing.delete(key);
      }
    }
  };
}

function createMockR2() {
  const objects = new Map();
  return {
    objects,
    bucket: {
      async put(key, value, opts = {}) {
        const bytes =
          value instanceof Uint8Array
            ? new Uint8Array(value)
            : value instanceof ArrayBuffer
              ? new Uint8Array(value)
              : new TextEncoder().encode(String(value || ""));
        objects.set(key, { bytes, size: bytes.byteLength, httpMetadata: opts.httpMetadata || {} });
        return { key, size: bytes.byteLength };
      },
      async head(key) {
        const entry = objects.get(key);
        return entry ? { key, size: entry.size, httpMetadata: entry.httpMetadata } : null;
      },
      async get(key) {
        const entry = objects.get(key);
        return entry ? { key, size: entry.size, httpMetadata: entry.httpMetadata, body: new Uint8Array(entry.bytes) } : null;
      },
      async delete(key) {
        objects.delete(key);
      }
    }
  };
}

async function signBearerToken({ email, uid, role = "coach", secret }) {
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

test("Team unlink: removing a player clears memberUids, user teamIds/activeTeamId, and revokes team playbook access", async () => {
  const { backing, appStore } = createMockKv();
  const { bucket } = createMockR2();
  const env = {
    APP_ACCESS_KEY: "test-access-key",
    SESSION_SIGNING_SECRET: "unlink-test-signing-secret",
    APP_STORE: appStore,
    FILM_MEDIA: bucket
  };
  invalidateCache();

  const coachToken = await signBearerToken({
    email: "coach.unlink@club.org",
    uid: "uid-coach-unlink",
    role: "coach",
    secret: env.SESSION_SIGNING_SECRET
  });
  const playerToken = await signBearerToken({
    email: "player.unlink@club.org",
    uid: "uid-player-unlink",
    role: "player",
    secret: env.SESSION_SIGNING_SECRET
  });

  // 1) Coach creates a squad
  const createTeamRes = await workerApp.fetch(
    new Request("https://iq.gowaterpolo.com/api/coach/teams", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${coachToken}` },
      body: JSON.stringify({ name: "Sharks 14U", ageGroup: "14U" })
    }),
    env
  );
  assert.equal(createTeamRes.status, 201);
  const { team } = await createTeamRes.json();
  assert.ok(team.id);
  assert.ok(team.joinCode);

  // 2) Player joins via joinCode
  const joinRes = await workerApp.fetch(
    new Request("https://iq.gowaterpolo.com/api/auth/onboard", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${playerToken}` },
      body: JSON.stringify({
        role: "player",
        firstName: "Kai",
        lastName: "Rivera",
        joinCode: team.joinCode,
        capNum: "8"
      })
    }),
    env
  );
  assert.equal(joinRes.status, 201);
  const joinData = await joinRes.json();
  assert.equal(joinData.team.id, team.id);

  // Find roster player id
  const coachTeamsRes = await workerApp.fetch(
    new Request("https://iq.gowaterpolo.com/api/coach/teams", {
      headers: { Authorization: `Bearer ${coachToken}` }
    }),
    env
  );
  const coachTeamsData = await coachTeamsRes.json();
  const createdTeam = coachTeamsData.teams.find((t) => t.id === team.id);
  assert.ok(createdTeam.memberUids.includes("uid-player-unlink"));
  const rosterPlayer = createdTeam.players.find((pl) => pl.uid === "uid-player-unlink");
  assert.ok(rosterPlayer?.id);

  // 3) Coach creates a team-scoped custom play & confirms player can see it
  const savePlayRes = await workerApp.fetch(
    new Request("https://iq.gowaterpolo.com/api/playbook", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${coachToken}` },
      body: JSON.stringify({
        name: "Sharks 14U Secret Trigger",
        category: "6-on-5",
        visibility: "team",
        teamId: team.id,
        assignedTeamIds: [team.id],
        phases: [{ label: "Setup", players: [], passes: [] }]
      })
    }),
    env
  );
  assert.equal(savePlayRes.status, 201);
  const { play: teamPlay } = await savePlayRes.json();

  const playerPbBefore = await workerApp.fetch(
    new Request("https://iq.gowaterpolo.com/api/playbook", {
      headers: { Authorization: `Bearer ${playerToken}` }
    }),
    env
  );
  const pbBeforeData = await playerPbBefore.json();
  assert.ok(pbBeforeData.plays.some((p) => p.id === teamPlay.id));

  // 4) Coach deletes the player from the team
  const delRes = await workerApp.fetch(
    new Request(`https://iq.gowaterpolo.com/api/coach/teams/${encodeURIComponent(team.id)}/players/${encodeURIComponent(rosterPlayer.id)}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${coachToken}` }
    }),
    env
  );
  assert.equal(delRes.status, 200);
  const delData = await delRes.json();
  assert.equal(delData.removedUid, "uid-player-unlink");
  assert.ok(!delData.team.memberUids.includes("uid-player-unlink"), "player uid must be removed from memberUids");
  assert.ok(!delData.team.players.some((pl) => pl.id === rosterPlayer.id), "roster player card must be removed");

  const updatedUser = JSON.parse(backing.get("user:uid-player-unlink"));
  assert.ok(!updatedUser.teamIds.includes(team.id), "teamId must be removed from user teamIds");
  assert.equal(updatedUser.activeTeamId, null, "activeTeamId must clear when removed from only team");

  // 5) Removed player no longer sees the team play
  const playerPbAfter = await workerApp.fetch(
    new Request("https://iq.gowaterpolo.com/api/playbook", {
      headers: { Authorization: `Bearer ${playerToken}` }
    }),
    env
  );
  const pbAfterData = await playerPbAfter.json();
  assert.ok(!pbAfterData.plays.some((p) => p.id === teamPlay.id), "removed player must lose team play access");
});

test("Voice Notes: play voice-note GET enforces visibility for private and team plays while allowing standard plays", async () => {
  const { appStore } = createMockKv();
  const { bucket } = createMockR2();
  const env = {
    APP_ACCESS_KEY: "test-access-key",
    SESSION_SIGNING_SECRET: "vn-rbac-test-secret",
    APP_STORE: appStore,
    FILM_MEDIA: bucket
  };
  invalidateCache();

  const ownerToken = await signBearerToken({
    email: "owner.player@club.org",
    uid: "uid-owner-a",
    role: "player",
    secret: env.SESSION_SIGNING_SECRET
  });
  const outsiderToken = await signBearerToken({
    email: "outsider.player@club.org",
    uid: "uid-outsider-b",
    role: "player",
    secret: env.SESSION_SIGNING_SECRET
  });
  const coachToken = await signBearerToken({
    email: "coach.a@club.org",
    uid: "uid-coach-a",
    role: "coach",
    secret: env.SESSION_SIGNING_SECRET
  });

  const sampleB64 = Buffer.from(new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8])).toString("base64");

  // 1) Owner creates a private personal play + voice note
  const privPlayRes = await workerApp.fetch(
    new Request("https://iq.gowaterpolo.com/api/playbook", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${ownerToken}` },
      body: JSON.stringify({
        name: "My Private Backhand Check",
        category: "Center",
        visibility: "private",
        phases: [{ label: "Setup", players: [], passes: [] }]
      })
    }),
    env
  );
  assert.equal(privPlayRes.status, 201);
  const { play: privPlay } = await privPlayRes.json();

  const postPrivVn = await workerApp.fetch(
    new Request("https://iq.gowaterpolo.com/api/voice-notes", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${ownerToken}` },
      body: JSON.stringify({
        targetType: "play",
        targetId: privPlay.id,
        mimeType: "audio/mp4",
        durationSec: 3.0,
        audioBase64: sampleB64
      })
    }),
    env
  );
  assert.equal(postPrivVn.status, 200);

  // Owner can read private play voice note -> 200; outsider cannot -> 403
  const ownerReadPriv = await workerApp.fetch(
    new Request(`https://iq.gowaterpolo.com/api/voice-notes?targetType=play&targetId=${encodeURIComponent(privPlay.id)}`, {
      headers: { Authorization: `Bearer ${ownerToken}` }
    }),
    env
  );
  assert.equal(ownerReadPriv.status, 200);

  const outsiderReadPriv = await workerApp.fetch(
    new Request(`https://iq.gowaterpolo.com/api/voice-notes?targetType=play&targetId=${encodeURIComponent(privPlay.id)}`, {
      headers: { Authorization: `Bearer ${outsiderToken}` }
    }),
    env
  );
  assert.equal(outsiderReadPriv.status, 403);

  // 2) Coach creates Team A, team play, and voice note on team play
  const teamRes = await workerApp.fetch(
    new Request("https://iq.gowaterpolo.com/api/coach/teams", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${coachToken}` },
      body: JSON.stringify({ name: "Team Alpha" })
    }),
    env
  );
  const { team: teamA } = await teamRes.json();
  await workerApp.fetch(
    new Request("https://iq.gowaterpolo.com/api/auth/onboard", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${ownerToken}` },
      body: JSON.stringify({ role: "player", firstName: "Member", lastName: "One", joinCode: teamA.joinCode })
    }),
    env
  );

  const teamPlayRes = await workerApp.fetch(
    new Request("https://iq.gowaterpolo.com/api/playbook", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${coachToken}` },
      body: JSON.stringify({
        name: "Alpha 6-on-5 Option",
        category: "6-on-5",
        visibility: "team",
        teamId: teamA.id,
        assignedTeamIds: [teamA.id],
        phases: [{ label: "Setup", players: [], passes: [] }]
      })
    }),
    env
  );
  const { play: teamPlay } = await teamPlayRes.json();

  const postTeamVn = await workerApp.fetch(
    new Request("https://iq.gowaterpolo.com/api/voice-notes", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${coachToken}` },
      body: JSON.stringify({
        targetType: "play",
        targetId: teamPlay.id,
        mimeType: "audio/mpeg",
        durationSec: 2.5,
        audioBase64: sampleB64
      })
    }),
    env
  );
  assert.equal(postTeamVn.status, 200);

  // Team member reads -> 200; outsider reads -> 403
  const memberReadTeam = await workerApp.fetch(
    new Request(`https://iq.gowaterpolo.com/api/voice-notes?targetType=play&targetId=${encodeURIComponent(teamPlay.id)}`, {
      headers: { Authorization: `Bearer ${ownerToken}` }
    }),
    env
  );
  assert.equal(memberReadTeam.status, 200);

  const outsiderReadTeam = await workerApp.fetch(
    new Request(`https://iq.gowaterpolo.com/api/voice-notes?targetType=play&targetId=${encodeURIComponent(teamPlay.id)}`, {
      headers: { Authorization: `Bearer ${outsiderToken}` }
    }),
    env
  );
  assert.equal(outsiderReadTeam.status, 403);

  // 3) Standard built-in play voice note remains readable to any signed-in user -> 200
  const postStdVn = await workerApp.fetch(
    new Request("https://iq.gowaterpolo.com/api/voice-notes", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${coachToken}` },
      body: JSON.stringify({
        targetType: "play",
        targetId: "6v5-42-umbrella",
        mimeType: "audio/mpeg",
        durationSec: 2.0,
        audioBase64: sampleB64
      })
    }),
    env
  );
  assert.equal(postStdVn.status, 200);

  const outsiderReadStd = await workerApp.fetch(
    new Request("https://iq.gowaterpolo.com/api/voice-notes?targetType=play&targetId=6v5-42-umbrella", {
      headers: { Authorization: `Bearer ${outsiderToken}` }
    }),
    env
  );
  assert.equal(outsiderReadStd.status, 200);
});
