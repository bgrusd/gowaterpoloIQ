/**
 * Cloudflare Worker Firestore + Per-Video KV Edge Cache Service.
 *
 * Bridges fast Cloudflare KV reads/caching with durable, role-scoped Cloud Firestore (`gwp-iq`)
 * storage across System, Team, Coach, and Player boundaries.
 */

import { INITIAL_PLAYBOOK_PLAYS } from "../playbooks/teamPlaybookData.js";
import {
  normalizeAgeGroup,
  normalizeDivision,
  normalizePlayersPerSide,
  parseLegacyTeamMetadata
} from "../utils/waterPoloFormat.js";
import {
  INITIAL_GAME_PLANS,
  INITIAL_GLOSSARY_TERMS,
  INITIAL_MATCHUP_STRATEGIES
} from "../playbooks/playbookExtras.js";
import { filterFilmTraceForActor, getFilmTraceEntry } from "./filmLibraryService.js";
import {
  buildFirestoreTimelineFields,
  clearUserAttemptsInFirestore,
  deleteCoachDraftFromFirestore,
  deletePlaybookCollectionFromFirestore,
  deletePlaybookPlayFromFirestore,
  deleteTeamMessageFromFirestore,
  deleteTeamSubdocFromFirestore,
  deleteTeamThreadFromFirestore,
  deleteNotificationFromFirestore,
  fetchFilmTraceFromFirestore,
  fetchTacticalTimelineFromFirestore,
  fsBatchSetDocs,
  fsDeleteDoc,
  fsGetDoc,
  fsListDocs,
  fsSetDoc,
  getAvatarFromFirestore,
  getFirebaseConfig,
  getSystemConfigFromFirestore,
  getTeamThreadFromFirestore,
  getUserFromFirestore,
  listCoachDraftsFromFirestore,
  listCustomDrillsFromFirestore,
  listFilmCatalogFromFirestore,
  listPlaybookCollectionsFromFirestore,
  listPlaybookPlaysFromFirestore,
  listTacticalTimelinesFromFirestore,
  listTeamMessagesFromFirestore,
  listTeamSubdocsFromFirestore,
  listTeamThreadsFromFirestore,
  listTeamsFromFirestore,
  listUsersFromFirestore,
  listUserAttemptsFromFirestore,
  listUserNotificationsFromFirestore,
  listUserPlayNotesFromFirestore,
  saveAvatarToFirestore,
  saveCoachDraftToFirestore,
  saveCustomDrillToFirestore,
  saveFilmCatalogToFirestore,
  saveFilmTraceToFirestore,
  saveNotificationToFirestore,
  saveNotificationsBatchToFirestore,
  savePlaybookCollectionToFirestore,
  savePlaybookPlayToFirestore,
  saveSystemConfigToFirestore,
  saveTacticalTimelineToFirestore,
  saveTeamMessageToFirestore,
  saveTeamSubdocToFirestore,
  saveTeamThreadToFirestore,
  saveTeamToFirestore,
  saveUserAttemptToFirestore,
  saveUserPlayNoteToFirestore,
  upsertUserInFirestore
} from "./firebaseService.js";

const DEFAULT_ADMIN_UID = "admin-owner";
export const BETA_TESTERS_TEAM_ID = "team-beta-testers";
const ISOLATE_CACHE = new Map();
const GLOBAL_LB_TTL_MS = 60_000;
const MAX_GLOBAL_LB_ENTRIES = 200;
let globalLbCache = { data: null, fetchedAt: 0 };

function isFirestoreLive(fbCfg) {
  return Boolean(getFirebaseConfig(fbCfg).enabled);
}

function collapseSpaces(val) {
  return String(val ?? "").trim().replace(/\s+/g, " ");
}

export function splitFullName(fullName = "") {
  const cleaned = collapseSpaces(fullName);
  if (!cleaned) return { firstName: "", lastName: "" };
  const spaceIdx = cleaned.indexOf(" ");
  if (spaceIdx === -1) return { firstName: cleaned, lastName: "" };
  return {
    firstName: cleaned.slice(0, spaceIdx),
    lastName: cleaned.slice(spaceIdx + 1)
  };
}

export function composeFullName(firstName = "", lastName = "", fallback = "") {
  const parts = [collapseSpaces(firstName), collapseSpaces(lastName)].filter(Boolean);
  if (parts.length > 0) return parts.join(" ");
  return String(fallback ?? "").trim();
}

export function formatPrivacyDisplayName(profileOrName) {
  let firstName = "";
  let lastName = "";
  if (profileOrName && typeof profileOrName === "object") {
    const rawFirst = profileOrName.firstName !== undefined ? collapseSpaces(profileOrName.firstName) : "";
    const rawLast = profileOrName.lastName !== undefined ? collapseSpaces(profileOrName.lastName) : "";
    if (rawFirst || rawLast) {
      firstName = rawFirst;
      lastName = rawLast;
    } else {
      const split = splitFullName(profileOrName.name || "");
      firstName = split.firstName;
      lastName = split.lastName;
    }
  } else {
    const split = splitFullName(profileOrName || "");
    firstName = split.firstName;
    lastName = split.lastName;
  }
  if (!firstName && !lastName) return "";
  return `${firstName}${lastName ? ` ${lastName.charAt(0).toUpperCase()}.` : ""}`.trim();
}

export function normalizeSplitNameFields(body = {}, existing = {}, defaultFallback = "") {
  const existingName = collapseSpaces(existing?.name || defaultFallback);
  const existingSplit = splitFullName(existingName);
  const existingHasSplit = (existing?.firstName !== undefined || existing?.lastName !== undefined) &&
    (Boolean(collapseSpaces(existing?.firstName)) || Boolean(collapseSpaces(existing?.lastName)) || !existingName);
  const curFirst = existingHasSplit ? collapseSpaces(existing?.firstName) : existingSplit.firstName;
  const curLast = existingHasSplit ? collapseSpaces(existing?.lastName) : existingSplit.lastName;
  const curName = composeFullName(curFirst, curLast, existingName);

  const hasFirstInput = body?.firstName !== undefined;
  const hasLastInput = body?.lastName !== undefined;
  const hasNameInput = body?.name !== undefined;

  if (hasFirstInput || hasLastInput) {
    const rawFirst = hasFirstInput ? collapseSpaces(body.firstName) : curFirst;
    const rawLast = hasLastInput ? collapseSpaces(body.lastName) : curLast;
    if (rawFirst || rawLast) {
      return {
        firstName: rawFirst,
        lastName: rawLast,
        name: composeFullName(rawFirst, rawLast, curName)
      };
    }
    const cleanBodyName = hasNameInput ? collapseSpaces(body.name) : "";
    if (cleanBodyName) {
      const split = splitFullName(cleanBodyName);
      return {
        firstName: split.firstName,
        lastName: split.lastName,
        name: composeFullName(split.firstName, split.lastName, cleanBodyName)
      };
    }
    return {
      firstName: curFirst,
      lastName: curLast,
      name: curName
    };
  }

  if (hasNameInput) {
    const cleanName = collapseSpaces(body.name);
    if (cleanName) {
      const split = splitFullName(cleanName);
      return {
        firstName: split.firstName,
        lastName: split.lastName,
        name: composeFullName(split.firstName, split.lastName, cleanName)
      };
    }
  }

  return {
    firstName: curFirst,
    lastName: curLast,
    name: curName
  };
}

export async function persistTeamUpdate(env, fbCfg, kv, team, teams = null) {
  const saveRes = await saveTeamToFirestore(team, fbCfg);
  if (!saveRes?.synced && kv?.kvPut && Array.isArray(teams)) {
    await kv.kvPut(env, "teams", teams);
  }
  invalidateCache("teams:all");
  return saveRes;
}

export const LEADERBOARD_CATEGORIES = ["all", "6-on-5", "6-on-6", "counter", "defense"];
export const GAME_MODES = ["read", "position", "draw-cut", "sequence", "pass-craft"];

function getTotalCorrectCount(s = {}) {
  return Math.max(
    Number(s.totalCorrect || 0),
    Number(s.correctCount || 0),
    Number(s.correctAttempts || 0),
    Number(s.categoryStats?.all?.correctCount || 0)
  );
}

export const ACHIEVEMENT_DEFINITIONS = [
  { id: "first-read", check: (s) => getTotalCorrectCount(s) >= 1 },
  { id: "hot-hand", check: (s) => Number(s.bestStreak || 0) >= 5 },
  { id: "speed-demon", check: (s) => s.fastestReadMs != null && Number(s.fastestReadMs) < 2500 },
  { id: "counter-jet", check: (s) => (s.categoryStats?.counter?.correctCount || 0) >= 5 },
  { id: "lockdown", check: (s) => (s.categoryStats?.defense?.correctCount || 0) >= 5 },
  { id: "six-on-five", check: (s) => (s.categoryStats?.["6-on-5"]?.correctCount || 0) >= 5 },
  { id: "balance-master", check: (s) => (s.gameModeStats?.position?.correctCount || 0) >= 5 },
  { id: "lane-cutter", check: (s) => (s.gameModeStats?.["draw-cut"]?.correctCount || 0) >= 5 },
  { id: "pass-artisan", check: (s) => (s.gameModeStats?.["pass-craft"]?.correctCount || 0) >= 5 },
  { id: "playmaker", check: (s) => (s.gameModeStats?.sequence?.correctCount || 0) >= 5 || Number(s.playmakerClears || 0) >= 5 },
  { id: "buzzer-beater", check: (s) => Number(s.blitzClears || 0) >= 5 },
  { id: "olympic-brain", check: (s) => Number(s.olympicClears || 0) >= 3 },
  { id: "film-room", check: (s) => getTotalCorrectCount(s) >= 25 }
];

export const ACHIEVEMENT_IDS = ACHIEVEMENT_DEFINITIONS.map((d) => d.id);

export function normalizeGameMode(rawGameMode = "read") {
  const raw = String(rawGameMode || "").trim().toLowerCase();
  if (!raw || raw === "read" || raw === "standard" || raw === "classic") return "read";
  if (raw === "position" || raw === "drag-position") return "position";
  if (raw === "draw-cut" || raw === "draw_cut" || raw === "draw-path" || raw === "drawcut") return "draw-cut";
  if (raw === "sequence" || raw === "chain") return "sequence";
  if (raw === "pass-craft" || raw === "pass_craft" || raw === "pass-type" || raw === "passcraft") return "pass-craft";
  return "read";
}

export function normalizeCategory(rawCategory = "all", side = "") {
  const raw = String(rawCategory || "").trim().toLowerCase();
  const cleanSide = String(side || "").trim().toLowerCase();
  if (!raw || raw === "all" || raw === "overall") {
    return cleanSide === "defense" ? "defense" : "all";
  }
  if (
    raw === "6-on-5" || raw === "6v5" || raw === "6on5" ||
    raw.includes("6-on-5") || raw.includes("6v5") || raw.includes("man-up") ||
    raw.includes("man up") || raw.includes("powerplay") || raw.includes("power play")
  ) {
    return "6-on-5";
  }
  if (
    raw === "defense" || raw === "def" || raw === "5-on-6" || raw === "5v6" || raw === "5on6" ||
    raw.includes("defense") || raw.includes("5-on-6") || raw.includes("5v6") ||
    raw.includes("man-down") || raw.includes("man down") || raw.includes("shot-block") ||
    raw.includes("goalie")
  ) {
    return "defense";
  }
  if (
    raw === "counter" || raw === "transition" ||
    raw.includes("counter") || raw.includes("transition") ||
    raw.includes("fast-break") || raw.includes("fast break")
  ) {
    return "counter";
  }
  if (
    raw === "6-on-6" || raw === "6v6" || raw === "6on6" || raw === "half-court" || raw === "halfcourt" ||
    raw.includes("6-on-6") || raw.includes("6v6") || raw.includes("half-court") || raw.includes("half court") ||
    raw.includes("offense") || raw.includes("set")
  ) {
    if (cleanSide === "defense" && raw.includes("half-court")) return "defense";
    return "6-on-6";
  }
  if (cleanSide === "defense") return "defense";
  return "all";
}

export function createEmptyCategoryStat(category) {
  return {
    category,
    correctCount: 0,
    totalAttempts: 0,
    accuracyPct: 0,
    avgReactionMs: 0,
    fastestMs: null
  };
}

export function createEmptyCategoryStats() {
  const out = {};
  for (const cat of LEADERBOARD_CATEGORIES) {
    out[cat] = createEmptyCategoryStat(cat);
  }
  return out;
}

