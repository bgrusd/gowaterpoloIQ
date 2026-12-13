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

    const publishedAt = String(m?.publishedAt || t?.publishedAt || "").trim();
    const recordedDate = String(m?.recordedDate || publishedAt || "").trim();
    const keyframeCount = hasKeyframes ? t.keyframes.length : 0;
    const formations = hasKeyframes
      ? [...new Set(t.keyframes.map(k => k.formation).filter(Boolean))].slice(0, 4)
      : [];
    const sampleCallouts = hasKeyframes
      ? t.keyframes.slice(0, 3).map(k => k.callout).filter(Boolean)
      : [];

    const item = {
      videoId,
      youtubeUrl: m?.youtubeUrl || t?.youtubeUrl || `https://www.youtube.com/watch?v=${videoId}`,
      title: m?.title || t?.title || `YouTube Game (${videoId})`,
      thumbnail: m?.thumbnail || t?.thumbnail || `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
      aiMode: t?.aiMode || (hasKeyframes ? "live-gemini" : "playlist-import"),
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
      updatedAt: Number(m?.updatedAt || t?.analyzedAt || 0)
    };

    if (q) {
      const hay = `${item.title} ${item.formations.join(" ")} ${item.sampleCallouts.join(" ")} ${item.tags.join(" ")} ${item.coachNotes} ${item.playlistTitle || ""} ${item.recordedDate}`.toLowerCase();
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
  const publishedAt = String(existing.publishedAt || video.publishedAt || "").trim();
  const ownerRole = existing.ownerRole
    ? normalizeOwnerRole(existing.ownerRole)
    : normalizeOwnerRole(body.ownerRole);

  filmMeta[video.videoId] = {
    ...existing,
    videoId: video.videoId,
    youtubeUrl: existing.youtubeUrl || video.youtubeUrl || `https://www.youtube.com/watch?v=${video.videoId}`,
    title: existing.title || video.title || `YouTube Game (${video.videoId})`,
    thumbnail: existing.thumbnail || video.thumbnail || `https://i.ytimg.com/vi/${video.videoId}/hqdefault.jpg`,
    publishedAt,
    recordedDate: existing.recordedDate || publishedAt,
    assignedTeamIds: cleanStringList(existing.assignedTeamIds),
    tags: cleanStringList(existing.tags),
    coachNotes: String(existing.coachNotes || ""),
    ownerRole,
    playlistId: existing.playlistId || null,
    playlistTitle: existing.playlistTitle || null,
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
  const publishedAt = String(existing.publishedAt || tl?.publishedAt || "").trim();

  const updated = {
    ...existing,
    videoId,
    youtubeUrl: String(body.youtubeUrl || existing.youtubeUrl || tl?.youtubeUrl || `https://www.youtube.com/watch?v=${videoId}`).trim(),
    title: body.title !== undefined
      ? String(body.title).trim() || existing.title || tl?.title || `YouTube Game (${videoId})`
      : (existing.title || tl?.title || `YouTube Game (${videoId})`),
    thumbnail: existing.thumbnail || tl?.thumbnail || `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
    publishedAt,
    recordedDate: nextRecordedDate !== undefined
      ? (nextRecordedDate || publishedAt)
      : (existing.recordedDate || publishedAt),
    assignedTeamIds: body.assignedTeamIds !== undefined
      ? cleanStringList(body.assignedTeamIds)
      : cleanStringList(existing.assignedTeamIds),
    tags: body.tags !== undefined
      ? cleanStringList(body.tags)
      : cleanStringList(existing.tags),
    coachNotes: body.coachNotes !== undefined
      ? String(body.coachNotes || "").trim()
      : String(existing.coachNotes || ""),
    ownerRole: body.ownerRole !== undefined
      ? normalizeOwnerRole(body.ownerRole)
      : normalizeOwnerRole(existing.ownerRole),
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
