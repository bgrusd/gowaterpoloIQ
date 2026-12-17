/**
 * Shared Film Library Metadata, Team Assignment & Playlist Subscription helpers
 * used identically by both the Cloudflare Worker (`worker/index.js`) and Node server (`server/index.js`).
 */

import {
  extractYouTubePlaylistId,
  extractYouTubeVideoId,
  fetchYouTubePlaylistVideos
} from "./youtubeService.js";

const VALID_FILM_VISIBILITIES = new Set(["private", "team", "shared", "system"]);
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function cleanStringList(list) {
  if (!Array.isArray(list)) return [];
  const seen = new Set();
  const out = [];
  for (const item of list) {
    const clean = String(item || "").trim();
    if (clean && !seen.has(clean)) {
      seen.add(clean);
      out.push(clean);
    }
  }
  return out;
}

export function cleanEmailList(val, max = 50) {
  const rawItems = Array.isArray(val)
    ? val
    : typeof val === "string"
    ? val.split(/[\s,;]+/)
    : [];
  const seen = new Set();
  const out = [];
  for (const item of rawItems) {
    const clean = String(item || "").trim().toLowerCase();
    if (!clean || !EMAIL_RE.test(clean) || seen.has(clean)) continue;
    seen.add(clean);
    out.push(clean);
    if (out.length >= max) break;
  }
  return out;
}

export function cleanUidList(val, max = 50) {
  const rawItems = Array.isArray(val)
    ? val
    : typeof val === "string"
    ? val.split(/[\s,;]+/)
    : [];
  const seen = new Set();
  const out = [];
  for (const item of rawItems) {
    const clean = String(item || "").trim();
    if (!clean || seen.has(clean)) continue;
    seen.add(clean);
    out.push(clean);
    if (out.length >= max) break;
  }
  return out;
}

export function normalizeFilmVisibility(vis, sourceType = "youtube", { isAdmin = false, fallback } = {}) {
  const src = sourceType === "upload" ? "upload" : "youtube";
  const defaultFallback = src === "upload" ? "private" : "system";
  const rawFallback = typeof fallback === "string" ? fallback.trim().toLowerCase() : "";
  const validFallback = VALID_FILM_VISIBILITIES.has(rawFallback) ? rawFallback : defaultFallback;
  const raw = typeof vis === "string" ? vis.trim().toLowerCase() : "";

  if (!VALID_FILM_VISIBILITIES.has(raw)) {
    return validFallback;
  }
  if (raw === "system" && !isAdmin) {
    return validFallback === "system" ? "private" : validFallback;
  }
  return raw;
}

export function canActorAccessFilm(actor, meta, actorTeamIds = null) {
  if (!actor) return false;
  if (actor.isAdmin) return true;
  const vid = String(meta?.videoId || "");
  const isUpload = meta?.sourceType === "upload" || vid.startsWith("upl_");
  const sourceType = isUpload ? "upload" : "youtube";
  const vis = normalizeFilmVisibility(meta?.visibility, sourceType, { isAdmin: true });
  if (vis === "system") return true;

  const uid = String(actor.uid || "").trim();
  if (uid && (meta?.ownerUid === uid || meta?.uploaderUid === uid)) return true;

  const resolvedTeamIds = Array.isArray(actorTeamIds)
    ? actorTeamIds
    : (Array.isArray(actor.teamIds) ? actor.teamIds : []);
  if (vis === "team" || vis === "shared") {
    const teamSet = new Set(cleanStringList(resolvedTeamIds));
    const assigned = cleanStringList(meta?.assignedTeamIds);
    if (assigned.some((tid) => teamSet.has(tid))) return true;
  }

  if (vis === "shared") {
    if (uid && cleanUidList(meta?.sharedWithUids).includes(uid)) return true;
    const email = String(actor.email || "").trim().toLowerCase();
    if (email && cleanEmailList(meta?.sharedWithEmails).includes(email)) return true;
  }

  return false;
}

export function canActorManageFilm(actor, meta) {
  if (!actor) return false;
  if (actor.isAdmin) return true;
  const uid = String(actor.uid || "").trim();
  if (!uid) return false;
  return Boolean(meta && (meta.ownerUid === uid || meta.uploaderUid === uid));
}

export function normalizeDateString(input) {
  const s = String(input || "").trim();
  if (!s) return "";
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  return null;
}

export function normalizeOwnerRole(role) {
  return role === "player" ? "player" : "coach";
}

export function deriveFilmStorageMeta(meta = {}, videoId = "") {
  const isUpload = meta?.sourceType === "upload" || String(videoId || "").startsWith("upl_");
  const sourceType = isUpload ? "upload" : "youtube";
  const assignedTeamIds = cleanStringList(meta?.assignedTeamIds);
  const ownerRole = normalizeOwnerRole(meta?.ownerRole);
  const rawVis = typeof meta?.visibility === "string" ? meta.visibility.trim().toLowerCase() : "";

  let storageLabel = "YouTube";
  if (isUpload) {
    if (rawVis === "private") {
      storageLabel = "Private Film";
    } else if (rawVis === "shared") {
      storageLabel = "Shared Film";
    } else if (rawVis === "team" || assignedTeamIds.length > 0 || ownerRole === "coach") {
      storageLabel = "Team Film";
    } else {
      storageLabel = "My Upload";
    }
  }
  return { sourceType, storageLabel };
}

export function buildMergedFilmLibrary({ timelines = {}, filmMeta = {}, query = "", actor = null, actorTeamIds = null, filterTeamId = "" }) {
  const q = String(query || "").trim().toLowerCase();
  const cleanFilterTeamId = String(filterTeamId || "").trim();
  const videoIds = new Set([
    ...Object.keys(timelines || {}),
    ...Object.keys(filmMeta || {})
  ]);

  const games = [];
  for (const videoId of videoIds) {
    const t = timelines?.[videoId] || null;
    const m = filmMeta?.[videoId] || null;
    const hasKeyframes = Boolean(t && Array.isArray(t.keyframes) && t.keyframes.length > 0);
    if (!hasKeyframes && !m) continue;
    if (m?.sourceType === "upload" && m?.uploadStatus && m.uploadStatus !== "ready" && !hasKeyframes) {
      continue;
    }

    const { sourceType, storageLabel } = deriveFilmStorageMeta(m, videoId);
    const isUpload = sourceType === "upload";
    const effectiveMeta = m ? { videoId, ...m, sourceType } : { videoId, sourceType };
    if (actor && !canActorAccessFilm(actor, effectiveMeta, actorTeamIds)) {
      continue;
    }

    const visibility = normalizeFilmVisibility(m?.visibility, sourceType, { isAdmin: true });
    const publishedAt = String(m?.publishedAt || t?.publishedAt || "").trim();
    const recordedDate = String(m?.recordedDate || publishedAt || "").trim();
    const keyframeCount = hasKeyframes ? t.keyframes.length : 0;
    const formations = hasKeyframes
      ? [...new Set(t.keyframes.map(k => k.formation).filter(Boolean))].slice(0, 4)
      : [];
    const sampleCallouts = hasKeyframes
      ? t.keyframes.slice(0, 3).map(k => k.callout).filter(Boolean)
      : [];

    const youtubeUrl = isUpload
      ? ""
      : (m?.youtubeUrl || t?.youtubeUrl || `https://www.youtube.com/watch?v=${videoId}`);
    const thumbnail = isUpload
      ? String(m?.thumbnail || t?.thumbnail || "")
      : (m?.thumbnail || t?.thumbnail || `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`);

    const ownerUid = String(m?.ownerUid || m?.uploaderUid || "");
    const uploaderUid = String(m?.uploaderUid || m?.ownerUid || "");

    const item = {
      videoId,
      sourceType,
      storageLabel,
      visibility,
      youtubeUrl,
      title: m?.title || t?.title || (isUpload ? `Uploaded Game (${videoId})` : `YouTube Game (${videoId})`),
      thumbnail,
      aiMode: t?.aiMode || (hasKeyframes ? "live-gemini" : isUpload ? "uploaded-film" : "playlist-import"),
      keyframeCount,
      analyzed: keyframeCount > 0,
      analyzedAt: Number(t?.analyzedAt || 0),
      formations,
      sampleCallouts,
      publishedAt,
      recordedDate,
      assignedTeamIds: cleanStringList(m?.assignedTeamIds),
      sharedWithUids: cleanUidList(m?.sharedWithUids),
      sharedWithEmails: cleanEmailList(m?.sharedWithEmails),
      tags: cleanStringList(m?.tags),
      coachNotes: String(m?.coachNotes || ""),
      ownerRole: normalizeOwnerRole(m?.ownerRole),
      ownerUid,
      uploaderUid,
      uploaderName: String(m?.uploaderName || ""),
      canManage: canActorManageFilm(actor, effectiveMeta),
      playlistId: m?.playlistId ? String(m.playlistId) : null,
      playlistTitle: m?.playlistTitle ? String(m.playlistTitle) : null,
      ...(Number.isFinite(Number(m?.durationSec || t?.durationSec)) ? { durationSec: Number(m?.durationSec || t?.durationSec) } : {}),
      ...(Number.isFinite(Number(m?.fileSizeBytes)) ? { fileSizeBytes: Number(m.fileSizeBytes) } : {}),
      ...(m?.codec ? { codec: String(m.codec) } : {}),
      ...(m?.r2Key ? { r2Key: String(m.r2Key) } : {}),
      ...(m?.r2ProxyKey ? { r2ProxyKey: String(m.r2ProxyKey) } : {}),
      ...(m?.thumbKey ? { thumbKey: String(m.thumbKey) } : {}),
      ...(m?.team ? { team: String(m.team) } : {}),
      ...(m?.opponent ? { opponent: String(m.opponent) } : {}),
      ...(m?.notes ? { notes: String(m.notes) } : {}),
      updatedAt: Number(m?.updatedAt || t?.analyzedAt || 0)
    };

    if (cleanFilterTeamId && cleanFilterTeamId !== "all") {
      const assignedList = cleanStringList(m?.assignedTeamIds);
      const itemTeamId = String(m?.teamId || "").trim();
      const matchesTeam =
        assignedList.includes(cleanFilterTeamId) || itemTeamId === cleanFilterTeamId;
      const isGlobalSystem = visibility === "system" && assignedList.length === 0 && !itemTeamId;
      const isPersonalUntagged =
        Boolean(actor?.uid && (ownerUid === actor.uid || uploaderUid === actor.uid)) &&
        visibility === "private" &&
        assignedList.length === 0 &&
        !itemTeamId;
      if (!matchesTeam && !isGlobalSystem && !isPersonalUntagged) {
        continue;
      }
    }

    if (q) {
      const hay = `${item.title} ${item.storageLabel} ${item.formations.join(" ")} ${item.sampleCallouts.join(" ")} ${item.tags.join(" ")} ${item.coachNotes} ${item.playlistTitle || ""} ${item.recordedDate}`.toLowerCase();
      if (!hay.includes(q)) continue;
    }

    games.push(item);
  }

  games.sort((a, b) => {
    const aScore = a.analyzedAt || (a.recordedDate ? Date.parse(a.recordedDate) || 0 : 0) || a.updatedAt || 0;
    const bScore = b.analyzedAt || (b.recordedDate ? Date.parse(b.recordedDate) || 0 : 0) || b.updatedAt || 0;
    return bScore - aScore;
  });

  return games;
}