export function normalizeCategoryStats(rawStats, fallbackAll = null) {
  const out = createEmptyCategoryStats();
  const src = rawStats && typeof rawStats === "object" && !Array.isArray(rawStats) ? rawStats : {};
  for (const cat of LEADERBOARD_CATEGORIES) {
    const cur = src[cat];
    if (cur && typeof cur === "object") {
      const totalAttempts = Math.max(0, Math.round(Number(cur.totalAttempts || 0)));
      const correctCount = Math.max(0, Math.min(totalAttempts, Math.round(Number(cur.correctCount || 0))));
      const accuracyPct = totalAttempts > 0 ? Math.round((correctCount / totalAttempts) * 100) : 0;
      const avgReactionMs = totalAttempts > 0 ? Math.max(0, Math.round(Number(cur.avgReactionMs || 0))) : 0;
      const fastestMs = cur.fastestMs != null && Number.isFinite(Number(cur.fastestMs)) && Number(cur.fastestMs) > 0
        ? Math.round(Number(cur.fastestMs))
        : null;
      out[cat] = {
        category: cat,
        correctCount,
        totalAttempts,
        accuracyPct,
        avgReactionMs,
        fastestMs
      };
    }
  }
  if ((!src.all || Number(src.all.totalAttempts || 0) === 0) && fallbackAll && Number(fallbackAll.totalAttempts || 0) > 0) {
    const totalAttempts = Math.max(0, Math.round(Number(fallbackAll.totalAttempts || 0)));
    const correctCount = Math.max(0, Math.min(totalAttempts, Math.round(Number(fallbackAll.correctCount || 0))));
    out.all = {
      category: "all",
      correctCount,
      totalAttempts,
      accuracyPct: totalAttempts > 0 ? Math.round((correctCount / totalAttempts) * 100) : 0,
      avgReactionMs: totalAttempts > 0 ? Math.max(0, Math.round(Number(fallbackAll.avgReactionMs || 0))) : 0,
      fastestMs: fallbackAll.fastestMs != null && Number.isFinite(Number(fallbackAll.fastestMs)) && Number(fallbackAll.fastestMs) > 0
        ? Math.round(Number(fallbackAll.fastestMs))
        : null
    };
  }
  return out;
}

function applyAttemptToCategoryStat(prevStat, correct, reactionMs) {
  const prevTotal = Number(prevStat?.totalAttempts || 0);
  const prevCorrect = Number(prevStat?.correctCount || 0);
  const prevAvg = Number(prevStat?.avgReactionMs || 0);
  const nextTotal = prevTotal + 1;
  const nextCorrect = prevCorrect + (correct ? 1 : 0);
  const nextAvg = Math.round(((prevAvg * prevTotal) + reactionMs) / nextTotal);
  const prevFastest = prevStat?.fastestMs != null && Number.isFinite(Number(prevStat.fastestMs)) && Number(prevStat.fastestMs) > 0
    ? Number(prevStat.fastestMs)
    : null;
  const nextFastest = correct
    ? (prevFastest != null ? Math.min(prevFastest, reactionMs) : reactionMs)
    : prevFastest;
  return {
    category: prevStat.category,
    correctCount: nextCorrect,
    totalAttempts: nextTotal,
    accuracyPct: Math.round((nextCorrect / nextTotal) * 100),
    avgReactionMs: nextAvg,
    fastestMs: nextFastest
  };
}

export function normalizeGameModeStats(rawStats) {
  const out = {};
  const src = rawStats && typeof rawStats === "object" && !Array.isArray(rawStats) ? rawStats : {};
  for (const [rawKey, cur] of Object.entries(src)) {
    if (!cur || typeof cur !== "object") continue;
    const mode = GAME_MODES.includes(rawKey) ? rawKey : normalizeGameMode(rawKey);
    const totalAttempts = Math.max(0, Math.round(Number(cur.totalAttempts || 0)));
    const correctCount = Math.max(0, Math.min(totalAttempts, Math.round(Number(cur.correctCount || 0))));
    const curFastest = cur.fastestMs != null && Number.isFinite(Number(cur.fastestMs)) && Number(cur.fastestMs) > 0
      ? Math.round(Number(cur.fastestMs))
      : null;
    const prev = out[mode];
    if (!prev) {
      out[mode] = {
        correctCount,
        totalAttempts,
        fastestMs: curFastest
      };
    } else {
      out[mode] = {
        correctCount: prev.correctCount + correctCount,
        totalAttempts: prev.totalAttempts + totalAttempts,
        fastestMs: prev.fastestMs != null && curFastest != null
          ? Math.min(prev.fastestMs, curFastest)
          : (prev.fastestMs ?? curFastest)
      };
    }
  }
  return out;
}

function applyAttemptToGameModeStat(prevStat, correct, reactionMs) {
  const prevTotal = Math.max(0, Math.round(Number(prevStat?.totalAttempts || 0)));
  const prevCorrect = Math.max(0, Math.min(prevTotal, Math.round(Number(prevStat?.correctCount || 0))));
  const prevFastest = prevStat?.fastestMs != null && Number.isFinite(Number(prevStat.fastestMs)) && Number(prevStat.fastestMs) > 0
    ? Math.round(Number(prevStat.fastestMs))
    : null;
  const nextTotal = prevTotal + 1;
  const nextCorrect = prevCorrect + (correct ? 1 : 0);
  const validRt = Number.isFinite(Number(reactionMs)) && Number(reactionMs) > 0 ? Math.round(Number(reactionMs)) : 0;
  const nextFastest = correct && validRt > 0
    ? (prevFastest != null ? Math.min(prevFastest, validRt) : validRt)
    : prevFastest;
  return {
    correctCount: nextCorrect,
    totalAttempts: nextTotal,
    fastestMs: nextFastest
  };
}

export function normalizePersonalRecords(rawRecords = {}, fallbacks = {}) {
  const src = rawRecords && typeof rawRecords === "object" && !Array.isArray(rawRecords) ? rawRecords : {};
  const fb = fallbacks && typeof fallbacks === "object" && !Array.isArray(fallbacks) ? fallbacks : {};
  const rawFastest = src.fastestReadMs ?? fb.fastestReadMs ?? null;
  const fastestReadMs = rawFastest != null && Number.isFinite(Number(rawFastest)) && Number(rawFastest) > 0
    ? Math.round(Number(rawFastest))
    : null;
  const bestStreak = Math.max(0, Math.round(Number(src.bestStreak ?? fb.bestStreak ?? 0)));
  const olympicClears = Math.max(0, Math.round(Number(src.olympicClears ?? fb.olympicClears ?? 0)));
  const playmakerClears = Math.max(0, Math.round(Number(src.playmakerClears ?? fb.playmakerClears ?? 0)));
  const blitzClears = Math.max(0, Math.round(Number(src.blitzClears ?? fb.blitzClears ?? 0)));
  const categoryStats = normalizeCategoryStats(src.categoryStats ?? fb.categoryStats, fb.fallbackAll ?? null);
  const rawModeStats = src.gameModeStats && Object.keys(src.gameModeStats).length > 0
    ? src.gameModeStats
    : (fb.gameModeStats ?? src.gameModeStats);
  const gameModeStats = normalizeGameModeStats(rawModeStats);
  return {
    fastestReadMs,
    bestStreak,
    olympicClears,
    playmakerClears,
    blitzClears,
    categoryStats,
    gameModeStats
  };
}

export function evaluateAchievements(state = {}, prevAchievements = []) {
  const prevList = Array.isArray(prevAchievements) ? prevAchievements.filter((x) => typeof x === "string") : [];
  const prevSet = new Set(prevList);
  const earned = new Set(prevList);
  for (const def of ACHIEVEMENT_DEFINITIONS) {
    if (def.check(state)) earned.add(def.id);
  }
  const achievements = ACHIEVEMENT_DEFINITIONS.map((d) => d.id).filter((id) => earned.has(id));
  const newlyUnlockedAchievements = achievements.filter((id) => !prevSet.has(id));
  return { achievements, newlyUnlockedAchievements };
}

export function getOpaqueLeaderboardId(uid = DEFAULT_ADMIN_UID) {
  const str = String(uid || DEFAULT_ADMIN_UID);
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  const hex1 = (h1 >>> 0).toString(16).padStart(8, "0");
  const hex2 = (h2 >>> 0).toString(16).padStart(8, "0");
  return `ath-${hex1}${hex2}`;
}

export function sanitizeLeaderboardEntry(raw = {}, { isCurrentUser = false } = {}) {
  const catStats = normalizeCategoryStats(raw.categoryStats, {
    totalAttempts: Number(raw.totalAttempts || 0),
    correctCount: Number(raw.correctCount || 0),
    avgReactionMs: Number(raw.avgReactionMs ?? raw.avgRtMs ?? 0),
    fastestMs: raw.fastestMs ?? null
  });
  const totalAttempts = Number(raw.totalAttempts ?? catStats.all.totalAttempts ?? 0);
  const correctCount = Number(raw.correctCount ?? catStats.all.correctCount ?? 0);
  const accuracyPct = totalAttempts > 0
    ? Math.round(Number(raw.accuracyPct ?? raw.accuracy ?? ((correctCount / totalAttempts) * 100)))
    : 0;
  const avgReactionMs = totalAttempts > 0
    ? Math.round(Number(raw.avgReactionMs ?? raw.avgRtMs ?? catStats.all.avgReactionMs ?? 0))
    : 0;
  const fastestMs = raw.fastestMs != null && Number.isFinite(Number(raw.fastestMs)) && Number(raw.fastestMs) > 0
    ? Math.round(Number(raw.fastestMs))
    : catStats.all.fastestMs;
  const xp = Math.max(0, Math.round(Number(raw.xp || 0)));
  const rankTitle = String(raw.rankTitle || computeLevelProgress(xp).rankTitle);
  const entry = {
    id: String(raw.id || ""),
    name: String(raw.name || "Player"),
    capNumber: String(raw.capNumber ?? raw.capNum ?? raw.cap ?? "7"),
    position: String(raw.position || "Driver"),
    team: String(raw.team || "Independent"),
    correctCount,
    totalAttempts,
    accuracyPct,
    avgReactionMs,
    fastestMs,
    xp,
    streak: Math.max(0, Math.round(Number(raw.streak || 0))),
    bestStreak: Math.max(0, Math.round(Number(raw.bestStreak || 0))),
    iqRating: Math.round(Number(raw.iqRating || 1240)),
    rankTitle,
    badges: Array.isArray(raw.badges)
      ? raw.badges.filter((b) => typeof b === "string")
      : (Array.isArray(raw.achievements) ? raw.achievements.filter((b) => typeof b === "string") : []),
    categoryStats: catStats
  };
  if (isCurrentUser) entry.isCurrentUser = true;
  return entry;
}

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
    globalLbCache = { data: null, fetchedAt: 0 };
    return;
  }
  if (prefix === "leaderboard:global" || "leaderboard:global".startsWith(prefix)) {
    globalLbCache = { data: null, fetchedAt: 0 };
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

  async function kvDelete(env, key) {
    memStore.delete(key);
    if (env.APP_STORE && typeof env.APP_STORE.delete === "function") {
      await env.APP_STORE.delete(key);
    }
  }

  return { kvGet, kvGetOptional, kvPut, kvDelete };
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
    return Array.isArray(kvTeams)
      ? [...kvTeams].sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0))
      : [];
  });
}

function buildBetaTesterRosterPlayer(u = {}, idx = 0) {
  const uid = String(u.uid || u._docId || "").trim();
  const email = String(u.email || "").trim().toLowerCase();
  const isDeviceHost = uid === DEFAULT_ADMIN_UID && (!email || email === "app-device");
  const emailHandle = email && email.includes("@") ? email.split("@")[0] : "";
  const fallbackName = isDeviceHost ? "Host Device" : (emailHandle || "Beta Tester");
  const { firstName, lastName, name } = normalizeSplitNameFields({}, u, fallbackName);
  const capNum = String(u.capNum || u.cap || idx + 1).trim();
  const position = isDeviceHost
    ? (u.position || "Host Device")
    : String(u.position || (u.role === "coach" || u.role === "admin" ? "Coach / Tester" : "Beta Tester")).trim();
  return {
    id: `beta-${uid.replace(/[^a-zA-Z0-9_-]/g, "_")}`,
    uid,
    ...(email ? { email } : {}),
    name,
    firstName,
    lastName,
    cap: capNum,
    capNum,
    position,
    handedness: u.handedness === "left" ? "left" : "right",
    ...(u.avatarUrl ? { avatarUrl: String(u.avatarUrl) } : {}),
    iqRating: Number.isFinite(Number(u.iqRating)) ? Number(u.iqRating) : 1240,
    accuracy: Number.isFinite(Number(u.accuracy)) ? Number(u.accuracy) : 80,
    avgRtMs: Number.isFinite(Number(u.avgRtMs)) ? Number(u.avgRtMs) : 1650,
    totalAttempts: Number.isFinite(Number(u.totalAttempts)) ? Number(u.totalAttempts) : 0
  };
}

export async function loadUsersLookupMap(env, fbCfg, kv) {
  return getCached("users:lookupMap", 300_000, async () => {
    const userByUid = new Map();
    const fsUsers = await listUsersFromFirestore(fbCfg);
    for (const u of Array.isArray(fsUsers) ? fsUsers : []) {
      const uid = String(u?.uid || u?._docId || "").trim();
      if (!uid) continue;
      userByUid.set(uid, { ...u, uid });
    }
    // Only fall back to scanning KV when Firestore returned no user docs (local/unit-test env);
    // calling APP_STORE.list() in production hot paths burns the 1,000/day KV free-tier list cap.
    if (userByUid.size === 0 && env?.APP_STORE && typeof env.APP_STORE.list === "function" && kv?.kvGetOptional) {
      try {
        const listed = await env.APP_STORE.list({ prefix: "user:" });
        const keys = Array.isArray(listed?.keys) ? listed.keys : [];
        const kvUsers = await Promise.all(keys.slice(0, 100).map((k) => kv.kvGetOptional(env, k.name)));
        for (const u of kvUsers) {
          const uid = String(u?.uid || "").trim();
          if (!uid) continue;
          const prev = userByUid.get(uid) || {};
          userByUid.set(uid, { ...u, ...prev, uid, email: prev.email || u.email });
        }
      } catch {
        // Ignore KV list errors
      }
    }
    return userByUid;
  });
}

