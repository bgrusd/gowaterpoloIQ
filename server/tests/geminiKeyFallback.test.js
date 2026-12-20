import test from "node:test";
import assert from "node:assert/strict";
import workerApp from "../../worker/index.js";
import { invalidateCache } from "../services/workerDataService.js";
import {
  buildWhiteboardPlayFromText,
  resolveGeminiApiKey,
  resolveGeminiApiKeyCandidates,
  uploadR2StreamToGeminiFiles
} from "../services/geminiVideoService.js";

async function withSavedGeminiEnv(fn) {
  const keys = [
    "GEMINI_API_KEY",
    "GOOGLE_AI_KEY",
    "GEMINI_RAW_API_KEY",
    "GEMINI_FREE_API_KEY",
    "GEMINI_PAID_API_KEY",
    "GEMINI_FALLBACK_API_KEY"
  ];
  const prev = Object.fromEntries(keys.map((k) => [k, process.env[k]]));
  for (const k of keys) delete process.env[k];
  try {
    return await fn();
  } finally {
    for (const k of keys) {
      if (prev[k] !== undefined) process.env[k] = prev[k];
      else delete process.env[k];
    }
  }
}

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

async function signBearerToken({ email, uid, role = "coach", secret }) {
  const payload = { email, uid, role, exp: Date.now() + 3600_000 };
  const payloadB64 = Buffer.from(JSON.stringify(payload), "utf8")
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
  const cryptoKey = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sigBuf = await crypto.subtle.sign("HMAC", cryptoKey, new TextEncoder().encode(payloadB64));
  const sigB64 = Buffer.from(sigBuf)
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
  return `${payloadB64}.${sigB64}`;
}

test("resolveGeminiApiKeyCandidates prioritizes free/primary keys over paid fallback and deduplicates", async () => {
  await withSavedGeminiEnv(async () => {
    process.env.GEMINI_API_KEY = "free-default-key";
    process.env.GEMINI_PAID_API_KEY = "paid-key-1";
    process.env.GEMINI_FALLBACK_API_KEY = "paid-key-2";

    // Default setup: existing GEMINI_API_KEY (free) -> GEMINI_PAID_API_KEY -> GEMINI_FALLBACK_API_KEY
    assert.deepEqual(resolveGeminiApiKeyCandidates(), [
      "free-default-key",
      "paid-key-1",
      "paid-key-2"
    ]);
    assert.equal(resolveGeminiApiKey(), "free-default-key");

    // Optional GEMINI_FREE_API_KEY / GOOGLE_AI_KEY still supersede GEMINI_API_KEY if present
    process.env.GEMINI_FREE_API_KEY = "free-override-1";
    process.env.GOOGLE_AI_KEY = "google-key-2";
    assert.deepEqual(resolveGeminiApiKeyCandidates(), [
      "free-override-1",
      "google-key-2",
      "free-default-key",
      "paid-key-1",
      "paid-key-2"
    ]);
    assert.equal(resolveGeminiApiKey(), "free-override-1");

    // Duplicate values are removed while keeping first occurrence
    assert.deepEqual(
      resolveGeminiApiKeyCandidates(["free-override-1", "google-key-2", "free-override-1", "", "paid-key-1"]),
      ["free-override-1", "google-key-2", "paid-key-1"]
    );

    // Array input isolates Worker env without leaking process.env
    assert.deepEqual(resolveGeminiApiKeyCandidates(["worker-only-key"]), ["worker-only-key"]);

    // Explicit single string retains process.env priority + paid fallback chain
    assert.deepEqual(resolveGeminiApiKeyCandidates("settings-key"), [
      "settings-key",
      "free-override-1",
      "google-key-2",
      "free-default-key",
      "paid-key-1",
      "paid-key-2"
    ]);
  });
});