export function upsertFilmMetaOnAnalyze(filmMeta = {}, video = {}, body = {}, actor = null) {
  if (!video?.videoId) return filmMeta;
  const rawExisting = filmMeta[video.videoId];
  const hasExisting = Boolean(rawExisting && Object.keys(rawExisting).length > 0);
  const existing = rawExisting || {};
  const isUpload = existing.sourceType === "upload" || video.sourceType === "upload" || String(video.videoId).startsWith("upl_");
  const publishedAt = String(existing.publishedAt || video.publishedAt || "").trim();
  const ownerRole = existing.ownerRole
    ? normalizeOwnerRole(existing.ownerRole)
    : normalizeOwnerRole(body.ownerRole || (actor?.role === "player" ? "player" : "coach"));
  const assignedTeamIds = hasExisting
    ? cleanStringList(existing.assignedTeamIds)
    : cleanStringList(body.assignedTeamIds);
  const sharedWithUids = hasExisting
    ? cleanUidList(existing.sharedWithUids)
    : cleanUidList(body.sharedWithUids);
  const sharedWithEmails = hasExisting
    ? cleanEmailList(existing.sharedWithEmails)
    : cleanEmailList(body.sharedWithEmails);

  const srcType = isUpload ? "upload" : "youtube";
  const visibility = hasExisting
    ? normalizeFilmVisibility(existing.visibility, srcType, { isAdmin: true })
    : normalizeFilmVisibility(body?.visibility, srcType, {
        isAdmin: actor ? Boolean(actor.isAdmin) : true,
        fallback: actor
          ? (actor.isAdmin ? (isUpload ? "private" : "system") : (assignedTeamIds.length ? "team" : "private"))
          : (isUpload ? "private" : "system")
      });

  const ownerUid = hasExisting
    ? String(existing.ownerUid || existing.uploaderUid || "")
    : String(actor?.uid || "");
  const uploaderUid = hasExisting
    ? String(existing.uploaderUid || existing.ownerUid || "")
    : String(actor?.uid || "");
  const uploaderName = hasExisting
    ? String(existing.uploaderName || "")
    : String(actor?.name || actor?.email || "");

  const { sourceType, storageLabel } = deriveFilmStorageMeta(
    { ...existing, sourceType: srcType, assignedTeamIds, ownerRole, visibility },
    video.videoId
  );

  filmMeta[video.videoId] = {
    ...existing,
    videoId: video.videoId,
    sourceType,
    storageLabel,
    visibility,
    youtubeUrl: isUpload ? "" : (existing.youtubeUrl || video.youtubeUrl || `https://www.youtube.com/watch?v=${video.videoId}`),
    title: existing.title || video.title || (isUpload ? `Uploaded Game (${video.videoId})` : `YouTube Game (${video.videoId})`),
    thumbnail: isUpload ? String(existing.thumbnail || video.thumbnail || "") : (existing.thumbnail || video.thumbnail || `https://i.ytimg.com/vi/${video.videoId}/hqdefault.jpg`),
    publishedAt,
    recordedDate: existing.recordedDate || publishedAt,
    assignedTeamIds,
    sharedWithUids,
    sharedWithEmails,
    tags: cleanStringList(existing.tags),
    coachNotes: String(existing.coachNotes || ""),
    ownerRole,
    ownerUid,
    uploaderUid,
    uploaderName,
    playlistId: existing.playlistId || null,
    playlistTitle: existing.playlistTitle || null,
    ...(Number.isFinite(Number(existing.durationSec || video.durationSec)) ? { durationSec: Number(existing.durationSec || video.durationSec) } : {}),
    updatedAt: existing.updatedAt || Date.now()
  };
  return filmMeta[video.videoId];
}