export function decorateTeamsForApi(teams = [], allowlistSet = null, userByUid = null) {
  const list = Array.isArray(teams) ? teams : [];
  const allowed = allowlistSet instanceof Set ? allowlistSet : new Set();
  const userMap = userByUid instanceof Map ? userByUid : null;
  return list.map((t) => {
    if (!t) return t;
    const asstUids = Array.isArray(t.assistantCoachUids) ? t.assistantCoachUids : [];
    const assistantCoaches = asstUids
      .map((uid) => {
        const cleanUid = String(uid || "").trim();
        if (!cleanUid) return null;
        const u = userMap?.get(cleanUid);
        const email = String(u?.email || "").trim().toLowerCase();
        const emailHandle = email && email.includes("@") ? email.split("@")[0] : "";
        const { firstName, lastName, name } = normalizeSplitNameFields({}, u || {}, emailHandle || "Coach");
        return {
          uid: cleanUid,
          name: composeFullName(firstName, lastName, name) || "Coach",
          ...(email ? { email } : {})
        };
      })
      .filter(Boolean);

    if (t.id !== BETA_TESTERS_TEAM_ID) {
      return assistantCoaches.length ? { ...t, assistantCoaches } : t;
    }
    const joinedEmails = new Set(
      (Array.isArray(t.players) ? t.players : [])
        .map((p) => String(p?.email || "").trim().toLowerCase())
        .filter((e) => e && e !== "app-device")
    );
    const pendingBetaEmails = Array.from(allowed).filter((e) => !joinedEmails.has(e)).sort();
    return {
      ...t,
      ...(assistantCoaches.length ? { assistantCoaches } : {}),
      isBetaTestTeam: true,
      pendingBetaEmails
    };
  });
}

/**
 * Ensures the shared Beta Testers Open Chat squad exists and contains every
 * active allowlisted account (+ the host device fallback if present) so any
 * beta tester can discover and message every other tester immediately.
 */
