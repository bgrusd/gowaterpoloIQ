/**
 * Firebase Auth + Cloud Firestore REST Sync Service.
 *
 * Works with zero external SDK dependencies in both Cloudflare Workers and Node 22
 * by calling Firebase Identity Toolkit and Cloud Firestore REST endpoints, signing
 * RS256 Google Service Account JWT assertions with Web Crypto when configured.
 */

const SA_TOKEN_CACHE = new Map();
const CRYPTO_KEY_CACHE = new Map();
const MAX_LIST_PAGES = 10;

export function getFirebaseConfig(override = {}) {
  const apiKey = String(
    override.apiKey || process.env.FIREBASE_RAW_API_KEY || process.env.FIREBASE_API_KEY || ""
  ).trim();
  const projectId = String(override.projectId || process.env.FIREBASE_PROJECT_ID || "").trim();
  const serviceAccountJson = override.serviceAccountJson ?? process.env.FIREBASE_SERVICE_ACCOUNT_JSON ?? "";
  const hasSa = Boolean(
    typeof serviceAccountJson === "string"
      ? serviceAccountJson.trim()
      : serviceAccountJson && serviceAccountJson.private_key
  );
  return {
    apiKey,
    projectId,
    serviceAccountJson,
    enabled: Boolean(projectId && (apiKey || hasSa))
  };
}

function toBase64Url(input) {
  let bytes;
  if (typeof input === "string") {
    bytes = new TextEncoder().encode(input);
  } else if (input instanceof Uint8Array) {
    bytes = input;
  } else {
    bytes = new Uint8Array(input);
  }
  let bin = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function pemToArrayBuffer(pem) {
  const b64 = String(pem || "")
    .replace(/-----BEGIN[^-]+-----/g, "")
    .replace(/-----END[^-]+-----/g, "")
    .replace(/\s+/g, "");
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes.buffer;
}

function parseServiceAccount(raw) {
  if (!raw) return null;
  if (typeof raw === "object" && raw.client_email && raw.private_key) return raw;
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = JSON.parse(trimmed);
    return parsed?.client_email && parsed?.private_key ? parsed : null;
  } catch {
    return null;
  }
}

/**
 * Generates (and caches for ~50 min) a Google OAuth2 Bearer access token for Firestore REST
 * using Web Crypto RSASSA-PKCS1-v1_5 SHA-256 JWT assertions.
 */
export async function getServiceAccountAccessToken(serviceAccountJson) {
  const sa = parseServiceAccount(serviceAccountJson);
  if (!sa) return null;

  const cacheKey = sa.client_email;
  const cached = SA_TOKEN_CACHE.get(cacheKey);
  if (cached && cached.expiresAt > Date.now() + 60_000) {
    return cached.token;
  }

  try {
    let cryptoKey = CRYPTO_KEY_CACHE.get(cacheKey);
    if (!cryptoKey) {
      cryptoKey = await globalThis.crypto.subtle.importKey(
        "pkcs8",
        pemToArrayBuffer(sa.private_key),
        { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
        false,
        ["sign"]
      );
      CRYPTO_KEY_CACHE.set(cacheKey, cryptoKey);
    }

    const tokenUri = String(sa.token_uri || "https://oauth2.googleapis.com/token");
    const nowSec = Math.floor(Date.now() / 1000);
    const headerB64 = toBase64Url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
    const claimsB64 = toBase64Url(
      JSON.stringify({
        iss: sa.client_email,
        scope: "https://www.googleapis.com/auth/datastore",
        aud: tokenUri,
        iat: nowSec,
        exp: nowSec + 3600
      })
    );
    const signingInput = `${headerB64}.${claimsB64}`;
    const sigBuf = await globalThis.crypto.subtle.sign(
      "RSASSA-PKCS1-v1_5",
      cryptoKey,
      new TextEncoder().encode(signingInput)
    );
    const assertion = `${signingInput}.${toBase64Url(new Uint8Array(sigBuf))}`;

    const res = await fetch(tokenUri, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: `grant_type=urn%3Aietf%3Aparams%3Aoauth%3Agrant-type%3Ajwt-bearer&assertion=${encodeURIComponent(assertion)}`
    });
    if (!res.ok) return null;
    const data = await res.json();
    if (!data?.access_token) return null;
    const ttlMs = Math.min(Number(data.expires_in) || 3600, 3600) * 1000;
    SA_TOKEN_CACHE.set(cacheKey, {
      token: data.access_token,
      expiresAt: Date.now() + Math.max(60_000, ttlMs - 300_000)
    });
    return data.access_token;
  } catch {
    return null;
  }
}

export async function firebaseSignUp(email, password, cfgOverride = {}) {
  const cfg = getFirebaseConfig(cfgOverride);
  if (!cfg.apiKey) throw new Error("Firebase API key is not configured.");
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
  if (!cfg.apiKey) throw new Error("Firebase API key is not configured.");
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

/** Converts a JS value to a Firestore REST Value object. */
export function toFsValue(val) {
  if (val === null || val === undefined) return { nullValue: null };
  if (typeof val === "boolean") return { booleanValue: val };
  if (typeof val === "number") {
    if (!Number.isFinite(val)) return { nullValue: null };
    return Number.isInteger(val) ? { integerValue: String(val) } : { doubleValue: val };
  }
  if (typeof val === "string") return { stringValue: val };
  if (val instanceof Date) return { timestampValue: val.toISOString() };
  if (Array.isArray(val)) {
    return { arrayValue: { values: val.filter((v) => v !== undefined).map(toFsValue) } };
  }
  if (typeof val === "object") {
    if (typeof val.__fsTimestamp === "string") return { timestampValue: val.__fsTimestamp };
    return { mapValue: { fields: toFsFields(val) } };
  }
  return { stringValue: String(val) };
}

/** Converts a plain JS object into a Firestore REST `fields` map. */
export function toFsFields(obj = {}) {
  const fields = {};
  if (!obj || typeof obj !== "object") return fields;
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined) continue;
    fields[k] = toFsValue(v);
  }
  return fields;
}

