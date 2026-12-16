/**
 * Cloudflare Worker Entrypoint for https://iq.gowaterpolo.com
 *
 * Full-parity edge API + static asset server backed by Cloudflare KV (`env.APP_STORE`),
 * Firebase Firestore (`gwp-iq`), and Multimodal Video/Tactical Analysis.
 */

import { generate250TacticalDrills } from "../server/playbooks/tacticalLibrary250.js";
import { INITIAL_PLAYBOOK_PLAYS, WATER_POLO_TECHNIQUES } from "../server/playbooks/teamPlaybookData.js";
import {
  TACTICAL_SITUATIONS,
  INITIAL_GLOSSARY_TERMS,
  INITIAL_GAME_PLANS,
  INITIAL_MATCHUP_STRATEGIES
} from "../server/playbooks/playbookExtras.js";
import { searchYouTubeVideos, resolveYouTubeUrl } from "../server/services/youtubeService.js";
import {
  applyFilmMetaPatch,
  buildMergedFilmLibrary,
  subscribeFilmPlaylist,
  syncFilmPlaylists,
  upsertFilmMetaOnAnalyze
} from "../server/services/filmLibraryService.js";
import {
  DEFAULT_GEMINI_MODEL,
  extractTacticalGameTimeline,
  deepAnalyzePlayClip,
  analyzeYouTubeVideoToDrills,
  buildWhiteboardPlayFromText,
  reviewWhiteboardPlayWithGemini,
  convertSketchImageToPlay,
  explainPlayWithGemini,
  spotlightCapInPlayWithGemini,
  sliceCoachPlayToDrillsWithGemini
} from "../server/services/geminiVideoService.js";
import {
  firebaseSignIn,
  firebaseSignUp,
  fetchTacticalTimelineFromFirestore,
  saveTacticalTimelineToFirestore,
  saveCoachDraftToFirestore
} from "../server/services/firebaseService.js";
import {
  LEVEL_TIERS,
  XP_REWARDS_CATALOG,
  normalizeProfileXp,
  awardAttemptXp,
  unlockOrEquipReward
} from "../server/services/xpProgression.js";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET,POST,PATCH,DELETE,OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-GWP-App-Key"
};

let cachedBaseDrills = null;
function getBaseDrills() {
  if (!cachedBaseDrills) cachedBaseDrills = generate250TacticalDrills();
  return cachedBaseDrills;
}

const memStore = new Map();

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
  if (env.APP_STORE && seed !== undefined) {
    try {
      await env.APP_STORE.put(key, JSON.stringify(seed));
    } catch {
      // ignore
    }
  }
  memStore.set(key, seed);
  return seed;
}

async function kvPut(env, key, value) {
  memStore.set(key, value);
  if (env.APP_STORE) {
    await env.APP_STORE.put(key, JSON.stringify(value));
  }
}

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

