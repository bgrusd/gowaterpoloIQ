/**
 * Firebase Auth + Cloud Firestore REST Sync Service.
 *
 * Works with zero external SDK dependencies by calling the official Firebase
 * Identity Toolkit and Cloud Firestore REST endpoints when FIREBASE_API_KEY
 * and FIREBASE_PROJECT_ID are configured.
 */

export function getFirebaseConfig(override = {}) {
  const apiKey = String(override.apiKey || process.env.FIREBASE_RAW_API_KEY || process.env.FIREBASE_API_KEY || "").trim();
  const projectId = String(override.projectId || process.env.FIREBASE_PROJECT_ID || "").trim();
  return { apiKey, projectId, enabled: Boolean(apiKey && projectId) };
}

export async function firebaseSignUp(email, password, cfgOverride = {}) {
  const cfg = getFirebaseConfig(cfgOverride);
  if (!cfg.enabled) throw new Error("Firebase is not configured.");
  const url = "https://identitytoolkit.googleapis.com/v1/accounts:signUp";
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Goog-Api-Key": cfg.apiKey },
    body: JSON.stringify({ email, password, returnSecureToken: true })
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data?.error?.message || `Firebase Auth HTTP ${res.status}`);
  return data;
}

export async function firebaseSignIn(email, password, cfgOverride = {}) {
  const cfg = getFirebaseConfig(cfgOverride);
  if (!cfg.enabled) throw new Error("Firebase is not configured.");
  const url = "https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword";
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Goog-Api-Key": cfg.apiKey },
    body: JSON.stringify({ email, password, returnSecureToken: true })
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data?.error?.message || `Firebase Auth HTTP ${res.status}`);
  return data;
}

export async function pushUserDocumentToFirestore(user, idToken, cfgOverride = {}) {
  const cfg = getFirebaseConfig(cfgOverride);
  if (!cfg.enabled || !idToken || !user?.uid) return { synced: false, reason: "not-configured" };

  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(cfg.projectId)}/databases/(default)/documents/users/${encodeURIComponent(user.uid)}`;
  const attempts = user.attempts || [];
  const avgRtMs = attempts.length
    ? Math.round(attempts.reduce((s, a) => s + a.reactionMs, 0) / attempts.length)
    : 0;

  const body = {
    fields: {
      uid: { stringValue: user.uid },
      displayName: { stringValue: user.name || "" },
      email: { stringValue: user.email || "" },
      role: { stringValue: user.role || "athlete" },
      position: { stringValue: user.position || "" },
      level: { stringValue: user.level || "" },
      team: { stringValue: user.team || "" },
      iqRating: { integerValue: String(user.iqRating || 1240) },
      avgReactionMs: { integerValue: String(avgRtMs) },
      totalAttempts: { integerValue: String(attempts.length) },
      watchedCount: { integerValue: String(Object.keys(user.watchedClips || {}).length) },
      attemptsJson: { stringValue: JSON.stringify(attempts.slice(-250)) },
      watchedClipsJson: { stringValue: JSON.stringify(user.watchedClips || {}) },
      srsJson: { stringValue: JSON.stringify(user.srs || {}) },
      updatedAt: { timestampValue: new Date().toISOString() }
    }
  };

  try {
    const res = await fetch(url, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${idToken}`
      },
      body: JSON.stringify(body)
    });
    if (!res.ok) throw new Error(`Firestore HTTP ${res.status}`);
    return { synced: true };
  } catch (err) {
    return { synced: false, reason: err.message };
  }
}

export async function pushPublishedDrillToFirestore(drill, idToken, cfgOverride = {}) {
  const cfg = getFirebaseConfig(cfgOverride);
  if (!cfg.enabled || !idToken || !drill?.id) return { synced: false };

  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(cfg.projectId)}/databases/(default)/documents/drills/${encodeURIComponent(drill.id)}`;
  const body = {
    fields: {
      id: { stringValue: drill.id },
      title: { stringValue: drill.title || "" },
      category: { stringValue: drill.category || "6-on-5" },
      pillar: { stringValue: drill.pillar || "6-on-5 Powerplay" },
      status: { stringValue: drill.status || "published" },
      youtubeUrl: { stringValue: drill.youtubeUrl || "" },
      filmFreezeSec: { doubleValue: Number(drill.filmFreezeSec || 0) },
      drillJson: { stringValue: JSON.stringify(drill) },
      updatedAt: { timestampValue: new Date().toISOString() }
    }
  };

  try {
    const res = await fetch(url, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${idToken}`
      },
      body: JSON.stringify(body)
    });
    return { synced: res.ok };
  } catch (_) {
    return { synced: false };
  }
}