export async function ensureBetaTestersTeamSynced(env, fbCfg, kv, allowlistSet, seedTeams, extraActor = null, opts = {}) {
  const allowed = allowlistSet instanceof Set
    ? new Set(Array.from(allowlistSet).map((e) => String(e || "").trim().toLowerCase()).filter(Boolean))
    : new Set();
  if (allowed.size === 0) return null;

  const actorUid = String(extraActor?.uid || "").trim();
  const teamsBefore = await loadAllTeams(env, fbCfg, kv, seedTeams);
  const existingBeta = teamsBefore.find((t) => t && t.id === BETA_TESTERS_TEAM_ID);
  const actorMissing = Boolean(
    actorUid &&
    (allowed.has(String(extraActor?.email || "").trim().toLowerCase()) || extraActor?.isAdmin) &&
    (!existingBeta || !Array.isArray(existingBeta.memberUids) || !existingBeta.memberUids.includes(actorUid))
  );

  if (!opts.force && !actorMissing && existingBeta) {
    const cachedEntry = ISOLATE_CACHE.get("betaTeam:synced");
    if (cachedEntry && cachedEntry.expiresAt > Date.now() && cachedEntry.value?.team) {
      return cachedEntry.value.team;
    }
  }

  const userByUid = new Map();
  const fsUsers = await listUsersFromFirestore(fbCfg);
  for (const u of Array.isArray(fsUsers) ? fsUsers : []) {
    const uid = String(u?.uid || u?._docId || "").trim();
    if (!uid) continue;
    userByUid.set(uid, { ...u, uid });
  }

  if (userByUid.size === 0 && env?.APP_STORE && typeof env.APP_STORE.list === "function" && kv?.kvGetOptional) {
    try {
      const listed = await env.APP_STORE.list({ prefix: "user:" });
      const keys = Array.isArray(listed?.keys) ? listed.keys : [];
      const kvUsers = await Promise.all(keys.slice(0, 100).map((k) => kv.kvGetOptional(env, k.name)));
      for (const u of kvUsers) {
        const uid = String(u?.uid || "").trim();
        if (!uid) continue;
        const prev = userByUid.get(uid) || {};
        userByUid.set(uid, { ...u, ...prev, uid, email: prev.email || u.email });
      }
    } catch {
      // Ignore KV list failures
    }
  }

  if (actorUid) {
    const prev = userByUid.get(actorUid) || {};
    const mergedEmail = String(extraActor?.email || prev.email || "").trim().toLowerCase();
    userByUid.set(actorUid, {
      ...prev,
      uid: actorUid,
      ...(mergedEmail ? { email: mergedEmail } : {}),
      role: prev.role || extraActor?.role || "tester",
      name: prev.name || (mergedEmail && mergedEmail.includes("@") ? mergedEmail.split("@")[0] : "Beta Tester")
    });
  }

  // Keep every account whose email is in the beta allowlist, plus the native host device fallback
  const eligibleUsers = [];
  for (const u of userByUid.values()) {
    const email = String(u.email || "").trim().toLowerCase();
    if ((email && allowed.has(email)) || u.uid === DEFAULT_ADMIN_UID) {
      eligibleUsers.push(u);
    }
  }
  if (eligibleUsers.length === 0) return existingBeta || null;

  eligibleUsers.sort((a, b) => {
    const aIsCoach = a.role === "admin" || a.role === "coach" ? 0 : 1;
    const bIsCoach = b.role === "admin" || b.role === "coach" ? 0 : 1;
    if (aIsCoach !== bIsCoach) return aIsCoach - bIsCoach;
    return String(a.email || a.name || a.uid).localeCompare(String(b.email || b.name || b.uid));
  });

  const primaryHost =
    eligibleUsers.find((u) => u.role === "admin" && u.uid !== DEFAULT_ADMIN_UID) ||
    eligibleUsers.find((u) => u.uid === DEFAULT_ADMIN_UID) ||
    eligibleUsers[0];
  const players = eligibleUsers.map((u, i) => buildBetaTesterRosterPlayer(u, i));
  const memberUids = Array.from(new Set([primaryHost.uid, ...players.map((p) => p.uid)]));
  const nextTeam = {
    id: BETA_TESTERS_TEAM_ID,
    name: "Beta Testers",
    club: "goWaterPolo Beta",
    ageGroup: "Open",
    division: "Co-Ed",
    level: "Beta Testers Open Chat",
    playersPerSide: 7,
    joinCode: "BETA-IQ",
    coachUid: primaryHost.uid,
    coachName: buildBetaTesterRosterPlayer(primaryHost, 0).name || "Coach Brandon",
    assistantCoachUids: [],
    memberUids,
    players,
    createdAt: Number(existingBeta?.createdAt || 1),
    updatedAt: Date.now()
  };

  const signature = (t) =>
    t
      ? JSON.stringify({
          coachUid: t.coachUid,
          memberUids: [...(t.memberUids || [])].sort(),
          players: (t.players || []).map((p) => [p.uid, p.email || "", p.name, p.capNum || ""]).sort()
        })
      : "";

  if (!existingBeta || signature(existingBeta) !== signature(nextTeam)) {
    const updatedTeams = [
      ...teamsBefore.filter((t) => t && t.id !== BETA_TESTERS_TEAM_ID),
      nextTeam
    ];
    await persistTeamUpdate(env, fbCfg, kv, nextTeam, updatedTeams);
  }
  ISOLATE_CACHE.set("betaTeam:synced", { value: { team: nextTeam }, expiresAt: Date.now() + 300_000 });
  return nextTeam;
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
    const adminNames = normalizeSplitNameFields({}, kvProf, "Player");
    fsUser = {
      uid: DEFAULT_ADMIN_UID,
      id: kvProf.id || "player-me",
      email: actor?.email || "app-device",
      role: "admin",
      name: adminNames.name || "Player",
      firstName: adminNames.firstName,
      lastName: adminNames.lastName,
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
    const fallbackSplit = splitFullName(fallbackName);
    fsUser = {
      uid,
      id: uid,
      email: actor?.email || "",
      role: actor?.role || "player",
      name: fallbackName,
      firstName: fallbackSplit.firstName,
      lastName: fallbackSplit.lastName,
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
  const bestStreak = Math.max(
    streak,
    Number(fsUser.bestStreak || 0),
    Number(fsUser.personalRecords?.bestStreak || 0)
  );
  const completedDrills = fsUser.completedDrills && typeof fsUser.completedDrills === "object" && !Array.isArray(fsUser.completedDrills)
    ? fsUser.completedDrills
    : {};
  const totalAttempts = Number(fsUser.totalAttempts || 0);
  const correctAttempts = Number.isFinite(Number(fsUser.correctAttempts))
    ? Number(fsUser.correctAttempts)
    : (totalAttempts > 0 ? Math.round((totalAttempts * Number(fsUser.accuracy || 0)) / 100) : 0);
  const personalRecords = normalizePersonalRecords(fsUser.personalRecords, {
    fastestReadMs: fsUser.fastestReadMs,
    bestStreak,
    olympicClears: fsUser.olympicClears,
    playmakerClears: fsUser.playmakerClears,
    blitzClears: fsUser.blitzClears,
    categoryStats: fsUser.categoryStats,
    gameModeStats: fsUser.gameModeStats,
    fallbackAll: {
      totalAttempts,
      correctCount: correctAttempts,
      avgReactionMs: Number(fsUser.avgRtMs || 0),
      fastestMs: fsUser.fastestReadMs ?? fsUser.personalRecords?.fastestReadMs ?? null
    }
  });
  personalRecords.bestStreak = Math.max(bestStreak, personalRecords.bestStreak);
  const {
    fastestReadMs,
    olympicClears,
    playmakerClears,
    blitzClears,
    categoryStats,
    gameModeStats
  } = personalRecords;
  const achievements = Array.isArray(fsUser.achievements)
    ? fsUser.achievements.filter((x) => typeof x === "string")
    : [];
  const showOnGlobalLeaderboard = fsUser.showOnGlobalLeaderboard !== false;
  const levelInfo = computeLevelProgress(xp);
  const { firstName, lastName, name } = normalizeSplitNameFields({}, fsUser, "Player");
  return {
    id: fsUser.id || uid,
    uid,
    email: fsUser.email || actor?.email || "",
    role: fsUser.role || actor?.role || "player",
    name: name || "Player",
    firstName,
    lastName,
    capNum: String(fsUser.capNum || fsUser.cap || "7"),
    position: fsUser.position || "Driver",
    handedness: fsUser.handedness === "left" ? "left" : "right",
    avatarUrl: fsUser.avatarUrl || "",
    division: normalizeDivision(fsUser.division || fsUser.gender || ""),
    ageGroup: normalizeAgeGroup(fsUser.ageGroup || ""),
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
    totalAttempts,
    fastestReadMs,
    olympicClears,
    playmakerClears,
    blitzClears,
    categoryStats,
    gameModeStats,
    personalRecords,
    achievements,
    showOnGlobalLeaderboard,
    ...(fsUser.correctAttempts !== undefined ? { correctAttempts: Number(fsUser.correctAttempts) } : {}),
    ...(fsUser.totalReactionMs !== undefined ? { totalReactionMs: Number(fsUser.totalReactionMs) } : {})
  };
}

export async function loadGlobalLeaderboardDoc(env, fbCfg, kv, { bypassCache = false } = {}) {
  const now = Date.now();
  if (!bypassCache && globalLbCache.data && (now - globalLbCache.fetchedAt) < GLOBAL_LB_TTL_MS) {
    return globalLbCache.data;
  }
  let doc = null;
  const fsDoc = await fsGetDoc("leaderboards", "global", fbCfg);
  if (fsDoc && Array.isArray(fsDoc.entries)) {
    doc = {
      entries: fsDoc.entries.map((e) => sanitizeLeaderboardEntry(e)),
      updatedAt: Number(fsDoc.updatedAt || now)
    };
  }
  if (!doc && kv?.kvGetOptional) {
    const kvDoc = await kv.kvGetOptional(env, "leaderboard:global");
    if (kvDoc && Array.isArray(kvDoc.entries)) {
      doc = {
        entries: kvDoc.entries.map((e) => sanitizeLeaderboardEntry(e)),
        updatedAt: Number(kvDoc.updatedAt || now)
      };
    }
  }
  if (!doc) {
    doc = { entries: [], updatedAt: 0 };
  }
  globalLbCache = { data: doc, fetchedAt: now };
  return doc;
}

export function buildCompactLeaderboardEntry(
  profile,
  teamName = "Independent",
  { isCurrentUser = false, privacySafe = true } = {}
) {
  const catStats = normalizeCategoryStats(profile?.categoryStats, {
    totalAttempts: Number(profile?.totalAttempts || 0),
    correctCount: Number(profile?.correctAttempts || 0),
    avgReactionMs: Number(profile?.avgRtMs || 0),
    fastestMs: profile?.fastestReadMs ?? null
  });
  const displayName = privacySafe
    ? (formatPrivacyDisplayName(profile) || "Player")
    : (composeFullName(profile?.firstName, profile?.lastName, profile?.name || "Player") || "Player");
  return sanitizeLeaderboardEntry(
    {
      id: getOpaqueLeaderboardId(profile?.uid || profile?.id || DEFAULT_ADMIN_UID),
      name: displayName,
      capNumber: profile?.capNum || profile?.cap || "7",
      position: profile?.position || "Driver",
      team: teamName || profile?.teamName || "Independent",
      correctCount: catStats.all.correctCount,
      totalAttempts: catStats.all.totalAttempts,
      accuracyPct: catStats.all.accuracyPct,
      avgReactionMs: catStats.all.avgReactionMs,
      fastestMs: profile?.fastestReadMs ?? catStats.all.fastestMs ?? null,
      xp: Number(profile?.xp || 0),
      streak: Number(profile?.streak || 0),
      bestStreak: Number(profile?.bestStreak || 0),
      iqRating: Number(profile?.iqRating || 1240),
      rankTitle: profile?.rankTitle || computeLevelProgress(profile?.xp || 0).rankTitle,
      badges: Array.isArray(profile?.achievements) ? profile.achievements : [],
      categoryStats: catStats
    },
    { isCurrentUser }
  );
}

function resolveUserTeamName(profile, teams = []) {
  if (!Array.isArray(teams) || !teams.length) return "Independent";
  const targetId = profile?.activeTeamId || profile?.teamId || (Array.isArray(profile?.teamIds) ? profile.teamIds[0] : null);
  if (targetId) {
    const matched = teams.find((t) => t && t.id === targetId);
    if (matched?.name) return matched.name;
  }
  const uid = profile?.uid;
  const byRoster = teams.find((t) =>
    Array.isArray(t?.players) && t.players.some((pl) => (uid && pl?.uid === uid) || pl?.id === profile?.id)
  );
  return byRoster?.name || "Independent";
}

export async function syncUserToGlobalLeaderboard(env, fbCfg, kv, profile, teams = [], { remove = false } = {}) {
  if (!profile) return null;
  const opaqueId = getOpaqueLeaderboardId(profile.uid || profile.id || DEFAULT_ADMIN_UID);
  const currentDoc = await loadGlobalLeaderboardDoc(env, fbCfg, kv, { bypassCache: true });
  const existingEntries = Array.isArray(currentDoc?.entries) ? currentDoc.entries : [];
  const hadEntry = existingEntries.some((e) => e?.id === opaqueId);
  const shouldOptOut = remove || profile.showOnGlobalLeaderboard === false;

  if (shouldOptOut && !hadEntry) {
    return currentDoc;
  }

  const nextEntries = existingEntries
    .filter((e) => e && e.id !== opaqueId)
    .map((e) => sanitizeLeaderboardEntry(e));

  if (!shouldOptOut) {
    const teamName = resolveUserTeamName(profile, teams);
    nextEntries.push(buildCompactLeaderboardEntry(profile, teamName));
  }

  nextEntries.sort((a, b) =>
    (b.xp - a.xp) ||
    (b.correctCount - a.correctCount) ||
    (b.iqRating - a.iqRating)
  );
  const cappedEntries = nextEntries.slice(0, MAX_GLOBAL_LB_ENTRIES);
  const now = Date.now();
  const nextDoc = { entries: cappedEntries, updatedAt: now };

  await fsSetDoc("leaderboards", "global", nextDoc, fbCfg);
  if (kv?.kvPut) {
    await kv.kvPut(env, "leaderboard:global", nextDoc);
  }
  globalLbCache = { data: nextDoc, fetchedAt: now };
  return nextDoc;
}

export async function saveUserProfile(env, fbCfg, kv, actor, body = {}, seedTeams, seedProfile) {
  const cur = await loadUserProfile(env, fbCfg, kv, actor, seedProfile);
  const uid = actor?.uid || DEFAULT_ADMIN_UID;
  const showOnGlobalLeaderboard = body.showOnGlobalLeaderboard !== undefined
    ? Boolean(body.showOnGlobalLeaderboard)
    : (cur.showOnGlobalLeaderboard !== false);
  const resolvedNames = normalizeSplitNameFields(body, cur, "Player");
  const division = body.division !== undefined
    ? normalizeDivision(body.division)
    : body.gender !== undefined
      ? normalizeDivision(body.gender)
      : normalizeDivision(cur.division || "");
  const ageGroup = body.ageGroup !== undefined
    ? normalizeAgeGroup(body.ageGroup)
    : normalizeAgeGroup(cur.ageGroup || "");
  const next = {
    name: resolvedNames.name || cur.name || "Player",
    firstName: resolvedNames.firstName,
    lastName: resolvedNames.lastName,
    capNum: body.capNum !== undefined ? String(body.capNum).trim() || cur.capNum : cur.capNum,
    cap: body.capNum !== undefined ? String(body.capNum).trim() || cur.capNum : cur.capNum,
    position: body.position !== undefined ? String(body.position).trim() || cur.position : cur.position,
    handedness: body.handedness === "left" || body.handedness === "right" ? body.handedness : cur.handedness,
    avatarUrl: body.avatarUrl !== undefined ? String(body.avatarUrl).trim() : cur.avatarUrl,
    division,
    ageGroup,
    showOnGlobalLeaderboard,
    ...(body.activeTeamId ? { activeTeamId: String(body.activeTeamId).trim() } : {})
  };
  const upsertRes = await upsertUserInFirestore(uid, next, fbCfg, "", {
    mergeFields: [
      "name",
      "firstName",
      "lastName",
      "capNum",
      "cap",
      "position",
      "handedness",
      "avatarUrl",
      "division",
      "ageGroup",
      "showOnGlobalLeaderboard",
      ...(next.activeTeamId ? ["activeTeamId"] : [])
    ]
  });
  if (!upsertRes?.synced && kv?.kvPut) {
    await kv.kvPut(env, `user:${uid}`, { ...cur, ...next, uid });
  }
  invalidateCache(`user:${uid}`);
  invalidateCache("users:");
  invalidateCache("betaTeam:");

  // Sync summary fields onto any team roster entry linked to this uid or previous name
  const teams = await loadAllTeams(env, fbCfg, kv, seedTeams);
  const prevNames = new Set(
    [cur.name, composeFullName(cur.firstName, cur.lastName)]
      .map((v) => collapseSpaces(v).toLowerCase())
      .filter(Boolean)
  );
  const nextNames = new Set(
    [next.name, composeFullName(next.firstName, next.lastName)]
      .map((v) => collapseSpaces(v).toLowerCase())
      .filter(Boolean)
  );
  let anyTeamChanged = false;
  let allTeamsSynced = true;
  for (const team of teams) {
    let changed = false;
    const match = (team.players || []).find((pl) => {
      if (!pl) return false;
      if ((pl.uid && pl.uid === uid) || pl.id === cur.id) return true;
      const plNames = [pl.name, composeFullName(pl.firstName, pl.lastName)]
        .map((v) => collapseSpaces(v).toLowerCase())
        .filter(Boolean);
      return plNames.some((n) => prevNames.has(n) || nextNames.has(n));
    });
    if (match) {
      match.name = next.name;
      match.firstName = next.firstName;
      match.lastName = next.lastName;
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
      const teamRes = await saveTeamToFirestore(team, fbCfg);
      if (!teamRes?.synced) allTeamsSynced = false;
    }
  }
  if (anyTeamChanged) {
    if (!allTeamsSynced && kv?.kvPut) {
      await kv.kvPut(env, "teams", teams);
    }
    invalidateCache("teams:all");
  }
  const updatedProfile = { ...cur, ...next };
  await syncUserToGlobalLeaderboard(env, fbCfg, kv, updatedProfile, teams);
  return updatedProfile;
}

export async function recordUserAttempt(env, fbCfg, kv, actor, body = {}, seedTeams, seedProfile) {
  const uid = actor?.uid || DEFAULT_ADMIN_UID;
  const now = Date.now();
  const normalizedCategory = normalizeCategory(body.category, body.side);
  const difficulty = String(body.difficulty || "").trim().toLowerCase();
  const rawGameMode = String(body.gameMode || body.mode || "").trim().toLowerCase();
  const gameMode = normalizeGameMode(rawGameMode);
  const countdownMode = Boolean(body.countdownMode);
  const isMultiStep = Boolean(
    body.multiStep ||
    body.isMultiStep ||
    (Array.isArray(body.steps) && body.steps.length > 1) ||
    Number(body.stepCount) > 1
  );
  const rawRt = body.reactionMs !== undefined && body.reactionMs !== null ? body.reactionMs : body.elapsedMs;
  const parsedRt = Number(rawRt);
  const reactionMs = Number.isFinite(parsedRt) && parsedRt > 0 ? Math.max(100, Math.round(parsedRt)) : 1800;

  const attempt = {
    id: `att-${now}-${Math.random().toString(36).slice(2, 6)}`,
    drillId: String(body.drillId || body.clipId || ""),
    category: normalizedCategory,
    ...(difficulty ? { difficulty } : {}),
    gameMode,
    ...(body.countdownMode !== undefined ? { countdownMode } : {}),
    correct: Boolean(body.correct),
    reactionMs,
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

  const categoryStats = normalizeCategoryStats(cur.categoryStats);
  categoryStats.all = applyAttemptToCategoryStat(categoryStats.all, attempt.correct, attempt.reactionMs);
  if (normalizedCategory !== "all" && categoryStats[normalizedCategory]) {
    categoryStats[normalizedCategory] = applyAttemptToCategoryStat(
      categoryStats[normalizedCategory],
      attempt.correct,
      attempt.reactionMs
    );
  }

  const gameModeStats = normalizeGameModeStats(cur.gameModeStats ?? cur.personalRecords?.gameModeStats);
  gameModeStats[gameMode] = applyAttemptToGameModeStat(gameModeStats[gameMode], attempt.correct, attempt.reactionMs);

  const prevFastest = cur.fastestReadMs != null && Number.isFinite(Number(cur.fastestReadMs)) && Number(cur.fastestReadMs) > 0
    ? Number(cur.fastestReadMs)
    : null;
  const fastestReadMs = attempt.correct
    ? (prevFastest != null ? Math.min(prevFastest, attempt.reactionMs) : attempt.reactionMs)
    : prevFastest;

  const olympicClears = Number(cur.olympicClears || 0) + (attempt.correct && difficulty === "olympic" ? 1 : 0);
  const isPlaymakerAttempt = gameMode === "sequence" || rawGameMode === "playmaker" || isMultiStep;
  const playmakerClears = Number(cur.playmakerClears || 0) + (attempt.correct && isPlaymakerAttempt ? 1 : 0);
  const blitzClears = Number(cur.blitzClears ?? cur.personalRecords?.blitzClears ?? 0) + (attempt.correct && countdownMode ? 1 : 0);

  const personalRecords = normalizePersonalRecords({
    fastestReadMs,
    bestStreak,
    olympicClears,
    playmakerClears,
    blitzClears,
    categoryStats,
    gameModeStats
  });

  const { achievements, newlyUnlockedAchievements } = evaluateAchievements(
    {
      correctCount: correctAttempts,
      totalCorrect: correctAttempts,
      bestStreak,
      fastestReadMs,
      olympicClears,
      playmakerClears,
      blitzClears,
      categoryStats,
      gameModeStats
    },
    cur.achievements
  );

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
    totalReactionMs,
    fastestReadMs,
    olympicClears,
    playmakerClears,
    blitzClears,
    categoryStats,
    gameModeStats,
    personalRecords,
    achievements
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
          "totalReactionMs",
          "fastestReadMs",
          "olympicClears",
          "playmakerClears",
          "blitzClears",
          "categoryStats",
          "gameModeStats",
          "personalRecords",
          "achievements"
        ]
      }
    )
  ]);
  if (!upsertRes?.synced && kv?.kvPut) {
    await kv.kvPut(env, `user:${uid}`, { ...cur, ...userUpdates, uid, updatedAt: now });
  }
  invalidateCache(`user:${uid}`);
  invalidateCache("users:");
  invalidateCache("betaTeam:");

  // Sync aggregate stats onto the user's team roster card if linked
  let teams = [];
  if (cur.activeTeamId || cur.teamIds.length) {
    teams = await loadAllTeams(env, fbCfg, kv, seedTeams);
    let anyTeamStatsChanged = false;
    let allTeamStatsSynced = true;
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
        const teamRes = await saveTeamToFirestore(team, fbCfg);
        if (!teamRes?.synced) allTeamStatsSynced = false;
        anyTeamStatsChanged = true;
      }
    }
    if (anyTeamStatsChanged) {
      if (!allTeamStatsSynced && kv?.kvPut) {
        await kv.kvPut(env, "teams", teams);
      }
      invalidateCache("teams:all");
    }
  }

  const updatedProfile = {
    ...cur,
    ...userUpdates,
    ...levelInfo
  };
  await syncUserToGlobalLeaderboard(env, fbCfg, kv, updatedProfile, teams);

  return {
    ok: true,
    attempt,
    newlyUnlockedAchievements,
    achievements,
    fastestReadMs,
    blitzClears,
    gameModeStats,
    personalRecords,
    categoryStats,
    stats: {
      xp: nextXp,
      streak: nextStreak,
      bestStreak,
      ...levelInfo,
      iqRating,
      accuracy,
      avgRtMs,
      totalAttempts,
      completedDrills,
      fastestReadMs,
      olympicClears,
      playmakerClears,
      blitzClears,
      achievements,
      newlyUnlockedAchievements,
      personalRecords,
      categoryStats,
      gameModeStats
    }
  };
}