async function getEffectiveAllowlist(env) {
  const allowed = new Set([
    ...parseEmailSet(env.ALLOWED_BETA_EMAILS),
    ...parseEmailSet(env.ADMIN_EMAILS)
  ]);
  const [extraList, revokedList] = await Promise.all([
    kvGet(env, "betaAllowlistExtra", () => []),
    kvGet(env, "betaRevokedEmails", () => [])
  ]);
  for (const raw of (Array.isArray(extraList) ? extraList : [])) {
    const email = String(raw || "").trim().toLowerCase();
    if (email && email.includes("@")) allowed.add(email);
  }
  for (const raw of (Array.isArray(revokedList) ? revokedList : [])) {
    const email = String(raw || "").trim().toLowerCase();
    if (email) allowed.delete(email);
  }
  return allowed;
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
  async fetch(request, env) {
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    const url = new URL(request.url);
    const p = url.pathname;
    const fbCfg = {
      projectId: env.FIREBASE_PROJECT_ID || "gwp-iq",
      apiKey: env.FIREBASE_API_KEY || ""
    };
    const activeModel = env.DEFAULT_GEMINI_MODEL || DEFAULT_GEMINI_MODEL;
    const requiredKey = String(env.APP_ACCESS_KEY || "").trim();
    const providedKey = String(request.headers.get("X-GWP-App-Key") || "").trim();
    const signingSecret = String(env.SESSION_SIGNING_SECRET || env.APP_ACCESS_KEY || "").trim();
    const hasAppKey = Boolean(requiredKey && providedKey === requiredKey);

    // Public auth routes (must run before rejecting unauthenticated visitors)
    if (p === "/api/auth/web-login" && request.method === "POST") {
      const body = await readJson(request);
      const mode = body.mode === "signup" ? "signup" : "signin";
      const email = String(body.email || "").trim().toLowerCase();
      const password = String(body.password || "");

      const allowlist = await getEffectiveAllowlist(env);
      if (!email || !allowlist.has(email)) {
        return jsonRes(
          { error: "This email is not authorized for the private beta." },
          403,
          { "Cache-Control": "no-store" }
        );
      }
      if (password.length < 6) {
        return jsonRes(
          { error: "Password must be at least 6 characters." },
          400,
          { "Cache-Control": "no-store" }
        );
      }
      if (!fbCfg.apiKey || !signingSecret) {
        return jsonRes(
          { error: "Beta authentication service is not configured." },
          500,
          { "Cache-Control": "no-store" }
        );
      }

      let fbRes;
      try {
        fbRes = mode === "signup"
          ? await firebaseSignUp(email, password, fbCfg)
          : await firebaseSignIn(email, password, fbCfg);
      } catch (err) {
        const mapped = mapFirebaseAuthError(err, mode);
        return jsonRes({ error: mapped.message }, mapped.status, { "Cache-Control": "no-store" });
      }

      const adminSet = parseEmailSet(env.ADMIN_EMAILS);
      const role = adminSet.has(email) ? "admin" : "tester";
      const now = Date.now();
      const token = await signSessionToken(
        {
          email,
          role,
          uid: String(fbRes?.localId || ""),
          iat: now,
          exp: now + SESSION_MAX_AGE_SEC * 1000
        },
        signingSecret
      );

      return jsonRes(
        { ok: true, email, role, redirect: "/app" },
        200,
        {
          "Set-Cookie": buildSessionCookie(token, SESSION_MAX_AGE_SEC),
          "Cache-Control": "no-store"
        }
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

    // Verify signed session cookie (if no native X-GWP-App-Key header)
    let session = null;
    if (!hasAppKey) {
      const rawCookie = parseCookie(request, SESSION_COOKIE_NAME);
      if (rawCookie && signingSecret) {
        const verified = await verifySessionToken(rawCookie, signingSecret);
        if (verified?.email) {
          const allowlist = await getEffectiveAllowlist(env);
          if (allowlist.has(verified.email.toLowerCase())) {
            session = verified;
          }
        }
      }
    }
    const isAuthenticated = hasAppKey || Boolean(session);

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
      if (p === "/app" || p === "/app/" || p === "/mobile" || p === "/mobile/" || p === "/mobile/preview" || p === "/mobile/preview/") {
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

    // ---------- AUTH SESSION & ADMIN ALLOWLIST ----------
    if (p === "/api/auth/me" && request.method === "GET") {
      return jsonRes({
        authenticated: true,
        email: session?.email || "app-device",
        role: session?.role || "admin",
        isAdmin: hasAppKey || session?.role === "admin"
      });
    }

    if (p === "/api/admin/allowlist") {
      const isAdmin = hasAppKey || session?.role === "admin";
      if (!isAdmin) {
        return jsonRes({ error: "Admin access required." }, 403);
      }
      const adminSet = parseEmailSet(env.ADMIN_EMAILS);
      if (request.method === "GET") {
        const [allowed, extra, revoked] = await Promise.all([
          getEffectiveAllowlist(env),
          kvGet(env, "betaAllowlistExtra", () => []),
          kvGet(env, "betaRevokedEmails", () => [])
        ]);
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
        const [extraRaw, revokedRaw] = await Promise.all([
          kvGet(env, "betaAllowlistExtra", () => []),
          kvGet(env, "betaRevokedEmails", () => [])
        ]);
        let extra = Array.isArray(extraRaw) ? extraRaw.map(e => String(e || "").trim().toLowerCase()).filter(Boolean) : [];
        let revoked = Array.isArray(revokedRaw) ? revokedRaw.map(e => String(e || "").trim().toLowerCase()).filter(Boolean) : [];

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

        await Promise.all([
          kvPut(env, "betaAllowlistExtra", extra),
          kvPut(env, "betaRevokedEmails", revoked)
        ]);
        const allowed = await getEffectiveAllowlist(env);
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
        geminiConfigured: Boolean(env.GEMINI_API_KEY),
        kvConfigured: Boolean(env.APP_STORE)
      });
    }

    // ---------- DRILLS, ATTEMPTS & PROGRESS ----------
    if (p === "/api/drills" && request.method === "GET") {
      const customDrills = await kvGet(env, "customDrills", () => []);
      const drills = [...customDrills, ...getBaseDrills()];
      return jsonRes({ drills });
    }

    if (p === "/api/attempts" && request.method === "POST") {
      const body = await readJson(request);
      const attempts = await kvGet(env, "attempts", () => []);
      attempts.unshift({
        id: `att-${Date.now()}`,
        drillId: body.drillId,
        difficulty: body.difficulty || "auto",
        correct: Boolean(body.correct),
        reactionMs: Number(body.reactionMs || 1800),
        selectedTargetId: body.selectedTargetId || body.selectedTarget,
        selectedWhyIndex: body.selectedWhyIndex ?? body.selectedWhy,
        createdAt: Date.now()
      });
      if (attempts.length > 250) attempts.length = 250;
      await kvPut(env, "attempts", attempts);

      const curProfile = await kvGet(env, "activeProfile", seedProfile);
      const awarded = awardAttemptXp(curProfile, body);
      await kvPut(env, "activeProfile", awarded.profile);
      return jsonRes({
        ok: true,
        xpGain: awarded.xpGain,
        leveledUp: awarded.leveledUp,
        profile: awarded.profile
      });
    }

    if (p === "/api/progress/reset" && request.method === "POST") {
      await kvPut(env, "attempts", []);
      const curProfile = await kvGet(env, "activeProfile", seedProfile);
      const resetProfile = normalizeProfileXp({
        ...curProfile,
        totalXp: 0,
        spendableXp: 0,
        streak: 0,
        totalAttempts: 0,
        correctAttempts: 0
      });
      await kvPut(env, "activeProfile", resetProfile);
      return jsonRes({ ok: true, profile: resetProfile });
    }

    // ---------- AUTH DEMO & ONBOARDING ----------
    if (p === "/api/auth/demo" && request.method === "POST") {
      return jsonRes({ ok: true, token: `cf-demo-${Date.now()}`, role: "admin" });
    }

    const joinLookupMatch = p.match(/^\/api\/teams\/join\/([^/]+)$/);
    if (request.method === "GET" && joinLookupMatch) {
      const code = decodeURIComponent(joinLookupMatch[1]).trim().toUpperCase();
      const teams = await kvGet(env, "teams", seedTeams);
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
      const name = String(body.name || "").trim();
      if (!name) return jsonRes({ error: "Please enter your name." }, 400);
      const teams = await kvGet(env, "teams", seedTeams);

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
        const teamName = String(body.teamName || `${name.split(" ")[0]}'s Squad`).trim();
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
          coachUid: `coach-${Date.now()}`,
          players: []
        };
        teams.unshift(team);
        await kvPut(env, "teams", teams);
        return jsonRes({
          ok: true,
          role: "coach",
          profile: { name, role: "coach", club, teamId: team.id, teamName: team.name, joinCode },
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
          name,
          capNum,
          cap: capNum,
          position,
          handedness,
          iqRating: 1240,
          accuracy: 80,
          avgRtMs: 1650,
          totalAttempts: 1,
          joinedAt: Date.now()
        };
        if (team) {
          if (!Array.isArray(team.players)) team.players = [];
          team.players.push(playerObj);
          await kvPut(env, "teams", teams);
        }
        await kvPut(env, "activeProfile", { id: playerObj.id, name, capNum, position, handedness, avatarUrl: "" });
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
      const teams = await kvGet(env, "teams", seedTeams);
      return jsonRes({ teams });
    }

    if (p === "/api/coach/teams" && request.method === "POST") {
      const body = await readJson(request);
      const name = String(body.name || "").trim();
      if (!name) return jsonRes({ error: "Squad name is required." }, 400);
      const teams = await kvGet(env, "teams", seedTeams);
      const team = {
        id: `team-${Date.now()}`,
        name,
        club: String(body.club || "goWaterPolo Club").trim(),
        level: String(body.ageGroup || body.level || "Club").trim(),
        joinCode: makeJoinCode(name),
        players: []
      };
      teams.push(team);
      await kvPut(env, "teams", teams);
      return jsonRes({ ok: true, team }, 201);
    }

    const teamPatchMatch = p.match(/^\/api\/coach\/teams\/([^/]+)$/);
    if (teamPatchMatch && request.method === "PATCH") {
      const teamId = decodeURIComponent(teamPatchMatch[1]);
      const body = await readJson(request);
      const teams = await kvGet(env, "teams", seedTeams);
      const team = teams.find(t => t.id === teamId);
      if (!team) return jsonRes({ error: "Team not found." }, 404);
      if (typeof body.name === "string" && body.name.trim()) team.name = body.name.trim();
      if (typeof body.level === "string" && body.level.trim()) team.level = body.level.trim();
      await kvPut(env, "teams", teams);
      return jsonRes({ ok: true, team });
    }

    const teamPlayersAddMatch = p.match(/^\/api\/coach\/teams\/([^/]+)\/players$/);
    if (teamPlayersAddMatch && request.method === "POST") {
      const teamId = decodeURIComponent(teamPlayersAddMatch[1]);
      const body = await readJson(request);
      const name = String(body.name || "").trim();
      if (!name) return jsonRes({ error: "Player name is required." }, 400);
      const teams = await kvGet(env, "teams", seedTeams);
      const team = teams.find(t => t.id === teamId);
      if (!team) return jsonRes({ error: "Team not found." }, 404);
      const capNum = String(body.capNum || body.cap || "7").trim();
      const player = {
        id: `pl-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        name,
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
      await kvPut(env, "teams", teams);
      return jsonRes({ ok: true, player, team }, 201);
    }

    const teamPlayerModMatch = p.match(/^\/api\/coach\/teams\/([^/]+)\/players\/([^/]+)$/);
    if (teamPlayerModMatch) {
      const teamId = decodeURIComponent(teamPlayerModMatch[1]);
      const playerId = decodeURIComponent(teamPlayerModMatch[2]);
      const teams = await kvGet(env, "teams", seedTeams);
      const team = teams.find(t => t.id === teamId);
      if (!team) return jsonRes({ error: "Team not found." }, 404);

      if (request.method === "PATCH") {
        const body = await readJson(request);
        const pl = (team.players || []).find(x => x.id === playerId);
        if (!pl) return jsonRes({ error: "Player not found." }, 404);
        if (typeof body.name === "string" && body.name.trim()) pl.name = body.name.trim();
        if (body.capNum !== undefined || body.cap !== undefined) {
          const c = String(body.capNum ?? body.cap ?? "").trim();
          if (c) { pl.capNum = c; pl.cap = c; }
        }
        if (typeof body.position === "string" && body.position.trim()) pl.position = body.position.trim();
        if (body.handedness === "left" || body.handedness === "right") pl.handedness = body.handedness;
        await kvPut(env, "teams", teams);
        return jsonRes({ ok: true, player: pl, team });
      }

      if (request.method === "DELETE") {
        team.players = (team.players || []).filter(x => x.id !== playerId);
        await kvPut(env, "teams", teams);
        return jsonRes({ ok: true, team });
      }
    }

    // ---------- LEADERBOARD ----------
    if (p === "/api/leaderboard" && request.method === "GET") {
      const category = url.searchParams.get("category") || "all";
      const teams = await kvGet(env, "teams", seedTeams);
      const entries = [];
      const seenNames = new Set();
      for (const team of teams) {
        for (const pl of (team.players || [])) {
          if (seenNames.has((pl.name || "").toLowerCase())) continue;
          seenNames.add((pl.name || "").toLowerCase());
          const total = Number(pl.totalAttempts || 14);
          const acc = Number(pl.accuracy || 80);
          const catFactor = category === "all" ? 1 : (0.35 + ((pl.name.length % 4) * 0.12));
          const cTotal = Math.max(2, Math.round(total * catFactor));
          const cCorrect = Math.max(1, Math.round((cTotal * acc) / 100));
          const rtOffset = category === "all" ? 0 : (((pl.name.charCodeAt(0) % 5) - 2) * 85);
          entries.push({
            id: pl.id,
            name: pl.name,
            capNum: pl.capNum || pl.cap || "—",
            position: pl.position || "Driver",
            team: team.name,
            correctCount: cCorrect,
            totalAttempts: cTotal,
            accuracy: Math.round((cCorrect / cTotal) * 100),
            avgRtMs: Math.max(850, (pl.avgRtMs || 1650) + rtOffset),
            iqRating: pl.iqRating || 1250
          });
        }
      }
      const byCorrect = [...entries].sort((a, b) => (b.correctCount - a.correctCount) || (b.accuracy - a.accuracy));
      const bySpeed = [...entries].filter(e => e.avgRtMs > 0).sort((a, b) => a.avgRtMs - b.avgRtMs);
      return jsonRes({ category, byCorrect, bySpeed });
    }

    // ---------- AVATAR MEDIA STORAGE (KV BINARY) & PROFILE ----------
    if (p === "/api/media/avatar" && request.method === "POST") {
      const body = await readJson(request);
      const dataUrl = String(body.dataUrl || "");
      const m = dataUrl.match(/^data:image\/(jpeg|jpg|png|webp);base64,(.+)$/i);
      if (!m) return jsonRes({ error: "Invalid image format. Use JPEG, PNG, or WebP." }, 400);
      const mime = m[1].toLowerCase() === "png" ? "image/png" : m[1].toLowerCase() === "webp" ? "image/webp" : "image/jpeg";
      const id = `av-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      await kvPut(env, `avatar:${id}`, { mime, base64: m[2] });
      return jsonRes({ ok: true, avatarUrl: `/api/media/avatar/${id}` });
    }

    const avatarGetMatch = p.match(/^\/api\/media\/avatar\/([^/]+)$/);
    if (avatarGetMatch && request.method === "GET") {
      const id = decodeURIComponent(avatarGetMatch[1]);
      const rec = await kvGet(env, `avatar:${id}`, null);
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

    if (p === "/api/profile" && request.method === "GET") {
      const raw = await kvGet(env, "activeProfile", seedProfile);
      return jsonRes({
        profile: normalizeProfileXp(raw),
        rewards: XP_REWARDS_CATALOG,
        levels: LEVEL_TIERS
      });
    }

    if (p === "/api/profile/unlock" && request.method === "POST") {
      const body = await readJson(request);
      const cur = await kvGet(env, "activeProfile", seedProfile);
      const result = unlockOrEquipReward(cur, String(body.rewardId || ""));
      if (!result.ok) return jsonRes({ error: result.error }, result.status || 400);
      await kvPut(env, "activeProfile", result.profile);
      return jsonRes({
        ok: true,
        unlockedNow: result.unlockedNow,
        reward: result.reward,
        profile: result.profile
      });
    }

    if (p === "/api/profile" && request.method === "PATCH") {
      const body = await readJson(request);
      const cur = normalizeProfileXp(await kvGet(env, "activeProfile", seedProfile));
      const prevName = cur.name;
      const next = normalizeProfileXp({
        ...cur,
        ...(body.name !== undefined && String(body.name).trim() ? { name: String(body.name).trim() } : {}),
        ...(body.capNum !== undefined ? { capNum: String(body.capNum).trim() || cur.capNum } : {}),
        ...(body.position !== undefined ? { position: String(body.position).trim() || cur.position } : {}),
        ...(body.handedness === "left" || body.handedness === "right" ? { handedness: body.handedness } : {}),
        ...(body.avatarUrl !== undefined ? { avatarUrl: String(body.avatarUrl).trim() } : {}),
        ...(body.tutorialDone !== undefined ? { tutorialDone: Boolean(body.tutorialDone) } : {}),
        ...(body.equippedSkin !== undefined ? { equippedSkin: String(body.equippedSkin) } : {}),
        ...(body.equippedBadge !== undefined ? { equippedBadge: String(body.equippedBadge) } : {})
      });
      await kvPut(env, "activeProfile", next);
      const teams = await kvGet(env, "teams", seedTeams);
      let teamUpdated = false;
      for (const team of teams) {
        const match = (team.players || []).find(pl =>
          pl.id === next.id ||
          (prevName && pl.name && pl.name.toLowerCase() === prevName.toLowerCase()) ||
          (next.name && pl.name && pl.name.toLowerCase() === next.name.toLowerCase())
        );
        if (match) {
          match.name = next.name;
          match.capNum = next.capNum;
          match.cap = next.capNum;
          match.position = next.position;
          match.handedness = next.handedness;
          if (next.avatarUrl) match.avatarUrl = next.avatarUrl;
          teamUpdated = true;
        }
      }
      if (teamUpdated) await kvPut(env, "teams", teams);
      return jsonRes({ ok: true, profile: next });
    }

    // ---------- COACH DRAFTS ----------
    if (p === "/api/coach/drafts" && request.method === "GET") {
      const list = await kvGet(env, "coachDrafts", () => []);
      return jsonRes({ drafts: [...list].sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)) });
    }

    if (p === "/api/coach/drafts" && request.method === "POST") {
      const body = await readJson(request);
      const id = String(body.id || `draft-${Date.now()}`).trim();
      const draft = {
        id,
        type: body.type === "quickboard" ? "quickboard" : "animated",
        title: String(body.title || "Untitled Play Draft").trim(),
        updatedAt: Date.now(),
        payload: body.payload || {}
      };
      const list = await kvGet(env, "coachDrafts", () => []);
      const idx = list.findIndex(d => d.id === id);
      if (idx >= 0) list[idx] = draft;
      else list.unshift(draft);
      if (list.length > 40) list.length = 40;
      await kvPut(env, "coachDrafts", list);
      saveCoachDraftToFirestore(draft, "", fbCfg).catch(() => {});
      return jsonRes({ ok: true, draft });
    }

    if (request.method === "DELETE" && p.startsWith("/api/coach/drafts/")) {
      const id = decodeURIComponent(p.slice("/api/coach/drafts/".length));
      const list = await kvGet(env, "coachDrafts", () => []);
      const next = list.filter(d => d.id !== id);
      await kvPut(env, "coachDrafts", next);
      return jsonRes({ ok: true });
    }

    // ---------- 6-TAB TEAM PLAYBOOK HUB ----------
    if (p === "/api/playbook" && request.method === "GET") {
      const [customPlays, glossary, gamePlans, strategies, studyLog] = await Promise.all([
        kvGet(env, "playbookCustomPlays", () => []),
        kvGet(env, "playbookGlossary", () => INITIAL_GLOSSARY_TERMS.map(x => ({ ...x }))),
        kvGet(env, "playbookGamePlans", () => INITIAL_GAME_PLANS.map(x => ({ ...x }))),
        kvGet(env, "playbookStrategies", () => INITIAL_MATCHUP_STRATEGIES.map(x => ({ ...x }))),
        kvGet(env, "playbookStudyLog", () => ({}))
      ]);
      const customById = new Map(customPlays.filter(x => !x.isCoachCustom).map(x => [x.id, x]));
      const mergedStandard = INITIAL_PLAYBOOK_PLAYS.map(sp => {
        const override = customById.get(sp.id);
        return override ? { ...sp, ...override, isStandard: true } : { ...sp, isStandard: true };
      });
      const teamCreated = customPlays.filter(x => x.isCoachCustom);
      return jsonRes({
        plays: [...teamCreated, ...mergedStandard],
        techniques: WATER_POLO_TECHNIQUES,
        situations: TACTICAL_SITUATIONS,
        glossary,
        gamePlans,
        strategies,
        studyLog
      });
    }

    if (p === "/api/playbook" && request.method === "POST") {
      const body = await readJson(request);
      const customPlays = await kvGet(env, "playbookCustomPlays", () => []);
      const newPlay = {
        id: `pb-team-${Date.now()}`,
        teamCallName: String(body.teamCallName || "Team Call").trim(),
        traditionalName: String(body.traditionalName || "Coach Play").trim(),
        category: String(body.category || "6-on-6 Offense").trim(),
        side: body.side === "defense" ? "defense" : "offense",
        isStandard: false,
        isCoachCustom: true,
        overallDescription: String(body.overallDescription || body.overview || "").trim(),
        overview: String(body.overview || body.overallDescription || "").trim(),
        whenToUse: String(body.whenToUse || "").trim(),
        bestAgainst: String(body.bestAgainst || "").trim(),
        steps: Array.isArray(body.steps) ? body.steps : [],
        stepDescriptions: Array.isArray(body.stepDescriptions) ? body.stepDescriptions : undefined,
        tactical2D: body.tactical2D || undefined,
        positionBreakdown: body.positionBreakdown || { offense: [], defense: [] },
        createdAt: Date.now()
      };
      customPlays.unshift(newPlay);
      await kvPut(env, "playbookCustomPlays", customPlays);
      return jsonRes({ ok: true, play: newPlay }, 201);
    }

    if (p === "/api/playbook/strategies" && request.method === "POST") {
      const body = await readJson(request);
      const opponentTrait = String(body.opponentTrait || "").trim();
      if (!opponentTrait) return jsonRes({ error: "Opponent trait or look is required." }, 400);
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
        createdAt: Date.now()
      };
      const list = await kvGet(env, "playbookStrategies", () => INITIAL_MATCHUP_STRATEGIES.map(x => ({ ...x })));
      const idx = list.findIndex(s => s.id === id);
      if (idx >= 0) list[idx] = strategy;
      else list.unshift(strategy);
      await kvPut(env, "playbookStrategies", list);
      return jsonRes({ ok: true, strategy, strategies: list });
    }

    if (request.method === "DELETE" && p.startsWith("/api/playbook/strategies/")) {
      const id = decodeURIComponent(p.slice("/api/playbook/strategies/".length));
      const list = await kvGet(env, "playbookStrategies", () => INITIAL_MATCHUP_STRATEGIES.map(x => ({ ...x })));
      const next = list.filter(s => s.id !== id);
      await kvPut(env, "playbookStrategies", next);
      return jsonRes({ ok: true, strategies: next });
    }

    if (p === "/api/playbook/game-plans" && request.method === "POST") {
      const body = await readJson(request);
      const title = String(body.title || "").trim();
      if (!title) return jsonRes({ error: "Game plan title is required." }, 400);
      const id = String(body.id || `gp-${Date.now()}`).trim();
      const plan = {
        id,
        title,
        opponent: String(body.opponent || "Upcoming Opponent").trim(),
        dateLabel: String(body.dateLabel || "Weekend Match").trim(),
        notes: String(body.notes || "").trim(),
        playIds: Array.isArray(body.playIds) ? body.playIds.map(String) : [],
        createdAt: Date.now()
      };
      const list = await kvGet(env, "playbookGamePlans", () => INITIAL_GAME_PLANS.map(x => ({ ...x })));
      const idx = list.findIndex(g => g.id === id);
      if (idx >= 0) list[idx] = plan;
      else list.unshift(plan);
      await kvPut(env, "playbookGamePlans", list);
      return jsonRes({ ok: true, gamePlan: plan, gamePlans: list });
    }

    if (request.method === "DELETE" && p.startsWith("/api/playbook/game-plans/")) {
      const id = decodeURIComponent(p.slice("/api/playbook/game-plans/".length));
      const list = await kvGet(env, "playbookGamePlans", () => INITIAL_GAME_PLANS.map(x => ({ ...x })));
      const next = list.filter(g => g.id !== id);
      await kvPut(env, "playbookGamePlans", next);
      return jsonRes({ ok: true, gamePlans: next });
    }

    if (p === "/api/playbook/glossary" && request.method === "POST") {
      const body = await readJson(request);
      const term = String(body.term || "").trim();
      const definition = String(body.definition || "").trim();
      if (!term || !definition) return jsonRes({ error: "Term and definition are required." }, 400);
      const id = String(body.id || `gl-${Date.now()}`).trim();
      const item = { id, term, category: String(body.category || "Team Call").trim(), definition, isCustom: true };
      const list = await kvGet(env, "playbookGlossary", () => INITIAL_GLOSSARY_TERMS.map(x => ({ ...x })));
      const idx = list.findIndex(g => g.id === id);
      if (idx >= 0) list[idx] = item;
      else list.unshift(item);
      await kvPut(env, "playbookGlossary", list);
      return jsonRes({ ok: true, item, glossary: list });
    }

    if (request.method === "DELETE" && p.startsWith("/api/playbook/glossary/")) {
      const id = decodeURIComponent(p.slice("/api/playbook/glossary/".length));
      const list = await kvGet(env, "playbookGlossary", () => INITIAL_GLOSSARY_TERMS.map(x => ({ ...x })));
      const next = list.filter(g => g.id !== id);
      await kvPut(env, "playbookGlossary", next);
      return jsonRes({ ok: true, glossary: next });
    }

    const pbStudyMatch = p.match(/^\/api\/playbook\/([^/]+)\/study$/);
    if (request.method === "POST" && pbStudyMatch) {
      const playId = decodeURIComponent(pbStudyMatch[1]);
      const body = await readJson(request);
      const playerName = String(body.playerName || "Player").trim();
      const capNum = String(body.capNum || "7").trim();
      const studyLog = await kvGet(env, "playbookStudyLog", () => ({}));
      if (!Array.isArray(studyLog[playId])) studyLog[playId] = [];
      const list = studyLog[playId];
      const existingIdx = list.findIndex(e => String(e.playerName || "").toLowerCase() === playerName.toLowerCase());
      const entry = {
        playerName,
        capNum,
        quizPassed: Boolean(body.quizPassed) || (existingIdx >= 0 && Boolean(list[existingIdx].quizPassed)),
        studiedAt: Date.now()
      };
      if (existingIdx >= 0) list[existingIdx] = entry;
      else list.push(entry);
      await kvPut(env, "playbookStudyLog", studyLog);
      return jsonRes({ ok: true, playId, count: list.length, entries: list });
    }

    const pbFilmLinkMatch = p.match(/^\/api\/playbook\/([^/]+)\/film-link$/);
    if (request.method === "PATCH" && pbFilmLinkMatch) {
      const playId = decodeURIComponent(pbFilmLinkMatch[1]);
      const body = await readJson(request);
      const customPlays = await kvGet(env, "playbookCustomPlays", () => []);
      const std = INITIAL_PLAYBOOK_PLAYS.find(x => x.id === playId);
      let idx = customPlays.findIndex(x => x.id === playId);
      if (idx < 0 && std) {
        customPlays.push({ id: std.id, teamCallName: std.teamCallName, isStandard: true });
        idx = customPlays.length - 1;
      }
      if (idx < 0) return jsonRes({ error: "Play not found." }, 404);
      customPlays[idx].filmLink = {
        videoId: String(body.videoId || "").trim(),
        youtubeUrl: String(body.youtubeUrl || "").trim(),
        title: String(body.title || "Game Film Clip").trim(),
        timestampSec: Math.max(0, Number(body.timestampSec) || 0)
      };
      await kvPut(env, "playbookCustomPlays", customPlays);
      return jsonRes({ ok: true, play: { ...(std || {}), ...customPlays[idx] } });
    }

    const pbPatchMatch = p.match(/^\/api\/playbook\/([^/]+)$/);
    if (pbPatchMatch && request.method === "PATCH") {
      const playId = decodeURIComponent(pbPatchMatch[1]);
      const body = await readJson(request);
      const customPlays = await kvGet(env, "playbookCustomPlays", () => []);
      const std = INITIAL_PLAYBOOK_PLAYS.find(x => x.id === playId);
      let idx = customPlays.findIndex(x => x.id === playId);
      if (idx < 0 && std) {
        customPlays.push({ id: std.id, teamCallName: std.teamCallName, isStandard: true });
        idx = customPlays.length - 1;
      }
      if (idx < 0) return jsonRes({ error: "Play not found." }, 404);
      if (typeof body.teamCallName === "string") customPlays[idx].teamCallName = body.teamCallName.trim();
      if (typeof body.playerNotes === "string") customPlays[idx].playerNotes = body.playerNotes;
      await kvPut(env, "playbookCustomPlays", customPlays);
      return jsonRes({ ok: true, play: { ...(std || {}), ...customPlays[idx] } });
    }

    // ---------- COACH AI & SLICE PLAY ----------
    if (p === "/api/coach/text-to-play" && request.method === "POST") {
      const body = await readJson(request);
      try {
        const generated = await buildWhiteboardPlayFromText({
          apiKey: env.GEMINI_API_KEY || "",
          projectId: fbCfg.projectId,
          model: activeModel,
          description: body.description || "",
          formation: String(body.formation || "6-on-5")
        });
        return jsonRes(generated);
      } catch (err) {
        return jsonRes({ error: err.message || "Could not build play from description." }, 400);
      }
    }

    if (p === "/api/coach/review-play" && request.method === "POST") {
      const body = await readJson(request);
      try {
        const review = await reviewWhiteboardPlayWithGemini({
          apiKey: env.GEMINI_API_KEY || "",
          projectId: fbCfg.projectId,
          model: activeModel,
          play: body
        });
        return jsonRes(review);
      } catch (err) {
        return jsonRes({ error: err.message || "Could not review play right now." }, 400);
      }
    }

    if (p === "/api/coach/sketch-to-play" && request.method === "POST") {
      const body = await readJson(request);
      try {
        const converted = await convertSketchImageToPlay({
          apiKey: env.GEMINI_API_KEY || "",
          projectId: fbCfg.projectId,
          model: activeModel,
          imageBase64: body.imageBase64 || "",
          strokes: Array.isArray(body.strokes) ? body.strokes : [],
          formation: String(body.formation || "6-on-5 (4-2)"),
          title: String(body.title || "Timeout Sketch Play"),
          players: Array.isArray(body.players) ? body.players : [],
          offense: Array.isArray(body.offense) ? body.offense : [],
          defense: Array.isArray(body.defense) ? body.defense : []
        });
        return jsonRes(converted);
      } catch (err) {
        return jsonRes({ error: err.message || "Could not convert sketch to play." }, 400);
      }
    }

    if (p === "/api/coach/explain-play" && request.method === "POST") {
      const body = await readJson(request);
      try {
        const explained = await explainPlayWithGemini({
          apiKey: env.GEMINI_API_KEY || "",
          projectId: fbCfg.projectId,
          model: activeModel,
          play: body
        });
        return jsonRes(explained);
      } catch (err) {
        return jsonRes({ error: err.message || "Could not generate step reasoning." }, 400);
      }
    }

    if (p === "/api/coach/spotlight" && request.method === "POST") {
      const body = await readJson(request);
      try {
        const spotlight = await spotlightCapInPlayWithGemini({
          apiKey: env.GEMINI_API_KEY || "",
          projectId: fbCfg.projectId,
          model: activeModel,
          play: body.play || body,
          capId: String(body.capId || "O1")
        });
        return jsonRes(spotlight);
      } catch (err) {
        return jsonRes({ error: err.message || "Could not generate player spotlight." }, 400);
      }
    }

    if (p === "/api/coach/slice-play" && request.method === "POST") {
      const body = await readJson(request);
      try {
        const sliced = await sliceCoachPlayToDrillsWithGemini({
          apiKey: env.GEMINI_API_KEY || "",
          projectId: fbCfg.projectId,
          model: activeModel,
          play: body
        });
        const publish = body.publish !== false;
        if (publish) {
          const customDrills = await kvGet(env, "customDrills", () => []);
          const nextDrills = [...(sliced.drills || []), ...customDrills].slice(0, 80);
          await kvPut(env, "customDrills", nextDrills);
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
      const [timelines, filmMeta] = await Promise.all([
        kvGet(env, "tacticalTimelines", () => ({})),
        kvGet(env, "filmMeta", () => ({}))
      ]);
      const games = buildMergedFilmLibrary({
        timelines,
        filmMeta,
        query: url.searchParams.get("q") || ""
      });
      return jsonRes({ games });
    }

    if (p === "/api/ai/film-meta" && request.method === "PATCH") {
      const body = await readJson(request);
      const [timelines, filmMeta] = await Promise.all([
        kvGet(env, "tacticalTimelines", () => ({})),
        kvGet(env, "filmMeta", () => ({}))
      ]);
      const result = applyFilmMetaPatch(filmMeta, timelines, body);
      if (result.error) return jsonRes({ error: result.error }, result.status || 400);
      await kvPut(env, "filmMeta", filmMeta);
      return jsonRes({ ok: true, meta: result.meta });
    }

    if (p === "/api/film/playlists" && request.method === "GET") {
      const filmPlaylists = await kvGet(env, "filmPlaylists", () => ({}));
      const playlists = Object.values(filmPlaylists || {})
        .filter(Boolean)
        .sort((a, b) => (Number(b.updatedAt || 0) - Number(a.updatedAt || 0)));
      return jsonRes({ playlists });
    }

    if (p === "/api/film/playlists" && request.method === "POST") {
      const body = await readJson(request);
      const [filmPlaylists, filmMeta, timelines] = await Promise.all([
        kvGet(env, "filmPlaylists", () => ({})),
        kvGet(env, "filmMeta", () => ({})),
        kvGet(env, "tacticalTimelines", () => ({}))
      ]);
      try {
        const result = await subscribeFilmPlaylist({ body, filmPlaylists, filmMeta, timelines });
        if (result.error) return jsonRes({ error: result.error }, result.status || 400);
        await Promise.all([
          kvPut(env, "filmPlaylists", filmPlaylists),
          kvPut(env, "filmMeta", filmMeta)
        ]);
        return jsonRes(result, 201);
      } catch (err) {
        return jsonRes({ error: err?.message || "Could not subscribe to playlist." }, 400);
      }
    }

    if (p === "/api/film/playlists/sync" && request.method === "POST") {
      const body = await readJson(request);
      const [filmPlaylists, filmMeta, timelines] = await Promise.all([
        kvGet(env, "filmPlaylists", () => ({})),
        kvGet(env, "filmMeta", () => ({})),
        kvGet(env, "tacticalTimelines", () => ({}))
      ]);
      try {
        const result = await syncFilmPlaylists({
          playlistId: body.playlistId || "",
          filmPlaylists,
          filmMeta,
          timelines
        });
        if (result.error) return jsonRes({ error: result.error }, result.status || 400);
        await Promise.all([
          kvPut(env, "filmPlaylists", filmPlaylists),
          kvPut(env, "filmMeta", filmMeta)
        ]);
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
      const filmPlaylists = await kvGet(env, "filmPlaylists", () => ({}));
      if (!filmPlaylists[targetId]) {
        return jsonRes({ error: "Playlist subscription not found." }, 404);
      }
      delete filmPlaylists[targetId];
      await kvPut(env, "filmPlaylists", filmPlaylists);
      return jsonRes({ ok: true, deletedId: targetId });
    }

    if (p === "/api/ai/youtube-tactical-timeline" && request.method === "POST") {
      const body = await readJson(request);
      const video = await resolveYouTubeUrl(String(body.youtubeUrl || ""));
      const depth = body.depth === "quick" ? "quick" : "full";
      const [timelines, filmMeta] = await Promise.all([
        kvGet(env, "tacticalTimelines", () => ({})),
        kvGet(env, "filmMeta", () => ({}))
      ]);
      if (!body.forceReanalyze) {
        const cached = timelines[video.videoId];
        if (cached && cached.aiMode === "live-gemini" && Array.isArray(cached.keyframes) && cached.keyframes.length) {
          upsertFilmMetaOnAnalyze(filmMeta, video, body);
          await kvPut(env, "filmMeta", filmMeta);
          return jsonRes({ ...cached, publishedAt: cached.publishedAt || video.publishedAt || "", cached: true });
        }
        const fsHit = await fetchTacticalTimelineFromFirestore(video.videoId, "", fbCfg);
        if (fsHit.found && fsHit.timeline) {
          timelines[video.videoId] = {
            ...fsHit.timeline,
            publishedAt: fsHit.timeline.publishedAt || video.publishedAt || ""
          };
          upsertFilmMetaOnAnalyze(filmMeta, video, body);
          await Promise.all([
            kvPut(env, "tacticalTimelines", timelines),
            kvPut(env, "filmMeta", filmMeta)
          ]);
          return jsonRes({ ...timelines[video.videoId], cached: true });
        }
      }
      const timeline = await extractTacticalGameTimeline(video, {
        apiKey: env.GEMINI_API_KEY || "",
        projectId: fbCfg.projectId,
        model: activeModel,
        depth,
        maxKeyframes: Math.max(8, Math.min(40, Number(body.maxKeyframes) || 20)),
        allowDemo: body.allowDemo !== false
      });
      if (timeline.aiMode === "live-gemini") {
        const saved = {
          ...timeline,
          publishedAt: timeline.publishedAt || video.publishedAt || "",
          analyzedAt: Date.now()
        };
        timelines[video.videoId] = saved;
        upsertFilmMetaOnAnalyze(filmMeta, video, body);
        await Promise.all([
          kvPut(env, "tacticalTimelines", timelines),
          kvPut(env, "filmMeta", filmMeta)
        ]);
        saveTacticalTimelineToFirestore(saved, "", fbCfg).catch(() => {});
      }
      return jsonRes({ ...timeline, publishedAt: timeline.publishedAt || video.publishedAt || "", cached: false });
    }

    if (p === "/api/ai/deep-analyze-play" && request.method === "POST") {
      const body = await readJson(request);
      const video = await resolveYouTubeUrl(String(body.youtubeUrl || ""));
      const tSec = Number(body.tSec ?? body.playStartSec ?? body.outcomeSec);
      const timelines = await kvGet(env, "tacticalTimelines", () => ({}));
      const tl = timelines[video.videoId];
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
      }
      const existingKf = idx >= 0 ? tl?.keyframes?.[idx] : null;
      const outcomeSec = Number.isFinite(Number(body.outcomeSec))
        ? Number(body.outcomeSec)
        : (Number.isFinite(Number(existingKf?.outcomeSec)) ? Number(existingKf.outcomeSec) : undefined);
      const playStartSec = Number.isFinite(Number(body.playStartSec))
        ? Number(body.playStartSec)
        : (Number.isFinite(Number(existingKf?.playStartSec)) ? Number(existingKf.playStartSec) : undefined);

      const upgraded = await deepAnalyzePlayClip(video, {
        tSec,
        outcomeSec,
        playStartSec,
        apiKey: env.GEMINI_API_KEY || "",
        projectId: fbCfg.projectId,
        model: activeModel
      });
      if (tl && Array.isArray(tl.keyframes) && idx >= 0 && tl.keyframes[idx]) {
        tl.keyframes[idx] = { ...tl.keyframes[idx], ...upgraded };
        await kvPut(env, "tacticalTimelines", timelines);
        saveTacticalTimelineToFirestore(tl, "", fbCfg).catch(() => {});
      }
      return jsonRes({ ok: true, play: upgraded });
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
      const idx = Number(body.keyframeIdx);
      const timelines = await kvGet(env, "tacticalTimelines", () => ({}));
      const tl = timelines[videoId];
      if (!tl || !Array.isArray(tl.keyframes) || !Number.isInteger(idx) || !tl.keyframes[idx]) {
        return jsonRes({ error: "Film play not found." }, 404);
      }
      if (body.action === "delete" || body.delete === true) {
        tl.keyframes.splice(idx, 1);
        await kvPut(env, "tacticalTimelines", timelines);
        saveTacticalTimelineToFirestore(tl, "", fbCfg).catch(() => {});
        return jsonRes({ ok: true, deleted: true, total: tl.keyframes.length });
      }
      const patch = body.patch || body;
      const next = {
        ...tl.keyframes[idx],
        ...(Number.isFinite(Number(patch.tSec)) ? { tSec: Math.max(0, Number(patch.tSec)) } : {}),
        ...(patch.quarter ? { quarter: String(patch.quarter).toUpperCase() } : {}),
        ...(patch.outcome ? { outcome: String(patch.outcome).trim() } : {}),
        ...(patch.formation ? { formation: String(patch.formation).trim() } : {}),
        ...(patch.callout !== undefined ? { callout: String(patch.callout).trim() } : {}),
        coachVerified: true
      };
      tl.keyframes[idx] = next;
      tl.keyframes.sort((a, b) => Number(a.tSec || 0) - Number(b.tSec || 0));
      await kvPut(env, "tacticalTimelines", timelines);
      saveTacticalTimelineToFirestore(tl, "", fbCfg).catch(() => {});
      return jsonRes({ ok: true, play: next, keyframes: tl.keyframes });
    }

    if (p === "/api/ai/youtube-to-drills" && request.method === "POST") {
      const body = await readJson(request);
      const video = await resolveYouTubeUrl(String(body.youtubeUrl || ""));
      const res = await analyzeYouTubeVideoToDrills(video, {
        apiKey: env.GEMINI_API_KEY || "",
        projectId: fbCfg.projectId,
        model: activeModel,
        maxDrills: Math.max(1, Math.min(12, Number(body.maxDrills) || 8)),
        side: body.side || "both",
        allowSimulation: true
      });
      const customDrills = await kvGet(env, "customDrills", () => []);
      const added = (res.drills || []).map(d => ({ ...d, status: "published" }));
      const nextDrills = [...added, ...customDrills].slice(0, 60);
      await kvPut(env, "customDrills", nextDrills);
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
        "/app/": "/app/index.html",
        "/mobile": "/mobile/index.html",
        "/mobile/": "/mobile/index.html",
        "/mobile/preview": "/mobile/preview.html",
        "/mobile/preview/": "/mobile/preview.html"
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