/**
 * Fetches a previously parsed YouTube video analysis from Cloud Firestore
 * (`videoAnalyses/{videoId}`) so we never waste Gemini tokens re-parsing the same video.
 */
export async function fetchVideoAnalysisFromFirestore(videoId, idToken = "", cfgOverride = {}) {
  const cfg = getFirebaseConfig(cfgOverride);
  if (!cfg.enabled || !videoId) return { found: false, reason: "not-configured" };

  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(cfg.projectId)}/databases/(default)/documents/videoAnalyses/${encodeURIComponent(videoId)}`;
  const headers = {};
  if (idToken) headers["Authorization"] = `Bearer ${idToken}`;
  else if (cfg.apiKey) headers["X-Goog-Api-Key"] = cfg.apiKey;

  try {
    const res = await fetch(url, { headers });
    if (res.status === 404) return { found: false };
    if (!res.ok) {
      const txt = await res.text();
      return { found: false, error: `Firestore HTTP ${res.status}: ${txt.slice(0, 140)}` };
    }
    const doc = await res.json();
    const f = doc.fields || {};
    const drills = JSON.parse(f.drillsJson?.stringValue || "[]");
    if (!Array.isArray(drills) || !drills.length) return { found: false };

    return {
      found: true,
      entry: {
        videoId: f.videoId?.stringValue || videoId,
        youtubeUrl: f.youtubeUrl?.stringValue || `https://www.youtube.com/watch?v=${videoId}`,
        title: f.title?.stringValue || "",
        channelTitle: f.channelTitle?.stringValue || "YouTube",
        thumbnail: f.thumbnail?.stringValue || `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`,
        modelUsed: f.modelUsed?.stringValue || "gemini-3.8-flash",
        aiProvider: f.aiProvider?.stringValue || "ai-studio",
        analyzedAt: Number(f.analyzedAt?.integerValue || Date.now()),
        drills
      }
    };
  } catch (err) {
    return { found: false, error: err.message };
  }
}

/**
 * Persists a Gemini YouTube video analysis into Cloud Firestore (`videoAnalyses/{videoId}`)
 * so every future request for the same video is served from Firestore with 0 Gemini tokens.
 */
export async function saveVideoAnalysisToFirestore(entry, idToken = "", cfgOverride = {}) {
  const cfg = getFirebaseConfig(cfgOverride);
  if (!cfg.enabled || !entry?.videoId) return { synced: false, reason: "not-configured" };

  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(cfg.projectId)}/databases/(default)/documents/videoAnalyses/${encodeURIComponent(entry.videoId)}`;
  const headers = { "Content-Type": "application/json" };
  if (idToken) headers["Authorization"] = `Bearer ${idToken}`;
  else if (cfg.apiKey) headers["X-Goog-Api-Key"] = cfg.apiKey;

  const body = {
    fields: {
      videoId: { stringValue: String(entry.videoId) },
      youtubeUrl: { stringValue: String(entry.youtubeUrl || `https://www.youtube.com/watch?v=${entry.videoId}`) },
      title: { stringValue: String(entry.title || "") },
      channelTitle: { stringValue: String(entry.channelTitle || "YouTube") },
      thumbnail: { stringValue: String(entry.thumbnail || `https://i.ytimg.com/vi/${entry.videoId}/mqdefault.jpg`) },
      modelUsed: { stringValue: String(entry.modelUsed || "gemini-3.8-flash") },
      aiProvider: { stringValue: String(entry.aiProvider || "ai-studio") },
      drillCount: { integerValue: String((entry.drills || []).length) },
      analyzedAt: { integerValue: String(entry.analyzedAt || Date.now()) },
      drillsJson: { stringValue: JSON.stringify(entry.drills || []) },
      updatedAt: { timestampValue: new Date().toISOString() }
    }
  };

  try {
    const res = await fetch(url, {
      method: "PATCH",
      headers,
      body: JSON.stringify(body)
    });
    if (!res.ok) {
      const txt = await res.text();
      return { synced: false, reason: `Firestore HTTP ${res.status}: ${txt.slice(0, 140)}` };
    }
    return { synced: true };
  } catch (err) {
    return { synced: false, reason: err.message };
  }
}

/**
 * Shared system-wide Tactical Timeline cache in Cloud Firestore (`tacticalTimelines/{videoId}`).
 * Any coach or athlete who opens a previously extracted game gets it with 0 AI spend.
 */