/** Converts a Firestore REST Value object back into a plain JS value. */
export function fromFsValue(fsVal) {
  if (!fsVal || typeof fsVal !== "object") return null;
  if ("nullValue" in fsVal) return null;
  if ("booleanValue" in fsVal) return Boolean(fsVal.booleanValue);
  if ("integerValue" in fsVal) return Number(fsVal.integerValue);
  if ("doubleValue" in fsVal) return Number(fsVal.doubleValue);
  if ("stringValue" in fsVal) return String(fsVal.stringValue);
  if ("timestampValue" in fsVal) return fsVal.timestampValue;
  if ("arrayValue" in fsVal) {
    const arr = fsVal.arrayValue?.values;
    return Array.isArray(arr) ? arr.map(fromFsValue) : [];
  }
  if ("mapValue" in fsVal) {
    const out = {};
    const fields = fsVal.mapValue?.fields || {};
    for (const [k, v] of Object.entries(fields)) {
      out[k] = fromFsValue(v);
    }
    return out;
  }
  return null;
}

/** Converts a Firestore REST Document `{ name, fields }` into a plain JS object. */
export function fromFsDoc(doc) {
  if (!doc || typeof doc !== "object") return null;
  const out = {};
  const fields = doc.fields || {};
  for (const [k, v] of Object.entries(fields)) {
    out[k] = fromFsValue(v);
  }
  if (doc.name && !out.id && !out._docId) {
    const segs = String(doc.name).split("/");
    out._docId = decodeURIComponent(segs[segs.length - 1] || "");
  }
  return out;
}

function encodeDocPath(collectionPath, docId = "") {
  const segs = String(collectionPath || "")
    .split("/")
    .map((s) => s.trim())
    .filter(Boolean);
  if (docId) segs.push(String(docId));
  return segs.map((s) => encodeURIComponent(s)).join("/");
}

function safeDocId(rawId, fallback = "doc") {
  const cleaned = String(rawId || fallback)
    .replace(/[^a-zA-Z0-9._:@-]/g, "_")
    .slice(0, 128);
  return cleaned || fallback;
}

async function buildFsHeaders(cfg, idToken = "", includeJson = false) {
  const headers = includeJson ? { "Content-Type": "application/json" } : {};
  const saToken = await getServiceAccountAccessToken(cfg.serviceAccountJson);
  if (saToken) {
    headers["Authorization"] = `Bearer ${saToken}`;
  } else if (idToken) {
    headers["Authorization"] = `Bearer ${idToken}`;
  } else if (cfg.apiKey) {
    headers["X-Goog-Api-Key"] = cfg.apiKey;
  }
  return { headers, hasAuth: Boolean(saToken || idToken || cfg.apiKey) };
}

export async function fsGetDoc(collectionPath, docId, cfgOverride = {}, idToken = "") {
  const cfg = getFirebaseConfig(cfgOverride);
  if (!cfg.enabled || !collectionPath || !docId) return null;
  const { headers } = await buildFsHeaders(cfg, idToken, false);
  const pathStr = encodeDocPath(collectionPath, docId);
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(cfg.projectId)}/databases/(default)/documents/${pathStr}`;
  try {
    const res = await fetch(url, { headers });
    if (!res.ok) return null;
    const doc = await res.json();
    return fromFsDoc(doc);
  } catch {
    return null;
  }
}

export async function fsSetDoc(collectionPath, docId, data, cfgOverride = {}, idToken = "", opts = {}) {
  const cfg = getFirebaseConfig(cfgOverride);
  if (!cfg.enabled || !collectionPath || !docId) return { synced: false, reason: "not-configured" };
  const { headers } = await buildFsHeaders(cfg, idToken, true);
  const pathStr = encodeDocPath(collectionPath, docId);
  const params = new URLSearchParams();
  if (Array.isArray(opts.mergeFields) && opts.mergeFields.length > 0) {
    for (const f of opts.mergeFields) params.append("updateMask.fieldPaths", f);
  }
  const qs = params.toString();
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(cfg.projectId)}/databases/(default)/documents/${pathStr}${qs ? `?${qs}` : ""}`;
  try {
    const res = await fetch(url, {
      method: "PATCH",
      headers,
      body: JSON.stringify({ fields: toFsFields(data) })
    });
    if (!res.ok) {
      const txt = await res.text().catch(() => "");
      return { synced: false, reason: `Firestore HTTP ${res.status}: ${txt.slice(0, 160)}` };
    }
    return { synced: true };
  } catch (err) {
    return { synced: false, reason: err.message };
  }
}

/**
 * Batch-upserts multiple Firestore documents via `:commit` (1 HTTP subrequest per 100 docs),
 * avoiding Cloudflare Workers' 50-subrequest limit during migrations.
 */
