/**
 * Cloudflare Worker Firestore + Per-Video KV Edge Cache Service.
 *
 * Bridges fast Cloudflare KV reads/caching with durable, role-scoped Cloud Firestore (`gwp-iq`)
 * storage across System, Team, Coach, and Player boundaries.
 */

import { INITIAL_PLAYBOOK_PLAYS } from "../playbooks/teamPlaybookData.js";
import {
  INITIAL_GAME_PLANS,
  INITIAL_GLOSSARY_TERMS,
  INITIAL_MATCHUP_STRATEGIES
} from "../playbooks/playbookExtras.js";
import { filterFilmTraceForActor, getFilmTraceEntry } from "./filmLibraryService.js";
import {
  clearUserAttemptsInFirestore,
  deleteCoachDraftFromFirestore,
  deletePlaybookPlayFromFirestore,
  deleteTeamSubdocFromFirestore,
  fetchFilmTraceFromFirestore,
  fetchTacticalTimelineFromFirestore,
  fsBatchSetDocs,
  fsGetDoc,
  getAvatarFromFirestore,
  getSystemConfigFromFirestore,
  getUserFromFirestore,
  listCoachDraftsFromFirestore,
  listCustomDrillsFromFirestore,
  listFilmCatalogFromFirestore,
  listPlaybookPlaysFromFirestore,
  listTacticalTimelinesFromFirestore,
  listTeamSubdocsFromFirestore,
  listTeamsFromFirestore,
  listUserAttemptsFromFirestore,
  listUserPlayNotesFromFirestore,
  saveAvatarToFirestore,
  saveCoachDraftToFirestore,
  saveCustomDrillToFirestore,
  saveFilmCatalogToFirestore,
  saveFilmTraceToFirestore,
  savePlaybookPlayToFirestore,
  saveSystemConfigToFirestore,
  saveTacticalTimelineToFirestore,
  saveTeamSubdocToFirestore,
  saveTeamToFirestore,
  saveUserAttemptToFirestore,
  saveUserPlayNoteToFirestore,
  upsertUserInFirestore
} from "./firebaseService.js";

const DEFAULT_ADMIN_UID = "admin-owner";
const ISOLATE_CACHE = new Map();

export const LEVEL_TIERS = [
  { level: 1, title: "Rookie", minXp: 0, perks: ["Varsity Film & Drills"] },
  { level: 2, title: "Starter", minXp: 150, perks: ["All-American Drills", "Gold Championship Caps"] },
  { level: 3, title: "Varsity", minXp: 400, perks: ["Olympic IQ Drills", "Crimson & Navy Pro Caps"] },
  { level: 4, title: "Captain", minXp: 800, perks: ["Captain Star Badge"] },
  { level: 5, title: "All-American", minXp: 1400, perks: ["1.5x Speed-Read XP Boost"] },
  { level: 6, title: "Olympian", minXp: 2400, perks: ["Olympic Gold Crown"] }
];

export function computeLevelProgress(xp = 0) {
  const safeXp = Math.max(0, Number.isFinite(Number(xp)) ? Number(xp) : 0);
  let idx = 0;
  for (let i = LEVEL_TIERS.length - 1; i >= 0; i--) {
    if (safeXp >= LEVEL_TIERS[i].minXp) {
      idx = i;
      break;
    }
  }
  const current = LEVEL_TIERS[idx];
  const next = LEVEL_TIERS[idx + 1] || null;
  const nextXp = next ? next.minXp : null;
  const span = next ? next.minXp - current.minXp : 0;
  const progress = next && span > 0
    ? Math.max(0, Math.min(1, Number(((safeXp - current.minXp) / span).toFixed(4))))
    : 1;
  return {
    level: current.level,
    rankTitle: current.title,
    nextXp,
    progress,
    perks: current.perks
  };
}

/** Per-isolate short-TTL cache to keep Firestore/KV traffic far inside Free Tier limits. */
export async function getCached(key, ttlMs, loader) {
  const now = Date.now();
  const hit = ISOLATE_CACHE.get(key);
  if (hit && hit.expiresAt > now) {
    return hit.value;
  }
  const value = await loader();
  ISOLATE_CACHE.set(key, { value, expiresAt: now + ttlMs });
  return value;
}

/** Invalidates matching isolate cache keys on writes. */
export function invalidateCache(prefix = "") {
  if (!prefix) {
    ISOLATE_CACHE.clear();
    return;
  }
  for (const k of ISOLATE_CACHE.keys()) {
    if (k === prefix || k.startsWith(prefix)) {
      ISOLATE_CACHE.delete(k);
    }
  }
}

export function buildFbCfg(env = {}) {
  return {
    projectId: String(env.FIREBASE_PROJECT_ID || "gwp-iq").trim(),
    apiKey: String(env.FIREBASE_API_KEY || "").trim(),
    serviceAccountJson: env.FIREBASE_SERVICE_ACCOUNT_JSON || ""
  };
}

export function createKvHelpers(memStore) {
  async function kvGet(env, key, fallbackFactory) {
    if (env.APP_STORE) {
      try {
        const val = await env.APP_STORE.get(key, "json");
        if (val !== null && val !== undefined) return val;
      } catch {
        // fall through
      }
    }
    if (memStore.has(key)) return memStore.get(key);
    const seed = typeof fallbackFactory === "function" ? fallbackFactory() : fallbackFactory;
    // Never write fallback seeds to KV on read — keeps KV writes well under Free Tier.
    memStore.set(key, seed);
    return seed;
  }

  async function kvGetOptional(env, key) {
    if (env.APP_STORE) {
      try {
        const val = await env.APP_STORE.get(key, "json");
        if (val !== null && val !== undefined) return val;
      } catch {
        // ignore
      }
    }
    return memStore.has(key) ? memStore.get(key) : null;
  }

  async function kvPut(env, key, value) {
    memStore.set(key, value);
    if (env.APP_STORE) {
      await env.APP_STORE.put(key, JSON.stringify(value));
    }
  }

  return { kvGet, kvGetOptional, kvPut };
}

