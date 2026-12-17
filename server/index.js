/**
 * goWaterPolo IQ Full-Stack Server (Node 22, zero external dependencies).
 *
 * Serves:
 *   - REST API (/api/*) for Auth, Firebase Sync, Reaction-Time Telemetry,
 *     Watched Clips, 4 IQ Training Modes, and the Admin YouTube -> Gemini Automation Panel
 *   - Frontend SPA (/public/index.html)
 */

import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

import { createDatabase, hydrateDrillWith2D } from "./db.js";
import {
  TACTICAL_SITUATIONS,
  INITIAL_GLOSSARY_TERMS,
  INITIAL_GAME_PLANS,
  INITIAL_MATCHUP_STRATEGIES
} from "./playbooks/playbookExtras.js";
import { searchYouTubeVideos, resolveYouTubeUrl } from "./services/youtubeService.js";
import {
  applyBeatMarkersToKeyframe,
  applyFilmMetaPatch,
  applyFilmTraceMutation,
  buildMergedFilmLibrary,
  computePossessionOverlap,
  findCachedAiFrame,
  formatCachedAiDetection,
  getFilmTraceEntry,
  hasPlayContentFieldsInPatch,
  mergeAiUpgradePreservingUserWork,
  mergeRescanTimelinePreservingUserWork,
  recordAiFrameDetection,
  recordPass2UnifiedTraceData,
  sanitizeBeatMarkers,
  subscribeFilmPlaylist,
  syncFilmPlaylists,
  upsertFilmMetaOnAnalyze
} from "./services/filmLibraryService.js";
import {
  SUPPORTED_GEMINI_MODELS,
  DEFAULT_GEMINI_MODEL,
  resolveGeminiApiKey,
  analyzeYouTubeVideoToDrills,
  extractTacticalGameTimeline,
  deepAnalyzePlayClip,
  resolveSavedCourtCalibration,
  reviewWhiteboardPlayWithGemini,
  buildWhiteboardPlayFromText,
  convertSketchImageToPlay,
  explainPlayWithGemini,
  spotlightCapInPlayWithGemini,
  sliceCoachPlayToDrillsWithGemini,
  gradeRationaleWithGemini,
  detectFramePlayersAndCourt,
  narratePlayBeat
} from "./services/geminiVideoService.js";
import {
  getFirebaseConfig,
  firebaseSignUp,
  firebaseSignIn,
  pushUserDocumentToFirestore,
  pushPublishedDrillToFirestore,
  fetchVideoAnalysisFromFirestore,
  saveVideoAnalysisToFirestore,
  fetchTacticalTimelineFromFirestore,
  saveTacticalTimelineToFirestore,
  saveCoachDraftToFirestore,
  saveFilmTraceToFirestore,
  fetchFilmTraceFromFirestore
} from "./services/firebaseService.js";
import {
  composeFullName,
  formatPrivacyDisplayName,
  normalizeSplitNameFields,
  sanitizePlayFilmLink,
  sanitizePlaybookCollection
} from "./services/workerDataService.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(__dirname, "..", "public");
const activeAutoHdJobs = new Set();
const playVoiceCache = new Map();

function pcmToWavBuffer(pcmBuf, sampleRate = 24000, channels = 1, bitsPerSample = 16) {
  const dataLen = pcmBuf.byteLength;
  const header = Buffer.alloc(44);
  header.write("RIFF", 0);
  header.writeUInt32LE(36 + dataLen, 4);
  header.write("WAVE", 8);
  header.write("fmt ", 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(channels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(sampleRate * channels * (bitsPerSample / 8), 28);
  header.writeUInt16LE(channels * (bitsPerSample / 8), 32);
  header.writeUInt16LE(bitsPerSample, 34);
  header.write("data", 36);
  header.writeUInt32LE(dataLen, 40);
  return Buffer.concat([header, pcmBuf]);
}

function buildFilmTactical2DSnapshot(k) {
  if (!k) return undefined;
  if (k.tactical2D && Array.isArray(k.tactical2D.players)) return k.tactical2D;
  if (!Array.isArray(k.offense) && !Array.isArray(k.defense)) return undefined;
  return {
    formation: k.formation,
    actions: Array.isArray(k.actions) ? k.actions : [],
    players: [
      ...(k.offense || []).map(p => ({
        id: p.id,
        label: p.num || String(p.id || "").replace("O", ""),
        team: "offense",
        x: p.x,
        y: p.y,
        ...(p.id === k.ballHolder ? { hasBall: true } : {})
      })),
      ...(k.defense || []).map(p => ({
        id: p.id,
        label: p.num || p.id,
        team: "defense",
        x: p.x,
        y: p.y
      })),
      { id: "GK", label: "GK", team: "gk", x: 50, y: 11 }
    ]
  };
}

function buildFilmAiOriginalSnapshot(k) {
  const baseLabel = k.label || `${k.quarter ? `${k.quarter} · ` : ""}${k.outcome || k.formation || "Play"}`;
  const tSec = Number.isFinite(Number(k.tSec)) ? Number(k.tSec) : undefined;
  const playStartSec = Number.isFinite(Number(k.playStartSec)) ? Number(k.playStartSec) : tSec;
  const tactical2D = buildFilmTactical2DSnapshot(k);
  return {
    label: String(baseLabel).trim(),
    description: String(k.callout ?? k.description ?? "").trim(),
    ...(k.formation ? { formation: String(k.formation).trim() } : {}),
    ...(tactical2D ? { tactical2D } : {}),
    ...(tSec !== undefined ? { tSec } : {}),
    ...(playStartSec !== undefined ? { playStartSec } : {})
  };
}

function applyFilmKeyframePatch(cur, body, fallbackIdx) {
  const patch = body.patch || body;
  const hasBeatMarkersPatch = Array.isArray(patch.beatMarkers) || Array.isArray(body.beatMarkers);
  if (hasBeatMarkersPatch && !hasPlayContentFieldsInPatch(patch)) {
    return applyBeatMarkersToKeyframe(cur, body, fallbackIdx);
  }
  const rawBeatMarkers = Array.isArray(patch.beatMarkers) ? patch.beatMarkers : body.beatMarkers;
  const nextBeatMarkers = hasBeatMarkersPatch
    ? sanitizeBeatMarkers(rawBeatMarkers)
    : Array.isArray(cur.beatMarkers)
    ? sanitizeBeatMarkers(cur.beatMarkers)
    : undefined;
  const now = Date.now();
  const isUserOrigin = cur.origin === "user";
  const aiOriginal = isUserOrigin ? cur.aiOriginal : (cur.aiOriginal || buildFilmAiOriginalSnapshot(cur));
  const authorRole = (patch.authorRole || body.authorRole) === "player" ? "player" : "coach";
  const authorName = String(
    patch.authorName || body.authorName || (authorRole === "player" ? "Player" : "Coach")
  ).trim() || (authorRole === "player" ? "Player" : "Coach");
  const nextLabel = String(
    patch.label || patch.outcome || cur.outcome || cur.label || "Play"
  ).trim();
  const nextDesc = patch.description !== undefined
    ? String(patch.description).trim()
    : patch.callout !== undefined
      ? String(patch.callout).trim()
      : String(cur.callout ?? cur.description ?? "").trim();
  const nextPlayCall = patch.playCall !== undefined
    ? (String(patch.playCall).trim() || undefined)
    : cur.playCall;
  const nextFormation = patch.formation !== undefined
    ? (String(patch.formation).trim() || undefined)
    : cur.formation;
  const nextMatchedPlayId = patch.matchedPlayId !== undefined
    ? (String(patch.matchedPlayId).trim() || undefined)
    : cur.matchedPlayId;
  const rawCourtMode = patch.courtMode ?? body.courtMode ?? patch.tactical2D?.courtMode ?? cur.courtMode ?? cur.tactical2D?.courtMode;
  const nextCourtMode = rawCourtMode === "full" ? "full" : rawCourtMode === "half" ? "half" : undefined;
  const rawStepDescriptions = Array.isArray(patch.stepDescriptions)
    ? patch.stepDescriptions
    : Array.isArray(body.stepDescriptions)
      ? body.stepDescriptions
      : Array.isArray(cur.stepDescriptions)
        ? cur.stepDescriptions
        : undefined;
  const nextStepDescriptions = rawStepDescriptions
    ? rawStepDescriptions.map((s) => String(s || "").trim()).filter(Boolean)
    : undefined;
  const baseTactical2D = patch.tactical2D !== undefined
    ? patch.tactical2D
    : (cur.tactical2D || aiOriginal?.tactical2D);
  const nextTactical2D = baseTactical2D
    ? { ...baseTactical2D, ...(nextCourtMode && !baseTactical2D.courtMode ? { courtMode: nextCourtMode } : {}) }
    : undefined;
  const source = ["playbook", "ai-voice", "manual"].includes(patch.source) ? patch.source : "manual";

  const rawStart = patch.playStartSec !== undefined ? patch.playStartSec : patch.tSec;
  const hasTime = rawStart !== undefined && rawStart !== null && Number.isFinite(Number(rawStart));
  const resolvedStart = hasTime
    ? Math.max(0, Math.round(Number(rawStart)))
    : Math.max(0, Math.round(Number(cur.playStartSec ?? cur.tSec ?? 0)));
  const rawEnd = patch.endSec !== undefined ? patch.endSec : patch.outcomeSec;
  const hasEnd = rawEnd !== undefined && rawEnd !== null && Number.isFinite(Number(rawEnd));
  const resolvedEnd = hasEnd
    ? Math.max(resolvedStart + 3, Math.round(Number(rawEnd)))
    : (Number.isFinite(Number(cur.endSec ?? cur.outcomeSec)) && Number(cur.endSec ?? cur.outcomeSec) > resolvedStart
        ? Math.round(Number(cur.endSec ?? cur.outcomeSec))
        : (hasTime ? resolvedStart + 30 : undefined));

  const saveMode = patch.saveMode || body.saveMode;
  const isNewVersion = saveMode === "new-version" || patch.revisionId === "__new__";
  const existingRevs = Array.isArray(cur.revisions) ? [...cur.revisions] : [];
  if (isNewVersion && isUserOrigin && existingRevs.length === 0) {
    const origAuthor = String(cur.authorName || authorName).trim() || authorName;
    const origBase = String(cur.baseAuthorName || origAuthor).replace(/\s+v\d+$/i, "").trim() || origAuthor;
    const origEnd = Number.isFinite(Number(cur.endSec ?? cur.outcomeSec))
      ? Math.round(Number(cur.endSec ?? cur.outcomeSec))
      : undefined;
    existingRevs.push({
      id: `rev-orig-${now}-${Math.random().toString(36).slice(2, 6)}`,
      authorName: origAuthor,
      baseAuthorName: origBase,
      authorRole: cur.authorRole === "player" ? "player" : "coach",
      label: String(cur.label || cur.outcome || "Play").trim(),
      ...(cur.playCall ? { playCall: String(cur.playCall).trim() } : {}),
      ...(cur.formation ? { formation: String(cur.formation).trim() } : {}),
      description: String(cur.callout ?? cur.description ?? "").trim(),
      ...(origEnd !== undefined ? { endSec: origEnd } : {}),
      ...(cur.tactical2D ? { tactical2D: cur.tactical2D } : {}),
      ...(cur.matchedPlayId ? { matchedPlayId: String(cur.matchedPlayId).trim() } : {}),
      source: ["playbook", "ai-voice", "manual"].includes(cur.source) ? cur.source : "manual",
      updatedAt: Number(cur.updatedAt) || now
    });
  }

  const baseAuthorName = authorName.replace(/\s+v\d+$/i, "").trim() || authorName;
  let finalAuthorName = authorName;
  let matchIdx = -1;
  let revId;
  if (isNewVersion) {
    const alreadyVersioned = /\s+v\d+$/i.test(authorName);
    const sameBaseCount = existingRevs.filter(r => {
      const rBase = String(r?.baseAuthorName || r?.authorName || "").replace(/\s+v\d+$/i, "").trim().toLowerCase();
      return rBase === baseAuthorName.toLowerCase();
    }).length;
    const exactCollision = existingRevs.some(
      r => String(r?.authorName || "").trim().toLowerCase() === finalAuthorName.toLowerCase()
    );
    if ((!alreadyVersioned && sameBaseCount >= 1) || exactCollision) {
      let verNum = Math.max(2, sameBaseCount + 1);
      finalAuthorName = `${baseAuthorName} v${verNum}`;
      while (existingRevs.some(r => String(r?.authorName || "").trim().toLowerCase() === finalAuthorName.toLowerCase())) {
        verNum += 1;
        finalAuthorName = `${baseAuthorName} v${verNum}`;
      }
    }
    revId = `rev-${now}-${Math.random().toString(36).slice(2, 6)}`;
  } else {
    matchIdx = existingRevs.findIndex(r =>
      (patch.revisionId && r.id === patch.revisionId) ||
      (!patch.revisionId && r.authorRole === authorRole && String(r.authorName || "").trim().toLowerCase() === authorName.toLowerCase())
    );
    revId = matchIdx >= 0
      ? existingRevs[matchIdx].id
      : String(patch.revisionId || `rev-${now}-${Math.random().toString(36).slice(2, 6)}`);
  }

  const revision = {
    id: revId,
    authorName: finalAuthorName,
    baseAuthorName,
    authorRole,
    label: nextLabel,
    ...(nextPlayCall ? { playCall: nextPlayCall } : {}),
    ...(nextFormation ? { formation: nextFormation } : {}),
    description: nextDesc,
    ...(resolvedEnd !== undefined ? { endSec: resolvedEnd } : {}),
    ...(nextCourtMode ? { courtMode: nextCourtMode } : {}),
    ...(nextStepDescriptions?.length ? { stepDescriptions: nextStepDescriptions } : {}),
    ...(nextTactical2D ? { tactical2D: nextTactical2D } : {}),
    ...(nextMatchedPlayId ? { matchedPlayId: nextMatchedPlayId } : {}),
    source,
    updatedAt: now
  };
  if (matchIdx >= 0) existingRevs[matchIdx] = revision;
  else existingRevs.push(revision);

  return {
    ...cur,
    id: cur.id || `kf-${fallbackIdx}-${Math.round(Number(cur.playStartSec ?? cur.tSec ?? 0))}`,
    ...(aiOriginal ? { aiOriginal } : {}),
    ...(hasTime ? { tSec: resolvedStart, playStartSec: resolvedStart } : {}),
    ...(resolvedEnd !== undefined ? { outcomeSec: resolvedEnd, endSec: resolvedEnd } : {}),
    ...(patch.quarter ? { quarter: String(patch.quarter).toUpperCase() } : {}),
    outcome: nextLabel,
    label: nextLabel,
    ...(nextPlayCall ? { playCall: nextPlayCall } : {}),
    ...(nextFormation ? { formation: nextFormation } : {}),
    ...(nextCourtMode ? { courtMode: nextCourtMode } : {}),
    ...(nextStepDescriptions?.length ? { stepDescriptions: nextStepDescriptions } : {}),
    callout: nextDesc,
    ...(nextTactical2D ? { tactical2D: nextTactical2D } : {}),
    ...(nextMatchedPlayId ? { matchedPlayId: nextMatchedPlayId } : {}),
    ...(nextBeatMarkers !== undefined ? { beatMarkers: nextBeatMarkers } : {}),
    revisions: existingRevs,
    coachVerified: authorRole === "coach" ? true : Boolean(cur.coachVerified)
  };
}

function createUserFilmKeyframe(body) {
  const now = Date.now();
  const authorRole = body.authorRole === "player" ? "player" : "coach";
  const authorName = String(body.authorName || (authorRole === "player" ? "Player" : "Coach")).trim() ||
    (authorRole === "player" ? "Player" : "Coach");
  const tSec = Math.max(0, Math.round(Number(body.tSec ?? body.playStartSec ?? 0)));
  const rawEnd = body.endSec !== undefined ? body.endSec : body.outcomeSec;
  const hasEnd = rawEnd !== undefined && rawEnd !== null && Number.isFinite(Number(rawEnd));
  const endSec = hasEnd ? Math.max(tSec + 3, Math.round(Number(rawEnd))) : tSec + 30;
  const label = String(body.outcome || body.label || "Key Play").trim();
  const playCall = body.playCall ? String(body.playCall).trim() : undefined;
  const formation = String(body.formation || body.tactical2D?.formation || "6-on-6 Half-Court").trim();
  const callout = String(body.callout ?? body.description ?? "").trim();
  const rawCourtMode = body.courtMode ?? body.tactical2D?.courtMode;
  const courtMode = rawCourtMode === "full" ? "full" : rawCourtMode === "half" ? "half" : undefined;
  const stepDescriptions = Array.isArray(body.stepDescriptions)
    ? body.stepDescriptions.map((s) => String(s || "").trim()).filter(Boolean)
    : undefined;
  const tactical2D = body.tactical2D
    ? { ...body.tactical2D, ...(courtMode && !body.tactical2D.courtMode ? { courtMode } : {}) }
    : undefined;
  const matchedPlayId = body.matchedPlayId ? String(body.matchedPlayId).trim() : undefined;
  const source = ["playbook", "ai-voice", "manual"].includes(body.source) ? body.source : "manual";
  const id = String(body.id || `kf-user-${now}-${Math.random().toString(36).slice(2, 6)}`);
  const beatMarkers = Array.isArray(body.beatMarkers) ? sanitizeBeatMarkers(body.beatMarkers) : undefined;
  const initialRev = {
    id: `rev-${now}-${Math.random().toString(36).slice(2, 6)}`,
    authorName,
    authorRole,
    label,
    ...(playCall ? { playCall } : {}),
    ...(formation ? { formation } : {}),
    ...(courtMode ? { courtMode } : {}),
    ...(stepDescriptions?.length ? { stepDescriptions } : {}),
    description: callout,
    endSec,
    ...(tactical2D ? { tactical2D } : {}),
    ...(matchedPlayId ? { matchedPlayId } : {}),
    source,
    updatedAt: now
  };
  return {
    id,
    origin: "user",
    tSec,
    playStartSec: tSec,
    outcomeSec: endSec,
    endSec,
    extractionVersion: 2,
    ...(body.quarter ? { quarter: String(body.quarter).toUpperCase() } : {}),
    outcome: label,
    label,
    ...(playCall ? { playCall } : {}),
    formation,
    ...(courtMode ? { courtMode } : {}),
    ...(stepDescriptions?.length ? { stepDescriptions } : {}),
    callout,
    ...(tactical2D ? { tactical2D } : {}),
    ...(matchedPlayId ? { matchedPlayId } : {}),
    ...(beatMarkers !== undefined ? { beatMarkers } : {}),
    authorName,
    authorRole,
    coachVerified: authorRole === "coach",
    revisions: [initialRev]
  };
}

function loadDotEnv() {
  const envPath = path.join(__dirname, "..", ".env");
  if (!fs.existsSync(envPath)) return;
  for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    const k = trimmed.slice(0, eq).trim();
    const v = trimmed.slice(eq + 1).trim().replace(/^["']|["']$/g, "");
    if (k && !(k in process.env)) process.env[k] = v;
  }
}

loadDotEnv();

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let raw = "";
    req.on("data", chunk => {
      raw += chunk;
      if (raw.length > 5_000_000) {
        reject(new Error("Payload too large"));
        req.destroy();
      }
    });
    req.on("end", () => {
      if (!raw.trim()) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error("Invalid JSON body"));
      }
    });
    req.on("error", reject);
  });
}

