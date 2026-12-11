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