export async function resetUserProgress(env, fbCfg, kv, actor, seedTeams = () => [], seedProfile = () => ({})) {
  const uid = actor?.uid || DEFAULT_ADMIN_UID;
  const cur = await loadUserProfile(env, fbCfg, kv, actor, seedProfile);
  await clearUserAttemptsInFirestore(uid, fbCfg);
  const emptyStats = createEmptyCategoryStats();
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
    totalReactionMs: 0,
    fastestReadMs: null,
    olympicClears: 0,
    playmakerClears: 0,
    blitzClears: 0,
    categoryStats: emptyStats,
    gameModeStats: {},
    personalRecords: {
      fastestReadMs: null,
      bestStreak: 0,
      olympicClears: 0,
      playmakerClears: 0,
      blitzClears: 0,
      categoryStats: emptyStats,
      gameModeStats: {}
    },
    achievements: []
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
        "totalReactionMs",
        "fastestReadMs",
        "olympicClears",
        "playmakerClears",
        "blitzClears",
        "categoryStats",
        "gameModeStats",
        "personalRecords",
        "achievements"
      ]
    }
  );
  if (!upsertRes?.synced && kv?.kvPut) {
    const existing = await kv.kvGetOptional?.(env, `user:${uid}`);
    await kv.kvPut(env, `user:${uid}`, { ...(existing || {}), uid, ...resetFields, updatedAt: Date.now() });
  }
  invalidateCache(`user:${uid}`);
  invalidateCache("users:");
  invalidateCache("betaTeam:");
  await syncUserToGlobalLeaderboard(env, fbCfg, kv, { ...cur, ...resetFields }, [], { remove: true });
  return { ok: true };
}

function projectEntryForCategory(entry, category) {
  const cat = normalizeCategory(category);
  const base = sanitizeLeaderboardEntry(entry, { isCurrentUser: Boolean(entry?.isCurrentUser) });
  const hasCat = Boolean(base.categoryStats && base.categoryStats[cat]);
  if (hasCat && (cat === "all" || base.categoryStats[cat].totalAttempts > 0 || entry?.categoryStats?.[cat])) {
    const st = base.categoryStats[cat];
    return {
      ...base,
      correctCount: st.correctCount,
      totalAttempts: st.totalAttempts,
      accuracyPct: st.accuracyPct,
      avgReactionMs: st.avgReactionMs,
      fastestMs: st.fastestMs
    };
  }
  if (cat === "all") {
    return base;
  }
  // Pre-category / seed fallback for specific sub-categories: zeroed rather than synthetic offsets
  return {
    ...base,
    correctCount: 0,
    totalAttempts: 0,
    accuracyPct: 0,
    avgReactionMs: 0,
    fastestMs: null
  };
}

function sortLeaderboardEntries(entries = []) {
  const byCorrect = [...entries].sort((a, b) =>
    (b.correctCount - a.correctCount) ||
    (b.accuracyPct - a.accuracyPct) ||
    ((a.avgReactionMs > 0 ? a.avgReactionMs : 999999) - (b.avgReactionMs > 0 ? b.avgReactionMs : 999999)) ||
    (b.xp - a.xp)
  );
  const bySpeed = [...entries]
    .filter((e) => e.avgReactionMs > 0)
    .sort((a, b) =>
      (a.avgReactionMs - b.avgReactionMs) ||
      ((a.fastestMs ?? 999999) - (b.fastestMs ?? 999999)) ||
      (b.correctCount - a.correctCount)
    );
  const byXp = [...entries].sort((a, b) =>
    (b.xp - a.xp) ||
    (b.correctCount - a.correctCount) ||
    (b.iqRating - a.iqRating)
  );
  return { byCorrect, bySpeed, byXp };
}

function computePercentile(rank, total) {
  if (rank == null || !total || total <= 0) return null;
  return Math.max(1, Math.round((rank / total) * 100));
}

export async function getLeaderboardData(env, fbCfg, kv, actor, opts = {}, seedTeams = () => [], seedProfile = () => ({})) {
  const category = normalizeCategory(opts.category || "all");
  const scope = String(opts.scope || "team").trim().toLowerCase() === "global" ? "global" : "team";

  const curUser = await loadUserProfile(env, fbCfg, kv, actor, seedProfile);
  const allTeams = await loadAllTeams(env, fbCfg, kv, seedTeams);
  const teamName = resolveUserTeamName(curUser, allTeams);
  const myOpaqueId = getOpaqueLeaderboardId(curUser.uid || actor?.uid || DEFAULT_ADMIN_UID);
  const myEntry = projectEntryForCategory(
    buildCompactLeaderboardEntry(curUser, teamName, { isCurrentUser: true, privacySafe: scope === "global" }),
    category
  );
  const optedOut = curUser.showOnGlobalLeaderboard === false;

  const globalDoc = await loadGlobalLeaderboardDoc(env, fbCfg, kv);
  let rawEntries = [];
  let updatedAt = Number(globalDoc?.updatedAt || 0);

  if (scope === "global") {
    const publicGlobal = (globalDoc?.entries || [])
      .map((e) => sanitizeLeaderboardEntry(e))
      .filter((e) => e.id && !(optedOut && e.id === myOpaqueId));

    const hasMe = publicGlobal.some((e) => e.id === myOpaqueId);
    if (!optedOut) {
      if (hasMe) {
        rawEntries = publicGlobal.map((e) => (e.id === myOpaqueId ? myEntry : projectEntryForCategory(e, category)));
      } else {
        rawEntries = [...publicGlobal.map((e) => projectEntryForCategory(e, category)), myEntry];
      }
    } else {
      rawEntries = publicGlobal.map((e) => projectEntryForCategory(e, category));
    }
  } else {
    const accessibleTeams = actor?.isAdmin
      ? allTeams
      : allTeams.filter((t) => isActorTeamMember(t, actor));
    const globalById = new Map((globalDoc?.entries || []).map((e) => [e.id, e]));
    const seenIds = new Set();
    const seenNames = new Set();
    let includedMe = false;

    for (const team of accessibleTeams) {
      for (const pl of (team.players || [])) {
        const plFullName = composeFullName(pl.firstName, pl.lastName, pl.name);
        const curFullName = composeFullName(curUser.firstName, curUser.lastName, curUser.name);
        const matchesMe = (pl.uid && pl.uid === curUser.uid) ||
          pl.id === curUser.id ||
          (curFullName && plFullName && plFullName.toLowerCase() === curFullName.toLowerCase());
        if (matchesMe) {
          if (!includedMe) {
            rawEntries.push(myEntry);
            seenIds.add(myOpaqueId);
            seenNames.add(String(curFullName || "").toLowerCase());
            includedMe = true;
          }
          continue;
        }
        const nameKey = String(plFullName || "").toLowerCase();
        if (nameKey && seenNames.has(nameKey)) continue;
        if (nameKey) seenNames.add(nameKey);

        const plOpaqueId = pl.uid ? getOpaqueLeaderboardId(pl.uid) : null;
        const globalMatch = plOpaqueId ? globalById.get(plOpaqueId) : null;
        if (globalMatch) {
          const merged = sanitizeLeaderboardEntry({
            ...globalMatch,
            name: plFullName || globalMatch.name,
            team: team.name || globalMatch.team
          });
          if (!seenIds.has(merged.id)) {
            seenIds.add(merged.id);
            rawEntries.push(projectEntryForCategory(merged, category));
          }
          continue;
        }

        const total = Math.max(0, Number(pl.totalAttempts || 0));
        const acc = Math.max(0, Math.min(100, Number(pl.accuracy || 0)));
        const correct = Math.round((total * acc) / 100);
        const avgRt = total > 0 ? Math.max(0, Number(pl.avgRtMs || 0)) : 0;
        const estXp = Number.isFinite(Number(pl.xp)) ? Number(pl.xp) : total * 40;
        const entry = sanitizeLeaderboardEntry({
          id: pl.id || `pl-${nameKey}`,
          name: plFullName || "Teammate",
          capNumber: pl.capNum || pl.cap || "—",
          position: pl.position || "Driver",
          team: team.name || "Squad",
          correctCount: correct,
          totalAttempts: total,
          accuracyPct: total > 0 ? Math.round((correct / total) * 100) : 0,
          avgReactionMs: avgRt,
          fastestMs: pl.fastestMs ?? null,
          xp: estXp,
          streak: Number(pl.streak || 0),
          bestStreak: Number(pl.bestStreak || 0),
          iqRating: Number(pl.iqRating || 1250),
          rankTitle: computeLevelProgress(estXp).rankTitle,
          badges: Array.isArray(pl.badges) ? pl.badges : [],
          categoryStats: pl.categoryStats
        });
        rawEntries.push(projectEntryForCategory(entry, category));
      }
    }

    if (!includedMe) {
      rawEntries.push(myEntry);
    }
    if (!updatedAt) updatedAt = Date.now();
  }

  const { byCorrect, bySpeed, byXp } = sortLeaderboardEntries(rawEntries);
  const rankPool = (scope === "global" && optedOut)
    ? [...rawEntries, myEntry]
    : rawEntries;
  const rankSorts = (scope === "global" && optedOut)
    ? sortLeaderboardEntries(rankPool)
    : { byCorrect, bySpeed, byXp };

  const totalForRank = rankPool.length;
  const correctIdx = rankSorts.byCorrect.findIndex((e) => e.id === myOpaqueId);
  const speedIdx = rankSorts.bySpeed.findIndex((e) => e.id === myOpaqueId);
  const xpIdx = rankSorts.byXp.findIndex((e) => e.id === myOpaqueId);

  const rankCorrect = correctIdx >= 0 ? correctIdx + 1 : totalForRank;
  const rankSpeed = speedIdx >= 0 ? speedIdx + 1 : null;
  const rankXp = xpIdx >= 0 ? xpIdx + 1 : totalForRank;

  return {
    scope,
    category,
    totalParticipants: rawEntries.length,
    byCorrect,
    bySpeed,
    byXp,
    myRank: {
      byCorrect: rankCorrect,
      bySpeed: rankSpeed,
      byXp: rankXp,
      percentileCorrect: computePercentile(rankCorrect, totalForRank),
      percentileSpeed: computePercentile(rankSpeed, rankSorts.bySpeed.length),
      percentileXp: computePercentile(rankXp, totalForRank)
    },
    myEntry,
    optedOut,
    updatedAt
  };
}

// =====================================================================
// Per-Video Timeline & AI Trace (Per-Video KV Cache + Firestore)
// =====================================================================

const FILM_ISOLATE_TTL_MS = 120_000;

export async function loadTimelineByVideo(env, fbCfg, kv, videoId) {
  const cleanId = String(videoId || "").trim();
  if (!cleanId) return null;
  return getCached(`film:timeline:${cleanId}`, FILM_ISOLATE_TTL_MS, async () => {
    if (isFirestoreLive(fbCfg)) {
      const fsHit = await fetchTacticalTimelineFromFirestore(cleanId, "", fbCfg);
      if (fsHit.found && fsHit.timeline) {
        return fsHit.timeline;
      }
      // One-time fallback from legacy KV to Firestore without writing back to KV
      const perVideo = await kv.kvGetOptional(env, `timeline:${cleanId}`);
      if (perVideo && Array.isArray(perVideo.keyframes) && perVideo.keyframes.length > 0) {
        await saveTacticalTimelineToFirestore({ ...perVideo, videoId: cleanId }, "", fbCfg).catch(
          () => null
        );
        return { ...perVideo, videoId: cleanId };
      }
      const legacyAll = await kv.kvGetOptional(env, "tacticalTimelines");
      if (legacyAll?.[cleanId]) {
        const migrated = { ...legacyAll[cleanId], videoId: cleanId };
        await saveTacticalTimelineToFirestore(migrated, "", fbCfg).catch(() => null);
        return migrated;
      }
      return null;
    }

    const perVideo = await kv.kvGetOptional(env, `timeline:${cleanId}`);
    if (perVideo && Array.isArray(perVideo.keyframes) && perVideo.keyframes.length > 0) {
      return perVideo;
    }
    const legacyAll = await kv.kvGetOptional(env, "tacticalTimelines");
    if (legacyAll?.[cleanId]) {
      return legacyAll[cleanId];
    }
    return perVideo || null;
  });
}

export async function saveTimelineByVideo(env, fbCfg, kv, timeline) {
  const vid = String(timeline?.videoId || "").trim();
  if (!vid) return;
  const entry = { ...timeline, videoId: vid };
  invalidateCache("film:timelines");
  invalidateCache(`film:timeline:${vid}`);
  if (isFirestoreLive(fbCfg)) {
    await saveTacticalTimelineToFirestore(entry, "", fbCfg);
    return;
  }
  await kv.kvPut(env, `timeline:${vid}`, entry);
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
  return getCached(`film:trace:${cleanId}`, FILM_ISOLATE_TTL_MS, async () => {
    if (isFirestoreLive(fbCfg)) {
      const fsEntry = await fetchFilmTraceFromFirestore(cleanId, "", fbCfg);
      if (fsEntry && typeof fsEntry === "object") {
        return fsEntry;
      }
      // One-time fallback from legacy KV to Firestore without writing back to KV
      const perVideo = await kv.kvGetOptional(env, `filmTrace:${cleanId}`);
      if (perVideo && typeof perVideo === "object") {
        const entry = { ...perVideo, videoId: cleanId };
        await saveFilmTraceToFirestore(entry, "", fbCfg).catch(() => null);
        return entry;
      }
      const legacyStore = await kv.kvGetOptional(env, "filmTraceStore");
      if (legacyStore?.[cleanId] && typeof legacyStore[cleanId] === "object") {
        const entry = { ...legacyStore[cleanId], videoId: cleanId };
        await saveFilmTraceToFirestore(entry, "", fbCfg).catch(() => null);
        return entry;
      }
      return null;
    }

    const perVideo = await kv.kvGetOptional(env, `filmTrace:${cleanId}`);
    if (perVideo && typeof perVideo === "object") {
      return perVideo;
    }
    const legacyStore = await kv.kvGetOptional(env, "filmTraceStore");
    if (legacyStore?.[cleanId]) {
      return legacyStore[cleanId];
    }
    return null;
  });
}