export function applyFilmMetaPatch(filmMeta = {}, timelines = {}, body = {}, actor = null) {
  const videoId = String(body.videoId || "").trim() || extractYouTubeVideoId(String(body.youtubeUrl || ""));
  if (!videoId) {
    return { error: "A valid videoId or youtubeUrl is required.", status: 400 };
  }

  let nextRecordedDate;
  if (body.recordedDate !== undefined) {
    const parsed = normalizeDateString(body.recordedDate);
    if (parsed === null) {
      return { error: "recordedDate must be formatted as YYYY-MM-DD.", status: 400 };
    }
    nextRecordedDate = parsed;
  }

  const existing = filmMeta[videoId] || {};
  const tl = timelines?.[videoId] || null;
  const isUpload = existing.sourceType === "upload" || body.sourceType === "upload" || String(videoId).startsWith("upl_");
  const srcType = isUpload ? "upload" : "youtube";
  const publishedAt = String(existing.publishedAt || tl?.publishedAt || "").trim();
  const assignedTeamIds = body.assignedTeamIds !== undefined
    ? cleanStringList(body.assignedTeamIds)
    : cleanStringList(existing.assignedTeamIds);
  const sharedWithUids = body.sharedWithUids !== undefined
    ? cleanUidList(body.sharedWithUids)
    : cleanUidList(existing.sharedWithUids);
  const sharedWithEmails = body.sharedWithEmails !== undefined
    ? cleanEmailList(body.sharedWithEmails)
    : cleanEmailList(existing.sharedWithEmails);
  const ownerRole = body.ownerRole !== undefined
    ? normalizeOwnerRole(body.ownerRole)
    : normalizeOwnerRole(existing.ownerRole);

  const isAdmin = actor ? Boolean(actor.isAdmin) : true;
  const visFallback = isUpload
    ? (assignedTeamIds.length ? "team" : "private")
    : (isAdmin ? "system" : (assignedTeamIds.length ? "team" : "private"));
  const visibility = body.visibility !== undefined
    ? normalizeFilmVisibility(body.visibility, srcType, { isAdmin, fallback: visFallback })
    : (existing.visibility !== undefined
        ? normalizeFilmVisibility(existing.visibility, srcType, { isAdmin: true })
        : normalizeFilmVisibility(undefined, srcType, { isAdmin, fallback: visFallback }));

  const ownerUid = existing.ownerUid || existing.uploaderUid || (visibility !== "system" && actor?.uid ? String(actor.uid) : "");
  const uploaderUid = existing.uploaderUid || existing.ownerUid || (visibility !== "system" && actor?.uid ? String(actor.uid) : "");
  const uploaderName = existing.uploaderName || (visibility !== "system" && actor ? String(actor.name || actor.email || "") : "");

  const { sourceType, storageLabel } = deriveFilmStorageMeta(
    { ...existing, sourceType: srcType, assignedTeamIds, ownerRole, visibility },
    videoId
  );

  const nextTeam = body.team !== undefined ? String(body.team || "").trim() : existing.team;
  const nextOpponent = body.opponent !== undefined ? String(body.opponent || "").trim() : existing.opponent;
  const nextNotes = body.notes !== undefined ? String(body.notes || "").trim() : existing.notes;

  const updated = {
    ...existing,
    videoId,
    sourceType,
    storageLabel,
    visibility,
    youtubeUrl: isUpload
      ? ""
      : String(body.youtubeUrl || existing.youtubeUrl || tl?.youtubeUrl || `https://www.youtube.com/watch?v=${videoId}`).trim(),
    title: body.title !== undefined
      ? String(body.title).trim() || existing.title || tl?.title || (isUpload ? `Uploaded Game (${videoId})` : `YouTube Game (${videoId})`)
      : (existing.title || tl?.title || (isUpload ? `Uploaded Game (${videoId})` : `YouTube Game (${videoId})`)),
    thumbnail: isUpload
      ? String(existing.thumbnail || tl?.thumbnail || "")
      : (existing.thumbnail || tl?.thumbnail || `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`),
    publishedAt,
    recordedDate: nextRecordedDate !== undefined
      ? (nextRecordedDate || publishedAt)
      : (existing.recordedDate || publishedAt),
    assignedTeamIds,
    sharedWithUids,
    sharedWithEmails,
    tags: body.tags !== undefined
      ? cleanStringList(body.tags)
      : cleanStringList(existing.tags),
    coachNotes: body.coachNotes !== undefined
      ? String(body.coachNotes || "").trim()
      : String(existing.coachNotes || ""),
    ownerRole,
    ownerUid,
    uploaderUid,
    uploaderName,
    ...(nextTeam !== undefined ? { team: nextTeam } : {}),
    ...(nextOpponent !== undefined ? { opponent: nextOpponent } : {}),
    ...(nextNotes !== undefined ? { notes: nextNotes } : {}),
    playlistId: existing.playlistId || null,
    playlistTitle: existing.playlistTitle || null,
    updatedAt: Date.now()
  };

  filmMeta[videoId] = updated;
  return { ok: true, meta: updated };
}

function mergePlaylistVideosIntoMeta({
  fetched,
  playlist,
  filmMeta,
  timelines,
  actor = null,
  actorTeamIds = null
}) {
  let importedCount = 0;
  let newVideos = 0;
  const unanalyzed = [];
  const now = Date.now();

  for (const v of fetched.videos || []) {
    const existing = filmMeta[v.videoId] || null;
    if (existing && actor && !canActorManageFilm(actor, existing)) {
      if (canActorAccessFilm(actor, existing, actorTeamIds)) {
        const tl = timelines?.[v.videoId];
        const hasKeyframes = Boolean(tl && Array.isArray(tl.keyframes) && tl.keyframes.length > 0);
        if (!hasKeyframes) {
          unanalyzed.push({
            videoId: v.videoId,
            youtubeUrl: v.youtubeUrl,
            title: existing.title || v.title
          });
        }
      }
      continue;
    }

    if (!existing) newVideos += 1;
    importedCount += 1;

    const mergedTeams = cleanStringList([
      ...(existing?.assignedTeamIds || []),
      ...(playlist.assignedTeamIds || [])
    ]);
    const mergedTags = cleanStringList([
      ...(existing?.tags || []),
      ...(playlist.tags || [])
    ]);
    const publishedAt = String(existing?.publishedAt || v.publishedAt || "").trim();
    const visibility = existing?.visibility
      ? normalizeFilmVisibility(existing.visibility, "youtube", { isAdmin: true })
      : normalizeFilmVisibility(playlist.visibility, "youtube", {
          isAdmin: actor ? Boolean(actor.isAdmin) : true,
          fallback: actor
            ? (actor.isAdmin ? "system" : (mergedTeams.length ? "team" : "private"))
            : "system"
        });

    filmMeta[v.videoId] = {
      ...(existing || {}),
      videoId: v.videoId,
      sourceType: "youtube",
      storageLabel: "YouTube",
      visibility,
      youtubeUrl: v.youtubeUrl,
      title: existing?.title || v.title,
      thumbnail: existing?.thumbnail || v.thumbnail || `https://i.ytimg.com/vi/${v.videoId}/hqdefault.jpg`,
      publishedAt,
      recordedDate: existing?.recordedDate || publishedAt,
      assignedTeamIds: mergedTeams,
      sharedWithUids: cleanUidList(existing?.sharedWithUids),
      sharedWithEmails: cleanEmailList(existing?.sharedWithEmails),
      tags: mergedTags,
      coachNotes: String(existing?.coachNotes || ""),
      ownerRole: existing?.ownerRole
        ? normalizeOwnerRole(existing.ownerRole)
        : normalizeOwnerRole(playlist.ownerRole),
      ownerUid: existing?.ownerUid || existing?.uploaderUid || playlist.ownerUid || "",
      uploaderUid: existing?.uploaderUid || existing?.ownerUid || playlist.uploaderUid || "",
      uploaderName: existing?.uploaderName || playlist.uploaderName || "",
      playlistId: playlist.playlistId,
      playlistTitle: playlist.title,
      updatedAt: existing?.updatedAt || now
    };

    const tl = timelines?.[v.videoId];
    const hasKeyframes = Boolean(tl && Array.isArray(tl.keyframes) && tl.keyframes.length > 0);
    if (!hasKeyframes) {
      unanalyzed.push({
        videoId: v.videoId,
        youtubeUrl: v.youtubeUrl,
        title: v.title
      });
    }
  }

  return { importedCount, newVideos, unanalyzed };
}

export async function subscribeFilmPlaylist({
  body = {},
  filmPlaylists = {},
  filmMeta = {},
  timelines = {},
  actor = null,
  actorTeamIds = null
}) {
  const playlistUrlInput = String(body.playlistUrl || body.url || "").trim();
  if (!playlistUrlInput) {
    return { error: "Please paste a YouTube playlist URL.", status: 400 };
  }
  const fetched = await fetchYouTubePlaylistVideos(playlistUrlInput, { maxResults: 50 });
  const now = Date.now();
  const existing = filmPlaylists[fetched.playlistId] || null;
  if (existing && actor && !canActorManageFilm(actor, existing)) {
    return { error: "Only the playlist owner or admin can update this playlist subscription.", status: 403 };
  }
  const assignedTeamIds = body.assignedTeamIds !== undefined
    ? cleanStringList(body.assignedTeamIds)
    : cleanStringList(existing?.assignedTeamIds);
  const tags = body.tags !== undefined
    ? cleanStringList(body.tags)
    : cleanStringList(existing?.tags);
  const ownerRole = body.ownerRole !== undefined
    ? normalizeOwnerRole(body.ownerRole)
    : normalizeOwnerRole(existing?.ownerRole);
  const isAdmin = actor ? Boolean(actor.isAdmin) : true;
  const visibility = body.visibility !== undefined
    ? normalizeFilmVisibility(body.visibility, "youtube", {
        isAdmin,
        fallback: isAdmin ? "system" : (assignedTeamIds.length ? "team" : "private")
      })
    : normalizeFilmVisibility(existing?.visibility, "youtube", {
        isAdmin: existing?.visibility ? true : isAdmin,
        fallback: isAdmin ? "system" : (assignedTeamIds.length ? "team" : "private")
      });

  const playlist = {
    id: fetched.playlistId,
    playlistId: fetched.playlistId,
    playlistUrl: fetched.playlistUrl,
    title: fetched.title,
    assignedTeamIds,
    tags,
    ownerRole,
    visibility,
    ownerUid: existing?.ownerUid || existing?.uploaderUid || actor?.uid || "",
    uploaderUid: existing?.uploaderUid || existing?.ownerUid || actor?.uid || "",
    uploaderName: existing?.uploaderName || actor?.name || actor?.email || "",
    videoCount: fetched.videos.length,
    lastSyncedAt: now,
    createdAt: existing?.createdAt || now,
    updatedAt: now
  };
  filmPlaylists[fetched.playlistId] = playlist;

  const { importedCount, unanalyzed } = mergePlaylistVideosIntoMeta({
    fetched,
    playlist,
    filmMeta,
    timelines,
    actor,
    actorTeamIds
  });

  const cap = Math.min(3, Math.max(0, Number(body.autoExtractCount ?? 3)));
  return {
    ok: true,
    playlist,
    importedCount,
    totalVideos: fetched.videos.length,
    autoExtractQueue: unanalyzed.slice(0, cap)
  };
}