function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET,POST,PATCH,DELETE,OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization, X-GWP-App-Key"
  });
  res.end(body);
}

function getBearerToken(req) {
  const auth = req.headers.authorization || "";
  if (auth.startsWith("Bearer ")) return auth.slice(7).trim();
  return "";
}

function isAdminEmail(email) {
  const list = (process.env.ADMIN_EMAILS || "coach@gowaterpoloiq.demo,admin@gowaterpoloiq.demo")
    .split(",")
    .map(s => s.trim().toLowerCase())
    .filter(Boolean);
  return list.includes((email || "").toLowerCase());
}

export function createAppServer({ dbPath } = {}) {
  const db = createDatabase(dbPath);

  function getActiveFirebaseCfg() {
    return getFirebaseConfig({
      apiKey: db.data.settings.firebaseApiKey,
      projectId: db.data.settings.firebaseProjectId
    });
  }

  function getActiveGeminiKey(overrideKey = "") {
    return resolveGeminiApiKey(overrideKey || db.data.settings.geminiApiKey);
  }

  function requireAuth(req, res) {
    const sess = db.getSession(getBearerToken(req));
    if (!sess) {
      sendJson(res, 401, { error: "Unauthorized — please sign in." });
      return null;
    }
    return sess;
  }

  function requireAdmin(req, res) {
    const sess = requireAuth(req, res);
    if (!sess) return null;
    if (sess.user.role !== "admin" && sess.user.role !== "coach") {
      sendJson(res, 403, { error: "Coach or Admin privileges required." });
      return null;
    }
    return sess;
  }

  function ensureVideoCacheMap() {
    if (!db.data.videoAnalyses || typeof db.data.videoAnalyses !== "object") {
      db.data.videoAnalyses = {};
    }
    return db.data.videoAnalyses;
  }

  async function getCachedVideoAnalysis(videoId, firebaseIdToken = "") {
    if (!videoId) return null;
    const cacheMap = ensureVideoCacheMap();
    if (cacheMap[videoId] && Array.isArray(cacheMap[videoId].drills) && cacheMap[videoId].drills.length) {
      return { source: "local-cache", entry: cacheMap[videoId] };
    }
    const fbCfg = getActiveFirebaseCfg();
    if (fbCfg.enabled) {
      const remote = await fetchVideoAnalysisFromFirestore(videoId, firebaseIdToken, fbCfg);
      if (remote.found && remote.entry) {
        cacheMap[videoId] = remote.entry;
        db.save();
        return { source: "firestore", entry: remote.entry };
      }
    }
    return null;
  }

  async function storeCachedVideoAnalysis(video, hydratedDrills, meta, firebaseIdToken = "") {
    if (!video?.videoId || !hydratedDrills?.length) return { firestoreSaved: false };
    const cacheMap = ensureVideoCacheMap();
    const entry = {
      videoId: video.videoId,
      youtubeUrl: video.youtubeUrl,
      title: video.title,
      channelTitle: video.channelTitle || "YouTube",
      thumbnail: video.thumbnail || `https://i.ytimg.com/vi/${video.videoId}/mqdefault.jpg`,
      modelUsed: meta.modelUsed || DEFAULT_GEMINI_MODEL,
      aiProvider: meta.aiProvider || "ai-studio",
      aiMode: meta.aiMode || "live-gemini",
      analyzedAt: Date.now(),
      drills: hydratedDrills
    };
    cacheMap[video.videoId] = entry;
    db.save();

    const fbCfg = getActiveFirebaseCfg();
    if (!fbCfg.enabled) return { firestoreSaved: false, firestoreReason: "firebase-not-configured" };
    const fsRes = await saveVideoAnalysisToFirestore(entry, firebaseIdToken, fbCfg);
    return { firestoreSaved: Boolean(fsRes.synced), firestoreReason: fsRes.reason || "" };
  }

  async function runIngestionJob(jobId, videos, opts, adminSession) {
    const job = db.data.jobs.find(j => j.id === jobId);
    if (!job) return;

    job.status = "running";
    job.stage = "Checking Firestore AI cache & connecting to Gemini Pipeline...";
    job.progress = 10;
    db.save();

    const generatedDrillIds = [];
    const warnings = [];
    let cacheHits = 0;

    try {
      for (let i = 0; i < videos.length; i++) {
        const vid = videos[i];
        job.stage = `Checking cache / analyzing video ${i + 1}/${videos.length}: ${vid.title.slice(0, 48)}...`;
        job.progress = Math.round(15 + (i / Math.max(1, videos.length)) * 70);
        db.save();

        const cached = !opts.forceReanalyze
          ? await getCachedVideoAnalysis(vid.videoId, adminSession.firebaseIdToken)
          : null;

        let res;
        let fromCache = false;
        if (cached) {
          fromCache = true;
          cacheHits += 1;
          res = {
            aiMode: `cached-${cached.source}`,
            aiProvider: cached.entry.aiProvider,
            modelUsed: cached.entry.modelUsed,
            drills: cached.entry.drills
          };
        } else {
          res = await analyzeYouTubeVideoToDrills(vid, {
            apiKey: getActiveGeminiKey(),
            projectId: getActiveFirebaseCfg().projectId,
            model: opts.model || db.data.settings.geminiModel || DEFAULT_GEMINI_MODEL,
            maxDrills: opts.maxDrillsPerVideo || 3,
            allowSimulation: Boolean(opts.allowSimulation)
          });
        }

        job.aiMode = res.aiMode;
        if (res.warning) warnings.push(res.warning);

        const hydratedBatch = [];
        for (const rawDrill of res.drills) {
          const existing = db.data.drills.find(d => d.id === rawDrill.id);
          const hydrated = existing || hydrateDrillWith2D({
            ...rawDrill,
            status: opts.autoPublish ? "published" : "draft",
            createdBy: adminSession.user.uid,
            createdAt: rawDrill.createdAt || Date.now()
          });
          if (!existing) db.data.drills.unshift(hydrated);
          hydratedBatch.push(hydrated);
          generatedDrillIds.push(hydrated.id);

          if (hydrated.status === "published" && adminSession.firebaseIdToken) {
            await pushPublishedDrillToFirestore(hydrated, adminSession.firebaseIdToken, getActiveFirebaseCfg());
          }
        }

        if (!fromCache && res.aiMode === "live-gemini") {
          await storeCachedVideoAnalysis(vid, hydratedBatch, res, adminSession.firebaseIdToken);
        }
        db.save();
      }

      job.status = "completed";
      job.progress = 100;
      job.generatedDrillIds = generatedDrillIds;
      job.cacheHits = cacheHits;
      job.warnings = warnings;
      job.stage = `Done — ${generatedDrillIds.length} occlusion drill(s)${cacheHits ? ` (${cacheHits} loaded from cache · 0 tokens)` : ""}.`;
      job.completedAt = Date.now();
      db.save();
    } catch (err) {
      job.status = "failed";
      job.stage = `Failed: ${err.message}`;
      job.error = err.message;
      db.save();
    }
  }

  const server = http.createServer(async (req, res) => {
    try {
      if (req.method === "OPTIONS") {
        res.writeHead(204, {
          "Access-Control-Allow-Origin": "*",
          "Access-Control-Allow-Methods": "GET,POST,PATCH,DELETE,OPTIONS",
          "Access-Control-Allow-Headers": "Content-Type, Authorization, X-GWP-App-Key"
        });
        return res.end();
      }

      const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
      const p = url.pathname;

      // ---------- HEALTH & CONFIG ----------
      if (req.method === "GET" && p === "/api/health") {
        const fbCfg = getActiveFirebaseCfg();
        return sendJson(res, 200, {
          ok: true,
          version: "2.0.0",
          defaultGeminiModel: db.data.settings.geminiModel || DEFAULT_GEMINI_MODEL,
          supportedModels: SUPPORTED_GEMINI_MODELS,
          firebaseEnabled: fbCfg.enabled,
          firebaseProjectId: fbCfg.projectId,
          youtubeApiConfigured: Boolean(db.data.settings.youtubeApiKey || process.env.YOUTUBE_API_KEY),
          geminiApiConfigured: Boolean(getActiveGeminiKey())
        });
      }

      // ---------- AUTHENTICATION ----------
      if (req.method === "POST" && p === "/api/auth/demo") {
        const body = await readJsonBody(req);
        const uid = body.role === "admin" ? "coach_admin" : "demo_athlete";
        const user = db.data.users[uid];
        const token = db.createSession(uid, "");
        return sendJson(res, 200, { token, user: db.sanitizeUser(user) });
      }

      function formatFirebaseAuthError(err) {
        const msg = String(err?.message || "");
        if (msg.includes("EMAIL_EXISTS")) return { status: 409, error: "An account with this email already exists. Switch to Sign In." };
        if (msg.includes("INVALID_LOGIN_CREDENTIALS") || msg.includes("INVALID_PASSWORD") || msg.includes("EMAIL_NOT_FOUND")) {
          return { status: 401, error: "Invalid email or password. Double-check your credentials or create an account." };
        }
        if (msg.includes("INVALID_EMAIL")) return { status: 400, error: "Please enter a valid email address." };
        if (msg.includes("WEAK_PASSWORD")) return { status: 400, error: "Password must be at least 6 characters." };
        if (msg.includes("TOO_MANY_ATTEMPTS")) return { status: 429, error: "Too many failed attempts. Please wait a moment and try again." };
        return { status: 400, error: msg || "Authentication failed." };
      }

      if (req.method === "POST" && p === "/api/auth/signup") {
        const body = await readJsonBody(req);
        const email = String(body.email || "").trim().toLowerCase();
        const password = String(body.password || "");
        if (!email || !email.includes("@") || password.length < 6) {
          return sendJson(res, 400, { error: "Please enter a valid email address and a password of at least 6 characters." });
        }

        const fbCfg = getActiveFirebaseCfg();
        let uid = `usr_${email.replace(/[^a-z0-9]/g, "_")}`;
        let firebaseIdToken = "";

        if (fbCfg.enabled) {
          try {
            const fbRes = await firebaseSignUp(email, password, fbCfg);
            uid = fbRes.localId;
            firebaseIdToken = fbRes.idToken;
          } catch (err) {
            const mapped = formatFirebaseAuthError(err);
            return sendJson(res, mapped.status, { error: mapped.error });
          }
        } else if (db.data.users[uid]) {
          return sendJson(res, 409, { error: "An account with this email already exists. Switch to Sign In." });
        }

        const role = body.role === "admin" || isAdminEmail(email) ? "admin" : "athlete";
        const signupNames = normalizeSplitNameFields(body, {}, email.split("@")[0]);
        const newUser = {
          uid,
          email,
          passwordHash: db.hashPassword(password),
          name: signupNames.name || email.split("@")[0],
          firstName: signupNames.firstName,
          lastName: signupNames.lastName,
          role,
          position: String(body.position || "Driver / Perimeter"),
          level: String(body.level || "High School / Club"),
          team: String(body.team || "").trim(),
          iqRating: 1240,
          srs: {},
          attempts: [],
          watchedClips: {},
          createdAt: Date.now()
        };
        db.data.users[uid] = newUser;
        const token = db.createSession(uid, firebaseIdToken);
        if (firebaseIdToken) {
          await pushUserDocumentToFirestore(newUser, firebaseIdToken, fbCfg);
        }
        return sendJson(res, 201, { token, firebaseConnected: Boolean(firebaseIdToken), user: db.sanitizeUser(newUser) });
      }

      if (req.method === "POST" && p === "/api/auth/login") {
        const body = await readJsonBody(req);
        const email = String(body.email || "").trim().toLowerCase();
        const password = String(body.password || "");
        if (!email || !password) {
          return sendJson(res, 400, { error: "Email and password are required." });
        }
        const fbCfg = getActiveFirebaseCfg();

        let user = Object.values(db.data.users).find(u => u.email.toLowerCase() === email);
        let firebaseIdToken = "";

        if (fbCfg.enabled) {
          try {
            const fbRes = await firebaseSignIn(email, password, fbCfg);
            firebaseIdToken = fbRes.idToken;
            if (!user) {
              user = {
                uid: fbRes.localId,
                email,
                passwordHash: "",
                name: email.split("@")[0],
                role: isAdminEmail(email) ? "admin" : "athlete",
                position: "Driver / Perimeter",
                level: "High School / Club",
                team: "",
                iqRating: 1240,
                srs: {},
                attempts: [],
                watchedClips: {},
                createdAt: Date.now()
              };
              db.data.users[user.uid] = user;
            }
          } catch (err) {
            const mapped = formatFirebaseAuthError(err);
            return sendJson(res, mapped.status, { error: mapped.error });
          }
        } else {
          if (!user || user.passwordHash !== db.hashPassword(password)) {
            return sendJson(res, 401, { error: "Invalid email or password." });
          }
        }

        const token = db.createSession(user.uid, firebaseIdToken);
        return sendJson(res, 200, { token, firebaseConnected: Boolean(firebaseIdToken), user: db.sanitizeUser(user) });
      }

      if (req.method === "POST" && p === "/api/auth/logout") {
        db.deleteSession(getBearerToken(req));
        return sendJson(res, 200, { ok: true });
      }

      if (req.method === "GET" && p === "/api/auth/me") {
        const sess = requireAuth(req, res);
        if (!sess) return;
        return sendJson(res, 200, { user: db.sanitizeUser(sess.user) });
      }

      if (req.method === "PATCH" && p === "/api/profile") {
        const sess = requireAuth(req, res);
        if (!sess) return;
        const body = await readJsonBody(req);
        if (body.firstName !== undefined || body.lastName !== undefined || body.name !== undefined) {
          const resolvedNames = normalizeSplitNameFields(body, sess.user);
          sess.user.name = resolvedNames.name || sess.user.name;
          sess.user.firstName = resolvedNames.firstName;
          sess.user.lastName = resolvedNames.lastName;
        }
        if (body.position) sess.user.position = String(body.position);
        if (body.level) sess.user.level = String(body.level);
        if (typeof body.team === "string") sess.user.team = body.team.trim();
        if (body.role === "admin" || body.role === "athlete") sess.user.role = body.role;
        db.save();
        if (sess.firebaseIdToken) {
          await pushUserDocumentToFirestore(sess.user, sess.firebaseIdToken, getActiveFirebaseCfg());
        }
        return sendJson(res, 200, { user: db.sanitizeUser(sess.user) });
      }

      // ---------- DRILLS & TELEMETRY ----------
      if (req.method === "GET" && p === "/api/drills") {
        const includeDrafts = url.searchParams.get("includeDrafts") === "true";
        const sess = db.getSession(getBearerToken(req));
        const isAdmin = sess && (sess.user.role === "admin" || sess.user.role === "coach");
        const drills = includeDrafts && isAdmin
          ? db.data.drills
          : db.data.drills.filter(d => d.status !== "draft");
        return sendJson(res, 200, { drills });
      }

      if (req.method === "POST" && p === "/api/drills") {
        const sess = requireAdmin(req, res);
        if (!sess) return;
        const body = await readJsonBody(req);
        const drill = hydrateDrillWith2D({
          ...body,
          id: body.id || `coach-${Date.now()}`,
          status: body.status || "published",
          createdBy: sess.user.uid,
          createdAt: Date.now()
        });
        db.data.drills.unshift(drill);
        db.save();
        if (sess.firebaseIdToken) {
          await pushPublishedDrillToFirestore(drill, sess.firebaseIdToken, getActiveFirebaseCfg());
        }
        return sendJson(res, 201, { drill });
      }

      if (req.method === "POST" && p === "/api/attempts") {
        const sess = requireAuth(req, res);
        if (!sess) return;
        const body = await readJsonBody(req);
        const reactionMs = Math.max(150, Math.min(60000, Math.round(Number(body.reactionMs) || 1500)));
        const score = Math.max(0, Math.min(100, Math.round(Number(body.score) || 0)));
        const correct = Boolean(body.correct);
        const clipId = String(body.clipId || `clip-${Date.now()}`);
        const clipTitle = String(body.clipTitle || "Water Polo Drill");
        const category = String(body.category || "6-on-5 Powerplay");
        const mode = String(body.mode || "Pause & Predict");

        const attempt = {
          id: `att-${Date.now()}-${Math.floor(Math.random() * 999)}`,
          mode,
          category,
          clipId,
          clipTitle,
          score,
          correct,
          reactionMs,
          ts: Date.now()
        };

        sess.user.attempts.push(attempt);
        if (sess.user.attempts.length > 400) sess.user.attempts = sess.user.attempts.slice(-400);

        const prevClip = sess.user.watchedClips[clipId] || {
          clipId, title: clipTitle, category, mode,
          views: 0, bestScore: 0, bestRtMs: null, lastWatchedAt: Date.now()
        };
        prevClip.views += 1;
        prevClip.bestScore = Math.max(prevClip.bestScore || 0, score);
        prevClip.bestRtMs = prevClip.bestRtMs ? Math.min(prevClip.bestRtMs, reactionMs) : reactionMs;
        prevClip.lastWatchedAt = Date.now();
        sess.user.watchedClips[clipId] = prevClip;

        const speedBonus = correct && reactionMs < 1800 ? 6 : (correct && reactionMs < 3200 ? 3 : 0);
        const delta = score >= 85 ? (14 + speedBonus) : score >= 60 ? 5 : -8;
        sess.user.iqRating = Math.max(800, (sess.user.iqRating || 1240) + delta);
        db.save();

        if (sess.firebaseIdToken) {
          await pushUserDocumentToFirestore(sess.user, sess.firebaseIdToken, getActiveFirebaseCfg());
        }
        return sendJson(res, 201, { attempt, user: db.sanitizeUser(sess.user) });
      }

      if (req.method === "POST" && p === "/api/watched") {
        const sess = requireAuth(req, res);
        if (!sess) return;
        const body = await readJsonBody(req);
        const clipId = String(body.clipId || `vid-${Date.now()}`);
        const prev = sess.user.watchedClips[clipId] || {
          clipId,
          title: String(body.title || "Match Film"),
          category: String(body.category || "Real Match Film"),
          mode: String(body.mode || "Real Match Film"),
          views: 0,
          bestScore: 0,
          bestRtMs: null,
          lastWatchedAt: Date.now()
        };
        prev.views += 1;
        prev.lastWatchedAt = Date.now();
        sess.user.watchedClips[clipId] = prev;
        db.save();
        return sendJson(res, 200, { watchedClip: prev });
      }

      if (req.method === "POST" && p === "/api/srs") {
        const sess = requireAuth(req, res);
        if (!sess) return;
        const body = await readJsonBody(req);
        const days = Math.max(0, Math.min(30, Number(body.intervalDays ?? 1)));
        const drillId = String(body.drillId || "");
        if (!drillId) return sendJson(res, 400, { error: "drillId required" });
        sess.user.srs[drillId] = {
          intervalDays: days,
          dueAt: Date.now() + days * 86400000,
          reps: (sess.user.srs[drillId]?.reps || 0) + 1
        };
        db.save();
        return sendJson(res, 200, { srs: sess.user.srs });
      }

      // ---------- RESET ATHLETE STATS & PROGRESS ----------
      if (req.method === "POST" && p === "/api/progress/reset") {
        const sess = requireAuth(req, res);
        if (!sess) return;
        sess.user.attempts = [];
        sess.user.watchedClips = {};
        sess.user.srs = {};
        sess.user.iqRating = 1240;
        db.save();
        if (sess.firebaseIdToken) {
          await pushUserDocumentToFirestore(sess.user, sess.firebaseIdToken, getActiveFirebaseCfg());
        }
        return sendJson(res, 200, { ok: true, user: db.sanitizeUser(sess.user) });
      }

      // ---------- ROLE-BASED ONBOARDING & TEAM JOIN CODES (GATEKEEPING + AUTO-ROSTER) ----------
      function makeJoinCode(teamName) {
        const prefix = String(teamName || "GWP").replace(/[^A-Za-z0-9]/g, "").toUpperCase().slice(0, 3) || "GWP";
        const suffix = Math.random().toString(36).toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 3).padEnd(3, "7");
        return `${prefix}-${suffix}`;
      }

      const VALID_COACH_INVITE_CODES = new Set([
        "GWP-COACH-2026",
        "GWP-BETA",
        "GOWATERPOLO",
        String(process.env.COACH_INVITE_CODE || "").trim().toUpperCase()
      ].filter(Boolean));

      const joinLookupMatch = p.match(/^\/api\/teams\/join\/([^/]+)$/);
      if (req.method === "GET" && joinLookupMatch) {
        const code = decodeURIComponent(joinLookupMatch[1]).trim().toUpperCase();
        const team = (db.data.teams || []).find(t => String(t.joinCode || "").toUpperCase() === code);
        if (!team) return sendJson(res, 404, { error: `No team found with Join Code "${code}". Ask your coach for their 6-character code.` });
        return sendJson(res, 200, {
          team: { id: team.id, name: team.name, club: team.club || "goWaterPolo Club", level: team.level, joinCode: team.joinCode, playerCount: (team.players || []).length }
        });
      }

      if (req.method === "POST" && p === "/api/auth/onboard") {
        const body = await readJsonBody(req);
        const role = body.role === "coach" ? "coach" : "player";
        const { firstName, lastName, name } = normalizeSplitNameFields(body);
        if (!name) return sendJson(res, 400, { error: "Please enter your name." });
        if (!Array.isArray(db.data.teams)) db.data.teams = [];

        if (role === "coach") {
          const inviteCode = String(body.inviteCode || "").trim().toUpperCase();
          if (inviteCode && !VALID_COACH_INVITE_CODES.has(inviteCode)) {
            return sendJson(res, 403, { error: `Invalid Coach Beta Code ("${inviteCode}"). Use GWP-COACH-2026 during beta.` });
          }
          const teamName = String(body.teamName || `${(firstName || name.split(" ")[0])}'s Squad`).trim();
          const club = String(body.club || "goWaterPolo Club").trim();
          const level = String(body.ageGroup || body.level || "14U / Club").trim();
          const joinCode = makeJoinCode(teamName);
          const team = {
            id: `team-${Date.now()}`,
            name: teamName,
            club,
            level,
            joinCode,
            coachName: name,
            coachUid: `coach-${Date.now()}`,
            players: []
          };
          db.data.teams.unshift(team);
          db.save();
          return sendJson(res, 201, {
            ok: true,
            role: "coach",
            profile: { name, firstName, lastName, role: "coach", club, teamId: team.id, teamName: team.name, joinCode },
            team,
            shareUrl: `https://iq.gowaterpolo.com/?join=${encodeURIComponent(joinCode)}`
          });
        } else {
          // Player Onboarding -> validates Team Join Code & auto-populates Coach Roster!
          const joinCode = String(body.joinCode || "").trim().toUpperCase();
          let team = joinCode
            ? db.data.teams.find(t => String(t.joinCode || "").toUpperCase() === joinCode)
            : db.data.teams[0];
          if (joinCode && !team) {
            return sendJson(res, 404, { error: `Team code "${joinCode}" not found. Double-check with your coach.` });
          }
          const capNum = String(body.capNum || body.cap || "").trim() || String((team?.players?.length || 0) + 2);
          const position = String(body.position || "Attacker / Driver").trim();
          const handedness = body.handedness === "left" ? "left" : "right";
          const playerObj = {
            id: `pl-${Date.now()}`,
            name,
            firstName,
            lastName,
            capNum,
            cap: capNum,
            position,
            handedness,
            ageGroup: String(body.ageGroup || team?.level || "14U").trim(),
            iqRating: 1240,
            accuracy: null,
            avgRtMs: 0,
            totalAttempts: 0,
            focusArea: "6-on-6 Front Court",
            joinedAt: Date.now()
          };
          if (team) {
            if (!Array.isArray(team.players)) team.players = [];
            team.players.push(playerObj);
            db.save();
          }
          return sendJson(res, 201, {
            ok: true,
            role: "player",
            profile: { ...playerObj, role: "player", teamId: team?.id || null, teamName: team?.name || "Solo Athlete", joinCode: team?.joinCode || "" },
            team: team ? { id: team.id, name: team.name, joinCode: team.joinCode } : null
          });
        }
      }

      // ---------- COACH TEAMS & ROSTER MANAGEMENT ----------
      if (req.method === "GET" && p === "/api/coach/teams") {
        if (!Array.isArray(db.data.teams)) db.data.teams = [];
        let dirty = false;
        db.data.teams.forEach((team, idx) => {
          if (!team.joinCode) {
            team.joinCode = idx === 0 ? "LJU-14N" : makeJoinCode(team.name);
            dirty = true;
          }
        });
        if (dirty) db.save();
        const enriched = db.data.teams.map(team => ({
          ...team,
          joinCode: team.joinCode,
          shareUrl: `https://iq.gowaterpolo.com/?join=${encodeURIComponent(team.joinCode)}`,
          players: (team.players || []).map(pl => {
            const liveUser = db.data.users[pl.id];
            if (!liveUser) return pl;
            const atts = liveUser.attempts || [];
            const avgRtMs = atts.length ? Math.round(atts.reduce((s, a) => s + a.reactionMs, 0) / atts.length) : (pl.avgRtMs || 0);
            const accuracy = atts.length ? Math.round((atts.filter(a => a.correct).length / atts.length) * 100) : pl.accuracy;
            // Compute weakest category from live attempts if available
            let focusArea = pl.focusArea || "6-on-6 Front Court";
            if (atts.length >= 2) {
              const byCat = {};
              atts.forEach(a => {
                const c = a.category || "6-on-6";
                if (!byCat[c]) byCat[c] = { ok: 0, n: 0 };
                byCat[c].n += 1;
                if (a.correct) byCat[c].ok += 1;
              });
              const weakest = Object.entries(byCat).sort((a, b) => (a[1].ok / a[1].n) - (b[1].ok / b[1].n))[0];
              if (weakest) focusArea = weakest[0];
            }
            const liveNames = normalizeSplitNameFields({}, {
              name: liveUser.name || pl.name,
              firstName: liveUser.firstName ?? pl.firstName,
              lastName: liveUser.lastName ?? pl.lastName
            });
            return {
              ...pl,
              name: liveNames.name || pl.name,
              firstName: liveNames.firstName,
              lastName: liveNames.lastName,
              position: liveUser.position || pl.position,
              iqRating: liveUser.iqRating || pl.iqRating || 1240,
              totalAttempts: atts.length,
              avgRtMs,
              accuracy,
              focusArea
            };
          })
        }));
        return sendJson(res, 200, { teams: enriched });
      }

      if (req.method === "POST" && p === "/api/coach/teams") {
        const body = await readJsonBody(req);
        const name = String(body.name || "").trim();
        if (!name) return sendJson(res, 400, { error: "Team name is required." });
        if (!Array.isArray(db.data.teams)) db.data.teams = [];
        const joinCode = makeJoinCode(name);
        const team = {
          id: `team-${Date.now()}`,
          name,
          club: String(body.club || "goWaterPolo Club").trim(),
          level: String(body.level || body.ageGroup || "Club / High School").trim(),
          joinCode,
          shareUrl: `https://iq.gowaterpolo.com/?join=${encodeURIComponent(joinCode)}`,
          coachUid: "coach_admin",
          players: []
        };
        db.data.teams.push(team);
        db.save();
        return sendJson(res, 201, { team });
      }

      const teamAddPlayerMatch = p.match(/^\/api\/coach\/teams\/([^/]+)\/players$/);
      if (req.method === "POST" && teamAddPlayerMatch) {
        const teamId = decodeURIComponent(teamAddPlayerMatch[1]);
        const team = (db.data.teams || []).find(t => t.id === teamId);
        if (!team) return sendJson(res, 404, { error: "Team not found." });
        const body = await readJsonBody(req);
        const { firstName, lastName, name } = normalizeSplitNameFields(body);
        if (!name) return sendJson(res, 400, { error: "Player name is required." });
        const player = {
          id: `pl-${Date.now()}`,
          name,
          firstName,
          lastName,
          capNum: String(body.capNum || "").trim() || String((team.players?.length || 0) + 2),
          position: String(body.position || "Driver / Perimeter").trim(),
          iqRating: 1240,
          accuracy: null,
          avgRtMs: 0,
          totalAttempts: 0,
          focusArea: "6-on-6 Front Court"
        };
        if (!Array.isArray(team.players)) team.players = [];
        team.players.push(player);
        db.save();
        return sendJson(res, 201, { player, team });
      }

      const teamPatchMatch = p.match(/^\/api\/coach\/teams\/([^/]+)$/);
      if (req.method === "PATCH" && teamPatchMatch) {
        const teamId = decodeURIComponent(teamPatchMatch[1]);
        const team = (db.data.teams || []).find(t => t.id === teamId);
        if (!team) return sendJson(res, 404, { error: "Team not found." });
        const body = await readJsonBody(req);
        if (body.name !== undefined && String(body.name).trim()) team.name = String(body.name).trim();
        if (body.club !== undefined) team.club = String(body.club).trim();
        if (body.level !== undefined) team.level = String(body.level).trim();
        db.save();
        return sendJson(res, 200, { ok: true, team });
      }

      const teamDelPlayerMatch = p.match(/^\/api\/coach\/teams\/([^/]+)\/players\/([^/]+)$/);
      if (req.method === "PATCH" && teamDelPlayerMatch) {
        const teamId = decodeURIComponent(teamDelPlayerMatch[1]);
        const playerId = decodeURIComponent(teamDelPlayerMatch[2]);
        const team = (db.data.teams || []).find(t => t.id === teamId);
        if (!team) return sendJson(res, 404, { error: "Team not found." });
        const pl = (team.players || []).find(x => x.id === playerId);
        if (!pl) return sendJson(res, 404, { error: "Player not found." });
        const body = await readJsonBody(req);
        if (body.firstName !== undefined || body.lastName !== undefined || body.name !== undefined) {
          const resolvedNames = normalizeSplitNameFields(body, pl);
          pl.name = resolvedNames.name || pl.name;
          pl.firstName = resolvedNames.firstName;
          pl.lastName = resolvedNames.lastName;
        }
        if (body.capNum !== undefined) pl.capNum = String(body.capNum).trim() || pl.capNum;
        if (body.position !== undefined) pl.position = String(body.position).trim() || pl.position;
        if (body.handedness === "left" || body.handedness === "right") pl.handedness = body.handedness;
        if (body.avatarUrl !== undefined) pl.avatarUrl = String(body.avatarUrl).trim();
        db.save();
        return sendJson(res, 200, { ok: true, player: pl, team });
      }
      if (req.method === "DELETE" && teamDelPlayerMatch) {
        const teamId = decodeURIComponent(teamDelPlayerMatch[1]);
        const playerId = decodeURIComponent(teamDelPlayerMatch[2]);
        const team = (db.data.teams || []).find(t => t.id === teamId);
        if (!team) return sendJson(res, 404, { error: "Team not found." });
        team.players = (team.players || []).filter(pl => pl.id !== playerId);
        db.save();
        return sendJson(res, 200, { ok: true, team });
      }

      // ---------- LIVE TEAM LEADERBOARD (MOST CORRECT, FASTEST OVERALL, FASTEST PER CATEGORY) ----------
      if (req.method === "GET" && p === "/api/leaderboard") {
        const category = url.searchParams.get("category") || "all";
        const scope = String(url.searchParams.get("scope") || "team").trim().toLowerCase() === "global" ? "global" : "team";
        const entries = [];
        const seenNames = new Set();

        // Real users from db.data.users
        for (const u of Object.values(db.data.users || {})) {
          const atts = (u.attempts || []).filter(a => category === "all" || a.category === category);
          const correctCount = atts.filter(a => a.correct).length;
          const avgRtMs = atts.length ? Math.round(atts.reduce((s, a) => s + (a.reactionMs || 1800), 0) / atts.length) : 0;
          const acc = atts.length ? Math.round((correctCount / atts.length) * 100) : 0;
          const rawProfile = {
            ...(u.profile || {}),
            name: u.profile?.name || u.name || "Player",
            firstName: u.profile?.firstName ?? u.firstName,
            lastName: u.profile?.lastName ?? u.lastName
          };
          const fullName = composeFullName(rawProfile.firstName, rawProfile.lastName, rawProfile.name) || "Player";
          seenNames.add(fullName.toLowerCase());
          const displayName = scope === "global" ? (formatPrivacyDisplayName(rawProfile) || "Player") : fullName;
          entries.push({
            id: u.uid,
            name: displayName,
            capNum: u.profile?.capNum || "7",
            position: u.profile?.position || "Driver",
            team: u.profile?.team || "Varsity Squad",
            correctCount,
            totalAttempts: atts.length,
            accuracy: acc,
            avgRtMs,
            iqRating: u.iqRating || 1240,
            isRealUser: true
          });
        }

        // Include team roster athletes so the leaderboard is lively and competitive right away
        for (const team of (db.data.teams || [])) {
          for (const pl of (team.players || [])) {
            const fullName = composeFullName(pl.firstName, pl.lastName, pl.name);
            if (seenNames.has(fullName.toLowerCase())) continue;
            seenNames.add(fullName.toLowerCase());
            const total = Number(pl.totalAttempts || 12);
            const acc = Number(pl.accuracy || 78);
            const catFactor = category === "all" ? 1 : (0.35 + ((fullName.length % 4) * 0.12));
            const cTotal = Math.max(2, Math.round(total * catFactor));
            const cCorrect = Math.max(1, Math.round((cTotal * acc) / 100));
            const rtOffset = category === "all" ? 0 : (((fullName.charCodeAt(0) % 5) - 2) * 85);
            const displayName = scope === "global" ? (formatPrivacyDisplayName(pl) || "Player") : fullName;
            entries.push({
              id: pl.id,
              name: displayName,
              capNum: pl.capNum || "—",
              position: pl.position || "Driver",
              team: team.name,
              correctCount: cCorrect,
              totalAttempts: cTotal,
              accuracy: Math.round((cCorrect / cTotal) * 100),
              avgRtMs: Math.max(850, (pl.avgRtMs || 1650) + rtOffset),
              iqRating: pl.iqRating || 1250,
              isRealUser: false
            });
          }
        }

        const byCorrect = [...entries].sort((a, b) => (b.correctCount - a.correctCount) || (b.accuracy - a.accuracy) || ((a.avgRtMs || 9999) - (b.avgRtMs || 9999)));
        const bySpeed = [...entries].filter(e => e.avgRtMs > 0).sort((a, b) => a.avgRtMs - b.avgRtMs);

        return sendJson(res, 200, {
          category,
          byCorrect,
          bySpeed
        });
      }

      // ---------- MEDIA AVATAR UPLOAD (OBJECT / FILE STORAGE — NOT FIRESTORE BLOBS!) ----------
      if (req.method === "POST" && p === "/api/media/avatar") {
        const body = await readJsonBody(req);
        const dataUrl = String(body.dataUrl || "");
        const m = dataUrl.match(/^data:image\/(jpeg|jpg|png|webp);base64,(.+)$/i);
        if (!m) return sendJson(res, 400, { error: "Invalid image format. Use JPEG, PNG, or WebP." });
        const ext = m[1].toLowerCase() === "jpeg" ? "jpg" : m[1].toLowerCase();
        const buf = Buffer.from(m[2], "base64");
        if (buf.length > 512 * 1024) return sendJson(res, 400, { error: "Avatar image too large (max 512KB)." });
        const uploadDir = path.join(PUBLIC_DIR, "uploads", "avatars");
        fs.mkdirSync(uploadDir, { recursive: true });
        const fileName = `av-${Date.now()}-${Math.random().toString(36).slice(2, 7)}.${ext}`;
        fs.writeFileSync(path.join(uploadDir, fileName), buf);
        return sendJson(res, 200, { ok: true, avatarUrl: `/uploads/avatars/${fileName}` });
      }

      // ---------- PLAYER SELF-SERVICE PROFILE (SYNCS PHOTO & INFO TO COACH ROSTER!) ----------
      if (req.method === "GET" && p === "/api/profile") {
        const rawProfile = db.data.activeProfile || {
          id: "player-me",
          name: "Player",
          capNum: "7",
          position: "Driver",
          handedness: "right",
          avatarUrl: ""
        };
        const { firstName, lastName, name } = normalizeSplitNameFields({}, rawProfile, "Player");
        return sendJson(res, 200, { profile: { ...rawProfile, name: name || "Player", firstName, lastName } });
      }

      if (req.method === "PATCH" && p === "/api/profile") {
        const body = await readJsonBody(req);
        const cur = db.data.activeProfile || { id: "player-me", name: "Player", capNum: "7", position: "Driver", handedness: "right", avatarUrl: "" };
        const prevNames = new Set(
          [cur.name, composeFullName(cur.firstName, cur.lastName)]
            .map(v => String(v || "").trim().toLowerCase())
            .filter(Boolean)
        );
        const resolvedNames = normalizeSplitNameFields(body, cur, "Player");
        const nextNames = new Set(
          [resolvedNames.name, composeFullName(resolvedNames.firstName, resolvedNames.lastName)]
            .map(v => String(v || "").trim().toLowerCase())
            .filter(Boolean)
        );
        const next = {
          ...cur,
          name: resolvedNames.name || cur.name || "Player",
          firstName: resolvedNames.firstName,
          lastName: resolvedNames.lastName,
          ...(body.capNum !== undefined ? { capNum: String(body.capNum).trim() || cur.capNum } : {}),
          ...(body.position !== undefined ? { position: String(body.position).trim() || cur.position } : {}),
          ...(body.handedness === "left" || body.handedness === "right" ? { handedness: body.handedness } : {}),
          ...(body.avatarUrl !== undefined ? { avatarUrl: String(body.avatarUrl).trim() } : {})
        };
        db.data.activeProfile = next;
        // Propagate player profile & photo directly onto matching Coach Team Roster entry!
        for (const team of (db.data.teams || [])) {
          const match = (team.players || []).find(pl => {
            const plNames = [pl.name, composeFullName(pl.firstName, pl.lastName)]
              .map(v => String(v || "").trim().toLowerCase())
              .filter(Boolean);
            return pl.id === next.id || plNames.some(n => prevNames.has(n) || nextNames.has(n));
          });
          if (match) {
            match.name = next.name;
            match.firstName = next.firstName;
            match.lastName = next.lastName;
            match.capNum = next.capNum;
            match.position = next.position;
            match.handedness = next.handedness;
            if (next.avatarUrl) match.avatarUrl = next.avatarUrl;
          }
        }
        db.save();
        return sendJson(res, 200, { ok: true, profile: next });
      }

      // ---------- COACH AUTO-SAVED DRAFTS BUCKET (LOCAL + CLOUD FIRESTORE) ----------
      if (req.method === "GET" && p === "/api/coach/drafts") {
        const list = Array.isArray(db.data.coachDrafts) ? db.data.coachDrafts : [];
        return sendJson(res, 200, {
          drafts: [...list].sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))
        });
      }

      if (req.method === "POST" && p === "/api/coach/drafts") {
        const body = await readJsonBody(req);
        if (!Array.isArray(db.data.coachDrafts)) db.data.coachDrafts = [];
        const id = String(body.id || `draft-${Date.now()}`).trim();
        const draft = {
          id,
          type: body.type === "quickboard" ? "quickboard" : "animated",
          title: String(body.title || (body.type === "quickboard" ? "Quick Board Sketch" : "Untitled Play Draft")).trim(),
          ownerUid: String(body.ownerUid || "coach"),
          payload: body.payload || {},
          updatedAt: Date.now()
        };
        const idx = db.data.coachDrafts.findIndex(d => d.id === id);
        if (idx >= 0) db.data.coachDrafts[idx] = draft;
        else db.data.coachDrafts.unshift(draft);
        // Keep latest 40 drafts cleanly
        if (db.data.coachDrafts.length > 40) db.data.coachDrafts = db.data.coachDrafts.slice(0, 40);
        db.save();
        saveCoachDraftToFirestore(draft, "", getActiveFirebaseCfg()).catch(() => {});
        return sendJson(res, 200, { ok: true, draft });
      }

      if (req.method === "DELETE" && p.startsWith("/api/coach/drafts/")) {
        const id = decodeURIComponent(p.slice("/api/coach/drafts/".length));
        if (Array.isArray(db.data.coachDrafts)) {
          db.data.coachDrafts = db.data.coachDrafts.filter(d => d.id !== id);
          db.save();
        }
        return sendJson(res, 200, { ok: true });
      }

      // ---------- TEAM PLAYBOOK, GAME PLANS, SITUATIONS, GLOSSARY & STUDY TRACKING ----------
      if (!Array.isArray(db.data.playbookGlossary)) {
        db.data.playbookGlossary = INITIAL_GLOSSARY_TERMS.map(x => ({ ...x }));
      }
      if (!Array.isArray(db.data.playbookGamePlans)) {
        db.data.playbookGamePlans = INITIAL_GAME_PLANS.map(x => ({ ...x }));
      }
      if (!db.data.playbookStudyLog || typeof db.data.playbookStudyLog !== "object") {
        db.data.playbookStudyLog = {};
      }
      if (!Array.isArray(db.data.playbookStrategies)) {
        db.data.playbookStrategies = INITIAL_MATCHUP_STRATEGIES.map(x => ({ ...x }));
      }
      if (!Array.isArray(db.data.playbookCollections)) {
        db.data.playbookCollections = [];
      }

      if (req.method === "GET" && p === "/api/playbook") {
        return sendJson(res, 200, {
          plays: db.data.playbookPlays || [],
          collections: db.data.playbookCollections || [],
          techniques: db.data.techniques || [],
          situations: TACTICAL_SITUATIONS,
          glossary: db.data.playbookGlossary || [],
          gamePlans: db.data.playbookGamePlans || [],
          studyLog: db.data.playbookStudyLog || {},
          strategies: db.data.playbookStrategies || []
        });
      }

      if (req.method === "POST" && p === "/api/playbook/collections") {
        const body = await readJsonBody(req);
        const name = String(body.name || "").trim();
        if (!name) return sendJson(res, 400, { error: "Playbook name is required." });
        const reqId = String(body.id || "").trim();
        const existingIdx = reqId ? db.data.playbookCollections.findIndex((c) => c.id === reqId) : -1;
        const existing = existingIdx >= 0 ? db.data.playbookCollections[existingIdx] : null;
        const actorUid = String(body.coachUid || db.data.activeProfile?.uid || db.data.activeProfile?.id || "admin-owner").trim();
        const collection = sanitizePlaybookCollection(
          {
            ...(existing || {}),
            ...body,
            name,
            ...(existing ? { id: existing.id, coachUid: existing.coachUid, createdAt: existing.createdAt } : {})
          },
          { uid: actorUid, email: db.data.activeProfile?.email || "" },
          db.data.activeProfile
        );
        if (existingIdx >= 0) db.data.playbookCollections[existingIdx] = collection;
        else db.data.playbookCollections.unshift(collection);
        db.save();
        return sendJson(res, existing ? 200 : 201, { ok: true, collection, collections: db.data.playbookCollections });
      }

      if (req.method === "DELETE" && p.startsWith("/api/playbook/collections/")) {
        const id = decodeURIComponent(p.slice("/api/playbook/collections/".length));
        const existing = (db.data.playbookCollections || []).find((c) => c.id === id);
        if (!existing) return sendJson(res, 404, { error: "Playbook collection not found." });
        db.data.playbookCollections = (db.data.playbookCollections || []).filter((c) => c.id !== id);
        db.save();
        return sendJson(res, 200, { ok: true, collections: db.data.playbookCollections });
      }

      if (req.method === "POST" && p === "/api/playbook/strategies") {
        const body = await readJsonBody(req);
        const opponentTrait = String(body.opponentTrait || "").trim();
        if (!opponentTrait) return sendJson(res, 400, { error: "Opponent trait or look is required." });
        const id = String(body.id || `strat-${Date.now()}`).trim();
        const normSide = (raw, fallbackLabel) => ({
          label: String(raw?.label || fallbackLabel).trim(),
          keys: Array.isArray(raw?.keys) ? raw.keys.map(k => String(k || "").trim()).filter(Boolean) : [],
          playIds: Array.isArray(raw?.playIds) ? raw.playIds.map(String) : []
        });
        const strategy = {
          id,
          focus: ["defense", "offense", "special"].includes(body.focus) ? body.focus : "defense",
          opponentTrait,
          headline: String(body.headline || opponentTrait).trim(),
          overview: String(body.overview || "").trim(),
          zoneScheme: String(body.zoneScheme || "m-drop").trim(),
          defensiveStrategy: normSide(body.defensiveStrategy, "Defense to Run"),
          offensiveStrategy: normSide(body.offensiveStrategy, "Offense to Run"),
          isCustom: true,
          createdAt: Date.now()
        };
        const idx = db.data.playbookStrategies.findIndex(s => s.id === id);
        if (idx >= 0) db.data.playbookStrategies[idx] = strategy;
        else db.data.playbookStrategies.unshift(strategy);
        db.save();
        return sendJson(res, 200, { ok: true, strategy, strategies: db.data.playbookStrategies });
      }

      if (req.method === "DELETE" && p.startsWith("/api/playbook/strategies/")) {
        const id = decodeURIComponent(p.slice("/api/playbook/strategies/".length));
        db.data.playbookStrategies = (db.data.playbookStrategies || []).filter(s => s.id !== id);
        db.save();
        return sendJson(res, 200, { ok: true, strategies: db.data.playbookStrategies });
      }

      if (req.method === "POST" && p === "/api/playbook/game-plans") {
        const body = await readJsonBody(req);
        const title = String(body.title || "").trim();
        if (!title) return sendJson(res, 400, { error: "Game plan title is required." });
        const id = String(body.id || `gp-${Date.now()}`).trim();
        const plan = {
          id,
          title,
          opponent: String(body.opponent || "Upcoming Opponent").trim(),
          dateLabel: String(body.dateLabel || "Weekend Match").trim(),
          notes: String(body.notes || "").trim(),
          playIds: Array.isArray(body.playIds) ? body.playIds.map(String) : [],
          createdAt: Date.now()
        };
        const idx = db.data.playbookGamePlans.findIndex(g => g.id === id);
        if (idx >= 0) db.data.playbookGamePlans[idx] = plan;
        else db.data.playbookGamePlans.unshift(plan);
        db.save();
        return sendJson(res, 200, { ok: true, gamePlan: plan, gamePlans: db.data.playbookGamePlans });
      }

      if (req.method === "DELETE" && p.startsWith("/api/playbook/game-plans/")) {
        const id = decodeURIComponent(p.slice("/api/playbook/game-plans/".length));
        db.data.playbookGamePlans = (db.data.playbookGamePlans || []).filter(g => g.id !== id);
        db.save();
        return sendJson(res, 200, { ok: true, gamePlans: db.data.playbookGamePlans });
      }

      if (req.method === "POST" && p === "/api/playbook/glossary") {
        const body = await readJsonBody(req);
        const term = String(body.term || "").trim();
        const definition = String(body.definition || "").trim();
        if (!term || !definition) return sendJson(res, 400, { error: "Term and definition are required." });
        const id = String(body.id || `gl-${Date.now()}`).trim();
        const item = {
          id,
          term,
          category: String(body.category || "Team Call").trim(),
          definition,
          isCustom: true
        };
        const idx = db.data.playbookGlossary.findIndex(g => g.id === id);
        if (idx >= 0) db.data.playbookGlossary[idx] = item;
        else db.data.playbookGlossary.unshift(item);
        db.save();
        return sendJson(res, 200, { ok: true, item, glossary: db.data.playbookGlossary });
      }

      if (req.method === "DELETE" && p.startsWith("/api/playbook/glossary/")) {
        const id = decodeURIComponent(p.slice("/api/playbook/glossary/".length));
        db.data.playbookGlossary = (db.data.playbookGlossary || []).filter(g => g.id !== id);
        db.save();
        return sendJson(res, 200, { ok: true, glossary: db.data.playbookGlossary });
      }

      const pbStudyMatch = p.match(/^\/api\/playbook\/([^/]+)\/study$/);
      if (req.method === "POST" && pbStudyMatch) {
        const playId = decodeURIComponent(pbStudyMatch[1]);
        const body = await readJsonBody(req);
        const playerName = String(body.playerName || db.data.activeProfile?.name || "Player").trim();
        const capNum = String(body.capNum || db.data.activeProfile?.capNum || "7").trim();
        if (!Array.isArray(db.data.playbookStudyLog[playId])) db.data.playbookStudyLog[playId] = [];
        const list = db.data.playbookStudyLog[playId];
        const existingIdx = list.findIndex(e => String(e.playerName || "").toLowerCase() === playerName.toLowerCase());
        const entry = {
          playerName,
          capNum,
          studiedAt: Date.now(),
          quizPassed: Boolean(body.quizPassed) || Boolean(existingIdx >= 0 && list[existingIdx].quizPassed)
        };
        if (existingIdx >= 0) list[existingIdx] = entry;
        else list.unshift(entry);
        db.save();
        return sendJson(res, 200, { ok: true, entries: list });
      }

      const pbFilmMatch = p.match(/^\/api\/playbook\/([^/]+)\/film-link$/);
      if (req.method === "PATCH" && pbFilmMatch) {
        const playId = decodeURIComponent(pbFilmMatch[1]);
        const body = await readJsonBody(req);
        const play = (db.data.playbookPlays || []).find(pl => pl.id === playId);
        if (!play) return sendJson(res, 404, { error: "Playbook play not found." });
        play.filmLink = body.clear ? null : {
          videoId: String(body.videoId || "").trim(),
          youtubeUrl: String(body.youtubeUrl || "").trim(),
          title: String(body.title || "Game Film Clip").trim(),
          timestampSec: Math.max(0, Number(body.timestampSec) || 0)
        };
        db.save();
        return sendJson(res, 200, { ok: true, play });
      }

      if (req.method === "POST" && p === "/api/playbook") {
        const body = await readJsonBody(req);
        if (!Array.isArray(db.data.playbookPlays)) db.data.playbookPlays = [];
        const visibility = body.visibility === "private" ? "private" : "team";
        const actorUid = String(body.ownerUid || body.coachUid || db.data.activeProfile?.uid || db.data.activeProfile?.id || "admin-owner").trim();
        const authorRole = body.authorRole === "player" || visibility === "private" ? "player" : "coach";
        const authorName = String(body.authorName || db.data.activeProfile?.name || "").trim();
        const assignedTeamIds = Array.isArray(body.assignedTeamIds)
          ? Array.from(new Set(body.assignedTeamIds.map((x) => String(x || "").trim()).filter(Boolean)))
          : [];
        const playbookIds = Array.isArray(body.playbookIds)
          ? Array.from(new Set(body.playbookIds.map((x) => String(x || "").trim()).filter(Boolean)))
          : [];
        const filmLink = sanitizePlayFilmLink(body.filmLink);
        const courtMode =
          body.courtMode === "full" || body.tactical2D?.courtMode === "full"
            ? "full"
            : body.courtMode === "half" || body.tactical2D?.courtMode === "half"
              ? "half"
              : undefined;
        const tactical2D = body.tactical2D
          ? { ...body.tactical2D, ...(courtMode && !body.tactical2D.courtMode ? { courtMode } : {}) }
          : undefined;
        const stepDescriptions = Array.isArray(body.stepDescriptions)
          ? body.stepDescriptions.map((s) => String(s || "").trim()).filter(Boolean)
          : undefined;
        const newPlay = {
          id: String(body.id || "").trim() || `pb-coach-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          traditionalName: String(body.traditionalName || body.title || "Coach Play").trim(),
          teamCallName: String(body.teamCallName || "Team Call").trim(),
          category: String(body.category || "half-court"),
          side: body.side === "defense" ? "defense" : "offense",
          ...(courtMode ? { courtMode } : {}),
          formation: String(body.formation || "3-3"),
          visibility,
          coachUid: actorUid,
          ownerUid: actorUid,
          authorRole,
          authorName,
          ...(body.teamId ? { teamId: String(body.teamId).trim() } : {}),
          assignedTeamIds,
          playbookIds,
          overallDescription: String(body.overallDescription || body.overview || "Custom play created on the Coach Whiteboard.").trim(),
          whenToUse: String(body.whenToUse || "Use in game situations matching this formation and shot-clock window.").trim(),
          bestAgainst: String(body.bestAgainst || "Opposing defenses that over-commit or lose weak-side spacing.").trim(),
          steps: Array.isArray(body.steps) && body.steps.length ? body.steps : [],
          ...(stepDescriptions?.length ? { stepDescriptions } : {}),
          ...(filmLink ? { filmLink } : {}),
          ...(tactical2D ? { tactical2D } : {}),
          positionBreakdown: body.positionBreakdown || { offense: [], defense: [] },
          isCoachCustom: true,
          isStandard: false,
          createdAt: Date.now()
        };
        db.data.playbookPlays.unshift(newPlay);
        if (playbookIds.length > 0 && authorRole !== "player") {
          for (const col of db.data.playbookCollections) {
            if (!col || !playbookIds.includes(col.id)) continue;
            if (!Array.isArray(col.playIds)) col.playIds = [];
            if (!col.playIds.includes(newPlay.id)) {
              col.playIds.push(newPlay.id);
              col.updatedAt = Date.now();
            }
          }
        }
        db.save();
        return sendJson(res, 201, { ok: true, play: newPlay });
      }

      // ---------- COACH AI: GENERATE STEP-BY-STEP REASONING & POSITION ROLES FOR ANY PLAY ----------
      if (req.method === "POST" && p === "/api/coach/explain-play") {
        const body = await readJsonBody(req);
        try {
          const explained = await explainPlayWithGemini({
            apiKey: getActiveGeminiKey(body.apiKey),
            projectId: getActiveFirebaseCfg().projectId,
            model: String(body.model || db.data.settings.geminiModel || DEFAULT_GEMINI_MODEL),
            play: body
          });
          return sendJson(res, 200, explained);
        } catch (err) {
          return sendJson(res, 400, { error: err.message });
        }
      }

      // ---------- COACH AI: PER-CAP SPOTLIGHT INSTRUCTIONS ----------
      if (req.method === "POST" && p === "/api/coach/spotlight") {
        const body = await readJsonBody(req);
        try {
          const spotlight = await spotlightCapInPlayWithGemini({
            apiKey: getActiveGeminiKey(body.apiKey),
            projectId: getActiveFirebaseCfg().projectId,
            model: String(body.model || db.data.settings.geminiModel || DEFAULT_GEMINI_MODEL),
            play: body.play || body,
            capId: String(body.capId || "O1")
          });
          return sendJson(res, 200, spotlight);
        } catch (err) {
          return sendJson(res, 400, { error: err.message });
        }
      }

      const pbMatch = p.match(/^\/api\/playbook\/([^/]+)$/);
      if (pbMatch && req.method === "PATCH") {
        const playId = decodeURIComponent(pbMatch[1]);
        const body = await readJsonBody(req);
        const play = (db.data.playbookPlays || []).find(x => x.id === playId);
        if (!play) return sendJson(res, 404, { error: "Playbook entry not found." });
        if (typeof body.teamCallName === "string") play.teamCallName = body.teamCallName.trim();
        if (typeof body.traditionalName === "string" && body.traditionalName.trim()) play.traditionalName = body.traditionalName.trim();
        if (typeof body.overallDescription === "string") play.overallDescription = body.overallDescription.trim();
        if (typeof body.whenToUse === "string") play.whenToUse = body.whenToUse.trim();
        if (typeof body.bestAgainst === "string") play.bestAgainst = body.bestAgainst.trim();
        db.save();
        return sendJson(res, 200, { play });
      }

      // ---------- COACH QUICK GREASE-PEN SKETCH -> FORMALIZED ANIMATED PLAY (GEMINI VISION) ----------
      if (req.method === "POST" && p === "/api/coach/sketch-to-play") {
        const body = await readJsonBody(req);
        try {
          const converted = await convertSketchImageToPlay({
            apiKey: getActiveGeminiKey(body.apiKey),
            projectId: getActiveFirebaseCfg().projectId,
            model: String(body.model || db.data.settings.geminiModel || DEFAULT_GEMINI_MODEL),
            imageBase64: body.imageBase64 || "",
            strokes: Array.isArray(body.strokes) ? body.strokes : [],
            formation: String(body.formation || "6-on-5 (4-2)"),
            title: String(body.title || "Timeout Sketch Play"),
            players: Array.isArray(body.players) ? body.players : [],
            offense: Array.isArray(body.offense) ? body.offense : [],
            defense: Array.isArray(body.defense) ? body.defense : []
          });
          // Store original grease-pen sketch snapshot in DB for coach history
          if (!Array.isArray(db.data.savedSketches)) db.data.savedSketches = [];
          db.data.savedSketches.unshift({
            id: `sk-${Date.now()}`,
            title: converted.title,
            formation: converted.formation,
            createdAt: Date.now()
          });
          if (db.data.savedSketches.length > 30) db.data.savedSketches.length = 30;
          db.save();
          return sendJson(res, 200, converted);
        } catch (err) {
          return sendJson(res, 400, { error: err.message });
        }
      }

      // ---------- COACH WHITEBOARD: VOICE/TEXT-TO-PLAY GEMINI GENERATOR ----------
      if (req.method === "POST" && p === "/api/coach/text-to-play") {
        const body = await readJsonBody(req);
        try {
          const generated = await buildWhiteboardPlayFromText({
            apiKey: getActiveGeminiKey(body.apiKey),
            projectId: getActiveFirebaseCfg().projectId,
            model: String(body.model || db.data.settings.geminiModel || DEFAULT_GEMINI_MODEL),
            description: body.description || "",
            formation: String(body.formation || "6-on-5")
          });
          return sendJson(res, 200, generated);
        } catch (err) {
          return sendJson(res, 400, { error: err.message });
        }
      }

      // ---------- COACH WHITEBOARD: GEMINI AI PLAY REVIEW & SUGGESTIONS ----------
      if (req.method === "POST" && p === "/api/coach/review-play") {
        const body = await readJsonBody(req);
        try {
          const review = await reviewWhiteboardPlayWithGemini({
            apiKey: getActiveGeminiKey(),
            projectId: getActiveFirebaseCfg().projectId,
            model: db.data.settings.geminiModel || DEFAULT_GEMINI_MODEL,
            play: body
          });
          return sendJson(res, 200, review);
        } catch (err) {
          return sendJson(res, 400, { error: err.message });
        }
      }

      // ---------- COACH WHITEBOARD: SLICE PLAY INTO PAUSE-AND-PREDICT DRILLS ----------
      if (req.method === "POST" && p === "/api/coach/slice-play") {
        const sess = requireAdmin(req, res);
        if (!sess) return;
        const body = await readJsonBody(req);
        const frames = Array.isArray(body.frames) ? body.frames : [];
        if (frames.length < 2 && !body.tactical2D && !Array.isArray(body.actions)) {
          return sendJson(res, 400, { error: "Add players and actions (or at least 2 frames) before slicing into drills." });
        }

        const publish = body.publish !== false;
        if (!frames.length || body.tactical2D || Array.isArray(body.actions)) {
          try {
            const sliced = await sliceCoachPlayToDrillsWithGemini({
              apiKey: getActiveGeminiKey(body.apiKey),
              projectId: getActiveFirebaseCfg().projectId,
              model: String(body.model || db.data.settings.geminiModel || DEFAULT_GEMINI_MODEL),
              play: body
            });
            for (let i = sliced.drills.length - 1; i >= 0; i--) {
              const dr = hydrateDrillWith2D({ ...sliced.drills[i], status: publish ? "published" : "draft" });
              db.data.drills.unshift(dr);
              if (publish && sess.firebaseIdToken) {
                await pushPublishedDrillToFirestore(dr, sess.firebaseIdToken, getActiveFirebaseCfg());
              }
            }
            db.save();
            return sendJson(res, 201, { ok: true, count: sliced.drills.length, published: publish, drills: sliced.drills });
          } catch (err) {
            return sendJson(res, 400, { error: err.message });
          }
        }

        const playTitle = String(body.playTitle || "Coach Play").trim();
        const side = body.side === "defense" ? "defense" : "offense";
        const category = String(body.category || "half-court");
        const shotClockBase = Math.max(4, Math.min(30, Number(body.shotClockStart) || 18));

        // Determine pause points: manual coach toggles OR automatic detection on every pass / shot / rotation!
        const manualIndices = frames
          .map((f, idx) => (f.pauseForQuiz && idx < frames.length - 1 ? idx : -1))
          .filter(idx => idx >= 0);

        let pauseIndices = manualIndices;
        if (!pauseIndices.length) {
          pauseIndices = [];
          for (let i = 0; i < frames.length - 1; i++) {
            const cur = frames[i];
            const nxt = frames[i + 1];
            const ballChanged = cur.ballHolder !== nxt.ballHolder;
            const isShot = Boolean(nxt.isShot);
            let maxDefMove = 0;
            for (const d of (cur.defense || [])) {
              const nd = (nxt.defense || []).find(x => x.id === d.id);
              if (nd) maxDefMove = Math.max(maxDefMove, Math.hypot(nd.x - d.x, nd.y - d.y));
            }
            if (ballChanged || isShot || maxDefMove >= 6) {
              pauseIndices.push(i);
            }
          }
          if (!pauseIndices.length) pauseIndices.push(0);
        }

        const OFF_NAMES = { O1: "#1 Left Wing", O2: "#2 Left Flat", O3: "#3 Point", O4: "#4 Right Flat", O5: "#5 Right Wing", O6: "#6 Center" };
        const DEF_NAMES = { X1: "X1 (Left Wing Def)", X2: "X2 (Left Flat Def)", X3: "X3 (Point Def)", X4: "X4 (Right Flat Def)", X5: "X5 (Right Wing Def)", X6: "X6 (Center Def)", GK: "GK (Goalkeeper)" };

        const slicedDrills = pauseIndices.map((idx, seq) => {
          const prevF = frames[Math.max(0, idx - 1)];
          const freezeF = frames[idx];
          const nextF = frames[idx + 1];
          const carrierId = freezeF.ballHolder || freezeF.offense?.[0]?.id || "O3";
          const nextHolderId = nextF.ballHolder || carrierId;
          const isShotReveal = Boolean(nextF.isShot);

          // Identify correct target
          let correctTargetId = nextHolderId;
          if (side === "defense") {
            let bestDef = freezeF.defense?.[0]?.id || "X3", bestMove = -1;
            for (const d of (freezeF.defense || [])) {
              const nd = (nextF.defense || []).find(x => x.id === d.id);
              if (nd) {
                const mv = Math.hypot(nd.x - d.x, nd.y - d.y);
                if (mv > bestMove) { bestMove = mv; bestDef = d.id; }
              }
            }
            correctTargetId = bestDef;
          } else if (isShotReveal) {
            correctTargetId = carrierId;
          }

          const targetOptions = side === "defense"
            ? [...(freezeF.defense || []).map(p => ({ id: p.id, label: DEF_NAMES[p.id] || p.num })), { id: "GK", label: DEF_NAMES.GK }]
            : (freezeF.offense || []).map(p => ({
                id: p.id,
                label: `${OFF_NAMES[p.id] || `#${p.num}`}${p.id === carrierId ? " (Ball — Shoot)" : ""}`
              }));

          const correctLabel = targetOptions.find(o => o.id === correctTargetId)?.label || correctTargetId;
          const actionDesc = side === "defense"
            ? `${correctLabel} rotates/steps into the danger lane`
            : (isShotReveal ? `${correctLabel} elevates and shoots on cage` : `Crisp pass from ${OFF_NAMES[carrierId] || carrierId} to ${correctLabel}`);

          const shotClockFreeze = Math.max(3, shotClockBase - idx * 3);
          const customNote = (freezeF.note || nextF.note || "").trim();
          const gapText = customNote || (side === "defense"
            ? `${correctLabel} must rotate immediately to neutralize the primary scoring threat.`
            : (isShotReveal
              ? `Open shooting lane for ${correctLabel} after the defense failed to close out.`
              : `${correctLabel} broke open into clean water — hit them before the defense recovers.`));

          const wrongReasons = {};
          for (const opt of targetOptions) {
            if (opt.id === correctTargetId) continue;
            wrongReasons[opt.id] = side === "defense"
              ? `Moving ${opt.label} pulls them off their own matchup without stopping the primary threat — ${correctLabel} has the right rotation angle.`
              : `Choosing ${opt.label} passes up the coach's designed advantage (${actionDesc}) and lets the defense recover cleanly.`;
          }

          const buildupBall = prevF.ballHolder && prevF.ballHolder !== carrierId
            ? [{ t: 0, holder: prevF.ballHolder }, { t: 0.4, from: prevF.ballHolder, to: carrierId, duration: 0.32 }, { t: 0.8, holder: carrierId }]
            : [{ t: 0, holder: carrierId }, { t: 0.85, holder: carrierId }];

          const revealBall = isShotReveal
            ? [{ t: 0, holder: carrierId, pump: true }, { t: 0.35, from: carrierId, toPoint: { x: 50, y: 6.5 }, duration: 0.32, isShot: true }]
            : (nextHolderId !== carrierId
              ? [{ t: 0, holder: carrierId, pump: true }, { t: 0.22, from: carrierId, to: nextHolderId, duration: 0.34 }, { t: 0.72, from: nextHolderId, toPoint: { x: 50, y: 6.5 }, duration: 0.22, isShot: true }]
              : [{ t: 0, holder: carrierId, pump: true }, { t: 0.65, holder: carrierId }]);

          const targetPos = (nextF.offense || nextF.defense || []).find(p => p.id === correctTargetId) || { x: 50, y: 24 };

          return hydrateDrillWith2D({
            id: `coach-play-${Date.now()}-${seq}`,
            status: publish ? "published" : "draft",
            isCustom: true,
            side,
            category,
            pillar: side === "defense" ? "Coach Defensive Playbook" : "Coach Offensive Playbook",
            source: `Coach Whiteboard · ${sess.user.name}`,
            blindTitle: `Coach Playbook — ${category === "6-on-5" ? "6-on-5" : category === "5-on-6" ? "5-on-6" : "Front-Court"} Decision #${seq + 1}`,
            title: `${playTitle} — Pause #${seq + 1} (${freezeF.label || `Step ${idx + 1}`})`,
            shotClockStart: Math.min(30, shotClockFreeze + 3),
            shotClockFreeze,
            ballCarrierAtFreeze: carrierId,
            context: `${side === "defense" ? "DEFENSE IQ" : "OFFENSE IQ"} · Step ${idx + 1} of "${playTitle}" (${shotClockFreeze}s on shot clock). Read the alignment and pick the next move.`,
            question: side === "defense"
              ? "Which defender must rotate or step in, and what threat must you shut down?"
              : "Where is the open pass or shot, and what is the defense giving up?",
            correctTargetId,
            targetOptions,
            wrongReasons,
            correctDefenseId: "coach_key",
            defenseOptions: [
              { id: "coach_key", label: gapText },
              { id: "alt_1", label: side === "defense" ? "Weak-side lob from 8 meters away" : "Slow reset back out to mid-pool under press" },
              { id: "alt_2", label: side === "defense" ? "Covered strong-side wing with no lane" : "Forced play directly into a double-team" }
            ],
            keywords: [correctTargetId.toLowerCase(), category, side],
            whyExplanation: `${actionDesc}. ${gapText}`,
            actualPlaySummary: `${actionDesc} during the 3.0-second reveal.`,
            coachingNote: gapText,
            createdBy: sess.user.uid,
            createdAt: Date.now(),
            buildup: {
              duration: 2.6,
              offenseStart: JSON.parse(JSON.stringify(prevF.offense || freezeF.offense)),
              offenseFreeze: JSON.parse(JSON.stringify(freezeF.offense)),
              defenseStart: JSON.parse(JSON.stringify(prevF.defense || freezeF.defense)),
              defenseFreeze: JSON.parse(JSON.stringify(freezeF.defense)),
              ballEvents: buildupBall
            },
            reveal: {
              offenseEnd: JSON.parse(JSON.stringify(nextF.offense)),
              defenseEnd: JSON.parse(JSON.stringify(nextF.defense)),
              ballEvents: revealBall,
              highlightZone: { x: targetPos.x, y: targetPos.y, r: 9.5, label: `Coach Read #${seq + 1}` }
            }
          });
        });

        for (let i = slicedDrills.length - 1; i >= 0; i--) {
          db.data.drills.unshift(slicedDrills[i]);
          if (publish && sess.firebaseIdToken) {
            await pushPublishedDrillToFirestore(slicedDrills[i], sess.firebaseIdToken, getActiveFirebaseCfg());
          }
        }
        db.save();

        return sendJson(res, 201, {
          ok: true,
          count: slicedDrills.length,
          published: publish,
          drills: slicedDrills
        });
      }

      if (req.method === "POST" && p === "/api/coach/grade") {
        const sess = requireAuth(req, res);
        if (!sess) return;
        const body = await readJsonBody(req);
        const drill = db.data.drills.find(d => d.id === body.drillId) || body.drill;
        if (!drill) return sendJson(res, 404, { error: "Drill not found" });

        const live = await gradeRationaleWithGemini({
          apiKey: getActiveGeminiKey(),
          projectId: getActiveFirebaseCfg().projectId,
          model: db.data.settings.geminiModel || DEFAULT_GEMINI_MODEL,
          drill,
          selectedTarget: body.selectedTarget,
          selectedDefense: body.selectedDefense,
          rationale: body.rationale,
          reactionMs: body.reactionMs
        });
        return sendJson(res, 200, { live });
      }

      // ---------- USER-FIRST: WATER-POLO-ONLY YOUTUBE SEARCH ----------
      if (req.method === "GET" && p === "/api/youtube/search") {
        const q = url.searchParams.get("q") || "NCAA Olympic 6-on-5";
        const maxResults = Math.max(1, Math.min(20, Number(url.searchParams.get("maxResults")) || 12));
        const data = await searchYouTubeVideos(q, {
          apiKey: db.data.settings.youtubeApiKey || process.env.YOUTUBE_API_KEY,
          maxResults
        });
        return sendJson(res, 200, data);
      }

      // ---------- LIST CACHED AI VIDEO ANALYSES (0-TOKEN REUSE) ----------
      if (req.method === "GET" && p === "/api/ai/cache") {
        const cacheMap = ensureVideoCacheMap();
        const items = Object.values(cacheMap)
          .sort((a, b) => (b.analyzedAt || 0) - (a.analyzedAt || 0))
          .map(e => ({
            videoId: e.videoId,
            youtubeUrl: e.youtubeUrl,
            title: e.title,
            channelTitle: e.channelTitle,
            thumbnail: e.thumbnail,
            modelUsed: e.modelUsed,
            drillCount: (e.drills || []).length,
            analyzedAt: e.analyzedAt
          }));
        return sendJson(res, 200, { cachedCount: items.length, items });
      }

      // ---------- USER-FIRST: PASTE ANY YOUTUBE VIDEO -> REAL GEMINI AUTO-SETUP (WITH FIRESTORE CACHE) ----------
      if (req.method === "POST" && p === "/api/ai/youtube-to-drills") {
        const sess = db.getSession(getBearerToken(req));
        const body = await readJsonBody(req);
        const youtubeUrl = String(body.youtubeUrl || "").trim();
        if (!youtubeUrl) {
          return sendJson(res, 400, { error: "Please paste a public YouTube water polo video URL." });
        }

        let video;
        try {
          video = await resolveYouTubeUrl(youtubeUrl);
        } catch (err) {
          return sendJson(res, 400, { error: err.message });
        }

        const forceReanalyze = Boolean(body.forceReanalyze);
        const side = body.side === "offense" || body.side === "defense" ? body.side : "both";
        const model = String(body.model || db.data.settings.geminiModel || DEFAULT_GEMINI_MODEL);
        const maxDrills = Math.max(1, Math.min(25, Number(body.maxDrills) || 10));
        const apiKey = getActiveGeminiKey(body.apiKey);

        const matchesSide = d => {
          const s = d.side === "defense" ? "defense" : "offense";
          return side === "both" ? true : s === side;
        };

        try {
          // 1. Check L1 Local Cache + L2 Cloud Firestore BEFORE calling Gemini (0 tokens!)
          const cached = !forceReanalyze
            ? await getCachedVideoAnalysis(video.videoId, sess?.firebaseIdToken || "")
            : null;

          const existingAll = cached?.entry?.drills || [];
          const existingMatching = existingAll.filter(matchesSide);
          const hasDefense = existingAll.some(d => d.side === "defense");
          const hasOffense = existingAll.some(d => d.side !== "defense");
          const satisfiesSide = side === "both"
            ? (maxDrills < 2 || (hasOffense && hasDefense))
            : true;

          if (cached && existingMatching.length >= maxDrills && satisfiesSide) {
            const selected = existingMatching.slice(0, maxDrills).map(raw => {
              const existing = db.data.drills.find(d => d.id === raw.id);
              if (existing) return existing;
              const hydrated = hydrateDrillWith2D({
                ...raw,
                status: "published",
                createdBy: raw.createdBy || (sess ? sess.user.uid : "guest"),
                createdAt: raw.createdAt || cached.entry.analyzedAt || Date.now()
              });
              db.data.drills.unshift(hydrated);
              return hydrated;
            });
            db.save();

            return sendJson(res, 200, {
              video: { ...video, title: cached.entry.title || video.title },
              aiMode: `cached-${cached.source}`,
              modelUsed: cached.entry.modelUsed || model,
              side,
              cached: true,
              cacheSource: cached.source,
              tokensSaved: true,
              drills: selected
            });
          }

          // 2. Determine whether we only need to fetch missing delta plays (e.g., user asked for Defense or more plays!)
          let fetchSide = side;
          let fetchCount = maxDrills;
          let existingTimestamps = [];
          if (!forceReanalyze && existingAll.length > 0) {
            existingTimestamps = existingAll.map(d => Number(d.filmFreezeSec || 0)).filter(n => n > 0);
            if (side === "both" && hasOffense && !hasDefense) {
              fetchSide = "defense";
              fetchCount = Math.max(Math.ceil(maxDrills / 2), maxDrills - existingAll.length);
            } else if (side === "both" && hasDefense && !hasOffense) {
              fetchSide = "offense";
              fetchCount = Math.max(Math.ceil(maxDrills / 2), maxDrills - existingAll.length);
            } else if (existingMatching.length > 0 && existingMatching.length < maxDrills) {
              fetchCount = maxDrills - existingMatching.length;
            }
          }

          // 3. Call real Gemini AI for fresh / delta plays
          const result = await analyzeYouTubeVideoToDrills(video, {
            apiKey,
            projectId: getActiveFirebaseCfg().projectId,
            model,
            maxDrills: Math.max(1, Math.min(25, fetchCount)),
            side: fetchSide,
            existingTimestamps,
            allowSimulation: false
          });

          const newDrills = result.drills.map(raw => {
            const hydrated = hydrateDrillWith2D({
              ...raw,
              status: "published",
              createdBy: sess ? sess.user.uid : "guest",
              createdAt: Date.now()
            });
            db.data.drills.unshift(hydrated);
            return hydrated;
          });

          // Merge with any previously cached plays (unless forceReanalyze) and sort chronologically
          const mergedAll = (forceReanalyze ? newDrills : [...existingAll, ...newDrills])
            .sort((a, b) => Number(a.filmFreezeSec || 0) - Number(b.filmFreezeSec || 0));

          // 4. Persist merged results to Local Cache + Cloud Firestore (`videoAnalyses/{videoId}`)
          const cacheWrite = await storeCachedVideoAnalysis(
            video,
            mergedAll,
            result,
            sess?.firebaseIdToken || ""
          );

          if (sess) {
            const clipKey = `yt-${video.videoId}`;
            const prev = sess.user.watchedClips[clipKey] || {
              clipId: clipKey,
              title: video.title,
              category: "Real Match Film",
              mode: "YouTube AI Auto-Setup",
              views: 0,
              bestScore: 0,
              bestRtMs: null,
              lastWatchedAt: Date.now()
            };
            prev.views += 1;
            prev.lastWatchedAt = Date.now();
            sess.user.watchedClips[clipKey] = prev;
          }
          db.save();

          const returnedDrills = mergedAll.filter(matchesSide).slice(0, maxDrills);
          return sendJson(res, 201, {
            video,
            aiMode: result.aiMode,
            modelUsed: result.modelUsed,
            side,
            cached: false,
            mergedWithCache: !forceReanalyze && existingAll.length > 0,
            totalCachedForVideo: mergedAll.length,
            firestoreSaved: cacheWrite.firestoreSaved,
            firestoreReason: cacheWrite.firestoreReason || "",
            drills: returnedDrills
          });
        } catch (err) {
          return sendJson(res, 400, { error: err.message, video });
        }
      }

      // ---------- SHARED SYSTEM-WIDE EXTRACTED FILM REPOSITORY (0 DUPLICATE AI SPEND) ----------
      if (req.method === "GET" && p === "/api/ai/film-library") {
        const timelines = db.data.tacticalTimelines || {};
        const filmMeta = db.data.filmMeta || {};
        const games = buildMergedFilmLibrary({
          timelines,
          filmMeta,
          query: url.searchParams.get("q") || ""
        });
        return sendJson(res, 200, { games });
      }

      if (req.method === "PATCH" && p === "/api/ai/film-meta") {
        const body = await readJsonBody(req);
        if (!db.data.filmMeta || typeof db.data.filmMeta !== "object") db.data.filmMeta = {};
        const result = applyFilmMetaPatch(db.data.filmMeta, db.data.tacticalTimelines || {}, body);
        if (result.error) return sendJson(res, result.status || 400, { error: result.error });
        db.save();
        return sendJson(res, 200, { ok: true, meta: result.meta });
      }

      if (req.method === "GET" && p === "/api/film/playlists") {
        const filmPlaylists = db.data.filmPlaylists || {};
        const playlists = Object.values(filmPlaylists)
          .filter(Boolean)
          .sort((a, b) => (Number(b.updatedAt || 0) - Number(a.updatedAt || 0)));
        return sendJson(res, 200, { playlists });
      }

      if (req.method === "POST" && p === "/api/film/playlists") {
        const body = await readJsonBody(req);
        if (!db.data.filmPlaylists || typeof db.data.filmPlaylists !== "object") db.data.filmPlaylists = {};
        if (!db.data.filmMeta || typeof db.data.filmMeta !== "object") db.data.filmMeta = {};
        if (!db.data.tacticalTimelines || typeof db.data.tacticalTimelines !== "object") db.data.tacticalTimelines = {};
        try {
          const result = await subscribeFilmPlaylist({
            body,
            filmPlaylists: db.data.filmPlaylists,
            filmMeta: db.data.filmMeta,
            timelines: db.data.tacticalTimelines
          });
          if (result.error) return sendJson(res, result.status || 400, { error: result.error });
          db.save();
          return sendJson(res, 201, result);
        } catch (err) {
          return sendJson(res, 400, { error: err?.message || "Could not subscribe to playlist." });
        }
      }

      if (req.method === "POST" && p === "/api/film/playlists/sync") {
        const body = await readJsonBody(req);
        if (!db.data.filmPlaylists || typeof db.data.filmPlaylists !== "object") db.data.filmPlaylists = {};
        if (!db.data.filmMeta || typeof db.data.filmMeta !== "object") db.data.filmMeta = {};
        if (!db.data.tacticalTimelines || typeof db.data.tacticalTimelines !== "object") db.data.tacticalTimelines = {};
        try {
          const result = await syncFilmPlaylists({
            playlistId: body.playlistId || "",
            filmPlaylists: db.data.filmPlaylists,
            filmMeta: db.data.filmMeta,
            timelines: db.data.tacticalTimelines
          });
          if (result.error) return sendJson(res, result.status || 400, { error: result.error });
          db.save();
          return sendJson(res, 200, result);
        } catch (err) {
          return sendJson(res, 400, { error: err?.message || "Could not sync playlist." });
        }
      }

      const playlistDeleteMatch = p.match(/^\/api\/film\/playlists\/([^/]+)$/);
      if (req.method === "DELETE" && (p === "/api/film/playlists" || playlistDeleteMatch)) {
        const body = p === "/api/film/playlists" ? await readJsonBody(req) : {};
        const targetId = decodeURIComponent(
          playlistDeleteMatch?.[1] || url.searchParams.get("id") || body.playlistId || ""
        ).trim();
        if (!targetId) return sendJson(res, 400, { error: "Playlist id is required." });
        if (!db.data.filmPlaylists?.[targetId]) {
          return sendJson(res, 404, { error: "Playlist subscription not found." });
        }
        delete db.data.filmPlaylists[targetId];
        db.save();
        return sendJson(res, 200, { ok: true, deletedId: targetId });
      }

      // ---------- LIVE TACTICAL GAME VIEW TIMELINE (YOUTUBE -> SYNCED 2D GAME RADAR) ----------
      if (req.method === "POST" && p === "/api/ai/youtube-tactical-timeline") {
        const body = await readJsonBody(req);
        const youtubeUrl = String(body.youtubeUrl || "").trim();
        if (!youtubeUrl) {
          return sendJson(res, 400, { error: "Please paste or pick a public YouTube water polo video URL." });
        }
        let video;
        try {
          video = await resolveYouTubeUrl(youtubeUrl);
        } catch (err) {
          return sendJson(res, 400, { error: err.message });
        }

        if (!db.data.tacticalTimelines || typeof db.data.tacticalTimelines !== "object") {
          db.data.tacticalTimelines = {};
        }
        if (!db.data.filmMeta || typeof db.data.filmMeta !== "object") {
          db.data.filmMeta = {};
        }
        const forceReanalyze = Boolean(body.forceReanalyze);
        const depth = body.depth === "quick" ? "quick" : "full";
        const cached = !forceReanalyze ? db.data.tacticalTimelines[video.videoId] : null;
        const cacheSufficient = cached && cached.aiMode === "live-gemini" && Array.isArray(cached.keyframes) && cached.keyframes.length && (depth === "quick" || cached.depth === "full" || cached.keyframes.length >= 28);
        if (cacheSufficient) {
          upsertFilmMetaOnAnalyze(db.data.filmMeta, video, body);
          db.save();
          return sendJson(res, 200, { ...cached, publishedAt: cached.publishedAt || video.publishedAt || "", cached: true, cacheSource: "local-shared-repo" });
        }

        // Check Cloud Firestore shared system-wide repo before spending any Gemini tokens!
        if (!forceReanalyze) {
          const fsHit = await fetchTacticalTimelineFromFirestore(video.videoId, "", getActiveFirebaseCfg());
          const fsSufficient = fsHit.found && fsHit.timeline && (depth === "quick" || fsHit.timeline.keyframes.length >= 28);
          if (fsSufficient) {
            db.data.tacticalTimelines[video.videoId] = {
              ...fsHit.timeline,
              publishedAt: fsHit.timeline.publishedAt || video.publishedAt || ""
            };
            upsertFilmMetaOnAnalyze(db.data.filmMeta, video, body);
            db.save();
            return sendJson(res, 200, { ...db.data.tacticalTimelines[video.videoId], cached: true, cacheSource: "firestore-shared-repo" });
          }
        }

        try {
          const existingTl = db.data.tacticalTimelines?.[video.videoId];
          const existingProtectedKeyframes = Array.isArray(existingTl?.keyframes)
            ? existingTl.keyframes.filter(
                k => k && (k.origin === "user" || (Array.isArray(k.revisions) && k.revisions.length > 0) || k.coachVerified === true)
              )
            : [];
          const activeKey = getActiveGeminiKey(body.apiKey);
          const activeModel = String(body.model || db.data.settings.geminiModel || DEFAULT_GEMINI_MODEL);
          const activeProjectId = getActiveFirebaseCfg().projectId;
          const timeline = await extractTacticalGameTimeline(video, {
            apiKey: activeKey,
            projectId: activeProjectId,
            model: activeModel,
            depth,
            maxKeyframes: Math.max(8, Math.min(40, Number(body.maxKeyframes) || 20)),
            allowDemo: body.allowDemo !== false
          });
          if (timeline.aiMode === "live-gemini") {
            const mergedKeyframes = mergeRescanTimelinePreservingUserWork(
              existingTl?.keyframes || [],
              timeline.keyframes || []
            );
            const toSave = {
              ...timeline,
              keyframes: mergedKeyframes,
              publishedAt: timeline.publishedAt || video.publishedAt || "",
              analyzedAt: Date.now()
            };
            db.data.tacticalTimelines[video.videoId] = toSave;
            upsertFilmMetaOnAnalyze(db.data.filmMeta, video, body);
            db.save();
            saveTacticalTimelineToFirestore(toSave, "", getActiveFirebaseCfg()).catch(() => {});

            // Hybrid Auto-HD Pass 2: upgrade top high-value plays in gentle batches of 3 in the background
            if (body.autoHd !== false && activeKey && !activeAutoHdJobs.has(video.videoId)) {
              activeAutoHdJobs.add(video.videoId);
              const priorityRank = (kf) => {
                const o = String(kf.outcome || "").toLowerCase();
                if (o.includes("penalty")) return 1;
                if (o.includes("6-on-5 goal")) return 2;
                if (o === "goal") return 3;
                if (o.includes("exclusion")) return 4;
                return 9;
              };
              const targets = toSave.keyframes
                .map((kf, idx) => ({ kf, idx, rank: priorityRank(kf) }))
                .filter(x => !x.kf.hdVerified && x.rank <= 4)
                .sort((a, b) => a.rank - b.rank || a.idx - b.idx)
                .slice(0, 16);

              (async () => {
                try {
                  let lastTraceEntry = null;
                  const fbCfg = getActiveFirebaseCfg();
                  let initialTrace = db.data.filmTraceStore?.[video.videoId] || null;
                  if (!initialTrace && video.videoId) {
                    initialTrace = await fetchFilmTraceFromFirestore(video.videoId, "", fbCfg).catch(() => null);
                    if (initialTrace) {
                      if (!db.data.filmTraceStore || typeof db.data.filmTraceStore !== "object") {
                        db.data.filmTraceStore = {};
                      }
                      db.data.filmTraceStore[video.videoId] = initialTrace;
                    }
                  }
                  for (let i = 0; i < targets.length; i += 3) {
                    const batch = targets.slice(i, i + 3);
                    const liveTlForCal = db.data.tacticalTimelines?.[video.videoId];
                    const savedCourtCalibration = resolveSavedCourtCalibration({
                      video,
                      keyframes: liveTlForCal?.keyframes || saved.keyframes,
                      traceEntry: lastTraceEntry || db.data.filmTraceStore?.[video.videoId] || initialTrace
                    });
                    const results = await Promise.allSettled(
                      batch.map(item =>
                        deepAnalyzePlayClip(video, {
                          tSec: item.kf.tSec,
                          outcomeSec: item.kf.outcomeSec,
                          playStartSec: item.kf.playStartSec,
                          savedCourtCalibration,
                          apiKey: activeKey,
                          projectId: activeProjectId,
                          model: activeModel
                        }).then(upgraded => ({ idx: item.idx, upgraded }))
                      )
                    );
                    let changed = false;
                    let traceChanged = false;
                    const liveTl = db.data.tacticalTimelines?.[video.videoId];
                    if (liveTl && Array.isArray(liveTl.keyframes)) {
                      for (const r of results) {
                        if (r.status === "fulfilled" && liveTl.keyframes[r.value.idx]) {
                          const mergedPlay = mergeAiUpgradePreservingUserWork(liveTl.keyframes[r.value.idx], r.value.upgraded);
                          liveTl.keyframes[r.value.idx] = mergedPlay;
                          changed = true;
                          if (r.value.upgraded?.courtCalibration || r.value.upgraded?.keyBeatDetections?.length) {
                            if (!db.data.filmTraceStore || typeof db.data.filmTraceStore !== "object") {
                              db.data.filmTraceStore = {};
                            }
                            const clipKey = mergedPlay.id || `clip-${r.value.idx}-${Math.round(mergedPlay.playStartSec ?? mergedPlay.tSec ?? 0)}`;
                            const traceRec = recordPass2UnifiedTraceData(db.data.filmTraceStore, video, r.value.upgraded, {
                              clipKey,
                              clipStartSec: mergedPlay.playStartSec ?? mergedPlay.tSec,
                              clipEndSec: mergedPlay.outcomeSec
                            });
                            if (traceRec?.entry) {
                              lastTraceEntry = traceRec.entry;
                              traceChanged = true;
                            }
                          }
                        }
                      }
                      if (changed) {
                        liveTl.hdUpgradedCount = liveTl.keyframes.filter(k => k.hdVerified).length;
                      }
                      if (changed || traceChanged) {
                        db.save();
                      }
                    }
                  }
                  const finalTl = db.data.tacticalTimelines?.[video.videoId];
                  if (finalTl) saveTacticalTimelineToFirestore(finalTl, "", fbCfg).catch(() => {});
                  if (lastTraceEntry) saveFilmTraceToFirestore(lastTraceEntry, "", fbCfg).catch(() => {});
                } catch (_) {
                  // Background auto-HD is best-effort; Pass-1 timeline is already saved
                } finally {
                  activeAutoHdJobs.delete(video.videoId);
                }
              })();
            }
            return sendJson(res, 200, { ...toSave, cached: false, autoHdQueued: body.autoHd !== false });
          }
          if (existingProtectedKeyframes.length > 0 && db.data.tacticalTimelines?.[video.videoId]) {
            const saved = db.data.tacticalTimelines[video.videoId];
            return sendJson(res, 200, { ...saved, publishedAt: saved.publishedAt || video.publishedAt || "", cached: true });
          }
          return sendJson(res, 200, { ...timeline, cached: false, autoHdQueued: false });
        } catch (err) {
          return sendJson(res, 400, { error: err.message, video });
        }
      }

      // ---------- SINGLE-FRAME CV PLAYER + COURT HOMOGRAPHY DETECTOR ----------
      if (req.method === "POST" && p === "/api/ai/detect-frame") {
        const body = await readJsonBody(req);
        const youtubeUrl = String(body.youtubeUrl || "").trim();
        const imageBase64 = typeof body.imageBase64 === "string" ? body.imageBase64 : "";
        if (!youtubeUrl && !imageBase64) {
          return sendJson(res, 400, { error: "youtubeUrl or imageBase64 is required." });
        }
        try {
          const video = youtubeUrl
            ? await resolveYouTubeUrl(youtubeUrl)
            : { youtubeUrl: "", videoId: String(body.videoId || "").trim() };
          const ts = Number(body.timestampSec) || 0;
          if (!db.data.filmTraceStore || typeof db.data.filmTraceStore !== "object") {
            db.data.filmTraceStore = {};
          }
          const fbCfg = getActiveFirebaseCfg();
          if (!body.forceRefresh && video.videoId && !imageBase64) {
            if (!db.data.filmTraceStore[video.videoId]) {
              const fsEntry = await fetchFilmTraceFromFirestore(video.videoId, "", fbCfg);
              if (fsEntry) {
                db.data.filmTraceStore[video.videoId] = fsEntry;
                db.save();
              }
            }
            const hit = findCachedAiFrame(db.data.filmTraceStore, video.videoId, ts, 1);
            if (hit) {
              return sendJson(res, 200, formatCachedAiDetection(video, hit));
            }
          }
          const detected = await detectFramePlayersAndCourt(video, {
            timestampSec: ts,
            imageBase64,
            offenseCapColor: body.offenseCapColor === "dark" ? "dark" : "white",
            apiKey: getActiveGeminiKey(body.apiKey),
            projectId: fbCfg.projectId,
            model: String(body.model || db.data.settings.geminiModel || DEFAULT_GEMINI_MODEL)
          });
          let rec = null;
          if (video.videoId) {
            rec = recordAiFrameDetection(db.data.filmTraceStore, video, detected);
            if (rec) {
              db.save();
              saveFilmTraceToFirestore(rec.entry, "", fbCfg).catch(() => {});
            }
          }
          return sendJson(res, 200, {
            ...detected,
            cached: false,
            ...(rec ? { savedViewId: rec.viewId, savedFrameId: rec.frameId } : {})
          });
        } catch (err) {
          return sendJson(res, 400, { error: err.message });
        }
      }

      // ---------- UNIFIED CACHED PLAY-VOICE SYNTHESIS ----------
      const playVoiceGetMatch = p.match(/^\/api\/ai\/play-voice\/([a-f0-9]{32,64})\.(?:mp3|wav)$/i);
      if ((req.method === "GET" || req.method === "HEAD") && playVoiceGetMatch) {
        const hash = String(playVoiceGetMatch[1] || "").toLowerCase();
        const hit = playVoiceCache.get(hash);
        if (!hit) return sendJson(res, 404, { error: "Play voice audio not found." });
        res.writeHead(200, {
          "Content-Type": hit.mimeType || "audio/mpeg",
          "Content-Length": hit.buffer.byteLength,
          "Accept-Ranges": "bytes",
          "Cache-Control": "public, max-age=86400"
        });
        return req.method === "HEAD" ? res.end() : res.end(hit.buffer);
      }

      if (req.method === "POST" && p === "/api/ai/play-voice") {
        const body = await readJsonBody(req);
        const rawScript = String(body.script || "").trim();
        if (!rawScript) return sendJson(res, 400, { error: "script is required." });
        const script = rawScript.slice(0, 900);
        const playKey = String(body.playKey || "play").trim().slice(0, 120);
        const hash = crypto.createHash("sha256").update(`${playKey}::${script}`).digest("hex");

        const existing = playVoiceCache.get(hash);
        if (existing) {
          return sendJson(res, 200, {
            ok: true,
            audioUrl: `/api/ai/play-voice/${hash}.mp3`,
            cached: true,
            mimeType: existing.mimeType
          });
        }

        const geminiKey = getActiveGeminiKey(body.apiKey);
        if (!geminiKey) {
          return sendJson(res, 200, { ok: true, fallback: "web-speech", script });
        }

        try {
          const ttsRes = await fetch(
            "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-preview-tts:generateContent",
            {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                "x-goog-api-key": geminiKey
              },
              body: JSON.stringify({
                contents: [{ parts: [{ text: script }] }],
                generationConfig: {
                  responseModalities: ["AUDIO"],
                  speechConfig: {
                    voiceConfig: {
                      prebuiltVoiceConfig: { voiceName: "Charon" }
                    }
                  }
                }
              })
            }
          );

          if (!ttsRes.ok) {
            return sendJson(res, 200, { ok: true, fallback: "web-speech", script });
          }
          const ttsJson = await ttsRes.json();
          const part = ttsJson?.candidates?.[0]?.content?.parts?.find((pt) => pt?.inlineData?.data);
          const rawB64 = part?.inlineData?.data;
          if (!rawB64) {
            return sendJson(res, 200, { ok: true, fallback: "web-speech", script });
          }

          const rawMime = String(part?.inlineData?.mimeType || "audio/L16;codec=pcm;rate=24000");
          const rawBuf = Buffer.from(rawB64, "base64");
          let finalBuf = rawBuf;
          let finalMime = rawMime;

          if (/audio\/(?:l16|pcm)/i.test(rawMime)) {
            const rateMatch = rawMime.match(/rate=(\d+)/i);
            const sampleRate = rateMatch ? Math.max(8000, Math.min(48000, Number(rateMatch[1]))) : 24000;
            finalBuf = pcmToWavBuffer(rawBuf, sampleRate, 1, 16);
            finalMime = "audio/wav";
          }

          playVoiceCache.set(hash, { buffer: finalBuf, mimeType: finalMime });
          return sendJson(res, 200, {
            ok: true,
            audioUrl: `/api/ai/play-voice/${hash}.mp3`,
            cached: false,
            mimeType: finalMime
          });
        } catch {
          return sendJson(res, 200, { ok: true, fallback: "web-speech", script });
        }
      }

      // ---------- STREAMING VOICE NARRATION -> INCREMENTAL 2D BEAT ----------
      if (req.method === "POST" && p === "/api/ai/narrate-step") {
        const body = await readJsonBody(req);
        const utterance = typeof body.utterance === "string" ? body.utterance.trim() : "";
        const chunks = Array.isArray(body.chunks)
          ? body.chunks.filter((c) => (typeof c === "string" ? c.trim() : String(c?.text || c?.utterance || "").trim()))
          : [];
        if (!utterance && chunks.length === 0) {
          return sendJson(res, 400, { error: "utterance or non-empty chunks is required." });
        }
        try {
          const result = await narratePlayBeat({
            utterance,
            chunks,
            videoTimeSec: body.videoTimeSec,
            currentPlayers: Array.isArray(body.currentPlayers) ? body.currentPlayers : [],
            formation: String(body.formation || "6-on-6 Half-Court"),
            mode: body.mode === "tweak-current" ? "tweak-current" : "next-beat",
            apiKey: getActiveGeminiKey(body.apiKey),
            projectId: getActiveFirebaseCfg().projectId,
            model: String(body.model || db.data.settings.geminiModel || DEFAULT_GEMINI_MODEL)
          });
          return sendJson(res, 200, { ok: true, ...result });
        } catch (err) {
          const msg = String(err?.message || "Could not narrate play beat right now.")
            .replace(/AIza[0-9A-Za-z_-]{16,}/g, "[redacted]")
            .replace(/AQ\.[0-9A-Za-z._-]{16,}/g, "[redacted]");
          return sendJson(res, 502, { error: msg });
        }
      }

      // ---------- SAVED COURT CALIBRATION VIEWS & TRACED FRAMES ----------
      if (req.method === "GET" && p === "/api/film/trace") {
        const videoId = String(u.searchParams.get("videoId") || "").trim();
        if (!db.data.filmTraceStore || typeof db.data.filmTraceStore !== "object") {
          db.data.filmTraceStore = {};
        }
        if (videoId && !db.data.filmTraceStore[videoId]) {
          const fsEntry = await fetchFilmTraceFromFirestore(videoId, "", getActiveFirebaseCfg());
          if (fsEntry) {
            db.data.filmTraceStore[videoId] = fsEntry;
            db.save();
          }
        }
        return sendJson(res, 200, getFilmTraceEntry(db.data.filmTraceStore, videoId));
      }

      if (req.method === "POST" && p === "/api/film/trace") {
        const body = await readJsonBody(req);
        if (!db.data.filmTraceStore || typeof db.data.filmTraceStore !== "object") {
          db.data.filmTraceStore = {};
        }
        const result = applyFilmTraceMutation(db.data.filmTraceStore, body);
        if (result.error) return sendJson(res, result.status || 400, { error: result.error });
        db.save();
        if (result.entry) {
          saveFilmTraceToFirestore(result.entry, "", getActiveFirebaseCfg()).catch(() => {});
        }
        return sendJson(res, 200, result);
      }

      // ---------- PASS-2 HD DEEP-ANALYZE PLAY (BOUNDING BOXES + CAP COLORS + 2D HOMOGRAPHY) ----------
      if (req.method === "POST" && p === "/api/ai/deep-analyze-play") {
        const body = await readJsonBody(req);
        const youtubeUrl = String(body.youtubeUrl || "").trim();
        const rawTSec = body.tSec ?? body.playStartSec ?? body.outcomeSec;
        const tSec = Number(rawTSec);
        if (!youtubeUrl || !Number.isFinite(tSec)) {
          return sendJson(res, 400, { error: "youtubeUrl and tSec are required." });
        }
        try {
          const video = await resolveYouTubeUrl(youtubeUrl);
          const tl = db.data.tacticalTimelines?.[video.videoId];
          let idx = -1;
          if (tl && Array.isArray(tl.keyframes)) {
            if (Number.isInteger(body.keyframeIdx) && tl.keyframes[body.keyframeIdx]) {
              idx = body.keyframeIdx;
            } else {
              let bestDist = Infinity;
              const targetOut = Number.isFinite(Number(body.outcomeSec)) ? Number(body.outcomeSec) : tSec;
              tl.keyframes.forEach((k, i) => {
                const dT = Math.abs(Number(k.tSec ?? Infinity) - tSec);
                const dOut = Number.isFinite(Number(k.outcomeSec))
                  ? Math.abs(Number(k.outcomeSec) - targetOut)
                  : Infinity;
                const d = Math.min(dT, dOut);
                if (d <= 10 && d < bestDist) {
                  bestDist = d;
                  idx = i;
                }
              });
            }
            if (idx < 0 && tl.keyframes.length > 0) {
              const reqStart = Number.isFinite(Number(body.startSec ?? body.playStartSec))
                ? Math.max(0, Number(body.startSec ?? body.playStartSec))
                : Math.max(0, tSec);
              const reqEndRaw = Number(body.endSec ?? body.outcomeSec);
              const reqBounds = Number.isFinite(reqEndRaw) && reqEndRaw > reqStart
                ? { startSec: reqStart, endSec: reqEndRaw }
                : { playStartSec: reqStart, tSec };
              let bestOverlap = null;
              tl.keyframes.forEach((k, i) => {
                if (!k) return;
                const ov = computePossessionOverlap(k, reqBounds);
                if (ov.isSamePossession) {
                  if (
                    !bestOverlap ||
                    ov.overlapSec > bestOverlap.overlapSec ||
                    (ov.overlapSec === bestOverlap.overlapSec && ov.startDiff < bestOverlap.startDiff)
                  ) {
                    bestOverlap = { idx: i, ...ov };
                  }
                }
              });
              if (bestOverlap) idx = bestOverlap.idx;
            }
          }
          const existingKf = idx >= 0 ? tl?.keyframes?.[idx] : null;
          const outcomeSec = Number.isFinite(Number(body.outcomeSec))
            ? Number(body.outcomeSec)
            : (Number.isFinite(Number(existingKf?.outcomeSec)) ? Number(existingKf.outcomeSec) : undefined);
          const playStartSec = Number.isFinite(Number(body.playStartSec))
            ? Number(body.playStartSec)
            : (Number.isFinite(Number(existingKf?.playStartSec)) ? Number(existingKf.playStartSec) : undefined);

          const fbCfgForCal = getActiveFirebaseCfg();
          let existingTraceForCal = db.data.filmTraceStore?.[video.videoId] || null;
          if (!existingTraceForCal && video.videoId) {
            existingTraceForCal = await fetchFilmTraceFromFirestore(video.videoId, "", fbCfgForCal).catch(() => null);
          }
          const savedCourtCalibration = resolveSavedCourtCalibration({
            overrideCal: body.courtCalibration || existingKf?.courtCalibration || null,
            video,
            keyframes: tl?.keyframes,
            traceEntry: existingTraceForCal
          });

          const upgraded = await deepAnalyzePlayClip(video, {
            tSec,
            outcomeSec,
            playStartSec,
            startSec: body.startSec,
            endSec: body.endSec,
            fps: body.fps,
            savedCourtCalibration,
            apiKey: getActiveGeminiKey(body.apiKey),
            projectId: fbCfgForCal.projectId,
            model: String(body.model || db.data.settings.geminiModel || DEFAULT_GEMINI_MODEL)
          });
          // Update the cached timeline in-place so all future users benefit from the HD pass!
          const fbCfg = getActiveFirebaseCfg();
          let savedPlay = upgraded;
          let needsDbSave = false;
          if (tl && Array.isArray(tl.keyframes)) {
            if (idx < 0 && tl.keyframes.length > 0) {
              let bestOverlap = null;
              tl.keyframes.forEach((k, i) => {
                if (!k) return;
                const ov = computePossessionOverlap(k, upgraded);
                if (ov.isSamePossession) {
                  if (
                    !bestOverlap ||
                    ov.overlapSec > bestOverlap.overlapSec ||
                    (ov.overlapSec === bestOverlap.overlapSec && ov.startDiff < bestOverlap.startDiff)
                  ) {
                    bestOverlap = { idx: i, ...ov };
                  }
                }
              });
              if (bestOverlap) idx = bestOverlap.idx;
            }
            if (idx >= 0 && tl.keyframes[idx]) {
              savedPlay = mergeAiUpgradePreservingUserWork(tl.keyframes[idx], upgraded);
              tl.keyframes[idx] = savedPlay;
              tl.hdUpgradedCount = tl.keyframes.filter(k => k.hdVerified).length;
              needsDbSave = true;
              saveTacticalTimelineToFirestore(tl, "", fbCfg).catch(() => {});
            }
          }
          if (upgraded.courtCalibration || upgraded.keyBeatDetections?.length) {
            if (!db.data.filmTraceStore || typeof db.data.filmTraceStore !== "object") {
              db.data.filmTraceStore = {};
            }
            const clipKey = savedPlay.id || body.clipKey || (idx >= 0 ? `clip-${idx}-${Math.round(savedPlay.playStartSec ?? savedPlay.tSec ?? 0)}` : undefined);
            const traceRec = recordPass2UnifiedTraceData(db.data.filmTraceStore, video, upgraded, {
              clipKey,
              clipStartSec: savedPlay.playStartSec ?? savedPlay.tSec,
              clipEndSec: savedPlay.outcomeSec
            });
            if (traceRec?.entry) {
              needsDbSave = true;
              saveFilmTraceToFirestore(traceRec.entry, "", fbCfg).catch(() => {});
            }
          }
          if (needsDbSave) db.save();
          return sendJson(res, 200, { ok: true, play: savedPlay });
        } catch (err) {
          return sendJson(res, 400, { error: err.message });
        }
      }

      // ---------- TAG MOMENT / MULTI-AUTHOR FILM PLAY ----------
      if (req.method === "POST" && p === "/api/ai/film-play") {
        const body = await readJsonBody(req);
        let videoId = String(body.videoId || "").trim();
        let resolvedVideo = null;
        if (body.youtubeUrl) {
          try {
            resolvedVideo = await resolveYouTubeUrl(String(body.youtubeUrl));
            if (!videoId) videoId = resolvedVideo.videoId;
          } catch {
            // fallback to provided videoId
          }
        }
        if (!videoId) {
          return sendJson(res, 400, { error: "videoId or youtubeUrl is required." });
        }
        if (!db.data.tacticalTimelines || typeof db.data.tacticalTimelines !== "object") {
          db.data.tacticalTimelines = {};
        }
        if (!db.data.tacticalTimelines[videoId] || typeof db.data.tacticalTimelines[videoId] !== "object") {
          db.data.tacticalTimelines[videoId] = {
            videoId,
            youtubeUrl: resolvedVideo?.youtubeUrl || String(body.youtubeUrl || `https://www.youtube.com/watch?v=${videoId}`),
            title: resolvedVideo?.title || String(body.title || `YouTube Match Clip (${videoId})`),
            thumbnail: resolvedVideo?.thumbnail || `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`,
            publishedAt: resolvedVideo?.publishedAt || "",
            aiMode: "user-tagged",
            analyzedAt: Date.now(),
            keyframes: []
          };
        }
        const tl = db.data.tacticalTimelines[videoId];
        if (!Array.isArray(tl.keyframes)) tl.keyframes = [];
        const created = createUserFilmKeyframe(body);
        tl.keyframes.push(created);
        tl.keyframes.sort((a, b) => Number(a.playStartSec ?? a.tSec ?? 0) - Number(b.playStartSec ?? b.tSec ?? 0));
        const keyframeIdx = tl.keyframes.indexOf(created);
        db.save();
        saveTacticalTimelineToFirestore(tl, "", getActiveFirebaseCfg()).catch(() => {});
        return sendJson(res, 201, { ok: true, keyframeIdx, play: created, keyframes: tl.keyframes });
      }

      // ---------- COACH & PLAYER QUICK-EDIT / DELETE FILM PLAY ----------
      if (req.method === "PATCH" && p === "/api/ai/film-play") {
        const body = await readJsonBody(req);
        let videoId = String(body.videoId || "").trim();
        if (!videoId && body.youtubeUrl) {
          try {
            const v = await resolveYouTubeUrl(String(body.youtubeUrl));
            videoId = v.videoId;
          } catch {
            // ignore
          }
        }
        const tl = db.data.tacticalTimelines?.[videoId];
        let idx = -1;
        if (tl && Array.isArray(tl.keyframes)) {
          if (body.id) {
            idx = tl.keyframes.findIndex(k => k && k.id === body.id);
          }
          const rawIdx = Number(body.keyframeIdx);
          if (idx < 0 && Number.isInteger(rawIdx) && tl.keyframes[rawIdx]) {
            idx = rawIdx;
          }
        }
        if (!tl || !Array.isArray(tl.keyframes) || idx < 0 || !tl.keyframes[idx]) {
          return sendJson(res, 404, { error: "Film play not found." });
        }
        if (body.action === "delete" || body.delete === true) {
          tl.keyframes.splice(idx, 1);
          db.save();
          saveTacticalTimelineToFirestore(tl, "", getActiveFirebaseCfg()).catch(() => {});
          return sendJson(res, 200, { ok: true, deleted: true, total: tl.keyframes.length, keyframes: tl.keyframes });
        }
        const next = applyFilmKeyframePatch(tl.keyframes[idx], body, idx);
        tl.keyframes[idx] = next;
        tl.keyframes.sort((a, b) => Number(a.playStartSec ?? a.tSec ?? 0) - Number(b.playStartSec ?? b.tSec ?? 0));
        const nextIdx = tl.keyframes.indexOf(next);
        db.save();
        saveTacticalTimelineToFirestore(tl, "", getActiveFirebaseCfg()).catch(() => {});
        return sendJson(res, 200, { ok: true, keyframeIdx: nextIdx, play: next, keyframes: tl.keyframes });
      }

      // ---------- ADMIN / COACH YOUTUBE AUTOMATION PANEL ----------
      if (req.method === "GET" && p === "/api/admin/youtube/search") {
        const sess = requireAdmin(req, res);
        if (!sess) return;
        const q = url.searchParams.get("q") || "NCAA Olympic water polo 6-on-5";
        const result = await searchYouTubeVideos(q, {
          apiKey: db.data.settings.youtubeApiKey || process.env.YOUTUBE_API_KEY
        });
        return sendJson(res, 200, result);
      }

      if (req.method === "POST" && p === "/api/admin/youtube/resolve") {
        const sess = requireAdmin(req, res);
        if (!sess) return;
        const body = await readJsonBody(req);
        const video = await resolveYouTubeUrl(body.url);
        return sendJson(res, 200, { video });
      }

      if (req.method === "POST" && p === "/api/admin/ingest") {
        const sess = requireAdmin(req, res);
        if (!sess) return;
        const body = await readJsonBody(req);
        const videos = Array.isArray(body.videos) ? body.videos : [];
        if (!videos.length) {
          return sendJson(res, 400, { error: "Select at least one YouTube video to ingest." });
        }

        const job = {
          id: `job-${Date.now()}`,
          status: "queued",
          progress: 5,
          stage: "Queued for Gemini Multimodal Analysis",
          model: body.model || db.data.settings.geminiModel || DEFAULT_GEMINI_MODEL,
          videoCount: videos.length,
          videoTitles: videos.map(v => v.title),
          autoPublish: Boolean(body.autoPublish),
          generatedDrillIds: [],
          createdBy: sess.user.name,
          createdAt: Date.now()
        };
        db.data.jobs.unshift(job);
        if (db.data.jobs.length > 50) db.data.jobs = db.data.jobs.slice(0, 50);
        db.save();

        // Execute asynchronously (await immediately when sync=true for tests)
        const runner = runIngestionJob(
          job.id,
          videos,
          {
            model: job.model,
            maxDrillsPerVideo: Number(body.maxDrillsPerVideo) || 3,
            autoPublish: job.autoPublish,
            allowSimulation: Boolean(body.allowSimulation)
          },
          sess
        );

        if (body.waitForCompletion) {
          await runner;
          const updatedJob = db.data.jobs.find(j => j.id === job.id);
          if (updatedJob.status === "failed") {
            return sendJson(res, 400, { error: updatedJob.error || updatedJob.stage, job: updatedJob });
          }
          const drills = db.data.drills.filter(d => (updatedJob.generatedDrillIds || []).includes(d.id));
          return sendJson(res, 201, { job: updatedJob, drills });
        }

        return sendJson(res, 202, { job });
      }

      if (req.method === "GET" && p === "/api/admin/jobs") {
        const sess = requireAdmin(req, res);
        if (!sess) return;
        return sendJson(res, 200, { jobs: db.data.jobs });
      }

      const publishMatch = p.match(/^\/api\/admin\/drills\/([^/]+)\/publish$/);
      if (req.method === "POST" && publishMatch) {
        const sess = requireAdmin(req, res);
        if (!sess) return;
        const drillId = decodeURIComponent(publishMatch[1]);
        const drill = db.data.drills.find(d => d.id === drillId);
        if (!drill) return sendJson(res, 404, { error: "Drill not found." });
        drill.status = "published";
        drill.publishedAt = Date.now();
        db.save();
        if (sess.firebaseIdToken) {
          await pushPublishedDrillToFirestore(drill, sess.firebaseIdToken, getActiveFirebaseCfg());
        }
        return sendJson(res, 200, { drill });
      }

      const drillItemMatch = p.match(/^\/api\/admin\/drills\/([^/]+)$/);
      if (drillItemMatch && (req.method === "PATCH" || req.method === "DELETE")) {
        const sess = requireAdmin(req, res);
        if (!sess) return;
        const drillId = decodeURIComponent(drillItemMatch[1]);
        const idx = db.data.drills.findIndex(d => d.id === drillId);
        if (idx === -1) return sendJson(res, 404, { error: "Drill not found." });

        if (req.method === "DELETE") {
          db.data.drills.splice(idx, 1);
          db.save();
          return sendJson(res, 200, { ok: true });
        }
        const body = await readJsonBody(req);
        const drill = db.data.drills[idx];
        if (body.title) drill.title = String(body.title);
        if (body.pillar) drill.pillar = String(body.pillar);
        if (body.filmFreezeSec !== undefined) {
          drill.filmFreezeSec = Number(body.filmFreezeSec);
          drill.revealEndSec = Number((drill.filmFreezeSec + 3.0).toFixed(1));
        }
        if (body.coachingNote) drill.coachingNote = String(body.coachingNote);
        if (body.status) drill.status = String(body.status);
        db.save();
        return sendJson(res, 200, { drill });
      }

      if (req.method === "GET" && p === "/api/admin/team-overview") {
        const sess = requireAdmin(req, res);
        if (!sess) return;
        const athletes = Object.values(db.data.users).map(u => {
          const atts = u.attempts || [];
          const avgRtMs = atts.length ? Math.round(atts.reduce((s, a) => s + a.reactionMs, 0) / atts.length) : 0;
          const accuracy = atts.length ? Math.round((atts.filter(a => a.correct).length / atts.length) * 100) : null;
          return {
            uid: u.uid,
            name: u.name,
            role: u.role,
            position: u.position,
            team: u.team,
            iqRating: u.iqRating,
            totalAttempts: atts.length,
            watchedCount: Object.keys(u.watchedClips || {}).length,
            avgRtMs,
            accuracy
          };
        });
        return sendJson(res, 200, {
          athletes,
          totalDrills: db.data.drills.length,
          publishedDrills: db.data.drills.filter(d => d.status !== "draft").length,
          draftDrills: db.data.drills.filter(d => d.status === "draft").length
        });
      }

      if (req.method === "GET" && p === "/api/admin/settings") {
        const sess = requireAdmin(req, res);
        if (!sess) return;
        const s = db.data.settings;
        return sendJson(res, 200, {
          geminiModel: s.geminiModel || DEFAULT_GEMINI_MODEL,
          supportedModels: SUPPORTED_GEMINI_MODELS,
          hasGeminiApiKey: Boolean(getActiveGeminiKey()),
          hasYoutubeApiKey: Boolean(s.youtubeApiKey || process.env.YOUTUBE_API_KEY),
          firebaseProjectId: s.firebaseProjectId || process.env.FIREBASE_PROJECT_ID || "",
          hasFirebaseApiKey: Boolean(getActiveFirebaseCfg().apiKey)
        });
      }

      if (req.method === "PATCH" && p === "/api/admin/settings") {
        const sess = requireAdmin(req, res);
        if (!sess) return;
        const body = await readJsonBody(req);
        if (body.geminiModel) db.data.settings.geminiModel = String(body.geminiModel);
        if (typeof body.geminiApiKey === "string") db.data.settings.geminiApiKey = body.geminiApiKey.trim();
        if (typeof body.youtubeApiKey === "string") db.data.settings.youtubeApiKey = body.youtubeApiKey.trim();
        if (typeof body.firebaseApiKey === "string") db.data.settings.firebaseApiKey = body.firebaseApiKey.trim();
        if (typeof body.firebaseProjectId === "string") db.data.settings.firebaseProjectId = body.firebaseProjectId.trim();
        db.save();
        return sendJson(res, 200, { ok: true, geminiModel: db.data.settings.geminiModel });
      }

      // ---------- STATIC FRONTEND SPA & MULTI-PAGE EDITORIAL SITE ----------
      if (p === "/" && url.searchParams.get("join")) {
        res.writeHead(302, { Location: `/app${url.search}` });
        return res.end();
      }
      const cleanRoutes = {
        "/": "landing.html",
        "/platform": "platform.html",
        "/platform/": "platform.html",
        "/pricing": "pricing.html",
        "/pricing/": "pricing.html",
        "/about": "about.html",
        "/about/": "about.html",
        "/app": "app/index.html",
        "/app/": "app/index.html"
      };
      const safeRel = cleanRoutes[p] || p.replace(/^\/+/, "");
      let filePath = path.join(PUBLIC_DIR, safeRel);
      if ((!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) && p.startsWith("/app/")) {
        const lastSeg = p.split("/").pop() || "";
        if (!lastSeg.includes(".")) {
          filePath = path.join(PUBLIC_DIR, "app/index.html");
        }
      }
      if (filePath.startsWith(PUBLIC_DIR) && fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
        const ext = path.extname(filePath).toLowerCase();
        const mime = ({
          ".html": "text/html; charset=utf-8",
          ".js": "application/javascript; charset=utf-8",
          ".css": "text/css; charset=utf-8",
          ".json": "application/json; charset=utf-8",
          ".svg": "image/svg+xml",
          ".jpg": "image/jpeg",
          ".jpeg": "image/jpeg",
          ".png": "image/png",
          ".webp": "image/webp",
          ".ttf": "font/ttf",
          ".otf": "font/otf",
          ".woff": "font/woff",
          ".woff2": "font/woff2",
          ".map": "application/json",
          ".wasm": "application/wasm",
          ".mp4": "video/mp4",
          ".webm": "video/webm",
          ".mp3": "audio/mpeg",
          ".wav": "audio/wav",
          ".ico": "image/x-icon"
        })[ext] || "application/octet-stream";

        // Support HTTP Byte Ranges for smooth iOS/Safari HTML5 <video>/<audio> streaming
        const stat = fs.statSync(filePath);
        const range = req.headers.range;
        if (range && (ext === ".mp4" || ext === ".webm" || ext === ".mp3" || ext === ".wav")) {
          const parts = range.replace(/bytes=/, "").split("-");
          const start = parseInt(parts[0], 10);
          const end = parts[1] ? parseInt(parts[1], 10) : stat.size - 1;
          const chunkSize = (end - start) + 1;
          res.writeHead(206, {
            "Content-Range": `bytes ${start}-${end}/${stat.size}`,
            "Accept-Ranges": "bytes",
            "Content-Length": chunkSize,
            "Content-Type": mime
          });
          return fs.createReadStream(filePath, { start, end }).pipe(res);
        }

        res.writeHead(200, {
          "Content-Type": mime,
          "Content-Length": stat.size,
          ...(ext === ".mp4" || ext === ".webm" || ext === ".mp3" || ext === ".wav" ? { "Accept-Ranges": "bytes" } : {})
        });
        return fs.createReadStream(filePath).pipe(res);
      }

      return sendJson(res, 404, { error: "Not found" });
    } catch (err) {
      console.error("[goWaterPolo IQ Server Error]", err);
      return sendJson(res, 500, { error: err.message || "Internal server error" });
    }
  });

  return { server, db };
}

// Boot server when executed directly
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT) || 3000;
  const host = process.env.HOST || "0.0.0.0";
  const { server } = createAppServer();
  server.listen(port, host, () => {
    console.log(`[goWaterPolo IQ Full-Stack Server] Running on http://${host}:${port}`);
    console.log(`[goWaterPolo IQ] Active Gemini default model: ${DEFAULT_GEMINI_MODEL}`);
  });
}