export async function fsBatchSetDocs(items = [], cfgOverride = {}, idToken = "") {
  const cfg = getFirebaseConfig(cfgOverride);
  if (!cfg.enabled || !Array.isArray(items) || items.length === 0) {
    return { syncedCount: 0, errors: [] };
  }
  const { headers } = await buildFsHeaders(cfg, idToken, true);
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(cfg.projectId)}/databases/(default)/documents:commit`;
  const docPrefix = `projects/${cfg.projectId}/databases/(default)/documents`;
  const chunkSize = 100;
  let syncedCount = 0;
  const errors = [];

  for (let i = 0; i < items.length; i += chunkSize) {
    const chunk = items.slice(i, i + chunkSize);
    const writes = chunk
      .filter((it) => it && it.collectionPath && it.docId)
      .map((it) => ({
        update: {
          name: `${docPrefix}/${encodeDocPath(it.collectionPath, safeDocId(it.docId))}`,
          fields: toFsFields(it.data || {})
        }
      }));
    if (writes.length === 0) continue;
    try {
      const res = await fetch(url, {
        method: "POST",
        headers,
        body: JSON.stringify({ writes })
      });
      if (!res.ok) {
        const txt = await res.text().catch(() => "");
        errors.push(`Batch HTTP ${res.status}: ${txt.slice(0, 180)}`);
      } else {
        syncedCount += writes.length;
      }
    } catch (err) {
      errors.push(err?.message || "Batch commit failed");
    }
  }
  return { syncedCount, errors };
}

export async function fsDeleteDoc(collectionPath, docId, cfgOverride = {}, idToken = "") {
  const cfg = getFirebaseConfig(cfgOverride);
  if (!cfg.enabled || !collectionPath || !docId) return { synced: false };
  const { headers } = await buildFsHeaders(cfg, idToken, false);
  const pathStr = encodeDocPath(collectionPath, docId);
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(cfg.projectId)}/databases/(default)/documents/${pathStr}`;
  try {
    const res = await fetch(url, { method: "DELETE", headers });
    return { synced: res.ok || res.status === 404 };
  } catch (err) {
    return { synced: false, reason: err.message };
  }
}