export async function saveTraceByVideo(env, fbCfg, kv, entry) {
  const cleanId = String(entry?.videoId || "").trim();
  if (!cleanId) return;
  const record = { ...entry, videoId: cleanId };
  invalidateCache(`film:trace:${cleanId}`);
  if (isFirestoreLive(fbCfg)) {
    await saveFilmTraceToFirestore(record, "", fbCfg);
    return;
  }
  await kv.kvPut(env, `filmTrace:${cleanId}`, record);
}

export function buildActorTraceResponse(entry, actor, videoId) {
  if (!entry) {
    return getFilmTraceEntry({}, videoId);
  }
  return filterFilmTraceForActor(entry, actor);
}

// =====================================================================
// Team-Scoped Playbook Hub & Named Multi-Team Playbook Collections
// =====================================================================

function dedupeTrimmedIds(list) {
  if (!Array.isArray(list)) return [];
  const seen = new Set();
  const out = [];
  for (const item of list) {
    const clean = String(item || "").trim();
    if (!clean || seen.has(clean)) continue;
    seen.add(clean);
    out.push(clean);
  }
  return out;
}

export function sanitizePlayFilmLink(raw) {
  if (!raw || typeof raw !== "object") return undefined;
  const videoId = String(raw.videoId || "").trim();
  const youtubeUrl = String(raw.youtubeUrl || "").trim();
  const title = String(raw.title || (videoId || youtubeUrl ? "Game Film Clip" : "")).trim();
  const timestampSec = Math.max(0, Number(raw.timestampSec) || 0);
  if (!videoId && !youtubeUrl && !title) return undefined;
  return {
    videoId,
    youtubeUrl,
    title: title || "Game Film Clip",
    timestampSec
  };
}

export function sanitizePlaybookCollection(raw = {}, actor = null, userProf = null) {
  const now = Date.now();
  const rawId = String(raw?.id || "").trim();
  const id = rawId || `pbc-${now}-${Math.random().toString(36).slice(2, 6)}`;
  const name = String(raw?.name || "").trim().slice(0, 64);
  const ageGroup = String(raw?.ageGroup || "").trim().slice(0, 24);
  const division = normalizeDivision(raw?.division || "");
  const rawPps = Number(raw?.playersPerSide);
  const playersPerSide = rawPps === 5 || rawPps === 6 || rawPps === 7 ? rawPps : undefined;
  const description = String(raw?.description || "").trim().slice(0, 240);
  const color = String(raw?.color || "").trim().slice(0, 32) || "#0284c7";
  const coachUid = String(raw?.coachUid || actor?.uid || DEFAULT_ADMIN_UID).trim();
  const coachName = String(raw?.coachName || userProf?.name || actor?.email || "Coach").trim().slice(0, 64);
  const assignedTeamIds = dedupeTrimmedIds(raw?.assignedTeamIds);
  const playIds = dedupeTrimmedIds(raw?.playIds);
  const allowedPlayerUids = dedupeTrimmedIds(raw?.allowedPlayerUids);
  const revokedPlayerUids = dedupeTrimmedIds(raw?.revokedPlayerUids);
  const createdAt = Number(raw?.createdAt) || now;
  return {
    id,
    name,
    ageGroup,
    ...(division ? { division } : {}),
    ...(playersPerSide !== undefined ? { playersPerSide } : {}),
    description,
    color,
    coachUid,
    coachName,
    assignedTeamIds,
    playIds,
    ...(allowedPlayerUids.length ? { allowedPlayerUids } : {}),
    ...(revokedPlayerUids.length ? { revokedPlayerUids } : {}),
    createdAt,
    updatedAt: now
  };
}

export async function loadPlaybookCollections(env, fbCfg, kv) {
  const [fsRows, kvRows] = await Promise.all([
    listPlaybookCollectionsFromFirestore(fbCfg),
    kv.kvGet(env, "playbookCollections", () => [])
  ]);
  const source = Array.isArray(fsRows) && fsRows.length > 0
    ? fsRows
    : (Array.isArray(kvRows) ? kvRows : []);
  return source
    .filter((c) => c && c.id)
    .sort((a, b) => Number(b.updatedAt || b.createdAt || 0) - Number(a.updatedAt || a.createdAt || 0));
}

export async function savePlaybookCollection(env, fbCfg, kv, collection) {
  if (!collection?.id) return null;
  const current = await kv.kvGet(env, "playbookCollections", () => []);
  const list = Array.isArray(current) ? [...current] : [];
  const idx = list.findIndex((c) => c && c.id === collection.id);
  if (idx >= 0) list[idx] = collection;
  else list.unshift(collection);
  await Promise.all([
    kv.kvPut(env, "playbookCollections", list),
    savePlaybookCollectionToFirestore(collection, fbCfg)
  ]);
  invalidateCache("playbook:");
  return collection;
}

export async function deletePlaybookCollection(env, fbCfg, kv, id) {
  const cleanId = String(id || "").trim();
  if (!cleanId) return { deleted: false };
  const current = await kv.kvGet(env, "playbookCollections", () => []);
  const nextList = (Array.isArray(current) ? current : []).filter((c) => c && c.id !== cleanId);
  await Promise.all([
    kv.kvPut(env, "playbookCollections", nextList),
    deletePlaybookCollectionFromFirestore(cleanId, fbCfg)
  ]);
  invalidateCache("playbook:");
  return { deleted: true, id: cleanId };
}

export async function savePlaybookPlay(env, fbCfg, kv, play) {
  if (!play?.id) return null;
  const current = await kv.kvGet(env, "playbookCustomPlays", () => []);
  const list = Array.isArray(current) ? [...current] : [];
  const idx = list.findIndex((p) => p && p.id === play.id);
  if (idx >= 0) list[idx] = play;
  else list.unshift(play);
  await Promise.all([
    kv.kvPut(env, "playbookCustomPlays", list),
    savePlaybookPlayToFirestore(play, fbCfg)
  ]);
  invalidateCache("playbook:");
  return play;
}

export async function deletePlaybookPlay(env, fbCfg, kv, id) {
  const cleanId = String(id || "").trim();
  if (!cleanId) return { deleted: false };
  const [currentPlays, currentCollections] = await Promise.all([
    kv.kvGet(env, "playbookCustomPlays", () => []),
    loadPlaybookCollections(env, fbCfg, kv)
  ]);
  const nextPlays = (Array.isArray(currentPlays) ? currentPlays : []).filter((p) => p && p.id !== cleanId);
  const touchedCols = (Array.isArray(currentCollections) ? currentCollections : []).filter(
    (c) => c && Array.isArray(c.playIds) && c.playIds.includes(cleanId)
  );
  await Promise.all([
    kv.kvPut(env, "playbookCustomPlays", nextPlays),
    deletePlaybookPlayFromFirestore(cleanId, fbCfg),
    ...touchedCols.map((c) =>
      savePlaybookCollection(env, fbCfg, kv, {
        ...c,
        playIds: c.playIds.filter((pid) => pid !== cleanId),
        updatedAt: Date.now()
      })
    )
  ]);
  invalidateCache("playbook:");
  return { deleted: true, id: cleanId };
}

export function isUidAllowedByAcl(resource, uid) {
  if (!resource || !uid) return true;
  const revoked = Array.isArray(resource.revokedPlayerUids) ? resource.revokedPlayerUids : [];
  if (revoked.includes(uid)) return false;
  const allowed = Array.isArray(resource.allowedPlayerUids) ? resource.allowedPlayerUids : [];
  if (allowed.length > 0 && !allowed.includes(uid)) return false;
  return true;
}

