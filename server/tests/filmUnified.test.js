import test from "node:test";
import assert from "node:assert/strict";
import {
  applyFilmMetaPatch,
  applyFilmTraceMutation,
  buildAiSnapshotFromPlay,
  buildMergedFilmLibrary,
  canActorAccessFilm,
  canActorManageFilm,
  cleanEmailList,
  computePossessionOverlap,
  deriveFilmStorageMeta,
  findCachedAiFrame,
  findOverlappingExtractedPlay,
  getPossessionBounds,
  mergeAiUpgradePreservingUserWork,
  mergeRescanTimelinePreservingUserWork,
  normalizeFilmVisibility,
  recordPass2UnifiedTraceData,
  upsertFilmMetaOnAnalyze
} from "../services/filmLibraryService.js";
import { GEMINI_MODEL_TIERS } from "../services/geminiVideoService.js";
import workerApp from "../../worker/index.js";
import { invalidateCache } from "../services/workerDataService.js";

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
      outcomeSec: 138,
      modelUsed: "gemini-3.6-flash",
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
  assert.equal(rec.entry.views[0].clipKey, "upl_demo1:120-138");
  assert.equal(rec.entry.views[0].clipStartSec, 120);
  assert.equal(rec.entry.views[0].clipEndSec, 138);

  // Instant trace lookup within +-2s hits harvested Pass-2 frame with 0 Gemini calls
  const hit = findCachedAiFrame(store, "upl_demo1", 125, 2);
  assert.ok(hit);
  assert.equal(hit.pins.length, 2);
  assert.deepEqual(hit.pins[0].bbox, [0.36, 0.33, 0.44, 0.37]);

  // Explicit options + cornersUV-only branch also preserves clipKey, clipStartSec, clipEndSec on saved AI view
  const recCornersOnly = recordPass2UnifiedTraceData(
    store,
    { videoId: "upl_demo1", sourceType: "upload", youtubeUrl: "" },
    {
      playStartSec: 210.4,
      outcomeSec: 227.6,
      modelUsed: "gemini-3.6-flash",
      courtCalibration: {
        attackDirection: "left-cage",
        goalSideLeft: { u: 0.06, v: 0.58 },
        goalSideRight: { u: 0.32, v: 0.24 },
        sixLeft: { u: 0.58, v: 0.72 },
        sixRight: { u: 0.78, v: 0.28 }
      }
    },
    { clipKey: "clip-2-210", clipStartSec: 210, clipEndSec: 228 }
  );

  assert.ok(recCornersOnly);
  assert.equal(recCornersOnly.savedFrames.length, 1);
  const cornersOnlyView = recCornersOnly.entry.views.find(v => v.id === recCornersOnly.savedFrames[0].viewId);
  assert.ok(cornersOnlyView);
  assert.equal(cornersOnlyView.clipKey, "clip-2-210");
  assert.equal(cornersOnlyView.clipStartSec, 210);
  assert.equal(cornersOnlyView.clipEndSec, 228);
});

test("normalizeFilmVisibility & cleanEmailList enforce defaults, non-admin system downgrade, and email sanitization", () => {
  // Defaults
  assert.equal(normalizeFilmVisibility(undefined, "youtube"), "system");
  assert.equal(normalizeFilmVisibility("", "youtube", { isAdmin: false, fallback: "private" }), "private");
  assert.equal(normalizeFilmVisibility(undefined, "upload"), "private");
  assert.equal(normalizeFilmVisibility("invalid", "upload"), "private");

  // Non-admins cannot set system
  assert.equal(normalizeFilmVisibility("system", "youtube", { isAdmin: false }), "private");
  assert.equal(normalizeFilmVisibility("system", "youtube", { isAdmin: false, fallback: "team" }), "team");
  assert.equal(normalizeFilmVisibility("system", "upload", { isAdmin: false }), "private");

  // Admins can set system
  assert.equal(normalizeFilmVisibility("system", "youtube", { isAdmin: true }), "system");
  assert.equal(normalizeFilmVisibility("system", "upload", { isAdmin: true }), "system");
  assert.equal(normalizeFilmVisibility("SHARED", "upload", { isAdmin: false }), "shared");

  // Email normalization, dedup, invalid rejection, and cap
  const cleaned = cleanEmailList(" Coach@Example.COM, invalid-email, coach@example.com; Player1@Test.io \n @bad.com ");
  assert.deepEqual(cleaned, ["coach@example.com", "player1@test.io"]);

  const many = Array.from({ length: 65 }, (_, i) => `user${i}@example.com`);
  assert.equal(cleanEmailList(many).length, 50);
});