export async function fsListDocs(collectionPath, opts = {}, cfgOverride = {}, idToken = "") {
  const cfg = getFirebaseConfig(cfgOverride);
  if (!cfg.enabled || !collectionPath) return null;
  const { headers } = await buildFsHeaders(cfg, idToken, false);
  const pathStr = encodeDocPath(collectionPath);
  const baseUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(cfg.projectId)}/databases/(default)/documents/${pathStr}`;
  const pageSize = Math.min(300, Math.max(1, Number(opts.pageSize) || 200));
  const out = [];
  let pageToken = "";
  try {
    for (let page = 0; page < MAX_LIST_PAGES; page += 1) {
      const params = new URLSearchParams({ pageSize: String(pageSize) });
      if (opts.orderBy) params.set("orderBy", String(opts.orderBy));
      if (pageToken) params.set("pageToken", pageToken);
      const res = await fetch(`${baseUrl}?${params.toString()}`, { headers });
      if (res.status === 404) return [];
      if (!res.ok) return out.length ? out : null;
      const data = await res.json();
      if (Array.isArray(data.documents)) {
        for (const doc of data.documents) {
          const parsed = fromFsDoc(doc);
          if (parsed) out.push(parsed);
        }
      }
      if (!data.nextPageToken) break;
      pageToken = data.nextPageToken;
    }
    return out;
  } catch {
    return out.length ? out : null;
  }
}

// =====================================================================
// Users & Private Player Data (`users/{uid}`, `attempts`, `playNotes`)
// =====================================================================

export async function getUserFromFirestore(uid, cfgOverride = {}, idToken = "") {
  if (!uid) return null;
  return fsGetDoc("users", safeDocId(uid), cfgOverride, idToken);
}

export async function listUsersFromFirestore(cfgOverride = {}, idToken = "") {
  const rows = await fsListDocs("users", { pageSize: 250 }, cfgOverride, idToken);
  return Array.isArray(rows) ? rows : [];
}

export async function upsertUserInFirestore(uid, userData = {}, cfgOverride = {}, idToken = "", opts = {}) {
  if (!uid) return { synced: false };
  const docId = safeDocId(uid);
  const now = Date.now();
  const payload = {
    ...userData,
    uid: docId,
    updatedAt: Number(userData.updatedAt) || now
  };
  const mergeFields = Array.isArray(opts.mergeFields) && opts.mergeFields.length
    ? Array.from(new Set([...opts.mergeFields, "uid", "updatedAt"]))
    : undefined;
  return fsSetDoc("users", docId, payload, cfgOverride, idToken, { mergeFields });
}

export async function saveUserAttemptToFirestore(uid, attempt = {}, cfgOverride = {}, idToken = "") {
  if (!uid || !attempt?.id) return { synced: false };
  return fsSetDoc(
    `users/${safeDocId(uid)}/attempts`,
    safeDocId(attempt.id),
    {
      ...attempt,
      uid: safeDocId(uid),
      createdAt: Number(attempt.createdAt) || Date.now()
    },
    cfgOverride,
    idToken
  );
}

export async function listUserAttemptsFromFirestore(uid, cfgOverride = {}, idToken = "") {
  if (!uid) return [];
  const rows = await fsListDocs(`users/${safeDocId(uid)}/attempts`, { pageSize: 250 }, cfgOverride, idToken);
  if (!Array.isArray(rows)) return [];
  return rows.sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0));
}

export async function clearUserAttemptsInFirestore(uid, cfgOverride = {}, idToken = "") {
  if (!uid) return { synced: false };
  const rows = await listUserAttemptsFromFirestore(uid, cfgOverride, idToken);
  await Promise.all(
    rows.map((r) => fsDeleteDoc(`users/${safeDocId(uid)}/attempts`, safeDocId(r.id || r._docId), cfgOverride, idToken))
  );
  return { synced: true, deleted: rows.length };
}

export async function saveUserPlayNoteToFirestore(uid, playId, noteObj = {}, cfgOverride = {}, idToken = "") {
  if (!uid || !playId) return { synced: false };
  return fsSetDoc(
    `users/${safeDocId(uid)}/playNotes`,
    safeDocId(playId),
    {
      playId: String(playId),
      uid: safeDocId(uid),
      playerNotes: String(noteObj.playerNotes || ""),
      updatedAt: Number(noteObj.updatedAt) || Date.now()
    },
    cfgOverride,
    idToken
  );
}

export async function listUserPlayNotesFromFirestore(uid, cfgOverride = {}, idToken = "") {
  if (!uid) return [];
  const rows = await fsListDocs(`users/${safeDocId(uid)}/playNotes`, { pageSize: 200 }, cfgOverride, idToken);
  return Array.isArray(rows) ? rows : [];
}

// =====================================================================
// Teams & Team Subcollections (`teams/{teamId}`)
// =====================================================================

export async function saveTeamToFirestore(team = {}, cfgOverride = {}, idToken = "") {
  if (!team?.id) return { synced: false };
  const docId = safeDocId(team.id);
  const now = Date.now();
  return fsSetDoc(
    "teams",
    docId,
    {
      ...team,
      id: docId,
      coachUid: String(team.coachUid || "admin-owner"),
      assistantCoachUids: Array.isArray(team.assistantCoachUids) ? team.assistantCoachUids : [],
      memberUids: Array.isArray(team.memberUids) ? team.memberUids : [],
      players: Array.isArray(team.players) ? team.players : [],
      createdAt: Number(team.createdAt) || now,
      updatedAt: Number(team.updatedAt) || now
    },
    cfgOverride,
    idToken
  );
}

export async function getTeamFromFirestore(teamId, cfgOverride = {}, idToken = "") {
  if (!teamId) return null;
  return fsGetDoc("teams", safeDocId(teamId), cfgOverride, idToken);
}

export async function listTeamsFromFirestore(cfgOverride = {}, idToken = "") {
  const rows = await fsListDocs("teams", { pageSize: 100 }, cfgOverride, idToken);
  return Array.isArray(rows) ? rows : null;
}

export async function saveTeamSubdocToFirestore(teamId, subcollection, docId, data = {}, cfgOverride = {}, idToken = "") {
  if (!teamId || !subcollection || !docId) return { synced: false };
  return fsSetDoc(
    `teams/${safeDocId(teamId)}/${subcollection}`,
    safeDocId(docId),
    {
      ...data,
      id: String(data.id || docId),
      teamId: safeDocId(teamId),
      updatedAt: Number(data.updatedAt) || Date.now()
    },
    cfgOverride,
    idToken
  );
}

export async function listTeamSubdocsFromFirestore(teamId, subcollection, cfgOverride = {}, idToken = "") {
  if (!teamId || !subcollection) return [];
  const rows = await fsListDocs(`teams/${safeDocId(teamId)}/${subcollection}`, { pageSize: 200 }, cfgOverride, idToken);
  return Array.isArray(rows) ? rows : [];
}

export async function deleteTeamSubdocFromFirestore(teamId, subcollection, docId, cfgOverride = {}, idToken = "") {
  if (!teamId || !subcollection || !docId) return { synced: false };
  return fsDeleteDoc(`teams/${safeDocId(teamId)}/${subcollection}`, safeDocId(docId), cfgOverride, idToken);
}

// =====================================================================
// Playbook Plays & Coach Private Drafts
// =====================================================================

export async function savePlaybookPlayToFirestore(play = {}, cfgOverride = {}, idToken = "") {
  if (!play?.id) return { synced: false };
  const docId = safeDocId(play.id);
  const now = Date.now();
  return fsSetDoc(
    "playbookPlays",
    docId,
    {
      ...play,
      id: docId,
      isStandard: Boolean(play.isStandard),
      visibility: play.visibility || (play.isStandard ? "system" : "team"),
      coachUid: String(play.coachUid || "admin-owner"),
      createdAt: Number(play.createdAt) || now,
      updatedAt: Number(play.updatedAt) || now
    },
    cfgOverride,
    idToken
  );
}

export async function listPlaybookPlaysFromFirestore(cfgOverride = {}, idToken = "") {
  const rows = await fsListDocs("playbookPlays", { pageSize: 250 }, cfgOverride, idToken);
  return Array.isArray(rows) ? rows : null;
}

export async function deletePlaybookPlayFromFirestore(playId, cfgOverride = {}, idToken = "") {
  if (!playId) return { synced: false };
  return fsDeleteDoc("playbookPlays", safeDocId(playId), cfgOverride, idToken);
}

export async function listPlaybookCollectionsFromFirestore(cfgOverride = {}, idToken = "") {
  const rows = await fsListDocs("playbookCollections", { pageSize: 200 }, cfgOverride, idToken);
  return Array.isArray(rows) ? rows : null;
}

export async function savePlaybookCollectionToFirestore(collection = {}, cfgOverride = {}, idToken = "") {
  if (!collection?.id) return { synced: false };
  const docId = safeDocId(collection.id);
  const now = Date.now();
  return fsSetDoc(
    "playbookCollections",
    docId,
    {
      ...collection,
      id: docId,
      coachUid: String(collection.coachUid || "admin-owner"),
      assignedTeamIds: Array.isArray(collection.assignedTeamIds) ? collection.assignedTeamIds : [],
      playIds: Array.isArray(collection.playIds) ? collection.playIds : [],
      createdAt: Number(collection.createdAt) || now,
      updatedAt: Number(collection.updatedAt) || now
    },
    cfgOverride,
    idToken
  );
}

export async function deletePlaybookCollectionFromFirestore(id, cfgOverride = {}, idToken = "") {
  if (!id) return { synced: false };
  return fsDeleteDoc("playbookCollections", safeDocId(id), cfgOverride, idToken);
}

/**
 * Persists a coach's private whiteboard/quickboard draft (`coachDrafts/{draftId}`).
 */
export async function saveCoachDraftToFirestore(draft, idToken = "", overrideCfg = {}) {
  const cfg = getFirebaseConfig(overrideCfg);
  if (!cfg.enabled || !draft?.id) return { synced: false };
  const docId = safeDocId(draft.id);
  const now = Date.now();
  return fsSetDoc(
    "coachDrafts",
    docId,
    {
      id: docId,
      type: String(draft.type || "animated"),
      title: String(draft.title || "Untitled Draft"),
      ownerUid: String(draft.ownerUid || "admin-owner"),
      ...(draft.teamId ? { teamId: String(draft.teamId) } : {}),
      payloadJson: JSON.stringify(draft.payload || {}),
      createdAt: Number(draft.createdAt) || now,
      updatedAt: Number(draft.updatedAt) || now
    },
    cfg,
    idToken
  );
}

export async function listCoachDraftsFromFirestore(ownerUid = "", cfgOverride = {}, idToken = "") {
  const rows = await fsListDocs("coachDrafts", { pageSize: 200 }, cfgOverride, idToken);
  if (!Array.isArray(rows)) return null;
  const normalized = rows.map((r) => {
    let payload = r.payload;
    if (!payload && typeof r.payloadJson === "string") {
      try {
        payload = JSON.parse(r.payloadJson);
      } catch {
        payload = {};
      }
    }
    return {
      id: r.id || r._docId,
      type: r.type === "quickboard" ? "quickboard" : "animated",
      title: r.title || "Untitled Play Draft",
      ownerUid: r.ownerUid || "admin-owner",
      ...(r.teamId ? { teamId: r.teamId } : {}),
      updatedAt: Number(r.updatedAt) || 0,
      payload: payload || {}
    };
  });
  const filtered = ownerUid
    ? normalized.filter((d) => !d.ownerUid || d.ownerUid === ownerUid)
    : normalized;
  return filtered.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
}

export async function deleteCoachDraftFromFirestore(draftId, cfgOverride = {}, idToken = "") {
  if (!draftId) return { synced: false };
  return fsDeleteDoc("coachDrafts", safeDocId(draftId), cfgOverride, idToken);
}

// =====================================================================
// System-Wide Shared Film, AI Timelines, AI Trace, Drills, Media & Config
// =====================================================================

export async function fetchVideoAnalysisFromFirestore(videoId, idToken = "", cfgOverride = {}) {
  const cfg = getFirebaseConfig(cfgOverride);
  if (!cfg.enabled || !videoId) return { found: false, reason: "not-configured" };
  const doc = await fsGetDoc("videoAnalyses", safeDocId(videoId), cfg, idToken);
  if (!doc) return { found: false };
  try {
    const drills = typeof doc.drillsJson === "string" ? JSON.parse(doc.drillsJson) : doc.drills;
    if (!Array.isArray(drills) || !drills.length) return { found: false };
    return {
      found: true,
      entry: {
        videoId: doc.videoId || videoId,
        youtubeUrl: doc.youtubeUrl || `https://www.youtube.com/watch?v=${videoId}`,
        title: doc.title || "",
        channelTitle: doc.channelTitle || "YouTube",
        thumbnail: doc.thumbnail || `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`,
        modelUsed: doc.modelUsed || "gemini-3.8-flash",
        aiProvider: doc.aiProvider || "ai-studio",
        analyzedAt: Number(doc.analyzedAt || Date.now()),
        drills
      }
    };
  } catch (err) {
    return { found: false, error: err.message };
  }
}