export function fallbackUidFromEmail(email = "") {
  const clean = String(email || "").trim().toLowerCase();
  if (!clean || !clean.includes("@")) return DEFAULT_ADMIN_UID;
  return `uid-${clean.replace(/[^a-z0-9]/g, "_").slice(0, 64)}`;
}

/**
 * Resolves the authenticated actor from (in priority order):
 * 1) Verified `Authorization: Bearer <token>` header (native iPad signed-in Firebase user)
 * 2) Verified `session` Web cookie
 * 3) Native `X-GWP-App-Key` fallback (`admin-owner`)
 */
export async function resolveActor({ request, env, session, hasAppKey, signingSecret, verifySessionToken }) {
  let tokenSess = null;
  const authHeader = String(request.headers.get("Authorization") || "").trim();
  if (authHeader.toLowerCase().startsWith("bearer ") && signingSecret) {
    const bearer = authHeader.slice(7).trim();
    const verified = await verifySessionToken(bearer, signingSecret);
    if (verified?.email) tokenSess = verified;
  }

  const activeSess = tokenSess || session;
  if (activeSess?.email) {
    const email = String(activeSess.email).trim().toLowerCase();
    const uid = String(activeSess.uid || "").trim() || fallbackUidFromEmail(email);
    const adminSet = new Set(
      String(env.ADMIN_EMAILS || "")
        .split(/[\s,;]+/)
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean)
    );
    const isAdmin = activeSess.role === "admin" || adminSet.has(email);
    const role = isAdmin ? "admin" : activeSess.role === "coach" ? "coach" : activeSess.role === "player" ? "player" : "tester";
    return {
      uid,
      email,
      role,
      isAdmin,
      isDeviceFallback: false,
      teamIds: []
    };
  }

  if (hasAppKey) {
    return {
      uid: DEFAULT_ADMIN_UID,
      email: "app-device",
      role: "admin",
      isAdmin: true,
      isDeviceFallback: true,
      teamIds: []
    };
  }

  return null;
}

export function isActorTeamCoach(team, actor) {
  if (!team || !actor) return false;
  if (actor.isAdmin) return true;
  if (team.coachUid && team.coachUid === actor.uid) return true;
  if (Array.isArray(team.assistantCoachUids) && team.assistantCoachUids.includes(actor.uid)) return true;
  return false;
}

export function isActorTeamMember(team, actor) {
  if (!team || !actor) return false;
  if (isActorTeamCoach(team, actor)) return true;
  if (Array.isArray(team.memberUids) && team.memberUids.includes(actor.uid)) return true;
  if (Array.isArray(actor.teamIds) && actor.teamIds.includes(team.id)) return true;
  if (Array.isArray(team.players) && team.players.some((p) => p && p.uid === actor.uid)) return true;
  return false;
}

export async function loadAllTeams(env, fbCfg, kv, seedTeams) {
  return getCached("teams:all", 60_000, async () => {
    const fsTeams = await listTeamsFromFirestore(fbCfg);
    if (Array.isArray(fsTeams) && fsTeams.length > 0) {
      return fsTeams.sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0));
    }
    const kvTeams = await kv.kvGet(env, "teams", seedTeams);
    return Array.isArray(kvTeams) ? kvTeams : [];
  });
}

export async function loadAccessibleTeams(env, fbCfg, kv, actor, seedTeams) {
  const all = await loadAllTeams(env, fbCfg, kv, seedTeams);
  if (actor?.isAdmin) return all;
  return all.filter((t) => isActorTeamMember(t, actor));
}

export function pickTargetTeamId(teams = [], userDoc = null, explicitTeamId = "") {
  const reqId = String(explicitTeamId || "").trim();
  if (reqId && teams.some((t) => t.id === reqId)) return reqId;
  if (userDoc?.activeTeamId && teams.some((t) => t.id === userDoc.activeTeamId)) {
    return userDoc.activeTeamId;
  }
  return teams[0]?.id || reqId || "team-varsity";
}