test("canActorAccessFilm & canActorManageFilm enforce private, team, shared, system, legacy, and admin ACLs", () => {
  const admin = { uid: "admin-1", email: "admin@gwp.com", isAdmin: true };
  const coachA = { uid: "coach-a", email: "coacha@club.org", isAdmin: false };
  const playerTeam = { uid: "player-1", email: "p1@club.org", isAdmin: false };
  const sharedEmailUser = { uid: "guest-1", email: "GuestCoach@Club.org", isAdmin: false };
  const sharedUidUser = { uid: "guest-uid", email: "other@club.org", isAdmin: false };
  const outsider = { uid: "outsider-1", email: "stranger@elsewhere.com", isAdmin: false };

  const privateFilm = {
    videoId: "upl_priv",
    sourceType: "upload",
    visibility: "private",
    ownerUid: "coach-a",
    uploaderUid: "coach-a",
    assignedTeamIds: ["team-a"],
    sharedWithEmails: ["guestcoach@club.org"]
  };
  assert.equal(canActorAccessFilm(admin, privateFilm, []), true);
  assert.equal(canActorAccessFilm(coachA, privateFilm, []), true);
  assert.equal(canActorAccessFilm(playerTeam, privateFilm, ["team-a"]), false);
  assert.equal(canActorAccessFilm(sharedEmailUser, privateFilm, []), false);
  assert.equal(canActorAccessFilm(outsider, privateFilm, []), false);

  const teamFilm = {
    videoId: "upl_team",
    sourceType: "upload",
    visibility: "team",
    ownerUid: "coach-a",
    assignedTeamIds: ["team-a"]
  };
  assert.equal(canActorAccessFilm(playerTeam, teamFilm, ["team-a"]), true);
  assert.equal(canActorAccessFilm(outsider, teamFilm, ["team-b"]), false);

  const sharedFilm = {
    videoId: "upl_shared",
    sourceType: "upload",
    visibility: "shared",
    uploaderUid: "coach-a",
    assignedTeamIds: ["team-a"],
    sharedWithUids: ["guest-uid"],
    sharedWithEmails: ["guestcoach@club.org"]
  };
  assert.equal(canActorAccessFilm(coachA, sharedFilm, []), true);
  assert.equal(canActorAccessFilm(playerTeam, sharedFilm, ["team-a"]), true);
  assert.equal(canActorAccessFilm(sharedEmailUser, sharedFilm, []), true);
  assert.equal(canActorAccessFilm(sharedUidUser, sharedFilm, []), true);
  assert.equal(canActorAccessFilm(outsider, sharedFilm, []), false);

  const systemFilm = { videoId: "yt_sys", sourceType: "youtube", visibility: "system" };
  const legacyYoutubeFilm = { videoId: "yt_legacy", sourceType: "youtube" };
  assert.equal(canActorAccessFilm(outsider, systemFilm, []), true);
  assert.equal(canActorAccessFilm(outsider, legacyYoutubeFilm, []), true);

  // Management permissions
  assert.equal(canActorManageFilm(admin, privateFilm), true);
  assert.equal(canActorManageFilm(coachA, privateFilm), true);
  assert.equal(canActorManageFilm(coachA, sharedFilm), true);
  assert.equal(canActorManageFilm(sharedEmailUser, sharedFilm), false);
  assert.equal(canActorManageFilm(playerTeam, teamFilm), false);
  assert.equal(canActorManageFilm(outsider, legacyYoutubeFilm), false);
  assert.equal(canActorManageFilm(admin, legacyYoutubeFilm), true);
});