export async function saveVideoAnalysisToFirestore(entry, idToken = "", cfgOverride = {}) {
  const cfg = getFirebaseConfig(cfgOverride);
  if (!cfg.enabled || !entry?.videoId) return { synced: false, reason: "not-configured" };
  return fsSetDoc(
    "videoAnalyses",
    safeDocId(entry.videoId),
    {
      videoId: String(entry.videoId),
      youtubeUrl: String(entry.youtubeUrl || `https://www.youtube.com/watch?v=${entry.videoId}`),
      title: String(entry.title || ""),
      channelTitle: String(entry.channelTitle || "YouTube"),
      thumbnail: String(entry.thumbnail || `https://i.ytimg.com/vi/${entry.videoId}/mqdefault.jpg`),
      modelUsed: String(entry.modelUsed || "gemini-3.8-flash"),
      aiProvider: String(entry.aiProvider || "ai-studio"),
      drillCount: Number((entry.drills || []).length),
      analyzedAt: Number(entry.analyzedAt || Date.now()),
      drillsJson: JSON.stringify(entry.drills || []),
      updatedAt: { __fsTimestamp: new Date().toISOString() }
    },
    cfg,
    idToken
  );
}

function hydrateTimelineDocFromFirestore(doc, fallbackVideoId = "") {
  const videoId = String(doc?.videoId || fallbackVideoId || "").trim();
  const keyframes =
    typeof doc?.keyframesJson === "string" ? JSON.parse(doc.keyframesJson) : doc?.keyframes;
  let extractionMeta;
  if (typeof doc?.extractionMetaJson === "string" && doc.extractionMetaJson.trim()) {
    try {
      const parsed = JSON.parse(doc.extractionMetaJson);
      if (parsed && typeof parsed === "object") extractionMeta = parsed;
    } catch {
      extractionMeta = undefined;
    }
  } else if (doc?.extractionMeta && typeof doc.extractionMeta === "object") {
    extractionMeta = doc.extractionMeta;
  }
  const safeKfs = Array.isArray(keyframes) ? keyframes : [];
  const hdCount = safeKfs.filter((k) => k?.hdVerified).length;
  const hdUpgradedCount = Number.isFinite(Number(doc?.hdUpgradedCount))
    ? Number(doc.hdUpgradedCount)
    : hdCount;
  const durationSec =
    doc?.durationSec !== undefined &&
    doc?.durationSec !== null &&
    Number.isFinite(Number(doc.durationSec))
      ? Number(doc.durationSec)
      : null;

  return {
    videoId,
    youtubeUrl: doc?.youtubeUrl || `https://www.youtube.com/watch?v=${videoId}`,
    sourceType: String(doc?.sourceType || "youtube"),
    title: doc?.title || "",
    publishedAt: String(doc?.publishedAt || ""),
    durationSec,
    depth: String(doc?.depth || "full"),
    aiMode: doc?.aiMode || "live-gemini",
    ...(doc?.aiProvider ? { aiProvider: String(doc.aiProvider) } : {}),
    modelUsed: doc?.modelUsed || "gemini-3.8-flash",
    ...(doc?.thumbnail ? { thumbnail: String(doc.thumbnail) } : {}),
    ...(extractionMeta ? { extractionMeta } : {}),
    analyzedAt: Number(doc?.analyzedAt || Date.now()),
    hdUpgradedCount,
    keyframes: safeKfs
  };
}

