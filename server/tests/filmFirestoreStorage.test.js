import test from "node:test";
import assert from "node:assert/strict";
import {
  fetchTacticalTimelineFromFirestore,
  saveTacticalTimelineToFirestore
} from "../services/firebaseService.js";
import {
  invalidateCache,
  loadTimelineByVideo,
  loadTraceByVideo,
  saveTimelineByVideo,
  saveTraceByVideo
} from "../services/workerDataService.js";

function createInMemoryFirestoreFetch() {
  const docs = new Map();
  const calls = [];

  const mockFetch = async (url, init = {}) => {
    const u = new URL(String(url));
    const idx = u.pathname.indexOf("/documents/");
    const docPath = idx >= 0 ? decodeURIComponent(u.pathname.slice(idx + "/documents/".length)) : u.pathname;
    const method = String(init.method || "GET").toUpperCase();
    calls.push({ method, docPath });

    if (method === "GET") {
      const hit = docs.get(docPath);
      if (!hit) {
        return new Response(JSON.stringify({ error: { code: 404, message: "Not found" } }), {
          status: 404,
          headers: { "Content-Type": "application/json" }
        });
      }
      return new Response(JSON.stringify({ name: `projects/test-proj/databases/(default)/documents/${docPath}`, fields: hit.fields }), {
        status: 200,
        headers: { "Content-Type": "application/json" }
      });
    }

    if (method === "PATCH") {
      const body = JSON.parse(String(init.body || "{}"));
      docs.set(docPath, { fields: body.fields || {} });
      return new Response(JSON.stringify({ name: `projects/test-proj/databases/(default)/documents/${docPath}`, fields: body.fields || {} }), {
        status: 200,
        headers: { "Content-Type": "application/json" }
      });
    }

    return new Response("Method not allowed", { status: 405 });
  };

  return { docs, calls, mockFetch };
}

function createSpyKv(initial = {}) {
  const store = new Map(Object.entries(initial));
  const reads = [];
  const writes = [];
  const kv = {
    async kvGetOptional(_env, key) {
      reads.push(key);
      return store.has(key) ? store.get(key) : null;
    },
    async kvGet(_env, key, fallback) {
      reads.push(key);
      if (store.has(key)) return store.get(key);
      return typeof fallback === "function" ? fallback() : fallback;
    },
    async kvPut(_env, key, val) {
      writes.push(key);
      store.set(key, val);
    }
  };
  return { store, reads, writes, kv };
}

test("saveTacticalTimelineToFirestore + fetchTacticalTimelineFromFirestore round-trip full metadata", async () => {
  const origFetch = globalThis.fetch;
  const fsMock = createInMemoryFirestoreFetch();
  globalThis.fetch = fsMock.mockFetch;
  try {
    const fbCfg = { projectId: "test-proj", apiKey: "test-key" };
    const timeline = {
      videoId: "vidMeta1",
      youtubeUrl: "https://www.youtube.com/watch?v=vidMeta1",
      sourceType: "youtube",
      title: "Metadata Round-Trip Test",
      publishedAt: "2026-12-10",
      durationSec: 1842,
      depth: "full",
      aiMode: "live-gemini",
      aiProvider: "ai-studio",
      modelUsed: "gemini-3.8-flash",
      thumbnail: "https://i.ytimg.com/vi/vidMeta1/hqdefault.jpg",
      extractionMeta: { strategy: "adaptive-2pass", pass1Fps: 0.5 },
      analyzedAt: 1797400000000,
      hdUpgradedCount: 2,
      keyframes: [
        { id: "c1", tSec: 12, hdVerified: true, extractionVersion: 3 },
        { id: "c2", tSec: 45, hdVerified: true, extractionVersion: 3 },
        { id: "c3", tSec: 90, hdVerified: false, extractionVersion: 2 }
      ]
    };

    const saved = await saveTacticalTimelineToFirestore(timeline, "", fbCfg);
    assert.equal(saved.synced, true);

    const fetched = await fetchTacticalTimelineFromFirestore("vidMeta1", "", fbCfg);
    assert.equal(fetched.found, true);
    assert.equal(fetched.timeline.hdUpgradedCount, 2);
    assert.equal(fetched.timeline.publishedAt, "2026-12-10");
    assert.equal(fetched.timeline.durationSec, 1842);
    assert.equal(fetched.timeline.sourceType, "youtube");
    assert.equal(fetched.timeline.depth, "full");
    assert.equal(fetched.timeline.aiProvider, "ai-studio");
    assert.equal(fetched.timeline.thumbnail, "https://i.ytimg.com/vi/vidMeta1/hqdefault.jpg");
    assert.deepEqual(fetched.timeline.extractionMeta, { strategy: "adaptive-2pass", pass1Fps: 0.5 });
    assert.equal(fetched.timeline.keyframes.length, 3);
  } finally {
    globalThis.fetch = origFetch;
  }
});