export async function syncFilmPlaylists({
  playlistId,
  filmPlaylists = {},
  filmMeta = {},
  timelines = {},
  actor = null,
  actorTeamIds = null
}) {
  const targetId = playlistId ? (extractYouTubePlaylistId(playlistId) || String(playlistId).trim()) : "";
  if (targetId && filmPlaylists[targetId] && actor && !canActorManageFilm(actor, filmPlaylists[targetId])) {
    return { error: "Only the playlist owner or admin can sync this playlist.", status: 403 };
  }
  const targets = targetId
    ? (filmPlaylists[targetId] ? [filmPlaylists[targetId]] : [])
    : Object.values(filmPlaylists).filter((pl) => pl && (!actor || canActorManageFilm(actor, pl)));

  if (!targets.length) {
    return { error: targetId ? "Playlist subscription not found." : "No subscribed playlists to sync.", status: 404 };
  }

  let syncedCount = 0;
  let newVideos = 0;
  const queueMap = new Map();
  const now = Date.now();

  for (const sub of targets) {
    const fetched = await fetchYouTubePlaylistVideos(sub.playlistUrl || sub.playlistId, { maxResults: 50 });
    sub.title = fetched.title || sub.title;
    sub.videoCount = fetched.videos.length;
    sub.lastSyncedAt = now;
    sub.updatedAt = now;
    filmPlaylists[sub.playlistId] = sub;

    const merged = mergePlaylistVideosIntoMeta({
      fetched,
      playlist: sub,
      filmMeta,
      timelines,
      actor,
      actorTeamIds
    });
    syncedCount += 1;
    newVideos += merged.newVideos;
    for (const qItem of merged.unanalyzed) {
      if (!queueMap.has(qItem.videoId)) queueMap.set(qItem.videoId, qItem);
    }
  }

  return {
    ok: true,
    syncedCount,
    newVideos,
    autoExtractQueue: Array.from(queueMap.values()).slice(0, 3)
  };
}

function isValidCornerPair(pt) {
  return pt && Number.isFinite(Number(pt.x)) && Number.isFinite(Number(pt.y))
    ? { x: Math.round(Number(pt.x) * 1000) / 1000, y: Math.round(Number(pt.y) * 1000) / 1000 }
    : null;
}

function sanitizeSavedCorners(corners) {
  if (!corners || typeof corners !== "object") return null;
  const goalSideLeft = isValidCornerPair(corners.goalSideLeft);
  const goalSideRight = isValidCornerPair(corners.goalSideRight);
  const sixLeft = isValidCornerPair(corners.sixLeft);
  const sixRight = isValidCornerPair(corners.sixRight);
  if (!goalSideLeft || !goalSideRight || !sixLeft || !sixRight) return null;
  const cL = Number(corners.cageLeftX);
  const cR = Number(corners.cageRightX);
  const hasCage = Number.isFinite(cL) && Number.isFinite(cR) && cL >= 5 && cR <= 95 && cR - cL >= 4;
  return {
    goalSideLeft,
    goalSideRight,
    sixLeft,
    sixRight,
    ...(hasCage ? { cageLeftX: Math.round(cL * 10) / 10, cageRightX: Math.round(cR * 10) / 10 } : {})
  };
}

function sanitizeProjectedPlayers(rawPlayers) {
  if (!Array.isArray(rawPlayers)) return undefined;
  const out = rawPlayers
    .slice(0, 16)
    .map((p) => {
      const x = Number(p?.x);
      const y = Number(p?.y);
      const id = String(p?.id || "").trim();
      if (!id || !Number.isFinite(x) || !Number.isFinite(y)) return null;
      return {
        id,
        team: p?.team === "defense" || p?.team === "gk" ? p.team : "offense",
        x: Math.round(x * 100) / 100,
        y: Math.round(y * 100) / 100,
        ...(p?.label ? { label: String(p.label).slice(0, 24) } : {})
      };
    })
    .filter(Boolean);
  return out.length ? out : undefined;
}

function sanitizeProjectedBall(rawBall) {
  if (!rawBall || typeof rawBall !== "object") return undefined;
  const x = Number(rawBall.x);
  const y = Number(rawBall.y);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return undefined;
  return { x: Math.round(x * 100) / 100, y: Math.round(y * 100) / 100 };
}

function convertCornerMap(corners, toUV = false) {
  if (!corners || typeof corners !== "object") return null;
  const mapPt = (p) => {
    if (!p || typeof p !== "object") return null;
    const a = Number(toUV ? p.x : p.u);
    const b = Number(toUV ? p.y : p.v);
    if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
    const ra = Math.round(a * 1000) / 1000;
    const rb = Math.round(b * 1000) / 1000;
    return toUV ? { u: ra, v: rb } : { x: ra, y: rb };
  };
  const goalSideLeft = mapPt(corners.goalSideLeft);
  const goalSideRight = mapPt(corners.goalSideRight);
  const sixLeft = mapPt(corners.sixLeft);
  const sixRight = mapPt(corners.sixRight);
  if (!goalSideLeft || !goalSideRight || !sixLeft || !sixRight) return null;
  const cL = Number(corners.cageLeftX);
  const cR = Number(corners.cageRightX);
  const hasCage = Number.isFinite(cL) && Number.isFinite(cR) && cL >= 5 && cR <= 95 && cR - cL >= 4;
  return {
    goalSideLeft,
    goalSideRight,
    sixLeft,
    sixRight,
    ...(hasCage ? { cageLeftX: Math.round(cL * 10) / 10, cageRightX: Math.round(cR * 10) / 10 } : {})
  };
}

/** Converts saved `{x, y}` normalized corners back into `{u, v}` corners for AI detect responses. */
export function uvCornersFromXY(corners) {
  return convertCornerMap(corners, true);
}

/** Converts AI `{u, v}` normalized corners into `{x, y}` corners for trace persistence. */
export function xyCornersFromUV(corners) {
  return convertCornerMap(corners, false);
}

function normalizeVisibility(raw, fallback = "system") {
  if (raw === "private" || raw === "team" || raw === "system") return raw;
  return fallback;
}

/**
 * Filters a film trace store entry (`views` & `frames`) based on actor permissions:
 * - `"system"` (or unset, including all AI detections): visible to everyone authenticated
 * - `"team"`: visible to matching team members or the author (or admins)
 * - `"private"`: visible only to `authorUid` (or admins)
 */
export function filterFilmTraceForActor(entry = null, actor = {}) {
  if (!entry || typeof entry !== "object") {
    return { ok: true, videoId: "", youtubeUrl: "", views: [], frames: [] };
  }
  const uid = String(actor?.uid || "");
  const isAdmin = Boolean(actor?.isAdmin);
  const teamSet = new Set(Array.isArray(actor?.teamIds) ? actor.teamIds.map(String) : []);
  const allowItem = (item) => {
    if (!item) return false;
    if (isAdmin) return true;
    const vis = normalizeVisibility(item.visibility, item.source === "ai" ? "system" : "system");
    if (vis === "system") return true;
    if (item.authorUid && uid && item.authorUid === uid) return true;
    if (vis === "team" && item.teamId && teamSet.has(String(item.teamId))) return true;
    return false;
  };
  return {
    ok: true,
    videoId: String(entry.videoId || ""),
    youtubeUrl: String(entry.youtubeUrl || (entry.videoId && !String(entry.videoId).startsWith("upl_") ? `https://www.youtube.com/watch?v=${entry.videoId}` : "")),
    views: Array.isArray(entry.views) ? entry.views.filter(allowItem) : [],
    frames: Array.isArray(entry.frames) ? entry.frames.filter(allowItem) : []
  };
}

export function getFilmTraceEntry(store = {}, videoId = "") {
  const cleanId = String(videoId || "").trim();
  const entry = cleanId && store && typeof store === "object" ? store[cleanId] : null;
  return {
    ok: true,
    videoId: cleanId,
    youtubeUrl: entry?.youtubeUrl ? String(entry.youtubeUrl) : (cleanId && !cleanId.startsWith("upl_") ? `https://www.youtube.com/watch?v=${cleanId}` : ""),
    views: Array.isArray(entry?.views) ? entry.views : [],
    frames: Array.isArray(entry?.frames) ? entry.frames : []
  };
}

