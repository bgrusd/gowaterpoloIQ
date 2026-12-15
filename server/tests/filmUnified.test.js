import test from "node:test";
import assert from "node:assert/strict";
import {
  buildMergedFilmLibrary,
  deriveFilmStorageMeta,
  findCachedAiFrame,
  findOverlappingExtractedPlay,
  recordPass2UnifiedTraceData
} from "../services/filmLibraryService.js";

test("findOverlappingExtractedPlay reuses HD plays with >=50% overlap or +-4s timestamp hit", () => {
  const timeline = {
    videoId: "K1QPC4OHcCw",
    keyframes: [
      {
        id: "pass1-only",
        playStartSec: 40,
        outcomeSec: 56,
        hdVerified: false,
        callout: "Pass 1 rough scan"
      },
      {
        id: "hd-1",
        playStartSec: 120,
        outcomeSec: 142,
        hdVerified: true,
        callout: "6-on-5 skip pass to #5"
      },
      {
        id: "user-1",
        origin: "user",
        playStartSec: 250,
        outcomeSec: 270,
        tactical2D: { formation: "6v6 3-3", players: [], actions: [] },
        callout: "Coach draw"
      }
    ]
  };

  // Pass-1-only keyframe must NOT block Pass-2 HD extraction
  const pass1Check = findOverlappingExtractedPlay(timeline, { startSec: 38, endSec: 58, timestampSec: 45 });
  assert.equal(pass1Check.matched, false);

  // Overlapping window >= 50% on HD keyframe MUST hit cache
  const overlapHit = findOverlappingExtractedPlay(timeline, { startSec: 122, endSec: 146 });
  assert.equal(overlapHit.matched, true);
  assert.equal(overlapHit.index, 1);
  assert.equal(overlapHit.play.id, "hd-1");
  assert.ok(overlapHit.overlapRatio >= 0.5);

  // Point timestamp within [pStart - 4, pEnd + 4] hits user 2D play
  const tsHit = findOverlappingExtractedPlay(timeline, { timestampSec: 273 });
  assert.equal(tsHit.matched, true);
  assert.equal(tsHit.play.id, "user-1");

  // Unextracted clip window misses cleanly
  const miss = findOverlappingExtractedPlay(timeline, { startSec: 310, endSec: 338, timestampSec: 325 });
  assert.equal(miss.matched, false);
});

test("buildMergedFilmLibrary & deriveFilmStorageMeta label YouTube vs Team Film vs My Upload", () => {
  assert.deepEqual(deriveFilmStorageMeta({ sourceType: "youtube" }, "K1QPC4OHcCw"), {
    sourceType: "youtube",
    storageLabel: "YouTube"
  });
  assert.deepEqual(
    deriveFilmStorageMeta({ sourceType: "upload", assignedTeamIds: ["team-varsity"], ownerRole: "coach" }, "upl_1"),
    { sourceType: "upload", storageLabel: "Team Film" }
  );
  assert.deepEqual(
    deriveFilmStorageMeta({ sourceType: "upload", assignedTeamIds: [], ownerRole: "player" }, "upl_2"),
    { sourceType: "upload", storageLabel: "My Upload" }
  );

  const games = buildMergedFilmLibrary({
    timelines: {
      K1QPC4OHcCw: {
        videoId: "K1QPC4OHcCw",
        youtubeUrl: "https://www.youtube.com/watch?v=K1QPC4OHcCw",
        title: "Cal vs UCLA",
        analyzedAt: 1000,
        keyframes: [{ playStartSec: 10, outcomeSec: 25, formation: "6-on-5 4-2", callout: "Skip goal" }]
      },
      upl_demo1: {
        videoId: "upl_demo1",
        sourceType: "upload",
        title: "Saturday Scrimmage",
        analyzedAt: 2000,
        keyframes: [{ playStartSec: 50, outcomeSec: 70, formation: "6-on-6", callout: "Center seal" }]
      }
    },
    filmMeta: {
      upl_demo1: {
        videoId: "upl_demo1",
        sourceType: "upload",
        title: "Saturday Scrimmage",
        assignedTeamIds: ["team-varsity"],
        ownerRole: "coach",
        uploadStatus: "ready"
      },
      upl_pending: {
        videoId: "upl_pending",
        sourceType: "upload",
        title: "Still Uploading",
        uploadStatus: "uploading"
      }
    }
  });

  // Incomplete uploading item is hidden from library until ready
  assert.equal(games.length, 2);

  const uploadGame = games.find(g => g.videoId === "upl_demo1");
  assert.ok(uploadGame);
  assert.equal(uploadGame.sourceType, "upload");
  assert.equal(uploadGame.storageLabel, "Team Film");
  assert.equal(uploadGame.youtubeUrl, "");

  const ytGame = games.find(g => g.videoId === "K1QPC4OHcCw");
  assert.ok(ytGame);
  assert.equal(ytGame.sourceType, "youtube");
  assert.equal(ytGame.storageLabel, "YouTube");
});

test("recordPass2UnifiedTraceData harvests court homography and beat pins into findCachedAiFrame", () => {
  const store = {};
  const rec = recordPass2UnifiedTraceData(
    store,
    { videoId: "upl_demo1", sourceType: "upload", youtubeUrl: "" },
    {
      playStartSec: 120,
      modelUsed: "gemini-3.8-flash",
      courtCalibration: {
        attackDirection: "right-cage",
        goalSideLeft: { u: 0.68, v: 0.24 },
        goalSideRight: { u: 0.94, v: 0.58 },
        sixLeft: { u: 0.22, v: 0.28 },
        sixRight: { u: 0.42, v: 0.72 }
      },
      keyBeatDetections: [
        {
          timestampSec: 124,
          beatLabel: "Trigger Pass",
          detections: [
            { id: "O1", team: "offense", u: 0.35, v: 0.4, bbox: [0.36, 0.33, 0.44, 0.37], confidence: 0.92 },
            { id: "BALL", team: "ball", u: 0.36, v: 0.39, confidence: 0.88 }
          ]
        }
      ]
    }
  );

  assert.ok(rec);
  assert.equal(rec.savedFrames.length, 1);
  assert.equal(rec.entry.views.length, 1);
  assert.equal(rec.entry.frames.length, 1);

  // Instant trace lookup within +-2s hits harvested Pass-2 frame with 0 Gemini calls
  const hit = findCachedAiFrame(store, "upl_demo1", 125, 2);
  assert.ok(hit);
  assert.equal(hit.pins.length, 2);
  assert.deepEqual(hit.pins[0].bbox, [0.36, 0.33, 0.44, 0.37]);
});