test("buildMergedFilmLibrary filters unauthorized films by actor & surfaces ACL metadata", () => {
  const timelines = {
    yt_legacy: {
      videoId: "yt_legacy",
      title: "Public NCAA Classic",
      analyzedAt: 1000,
      keyframes: [{ playStartSec: 10, outcomeSec: 25, formation: "6-on-5", callout: "Skip" }]
    }
  };
  const filmMeta = {
    upl_priv: {
      videoId: "upl_priv",
      sourceType: "upload",
      visibility: "private",
      ownerUid: "owner-1",
      uploaderUid: "owner-1",
      uploaderName: "Coach One",
      title: "Owner Private Scrimmage",
      uploadStatus: "ready",
      updatedAt: 2000
    },
    upl_team: {
      videoId: "upl_team",
      sourceType: "upload",
      visibility: "team",
      ownerUid: "owner-1",
      assignedTeamIds: ["team-varsity"],
      title: "Varsity Film",
      uploadStatus: "ready",
      updatedAt: 3000
    },
    upl_shared: {
      videoId: "upl_shared",
      sourceType: "upload",
      visibility: "shared",
      ownerUid: "owner-1",
      sharedWithEmails: ["invitee@club.org"],
      sharedWithUids: ["uid-invitee"],
      title: "Shared Scout Film",
      uploadStatus: "ready",
      updatedAt: 4000
    }
  };

  const owner = { uid: "owner-1", email: "owner@club.org", isAdmin: false };
  const teammate = { uid: "mate-1", email: "mate@club.org", isAdmin: false };
  const invitee = { uid: "other-u", email: "INVITEE@CLUB.ORG", isAdmin: false };
  const stranger = { uid: "stranger-1", email: "stranger@other.org", isAdmin: false };
  const admin = { uid: "admin-1", email: "admin@gwp.com", isAdmin: true };

  const ownerGames = buildMergedFilmLibrary({ timelines, filmMeta, actor: owner, actorTeamIds: [] });
  assert.deepEqual(ownerGames.map(g => g.videoId).sort(), ["upl_priv", "upl_shared", "upl_team", "yt_legacy"]);
  const privItem = ownerGames.find(g => g.videoId === "upl_priv");
  assert.equal(privItem.visibility, "private");
  assert.equal(privItem.storageLabel, "Private Film");
  assert.equal(privItem.canManage, true);
  assert.equal(privItem.ownerUid, "owner-1");

  const teammateGames = buildMergedFilmLibrary({ timelines, filmMeta, actor: teammate, actorTeamIds: ["team-varsity"] });
  assert.deepEqual(teammateGames.map(g => g.videoId).sort(), ["upl_team", "yt_legacy"]);
  assert.equal(teammateGames.find(g => g.videoId === "upl_team").canManage, false);

  const inviteeGames = buildMergedFilmLibrary({ timelines, filmMeta, actor: invitee, actorTeamIds: [] });
  assert.deepEqual(inviteeGames.map(g => g.videoId).sort(), ["upl_shared", "yt_legacy"]);

  const strangerGames = buildMergedFilmLibrary({ timelines, filmMeta, actor: stranger, actorTeamIds: [] });
  assert.deepEqual(strangerGames.map(g => g.videoId), ["yt_legacy"]);

  const adminGames = buildMergedFilmLibrary({ timelines, filmMeta, actor: admin, actorTeamIds: [] });
  assert.equal(adminGames.length, 4);
  assert.ok(adminGames.every(g => g.canManage === true));
});