export function applyFilmTraceMutation(store = {}, body = {}) {
  const videoId = String(body.videoId || "").trim() || extractYouTubeVideoId(String(body.youtubeUrl || ""));
  if (!videoId) {
    return { error: "A valid videoId is required.", status: 400 };
  }
  const existing = store[videoId] && typeof store[videoId] === "object"
    ? store[videoId]
    : { videoId, youtubeUrl: "", views: [], frames: [], updatedAt: 0 };

  const defaultYtUrl = videoId.startsWith("upl_") ? "" : `https://www.youtube.com/watch?v=${videoId}`;
  const youtubeUrl = String(body.youtubeUrl !== undefined ? body.youtubeUrl : (existing.youtubeUrl || defaultYtUrl)).trim();
  let views = Array.isArray(existing.views) ? [...existing.views] : [];
  let frames = Array.isArray(existing.frames) ? [...existing.frames] : [];

  if (body.deleteViewId) {
    views = views.filter((v) => v && v.id !== String(body.deleteViewId));
  }
  if (body.deleteFrameId) {
    frames = frames.filter((f) => f && f.id !== String(body.deleteFrameId));
  }

  if (body.view && typeof body.view === "object") {
    const vIn = body.view;
    const corners = sanitizeSavedCorners(vIn.corners);
    const rawAiCorners = sanitizeSavedCorners(vIn.rawAiCorners);
    const viewId = String(vIn.id || "").trim();
    if (!viewId || !corners) {
      return { error: "view requires valid id and corners.", status: 400 };
    }
    const cleanView = {
      id: viewId,
      name: String(vIn.name || "Saved View").trim().slice(0, 80),
      source: vIn.source === "ai" ? "ai" : "manual",
      attackDirection: vIn.attackDirection === "left-cage" ? "left-cage" : "right-cage",
      corners,
      ...(rawAiCorners ? { rawAiCorners } : {}),
      ...(vIn.cornersFromPreset !== undefined ? { cornersFromPreset: Boolean(vIn.cornersFromPreset) } : {}),
      ...(vIn.modelUsed ? { modelUsed: String(vIn.modelUsed) } : {}),
      ...(vIn.authorUid ? { authorUid: String(vIn.authorUid) } : {}),
      ...(vIn.authorRole ? { authorRole: String(vIn.authorRole) } : {}),
      ...(vIn.teamId ? { teamId: String(vIn.teamId) } : {}),
      visibility: normalizeVisibility(vIn.visibility, vIn.source === "ai" ? "system" : "system"),
      samples: Array.isArray(vIn.samples)
        ? vIn.samples.slice(0, 12).map((s) => ({
            landmarkId: String(s?.landmarkId || ""),
            uv: { x: Number(s?.uv?.x) || 0, y: Number(s?.uv?.y) || 0 },
            pool: { x: Number(s?.pool?.x) || 0, y: Number(s?.pool?.y) || 0 }
          }))
        : undefined,
      rmsPoolError: Number.isFinite(Number(vIn.rmsPoolError)) ? Number(vIn.rmsPoolError) : null,
      timestampSec: Number.isFinite(Number(vIn.timestampSec)) ? Math.max(0, Math.round(Number(vIn.timestampSec))) : undefined,
      ...(vIn.clipKey ? { clipKey: String(vIn.clipKey).trim().slice(0, 80) } : {}),
      ...(vIn.clipStartSec !== undefined && vIn.clipStartSec !== null && vIn.clipStartSec !== "" && Number.isFinite(Number(vIn.clipStartSec))
        ? { clipStartSec: Math.max(0, Math.round(Number(vIn.clipStartSec))) }
        : {}),
      ...(vIn.clipEndSec !== undefined && vIn.clipEndSec !== null && vIn.clipEndSec !== "" && Number.isFinite(Number(vIn.clipEndSec))
        ? { clipEndSec: Math.max(0, Math.round(Number(vIn.clipEndSec))) }
        : {}),
      createdAt: Number(vIn.createdAt) || Date.now()
    };
    views = [cleanView, ...views.filter((v) => v && v.id !== viewId)]
      .sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0))
      .slice(0, 30);
  }

  if (body.frame && typeof body.frame === "object") {
    const fIn = body.frame;
    const corners = sanitizeSavedCorners(fIn.corners);
    const rawAiCorners = sanitizeSavedCorners(fIn.rawAiCorners);
    const projectedPlayers = sanitizeProjectedPlayers(fIn.projectedPlayers);
    const projectedBallPos = sanitizeProjectedBall(fIn.projectedBallPos);
    const frameId = String(fIn.id || "").trim();
    if (!frameId || !corners || !Array.isArray(fIn.pins)) {
      return { error: "frame requires valid id, corners, and pins.", status: 400 };
    }
    const ts = Math.max(0, Math.round(Number(fIn.timestampSec) || 0));
    const src = fIn.source === "ai" ? "ai" : "manual";
    const clipKey = typeof fIn.clipKey === "string" ? fIn.clipKey.trim().slice(0, 120) : "";
    const hasStepCandidate = typeof fIn.stepNumber === "number" || (typeof fIn.stepNumber === "string" && fIn.stepNumber.trim() !== "");
    const rawStep = hasStepCandidate ? Number(fIn.stepNumber) : NaN;
    const stepNumber = Number.isInteger(rawStep) && rawStep >= 1 && rawStep <= 30 ? rawStep : undefined;
    const cleanFrame = {
      id: frameId,
      youtubeUrl: String(fIn.youtubeUrl || youtubeUrl),
      timestampSec: ts,
      source: src,
      viewId: fIn.viewId ? String(fIn.viewId) : undefined,
      ...(clipKey ? { clipKey } : {}),
      ...(stepNumber !== undefined ? { stepNumber } : {}),
      attackDirection: fIn.attackDirection === "left-cage" ? "left-cage" : "right-cage",
      corners,
      ...(rawAiCorners ? { rawAiCorners } : {}),
      ...(fIn.cornersFromPreset !== undefined ? { cornersFromPreset: Boolean(fIn.cornersFromPreset) } : {}),
      pins: fIn.pins.slice(0, 16).map((p) => ({
        uid: String(p?.uid || ""),
        id: String(p?.id || ""),
        team: p?.team === "defense" || p?.team === "gk" || p?.team === "ball" ? p.team : "offense",
        label: String(p?.label || ""),
        u: Number(p?.u) || 0.5,
        v: Number(p?.v) || 0.5,
        ...(Array.isArray(p?.bbox) && p.bbox.length === 4 ? { bbox: p.bbox.map(Number) } : {}),
        ...(Number.isFinite(Number(p?.confidence)) ? { confidence: Number(p.confidence) } : {})
      })),
      ...(projectedPlayers ? { projectedPlayers } : {}),
      ...(projectedBallPos ? { projectedBallPos } : {}),
      ...(fIn.modelUsed ? { modelUsed: String(fIn.modelUsed) } : {}),
      ...(fIn.authorUid ? { authorUid: String(fIn.authorUid) } : {}),
      ...(fIn.authorRole ? { authorRole: String(fIn.authorRole) } : {}),
      ...(fIn.teamId ? { teamId: String(fIn.teamId) } : {}),
      visibility: normalizeVisibility(fIn.visibility, src === "ai" ? "system" : "system"),
      createdAt: Number(fIn.createdAt) || Date.now()
    };
    frames = [
      cleanFrame,
      ...frames.filter(
        (f) => f && f.id !== frameId && !(
          f.source === src &&
          Math.abs(Number(f.timestampSec) - ts) <= 1 &&
          (cleanFrame.visibility !== "private" || f.authorUid === cleanFrame.authorUid)
        )
      )
    ]
      .sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0))
      .slice(0, 80);
  }

  const nextEntry = { videoId, youtubeUrl, views, frames, updatedAt: Date.now() };
  store[videoId] = nextEntry;
  return { ok: true, videoId, youtubeUrl, views, frames, entry: nextEntry };
}

/**
 * Returns the newest saved AI detection frame for `videoId` within `±toleranceSec` of `timestampSec`.
 */
export function findCachedAiFrame(store = {}, videoId = "", timestampSec = 0, toleranceSec = 1) {
  const cleanId = String(videoId || "").trim();
  const entry = cleanId && store && typeof store === "object" ? store[cleanId] : null;
  if (!entry || !Array.isArray(entry.frames)) return null;
  const target = Math.max(0, Math.round(Number(timestampSec) || 0));
  const tol = Math.max(0, Number(toleranceSec) || 0);
  const matches = entry.frames.filter(
    (f) => f && f.source === "ai" && Math.abs(Number(f.timestampSec) - target) <= tol && Array.isArray(f.pins)
  );
  if (!matches.length) return null;
  matches.sort((a, b) => {
    const dist = Math.abs(Number(a.timestampSec) - target) - Math.abs(Number(b.timestampSec) - target);
    return dist !== 0 ? dist : Number(b.createdAt || 0) - Number(a.createdAt || 0);
  });
  return matches[0];
}