export async function loadUserProfile(env, fbCfg, kv, actor, seedProfile) {
  const uid = actor?.uid || DEFAULT_ADMIN_UID;
  let fsUser = await getCached(`user:${uid}`, 60_000, async () => {
    const doc = await getUserFromFirestore(uid, fbCfg);
    if (doc) return doc;
    if (kv?.kvGetOptional) return await kv.kvGetOptional(env, `user:${uid}`);
    return null;
  });
  if (!fsUser && uid === DEFAULT_ADMIN_UID) {
    const kvProf = await kv.kvGet(env, "activeProfile", seedProfile);
    fsUser = {
      uid: DEFAULT_ADMIN_UID,
      id: kvProf.id || "player-me",
      email: actor?.email || "app-device",
      role: "admin",
      name: kvProf.name || "Player",
      capNum: String(kvProf.capNum || "7"),
      position: kvProf.position || "Driver",
      handedness: kvProf.handedness === "left" ? "left" : "right",
      avatarUrl: kvProf.avatarUrl || "",
      xp: 0,
      streak: 0,
      bestStreak: 0,
      completedDrills: {},
      iqRating: 1240,
      accuracy: 80,
      avgRtMs: 1650,
      totalAttempts: 0,
      correctAttempts: 0,
      totalReactionMs: 0
    };
    const upsertRes = await upsertUserInFirestore(uid, fsUser, fbCfg);
    if (!upsertRes?.synced && kv?.kvPut) {
      await kv.kvPut(env, `user:${uid}`, fsUser);
    }
    ISOLATE_CACHE.set(`user:${uid}`, { value: fsUser, expiresAt: Date.now() + 60_000 });
  }
  if (!fsUser) {
    const fallbackName = actor?.email && actor.email !== "app-device"
      ? actor.email.split("@")[0]
      : "Player";
    fsUser = {
      uid,
      id: uid,
      email: actor?.email || "",
      role: actor?.role || "player",
      name: fallbackName,
      capNum: "7",
      position: "Driver",
      handedness: "right",
      avatarUrl: "",
      xp: 0,
      streak: 0,
      bestStreak: 0,
      completedDrills: {},
      iqRating: 1240,
      accuracy: 80,
      avgRtMs: 1650,
      totalAttempts: 0,
      correctAttempts: 0,
      totalReactionMs: 0
    };
  }
  const teamIds = Array.isArray(fsUser.teamIds) ? fsUser.teamIds : [];
  if (actor) actor.teamIds = teamIds;
  const xp = Number(fsUser.xp || 0);
  const streak = Number(fsUser.streak || 0);
  const bestStreak = Math.max(streak, Number(fsUser.bestStreak || 0));
  const completedDrills = fsUser.completedDrills && typeof fsUser.completedDrills === "object" && !Array.isArray(fsUser.completedDrills)
    ? fsUser.completedDrills
    : {};
  const levelInfo = computeLevelProgress(xp);
  return {
    id: fsUser.id || uid,
    uid,
    email: fsUser.email || actor?.email || "",
    role: fsUser.role || actor?.role || "player",
    name: fsUser.name || "Player",
    capNum: String(fsUser.capNum || fsUser.cap || "7"),
    position: fsUser.position || "Driver",
    handedness: fsUser.handedness === "left" ? "left" : "right",
    avatarUrl: fsUser.avatarUrl || "",
    teamId: fsUser.activeTeamId || fsUser.teamId || teamIds[0] || null,
    activeTeamId: fsUser.activeTeamId || fsUser.teamId || teamIds[0] || null,
    teamIds,
    xp,
    streak,
    bestStreak,
    completedDrills,
    ...levelInfo,
    iqRating: Number(fsUser.iqRating || 1240),
    accuracy: Number(fsUser.accuracy || 80),
    avgRtMs: Number(fsUser.avgRtMs || 1650),
    totalAttempts: Number(fsUser.totalAttempts || 0),
    ...(fsUser.correctAttempts !== undefined ? { correctAttempts: Number(fsUser.correctAttempts) } : {}),
    ...(fsUser.totalReactionMs !== undefined ? { totalReactionMs: Number(fsUser.totalReactionMs) } : {})
  };
}

export async function saveUserProfile(env, fbCfg, kv, actor, body = {}, seedTeams, seedProfile) {
  const cur = await loadUserProfile(env, fbCfg, kv, actor, seedProfile);
  const uid = actor?.uid || DEFAULT_ADMIN_UID;
  const next = {
    name: body.name !== undefined && String(body.name).trim() ? String(body.name).trim() : cur.name,
    capNum: body.capNum !== undefined ? String(body.capNum).trim() || cur.capNum : cur.capNum,
    cap: body.capNum !== undefined ? String(body.capNum).trim() || cur.capNum : cur.capNum,
    position: body.position !== undefined ? String(body.position).trim() || cur.position : cur.position,
    handedness: body.handedness === "left" || body.handedness === "right" ? body.handedness : cur.handedness,
    avatarUrl: body.avatarUrl !== undefined ? String(body.avatarUrl).trim() : cur.avatarUrl,
    ...(body.activeTeamId ? { activeTeamId: String(body.activeTeamId).trim() } : {})
  };
  const upsertRes = await upsertUserInFirestore(uid, next, fbCfg, "", {
    mergeFields: ["name", "capNum", "cap", "position", "handedness", "avatarUrl", ...(next.activeTeamId ? ["activeTeamId"] : [])]
  });
  if (!upsertRes?.synced && kv?.kvPut) {
    await kv.kvPut(env, `user:${uid}`, { ...cur, ...next, uid });
  }
  invalidateCache(`user:${uid}`);

  // Sync summary fields onto any team roster entry linked to this uid or previous name
  const teams = await loadAllTeams(env, fbCfg, kv, seedTeams);
  let anyTeamChanged = false;
  for (const team of teams) {
    let changed = false;
    const match = (team.players || []).find(
      (pl) =>
        (pl.uid && pl.uid === uid) ||
        pl.id === cur.id ||
        (cur.name && pl.name && pl.name.toLowerCase() === cur.name.toLowerCase()) ||
        (next.name && pl.name && pl.name.toLowerCase() === next.name.toLowerCase())
    );
    if (match) {
      match.name = next.name;
      match.capNum = next.capNum;
      match.cap = next.capNum;
      match.position = next.position;
      match.handedness = next.handedness;
      if (next.avatarUrl) match.avatarUrl = next.avatarUrl;
      if (!match.uid && uid !== DEFAULT_ADMIN_UID) match.uid = uid;
      changed = true;
    }
    if (changed) {
      anyTeamChanged = true;
      await saveTeamToFirestore(team, fbCfg);
    }
  }
  if (anyTeamChanged) invalidateCache("teams:all");
  return { ...cur, ...next };
}

