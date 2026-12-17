import test from "node:test";
import assert from "node:assert/strict";
import workerApp from "../../worker/index.js";
import { invalidateCache } from "../services/workerDataService.js";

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
      },
      async list({ prefix = "" } = {}) {
        const keys = [];
        for (const k of backing.keys()) {
          if (!prefix || k.startsWith(prefix)) keys.push({ name: k });
        }
        return { keys };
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
      async get(key, opts = {}) {
        const entry = objects.get(key);
        if (!entry) return null;
        let slice = entry.bytes;
        if (opts?.range && Number.isFinite(opts.range.offset) && Number.isFinite(opts.range.length)) {
          slice = entry.bytes.subarray(opts.range.offset, opts.range.offset + opts.range.length);
        }
        return { key, size: entry.size, httpMetadata: entry.httpMetadata, body: new Uint8Array(slice) };
      },
      async delete(key) {
        objects.delete(key);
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

function buildTestEnv() {
  const secret = "comms-access-test-secret";
  const teams = [
    {
      id: "team-sharks",
      name: "Sharks 16U Girls",
      coachUid: "uid-coach-1",
      coachName: "Coach Brandon",
      assistantCoachUids: ["uid-asst-coach"],
      memberUids: ["uid-coach-1", "uid-asst-coach", "uid-maya", "uid-noah"],
      players: [
        { id: "pl-maya", uid: "uid-maya", name: "Maya Reyes", firstName: "Maya", lastName: "Reyes", capNum: "4" },
        { id: "pl-noah", uid: "uid-noah", name: "Noah Reyes", firstName: "Noah", lastName: "Reyes", capNum: "9" }
      ],
      createdAt: 1000
    },
    {
      id: "team-other",
      name: "Rivals 18U",
      coachUid: "uid-coach-other",
      coachName: "Coach Other",
      assistantCoachUids: [],
      memberUids: ["uid-coach-other", "uid-outsider"],
      players: [{ id: "pl-out", uid: "uid-outsider", name: "Sam Outside", capNum: "2" }],
      createdAt: 1200
    }
  ];
  const { backing, appStore } = createMockKv({
    teams,
    playbookCollections: [],
    playbookCustomPlays: [],
    "user:uid-coach-1": { uid: "uid-coach-1", name: "Coach Brandon", role: "coach", activeTeamId: "team-sharks", teamIds: ["team-sharks"] },
    "user:uid-asst-coach": { uid: "uid-asst-coach", name: "Coach Riley", role: "coach", activeTeamId: "team-sharks", teamIds: ["team-sharks"] },
    "user:uid-maya": { uid: "uid-maya", name: "Maya Reyes", capNum: "4", role: "player", activeTeamId: "team-sharks", teamIds: ["team-sharks"] },
    "user:uid-noah": { uid: "uid-noah", name: "Noah Reyes", capNum: "9", role: "player", activeTeamId: "team-sharks", teamIds: ["team-sharks"] },
    "user:uid-outsider": { uid: "uid-outsider", name: "Sam Outside", capNum: "2", role: "player", activeTeamId: "team-other", teamIds: ["team-other"] }
  });
  const r2 = createMockR2();
  const env = {
    APP_STORE: appStore,
    FILM_MEDIA: r2.bucket,
    SESSION_SIGNING_SECRET: secret,
    ADMIN_EMAILS: "coach@example.com",
    ALLOWED_BETA_EMAILS: "coach@example.com,assistant@example.com,maya@example.com,noah@example.com,outsider@example.com"
  };
  return { env, backing, r2, secret };
}

test("Coach shares play & playbook (generating player notifications), restricts/revokes player access, and deletes play", async () => {
  invalidateCache();
  const { env, secret } = buildTestEnv();
  const coachToken = await signBearerToken({ email: "coach@example.com", uid: "uid-coach-1", role: "coach", secret });
  const asstCoachToken = await signBearerToken({ email: "assistant@example.com", uid: "uid-asst-coach", role: "coach", secret });
  const mayaToken = await signBearerToken({ email: "maya@example.com", uid: "uid-maya", role: "player", secret });
  const noahToken = await signBearerToken({ email: "noah@example.com", uid: "uid-noah", role: "player", secret });

  // 1. Coach creates a team collection assigned to team-sharks -> notifies both Maya and Noah
  const colRes = await workerApp.fetch(
    new Request("https://iq.gowaterpolo.com/api/playbook/collections", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${coachToken}` },
      body: JSON.stringify({
        id: "col-u16-off",
        name: "16U Girls Offense",
        assignedTeamIds: ["team-sharks"],
        playIds: []
      })
    }),
    env
  );
  assert.equal(colRes.status, 201);

  // 2. Coach saves a custom play assigned to team-sharks & col-u16-off
  const playRes = await workerApp.fetch(
    new Request("https://iq.gowaterpolo.com/api/playbook", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${coachToken}` },
      body: JSON.stringify({
        id: "pb-custom-skip",
        teamCallName: "4-2 Weak Skip",
        traditionalName: "4-2 Weak Skip",
        category: "6-on-5 Powerplay",
        visibility: "team",
        assignedTeamIds: ["team-sharks"],
        playbookIds: ["col-u16-off"],
        overview: "Swing 1-4-5-6 then skip to weak post."
      })
    }),
    env
  );
  assert.equal(playRes.status, 201);

  // Both Maya and Noah should see the play & two notifications (playbook_shared + play_shared)
  const mayaNotifs1 = await (
    await workerApp.fetch(
      new Request("https://iq.gowaterpolo.com/api/notifications", {
        headers: { Authorization: `Bearer ${mayaToken}` }
      }),
      env
    )
  ).json();
  assert.equal(mayaNotifs1.unreadCount, 2);
  assert.ok(mayaNotifs1.notifications.some((n) => n.type === "playbook_shared" && n.targetId === "col-u16-off"));
  assert.ok(mayaNotifs1.notifications.some((n) => n.type === "play_shared" && n.targetId === "pb-custom-skip"));

  // Mark Maya notifications read
  const readRes = await (
    await workerApp.fetch(
      new Request("https://iq.gowaterpolo.com/api/notifications/read", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${mayaToken}` },
        body: JSON.stringify({ all: true })
      }),
      env
    )
  ).json();
  assert.equal(readRes.unreadCount, 0);

  // 3. Coach revokes Noah's access to pb-custom-skip while keeping Maya allowed
  const revokeRes = await workerApp.fetch(
    new Request("https://iq.gowaterpolo.com/api/playbook/pb-custom-skip/access", {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${coachToken}` },
      body: JSON.stringify({
        visibility: "team",
        assignedTeamIds: ["team-sharks"],
        playbookIds: ["col-u16-off"],
        revokedPlayerUids: ["uid-noah"]
      })
    }),
    env
  );
  assert.equal(revokeRes.status, 200);

  const [mayaPb, noahPb, coachPb] = await Promise.all([
    (await workerApp.fetch(new Request("https://iq.gowaterpolo.com/api/playbook", { headers: { Authorization: `Bearer ${mayaToken}` } }), env)).json(),
    (await workerApp.fetch(new Request("https://iq.gowaterpolo.com/api/playbook", { headers: { Authorization: `Bearer ${noahToken}` } }), env)).json(),
    (await workerApp.fetch(new Request("https://iq.gowaterpolo.com/api/playbook", { headers: { Authorization: `Bearer ${coachToken}` } }), env)).json()
  ]);

  assert.ok(mayaPb.plays.some((p) => p.id === "pb-custom-skip"), "Maya should still see play");
  assert.ok(!noahPb.plays.some((p) => p.id === "pb-custom-skip"), "Revoked Noah must NOT see play");
  assert.ok(coachPb.plays.some((p) => p.id === "pb-custom-skip"), "Coach still sees play");

  // 4. Coach unshares play completely (visibility: private) -> removes from Maya too and removes from collection playIds
  const unshareRes = await workerApp.fetch(
    new Request("https://iq.gowaterpolo.com/api/playbook/pb-custom-skip/access", {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${coachToken}` },
      body: JSON.stringify({
        visibility: "private",
        assignedTeamIds: [],
        playbookIds: []
      })
    }),
    env
  );
  assert.equal(unshareRes.status, 200);

  const mayaPbAfterUnshare = await (
    await workerApp.fetch(new Request("https://iq.gowaterpolo.com/api/playbook", { headers: { Authorization: `Bearer ${mayaToken}` } }), env)
  ).json();
  assert.ok(!mayaPbAfterUnshare.plays.some((p) => p.id === "pb-custom-skip"), "Unshared play hidden from Maya");

  // 5. Coach permanently deletes custom play
  const delRes = await workerApp.fetch(
    new Request("https://iq.gowaterpolo.com/api/playbook/pb-custom-skip", {
      method: "DELETE",
      headers: { Authorization: `Bearer ${coachToken}` }
    }),
    env
  );
  assert.equal(delRes.status, 200);

  const coachPbAfterDelete = await (
    await workerApp.fetch(new Request("https://iq.gowaterpolo.com/api/playbook", { headers: { Authorization: `Bearer ${coachToken}` } }), env)
  ).json();
  assert.ok(!coachPbAfterDelete.plays.some((p) => p.id === "pb-custom-skip"));
});

test("Coach <-> Player messaging supports broadcasts, selected groups, direct questions with linked play/film, R2 voice notes, and ACLs", async () => {
  invalidateCache();
  const { env, secret } = buildTestEnv();
  const coachToken = await signBearerToken({ email: "coach@example.com", uid: "uid-coach-1", role: "coach", secret });
  const asstCoachToken = await signBearerToken({ email: "assistant@example.com", uid: "uid-asst-coach", role: "coach", secret });
  const mayaToken = await signBearerToken({ email: "maya@example.com", uid: "uid-maya", role: "player", secret });
  const noahToken = await signBearerToken({ email: "noah@example.com", uid: "uid-noah", role: "player", secret });
  const outsiderToken = await signBearerToken({ email: "outsider@example.com", uid: "uid-outsider", role: "player", secret });

  // 1. Player records a voice note (targetType: "message") to ask Coach about a Film Clip
  const fakeAudio = Buffer.from("OggS-mock-player-question-voice-bytes").toString("base64");
  const voiceUpRes = await workerApp.fetch(
    new Request("https://iq.gowaterpolo.com/api/voice-notes", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${mayaToken}` },
      body: JSON.stringify({
        targetType: "message",
        targetId: "draft-msg-maya-1",
        mimeType: "audio/webm",
        durationSec: 4.5,
        audioBase64: fakeAudio
      })
    }),
    env
  );
  assert.equal(voiceUpRes.status, 200);
  const voiceUpJson = await voiceUpRes.json();
  assert.equal(voiceUpJson.voiceNote.targetType, "message");
  const voiceNoteId = voiceUpJson.voiceNote.id;

  // 2. Player starts direct question to Coach linking Film video @ 42s + Voice Note
  const playerAskRes = await workerApp.fetch(
    new Request("https://iq.gowaterpolo.com/api/messages/threads", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${mayaToken}` },
      body: JSON.stringify({
        teamId: "team-sharks",
        kind: "direct",
        text: "Coach, should I drive inside on this clip?",
        voiceNoteId,
        attachment: {
          kind: "film",
          targetId: "u16-newport-vid",
          title: "LJU U16 Girls vs Newport",
          timestampSec: 42
        }
      })
    }),
    env
  );
  assert.equal(playerAskRes.status, 201);
  const askData = await playerAskRes.json();
  assert.equal(askData.thread.kind, "direct");
  assert.equal(askData.message.attachment.kind, "film");
  assert.equal(askData.message.attachment.timestampSec, 42);
  assert.ok(askData.message.voiceNote.audioUrl.includes(`/api/voice-notes/${encodeURIComponent(voiceNoteId)}/audio`));

  // Verify signed R2 audio streams cleanly
  const audioFetchRes = await workerApp.fetch(
    new Request(`https://iq.gowaterpolo.com${askData.message.voiceNote.audioUrl}`),
    env
  );
  assert.equal(audioFetchRes.status, 200);

  // Coach should receive player_question notification + unread thread
  const [coachNotifs, coachInbox] = await Promise.all([
    (await workerApp.fetch(new Request("https://iq.gowaterpolo.com/api/notifications", { headers: { Authorization: `Bearer ${coachToken}` } }), env)).json(),
    (await workerApp.fetch(new Request("https://iq.gowaterpolo.com/api/messages/inbox", { headers: { Authorization: `Bearer ${coachToken}` } }), env)).json()
  ]);
  assert.equal(coachNotifs.unreadCount, 1);
  assert.equal(coachNotifs.notifications[0].type, "player_question");
  assert.equal(coachInbox.unreadThreads, 1);

  // Outsider player & Noah cannot read Maya's 1-on-1 direct thread
  const outsiderRead = await workerApp.fetch(
    new Request(`https://iq.gowaterpolo.com/api/messages/threads/${encodeURIComponent(askData.thread.id)}`, {
      headers: { Authorization: `Bearer ${outsiderToken}` }
    }),
    env
  );
  assert.equal(outsiderRead.status, 403);

  const noahRead = await workerApp.fetch(
    new Request(`https://iq.gowaterpolo.com/api/messages/threads/${encodeURIComponent(askData.thread.id)}`, {
      headers: { Authorization: `Bearer ${noahToken}` }
    }),
    env
  );
  assert.equal(noahRead.status, 403);

  // 3. Coach creates Broadcast to Entire Roster linking a Playbook Play
  const broadcastRes = await workerApp.fetch(
    new Request("https://iq.gowaterpolo.com/api/messages/threads", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${coachToken}` },
      body: JSON.stringify({
        teamId: "team-sharks",
        kind: "broadcast",
        text: "Review 4-2 Weak Post Skip before Thursday scrimmage!",
        attachment: {
          kind: "play",
          targetId: "pb-42-weak-post",
          title: "4-2 Weak Post Skip",
          subtitle: "6-on-5 Powerplay"
        }
      })
    }),
    env
  );
  assert.equal(broadcastRes.status, 201);

  // Both Noah and Maya see the broadcast thread
  const noahInbox = await (
    await workerApp.fetch(new Request("https://iq.gowaterpolo.com/api/messages/inbox", { headers: { Authorization: `Bearer ${noahToken}` } }), env)
  ).json();
  assert.equal(noahInbox.threads.length, 1);
  assert.equal(noahInbox.threads[0].kind, "broadcast");
  assert.equal(noahInbox.threads[0].unread, true);

  // 4. Broadcast is continuous (second broadcast call reuses same team channel)
  const broadcastData1 = await broadcastRes.json();
  const broadcastRes2 = await workerApp.fetch(
    new Request("https://iq.gowaterpolo.com/api/messages/threads", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${coachToken}` },
      body: JSON.stringify({
        teamId: "team-sharks",
        kind: "broadcast",
        text: "Updated film timestamps attached too."
      })
    }),
    env
  );
  assert.equal(broadcastRes2.status, 200);
  const broadcastData2 = await broadcastRes2.json();
  assert.equal(broadcastData2.reused, true);
  assert.equal(broadcastData2.thread.id, broadcastData1.thread.id);

  // 5. Players can DM teammates directly AND Coach does not see private player-to-player DMs
  const mayaToNoahDmRes = await workerApp.fetch(
    new Request("https://iq.gowaterpolo.com/api/messages/threads", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${mayaToken}` },
      body: JSON.stringify({
        teamId: "team-sharks",
        kind: "direct",
        targetPlayerUid: "uid-noah",
        text: "Noah, watch my post screen at 2M?"
      })
    }),
    env
  );
  assert.equal(mayaToNoahDmRes.status, 201);
  const mayaNoahDm = await mayaToNoahDmRes.json();
  assert.equal(mayaNoahDm.thread.kind, "direct");
  assert.ok(!mayaNoahDm.thread.participantUids.includes("uid-coach-1"));

  // Re-opening Maya <-> Noah DM reuses the same continuous thread
  const mayaToNoahDmRes2 = await workerApp.fetch(
    new Request("https://iq.gowaterpolo.com/api/messages/threads", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${noahToken}` },
      body: JSON.stringify({
        teamId: "team-sharks",
        kind: "direct",
        targetPlayerUid: "uid-maya",
        text: "Got it, setting early!"
      })
    }),
    env
  );
  assert.equal(mayaToNoahDmRes2.status, 200);
  const mayaNoahDm2 = await mayaToNoahDmRes2.json();
  assert.equal(mayaNoahDm2.reused, true);
  assert.equal(mayaNoahDm2.thread.id, mayaNoahDm.thread.id);

  // Non-admin team coach cannot read Maya<->Noah private DM (403) and it doesn't appear in their inbox
  const asstReadPlayerDm = await workerApp.fetch(
    new Request(`https://iq.gowaterpolo.com/api/messages/threads/${encodeURIComponent(mayaNoahDm.thread.id)}`, {
      headers: { Authorization: `Bearer ${asstCoachToken}` }
    }),
    env
  );
  assert.equal(asstReadPlayerDm.status, 403);

  // 6. Players can create continuous group threads (and separate named topics for the same group)
  const playerGroupRes1 = await workerApp.fetch(
    new Request("https://iq.gowaterpolo.com/api/messages/threads", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${mayaToken}` },
      body: JSON.stringify({
        teamId: "team-sharks",
        kind: "group",
        recipientUids: ["uid-noah"],
        includeCoach: true,
        text: "Coach + wing unit huddle!"
      })
    }),
    env
  );
  assert.equal(playerGroupRes1.status, 201);
  const groupData1 = await playerGroupRes1.json();
  assert.equal(groupData1.thread.kind, "group");
  assert.ok(groupData1.thread.participantUids.includes("uid-coach-1"));

  // Same participants + no custom title => continuous thread reuse
  const playerGroupRes2 = await workerApp.fetch(
    new Request("https://iq.gowaterpolo.com/api/messages/threads", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${coachToken}` },
      body: JSON.stringify({
        teamId: "team-sharks",
        kind: "group",
        recipientUids: ["uid-maya", "uid-noah"],
        text: "Checking back into this same unit thread."
      })
    }),
    env
  );
  assert.equal(playerGroupRes2.status, 200);
  const groupData2 = await playerGroupRes2.json();
  assert.equal(groupData2.reused, true);
  assert.equal(groupData2.thread.id, groupData1.thread.id);

  // Custom topic title with same grouping => distinct topic thread
  const topicGroupRes = await workerApp.fetch(
    new Request("https://iq.gowaterpolo.com/api/messages/threads", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${mayaToken}` },
      body: JSON.stringify({
        teamId: "team-sharks",
        kind: "group",
        title: "Newport Prep",
        recipientUids: ["uid-noah"],
        includeCoach: true,
        text: "Separate topic for Saturday's game."
      })
    }),
    env
  );
  assert.equal(topicGroupRes.status, 201);
  const topicData = await topicGroupRes.json();
  assert.notEqual(topicData.thread.id, groupData1.thread.id);

  // Noah should receive notifications for Maya's DM & Coach broadcast
  const noahNotifs = await (
    await workerApp.fetch(new Request("https://iq.gowaterpolo.com/api/notifications", { headers: { Authorization: `Bearer ${noahToken}` } }), env)
  ).json();
  assert.ok(noahNotifs.notifications.length >= 2);
});

test("Beta testers auto-sync into team-beta-testers so every beta tester (including Web cookie + X-GWP-App-Key sessions) can chat 1-on-1, in groups, and broadcast", async () => {
  invalidateCache();
  const secret = "beta-chat-sync-secret";
  const { appStore } = createMockKv({
    teams: [],
    "user:uid-brandon": {
      uid: "uid-brandon",
      email: "bgrusd@gmail.com",
      name: "Brandon Grusd",
      firstName: "Brandon",
      lastName: "Grusd",
      role: "admin",
      capNum: "1"
    },
    "user:uid-auren": {
      uid: "uid-auren",
      email: "auren@grusd.com",
      name: "Auren Grusd",
      firstName: "Auren",
      lastName: "Grusd",
      role: "player",
      capNum: "5"
    },
    "user:uid-asher": {
      uid: "uid-asher",
      email: "asher@grusd.com",
      name: "Asher Grusd",
      firstName: "Asher",
      lastName: "Grusd",
      role: "tester",
      capNum: "7"
    }
  });
  const r2 = createMockR2();
  const env = {
    APP_STORE: appStore,
    FILM_MEDIA: r2.bucket,
    APP_ACCESS_KEY: "compiled-web-app-key",
    SESSION_SIGNING_SECRET: secret,
    ADMIN_EMAILS: "bgrusd@gmail.com",
    ALLOWED_BETA_EMAILS: "bgrusd@gmail.com,auren@grusd.com,jegrusd@gmail.com,asher@grusd.com"
  };

  const aurenSession = await signBearerToken({ email: "auren@grusd.com", uid: "uid-auren", role: "tester", secret });
  const asherToken = await signBearerToken({ email: "asher@grusd.com", uid: "uid-asher", role: "tester", secret });

  // 1) Web cookie MUST take priority over compiled X-GWP-App-Key fallback!
  const authMeRes = await workerApp.fetch(
    new Request("https://iq.gowaterpolo.com/api/auth/me", {
      headers: {
        "X-GWP-App-Key": "compiled-web-app-key",
        Cookie: `gwp_session=${aurenSession}`
      }
    }),
    env
  );
  assert.equal(authMeRes.status, 200);
  const authMe = await authMeRes.json();
  assert.equal(authMe.uid, "uid-auren");
  assert.equal(authMe.email, "auren@grusd.com");

  // 2) Inbox automatically includes team-beta-testers with all signed-in beta testers + pendingBetaEmails
  const aurenInboxRes = await workerApp.fetch(
    new Request("https://iq.gowaterpolo.com/api/messages/inbox", {
      headers: {
        "X-GWP-App-Key": "compiled-web-app-key",
        Cookie: `gwp_session=${aurenSession}`
      }
    }),
    env
  );
  assert.equal(aurenInboxRes.status, 200);
  const aurenInbox = await aurenInboxRes.json();
  const betaTeam = aurenInbox.teams.find((t) => t.id === "team-beta-testers");
  assert.ok(betaTeam, "team-beta-testers should be present for every beta tester");
  assert.equal(betaTeam.isBetaTestTeam, true);
  assert.ok(betaTeam.memberUids.includes("uid-brandon"));
  assert.ok(betaTeam.memberUids.includes("uid-auren"));
  assert.ok(betaTeam.memberUids.includes("uid-asher"));
  assert.deepEqual(betaTeam.pendingBetaEmails, ["jegrusd@gmail.com"]);

  // 3) Auren (non-coach tester via Web cookie) can DM Asher, create a Group, and post in the Beta Team Channel
  const dmRes = await workerApp.fetch(
    new Request("https://iq.gowaterpolo.com/api/messages/threads", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-GWP-App-Key": "compiled-web-app-key",
        Cookie: `gwp_session=${aurenSession}`
      },
      body: JSON.stringify({
        teamId: "team-beta-testers",
        kind: "direct",
        targetPlayerUid: "uid-asher",
        text: "Hey Asher, testing 1-on-1 chat!"
      })
    }),
    env
  );
  assert.equal(dmRes.status, 201);
  const dmData = await dmRes.json();
  assert.deepEqual([...dmData.thread.participantUids].sort(), ["uid-asher", "uid-auren"]);

  const channelRes = await workerApp.fetch(
    new Request("https://iq.gowaterpolo.com/api/messages/threads", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${asherToken}`
      },
      body: JSON.stringify({
        teamId: "team-beta-testers",
        kind: "broadcast",
        text: "Beta group test from Asher!"
      })
    }),
    env
  );
  assert.equal(channelRes.status, 201);

  const asherInbox = await (
    await workerApp.fetch(
      new Request("https://iq.gowaterpolo.com/api/messages/inbox", {
        headers: { Authorization: `Bearer ${asherToken}` }
      }),
      env
    )
  ).json();
  assert.equal(asherInbox.threads.length, 2);
});