/**
 * Formats a persisted AI frame record back into the `/api/ai/detect-frame` response shape.
 */
export function formatCachedAiDetection(video = {}, hit = null) {
  if (!hit) return null;
  const videoId = String(video?.videoId || "").trim();
  const youtubeUrl = String(video?.youtubeUrl || hit.youtubeUrl || (videoId ? `https://www.youtube.com/watch?v=${videoId}` : ""));
  return {
    ok: true,
    cached: true,
    videoId,
    youtubeUrl,
    timestampSec: Number(hit.timestampSec) || 0,
    attackDirection: hit.attackDirection === "left-cage" ? "left-cage" : "right-cage",
    courtCorners: uvCornersFromXY(hit.corners),
    ...(hit.rawAiCorners ? { rawAiCourtCorners: uvCornersFromXY(hit.rawAiCorners) } : {}),
    cornersFromPreset: Boolean(hit.cornersFromPreset),
    detections: Array.isArray(hit.pins) ? hit.pins : [],
    modelUsed: hit.modelUsed || undefined,
    savedViewId: hit.viewId || undefined,
    savedFrameId: hit.id || undefined,
    detectedAt: Number(hit.createdAt) || Date.now()
  };
}

/**
 * Resolves normalized [startSec, endSec] bounds for a timeline keyframe or play.
 */
export function getPossessionBounds(kf) {
  const rawStart = Number(kf?.playStartSec ?? kf?.tSec ?? 0);
  const startSec = Number.isFinite(rawStart) ? Math.max(0, rawStart) : 0;
  const fallbackDur = Number.isFinite(Number(kf?.clipDurationSec)) ? Number(kf.clipDurationSec) : 18;
  const rawEnd = Number(kf?.outcomeSec ?? kf?.endSec);
  const endSec = Number.isFinite(rawEnd) && rawEnd > startSec ? rawEnd : startSec + Math.max(8, fallbackDur);
  return { startSec, endSec };
}

/**
 * Computes fuzzy overlap metrics between two keyframes or `{ startSec, endSec }` bounds
 * so shifted (±3-6s) AI re-scans and Extract Clip runs match the same possession.
 */
export function computePossessionOverlap(kfOrBoundsA, kfOrBoundsB) {
  const toBounds = (item) => {
    if (
      item &&
      typeof item === "object" &&
      Number.isFinite(Number(item.startSec)) &&
      Number.isFinite(Number(item.endSec))
    ) {
      const startSec = Math.max(0, Number(item.startSec));
      const endSec = Math.max(startSec, Number(item.endSec));
      return { startSec, endSec };
    }
    return getPossessionBounds(item);
  };
  const a = toBounds(kfOrBoundsA);
  const b = toBounds(kfOrBoundsB);
  const overlapSec = Math.max(0, Math.min(a.endSec, b.endSec) - Math.max(a.startSec, b.startSec));
  const minSpan = Math.max(1, Math.min(a.endSec - a.startSec, b.endSec - b.startSec));
  const overlapRatio = overlapSec / minSpan;
  const startDiff = Math.abs(a.startSec - b.startSec);
  const endDiff = Math.abs(a.endSec - b.endSec);
  const isSamePossession =
    overlapRatio >= 0.35 ||
    (startDiff <= 5 && endDiff <= 8) ||
    (overlapSec >= 4 && startDiff <= 6);
  return {
    isSamePossession,
    overlapSec,
    overlapRatio,
    startDiff,
    endDiff
  };
}

/**
 * Builds a clean AI reference snapshot from a keyframe or Pass-2 play, omitting undefined fields.
 */
export function buildAiSnapshotFromPlay(kf = {}) {
  const src = kf && typeof kf === "object" ? kf : {};
  const raw = {
    label: src.label || src.outcome,
    outcome: src.outcome || src.label,
    playCall: src.playCall,
    formation: src.formation,
    description: src.callout || src.description || "",
    callout: src.callout || src.description || "",
    tactical2D: src.tactical2D,
    players: src.players,
    offense: src.offense,
    defense: src.defense,
    actions: src.actions,
    tSec: src.tSec,
    playStartSec: src.playStartSec,
    outcomeSec: src.outcomeSec,
    endSec: src.endSec,
    hdVerified: Boolean(src.hdVerified)
  };
  const out = {};
  for (const [k, v] of Object.entries(raw)) {
    if (v !== undefined) out[k] = v;
  }
  return out;
}

/**
 * Sanitizes and normalizes click-to-seek beat markers for a film play clip.
 */
export function sanitizeBeatMarkers(rawMarkers) {
  if (!Array.isArray(rawMarkers)) return [];
  const seenSemantic = new Set();
  const seenIds = new Set();
  const out = [];

  for (let i = 0; i < rawMarkers.length; i += 1) {
    const m = rawMarkers[i];
    if (!m || typeof m !== "object") continue;

    const rawTs = m.timestampSec !== undefined && m.timestampSec !== null ? m.timestampSec : m.tSec;
    if (rawTs === undefined || rawTs === null || rawTs === "" || !Number.isFinite(Number(rawTs))) {
      continue;
    }
    const timestampSec = Math.max(0, Math.round(Number(rawTs) * 10) / 10) || 0;

    const cleanedLabel = String(m.label ?? m.beatLabel ?? "")
      .replace(/[\u0000-\u001F\u007F]/g, " ")
      .replace(/[<>]/g, "")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 48)
      .trim();
    if (!cleanedLabel) continue;

    const source = m.source === "coach" ? "coach" : "ai";
    const semanticKey = `${Math.round(timestampSec * 10)}:${cleanedLabel.toLowerCase()}`;
    if (seenSemantic.has(semanticKey)) continue;
    seenSemantic.add(semanticKey);

    const rawId = String(m.id ?? "")
      .replace(/[\u0000-\u001F\u007F<>]/g, "")
      .trim()
      .slice(0, 64);
    const baseId = rawId || `${source}-beat-${Math.round(timestampSec * 10)}`;
    let id = baseId;
    let suffix = 2;
    while (seenIds.has(id)) {
      id = `${baseId}-${suffix}`;
      suffix += 1;
    }
    seenIds.add(id);

    out.push({
      id,
      timestampSec,
      label: cleanedLabel,
      source
    });
  }

  out.sort((a, b) => a.timestampSec - b.timestampSec);
  return out.slice(0, 24);
}

/**
 * Derives clean AI beat markers from Pass-2 `keyBeatDetections`.
 */
export function deriveBeatMarkersFromKeyBeats(keyBeatDetections, fallbackStartSec = 0) {
  if (!Array.isArray(keyBeatDetections) || keyBeatDetections.length === 0) return [];
  const safeFallback = Number.isFinite(Number(fallbackStartSec))
    ? Math.max(0, Number(fallbackStartSec))
    : 0;

  const raw = [];
  for (let i = 0; i < keyBeatDetections.length; i += 1) {
    const b = keyBeatDetections[i];
    if (!b || typeof b !== "object") continue;
    const hasTs =
      b.timestampSec !== undefined &&
      b.timestampSec !== null &&
      b.timestampSec !== "" &&
      Number.isFinite(Number(b.timestampSec));
    const ts = hasTs ? Math.max(0, Math.round(Number(b.timestampSec) * 10) / 10) || 0 : safeFallback;
    const cleanedLabel = String(b.beatLabel ?? b.label ?? "")
      .replace(/[\u0000-\u001F\u007F]/g, " ")
      .replace(/[<>]/g, "")
      .replace(/\s+/g, " ")
      .trim();
    const label = cleanedLabel || (i === 0 ? "Setup" : `Beat ${i + 1}`);
    raw.push({
      id: `ai-beat-${i}-${Math.round(ts * 10)}`,
      timestampSec: ts,
      label,
      source: "ai"
    });
  }

  return sanitizeBeatMarkers(raw);
}

/**
 * Returns true if a film play patch contains tactical/play metadata fields beyond beatMarkers.
 */
export function hasPlayContentFieldsInPatch(patch = {}) {
  if (!patch || typeof patch !== "object") return false;
  return Boolean(
    patch.label !== undefined ||
      patch.outcome !== undefined ||
      patch.playCall !== undefined ||
      patch.formation !== undefined ||
      patch.callout !== undefined ||
      patch.description !== undefined ||
      patch.tactical2D !== undefined ||
      patch.matchedPlayId !== undefined ||
      patch.tSec !== undefined ||
      patch.playStartSec !== undefined ||
      patch.endSec !== undefined ||
      patch.outcomeSec !== undefined ||
      patch.quarter !== undefined ||
      patch.saveMode !== undefined ||
      patch.revisionId !== undefined
  );
}