export async function fetchTacticalTimelineFromFirestore(videoId, idToken = "", cfgOverride = {}) {
  const cfg = getFirebaseConfig(cfgOverride);
  if (!cfg.enabled || !videoId) return { found: false };
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(cfg.projectId)}/databases/(default)/documents/tacticalTimelines/${encodeURIComponent(videoId)}`;
  const headers = {};
  if (idToken) headers["Authorization"] = `Bearer ${idToken}`;
  else if (cfg.apiKey) headers["X-Goog-Api-Key"] = cfg.apiKey;
  try {
    const res = await fetch(url, { method: "GET", headers });
    if (!res.ok) return { found: false };
    const doc = await res.json();
    const f = doc.fields || {};
    const keyframes = JSON.parse(f.keyframesJson?.stringValue || "[]");
    if (!Array.isArray(keyframes) || !keyframes.length) return { found: false };
    return {
      found: true,
      timeline: {
        videoId: f.videoId?.stringValue || videoId,
        youtubeUrl: f.youtubeUrl?.stringValue || `https://www.youtube.com/watch?v=${videoId}`,
        title: f.title?.stringValue || "",
        aiMode: f.aiMode?.stringValue || "live-gemini",
        modelUsed: f.modelUsed?.stringValue || "gemini-3.8-flash",
        analyzedAt: Number(f.analyzedAt?.integerValue || Date.now()),
        keyframes
      }
    };
  } catch (err) {
    return { found: false, error: err.message };
  }
}

export async function saveTacticalTimelineToFirestore(timeline, idToken = "", cfgOverride = {}) {
  const cfg = getFirebaseConfig(cfgOverride);
  if (!cfg.enabled || !timeline?.videoId) return { synced: false };
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(cfg.projectId)}/databases/(default)/documents/tacticalTimelines/${encodeURIComponent(timeline.videoId)}`;
  const headers = { "Content-Type": "application/json" };
  if (idToken) headers["Authorization"] = `Bearer ${idToken}`;
  else if (cfg.apiKey) headers["X-Goog-Api-Key"] = cfg.apiKey;
  const body = {
    fields: {
      videoId: { stringValue: String(timeline.videoId) },
      youtubeUrl: { stringValue: String(timeline.youtubeUrl || `https://www.youtube.com/watch?v=${timeline.videoId}`) },
      title: { stringValue: String(timeline.title || "") },
      aiMode: { stringValue: String(timeline.aiMode || "live-gemini") },
      modelUsed: { stringValue: String(timeline.modelUsed || "gemini-3.8-flash") },
      keyframeCount: { integerValue: String((timeline.keyframes || []).length) },
      analyzedAt: { integerValue: String(timeline.analyzedAt || Date.now()) },
      keyframesJson: { stringValue: JSON.stringify(timeline.keyframes || []) },
      updatedAt: { timestampValue: new Date().toISOString() }
    }
  };
  try {
    const res = await fetch(url, { method: "PATCH", headers, body: JSON.stringify(body) });
    return { synced: res.ok };
  } catch (err) {
    return { synced: false, reason: err.message };
  }
}


/**
 * Persists a coach's auto-saved whiteboard/quickboard draft to Cloud Firestore (`coachDrafts/{draftId}`).
 */
export async function saveCoachDraftToFirestore(draft, idToken = "", overrideCfg = {}) {
  const cfg = getFirebaseConfig(overrideCfg);
  if (!cfg.projectId || !draft?.id) return { synced: false };
  const docId = String(draft.id).replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 80);
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(cfg.projectId)}/databases/(default)/documents/coachDrafts/${encodeURIComponent(docId)}`;
  const headers = { "Content-Type": "application/json" };
  if (idToken) headers.Authorization = `Bearer ${idToken}`;
  const body = {
    fields: {
      id: { stringValue: docId },
      type: { stringValue: String(draft.type || "animated") },
      title: { stringValue: String(draft.title || "Untitled Draft") },
      ownerUid: { stringValue: String(draft.ownerUid || "coach") },
      payloadJson: { stringValue: JSON.stringify(draft.payload || {}) },
      updatedAt: { integerValue: String(draft.updatedAt || Date.now()) }
    }
  };
  try {
    const res = await fetch(url, { method: "PATCH", headers, body: JSON.stringify(body) });
    return { synced: res.ok };
  } catch (err) {
    return { synced: false, reason: err.message };
  }
}