test("primary free key succeeds without touching paid GEMINI_API_KEY", async () => {
  await withSavedGeminiEnv(async () => {
    const origFetch = globalThis.fetch;
    const seenKeys = [];
    globalThis.fetch = async (_url, init) => {
      const k = init?.headers?.["x-goog-api-key"] || "";
      seenKeys.push(k);
      return new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      title: "Wing Drive Pop",
                      side: "offense",
                      category: "6-on-5",
                      formation: "6-on-5",
                      initialBallHolder: "O1",
                      offense: [{ id: "O1", num: "1", x: 16, y: 20 }],
                      defense: [{ id: "X1", num: "X1", x: 24, y: 20 }],
                      actions: []
                    })
                  }
                ]
              }
            }
          ]
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    };

    try {
      const play = await buildWhiteboardPlayFromText({
        apiKey: ["AIzaFreePrimaryKey0000000000000", "AQ.PaidFallbackKey000000000000"],
        description: "O1 passes weak post for tap in"
      });
      assert.equal(play.title, "Wing Drive Pop");
      assert.deepEqual(seenKeys, ["AIzaFreePrimaryKey0000000000000"]);
    } finally {
      globalThis.fetch = origFetch;
    }
  });
});

test("free AIza key failing 429 or 403/401 falls back cleanly to paid AQ GEMINI_API_KEY", async () => {
  await withSavedGeminiEnv(async () => {
    const origFetch = globalThis.fetch;

    // 1. 429 quota exceeded across free-key models -> succeeds on paid AQ key (even via Vertex Express)
    const calls429 = [];
    globalThis.fetch = async (url, init) => {
      const k = init?.headers?.["x-goog-api-key"] || "";
      calls429.push({ url: String(url), key: k });
      if (k.startsWith("AIzaFree")) {
        return new Response(JSON.stringify({ error: { status: "RESOURCE_EXHAUSTED", message: "Quota exceeded" } }), {
          status: 429,
          headers: { "Content-Type": "application/json" }
        });
      }
      // Check that non-AIza fallback key can also route to vertex-express if generativelanguage returns 404
      if (String(url).includes("generativelanguage.googleapis.com")) {
        return new Response("Not Found", { status: 404 });
      }
      return new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      title: "Paid Fallback 4-2",
                      side: "offense",
                      category: "6-on-5",
                      formation: "6-on-5",
                      initialBallHolder: "O1",
                      offense: [{ id: "O1", num: "1", x: 16, y: 20 }],
                      defense: [{ id: "X1", num: "X1", x: 24, y: 20 }],
                      actions: []
                    })
                  }
                ]
              }
            }
          ]
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    };

    try {
      const play429 = await buildWhiteboardPlayFromText({
        apiKey: ["AIzaFreeQuotaKey00000000000000", "AQ.PaidFallbackVertexKey00000"],
        description: "6 on 5 weak post skip pass"
      });
      assert.equal(play429.title, "Paid Fallback 4-2");
      assert.ok(calls429.some((c) => c.key === "AIzaFreeQuotaKey00000000000000"));
      assert.ok(calls429.some((c) => c.key === "AQ.PaidFallbackVertexKey00000"));
      assert.ok(
        calls429.every((c) => !c.key.startsWith("AIza") || c.url.includes("generativelanguage.googleapis.com")),
        "AIza free key must only target AI Studio"
      );
      assert.ok(
        calls429.some((c) => c.key === "AQ.PaidFallbackVertexKey00000" && c.url.includes("aiplatform.googleapis.com")),
        "Non-AIza fallback key retains Vertex routing"
      );

      // 2. 403/401 on free key breaks straight to paid key on first failure
      const calls403 = [];
      globalThis.fetch = async (url, init) => {
        const k = init?.headers?.["x-goog-api-key"] || "";
        calls403.push({ url: String(url), key: k });
        if (k === "AIzaFreeBadKey0000000000000000") {
          return new Response(JSON.stringify({ error: { message: "API key rejected" } }), { status: 403 });
        }
        return new Response(
          JSON.stringify({
            candidates: [
              {
                content: {
                  parts: [
                    {
                      text: JSON.stringify({
                        title: "Instant Auth Fallback",
                        side: "offense",
                        category: "6-on-5",
                        formation: "6-on-5",
                        initialBallHolder: "O1",
                        offense: [{ id: "O1", num: "1", x: 16, y: 20 }],
                        defense: [{ id: "X1", num: "X1", x: 24, y: 20 }],
                        actions: []
                      })
                    }
                  ]
                }
              }
            ]
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      };

      const play403 = await buildWhiteboardPlayFromText({
        apiKey: ["AIzaFreeBadKey0000000000000000", "AIzaPaidFallback0000000000000"],
        description: "Center entry pass"
      });
      assert.equal(play403.title, "Instant Auth Fallback");
      const freeAttempts = calls403.filter((c) => c.key === "AIzaFreeBadKey0000000000000000");
      assert.equal(freeAttempts.length, 1, "403 switches immediately to fallback key without trying every model");
    } finally {
      globalThis.fetch = origFetch;
    }
  });
});