export async function recordUserAttempt(env, fbCfg, kv, actor, body = {}, seedTeams, seedProfile) {
  const uid = actor?.uid || DEFAULT_ADMIN_UID;
  const now = Date.now();
  const attempt = {
    id: `att-${now}-${Math.random().toString(36).slice(2, 6)}`,
    drillId: String(body.drillId || body.clipId || ""),
    category: String(body.category || "all"),
    correct: Boolean(body.correct),
    reactionMs: Math.max(100, Number(body.reactionMs || 1800)),
    selectedTargetId: body.selectedTargetId ? String(body.selectedTargetId) : undefined,
    selectedWhyIndex: Number.isFinite(Number(body.selectedWhyIndex)) ? Number(body.selectedWhyIndex) : undefined,
    createdAt: now
  };

  // O(1) incremental counters on users/{uid} instead of scanning 250 attempt docs
  const cur = await loadUserProfile(env, fbCfg, kv, actor, seedProfile);
  const prevTotal = Number(cur.totalAttempts || 0);
  const prevCorrect = Number.isFinite(Number(cur.correctAttempts))
    ? Number(cur.correctAttempts)
    : Math.round((prevTotal * Number(cur.accuracy || 0)) / 100);
  const prevRtTotal = Number.isFinite(Number(cur.totalReactionMs))
    ? Number(cur.totalReactionMs)
    : prevTotal * Number(cur.avgRtMs || 1650);

  const totalAttempts = prevTotal + 1;
  const correctAttempts = prevCorrect + (attempt.correct ? 1 : 0);
  const totalReactionMs = prevRtTotal + attempt.reactionMs;
  const accuracy = Math.round((correctAttempts / totalAttempts) * 100);
  const avgRtMs = Math.round(totalReactionMs / totalAttempts);

  const rawXpEarned = body.xpEarned;
  const hasExplicitXp =
    rawXpEarned !== undefined &&
    rawXpEarned !== null &&
    rawXpEarned !== "" &&
    Number.isFinite(Number(rawXpEarned));
  const earnedXp = hasExplicitXp
    ? Math.max(0, Math.min(150, Math.round(Number(rawXpEarned))))
    : (attempt.correct ? 50 : 15);
  const nextXp = Number(cur.xp || 0) + earnedXp;
  const nextStreak = attempt.correct ? Number(cur.streak || 0) + 1 : 0;
  const bestStreak = Math.max(Number(cur.bestStreak || 0), nextStreak);
  const iqDelta = attempt.correct ? (attempt.reactionMs < 1500 ? 12 : 7) : -4;
  const iqRating = Math.max(900, Math.min(2500, Number(cur.iqRating || 1240) + iqDelta));

  const completedDrills = {
    ...(cur.completedDrills && typeof cur.completedDrills === "object" && !Array.isArray(cur.completedDrills)
      ? cur.completedDrills
      : {})
  };
  if (attempt.drillId) {
    const prev = completedDrills[attempt.drillId];
    if (prev) delete completedDrills[attempt.drillId];
    completedDrills[attempt.drillId] = {
      correct: attempt.correct || Boolean(prev?.correct),
      bestMs: prev?.bestMs ? Math.min(Number(prev.bestMs), attempt.reactionMs) : attempt.reactionMs
    };
    const keys = Object.keys(completedDrills);
    if (keys.length > 400) {
      const toDrop = keys.length - 400;
      for (let i = 0; i < toDrop; i++) {
        delete completedDrills[keys[i]];
      }
    }
  }

  const levelInfo = computeLevelProgress(nextXp);
  const userUpdates = {
    xp: nextXp,
    streak: nextStreak,
    bestStreak,
    completedDrills,
    iqRating,
    accuracy,
    avgRtMs,
    totalAttempts,
    correctAttempts,
    totalReactionMs
  };

  const [, upsertRes] = await Promise.all([
    saveUserAttemptToFirestore(uid, attempt, fbCfg),
    upsertUserInFirestore(
      uid,
      userUpdates,
      fbCfg,
      "",
      {
        mergeFields: [
          "xp",
          "streak",
          "bestStreak",
          "completedDrills",
          "iqRating",
          "accuracy",
          "avgRtMs",
          "totalAttempts",
          "correctAttempts",
          "totalReactionMs"
        ]
      }
    )
  ]);
  if (!upsertRes?.synced && kv?.kvPut) {
    await kv.kvPut(env, `user:${uid}`, { ...cur, ...userUpdates, uid, updatedAt: now });
  }
  invalidateCache(`user:${uid}`);

  // Sync aggregate stats onto the user's team roster card if linked
  if (cur.activeTeamId || cur.teamIds.length) {
    const teams = await loadAllTeams(env, fbCfg, kv, seedTeams);
    for (const team of teams) {
      if (!cur.teamIds.includes(team.id) && cur.activeTeamId !== team.id) continue;
      const pl = (team.players || []).find(
        (p) => (p.uid && p.uid === uid) || p.id === cur.id
      );
      if (pl) {
        pl.iqRating = iqRating;
        pl.accuracy = accuracy;
        pl.avgRtMs = avgRtMs;
        pl.totalAttempts = totalAttempts;
        await saveTeamToFirestore(team, fbCfg);
        invalidateCache("teams:all");
      }
    }
  }

  return {
    ok: true,
    attempt,
    stats: {
      xp: nextXp,
      streak: nextStreak,
      bestStreak,
      ...levelInfo,
      iqRating,
      accuracy,
      avgRtMs,
      totalAttempts,
      completedDrills
    }
  };
}