export async function fetchTacticalTimelineFromFirestore(videoId, idToken = "", cfgOverride = {}) {
  const cfg = getFirebaseConfig(cfgOverride);
  if (!cfg.enabled || !videoId) return { found: false };
  const doc = await fsGetDoc("tacticalTimelines", safeDocId(videoId), cfg, idToken);
  if (!doc) return { found: false };
  try {
    const timeline = hydrateTimelineDocFromFirestore(doc, videoId);
    if (!Array.isArray(timeline.keyframes) || !timeline.keyframes.length) return { found: false };
    return {
      found: true,
      timeline
    };
  } catch (err) {
    return { found: false, error: err.message };
  }
}

export function buildFirestoreTimelineFields(timeline) {
  const kfs = Array.isArray(timeline?.keyframes) ? timeline.keyframes : [];
  const hdUpgradedCount = Number.isFinite(Number(timeline?.hdUpgradedCount))
    ? Number(timeline.hdUpgradedCount)
    : kfs.filter((k) => k?.hdVerified).length;
  const durationSec =
    timeline?.durationSec !== undefined &&
    timeline?.durationSec !== null &&
    Number.isFinite(Number(timeline.durationSec))
      ? Number(timeline.durationSec)
      : null;

  return {
    videoId: String(timeline.videoId),
    youtubeUrl: String(timeline.youtubeUrl || `https://www.youtube.com/watch?v=${timeline.videoId}`),
    sourceType: String(timeline.sourceType || "youtube"),
    title: String(timeline.title || ""),
    publishedAt: String(timeline.publishedAt || ""),
    durationSec,
    depth: String(timeline.depth || "full"),
    aiMode: String(timeline.aiMode || "live-gemini"),
    aiProvider: String(timeline.aiProvider || ""),
    modelUsed: String(timeline.modelUsed || "gemini-3.8-flash"),
    thumbnail: String(timeline.thumbnail || ""),
    extractionMetaJson: timeline.extractionMeta ? JSON.stringify(timeline.extractionMeta) : "",
    keyframeCount: Number(kfs.length),
    hdUpgradedCount,
    analyzedAt: Number(timeline.analyzedAt || Date.now()),
    keyframesJson: JSON.stringify(kfs),
    updatedAt: { __fsTimestamp: new Date().toISOString() }
  };
}

export async function saveTacticalTimelineToFirestore(timeline, idToken = "", cfgOverride = {}) {
  const cfg = getFirebaseConfig(cfgOverride);
  if (!cfg.enabled || !timeline?.videoId) return { synced: false };
  return fsSetDoc(
    "tacticalTimelines",
    safeDocId(timeline.videoId),
    buildFirestoreTimelineFields(timeline),
    cfg,
    idToken
  );
}

export async function listTacticalTimelinesFromFirestore(cfgOverride = {}, idToken = "") {
  const rows = await fsListDocs("tacticalTimelines", { pageSize: 150 }, cfgOverride, idToken);
  if (!Array.isArray(rows)) return null;
  const map = {};
  for (const doc of rows) {
    const vid = doc.videoId || doc._docId;
    if (!vid) continue;
    try {
      map[vid] = hydrateTimelineDocFromFirestore(doc, vid);
    } catch {
      map[vid] = {
        videoId: vid,
        youtubeUrl: doc.youtubeUrl || `https://www.youtube.com/watch?v=${vid}`,
        title: doc.title || "",
        aiMode: doc.aiMode || "live-gemini",
        modelUsed: doc.modelUsed || "gemini-3.8-flash",
        analyzedAt: Number(doc.analyzedAt || Date.now()),
        hdUpgradedCount: 0,
        keyframes: []
      };
    }
  }
  return map;
}

export async function saveFilmCatalogToFirestore(meta = {}, cfgOverride = {}, idToken = "") {
  if (!meta?.videoId) return { synced: false };
  const vid = safeDocId(meta.videoId);
  return fsSetDoc(
    "filmCatalog",
    vid,
    {
      ...meta,
      videoId: vid,
      updatedAt: Number(meta.updatedAt) || Date.now()
    },
    cfgOverride,
    idToken
  );
}

export async function listFilmCatalogFromFirestore(cfgOverride = {}, idToken = "") {
  const rows = await fsListDocs("filmCatalog", { pageSize: 200 }, cfgOverride, idToken);
  if (!Array.isArray(rows)) return null;
  const map = {};
  for (const r of rows) {
    const vid = r.videoId || r._docId;
    if (vid) map[vid] = r;
  }
  return map;
}

export async function saveFilmTraceToFirestore(entry, idToken = "", overrideCfg = {}) {
  const cfg = getFirebaseConfig(overrideCfg);
  const videoId = safeDocId(entry?.videoId || "", "");
  if (!cfg.enabled || !videoId) return { synced: false };
  return fsSetDoc(
    "filmTraceStore",
    videoId,
    {
      videoId: String(entry.videoId || videoId),
      viewCount: Number((entry.views || []).length),
      frameCount: Number((entry.frames || []).length),
      updatedAt: Number(entry.updatedAt || Date.now()),
      payloadJson: JSON.stringify(entry)
    },
    cfg,
    idToken
  );
}