/**
 * Applies sanitized beatMarkers onto a keyframe without creating an empty coach revision.
 */
export function applyBeatMarkersToKeyframe(cur = {}, body = {}, fallbackIdx = 0) {
  const patch = body?.patch && typeof body.patch === "object" ? body.patch : body || {};
  const hasBeatMarkersPatch = Array.isArray(patch.beatMarkers) || Array.isArray(body?.beatMarkers);
  const rawBeatMarkers = Array.isArray(patch.beatMarkers) ? patch.beatMarkers : body?.beatMarkers;
  const nextBeatMarkers = hasBeatMarkersPatch
    ? sanitizeBeatMarkers(rawBeatMarkers)
    : Array.isArray(cur?.beatMarkers)
    ? sanitizeBeatMarkers(cur.beatMarkers)
    : undefined;
  return {
    ...cur,
    id: cur?.id || `kf-${fallbackIdx}-${Math.round(Number(cur?.playStartSec ?? cur?.tSec ?? 0))}`,
    ...(nextBeatMarkers !== undefined ? { beatMarkers: nextBeatMarkers } : {})
  };
}

/**
 * Merges an upgraded AI analysis onto an existing keyframe while unconditionally protecting
 * user-created plays, coach/player revisions, and coach-verified edits.
 */
export function mergeAiUpgradePreservingUserWork(existingKf, upgradedAi) {
  const up = upgradedAi && typeof upgradedAi === "object" ? upgradedAi : {};
  const hasExplicitBeatMarkers = Array.isArray(existingKf?.beatMarkers);
  const hasUserWork = Boolean(
    existingKf &&
      (existingKf.origin === "user" ||
        (Array.isArray(existingKf.revisions) && existingKf.revisions.length > 0) ||
        existingKf.coachVerified === true ||
        hasExplicitBeatMarkers)
  );
  if (!hasUserWork) {
    const next = { ...(existingKf || {}), ...up };
    if (hasExplicitBeatMarkers && !Array.isArray(up.beatMarkers)) {
      next.beatMarkers = sanitizeBeatMarkers(existingKf.beatMarkers);
    }
    return next;
  }
  const merged = {
    ...existingKf,
    aiOriginal: buildAiSnapshotFromPlay(up),
    hdVerified: up.hdVerified === false ? Boolean(existingKf.hdVerified) : true
  };
  if (hasExplicitBeatMarkers) {
    merged.beatMarkers = sanitizeBeatMarkers(existingKf.beatMarkers);
  }
  for (const field of ["courtCalibration", "keyBeatDetections", "extractedRange", "fpsUsed", "modelUsed"]) {
    if (up[field] !== undefined) {
      merged[field] = up[field];
    }
  }
  return merged;
}

/**
 * Merges a fresh AI timeline re-scan with existing keyframes while preserving all user-touched
 * plays (origin === "user", revisions.length > 0, or coachVerified === true) and fuzzily
 * matching overlapping AI clips underneath without creating duplicates.
 */
export function mergeRescanTimelinePreservingUserWork(existingKeyframes = [], freshAiKeyframes = []) {
  const existing = Array.isArray(existingKeyframes) ? existingKeyframes : [];
  const fresh = Array.isArray(freshAiKeyframes) ? freshAiKeyframes.filter(Boolean) : [];
  const isProtected = (k) =>
    Boolean(
      k &&
        (k.origin === "user" ||
          (Array.isArray(k.revisions) && k.revisions.length > 0) ||
          k.coachVerified === true ||
          Array.isArray(k.beatMarkers))
    );

  const protectedSlots = [];
  for (let i = 0; i < existing.length; i += 1) {
    const k = existing[i];
    if (!isProtected(k)) continue;
    protectedSlots.push({
      ...k,
      ...(Array.isArray(k.revisions) ? { revisions: k.revisions.map((r) => (r ? { ...r } : r)) } : {}),
      ...(Array.isArray(k.beatMarkers) ? { beatMarkers: sanitizeBeatMarkers(k.beatMarkers) } : {})
    });
  }

  // Score all fuzzy matches so the closest fresh AI item updates each protected slot 1-to-1.
  const candidates = [];
  for (let pIdx = 0; pIdx < protectedSlots.length; pIdx += 1) {
    for (let fIdx = 0; fIdx < fresh.length; fIdx += 1) {
      const ov = computePossessionOverlap(protectedSlots[pIdx], fresh[fIdx]);
      if (ov.isSamePossession) {
        candidates.push({ pIdx, fIdx, ...ov });
      }
    }
  }
  candidates.sort(
    (a, b) =>
      b.overlapSec - a.overlapSec ||
      a.startDiff - b.startDiff ||
      a.endDiff - b.endDiff
  );

  const matchedProtected = new Set();
  const matchedFresh = new Set();
  for (const c of candidates) {
    if (matchedProtected.has(c.pIdx) || matchedFresh.has(c.fIdx)) continue;
    matchedProtected.add(c.pIdx);
    matchedFresh.add(c.fIdx);
    protectedSlots[c.pIdx] = mergeAiUpgradePreservingUserWork(protectedSlots[c.pIdx], fresh[c.fIdx]);
  }

  const merged = [...protectedSlots];
  for (let fIdx = 0; fIdx < fresh.length; fIdx += 1) {
    if (!matchedFresh.has(fIdx)) {
      merged.push(fresh[fIdx]);
    }
  }
  return merged.sort(
    (a, b) => Number(a?.playStartSec ?? a?.tSec ?? 0) - Number(b?.playStartSec ?? b?.tSec ?? 0)
  );
}

/**
 * Checks whether a requested clip window or timestamp overlaps an existing
 * HD-verified (or coach/user-created 2D) play in `timeline.keyframes` so we
 * don't waste Gemini calls re-extracting already-harvested possessions.
 */
export function findOverlappingExtractedPlay(
  timeline = null,
  { startSec = null, endSec = null, timestampSec = null, minOverlapRatio = 0.5 } = {}
) {
  const list = Array.isArray(timeline?.keyframes) ? timeline.keyframes : [];
  if (!list.length) return { matched: false };

  const hasRange =
    startSec !== null &&
    startSec !== undefined &&
    endSec !== null &&
    endSec !== undefined &&
    Number.isFinite(Number(startSec)) &&
    Number.isFinite(Number(endSec)) &&
    Number(endSec) > Number(startSec);
  const reqStart = hasRange ? Math.max(0, Number(startSec)) : null;
  const reqEnd = hasRange ? Math.max(0, Number(endSec)) : null;
  const reqSpan = hasRange ? Math.max(1, reqEnd - reqStart) : 0;
  const hasTs =
    timestampSec !== null &&
    timestampSec !== undefined &&
    Number.isFinite(Number(timestampSec));
  const reqTs = hasTs ? Math.max(0, Number(timestampSec)) : null;

  let best = null;
  for (let i = 0; i < list.length; i += 1) {
    const k = list[i];
    if (!k) continue;
    const isRichExtracted =
      k.hdVerified === true ||
      (k.origin === "user" && Boolean(k.tactical2D || (Array.isArray(k.actions) && k.actions.length)));
    if (!isRichExtracted) continue;

    const pStart = Math.max(0, Number(k.playStartSec ?? k.tSec ?? 0));
    const fallbackDur = Number.isFinite(Number(k.clipDurationSec)) ? Number(k.clipDurationSec) : 20;
    const rawEnd = Number(k.outcomeSec ?? k.endSec);
    const pEnd = Number.isFinite(rawEnd) && rawEnd > pStart ? rawEnd : pStart + Math.max(8, fallbackDur);

    let overlapSec = 0;
    let overlapRatio = 0;
    if (hasRange) {
      overlapSec = Math.max(0, Math.min(reqEnd, pEnd) - Math.max(reqStart, pStart));
      overlapRatio = overlapSec / reqSpan;
    }

    const coversTs = hasTs && reqTs >= pStart - 4 && reqTs <= pEnd + 4;
    if ((hasRange && overlapRatio >= minOverlapRatio) || (!hasRange && coversTs) || (hasRange && coversTs && overlapRatio >= 0.35)) {
      const score = hasRange ? overlapRatio : (1 / (1 + Math.abs(reqTs - (pStart + pEnd) / 2)));
      if (!best || score > best.score) {
        best = {
          matched: true,
          index: i,
          play: k,
          overlapSec: Math.round(overlapSec * 10) / 10,
          overlapRatio: Math.round(overlapRatio * 1000) / 1000,
          score
        };
      }
    }
  }

  if (!best) return { matched: false };
  const { score: _s, ...clean } = best;
  return clean;
}