export async function resetUserProgress(env, fbCfg, kv, actor) {
  const uid = actor?.uid || DEFAULT_ADMIN_UID;
  await clearUserAttemptsInFirestore(uid, fbCfg);
  const resetFields = {
    xp: 0,
    streak: 0,
    bestStreak: 0,
    completedDrills: {},
    iqRating: 1240,
    accuracy: 0,
    avgRtMs: 0,
    totalAttempts: 0,
    correctAttempts: 0,
    totalReactionMs: 0
  };
  const upsertRes = await upsertUserInFirestore(
    uid,
    resetFields,
    fbCfg,
    "",
    {
      mergeFields: [
        "xp",
        "streak",
        "bestStreak",
        "completedDrills",
        "iqRating",
        "accuracy",
        "avgRtMs",
        "totalAttempts",
        "correctAttempts",
        "totalReactionMs"
      ]
    }
  );
  if (!upsertRes?.synced && kv?.kvPut) {
    const existing = await kv.kvGetOptional?.(env, `user:${uid}`);
    await kv.kvPut(env, `user:${uid}`, { ...(existing || {}), uid, ...resetFields, updatedAt: Date.now() });
  }
  invalidateCache(`user:${uid}`);
  return { ok: true };
}

// =====================================================================
// Per-Video Timeline & AI Trace (Per-Video KV Cache + Firestore)
// =====================================================================

export async function loadTimelineByVideo(env, fbCfg, kv, videoId) {
  const cleanId = String(videoId || "").trim();
  if (!cleanId) return null;
  const perVideo = await kv.kvGetOptional(env, `timeline:${cleanId}`);
  if (perVideo && Array.isArray(perVideo.keyframes) && perVideo.keyframes.length > 0) {
    return perVideo;
  }
  const fsHit = await fetchTacticalTimelineFromFirestore(cleanId, "", fbCfg);
  if (fsHit.found && fsHit.timeline) {
    await kv.kvPut(env, `timeline:${cleanId}`, fsHit.timeline);
    return fsHit.timeline;
  }
  const legacyAll = await kv.kvGetOptional(env, "tacticalTimelines");
  if (legacyAll?.[cleanId]) {
    await kv.kvPut(env, `timeline:${cleanId}`, legacyAll[cleanId]);
    return legacyAll[cleanId];
  }
  return perVideo || null;
}

export async function saveTimelineByVideo(env, fbCfg, kv, timeline) {
  const vid = String(timeline?.videoId || "").trim();
  if (!vid) return;
  invalidateCache("film:timelines");
  await Promise.all([
    kv.kvPut(env, `timeline:${vid}`, timeline),
    saveTacticalTimelineToFirestore(timeline, "", fbCfg)
  ]);
}

export async function loadAllTimelinesMap(env, fbCfg, kv) {
  return getCached("film:timelines", 120_000, async () => {
    const fsMap = await listTacticalTimelinesFromFirestore(fbCfg);
    if (fsMap && Object.keys(fsMap).length > 0) return fsMap;
    const kvMap = await kv.kvGet(env, "tacticalTimelines", () => ({}));
    return kvMap || {};
  });
}

export async function loadFilmCatalogMap(env, fbCfg, kv) {
  return getCached("film:catalog", 120_000, async () => {
    const fsMap = await listFilmCatalogFromFirestore(fbCfg);
    if (fsMap && Object.keys(fsMap).length > 0) return fsMap;
    const kvMap = await kv.kvGet(env, "filmMeta", () => ({}));
    return kvMap || {};
  });
}

export async function saveFilmCatalogEntry(env, fbCfg, kv, meta) {
  if (!meta?.videoId) return;
  invalidateCache("film:catalog");
  await saveFilmCatalogToFirestore(meta, fbCfg);
}

export async function loadTraceByVideo(env, fbCfg, kv, videoId) {
  const cleanId = String(videoId || "").trim();
  if (!cleanId) return null;
  const perVideo = await kv.kvGetOptional(env, `filmTrace:${cleanId}`);
  if (perVideo && typeof perVideo === "object") {
    return perVideo;
  }
  const fsEntry = await fetchFilmTraceFromFirestore(cleanId, "", fbCfg);
  if (fsEntry) {
    await kv.kvPut(env, `filmTrace:${cleanId}`, fsEntry);
    return fsEntry;
  }
  const legacyStore = await kv.kvGetOptional(env, "filmTraceStore");
  if (legacyStore?.[cleanId]) {
    await kv.kvPut(env, `filmTrace:${cleanId}`, legacyStore[cleanId]);
    return legacyStore[cleanId];
  }
  return null;
}

export async function saveTraceByVideo(env, fbCfg, kv, entry) {
  const cleanId = String(entry?.videoId || "").trim();
  if (!cleanId) return;
  await kv.kvPut(env, `filmTrace:${cleanId}`, entry);
  await saveFilmTraceToFirestore(entry, "", fbCfg);
}

export function buildActorTraceResponse(entry, actor, videoId) {
  if (!entry) {
    return getFilmTraceEntry({}, videoId);
  }
  return filterFilmTraceForActor(entry, actor);
}

// =====================================================================
// Team-Scoped Playbook Hub
// =====================================================================

