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
  const deletedKeys = [];
  return {
    objects,
    deletedKeys,
    bucket: {
      async put(key, value, opts = {}) {
        const bytes =
          value instanceof Uint8Array
            ? new Uint8Array(value)
            : value instanceof ArrayBuffer
              ? new Uint8Array(value)
              : new TextEncoder().encode(String(value || ""));
        objects.set(key, {
          bytes,
          size: bytes.byteLength,
          httpMetadata: opts.httpMetadata || {}
        });
        return { key, size: bytes.byteLength };
      },
      async head(key) {
        const entry = objects.get(key);
        if (!entry) return null;
        return {
          key,
          size: entry.size,
          httpMetadata: entry.httpMetadata
        };
      },
      async get(key, opts = {}) {
        const entry = objects.get(key);
        if (!entry) return null;
        let slice = entry.bytes;
        if (opts?.range && Number.isFinite(opts.range.offset) && Number.isFinite(opts.range.length)) {
          const start = Math.max(0, opts.range.offset);
          const end = Math.min(entry.bytes.byteLength, start + opts.range.length);
          slice = entry.bytes.subarray(start, end);
        }
        return {
          key,
          size: entry.size,
          httpMetadata: entry.httpMetadata,
          body: new Uint8Array(slice)
        };
      },
      async delete(key) {
        deletedKeys.push(key);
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

test("Voice Notes: JSON base64 + multipart upload, MIME & 5MB validation, R2 + KV persistence", async () => {
  const { backing, appStore } = createMockKv();
  const { objects, bucket } = createMockR2();
  const env = {
    APP_ACCESS_KEY: "test-access-key",
    SESSION_SIGNING_SECRET: "voice-test-signing-secret",
    APP_STORE: appStore,
    FILM_MEDIA: bucket
  };
  invalidateCache();

  const coachToken = await signBearerToken({
    email: "coach.smith@club.org",
    uid: "uid-coach-1",
    role: "coach",
    secret: env.SESSION_SIGNING_SECRET
  });
  const playerToken = await signBearerToken({
    email: "player.jones@club.org",
    uid: "uid-player-1",
    role: "player",
    secret: env.SESSION_SIGNING_SECRET
  });

  // 1) JSON base64 upload with data:...;base64, prefix and ;codecs=opus parameter
  const sampleBytes = new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
  const sampleB64 = Buffer.from(sampleBytes).toString("base64");
  const jsonUploadRes = await workerApp.fetch(
    new Request("https://iq.gowaterpolo.com/api/voice-notes", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${coachToken}`
      },
      body: JSON.stringify({
        targetType: "play",
        targetId: "6v5-42-umbrella",
        mimeType: "audio/webm;codecs=opus",
        durationSec: 4.5,
        audioBase64: `data:audio/webm;codecs=opus;base64,${sampleB64}`
      })
    }),
    env
  );
  assert.equal(jsonUploadRes.status, 200);
  const jsonUploadData = await jsonUploadRes.json();
  const vn1 = jsonUploadData.voiceNote;
  assert.ok(vn1.id.startsWith("vn-"));
  assert.equal(vn1.targetType, "play");
  assert.equal(vn1.targetId, "6v5-42-umbrella");
  assert.equal(vn1.mimeType, "audio/webm;codecs=opus");
  assert.equal(vn1.durationSec, 4.5);
  assert.equal(vn1.sizeBytes, sampleBytes.byteLength);
  assert.equal(vn1.authorUid, "uid-coach-1");
  assert.equal(vn1.r2Key, undefined, "API response must omit internal r2Key");
  assert.ok(vn1.audioUrl.startsWith(`/api/voice-notes/${encodeURIComponent(vn1.id)}/audio?exp=`));
  assert.ok(vn1.audioUrl.includes("&sig="));

  // Verify KV mirror & index + R2 object path
  const kvByTarget = JSON.parse(backing.get("voice-note:play:6v5-42-umbrella"));
  const kvById = JSON.parse(backing.get(`voice-note:id:${vn1.id}`));
  assert.equal(kvByTarget.id, vn1.id);
  assert.equal(kvById.r2Key, `voice-notes/play/6v5-42-umbrella/${vn1.id}.webm`);
  assert.ok(objects.has(kvById.r2Key));
  assert.equal(objects.get(kvById.r2Key).httpMetadata.contentType, "audio/webm;codecs=opus");

  // 2) Multipart/form-data upload for a film clip
  const clipBytes = new Uint8Array(64).map((_, i) => (i * 7) & 0xff);
  const form = new FormData();
  form.set("targetType", "clip");
  form.set("targetId", "clip-q2-skip");
  form.set("videoId", "vid-demo-1");
  form.set("durationSec", "8.25");
  form.set("file", new File([clipBytes], "note.m4a", { type: "audio/mp4" }));

  const mpUploadRes = await workerApp.fetch(
    new Request("https://iq.gowaterpolo.com/api/voice-notes", {
      method: "POST",
      headers: { Authorization: `Bearer ${coachToken}` },
      body: form
    }),
    env
  );
  assert.equal(mpUploadRes.status, 200);
  const mpData = await mpUploadRes.json();
  const vn2 = mpData.voiceNote;
  assert.equal(vn2.targetType, "clip");
  assert.equal(vn2.targetId, "clip-q2-skip");
  assert.equal(vn2.videoId, "vid-demo-1");
  assert.equal(vn2.mimeType, "audio/mp4");
  assert.equal(vn2.sizeBytes, 64);
  assert.equal(vn2.r2Key, undefined);
  assert.ok(objects.has(`voice-notes/clip/clip-q2-skip/${vn2.id}.m4a`));

  // 3) MIME allowlist rejection (400)
  const badMimeRes = await workerApp.fetch(
    new Request("https://iq.gowaterpolo.com/api/voice-notes", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${coachToken}`
      },
      body: JSON.stringify({
        targetType: "play",
        targetId: "6v5-bad-mime",
        mimeType: "video/mp4",
        audioBase64: sampleB64
      })
    }),
    env
  );
  assert.equal(badMimeRes.status, 400);

  // 4) Size > 5MB rejection (413) via JSON and multipart
  const overBytes = new Uint8Array(5 * 1024 * 1024 + 32);
  const overB64 = Buffer.from(overBytes).toString("base64");
  const overJsonRes = await workerApp.fetch(
    new Request("https://iq.gowaterpolo.com/api/voice-notes", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${coachToken}`
      },
      body: JSON.stringify({
        targetType: "play",
        targetId: "6v5-oversize",
        mimeType: "audio/mpeg",
        audioBase64: overB64
      })
    }),
    env
  );
  assert.equal(overJsonRes.status, 413);

  const overForm = new FormData();
  overForm.set("targetType", "play");
  overForm.set("targetId", "6v5-oversize-mp");
  overForm.set("file", new File([overBytes], "huge.wav", { type: "audio/wav" }));
  const overMpRes = await workerApp.fetch(
    new Request("https://iq.gowaterpolo.com/api/voice-notes", {
      method: "POST",
      headers: { Authorization: `Bearer ${coachToken}` },
      body: overForm
    }),
    env
  );
  assert.equal(overMpRes.status, 413);

  // 5) Permission check: player cannot attach coach voice note on team play (403)
  const playerPostRes = await workerApp.fetch(
    new Request("https://iq.gowaterpolo.com/api/voice-notes", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${playerToken}`
      },
      body: JSON.stringify({
        targetType: "play",
        targetId: "6v5-42-umbrella",
        mimeType: "audio/webm",
        audioBase64: sampleB64
      })
    }),
    env
  );
  assert.equal(playerPostRes.status, 403);
});