test("Co-coach add/remove and dual-team athlete (Club vs High School) siloing across Playbooks, Film, and Chats", async () => {
  invalidateCache();
  const secret = "silo-test-secret";
  const { appStore } = createMockKv({
    teams: [
      {
        id: "team-club",
        name: "Del Mar 16U Club",
        coachUid: "uid-coach-club",
        coachName: "Coach Club",
        assistantCoachUids: [],
        memberUids: ["uid-coach-club", "uid-dual-athlete"],
        players: [{ id: "pl-dual-c", uid: "uid-dual-athlete", name: "Jordan Lee", capNum: "6" }],
        createdAt: 2000
      },
      {
        id: "team-hs",
        name: "Torrey Pines Varsity",
        coachUid: "uid-coach-hs",
        coachName: "Coach HS",
        assistantCoachUids: [],
        memberUids: ["uid-coach-hs", "uid-dual-athlete", "uid-hs-only"],
        players: [
          { id: "pl-dual-h", uid: "uid-dual-athlete", name: "Jordan Lee", capNum: "4" },
          { id: "pl-hs-only", uid: "uid-hs-only", name: "Sam Parker", capNum: "10" }
        ],
        createdAt: 1900
      }
    ],
    playbookCollections: [
      {
        id: "col-club",
        name: "Club 6-on-5 Package",
        coachUid: "uid-coach-club",
        assignedTeamIds: ["team-club"],
        playIds: ["play-club-1"]
      },
      {
        id: "col-hs",
        name: "High School Press",
        coachUid: "uid-coach-hs",
        assignedTeamIds: ["team-hs"],
        playIds: ["play-hs-1"]
      }
    ],
    playbookCustomPlays: [
      {
        id: "play-club-1",
        isCoachCustom: true,
        visibility: "team",
        teamId: "team-club",
        assignedTeamIds: ["team-club"],
        coachUid: "uid-coach-club",
        teamCallName: "Club Hammer",
        traditionalName: "Club Hammer"
      },
      {
        id: "play-hs-1",
        isCoachCustom: true,
        visibility: "team",
        teamId: "team-hs",
        assignedTeamIds: ["team-hs"],
        coachUid: "uid-coach-hs",
        teamCallName: "HS Drop Press",
        traditionalName: "HS Drop Press"
      }
    ],
    filmMeta: {
      "vid-club-1": {
        videoId: "vid-club-1",
        sourceType: "upload",
        uploadStatus: "ready",
        visibility: "team",
        ownerUid: "uid-coach-club",
        assignedTeamIds: ["team-club"],
        title: "Club Game Film"
      },
      "vid-hs-1": {
        videoId: "vid-hs-1",
        sourceType: "upload",
        uploadStatus: "ready",
        visibility: "team",
        ownerUid: "uid-coach-hs",
        assignedTeamIds: ["team-hs"],
        title: "HS Game Film"
      }
    },
    tacticalTimelines: {},
    "user:uid-coach-club": { uid: "uid-coach-club", email: "clubcoach@test.org", name: "Coach Club", role: "coach", teamIds: ["team-club"] },
    "user:uid-asst-new": { uid: "uid-asst-new", email: "asst@test.org", name: "Riley CoCoach", firstName: "Riley", lastName: "CoCoach", role: "coach", teamIds: [] },
    "user:uid-coach-hs": { uid: "uid-coach-hs", email: "hscoach@test.org", name: "Coach HS", role: "coach", teamIds: ["team-hs"] },
    "user:uid-dual-athlete": { uid: "uid-dual-athlete", email: "jordan@test.org", name: "Jordan Lee", role: "player", teamIds: ["team-club", "team-hs"] },
    "user:uid-hs-only": { uid: "uid-hs-only", email: "sam@test.org", name: "Sam Parker", role: "player", teamIds: ["team-hs"] }
  });
  const env = { APP_STORE: appStore, SESSION_SIGNING_SECRET: secret };
  const clubCoachToken = await signBearerToken({ email: "clubcoach@test.org", uid: "uid-coach-club", role: "coach", secret });
  const asstToken = await signBearerToken({ email: "asst@test.org", uid: "uid-asst-new", role: "coach", secret });
  const dualToken = await signBearerToken({ email: "jordan@test.org", uid: "uid-dual-athlete", role: "player", secret });

  // 1. Head Coach adds Co-Coach by email
  const addCoCoachRes = await workerApp.fetch(
    new Request("https://iq.gowaterpolo.com/api/coach/teams/team-club/coaches", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${clubCoachToken}` },
      body: JSON.stringify({ email: "asst@test.org" })
    }),
    env
  );
  assert.equal(addCoCoachRes.status, 200);
  const addCoData = await addCoCoachRes.json();
  assert.deepEqual(addCoData.team.assistantCoachUids, ["uid-asst-new"]);
  assert.equal(addCoData.team.assistantCoaches[0].name, "Riley CoCoach");

  // Co-coach sees Del Mar 16U Club via /api/coach/teams
  const asstTeams = await (
    await workerApp.fetch(new Request("https://iq.gowaterpolo.com/api/coach/teams", { headers: { Authorization: `Bearer ${asstToken}` } }), env)
  ).json();
  assert.equal(asstTeams.teams.some((t) => t.id === "team-club"), true);
  assert.equal(asstTeams.teams.some((t) => t.id === "team-hs"), false);

  // Co-coach cannot remove another co-coach or mutate coaches unless head coach
  const asstRemoveSelfAttempt = await workerApp.fetch(
    new Request("https://iq.gowaterpolo.com/api/coach/teams/team-club/coaches/uid-other", {
      method: "DELETE",
      headers: { Authorization: `Bearer ${asstToken}` }
    }),
    env
  );
  assert.equal(asstRemoveSelfAttempt.status, 403);

  // 2. Dual-team athlete silos Playbooks strictly when querying teamId=team-club vs teamId=team-hs
  const clubPb = await (
    await workerApp.fetch(
      new Request("https://iq.gowaterpolo.com/api/playbook?teamId=team-club", { headers: { Authorization: `Bearer ${dualToken}` } }),
      env
    )
  ).json();
  assert.equal(clubPb.collections.some((c) => c.id === "col-club"), true);
  assert.equal(clubPb.collections.some((c) => c.id === "col-hs"), false);
  assert.equal(clubPb.plays.some((p) => p.id === "play-club-1"), true);
  assert.equal(clubPb.plays.some((p) => p.id === "play-hs-1"), false);

  const hsPb = await (
    await workerApp.fetch(
      new Request("https://iq.gowaterpolo.com/api/playbook?teamId=team-hs", { headers: { Authorization: `Bearer ${dualToken}` } }),
      env
    )
  ).json();
  assert.equal(hsPb.collections.some((c) => c.id === "col-hs"), true);
  assert.equal(hsPb.collections.some((c) => c.id === "col-club"), false);
  assert.equal(hsPb.plays.some((p) => p.id === "play-hs-1"), true);
  assert.equal(hsPb.plays.some((p) => p.id === "play-club-1"), false);

  // 3. Dual-team athlete silos Film strictly when querying teamId=team-club vs teamId=team-hs
  const clubFilm = await (
    await workerApp.fetch(
      new Request("https://iq.gowaterpolo.com/api/ai/film-library?teamId=team-club", { headers: { Authorization: `Bearer ${dualToken}` } }),
      env
    )
  ).json();
  assert.equal(clubFilm.games.some((g) => g.videoId === "vid-club-1"), true);
  assert.equal(clubFilm.games.some((g) => g.videoId === "vid-hs-1"), false);

  // 4. Dual-team athlete cannot message a HS-only teammate inside the Club team chat
  const crossTeamDm = await workerApp.fetch(
    new Request("https://iq.gowaterpolo.com/api/messages/threads", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${dualToken}` },
      body: JSON.stringify({
        teamId: "team-club",
        kind: "direct",
        targetPlayerUid: "uid-hs-only",
        text: "Should be blocked across teams"
      })
    }),
    env
  );
  assert.equal(crossTeamDm.status, 403);

  // 5. Head Coach removes Co-Coach cleanly
  const rmCoRes = await workerApp.fetch(
    new Request("https://iq.gowaterpolo.com/api/coach/teams/team-club/coaches/uid-asst-new", {
      method: "DELETE",
      headers: { Authorization: `Bearer ${clubCoachToken}` }
    }),
    env
  );
  assert.equal(rmCoRes.status, 200);
  const rmCoData = await rmCoRes.json();
  assert.deepEqual(rmCoData.team.assistantCoachUids, []);
});

