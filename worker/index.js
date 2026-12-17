/**
 * Cloudflare Worker Entrypoint for https://iq.gowaterpolo.com
 *
 * Full-parity edge API + static asset server backed by Cloudflare KV (`env.APP_STORE`),
 * Firebase Firestore (`gwp-iq`), and Multimodal Video/Tactical Analysis.
 */

import { capDrillWhyOptions, generate250TacticalDrills } from "../server/playbooks/tacticalLibrary250.js";
import { INITIAL_PLAYBOOK_PLAYS, WATER_POLO_TECHNIQUES } from "../server/playbooks/teamPlaybookData.js";
import {
  TACTICAL_SITUATIONS,
  INITIAL_GLOSSARY_TERMS,
  INITIAL_GAME_PLANS,
  INITIAL_MATCHUP_STRATEGIES
} from "../server/playbooks/playbookExtras.js";
import {
  extractYouTubePlaylistId,
  extractYouTubeVideoId,
  resolveYouTubeUrl,
  searchYouTubeVideos
} from "../server/services/youtubeService.js";
import {
  applyBeatMarkersToKeyframe,
  applyFilmMetaPatch,
  applyFilmTraceMutation,
  buildMergedFilmLibrary,
  canActorAccessFilm,
  canActorManageFilm,
  cleanEmailList,
  cleanStringList,
  cleanUidList,
  computePossessionOverlap,
  deriveFilmStorageMeta,
  findCachedAiFrame,
  findOverlappingExtractedPlay,
  formatCachedAiDetection,
  hasPlayContentFieldsInPatch,
  mergeAiUpgradePreservingUserWork,
  mergeRescanTimelinePreservingUserWork,
  normalizeFilmVisibility,
  recordAiFrameDetection,
  recordPass2UnifiedTraceData,
  sanitizeBeatMarkers,
  subscribeFilmPlaylist,
  syncFilmPlaylists,
  upsertFilmMetaOnAnalyze
} from "../server/services/filmLibraryService.js";
import {
  BETA_TESTERS_TEAM_ID,
  DEFAULT_ADMIN_UID,
  appendMessageToThread,
  attachSignedVoiceNotes,
  buildActorTraceResponse,
  buildFbCfg,
  buildParticipantKey,
  canActorAccessTeamThread,
  createKvHelpers,
  decorateTeamsForApi,
  deleteCoachDraftFromFirestore,
  deletePlaybookCollection,
  deletePlaybookPlay,
  deletePlaybookPlayFromFirestore,
  deleteTeamSubdocFromFirestore,
  deleteTeamThreadRecord,
  deleteUserNotification,
  deleteVoiceNoteRecord,
  emitNotificationsForUsers,
  ensureBetaTestersTeamSynced,
  fsGetDoc,
  getAvatarFromFirestore,
  getCached,
  getLeaderboardData,
  getSystemConfigFromFirestore,
  getTeamThreadFromFirestore,
  invalidateCache,
  isActorTeamCoach,
  isActorTeamMember,
  isUidAllowedByAcl,
  listCoachDraftsFromFirestore,
  listCustomDrillsFromFirestore,
  loadAccessibleTeams,
  loadAllTeamThreads,
  loadAllTeams,
  loadAllTimelinesMap,
  loadFilmCatalogMap,
  loadPlaybookCollections,
  loadPlaybookForActor,
  loadTeamThreadsForActor,
  loadThreadMessagesRaw,
  loadTimelineByVideo,
  loadTraceByVideo,
  loadUserNotifications,
  loadUserProfile,
  loadUsersLookupMap,
  loadVoiceNoteById,
  loadVoiceNoteByTarget,
  loadVoiceNotesMap,
  markThreadReadForUser,
  markUserNotificationsRead,
  migrateKvToFirestore,
  normalizeSplitNameFields,
  persistTeamUpdate,
  pickTargetTeamId,
  recordUserAttempt,
  resetUserProgress,
  resolveActor,
  resolveTeamCoachRecipientUids,
  resolveTeamPlayerRecipientUids,
  sanitizeMessageAttachment,
  sanitizePlayFilmLink,
  sanitizePlaybookCollection,
  sanitizeVoiceNoteForApi,
  sanitizeVoiceTargetId,
  saveAvatarToFirestore,
  saveCoachDraftToFirestore,
  saveCustomDrillToFirestore,
  saveFilmCatalogEntry,
  savePlaybookCollection,
  savePlaybookPlay,
  savePlaybookPlayToFirestore,
  saveSystemConfigToFirestore,
  saveTeamSubdocToFirestore,
  saveTeamThread,
  saveTeamToFirestore,
  saveTimelineByVideo,
  saveTraceByVideo,
  saveUserPlayNoteToFirestore,
  saveUserProfile,
  saveVoiceNoteRecord,
  voiceNoteAudioKvKey,
  voiceNoteIdKvKey
} from "../server/services/workerDataService.js";
import {
  DEFAULT_GEMINI_MODEL,
  extractTacticalGameTimeline,
  deepAnalyzePlayClip,
  resolveSavedCourtCalibration,
  analyzeYouTubeVideoToDrills,
  buildWhiteboardPlayFromText,
  reviewWhiteboardPlayWithGemini,
  convertSketchImageToPlay,
  explainPlayWithGemini,
  namePlayWithGemini,
  spotlightCapInPlayWithGemini,
  sliceCoachPlayToDrillsWithGemini,
  detectFramePlayersAndCourt,
  narratePlayBeat,
  runAiAssistantWithGemini,
  transcribeAudioWithGemini,
  uploadR2StreamToGeminiFiles
} from "../server/services/geminiVideoService.js";
import {
  normalizeAgeGroup,
  normalizeDivision,
  normalizePlayersPerSide,
  parseLegacyTeamMetadata
} from "../server/utils/waterPoloFormat.js";
import {
  firebaseSignIn,
  firebaseSignUp,
  fsDeleteDoc,
  getUserFromFirestore,
  listPlaybookPlaysFromFirestore,
  upsertUserInFirestore
} from "../server/services/firebaseService.js";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET,POST,PUT,PATCH,DELETE,OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-GWP-App-Key, Range"
};

let cachedBaseDrills = null;
function getBaseDrills() {
  if (!cachedBaseDrills) cachedBaseDrills = generate250TacticalDrills();
  return cachedBaseDrills;
}

const memStore = new Map();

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
      ...(cur.authorUid ? { authorUid: String(cur.authorUid) } : {}),
      ...(cur.authorEmail ? { authorEmail: String(cur.authorEmail) } : {}),
      ...(cur.teamId ? { teamId: String(cur.teamId) } : {}),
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
    ...(patch.authorUid || body.authorUid ? { authorUid: String(patch.authorUid || body.authorUid) } : {}),
    ...(patch.authorEmail || body.authorEmail ? { authorEmail: String(patch.authorEmail || body.authorEmail) } : {}),
    ...(patch.teamId || body.teamId ? { teamId: String(patch.teamId || body.teamId) } : {}),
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
    ...(body.authorUid ? { authorUid: String(body.authorUid) } : {}),
    ...(body.authorEmail ? { authorEmail: String(body.authorEmail) } : {}),
    ...(body.teamId ? { teamId: String(body.teamId) } : {}),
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
    ...(body.authorUid ? { authorUid: String(body.authorUid) } : {}),
    ...(body.authorEmail ? { authorEmail: String(body.authorEmail) } : {}),
    ...(body.teamId ? { teamId: String(body.teamId) } : {}),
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

const { kvGet, kvGetOptional, kvPut, kvDelete } = createKvHelpers(memStore);

function seedTeams() {
  return [
    {
      id: "team-varsity",
      name: "Varsity Squad",
      club: "goWaterPolo Club",
      level: "High School / Club",
      joinCode: "LJU-14N",
      coachUid: "coach_admin",
      players: [
        { id: "pl-v-1", name: "Mateo Silva", capNum: "7", cap: "7", position: "Attacker / Driver", handedness: "right", iqRating: 1320, accuracy: 82, avgRtMs: 1620, totalAttempts: 24, focusArea: "6-on-5 Powerplay" },
        { id: "pl-v-2", name: "Maya Chen", capNum: "4", cap: "4", position: "2m Center", handedness: "left", iqRating: 1360, accuracy: 86, avgRtMs: 1490, totalAttempts: 22, focusArea: "5-on-6 Man-Down Defense" },
        { id: "pl-v-3", name: "Lucas Vance", capNum: "9", cap: "9", position: "Attacker / Wing", handedness: "right", iqRating: 1295, accuracy: 78, avgRtMs: 1740, totalAttempts: 18, focusArea: "Drop & Zone Recognition" },
        { id: "pl-v-4", name: "Elena Morales", capNum: "1", cap: "1", position: "Goalkeeper", handedness: "right", iqRating: 1410, accuracy: 91, avgRtMs: 1280, totalAttempts: 27, focusArea: "Shot-Block & Goalie Reads" }
      ]
    },
    {
      id: "team-16u",
      name: "16U Club",
      club: "goWaterPolo Club",
      level: "Club / Junior Olympics",
      joinCode: "GWP-16U",
      coachUid: "coach_admin",
      players: [
        { id: "pl-16-1", name: "Noah Patel", capNum: "5", cap: "5", position: "2m Defender", handedness: "right", iqRating: 1210, accuracy: 72, avgRtMs: 1980, totalAttempts: 14, focusArea: "2m Center Defense & Drop Timing" },
        { id: "pl-16-2", name: "Chloe Kim", capNum: "11", cap: "11", position: "Attacker / Wing", handedness: "right", iqRating: 1275, accuracy: 81, avgRtMs: 1620, totalAttempts: 19, focusArea: "6-on-5 Powerplay" }
      ]
    }
  ];
}

function seedProfile() {
  return {
    id: "player-me",
    name: "Player",
    capNum: "7",
    position: "Driver",
    handedness: "right",
    avatarUrl: ""
  };
}

function makeJoinCode(teamName = "GWP") {
  const prefix = String(teamName || "GWP").replace(/[^A-Za-z0-9]/g, "").slice(0, 3).toUpperCase().padEnd(3, "X");
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let suffix = "";
  for (let i = 0; i < 4; i++) suffix += chars[Math.floor(Math.random() * chars.length)];
  return `${prefix}-${suffix}`;
}

function jsonRes(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", ...CORS_HEADERS, ...extraHeaders }
  });
}

async function readJson(request) {
  try {
    return await request.json();
  } catch {
    return {};
  }
}

const SESSION_COOKIE_NAME = "gwp_session";
const SESSION_MAX_AGE_SEC = 604800; // 7 days
const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

function parseEmailSet(str) {
  const out = new Set();
  for (const part of String(str || "").split(/[\s,;]+/)) {
    const email = part.trim().toLowerCase();
    if (email && email.includes("@")) out.add(email);
  }
  return out;
}

async function getEffectiveAllowlist(env, fbCfg = null) {
  return getCached("betaAllowlist:set", 300_000, async () => {
    const allowed = new Set([
      ...parseEmailSet(env.ALLOWED_BETA_EMAILS),
      ...parseEmailSet(env.ADMIN_EMAILS)
    ]);
    const fsCfg = fbCfg ? await getSystemConfigFromFirestore("betaAllowlist", fbCfg) : null;
    const extraList = Array.isArray(fsCfg?.extra) ? fsCfg.extra : await kvGet(env, "betaAllowlistExtra", () => []);
    const revokedList = Array.isArray(fsCfg?.revoked) ? fsCfg.revoked : await kvGet(env, "betaRevokedEmails", () => []);
    for (const raw of (Array.isArray(extraList) ? extraList : [])) {
      const email = String(raw || "").trim().toLowerCase();
      if (email && email.includes("@")) allowed.add(email);
    }
    for (const raw of (Array.isArray(revokedList) ? revokedList : [])) {
      const email = String(raw || "").trim().toLowerCase();
      if (email) allowed.delete(email);
    }
    return allowed;
  });
}

