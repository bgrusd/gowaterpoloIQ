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
import { fileURLToPath } from "node:url";

import { createDatabase, hydrateDrillWith2D } from "./db.js";
import { searchYouTubeVideos, resolveYouTubeUrl } from "./services/youtubeService.js";
import {
  SUPPORTED_GEMINI_MODELS,
  DEFAULT_GEMINI_MODEL,
  resolveGeminiApiKey,
  analyzeYouTubeVideoToDrills,
  gradeRationaleWithGemini
} from "./services/geminiVideoService.js";
import {
  getFirebaseConfig,
  firebaseSignUp,
  firebaseSignIn,
  pushUserDocumentToFirestore,
  pushPublishedDrillToFirestore,
  fetchVideoAnalysisFromFirestore,
  saveVideoAnalysisToFirestore
} from "./services/firebaseService.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(__dirname, "..", "public");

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
    "Access-Control-Allow-Headers": "Content-Type, Authorization"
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
          "Access-Control-Allow-Headers": "Content-Type, Authorization"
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
        const newUser = {
          uid,
          email,
          passwordHash: db.hashPassword(password),
          name: String(body.name || email.split("@")[0]).trim(),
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
        if (body.name) sess.user.name = String(body.name).trim();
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

      // ---------- STATIC FRONTEND SPA ----------
      const safeRel = p === "/" ? "index.html" : p.replace(/^\/+/, "");
      const filePath = path.join(PUBLIC_DIR, safeRel);
      if (filePath.startsWith(PUBLIC_DIR) && fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
        const ext = path.extname(filePath).toLowerCase();
        const mime = ({
          ".html": "text/html; charset=utf-8",
          ".js": "application/javascript; charset=utf-8",
          ".css": "text/css; charset=utf-8",
          ".json": "application/json; charset=utf-8",
          ".svg": "image/svg+xml"
        })[ext] || "application/octet-stream";
        res.writeHead(200, { "Content-Type": mime });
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