test("upsertFilmMetaOnAnalyze & applyFilmMetaPatch preserve ownership and block non-admin system escalation", () => {
  const filmMeta = {};
  const coach = { uid: "coach-1", email: "coach@club.org", name: "Coach Kim", isAdmin: false };
  const created = upsertFilmMetaOnAnalyze(
    filmMeta,
    { videoId: "abc12345678", sourceType: "youtube", title: "Match 1" },
    { visibility: "system" },
    coach
  );
  assert.equal(created.visibility, "private");
  assert.equal(created.ownerUid, "coach-1");
  assert.equal(created.uploaderName, "Coach Kim");

  // Re-analyzing by another user must NOT overwrite existing visibility/ownerUid
  const other = { uid: "other-2", email: "other@club.org", isAdmin: true };
  const reanalyzed = upsertFilmMetaOnAnalyze(
    filmMeta,
    { videoId: "abc12345678", sourceType: "youtube" },
    { visibility: "system" },
    other
  );
  assert.equal(reanalyzed.visibility, "private");
  assert.equal(reanalyzed.ownerUid, "coach-1");

  // Patch by owner updates sharedWithEmails and downgrades system -> team when assignedTeamIds provided
  const patched = applyFilmMetaPatch(
    filmMeta,
    {},
    {
      videoId: "abc12345678",
      visibility: "system",
      assignedTeamIds: ["team-1"],
      sharedWithEmails: [" Assistant@Club.org ", "bad-email"]
    },
    coach
  );
  assert.equal(patched.ok, true);
  assert.equal(patched.meta.visibility, "team");
  assert.deepEqual(patched.meta.sharedWithEmails, ["assistant@club.org"]);
  assert.equal(patched.meta.ownerUid, "coach-1");
});

test("applyFilmTraceMutation preserves clipKey and valid stepNumber on saved frames and strips invalid values", () => {
  const store = {};
  const validCorners = {
    goalSideLeft: { x: 0.54, y: 0.22 },
    goalSideRight: { x: 0.96, y: 0.68 },
    sixLeft: { x: 0.14, y: 0.30 },
    sixRight: { x: 0.32, y: 0.82 }
  };
  const validPins = [
    { uid: "u1", id: "O1", team: "offense", label: "1", u: 0.3, v: 0.4 }
  ];

  const longClipKey = `  ${"k".repeat(150)}  `;
  const savedValid = applyFilmTraceMutation(store, {
    videoId: "K1QPC4OHcCw",
    frame: {
      id: "frame-clip-1",
      timestampSec: 42,
      source: "manual",
      attackDirection: "right-cage",
      corners: validCorners,
      pins: validPins,
      clipKey: longClipKey,
      stepNumber: 3,
      createdAt: 5000
    }
  });
  assert.equal(savedValid.ok, true);
  assert.equal(savedValid.frames.length, 1);
  assert.equal(savedValid.frames[0].clipKey, "k".repeat(120));
  assert.equal(savedValid.frames[0].stepNumber, 3);

  // Invalid negative, zero, out-of-range (>30), float, and NaN stepNumber values are rejected cleanly
  for (const [idx, badStep] of [-2, 0, 31, 2.5, NaN, "not-a-number", true].entries()) {
    const res = applyFilmTraceMutation(store, {
      videoId: "K1QPC4OHcCw",
      frame: {
        id: `frame-bad-${idx}`,
        timestampSec: 60 + idx * 5,
        source: "manual",
        attackDirection: "right-cage",
        corners: validCorners,
        pins: validPins,
        clipKey: "   ",
        stepNumber: badStep,
        createdAt: 6000 + idx
      }
    });
    assert.equal(res.ok, true);
    const saved = res.frames.find((f) => f.id === `frame-bad-${idx}`);
    assert.ok(saved);
    assert.equal("stepNumber" in saved, false);
    assert.equal("clipKey" in saved, false);
  }
});

test("GEMINI_MODEL_TIERS defines 3 clean routing tiers without deprecated models", () => {
  const tierNames = ["VISION_TACTICAL", "FAST_TACTICAL", "LITE_WORKHORSE"];
  for (const name of tierNames) {
    assert.ok(Array.isArray(GEMINI_MODEL_TIERS[name]), `${name} must be an array`);
    assert.ok(GEMINI_MODEL_TIERS[name].length > 0, `${name} must be non-empty`);
    assert.equal(GEMINI_MODEL_TIERS[name].includes("gemini-3.5-flash"), false, `${name} must not include gemini-3.5-flash`);
    assert.equal(GEMINI_MODEL_TIERS[name].includes("gemini-2.5-flash"), false, `${name} must not include gemini-2.5-flash`);
  }
  assert.equal(GEMINI_MODEL_TIERS.LITE_WORKHORSE[0], "gemini-3.5-flash-lite");
  assert.deepEqual(GEMINI_MODEL_TIERS.VISION_TACTICAL.slice(0, 2), ["gemini-3.8-flash", "gemini-4-hydrogen"]);
  assert.equal(GEMINI_MODEL_TIERS.FAST_TACTICAL[0], "gemini-3.8-flash");
});