export async function fetchFilmTraceFromFirestore(videoId, idToken = "", overrideCfg = {}) {
  const cfg = getFirebaseConfig(overrideCfg);
  const safeId = safeDocId(videoId || "", "");
  if (!cfg.enabled || !safeId) return null;
  const doc = await fsGetDoc("filmTraceStore", safeId, cfg, idToken);
  if (!doc || typeof doc.payloadJson !== "string") return null;
  try {
    const parsed = JSON.parse(doc.payloadJson);
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch {
    return null;
  }
}

export async function saveCustomDrillToFirestore(drill = {}, cfgOverride = {}, idToken = "") {
  if (!drill?.id) return { synced: false };
  const docId = safeDocId(drill.id);
  const now = Date.now();
  return fsSetDoc(
    "drills",
    docId,
    {
      id: docId,
      title: String(drill.title || ""),
      category: String(drill.category || "6-on-5"),
      pillar: String(drill.pillar || drill.category || "6-on-5 Powerplay"),
      status: String(drill.status || "published"),
      visibility: drill.visibility === "team" ? "team" : "system",
      ...(drill.teamId ? { teamId: String(drill.teamId) } : {}),
      ...(drill.coachUid ? { coachUid: String(drill.coachUid) } : {}),
      youtubeUrl: String(drill.youtubeUrl || ""),
      filmFreezeSec: Number(drill.filmFreezeSec || 0),
      drillJson: JSON.stringify(drill),
      createdAt: Number(drill.createdAt) || now,
      updatedAt: Number(drill.updatedAt) || now
    },
    cfgOverride,
    idToken
  );
}

export async function listCustomDrillsFromFirestore(cfgOverride = {}, idToken = "") {
  const rows = await fsListDocs("drills", { pageSize: 200 }, cfgOverride, idToken);
  if (!Array.isArray(rows)) return null;
  const out = [];
  for (const r of rows) {
    let drill = null;
    if (typeof r.drillJson === "string") {
      try {
        drill = JSON.parse(r.drillJson);
      } catch {
        drill = null;
      }
    }
    if (drill && typeof drill === "object") {
      out.push({
        ...drill,
        id: drill.id || r.id || r._docId,
        visibility: r.visibility || drill.visibility || "system",
        ...(r.teamId ? { teamId: r.teamId } : {})
      });
    }
  }
  return out.sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0));
}

export async function saveAvatarToFirestore(avatar = {}, cfgOverride = {}, idToken = "") {
  if (!avatar?.id || !avatar?.base64) return { synced: false };
  const docId = safeDocId(avatar.id);
  return fsSetDoc(
    "mediaAvatars",
    docId,
    {
      id: docId,
      ownerUid: String(avatar.ownerUid || "admin-owner"),
      mime: String(avatar.mime || "image/jpeg"),
      base64: String(avatar.base64),
      createdAt: Number(avatar.createdAt) || Date.now()
    },
    cfgOverride,
    idToken
  );
}

export async function getAvatarFromFirestore(avatarId, cfgOverride = {}, idToken = "") {
  if (!avatarId) return null;
  return fsGetDoc("mediaAvatars", safeDocId(avatarId), cfgOverride, idToken);
}

export async function getSystemConfigFromFirestore(docId, cfgOverride = {}, idToken = "") {
  if (!docId) return null;
  return fsGetDoc("systemConfig", safeDocId(docId), cfgOverride, idToken);
}

export async function saveSystemConfigToFirestore(docId, data = {}, cfgOverride = {}, idToken = "") {
  if (!docId) return { synced: false };
  return fsSetDoc(
    "systemConfig",
    safeDocId(docId),
    {
      ...data,
      id: safeDocId(docId),
      updatedAt: Number(data.updatedAt) || Date.now()
    },
    cfgOverride,
    idToken
  );
}

// =====================================================================
// In-App Notifications (`notifications/{notificationId}`)
// =====================================================================