test("Firestore-only Comms in production: inbox, threads, messages, and notifications execute zero KV ops when Firestore is active", async () => {
  invalidateCache();
  const kvOps = [];
  const fsDocs = new Map();

  const spyAppStore = {
    async get(key) {
      kvOps.push({ op: "get", key });
      return null;
    },
    async put(key) {
      kvOps.push({ op: "put", key });
    },
    async delete(key) {
      kvOps.push({ op: "delete", key });
    },
    async list(opts = {}) {
      kvOps.push({ op: "list", prefix: opts.prefix || "" });
      return { keys: [] };
    }
  };

  const toFsVal = (v) => {
    if (v === null || v === undefined) return { nullValue: null };
    if (typeof v === "boolean") return { booleanValue: v };
    if (typeof v === "number") return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
    if (typeof v === "string") return { stringValue: v };
    if (Array.isArray(v)) return { arrayValue: { values: v.map(toFsVal) } };
    if (typeof v === "object") {
      const fields = {};
      for (const [k, val] of Object.entries(v)) {
        if (val !== undefined) fields[k] = toFsVal(val);
      }
      return { mapValue: { fields } };
    }
    return { stringValue: String(v) };
  };
  const toFsDoc = (name, obj) => ({ name: `projects/gwp-iq/databases/(default)/documents/${name}`, fields: toFsVal(obj).mapValue.fields });

  const seedTeam = {
    id: "team-fs-comms",
    name: "Firestore Comms Squad",
    coachUid: "uid-fs-coach",
    memberUids: ["uid-fs-coach", "uid-fs-player"],
    players: [
      { id: "p1", uid: "uid-fs-player", name: "Jordan Lee", capNum: "6", position: "Center" }
    ]
  };
  fsDocs.set("users/uid-fs-coach", { uid: "uid-fs-coach", email: "fscoach@club.org", role: "coach", name: "Coach Kim" });
  fsDocs.set("users/uid-fs-player", { uid: "uid-fs-player", email: "fsplayer@club.org", role: "player", name: "Jordan Lee", teamIds: ["team-fs-comms"], activeTeamId: "team-fs-comms" });
  fsDocs.set("teams/team-fs-comms", seedTeam);

  const origFetch = globalThis.fetch;
  globalThis.fetch = async (url, init = {}) => {
    const u = String(url);
    if (!u.includes("firestore.googleapis.com")) return origFetch(url, init);
    const method = (init.method || "GET").toUpperCase();
    if (u.includes(":runQuery")) {
      return new Response(JSON.stringify([]), { status: 200 });
    }
    if (u.includes(":commit")) {
      return new Response(JSON.stringify({ writeResults: [] }), { status: 200 });
    }
    const pathPart = u.split("/documents/")[1]?.split("?")[0] || "";
    if (method === "GET") {
      if (fsDocs.has(pathPart)) {
        return new Response(JSON.stringify(toFsDoc(pathPart, fsDocs.get(pathPart))), { status: 200 });
      }
      const prefix = pathPart.endsWith("/") ? pathPart : `${pathPart}/`;
      const depth = prefix.split("/").length;
      const matching = [];
      for (const [k, v] of fsDocs.entries()) {
        if (k.startsWith(prefix) && k.split("/").length === depth) {
          matching.push(toFsDoc(k, v));
        }
      }
      return new Response(JSON.stringify({ documents: matching }), { status: 200 });
    }
    if (method === "PATCH") {
      const parsed = JSON.parse(init.body || "{}");
      const fromFs = (fv) => {
        if (!fv || typeof fv !== "object") return null;
        if ("stringValue" in fv) return fv.stringValue;
        if ("integerValue" in fv) return Number(fv.integerValue);
        if ("doubleValue" in fv) return Number(fv.doubleValue);
        if ("booleanValue" in fv) return fv.booleanValue;
        if ("nullValue" in fv) return null;
        if ("arrayValue" in fv) return (fv.arrayValue.values || []).map(fromFs);
        if ("mapValue" in fv) {
          const out = {};
          for (const [k, v] of Object.entries(fv.mapValue.fields || {})) out[k] = fromFs(v);
          return out;
        }
        return null;
      };
      const obj = {};
      for (const [k, v] of Object.entries(parsed.fields || {})) obj[k] = fromFs(v);
      fsDocs.set(pathPart, obj);
      return new Response(JSON.stringify(toFsDoc(pathPart, obj)), { status: 200 });
    }
    if (method === "DELETE") {
      fsDocs.delete(pathPart);
      return new Response("{}", { status: 200 });
    }
    return new Response("{}", { status: 200 });
  };

  try {
    const env = {
      APP_ACCESS_KEY: "test-access-key",
      SESSION_SIGNING_SECRET: "fs-comms-secret",
      FIREBASE_PROJECT_ID: "gwp-iq",
      FIREBASE_API_KEY: "mock-firebase-api-key",
      APP_STORE: spyAppStore
    };
    const coachToken = await signBearerToken({
      email: "fscoach@club.org",
      uid: "uid-fs-coach",
      role: "coach",
      secret: env.SESSION_SIGNING_SECRET
    });

    const threadRes = await workerApp.fetch(
      new Request("https://iq.gowaterpolo.com/api/messages/threads", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${coachToken}` },
        body: JSON.stringify({ teamId: "team-fs-comms", kind: "broadcast", text: "Firestore only broadcast" })
      }),
      env
    );
    assert.equal(threadRes.status, 201);
    const { thread } = await threadRes.json();

    const msgRes = await workerApp.fetch(
      new Request(`https://iq.gowaterpolo.com/api/messages/threads/${encodeURIComponent(thread.id)}/messages`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${coachToken}` },
        body: JSON.stringify({ text: "Follow-up from Firestore" })
      }),
      env
    );
    assert.equal(msgRes.status, 201);

    const inboxRes = await workerApp.fetch(
      new Request("https://iq.gowaterpolo.com/api/messages/inbox", {
        headers: { Authorization: `Bearer ${coachToken}` }
      }),
      env
    );
    assert.equal(inboxRes.status, 200);

    const notifRes = await workerApp.fetch(
      new Request("https://iq.gowaterpolo.com/api/notifications", {
        headers: { Authorization: `Bearer ${coachToken}` }
      }),
      env
    );
    assert.equal(notifRes.status, 200);

    const commsOrListOps = kvOps.filter(
      (x) =>
        x.op === "list" ||
        String(x.key || "").startsWith("notifications:") ||
        String(x.key || "").startsWith("teamMessages:") ||
        x.key === "teamThreads"
    );
    assert.deepEqual(commsOrListOps, []);
  } finally {
    globalThis.fetch = origFetch;
  }
});