export async function loadPlaybookForActor(env, fbCfg, kv, actor, explicitTeamId, seedTeams, seedProfile) {
  const userDoc = await loadUserProfile(env, fbCfg, kv, actor, seedProfile);
  const teams = await loadAccessibleTeams(env, fbCfg, kv, actor, seedTeams);
  const targetTeamId = pickTargetTeamId(teams, userDoc, explicitTeamId);
  const uid = actor?.uid || DEFAULT_ADMIN_UID;
  return getCached(`playbook:${targetTeamId}:${uid}`, 60_000, async () => {
    const [fsPlays, kvPlays, fsOverrides, fsStrategies, fsGamePlans, fsGlossary, fsStudyLogs, playNotes] = await Promise.all([
      listPlaybookPlaysFromFirestore(fbCfg),
      kv.kvGet(env, "playbookCustomPlays", () => []),
      listTeamSubdocsFromFirestore(targetTeamId, "playOverrides", fbCfg),
      listTeamSubdocsFromFirestore(targetTeamId, "matchupStrategies", fbCfg),
      listTeamSubdocsFromFirestore(targetTeamId, "gamePlans", fbCfg),
      listTeamSubdocsFromFirestore(targetTeamId, "glossary", fbCfg),
      listTeamSubdocsFromFirestore(targetTeamId, "studyLogs", fbCfg),
      listUserPlayNotesFromFirestore(uid, fbCfg)
    ]);

    const overrideMap = new Map();
    for (const ov of fsOverrides) {
      const pid = ov.playId || ov.id || ov._docId;
      if (pid) overrideMap.set(pid, ov);
    }
    const kvStdOverrides = new Map((kvPlays || []).filter((x) => !x.isCoachCustom).map((x) => [x.id, x]));

    const noteMap = new Map();
    for (const n of playNotes) {
      const pid = n.playId || n._docId;
      if (pid && n.playerNotes !== undefined) noteMap.set(pid, n.playerNotes);
    }

    const accessibleTeamIds = new Set(teams.map((t) => t.id));
    const customSource = Array.isArray(fsPlays) && fsPlays.length ? fsPlays : (kvPlays || []).filter((x) => x.isCoachCustom);

    const visibleCustomPlays = customSource
      .filter((p) => {
        if (!p || p.isStandard) return false;
        if (actor?.isAdmin) return true;
        const vis = p.visibility || "team";
        if (vis === "system") return true;
        if (vis === "private") return p.coachUid === uid;
        if (p.coachUid === uid) return true;
        if (p.teamId && accessibleTeamIds.has(p.teamId)) return true;
        return false;
      })
      .map((p) => ({
        ...p,
        ...(overrideMap.get(p.id) || {}),
        ...(noteMap.has(p.id) ? { playerNotes: noteMap.get(p.id) } : {})
      }));

    const mergedStandard = INITIAL_PLAYBOOK_PLAYS.map((sp) => {
      const ov = overrideMap.get(sp.id) || kvStdOverrides.get(sp.id);
      const note = noteMap.get(sp.id);
      return {
        ...sp,
        ...(ov ? { ...(ov.teamCallName ? { teamCallName: ov.teamCallName } : {}), ...(ov.filmLink ? { filmLink: ov.filmLink } : {}) } : {}),
        ...(note !== undefined ? { playerNotes: note } : {}),
        isStandard: true
      };
    });

    const kvGlossary = fsGlossary.length > 0 ? fsGlossary : await kv.kvGet(env, "playbookGlossary", () => INITIAL_GLOSSARY_TERMS.map((x) => ({ ...x })));
    const kvGamePlans = fsGamePlans.length > 0 ? fsGamePlans : await kv.kvGet(env, "playbookGamePlans", () => INITIAL_GAME_PLANS.map((x) => ({ ...x })));
    const kvStrategies = fsStrategies.length > 0 ? fsStrategies : await kv.kvGet(env, "playbookStrategies", () => INITIAL_MATCHUP_STRATEGIES.map((x) => ({ ...x })));

    let studyLog = {};
    if (fsStudyLogs.length > 0) {
      for (const row of fsStudyLogs) {
        const pid = row.playId || row.id || row._docId;
        if (pid && Array.isArray(row.entries)) studyLog[pid] = row.entries;
      }
    } else {
      studyLog = (await kv.kvGet(env, "playbookStudyLog", () => ({}))) || {};
    }

    return {
      teamId: targetTeamId,
      plays: [...visibleCustomPlays, ...mergedStandard],
      glossary: fsGlossary.length > 0 ? fsGlossary : kvGlossary,
      gamePlans: fsGamePlans.length > 0 ? fsGamePlans : kvGamePlans,
      strategies: fsStrategies.length > 0 ? fsStrategies : kvStrategies,
      studyLog
    };
  });
}

export {
  DEFAULT_ADMIN_UID,
  deleteCoachDraftFromFirestore,
  deletePlaybookPlayFromFirestore,
  deleteTeamSubdocFromFirestore,
  fsGetDoc,
  getAvatarFromFirestore,
  getSystemConfigFromFirestore,
  listCoachDraftsFromFirestore,
  listCustomDrillsFromFirestore,
  saveAvatarToFirestore,
  saveCoachDraftToFirestore,
  saveCustomDrillToFirestore,
  savePlaybookPlayToFirestore,
  saveSystemConfigToFirestore,
  saveTeamSubdocToFirestore,
  saveTeamToFirestore,
  saveUserPlayNoteToFirestore,
  upsertUserInFirestore
};

// =====================================================================
// One-Shot Idempotent Migration: Cloudflare KV -> Cloud Firestore (`gwp-iq`)
// =====================================================================