test("saveTimelineByVideo and loadTimelineByVideo use Firestore-first without KV reads or writes", async () => {
  const origFetch = globalThis.fetch;
  const fsMock = createInMemoryFirestoreFetch();
  globalThis.fetch = fsMock.mockFetch;
  invalidateCache("");
  try {
    const fbCfg = { projectId: "test-proj", apiKey: "test-key" };
    const { kv, reads, writes } = createSpyKv({
      "timeline:vidFs1": { videoId: "vidFs1", title: "Stale KV", keyframes: [{ id: "old", tSec: 1 }] }
    });

    await saveTimelineByVideo({}, fbCfg, kv, {
      videoId: "vidFs1",
      title: "Fresh Firestore",
      keyframes: [{ id: "new1", tSec: 20, hdVerified: true, extractionVersion: 3 }]
    });

    assert.equal(writes.length, 0, "Firestore-first save must not write to KV");

    const loaded1 = await loadTimelineByVideo({}, fbCfg, kv, "vidFs1");
    assert.equal(loaded1.title, "Fresh Firestore");
    assert.equal(loaded1.keyframes[0].id, "new1");
    assert.equal(reads.length, 0, "Firestore-first load must not read KV when Firestore has doc");

    const fsGetCountBefore = fsMock.calls.filter((c) => c.method === "GET").length;
    const loaded2 = await loadTimelineByVideo({}, fbCfg, kv, "vidFs1");
    const fsGetCountAfter = fsMock.calls.filter((c) => c.method === "GET").length;
    assert.equal(loaded2.title, "Fresh Firestore");
    assert.equal(fsGetCountAfter, fsGetCountBefore, "Repeated load should hit isolate cache");

    // Writing invalidates isolate cache and updates Firestore cleanly
    await saveTimelineByVideo({}, fbCfg, kv, {
      videoId: "vidFs1",
      title: "Updated Firestore v2",
      keyframes: [{ id: "new2", tSec: 30, hdVerified: true, extractionVersion: 3 }]
    });
    const loaded3 = await loadTimelineByVideo({}, fbCfg, kv, "vidFs1");
    assert.equal(loaded3.title, "Updated Firestore v2");
    assert.equal(loaded3.keyframes[0].id, "new2");
    assert.equal(writes.length, 0);
  } finally {
    invalidateCache("");
    globalThis.fetch = origFetch;
  }
});

test("loadTimelineByVideo performs one-time KV fallback into Firestore without kvPut", async () => {
  const origFetch = globalThis.fetch;
  const fsMock = createInMemoryFirestoreFetch();
  globalThis.fetch = fsMock.mockFetch;
  invalidateCache("");
  try {
    const fbCfg = { projectId: "test-proj", apiKey: "test-key" };
    const { kv, reads, writes } = createSpyKv({
      "timeline:vidLegacy": {
        videoId: "vidLegacy",
        title: "Legacy KV Game",
        keyframes: [{ id: "k1", tSec: 10, hdVerified: false, extractionVersion: 2 }]
      }
    });

    const firstLoad = await loadTimelineByVideo({}, fbCfg, kv, "vidLegacy");
    assert.equal(firstLoad.title, "Legacy KV Game");
    assert.equal(reads.includes("timeline:vidLegacy"), true);
    assert.equal(writes.length, 0, "One-time backfill must not write back to KV");
    assert.equal(fsMock.docs.has("tacticalTimelines/vidLegacy"), true, "Fallback should seed Firestore");

    // Clear isolate cache and verify subsequent read comes solely from Firestore
    invalidateCache("film:");
    const readsBefore = reads.length;
    const secondLoad = await loadTimelineByVideo({}, fbCfg, kv, "vidLegacy");
    assert.equal(secondLoad.title, "Legacy KV Game");
    assert.equal(reads.length, readsBefore, "Subsequent read after backfill must come from Firestore");
  } finally {
    invalidateCache("");
    globalThis.fetch = origFetch;
  }
});

test("saveTraceByVideo and loadTraceByVideo use Firestore-first without KV writes", async () => {
  const origFetch = globalThis.fetch;
  const fsMock = createInMemoryFirestoreFetch();
  globalThis.fetch = fsMock.mockFetch;
  invalidateCache("");
  try {
    const fbCfg = { projectId: "test-proj", apiKey: "test-key" };
    const { kv, reads, writes } = createSpyKv({
      "filmTrace:vidTr1": { videoId: "vidTr1", views: [{ id: "stale" }], frames: [] }
    });

    await saveTraceByVideo({}, fbCfg, kv, {
      videoId: "vidTr1",
      views: [{ id: "v1", label: "Left Cage" }],
      frames: [{ id: "f1", timestampSec: 18 }]
    });
    assert.equal(writes.length, 0, "saveTraceByVideo must not write to KV when Firestore is enabled");

    const loaded = await loadTraceByVideo({}, fbCfg, kv, "vidTr1");
    assert.equal(loaded.views.length, 1);
    assert.equal(loaded.views[0].id, "v1");
    assert.equal(loaded.frames.length, 1);
    assert.equal(reads.length, 0, "loadTraceByVideo must read Firestore first without hitting KV");

    const fsGetsBefore = fsMock.calls.filter((c) => c.method === "GET").length;
    await loadTraceByVideo({}, fbCfg, kv, "vidTr1");
    assert.equal(
      fsMock.calls.filter((c) => c.method === "GET").length,
      fsGetsBefore,
      "Repeated trace read should hit isolate cache"
    );
  } finally {
    invalidateCache("");
    globalThis.fetch = origFetch;
  }
});