test("mergeRescanTimelinePreservingUserWork preserves user plays and revised AI clips across +-3s shifted rescans", () => {
  const userPlay = {
    id: "kf-user-1",
    origin: "user",
    tSec: 60,
    playStartSec: 60,
    outcomeSec: 78,
    endSec: 78,
    outcome: "Coach Corner Draw",
    label: "Coach Corner Draw",
    playCall: "4-2 Skip",
    formation: "6-on-5 4-2",
    callout: "Skip weakside to #5",
    tactical2D: { formation: "6-on-5 4-2", players: [{ id: "O1", x: 20, y: 30 }], actions: [] },
    coachVerified: true,
    revisions: [
      { id: "rev-1", authorName: "Coach", authorRole: "coach", label: "Coach Corner Draw", description: "Skip weakside" }
    ]
  };

  const revisedAiClip = {
    id: "kf-ai-revised",
    tSec: 120,
    playStartSec: 120,
    outcomeSec: 138,
    endSec: 138,
    outcome: "Coach Edited Goal",
    label: "Coach Edited Goal",
    callout: "Coach override on perimeter drive",
    tactical2D: { formation: "6-on-6 3-3", players: [{ id: "O2", x: 40, y: 25 }], actions: [] },
    coachVerified: true,
    aiOriginal: {
      label: "Old AI Label",
      outcome: "Old AI Label",
      description: "Old AI callout",
      tSec: 120,
      playStartSec: 120
    },
    revisions: [
      { id: "rev-coach-2", authorName: "Coach", authorRole: "coach", label: "Coach Edited Goal", description: "Coach override" }
    ]
  };

  const unprotectedOldAi = {
    id: "kf-old-ai",
    tSec: 200,
    playStartSec: 200,
    outcomeSec: 215,
    outcome: "Stale Turnover"
  };

  // Fresh AI scan shifts +-3s on the userPlay and revisedAiClip, drops stale unprotected clip, and adds a new clip at 260s
  const freshScan = [
    {
      id: "fresh-1",
      tSec: 63,
      playStartSec: 63,
      outcomeSec: 81,
      outcome: "AI 6-on-5 Goal",
      label: "AI 6-on-5 Goal",
      formation: "6-on-5 3-3",
      callout: "Fresh AI pass-1 scan",
      hdVerified: false
    },
    {
      id: "fresh-2",
      tSec: 117,
      playStartSec: 117,
      outcomeSec: 135,
      outcome: "AI Drive Goal",
      label: "AI Drive Goal",
      callout: "Fresh AI description at -3s",
      courtCalibration: { attackDirection: "right-cage" },
      hdVerified: false
    },
    {
      id: "fresh-3",
      tSec: 260,
      playStartSec: 260,
      outcomeSec: 278,
      outcome: "Counterattack Goal",
      label: "Counterattack Goal"
    }
  ];

  const merged = mergeRescanTimelinePreservingUserWork([userPlay, revisedAiClip, unprotectedOldAi], freshScan);

  // Must NOT duplicate the +-3s shifted clips, and stale unprotected AI clip is replaced
  assert.equal(merged.length, 3);
  assert.deepEqual(merged.map((k) => k.id), ["kf-user-1", "kf-ai-revised", "fresh-3"]);

  // User-origin play keeps all user work and updates aiOriginal underneath
  const mUser = merged[0];
  assert.equal(mUser.origin, "user");
  assert.equal(mUser.outcome, "Coach Corner Draw");
  assert.equal(mUser.playStartSec, 60);
  assert.equal(mUser.revisions.length, 1);
  assert.equal(mUser.aiOriginal.outcome, "AI 6-on-5 Goal");
  assert.equal(mUser.aiOriginal.callout, "Fresh AI pass-1 scan");
  assert.equal(mUser.hdVerified, false);

  // Revised AI clip keeps coach label/callout/revisions and refreshes aiOriginal + courtCalibration
  const mRev = merged[1];
  assert.equal(mRev.outcome, "Coach Edited Goal");
  assert.equal(mRev.callout, "Coach override on perimeter drive");
  assert.equal(mRev.revisions.length, 1);
  assert.equal(mRev.revisions[0].id, "rev-coach-2");
  assert.equal(mRev.aiOriginal.outcome, "AI Drive Goal");
  assert.equal(mRev.aiOriginal.playStartSec, 117);
  assert.deepEqual(mRev.courtCalibration, { attackDirection: "right-cage" });
});