export async function migrateKvToFirestore(env, fbCfg, kv, actor, seedTeams, seedProfile) {
  const counts = {
    users: 0,
    attempts: 0,
    teams: 0,
    teamSubdocs: 0,
    playbookPlays: 0,
    coachDrafts: 0,
    drills: 0,
    tacticalTimelines: 0,
    filmCatalog: 0,
    filmTraceStore: 0,
    mediaAvatars: 0,
    systemConfig: 0
  };
  const staged = [];
  const stage = (bucket, collectionPath, docId, data) => {
    if (!collectionPath || !docId) return;
    staged.push({ bucket, collectionPath, docId: String(docId), data });
  };

  // Read all existing KV buckets upfront
  const [
    kvTeams,
    kvProfile,
    kvAttempts,
    kvDrafts,
    kvCustomPlays,
    kvGlossary,
    kvGamePlans,
    kvStrategies,
    kvStudyLog,
    kvDrills,
    kvTimelines,
    kvFilmMeta,
    kvTraceStore,
    kvPlaylists,
    kvExtra,
    kvRevoked
  ] = await Promise.all([
    kv.kvGet(env, "teams", seedTeams),
    kv.kvGet(env, "activeProfile", seedProfile),
    kv.kvGet(env, "attempts", () => []),
    kv.kvGet(env, "coachDrafts", () => []),
    kv.kvGet(env, "playbookCustomPlays", () => []),
    kv.kvGet(env, "playbookGlossary", () => []),
    kv.kvGet(env, "playbookGamePlans", () => []),
    kv.kvGet(env, "playbookStrategies", () => []),
    kv.kvGet(env, "playbookStudyLog", () => ({})),
    kv.kvGet(env, "customDrills", () => []),
    kv.kvGet(env, "tacticalTimelines", () => ({})),
    kv.kvGet(env, "filmMeta", () => ({})),
    kv.kvGet(env, "filmTraceStore", () => ({})),
    kv.kvGet(env, "filmPlaylists", () => ({})),
    kv.kvGet(env, "betaAllowlistExtra", () => []),
    kv.kvGet(env, "betaRevokedEmails", () => [])
  ]);

  const now = Date.now();
  const primaryTeamId = kvTeams[0]?.id || "team-varsity";
  const ownerUid = actor?.uid || DEFAULT_ADMIN_UID;

  // 1. Teams & member UIDs
  for (const team of (Array.isArray(kvTeams) ? kvTeams : [])) {
    if (!team?.id) continue;
    stage("teams", "teams", team.id, {
      ...team,
      id: team.id,
      coachUid: team.coachUid && team.coachUid !== "coach_admin" ? team.coachUid : DEFAULT_ADMIN_UID,
      assistantCoachUids: Array.isArray(team.assistantCoachUids) ? team.assistantCoachUids : [],
      memberUids: Array.isArray(team.memberUids) ? team.memberUids : [DEFAULT_ADMIN_UID],
      players: Array.isArray(team.players) ? team.players : [],
      createdAt: Number(team.createdAt) || now,
      updatedAt: Number(team.updatedAt) || now
    });
  }

  // 2. Active owner profile + attempts
  const totalAtt = Array.isArray(kvAttempts) ? kvAttempts.length : 0;
  const correctAtt = (Array.isArray(kvAttempts) ? kvAttempts : []).filter((a) => a?.correct).length;
  stage("users", "users", ownerUid, {
    uid: ownerUid,
    id: kvProfile?.id || "player-me",
    email: actor?.email || "app-device",
    role: "admin",
    name: kvProfile?.name || "Player",
    capNum: String(kvProfile?.capNum || "7"),
    position: kvProfile?.position || "Driver",
    handedness: kvProfile?.handedness === "left" ? "left" : "right",
    avatarUrl: kvProfile?.avatarUrl || "",
    teamIds: (Array.isArray(kvTeams) ? kvTeams : []).map((t) => t.id),
    activeTeamId: primaryTeamId,
    totalAttempts: totalAtt,
    accuracy: totalAtt ? Math.round((correctAtt / totalAtt) * 100) : 80,
    createdAt: now,
    updatedAt: now
  });

  for (const att of (Array.isArray(kvAttempts) ? kvAttempts.slice(0, 250) : [])) {
    if (!att?.id) continue;
    stage("attempts", `users/${ownerUid}/attempts`, att.id, {
      ...att,
      uid: ownerUid,
      createdAt: Number(att.createdAt) || now
    });
  }

  // 3. Coach drafts
  for (const draft of (Array.isArray(kvDrafts) ? kvDrafts : [])) {
    if (!draft?.id) continue;
    stage("coachDrafts", "coachDrafts", draft.id, {
      id: draft.id,
      type: String(draft.type || "animated"),
      title: String(draft.title || "Untitled Draft"),
      ownerUid: String(draft.ownerUid || ownerUid),
      teamId: String(draft.teamId || primaryTeamId),
      payloadJson: JSON.stringify(draft.payload || {}),
      createdAt: Number(draft.createdAt) || now,
      updatedAt: Number(draft.updatedAt) || now
    });
  }

  // 4. Playbook custom plays, overrides & team playbook tabs
  for (const play of (Array.isArray(kvCustomPlays) ? kvCustomPlays : [])) {
    if (!play?.id) continue;
    if (play.isCoachCustom) {
      stage("playbookPlays", "playbookPlays", play.id, {
        ...play,
        isStandard: false,
        visibility: play.visibility || "team",
        coachUid: ownerUid,
        teamId: play.teamId || primaryTeamId,
        createdAt: Number(play.createdAt) || now,
        updatedAt: Number(play.updatedAt) || now
      });
    } else {
      stage("teamSubdocs", `teams/${primaryTeamId}/playOverrides`, play.id, {
        id: play.id,
        playId: play.id,
        teamId: primaryTeamId,
        ...(play.teamCallName ? { teamCallName: play.teamCallName } : {}),
        ...(play.filmLink ? { filmLink: play.filmLink } : {}),
        updatedAt: now
      });
      if (play.playerNotes) {
        stage("teamSubdocs", `users/${ownerUid}/playNotes`, play.id, {
          playId: play.id,
          uid: ownerUid,
          playerNotes: String(play.playerNotes),
          updatedAt: now
        });
      }
    }
  }

  for (const item of (Array.isArray(kvGlossary) ? kvGlossary : [])) {
    if (!item?.id) continue;
    stage("teamSubdocs", `teams/${primaryTeamId}/glossary`, item.id, {
      ...item,
      teamId: primaryTeamId,
      updatedAt: now
    });
  }
  for (const gp of (Array.isArray(kvGamePlans) ? kvGamePlans : [])) {
    if (!gp?.id) continue;
    stage("teamSubdocs", `teams/${primaryTeamId}/gamePlans`, gp.id, {
      ...gp,
      teamId: primaryTeamId,
      updatedAt: now
    });
  }
  for (const st of (Array.isArray(kvStrategies) ? kvStrategies : [])) {
    if (!st?.id) continue;
    stage("teamSubdocs", `teams/${primaryTeamId}/matchupStrategies`, st.id, {
      ...st,
      teamId: primaryTeamId,
      updatedAt: now
    });
  }
  for (const [playId, entries] of Object.entries(kvStudyLog || {})) {
    stage("teamSubdocs", `teams/${primaryTeamId}/studyLogs`, playId, {
      id: playId,
      playId,
      teamId: primaryTeamId,
      entries: Array.isArray(entries) ? entries : [],
      updatedAt: now
    });
  }

  // 5. Custom drills
  for (const d of (Array.isArray(kvDrills) ? kvDrills : [])) {
    if (!d?.id) continue;
    stage("drills", "drills", d.id, {
      id: d.id,
      title: String(d.title || ""),
      category: String(d.category || "6-on-5"),
      pillar: String(d.pillar || d.category || "6-on-5 Powerplay"),
      status: String(d.status || "published"),
      visibility: d.visibility === "team" ? "team" : "system",
      ...(d.teamId ? { teamId: String(d.teamId) } : {}),
      youtubeUrl: String(d.youtubeUrl || ""),
      filmFreezeSec: Number(d.filmFreezeSec || 0),
      drillJson: JSON.stringify(d),
      createdAt: Number(d.createdAt) || now,
      updatedAt: Number(d.updatedAt) || now
    });
  }

  // 6. Tactical Timelines, Film Catalog & AI Trace Store (+ per-video KV keys)
  for (const [videoId, tl] of Object.entries(kvTimelines || {})) {
    if (!tl || !videoId) continue;
    const entry = { ...tl, videoId };
    await kv.kvPut(env, `timeline:${videoId}`, entry);
    stage("tacticalTimelines", "tacticalTimelines", videoId, {
      videoId,
      youtubeUrl: String(entry.youtubeUrl || `https://www.youtube.com/watch?v=${videoId}`),
      title: String(entry.title || ""),
      aiMode: String(entry.aiMode || "live-gemini"),
      modelUsed: String(entry.modelUsed || "gemini-3.8-flash"),
      keyframeCount: Number((entry.keyframes || []).length),
      analyzedAt: Number(entry.analyzedAt || now),
      keyframesJson: JSON.stringify(entry.keyframes || []),
      updatedAt: { __fsTimestamp: new Date().toISOString() }
    });
  }

  for (const [videoId, meta] of Object.entries(kvFilmMeta || {})) {
    if (!meta || !videoId) continue;
    stage("filmCatalog", "filmCatalog", videoId, {
      ...meta,
      videoId,
      updatedAt: Number(meta.updatedAt) || now
    });
  }

  for (const [videoId, traceEntry] of Object.entries(kvTraceStore || {})) {
    if (!traceEntry || !videoId) continue;
    const entry = { ...traceEntry, videoId };
    await kv.kvPut(env, `filmTrace:${videoId}`, entry);
    stage("filmTraceStore", "filmTraceStore", videoId, {
      videoId,
      viewCount: Number((entry.views || []).length),
      frameCount: Number((entry.frames || []).length),
      updatedAt: Number(entry.updatedAt || now),
      payloadJson: JSON.stringify(entry)
    });
  }

  // Also migrate referenced avatars from KV
  const avatarUrls = new Set();
  if (kvProfile?.avatarUrl) avatarUrls.add(kvProfile.avatarUrl);
  for (const t of (Array.isArray(kvTeams) ? kvTeams : [])) {
    for (const pl of (t.players || [])) {
      if (pl?.avatarUrl) avatarUrls.add(pl.avatarUrl);
    }
  }
  for (const url of avatarUrls) {
    const m = String(url).match(/\/api\/media\/avatar\/([^/?#]+)/);
    if (!m) continue;
    const avId = decodeURIComponent(m[1]);
    const rec = await kv.kvGetOptional(env, `avatar:${avId}`);
    if (rec?.base64) {
      stage("mediaAvatars", "mediaAvatars", avId, {
        id: avId,
        ownerUid,
        mime: rec.mime || "image/jpeg",
        base64: rec.base64,
        createdAt: now
      });
    }
  }

  // 7. System Config (Beta Allowlist + Film Playlists)
  stage("systemConfig", "systemConfig", "betaAllowlist", {
    id: "betaAllowlist",
    extra: Array.isArray(kvExtra) ? kvExtra : [],
    revoked: Array.isArray(kvRevoked) ? kvRevoked : [],
    updatedAt: now
  });
  stage("systemConfig", "systemConfig", "filmPlaylists", {
    id: "filmPlaylists",
    playlists: kvPlaylists || {},
    updatedAt: now
  });

  // Commit in batches of 100 docs (= ~1-2 HTTP subrequests total!)
  const { errors } = await fsBatchSetDocs(staged, fbCfg);
  if (errors.length === 0) {
    for (const item of staged) {
      counts[item.bucket] = (counts[item.bucket] || 0) + 1;
    }
  }

  return {
    ok: errors.length === 0,
    totalStaged: staged.length,
    counts,
    ...(errors.length ? { batchErrors: errors } : {})
  };
}