test("Voice Notes: GET metadata, signed audio streaming (200 + 206 Range), signature tampering/expiry (403)", async () => {
  const { appStore } = createMockKv();
  const { bucket } = createMockR2();
  const env = {
    APP_ACCESS_KEY: "test-access-key",
    SESSION_SIGNING_SECRET: "voice-stream-secret",
    APP_STORE: appStore,
    FILM_MEDIA: bucket
  };
  invalidateCache();

  const coachToken = await signBearerToken({
    email: "coach.stream@club.org",
    uid: "uid-coach-stream",
    role: "coach",
    secret: env.SESSION_SIGNING_SECRET
  });
  const playerToken = await signBearerToken({
    email: "player.stream@club.org",
    uid: "uid-player-stream",
    role: "player",
    secret: env.SESSION_SIGNING_SECRET
  });

  const payload = new Uint8Array(32).map((_, i) => i + 10);
  const uploadRes = await workerApp.fetch(
    new Request("https://iq.gowaterpolo.com/api/voice-notes", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${coachToken}`
      },
      body: JSON.stringify({
        targetType: "play",
        targetId: "play-counter-press",
        mimeType: "audio/ogg",
        durationSec: 3.2,
        audioBase64: Buffer.from(payload).toString("base64")
      })
    }),
    env
  );
  assert.equal(uploadRes.status, 200);

  // GET /api/voice-notes as teammate returns fresh signed audioUrl
  const getMetaRes = await workerApp.fetch(
    new Request("https://iq.gowaterpolo.com/api/voice-notes?targetType=play&targetId=play-counter-press", {
      headers: { Authorization: `Bearer ${playerToken}` }
    }),
    env
  );
  assert.equal(getMetaRes.status, 200);
  const getMeta = await getMetaRes.json();
  assert.ok(getMeta.voiceNote);
  assert.equal(getMeta.voiceNote.targetId, "play-counter-press");
  assert.equal(getMeta.voiceNote.r2Key, undefined);
  const signedPath = getMeta.voiceNote.audioUrl;

  // Missing note returns { voiceNote: null }
  const missingRes = await workerApp.fetch(
    new Request("https://iq.gowaterpolo.com/api/voice-notes?targetType=play&targetId=does-not-exist", {
      headers: { Authorization: `Bearer ${playerToken}` }
    }),
    env
  );
  assert.equal(missingRes.status, 200);
  assert.equal((await missingRes.json()).voiceNote, null);

  // Unauthenticated audio request without signature -> 403
  const noAuthRes = await workerApp.fetch(
    new Request(`https://iq.gowaterpolo.com/api/voice-notes/${encodeURIComponent(getMeta.voiceNote.id)}/audio`),
    env
  );
  assert.equal(noAuthRes.status, 403);

  // Signed audio GET without headers -> 200 full audio
  const fullAudioRes = await workerApp.fetch(
    new Request(`https://iq.gowaterpolo.com${signedPath}`),
    env
  );
  assert.equal(fullAudioRes.status, 200);
  assert.equal(fullAudioRes.headers.get("Content-Type"), "audio/ogg");
  assert.equal(fullAudioRes.headers.get("Accept-Ranges"), "bytes");
  assert.equal(fullAudioRes.headers.get("Content-Length"), "32");
  assert.equal(fullAudioRes.headers.get("Cache-Control"), "private, max-age=3600");
  const fullBuf = new Uint8Array(await fullAudioRes.arrayBuffer());
  assert.deepEqual(fullBuf, payload);

  // Signed audio GET with Range: bytes=0-9 -> 206 Partial Content
  const rangeRes = await workerApp.fetch(
    new Request(`https://iq.gowaterpolo.com${signedPath}`, {
      headers: { Range: "bytes=0-9" }
    }),
    env
  );
  assert.equal(rangeRes.status, 206);
  assert.equal(rangeRes.headers.get("Accept-Ranges"), "bytes");
  assert.equal(rangeRes.headers.get("Content-Range"), "bytes 0-9/32");
  assert.equal(rangeRes.headers.get("Content-Length"), "10");
  const rangeBuf = new Uint8Array(await rangeRes.arrayBuffer());
  assert.deepEqual(rangeBuf, payload.subarray(0, 10));

  // Tampered sig -> 403
  const tamperedUrl = signedPath.replace(/sig=[^&]+/, "sig=tampered_invalid_sig");
  const tamperedRes = await workerApp.fetch(
    new Request(`https://iq.gowaterpolo.com${tamperedUrl}`),
    env
  );
  assert.equal(tamperedRes.status, 403);

  // Expired exp -> 403
  const expiredUrl = signedPath.replace(/exp=\d+/, `exp=${Date.now() - 60_000}`);
  const expiredRes = await workerApp.fetch(
    new Request(`https://iq.gowaterpolo.com${expiredUrl}`),
    env
  );
  assert.equal(expiredRes.status, 403);
});

test("Voice Notes: replacement deletes prior R2 key, DELETE clears R2 + KV + Firestore", async () => {
  const { backing, appStore } = createMockKv();
  const { objects, deletedKeys, bucket } = createMockR2();
  const fsDeletedPaths = [];
  const fsSavedDocs = new Map();

  const origFetch = globalThis.fetch;
  globalThis.fetch = async (url, init = {}) => {
    const u = String(url);
    if (u.includes("firestore.googleapis.com")) {
      const docPart = u.split("/documents/")[1]?.split("?")[0] || "";
      const method = (init.method || "GET").toUpperCase();
      if (method === "PATCH") {
        fsSavedDocs.set(docPart, JSON.parse(init.body || "{}"));
        return new Response(JSON.stringify({ name: docPart, ...JSON.parse(init.body || "{}") }), { status: 200 });
      }
      if (method === "GET") {
        const hit = fsSavedDocs.get(docPart);
        if (!hit) return new Response("Not found", { status: 404 });
        return new Response(JSON.stringify({ name: docPart, fields: hit.fields }), { status: 200 });
      }
      if (method === "DELETE") {
        fsDeletedPaths.push(docPart);
        fsSavedDocs.delete(docPart);
        return new Response("{}", { status: 200 });
      }
    }
    return origFetch(url, init);
  };

  try {
    const env = {
      APP_ACCESS_KEY: "test-access-key",
      SESSION_SIGNING_SECRET: "voice-replace-secret",
      FIREBASE_PROJECT_ID: "gwp-iq",
      FIREBASE_API_KEY: "fake-firebase-key",
      APP_STORE: appStore,
      FILM_MEDIA: bucket
    };
    invalidateCache();

    const coachToken = await signBearerToken({
      email: "coach.del@club.org",
      uid: "uid-coach-del",
      role: "coach",
      secret: env.SESSION_SIGNING_SECRET
    });
    const playerToken = await signBearerToken({
      email: "player.del@club.org",
      uid: "uid-player-del",
      role: "player",
      secret: env.SESSION_SIGNING_SECRET
    });

    // Upload initial voice note
    const res1 = await workerApp.fetch(
      new Request("https://iq.gowaterpolo.com/api/voice-notes", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${coachToken}` },
        body: JSON.stringify({
          targetType: "clip",
          targetId: "clip-replace-1",
          mimeType: "audio/webm",
          durationSec: 2,
          audioBase64: Buffer.from("first-audio-bytes").toString("base64")
        })
      }),
      env
    );
    assert.equal(res1.status, 200);
    const firstId = (await res1.json()).voiceNote.id;
    const firstR2Key = `voice-notes/clip/clip-replace-1/${firstId}.webm`;
    assert.ok(objects.has(firstR2Key));
    assert.ok(fsSavedDocs.has("voiceNotes/clip_clip-replace-1"));

    // Replace with second voice note -> prior R2 key & index must be deleted
    const res2 = await workerApp.fetch(
      new Request("https://iq.gowaterpolo.com/api/voice-notes", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${coachToken}` },
        body: JSON.stringify({
          targetType: "clip",
          targetId: "clip-replace-1",
          mimeType: "audio/mp4",
          durationSec: 5,
          audioBase64: Buffer.from("second-audio-bytes").toString("base64")
        })
      }),
      env
    );
    assert.equal(res2.status, 200);
    const secondId = (await res2.json()).voiceNote.id;
    const secondR2Key = `voice-notes/clip/clip-replace-1/${secondId}.m4a`;
    assert.notEqual(secondId, firstId);
    assert.equal(objects.has(firstR2Key), false, "Old R2 object must be deleted on replacement");
    assert.ok(deletedKeys.includes(firstR2Key));
    assert.equal(backing.has(`voice-note:id:${firstId}`), false, "Old KV id index must be removed");
    assert.ok(objects.has(secondR2Key));

    // Player cannot delete coach's voice note -> 403
    const forbiddenDel = await workerApp.fetch(
      new Request(`https://iq.gowaterpolo.com/api/voice-notes/${encodeURIComponent(secondId)}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${playerToken}` }
      }),
      env
    );
    assert.equal(forbiddenDel.status, 403);
    assert.ok(objects.has(secondR2Key));

    // Coach deletes voice note -> R2 + KV + Firestore cleared
    const delRes = await workerApp.fetch(
      new Request(`https://iq.gowaterpolo.com/api/voice-notes/${encodeURIComponent(secondId)}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${coachToken}` }
      }),
      env
    );
    assert.equal(delRes.status, 200);
    const delData = await delRes.json();
    assert.deepEqual(delData, { ok: true, id: secondId });
    assert.equal(objects.has(secondR2Key), false);
    assert.equal(backing.has("voice-note:clip:clip-replace-1"), false);
    assert.equal(backing.has(`voice-note:id:${secondId}`), false);
    assert.ok(fsDeletedPaths.includes("voiceNotes/clip_clip-replace-1"));
  } finally {
    globalThis.fetch = origFetch;
  }
});