test("zero keys configured still fails loudly", async () => {
  await withSavedGeminiEnv(async () => {
    await assert.rejects(
      () => buildWhiteboardPlayFromText({ apiKey: [], description: "Skip pass to O5" }),
      /not configured/i
    );
  });
});

test("uploadR2StreamToGeminiFiles retries init with fallback key on 429/403", async () => {
  await withSavedGeminiEnv(async () => {
    const origFetch = globalThis.fetch;
    const initKeys = [];
    globalThis.fetch = async (url, init) => {
      const u = String(url);
      if (u.endsWith("/upload/v1beta/files")) {
        const k = init?.headers?.["x-goog-api-key"] || "";
        initKeys.push(k);
        if (k === "free-files-key") {
          return new Response("Quota exceeded", { status: 429 });
        }
        return new Response("", {
          status: 200,
          headers: { "x-goog-upload-url": "https://upload.example/resumable-session" }
        });
      }
      if (u === "https://upload.example/resumable-session") {
        return new Response(
          JSON.stringify({
            file: {
              name: "files/abc123",
              uri: "https://generativelanguage.googleapis.com/v1beta/files/abc123",
              state: "ACTIVE"
            }
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      throw new Error(`Unexpected URL: ${u}`);
    };

    try {
      const uploaded = await uploadR2StreamToGeminiFiles({
        apiKey: ["free-files-key", "paid-files-key"],
        bytes: new Uint8Array([1, 2, 3, 4]),
        sizeBytes: 4
      });
      assert.deepEqual(initKeys, ["free-files-key", "paid-files-key"]);
      assert.equal(uploaded.fileUri, "https://generativelanguage.googleapis.com/v1beta/files/abc123");
      assert.equal(uploaded.usedFallbackKey, true);
    } finally {
      globalThis.fetch = origFetch;
    }
  });
});

test("Cloudflare Worker reports fallback health and seamlessly falls back for tactical AI & play-voice TTS", async () => {
  await withSavedGeminiEnv(async () => {
    const origFetch = globalThis.fetch;
    const secret = "test-secret-fallback-key";
    const { appStore } = createMockKv({
      "user:uid-c1": { uid: "uid-c1", name: "Coach", role: "coach" }
    });
    invalidateCache();

    const env = {
      APP_ACCESS_KEY: secret,
      SESSION_SIGNING_SECRET: secret,
      GEMINI_FREE_API_KEY: "AIzaFreeWorkerKey0000000000000",
      GEMINI_API_KEY: "AIzaPaidWorkerKey0000000000000",
      APP_STORE: appStore
    };
    const token = await signBearerToken({ email: "c1@club.org", uid: "uid-c1", role: "coach", secret });

    const seenTtsKeys = [];
    const seenCoachKeys = [];
    globalThis.fetch = async (url, init) => {
      const u = String(url);
      const k = init?.headers?.["x-goog-api-key"] || "";
      if (u.includes("gemini-2.5-flash-preview-tts")) {
        seenTtsKeys.push(k);
        if (k === env.GEMINI_FREE_API_KEY) {
          return new Response("Rate limit", { status: 429 });
        }
        return new Response(
          JSON.stringify({
            candidates: [
              {
                content: {
                  parts: [
                    {
                      inlineData: {
                        mimeType: "audio/mp3",
                        data: Buffer.from("fake-mp3-audio").toString("base64")
                      }
                    }
                  ]
                }
              }
            ]
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      if (u.includes("generativelanguage.googleapis.com")) {
        seenCoachKeys.push(k);
        if (k === env.GEMINI_FREE_API_KEY) {
          return new Response("Quota exhausted", { status: 429 });
        }
        return new Response(
          JSON.stringify({
            candidates: [
              {
                content: {
                  parts: [
                    {
                      text: JSON.stringify({
                        title: "Worker Fallback Play",
                        side: "offense",
                        category: "6-on-5",
                        formation: "6-on-5",
                        initialBallHolder: "O1",
                        offense: [{ id: "O1", num: "1", x: 16, y: 20 }],
                        defense: [{ id: "X1", num: "X1", x: 24, y: 20 }],
                        actions: []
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
      throw new Error(`Unexpected fetch: ${u}`);
    };

    try {
      const healthRes = await workerApp.fetch(
        new Request("https://iq.gowaterpolo.com/api/health", {
          headers: { Authorization: `Bearer ${token}` }
        }),
        env
      );
      assert.equal(healthRes.status, 200);
      const healthJson = await healthRes.json();
      assert.equal(healthJson.geminiConfigured, true);
      assert.equal(healthJson.geminiFallbackConfigured, true);

      const coachRes = await workerApp.fetch(
        new Request("https://iq.gowaterpolo.com/api/coach/text-to-play", {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
          body: JSON.stringify({ description: "O1 passes to O5 weak post" })
        }),
        env
      );
      assert.equal(coachRes.status, 200);
      const coachJson = await coachRes.json();
      assert.equal(coachJson.title, "Worker Fallback Play");
      assert.ok(seenCoachKeys.includes(env.GEMINI_FREE_API_KEY));
      assert.ok(seenCoachKeys.includes(env.GEMINI_API_KEY));

      const voiceRes = await workerApp.fetch(
        new Request("https://iq.gowaterpolo.com/api/ai/play-voice", {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
          body: JSON.stringify({ playKey: "test-fallback", script: "Swing to weak post." })
        }),
        env
      );
      assert.equal(voiceRes.status, 200);
      const voiceJson = await voiceRes.json();
      assert.equal(voiceJson.ok, true);
      assert.ok(voiceJson.audioUrl, "TTS fallback should return synthesized audio URL");
      assert.deepEqual(seenTtsKeys, [env.GEMINI_FREE_API_KEY, env.GEMINI_API_KEY]);

      // Also verify existing GEMINI_API_KEY (free) -> GEMINI_PAID_API_KEY (paid) setup on Worker
      const seenPaidOrderKeys = [];
      const paidEnv = {
        APP_ACCESS_KEY: secret,
        SESSION_SIGNING_SECRET: secret,
        GEMINI_API_KEY: "AIzaExistingFreeKey0000000000",
        GEMINI_PAID_API_KEY: "AIzaPaidFallbackKey0000000000",
        APP_STORE: appStore
      };
      globalThis.fetch = async (url, init) => {
        const u = String(url);
        const k = init?.headers?.["x-goog-api-key"] || "";
        if (u.includes("generativelanguage.googleapis.com")) {
          seenPaidOrderKeys.push(k);
          if (k === paidEnv.GEMINI_API_KEY) {
            return new Response("Quota exhausted", { status: 429 });
          }
          return new Response(
            JSON.stringify({
              candidates: [
                {
                  content: {
                    parts: [
                      {
                        text: JSON.stringify({
                          title: "Paid Fallback Wing Entry",
                          side: "offense",
                          category: "6-on-5",
                          formation: "6-on-5",
                          initialBallHolder: "O1",
                          offense: [{ id: "O1", num: "1", x: 16, y: 20 }],
                          defense: [{ id: "X1", num: "X1", x: 24, y: 20 }],
                          actions: []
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
        throw new Error(`Unexpected fetch: ${u}`);
      };

      const paidHealthRes = await workerApp.fetch(
        new Request("https://iq.gowaterpolo.com/api/health", {
          headers: { Authorization: `Bearer ${token}` }
        }),
        paidEnv
      );
      const paidHealthJson = await paidHealthRes.json();
      assert.equal(paidHealthJson.geminiConfigured, true);
      assert.equal(paidHealthJson.geminiFallbackConfigured, true);

      const paidCoachRes = await workerApp.fetch(
        new Request("https://iq.gowaterpolo.com/api/coach/text-to-play", {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
          body: JSON.stringify({ description: "O1 passes to O5 weak post" })
        }),
        paidEnv
      );
      assert.equal(paidCoachRes.status, 200);
      const paidCoachJson = await paidCoachRes.json();
      assert.equal(paidCoachJson.title, "Paid Fallback Wing Entry");
      assert.ok(seenPaidOrderKeys[0] === paidEnv.GEMINI_API_KEY, "Existing GEMINI_API_KEY tried first");
      assert.ok(seenPaidOrderKeys.includes(paidEnv.GEMINI_PAID_API_KEY), "Falls back to GEMINI_PAID_API_KEY");
    } finally {
      globalThis.fetch = origFetch;
    }
  });
});