export async function fsQueryWhereEqual(collectionId, fieldPath, matchValue, cfgOverride = {}, idToken = "", limit = 200) {
  const cfg = getFirebaseConfig(cfgOverride);
  if (!cfg.enabled || !collectionId || !fieldPath) return null;
  const { headers } = await buildFsHeaders(cfg, idToken, true);
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(cfg.projectId)}/databases/(default)/documents:runQuery`;
  try {
    const res = await fetch(url, {
      method: "POST",
      headers,
      body: JSON.stringify({
        structuredQuery: {
          from: [{ collectionId }],
          where: {
            fieldFilter: {
              field: { fieldPath },
              op: "EQUAL",
              value: toFsValue(matchValue)
            }
          },
          limit: Math.min(300, Math.max(1, Number(limit) || 200))
        }
      })
    });
    if (!res.ok) return null;
    const rows = await res.json();
    if (!Array.isArray(rows)) return [];
    const out = [];
    for (const row of rows) {
      if (row && row.document) {
        const parsed = fromFsDoc(row.document);
        if (parsed) out.push(parsed);
      }
    }
    return out;
  } catch {
    return null;
  }
}

export async function saveNotificationToFirestore(notif = {}, cfgOverride = {}, idToken = "") {
  if (!notif?.id || !notif?.recipientUid) return { synced: false };
  const docId = safeDocId(notif.id);
  const now = Date.now();
  return fsSetDoc(
    "notifications",
    docId,
    {
      ...notif,
      id: docId,
      recipientUid: safeDocId(notif.recipientUid),
      senderUid: safeDocId(notif.senderUid || "admin-owner"),
      read: Boolean(notif.read),
      createdAt: Number(notif.createdAt) || now,
      updatedAt: Number(notif.updatedAt) || now
    },
    cfgOverride,
    idToken
  );
}

export async function saveNotificationsBatchToFirestore(notifs = [], cfgOverride = {}, idToken = "") {
  const valid = (Array.isArray(notifs) ? notifs : []).filter((n) => n?.id && n?.recipientUid);
  if (valid.length === 0) return { syncedCount: 0, errors: [] };
  const now = Date.now();
  return fsBatchSetDocs(
    valid.map((notif) => ({
      collectionPath: "notifications",
      docId: safeDocId(notif.id),
      data: {
        ...notif,
        id: safeDocId(notif.id),
        recipientUid: safeDocId(notif.recipientUid),
        senderUid: safeDocId(notif.senderUid || "admin-owner"),
        read: Boolean(notif.read),
        createdAt: Number(notif.createdAt) || now,
        updatedAt: Number(notif.updatedAt) || now
      }
    })),
    cfgOverride,
    idToken
  );
}

export async function listUserNotificationsFromFirestore(uid, cfgOverride = {}, idToken = "") {
  if (!uid) return null;
  const cleanUid = safeDocId(uid);
  const queried = await fsQueryWhereEqual("notifications", "recipientUid", cleanUid, cfgOverride, idToken, 150);
  if (Array.isArray(queried)) {
    return queried.sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0));
  }
  const allRows = await fsListDocs("notifications", { pageSize: 250 }, cfgOverride, idToken);
  if (!Array.isArray(allRows)) return null;
  return allRows
    .filter((n) => n && n.recipientUid === cleanUid)
    .sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0));
}

export async function deleteNotificationFromFirestore(id, cfgOverride = {}, idToken = "") {
  if (!id) return { synced: false };
  return fsDeleteDoc("notifications", safeDocId(id), cfgOverride, idToken);
}

// =====================================================================
// Coach <-> Player Messaging (`teamThreads/{threadId}` + `messages`)
// =====================================================================

export async function saveTeamThreadToFirestore(thread = {}, cfgOverride = {}, idToken = "") {
  if (!thread?.id || !thread?.teamId) return { synced: false };
  const docId = safeDocId(thread.id);
  const now = Date.now();
  return fsSetDoc(
    "teamThreads",
    docId,
    {
      ...thread,
      id: docId,
      teamId: safeDocId(thread.teamId),
      coachUid: safeDocId(thread.coachUid || "admin-owner"),
      createdByUid: safeDocId(thread.createdByUid || thread.coachUid || "admin-owner"),
      participantUids: Array.isArray(thread.participantUids) ? thread.participantUids : [],
      createdAt: Number(thread.createdAt) || now,
      updatedAt: Number(thread.updatedAt) || now
    },
    cfgOverride,
    idToken
  );
}

export async function getTeamThreadFromFirestore(threadId, cfgOverride = {}, idToken = "") {
  if (!threadId) return null;
  return fsGetDoc("teamThreads", safeDocId(threadId), cfgOverride, idToken);
}

export async function listTeamThreadsFromFirestore(cfgOverride = {}, idToken = "") {
  const rows = await fsListDocs("teamThreads", { pageSize: 200 }, cfgOverride, idToken);
  if (!Array.isArray(rows)) return null;
  return rows.sort((a, b) => Number(b.lastMessageAt || b.updatedAt || b.createdAt || 0) - Number(a.lastMessageAt || a.updatedAt || a.createdAt || 0));
}

export async function deleteTeamThreadFromFirestore(threadId, cfgOverride = {}, idToken = "") {
  if (!threadId) return { synced: false };
  return fsDeleteDoc("teamThreads", safeDocId(threadId), cfgOverride, idToken);
}

export async function saveTeamMessageToFirestore(threadId, message = {}, cfgOverride = {}, idToken = "") {
  if (!threadId || !message?.id) return { synced: false };
  const safeThread = safeDocId(threadId);
  const docId = safeDocId(message.id);
  const now = Date.now();
  return fsSetDoc(
    `teamThreads/${safeThread}/messages`,
    docId,
    {
      ...message,
      id: docId,
      threadId: safeThread,
      teamId: safeDocId(message.teamId || ""),
      senderUid: safeDocId(message.senderUid || "admin-owner"),
      createdAt: Number(message.createdAt) || now,
      updatedAt: Number(message.updatedAt) || now
    },
    cfgOverride,
    idToken
  );
}

export async function listTeamMessagesFromFirestore(threadId, cfgOverride = {}, idToken = "") {
  if (!threadId) return null;
  const rows = await fsListDocs(`teamThreads/${safeDocId(threadId)}/messages`, { pageSize: 250 }, cfgOverride, idToken);
  if (!Array.isArray(rows)) return null;
  return rows.sort((a, b) => Number(a.createdAt || 0) - Number(b.createdAt || 0));
}

export async function deleteTeamMessageFromFirestore(threadId, messageId, cfgOverride = {}, idToken = "") {
  if (!threadId || !messageId) return { synced: false };
  return fsDeleteDoc(`teamThreads/${safeDocId(threadId)}/messages`, safeDocId(messageId), cfgOverride, idToken);
}

// Legacy compatibility helpers preserved for server/index.js
export async function pushUserDocumentToFirestore(user, idToken, cfgOverride = {}) {
  const cfg = getFirebaseConfig(cfgOverride);
  if (!cfg.enabled || !user?.uid) return { synced: false, reason: "not-configured" };
  return upsertUserInFirestore(user.uid, user, cfg, idToken);
}

export async function pushPublishedDrillToFirestore(drill, idToken, cfgOverride = {}) {
  const cfg = getFirebaseConfig(cfgOverride);
  if (!cfg.enabled || !drill?.id) return { synced: false };
  return saveCustomDrillToFirestore(drill, cfg, idToken);
}