test("mergeAiUpgradePreservingUserWork protects user-built plays and coach revisions during Pass-2 Extract Clip", () => {
  const coachClip = {
    id: "kf-coach-1",
    origin: "user",
    tSec: 90,
    playStartSec: 90,
    outcomeSec: 108,
    endSec: 108,
    outcome: "Custom X-Play",
    label: "Custom X-Play",
    playCall: "X-Wing",
    formation: "6-on-6 3-3",
    callout: "Double screen on 2-3",
    description: "Double screen on 2-3",
    tactical2D: { formation: "6-on-6 3-3", players: [{ id: "O3", x: 55, y: 40 }], actions: [{ from: "O3", to: "goal" }] },
    coachVerified: true,
    revisions: [
      { id: "rev-orig-1", authorName: "Coach", authorRole: "coach", label: "Custom X-Play", description: "Double screen on 2-3" },
      { id: "rev-2", authorName: "Coach v2", baseAuthorName: "Coach", authorRole: "coach", label: "Custom X-Play v2", description: "Updated timing" }
    ]
  };

  const pass2Upgrade = {
    tSec: 92,
    playStartSec: 92,
    outcomeSec: 111,
    endSec: 111,
    outcome: "Perimeter Shot Saved",
    label: "Perimeter Shot Saved",
    formation: "6-on-6 Half-Court",
    callout: "HD pass-2 observed perimeter shot saved by GK",
    tactical2D: { formation: "6-on-6 Half-Court", players: [{ id: "O1", x: 10, y: 10 }], actions: [] },
    courtCalibration: { attackDirection: "left-cage", goalSideLeft: { u: 0.1, v: 0.5 }, goalSideRight: { u: 0.3, v: 0.2 }, sixLeft: { u: 0.6, v: 0.7 }, sixRight: { u: 0.8, v: 0.3 } },
    keyBeatDetections: [{ timestampSec: 96, detections: [{ id: "O1", team: "offense", u: 0.4, v: 0.5 }] }],
    extractedRange: { startSec: 84, endSec: 114 },
    fpsUsed: 2,
    modelUsed: "gemini-3.8-flash",
    hdVerified: true
  };

  const upgradedProtected = mergeAiUpgradePreservingUserWork(coachClip, pass2Upgrade);

  // User/coach top-level play, timestamps, and revisions[] must remain untouched
  assert.equal(upgradedProtected.origin, "user");
  assert.equal(upgradedProtected.outcome, "Custom X-Play");
  assert.equal(upgradedProtected.label, "Custom X-Play");
  assert.equal(upgradedProtected.playCall, "X-Wing");
  assert.equal(upgradedProtected.formation, "6-on-6 3-3");
  assert.equal(upgradedProtected.callout, "Double screen on 2-3");
  assert.equal(upgradedProtected.description, "Double screen on 2-3");
  assert.equal(upgradedProtected.tSec, 90);
  assert.equal(upgradedProtected.playStartSec, 90);
  assert.equal(upgradedProtected.outcomeSec, 108);
  assert.deepEqual(upgradedProtected.tactical2D, coachClip.tactical2D);
  assert.equal(upgradedProtected.coachVerified, true);
  assert.equal(upgradedProtected.revisions.length, 2);
  assert.equal(upgradedProtected.revisions[1].authorName, "Coach v2");

  // HD metadata & refreshed aiOriginal must be attached cleanly
  assert.equal(upgradedProtected.hdVerified, true);
  assert.deepEqual(upgradedProtected.courtCalibration, pass2Upgrade.courtCalibration);
  assert.deepEqual(upgradedProtected.keyBeatDetections, pass2Upgrade.keyBeatDetections);
  assert.deepEqual(upgradedProtected.extractedRange, { startSec: 84, endSec: 114 });
  assert.equal(upgradedProtected.fpsUsed, 2);
  assert.equal(upgradedProtected.modelUsed, "gemini-3.8-flash");
  assert.equal(upgradedProtected.aiOriginal.outcome, "Perimeter Shot Saved");
  assert.equal(upgradedProtected.aiOriginal.hdVerified, true);

  // Unprotected AI clip upgrades normally
  const plainAi = { id: "kf-plain", tSec: 40, playStartSec: 40, outcomeSec: 55, outcome: "Pass 1 Guess" };
  const upgradedPlain = mergeAiUpgradePreservingUserWork(plainAi, pass2Upgrade);
  assert.equal(upgradedPlain.id, "kf-plain");
  assert.equal(upgradedPlain.outcome, "Perimeter Shot Saved");
  assert.equal(upgradedPlain.hdVerified, true);

  // Fuzzy possession helpers sanity check
  const bounds = getPossessionBounds({ tSec: 50 });
  assert.deepEqual(bounds, { startSec: 50, endSec: 68 });
  const overlap = computePossessionOverlap({ playStartSec: 90, outcomeSec: 108 }, { startSec: 94, endSec: 112 });
  assert.equal(overlap.isSamePossession, true);
  assert.equal(overlap.overlapSec, 14);
  assert.equal(overlap.startDiff, 4);

  const snap = buildAiSnapshotFromPlay({ outcome: "Goal", tSec: 10 });
  assert.equal("playCall" in snap, false);
  assert.equal(snap.label, "Goal");
});