export async function loadPlaybookForActor(env, fbCfg, kv, actor, explicitTeamId, seedTeams, seedProfile) {
  const userDoc = await loadUserProfile(env, fbCfg, kv, actor, seedProfile);
  const teams = await loadAccessibleTeams(env, fbCfg, kv, actor, seedTeams);
  const targetTeamId = pickTargetTeamId(teams, userDoc, explicitTeamId);
  const uid = actor?.uid || DEFAULT_ADMIN_UID;
  return getCached(`playbook:${targetTeamId}:${uid}`, 60_000, async () => {
    const [fsPlays, kvPlays, allCollections, fsOverrides, fsStrategies, fsGamePlans, fsGlossary, fsStudyLogs, playNotes] = await Promise.all([
      listPlaybookPlaysFromFirestore(fbCfg),
      kv.kvGet(env, "playbookCustomPlays", () => []),
      loadPlaybookCollections(env, fbCfg, kv),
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
    const kvStdOverrides = new Map((kvPlays || []).filter((x) => x && !x.isCoachCustom && x.isStandard !== false).map((x) => [x.id, x]));

    const noteMap = new Map();
    for (const n of playNotes) {
      const pid = n.playId || n._docId;
      if (pid && n.playerNotes !== undefined) noteMap.set(pid, n.playerNotes);
    }

    const accessibleTeamIds = new Set(teams.map((t) => t.id));
    const coachedTeamIds = new Set(
      teams.filter((t) => isActorTeamCoach(t, actor)).map((t) => t.id)
    );
    const isCoachForTargetTeam = Boolean(targetTeamId && coachedTeamIds.has(targetTeamId));
    const cleanExplicit = String(explicitTeamId || "").trim();
    const strictTeamScope = Boolean(cleanExplicit && cleanExplicit !== "all" && targetTeamId);

    const visibleCollections = (Array.isArray(allCollections) ? allCollections : []).filter((c) => {
      if (!c || !c.id) return false;
      const colTeams = Array.isArray(c.assignedTeamIds) ? c.assignedTeamIds : [];
      if (strictTeamScope) {
        if (!colTeams.includes(targetTeamId)) return false;
        if (actor?.isAdmin || c.coachUid === uid || coachedTeamIds.has(targetTeamId)) return true;
        return isUidAllowedByAcl(c, uid);
      }
      if (actor?.isAdmin) return true;
      if (c.coachUid === uid) return true;
      if (colTeams.some((tid) => coachedTeamIds.has(tid))) return true;
      if (!colTeams.some((tid) => accessibleTeamIds.has(tid))) return false;
      return isUidAllowedByAcl(c, uid);
    });
    const sharedPlayIdsFromCollections = new Set(
      visibleCollections.flatMap((c) => (Array.isArray(c.playIds) ? c.playIds : []))
    );

    const customSource = Array.isArray(fsPlays) && fsPlays.length
      ? fsPlays
      : (kvPlays || []).filter((x) => x && (x.isCoachCustom || x.isStandard === false));

    const visibleCustomPlays = customSource
      .filter((p) => {
        if (!p || p.isStandard) return false;
        const vis = p.visibility || "team";
        if (vis === "system") return true;
        const isOwner = p.coachUid === uid || p.ownerUid === uid;
        if (vis === "private") return Boolean(actor?.isAdmin || isOwner);
        const playTeams = Array.from(
          new Set([p.teamId, ...(Array.isArray(p.assignedTeamIds) ? p.assignedTeamIds : [])].filter(Boolean))
        );
        if (strictTeamScope) {
          const inTargetTeam = playTeams.includes(targetTeamId) || sharedPlayIdsFromCollections.has(p.id);
          if (!inTargetTeam) return false;
          if (actor?.isAdmin || isOwner || isCoachForTargetTeam) return true;
          if (!isUidAllowedByAcl(p, uid)) return false;
          const ov = overrideMap.get(p.id);
          if (ov && (ov.hiddenFromTeam || !isUidAllowedByAcl(ov, uid))) return false;
          return true;
        }
        if (actor?.isAdmin) return true;
        if (isOwner) return true;
        if (playTeams.some((tid) => coachedTeamIds.has(tid))) return true;
        const teamAccessOk =
          (p.teamId && accessibleTeamIds.has(p.teamId)) ||
          (Array.isArray(p.assignedTeamIds) && p.assignedTeamIds.some((tid) => accessibleTeamIds.has(tid)));
        const colAccessOk = sharedPlayIdsFromCollections.has(p.id);
        if (!teamAccessOk && !colAccessOk) return false;
        if (!isUidAllowedByAcl(p, uid)) return false;
        const ov = overrideMap.get(p.id);
        if (ov && !isCoachForTargetTeam) {
          if (ov.hiddenFromTeam) return false;
          if (!isUidAllowedByAcl(ov, uid)) return false;
        }
        return true;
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
        ...(ov
          ? {
              ...(ov.teamCallName ? { teamCallName: ov.teamCallName } : {}),
              ...(ov.filmLink ? { filmLink: ov.filmLink } : {}),
              ...(ov.hiddenFromTeam !== undefined ? { hiddenFromTeam: Boolean(ov.hiddenFromTeam) } : {}),
              ...(Array.isArray(ov.revokedPlayerUids) ? { revokedPlayerUids: ov.revokedPlayerUids } : {}),
              ...(Array.isArray(ov.allowedPlayerUids) ? { allowedPlayerUids: ov.allowedPlayerUids } : {})
            }
          : {}),
        ...(note !== undefined ? { playerNotes: note } : {}),
        isStandard: true
      };
    }).filter((sp) => {
      if (actor?.isAdmin || isCoachForTargetTeam) return true;
      if (sp.hiddenFromTeam) return false;
      return isUidAllowedByAcl(sp, uid);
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
      collections: visibleCollections,
      glossary: fsGlossary.length > 0 ? fsGlossary : kvGlossary,
      gamePlans: fsGamePlans.length > 0 ? fsGamePlans : kvGamePlans,
      strategies: fsStrategies.length > 0 ? fsStrategies : kvStrategies,
      studyLog
    };
  });
}

// =====================================================================
// Cloud-Saved Coach Voice Notes (Firestore + KV Mirror)
// =====================================================================

export function sanitizeVoiceTargetId(rawId = "") {
  return (
    String(rawId || "")
      .trim()
      .replace(/\.\./g, "_")
      .replace(/[^a-zA-Z0-9._-]/g, "_")
      .slice(0, 100) || "target"
  );
}

export function voiceNoteDocId(targetType, targetId) {
  return `${String(targetType || "").trim()}_${sanitizeVoiceTargetId(targetId)}`;
}

export function voiceNoteTargetKvKey(targetType, targetId) {
  return `voice-note:${String(targetType || "").trim()}:${String(targetId || "").trim()}`;
}

export function voiceNoteIdKvKey(id) {
  return `voice-note:id:${String(id || "").trim()}`;
}

export function voiceNoteAudioKvKey(id) {
  return `voice-note:audio:${String(id || "").trim()}`;
}

export function sanitizeVoiceNoteForApi(note, audioUrl = "") {
  if (!note || typeof note !== "object") return null;
  const targetType =
    note.targetType === "clip" ? "clip" : note.targetType === "message" ? "message" : "play";
  return {
    id: String(note.id || ""),
    targetType,
    targetId: String(note.targetId || ""),
    ...(note.videoId ? { videoId: String(note.videoId) } : {}),
    ...(note.threadId ? { threadId: String(note.threadId) } : {}),
    mimeType: String(note.mimeType || "audio/webm"),
    durationSec: Number.isFinite(Number(note.durationSec)) ? Number(note.durationSec) : 0,
    sizeBytes: Number.isFinite(Number(note.sizeBytes)) ? Number(note.sizeBytes) : 0,
    authorName: String(note.authorName || ""),
    authorUid: String(note.authorUid || ""),
    updatedAt: Number(note.updatedAt) || 0,
    audioUrl: String(audioUrl || note.audioUrl || "")
  };
}

function normalizeVoiceTargetType(raw = "") {
  return raw === "clip" ? "clip" : raw === "play" ? "play" : raw === "message" ? "message" : "";
}

export async function loadVoiceNoteByTarget(env, fbCfg, kv, targetType, targetId) {
  const cleanType = normalizeVoiceTargetType(targetType);
  const cleanId = String(targetId || "").trim();
  if (!cleanType || !cleanId) return null;

  const fsDoc = await fsGetDoc("voiceNotes", voiceNoteDocId(cleanType, cleanId), fbCfg);
  if (fsDoc) {
    if (fsDoc.deleted || !fsDoc.id) return null;
    return fsDoc;
  }

  const kvDoc = await kv.kvGetOptional(env, voiceNoteTargetKvKey(cleanType, cleanId));
  if (kvDoc && !kvDoc.deleted && kvDoc.id) {
    return kvDoc;
  }
  return null;
}

export async function loadVoiceNotesMap(env, fbCfg, kv, targetType = "", targetIds = []) {
  const out = new Map();
  const cleanType = normalizeVoiceTargetType(targetType);

  const fsRows = await getCached("voiceNotes:all", 60_000, async () => {
    const rows = await fsListDocs("voiceNotes", { pageSize: 300 }, fbCfg);
    return Array.isArray(rows) ? rows : null;
  });

  if (Array.isArray(fsRows)) {
    for (const r of fsRows) {
      if (!r || r.deleted || !r.id || !r.targetType || !r.targetId) continue;
      if (cleanType && r.targetType !== cleanType) continue;
      out.set(`${r.targetType}:${r.targetId}`, r);
    }
    return out;
  }

  if (env.APP_STORE && typeof env.APP_STORE.list === "function") {
    try {
      const prefix = cleanType ? `voice-note:${cleanType}:` : "voice-note:";
      const listed = await env.APP_STORE.list({ prefix, limit: 500 });
      const keys = (listed?.keys || [])
        .map((k) => k?.name)
        .filter((k) => k && !k.startsWith("voice-note:id:") && !k.startsWith("voice-note:audio:"));
      const docs = await Promise.all(keys.map((k) => kv.kvGetOptional(env, k)));
      for (const d of docs) {
        if (!d || d.deleted || !d.id || !d.targetType || !d.targetId) continue;
        if (cleanType && d.targetType !== cleanType) continue;
        out.set(`${d.targetType}:${d.targetId}`, d);
      }
      return out;
    } catch {
      // fall through to explicit targetIds lookup
    }
  }

  if (cleanType && Array.isArray(targetIds) && targetIds.length > 0) {
    const uniqueIds = Array.from(new Set(targetIds.map((id) => String(id || "").trim()).filter(Boolean)));
    const docs = await Promise.all(
      uniqueIds.map((id) => kv.kvGetOptional(env, voiceNoteTargetKvKey(cleanType, id)))
    );
    for (const d of docs) {
      if (!d || d.deleted || !d.id || !d.targetId) continue;
      out.set(`${cleanType}:${d.targetId}`, d);
    }
  }
  return out;
}

export async function loadVoiceNoteById(env, fbCfg, kv, noteId) {
  const cleanId = String(noteId || "").trim();
  if (!cleanId) return null;
  const kvHit = await kv.kvGetOptional(env, voiceNoteIdKvKey(cleanId));
  if (kvHit && !kvHit.deleted && kvHit.id) {
    return kvHit;
  }
  const map = await loadVoiceNotesMap(env, fbCfg, kv);
  for (const record of map.values()) {
    if (record?.id === cleanId && !record.deleted) {
      await kv.kvPut(env, voiceNoteIdKvKey(cleanId), record);
      return record;
    }
  }
  return null;
}

export async function saveVoiceNoteRecord(env, fbCfg, kv, record) {
  if (!record?.id || !record?.targetType || !record?.targetId) return;
  await Promise.all([
    fsSetDoc("voiceNotes", voiceNoteDocId(record.targetType, record.targetId), record, fbCfg),
    kv.kvPut(env, voiceNoteTargetKvKey(record.targetType, record.targetId), record),
    kv.kvPut(env, voiceNoteIdKvKey(record.id), record)
  ]);
  invalidateCache("voiceNotes:");
  if (record.targetType === "play") {
    invalidateCache("playbook:");
  }
}

export async function deleteVoiceNoteRecord(env, fbCfg, kv, record) {
  if (!record?.id || !record?.targetType || !record?.targetId) return;
  const deletes = [
    fsDeleteDoc("voiceNotes", voiceNoteDocId(record.targetType, record.targetId), fbCfg)
  ];
  if (typeof kv.kvDelete === "function") {
    deletes.push(
      kv.kvDelete(env, voiceNoteTargetKvKey(record.targetType, record.targetId)),
      kv.kvDelete(env, voiceNoteIdKvKey(record.id)),
      kv.kvDelete(env, voiceNoteAudioKvKey(record.id))
    );
  }
  await Promise.allSettled(deletes);
  invalidateCache("voiceNotes:");
  if (record.targetType === "play") {
    invalidateCache("playbook:");
  }
}

export async function attachSignedVoiceNotes(items = [], targetType, notesMap, signUrlFn) {
  if (!Array.isArray(items) || items.length === 0) return items;
  return Promise.all(
    items.map(async (item) => {
      if (!item || typeof item !== "object") return item;
      const targetId = String(item.id || "").trim();
      const record = targetId ? notesMap.get(`${targetType}:${targetId}`) : null;
      if (record) {
        const audioUrl = await signUrlFn(record.id);
        return {
          ...item,
          voiceNote: sanitizeVoiceNoteForApi(record, audioUrl)
        };
      }
      return item;
    })
  );
}

export {
  DEFAULT_ADMIN_UID,
  deleteCoachDraftFromFirestore,
  deletePlaybookCollectionFromFirestore,
  deletePlaybookPlayFromFirestore,
  deleteTeamSubdocFromFirestore,
  fsDeleteDoc,
  fsGetDoc,
  fsSetDoc,
  getAvatarFromFirestore,
  getFirebaseConfig,
  getSystemConfigFromFirestore,
  listCoachDraftsFromFirestore,
  listCustomDrillsFromFirestore,
  listPlaybookCollectionsFromFirestore,
  saveAvatarToFirestore,
  saveCoachDraftToFirestore,
  saveCustomDrillToFirestore,
  savePlaybookCollectionToFirestore,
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
  const migratedNames = normalizeSplitNameFields({}, kvProfile || {}, "Player");
  stage("users", "users", ownerUid, {
    uid: ownerUid,
    id: kvProfile?.id || "player-me",
    email: actor?.email || "app-device",
    role: "admin",
    name: migratedNames.name || "Player",
    firstName: migratedNames.firstName,
    lastName: migratedNames.lastName,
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

  // 6. Tactical Timelines, Film Catalog & AI Trace Store (prefer per-video KV keys over monolithic fallback; do not write back to KV)
  const timelineIds = new Set([
    ...Object.keys(kvTimelines || {}),
    ...Object.keys(kvFilmMeta || {})
  ]);
  for (const videoId of timelineIds) {
    if (!videoId) continue;
    const perVideo = await kv.kvGetOptional(env, `timeline:${videoId}`);
    const tl = perVideo || kvTimelines?.[videoId];
    if (!tl || !Array.isArray(tl.keyframes) || tl.keyframes.length === 0) continue;
    const entry = { ...tl, videoId };
    stage("tacticalTimelines", "tacticalTimelines", videoId, buildFirestoreTimelineFields(entry));
  }

  for (const [videoId, meta] of Object.entries(kvFilmMeta || {})) {
    if (!meta || !videoId) continue;
    stage("filmCatalog", "filmCatalog", videoId, {
      ...meta,
      videoId,
      updatedAt: Number(meta.updatedAt) || now
    });
  }

  const traceIds = new Set([
    ...Object.keys(kvTraceStore || {}),
    ...timelineIds
  ]);
  for (const videoId of traceIds) {
    if (!videoId) continue;
    const perVideo = await kv.kvGetOptional(env, `filmTrace:${videoId}`);
    const traceEntry = perVideo || kvTraceStore?.[videoId];
    if (!traceEntry || typeof traceEntry !== "object") continue;
    const entry = { ...traceEntry, videoId };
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

// =====================================================================
// In-App Notifications (`notifications/{notificationId}`)
// =====================================================================

export function resolveTeamPlayerRecipientUids(team, excludeUid = "", resource = null) {
  if (!team || typeof team !== "object") return [];
  const coaches = new Set(
    [team.coachUid, ...(Array.isArray(team.assistantCoachUids) ? team.assistantCoachUids : []), excludeUid]
      .map((u) => String(u || "").trim())
      .filter(Boolean)
  );
  const candidates = new Set();
  for (const uid of Array.isArray(team.memberUids) ? team.memberUids : []) {
    const clean = String(uid || "").trim();
    if (clean && !coaches.has(clean)) candidates.add(clean);
  }
  for (const pl of Array.isArray(team.players) ? team.players : []) {
    const clean = String(pl?.uid || "").trim();
    if (clean && !coaches.has(clean)) candidates.add(clean);
  }
  return Array.from(candidates).filter((uid) => (resource ? isUidAllowedByAcl(resource, uid) : true));
}

export function resolveTeamCoachRecipientUids(team, excludeUid = "") {
  if (!team || typeof team !== "object") return [];
  const out = new Set();
  for (const uid of [team.coachUid, ...(Array.isArray(team.assistantCoachUids) ? team.assistantCoachUids : [])]) {
    const clean = String(uid || "").trim();
    if (clean && clean !== excludeUid) out.add(clean);
  }
  return Array.from(out);
}

export async function loadUserNotifications(env, fbCfg, kv, uid) {
  const cleanUid = String(uid || "").trim();
  if (!cleanUid) return [];
  return getCached(`notifications:${cleanUid}`, 30_000, async () => {
    if (isFirestoreLive(fbCfg)) {
      const fsRows = await listUserNotificationsFromFirestore(cleanUid, fbCfg);
      return (Array.isArray(fsRows) ? fsRows : [])
        .filter((r) => r?.id && !r.deleted)
        .sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0));
    }
    const [fsRows, kvRows] = await Promise.all([
      listUserNotificationsFromFirestore(cleanUid, fbCfg),
      kv.kvGet(env, `notifications:${cleanUid}`, () => [])
    ]);
    const merged = new Map();
    for (const row of Array.isArray(kvRows) ? kvRows : []) {
      if (row?.id && !row.deleted) merged.set(row.id, row);
    }
    if (Array.isArray(fsRows)) {
      for (const row of fsRows) {
        if (row?.id && !row.deleted) merged.set(row.id, row);
      }
    }
    return Array.from(merged.values()).sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0));
  });
}

export async function emitNotificationsForUsers(env, fbCfg, kv, rawItems = []) {
  const now = Date.now();
  const byUser = new Map();
  const batchDocs = [];

  for (const raw of Array.isArray(rawItems) ? rawItems : []) {
    const recipientUid = String(raw?.recipientUid || "").trim();
    const senderUid = String(raw?.senderUid || "").trim();
    const title = String(raw?.title || "").trim().slice(0, 160);
    if (!recipientUid || !senderUid || !title || recipientUid === senderUid) continue;
    const id =
      String(raw?.id || "").trim() ||
      `ntf-${now}-${Math.random().toString(36).slice(2, 7)}`;
    const doc = {
      id,
      recipientUid,
      senderUid,
      senderName: String(raw?.senderName || "").trim().slice(0, 120),
      senderRole: raw?.senderRole === "coach" || raw?.senderRole === "admin" ? raw.senderRole : "player",
      teamId: String(raw?.teamId || "").trim() || null,
      type: String(raw?.type || "coach_message").trim(),
      title,
      body: String(raw?.body || "").trim().slice(0, 1000),
      targetKind: String(raw?.targetKind || "").trim(),
      targetId: String(raw?.targetId || "").trim(),
      secondaryId: String(raw?.secondaryId || "").trim(),
      ...(raw?.timestampSec !== undefined && Number.isFinite(Number(raw.timestampSec))
        ? { timestampSec: Math.max(0, Number(raw.timestampSec)) }
        : {}),
      read: false,
      createdAt: Number(raw?.createdAt) || now,
      updatedAt: now
    };
    batchDocs.push(doc);
    if (!byUser.has(recipientUid)) byUser.set(recipientUid, []);
    byUser.get(recipientUid).push(doc);
  }

  if (batchDocs.length === 0) return [];

  if (isFirestoreLive(fbCfg)) {
    await saveNotificationsBatchToFirestore(batchDocs, fbCfg);
    for (const recipientUid of byUser.keys()) {
      invalidateCache(`notifications:${recipientUid}`);
    }
  } else {
    await Promise.all([
      saveNotificationsBatchToFirestore(batchDocs, fbCfg),
      ...Array.from(byUser.entries()).map(async ([recipientUid, added]) => {
        const existing = await kv.kvGet(env, `notifications:${recipientUid}`, () => []);
        const combined = new Map();
        for (const item of [...added, ...(Array.isArray(existing) ? existing : [])]) {
          if (item?.id && !item.deleted) combined.set(item.id, item);
        }
        const next = Array.from(combined.values())
          .sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0))
          .slice(0, 100);
        await kv.kvPut(env, `notifications:${recipientUid}`, next);
        invalidateCache(`notifications:${recipientUid}`);
      })
    ]);
  }

  return batchDocs;
}