/**
 * Automatically records an AI frame detection (both an AI camera view and an AI traced frame)
 * into `store[videoId]` so detections + screen/pool locations are preserved and reusable.
 */
export function recordAiFrameDetection(store = {}, video = {}, detected = {}) {
  const videoId = String(video?.videoId || detected?.videoId || "").trim()
    || extractYouTubeVideoId(String(video?.youtubeUrl || detected?.youtubeUrl || ""));
  if (!videoId) return null;
  const defaultYtUrl = videoId.startsWith("upl_") ? "" : `https://www.youtube.com/watch?v=${videoId}`;
  const youtubeUrl = String(video?.youtubeUrl !== undefined ? video.youtubeUrl : (detected?.youtubeUrl ?? defaultYtUrl)).trim();
  const ts = Math.max(0, Math.round(Number(detected?.timestampSec) || 0));
  const corners = xyCornersFromUV(detected?.courtCorners);
  if (!corners) return null;
  const rawAiCorners = xyCornersFromUV(detected?.rawAiCourtCorners);
  const pins = Array.isArray(detected?.detections)
    ? detected.detections.map((d, idx) => ({
        uid: String(d?.uid || `ai_${d?.id || idx}_${ts}`),
        id: String(d?.id || ""),
        team: d?.team === "defense" || d?.team === "gk" || d?.team === "ball" ? d.team : "offense",
        label: String(d?.label || d?.id || ""),
        u: Number(d?.u) || 0.5,
        v: Number(d?.v) || 0.5,
        ...(Array.isArray(d?.bbox) && d.bbox.length === 4 ? { bbox: d.bbox.map(Number) } : {}),
        ...(Number.isFinite(Number(d?.confidence)) ? { confidence: Number(d.confidence) } : {})
      }))
    : [];
  const mm = Math.floor(ts / 60);
  const ss = String(ts % 60).padStart(2, "0");
  const dirLabel = detected?.attackDirection === "left-cage" ? "Left" : "Right";
  const skipPresetView = Boolean(detected?.cornersFromPreset);
  const viewId = skipPresetView ? undefined : `view_ai_${videoId}_${ts}`;
  const frameId = `frame_ai_${videoId}_${ts}`;
  const now = Number(detected?.detectedAt) || Date.now();
  const clipKey = detected?.clipKey ? String(detected.clipKey).trim().slice(0, 80) : "";
  const clipStartSec =
    detected?.clipStartSec !== undefined &&
    detected?.clipStartSec !== null &&
    detected?.clipStartSec !== "" &&
    Number.isFinite(Number(detected.clipStartSec))
      ? Math.max(0, Math.round(Number(detected.clipStartSec)))
      : undefined;
  const clipEndSec =
    detected?.clipEndSec !== undefined &&
    detected?.clipEndSec !== null &&
    detected?.clipEndSec !== "" &&
    Number.isFinite(Number(detected.clipEndSec))
      ? Math.max(0, Math.round(Number(detected.clipEndSec)))
      : undefined;
  const res = applyFilmTraceMutation(store, {
    videoId,
    youtubeUrl,
    ...(skipPresetView
      ? {}
      : {
          view: {
            id: viewId,
            name: `AI ${dirLabel} (${mm}:${ss})`,
            source: "ai",
            attackDirection: detected?.attackDirection === "left-cage" ? "left-cage" : "right-cage",
            corners,
            rawAiCorners,
            cornersFromPreset: false,
            modelUsed: detected?.modelUsed,
            visibility: "system",
            timestampSec: ts,
            ...(clipKey ? { clipKey } : {}),
            ...(clipStartSec !== undefined ? { clipStartSec } : {}),
            ...(clipEndSec !== undefined ? { clipEndSec } : {}),
            createdAt: now
          }
        }),
    frame: {
      id: frameId,
      youtubeUrl,
      timestampSec: ts,
      source: "ai",
      ...(viewId ? { viewId } : {}),
      attackDirection: detected?.attackDirection === "left-cage" ? "left-cage" : "right-cage",
      corners,
      rawAiCorners,
      cornersFromPreset: Boolean(detected?.cornersFromPreset),
      pins,
      modelUsed: detected?.modelUsed,
      visibility: "system",
      createdAt: now
    }
  });
  if (res.error) return null;
  return { entry: res.entry, ...(viewId ? { viewId } : {}), frameId };
}

/**
 * Persists court homography (`courtCalibration`) and beat-level player/ball
 * detections (`keyBeatDetections`) captured during Pass-2 unified extraction.
 */
export function recordPass2UnifiedTraceData(store = {}, video = {}, pass2Result = {}, options = {}) {
  const videoId = String(video?.videoId || pass2Result?.videoId || "").trim()
    || extractYouTubeVideoId(String(video?.youtubeUrl || ""));
  if (!videoId) return null;
  const cal = pass2Result?.courtCalibration || null;
  const beats = Array.isArray(pass2Result?.keyBeatDetections) ? pass2Result.keyBeatDetections : [];
  if (!cal && !beats.length) return null;

  const cornersUV = cal && cal.goalSideLeft && cal.goalSideRight && cal.sixLeft && cal.sixRight
    ? {
        goalSideLeft: cal.goalSideLeft,
        goalSideRight: cal.goalSideRight,
        sixLeft: cal.sixLeft,
        sixRight: cal.sixRight
      }
    : null;

  const rawClipStart = options?.clipStartSec ?? pass2Result?.playStartSec ?? pass2Result?.tSec;
  const clipStartSec =
    rawClipStart !== undefined &&
    rawClipStart !== null &&
    rawClipStart !== "" &&
    Number.isFinite(Number(rawClipStart))
      ? Math.max(0, Math.round(Number(rawClipStart)))
      : undefined;
  const rawClipEnd = options?.clipEndSec ?? pass2Result?.outcomeSec;
  const clipEndSec =
    rawClipEnd !== undefined &&
    rawClipEnd !== null &&
    rawClipEnd !== "" &&
    Number.isFinite(Number(rawClipEnd))
      ? Math.max(0, Math.round(Number(rawClipEnd)))
      : undefined;
  const rawClipKey = options?.clipKey || pass2Result?.clipKey || pass2Result?.id || (
    clipStartSec !== undefined ? `${videoId}:${clipStartSec}-${clipEndSec ?? clipStartSec}` : ""
  );
  const clipKey = rawClipKey ? String(rawClipKey).trim().slice(0, 80) : undefined;
  const clipMeta = {
    ...(clipKey ? { clipKey } : {}),
    ...(clipStartSec !== undefined ? { clipStartSec } : {}),
    ...(clipEndSec !== undefined ? { clipEndSec } : {})
  };

  const savedFrames = [];
  let lastEntry = store[videoId] || null;

  if (beats.length > 0 && cornersUV) {
    for (const beat of beats.slice(0, 4)) {
      if (!beat || !Array.isArray(beat.detections)) continue;
      const rec = recordAiFrameDetection(store, video, {
        videoId,
        youtubeUrl: video?.youtubeUrl || "",
        timestampSec: Number(beat.timestampSec ?? pass2Result.playStartSec ?? 0),
        attackDirection: cal.attackDirection === "left-cage" ? "left-cage" : "right-cage",
        courtCorners: cornersUV,
        cornersFromPreset: false,
        detections: beat.detections,
        modelUsed: pass2Result.modelUsed || "gemini-pass2",
        ...clipMeta,
        detectedAt: Date.now()
      });
      if (rec) {
        lastEntry = rec.entry;
        savedFrames.push({ timestampSec: Number(beat.timestampSec || 0), viewId: rec.viewId, frameId: rec.frameId });
      }
    }
  }
  if (!savedFrames.length && cornersUV) {
    const ts = Math.max(0, Math.round(Number(pass2Result.playStartSec ?? pass2Result.tSec ?? 0)));
    const rec = recordAiFrameDetection(store, video, {
      videoId,
      youtubeUrl: video?.youtubeUrl || "",
      timestampSec: ts,
      attackDirection: cal.attackDirection === "left-cage" ? "left-cage" : "right-cage",
      courtCorners: cornersUV,
      cornersFromPreset: false,
      detections: [],
      modelUsed: pass2Result.modelUsed || "gemini-pass2",
      ...clipMeta,
      detectedAt: Date.now()
    });
    if (rec) {
      lastEntry = rec.entry;
      savedFrames.push({ timestampSec: ts, viewId: rec.viewId, frameId: rec.frameId });
    }
  }

  return lastEntry ? { entry: lastEntry, savedFrames } : null;
}