function createFilmTestKv() {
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

async function signFilmTestToken({ email, uid, role = "coach", secret }) {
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

test("PATCH /api/ai/film-play supports deleteRevisionId with author/coach permissions and aiOriginal fallback", async () => {
  const { backing, appStore } = createFilmTestKv();
  const env = {
    APP_ACCESS_KEY: "test-access-key",
    SESSION_SIGNING_SECRET: "film-rev-delete-secret",
    APP_STORE: appStore
  };
  invalidateCache();

  const coachToken = await signFilmTestToken({
    email: "coach.b@club.org",
    uid: "uid-coach-b",
    role: "coach",
    secret: env.SESSION_SIGNING_SECRET
  });
  const player1Token = await signFilmTestToken({
    email: "player1@club.org",
    uid: "uid-player-1",
    role: "player",
    secret: env.SESSION_SIGNING_SECRET
  });
  const player2Token = await signFilmTestToken({
    email: "player2@club.org",
    uid: "uid-player-2",
    role: "player",
    secret: env.SESSION_SIGNING_SECRET
  });

  // Seed an AI-base clip with 0 revisions initially
  const videoId = "yt_rev_test_1";
  backing.set(
    `timeline:${videoId}`,
    JSON.stringify({
      videoId,
      youtubeUrl: `https://www.youtube.com/watch?v=${videoId}`,
      title: "Revision Delete Test",
      keyframes: [
        {
          id: "kf-ai-1",
          tSec: 30,
          playStartSec: 30,
          endSec: 48,
          outcomeSec: 48,
          outcome: "AI 6-on-5 Goal",
          label: "AI 6-on-5 Goal",
          callout: "AI detected weakside skip",
          tactical2D: { formation: "6v5 4-2", players: [{ id: "O1", x: 20, y: 30 }], actions: [] }
        }
      ]
    })
  );

  // Coach adds a revision on kf-ai-1
  const addCoachRevRes = await workerApp.fetch(
    new Request("https://iq.gowaterpolo.com/api/ai/film-play", {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${coachToken}`
      },
      body: JSON.stringify({
        videoId,
        keyframeIdx: 0,
        id: "kf-ai-1",
        patch: {
          label: "Coach 4-2 Adjustment",
          playCall: "California 4-2",
          description: "Hold 4-spot longer",
          authorName: "Coach Brandon",
          authorRole: "coach",
          saveMode: "new-version"
        }
      })
    }),
    env
  );
  assert.equal(addCoachRevRes.status, 200);
  const afterCoachJson = await addCoachRevRes.json();
  const coachRevId = afterCoachJson.play.revisions[0].id;
  assert.equal(afterCoachJson.play.revisions.length, 1);

  // Player 1 adds their own revision on kf-ai-1
  const addPlayerRevRes = await workerApp.fetch(
    new Request("https://iq.gowaterpolo.com/api/ai/film-play", {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${player1Token}`
      },
      body: JSON.stringify({
        videoId,
        keyframeIdx: 0,
        id: "kf-ai-1",
        patch: {
          label: "Player 1 Read",
          description: "Defender dropped early",
          authorName: "Maya",
          authorRole: "player",
          saveMode: "new-version"
        }
      })
    }),
    env
  );
  assert.equal(addPlayerRevRes.status, 200);
  const afterPlayerJson = await addPlayerRevRes.json();
  assert.equal(afterPlayerJson.play.revisions.length, 2);
  const playerRevId = afterPlayerJson.play.revisions[1].id;

  // Player 2 cannot delete Coach's or Player 1's revision (403)
  const forbiddenRes = await workerApp.fetch(
    new Request("https://iq.gowaterpolo.com/api/ai/film-play", {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${player2Token}`
      },
      body: JSON.stringify({
        videoId,
        keyframeIdx: 0,
        id: "kf-ai-1",
        deleteRevisionId: playerRevId
      })
    }),
    env
  );
  assert.equal(forbiddenRes.status, 403);

  // Player 1 CAN delete their own revision; Coach revision remains intact
  const playerSelfDelRes = await workerApp.fetch(
    new Request("https://iq.gowaterpolo.com/api/ai/film-play", {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${player1Token}`
      },
      body: JSON.stringify({
        videoId,
        keyframeIdx: 0,
        id: "kf-ai-1",
        deleteRevisionId: playerRevId
      })
    }),
    env
  );
  assert.equal(playerSelfDelRes.status, 200);
  const afterSelfDel = await playerSelfDelRes.json();
  assert.equal(afterSelfDel.deletedRevisionId, playerRevId);
  assert.equal(afterSelfDel.play.revisions.length, 1);
  assert.equal(afterSelfDel.play.revisions[0].id, coachRevId);
  assert.equal(afterSelfDel.play.label, "Coach 4-2 Adjustment");

  // Unknown revision id returns 404
  const missingRevRes = await workerApp.fetch(
    new Request("https://iq.gowaterpolo.com/api/ai/film-play", {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${coachToken}`
      },
      body: JSON.stringify({
        videoId,
        keyframeIdx: 0,
        id: "kf-ai-1",
        deleteRevisionId: "rev-does-not-exist"
      })
    }),
    env
  );
  assert.equal(missingRevRes.status, 404);

  // Coach deletes the remaining Coach revision -> base AI clip remains & restores aiOriginal
  const coachDelRes = await workerApp.fetch(
    new Request("https://iq.gowaterpolo.com/api/ai/film-play", {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${coachToken}`
      },
      body: JSON.stringify({
        videoId,
        keyframeIdx: 0,
        id: "kf-ai-1",
        deleteRevisionId: coachRevId
      })
    }),
    env
  );
  assert.equal(coachDelRes.status, 200);
  const afterCoachDel = await coachDelRes.json();
  assert.equal(afterCoachDel.play.revisions.length, 0);
  assert.equal(afterCoachDel.play.label, "AI 6-on-5 Goal");
  assert.equal(afterCoachDel.play.callout, "AI detected weakside skip");
  assert.equal(afterCoachDel.play.coachVerified, false);
  assert.equal(afterCoachDel.keyframes.length, 1);
});