function toBase64Url(bytes) {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function fromBase64Url(str) {
  const b64 = String(str || "").replace(/-/g, "+").replace(/_/g, "/");
  const pad = b64.length % 4 === 0 ? "" : "=".repeat(4 - (b64.length % 4));
  const binary = atob(b64 + pad);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function importHmacKey(secret, usage) {
  return crypto.subtle.importKey(
    "raw",
    textEncoder.encode(String(secret)),
    { name: "HMAC", hash: "SHA-256" },
    false,
    usage
  );
}

async function signSessionToken(payload, secret) {
  if (!secret) throw new Error("Session signing secret not configured.");
  const payloadBytes = textEncoder.encode(JSON.stringify(payload));
  const payloadB64 = toBase64Url(payloadBytes);
  const key = await importHmacKey(secret, ["sign"]);
  const sigBuf = await crypto.subtle.sign("HMAC", key, textEncoder.encode(payloadB64));
  const sigB64 = toBase64Url(new Uint8Array(sigBuf));
  return `${payloadB64}.${sigB64}`;
}

async function verifySessionToken(token, secret) {
  if (!token || !secret) return null;
  const parts = String(token).split(".");
  if (parts.length !== 2) return null;
  const [payloadB64, sigB64] = parts;
  if (!payloadB64 || !sigB64) return null;
  try {
    const key = await importHmacKey(secret, ["verify"]);
    const sigBytes = fromBase64Url(sigB64);
    const valid = await crypto.subtle.verify("HMAC", key, sigBytes, textEncoder.encode(payloadB64));
    if (!valid) return null;
    const payload = JSON.parse(textDecoder.decode(fromBase64Url(payloadB64)));
    if (!payload || typeof payload.email !== "string") return null;
    if (!Number.isFinite(Number(payload.exp)) || Number(payload.exp) <= Date.now()) return null;
    return payload;
  } catch {
    return null;
  }
}

function parseCookie(request, name) {
  const header = request.headers.get("Cookie") || "";
  if (!header) return "";
  const prefix = `${name}=`;
  for (const part of header.split(";")) {
    const trimmed = part.trim();
    if (trimmed.startsWith(prefix)) {
      const val = trimmed.slice(prefix.length);
      try {
        return decodeURIComponent(val);
      } catch {
        return val;
      }
    }
  }
  return "";
}

function buildSessionCookie(token, maxAgeSec = SESSION_MAX_AGE_SEC) {
  return `${SESSION_COOKIE_NAME}=${token}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=${maxAgeSec}`;
}

async function signMediaToken(videoId, kind, expMs, secret) {
  if (!secret || !videoId) return "";
  const msg = `media:${videoId}:${kind || "video"}:${expMs}`;
  const key = await importHmacKey(secret, ["sign"]);
  const sigBuf = await crypto.subtle.sign("HMAC", key, textEncoder.encode(msg));
  return toBase64Url(new Uint8Array(sigBuf));
}

async function verifyMediaToken(videoId, kind, expRaw, sigRaw, secret) {
  const expMs = Number(expRaw);
  if (!secret || !videoId || !sigRaw || !Number.isFinite(expMs) || expMs <= Date.now()) {
    return false;
  }
  try {
    const key = await importHmacKey(secret, ["verify"]);
    const msg = `media:${videoId}:${kind || "video"}:${expMs}`;
    const sigBytes = fromBase64Url(String(sigRaw));
    return await crypto.subtle.verify("HMAC", key, sigBytes, textEncoder.encode(msg));
  } catch {
    return false;
  }
}

async function buildSignedMediaPath(videoId, expSec = 21600, secret = "", kind = "video") {
  const expMs = Date.now() + expSec * 1000;
  const sig = secret ? await signMediaToken(videoId, kind, expMs, secret) : "";
  const qp = new URLSearchParams();
  if (kind && kind !== "video") qp.set("kind", kind);
  if (sig) {
    qp.set("exp", String(expMs));
    qp.set("sig", sig);
  }
  const qs = qp.toString();
  return `/api/film/media/${encodeURIComponent(videoId)}${qs ? `?${qs}` : ""}`;
}

const MAX_VOICE_NOTE_BYTES = 5 * 1024 * 1024;
const VOICE_NOTE_MIME_TO_EXT = {
  "audio/webm": "webm",
  "audio/mp4": "m4a",
  "audio/m4a": "m4a",
  "audio/x-m4a": "m4a",
  "audio/aac": "aac",
  "audio/mpeg": "mp3",
  "audio/mp3": "mp3",
  "audio/ogg": "ogg",
  "audio/wav": "wav"
};

function parseVoiceNoteMime(rawMime = "") {
  const full = String(rawMime || "").trim();
  if (!full) return null;
  const baseMime = full.split(";")[0].trim().toLowerCase();
  const ext = VOICE_NOTE_MIME_TO_EXT[baseMime];
  if (!ext) return null;
  return { baseMime, storedMimeType: full, ext };
}

async function buildSignedVoiceAudioUrl(noteId, expSec = 21600, secret = "") {
  const expMs = Date.now() + expSec * 1000;
  const sig = secret ? await signMediaToken(noteId, "voice", expMs, secret) : "";
  const qp = new URLSearchParams();
  if (sig) {
    qp.set("exp", String(expMs));
    qp.set("sig", sig);
  }
  const qs = qp.toString();
  return `/api/voice-notes/${encodeURIComponent(noteId)}/audio${qs ? `?${qs}` : ""}`;
}

function bytesToBase64(bytes) {
  let bin = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(bin);
}

function base64ToBytes(b64) {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}

async function sha256Hex(input) {
  const digest = await crypto.subtle.digest("SHA-256", textEncoder.encode(String(input || "")));
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function pcmToWavBytes(pcmBytes, sampleRate = 24000, channels = 1, bitsPerSample = 16) {
  const dataLen = pcmBytes.byteLength;
  const wav = new Uint8Array(44 + dataLen);
  const view = new DataView(wav.buffer);
  const writeStr = (offset, str) => {
    for (let i = 0; i < str.length; i += 1) view.setUint8(offset + i, str.charCodeAt(i));
  };
  writeStr(0, "RIFF");
  view.setUint32(4, 36 + dataLen, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, channels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * channels * (bitsPerSample / 8), true);
  view.setUint16(32, channels * (bitsPerSample / 8), true);
  view.setUint16(34, bitsPerSample, true);
  writeStr(36, "data");
  view.setUint32(40, dataLen, true);
  wav.set(pcmBytes, 44);
  return wav;
}

async function buildSignedPlayVoiceUrl(hash, expSec = 21600, secret = "") {
  const expMs = Date.now() + expSec * 1000;
  const sig = secret ? await signMediaToken(hash, "playvoice", expMs, secret) : "";
  const qp = new URLSearchParams();
  if (sig) {
    qp.set("exp", String(expMs));
    qp.set("sig", sig);
  }
  const qs = qp.toString();
  return `/api/ai/play-voice/${encodeURIComponent(hash)}.mp3${qs ? `?${qs}` : ""}`;
}

async function hydratePlaysWithVoiceNotes(env, fbCfg, kv, plays, secret) {
  if (!Array.isArray(plays) || plays.length === 0) return plays;
  const targetIds = plays.map((pl) => pl?.id).filter(Boolean);
  const notesMap = await loadVoiceNotesMap(env, fbCfg, kv, "play", targetIds);
  if (!notesMap.size) return plays;
  return attachSignedVoiceNotes(plays, "play", notesMap, (noteId) => buildSignedVoiceAudioUrl(noteId, 21600, secret));
}

async function hydratePlayWithVoiceNote(env, fbCfg, kv, play, secret) {
  if (!play || typeof play !== "object") return play;
  const [hydrated] = await hydratePlaysWithVoiceNotes(env, fbCfg, kv, [play], secret);
  return hydrated || play;
}

async function hydrateTimelineWithVoiceNotes(env, fbCfg, kv, timeline, secret) {
  if (!timeline || typeof timeline !== "object" || !Array.isArray(timeline.keyframes) || timeline.keyframes.length === 0) {
    return timeline;
  }
  const targetIds = timeline.keyframes.map((kf) => kf?.id).filter(Boolean);
  const notesMap = await loadVoiceNotesMap(env, fbCfg, kv, "clip", targetIds);
  if (!notesMap.size) return timeline;
  const keyframes = await attachSignedVoiceNotes(
    timeline.keyframes,
    "clip",
    notesMap,
    (noteId) => buildSignedVoiceAudioUrl(noteId, 21600, secret)
  );
  return { ...timeline, keyframes };
}

async function hydrateClipAndKeyframesWithVoiceNotes(env, fbCfg, kv, play, keyframes, secret) {
  const ids = [
    ...(play?.id ? [play.id] : []),
    ...(Array.isArray(keyframes) ? keyframes.map((k) => k?.id).filter(Boolean) : [])
  ];
  const notesMap = await loadVoiceNotesMap(env, fbCfg, kv, "clip", ids);
  if (!notesMap.size) return { play, keyframes };
  const signFn = (noteId) => buildSignedVoiceAudioUrl(noteId, 21600, secret);
  const [hydratedPlays, hydratedKeyframes] = await Promise.all([
    play ? attachSignedVoiceNotes([play], "clip", notesMap, signFn) : Promise.resolve([play]),
    Array.isArray(keyframes) ? attachSignedVoiceNotes(keyframes, "clip", notesMap, signFn) : Promise.resolve(keyframes)
  ]);
  return {
    play: hydratedPlays[0] || play,
    keyframes: hydratedKeyframes
  };
}

function parseByteRangeHeader(rangeHeader, totalSize) {
  if (!rangeHeader || !Number.isFinite(totalSize) || totalSize <= 0) return null;
  const m = String(rangeHeader).match(/^bytes=(\d*)-(\d*)$/i);
  if (!m) return null;
  let start = m[1] ? Number(m[1]) : NaN;
  let end = m[2] ? Number(m[2]) : NaN;
  if (Number.isNaN(start) && !Number.isNaN(end)) {
    const suffix = Math.min(totalSize, Math.max(1, end));
    start = Math.max(0, totalSize - suffix);
    end = totalSize - 1;
  } else {
    if (Number.isNaN(start)) start = 0;
    if (Number.isNaN(end) || end >= totalSize) end = totalSize - 1;
  }
  if (start < 0 || start >= totalSize || end < start) return null;
  return { offset: start, length: end - start + 1, start, end };
}

async function loadFilmCatalogEntryById(env, fbCfg, kv, videoId) {
  const cleanId = String(videoId || "").trim();
  if (!cleanId) return null;
  const direct = await fsGetDoc("filmCatalog", cleanId, fbCfg).catch(() => null);
  if (direct) return direct;
  const filmMeta = await loadFilmCatalogMap(env, fbCfg, kv);
  return filmMeta?.[cleanId] || null;
}

async function loadActorTeamContext(env, fbCfg, kv, actor) {
  if (!actor) return { teamIds: [], userProf: null, teams: [] };
  const userProf = await loadUserProfile(env, fbCfg, kv, actor, seedProfile);
  const teams = await loadAccessibleTeams(env, fbCfg, kv, actor, seedTeams);
  const teamIds = cleanStringList([
    ...(Array.isArray(userProf?.teamIds) ? userProf.teamIds : []),
    ...(Array.isArray(teams) ? teams.map((t) => t?.id) : [])
  ]);
  actor.teamIds = teamIds;
  return { teamIds, userProf, teams };
}

function resolveTacticalContextPayload(body = {}, fallback = {}) {
  const src = body?.tacticalContext && typeof body.tacticalContext === "object"
    ? body.tacticalContext
    : {};
  const playObj = body?.play && typeof body.play === "object" ? body.play : {};
  const ageGroup =
    normalizeAgeGroup(src.ageGroup || "") ||
    normalizeAgeGroup(body?.ageGroup || "") ||
    normalizeAgeGroup(playObj?.ageGroup || "") ||
    normalizeAgeGroup(fallback?.ageGroup || "");
  const division =
    normalizeDivision(src.division || src.gender || "") ||
    normalizeDivision(body?.division || body?.gender || "") ||
    normalizeDivision(playObj?.division || playObj?.gender || "") ||
    normalizeDivision(fallback?.division || fallback?.gender || "");
  const rawCandidates = [
    src.playersPerSide,
    body?.playersPerSide,
    playObj?.playersPerSide,
    playObj?.tactical2D?.playersPerSide,
    fallback?.playersPerSide
  ];
  let explicitPps;
  for (const cand of rawCandidates) {
    const n = Number(cand);
    if (n === 5 || n === 6 || n === 7) {
      explicitPps = n;
      break;
    }
  }
  if (!ageGroup && !division && explicitPps === undefined) {
    return undefined;
  }
  return {
    ageGroup,
    division,
    playersPerSide: normalizePlayersPerSide(explicitPps, ageGroup)
  };
}

function deriveTeamFallbackContext({ userProf = null, teams = [], body = {}, filmMeta = null } = {}) {
  const filmTeamId = String(filmMeta?.teamId || filmMeta?.assignedTeamIds?.[0] || "").trim();
  const explicitTeamId = String(body?.teamId || body?.play?.teamId || filmTeamId || userProf?.activeTeamId || "").trim();
  const matchedTeam =
    (explicitTeamId ? teams.find((t) => t && t.id === explicitTeamId) : null) ||
    teams[0] ||
    null;
  const teamMeta = matchedTeam ? parseLegacyTeamMetadata(matchedTeam) : {};
  return {
    ageGroup: teamMeta.ageGroup || userProf?.ageGroup || "",
    division: teamMeta.division || userProf?.division || "",
    playersPerSide: matchedTeam?.playersPerSide ?? teamMeta.playersPerSide
  };
}

async function resolveActorTacticalContext(env, fbCfg, kv, actor, body = {}, opts = {}) {
  const direct = resolveTacticalContextPayload(body, {});
  if (direct && direct.ageGroup && direct.division) {
    return direct;
  }
  const { userProf, teams } = await loadActorTeamContext(env, fbCfg, kv, actor);
  const fallback = deriveTeamFallbackContext({ userProf, teams, body, filmMeta: opts?.filmMeta });
  return resolveTacticalContextPayload(body, fallback);
}

async function resolveFilmVideoSource(env, fbCfg, kv, body = {}) {
  const rawVid = String(body.videoId || "").trim();
  const rawYt = String(body.youtubeUrl || "").trim();
  const meta = rawVid ? await loadFilmCatalogEntryById(env, fbCfg, kv, rawVid) : null;
  const isUpload = meta?.sourceType === "upload" || rawVid.startsWith("upl_");

  if (isUpload && rawVid) {
    const record = meta || { videoId: rawVid, sourceType: "upload", r2Key: `videos/${rawVid}.mp4` };
    let geminiFileUri = String(record.geminiFileUri || "").trim();
    const expiresAt = Number(record.geminiFileExpiresAt || 0);
    if (!geminiFileUri || expiresAt <= Date.now() + 600_000) {
      if (!env.FILM_MEDIA) {
        throw new Error("R2 film storage (FILM_MEDIA) is not configured.");
      }
      const proxyOrPlaybackKey = record.r2ProxyKey || record.r2Key || `videos/${rawVid}.mp4`;
      const obj = await env.FILM_MEDIA.get(proxyOrPlaybackKey);
      if (!obj || !obj.body) {
        throw new Error("Uploaded film file not found in R2 storage.");
      }
      if (Number(obj.size) > 450 * 1024 * 1024) {
        throw new Error("Uploaded video exceeds AI proxy limit without a compressed proxy. Re-upload with local optimization enabled.");
      }
      const uploaded = await uploadR2StreamToGeminiFiles({
        apiKey: env.GEMINI_API_KEY || "",
        stream: obj.body,
        sizeBytes: obj.size,
        mimeType: "video/mp4",
        displayName: `${rawVid}.mp4`
      });
      geminiFileUri = uploaded.fileUri;
      const nextMeta = {
        ...record,
        videoId: rawVid,
        sourceType: "upload",
        geminiFileUri: uploaded.fileUri,
        geminiFileExpiresAt: uploaded.expiresAt,
        updatedAt: Date.now()
      };
      await saveFilmCatalogEntry(env, fbCfg, kv, nextMeta);
      await saveFilmCatalogEntry(env, fbCfg, kv, nextMeta);
    }

    return {
      videoId: rawVid,
      sourceType: "upload",
      youtubeUrl: "",
      mediaUri: geminiFileUri,
      geminiFileUri,
      mimeType: "video/mp4",
      title: String(record.title || body.title || `Uploaded Game (${rawVid})`),
      durationSec: Number(record.durationSec || body.durationSec) || 0,
      thumbnail: String(record.thumbnail || ""),
      publishedAt: String(record.recordedDate || "")
    };
  }

  return await resolveYouTubeUrl(rawYt || rawVid);
}

function mapFirebaseAuthError(err, mode) {
  const msg = String(err?.message || "");
  if (msg.includes("EMAIL_EXISTS")) {
    return { status: 409, message: "Account already exists. Switch to Sign In." };
  }
  if (
    msg.includes("INVALID_LOGIN_CREDENTIALS") ||
    msg.includes("INVALID_PASSWORD") ||
    msg.includes("EMAIL_NOT_FOUND")
  ) {
    return { status: 401, message: "Invalid email or password. First time here? Use First-Time Setup." };
  }
  if (msg.includes("WEAK_PASSWORD")) {
    return { status: 400, message: "Password must be at least 6 characters." };
  }
  if (msg.includes("TOO_MANY_ATTEMPTS_TRY_LATER")) {
    return { status: 429, message: "Too many sign-in attempts. Please wait a moment and try again." };
  }
  if (msg.includes("USER_DISABLED")) {
    return { status: 403, message: "This account has been disabled." };
  }
  return {
    status: mode === "signup" ? 400 : 401,
    message: mode === "signup"
      ? "Could not complete first-time setup. Please verify your email and password."
      : "Sign in failed. Please check your email and password."
  };
}

function renderBetaLoginHtml() {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover" />
  <meta name="robots" content="noindex,nofollow" />
  <title>goWaterPolo IQ — Private Beta</title>
  <style>
    :root {
      --bg: #07111e;
      --bg-glow: #0d2238;
      --card: rgba(13, 25, 42, 0.92);
      --border: rgba(56, 189, 248, 0.18);
      --border-strong: rgba(56, 189, 248, 0.45);
      --text: #f1f5f9;
      --muted: #94a3b8;
      --accent: #0ea5e9;
      --accent-2: #06b6d4;
      --accent-hover: #38bdf8;
      --danger-bg: rgba(239, 68, 68, 0.12);
      --danger-border: rgba(248, 113, 113, 0.4);
      --danger-text: #fecaca;
    }
    * { box-sizing: border-box; }
    html, body {
      margin: 0;
      min-height: 100%;
      background:
        radial-gradient(900px 520px at 50% -10%, rgba(14, 165, 233, 0.18), transparent 65%),
        radial-gradient(650px 420px at 85% 110%, rgba(6, 182, 212, 0.14), transparent 65%),
        linear-gradient(180deg, var(--bg-glow) 0%, var(--bg) 55%);
      color: var(--text);
      font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", Roboto, sans-serif;
      -webkit-font-smoothing: antialiased;
    }
    .wrap {
      min-height: 100vh;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 24px 16px;
    }
    .card {
      width: 100%;
      max-width: 420px;
      background: var(--card);
      border: 1px solid var(--border);
      border-radius: 20px;
      padding: 28px 24px 24px;
      box-shadow: 0 24px 64px rgba(0, 0, 0, 0.55), inset 0 1px 0 rgba(255, 255, 255, 0.05);
      backdrop-filter: blur(14px);
    }
    .brand {
      display: flex;
      align-items: center;
      gap: 12px;
      margin-bottom: 18px;
    }
    .crest {
      width: 42px;
      height: 42px;
      border-radius: 12px;
      background: linear-gradient(135deg, var(--accent) 0%, #0369a1 100%);
      display: flex;
      align-items: center;
      justify-content: center;
      font-weight: 800;
      font-size: 15px;
      letter-spacing: 0.04em;
      color: #fff;
      box-shadow: 0 8px 20px rgba(14, 165, 233, 0.35);
      flex-shrink: 0;
    }
    .brand h1 {
      margin: 0;
      font-size: 20px;
      font-weight: 700;
      letter-spacing: -0.01em;
    }
    .badge {
      display: inline-block;
      margin-top: 3px;
      font-size: 11px;
      font-weight: 600;
      letter-spacing: 0.08em;
      text-transform: uppercase;
      color: #7dd3fc;
    }
    .subtitle {
      margin: 0 0 20px;
      font-size: 14px;
      line-height: 1.5;
      color: var(--muted);
    }
    .tabs {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 6px;
      padding: 4px;
      background: rgba(7, 17, 30, 0.75);
      border: 1px solid rgba(148, 163, 184, 0.16);
      border-radius: 12px;
      margin-bottom: 20px;
    }
    .tab {
      appearance: none;
      border: 0;
      background: transparent;
      color: var(--muted);
      font-size: 13px;
      font-weight: 600;
      padding: 10px 12px;
      border-radius: 9px;
      cursor: pointer;
      transition: background 0.15s ease, color 0.15s ease;
    }
    .tab.active {
      background: linear-gradient(135deg, rgba(14, 165, 233, 0.25), rgba(6, 182, 212, 0.2));
      color: #f8fafc;
      box-shadow: inset 0 0 0 1px rgba(56, 189, 248, 0.35);
    }
    label {
      display: block;
      font-size: 12px;
      font-weight: 600;
      color: #cbd5e1;
      margin-bottom: 6px;
      letter-spacing: 0.02em;
    }
    .field {
      margin-bottom: 14px;
    }
    input {
      width: 100%;
      padding: 12px 14px;
      border-radius: 11px;
      border: 1px solid rgba(148, 163, 184, 0.24);
      background: rgba(7, 17, 30, 0.85);
      color: var(--text);
      font-size: 16px;
      outline: none;
      transition: border-color 0.15s ease, box-shadow 0.15s ease;
    }
    input:focus {
      border-color: var(--border-strong);
      box-shadow: 0 0 0 3px rgba(14, 165, 233, 0.18);
    }
    .hint {
      margin: -6px 0 14px;
      font-size: 12px;
      color: var(--muted);
      line-height: 1.4;
    }
    .error {
      display: none;
      margin: 0 0 14px;
      padding: 11px 13px;
      border-radius: 10px;
      background: var(--danger-bg);
      border: 1px solid var(--danger-border);
      color: var(--danger-text);
      font-size: 13px;
      line-height: 1.4;
    }
    .error.visible { display: block; }
    .submit {
      width: 100%;
      padding: 13px 16px;
      border: 0;
      border-radius: 11px;
      background: linear-gradient(135deg, var(--accent) 0%, var(--accent-2) 100%);
      color: #031525;
      font-size: 15px;
      font-weight: 700;
      cursor: pointer;
      transition: filter 0.15s ease, transform 0.08s ease;
    }
    .submit:hover { filter: brightness(1.08); }
    .submit:active { transform: translateY(1px); }
    .submit:disabled {
      opacity: 0.65;
      cursor: wait;
    }
    .footer-note {
      margin: 16px 0 0;
      padding-top: 14px;
      border-top: 1px solid rgba(148, 163, 184, 0.14);
      font-size: 12px;
      line-height: 1.45;
      color: var(--muted);
      text-align: center;
    }
  </style>
</head>
<body>
  <main class="wrap">
    <section class="card" aria-label="Private Beta Access">
      <div class="brand">
        <div class="crest" aria-hidden="true">IQ</div>
        <div>
          <h1>goWaterPolo IQ</h1>
          <span class="badge">Private Beta</span>
        </div>
      </div>
      <p class="subtitle" id="modeSubtitle">Sign in with your invited beta email to open the tactical training app.</p>

      <div class="tabs" role="tablist">
        <button type="button" class="tab active" id="tabSignin" role="tab" aria-selected="true">Sign In</button>
        <button type="button" class="tab" id="tabSignup" role="tab" aria-selected="false">First-Time Setup</button>
      </div>

      <form id="loginForm" novalidate>
        <div class="field">
          <label for="emailInput">Invited Email</label>
          <input id="emailInput" name="email" type="email" autocomplete="email" inputmode="email" placeholder="you@example.com" required />
        </div>
        <div class="field">
          <label for="passwordInput" id="passwordLabel">Password</label>
          <input id="passwordInput" name="password" type="password" autocomplete="current-password" placeholder="Enter your password" minlength="6" required />
        </div>
        <p class="hint" id="signupHint" style="display:none;">Create a password (at least 6 characters) for your invited beta account.</p>

        <div class="error" id="errorBox" role="alert"></div>

        <button type="submit" class="submit" id="submitBtn">Sign In to Beta</button>
      </form>

      <p class="footer-note">Invited beta testers can switch between Coach and Player inside the app.</p>
    </section>
  </main>

  <script>
    (function () {
      var mode = "signin";
      var tabSignin = document.getElementById("tabSignin");
      var tabSignup = document.getElementById("tabSignup");
      var modeSubtitle = document.getElementById("modeSubtitle");
      var passwordLabel = document.getElementById("passwordLabel");
      var passwordInput = document.getElementById("passwordInput");
      var signupHint = document.getElementById("signupHint");
      var submitBtn = document.getElementById("submitBtn");
      var errorBox = document.getElementById("errorBox");
      var form = document.getElementById("loginForm");
      var emailInput = document.getElementById("emailInput");

      function showError(msg) {
        errorBox.textContent = msg || "";
        errorBox.classList.toggle("visible", Boolean(msg));
      }

      function setMode(nextMode) {
        mode = nextMode;
        var isSignup = mode === "signup";
        tabSignin.classList.toggle("active", !isSignup);
        tabSignup.classList.toggle("active", isSignup);
        tabSignin.setAttribute("aria-selected", String(!isSignup));
        tabSignup.setAttribute("aria-selected", String(isSignup));
        modeSubtitle.textContent = isSignup
          ? "First visit? Set a password for your invited beta email to get started."
          : "Sign in with your invited beta email to open the tactical training app.";
        passwordLabel.textContent = isSignup ? "Create Password" : "Password";
        passwordInput.placeholder = isSignup ? "At least 6 characters" : "Enter your password";
        passwordInput.autocomplete = isSignup ? "new-password" : "current-password";
        signupHint.style.display = isSignup ? "block" : "none";
        submitBtn.textContent = isSignup ? "Set Password & Enter Beta" : "Sign In to Beta";
        showError("");
      }

      tabSignin.addEventListener("click", function () { setMode("signin"); });
      tabSignup.addEventListener("click", function () { setMode("signup"); });

      form.addEventListener("submit", async function (e) {
        e.preventDefault();
        showError("");
        var email = (emailInput.value || "").trim();
        var password = passwordInput.value || "";
        if (!email || !email.includes("@")) {
          showError("Please enter your invited email address.");
          emailInput.focus();
          return;
        }
        if (password.length < 6) {
          showError("Password must be at least 6 characters.");
          passwordInput.focus();
          return;
        }

        submitBtn.disabled = true;
        submitBtn.textContent = mode === "signup" ? "Creating Account..." : "Signing In...";
        try {
          var res = await fetch("/api/auth/web-login", {
            method: "POST",
            credentials: "same-origin",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ email: email, password: password, mode: mode })
          });
          var data = {};
          try { data = await res.json(); } catch (_) {}
          if (!res.ok) {
            showError(data.error || "Unable to sign in. Please try again.");
            setMode(mode);
            submitBtn.disabled = false;
            return;
          }
          window.location.assign(data.redirect || "/app");
        } catch (_) {
          showError("Network error. Please check your connection and try again.");
          setMode(mode);
          submitBtn.disabled = false;
        }
      });
    })();
  </script>
</body>
</html>`;
}

export default {
  async fetch(request, env, ctx) {
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    const url = new URL(request.url);
    const p = url.pathname;
    const fbCfg = buildFbCfg(env);
    const kv = { kvGet, kvGetOptional, kvPut, kvDelete };
    const activeModel = env.DEFAULT_GEMINI_MODEL || DEFAULT_GEMINI_MODEL;
    const isLocalTestEnv = Boolean(
      !env.ASSETS &&
        (env.ALLOW_KV_AUDIO_FALLBACK === "1" ||
          url.hostname === "127.0.0.1" ||
          url.hostname === "localhost" ||
          (typeof process !== "undefined" && Boolean(process.env?.NODE_TEST_CONTEXT || process.env?.NODE_ENV === "test")))
    );
    const requiredKey = String(env.APP_ACCESS_KEY || "").trim();
    const providedKey = String(request.headers.get("X-GWP-App-Key") || "").trim();
    const signingSecret = String(env.SESSION_SIGNING_SECRET || env.APP_ACCESS_KEY || "").trim();
    const hasAppKey = Boolean(requiredKey && providedKey === requiredKey);

    // Helper for shared Web & Mobile Firebase Auth login + user profile bootstrap
    const handleFirebaseLogin = async (body) => {
      const mode = body.mode === "signup" ? "signup" : "signin";
      const email = String(body.email || "").trim().toLowerCase();
      const password = String(body.password || "");
      const allowlist = await getEffectiveAllowlist(env, fbCfg);
      if (!email || !allowlist.has(email)) {
        return { error: "This email is not authorized for the private beta.", status: 403 };
      }
      if (password.length < 6) {
        return { error: "Password must be at least 6 characters.", status: 400 };
      }
      if (!fbCfg.apiKey || !signingSecret) {
        return { error: "Beta authentication service is not configured.", status: 500 };
      }
      let fbRes;
      try {
        fbRes = mode === "signup"
          ? await firebaseSignUp(email, password, fbCfg)
          : await firebaseSignIn(email, password, fbCfg);
      } catch (err) {
        const mapped = mapFirebaseAuthError(err, mode);
        return { error: mapped.message, status: mapped.status };
      }
      const adminSet = parseEmailSet(env.ADMIN_EMAILS);
      const isAdmin = adminSet.has(email);
      const role = isAdmin ? "admin" : "tester";
      const uid = String(fbRes?.localId || "");
      const existing = uid ? await getUserFromFirestore(uid, fbCfg) : null;
      if (uid) {
        const baseFields = existing
          ? { email, role: existing.role || role, updatedAt: Date.now() }
          : {
              uid,
              id: uid,
              email,
              role,
              name: email.split("@")[0] || "Player",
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
              createdAt: Date.now(),
              updatedAt: Date.now()
            };
        await upsertUserInFirestore(
          uid,
          baseFields,
          fbCfg,
          "",
          existing ? { mergeFields: ["email", "role", "updatedAt"] } : {}
        );
        invalidateCache("betaTeam:");
        invalidateCache("teams:all");
        invalidateCache("users:");
        await ensureBetaTestersTeamSynced(env, fbCfg, kv, allowlist, seedTeams, { uid, email, role, isAdmin }, { force: true }).catch(() => null);
      }
      const now = Date.now();
      const token = await signSessionToken(
        { email, role, uid, iat: now, exp: now + SESSION_MAX_AGE_SEC * 1000 },
        signingSecret
      );
      return { ok: true, token, uid, email, role, isAdmin };
    };

    // Public auth routes (must run before rejecting unauthenticated visitors)
    if (p === "/api/auth/web-login" && request.method === "POST") {
      const result = await handleFirebaseLogin(await readJson(request));
      if (result.error) {
        return jsonRes({ error: result.error }, result.status, { "Cache-Control": "no-store" });
      }
      return jsonRes(
        { ok: true, uid: result.uid, email: result.email, role: result.role, redirect: "/app" },
        200,
        {
          "Set-Cookie": buildSessionCookie(result.token, SESSION_MAX_AGE_SEC),
          "Cache-Control": "no-store"
        }
      );
    }

    if (p === "/api/auth/mobile-login" && request.method === "POST") {
      const result = await handleFirebaseLogin(await readJson(request));
      if (result.error) {
        return jsonRes({ error: result.error }, result.status, { "Cache-Control": "no-store" });
      }
      const actorObj = { uid: result.uid, email: result.email, role: result.role, isAdmin: result.isAdmin };
      const profile = await loadUserProfile(env, fbCfg, kv, actorObj, seedProfile);
      return jsonRes(
        {
          ok: true,
          token: result.token,
          uid: result.uid,
          email: result.email,
          role: result.role,
          isAdmin: result.isAdmin,
          profile
        },
        200,
        { "Cache-Control": "no-store" }
      );
    }

    if (p === "/api/auth/web-logout" && request.method === "POST") {
      return jsonRes(
        { ok: true, redirect: "/" },
        200,
        {
          "Set-Cookie": buildSessionCookie("", 0),
          "Cache-Control": "no-store"
        }
      );
    }

    if (p === "/logout" && request.method === "GET") {
      return new Response(null, {
        status: 302,
        headers: {
          "Location": new URL("/", url.origin).toString(),
          "Set-Cookie": buildSessionCookie("", 0),
          "Cache-Control": "no-store"
        }
      });
    }

    // Signed R2 media streaming handler (allows HTML5 <video> / iOS WebView with HMAC token without cookies)
    const mediaRouteMatch = p.match(/^\/api\/film\/media\/([^/]+)$/);
    const serveSignedR2Media = async (videoId, preloadedMeta = null) => {
      if (!env.FILM_MEDIA) {
        return jsonRes({ error: "Film storage not configured." }, 500);
      }
      const kind = url.searchParams.get("kind") === "thumb" ? "thumb" : url.searchParams.get("kind") === "proxy" ? "proxy" : "video";
      const meta = preloadedMeta || (await loadFilmCatalogEntryById(env, fbCfg, kv, videoId));
      const key =
        kind === "thumb"
          ? String(meta?.thumbKey || `thumbs/${videoId}.jpg`)
          : kind === "proxy"
          ? String(meta?.r2ProxyKey || `proxies/${videoId}.mp4`)
          : String(meta?.r2Key || `videos/${videoId}.mp4`);

      if (kind === "thumb") {
        let obj = await env.FILM_MEDIA.get(key);
        if (!obj && key !== `thumbs/${videoId}.jpg`) {
          obj = await env.FILM_MEDIA.get(`thumbs/${videoId}.jpg`);
        }
        if (!obj) return new Response("Thumbnail not found", { status: 404, headers: CORS_HEADERS });
        return new Response(request.method === "HEAD" ? null : obj.body, {
          status: 200,
          headers: {
            ...CORS_HEADERS,
            "Content-Type": obj.httpMetadata?.contentType || "image/jpeg",
            "Content-Length": String(obj.size),
            "Cache-Control": "private, max-age=3600"
          }
        });
      }

      const headObj = await env.FILM_MEDIA.head(key);
      if (!headObj) {
        return new Response("Video not found", { status: 404, headers: CORS_HEADERS });
      }
      const totalSize = Number(headObj.size) || 0;
      const rangeHeader = request.headers.get("Range") || "";
      const byteRange = parseByteRangeHeader(rangeHeader, totalSize);

      if (request.method === "HEAD") {
        return new Response(null, {
          status: byteRange ? 206 : 200,
          headers: {
            ...CORS_HEADERS,
            "Content-Type": headObj.httpMetadata?.contentType || "video/mp4",
            "Accept-Ranges": "bytes",
            "Content-Length": String(byteRange ? byteRange.length : totalSize),
            ...(byteRange ? { "Content-Range": `bytes ${byteRange.start}-${byteRange.end}/${totalSize}` } : {})
          }
        });
      }

      const obj = byteRange
        ? await env.FILM_MEDIA.get(key, { range: { offset: byteRange.offset, length: byteRange.length } })
        : await env.FILM_MEDIA.get(key);
      if (!obj) {
        return new Response("Video not found", { status: 404, headers: CORS_HEADERS });
      }

      const headers = {
        ...CORS_HEADERS,
        "Content-Type": obj.httpMetadata?.contentType || "video/mp4",
        "Accept-Ranges": "bytes",
        "Content-Length": String(byteRange ? byteRange.length : totalSize),
        "Cache-Control": "private, max-age=3600"
      };
      if (byteRange) {
        headers["Content-Range"] = `bytes ${byteRange.start}-${byteRange.end}/${totalSize}`;
      }
      return new Response(obj.body, { status: byteRange ? 206 : 200, headers });
    };

    if (mediaRouteMatch && (request.method === "GET" || request.method === "HEAD")) {
      const targetVid = decodeURIComponent(mediaRouteMatch[1] || "").trim();
      const kind = url.searchParams.get("kind") === "thumb" ? "thumb" : url.searchParams.get("kind") === "proxy" ? "proxy" : "video";
      const sigOk = await verifyMediaToken(
        targetVid,
        kind,
        url.searchParams.get("exp"),
        url.searchParams.get("sig"),
        signingSecret
      );
      if (sigOk) {
        return serveSignedR2Media(targetVid);
      }
    }

    // Signed Coach Voice Note audio streaming handler (allows <audio src> / expo-audio with HMAC token)
    const voiceAudioMatch = p.match(/^\/api\/voice-notes\/([^/]+)\/audio$/);
    const serveVoiceNoteAudio = async (noteId, preloadedNote = null) => {
      const note = preloadedNote || (await loadVoiceNoteById(env, fbCfg, kv, noteId));
      if (!note) {
        return new Response("Voice note not found", { status: 404, headers: CORS_HEADERS });
      }
      const rangeHeader = request.headers.get("Range") || "";

      if (env.FILM_MEDIA) {
        const key = String(note.r2Key || "");
        if (!key) {
          return new Response("Voice note audio not found", { status: 404, headers: CORS_HEADERS });
        }
        const headObj = await env.FILM_MEDIA.head(key);
        if (!headObj) {
          return new Response("Voice note audio not found", { status: 404, headers: CORS_HEADERS });
        }
        const totalSize = Number(headObj.size) || 0;
        const byteRange = parseByteRangeHeader(rangeHeader, totalSize);
        const contentType = headObj.httpMetadata?.contentType || note.mimeType || "audio/webm";

        if (request.method === "HEAD") {
          return new Response(null, {
            status: byteRange ? 206 : 200,
            headers: {
              ...CORS_HEADERS,
              "Content-Type": contentType,
              "Accept-Ranges": "bytes",
              "Content-Length": String(byteRange ? byteRange.length : totalSize),
              "Cache-Control": "private, max-age=3600",
              ...(byteRange ? { "Content-Range": `bytes ${byteRange.start}-${byteRange.end}/${totalSize}` } : {})
            }
          });
        }

        const obj = byteRange
          ? await env.FILM_MEDIA.get(key, { range: { offset: byteRange.offset, length: byteRange.length } })
          : await env.FILM_MEDIA.get(key);
        if (!obj) {
          return new Response("Voice note audio not found", { status: 404, headers: CORS_HEADERS });
        }

        const headers = {
          ...CORS_HEADERS,
          "Content-Type": obj.httpMetadata?.contentType || contentType,
          "Accept-Ranges": "bytes",
          "Content-Length": String(byteRange ? byteRange.length : totalSize),
          "Cache-Control": "private, max-age=3600"
        };
        if (byteRange) {
          headers["Content-Range"] = `bytes ${byteRange.start}-${byteRange.end}/${totalSize}`;
        }
        return new Response(obj.body, { status: byteRange ? 206 : 200, headers });
      }

      if (isLocalTestEnv) {
        const kvAudio = await kvGetOptional(env, voiceNoteAudioKvKey(note.id));
        if (!kvAudio?.base64) {
          return new Response("Voice note audio not found", { status: 404, headers: CORS_HEADERS });
        }
        const allBytes = base64ToBytes(kvAudio.base64);
        const totalSize = allBytes.byteLength;
        const byteRange = parseByteRangeHeader(rangeHeader, totalSize);
        const slice = byteRange
          ? allBytes.subarray(byteRange.start, byteRange.end + 1)
          : allBytes;
        const headers = {
          ...CORS_HEADERS,
          "Content-Type": kvAudio.mimeType || note.mimeType || "audio/webm",
          "Accept-Ranges": "bytes",
          "Content-Length": String(slice.byteLength),
          "Cache-Control": "private, max-age=3600"
        };
        if (byteRange) {
          headers["Content-Range"] = `bytes ${byteRange.start}-${byteRange.end}/${totalSize}`;
        }
        return new Response(request.method === "HEAD" ? null : slice, {
          status: byteRange ? 206 : 200,
          headers
        });
      }

      return jsonRes({ error: "R2 storage binding (FILM_MEDIA) is not configured." }, 500);
    };

    // Public static playbook voice MP3s (served cleanly to both authenticated web and native expo-audio)
    if (p.startsWith("/audio/playbook/") && p.endsWith(".mp3") && (request.method === "GET" || request.method === "HEAD") && env.ASSETS) {
      const assetRes = await env.ASSETS.fetch(request);
      if (assetRes && assetRes.status < 400) {
        const headers = new Headers(assetRes.headers);
        Object.entries(CORS_HEADERS).forEach(([k, v]) => headers.set(k, v));
        if (!headers.get("Content-Type")) headers.set("Content-Type", "audio/mpeg");
        if (!headers.get("Cache-Control")) headers.set("Cache-Control", "public, max-age=604800");
        return new Response(request.method === "HEAD" ? null : assetRes.body, {
          status: assetRes.status,
          headers
        });
      }
    }

    const playVoiceMatch = p.match(/^\/api\/ai\/play-voice\/([a-f0-9]{32,64})\.(?:mp3|wav)$/i);
    const serveCachedPlayVoice = async (hash) => {
      const bucket = env.MEDIA_BUCKET || env.FILM_MEDIA;
      const r2Key = `play-voice/${hash}.mp3`;
      const rangeHeader = request.headers.get("Range") || "";
      if (bucket) {
        const headObj = await bucket.head(r2Key);
        if (!headObj) {
          return new Response("Play voice audio not found", { status: 404, headers: CORS_HEADERS });
        }
        const totalSize = Number(headObj.size || 0);
        const contentType = headObj.httpMetadata?.contentType || "audio/mpeg";
        const byteRange = parseByteRangeHeader(rangeHeader, totalSize);
        if (request.method === "HEAD") {
          const headers = {
            ...CORS_HEADERS,
            "Content-Type": contentType,
            "Accept-Ranges": "bytes",
            "Content-Length": String(byteRange ? byteRange.length : totalSize),
            "Cache-Control": "public, max-age=86400"
          };
          if (byteRange) headers["Content-Range"] = `bytes ${byteRange.start}-${byteRange.end}/${totalSize}`;
          return new Response(null, { status: byteRange ? 206 : 200, headers });
        }
        const obj = byteRange
          ? await bucket.get(r2Key, { range: { offset: byteRange.offset, length: byteRange.length } })
          : await bucket.get(r2Key);
        if (!obj) {
          return new Response("Play voice audio not found", { status: 404, headers: CORS_HEADERS });
        }
        const headers = {
          ...CORS_HEADERS,
          "Content-Type": obj.httpMetadata?.contentType || contentType,
          "Accept-Ranges": "bytes",
          "Content-Length": String(byteRange ? byteRange.length : totalSize),
          "Cache-Control": "public, max-age=86400"
        };
        if (byteRange) headers["Content-Range"] = `bytes ${byteRange.start}-${byteRange.end}/${totalSize}`;
        return new Response(obj.body, { status: byteRange ? 206 : 200, headers });
      }
      const kvAudio = await kvGetOptional(env, `playVoice:${hash}`);
      if (!kvAudio?.base64) {
        return new Response("Play voice audio not found", { status: 404, headers: CORS_HEADERS });
      }
      const allBytes = base64ToBytes(kvAudio.base64);
      const totalSize = allBytes.byteLength;
      const byteRange = parseByteRangeHeader(rangeHeader, totalSize);
      const slice = byteRange ? allBytes.subarray(byteRange.start, byteRange.end + 1) : allBytes;
      const headers = {
        ...CORS_HEADERS,
        "Content-Type": kvAudio.mimeType || "audio/mpeg",
        "Accept-Ranges": "bytes",
        "Content-Length": String(slice.byteLength),
        "Cache-Control": "public, max-age=86400"
      };
      if (byteRange) headers["Content-Range"] = `bytes ${byteRange.start}-${byteRange.end}/${totalSize}`;
      return new Response(request.method === "HEAD" ? null : slice, { status: byteRange ? 206 : 200, headers });
    };

    if (playVoiceMatch && (request.method === "GET" || request.method === "HEAD")) {
      const hash = String(playVoiceMatch[1] || "").toLowerCase();
      const expParam = url.searchParams.get("exp");
      const sigParam = url.searchParams.get("sig");
      if (sigParam !== null || expParam !== null) {
        const sigOk = await verifyMediaToken(hash, "playvoice", expParam, sigParam, signingSecret);
        if (!sigOk) {
          return jsonRes({ error: "Invalid or expired play voice signature." }, 403, { "Cache-Control": "no-store" });
        }
        return serveCachedPlayVoice(hash);
      }
    }

    if (voiceAudioMatch && (request.method === "GET" || request.method === "HEAD")) {
      const noteId = decodeURIComponent(voiceAudioMatch[1] || "").trim();
      const expParam = url.searchParams.get("exp");
      const sigParam = url.searchParams.get("sig");
      if (sigParam !== null || expParam !== null) {
        const sigOk = await verifyMediaToken(noteId, "voice", expParam, sigParam, signingSecret);
        if (!sigOk) {
          return jsonRes({ error: "Invalid or expired voice note signature." }, 403, { "Cache-Control": "no-store" });
        }
        return serveVoiceNoteAudio(noteId);
      }
    }

    // Always verify signed session cookie when present so Web users resolve to their own
    // Firebase account even when Web assets include EXPO_PUBLIC_GWP_APP_KEY (App-Key fallback).
    let session = null;
    const rawCookie = parseCookie(request, SESSION_COOKIE_NAME);
    if (rawCookie && signingSecret) {
      const verified = await verifySessionToken(rawCookie, signingSecret);
      if (verified?.email) {
        const allowlist = await getEffectiveAllowlist(env, fbCfg);
        if (allowlist.has(verified.email.toLowerCase())) {
          session = verified;
        }
      }
    }
    const actor = await resolveActor({
      request,
      env,
      session,
      hasAppKey,
      signingSecret,
      verifySessionToken
    });
    const isAuthenticated = Boolean(actor);

    // Public login page at "/" and "/login"
    if ((p === "/" || p === "/login") && request.method === "GET") {
      if (session) {
        const target = url.search ? `/app${url.search}` : "/app";
        return Response.redirect(new URL(target, url.origin).toString(), 302);
      }
      if (!hasAppKey) {
        return new Response(renderBetaLoginHtml(), {
          status: 200,
          headers: {
            "Content-Type": "text/html; charset=utf-8",
            "Cache-Control": "no-store",
            "X-Robots-Tag": "noindex, nofollow"
          }
        });
      }
      // If authenticated via X-GWP-App-Key on "/", fall through to preserve existing root behavior
    }

    // Private closed-beta gate: block ALL unauthenticated access to API, /app, and static assets
    if (!isAuthenticated) {
      if (p.startsWith("/api/")) {
        return jsonRes({ error: "Private beta access restricted." }, 403, { "Cache-Control": "no-store" });
      }
      if (p === "/app" || p === "/app/") {
        return Response.redirect(new URL("/", url.origin).toString(), 302);
      }
      return new Response("Private beta access restricted.", {
        status: 403,
        headers: {
          "Content-Type": "text/plain; charset=utf-8",
          "Cache-Control": "no-store",
          "X-Robots-Tag": "noindex, nofollow"
        }
      });
    }

    if (mediaRouteMatch && (request.method === "GET" || request.method === "HEAD")) {
      const targetVid = decodeURIComponent(mediaRouteMatch[1] || "").trim();
      const [meta, { teamIds }] = await Promise.all([
        loadFilmCatalogEntryById(env, fbCfg, kv, targetVid),
        loadActorTeamContext(env, fbCfg, kv, actor)
      ]);
      if (!meta) {
        return jsonRes({ error: "Uploaded film not found." }, 404);
      }
      if (!canActorAccessFilm(actor, meta, teamIds)) {
        return jsonRes({ error: "Access denied for this film." }, 403);
      }
      return serveSignedR2Media(targetVid, meta);
    }

    if (playVoiceMatch && (request.method === "GET" || request.method === "HEAD")) {
      const hash = String(playVoiceMatch[1] || "").toLowerCase();
      return serveCachedPlayVoice(hash);
    }

    if (voiceAudioMatch && (request.method === "GET" || request.method === "HEAD")) {
      const noteId = decodeURIComponent(voiceAudioMatch[1] || "").trim();
      const note = await loadVoiceNoteById(env, fbCfg, kv, noteId);
      if (!note) {
        return new Response("Voice note not found", { status: 404, headers: CORS_HEADERS });
      }
      if (note.targetType === "clip" && note.videoId) {
        const [meta, { teamIds }] = await Promise.all([
          loadFilmCatalogEntryById(env, fbCfg, kv, note.videoId),
          loadActorTeamContext(env, fbCfg, kv, actor)
        ]);
        if (meta && !canActorAccessFilm(actor, meta, teamIds)) {
          return jsonRes({ error: "Access denied for this voice note." }, 403);
        }
      } else if (note.targetType === "play" && !actor.isAdmin && note.authorUid !== actor.uid) {
        const [fsPlays, kvPlays] = await Promise.all([
          listPlaybookPlaysFromFirestore(fbCfg),
          kvGet(env, "playbookCustomPlays", () => [])
        ]);
        const customSource = Array.isArray(fsPlays) && fsPlays.length
          ? fsPlays
          : (Array.isArray(kvPlays) ? kvPlays.filter(x => x && (x.isCoachCustom || x.isStandard === false)) : []);
        const customPlay = customSource.find(pl => pl && pl.id === note.targetId);
        if (customPlay) {
          const pb = await loadPlaybookForActor(env, fbCfg, kv, actor, "", seedTeams, seedProfile);
          const canSeePlay = (pb?.plays || []).some(pl => pl && pl.id === note.targetId);
          if (!canSeePlay) {
            return jsonRes({ error: "Access denied for this voice note." }, 403);
          }
        }
      }
      return serveVoiceNoteAudio(noteId, note);
    }

    // ---------- AUTH SESSION & ADMIN ALLOWLIST ----------
    if (p === "/api/auth/me" && request.method === "GET") {
      return jsonRes({
        authenticated: true,
        uid: actor.uid,
        email: actor.email,
        role: actor.role,
        isAdmin: actor.isAdmin,
        isDeviceFallback: actor.isDeviceFallback
      });
    }

    if (p === "/api/admin/migrate-kv-to-firestore" && request.method === "POST") {
      if (!actor.isAdmin) {
        return jsonRes({ error: "Admin access required." }, 403);
      }
      const migrated = await migrateKvToFirestore(env, fbCfg, kv, actor, seedTeams, seedProfile);
      return jsonRes(migrated);
    }

    if (p === "/api/admin/allowlist") {
      if (!actor.isAdmin) {
        return jsonRes({ error: "Admin access required." }, 403);
      }
      const adminSet = parseEmailSet(env.ADMIN_EMAILS);
      if (request.method === "GET") {
        const fsCfg = await getSystemConfigFromFirestore("betaAllowlist", fbCfg);
        const [allowed, kvExtra, kvRevoked] = await Promise.all([
          getEffectiveAllowlist(env, fbCfg),
          kvGet(env, "betaAllowlistExtra", () => []),
          kvGet(env, "betaRevokedEmails", () => [])
        ]);
        const extra = Array.isArray(fsCfg?.extra) ? fsCfg.extra : kvExtra;
        const revoked = Array.isArray(fsCfg?.revoked) ? fsCfg.revoked : kvRevoked;
        return jsonRes({
          allowed: Array.from(allowed),
          admins: Array.from(adminSet),
          extra: Array.isArray(extra) ? extra : [],
          revoked: Array.isArray(revoked) ? revoked : []
        });
      }
      if (request.method === "POST") {
        const body = await readJson(request);
        const action = body.action === "revoke" ? "revoke" : "add";
        const email = String(body.email || "").trim().toLowerCase();
        if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
          return jsonRes({ error: "Valid email address is required." }, 400);
        }
        const fsCfg = await getSystemConfigFromFirestore("betaAllowlist", fbCfg);
        const [extraRaw, revokedRaw] = await Promise.all([
          kvGet(env, "betaAllowlistExtra", () => []),
          kvGet(env, "betaRevokedEmails", () => [])
        ]);
        const srcExtra = Array.isArray(fsCfg?.extra) ? fsCfg.extra : extraRaw;
        const srcRevoked = Array.isArray(fsCfg?.revoked) ? fsCfg.revoked : revokedRaw;
        let extra = Array.isArray(srcExtra) ? srcExtra.map(e => String(e || "").trim().toLowerCase()).filter(Boolean) : [];
        let revoked = Array.isArray(srcRevoked) ? srcRevoked.map(e => String(e || "").trim().toLowerCase()).filter(Boolean) : [];

        if (action === "revoke") {
          if (adminSet.has(email)) {
            return jsonRes({ error: "Cannot revoke a configured admin email." }, 400);
          }
          extra = extra.filter(e => e !== email);
          if (!revoked.includes(email)) revoked.push(email);
        } else {
          revoked = revoked.filter(e => e !== email);
          if (!extra.includes(email)) extra.push(email);
        }

        await saveSystemConfigToFirestore("betaAllowlist", { extra, revoked }, fbCfg);
        invalidateCache("betaAllowlist");
        invalidateCache("betaTeam:");
        const allowed = await getEffectiveAllowlist(env, fbCfg);
        await ensureBetaTestersTeamSynced(env, fbCfg, kv, allowed, seedTeams, actor, { force: true }).catch(() => null);
        return jsonRes({ ok: true, action, email, allowed: Array.from(allowed) });
      }
    }

    // ---------- HEALTH ----------
    if (p === "/api/health") {
      return jsonRes({
        ok: true,
        runtime: "cloudflare-worker",
        domain: "iq.gowaterpolo.com",
        firebaseProjectId: fbCfg.projectId,
        firebaseConfigured: Boolean(fbCfg.apiKey && fbCfg.projectId),
        firestoreServiceAccountConfigured: Boolean(fbCfg.serviceAccountJson),
        geminiConfigured: Boolean(env.GEMINI_API_KEY),
        kvConfigured: Boolean(env.APP_STORE)
      });
    }

    // ---------- DRILLS, ATTEMPTS & PROGRESS ----------
    if (p === "/api/drills" && request.method === "GET") {
      const [sourceDrills, userProf, teams] = await Promise.all([
        getCached("drills:custom", 120_000, async () => {
          const fsDrills = await listCustomDrillsFromFirestore(fbCfg);
          if (Array.isArray(fsDrills) && fsDrills.length > 0) return fsDrills;
          return kvGet(env, "customDrills", () => []);
        }),
        loadUserProfile(env, fbCfg, kv, actor, seedProfile),
        loadAccessibleTeams(env, fbCfg, kv, actor, seedTeams)
      ]);
      const accessibleTeamIds = new Set([...(userProf.teamIds || []), ...teams.map(t => t.id)]);
      const customDrills = (sourceDrills || []).filter(d => {
        if (!d) return false;
        if (actor.isAdmin || d.visibility !== "team") return true;
        return Boolean(d.teamId && accessibleTeamIds.has(d.teamId));
      });
      const drills = [...customDrills, ...getBaseDrills()].map(d => capDrillWhyOptions(d, 4));
      return jsonRes({ drills });
    }

    if (p === "/api/attempts" && request.method === "POST") {
      const rawBody = await readJson(request);
      const body = rawBody && typeof rawBody === "object" ? rawBody : {};
      const payload = {
        ...body,
        ...(body.countdownMode !== undefined ? { countdownMode: Boolean(body.countdownMode) } : {})
      };
      const res = await recordUserAttempt(env, fbCfg, kv, actor, payload, seedTeams, seedProfile);
      return jsonRes(res);
    }

    if (p === "/api/progress/reset" && request.method === "POST") {
      const res = await resetUserProgress(env, fbCfg, kv, actor, seedTeams, seedProfile);
      return jsonRes(res);
    }

    // ---------- AUTH DEMO & ONBOARDING ----------
    if (p === "/api/auth/demo" && request.method === "POST") {
      return jsonRes({ ok: true, token: `cf-demo-${Date.now()}`, role: "admin" });
    }

    const joinLookupMatch = p.match(/^\/api\/teams\/join\/([^/]+)$/);
    if (request.method === "GET" && joinLookupMatch) {
      const code = decodeURIComponent(joinLookupMatch[1]).trim().toUpperCase();
      const teams = await loadAllTeams(env, fbCfg, kv, seedTeams);
      const team = teams.find(t => String(t.joinCode || "").toUpperCase() === code);
      if (!team) {
        return jsonRes({ error: `No team found with Join Code "${code}". Ask your coach for their code.` }, 404);
      }
      return jsonRes({
        team: {
          id: team.id,
          name: team.name,
          club: team.club || "goWaterPolo Club",
          level: team.level,
          joinCode: team.joinCode,
          playerCount: (team.players || []).length
        }
      });
    }

    if (p === "/api/auth/onboard" && request.method === "POST") {
      const body = await readJson(request);
      const role = body.role === "coach" ? "coach" : "player";
      const { firstName, lastName, name } = normalizeSplitNameFields(body);
      if (!name) return jsonRes({ error: "Please enter your name." }, 400);
      const teams = await loadAllTeams(env, fbCfg, kv, seedTeams);
      const curUser = await loadUserProfile(env, fbCfg, kv, actor, seedProfile);

      const VALID_COACH_CODES = new Set([
        "GWP-COACH-2026",
        "GWP-BETA",
        "GOWATERPOLO",
        String(env.COACH_INVITE_CODE || "").trim().toUpperCase()
      ].filter(Boolean));

      if (role === "coach") {
        const inviteCode = String(body.inviteCode || "").trim().toUpperCase();
        if (inviteCode && !VALID_COACH_CODES.has(inviteCode)) {
          return jsonRes({ error: `Invalid Coach Beta Code ("${inviteCode}"). Use GWP-COACH-2026 during beta.` }, 403);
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
          coachUid: actor.uid,
          assistantCoachUids: [],
          memberUids: [actor.uid],
          players: [],
          createdAt: Date.now()
        };
        teams.unshift(team);
        const nextTeamIds = Array.from(new Set([...(curUser.teamIds || []), team.id]));
        const coachUpdates = {
          name,
          firstName,
          lastName,
          role: actor.isAdmin ? "admin" : "coach",
          club,
          joinCode,
          activeTeamId: team.id,
          teamIds: nextTeamIds
        };
        const [, userUpsertRes] = await Promise.all([
          persistTeamUpdate(env, fbCfg, kv, team, teams),
          upsertUserInFirestore(
            actor.uid,
            coachUpdates,
            fbCfg,
            "",
            { mergeFields: ["name", "firstName", "lastName", "role", "club", "joinCode", "activeTeamId", "teamIds"] }
          )
        ]);
        if (!userUpsertRes?.synced) {
          await kvPut(env, `user:${actor.uid}`, { ...curUser, ...coachUpdates, uid: actor.uid });
        }
        invalidateCache(`user:${actor.uid}`);
        invalidateCache("betaTeam:");
        const allowlist = await getEffectiveAllowlist(env, fbCfg);
        await ensureBetaTestersTeamSynced(env, fbCfg, kv, allowlist, seedTeams, { ...actor, role: coachUpdates.role }, { force: true }).catch(() => null);
        return jsonRes({
          ok: true,
          role: "coach",
          profile: { name, firstName, lastName, role: "coach", club, teamId: team.id, teamName: team.name, joinCode },
          team,
          shareUrl: `https://iq.gowaterpolo.com/?join=${encodeURIComponent(joinCode)}`
        }, 201);
      } else {
        const joinCode = String(body.joinCode || "").trim().toUpperCase();
        const team = joinCode
          ? teams.find(t => String(t.joinCode || "").toUpperCase() === joinCode)
          : teams[0];
        if (joinCode && !team) {
          return jsonRes({ error: `Team code "${joinCode}" not found. Double-check with your coach.` }, 404);
        }
        const capNum = String(body.capNum || body.cap || "").trim() || String((team?.players?.length || 0) + 2);
        const position = String(body.position || "Attacker / Driver").trim();
        const handedness = body.handedness === "left" ? "left" : "right";
        const playerObj = {
          id: `pl-${Date.now()}`,
          uid: actor.uid,
          name,
          firstName,
          lastName,
          capNum,
          cap: capNum,
          position,
          handedness,
          iqRating: curUser.iqRating || 1240,
          accuracy: curUser.accuracy || 80,
          avgRtMs: curUser.avgRtMs || 1650,
          totalAttempts: curUser.totalAttempts || 1,
          joinedAt: Date.now()
        };
        if (team) {
          if (!Array.isArray(team.players)) team.players = [];
          team.players = [...team.players.filter(p => p.uid !== actor.uid), playerObj];
          team.memberUids = Array.from(new Set([...(Array.isArray(team.memberUids) ? team.memberUids : []), actor.uid]));
          await persistTeamUpdate(env, fbCfg, kv, team, teams);
        }
        const nextTeamIds = team ? Array.from(new Set([...(curUser.teamIds || []), team.id])) : (curUser.teamIds || []);
        const playerUpdates = {
          name,
          firstName,
          lastName,
          role: actor.isAdmin ? "admin" : "player",
          capNum,
          cap: capNum,
          position,
          handedness,
          activeTeamId: team?.id || null,
          teamIds: nextTeamIds
        };
        const userUpsertRes = await upsertUserInFirestore(
          actor.uid,
          playerUpdates,
          fbCfg,
          "",
          { mergeFields: ["name", "firstName", "lastName", "role", "capNum", "cap", "position", "handedness", "activeTeamId", "teamIds"] }
        );
        if (!userUpsertRes?.synced) {
          await kvPut(env, `user:${actor.uid}`, { ...curUser, ...playerUpdates, uid: actor.uid });
        }
        invalidateCache(`user:${actor.uid}`);
        invalidateCache("betaTeam:");
        const allowlist = await getEffectiveAllowlist(env, fbCfg);
        await ensureBetaTestersTeamSynced(env, fbCfg, kv, allowlist, seedTeams, { ...actor, role: playerUpdates.role }, { force: true }).catch(() => null);
        return jsonRes({
          ok: true,
          role: "player",
          profile: { ...playerObj, role: "player", teamId: team?.id || null, teamName: team?.name || "Solo Athlete", joinCode: team?.joinCode || "" },
          team: team ? { id: team.id, name: team.name, joinCode: team.joinCode } : null
        }, 201);
      }
    }

    // ---------- COACH TEAMS & ROSTERS ----------
    if (p === "/api/coach/teams" && request.method === "GET") {
      const [, allowlist, userMap] = await Promise.all([
        loadUserProfile(env, fbCfg, kv, actor, seedProfile),
        getEffectiveAllowlist(env, fbCfg),
        loadUsersLookupMap(env, fbCfg, kv)
      ]);
      await ensureBetaTestersTeamSynced(env, fbCfg, kv, allowlist, seedTeams, actor).catch(() => null);
      const teams = await loadAccessibleTeams(env, fbCfg, kv, actor, seedTeams);
      return jsonRes({ teams: decorateTeamsForApi(teams, allowlist, userMap) });
    }

    if (p === "/api/coach/teams" && request.method === "POST") {
      const body = await readJson(request);
      const name = String(body.name || "").trim();
      if (!name) return jsonRes({ error: "Squad name is required." }, 400);
      const curUser = await loadUserProfile(env, fbCfg, kv, actor, seedProfile);
      const teams = await loadAllTeams(env, fbCfg, kv, seedTeams);
      const { ageGroup, division, playersPerSide } = parseLegacyTeamMetadata({
        ageGroup: body.ageGroup,
        division: body.division || body.gender,
        level: body.level,
        playersPerSide: body.playersPerSide
      });
      const team = {
        id: `team-${Date.now()}`,
        name,
        club: String(body.club || "goWaterPolo Club").trim(),
        ageGroup,
        division,
        level: String(body.level || "Club").trim(),
        playersPerSide,
        joinCode: makeJoinCode(name),
        coachUid: actor.uid,
        coachName: curUser.name || "Coach",
        assistantCoachUids: [],
        memberUids: [actor.uid],
        players: [],
        createdAt: Date.now()
      };
      teams.push(team);
      const nextTeamIds = Array.from(new Set([...(curUser.teamIds || []), team.id]));
      const [, userUpsertRes] = await Promise.all([
        persistTeamUpdate(env, fbCfg, kv, team, teams),
        upsertUserInFirestore(actor.uid, { activeTeamId: team.id, teamIds: nextTeamIds }, fbCfg, "", { mergeFields: ["activeTeamId", "teamIds"] })
      ]);
      if (!userUpsertRes?.synced) {
        await kvPut(env, `user:${actor.uid}`, { ...curUser, activeTeamId: team.id, teamIds: nextTeamIds, uid: actor.uid });
      }
      invalidateCache(`user:${actor.uid}`);
      return jsonRes({ ok: true, team }, 201);
    }

    const teamPatchMatch = p.match(/^\/api\/coach\/teams\/([^/]+)$/);
    if (teamPatchMatch && request.method === "PATCH") {
      const teamId = decodeURIComponent(teamPatchMatch[1]);
      const body = await readJson(request);
      const teams = await loadAllTeams(env, fbCfg, kv, seedTeams);
      const team = teams.find(t => t.id === teamId);
      if (!team) return jsonRes({ error: "Team not found." }, 404);
      if (!isActorTeamCoach(team, actor)) return jsonRes({ error: "Coach access required for this team." }, 403);
      if (typeof body.name === "string" && body.name.trim()) team.name = body.name.trim();
      if (typeof body.level === "string" && body.level.trim()) team.level = body.level.trim();
      if (body.ageGroup !== undefined) {
        team.ageGroup = normalizeAgeGroup(body.ageGroup);
      }
      if (body.division !== undefined || body.gender !== undefined) {
        team.division = normalizeDivision(body.division !== undefined ? body.division : body.gender);
      }
      if (body.playersPerSide !== undefined) {
        team.playersPerSide = normalizePlayersPerSide(body.playersPerSide, team.ageGroup);
      } else if (body.ageGroup !== undefined && team.playersPerSide === undefined) {
        team.playersPerSide = normalizePlayersPerSide(undefined, team.ageGroup);
      }
      await persistTeamUpdate(env, fbCfg, kv, team, teams);
      return jsonRes({ ok: true, team });
    }

    const teamPlayersAddMatch = p.match(/^\/api\/coach\/teams\/([^/]+)\/players$/);
    if (teamPlayersAddMatch && request.method === "POST") {
      const teamId = decodeURIComponent(teamPlayersAddMatch[1]);
      const body = await readJson(request);
      const { firstName, lastName, name } = normalizeSplitNameFields(body);
      if (!name) return jsonRes({ error: "Player name is required." }, 400);
      const teams = await loadAllTeams(env, fbCfg, kv, seedTeams);
      const team = teams.find(t => t.id === teamId);
      if (!team) return jsonRes({ error: "Team not found." }, 404);
      if (!isActorTeamCoach(team, actor)) return jsonRes({ error: "Coach access required for this team." }, 403);
      const capNum = String(body.capNum || body.cap || "7").trim();
      const player = {
        id: `pl-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        name,
        firstName,
        lastName,
        capNum,
        cap: capNum,
        position: String(body.position || "Driver").trim(),
        handedness: body.handedness === "left" ? "left" : "right",
        iqRating: 1240,
        accuracy: 78,
        avgRtMs: 1650,
        totalAttempts: 10
      };
      if (!Array.isArray(team.players)) team.players = [];
      team.players.push(player);
      await persistTeamUpdate(env, fbCfg, kv, team, teams);
      return jsonRes({ ok: true, player, team }, 201);
    }

    const teamPlayerModMatch = p.match(/^\/api\/coach\/teams\/([^/]+)\/players\/([^/]+)$/);
    if (teamPlayerModMatch) {
      const teamId = decodeURIComponent(teamPlayerModMatch[1]);
      const playerId = decodeURIComponent(teamPlayerModMatch[2]);
      const teams = await loadAllTeams(env, fbCfg, kv, seedTeams);
      const team = teams.find(t => t.id === teamId);
      if (!team) return jsonRes({ error: "Team not found." }, 404);
      if (!isActorTeamCoach(team, actor)) return jsonRes({ error: "Coach access required for this team." }, 403);

      if (request.method === "PATCH") {
        const body = await readJson(request);
        const pl = (team.players || []).find(x => x.id === playerId);
        if (!pl) return jsonRes({ error: "Player not found." }, 404);
        if (body.firstName !== undefined || body.lastName !== undefined || body.name !== undefined) {
          const resolvedNames = normalizeSplitNameFields(body, pl);
          pl.name = resolvedNames.name;
          pl.firstName = resolvedNames.firstName;
          pl.lastName = resolvedNames.lastName;
        }
        if (body.capNum !== undefined || body.cap !== undefined) {
          const c = String(body.capNum ?? body.cap ?? "").trim();
          if (c) { pl.capNum = c; pl.cap = c; }
        }
        if (typeof body.position === "string" && body.position.trim()) pl.position = body.position.trim();
        if (body.handedness === "left" || body.handedness === "right") pl.handedness = body.handedness;
        await persistTeamUpdate(env, fbCfg, kv, team, teams);
        return jsonRes({ ok: true, player: pl, team });
      }

      if (request.method === "DELETE") {
        const removedPlayer = (team.players || []).find(x => x.id === playerId);
        team.players = (team.players || []).filter(x => x.id !== playerId);
        const removedUid = String(removedPlayer?.uid || "").trim();
        const stillCoach =
          Boolean(removedUid) &&
          (team.coachUid === removedUid ||
            (Array.isArray(team.assistantCoachUids) && team.assistantCoachUids.includes(removedUid)));
        if (removedUid && !stillCoach && Array.isArray(team.memberUids)) {
          team.memberUids = team.memberUids.filter(u => u !== removedUid);
        }
        await persistTeamUpdate(env, fbCfg, kv, team, teams);

        if (removedUid && !stillCoach) {
          const [fsRemovedUser, kvRemovedUser] = await Promise.all([
            getUserFromFirestore(removedUid, fbCfg),
            kv.kvGetOptional(env, `user:${removedUid}`)
          ]);
          const targetUser = fsRemovedUser || kvRemovedUser;
          if (targetUser) {
            const nextTeamIds = Array.isArray(targetUser.teamIds)
              ? targetUser.teamIds.filter(tid => tid && tid !== teamId)
              : [];
            const nextActiveTeamId = targetUser.activeTeamId === teamId ? (nextTeamIds[0] || null) : targetUser.activeTeamId;
            const nextLegacyTeamId = targetUser.teamId === teamId ? (nextTeamIds[0] || null) : targetUser.teamId;
            const userPatch = {
              teamIds: nextTeamIds,
              activeTeamId: nextActiveTeamId ?? null,
              teamId: nextLegacyTeamId ?? null
            };
            const upsertRes = await upsertUserInFirestore(
              removedUid,
              userPatch,
              fbCfg,
              "",
              { mergeFields: ["teamIds", "activeTeamId", "teamId"] }
            );
            if (!upsertRes?.synced) {
              await kvPut(env, `user:${removedUid}`, {
                ...targetUser,
                ...userPatch,
                uid: removedUid,
                updatedAt: Date.now()
              });
            }
          }
          invalidateCache(`user:${removedUid}`);
        }
        invalidateCache("playbook:");
        return jsonRes({ ok: true, team, removedUid: removedUid || null });
      }
    }

    const teamCoachesMatch = p.match(/^\/api\/coach\/teams\/([^/]+)\/coaches$/);
    if (teamCoachesMatch && request.method === "POST") {
      const teamId = decodeURIComponent(teamCoachesMatch[1]);
      const body = await readJson(request);
      const rawEmail = String(body.email || "").trim().toLowerCase();
      const rawUid = String(body.uid || "").trim();
      if (!rawEmail && !rawUid) {
        return jsonRes({ error: "Co-coach email address or user UID is required." }, 400);
      }
      const [teams, userMap, curProf] = await Promise.all([
        loadAllTeams(env, fbCfg, kv, seedTeams),
        loadUsersLookupMap(env, fbCfg, kv),
        loadUserProfile(env, fbCfg, kv, actor, seedProfile)
      ]);
      const team = teams.find((t) => t.id === teamId);
      if (!team) return jsonRes({ error: "Team not found." }, 404);
      if (!actor.isAdmin && team.coachUid !== actor.uid) {
        return jsonRes({ error: "Only the Head Coach or an admin can add co-coaches." }, 403);
      }
      let targetUser = rawUid ? userMap.get(rawUid) : null;
      if (!targetUser && rawEmail) {
        for (const u of userMap.values()) {
          if (String(u?.email || "").trim().toLowerCase() === rawEmail) {
            targetUser = u;
            break;
          }
        }
      }
      if (!targetUser?.uid) {
        return jsonRes(
          { error: `No signed-in account found for ${rawEmail || rawUid}. Ask them to sign in once at iq.gowaterpolo.com first.` },
          404
        );
      }
      const targetUid = String(targetUser.uid).trim();
      if (targetUid === team.coachUid) {
        return jsonRes({ error: "That user is already the Head Coach of this squad." }, 400);
      }
      const prevAsst = Array.isArray(team.assistantCoachUids) ? team.assistantCoachUids : [];
      if (prevAsst.length >= 20 && !prevAsst.includes(targetUid)) {
        return jsonRes({ error: "Maximum of 20 assistant coaches reached for this squad." }, 400);
      }
      team.assistantCoachUids = Array.from(new Set([...prevAsst, targetUid]));
      team.memberUids = Array.from(new Set([...(Array.isArray(team.memberUids) ? team.memberUids : []), targetUid]));
      await persistTeamUpdate(env, fbCfg, kv, team, teams);

      const nextTeamIds = Array.from(new Set([...(Array.isArray(targetUser.teamIds) ? targetUser.teamIds : []), team.id]));
      const upsertRes = await upsertUserInFirestore(
        targetUid,
        { teamIds: nextTeamIds },
        fbCfg,
        "",
        { mergeFields: ["teamIds"] }
      );
      if (!upsertRes?.synced) {
        await kvPut(env, `user:${targetUid}`, { ...targetUser, teamIds: nextTeamIds, uid: targetUid, updatedAt: Date.now() });
      }
      invalidateCache(`user:${targetUid}`);
      invalidateCache("playbook:");

      await emitNotificationsForUsers(env, fbCfg, kv, [
        {
          recipientUid: targetUid,
          senderUid: actor.uid,
          senderName: curProf?.name || "Coach",
          senderRole: "coach",
          teamId: team.id,
          type: "playbook_shared",
          title: `Added as co-coach on ${team.name}`,
          body: `${curProf?.name || "Head Coach"} granted you co-coach access to ${team.name}'s roster, plays, and team comms.`,
          targetKind: "team",
          targetId: team.id
        }
      ]);

      const [decorated] = decorateTeamsForApi([team], null, userMap);
      return jsonRes({ ok: true, team: decorated });
    }

    const teamCoachDeleteMatch = p.match(/^\/api\/coach\/teams\/([^/]+)\/coaches\/([^/]+)$/);
    if (teamCoachDeleteMatch && request.method === "DELETE") {
      const teamId = decodeURIComponent(teamCoachDeleteMatch[1]);
      const coachUid = decodeURIComponent(teamCoachDeleteMatch[2]);
      const [teams, userMap] = await Promise.all([
        loadAllTeams(env, fbCfg, kv, seedTeams),
        loadUsersLookupMap(env, fbCfg, kv)
      ]);
      const team = teams.find((t) => t.id === teamId);
      if (!team) return jsonRes({ error: "Team not found." }, 404);
      if (!actor.isAdmin && team.coachUid !== actor.uid && actor.uid !== coachUid) {
        return jsonRes({ error: "Only the Head Coach or admin can remove co-coaches." }, 403);
      }
      team.assistantCoachUids = (Array.isArray(team.assistantCoachUids) ? team.assistantCoachUids : []).filter(
        (u) => u && u !== coachUid
      );
      const stillPlayer = (team.players || []).some((pl) => pl && pl.uid === coachUid);
      if (!stillPlayer && team.coachUid !== coachUid && Array.isArray(team.memberUids)) {
        team.memberUids = team.memberUids.filter((u) => u !== coachUid);
      }
      await persistTeamUpdate(env, fbCfg, kv, team, teams);

      if (!stillPlayer && team.coachUid !== coachUid) {
        const targetUser = userMap.get(coachUid) || (await getUserFromFirestore(coachUid, fbCfg)) || (await kv.kvGetOptional(env, `user:${coachUid}`));
        if (targetUser) {
          const nextTeamIds = Array.isArray(targetUser.teamIds) ? targetUser.teamIds.filter((tid) => tid && tid !== teamId) : [];
          const nextActiveTeamId = targetUser.activeTeamId === teamId ? (nextTeamIds[0] || null) : targetUser.activeTeamId;
          const patch = { teamIds: nextTeamIds, activeTeamId: nextActiveTeamId ?? null };
          const upsertRes = await upsertUserInFirestore(coachUid, patch, fbCfg, "", { mergeFields: ["teamIds", "activeTeamId"] });
          if (!upsertRes?.synced) {
            await kvPut(env, `user:${coachUid}`, { ...targetUser, ...patch, uid: coachUid, updatedAt: Date.now() });
          }
        }
      }
      invalidateCache(`user:${coachUid}`);
      invalidateCache("playbook:");
      const [decorated] = decorateTeamsForApi([team], null, userMap);
      return jsonRes({ ok: true, team: decorated, removedCoachUid: coachUid });
    }

    // ---------- LEADERBOARD ----------
    if (p === "/api/leaderboard" && request.method === "GET") {
      const category = url.searchParams.get("category") || "all";
      const scope = url.searchParams.get("scope") || "team";
      const lb = await getLeaderboardData(env, fbCfg, kv, actor, { category, scope }, seedTeams, seedProfile);
      return jsonRes(lb);
    }

    // ---------- AVATAR MEDIA STORAGE & PROFILE ----------
    if (p === "/api/media/avatar" && request.method === "POST") {
      const body = await readJson(request);
      const dataUrl = String(body.dataUrl || "");
      const m = dataUrl.match(/^data:image\/(jpeg|jpg|png|webp);base64,(.+)$/i);
      if (!m) return jsonRes({ error: "Invalid image format. Use JPEG, PNG, or WebP." }, 400);
      const mime = m[1].toLowerCase() === "png" ? "image/png" : m[1].toLowerCase() === "webp" ? "image/webp" : "image/jpeg";
      const id = `av-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      await Promise.all([
        saveAvatarToFirestore({ id, ownerUid: actor.uid, mime, base64: m[2] }, fbCfg),
        kvPut(env, `avatar:${id}`, { mime, base64: m[2] })
      ]);
      return jsonRes({ ok: true, avatarUrl: `/api/media/avatar/${id}` });
    }

    const avatarGetMatch = p.match(/^\/api\/media\/avatar\/([^/]+)$/);
    if (avatarGetMatch && request.method === "GET") {
      const id = decodeURIComponent(avatarGetMatch[1]);
      let rec = await kvGet(env, `avatar:${id}`, null);
      if (!rec?.base64) {
        const fsAv = await getAvatarFromFirestore(id, fbCfg);
        if (fsAv?.base64) {
          rec = { mime: fsAv.mime || "image/jpeg", base64: fsAv.base64 };
          await kvPut(env, `avatar:${id}`, rec);
        }
      }
      if (!rec?.base64) return new Response("Not found", { status: 404 });
      const binStr = atob(rec.base64);
      const bytes = new Uint8Array(binStr.length);
      for (let i = 0; i < binStr.length; i++) bytes[i] = binStr.charCodeAt(i);
      return new Response(bytes, {
        status: 200,
        headers: {
          "Content-Type": rec.mime || "image/jpeg",
          "Cache-Control": "public, max-age=31536000",
          ...CORS_HEADERS
        }
      });
    }

    // ---------- CLOUD-SAVED SHAREABLE COACH VOICE NOTES (R2 + FIRESTORE + KV) ----------
    if (p === "/api/voice-notes" && request.method === "POST") {
      const ct = String(request.headers.get("Content-Type") || "").toLowerCase();
      let targetType = "";
      let targetId = "";
      let videoId = "";
      let threadId = "";
      let rawMime = "";
      let rawDuration = 0;
      let bytes = null;

      if (ct.includes("multipart/form-data")) {
        let form;
        try {
          form = await request.formData();
        } catch {
          return jsonRes({ error: "Invalid multipart/form-data payload." }, 400);
        }
        const file = form.get("file");
        targetType = String(form.get("targetType") || "").trim().toLowerCase();
        targetId = String(form.get("targetId") || "").trim();
        videoId = String(form.get("videoId") || "").trim();
        threadId = String(form.get("threadId") || "").trim();
        rawDuration = form.get("durationSec");
        if (!file || typeof file.arrayBuffer !== "function") {
          return jsonRes({ error: "Audio file is required." }, 400);
        }
        rawMime = String(
          form.get("mimeType") ||
            (file.type && file.type !== "application/octet-stream" ? file.type : "") ||
            file.type ||
            ""
        ).trim();
        if (Number(file.size) > MAX_VOICE_NOTE_BYTES) {
          return jsonRes({ error: "Voice note exceeds 5 MB limit." }, 413);
        }
        bytes = new Uint8Array(await file.arrayBuffer());
      } else {
        const body = await readJson(request);
        targetType = String(body.targetType || "").trim().toLowerCase();
        targetId = String(body.targetId || "").trim();
        videoId = String(body.videoId || "").trim();
        threadId = String(body.threadId || "").trim();
        rawDuration = body.durationSec;
        let rawB64 = typeof body.audioBase64 === "string" ? body.audioBase64.trim() : "";
        let dataUrlMime = "";
        if (rawB64.startsWith("data:")) {
          const commaIdx = rawB64.indexOf(",");
          if (commaIdx > 0) {
            dataUrlMime = rawB64.slice(5, commaIdx).replace(/;base64$/i, "").trim();
            rawB64 = rawB64.slice(commaIdx + 1).trim();
          }
        }
        rawMime = String(body.mimeType || dataUrlMime || "").trim();
        rawB64 = rawB64.replace(/\s+/g, "");
        if (!rawB64) {
          return jsonRes({ error: "audioBase64 or file is required." }, 400);
        }
        const estimatedBytes = Math.floor((rawB64.length * 3) / 4);
        if (estimatedBytes > MAX_VOICE_NOTE_BYTES + 4) {
          return jsonRes({ error: "Voice note exceeds 5 MB limit." }, 413);
        }
        try {
          bytes = base64ToBytes(rawB64);
        } catch {
          return jsonRes({ error: "Invalid base64 audio payload." }, 400);
        }
      }

      if (targetType !== "play" && targetType !== "clip" && targetType !== "message") {
        return jsonRes({ error: 'targetType must be "play", "clip", or "message".' }, 400);
      }
      if (!targetId) {
        return jsonRes({ error: "targetId is required." }, 400);
      }

      const parsedMime = parseVoiceNoteMime(rawMime);
      if (!parsedMime) {
        return jsonRes({ error: "Unsupported audio MIME type." }, 400);
      }
      if (!bytes || bytes.byteLength === 0) {
        return jsonRes({ error: "Audio payload cannot be empty." }, 400);
      }
      if (bytes.byteLength > MAX_VOICE_NOTE_BYTES) {
        return jsonRes({ error: "Voice note exceeds 5 MB limit." }, 413);
      }
      if (!env.FILM_MEDIA && !isLocalTestEnv) {
        return jsonRes({ error: "R2 storage binding (FILM_MEDIA) is not configured." }, 500);
      }

      const { teamIds, userProf, teams } = await loadActorTeamContext(env, fbCfg, kv, actor);
      const isCoachOrAdmin = Boolean(
        actor.isAdmin ||
          actor.role === "admin" ||
          actor.role === "coach" ||
          userProf?.role === "coach" ||
          userProf?.role === "admin" ||
          teams.some((t) => isActorTeamCoach(t, actor))
      );

      if (targetType === "message") {
        if (threadId) {
          const allThreads = await loadAllTeamThreads(env, fbCfg, kv);
          const th = allThreads.find((t) => t.id === threadId);
          if (th && !canActorAccessTeamThread(th, actor, teams)) {
            return jsonRes({ error: "Access denied for this message thread." }, 403);
          }
        }
      } else if (targetType === "clip" && videoId) {
        const meta = await loadFilmCatalogEntryById(env, fbCfg, kv, videoId);
        if (meta && !canActorAccessFilm(actor, meta, teamIds)) {
          return jsonRes({ error: "Access denied for this film." }, 403);
        }
        if (!isCoachOrAdmin) {
          const tl = await loadTimelineByVideo(env, fbCfg, kv, videoId);
          const clipMatch = Array.isArray(tl?.keyframes)
            ? tl.keyframes.find((k) => k && k.id === targetId)
            : null;
          const ownsClip = Boolean(clipMatch?.authorUid && clipMatch.authorUid === actor.uid);
          const managesFilm = Boolean(meta && canActorManageFilm(actor, meta));
          if (!ownsClip && !managesFilm) {
            return jsonRes({ error: "Coach or clip author access required to save voice notes." }, 403);
          }
        }
      } else if (!isCoachOrAdmin) {
        if (targetType === "play") {
          const pb = await loadPlaybookForActor(env, fbCfg, kv, actor, "", seedTeams, seedProfile);
          const playMatch = (pb?.plays || []).find((pl) => pl && pl.id === targetId);
          const ownsPrivatePlay = Boolean(
            playMatch && playMatch.visibility === "private" && playMatch.coachUid === actor.uid
          );
          if (!ownsPrivatePlay) {
            return jsonRes({ error: "Coach access required to save voice notes on team plays." }, 403);
          }
        } else {
          return jsonRes({ error: "Coach access required to save voice notes." }, 403);
        }
      }

      const prev = await loadVoiceNoteByTarget(env, fbCfg, kv, targetType, targetId);
      const noteId = `vn-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
      const safeTargetId = sanitizeVoiceTargetId(targetId);
      const r2Key = `voice-notes/${targetType}/${safeTargetId}/${noteId}.${parsedMime.ext}`;

      if (prev) {
        const cleanups = [];
        if (env.FILM_MEDIA && prev.r2Key) {
          cleanups.push(env.FILM_MEDIA.delete(prev.r2Key));
        }
        if (prev.id && prev.id !== noteId) {
          cleanups.push(kvDelete(env, voiceNoteIdKvKey(prev.id)));
          cleanups.push(kvDelete(env, voiceNoteAudioKvKey(prev.id)));
        }
        await Promise.allSettled(cleanups);
      }

      if (env.FILM_MEDIA) {
        await env.FILM_MEDIA.put(r2Key, bytes, {
          httpMetadata: { contentType: parsedMime.storedMimeType }
        });
      } else {
        await kvPut(env, voiceNoteAudioKvKey(noteId), {
          mimeType: parsedMime.storedMimeType,
          base64: bytesToBase64(bytes)
        });
      }

      const parsedDur = Number(rawDuration);
      const durationSec = Number.isFinite(parsedDur) && parsedDur >= 0 ? Math.round(parsedDur * 100) / 100 : 0;
      const authorName = String(
        userProf?.name ||
          (actor.email && actor.email !== "app-device" ? actor.email : "") ||
          (isCoachOrAdmin ? "Coach" : "Player")
      ).trim();

      const record = {
        id: noteId,
        targetType,
        targetId,
        ...(videoId ? { videoId } : {}),
        ...(threadId ? { threadId } : {}),
        mimeType: parsedMime.storedMimeType,
        durationSec,
        sizeBytes: bytes.byteLength,
        authorName,
        authorUid: actor.uid,
        r2Key,
        updatedAt: Date.now()
      };
      await saveVoiceNoteRecord(env, fbCfg, kv, record);
      const audioUrl = await buildSignedVoiceAudioUrl(noteId, 21600, signingSecret);
      return jsonRes({ voiceNote: sanitizeVoiceNoteForApi(record, audioUrl) }, 200);
    }

    if (p === "/api/voice-notes" && request.method === "GET") {
      const targetType = String(url.searchParams.get("targetType") || "").trim().toLowerCase();
      const targetId = String(url.searchParams.get("targetId") || "").trim();
      if (targetType !== "play" && targetType !== "clip" && targetType !== "message") {
        return jsonRes({ error: 'targetType must be "play", "clip", or "message".' }, 400);
      }
      if (!targetId) {
        return jsonRes({ error: "targetId is required." }, 400);
      }
      const note = await loadVoiceNoteByTarget(env, fbCfg, kv, targetType, targetId);
      if (!note) {
        return jsonRes({ voiceNote: null });
      }
      if (note.targetType === "message" && note.threadId && !actor.isAdmin && note.authorUid !== actor.uid) {
        const [{ teams }, allThreads] = await Promise.all([
          loadActorTeamContext(env, fbCfg, kv, actor),
          loadAllTeamThreads(env, fbCfg, kv)
        ]);
        const th = allThreads.find((t) => t.id === note.threadId);
        if (th && !canActorAccessTeamThread(th, actor, teams)) {
          return jsonRes({ error: "Access denied for this voice note." }, 403);
        }
      } else if (note.targetType === "clip" && note.videoId) {
        const [meta, { teamIds }] = await Promise.all([
          loadFilmCatalogEntryById(env, fbCfg, kv, note.videoId),
          loadActorTeamContext(env, fbCfg, kv, actor)
        ]);
        if (meta && !canActorAccessFilm(actor, meta, teamIds)) {
          return jsonRes({ error: "Access denied for this voice note." }, 403);
        }
      } else if (note.targetType === "play" && !actor.isAdmin && note.authorUid !== actor.uid) {
        const [fsPlays, kvPlays] = await Promise.all([
          listPlaybookPlaysFromFirestore(fbCfg),
          kvGet(env, "playbookCustomPlays", () => [])
        ]);
        const customSource = Array.isArray(fsPlays) && fsPlays.length
          ? fsPlays
          : (Array.isArray(kvPlays) ? kvPlays.filter(x => x && (x.isCoachCustom || x.isStandard === false)) : []);
        const customPlay = customSource.find(pl => pl && pl.id === note.targetId);
        if (customPlay) {
          const pb = await loadPlaybookForActor(env, fbCfg, kv, actor, "", seedTeams, seedProfile);
          const canSeePlay = (pb?.plays || []).some(pl => pl && pl.id === note.targetId);
          if (!canSeePlay) {
            return jsonRes({ error: "Access denied for this voice note." }, 403);
          }
        }
      }
      const audioUrl = await buildSignedVoiceAudioUrl(note.id, 21600, signingSecret);
      return jsonRes({ voiceNote: sanitizeVoiceNoteForApi(note, audioUrl) });
    }

    const voiceDeleteMatch = p.match(/^\/api\/voice-notes\/([^/]+)$/);
    if (voiceDeleteMatch && request.method === "DELETE") {
      const noteId = decodeURIComponent(voiceDeleteMatch[1] || "").trim();
      if (!noteId) {
        return jsonRes({ error: "Voice note id is required." }, 400);
      }
      const note = await loadVoiceNoteById(env, fbCfg, kv, noteId);
      if (!note) {
        return jsonRes({ error: "Voice note not found." }, 404);
      }
      const { userProf, teams } = await loadActorTeamContext(env, fbCfg, kv, actor);
      const isCoachOrAdmin = Boolean(
        actor.isAdmin ||
          actor.role === "admin" ||
          actor.role === "coach" ||
          userProf?.role === "coach" ||
          userProf?.role === "admin" ||
          teams.some((t) => isActorTeamCoach(t, actor))
      );
      if (note.authorUid !== actor.uid && !isCoachOrAdmin) {
        return jsonRes({ error: "Only the author, a coach, or an admin can delete this voice note." }, 403);
      }
      if (env.FILM_MEDIA && note.r2Key) {
        await Promise.allSettled([env.FILM_MEDIA.delete(note.r2Key)]);
      }
      await deleteVoiceNoteRecord(env, fbCfg, kv, note);
      return jsonRes({ ok: true, id: noteId });
    }

    if (p === "/api/profile" && request.method === "GET") {
      const profile = await loadUserProfile(env, fbCfg, kv, actor, seedProfile);
      return jsonRes({ profile });
    }

    if (p === "/api/profile" && request.method === "PATCH") {
      const body = await readJson(request);
      const next = await saveUserProfile(env, fbCfg, kv, actor, body, seedTeams, seedProfile);
      return jsonRes({ ok: true, profile: next });
    }

    // ---------- COACH DRAFTS (COACH PRIVATE) ----------
    if (p === "/api/coach/drafts" && request.method === "GET") {
      const drafts = await getCached(`drafts:${actor.uid}`, 60_000, async () => {
        const fsDrafts = await listCoachDraftsFromFirestore(actor.uid, fbCfg);
        if (Array.isArray(fsDrafts)) return fsDrafts;
        const list = await kvGet(env, "coachDrafts", () => []);
        const filtered = list.filter(d => (d.ownerUid ? d.ownerUid === actor.uid : actor.uid === DEFAULT_ADMIN_UID));
        return [...filtered].sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
      });
      return jsonRes({ drafts });
    }

    if (p === "/api/coach/drafts" && request.method === "POST") {
      const body = await readJson(request);
      const id = String(body.id || `draft-${Date.now()}`).trim();
      const userProf = await loadUserProfile(env, fbCfg, kv, actor, seedProfile);
      const draft = {
        id,
        type: body.type === "quickboard" ? "quickboard" : "animated",
        title: String(body.title || "Untitled Play Draft").trim(),
        ownerUid: actor.uid,
        ...(body.teamId || userProf.activeTeamId ? { teamId: String(body.teamId || userProf.activeTeamId) } : {}),
        updatedAt: Date.now(),
        payload: body.payload || {}
      };
      await saveCoachDraftToFirestore(draft, "", fbCfg);
      invalidateCache(`drafts:${actor.uid}`);
      return jsonRes({ ok: true, draft });
    }

    if (request.method === "DELETE" && p.startsWith("/api/coach/drafts/")) {
      const id = decodeURIComponent(p.slice("/api/coach/drafts/".length));
      const match = await fsGetDoc("coachDrafts", id, fbCfg);
      if (match && match.ownerUid && match.ownerUid !== actor.uid && !actor.isAdmin) {
        return jsonRes({ error: "Cannot delete another coach's draft." }, 403);
      }
      await deleteCoachDraftFromFirestore(id, fbCfg);
      invalidateCache(`drafts:${actor.uid}`);
      return jsonRes({ ok: true });
    }

    // ---------- 6-TAB TEAM PLAYBOOK HUB ----------
    if (p === "/api/playbook" && request.method === "GET") {
      const teamIdParam = url.searchParams.get("teamId") || "";
      const pb = await loadPlaybookForActor(env, fbCfg, kv, actor, teamIdParam, seedTeams, seedProfile);
      const plays = await hydratePlaysWithVoiceNotes(env, fbCfg, kv, pb.plays, signingSecret);
      return jsonRes({
        teamId: pb.teamId,
        plays,
        collections: pb.collections || [],
        techniques: WATER_POLO_TECHNIQUES,
        situations: TACTICAL_SITUATIONS,
        glossary: pb.glossary,
        gamePlans: pb.gamePlans,
        strategies: pb.strategies,
        studyLog: pb.studyLog
      });
    }

    if (p === "/api/playbook" && request.method === "POST") {
      const body = await readJson(request);
      const [userProf, teams, allTeams] = await Promise.all([
        loadUserProfile(env, fbCfg, kv, actor, seedProfile),
        loadAccessibleTeams(env, fbCfg, kv, actor, seedTeams),
        loadAllTeams(env, fbCfg, kv, seedTeams)
      ]);
      const visibility = body.visibility === "private" ? "private" : "team";
      const explicitTeamId = String(body.teamId || "").trim();
      const targetTeamId = pickTargetTeamId(teams, userProf, explicitTeamId);
      const targetTeam = teams.find(t => t.id === targetTeamId);
      const assignedTeamIds = Array.isArray(body.assignedTeamIds)
        ? Array.from(new Set(body.assignedTeamIds.map((x) => String(x || "").trim()).filter(Boolean)))
        : [];
      const playbookIds = Array.isArray(body.playbookIds)
        ? Array.from(new Set(body.playbookIds.map((x) => String(x || "").trim()).filter(Boolean)))
        : [];

      if (visibility !== "private") {
        if (targetTeam && !isActorTeamCoach(targetTeam, actor) && assignedTeamIds.length === 0) {
          return jsonRes({ error: "Coach access required to publish team plays." }, 403);
        }
        if (assignedTeamIds.length > 0 && !actor.isAdmin) {
          for (const tid of assignedTeamIds) {
            const matchedTeam = allTeams.find((t) => t.id === tid);
            if (matchedTeam && !isActorTeamCoach(matchedTeam, actor)) {
              return jsonRes({ error: "Coach access required to publish team plays." }, 403);
            }
          }
        }
      }

      const playTeamId = explicitTeamId
        ? targetTeamId
        : assignedTeamIds.length > 0
          ? assignedTeamIds[0]
          : (playbookIds.length > 0 && visibility !== "private")
            ? ""
            : targetTeamId;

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
      const filmLink = sanitizePlayFilmLink(body.filmLink);
      const authorRole = body.authorRole === "player" || visibility === "private" ? "player" : "coach";
      const authorName = String(body.authorName || userProf?.name || "").trim();
      const ageGroup = body.ageGroup !== undefined ? normalizeAgeGroup(body.ageGroup) : "";
      const rawPps = Number(body.playersPerSide ?? body.tactical2D?.playersPerSide);
      const playersPerSide = rawPps === 5 || rawPps === 6 || rawPps === 7 ? rawPps : undefined;
      const allowedPlayerUids = cleanUidList(body.allowedPlayerUids);
      const revokedPlayerUids = cleanUidList(body.revokedPlayerUids);
      const newPlay = {
        id: String(body.id || "").trim() || `pb-team-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        teamCallName: String(body.teamCallName || "Team Call").trim(),
        traditionalName: String(body.traditionalName || "Coach Play").trim(),
        category: String(body.category || "6-on-6 Offense").trim(),
        side: body.side === "defense" ? "defense" : "offense",
        ...(ageGroup ? { ageGroup } : {}),
        ...(playersPerSide !== undefined ? { playersPerSide } : {}),
        ...(courtMode ? { courtMode } : {}),
        isStandard: false,
        isCoachCustom: true,
        visibility,
        coachUid: actor.uid,
        ownerUid: actor.uid,
        authorRole,
        authorName,
        teamId: playTeamId,
        assignedTeamIds,
        playbookIds,
        ...(allowedPlayerUids.length ? { allowedPlayerUids } : {}),
        ...(revokedPlayerUids.length ? { revokedPlayerUids } : {}),
        overallDescription: String(body.overallDescription || body.overview || "").trim(),
        overview: String(body.overview || body.overallDescription || "").trim(),
        whenToUse: String(body.whenToUse || "").trim(),
        bestAgainst: String(body.bestAgainst || "").trim(),
        steps: Array.isArray(body.steps) ? body.steps : [],
        ...(stepDescriptions?.length ? { stepDescriptions } : {}),
        ...(filmLink ? { filmLink } : {}),
        tactical2D,
        positionBreakdown: body.positionBreakdown || { offense: [], defense: [] },
        createdAt: Date.now()
      };
      await savePlaybookPlay(env, fbCfg, kv, newPlay);

      const isCoachOrAdmin = Boolean(
        actor.isAdmin ||
        actor.role === "coach" ||
        teams.some((t) => isActorTeamCoach(t, actor)) ||
        allTeams.some((t) => isActorTeamCoach(t, actor))
      );
      const existingCollections = playbookIds.length > 0 && isCoachOrAdmin
        ? await loadPlaybookCollections(env, fbCfg, kv)
        : [];
      const shareTeamIds = new Set([
        ...(playTeamId ? [playTeamId] : []),
        ...assignedTeamIds
      ]);
      if (playbookIds.length > 0 && isCoachOrAdmin) {
        for (const col of existingCollections) {
          if (!col || !playbookIds.includes(col.id)) continue;
          if (!actor.isAdmin && col.coachUid !== actor.uid) continue;
          for (const tid of Array.isArray(col.assignedTeamIds) ? col.assignedTeamIds : []) {
            if (tid) shareTeamIds.add(tid);
          }
          const prevIds = Array.isArray(col.playIds) ? col.playIds : [];
          if (!prevIds.includes(newPlay.id)) {
            await savePlaybookCollection(env, fbCfg, kv, {
              ...col,
              playIds: [...prevIds, newPlay.id],
              updatedAt: Date.now()
            });
          }
        }
      }

      if (visibility !== "private" && isCoachOrAdmin && body.notifyPlayers !== false) {
        const notifyRecipients = new Set();
        let notifyTeamId = playTeamId || "";
        for (const tid of shareTeamIds) {
          const team = allTeams.find((t) => t.id === tid);
          if (!team || (!actor.isAdmin && !isActorTeamCoach(team, actor))) continue;
          if (!notifyTeamId) notifyTeamId = tid;
          for (const rUid of resolveTeamPlayerRecipientUids(team, actor.uid, newPlay)) {
            notifyRecipients.add(rUid);
          }
        }
        if (notifyRecipients.size > 0) {
          await emitNotificationsForUsers(
            env,
            fbCfg,
            kv,
            Array.from(notifyRecipients).map((recipientUid) => ({
              recipientUid,
              senderUid: actor.uid,
              senderName: authorName || userProf?.name || "Coach",
              senderRole: "coach",
              teamId: notifyTeamId,
              type: "play_shared",
              title: `${authorName || "Coach"} shared "${newPlay.teamCallName}"`,
              body: `${newPlay.category}${playbookIds.length ? " · Added to Playbook" : ""}`,
              targetKind: "play",
              targetId: newPlay.id,
              secondaryId: playbookIds[0] || ""
            }))
          );
        }
      }

      invalidateCache("playbook:");
      const play = await hydratePlayWithVoiceNote(env, fbCfg, kv, newPlay, signingSecret);
      return jsonRes({ ok: true, play }, 201);
    }

    if (p === "/api/playbook/collections" && request.method === "POST") {
      const body = await readJson(request);
      const name = String(body.name || "").trim();
      if (!name) return jsonRes({ error: "Playbook name is required." }, 400);
      const [userProf, allTeams, existingCollections] = await Promise.all([
        loadUserProfile(env, fbCfg, kv, actor, seedProfile),
        loadAllTeams(env, fbCfg, kv, seedTeams),
        loadPlaybookCollections(env, fbCfg, kv)
      ]);
      const reqId = String(body.id || "").trim();
      const existing = reqId ? existingCollections.find((c) => c.id === reqId) : null;
      if (existing && !actor.isAdmin && existing.coachUid && existing.coachUid !== actor.uid) {
        return jsonRes({ error: "Only the playbook owner or an admin can update this playbook." }, 403);
      }
      const assignedTeamIds = Array.isArray(body.assignedTeamIds)
        ? Array.from(new Set(body.assignedTeamIds.map((x) => String(x || "").trim()).filter(Boolean)))
        : (Array.isArray(existing?.assignedTeamIds) ? existing.assignedTeamIds : []);
      if (assignedTeamIds.length > 0 && !actor.isAdmin) {
        for (const tid of assignedTeamIds) {
          const matchedTeam = allTeams.find((t) => t.id === tid);
          if (matchedTeam && !isActorTeamCoach(matchedTeam, actor)) {
            return jsonRes({ error: "Coach access required to assign playbook to this team." }, 403);
          }
          if (!matchedTeam && actor.role !== "coach" && !allTeams.some((t) => isActorTeamCoach(t, actor))) {
            return jsonRes({ error: "Coach access required to assign playbook to teams." }, 403);
          }
        }
      }
      const collection = sanitizePlaybookCollection(
        {
          ...(existing || {}),
          ...body,
          name,
          assignedTeamIds,
          ...(body.allowedPlayerUids !== undefined ? { allowedPlayerUids: cleanUidList(body.allowedPlayerUids) } : {}),
          ...(body.revokedPlayerUids !== undefined ? { revokedPlayerUids: cleanUidList(body.revokedPlayerUids) } : {}),
          ...(existing ? { id: existing.id, coachUid: existing.coachUid, createdAt: existing.createdAt } : {})
        },
        actor,
        userProf
      );
      await savePlaybookCollection(env, fbCfg, kv, collection);

      // Notify players when shared with new team(s) or explicitly triggered
      const prevTeamSet = new Set(Array.isArray(existing?.assignedTeamIds) ? existing.assignedTeamIds : []);
      const prevPlayCount = Array.isArray(existing?.playIds) ? existing.playIds.length : 0;
      const nextPlayCount = Array.isArray(collection.playIds) ? collection.playIds.length : 0;
      const addedTeams = assignedTeamIds.filter((tid) => !prevTeamSet.has(tid));
      const notifyTeamIds =
        body.notifyPlayers === false
          ? []
          : addedTeams.length > 0
            ? addedTeams
            : !existing || nextPlayCount > prevPlayCount
              ? assignedTeamIds
              : [];

      if (notifyTeamIds.length > 0) {
        const recipients = new Set();
        for (const tid of notifyTeamIds) {
          const team = allTeams.find((t) => t.id === tid);
          if (!team) continue;
          for (const rUid of resolveTeamPlayerRecipientUids(team, actor.uid, collection)) {
            recipients.add(rUid);
          }
        }
        if (recipients.size > 0) {
          const senderName = String(collection.coachName || userProf?.name || "Coach").trim();
          await emitNotificationsForUsers(
            env,
            fbCfg,
            kv,
            Array.from(recipients).map((recipientUid) => ({
              recipientUid,
              senderUid: actor.uid,
              senderName,
              senderRole: "coach",
              teamId: notifyTeamIds[0] || "",
              type: "playbook_shared",
              title: `${senderName} shared playbook "${collection.name}"`,
              body: `${nextPlayCount} ${nextPlayCount === 1 ? "play" : "plays"}${collection.ageGroup ? ` · ${collection.ageGroup}` : ""}`,
              targetKind: "playbook",
              targetId: collection.id
            }))
          );
        }
      }

      invalidateCache("playbook:");
      const pb = await loadPlaybookForActor(env, fbCfg, kv, actor, "", seedTeams, seedProfile);
      return jsonRes({ ok: true, collection, collections: pb.collections || [] }, existing ? 200 : 201);
    }

    if (request.method === "DELETE" && p.startsWith("/api/playbook/collections/")) {
      const id = decodeURIComponent(p.slice("/api/playbook/collections/".length));
      const existingCollections = await loadPlaybookCollections(env, fbCfg, kv);
      const existing = existingCollections.find((c) => c.id === id);
      if (!existing) return jsonRes({ error: "Playbook collection not found." }, 404);
      if (!actor.isAdmin && existing.coachUid !== actor.uid) {
        return jsonRes({ error: "Only the playbook owner or an admin can delete this playbook." }, 403);
      }
      await deletePlaybookCollection(env, fbCfg, kv, id);
      invalidateCache("playbook:");
      const pb = await loadPlaybookForActor(env, fbCfg, kv, actor, "", seedTeams, seedProfile);
      return jsonRes({ ok: true, collections: pb.collections || [] });
    }

    if (p === "/api/playbook/strategies" && request.method === "POST") {
      const body = await readJson(request);
      const opponentTrait = String(body.opponentTrait || "").trim();
      if (!opponentTrait) return jsonRes({ error: "Opponent trait or look is required." }, 400);
      const [userProf, teams] = await Promise.all([
        loadUserProfile(env, fbCfg, kv, actor, seedProfile),
        loadAccessibleTeams(env, fbCfg, kv, actor, seedTeams)
      ]);
      const targetTeamId = pickTargetTeamId(teams, userProf, body.teamId);
      const targetTeam = teams.find(t => t.id === targetTeamId);
      if (targetTeam && !isActorTeamCoach(targetTeam, actor)) {
        return jsonRes({ error: "Coach access required for team matchup strategies." }, 403);
      }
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
        coachUid: actor.uid,
        createdAt: Date.now()
      };
      await saveTeamSubdocToFirestore(targetTeamId, "matchupStrategies", id, strategy, fbCfg);
      invalidateCache(`playbook:${targetTeamId}:`);
      const pb = await loadPlaybookForActor(env, fbCfg, kv, actor, targetTeamId, seedTeams, seedProfile);
      return jsonRes({ ok: true, strategy, strategies: pb.strategies });
    }

    if (request.method === "DELETE" && p.startsWith("/api/playbook/strategies/")) {
      const id = decodeURIComponent(p.slice("/api/playbook/strategies/".length));
      const [userProf, teams] = await Promise.all([
        loadUserProfile(env, fbCfg, kv, actor, seedProfile),
        loadAccessibleTeams(env, fbCfg, kv, actor, seedTeams)
      ]);
      const targetTeamId = pickTargetTeamId(teams, userProf, url.searchParams.get("teamId") || "");
      await deleteTeamSubdocFromFirestore(targetTeamId, "matchupStrategies", id, fbCfg);
      invalidateCache(`playbook:${targetTeamId}:`);
      const pb = await loadPlaybookForActor(env, fbCfg, kv, actor, targetTeamId, seedTeams, seedProfile);
      return jsonRes({ ok: true, strategies: pb.strategies });
    }

    if (p === "/api/playbook/game-plans" && request.method === "POST") {
      const body = await readJson(request);
      const title = String(body.title || "").trim();
      if (!title) return jsonRes({ error: "Game plan title is required." }, 400);
      const [userProf, teams] = await Promise.all([
        loadUserProfile(env, fbCfg, kv, actor, seedProfile),
        loadAccessibleTeams(env, fbCfg, kv, actor, seedTeams)
      ]);
      const targetTeamId = pickTargetTeamId(teams, userProf, body.teamId);
      const targetTeam = teams.find(t => t.id === targetTeamId);
      if (targetTeam && !isActorTeamCoach(targetTeam, actor)) {
        return jsonRes({ error: "Coach access required for team game plans." }, 403);
      }
      const id = String(body.id || `gp-${Date.now()}`).trim();
      const plan = {
        id,
        title,
        opponent: String(body.opponent || "Upcoming Opponent").trim(),
        dateLabel: String(body.dateLabel || "Weekend Match").trim(),
        notes: String(body.notes || "").trim(),
        playIds: Array.isArray(body.playIds) ? body.playIds.map(String) : [],
        coachUid: actor.uid,
        createdAt: Date.now()
      };
      await saveTeamSubdocToFirestore(targetTeamId, "gamePlans", id, plan, fbCfg);
      invalidateCache(`playbook:${targetTeamId}:`);
      const pb = await loadPlaybookForActor(env, fbCfg, kv, actor, targetTeamId, seedTeams, seedProfile);
      return jsonRes({ ok: true, gamePlan: plan, gamePlans: pb.gamePlans });
    }

    if (request.method === "DELETE" && p.startsWith("/api/playbook/game-plans/")) {
      const id = decodeURIComponent(p.slice("/api/playbook/game-plans/".length));
      const [userProf, teams] = await Promise.all([
        loadUserProfile(env, fbCfg, kv, actor, seedProfile),
        loadAccessibleTeams(env, fbCfg, kv, actor, seedTeams)
      ]);
      const targetTeamId = pickTargetTeamId(teams, userProf, url.searchParams.get("teamId") || "");
      await deleteTeamSubdocFromFirestore(targetTeamId, "gamePlans", id, fbCfg);
      invalidateCache(`playbook:${targetTeamId}:`);
      const pb = await loadPlaybookForActor(env, fbCfg, kv, actor, targetTeamId, seedTeams, seedProfile);
      return jsonRes({ ok: true, gamePlans: pb.gamePlans });
    }

    if (p === "/api/playbook/glossary" && request.method === "POST") {
      const body = await readJson(request);
      const term = String(body.term || "").trim();
      const definition = String(body.definition || "").trim();
      if (!term || !definition) return jsonRes({ error: "Term and definition are required." }, 400);
      const [userProf, teams] = await Promise.all([
        loadUserProfile(env, fbCfg, kv, actor, seedProfile),
        loadAccessibleTeams(env, fbCfg, kv, actor, seedTeams)
      ]);
      const targetTeamId = pickTargetTeamId(teams, userProf, body.teamId);
      const id = String(body.id || `gl-${Date.now()}`).trim();
      const item = { id, term, category: String(body.category || "Team Call").trim(), definition, isCustom: true, coachUid: actor.uid };
      await saveTeamSubdocToFirestore(targetTeamId, "glossary", id, item, fbCfg);
      invalidateCache(`playbook:${targetTeamId}:`);
      const pb = await loadPlaybookForActor(env, fbCfg, kv, actor, targetTeamId, seedTeams, seedProfile);
      return jsonRes({ ok: true, item, glossary: pb.glossary });
    }

    if (request.method === "DELETE" && p.startsWith("/api/playbook/glossary/")) {
      const id = decodeURIComponent(p.slice("/api/playbook/glossary/".length));
      const [userProf, teams] = await Promise.all([
        loadUserProfile(env, fbCfg, kv, actor, seedProfile),
        loadAccessibleTeams(env, fbCfg, kv, actor, seedTeams)
      ]);
      const targetTeamId = pickTargetTeamId(teams, userProf, url.searchParams.get("teamId") || "");
      await deleteTeamSubdocFromFirestore(targetTeamId, "glossary", id, fbCfg);
      invalidateCache(`playbook:${targetTeamId}:`);
      const pb = await loadPlaybookForActor(env, fbCfg, kv, actor, targetTeamId, seedTeams, seedProfile);
      return jsonRes({ ok: true, glossary: pb.glossary });
    }

    const pbStudyMatch = p.match(/^\/api\/playbook\/([^/]+)\/study$/);
    if (request.method === "POST" && pbStudyMatch) {
      const playId = decodeURIComponent(pbStudyMatch[1]);
      const body = await readJson(request);
      const [userProf, teams] = await Promise.all([
        loadUserProfile(env, fbCfg, kv, actor, seedProfile),
        loadAccessibleTeams(env, fbCfg, kv, actor, seedTeams)
      ]);
      const targetTeamId = pickTargetTeamId(teams, userProf, body.teamId);
      const playerName = String(body.playerName || userProf.name || "Player").trim();
      const capNum = String(body.capNum || userProf.capNum || "7").trim();
      const pb = await loadPlaybookForActor(env, fbCfg, kv, actor, targetTeamId, seedTeams, seedProfile);
      const list = Array.isArray(pb.studyLog?.[playId]) ? [...pb.studyLog[playId]] : [];
      const existingIdx = list.findIndex(e => (e.uid && e.uid === actor.uid) || String(e.playerName || "").toLowerCase() === playerName.toLowerCase());
      const entry = {
        uid: actor.uid,
        playerName,
        capNum,
        quizPassed: Boolean(body.quizPassed) || (existingIdx >= 0 && Boolean(list[existingIdx].quizPassed)),
        studiedAt: Date.now()
      };
      if (existingIdx >= 0) list[existingIdx] = entry;
      else list.push(entry);
      await saveTeamSubdocToFirestore(targetTeamId, "studyLogs", playId, { playId, uid: actor.uid, entries: list }, fbCfg);
      invalidateCache(`playbook:${targetTeamId}:`);
      return jsonRes({ ok: true, playId, count: list.length, entries: list });
    }

    const pbFilmLinkMatch = p.match(/^\/api\/playbook\/([^/]+)\/film-link$/);
    if (request.method === "PATCH" && pbFilmLinkMatch) {
      const playId = decodeURIComponent(pbFilmLinkMatch[1]);
      const body = await readJson(request);
      const [userProf, teams] = await Promise.all([
        loadUserProfile(env, fbCfg, kv, actor, seedProfile),
        loadAccessibleTeams(env, fbCfg, kv, actor, seedTeams)
      ]);
      const targetTeamId = pickTargetTeamId(teams, userProf, body.teamId);
      const filmLink = {
        videoId: String(body.videoId || "").trim(),
        youtubeUrl: String(body.youtubeUrl || "").trim(),
        title: String(body.title || "Game Film Clip").trim(),
        timestampSec: Math.max(0, Number(body.timestampSec) || 0)
      };
      const pb = await loadPlaybookForActor(env, fbCfg, kv, actor, targetTeamId, seedTeams, seedProfile);
      const targetPlay = pb.plays.find(x => x.id === playId);
      if (!targetPlay) return jsonRes({ error: "Play not found." }, 404);
      await saveTeamSubdocToFirestore(
        targetTeamId,
        "playOverrides",
        playId,
        { playId, ...(targetPlay.teamCallName ? { teamCallName: targetPlay.teamCallName } : {}), filmLink },
        fbCfg
      );
      invalidateCache(`playbook:${targetTeamId}:`);
      const play = await hydratePlayWithVoiceNote(env, fbCfg, kv, { ...targetPlay, filmLink }, signingSecret);
      return jsonRes({ ok: true, play });
    }

    const pbAccessMatch = p.match(/^\/api\/playbook\/([^/]+)\/access$/);
    if (pbAccessMatch && (request.method === "PATCH" || request.method === "POST")) {
      const playId = decodeURIComponent(pbAccessMatch[1]);
      const body = await readJson(request);
      const [userProf, allTeams, fsPlays, kvPlays, allCollections] = await Promise.all([
        loadUserProfile(env, fbCfg, kv, actor, seedProfile),
        loadAllTeams(env, fbCfg, kv, seedTeams),
        listPlaybookPlaysFromFirestore(fbCfg),
        kvGet(env, "playbookCustomPlays", () => []),
        loadPlaybookCollections(env, fbCfg, kv)
      ]);
      const customSource = Array.isArray(fsPlays) && fsPlays.length
        ? fsPlays
        : (Array.isArray(kvPlays) ? kvPlays.filter((x) => x && (x.isCoachCustom || x.isStandard === false)) : []);
      const existingCustom = customSource.find((pl) => pl && pl.id === playId);
      const existingStd = INITIAL_PLAYBOOK_PLAYS.find((pl) => pl && pl.id === playId);
      if (!existingCustom && !existingStd) {
        return jsonRes({ error: "Play not found." }, 404);
      }

      const targetTeamId = pickTargetTeamId(
        allTeams.filter((t) => actor.isAdmin || isActorTeamCoach(t, actor)),
        userProf,
        body.teamId || existingCustom?.teamId || ""
      );

      if (existingCustom) {
        const playTeamIds = Array.from(
          new Set([
            ...(existingCustom.teamId ? [existingCustom.teamId] : []),
            ...(Array.isArray(existingCustom.assignedTeamIds) ? existingCustom.assignedTeamIds : [])
          ])
        );
        const coachesPlayTeam = playTeamIds.some((tid) => {
          const team = allTeams.find((t) => t.id === tid);
          return team && isActorTeamCoach(team, actor);
        });
        const ownsPlay =
          actor.isAdmin ||
          existingCustom.coachUid === actor.uid ||
          existingCustom.ownerUid === actor.uid ||
          coachesPlayTeam;
        if (!ownsPlay) {
          return jsonRes({ error: "Coach or owner access required to manage play access." }, 403);
        }

        const nextVisibility =
          body.visibility === "private" ? "private" : body.visibility === "team" ? "team" : existingCustom.visibility || "team";
        const nextAssignedTeams =
          nextVisibility === "private"
            ? []
            : Array.isArray(body.assignedTeamIds)
              ? cleanStringList(body.assignedTeamIds)
              : Array.isArray(existingCustom.assignedTeamIds)
                ? existingCustom.assignedTeamIds
                : [];
        const nextPlaybookIds =
          nextVisibility === "private"
            ? []
            : Array.isArray(body.playbookIds)
              ? cleanStringList(body.playbookIds)
              : Array.isArray(existingCustom.playbookIds)
                ? existingCustom.playbookIds
                : [];
        const nextAllowed =
          body.allowedPlayerUids !== undefined
            ? cleanUidList(body.allowedPlayerUids)
            : Array.isArray(existingCustom.allowedPlayerUids)
              ? existingCustom.allowedPlayerUids
              : [];
        const nextRevoked =
          body.revokedPlayerUids !== undefined
            ? cleanUidList(body.revokedPlayerUids)
            : Array.isArray(existingCustom.revokedPlayerUids)
              ? existingCustom.revokedPlayerUids
              : [];
        const nextTeamId =
          nextVisibility === "private"
            ? ""
            : body.teamId !== undefined
              ? String(body.teamId || "").trim()
              : nextAssignedTeams.length > 0
                ? nextAssignedTeams[0]
                : existingCustom.teamId && nextAssignedTeams.length === 0 && !Array.isArray(body.assignedTeamIds)
                  ? existingCustom.teamId
                  : "";

        if (nextAssignedTeams.length > 0 && !actor.isAdmin) {
          for (const tid of nextAssignedTeams) {
            const tm = allTeams.find((t) => t.id === tid);
            if (tm && !isActorTeamCoach(tm, actor)) {
              return jsonRes({ error: "Coach access required for selected team." }, 403);
            }
          }
        }

        // Compute previous visible player recipients vs next visible player recipients
        const getVisiblePlayerSet = (playObj, colIds) => {
          const out = new Set();
          if (playObj.visibility === "private") return out;
          const tids = new Set([
            ...(playObj.teamId ? [playObj.teamId] : []),
            ...(Array.isArray(playObj.assignedTeamIds) ? playObj.assignedTeamIds : [])
          ]);
          for (const cid of colIds) {
            const col = allCollections.find((c) => c.id === cid);
            for (const tid of Array.isArray(col?.assignedTeamIds) ? col.assignedTeamIds : []) {
              tids.add(tid);
            }
          }
          for (const tid of tids) {
            const team = allTeams.find((t) => t.id === tid);
            if (!team) continue;
            for (const rUid of resolveTeamPlayerRecipientUids(team, actor.uid, playObj)) {
              out.add(rUid);
            }
          }
          return out;
        };

        const prevVisible = getVisiblePlayerSet(existingCustom, Array.isArray(existingCustom.playbookIds) ? existingCustom.playbookIds : []);

        const updatedPlay = {
          ...existingCustom,
          visibility: nextVisibility,
          teamId: nextTeamId,
          assignedTeamIds: nextAssignedTeams,
          playbookIds: nextPlaybookIds,
          allowedPlayerUids: nextAllowed,
          revokedPlayerUids: nextRevoked,
          updatedAt: Date.now()
        };
        await savePlaybookPlay(env, fbCfg, kv, updatedPlay);

        // Keep collections in sync when play is unshared or moved across playbooks
        if (nextVisibility === "private" || Array.isArray(body.playbookIds)) {
          const nextPbSet = new Set(nextPlaybookIds);
          for (const col of allCollections) {
            if (!col || (!actor.isAdmin && col.coachUid !== actor.uid)) continue;
            const prevIds = Array.isArray(col.playIds) ? col.playIds : [];
            const hasPlay = prevIds.includes(playId);
            const wantsPlay = nextVisibility !== "private" && nextPbSet.has(col.id);
            if (hasPlay && !wantsPlay) {
              await savePlaybookCollection(env, fbCfg, kv, {
                ...col,
                playIds: prevIds.filter((pid) => pid !== playId),
                updatedAt: Date.now()
              });
            } else if (!hasPlay && wantsPlay) {
              await savePlaybookCollection(env, fbCfg, kv, {
                ...col,
                playIds: [...prevIds, playId],
                updatedAt: Date.now()
              });
            }
          }
        }

        if (body.notifyPlayers !== false && nextVisibility !== "private") {
          const nextVisible = getVisiblePlayerSet(updatedPlay, nextPlaybookIds);
          const newlyAdded = Array.from(nextVisible).filter((u) => !prevVisible.has(u));
          if (newlyAdded.length > 0) {
            const senderName = String(userProf?.name || "Coach").trim();
            await emitNotificationsForUsers(
              env,
              fbCfg,
              kv,
              newlyAdded.map((recipientUid) => ({
                recipientUid,
                senderUid: actor.uid,
                senderName,
                senderRole: "coach",
                teamId: nextTeamId || nextAssignedTeams[0] || "",
                type: "play_shared",
                title: `${senderName} shared "${updatedPlay.teamCallName || "Coach Play"}"`,
                body: `${updatedPlay.category || "Team Play"} · Open Playbook to study`,
                targetKind: "play",
                targetId: updatedPlay.id,
                secondaryId: nextPlaybookIds[0] || ""
              }))
            );
          }
        }

        invalidateCache("playbook:");
        const hydrated = await hydratePlayWithVoiceNote(env, fbCfg, kv, updatedPlay, signingSecret);
        return jsonRes({ ok: true, play: hydrated });
      }

      // Standard play per-team hide/revoke override
      if (!targetTeamId) return jsonRes({ error: "Select a team squad first." }, 400);
      const targetTeam = allTeams.find((t) => t.id === targetTeamId);
      if (!targetTeam || (!actor.isAdmin && !isActorTeamCoach(targetTeam, actor))) {
        return jsonRes({ error: "Coach access required for this team." }, 403);
      }
      const existingOverrides = await listTeamSubdocsFromFirestore(targetTeamId, "playOverrides", fbCfg);
      const curOv = (existingOverrides || []).find((x) => (x.playId || x.id || x._docId) === playId) || {};
      const nextOv = {
        ...curOv,
        playId,
        ...(typeof body.hiddenFromTeam === "boolean" ? { hiddenFromTeam: body.hiddenFromTeam } : {}),
        ...(body.visibility === "private" ? { hiddenFromTeam: true } : {}),
        ...(body.allowedPlayerUids !== undefined ? { allowedPlayerUids: cleanUidList(body.allowedPlayerUids) } : {}),
        ...(body.revokedPlayerUids !== undefined ? { revokedPlayerUids: cleanUidList(body.revokedPlayerUids) } : {}),
        updatedBy: actor.uid,
        updatedAt: Date.now()
      };
      await saveTeamSubdocToFirestore(targetTeamId, "playOverrides", playId, nextOv, fbCfg);
      invalidateCache(`playbook:${targetTeamId}:`);
      return jsonRes({
        ok: true,
        play: {
          ...existingStd,
          ...nextOv,
          isStandard: true
        }
      });
    }

    const pbDeleteMatch = p.match(/^\/api\/playbook\/([^/]+)$/);
    if (pbDeleteMatch && request.method === "DELETE") {
      const playId = decodeURIComponent(pbDeleteMatch[1]);
      if (["collections", "strategies", "game-plans", "glossary"].includes(playId)) {
        return jsonRes({ error: "Invalid play id." }, 400);
      }
      const [allTeams, fsPlays, kvPlays] = await Promise.all([
        loadAllTeams(env, fbCfg, kv, seedTeams),
        listPlaybookPlaysFromFirestore(fbCfg),
        kvGet(env, "playbookCustomPlays", () => [])
      ]);
      const customSource = Array.isArray(fsPlays) && fsPlays.length
        ? fsPlays
        : (Array.isArray(kvPlays) ? kvPlays.filter((x) => x && (x.isCoachCustom || x.isStandard === false)) : []);
      const existing = customSource.find((pl) => pl && pl.id === playId);
      if (!existing) {
        return jsonRes({ error: "Custom play not found (standard plays cannot be deleted; unshare them via Access Controls)." }, 404);
      }
      const coachesPlayTeam = [
        ...(existing.teamId ? [existing.teamId] : []),
        ...(Array.isArray(existing.assignedTeamIds) ? existing.assignedTeamIds : [])
      ].some((tid) => {
        const tm = allTeams.find((t) => t.id === tid);
        return tm && isActorTeamCoach(tm, actor);
      });
      if (!actor.isAdmin && existing.coachUid !== actor.uid && existing.ownerUid !== actor.uid && !coachesPlayTeam) {
        return jsonRes({ error: "Only the coach, owner, or admin can delete this play." }, 403);
      }
      await deletePlaybookPlay(env, fbCfg, kv, playId);
      invalidateCache("playbook:");
      return jsonRes({ ok: true, deletedId: playId });
    }

    const pbPatchMatch = p.match(/^\/api\/playbook\/([^/]+)$/);
    if (pbPatchMatch && request.method === "PATCH") {
      const playId = decodeURIComponent(pbPatchMatch[1]);
      const body = await readJson(request);
      const [userProf, teams] = await Promise.all([
        loadUserProfile(env, fbCfg, kv, actor, seedProfile),
        loadAccessibleTeams(env, fbCfg, kv, actor, seedTeams)
      ]);
      const targetTeamId = pickTargetTeamId(teams, userProf, body.teamId);
      const pb = await loadPlaybookForActor(env, fbCfg, kv, actor, targetTeamId, seedTeams, seedProfile);
      const targetPlay = pb.plays.find(x => x.id === playId);
      if (!targetPlay) return jsonRes({ error: "Play not found." }, 404);

      if (typeof body.playerNotes === "string") {
        await saveUserPlayNoteToFirestore(actor.uid, playId, { playerNotes: body.playerNotes }, fbCfg);
      }
      if (typeof body.teamCallName === "string") {
        const nextCall = body.teamCallName.trim();
        await saveTeamSubdocToFirestore(
          targetTeamId,
          "playOverrides",
          playId,
          { playId, teamCallName: nextCall, ...(targetPlay.filmLink ? { filmLink: targetPlay.filmLink } : {}) },
          fbCfg
        );
      }
      invalidateCache(`playbook:${targetTeamId}:`);
      const play = await hydratePlayWithVoiceNote(
        env,
        fbCfg,
        kv,
        {
          ...targetPlay,
          ...(typeof body.teamCallName === "string" ? { teamCallName: body.teamCallName.trim() } : {}),
          ...(typeof body.playerNotes === "string" ? { playerNotes: body.playerNotes } : {})
        },
        signingSecret
      );
      return jsonRes({ ok: true, play });
    }

    // ---------- IN-APP NOTIFICATIONS & COACH <-> PLAYER MESSAGING ----------
    if (p === "/api/notifications" && request.method === "GET") {
      const notifications = await loadUserNotifications(env, fbCfg, kv, actor.uid);
      const unreadCount = notifications.filter((n) => n && !n.read).length;
      return jsonRes({ notifications, unreadCount });
    }

    if (p === "/api/notifications/read" && (request.method === "POST" || request.method === "PATCH")) {
      const body = await readJson(request);
      const ids = body.all ? [] : Array.isArray(body.ids) ? body.ids : body.id ? [body.id] : [];
      const notifications = await markUserNotificationsRead(env, fbCfg, kv, actor.uid, ids);
      const unreadCount = notifications.filter((n) => n && !n.read).length;
      return jsonRes({ ok: true, notifications, unreadCount });
    }

    const notifDeleteMatch = p.match(/^\/api\/notifications\/([^/]+)$/);
    if (notifDeleteMatch && request.method === "DELETE") {
      const notifId = decodeURIComponent(notifDeleteMatch[1]);
      await deleteUserNotification(env, fbCfg, kv, actor.uid, notifId);
      const notifications = await loadUserNotifications(env, fbCfg, kv, actor.uid);
      const unreadCount = notifications.filter((n) => n && !n.read).length;
      return jsonRes({ ok: true, notifications, unreadCount });
    }

    async function appendAndNotifyThreadMessage({
      thread,
      team,
      userProf,
      actorIsCoach,
      cleanText,
      attachment,
      voiceNoteId,
    }) {
      const now = Date.now();
      const senderName = String(userProf?.name || actor.email || (actorIsCoach ? "Coach" : "Player")).trim();
      const voiceRecord = voiceNoteId ? await loadVoiceNoteById(env, fbCfg, kv, voiceNoteId) : null;
      if (voiceRecord && !voiceRecord.threadId) {
        await saveVoiceNoteRecord(env, fbCfg, kv, { ...voiceRecord, threadId: thread.id });
      }
      const msg = {
        id: `msg-${now}-${Math.random().toString(36).slice(2, 7)}`,
        threadId: thread.id,
        teamId: thread.teamId,
        senderUid: actor.uid,
        senderName,
        senderRole: actorIsCoach ? "coach" : "player",
        ...(userProf?.capNum ? { senderCapNum: String(userProf.capNum) } : {}),
        text: cleanText,
        ...(attachment ? { attachment } : {}),
        ...(voiceNoteId ? { voiceNoteId } : {}),
        createdAt: now,
        updatedAt: now
      };
      const appended = await appendMessageToThread(env, fbCfg, kv, thread, msg);
      let hydratedMessage = appended.message;
      if (voiceRecord) {
        const audioUrl = await buildSignedVoiceAudioUrl(voiceRecord.id, 21600, signingSecret);
        hydratedMessage = { ...hydratedMessage, voiceNote: sanitizeVoiceNoteForApi(voiceRecord, audioUrl) };
      }

      const coachUidSet = new Set(
        team
          ? [team.coachUid, ...(Array.isArray(team.assistantCoachUids) ? team.assistantCoachUids : [])].filter(Boolean)
          : [thread.coachUid].filter(Boolean)
      );
      const notifySet = new Set(
        thread.kind === "broadcast" && team
          ? [...resolveTeamPlayerRecipientUids(team, actor.uid), ...resolveTeamCoachRecipientUids(team, actor.uid)]
          : Array.isArray(thread.participantUids)
            ? thread.participantUids
            : resolveTeamCoachRecipientUids(team, actor.uid)
      );
      notifySet.delete(actor.uid);
      const notifyUids = Array.from(notifySet);

      await emitNotificationsForUsers(
        env,
        fbCfg,
        kv,
        notifyUids.map((recipientUid) => {
          const toCoach = coachUidSet.has(recipientUid);
          const notifType =
            voiceNoteId && !cleanText
              ? "voice_note"
              : actorIsCoach
                ? "coach_message"
                : "player_question";
          const notifTitle = actorIsCoach
            ? thread.kind === "broadcast"
              ? `${senderName} posted to ${team?.name || "team"}`
              : `${senderName} replied in ${thread.title}`
            : toCoach
              ? `${senderName}${attachment?.title ? ` asked about "${attachment.title}"` : " sent a question"}`
              : `${senderName}${attachment?.title ? ` shared "${attachment.title}"` : ` messaged ${thread.title}`}`;
          return {
            recipientUid,
            senderUid: actor.uid,
            senderName,
            senderRole: actorIsCoach ? "coach" : "player",
            teamId: thread.teamId,
            type: notifType,
            title: notifTitle,
            body: cleanText || (attachment?.title ? `Linked ${attachment.kind}: ${attachment.title}` : "Voice note"),
            targetKind: "thread",
            targetId: thread.id,
            secondaryId: attachment?.targetId || ""
          };
        })
      );

      return { thread: appended.thread, message: hydratedMessage };
    }

    async function loadHydratedMessages(threadId) {
      const [messagesRaw, voiceMap] = await Promise.all([
        loadThreadMessagesRaw(env, fbCfg, kv, threadId),
        loadVoiceNotesMap(env, fbCfg, kv, "message")
      ]);
      return Promise.all(
        messagesRaw.map(async (m) => {
          const rec = m.voiceNoteId
            ? (await loadVoiceNoteById(env, fbCfg, kv, m.voiceNoteId)) || voiceMap.get(`message:${m.id}`)
            : voiceMap.get(`message:${m.id}`);
          if (!rec) return m;
          const audioUrl = await buildSignedVoiceAudioUrl(rec.id, 21600, signingSecret);
          return { ...m, voiceNote: sanitizeVoiceNoteForApi(rec, audioUrl) };
        })
      );
    }

    if (p === "/api/messages/inbox" && request.method === "GET") {
      const allowlist = await getEffectiveAllowlist(env, fbCfg);
      await ensureBetaTestersTeamSynced(env, fbCfg, kv, allowlist, seedTeams, actor).catch(() => null);
      const [teams, notifications, userMap] = await Promise.all([
        loadAccessibleTeams(env, fbCfg, kv, actor, seedTeams),
        loadUserNotifications(env, fbCfg, kv, actor.uid),
        loadUsersLookupMap(env, fbCfg, kv)
      ]);
      const threads = await loadTeamThreadsForActor(env, fbCfg, kv, actor, teams);
      const unreadThreads = threads.filter((t) => t.unread).length;
      const unreadNotifications = notifications.filter((n) => n && !n.read).length;
      return jsonRes({
        threads,
        unreadThreads,
        unreadNotifications,
        teams: decorateTeamsForApi(teams, allowlist, userMap)
      });
    }

    if (p === "/api/messages/threads" && request.method === "POST") {
      const body = await readJson(request);
      const allowlist = await getEffectiveAllowlist(env, fbCfg);
      await ensureBetaTestersTeamSynced(env, fbCfg, kv, allowlist, seedTeams, actor).catch(() => null);
      const [userProf, allTeams] = await Promise.all([
        loadUserProfile(env, fbCfg, kv, actor, seedProfile),
        loadAllTeams(env, fbCfg, kv, seedTeams)
      ]);
      const accessibleTeams = actor.isAdmin ? allTeams : allTeams.filter((t) => isActorTeamMember(t, actor));
      const targetTeamId = pickTargetTeamId(accessibleTeams, userProf, String(body.teamId || "").trim());
      const team = accessibleTeams.find((t) => t.id === targetTeamId) || allTeams.find((t) => t.id === targetTeamId);
      if (!team) {
        return jsonRes({ error: "Join or create a team squad first before messaging." }, 404);
      }

      const isBetaTeam = team.id === BETA_TESTERS_TEAM_ID || Boolean(team.isBetaTestTeam);
      const actorIsCoach = actor.isAdmin || isActorTeamCoach(team, actor);
      const rawKind = String(body.kind || body.audience || "").trim().toLowerCase();
      const kind =
        rawKind === "broadcast"
          ? "broadcast"
          : rawKind === "group"
            ? "group"
            : "direct";

      if (kind === "broadcast" && !actorIsCoach && !isBetaTeam) {
        return jsonRes({ error: "Only coaches can post a whole-roster team broadcast." }, 403);
      }

      const coachUid = String(team.coachUid || actor.uid).trim();
      const allCoachUids = Array.from(
        new Set([coachUid, ...(Array.isArray(team.assistantCoachUids) ? team.assistantCoachUids : [])].filter(Boolean))
      );
      const rosterPlayerUids = resolveTeamPlayerRecipientUids(team, "");
      const allowedTeamUids = new Set([
        ...allCoachUids,
        ...rosterPlayerUids,
        ...(Array.isArray(team.memberUids) ? team.memberUids.map((u) => String(u || "").trim()).filter(Boolean) : [])
      ]);

      const labelMap = new Map();
      for (const pl of Array.isArray(team.players) ? team.players : []) {
        if (pl?.uid) {
          labelMap.set(pl.uid, `${pl.capNum ? `#${pl.capNum} ` : ""}${pl.name || "Player"}`.trim());
        }
      }
      for (const cUid of allCoachUids) {
        if (!labelMap.has(cUid)) {
          labelMap.set(cUid, cUid === coachUid && team.coachName ? `Coach ${team.coachName}` : "Coach");
        }
      }

      const explicitTitle = String(body.title || "").trim().slice(0, 140);
      const createNewThread = body.createNewThread === true;
      let participantUids = [];
      let recipientLabels = [];
      let threadTitle = explicitTitle;

      if (kind === "broadcast") {
        participantUids = Array.from(new Set([actor.uid, ...allCoachUids, ...rosterPlayerUids, ...allowedTeamUids]));
        recipientLabels = [`Entire Roster (${team.name})`];
        if (!threadTitle) threadTitle = `${team.name} · Team Channel`;
      } else if (kind === "group") {
        const reqUids = cleanUidList(body.recipientUids || body.participantUids).filter(
          (u) => u === actor.uid || actor.isAdmin || allowedTeamUids.has(u)
        );
        const otherReqUids = reqUids.filter((u) => u !== actor.uid);
        if (otherReqUids.length === 0) {
          return jsonRes({ error: "Select at least one teammate or coach." }, 400);
        }
        const includeCoaches = isBetaTeam ? body.includeCoach === true : (actorIsCoach || body.includeCoach === true);
        participantUids = Array.from(
          new Set([
            actor.uid,
            ...(includeCoaches ? allCoachUids : []),
            ...otherReqUids
          ])
        );
        const labelTargets = Array.from(
          new Set([
            ...(includeCoaches && !actorIsCoach ? allCoachUids : []),
            ...otherReqUids
          ])
        );
        recipientLabels = labelTargets.map((u) => labelMap.get(u) || "Teammate");
        if (!threadTitle) {
          threadTitle =
            recipientLabels.length <= 2
              ? recipientLabels.join(" & ")
              : `${recipientLabels[0]}, ${recipientLabels[1]} +${recipientLabels.length - 2}`;
        }
      } else {
        // direct (1-on-1 Coach <-> Player, Player <-> Coach, or Beta Tester <-> Beta Tester)
        const rawTargetUid = String(body.targetPlayerUid || body.targetUid || body.recipientUids?.[0] || "").trim();
        const targetUid = rawTargetUid || (!actorIsCoach ? coachUid : "");
        if (!targetUid || targetUid === actor.uid) {
          return jsonRes({ error: "Select a teammate or coach to message." }, 400);
        }
        if (!actor.isAdmin && !allowedTeamUids.has(targetUid)) {
          return jsonRes({ error: "Recipient must belong to this team squad." }, 403);
        }
        const involvesCoach = !isBetaTeam && (actorIsCoach || allCoachUids.includes(targetUid));
        participantUids = Array.from(
          new Set([actor.uid, ...(involvesCoach ? allCoachUids : []), targetUid])
        );
        const targetLabel =
          labelMap.get(targetUid) ||
          (targetUid === coachUid ? `Coach ${team.coachName || ""}`.trim() : "Teammate");
        recipientLabels = [targetLabel];
        if (!threadTitle) {
          threadTitle = involvesCoach && !actorIsCoach
            ? `${targetLabel} · ${team.name}`
            : targetLabel;
        }
      }

      const participantKey = buildParticipantKey(participantUids);
      const attachment = sanitizeMessageAttachment(body.attachment);
      const cleanText = String(body.text || "").trim().slice(0, 4000);
      const voiceNoteId = String(body.voiceNoteId || "").trim();

      const existingThreads = await loadAllTeamThreads(env, fbCfg, kv);
      let reusableThread = null;
      if (!createNewThread) {
        if (kind === "broadcast") {
          reusableThread = existingThreads.find(
            (t) =>
              t &&
              t.teamId === team.id &&
              t.kind === "broadcast" &&
              (!explicitTitle || String(t.title || "").trim().toLowerCase() === explicitTitle.toLowerCase())
          );
        } else {
          reusableThread = existingThreads.find((t) => {
            if (!t || t.teamId !== team.id || t.kind !== kind) return false;
            const tKey = t.participantKey || buildParticipantKey(t.participantUids);
            if (tKey !== participantKey) return false;
            if (kind === "group" && explicitTitle) {
              return String(t.title || "").trim().toLowerCase() === explicitTitle.toLowerCase();
            }
            return true;
          });
        }
      }

      if (reusableThread) {
        let finalThread = reusableThread;
        let sentMessage = null;
        if (cleanText || attachment || voiceNoteId) {
          const sent = await appendAndNotifyThreadMessage({
            thread: reusableThread,
            team,
            userProf,
            actorIsCoach,
            cleanText,
            attachment,
            voiceNoteId
          });
          finalThread = sent.thread;
          sentMessage = sent.message;
        }
        const hydratedMsgs = await loadHydratedMessages(reusableThread.id);
        return jsonRes({ ok: true, thread: finalThread, message: sentMessage, messages: hydratedMsgs, reused: true });
      }

      const now = Date.now();
      const senderName = String(userProf?.name || actor.email || (actorIsCoach ? "Coach" : "Player")).trim();
      let thread = {
        id: `thr-${now}-${Math.random().toString(36).slice(2, 6)}`,
        teamId: team.id,
        coachUid,
        kind,
        title: threadTitle,
        participantUids,
        participantKey,
        recipientLabels,
        createdByUid: actor.uid,
        createdByName: senderName,
        createdByRole: actorIsCoach ? "coach" : "player",
        lastMessageText: "",
        lastMessageHasVoice: false,
        lastAttachmentTitle: "",
        lastAttachmentKind: "",
        lastSenderUid: actor.uid,
        lastSenderName: senderName,
        lastMessageAt: now,
        lastReadAtByUid: { [actor.uid]: now },
        createdAt: now,
        updatedAt: now
      };
      await saveTeamThread(env, fbCfg, kv, thread);

      let sentMessage = null;
      if (cleanText || attachment || voiceNoteId) {
        const sent = await appendAndNotifyThreadMessage({
          thread,
          team,
          userProf,
          actorIsCoach,
          cleanText,
          attachment,
          voiceNoteId
        });
        thread = sent.thread;
        sentMessage = sent.message;
      }

      return jsonRes({ ok: true, thread, message: sentMessage, messages: sentMessage ? [sentMessage] : [] }, 201);
    }

    const threadMatch = p.match(/^\/api\/messages\/threads\/([^/]+)$/);
    if (threadMatch && request.method === "GET") {
      const threadId = decodeURIComponent(threadMatch[1]);
      const [teams, allThreads] = await Promise.all([
        loadAccessibleTeams(env, fbCfg, kv, actor, seedTeams),
        loadAllTeamThreads(env, fbCfg, kv)
      ]);
      const thread = allThreads.find((t) => t.id === threadId) || (await getTeamThreadFromFirestore(threadId, fbCfg));
      if (!thread) return jsonRes({ error: "Message thread not found." }, 404);
      if (!canActorAccessTeamThread(thread, actor, teams)) {
        return jsonRes({ error: "Access denied for this conversation." }, 403);
      }
      const [messages, readThread] = await Promise.all([
        loadHydratedMessages(threadId),
        markThreadReadForUser(env, fbCfg, kv, thread, actor.uid)
      ]);
      return jsonRes({ thread: readThread, messages });
    }

    if (threadMatch && request.method === "DELETE") {
      const threadId = decodeURIComponent(threadMatch[1]);
      const [allTeams, allThreads] = await Promise.all([
        loadAllTeams(env, fbCfg, kv, seedTeams),
        loadAllTeamThreads(env, fbCfg, kv)
      ]);
      const thread = allThreads.find((t) => t.id === threadId);
      if (!thread) return jsonRes({ error: "Thread not found." }, 404);
      const team = allTeams.find((t) => t.id === thread.teamId);
      const canDelete =
        actor.isAdmin ||
        thread.createdByUid === actor.uid ||
        (team && isActorTeamCoach(team, actor) && (thread.kind === "broadcast" || (Array.isArray(thread.participantUids) && thread.participantUids.includes(actor.uid))));
      if (!canDelete) return jsonRes({ error: "Access denied." }, 403);
      await deleteTeamThreadRecord(env, fbCfg, kv, threadId);
      return jsonRes({ ok: true, deletedId: threadId });
    }

    const threadMessagesMatch = p.match(/^\/api\/messages\/threads\/([^/]+)\/messages$/);
    if (threadMessagesMatch && request.method === "POST") {
      const threadId = decodeURIComponent(threadMessagesMatch[1]);
      const body = await readJson(request);
      const cleanText = String(body.text || "").trim().slice(0, 4000);
      const attachment = sanitizeMessageAttachment(body.attachment);
      const voiceNoteId = String(body.voiceNoteId || "").trim();
      if (!cleanText && !attachment && !voiceNoteId) {
        return jsonRes({ error: "Enter a message, attach a play/film link, or record a voice note." }, 400);
      }
      const [userProf, allTeams, allThreads] = await Promise.all([
        loadUserProfile(env, fbCfg, kv, actor, seedProfile),
        loadAllTeams(env, fbCfg, kv, seedTeams),
        loadAllTeamThreads(env, fbCfg, kv)
      ]);
      const accessibleTeams = actor.isAdmin ? allTeams : allTeams.filter((t) => isActorTeamMember(t, actor));
      const thread = allThreads.find((t) => t.id === threadId) || (await getTeamThreadFromFirestore(threadId, fbCfg));
      if (!thread) return jsonRes({ error: "Thread not found." }, 404);
      if (!canActorAccessTeamThread(thread, actor, accessibleTeams)) {
        return jsonRes({ error: "Access denied for this conversation." }, 403);
      }

      const team = allTeams.find((t) => t.id === thread.teamId);
      const actorIsCoach = actor.isAdmin || (team && isActorTeamCoach(team, actor));
      const sent = await appendAndNotifyThreadMessage({
        thread,
        team,
        userProf,
        actorIsCoach,
        cleanText,
        attachment,
        voiceNoteId
      });

      return jsonRes({ ok: true, thread: sent.thread, message: sent.message }, 201);
    }

    const threadReadMatch = p.match(/^\/api\/messages\/threads\/([^/]+)\/read$/);
    if (threadReadMatch && (request.method === "POST" || request.method === "PATCH")) {
      const threadId = decodeURIComponent(threadReadMatch[1]);
      const [teams, allThreads] = await Promise.all([
        loadAccessibleTeams(env, fbCfg, kv, actor, seedTeams),
        loadAllTeamThreads(env, fbCfg, kv)
      ]);
      const thread = allThreads.find((t) => t.id === threadId);
      if (!thread) return jsonRes({ error: "Thread not found." }, 404);
      if (!canActorAccessTeamThread(thread, actor, teams)) {
        return jsonRes({ error: "Access denied." }, 403);
      }
      const next = await markThreadReadForUser(env, fbCfg, kv, thread, actor.uid);
      return jsonRes({ ok: true, thread: next });
    }

    // ---------- COACH AI & SLICE PLAY ----------
    if (p === "/api/coach/text-to-play" && request.method === "POST") {
      const body = await readJson(request);
      try {
        const tacticalContext = await resolveActorTacticalContext(env, fbCfg, kv, actor, body);
        const generated = await buildWhiteboardPlayFromText({
          apiKey: env.GEMINI_API_KEY || "",
          projectId: fbCfg.projectId,
          model: activeModel,
          description: body.description || "",
          formation: String(body.formation || "6-on-5"),
          tacticalContext
        });
        return jsonRes(generated);
      } catch (err) {
        return jsonRes({ error: err.message || "Could not build play from description." }, 400);
      }
    }

    if (p === "/api/coach/review-play" && request.method === "POST") {
      const body = await readJson(request);
      try {
        const tacticalContext = await resolveActorTacticalContext(env, fbCfg, kv, actor, body);
        const review = await reviewWhiteboardPlayWithGemini({
          apiKey: env.GEMINI_API_KEY || "",
          projectId: fbCfg.projectId,
          model: activeModel,
          play: body,
          tacticalContext
        });
        return jsonRes(review);
      } catch (err) {
        return jsonRes({ error: err.message || "Could not review play right now." }, 400);
      }
    }

    if (p === "/api/coach/sketch-to-play" && request.method === "POST") {
      const body = await readJson(request);
      try {
        const tacticalContext = await resolveActorTacticalContext(env, fbCfg, kv, actor, body);
        const converted = await convertSketchImageToPlay({
          apiKey: env.GEMINI_API_KEY || "",
          projectId: fbCfg.projectId,
          model: activeModel,
          imageBase64: body.imageBase64 || "",
          strokes: Array.isArray(body.strokes) ? body.strokes : [],
          formation: String(body.formation || "6-on-5 (4-2)"),
          title: typeof body.title === "string" ? body.title : "",
          players: Array.isArray(body.players) ? body.players : [],
          offense: Array.isArray(body.offense) ? body.offense : [],
          defense: Array.isArray(body.defense) ? body.defense : [],
          blankCanvas: Boolean(body.blankCanvas),
          tacticalContext
        });
        return jsonRes(converted);
      } catch (err) {
        return jsonRes({ error: err.message || "Could not convert sketch to play." }, 400);
      }
    }

    if (p === "/api/coach/explain-play" && request.method === "POST") {
      const body = await readJson(request);
      try {
        const tacticalContext = await resolveActorTacticalContext(env, fbCfg, kv, actor, body);
        const explained = await explainPlayWithGemini({
          apiKey: env.GEMINI_API_KEY || "",
          projectId: fbCfg.projectId,
          model: activeModel,
          play: body,
          tacticalContext
        });
        return jsonRes(explained);
      } catch (err) {
        return jsonRes({ error: err.message || "Could not generate step reasoning." }, 400);
      }
    }

    if (p === "/api/coach/name-play" && request.method === "POST") {
      const body = await readJson(request);
      try {
        const tacticalContext = await resolveActorTacticalContext(env, fbCfg, kv, actor, body);
        const named = await namePlayWithGemini({
          apiKey: env.GEMINI_API_KEY || "",
          projectId: fbCfg.projectId,
          model: activeModel,
          play: body,
          tacticalContext
        });
        return jsonRes(named);
      } catch (err) {
        return jsonRes({ error: err.message || "Could not name play." }, 400);
      }
    }

    if (p === "/api/coach/spotlight" && request.method === "POST") {
      const body = await readJson(request);
      try {
        const tacticalContext = await resolveActorTacticalContext(env, fbCfg, kv, actor, body);
        const spotlight = await spotlightCapInPlayWithGemini({
          apiKey: env.GEMINI_API_KEY || "",
          projectId: fbCfg.projectId,
          model: activeModel,
          play: body.play || body,
          capId: String(body.capId || "O1"),
          tacticalContext
        });
        return jsonRes(spotlight);
      } catch (err) {
        return jsonRes({ error: err.message || "Could not generate player spotlight." }, 400);
      }
    }

    if (p === "/api/coach/slice-play" && request.method === "POST") {
      const body = await readJson(request);
      try {
        const tacticalContext = await resolveActorTacticalContext(env, fbCfg, kv, actor, body);
        const sliced = await sliceCoachPlayToDrillsWithGemini({
          apiKey: env.GEMINI_API_KEY || "",
          projectId: fbCfg.projectId,
          model: activeModel,
          play: body,
          tacticalContext
        });
        const publish = body.publish !== false;
        if (publish) {
          const userProf = await loadUserProfile(env, fbCfg, kv, actor, seedProfile);
          const vis = body.visibility === "team" ? "team" : "system";
          const added = (sliced.drills || []).map(d => ({
            ...d,
            status: "published",
            visibility: vis,
            coachUid: actor.uid,
            ...(vis === "team" && userProf.activeTeamId ? { teamId: userProf.activeTeamId } : {})
          }));
          await Promise.all(added.map(d => saveCustomDrillToFirestore(d, fbCfg)));
          invalidateCache("drills:custom");
        }
        return jsonRes({ ok: true, published: publish, count: sliced.drills.length, drills: sliced.drills });
      } catch (err) {
        return jsonRes({ error: err.message || "Could not slice play into drills." }, 400);
      }
    }

    // ---------- YOUTUBE SEARCH & GAME FILM LIBRARY / TIMELINE ----------
    if (p === "/api/youtube/search" && request.method === "GET") {
      const q = url.searchParams.get("q") || "NCAA water polo";
      const res = await searchYouTubeVideos(q, { apiKey: env.YOUTUBE_API_KEY || "" });
      return jsonRes(res);
    }

    if (p === "/api/ai/film-library" && request.method === "GET") {
      const [timelines, filmMeta, { teamIds }] = await Promise.all([
        loadAllTimelinesMap(env, fbCfg, kv),
        loadFilmCatalogMap(env, fbCfg, kv),
        loadActorTeamContext(env, fbCfg, kv, actor)
      ]);
      const rawGames = buildMergedFilmLibrary({
        timelines,
        filmMeta,
        query: url.searchParams.get("q") || "",
        actor,
        actorTeamIds: teamIds,
        filterTeamId: url.searchParams.get("teamId") || ""
      });
      const games = await Promise.all(
        rawGames.map(async (g) => {
          if (g.sourceType !== "upload") return g;
          const meta = filmMeta?.[g.videoId] || {};
          const thumbUrl = (meta.hasThumb || meta.thumbKey)
            ? await buildSignedMediaPath(g.videoId, 21600, signingSecret, "thumb")
            : g.thumbnail;
          const mediaUrl = await buildSignedMediaPath(g.videoId, 21600, signingSecret, "video");
          return {
            ...g,
            thumbnail: thumbUrl || g.thumbnail || "",
            mediaUrl
          };
        })
      );
      return jsonRes({ games });
    }

    if (p === "/api/film/upload/init" && request.method === "POST") {
      if (!env.FILM_MEDIA) {
        return jsonRes({ error: "R2 storage binding (FILM_MEDIA) is not configured." }, 500);
      }
      const body = await readJson(request);
      const title = String(body.title || "Uploaded Game Film").trim().slice(0, 120);
      const durationSec = Math.max(0, Math.round(Number(body.durationSec) || 0));
      const fileSizeBytes = Math.max(0, Number(body.fileSizeBytes) || 0);
      const codec = String(body.codec || "h264").trim().slice(0, 32);
      const recordedDate = String(body.recordedDate || new Date().toISOString().slice(0, 10)).trim();
      const hasProxy = Boolean(body.hasProxy);
      const hasThumb = Boolean(body.hasThumb);
      const assignedTeamIds = cleanStringList(body.assignedTeamIds);
      const sharedWithEmails = cleanEmailList(body.sharedWithEmails);
      const sharedWithUids = cleanUidList(body.sharedWithUids);
      const ownerRole = body.ownerRole === "player" ? "player" : (actor.role === "player" ? "player" : "coach");
      const visibility = normalizeFilmVisibility(body.visibility, "upload", {
        isAdmin: actor.isAdmin,
        fallback: assignedTeamIds.length ? "team" : "private"
      });
      const { userProf } = await loadActorTeamContext(env, fbCfg, kv, actor);

      const safeOwner = String(actor.uid || "anon").replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 64);
      const videoId = `upl_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
      const r2Key = `users/${safeOwner}/videos/${videoId}.mp4`;
      const r2ProxyKey = hasProxy ? `users/${safeOwner}/proxies/${videoId}.mp4` : "";
      const thumbKey = hasThumb ? `users/${safeOwner}/thumbs/${videoId}.jpg` : "";

      const playbackMp = await env.FILM_MEDIA.createMultipartUpload(r2Key, {
        httpMetadata: { contentType: "video/mp4" }
      });
      const proxyMp = hasProxy
        ? await env.FILM_MEDIA.createMultipartUpload(r2ProxyKey, {
            httpMetadata: { contentType: String(body.proxyMimeType || "video/mp4") }
          })
        : null;

      const { storageLabel } = deriveFilmStorageMeta(
        { sourceType: "upload", assignedTeamIds, ownerRole, visibility },
        videoId
      );
      const initialMeta = {
        videoId,
        sourceType: "upload",
        storageLabel,
        visibility,
        youtubeUrl: "",
        title,
        thumbnail: "",
        hasThumb: false,
        publishedAt: recordedDate,
        recordedDate,
        durationSec,
        fileSizeBytes,
        codec,
        r2Key,
        ...(r2ProxyKey ? { r2ProxyKey } : {}),
        ...(thumbKey ? { thumbKey } : {}),
        uploadStatus: "uploading",
        assignedTeamIds,
        sharedWithEmails,
        sharedWithUids,
        tags: cleanStringList(body.tags),
        coachNotes: String(body.coachNotes || "").trim(),
        ownerRole,
        ownerUid: actor.uid,
        uploaderUid: actor.uid,
        uploaderName: userProf?.name || actor.email || "Coach",
        updatedAt: Date.now()
      };
      await saveFilmCatalogEntry(env, fbCfg, kv, initialMeta);

      return jsonRes({
        ok: true,
        videoId,
        r2Key,
        ...(r2ProxyKey ? { r2ProxyKey } : {}),
        ...(thumbKey ? { thumbKey } : {}),
        playbackUploadId: playbackMp.uploadId,
        ...(proxyMp ? { proxyUploadId: proxyMp.uploadId } : {}),
        chunkSizeBytes: 8 * 1024 * 1024
      }, 201);
    }

    const uploadPartMatch = p.match(/^\/api\/film\/upload\/([^/]+)\/part$/);
    if (uploadPartMatch && request.method === "PUT") {
      if (!env.FILM_MEDIA) {
        return jsonRes({ error: "R2 storage binding (FILM_MEDIA) is not configured." }, 500);
      }
      const videoId = decodeURIComponent(uploadPartMatch[1] || "").trim();
      const kind = url.searchParams.get("kind") === "proxy" ? "proxy" : "playback";
      const uploadId = String(url.searchParams.get("uploadId") || "").trim();
      const partNumber = Math.max(1, parseInt(url.searchParams.get("partNumber") || "1", 10) || 1);
      if (!videoId || !uploadId || !request.body) {
        return jsonRes({ error: "videoId, uploadId, and binary chunk body are required." }, 400);
      }
      const meta = await loadFilmCatalogEntryById(env, fbCfg, kv, videoId);
      if (!meta) {
        return jsonRes({ error: "Upload session not found." }, 404);
      }
      if (!canActorManageFilm(actor, meta)) {
        return jsonRes({ error: "Only the film owner or admin can upload parts for this film." }, 403);
      }
      const key = kind === "proxy"
        ? String(meta.r2ProxyKey || `proxies/${videoId}.mp4`)
        : String(meta.r2Key || `videos/${videoId}.mp4`);
      const mp = env.FILM_MEDIA.resumeMultipartUpload(key, uploadId);
      const uploadedPart = await mp.uploadPart(partNumber, request.body);
      return jsonRes({ ok: true, partNumber: uploadedPart.partNumber, etag: uploadedPart.etag });
    }

    const uploadCompleteMatch = p.match(/^\/api\/film\/upload\/([^/]+)\/complete$/);
    if (uploadCompleteMatch && request.method === "POST") {
      if (!env.FILM_MEDIA) {
        return jsonRes({ error: "R2 storage binding (FILM_MEDIA) is not configured." }, 500);
      }
      const videoId = decodeURIComponent(uploadCompleteMatch[1] || "").trim();
      const body = await readJson(request);
      const meta = await loadFilmCatalogEntryById(env, fbCfg, kv, videoId);
      if (!meta) {
        return jsonRes({ error: "Upload session not found." }, 404);
      }
      if (!canActorManageFilm(actor, meta)) {
        return jsonRes({ error: "Only the film owner or admin can complete this upload." }, 403);
      }

      if (body.playbackUploadId && Array.isArray(body.playbackParts) && body.playbackParts.length > 0) {
        const playbackMp = env.FILM_MEDIA.resumeMultipartUpload(
          String(meta.r2Key || `videos/${videoId}.mp4`),
          String(body.playbackUploadId)
        );
        await playbackMp.complete(
          body.playbackParts.map(pt => ({ partNumber: Number(pt.partNumber), etag: String(pt.etag) }))
        );
      }
      if (body.proxyUploadId && Array.isArray(body.proxyParts) && body.proxyParts.length > 0 && meta.r2ProxyKey) {
        const proxyMp = env.FILM_MEDIA.resumeMultipartUpload(
          String(meta.r2ProxyKey),
          String(body.proxyUploadId)
        );
        await proxyMp.complete(
          body.proxyParts.map(pt => ({ partNumber: Number(pt.partNumber), etag: String(pt.etag) }))
        );
      }

      let hasThumb = Boolean(meta.hasThumb);
      let thumbKey = String(meta.thumbKey || "");
      if (typeof body.thumbnailDataUrl === "string" && body.thumbnailDataUrl.startsWith("data:image/")) {
        const commaIdx = body.thumbnailDataUrl.indexOf(",");
        if (commaIdx > 0) {
          const b64 = body.thumbnailDataUrl.slice(commaIdx + 1);
          if (b64.length <= 400_000) {
            const bin = atob(b64);
            const bytes = new Uint8Array(bin.length);
            for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
            const safeOwner = String(meta.ownerUid || meta.uploaderUid || actor.uid || "anon").replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 64);
            thumbKey = thumbKey || `users/${safeOwner}/thumbs/${videoId}.jpg`;
            await env.FILM_MEDIA.put(thumbKey, bytes, {
              httpMetadata: { contentType: "image/jpeg" }
            });
            hasThumb = true;
          }
        }
      }

      const nextMeta = {
        ...meta,
        uploadStatus: "ready",
        hasThumb,
        ...(thumbKey ? { thumbKey } : {}),
        ...(Number.isFinite(Number(body.durationSec)) && Number(body.durationSec) > 0
          ? { durationSec: Math.round(Number(body.durationSec)) }
          : {}),
        ...(Number.isFinite(Number(body.fileSizeBytes)) && Number(body.fileSizeBytes) > 0
          ? { fileSizeBytes: Number(body.fileSizeBytes) }
          : {}),
        updatedAt: Date.now()
      };
      await saveFilmCatalogEntry(env, fbCfg, kv, nextMeta);

      const mediaUrl = await buildSignedMediaPath(videoId, 21600, signingSecret, "video");
      const thumbUrl = hasThumb ? await buildSignedMediaPath(videoId, 21600, signingSecret, "thumb") : "";
      return jsonRes({
        ok: true,
        videoId,
        mediaUrl,
        thumbnail: thumbUrl,
        game: {
          ...nextMeta,
          thumbnail: thumbUrl,
          mediaUrl,
          keyframeCount: 0,
          analyzed: false
        }
      });
    }

    const mediaUrlMatch = p.match(/^\/api\/film\/media-url\/([^/]+)$/);
    if (mediaUrlMatch && request.method === "GET") {
      const videoId = decodeURIComponent(mediaUrlMatch[1] || "").trim();
      if (!videoId) return jsonRes({ error: "videoId is required." }, 400);
      const [meta, { teamIds }] = await Promise.all([
        loadFilmCatalogEntryById(env, fbCfg, kv, videoId),
        loadActorTeamContext(env, fbCfg, kv, actor)
      ]);
      if (!meta || meta.sourceType !== "upload") {
        return jsonRes({ error: "Uploaded film not found." }, 404);
      }
      if (!canActorAccessFilm(actor, meta, teamIds)) {
        return jsonRes({ error: "Access denied for this film." }, 403);
      }
      const [mediaUrl, thumbUrl] = await Promise.all([
        buildSignedMediaPath(videoId, 21600, signingSecret, "video"),
        (meta.hasThumb || meta.thumbKey) ? buildSignedMediaPath(videoId, 21600, signingSecret, "thumb") : Promise.resolve("")
      ]);
      return jsonRes({ ok: true, videoId, mediaUrl, ...(thumbUrl ? { thumbnail: thumbUrl } : {}) });
    }

    const uploadDeleteMatch = p.match(/^\/api\/film\/upload\/([^/]+)$/);
    if (uploadDeleteMatch && request.method === "DELETE") {
      const videoId = decodeURIComponent(uploadDeleteMatch[1] || "").trim();
      if (!videoId) return jsonRes({ error: "videoId is required." }, 400);
      const meta = await loadFilmCatalogEntryById(env, fbCfg, kv, videoId);
      if (!meta || meta.sourceType !== "upload") {
        return jsonRes({ error: "Uploaded film not found." }, 404);
      }
      if (!canActorManageFilm(actor, meta)) {
        return jsonRes({ error: "Only the film owner or admin can delete this film." }, 403);
      }
      const deletes = [
        fsDeleteDoc("filmCatalog", videoId, fbCfg),
        fsDeleteDoc("tacticalTimelines", videoId, fbCfg),
        fsDeleteDoc("filmTraceStore", videoId, fbCfg)
      ];
      if (env.FILM_MEDIA) {
        const keys = [...new Set([
          meta.r2Key || `videos/${videoId}.mp4`,
          meta.r2ProxyKey,
          meta.thumbKey,
          `thumbs/${videoId}.jpg`
        ].filter(Boolean))];
        for (const k of keys) deletes.push(env.FILM_MEDIA.delete(k));
      }
      if (env.APP_STORE) {
        deletes.push(env.APP_STORE.delete(`timeline:${videoId}`));
        deletes.push(env.APP_STORE.delete(`filmTrace:${videoId}`));
      }
      await Promise.allSettled(deletes);
      invalidateCache("film:");
      return jsonRes({ ok: true, deletedId: videoId });
    }

    if (p === "/api/ai/film-meta" && request.method === "PATCH") {
      const body = await readJson(request);
      const videoId = String(body.videoId || "").trim() || extractYouTubeVideoId(String(body.youtubeUrl || ""));
      if (!videoId) {
        return jsonRes({ error: "A valid videoId or youtubeUrl is required." }, 400);
      }
      const [timelines, filmMeta, { userProf }] = await Promise.all([
        loadAllTimelinesMap(env, fbCfg, kv),
        loadFilmCatalogMap(env, fbCfg, kv),
        loadActorTeamContext(env, fbCfg, kv, actor)
      ]);
      const existing = filmMeta?.[videoId] || null;
      if (existing) {
        if (!canActorManageFilm(actor, existing)) {
          return jsonRes({ error: "Only the film owner or admin can update this film." }, 403);
        }
      } else if (videoId.startsWith("upl_")) {
        return jsonRes({ error: "Uploaded film not found." }, 404);
      } else if (timelines?.[videoId] && !actor.isAdmin) {
        return jsonRes({ error: "Only an admin can update system film metadata." }, 403);
      }
      const actorWithProfile = { ...actor, name: userProf?.name || actor.email || "" };
      const result = applyFilmMetaPatch(filmMeta, timelines, body, actorWithProfile);
      if (result.error) return jsonRes({ error: result.error }, result.status || 400);
      await saveFilmCatalogEntry(env, fbCfg, kv, result.meta);
      return jsonRes({ ok: true, meta: result.meta });
    }

    if (p === "/api/film/playlists" && request.method === "GET") {
      const [filmPlaylists, { teamIds }] = await Promise.all([
        getCached("film:playlists", 120_000, async () => {
          const fsCfg = await getSystemConfigFromFirestore("filmPlaylists", fbCfg);
          if (fsCfg?.playlists) return fsCfg.playlists;
          return kvGet(env, "filmPlaylists", () => ({}));
        }),
        loadActorTeamContext(env, fbCfg, kv, actor)
      ]);
      const playlists = Object.values(filmPlaylists || {})
        .filter((pl) => {
          if (!pl) return false;
          if (actor.isAdmin) return true;
          const plMeta = {
            ...pl,
            sourceType: "youtube",
            visibility: pl.visibility || (cleanStringList(pl.assignedTeamIds).length ? "team" : (pl.ownerUid || pl.uploaderUid ? "private" : "system"))
          };
          return canActorAccessFilm(actor, plMeta, teamIds);
        })
        .sort((a, b) => (Number(b.updatedAt || 0) - Number(a.updatedAt || 0)));
      return jsonRes({ playlists });
    }

    if (p === "/api/film/playlists" && request.method === "POST") {
      const body = await readJson(request);
      const fsCfg = await getSystemConfigFromFirestore("filmPlaylists", fbCfg);
      const [kvPlaylists, filmMeta, timelines, { teamIds, userProf }] = await Promise.all([
        fsCfg?.playlists ? Promise.resolve(fsCfg.playlists) : kvGet(env, "filmPlaylists", () => ({})),
        loadFilmCatalogMap(env, fbCfg, kv),
        loadAllTimelinesMap(env, fbCfg, kv),
        loadActorTeamContext(env, fbCfg, kv, actor)
      ]);
      const filmPlaylists = { ...(fsCfg?.playlists || kvPlaylists || {}) };
      const candidatePlId = extractYouTubePlaylistId(String(body.playlistUrl || body.url || ""));
      if (candidatePlId && filmPlaylists[candidatePlId] && !canActorManageFilm(actor, filmPlaylists[candidatePlId])) {
        return jsonRes({ error: "Only the playlist owner or admin can update this playlist subscription." }, 403);
      }
      const prevMetaSnapshot = new Map(Object.entries(filmMeta).map(([k, v]) => [k, JSON.stringify(v)]));
      const actorWithProfile = { ...actor, name: userProf?.name || actor.email || "" };
      try {
        const result = await subscribeFilmPlaylist({
          body,
          filmPlaylists,
          filmMeta,
          timelines,
          actor: actorWithProfile,
          actorTeamIds: teamIds
        });
        if (result.error) return jsonRes({ error: result.error }, result.status || 400);
        const changedMeta = Object.values(filmMeta || {}).filter(
          m => m?.videoId && JSON.stringify(m) !== prevMetaSnapshot.get(m.videoId)
        );
        await Promise.all([
          saveSystemConfigToFirestore("filmPlaylists", { playlists: filmPlaylists }, fbCfg),
          ...changedMeta.slice(0, 40).map(m => saveFilmCatalogEntry(env, fbCfg, kv, m))
        ]);
        invalidateCache("film:playlists");
        return jsonRes(result, 201);
      } catch (err) {
        return jsonRes({ error: err?.message || "Could not subscribe to playlist." }, 400);
      }
    }

    if (p === "/api/film/playlists/sync" && request.method === "POST") {
      const body = await readJson(request);
      const fsCfg = await getSystemConfigFromFirestore("filmPlaylists", fbCfg);
      const [kvPlaylists, filmMeta, timelines, { teamIds, userProf }] = await Promise.all([
        fsCfg?.playlists ? Promise.resolve(fsCfg.playlists) : kvGet(env, "filmPlaylists", () => ({})),
        loadFilmCatalogMap(env, fbCfg, kv),
        loadAllTimelinesMap(env, fbCfg, kv),
        loadActorTeamContext(env, fbCfg, kv, actor)
      ]);
      const filmPlaylists = { ...(fsCfg?.playlists || kvPlaylists || {}) };
      const targetId = body.playlistId ? (extractYouTubePlaylistId(body.playlistId) || String(body.playlistId).trim()) : "";
      if (targetId && filmPlaylists[targetId] && !canActorManageFilm(actor, filmPlaylists[targetId])) {
        return jsonRes({ error: "Only the playlist owner or admin can sync this playlist." }, 403);
      }
      const prevMetaSnapshot = new Map(Object.entries(filmMeta).map(([k, v]) => [k, JSON.stringify(v)]));
      const actorWithProfile = { ...actor, name: userProf?.name || actor.email || "" };
      try {
        const result = await syncFilmPlaylists({
          playlistId: body.playlistId || "",
          filmPlaylists,
          filmMeta,
          timelines,
          actor: actorWithProfile,
          actorTeamIds: teamIds
        });
        if (result.error) return jsonRes({ error: result.error }, result.status || 400);
        const changedMeta = Object.values(filmMeta || {}).filter(
          m => m?.videoId && JSON.stringify(m) !== prevMetaSnapshot.get(m.videoId)
        );
        await Promise.all([
          saveSystemConfigToFirestore("filmPlaylists", { playlists: filmPlaylists }, fbCfg),
          ...changedMeta.slice(0, 40).map(m => saveFilmCatalogEntry(env, fbCfg, kv, m))
        ]);
        invalidateCache("film:playlists");
        return jsonRes(result);
      } catch (err) {
        return jsonRes({ error: err?.message || "Could not sync playlist." }, 400);
      }
    }

    const playlistDeleteMatch = p.match(/^\/api\/film\/playlists\/([^/]+)$/);
    if ((p === "/api/film/playlists" || playlistDeleteMatch) && request.method === "DELETE") {
      const body = p === "/api/film/playlists" ? await readJson(request) : {};
      const targetId = decodeURIComponent(
        playlistDeleteMatch?.[1] || url.searchParams.get("id") || body.playlistId || ""
      ).trim();
      if (!targetId) return jsonRes({ error: "Playlist id is required." }, 400);
      const fsCfg = await getSystemConfigFromFirestore("filmPlaylists", fbCfg);
      const filmPlaylists = { ...(fsCfg?.playlists || (await kvGet(env, "filmPlaylists", () => ({}))) || {}) };
      if (!filmPlaylists[targetId]) {
        return jsonRes({ error: "Playlist subscription not found." }, 404);
      }
      if (!canActorManageFilm(actor, filmPlaylists[targetId])) {
        return jsonRes({ error: "Only the playlist owner or admin can delete this playlist subscription." }, 403);
      }
      delete filmPlaylists[targetId];
      await saveSystemConfigToFirestore("filmPlaylists", { playlists: filmPlaylists }, fbCfg);
      invalidateCache("film:playlists");
      return jsonRes({ ok: true, deletedId: targetId });
    }

    if ((p === "/api/ai/youtube-tactical-timeline" || p === "/api/ai/film-timeline") && request.method === "POST") {
      const body = await readJson(request);
      const candidateVideoId = String(body.videoId || "").trim() || extractYouTubeVideoId(String(body.youtubeUrl || ""));
      const [{ teamIds, userProf, teams }, preMeta] = await Promise.all([
        loadActorTeamContext(env, fbCfg, kv, actor),
        candidateVideoId ? loadFilmCatalogEntryById(env, fbCfg, kv, candidateVideoId) : Promise.resolve(null)
      ]);
      if (candidateVideoId.startsWith("upl_") && !preMeta) {
        return jsonRes({ error: "Uploaded film not found." }, 404);
      }
      if (preMeta && !canActorAccessFilm(actor, preMeta, teamIds)) {
        return jsonRes({ error: "Access denied for this film." }, 403);
      }
      const video = await resolveFilmVideoSource(env, fbCfg, kv, body);
      const depth = body.depth === "quick" ? "quick" : "full";
      const [existingTl, filmMeta] = await Promise.all([
        loadTimelineByVideo(env, fbCfg, kv, video.videoId),
        loadFilmCatalogMap(env, fbCfg, kv)
      ]);
      const catalogMeta = filmMeta?.[video.videoId] || preMeta || null;
      if (catalogMeta && !canActorAccessFilm(actor, catalogMeta, teamIds)) {
        return jsonRes({ error: "Access denied for this film." }, 403);
      }
      const actorWithProfile = { ...actor, name: userProf?.name || actor.email || "" };
      if (!body.forceReanalyze && existingTl && existingTl.aiMode === "live-gemini" && Array.isArray(existingTl.keyframes) && existingTl.keyframes.length) {
        if (!filmMeta[video.videoId]) {
          const meta = upsertFilmMetaOnAnalyze(filmMeta, video, body, actorWithProfile);
          await saveFilmCatalogEntry(env, fbCfg, kv, meta);
        }
        const hydratedTl = await hydrateTimelineWithVoiceNotes(env, fbCfg, kv, existingTl, signingSecret);
        return jsonRes({ ...hydratedTl, publishedAt: existingTl.publishedAt || video.publishedAt || "", cached: true });
      }
      const existingProtectedKeyframes = Array.isArray(existingTl?.keyframes)
        ? existingTl.keyframes.filter(
            k => k && (k.origin === "user" || (Array.isArray(k.revisions) && k.revisions.length > 0) || k.coachVerified === true)
          )
        : [];
      const tacticalContext = resolveTacticalContextPayload(
        body,
        deriveTeamFallbackContext({ userProf, teams, body, filmMeta: catalogMeta })
      );
      const timeline = await extractTacticalGameTimeline(video, {
        apiKey: env.GEMINI_API_KEY || "",
        projectId: fbCfg.projectId,
        model: activeModel,
        depth,
        maxKeyframes: Math.max(8, Math.min(40, Number(body.maxKeyframes) || 20)),
        allowDemo: body.allowDemo !== false && video.sourceType !== "upload",
        tacticalContext
      });
      if (timeline.aiMode === "live-gemini") {
        const mergedKeyframes = mergeRescanTimelinePreservingUserWork(
          existingTl?.keyframes || [],
          timeline.keyframes || []
        );
        const saved = {
          ...timeline,
          keyframes: mergedKeyframes,
          publishedAt: timeline.publishedAt || video.publishedAt || "",
          analyzedAt: Date.now()
        };
        const meta = upsertFilmMetaOnAnalyze(filmMeta, video, body, actorWithProfile);
        await Promise.all([
          saveTimelineByVideo(env, fbCfg, kv, saved),
          saveFilmCatalogEntry(env, fbCfg, kv, meta)
        ]);
        let autoHdQueued = false;
        if (body.autoHd !== false && env.GEMINI_API_KEY && ctx?.waitUntil) {
          const priorityRank = (kf) => {
            const o = String(kf?.outcome || "").toLowerCase();
            if (o.includes("penalty")) return 1;
            if (o.includes("6-on-5 goal")) return 2;
            if (o === "goal") return 3;
            if (o.includes("exclusion")) return 4;
            return 9;
          };
          const targets = saved.keyframes
            .map((kf, idx) => ({ kf, idx, rank: priorityRank(kf) }))
            .filter(x => !x.kf.hdVerified && x.rank <= 4)
            .sort((a, b) => a.rank - b.rank || a.idx - b.idx)
            .slice(0, 3);
          if (targets.length > 0) {
            autoHdQueued = true;
            ctx.waitUntil((async () => {
              try {
                const existingTrace = await loadTraceByVideo(env, fbCfg, kv, video.videoId).catch(() => null);
                const savedCourtCalibration = resolveSavedCourtCalibration({
                  video,
                  keyframes: saved.keyframes,
                  traceEntry: existingTrace
                });
                const results = await Promise.allSettled(
                  targets.map(item =>
                    deepAnalyzePlayClip(video, {
                      tSec: item.kf.tSec,
                      outcomeSec: item.kf.outcomeSec,
                      playStartSec: item.kf.playStartSec,
                      savedCourtCalibration,
                      tacticalContext,
                      apiKey: env.GEMINI_API_KEY || "",
                      projectId: fbCfg.projectId,
                      model: activeModel
                    }).then(upgraded => ({ idx: item.idx, upgraded }))
                  )
                );
                let changed = false;
                const traceStore = existingTrace ? { [video.videoId]: existingTrace } : {};
                let lastTraceEntry = null;
                for (const r of results) {
                  if (r.status === "fulfilled" && saved.keyframes[r.value.idx]) {
                    const mergedPlay = mergeAiUpgradePreservingUserWork(saved.keyframes[r.value.idx], r.value.upgraded);
                    saved.keyframes[r.value.idx] = mergedPlay;
                    changed = true;
                    if (r.value.upgraded?.courtCalibration || r.value.upgraded?.keyBeatDetections?.length) {
                      const clipKey = mergedPlay.id || `clip-${r.value.idx}-${Math.round(mergedPlay.playStartSec ?? mergedPlay.tSec ?? 0)}`;
                      const traceRec = recordPass2UnifiedTraceData(traceStore, video, r.value.upgraded, {
                        clipKey,
                        clipStartSec: mergedPlay.playStartSec ?? mergedPlay.tSec,
                        clipEndSec: mergedPlay.outcomeSec
                      });
                      if (traceRec?.entry) {
                        lastTraceEntry = traceRec.entry;
                      }
                    }
                  }
                }
                if (changed) {
                  saved.hdUpgradedCount = saved.keyframes.filter(k => k?.hdVerified).length;
                  await Promise.all([
                    saveTimelineByVideo(env, fbCfg, kv, saved),
                    lastTraceEntry ? saveTraceByVideo(env, fbCfg, kv, lastTraceEntry) : Promise.resolve()
                  ]);
                } else if (lastTraceEntry) {
                  await saveTraceByVideo(env, fbCfg, kv, lastTraceEntry);
                }
              } catch (_) {
                // Background auto-HD is best-effort; Pass-1 timeline is already saved
              }
            })());
          }
        }
        const hydratedSaved = await hydrateTimelineWithVoiceNotes(env, fbCfg, kv, saved, signingSecret);
        return jsonRes({ ...hydratedSaved, cached: false, autoHdQueued });
      }
      if (existingProtectedKeyframes.length > 0 && existingTl) {
        const hydratedTl = await hydrateTimelineWithVoiceNotes(env, fbCfg, kv, existingTl, signingSecret);
        return jsonRes({ ...hydratedTl, publishedAt: existingTl.publishedAt || video.publishedAt || "", cached: true });
      }
      const hydratedTimeline = await hydrateTimelineWithVoiceNotes(env, fbCfg, kv, timeline, signingSecret);
      return jsonRes({ ...hydratedTimeline, publishedAt: timeline.publishedAt || video.publishedAt || "", cached: false });
    }

    if ((p === "/api/ai/deep-analyze-play" || p === "/api/ai/extract-clip") && request.method === "POST") {
      const body = await readJson(request);
      const candidateVideoId = String(body.videoId || "").trim() || extractYouTubeVideoId(String(body.youtubeUrl || ""));
      const [{ teamIds, userProf, teams }, preMeta] = await Promise.all([
        loadActorTeamContext(env, fbCfg, kv, actor),
        candidateVideoId ? loadFilmCatalogEntryById(env, fbCfg, kv, candidateVideoId) : Promise.resolve(null)
      ]);
      if (candidateVideoId.startsWith("upl_") && !preMeta) {
        return jsonRes({ error: "Uploaded film not found." }, 404);
      }
      if (preMeta && !canActorAccessFilm(actor, preMeta, teamIds)) {
        return jsonRes({ error: "Access denied for this film." }, 403);
      }
      const video = await resolveFilmVideoSource(env, fbCfg, kv, body);
      let activeFilmMeta = preMeta;
      if (video.videoId && video.videoId !== candidateVideoId) {
        const postMeta = await loadFilmCatalogEntryById(env, fbCfg, kv, video.videoId);
        if (postMeta && !canActorAccessFilm(actor, postMeta, teamIds)) {
          return jsonRes({ error: "Access denied for this film." }, 403);
        }
        if (postMeta) activeFilmMeta = postMeta;
      }
      const tSec = Number(body.tSec ?? body.playStartSec ?? body.outcomeSec ?? body.timestampSec ?? 0);
      let tl = await loadTimelineByVideo(env, fbCfg, kv, video.videoId);

      // Zero-waste overlap guard: skip Gemini call if requested clip/moment overlaps an already-extracted HD play
      if (!body.forceRefresh && tl) {
        const overlapHit = findOverlappingExtractedPlay(tl, {
          startSec: body.startSec ?? body.playStartSec,
          endSec: body.endSec ?? body.outcomeSec,
          timestampSec: body.timestampSec ?? (body.tSec !== undefined ? Number(body.tSec) : null),
          minOverlapRatio: 0.5
        });
        if (overlapHit.matched) {
          const hydrated = await hydrateClipAndKeyframesWithVoiceNotes(
            env,
            fbCfg,
            kv,
            overlapHit.play,
            tl.keyframes || [],
            signingSecret
          );
          return jsonRes({
            ok: true,
            reused: true,
            overlapRatio: overlapHit.overlapRatio,
            overlapSec: overlapHit.overlapSec,
            keyframeIdx: overlapHit.index,
            play: hydrated.play,
            keyframes: hydrated.keyframes || []
          });
        }
      }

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

      const existingTraceForCal = await loadTraceByVideo(env, fbCfg, kv, video.videoId).catch(() => null);
      const savedCourtCalibration = resolveSavedCourtCalibration({
        overrideCal: body.courtCalibration || existingKf?.courtCalibration || null,
        video,
        keyframes: tl?.keyframes,
        traceEntry: existingTraceForCal
      });

      const tacticalContext = resolveTacticalContextPayload(
        body,
        deriveTeamFallbackContext({ userProf, teams, body, filmMeta: activeFilmMeta })
      );
      const upgraded = await deepAnalyzePlayClip(video, {
        tSec,
        outcomeSec,
        playStartSec,
        startSec: body.startSec,
        endSec: body.endSec,
        fps: body.fps,
        savedCourtCalibration,
        tacticalContext,
        apiKey: env.GEMINI_API_KEY || "",
        projectId: fbCfg.projectId,
        model: activeModel
      });

      if (!tl || typeof tl !== "object") {
        tl = {
          videoId: video.videoId,
          youtubeUrl: video.youtubeUrl || "",
          sourceType: video.sourceType || "youtube",
          title: video.title || "Match Film",
          thumbnail: video.thumbnail || "",
          aiMode: "live-gemini",
          analyzedAt: Date.now(),
          keyframes: []
        };
      }
      if (!Array.isArray(tl.keyframes)) tl.keyframes = [];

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

      let finalIdx = idx;
      let savedPlay;
      if (idx >= 0 && tl.keyframes[idx]) {
        savedPlay = mergeAiUpgradePreservingUserWork(tl.keyframes[idx], upgraded);
        tl.keyframes[idx] = savedPlay;
        tl.hdUpgradedCount = tl.keyframes.filter(k => k?.hdVerified).length;
      } else {
        savedPlay = {
          id: `clip-${Date.now().toString(36)}`,
          quarter: upgraded.quarter || "Q1",
          ...upgraded
        };
        tl.keyframes.push(savedPlay);
        tl.keyframes.sort((a, b) => Number(a.playStartSec ?? a.tSec ?? 0) - Number(b.playStartSec ?? b.tSec ?? 0));
        finalIdx = tl.keyframes.indexOf(savedPlay);
      }

      // Persist unified court homography + beat player detections into filmTraceStore in parallel
      let savedTraceCount = 0;
      const tracePromise = (async () => {
        if (!upgraded.courtCalibration && !upgraded.keyBeatDetections?.length) return;
        const traceStore = {};
        const existingTrace = existingTraceForCal || (await loadTraceByVideo(env, fbCfg, kv, video.videoId));
        if (existingTrace) traceStore[video.videoId] = existingTrace;
        const clipKey = savedPlay.id || body.clipKey || (finalIdx >= 0 ? `clip-${finalIdx}-${Math.round(savedPlay.playStartSec ?? savedPlay.tSec ?? 0)}` : undefined);
        const traceRec = recordPass2UnifiedTraceData(traceStore, video, upgraded, {
          clipKey,
          clipStartSec: savedPlay.playStartSec ?? savedPlay.tSec,
          clipEndSec: savedPlay.outcomeSec
        });
        if (traceRec?.entry) {
          savedTraceCount = traceRec.savedFrames?.length || 0;
          await saveTraceByVideo(env, fbCfg, kv, traceRec.entry);
        }
      })();

      await Promise.all([
        saveTimelineByVideo(env, fbCfg, kv, tl),
        tracePromise
      ]);

      const hydrated = await hydrateClipAndKeyframesWithVoiceNotes(
        env,
        fbCfg,
        kv,
        savedPlay,
        tl.keyframes,
        signingSecret
      );
      return jsonRes({
        ok: true,
        reused: false,
        keyframeIdx: finalIdx,
        play: hydrated.play,
        keyframes: hydrated.keyframes,
        savedTraceCount
      });
    }

    if (p === "/api/ai/detect-frame" && request.method === "POST") {
      const body = await readJson(request);
      const youtubeUrl = String(body.youtubeUrl || "").trim();
      const rawVideoId = String(body.videoId || "").trim();
      const imageBase64 = typeof body.imageBase64 === "string" ? body.imageBase64 : "";
      if (!youtubeUrl && !rawVideoId && !imageBase64) {
        return jsonRes({ error: "youtubeUrl, videoId, or imageBase64 is required." }, 400);
      }
      const candidateVideoId = rawVideoId || extractYouTubeVideoId(youtubeUrl);
      let cachedTeamIds = null;
      let activeFilmMeta = null;
      if (candidateVideoId) {
        const [{ teamIds }, preMeta] = await Promise.all([
          loadActorTeamContext(env, fbCfg, kv, actor),
          loadFilmCatalogEntryById(env, fbCfg, kv, candidateVideoId)
        ]);
        cachedTeamIds = teamIds;
        activeFilmMeta = preMeta;
        if (candidateVideoId.startsWith("upl_") && !preMeta) {
          return jsonRes({ error: "Uploaded film not found." }, 404);
        }
        if (preMeta && !canActorAccessFilm(actor, preMeta, teamIds)) {
          return jsonRes({ error: "Access denied for this film." }, 403);
        }
      }
      const video = (youtubeUrl || rawVideoId)
        ? await resolveFilmVideoSource(env, fbCfg, kv, { youtubeUrl, videoId: rawVideoId })
        : { youtubeUrl: "", videoId: "" };
      if (video.videoId && video.videoId !== candidateVideoId) {
        const [teamCtx, postMeta] = await Promise.all([
          cachedTeamIds ? Promise.resolve({ teamIds: cachedTeamIds }) : loadActorTeamContext(env, fbCfg, kv, actor),
          loadFilmCatalogEntryById(env, fbCfg, kv, video.videoId)
        ]);
        if (postMeta && !canActorAccessFilm(actor, postMeta, teamCtx.teamIds)) {
          return jsonRes({ error: "Access denied for this film." }, 403);
        }
        if (postMeta) activeFilmMeta = postMeta;
      }
      const ts = Number(body.timestampSec) || 0;
      const traceStore = {};
      if (video.videoId) {
        const loaded = await loadTraceByVideo(env, fbCfg, kv, video.videoId);
        if (loaded) traceStore[video.videoId] = loaded;
      }
      if (!body.forceRefresh && video.videoId && !imageBase64) {
        const hit = findCachedAiFrame(traceStore, video.videoId, ts, 2);
        if (
          hit &&
          hit.modelUsed &&
          !/lite/i.test(hit.modelUsed) &&
          Array.isArray(hit.pins) &&
          hit.pins.length >= 5
        ) {
          return jsonRes(formatCachedAiDetection(video, hit));
        }
      }
      try {
        const tacticalContext = await resolveActorTacticalContext(env, fbCfg, kv, actor, body, { filmMeta: activeFilmMeta });
        const detected = await detectFramePlayersAndCourt(video, {
          timestampSec: ts,
          imageBase64,
          offenseCapColor: body.offenseCapColor === "dark" ? "dark" : "white",
          attackDirection: body.attackDirection === "left-cage" || body.attackDirection === "right-cage" ? body.attackDirection : "",
          tacticalContext,
          model: activeModel,
          apiKey: env.GEMINI_API_KEY || "",
          projectId: fbCfg.projectId
        });
        let rec = null;
        if (video.videoId) {
          rec = recordAiFrameDetection(traceStore, video, detected);
          if (rec) {
            await saveTraceByVideo(env, fbCfg, kv, rec.entry);
          }
        }
        return jsonRes({
          ...detected,
          cached: false,
          ...(rec ? { savedViewId: rec.viewId, savedFrameId: rec.frameId } : {})
        });
      } catch (err) {
        return jsonRes({ error: err?.message || "AI frame detection failed. Please try again." }, 502);
      }
    }

    if (p === "/api/ai/play-voice" && request.method === "POST") {
      const body = await readJson(request);
      const rawScript = String(body.script || "").trim();
      if (!rawScript) {
        return jsonRes({ error: "script is required." }, 400);
      }
      const script = rawScript.slice(0, 900);
      const playKey = String(body.playKey || "play").trim().slice(0, 120);
      const hash = await sha256Hex(`${playKey}::${script}`);
      const bucket = env.MEDIA_BUCKET || env.FILM_MEDIA;
      const r2Key = `play-voice/${hash}.mp3`;

      try {
        if (bucket) {
          const hit = await bucket.head(r2Key);
          if (hit) {
            const audioUrl = await buildSignedPlayVoiceUrl(hash, 21600, signingSecret);
            return jsonRes({
              ok: true,
              audioUrl,
              cached: true,
              mimeType: hit.httpMetadata?.contentType || "audio/mpeg"
            });
          }
        } else {
          const kvHit = await kvGetOptional(env, `playVoice:${hash}`);
          if (kvHit?.base64) {
            const audioUrl = await buildSignedPlayVoiceUrl(hash, 21600, signingSecret);
            return jsonRes({
              ok: true,
              audioUrl,
              cached: true,
              mimeType: kvHit.mimeType || "audio/mpeg"
            });
          }
        }
      } catch {
        // fall through to synthesis
      }

      const geminiKey = String(env.GEMINI_API_KEY || "").trim();
      if (!geminiKey) {
        return jsonRes({ ok: true, fallback: "web-speech", script });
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
          return jsonRes({ ok: true, fallback: "web-speech", script });
        }
        const ttsJson = await ttsRes.json();
        const part = ttsJson?.candidates?.[0]?.content?.parts?.find((pt) => pt?.inlineData?.data);
        const rawB64 = part?.inlineData?.data;
        if (!rawB64) {
          return jsonRes({ ok: true, fallback: "web-speech", script });
        }

        const rawMime = String(part?.inlineData?.mimeType || "audio/L16;codec=pcm;rate=24000");
        const rawBytes = base64ToBytes(rawB64);
        let finalBytes = rawBytes;
        let finalMime = rawMime;

        if (/audio\/(?:l16|pcm)/i.test(rawMime)) {
          const rateMatch = rawMime.match(/rate=(\d+)/i);
          const sampleRate = rateMatch ? Math.max(8000, Math.min(48000, Number(rateMatch[1]))) : 24000;
          finalBytes = pcmToWavBytes(rawBytes, sampleRate, 1, 16);
          finalMime = "audio/wav";
        }

        if (bucket) {
          await bucket.put(r2Key, finalBytes, {
            httpMetadata: { contentType: finalMime }
          });
        } else {
          await kvPut(env, `playVoice:${hash}`, {
            base64: bytesToBase64(finalBytes),
            mimeType: finalMime
          });
        }

        const audioUrl = await buildSignedPlayVoiceUrl(hash, 21600, signingSecret);
        return jsonRes({
          ok: true,
          audioUrl,
          cached: false,
          mimeType: finalMime
        });
      } catch {
        return jsonRes({ ok: true, fallback: "web-speech", script });
      }
    }

    if (p === "/api/ai/narrate-step" && request.method === "POST") {
      const body = await readJson(request);
      const utterance = typeof body.utterance === "string" ? body.utterance.trim() : "";
      const chunks = Array.isArray(body.chunks)
        ? body.chunks.filter((c) => (typeof c === "string" ? c.trim() : String(c?.text || c?.utterance || "").trim()))
        : [];
      if (!utterance && chunks.length === 0) {
        return jsonRes({ error: "utterance or non-empty chunks is required." }, 400);
      }
      try {
        const tacticalContext = await resolveActorTacticalContext(env, fbCfg, kv, actor, body);
        const result = await narratePlayBeat({
          utterance,
          chunks,
          videoTimeSec: body.videoTimeSec,
          currentPlayers: Array.isArray(body.currentPlayers) ? body.currentPlayers : [],
          formation: String(body.formation || "6-on-6 Half-Court"),
          mode: body.mode === "tweak-current" ? "tweak-current" : "next-beat",
          tacticalContext,
          apiKey: env.GEMINI_API_KEY || "",
          projectId: fbCfg.projectId,
          model: activeModel
        });
        return jsonRes({ ok: true, ...result });
      } catch (err) {
        const msg = String(err?.message || "Could not narrate play beat right now.")
          .replace(/AIza[0-9A-Za-z_-]{16,}/g, "[redacted]")
          .replace(/AQ\.[0-9A-Za-z._-]{16,}/g, "[redacted]");
        return jsonRes({ error: msg }, 502);
      }
    }

    if (p === "/api/film/trace" && request.method === "GET") {
      const videoId = String(url.searchParams.get("videoId") || "").trim();
      const [entry, { teamIds }, existingMeta] = await Promise.all([
        loadTraceByVideo(env, fbCfg, kv, videoId),
        loadActorTeamContext(env, fbCfg, kv, actor),
        videoId ? loadFilmCatalogEntryById(env, fbCfg, kv, videoId) : Promise.resolve(null)
      ]);
      if (existingMeta && !canActorAccessFilm(actor, existingMeta, teamIds)) {
        return jsonRes({ error: "Access denied for this film." }, 403);
      }
      return jsonRes(buildActorTraceResponse(entry, { ...actor, teamIds }, videoId));
    }

    if (p === "/api/film/trace" && request.method === "POST") {
      const body = await readJson(request);
      const vid = String(body.videoId || "").trim() || extractYouTubeVideoId(String(body.youtubeUrl || ""));
      const [{ teamIds, userProf }, existingMeta] = await Promise.all([
        loadActorTeamContext(env, fbCfg, kv, actor),
        vid ? loadFilmCatalogEntryById(env, fbCfg, kv, vid) : Promise.resolve(null)
      ]);
      if (existingMeta && !canActorAccessFilm(actor, existingMeta, teamIds)) {
        return jsonRes({ error: "Access denied for this film." }, 403);
      }
      const store = {};
      if (vid) {
        const existing = await loadTraceByVideo(env, fbCfg, kv, vid);
        if (existing) store[vid] = existing;
      }
      const vis = body.visibility === "private" ? "private" : body.visibility === "team" ? "team" : "system";
      const stampedBody = {
        ...body,
        ...(body.view ? {
          view: {
            ...body.view,
            authorUid: body.view.authorUid || actor.uid,
            authorRole: body.view.authorRole || actor.role,
            teamId: body.view.teamId || userProf.activeTeamId || undefined,
            visibility: body.view.visibility || (body.view.source === "ai" ? "system" : vis)
          }
        } : {}),
        ...(body.frame ? {
          frame: {
            ...body.frame,
            authorUid: body.frame.authorUid || actor.uid,
            authorRole: body.frame.authorRole || actor.role,
            teamId: body.frame.teamId || userProf.activeTeamId || undefined,
            visibility: body.frame.visibility || (body.frame.source === "ai" ? "system" : vis)
          }
        } : {})
      };
      const result = applyFilmTraceMutation(store, stampedBody);
      if (result.error) return jsonRes({ error: result.error }, result.status || 400);
      if (result.entry) {
        await saveTraceByVideo(env, fbCfg, kv, result.entry);
      }
      return jsonRes(buildActorTraceResponse(result.entry, { ...actor, teamIds }, result.videoId));
    }

    if (p === "/api/ai/film-play" && request.method === "POST") {
      const body = await readJson(request);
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
        return jsonRes({ error: "videoId or youtubeUrl is required." }, 400);
      }
      const [{ teamIds, userProf }, existingMeta] = await Promise.all([
        loadActorTeamContext(env, fbCfg, kv, actor),
        loadFilmCatalogEntryById(env, fbCfg, kv, videoId)
      ]);
      if (existingMeta && !canActorAccessFilm(actor, existingMeta, teamIds)) {
        return jsonRes({ error: "Access denied for this film." }, 403);
      }
      let tl = await loadTimelineByVideo(env, fbCfg, kv, videoId);
      if (!tl || typeof tl !== "object") {
        tl = {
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
      if (!Array.isArray(tl.keyframes)) tl.keyframes = [];
      const created = createUserFilmKeyframe({
        ...body,
        authorUid: actor.uid,
        authorEmail: actor.email,
        authorName: body.authorName || userProf.name,
        authorRole: body.authorRole || (actor.role === "player" ? "player" : "coach"),
        teamId: body.teamId || userProf.activeTeamId || undefined
      });
      tl.keyframes.push(created);
      tl.keyframes.sort((a, b) => Number(a.playStartSec ?? a.tSec ?? 0) - Number(b.playStartSec ?? b.tSec ?? 0));
      const keyframeIdx = tl.keyframes.indexOf(created);
      await saveTimelineByVideo(env, fbCfg, kv, tl);
      const hydrated = await hydrateClipAndKeyframesWithVoiceNotes(
        env,
        fbCfg,
        kv,
        created,
        tl.keyframes,
        signingSecret
      );
      return jsonRes({ ok: true, keyframeIdx, play: hydrated.play, keyframes: hydrated.keyframes }, 201);
    }

    if (p === "/api/ai/film-play" && request.method === "PATCH") {
      const body = await readJson(request);
      let videoId = String(body.videoId || "").trim();
      if (!videoId && body.youtubeUrl) {
        try {
          const v = await resolveYouTubeUrl(String(body.youtubeUrl));
          videoId = v.videoId;
        } catch {
          // ignore
        }
      }
      const [tl, { teamIds, userProf }, existingMeta] = await Promise.all([
        loadTimelineByVideo(env, fbCfg, kv, videoId),
        loadActorTeamContext(env, fbCfg, kv, actor),
        videoId ? loadFilmCatalogEntryById(env, fbCfg, kv, videoId) : Promise.resolve(null)
      ]);
      if (existingMeta && !canActorAccessFilm(actor, existingMeta, teamIds)) {
        return jsonRes({ error: "Access denied for this film." }, 403);
      }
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
        return jsonRes({ error: "Film play not found." }, 404);
      }
      if (body.action === "delete" || body.delete === true) {
        tl.keyframes.splice(idx, 1);
        await saveTimelineByVideo(env, fbCfg, kv, tl);
        const hydratedDel = await hydrateClipAndKeyframesWithVoiceNotes(env, fbCfg, kv, null, tl.keyframes, signingSecret);
        return jsonRes({ ok: true, deleted: true, total: tl.keyframes.length, keyframes: hydratedDel.keyframes });
      }
      const deleteRevisionId = String(body.deleteRevisionId || body.patch?.deleteRevisionId || "").trim();
      if (deleteRevisionId) {
        const cur = tl.keyframes[idx];
        const existingRevs = Array.isArray(cur.revisions) ? cur.revisions : [];
        const revIdx = existingRevs.findIndex((r) => r && r.id === deleteRevisionId);
        if (revIdx < 0) {
          return jsonRes({ error: "Film play version not found." }, 404);
        }
        const targetRev = existingRevs[revIdx];
        const isCoachOrAdmin =
          actor.isAdmin ||
          actor.role === "admin" ||
          actor.role === "coach" ||
          Boolean(existingMeta && canActorManageFilm(actor, existingMeta));
        const isAuthor =
          (targetRev.authorUid && actor.uid && targetRev.authorUid === actor.uid) ||
          (targetRev.authorEmail &&
            actor.email &&
            targetRev.authorEmail.toLowerCase() === actor.email.toLowerCase());
        if (!isCoachOrAdmin && !isAuthor) {
          return jsonRes(
            { error: "Only the version author, coach, or admin can delete this play version." },
            403
          );
        }
        const remainingRevs = existingRevs.filter((r) => r && r.id !== deleteRevisionId);
        if (remainingRevs.length === 0 && cur.origin === "user" && !cur.aiOriginal) {
          tl.keyframes.splice(idx, 1);
          await saveTimelineByVideo(env, fbCfg, kv, tl);
          const hydratedDel = await hydrateClipAndKeyframesWithVoiceNotes(
            env,
            fbCfg,
            kv,
            null,
            tl.keyframes,
            signingSecret
          );
          return jsonRes({
            ok: true,
            deleted: true,
            deletedRevisionId: deleteRevisionId,
            total: tl.keyframes.length,
            keyframes: hydratedDel.keyframes
          });
        }
        let updatedPlay;
        if (remainingRevs.length > 0) {
          const latestRev = remainingRevs[remainingRevs.length - 1];
          updatedPlay = {
            ...cur,
            revisions: remainingRevs,
            outcome: latestRev.label || cur.outcome || cur.label,
            label: latestRev.label || cur.label || cur.outcome,
            ...(latestRev.playCall ? { playCall: latestRev.playCall } : {}),
            ...(latestRev.formation ? { formation: latestRev.formation } : {}),
            ...(latestRev.description !== undefined ? { callout: latestRev.description } : {}),
            ...(latestRev.tactical2D ? { tactical2D: latestRev.tactical2D } : {}),
            ...(latestRev.matchedPlayId ? { matchedPlayId: latestRev.matchedPlayId } : {}),
            ...(latestRev.endSec !== undefined
              ? { endSec: latestRev.endSec, outcomeSec: latestRev.endSec }
              : {}),
            coachVerified: remainingRevs.some((r) => r.authorRole === "coach")
          };
          if (!latestRev.playCall) delete updatedPlay.playCall;
          if (!latestRev.matchedPlayId) delete updatedPlay.matchedPlayId;
        } else {
          const aiOrig = cur.aiOriginal || {};
          updatedPlay = {
            ...cur,
            revisions: [],
            coachVerified: false,
            ...(aiOrig.label ? { outcome: aiOrig.label, label: aiOrig.label } : {}),
            ...(aiOrig.description !== undefined ? { callout: aiOrig.description } : {}),
            ...(aiOrig.formation ? { formation: aiOrig.formation } : {}),
            ...(aiOrig.tactical2D ? { tactical2D: aiOrig.tactical2D } : {}),
            ...(aiOrig.endSec !== undefined ? { endSec: aiOrig.endSec, outcomeSec: aiOrig.endSec } : {})
          };
          delete updatedPlay.playCall;
          delete updatedPlay.matchedPlayId;
        }
        tl.keyframes[idx] = updatedPlay;
        await saveTimelineByVideo(env, fbCfg, kv, tl);
        const hydratedRevDel = await hydrateClipAndKeyframesWithVoiceNotes(
          env,
          fbCfg,
          kv,
          updatedPlay,
          tl.keyframes,
          signingSecret
        );
        return jsonRes({
          ok: true,
          deletedRevisionId: deleteRevisionId,
          keyframeIdx: idx,
          play: hydratedRevDel.play,
          keyframes: hydratedRevDel.keyframes
        });
      }
      const next = applyFilmKeyframePatch(
        tl.keyframes[idx],
        {
          ...body,
          authorUid: actor.uid,
          authorEmail: actor.email,
          authorName: body.authorName || userProf.name,
          teamId: body.teamId || userProf.activeTeamId || undefined
        },
        idx
      );
      tl.keyframes[idx] = next;
      tl.keyframes.sort((a, b) => Number(a.playStartSec ?? a.tSec ?? 0) - Number(b.playStartSec ?? b.tSec ?? 0));
      const nextIdx = tl.keyframes.indexOf(next);
      await saveTimelineByVideo(env, fbCfg, kv, tl);
      const hydratedPatch = await hydrateClipAndKeyframesWithVoiceNotes(env, fbCfg, kv, next, tl.keyframes, signingSecret);
      return jsonRes({ ok: true, keyframeIdx: nextIdx, play: hydratedPatch.play, keyframes: hydratedPatch.keyframes });
    }

    if (p === "/api/ai/assistant" && request.method === "POST") {
      const body = await readJson(request);
      try {
        const tacticalContext = await resolveActorTacticalContext(env, fbCfg, kv, actor, body);
        const result = await runAiAssistantWithGemini({
          apiKey: env.GEMINI_API_KEY || "",
          projectId: fbCfg.projectId,
          model: activeModel,
          mode: body.mode || "auto",
          message: body.message || "",
          history: Array.isArray(body.history) ? body.history : [],
          appContext: body.appContext && typeof body.appContext === "object" ? body.appContext : {},
          tacticalContext
        });
        return jsonRes(result);
      } catch (err) {
        return jsonRes({ error: err.message || "AI Assistant could not respond right now." }, 400);
      }
    }

    if (p === "/api/ai/transcribe" && request.method === "POST") {
      const body = await readJson(request);
      try {
        const res = await transcribeAudioWithGemini({
          apiKey: env.GEMINI_API_KEY || "",
          projectId: fbCfg.projectId,
          model: activeModel,
          audioBase64: body.audioBase64 || "",
          mimeType: body.mimeType || "audio/mp4"
        });
        return jsonRes(res);
      } catch (err) {
        return jsonRes({ error: err.message || "Could not transcribe voice note." }, 400);
      }
    }

    if (p === "/api/ai/youtube-to-drills" && request.method === "POST") {
      const body = await readJson(request);
      const video = await resolveYouTubeUrl(String(body.youtubeUrl || ""));
      const tacticalContext = await resolveActorTacticalContext(env, fbCfg, kv, actor, body);
      const res = await analyzeYouTubeVideoToDrills(video, {
        apiKey: env.GEMINI_API_KEY || "",
        projectId: fbCfg.projectId,
        model: activeModel,
        maxDrills: Math.max(1, Math.min(12, Number(body.maxDrills) || 8)),
        side: body.side || "both",
        tacticalContext,
        allowSimulation: true
      });
      const added = (res.drills || []).map(d => ({ ...d, status: "published", visibility: "system", coachUid: actor.uid }));
      await Promise.all(added.map(d => saveCustomDrillToFirestore(d, fbCfg)));
      invalidateCache("drills:custom");
      return jsonRes({ ok: true, count: added.length, drills: added }, 201);
    }

    // ---------- STATIC MULTI-PAGE EDITORIAL SITE & APP (/app) ----------
    if (env.ASSETS) {
      if (p === "/" && url.searchParams.get("join")) {
        return Response.redirect(new URL(`/app${url.search}`, url.origin).toString(), 302);
      }
      const routeMap = {
        "/": "/landing.html",
        "/platform": "/platform.html",
        "/platform/": "/platform.html",
        "/pricing": "/pricing.html",
        "/pricing/": "/pricing.html",
        "/about": "/about.html",
        "/about/": "/about.html",
        "/app": "/app/index.html",
        "/app/": "/app/index.html"
      };
      if (routeMap[p]) {
        return env.ASSETS.fetch(new Request(new URL(routeMap[p], url.origin), request));
      }
      if (p.startsWith("/app/")) {
        const lastSeg = p.split("/").pop() || "";
        if (!lastSeg.includes(".")) {
          return env.ASSETS.fetch(new Request(new URL("/app/index.html", url.origin), request));
        }
      }
      return env.ASSETS.fetch(request);
    }
    return jsonRes({ error: "Not found" }, 404);
  }
};
