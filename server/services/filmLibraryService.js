/**
 * Shared Film Library Metadata, Team Assignment & Playlist Subscription helpers
 * used identically by both the Cloudflare Worker (`worker/index.js`) and Node server (`server/index.js`).
 */

import {
  extractYouTubePlaylistId,
  extractYouTubeVideoId,
  fetchYouTubePlaylistVideos
} from "./youtubeService.js";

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
  const storageLabel = !isUpload
    ? "YouTube"
    : assignedTeamIds.length > 0 || ownerRole === "coach"
    ? "Team Film"
    : "My Upload";
  return { sourceType, storageLabel };
}

export function buildMergedFilmLibrary({ timelines = {}, filmMeta = {}, query = "" }) {
  const q = String(query || "").trim().toLowerCase();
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

    const item = {
      videoId,
      sourceType,
      storageLabel,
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
      tags: cleanStringList(m?.tags),
      coachNotes: String(m?.coachNotes || ""),
      ownerRole: normalizeOwnerRole(m?.ownerRole),
      playlistId: m?.playlistId ? String(m.playlistId) : null,
      playlistTitle: m?.playlistTitle ? String(m.playlistTitle) : null,
      ...(Number.isFinite(Number(m?.durationSec || t?.durationSec)) ? { durationSec: Number(m?.durationSec || t?.durationSec) } : {}),
      ...(Number.isFinite(Number(m?.fileSizeBytes)) ? { fileSizeBytes: Number(m.fileSizeBytes) } : {}),
      ...(m?.codec ? { codec: String(m.codec) } : {}),
      ...(m?.r2Key ? { r2Key: String(m.r2Key) } : {}),
      ...(m?.r2ProxyKey ? { r2ProxyKey: String(m.r2ProxyKey) } : {}),
      ...(m?.uploaderUid ? { uploaderUid: String(m.uploaderUid) } : {}),
      ...(m?.uploaderName ? { uploaderName: String(m.uploaderName) } : {}),
      updatedAt: Number(m?.updatedAt || t?.analyzedAt || 0)
    };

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

export function upsertFilmMetaOnAnalyze(filmMeta = {}, video = {}, body = {}) {
  if (!video?.videoId) return filmMeta;
  const existing = filmMeta[video.videoId] || {};
  const isUpload = existing.sourceType === "upload" || video.sourceType === "upload" || String(video.videoId).startsWith("upl_");
  const publishedAt = String(existing.publishedAt || video.publishedAt || "").trim();
  const ownerRole = existing.ownerRole
    ? normalizeOwnerRole(existing.ownerRole)
    : normalizeOwnerRole(body.ownerRole);
  const assignedTeamIds = cleanStringList(existing.assignedTeamIds);
  const { sourceType, storageLabel } = deriveFilmStorageMeta(
    { ...existing, sourceType: isUpload ? "upload" : "youtube", assignedTeamIds, ownerRole },
    video.videoId
  );

  filmMeta[video.videoId] = {
    ...existing,
    videoId: video.videoId,
    sourceType,
    storageLabel,
    youtubeUrl: isUpload ? "" : (existing.youtubeUrl || video.youtubeUrl || `https://www.youtube.com/watch?v=${video.videoId}`),
    title: existing.title || video.title || (isUpload ? `Uploaded Game (${video.videoId})` : `YouTube Game (${video.videoId})`),
    thumbnail: isUpload ? String(existing.thumbnail || video.thumbnail || "") : (existing.thumbnail || video.thumbnail || `https://i.ytimg.com/vi/${video.videoId}/hqdefault.jpg`),
    publishedAt,
    recordedDate: existing.recordedDate || publishedAt,
    assignedTeamIds,
    tags: cleanStringList(existing.tags),
    coachNotes: String(existing.coachNotes || ""),
    ownerRole,
    playlistId: existing.playlistId || null,
    playlistTitle: existing.playlistTitle || null,
    ...(Number.isFinite(Number(existing.durationSec || video.durationSec)) ? { durationSec: Number(existing.durationSec || video.durationSec) } : {}),
    updatedAt: existing.updatedAt || Date.now()
  };
  return filmMeta[video.videoId];
}

export function applyFilmMetaPatch(filmMeta = {}, timelines = {}, body = {}) {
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
  const publishedAt = String(existing.publishedAt || tl?.publishedAt || "").trim();
  const assignedTeamIds = body.assignedTeamIds !== undefined
    ? cleanStringList(body.assignedTeamIds)
    : cleanStringList(existing.assignedTeamIds);
  const ownerRole = body.ownerRole !== undefined
    ? normalizeOwnerRole(body.ownerRole)
    : normalizeOwnerRole(existing.ownerRole);
  const { sourceType, storageLabel } = deriveFilmStorageMeta(
    { ...existing, sourceType: isUpload ? "upload" : "youtube", assignedTeamIds, ownerRole },
    videoId
  );

  const updated = {
    ...existing,
    videoId,
    sourceType,
    storageLabel,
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
    tags: body.tags !== undefined
      ? cleanStringList(body.tags)
      : cleanStringList(existing.tags),
    coachNotes: body.coachNotes !== undefined
      ? String(body.coachNotes || "").trim()
      : String(existing.coachNotes || ""),
    ownerRole,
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
  timelines
}) {
  let importedCount = 0;
  let newVideos = 0;
  const unanalyzed = [];
  const now = Date.now();

  for (const v of fetched.videos || []) {
    const existing = filmMeta[v.videoId] || null;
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

    filmMeta[v.videoId] = {
      ...(existing || {}),
      videoId: v.videoId,
      youtubeUrl: v.youtubeUrl,
      title: existing?.title || v.title,
      thumbnail: existing?.thumbnail || v.thumbnail || `https://i.ytimg.com/vi/${v.videoId}/hqdefault.jpg`,
      publishedAt,
      recordedDate: existing?.recordedDate || publishedAt,
      assignedTeamIds: mergedTeams,
      tags: mergedTags,
      coachNotes: String(existing?.coachNotes || ""),
      ownerRole: existing?.ownerRole
        ? normalizeOwnerRole(existing.ownerRole)
        : normalizeOwnerRole(playlist.ownerRole),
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
  timelines = {}
}) {
  const playlistUrlInput = String(body.playlistUrl || body.url || "").trim();
  if (!playlistUrlInput) {
    return { error: "Please paste a YouTube playlist URL.", status: 400 };
  }
  const fetched = await fetchYouTubePlaylistVideos(playlistUrlInput, { maxResults: 50 });
  const now = Date.now();
  const existing = filmPlaylists[fetched.playlistId] || null;
  const assignedTeamIds = body.assignedTeamIds !== undefined
    ? cleanStringList(body.assignedTeamIds)
    : cleanStringList(existing?.assignedTeamIds);
  const tags = body.tags !== undefined
    ? cleanStringList(body.tags)
    : cleanStringList(existing?.tags);
  const ownerRole = body.ownerRole !== undefined
    ? normalizeOwnerRole(body.ownerRole)
    : normalizeOwnerRole(existing?.ownerRole);

  const playlist = {
    id: fetched.playlistId,
    playlistId: fetched.playlistId,
    playlistUrl: fetched.playlistUrl,
    title: fetched.title,
    assignedTeamIds,
    tags,
    ownerRole,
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
    timelines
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
  timelines = {}
}) {
  const targetId = playlistId ? (extractYouTubePlaylistId(playlistId) || String(playlistId).trim()) : "";
  const targets = targetId
    ? (filmPlaylists[targetId] ? [filmPlaylists[targetId]] : [])
    : Object.values(filmPlaylists);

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
      timelines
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
  return { goalSideLeft, goalSideRight, sixLeft, sixRight };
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
  return { goalSideLeft, goalSideRight, sixLeft, sixRight };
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
    const cleanFrame = {
      id: frameId,
      youtubeUrl: String(fIn.youtubeUrl || youtubeUrl),
      timestampSec: ts,
      source: src,
      viewId: fIn.viewId ? String(fIn.viewId) : undefined,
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
  const viewId = `view_ai_${videoId}_${ts}`;
  const frameId = `frame_ai_${videoId}_${ts}`;
  const now = Number(detected?.detectedAt) || Date.now();
  const res = applyFilmTraceMutation(store, {
    videoId,
    youtubeUrl,
    view: {
      id: viewId,
      name: `AI ${dirLabel} (${mm}:${ss})`,
      source: "ai",
      attackDirection: detected?.attackDirection === "left-cage" ? "left-cage" : "right-cage",
      corners,
      rawAiCorners,
      cornersFromPreset: Boolean(detected?.cornersFromPreset),
      modelUsed: detected?.modelUsed,
      visibility: "system",
      timestampSec: ts,
      createdAt: now
    },
    frame: {
      id: frameId,
      youtubeUrl,
      timestampSec: ts,
      source: "ai",
      viewId,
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
  return { entry: res.entry, viewId, frameId };
}

/**
 * Persists court homography (`courtCalibration`) and beat-level player/ball
 * detections (`keyBeatDetections`) captured during Pass-2 unified extraction.
 */
export function recordPass2UnifiedTraceData(store = {}, video = {}, pass2Result = {}) {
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
        detectedAt: Date.now()
      });
      if (rec) {
        lastEntry = rec.entry;
        savedFrames.push({ timestampSec: Number(beat.timestampSec || 0), viewId: rec.viewId, frameId: rec.frameId });
      }
    }
  } else if (cornersUV) {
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
      detectedAt: Date.now()
    });
    if (rec) {
      lastEntry = rec.entry;
      savedFrames.push({ timestampSec: ts, viewId: rec.viewId, frameId: rec.frameId });
    }
  }

  return lastEntry ? { entry: lastEntry, savedFrames } : null;
}