test("Voice Notes: hydrated onto shared playbook plays and film clips, preserved across updates", async () => {
  const { appStore } = createMockKv();
  const { bucket } = createMockR2();
  const env = {
    APP_ACCESS_KEY: "test-access-key",
    SESSION_SIGNING_SECRET: "voice-hydrate-secret",
    APP_STORE: appStore,
    FILM_MEDIA: bucket
  };
  invalidateCache();

  const coachToken = await signBearerToken({
    email: "coach.share@club.org",
    uid: "uid-coach-share",
    role: "coach",
    secret: env.SESSION_SIGNING_SECRET
  });
  const teammateToken = await signBearerToken({
    email: "player.teammate@club.org",
    uid: "uid-teammate-share",
    role: "player",
    secret: env.SESSION_SIGNING_SECRET
  });

  // 1) Fetch playbook to get a standard play ID, attach voice note as coach
  const pbInit = await workerApp.fetch(
    new Request("https://iq.gowaterpolo.com/api/playbook", {
      headers: { Authorization: `Bearer ${coachToken}` }
    }),
    env
  ).then((r) => r.json());
  const samplePlayId = pbInit.plays[0].id;

  const playNoteRes = await workerApp.fetch(
    new Request("https://iq.gowaterpolo.com/api/voice-notes", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${coachToken}` },
      body: JSON.stringify({
        targetType: "play",
        targetId: samplePlayId,
        mimeType: "audio/webm",
        durationSec: 6,
        audioBase64: Buffer.from("playbook-coach-cue").toString("base64")
      })
    }),
    env
  );
  assert.equal(playNoteRes.status, 200);

  // Teammate loads playbook and sees hydrated voiceNote with signed audioUrl
  const pbTeammate = await workerApp.fetch(
    new Request("https://iq.gowaterpolo.com/api/playbook", {
      headers: { Authorization: `Bearer ${teammateToken}` }
    }),
    env
  ).then((r) => r.json());
  const sharedPlay = pbTeammate.plays.find((p) => p.id === samplePlayId);
  assert.ok(sharedPlay.voiceNote, "Shared play should hydrate voiceNote for teammate");
  assert.ok(sharedPlay.voiceNote.audioUrl.includes("sig="));

  // Updating play call / notes via PATCH /api/playbook/:id preserves voiceNote
  const patchPlayRes = await workerApp.fetch(
    new Request(`https://iq.gowaterpolo.com/api/playbook/${encodeURIComponent(samplePlayId)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${coachToken}` },
      body: JSON.stringify({ teamCallName: "Red Umbrella" })
    }),
    env
  );
  assert.equal(patchPlayRes.status, 200);
  const patchedPlay = (await patchPlayRes.json()).play;
  assert.equal(patchedPlay.teamCallName, "Red Umbrella");
  assert.ok(patchedPlay.voiceNote);
  assert.equal(patchedPlay.voiceNote.targetId, samplePlayId);

  // 2) Create a film clip via POST /api/ai/film-play, attach voice note, update clip -> preserves voiceNote
  const createClipRes = await workerApp.fetch(
    new Request("https://iq.gowaterpolo.com/api/ai/film-play", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${coachToken}` },
      body: JSON.stringify({
        videoId: "K1QPC4OHcCw",
        tSec: 42,
        endSec: 58,
        outcome: "6-on-5 Goal",
        callout: "Skip to weak-side 5"
      })
    }),
    env
  );
  assert.equal(createClipRes.status, 201);
  const clipId = (await createClipRes.json()).play.id;

  const clipNoteRes = await workerApp.fetch(
    new Request("https://iq.gowaterpolo.com/api/voice-notes", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${coachToken}` },
      body: JSON.stringify({
        targetType: "clip",
        targetId: clipId,
        videoId: "K1QPC4OHcCw",
        mimeType: "audio/aac",
        durationSec: 4,
        audioBase64: Buffer.from("clip-voice-cue").toString("base64")
      })
    }),
    env
  );
  assert.equal(clipNoteRes.status, 200);

  // Update clip via PATCH /api/ai/film-play -> voiceNote hydrated & preserved
  const patchClipRes = await workerApp.fetch(
    new Request("https://iq.gowaterpolo.com/api/ai/film-play", {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${coachToken}` },
      body: JSON.stringify({
        videoId: "K1QPC4OHcCw",
        id: clipId,
        callout: "Updated skip pass cue"
      })
    }),
    env
  );
  assert.equal(patchClipRes.status, 200);
  const patchedClipData = await patchClipRes.json();
  assert.equal(patchedClipData.play.callout, "Updated skip pass cue");
  assert.ok(patchedClipData.play.voiceNote);
  assert.equal(patchedClipData.play.voiceNote.targetId, clipId);
  assert.ok(patchedClipData.keyframes.find((k) => k.id === clipId)?.voiceNote?.audioUrl?.includes("sig="));
});