export async function markUserNotificationsRead(env, fbCfg, kv, uid, ids = []) {
  const cleanUid = String(uid || "").trim();
  if (!cleanUid) return [];
  const current = await loadUserNotifications(env, fbCfg, kv, cleanUid);
  const idSet = Array.isArray(ids) && ids.length > 0 ? new Set(ids.map((x) => String(x || "").trim())) : null;
  const now = Date.now();
  const changed = [];
  const next = current.map((n) => {
    if (!n || n.read) return n;
    if (idSet && !idSet.has(n.id)) return n;
    const updated = { ...n, read: true, readAt: now, updatedAt: now };
    changed.push(updated);
    return updated;
  });
  if (changed.length > 0) {
    if (isFirestoreLive(fbCfg)) {
      await saveNotificationsBatchToFirestore(changed, fbCfg);
    } else {
      await Promise.all([
        saveNotificationsBatchToFirestore(changed, fbCfg),
        kv.kvPut(env, `notifications:${cleanUid}`, next)
      ]);
    }
    invalidateCache(`notifications:${cleanUid}`);
  }
  return next;
}

export async function deleteUserNotification(env, fbCfg, kv, uid, notificationId) {
  const cleanUid = String(uid || "").trim();
  const cleanId = String(notificationId || "").trim();
  if (!cleanUid || !cleanId) return { deleted: false };
  if (isFirestoreLive(fbCfg)) {
    await deleteNotificationFromFirestore(cleanId, fbCfg);
  } else {
    const current = await loadUserNotifications(env, fbCfg, kv, cleanUid);
    const next = current.filter((n) => n && n.id !== cleanId);
    await Promise.all([
      deleteNotificationFromFirestore(cleanId, fbCfg),
      kv.kvPut(env, `notifications:${cleanUid}`, next)
    ]);
  }
  invalidateCache(`notifications:${cleanUid}`);
  return { deleted: true, id: cleanId };
}

// =====================================================================
// Coach <-> Player Messaging (`teamThreads` + `messages`)
// =====================================================================

export function sanitizeMessageAttachment(raw) {
  if (!raw || typeof raw !== "object") return undefined;
  const kind = raw.kind === "film" ? "film" : raw.kind === "play" ? "play" : "";
  const targetId = String(raw.targetId || raw.playId || raw.videoId || "").trim().slice(0, 128);
  const title = String(raw.title || "").trim().slice(0, 180);
  if (!kind || (!targetId && !title)) return undefined;
  const subtitle = String(raw.subtitle || "").trim().slice(0, 160);
  const timestampSec = Number(raw.timestampSec);
  const youtubeUrl = String(raw.youtubeUrl || "").trim().slice(0, 400);
  return {
    kind,
    targetId,
    title: title || (kind === "play" ? "Team Play" : "Game Film"),
    ...(subtitle ? { subtitle } : {}),
    ...(Number.isFinite(timestampSec) && timestampSec >= 0 ? { timestampSec: Math.round(timestampSec * 10) / 10 } : {}),
    ...(youtubeUrl ? { youtubeUrl } : {}),
    ...(kind === "film" && targetId ? { videoId: targetId } : {}),
    ...(kind === "play" && targetId ? { playId: targetId } : {})
  };
}

export async function loadAllTeamThreads(env, fbCfg, kv) {
  return getCached("teamThreads:all", 30_000, async () => {
    if (isFirestoreLive(fbCfg)) {
      const fsRows = await listTeamThreadsFromFirestore(fbCfg);
      return (Array.isArray(fsRows) ? fsRows : [])
        .filter((t) => t && t.id)
        .sort((a, b) => Number(b.lastMessageAt || b.updatedAt || b.createdAt || 0) - Number(a.lastMessageAt || a.updatedAt || a.createdAt || 0));
    }
    const [fsRows, kvRows] = await Promise.all([
      listTeamThreadsFromFirestore(fbCfg),
      kv.kvGet(env, "teamThreads", () => [])
    ]);
    const source = Array.isArray(fsRows) && fsRows.length > 0 ? fsRows : Array.isArray(kvRows) ? kvRows : [];
    return source
      .filter((t) => t && t.id)
      .sort((a, b) => Number(b.lastMessageAt || b.updatedAt || b.createdAt || 0) - Number(a.lastMessageAt || a.updatedAt || a.createdAt || 0));
  });
}

export function buildParticipantKey(uids = []) {
  return Array.from(
    new Set((Array.isArray(uids) ? uids : []).map((u) => String(u || "").trim()).filter(Boolean))
  )
    .sort()
    .join("|");
}

export function canActorAccessTeamThread(thread, actor, teams = []) {
  if (!thread || !actor) return false;
  if (actor.isAdmin) return true;
  const uid = String(actor.uid || "").trim();
  const team = (Array.isArray(teams) ? teams : []).find((t) => t && t.id === thread.teamId);
  if (team && isActorTeamMember(team, actor)) {
    if (thread.kind === "broadcast") return true;
    if (Array.isArray(thread.participantUids) && thread.participantUids.includes(uid)) return true;
  }
  if (thread.createdByUid === uid) return true;
  if (Array.isArray(thread.participantUids) && thread.participantUids.includes(uid)) return true;
  if (!Array.isArray(thread.participantUids) && thread.coachUid === uid) return true;
  return false;
}

export async function loadTeamThreadsForActor(env, fbCfg, kv, actor, teams = []) {
  const all = await loadAllTeamThreads(env, fbCfg, kv);
  const uid = String(actor?.uid || "").trim();
  return all
    .filter((t) => canActorAccessTeamThread(t, actor, teams))
    .map((t) => {
      const lastReadAt = Number(t.lastReadAtByUid?.[uid] || 0);
      const lastMessageAt = Number(t.lastMessageAt || 0);
      const unread = Boolean(lastMessageAt > 0 && lastMessageAt > lastReadAt && t.lastSenderUid !== uid);
      return {
        ...t,
        unread
      };
    });
}

export async function saveTeamThread(env, fbCfg, kv, thread) {
  if (!thread?.id || !thread?.teamId) return null;
  if (isFirestoreLive(fbCfg)) {
    await saveTeamThreadToFirestore(thread, fbCfg);
  } else {
    const existing = await kv.kvGet(env, "teamThreads", () => []);
    const list = Array.isArray(existing) ? [...existing] : [];
    const idx = list.findIndex((t) => t && t.id === thread.id);
    if (idx >= 0) list[idx] = thread;
    else list.unshift(thread);
    await Promise.all([
      kv.kvPut(env, "teamThreads", list),
      saveTeamThreadToFirestore(thread, fbCfg)
    ]);
  }
  invalidateCache("teamThreads:");
  return thread;
}

export async function loadThreadMessagesRaw(env, fbCfg, kv, threadId) {
  const cleanId = String(threadId || "").trim();
  if (!cleanId) return [];
  return getCached(`teamMessages:${cleanId}`, 20_000, async () => {
    if (isFirestoreLive(fbCfg)) {
      const fsRows = await listTeamMessagesFromFirestore(cleanId, fbCfg);
      return (Array.isArray(fsRows) ? fsRows : [])
        .filter((m) => m?.id && !m.deleted)
        .sort((a, b) => Number(a.createdAt || 0) - Number(b.createdAt || 0));
    }
    const [fsRows, kvRows] = await Promise.all([
      listTeamMessagesFromFirestore(cleanId, fbCfg),
      kv.kvGet(env, `teamMessages:${cleanId}`, () => [])
    ]);
    const merged = new Map();
    for (const m of Array.isArray(kvRows) ? kvRows : []) {
      if (m?.id && !m.deleted) merged.set(m.id, m);
    }
    if (Array.isArray(fsRows)) {
      for (const m of fsRows) {
        if (m?.id && !m.deleted) merged.set(m.id, m);
      }
    }
    return Array.from(merged.values()).sort((a, b) => Number(a.createdAt || 0) - Number(b.createdAt || 0));
  });
}

export async function appendMessageToThread(env, fbCfg, kv, thread, message) {
  if (!thread?.id || !message?.id) return { thread, message };
  const cleanThreadId = thread.id;
  const now = Number(message.createdAt) || Date.now();

  const previewText =
    String(message.text || "").trim().slice(0, 180) ||
    (message.attachment?.title ? `Shared ${message.attachment.kind === "film" ? "film" : "play"}: ${message.attachment.title}` : "") ||
    (message.voiceNoteId ? "Voice note" : "Message");

  const nextThread = {
    ...thread,
    lastMessageText: previewText,
    lastMessageHasVoice: Boolean(message.voiceNoteId || message.voiceNote),
    lastAttachmentTitle: message.attachment?.title ? String(message.attachment.title).slice(0, 180) : "",
    lastAttachmentKind: message.attachment?.kind || "",
    lastSenderUid: message.senderUid,
    lastSenderName: message.senderName || "",
    lastMessageAt: now,
    lastReadAtByUid: {
      ...(thread.lastReadAtByUid || {}),
      [message.senderUid]: now
    },
    updatedAt: now
  };

  if (isFirestoreLive(fbCfg)) {
    await Promise.all([
      saveTeamMessageToFirestore(cleanThreadId, message, fbCfg),
      saveTeamThread(env, fbCfg, kv, nextThread)
    ]);
  } else {
    const currentMsgs = await loadThreadMessagesRaw(env, fbCfg, kv, cleanThreadId);
    const nextMsgs = [...currentMsgs.filter((m) => m.id !== message.id), message]
      .sort((a, b) => Number(a.createdAt || 0) - Number(b.createdAt || 0))
      .slice(-250);
    await Promise.all([
      kv.kvPut(env, `teamMessages:${cleanThreadId}`, nextMsgs),
      saveTeamMessageToFirestore(cleanThreadId, message, fbCfg),
      saveTeamThread(env, fbCfg, kv, nextThread)
    ]);
  }
  invalidateCache(`teamMessages:${cleanThreadId}`);
  return { thread: nextThread, message };
}

export async function markThreadReadForUser(env, fbCfg, kv, thread, uid) {
  if (!thread?.id || !uid) return thread;
  const now = Math.max(Date.now(), Number(thread.lastMessageAt || 0) + 1);
  const nextThread = {
    ...thread,
    lastReadAtByUid: {
      ...(thread.lastReadAtByUid || {}),
      [uid]: now
    },
    updatedAt: Date.now()
  };
  await saveTeamThread(env, fbCfg, kv, nextThread);
  return { ...nextThread, unread: false };
}

export async function deleteTeamThreadRecord(env, fbCfg, kv, threadId) {
  const cleanId = String(threadId || "").trim();
  if (!cleanId) return { deleted: false };
  if (isFirestoreLive(fbCfg)) {
    await deleteTeamThreadFromFirestore(cleanId, fbCfg);
  } else {
    const existing = await kv.kvGet(env, "teamThreads", () => []);
    const next = (Array.isArray(existing) ? existing : []).filter((t) => t && t.id !== cleanId);
    await Promise.all([
      kv.kvPut(env, "teamThreads", next),
      typeof kv.kvDelete === "function" ? kv.kvDelete(env, `teamMessages:${cleanId}`) : Promise.resolve(),
      deleteTeamThreadFromFirestore(cleanId, fbCfg)
    ]);
  }
  invalidateCache("teamThreads:");
  invalidateCache(`teamMessages:${cleanId}`);
  return { deleted: true, id: cleanId };
}

export { getTeamThreadFromFirestore, saveNotificationToFirestore, deleteTeamMessageFromFirestore };
