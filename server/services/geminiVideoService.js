/**
 * Automated Multimodal Gemini Video Analysis Service (Dec 2026 Active Models).
 *
 * Uses current active Gemini models (Gemini 2.5 Pro/Flash are EOL):
 *   - gemini-3.8-flash       (Default GA multimodal + Agentic Video Understanding)
 *   - gemini-4-hydrogen      (Gemini 4 fast everyday multimodal with free tier)
 *   - gemini-3.6-flash       (GA multimodal fallback)
 *   - gemini-3.5-flash-lite  (Lowest-cost high-volume multimodal)
 *   - gemini-3.1-flash-lite  (Fast lite fallback)
 *   - gemini-4-neon          (Gemini 4 fast high-volume synthesis)
 *
 * Passes public YouTube URLs directly via native `fileData.fileUri`—no CLI or manual
 * video download required.
 */

import {
  buildTacticalFormatPromptBlock,
  normalizeAgeGroup,
  normalizeDivision,
  normalizePlayersPerSide
} from "../utils/waterPoloFormat.js";

function resolveServiceTacticalContext(tacticalContext, play = null) {
  const src = tacticalContext && typeof tacticalContext === "object" ? tacticalContext : {};
  const playObj = play?.play && typeof play.play === "object" ? play.play : (play && typeof play === "object" ? play : {});
  const ageGroup =
    normalizeAgeGroup(src.ageGroup || "") ||
    normalizeAgeGroup(playObj.ageGroup || "");
  const division =
    normalizeDivision(src.division || src.gender || "") ||
    normalizeDivision(playObj.division || playObj.gender || "");
  const candidates = [src.playersPerSide, playObj.playersPerSide, playObj.tactical2D?.playersPerSide];
  let explicitPps;
  for (const cand of candidates) {
    const n = Number(cand);
    if (n === 5 || n === 6 || n === 7) {
      explicitPps = n;
      break;
    }
  }
  if (!ageGroup && !division && explicitPps === undefined) return null;
  return {
    ageGroup,
    division,
    playersPerSide: normalizePlayersPerSide(explicitPps, ageGroup)
  };
}

function formatBlockPrefix(tacticalContext, play = null) {
  const ctx = resolveServiceTacticalContext(tacticalContext, play);
  if (!ctx) return "";
  const block = buildTacticalFormatPromptBlock(ctx);
  return block ? `${block}\n\n` : "";
}

function getMaxFieldCapsForContext(tacticalContext, play = null) {
  const ctx = resolveServiceTacticalContext(tacticalContext, play);
  if (!ctx) return 6;
  if (ctx.playersPerSide === 5) return 4;
  if (ctx.playersPerSide === 6) return 5;
  return 6;
}

function capPlayerListToFormat(list, maxField) {
  if (!Array.isArray(list) || maxField >= 6) return list;
  const gk = list.filter((p) => String(p?.id || "").toUpperCase() === "GK");
  const field = list.filter((p) => String(p?.id || "").toUpperCase() !== "GK");
  const withinRange = field.filter((p) => {
    const n = Number(String(p?.id || p?.num || "").replace(/\D/g, ""));
    return !Number.isFinite(n) || n === 0 || n <= maxField;
  });
  const picked = (withinRange.length >= Math.min(field.length, 2) ? withinRange : field).slice(0, maxField);
  return [...picked, ...gk];
}

export const SUPPORTED_GEMINI_MODELS = [
  { id: "gemini-3.8-flash", label: "Gemini 3.8 Flash (Recommended — Multimodal Tactical & Video)", tier: "GA" },
  { id: "gemini-4-hydrogen", label: "Gemini 4 Hydrogen (Fast Multimodal · Free Tier)", tier: "Gemini 4" },
  { id: "gemini-3.6-flash", label: "Gemini 3.6 Flash (GA Multimodal Video)", tier: "GA" },
  { id: "gemini-3.5-flash-lite", label: "Gemini 3.5 Flash-Lite (Lowest Cost Batch Scan)", tier: "Flash-Lite" },
  { id: "gemini-3.1-flash-lite", label: "Gemini 3.1 Flash-Lite (Fast Lite Fallback)", tier: "Flash-Lite" },
  { id: "gemini-4-neon", label: "Gemini 4 Neon (High-Speed Tactical Synthesis)", tier: "Gemini 4" }
];

export const GEMINI_MODEL_TIERS = {
  VISION_TACTICAL: [
    "gemini-3.8-flash",
    "gemini-4-hydrogen",
    "gemini-3.6-flash",
    "gemini-3-flash-preview",
    "gemini-3.5-flash-lite",
  ],
  FAST_TACTICAL: [
    "gemini-3.8-flash",
    "gemini-3.6-flash",
    "gemini-3-flash-preview",
    "gemini-3.5-flash-lite",
    "gemini-3.1-flash-lite",
  ],
  LITE_WORKHORSE: [
    "gemini-3.5-flash-lite",
    "gemini-3.1-flash-lite",
    "gemini-3-flash-preview",
  ],
};

export const DEFAULT_GEMINI_MODEL = process.env.GEMINI_DEFAULT_MODEL || "gemini-3.8-flash";

function buildIngestionPrompt(videoTitle, options) {
  const count = Math.max(1, Math.min(25, Number(options.maxDrills) || 10));
  const side = options.side === "offense" || options.side === "defense" ? options.side : "both";
  const tacticalBlock = formatBlockPrefix(options?.tacticalContext);
  const maxField = getMaxFieldCapsForContext(options?.tacticalContext);
  const offRange = maxField === 4 ? `["O1","O2","O3","O4"]` : maxField === 5 ? `["O1","O2","O3","O4","O5"]` : `["O1","O2","O3","O4","O5","O6"]`;
  const defRange = maxField === 4 ? `["X1","X2","X3","X4","GK"]` : maxField === 5 ? `["X1","X2","X3","X4","X5","GK"]` : `["X1","X2","X3","X4","X5","X6","GK"]`;
  const avoidTs = Array.isArray(options.existingTimestamps) && options.existingTimestamps.length
    ? `\nIMPORTANT: Avoid duplicating plays within ±8 seconds of these already-extracted timestamps: [${options.existingTimestamps.map(t => Number(t).toFixed(1) + "s").join(", ")}]. Find NEW moments across other parts of the match.`
    : "";

  const sideInstruction = side === "offense"
    ? `Extract ALL ${count} drills from the OFFENSIVE decision-making perspective ("side": "offense") — prioritizing normal front-court possessions (escaping heavy press to find an open outlet/V-cut, reading M-drops & wing crashes, wet center entries, backdoor/cross drives, 2m kick-outs), transition counters, AND man-up powerplays.`
    : side === "defense"
      ? `Extract ALL ${count} drills from the DEFENSIVE decision-making perspective ("side": "defense") — prioritizing front-court defense (press traps, M-drop & 2m center help timing, fronting with back-side lob help, drive switches, goalie reads), transition defense, AND man-down rotations.`
      : `Extract a BALANCED MIX of approximately HALF OFFENSE ("side": "offense") and HALF DEFENSE ("side": "defense") drills across the ${count} total plays — covering normal front-court offense & defense (heavy press escapes where a pressed ball carrier must find the open teammate, M-drops, crashes, center seals, drives, press traps, defensive switches), transition counters, AND man-up / man-down special teams.`;

  return `
${tacticalBlock}You are an Olympic and NCAA Division I water polo video analyst building comprehensive, full-game "Pause-and-Predict" (Temporal Occlusion) IQ training drills from match film.

Analyze this ENTIRE water polo video ("${videoTitle}") and extract ${count} distinct, high-value "Pause-and-Predict" drills spread EVENLY across the full timeline of the video (early, middle, and late game / across all quarters shown — do NOT cluster all clips at the start).${avoidTs}

${sideInstruction}

For EACH drill:
1. Identify the exact timestamp in seconds ("filmFreezeSec") RIGHT AS the ball reaches the key decision player OR right as the offensive/defensive rotation trigger occurs.
2. Set "revealEndSec" = filmFreezeSec + 3.0 (exact 3.0-second reveal window).
3. Set "side" to either "offense" or "defense":
   - For "offense" drills:
     * "question": "Where is the open pass or shot, and what is the defense giving up?"
     * "correctTargetId" and "targetOptions" MUST use offensive cap IDs from ${offRange}.
     * "defenseOptions" describe what defensive breakdown/gap the defense surrendered.
     * "pillar" from: "6-on-5 Powerplay", "Drop & Zone Recognition", "Center Entry & Seal", "Press Counters & Drives", "Transition & Counterattack", "Shot-Clock Crunch".
     * "templateKey" from: "6on5-weak-post", "6on5-skip-wing", "hc-mdrop", "hc-wing-crash", "hc-center-seal", "hc-backdoor-drive", "counter-3on2".
   - For "defense" drills:
     * "question": "Which defender must rotate or drop, and what offensive threat must you shut down?"
     * "correctTargetId" and "targetOptions" MUST use defensive cap IDs from ${defRange}.
     * "defenseOptions" describe the exact offensive threat / primary danger the defense must take away.
     * "pillar" from: "5-on-6 Man-Down Defense", "2m Center Defense & Drop Timing", "Crash & Zone Recovery", "Transition & Counter Defense", "Shot-Block & Goalie Reads".
     * "templateKey" from: "5on6-mandown-rotate", "def-mdrop-help", "def-counter-2on3", "6on5-skip-wing", "hc-mdrop", "hc-wing-crash".
4. Keep "context", "actualPlaySummary", and "coachingNote" sharp, specific to the real players/action visible in the video, and concise so all ${count} drills fit cleanly in valid JSON.

Return STRICT JSON (no markdown fences) with this exact structure:
{
  "drills": [
    {
      "side": "offense | defense",
      "blindTitle": "Spoiler-free match title & possession label (e.g. '6-on-5 Possession @ 1:12' — NEVER give away the answer or pass!)",
      "title": "Short tactical title revealed ONLY after the athlete answers",
      "category": "6-on-5 | 5-on-6 | half-court | transition",
      "pillar": "Matching offensive or defensive situation pillar",
      "filmFreezeSec": 42.5,
      "clipStartSec": 37.5,
      "revealEndSec": 45.5,
      "shotClockFreeze": 13,
      "context": "1-2 spoiler-free sentences setting up formation & ball location before pause (DO NOT reveal what defender dropped or who is open).",
      "question": "Core tactical Pause-and-Predict question.",
      "templateKey": "6on5-skip-wing",
      "ballCarrierAtFreeze": "O1",
      "offenseFreeze": [
        { "id": "O1", "num": "1", "x": 15, "y": 17 },
        { "id": "O2", "num": "2", "x": 29, "y": 35 },
        { "id": "O3", "num": "3", "x": 50, "y": 43 },
        { "id": "O4", "num": "4", "x": 71, "y": 35 },
        { "id": "O5", "num": "5", "x": 84, "y": 16 },
        { "id": "O6", "num": "6", "x": 49, "y": 16 }
      ],
      "defenseFreeze": [
        { "id": "X1", "num": "X1", "x": 21, "y": 18 },
        { "id": "X2", "num": "X2", "x": 31, "y": 29 },
        { "id": "X3", "num": "X3", "x": 44, "y": 20 },
        { "id": "X4", "num": "X4", "x": 64, "y": 30 },
        { "id": "X5", "num": "X5", "x": 54, "y": 16 }
      ],
      "correctTargetId": "O5",
      "targetOptions": [
        { "id": "O1", "label": "#1 Left Wing" },
        { "id": "O2", "label": "#2 Left Flat" },
        { "id": "O3", "label": "#3 Point" },
        { "id": "O4", "label": "#4 Right Flat" },
        { "id": "O5", "label": "#5 Right Wing" },
        { "id": "O6", "label": "#6 Center" }
      ],
      "wrongReasons": {
        "O1": "Specific tactical reason why passing/shooting to O1 fails here.",
        "O2": "Specific tactical reason why passing to O2 fails here.",
        "O3": "Specific tactical reason why passing to O3 fails here.",
        "O4": "Specific tactical reason why passing to O4 fails here.",
        "O6": "Specific tactical reason why passing to O6 fails here."
      },
      "correctDefenseId": "read_1",
      "defenseOptions": [
        { "id": "read_1", "label": "Exact defensive breakdown surrendered (offense) OR offensive threat to neutralize (defense)" },
        { "id": "read_2", "label": "Plausible distractor read" },
        { "id": "read_3", "label": "Plausible distractor read" }
      ],
      "keywords": ["skip", "weak", "wing", "rotation"],
      "whyExplanation": "2-3 sentence detailed coaching explanation of WHY the right play works and what defensive cue reveals it.",
      "actualPlaySummary": "What actually happened in the 3.0-second reveal.",
      "coachingNote": "Transferable IQ takeaway."
    }
  ]
}
`.trim();
}

/**
 * Generates realistic fallback drills tied to the chosen YouTube video metadata
 * when GEMINI_API_KEY is not configured yet (so the Coach/Admin workflow can be tested end-to-end).
 */
function generateSimulatedDrillsForVideo(video, options) {
  const titleLower = (video.title || "").toLowerCase();
  const baseTag = video.channelTitle || "YouTube Film";

  const templates = [
    {
      title: `6-on-5 Skip Read — ${video.title.slice(0, 34)}`,
      category: "6-on-5",
      pillar: "6-on-5 Powerplay",
      filmFreezeSec: 34.5,
      revealEndSec: 37.5,
      shotClockFreeze: 12,
      templateKey: "6on5-skip-wing",
      context: `Extracted from "${video.title}" @ 0:34.5. Ball swings to left wing (#1) on a 3-3 powerplay as the weak-side defender pinches inward toward 2m.`,
      question: "Where is the open pass, and what is the defense giving up?",
      correctTargetId: "O5",
      targetOptions: [
        { id: "O5", label: "Right Wing (#5) — Cross-cage skip pass" },
        { id: "O6", label: "Center Post (#6) — Force into double-team" },
        { id: "O2", label: "Left Flat (#2) — Reset outside" },
        { id: "O1", label: "Left Wing (#1) — Low-angle near shot" }
      ],
      correctDefenseId: "weak_wing_skip",
      defenseOptions: [
        { id: "weak_wing_skip", label: "Weak-side wing skip — weak defender pinched 2m inside to cover post" },
        { id: "point_open", label: "Top point shooter — high defender dropped to cage" },
        { id: "near_post", label: "Near-side post unguarded — goalie stepped out" }
      ],
      keywords: ["skip", "weak", "wing", "5", "pinch"],
      actualPlaySummary: "During the 3.0s reveal, #1 pumps once to pin the goalie on the near post and zips a flat skip pass to #5 for a quick bar-in finish.",
      coachingNote: "On 6-on-5 wing catches, check the opposite wing defender's hips first—any inward pinch unlocks the skip."
    },
    {
      title: `Deep M-Drop Punishment — ${video.title.slice(0, 30)}`,
      category: "half-court",
      pillar: "Drop & Zone Recognition",
      filmFreezeSec: 98.0,
      revealEndSec: 101.0,
      shotClockFreeze: 14,
      templateKey: "hc-mdrop",
      context: `Extracted from "${video.title}" @ 1:38.0. Ball moves to Point (#3) while the point defender drops straight back to 4.5m to double 2m center.`,
      question: "Where is the open pass, and what is the defense giving up?",
      correctTargetId: "O3",
      targetOptions: [
        { id: "O3", label: "Point (#3) — Walk into 6m lane & shoot" },
        { id: "O6", label: "Center (#6) — Force wet pass into double-team" },
        { id: "O1", label: "Left Wing (#1) — Pass into pressed corner" },
        { id: "O5", label: "Right Wing (#5) — Reverse back to covered wing" }
      ],
      correctDefenseId: "mdrop_middle",
      defenseOptions: [
        { id: "mdrop_middle", label: "Unguarded 6m middle lane — X3 dropped deep to double-team 2m center" },
        { id: "center_1v1", label: "Isolated 1-on-1 center seal — strict full press" },
        { id: "weak_wing", label: "Weak-side wing wide open — X1 crashed" }
      ],
      keywords: ["m-drop", "drop", "6m", "walk", "point", "shoot"],
      actualPlaySummary: "In the 3.0s reveal, #3 takes two explosive eggbeater lunges into the 6m pocket and fires a low skip shot past the late lunge.",
      coachingNote: "Never force an entry pass into an M-drop; step into empty water to punish the zone or force a late closeout."
    },
    {
      title: `Weak-Side 1-Spot Crash Read — ${video.title.slice(0, 26)}`,
      category: "half-court",
      pillar: "Drop & Zone Recognition",
      filmFreezeSec: 162.5,
      revealEndSec: 165.5,
      shotClockFreeze: 15,
      templateKey: "hc-wing-crash",
      context: `Extracted from "${video.title}" @ 2:42.5. Ball reaches Right Flat (#4) just as Left Wing defender (X1) crashes hard into 2m center.`,
      question: "Where is the open pass, and what is the defense giving up?",
      correctTargetId: "O1",
      targetOptions: [
        { id: "O1", label: "Left Wing (#1) — Fast perimeter swing to unmarked 1-spot" },
        { id: "O6", label: "Center (#6) — Entry pass directly into the crash" },
        { id: "O5", label: "Right Wing (#5) — Short pass to pressed wing" },
        { id: "O4", label: "Right Flat (#4) — Contested shot through X4" }
      ],
      correctDefenseId: "crash_1spot",
      defenseOptions: [
        { id: "crash_1spot", label: "Abandoned weak-side 1-spot wing — X1 crashed onto 2m center" },
        { id: "right_wing", label: "Right wing open — X5 left #5" },
        { id: "middle_lane", label: "Middle drive open — center cleared out" }
      ],
      keywords: ["crash", "slough", "1", "weak", "wing", "swing"],
      actualPlaySummary: "During the 3.0s reveal, #4 snaps a one-touch ball reversal through #3 to #1, who walks in uncontested for a high corner goal.",
      coachingNote: "Make weak-side crash defenders swim 5+ meters uphill with rapid two-pass horizontal reversals."
    }
  ];

  // Prioritize counterattack/press templates if video title mentions them
  if (titleLower.includes("counter") || titleLower.includes("transition")) {
    templates.unshift({
      title: `3-on-2 Counter Overload — ${video.title.slice(0, 28)}`,
      category: "transition",
      pillar: "Transition & Counterattack",
      filmFreezeSec: 51.0,
      revealEndSec: 54.0,
      shotClockFreeze: 22,
      templateKey: "counter-3on2",
      context: `Extracted from "${video.title}" @ 0:51.0. Fast 3-on-2 counterattack; middle defender steps to ball handler (#3) while deep defender shades right.`,
      question: "Where is the open pass, and what is the defense giving up?",
      correctTargetId: "O1",
      targetOptions: [
        { id: "O1", label: "Left Wing (#1) — Soft dish for 1-on-0 finish" },
        { id: "O5", label: "Right Wing (#5) — Covered by trailing X5" },
        { id: "O3", label: "Middle (#3) — Force shot into front blocker" },
        { id: "O2", label: "Trailer (#2) — Slow down transition" }
      ],
      correctDefenseId: "counter_left_wing",
      defenseOptions: [
        { id: "counter_left_wing", label: "Weak-side left wing (#1) wide open — front defender committed & back shaded right" },
        { id: "counter_right", label: "Right wing open — both defenders shifted left" },
        { id: "counter_middle", label: "Open middle lane — defenders fanned out" }
      ],
      keywords: ["left", "1", "dish", "draw", "counter", "wing"],
      actualPlaySummary: "During the 3.0s reveal, #3 draws X3 completely and dishes softly to #1 for an uncontested 1-on-0 goal.",
      coachingNote: "Attack the front defender's shoulder until commitment, then feed the wing left open by the deep defender."
    });
  }

  return templates.slice(0, options.maxDrills || 3).map((tpl, idx) => ({
    ...tpl,
    source: `${baseTag} (YouTube Auto-Ingest)`,
    youtubeVideoId: video.videoId,
    youtubeUrl: video.youtubeUrl,
    youtubeTitle: video.title,
    thumbnail: video.thumbnail || "",
    aiMode: "simulated-demo",
    modelUsed: options.model || DEFAULT_GEMINI_MODEL,
    id: `yt-${video.videoId.slice(0, 8)}-${Date.now()}-${idx}`
  }));
}

function redactSecretTokens(text) {
  return String(text || "")
    .replace(/AIza[0-9A-Za-z_-]{16,}/g, "[redacted]")
    .replace(/AQ\.[0-9A-Za-z._-]{16,}/g, "[redacted]");
}

function flattenApiKeyInputs(input) {
  if (Array.isArray(input)) {
    return input.flatMap((v) => flattenApiKeyInputs(v));
  }
  const s = String(input || "").trim();
  return s ? [s] : [];
}

/**
 * Resolves deduplicated Gemini API key candidates in strict priority order:
 * free/primary keys first (`explicitKey`, `GEMINI_FREE_API_KEY`, `GEMINI_RAW_API_KEY`, `GOOGLE_AI_KEY`,
 * `GEMINI_API_KEY`) followed by paid fallback keys (`fallbackKeys`, `GEMINI_PAID_API_KEY`,
 * `GEMINI_FALLBACK_API_KEY`).
 * When `explicitKey` is passed as an array (e.g. from Cloudflare Worker `env`), only
 * `explicitKey` + `fallbackKeys` are used without pulling `process.env`.
 */
export function resolveGeminiApiKeyCandidates(explicitKey = "", fallbackKeys = []) {
  const explicitList = flattenApiKeyInputs(explicitKey);
  const explicitFallbackList = flattenApiKeyInputs(fallbackKeys);
  const candidates =
    Array.isArray(explicitKey) && explicitList.length > 0
      ? [...explicitList, ...explicitFallbackList]
      : [
          ...explicitList,
          process.env.GEMINI_FREE_API_KEY,
          process.env.GEMINI_RAW_API_KEY,
          process.env.GOOGLE_AI_KEY,
          process.env.GEMINI_API_KEY,
          ...explicitFallbackList,
          process.env.GEMINI_PAID_API_KEY,
          process.env.GEMINI_FALLBACK_API_KEY
        ];

  const seen = new Set();
  const ordered = [];
  for (const raw of candidates) {
    const k = String(raw || "").trim();
    if (!k || seen.has(k)) continue;
    seen.add(k);
    ordered.push(k);
  }
  return ordered;
}

export function resolveGeminiApiKey(explicitKey = "") {
  return resolveGeminiApiKeyCandidates(explicitKey)[0] || "";
}

function isKeyLevelGeminiFailure(status, errBody = "") {
  if (status === 401 || status === 402 || status === 403) return true;
  if (status === 400 && /api[_\s-]?key|permission_denied|billing|quota|free\s*tier/i.test(String(errBody || ""))) {
    return true;
  }
  return false;
}

/**
 * Resolves a unified Gemini `fileData` source for either a YouTube URL or an uploaded R2/Gemini Files URI.
 */
export function resolveVideoPartUri(video = {}) {
  const fileUri = String(video?.mediaUri || video?.geminiFileUri || video?.youtubeUrl || "").trim();
  const isUpload = video?.sourceType === "upload" || Boolean(video?.mediaUri || video?.geminiFileUri);
  const mimeType = String(video?.mimeType || (isUpload ? "video/mp4" : "video/*")).trim();
  return { fileUri, mimeType, isUpload };
}

/**
 * Streams an R2 proxy (or MP4) into the Gemini Files API (`upload/v1beta/files`)
 * and waits briefly for `ACTIVE` state so all Pass-1 / Pass-2 / Trace endpoints can
 * analyze private uploaded game film identically to YouTube.
 */
export async function uploadR2StreamToGeminiFiles({
  apiKey,
  fallbackApiKey = "",
  stream,
  bytes = null,
  sizeBytes = 0,
  mimeType = "video/mp4",
  displayName = "gwpiq-film.mp4"
} = {}) {
  const apiKeys = resolveGeminiApiKeyCandidates(apiKey, fallbackApiKey);
  if (!apiKeys.length) throw new Error("GEMINI_API_KEY is not configured.");
  if (!stream && !bytes) throw new Error("Missing video stream for Gemini Files upload.");

  const bodyData = bytes || stream;
  const baseStartHeaders = {
    "X-Goog-Upload-Protocol": "resumable",
    "X-Goog-Upload-Command": "start",
    "X-Goog-Upload-Header-Content-Type": mimeType,
    "Content-Type": "application/json"
  };
  if (Number(sizeBytes) > 0) {
    baseStartHeaders["X-Goog-Upload-Header-Content-Length"] = String(Math.round(Number(sizeBytes)));
  }

  let finJson = null;
  let activeKey = "";
  let activeKeyIdx = 0;
  let lastError = null;

  for (let keyIdx = 0; keyIdx < apiKeys.length; keyIdx += 1) {
    const candidateKey = apiKeys[keyIdx];
    const hasNextKey = keyIdx < apiKeys.length - 1;
    let initRes;
    try {
      initRes = await fetch("https://generativelanguage.googleapis.com/upload/v1beta/files", {
        method: "POST",
        headers: {
          ...baseStartHeaders,
          "x-goog-api-key": candidateKey
        },
        body: JSON.stringify({ file: { display_name: String(displayName).slice(0, 120) } })
      });
    } catch (netErr) {
      lastError = new Error(`Gemini Files init failed: ${redactSecretTokens(netErr?.message || "network error")}`);
      if (hasNextKey) continue;
      throw lastError;
    }

    if (!initRes.ok) {
      const errText = redactSecretTokens(await initRes.text());
      lastError = new Error(`Gemini Files init failed (${initRes.status}): ${errText.slice(0, 180)}`);
      if (hasNextKey) continue;
      throw lastError;
    }

    const uploadUrl = initRes.headers.get("x-goog-upload-url") || initRes.headers.get("X-Goog-Upload-URL");
    if (!uploadUrl) {
      lastError = new Error("Gemini Files API did not return an upload URL.");
      if (hasNextKey) continue;
      throw lastError;
    }

    const uploadHeaders = {
      "X-Goog-Upload-Offset": "0",
      "X-Goog-Upload-Command": "upload, finalize"
    };
    if (Number(sizeBytes) > 0) {
      uploadHeaders["Content-Length"] = String(Math.round(Number(sizeBytes)));
    }

    const finRes = await fetch(uploadUrl, {
      method: "POST",
      headers: uploadHeaders,
      body: bodyData
    });
    if (!finRes.ok) {
      const errText = redactSecretTokens(await finRes.text());
      lastError = new Error(`Gemini Files upload failed (${finRes.status}): ${errText.slice(0, 180)}`);
      if (bytes && hasNextKey && (isKeyLevelGeminiFailure(finRes.status, errText) || finRes.status === 429 || finRes.status >= 500)) {
        continue;
      }
      throw lastError;
    }

    finJson = await finRes.json();
    activeKey = candidateKey;
    activeKeyIdx = keyIdx;
    break;
  }

  if (!finJson || !activeKey) {
    throw lastError || new Error("Gemini Files upload failed.");
  }

  let fileInfo = finJson?.file || finJson;
  const fileName = String(fileInfo?.name || "");
  let state = String(fileInfo?.state || "ACTIVE").toUpperCase();

  for (let i = 0; i < 12 && state === "PROCESSING" && fileName; i += 1) {
    await new Promise(r => setTimeout(r, 1500));
    const pollRes = await fetch(`https://generativelanguage.googleapis.com/v1beta/${fileName}`, {
      headers: { "x-goog-api-key": activeKey }
    });
    if (pollRes.ok) {
      const pollJson = await pollRes.json();
      fileInfo = pollJson?.file || pollJson;
      state = String(fileInfo?.state || state).toUpperCase();
    }
  }

  if (state === "FAILED") {
    throw new Error("Gemini Files failed while processing uploaded video proxy.");
  }
  const fileUri = String(fileInfo?.uri || "");
  if (!fileUri) throw new Error("Gemini Files API did not return a file URI.");

  return {
    fileUri,
    name: fileName,
    state,
    expiresAt: Date.now() + 46 * 3600 * 1000,
    usedFallbackKey: activeKeyIdx > 0
  };
}

/**
 * Synthesizes spoken coach audio via Gemini TTS with automatic key fallback (free -> paid).
 * Returns `{ rawB64, rawMime, usedFallbackKey }` or `null` when unavailable/failed.
 */
export async function synthesizeGeminiTtsAudio({ apiKey, fallbackApiKey = "", script, voiceName = "Charon" } = {}) {
  const apiKeys = resolveGeminiApiKeyCandidates(apiKey, fallbackApiKey);
  if (!apiKeys.length) return null;

  for (let keyIdx = 0; keyIdx < apiKeys.length; keyIdx += 1) {
    const candidateKey = apiKeys[keyIdx];
    try {
      const ttsRes = await fetch(
        "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-preview-tts:generateContent",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": candidateKey
          },
          body: JSON.stringify({
            contents: [{ parts: [{ text: String(script || "") }] }],
            generationConfig: {
              responseModalities: ["AUDIO"],
              speechConfig: {
                voiceConfig: {
                  prebuiltVoiceConfig: { voiceName }
                }
              }
            }
          })
        }
      );
      if (!ttsRes.ok) continue;
      const ttsJson = await ttsRes.json();
      const part = ttsJson?.candidates?.[0]?.content?.parts?.find((pt) => pt?.inlineData?.data);
      const rawB64 = part?.inlineData?.data;
      if (!rawB64) continue;
      return {
        rawB64,
        rawMime: String(part?.inlineData?.mimeType || "audio/L16;codec=pcm;rate=24000"),
        usedFallbackKey: keyIdx > 0
      };
    } catch {
      // try next fallback key
    }
  }
  return null;
}

/**
 * Calls Gemini generateContent with automatic dual-surface routing for 2026 `AQ.` keys:
 *   1. Google AI Studio (generativelanguage.googleapis.com/v1beta/models/{model}:generateContent)
 *   2. Vertex AI Express / Agent Platform (aiplatform.googleapis.com/v1/publishers/google/models/{model}:generateContent)
 *   3. Project-scoped Vertex AI global endpoint if projectId is configured
 */
const DEPRECATED_GEMINI_MODELS = new Set(["gemini-3.5-flash", "gemini-2.5-flash"]);

async function callGeminiGenerateContent({ apiKey, fallbackApiKey = "", model, tier = "FAST_TACTICAL", payload, projectId = "", timeoutMs = 0 }) {
  const apiKeys = resolveGeminiApiKeyCandidates(apiKey, fallbackApiKey);
  if (!apiKeys.length) {
    throw new Error("GEMINI_API_KEY is not configured.");
  }

  const tierList = GEMINI_MODEL_TIERS[tier] || GEMINI_MODEL_TIERS.FAST_TACTICAL;
  const rawCallerModel = String(model || "").trim();
  const cleanCallerModel = rawCallerModel && !DEPRECATED_GEMINI_MODELS.has(rawCallerModel.toLowerCase())
    ? rawCallerModel
    : "";
  const candidateModels =
    tier === "LITE_WORKHORSE"
      ? (/\blite\b/i.test(cleanCallerModel) ? [cleanCallerModel, ...tierList] : [...tierList])
      : [cleanCallerModel, ...tierList];
  const modelsToTry = candidateModels.filter((m, idx, arr) => m && arr.indexOf(m) === idx);
  const resolvedProject = String(projectId || process.env.GOOGLE_CLOUD_PROJECT || process.env.FIREBASE_PROJECT_ID || "").trim();

  const errors = [];
  for (let keyIdx = 0; keyIdx < apiKeys.length; keyIdx += 1) {
    const currentKey = apiKeys[keyIdx];
    const hasNextKey = keyIdx < apiKeys.length - 1;
    const isAiStudioOnlyKey = typeof currentKey === "string" && currentKey.trim().startsWith("AIza");

    for (const currentModel of modelsToTry) {
      const encodedModel = encodeURIComponent(currentModel);
      const targets = [
        {
          provider: "ai-studio",
          url: `https://generativelanguage.googleapis.com/v1beta/models/${encodedModel}:generateContent`
        }
      ];
      if (!isAiStudioOnlyKey) {
        targets.push({
          provider: "vertex-express",
          url: `https://aiplatform.googleapis.com/v1/publishers/google/models/${encodedModel}:generateContent`
        });
        if (resolvedProject) {
          targets.push({
            provider: "vertex-project",
            url: `https://aiplatform.googleapis.com/v1/projects/${encodeURIComponent(resolvedProject)}/locations/global/publishers/google/models/${encodedModel}:generateContent`
          });
        }
      }

      let overloaded = false;
      let modelUnavailable = false;
      let keyFailed = false;
      for (let i = 0; i < targets.length; i++) {
        const target = targets[i];
        let res;
        const controller = timeoutMs > 0 ? new AbortController() : null;
        const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
        try {
          res = await fetch(target.url, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "x-goog-api-key": currentKey
            },
            body: JSON.stringify(payload),
            ...(controller ? { signal: controller.signal } : {})
          });
        } catch (netErr) {
          errors.push(`k${keyIdx}/${currentModel}/${target.provider}: ${redactSecretTokens(netErr.message)}`);
          if (netErr?.name === "AbortError") {
            overloaded = true;
            break; // try next faster fallback model on timeout
          }
          continue;
        } finally {
          if (timer) clearTimeout(timer);
        }

        if (res.ok) {
          const data = await res.json();
          return { data, provider: target.provider, resolvedModel: currentModel, usedFallbackKey: keyIdx > 0 };
        }

        const errBody = redactSecretTokens(await res.text());
        errors.push(`k${keyIdx}/${currentModel}/${target.provider} HTTP ${res.status}: ${errBody.slice(0, 180)}`);

        if (res.status === 400 && payload?.generationConfig?.thinkingConfig) {
          const cleanPayload = {
            ...payload,
            generationConfig: { ...payload.generationConfig }
          };
          delete cleanPayload.generationConfig.thinkingConfig;
          const retryController = timeoutMs > 0 ? new AbortController() : null;
          const retryTimer = retryController ? setTimeout(() => retryController.abort(), timeoutMs) : null;
          try {
            const retryRes = await fetch(target.url, {
              method: "POST",
              headers: { "Content-Type": "application/json", "x-goog-api-key": currentKey },
              body: JSON.stringify(cleanPayload),
              ...(retryController ? { signal: retryController.signal } : {})
            });
            if (retryRes.ok) {
              const data = await retryRes.json();
              return { data, provider: target.provider, resolvedModel: currentModel, usedFallbackKey: keyIdx > 0 };
            }
          } catch (retryErr) {
            errors.push(`k${keyIdx}/${currentModel}/${target.provider} retry: ${redactSecretTokens(retryErr.message)}`);
            if (retryErr?.name === "AbortError") {
              overloaded = true;
              break;
            }
          } finally {
            if (retryTimer) clearTimeout(retryTimer);
          }
        }

        if (hasNextKey && isKeyLevelGeminiFailure(res.status, errBody)) {
          keyFailed = true;
          continue; // finish any alternate endpoint target for this key, then switch immediately to fallback key
        }

        if (res.status === 429 || res.status >= 500) {
          overloaded = true;
          break; // try next fallback model immediately on 429/5xx/524
        }
        if (res.status === 404 || (res.status === 400 && currentModel !== model)) {
          modelUnavailable = true;
        }

        const retryable = res.status === 401 || res.status === 403 || res.status === 404 ||
          res.status === 400;
        if (!retryable) {
          if (hasNextKey) {
            keyFailed = true;
            break;
          }
          throw new Error(`Tactical AI request failed (HTTP ${res.status}): ${sanitizeCoachingText(errBody.slice(0, 240))}`);
        }
      }
      if (keyFailed) break;
      if (!overloaded && !modelUnavailable) break;
    }
  }

  throw new Error(`Tactical AI service is temporarily busy. Please try again.`);
}

function sanitizePlayerList(list, prefix, minCount = 3) {
  if (!Array.isArray(list) || list.length < minCount) return null;
  const cleaned = list
    .filter(p => p && typeof p === "object" && Number.isFinite(Number(p.x)) && Number.isFinite(Number(p.y)))
    .slice(0, 7)
    .map((p, i) => {
      const id = String(p.id || `${prefix}${i + 1}`);
      const num = String(p.num || p.label || (prefix === "O" ? id.replace(/^O/i, "") : id));
      return {
        id,
        num,
        x: Math.max(6, Math.min(94, Number(p.x))),
        y: Math.max(6, Math.min(64, Number(p.y)))
      };
    });
  return cleaned.length >= minCount ? cleaned : null;
}

export async function analyzeYouTubeVideoToDrills(video, options = {}) {
  const apiKeys = resolveGeminiApiKeyCandidates(options.apiKey, options.fallbackApiKey);
  const model = options.model || DEFAULT_GEMINI_MODEL;

  if (!apiKeys.length) {
    if (options.allowSimulation) {
      return {
        aiMode: "simulated-demo",
        modelUsed: model,
        drills: generateSimulatedDrillsForVideo(video, { ...options, model })
      };
    }
    throw new Error("GOOGLE_AI_KEY / GEMINI_API_KEY is not configured. Add your Google AI Studio or Vertex AI Express key to run live Gemini video analysis.");
  }

  const isRealYouTubeId = video.videoId && /^[a-zA-Z0-9_-]{11}$/.test(video.videoId);
  if (!isRealYouTubeId) {
    throw new Error(`Invalid YouTube video ID ("${video.videoId}"). Pick a real YouTube video URL.`);
  }

  const prompt = buildIngestionPrompt(video.title, options);
  const payload = {
    contents: [
      {
        role: "user",
        parts: [
          {
            fileData: {
              fileUri: video.youtubeUrl,
              mimeType: "video/*"
            }
          },
          { text: prompt }
        ]
      }
    ],
    generationConfig: {
      responseMimeType: "application/json",
      maxOutputTokens: 16384
    }
  };

  const { data, provider } = await callGeminiGenerateContent({
    apiKey: apiKeys,
    model,
    tier: "FAST_TACTICAL",
    payload,
    projectId: options.projectId
  });

  const rawText = (data?.candidates?.[0]?.content?.parts?.[0]?.text || "")
    .replace(/```json|```/g, "")
    .trim();
  if (!rawText) {
    throw new Error(`Gemini (${model}) returned an empty response for "${video.title}".`);
  }

  const parsed = JSON.parse(rawText);
  const drills = (parsed.drills || []).map((d, idx) => {
    const inferredDefense = String(d.side || "").toLowerCase() === "defense" ||
      /^X\d|^GK$/i.test(String(d.correctTargetId || "")) ||
      /5-on-6|man-down|defense|defending|block|goalie/i.test(String(d.pillar || ""));
    const side = options.side === "offense"
      ? "offense"
      : options.side === "defense"
        ? "defense"
        : (inferredDefense ? "defense" : "offense");
    const freezeSec = Number(d.filmFreezeSec || 15);
    const customOff = sanitizePlayerList(d.offenseFreeze, "O");
    const customDef = sanitizePlayerList(d.defenseFreeze, "X");
    const customCoords = (customOff && customDef) ? {
      customOffenseFreeze: customOff,
      customDefenseFreeze: customDef
    } : {};
    return {
      ...d,
      ...customCoords,
      side,
      id: `gem-${video.videoId}-${Date.now()}-${idx}`,
      source: `${video.channelTitle || "YouTube"} (${model} · LIVE)`,
      youtubeVideoId: video.videoId,
      youtubeUrl: video.youtubeUrl,
      youtubeTitle: video.title,
      thumbnail: video.thumbnail || `https://i.ytimg.com/vi/${video.videoId}/mqdefault.jpg`,
      clipStartSec: Math.max(0, Number(d.clipStartSec ?? (freezeSec - 5.0))),
      filmFreezeSec: freezeSec,
      revealEndSec: Number(d.revealEndSec || (freezeSec + 3.5)),
      aiMode: "live-gemini",
      aiProvider: provider,
      modelUsed: model
    };
  });

  if (!drills.length) {
    throw new Error(`Gemini (${model}) did not detect any drills in "${video.title}".`);
  }

  return { aiMode: "live-gemini", aiProvider: provider, modelUsed: model, drills };
}

export async function gradeRationaleWithGemini({ apiKey, fallbackApiKey = "", model, drill, selectedTarget, selectedDefense, rationale, reactionMs, projectId }) {
  const apiKeys = resolveGeminiApiKeyCandidates(apiKey, fallbackApiKey);
  const targetModel = model || DEFAULT_GEMINI_MODEL;
  if (!apiKeys.length) return null;

  const prompt = [
    "You are an Olympic & NCAA D1 water polo coach evaluating an athlete's Pause-and-Predict read.",
    `Drill: ${drill.title} (${drill.pillar || drill.category})`,
    `Context: ${drill.context}`,
    `Player Read: Target=${selectedTarget}, Defense=${selectedDefense}, ReactionTime=${reactionMs}ms`,
    rationale?.trim() ? `Player Written Explanation: "${rationale.trim()}"` : "Player did not write extra notes; focus coaching on their cap selection, defensive cue, and reaction speed.",
    `Correct Coaching Key: ${drill.coachingNote}`,
    "Give 2 concise, high-IQ coaching sentences addressing their read and reaction timing."
  ].join("\n");

  const { data, provider } = await callGeminiGenerateContent({
    apiKey: apiKeys,
    model: targetModel,
    tier: "LITE_WORKHORSE",
    projectId,
    payload: { contents: [{ role: "user", parts: [{ text: prompt }] }] }
  });
  const text = data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
  return text ? { engine: targetModel, provider, text } : null;
}

/**
 * Generates a continuous chronological Tactical Game View timeline (timestamped 2D keyframes)
 * for a YouTube water polo video so the user can watch the live YouTube video side-by-side
 * with a continuously-interpolated 2D tactical radar synced to `ytPlayer.getCurrentTime()`.
 */
function buildDemoTacticalTimeline(video) {
  const frames = [
    {
      tSec: 0, formation: "6-on-6 Half-Court", defenseScheme: "Full Press", ballHolder: "O3",
      callout: "Possession setup — offense spreads into 3-3 perimeter against tight full press.",
      offense: [{id:"O1",num:"1",x:16,y:20},{id:"O2",num:"2",x:28,y:39},{id:"O3",num:"3",x:50,y:48},{id:"O4",num:"4",x:72,y:39},{id:"O5",num:"5",x:84,y:20},{id:"O6",num:"6",x:50,y:18}],
      defense: [{id:"X1",num:"X1",x:20,y:22},{id:"X2",num:"X2",x:31,y:36},{id:"X3",num:"X3",x:50,y:43},{id:"X4",num:"X4",x:69,y:36},{id:"X5",num:"X5",x:80,y:22},{id:"X6",num:"X6",x:50,y:14}]
    },
    {
      tSec: 8, formation: "6-on-6 Half-Court", defenseScheme: "Deep M-Drop", ballHolder: "O4",
      callout: "Ball swings to Right Flat (#4) — X3 drops hips to 4.5m in an M-Drop to protect 2m center.",
      offense: [{id:"O1",num:"1",x:16,y:20},{id:"O2",num:"2",x:28,y:38},{id:"O3",num:"3",x:50,y:46},{id:"O4",num:"4",x:72,y:37},{id:"O5",num:"5",x:84,y:20},{id:"O6",num:"6",x:50,y:17}],
      defense: [{id:"X1",num:"X1",x:20,y:22},{id:"X2",num:"X2",x:31,y:35},{id:"X3",num:"X3",x:50,y:26},{id:"X4",num:"X4",x:70,y:34},{id:"X5",num:"X5",x:80,y:22},{id:"X6",num:"X6",x:50,y:13}]
    },
    {
      tSec: 16, formation: "6-on-6 Half-Court", defenseScheme: "1-Spot Wing Crash", ballHolder: "O3",
      callout: "X1 crashes inside onto #6 at 2m — watch Left Wing (#1) opening up on the weak side.",
      offense: [{id:"O1",num:"1",x:17,y:19},{id:"O2",num:"2",x:29,y:37},{id:"O3",num:"3",x:50,y:44},{id:"O4",num:"4",x:72,y:37},{id:"O5",num:"5",x:84,y:20},{id:"O6",num:"6",x:49,y:17}],
      defense: [{id:"X1",num:"X1",x:43,y:18},{id:"X2",num:"X2",x:31,y:35},{id:"X3",num:"X3",x:50,y:38},{id:"X4",num:"X4",x:70,y:35},{id:"X5",num:"X5",x:80,y:22},{id:"X6",num:"X6",x:50,y:13}]
    },
    {
      tSec: 25, formation: "6-on-5 Powerplay (4-2)", defenseScheme: "5-Man Box Shift", ballHolder: "O3",
      callout: "Exclusion drawn! Offense shifts into 4-2 Man-Up — ball swings to Right Flat (#3), X5 slides to strong post.",
      offense: [{id:"O1",num:"1",x:14,y:15},{id:"O2",num:"2",x:33,y:35},{id:"O3",num:"3",x:65,y:34},{id:"O4",num:"4",x:86,y:15},{id:"O5",num:"5",x:37,y:14},{id:"O6",num:"6",x:62,y:15}],
      defense: [{id:"X1",num:"X1",x:22,y:18},{id:"X2",num:"X2",x:43,y:29},{id:"X3",num:"X3",x:64,y:28},{id:"X4",num:"X4",x:80,y:17},{id:"X5",num:"X5",x:59,y:15}]
    },
    {
      tSec: 34, formation: "6-on-5 Powerplay (3-3)", defenseScheme: "Weak-Side Pinch", ballHolder: "O1",
      callout: "3-3 umbrella man-up — ball hits Left Wing (#1) while X5 pinches onto #6, opening the cross-cage skip to #5.",
      offense: [{id:"O1",num:"1",x:15,y:17},{id:"O2",num:"2",x:29,y:35},{id:"O3",num:"3",x:50,y:42},{id:"O4",num:"4",x:71,y:35},{id:"O5",num:"5",x:84,y:16},{id:"O6",num:"6",x:48,y:16}],
      defense: [{id:"X1",num:"X1",x:21,y:18},{id:"X2",num:"X2",x:31,y:29},{id:"X3",num:"X3",x:44,y:20},{id:"X4",num:"X4",x:64,y:30},{id:"X5",num:"X5",x:54,y:16}]
    },
    {
      tSec: 45, formation: "Transition 3-on-2 Counter", defenseScheme: "2-Back Recovery", ballHolder: "O3",
      callout: "Turnover & counterattack! #3 leads 3-on-2 down the middle — X3 steps to ball, X5 shades right, #1 sprints open left.",
      offense: [{id:"O1",num:"1",x:26,y:27},{id:"O2",num:"2",x:42,y:49},{id:"O3",num:"3",x:50,y:34},{id:"O5",num:"5",x:74,y:26}],
      defense: [{id:"X3",num:"X3",x:50,y:28},{id:"X5",num:"X5",x:67,y:23},{id:"X2",num:"X2",x:39,y:46}]
    }
  ];
  return {
    videoId: video.videoId,
    youtubeUrl: video.youtubeUrl,
    title: video.title,
    aiMode: "demo-preview",
    modelUsed: "demo-preview",
    note: "Preview tactical radar (add GEMINI_API_KEY to extract real timestamped keyframes directly from this YouTube video).",
    keyframes: frames
  };
}

function normalizeCourtMode(rawMode) {
  return String(rawMode || "").trim().toLowerCase() === "full" ? "full" : "half";
}

function normalizeBeatLabel(rawLabel, fallback = "Beat") {
  const cleaned = String(rawLabel ?? "")
    .replace(/[\u0000-\u001F\u007F<>]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned) return fallback;
  const words = cleaned.split(/\s+/).filter(Boolean);
  let capped = words.slice(0, 4).join(" ");
  if (words.length > 4) {
    capped = capped.replace(/[\s/\-]+$/, "").trim();
  }
  return capped.slice(0, 32).trim() || fallback;
}

function sanitizeStepDescriptions(rawList) {
  if (!Array.isArray(rawList)) return [];
  const out = [];
  for (const item of rawList.slice(0, 12)) {
    const clean = String(item ?? "")
      .replace(/[\u0000-\u001F\u007F<>]/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 220);
    if (clean) out.push(clean);
  }
  return out;
}

function formatActorLabelForCue(id) {
  const upper = String(id || "").toUpperCase().trim();
  if (!upper) return "Offense";
  if (upper === "GK") return "Goalie";
  if (upper === "GOAL") return "the goal";
  const m = /^[OX](\d+)$/.exec(upper);
  if (m) return `#${m[1]}`;
  return upper;
}

function synthesizeStepDescriptionsFromActions(actions = [], beats = [], fallbackDesc = "") {
  if (!Array.isArray(actions) || actions.length === 0) {
    return fallbackDesc ? [fallbackDesc] : [];
  }
  const byBeat = new Map();
  for (const a of actions) {
    const b = Math.max(1, Number(a?.beat) || 1);
    if (!byBeat.has(b)) byBeat.set(b, []);
    byBeat.get(b).push(a);
  }
  const beatNums = [...byBeat.keys()].sort((a, b) => a - b);
  return beatNums.map((bNum, idx) => {
    const group = byBeat.get(bNum) || [];
    const primary = group.find((a) => a.type === "shot" || a.type === "pass") || group[0];
    if (!primary) return fallbackDesc || `Play beat ${idx + 1}.`;
    const actor = formatActorLabelForCue(primary.fromId || primary.actorId);
    const beatTag = beats[idx]?.beatLabel ? `${beats[idx].beatLabel}: ` : "";
    if (primary.type === "shot") {
      return `${beatTag}${actor} fires a shot on goal.`.trim();
    }
    if (primary.type === "pass") {
      const target = formatActorLabelForCue(primary.toId);
      const pType = primary.passType === "skip" ? "skip pass" : primary.passType === "wet" ? "wet entry" : "pass";
      return `${beatTag}${actor} delivers a ${pType} to ${target}.`.trim();
    }
    return `${beatTag}${actor} drives into open water.`.trim();
  });
}

function buildVerified2DFromPlayMeta(kf, tacticalContext = null) {
  const form = String(kf.formation || "").toLowerCase();
  const def = String(kf.defenseScheme || "").toLowerCase();
  const carrier = String(kf.ballHolder || "O3").toUpperCase();
  const courtMode = normalizeCourtMode(kf.courtMode);
  const attackDir = kf.attackDirection === "left-cage" ? "left-cage" : "right-cage";
  const maxField = getMaxFieldCapsForContext(tacticalContext);

  if (courtMode === "full") {
    const goRight = attackDir === "right-cage";
    const offense = goRight
      ? [
          { id: "O1", num: "1", x: 58, y: 14 },
          { id: "O2", num: "2", x: 46, y: 26 },
          { id: "O3", num: "3", x: 42, y: 34 },
          { id: "O4", num: "4", x: 54, y: 46 },
          { id: "O5", num: "5", x: 64, y: 54 },
          { id: "O6", num: "6", x: 76, y: 34 }
        ]
      : [
          { id: "O1", num: "1", x: 42, y: 54 },
          { id: "O2", num: "2", x: 54, y: 42 },
          { id: "O3", num: "3", x: 58, y: 34 },
          { id: "O4", num: "4", x: 46, y: 22 },
          { id: "O5", num: "5", x: 36, y: 14 },
          { id: "O6", num: "6", x: 24, y: 34 }
        ];
    const defense = goRight
      ? [
          { id: "X1", num: "X1", x: 64, y: 18 },
          { id: "X3", num: "X3", x: 54, y: 34 },
          { id: "X5", num: "X5", x: 68, y: 48 },
          { id: "X6", num: "X6", x: 82, y: 34 }
        ]
      : [
          { id: "X1", num: "X1", x: 36, y: 50 },
          { id: "X3", num: "X3", x: 46, y: 34 },
          { id: "X5", num: "X5", x: 32, y: 20 },
          { id: "X6", num: "X6", x: 18, y: 34 }
        ];
    const validCarrier = offense.some(p => p.id === carrier) ? carrier : offense[0].id;
    return {
      offense: maxField < 6 ? capPlayerListToFormat(offense, maxField) : offense,
      defense: maxField < 6 ? capPlayerListToFormat(defense, maxField) : defense,
      ballHolder: validCarrier
    };
  }

  let offense, defense;
  if (/penalty|5m|5-meter/.test(form)) {
    // 5m Penalty Shot: shooter at 5m line, all other players cleared outside 5m
    offense = [
      { id: "O3", num: "3", x: 50, y: 34 },
      { id: "O1", num: "1", x: 18, y: 42 }, { id: "O2", num: "2", x: 32, y: 46 },
      { id: "O4", num: "4", x: 68, y: 46 }, { id: "O5", num: "5", x: 82, y: 42 }
    ];
    defense = [
      { id: "X1", num: "X1", x: 22, y: 38 }, { id: "X2", num: "X2", x: 34, y: 41 },
      { id: "X4", num: "X4", x: 66, y: 41 }, { id: "X5", num: "X5", x: 78, y: 38 }
    ];
  } else if (/6-on-5|man-up|power play|4-2/.test(form) && !/3-3/.test(form)) {
    offense = [
      { id: "O1", num: "1", x: 14, y: 15 }, { id: "O2", num: "2", x: 38, y: 15 },
      { id: "O3", num: "3", x: 62, y: 15 }, { id: "O4", num: "4", x: 33, y: 36 },
      { id: "O5", num: "5", x: 66, y: 36 }, { id: "O6", num: "6", x: 86, y: 15 }
    ];
    defense = [
      { id: "X1", num: "X1", x: 22, y: 18 }, { id: "X2", num: "X2", x: 38, y: 28 },
      { id: "X3", num: "X3", x: 61, y: 28 }, { id: "X4", num: "X4", x: 78, y: 18 },
      { id: "X5", num: "X5", x: carrier === "O5" || carrier === "O6" ? 57 : 44, y: 16 }
    ];
  } else if (/3-3/.test(form) && /6-on-5|man-up|power/.test(form)) {
    offense = [
      { id: "O1", num: "1", x: 15, y: 17 }, { id: "O2", num: "2", x: 29, y: 36 },
      { id: "O3", num: "3", x: 50, y: 43 }, { id: "O4", num: "4", x: 71, y: 36 },
      { id: "O5", num: "5", x: 85, y: 17 }, { id: "O6", num: "6", x: 50, y: 16 }
    ];
    defense = [
      { id: "X1", num: "X1", x: 22, y: 18 }, { id: "X2", num: "X2", x: 33, y: 30 },
      { id: "X3", num: "X3", x: 48, y: 22 }, { id: "X4", num: "X4", x: 66, y: 30 },
      { id: "X5", num: "X5", x: 72, y: 18 }
    ];
  } else if (/counter|transition|3-on-2|2-on-1/.test(form)) {
    offense = [
      { id: "O1", num: "1", x: 24, y: 32 }, { id: "O3", num: "3", x: 50, y: 36 },
      { id: "O5", num: "5", x: 76, y: 32 }
    ];
    defense = [
      { id: "X3", num: "X3", x: 48, y: 26 }, { id: "X5", num: "X5", x: 66, y: 24 }
    ];
  } else if (/7-on-6/.test(form)) {
    offense = [
      { id: "O1", num: "1", x: 14, y: 16 }, { id: "O2", num: "2", x: 38, y: 15 },
      { id: "O3", num: "3", x: 62, y: 15 }, { id: "O4", num: "4", x: 26, y: 37 },
      { id: "O5", num: "5", x: 74, y: 37 }, { id: "O6", num: "6", x: 86, y: 16 },
      { id: "O7", num: "7", x: 50, y: 44 }
    ];
    defense = [
      { id: "X1", num: "X1", x: 22, y: 19 }, { id: "X2", num: "X2", x: 35, y: 30 },
      { id: "X3", num: "X3", x: 50, y: 33 }, { id: "X4", num: "X4", x: 65, y: 30 },
      { id: "X5", num: "X5", x: 78, y: 19 }, { id: "X6", num: "X6", x: 50, y: 15 }
    ];
  } else {
    // 6-on-6 Half-Court (adjust defense based on M-Drop / 2-4 Drop / 3-Drop / Press)
    offense = [
      { id: "O1", num: "1", x: 15, y: 21 }, { id: "O2", num: "2", x: 28, y: 39 },
      { id: "O3", num: "3", x: 50, y: 46 }, { id: "O4", num: "4", x: 72, y: 39 },
      { id: "O5", num: "5", x: 85, y: 21 }, { id: "O6", num: "6", x: 50, y: 17 }
    ];
    if (/m-drop|2-4|zone|slough/.test(def)) {
      defense = [
        { id: "X1", num: "X1", x: 21, y: 20 }, { id: "X2", num: "X2", x: 40, y: 24 },
        { id: "X3", num: "X3", x: 50, y: 38 }, { id: "X4", num: "X4", x: 60, y: 24 },
        { id: "X5", num: "X5", x: 79, y: 20 }, { id: "X6", num: "X6", x: 50, y: 13.5 }
      ];
    } else if (/3-drop|point/.test(def)) {
      defense = [
        { id: "X1", num: "X1", x: 21, y: 20 }, { id: "X2", num: "X2", x: 33, y: 34 },
        { id: "X3", num: "X3", x: 50, y: 25 }, { id: "X4", num: "X4", x: 67, y: 34 },
        { id: "X5", num: "X5", x: 79, y: 20 }, { id: "X6", num: "X6", x: 50, y: 13.5 }
      ];
    } else {
      defense = [
        { id: "X1", num: "X1", x: 20, y: 22 }, { id: "X2", num: "X2", x: 31, y: 36 },
        { id: "X3", num: "X3", x: 50, y: 42 }, { id: "X4", num: "X4", x: 69, y: 36 },
        { id: "X5", num: "X5", x: 80, y: 22 }, { id: "X6", num: "X6", x: 50, y: 13.5 }
      ];
    }
  }
  if (maxField < 6) {
    offense = capPlayerListToFormat(offense, maxField);
    const isManUp = /6-on-5|5-on-4|4-on-3|man-up|power play|4-2|3-2|2-2/.test(form) && !/3-3/.test(form);
    defense = capPlayerListToFormat(defense, isManUp ? Math.max(2, maxField - 1) : maxField);
  }
  const validCarrier = offense.some(p => p.id === carrier) ? carrier : offense[0].id;
  return { offense, defense, ballHolder: validCarrier };
}

/**
 * Picks an open cage corner away from center goalie based on shooter lateral position.
 */
function pickShotCornerForShooter(
  shooterX = 50,
  preferredCorner = "",
  { courtMode = "half", attackDirection = "right-cage" } = {}
) {
  const pref = String(preferredCorner || "").toLowerCase();
  if (normalizeCourtMode(courtMode) === "full") {
    const goalX = attackDirection === "left-cage" ? 4.3 : 95.7;
    if (pref.includes("near") || pref.includes("bottom") || pref.includes("right")) {
      return { x: goalX, y: 37.2 };
    }
    if (pref.includes("far") || pref.includes("top") || pref.includes("left")) {
      return { x: goalX, y: 30.8 };
    }
    return { x: goalX, y: 31.2 };
  }
  if (pref.includes("left")) return { x: 41.2, y: 4.3 };
  if (pref.includes("right")) return { x: 58.8, y: 4.3 };
  if (shooterX <= 44) return { x: 58.5, y: 4.3 };
  if (shooterX >= 56) return { x: 41.5, y: 4.3 };
  return { x: 58.2, y: 4.3 };
}

/**
 * Synthesizes 2-3 clean, PoolBoard-compatible animated beats when an extracted play
 * lacks a granular playSequence (e.g. Pass-1 scan or concise single-clip read).
 */
export function synthesizeActionsFromPlayMeta(kf, geo) {
  const offense = geo?.offense || [];
  if (!offense.length) return [];
  const callout = String(kf.callout || "").toLowerCase();
  const outcome = String(kf.outcome || "").toLowerCase();
  const holder = offense.find(p => p.id === geo.ballHolder) || offense[0];
  const findOff = id => offense.find(p => p.id === id);

  const actions = [];
  let beat = 1;
  let current = holder;

  // Detect any cross-pool / skip / 2m center / flat mention in callout
  const skipMatch = /skip|cross[- ]pool|weak[- ]side|far post/.test(callout);
  const centerMatch = /center|2m|hole set|2-meter|inside water/.test(callout);
  const driveMatch = /drive|cut|swim/.test(callout);

  const altTarget =
    (skipMatch &&
      (current.id === "O1" || current.id === "O2"
        ? findOff("O5") || findOff("O6") || findOff("O4")
        : current.id === "O5" || current.id === "O4" || current.id === "O6"
        ? findOff("O1") || findOff("O2")
        : findOff("O4") || findOff("O5"))) ||
    (centerMatch && findOff("O6") && current.id !== "O6" ? findOff("O6") : null) ||
    null;

  if (driveMatch && offense[1] && offense[1].id !== current.id) {
    const d = offense[1];
    const toX = Math.max(12, Math.min(88, d.x));
    const toY = Math.max(11, d.y - 7);
    actions.push({
      id: `syn-m-${beat}`,
      beat,
      type: "swim",
      kind: "swim",
      actorId: d.id,
      fromId: d.id,
      toX,
      toY,
      points: [{ x: d.x, y: d.y }, { x: toX, y: toY }]
    });
  }

  if (altTarget && altTarget.id !== current.id) {
    const passType = skipMatch ? "skip" : centerMatch ? "wet" : "dry";
    actions.push({
      id: `syn-p-${beat}`,
      beat,
      type: "pass",
      kind: "pass",
      actorId: current.id,
      fromId: current.id,
      toId: altTarget.id,
      toX: altTarget.x,
      toY: altTarget.y,
      passType,
      points: [{ x: current.x, y: current.y }, { x: altTarget.x, y: altTarget.y }]
    });
    current = altTarget;
    beat += 1;
  }

  if (/goal|save|block|shot|penalty/.test(outcome)) {
    const goalPt = pickShotCornerForShooter(current.x, callout, {
      courtMode: kf.courtMode,
      attackDirection: kf.attackDirection
    });
    actions.push({
      id: `syn-s-${beat}`,
      beat,
      type: "shot",
      kind: "shot",
      actorId: current.id,
      fromId: current.id,
      toId: "GOAL",
      toX: goalPt.x,
      toY: goalPt.y,
      passType: /lob/.test(callout) ? "lob" : /skip shot/.test(callout) ? "skip" : "shot",
      points: [{ x: current.x, y: current.y }, goalPt]
    });
  }

  return actions;
}

function isNonActionPlay(kf) {
  const outcome = String(kf.outcome || "").toLowerCase();
  const isHighValue = /goal|penalty|exclusion|6-on-5|save|block|steal|counter|timeout/.test(outcome);
  const text = String(kf.callout || "").toLowerCase();
  // Always drop broadcast slow-motion / instant replays (even if labeled Goal)
  if (/\b(replay|slow[\s-]?mo|slow motion|instant replay|another angle|re-shown|shown again)\b/.test(text)) return true;
  const nonActionPattern = /\b(treading water|warm[\s-]?up|start of the match|before the sprint|opening sprint setup|players gather|waiting for (the )?whistle|halftime|between quarters|clock stopped|teams switch ends|dead water)\b/;
  if (nonActionPattern.test(text) && !isHighValue) return true;
  if (Number(kf.tSec || 0) <= 12 && !isHighValue && /start|begin|tread|line up|set up/.test(text)) return true;
  return false;
}

function normalizeQuarterLabel(rawQuarter, tSec, totalDur, { trustedSegment = false } = {}) {
  const q = String(rawQuarter || "").toUpperCase().trim().replace(/\s+/g, "");
  if (q === "OT" || q === "OT1" || q === "OT2" || q === "SHOOTOUT") return q;
  const valid = ["Q1", "Q2", "Q3", "Q4"].includes(q) ? q : null;
  if (trustedSegment && valid) return valid;
  if (!totalDur || totalDur < 300) return valid || "Q1";
  const frac = Math.max(0, Math.min(0.999, Number(tSec || 0) / totalDur));
  const estIdx = Math.min(3, Math.floor(frac * 4)); // 0=Q1, 1=Q2, 2=Q3, 3=Q4
  const estQ = `Q${estIdx + 1}`;
  if (!valid) return estQ;
  const qIdx = Number(valid.slice(1)) - 1;
  // Respect broadcast scoreboards, only guard extreme >2-quarter silent-game drift
  if (Math.abs(qIdx - estIdx) >= 3) return estQ;
  return valid;
}

/**
 * Pass 1a Adaptive Game Structure Mapper:
 * Scans the full video at 0.5 fps (1 frame every 2 seconds) to locate actual live periods
 * (Q1, Q2, Q3, Q4, OT1, OT2, SHOOTOUT) and dead zones (pregame, halftime, timeouts),
 * without assuming games start at 0:00 or quarters fit fixed 15-minute buckets.
 */
async function mapGameStructureWithGemini(video, { apiKey, model, projectId, totalDur }) {
  const { fileUri, mimeType } = resolveVideoPartUri(video);
  if (!fileUri || totalDur <= 720) return null;

  const prompt = `
You are analyzing a full water polo recording ("${video.title || "Match Film"}", duration ${Math.round(totalDur)}s) sampled at 0.5 fps.
Map ONLY the chronological structure of the match so the high-detail pass focuses on live water polo and skips dead time.

Identify:
1. "segments": Active live-play periods in chronological order using labels "Q1", "Q2", "Q3", "Q4", "OT1", "OT2", or "SHOOTOUT".
   - Look for opening sprints, teams swapping ends, ref whistles starting play, scoreboard period indicators, and final horn / clear break between periods.
   - Include a ~10s buffer before each period's sprint/start and ~10s after its buzzer.
   - Do NOT invent overtime or shootout segments unless clearly played.
2. "deadZones": Long non-play stretches (>= 45s) such as "pregame", "halftime", "break", "timeout", or "postgame".

Return STRICT JSON only:
{
  "segments": [
    { "label": "Q1", "startSec": 45, "endSec": 710 }
  ],
  "deadZones": [
    { "kind": "pregame", "startSec": 0, "endSec": 44 }
  ]
}
`.trim();

  try {
    const res = await callGeminiGenerateContent({
      apiKey,
      model,
      tier: "LITE_WORKHORSE",
      projectId,
      timeoutMs: 25000,
      payload: {
        contents: [
          {
            role: "user",
            parts: [
              {
                fileData: { fileUri, mimeType },
                videoMetadata: { startOffset: "0s", endOffset: `${Math.ceil(totalDur)}s`, fps: 0.5 }
              },
              { text: prompt }
            ]
          }
        ],
        generationConfig: {
          responseMimeType: "application/json",
          maxOutputTokens: 2048
        }
      }
    });
    const rawText = (res.data?.candidates?.[0]?.content?.parts?.[0]?.text || "")
      .replace(/```json|```/g, "")
      .trim();
    if (!rawText) return null;
    const parsed = safeParseJson(rawText);
    const allowedLabels = new Set(["Q1", "Q2", "Q3", "Q4", "OT1", "OT2", "OT", "SHOOTOUT"]);
    const rawSegs = Array.isArray(parsed?.segments) ? parsed.segments : [];
    const segments = rawSegs
      .map(s => {
        const label = String(s?.label || "Q1").toUpperCase().trim();
        const startSec = Math.max(0, Math.floor(Number(s?.startSec)));
        const endSec = Math.min(Math.ceil(totalDur), Math.ceil(Number(s?.endSec)));
        if (!allowedLabels.has(label) || !Number.isFinite(startSec) || !Number.isFinite(endSec) || endSec - startSec < 30) {
          return null;
        }
        return { label, startSec, endSec };
      })
      .filter(Boolean)
      .sort((a, b) => a.startSec - b.startSec);

    if (!segments.length) return null;
    const deadZones = (Array.isArray(parsed?.deadZones) ? parsed.deadZones : [])
      .map(d => ({
        kind: String(d?.kind || "break"),
        startSec: Math.max(0, Math.floor(Number(d?.startSec) || 0)),
        endSec: Math.min(Math.ceil(totalDur), Math.ceil(Number(d?.endSec) || 0))
      }))
      .filter(d => d.endSec > d.startSec);

    return { segments, deadZones };
  } catch {
    return null;
  }
}

export async function extractTacticalGameTimeline(video, options = {}) {
  const apiKeys = resolveGeminiApiKeyCandidates(options.apiKey, options.fallbackApiKey);
  const model = options.model || DEFAULT_GEMINI_MODEL;
  const depth = options.depth === "quick" ? "quick" : "full";
  const tacticalBlock = formatBlockPrefix(options?.tacticalContext);

  if (!apiKeys.length) {
    if (options.allowDemo) return buildDemoTacticalTimeline(video);
    throw new Error("GEMINI_API_KEY is not configured. Add your Gemini API key in Settings or .env to extract a live Tactical Game View.");
  }

  const { fileUri, mimeType, isUpload } = resolveVideoPartUri(video);
  const isRealYouTubeId = video.videoId && /^[a-zA-Z0-9_-]{11}$/.test(video.videoId);
  if (!isUpload && !isRealYouTubeId) {
    throw new Error(`Invalid YouTube video ID ("${video.videoId}").`);
  }
  if (!fileUri) {
    throw new Error("Video source URI is missing.");
  }

  async function extractSingleWindow({ label, quarterTag, trustedSegment = false, focusInstructions, count, startOffset, endOffset, windowStartSec = 0, windowEndSec = Infinity }) {
    const prompt = `
${tacticalBlock}You are an Olympic water polo video analyst logging ONLY VISUALLY CONFIRMED key plays in "${video.title}".
SCOPE: ${focusInstructions}

VISUAL-FIRST POSSESSION TIMING RULE (CRITICAL):
- **DO NOT anchor clip start times on when an announcer yells "Goal!" or when the whistle blows.** Announcers react 2-6 seconds late, and the live attacking possession began 10-25 seconds earlier.
- Rely primarily on **visual cues in the frames** — teams crossing half-pool into front court, perimeter ball movement, center entry pass, defender swimming to the ejection corner, shot release, goalie save/block, teams turning for a counterattack, and scoreboard flip / center restart — so both broadcast and no-announcer amateur pool-deck games are extracted accurately.
- Return TWO explicit relative timestamps (in seconds from the START OF THIS CLIP, starting at 0) for every play:
  * "playStartRelSec": seconds from clip start when the **live attacking possession visually begins** (offense crosses half-pool / sets the front-court or 6-on-5 shell / launches the counterattack — typically 8-26s BEFORE the shot or whistle).
  * "outcomeRelSec": seconds from clip start when the **decisive outcome visually happens** (ball enters the goal, goalie blocks/saves, exclusion whistle/swim to ejection box, or turnover occurs).

CRITICAL GROUND-TRUTH RULE (DO NOT HALLUCINATE):
- NEVER invent, guess, or pad plays to hit a number. If you can only visually confirm 3 plays in this window, return ONLY 3 plays.
- ONLY log a play when you see concrete visual evidence in the frames:
  1. GOAL: Ball enters goal AND/OR teams swim back to half-pool for a center restart / scoreboard increments.
  2. 5m PENALTY DRAWN: Players clear outside 5m for a penalty shot -> set "playStartRelSec" 15-26s BEFORE the penalty shot at the start of the live possession that drew the foul, and "outcomeRelSec" at the penalty whistle/shot; label "5m Penalty Drawn -> Goal" (or "Save").
  3. EXCLUSION / 6-ON-5: A defender swims to the ejection corner/box OR offense visibly sets up 6-on-5 (4-2 or 3-3) around the 2m line. Log "Exclusion Drawn (6-on-5)" and/or "6-on-5 Goal" / "6-on-5 Stop".
  4. SAVE / COUNTER: Clear goalie block/save or breakaway counterattack with caps visibly separating down pool.
- NEVER log generic filler like "opening possession battle" or "perimeter steal" unless you clearly see the turnover and transition.
- NEVER LOG BROADCAST REPLAYS / SLOW-MOTION REPLAYS: On televised games, a goal is often re-shown in slow motion 10-45 seconds later. SKIP all slow-mo replays, alternate camera angles, and replay graphics — log ONLY the original LIVE play!
- NEVER log pre-game treading water, warm-ups, halftime breaks, or dead-ball lulls.
- ACCURACY RULE: Only label "Deep M-Drop", "2-4 Drop", or "3-Drop" if you CLEARLY see the flat/point defenders dropped deep onto 2m. Otherwise use "Half-Court Defense".

Output up to ${count} (ONLY confirmed!) chronological key plays sorted by ascending "playStartRelSec" (seconds from the START OF THIS CLIP, starting at 0 — NEVER guess absolute video time; we add the clip start offset automatically!).

Return STRICT COMPACT JSON (no markdown fences):
{
  "plays": [
    {
      "playStartRelSec": 31,
      "outcomeRelSec": 45,
      "quarter": "${quarterTag || "Q1"}",
      "outcome": "Goal | 5m Penalty Drawn -> Goal | 5m Penalty Drawn -> Save | Exclusion Drawn (6-on-5) | 6-on-5 Goal | 6-on-5 Stop | Save / Block | Steal / Counter | Timeout / Special",
      "formation": "6-on-6 Half-Court | 6-on-5 4-2 | 6-on-5 3-3 | Transition 3-on-2 | Transition 2-on-1 | 7-on-6",
      "defenseScheme": "Half-Court Defense | Full Press | Deep M-Drop | 2-4 Drop | 3-Drop | 5-Man Box | Transition Recovery",
      "ballHolder": "O1 | O2 | O3 | O4 | O5 | O6",
      "callout": "1 concise, specific sentence stating cap color (white/dark) and the exact visual event you observed."
    }
  ]
}
`.trim();

    const videoPart = {
      fileData: { fileUri, mimeType },
      videoMetadata: {
        fps: 1.0,
        ...(startOffset ? { startOffset } : {}),
        ...(endOffset ? { endOffset } : {})
      }
    };

    const res = await callGeminiGenerateContent({
      apiKey: apiKeys,
      model,
      tier: "LITE_WORKHORSE",
      projectId: options.projectId,
      payload: {
        contents: [
          {
            role: "user",
            parts: [videoPart, { text: prompt }]
          }
        ],
        generationConfig: {
          responseMimeType: "application/json",
          maxOutputTokens: 8192
        }
      }
    });
    const rawText = (res.data?.candidates?.[0]?.content?.parts?.[0]?.text || "")
      .replace(/```json|```/g, "")
      .trim();
    if (!rawText) throw new Error(`Empty response for ${label}`);
    const parsed = JSON.parse(rawText);
    const rawList = parsed.plays || parsed.keyframes || [];
    const offsetSec = startOffset ? parseInt(startOffset, 10) || 0 : 0;
    const endNum = endOffset ? parseInt(endOffset, 10) || Infinity : Infinity;
    const chunkDur = Number.isFinite(endNum) ? Math.max(60, endNum - offsetSec) : Infinity;
    const resolveClipSec = (rawVal) => {
      if (rawVal === undefined || rawVal === null || !Number.isFinite(Number(rawVal))) return null;
      const val = Math.max(0, Number(rawVal));
      return (offsetSec > 0 && val <= chunkDur + 20) ? offsetSec + val : val;
    };
    const frames = rawList
      .map(kf => {
        // Resolve outcomeSec first (outcomeRelSec -> relSec -> outcomeSec -> tSec)
        let outcomeSec = resolveClipSec(kf.outcomeRelSec);
        if (outcomeSec === null) outcomeSec = resolveClipSec(kf.relSec);
        if (outcomeSec === null) outcomeSec = resolveClipSec(kf.outcomeSec);
        if (outcomeSec === null) outcomeSec = resolveClipSec(kf.tSec ?? 0) ?? 0;

        // Resolve playStartSec (playStartRelSec -> playStartSec) and validate lookback window
        let playStartSec = resolveClipSec(kf.playStartRelSec);
        if (playStartSec === null) playStartSec = resolveClipSec(kf.playStartSec);

        const isPenaltyOrPowerplayGoal = /5m\s*penalty|penalty\s*drawn|6-on-5\s*goal/i.test(String(kf.outcome || ""));
        const defaultLookback = isPenaltyOrPowerplayGoal ? 18 : 14;
        if (
          playStartSec === null ||
          !Number.isFinite(playStartSec) ||
          playStartSec >= outcomeSec - 3 ||
          playStartSec < outcomeSec - 35
        ) {
          playStartSec = Math.max(0, Math.round(outcomeSec - defaultLookback));
        }

        const roundedOutcome = Math.round(outcomeSec);
        const roundedStart = Math.max(0, Math.min(roundedOutcome, Math.round(playStartSec)));
        const clipDurationSec = Math.max(6, Math.min(35, Math.round(roundedOutcome - roundedStart) + 3));

        const geo = buildVerified2DFromPlayMeta(kf, options?.tacticalContext);
        const actions = synthesizeActionsFromPlayMeta(kf, geo);
        const hasWin = Number.isFinite(windowEndSec) && windowEndSec > windowStartSec;
        const edgeDist = hasWin
          ? Math.min(Math.max(0, roundedOutcome - windowStartSec), Math.max(0, windowEndSec - roundedOutcome))
          : 999;
        return {
          playStartSec: roundedStart,
          outcomeSec: roundedOutcome,
          tSec: roundedStart,
          clipDurationSec,
          extractionVersion: 2,
          quarter: normalizeQuarterLabel(kf.quarter || quarterTag, roundedStart, Number(video.durationSec) || 0, { trustedSegment }),
          outcome: String(kf.outcome || "Key Play"),
          formation: String(kf.formation || "6-on-6 Half-Court"),
          defenseScheme: String(kf.defenseScheme || "Half-Court Defense"),
          ballHolder: geo.ballHolder,
          callout: String(kf.callout || ""),
          offense: geo.offense,
          defense: geo.defense,
          actions,
          _edgeDist: edgeDist
        };
      })
      .filter(f => f.callout && !isNonActionPlay(f));
    return { provider: res.provider || "gemini-api", frames };
  }

  let provider = "gemini-api";
  let extractionMeta = { strategy: depth === "quick" ? "quick-single" : "sliding-60s", pass1Fps: 1.0, overlapSec: 60 };
  try {
    let allFrames = [];
    const totalDur = Number(video.durationSec) > 60 ? Number(video.durationSec) : 3600;
    if (depth === "full") {
      const OVERLAP_SEC = 60;
      const MAX_WIN_SEC = 660;
      const structure = totalDur > 720
        ? await mapGameStructureWithGemini(video, { apiKey: apiKeys, model, projectId: options.projectId, totalDur })
        : null;

      const windows = [];
      if (structure && Array.isArray(structure.segments) && structure.segments.length > 0) {
        extractionMeta = {
          strategy: "adaptive-2pass",
          pass1Fps: 0.5,
          pass1bFps: 1.0,
          overlapSec: OVERLAP_SEC,
          segments: structure.segments
        };
        for (const seg of structure.segments) {
          const segDur = seg.endSec - seg.startSec;
          if (segDur <= MAX_WIN_SEC + 90) {
            windows.push({
              label: `${seg.label} (${Math.floor(seg.startSec / 60)}-${Math.floor(seg.endSec / 60)}m)`,
              quarterTag: seg.label,
              trustedSegment: true,
              count: 14,
              startOffset: `${seg.startSec}s`,
              endOffset: `${seg.endSec}s`,
              windowStartSec: seg.startSec,
              windowEndSec: seg.endSec,
              focusInstructions: `Log ONLY visually confirmed plays inside this ${seg.label} period window (${seg.startSec}s to ${seg.endSec}s, duration ${Math.max(1, segDur)}s). Report relative "playStartRelSec" and "outcomeRelSec" in seconds from the start of THIS clip (0 to ${Math.max(1, segDur)}s). Set "quarter" to "${seg.label}".`
            });
          } else {
            const step = MAX_WIN_SEC - OVERLAP_SEC;
            for (let s = seg.startSec; s < seg.endSec - 30; s += step) {
              const e = Math.min(seg.endSec, s + MAX_WIN_SEC);
              windows.push({
                label: `${seg.label} (${Math.floor(s / 60)}-${Math.floor(e / 60)}m)`,
                quarterTag: seg.label,
                trustedSegment: true,
                count: 14,
                startOffset: `${s}s`,
                endOffset: `${e}s`,
                windowStartSec: s,
                windowEndSec: e,
                focusInstructions: `Log ONLY visually confirmed plays inside this ${seg.label} clip window (${s}s to ${e}s, duration ${Math.max(1, e - s)}s). Report relative "playStartRelSec" and "outcomeRelSec" from the start of THIS clip (0 to ${Math.max(1, e - s)}s). Set "quarter" to "${seg.label}".`
              });
              if (e >= seg.endSec) break;
            }
          }
        }
      } else {
        // Fallback: duration-driven sliding windows with 60s overlap (no hardcoded 60m or quarter-slot assumptions)
        const winLen = totalDur <= 720 ? totalDur : MAX_WIN_SEC;
        const step = Math.max(180, winLen - OVERLAP_SEC);
        for (let s = 0; s < totalDur - 15 || windows.length === 0; s += step) {
          const e = Math.min(Math.ceil(totalDur), s + winLen);
          windows.push({
            label: `${Math.floor(s / 60)}-${Math.floor(e / 60)}m`,
            quarterTag: "",
            trustedSegment: false,
            count: 14,
            startOffset: `${s}s`,
            endOffset: `${e}s`,
            windowStartSec: s,
            windowEndSec: e,
            focusInstructions: `Log ONLY visually confirmed plays strictly within this clip window (${s}s to ${e}s of the recording, duration ${Math.max(1, e - s)}s). Skip any warmups, halftime, or timeouts. Read the actual quarter/overtime (Q1, Q2, Q3, Q4, OT1, OT2, SHOOTOUT) visually from scoreboard/play context — do NOT assume quarter from timestamp. Report relative "playStartRelSec" and "outcomeRelSec" from the start of THIS clip (0 to ${Math.max(1, e - s)}s).`
          });
          if (e >= totalDur) break;
        }
      }

      const settled = await Promise.allSettled(windows.map(w => extractSingleWindow(w)));
      for (const s of settled) {
        if (s.status === "fulfilled" && s.value?.frames?.length) {
          provider = s.value.provider || provider;
          allFrames.push(...s.value.frames);
        }
      }
    } else {
      const maxFrames = Math.max(8, Math.min(30, Number(options.maxKeyframes) || 20));
      const single = await extractSingleWindow({
        label: "Highlights",
        quarterTag: "",
        trustedSegment: false,
        count: maxFrames,
        focusInstructions: "Spread evenly across the active gameplay of the entire video, tagging each play with its actual quarter or overtime (Q1, Q2, Q3, Q4, OT1, OT2, SHOOTOUT) and visual playStartRelSec / outcomeRelSec."
      });
      provider = single.provider || provider;
      allFrames = single.frames;
    }

    // Sort chronologically, clamp to real video duration, drop non-action, & edge-aware deduplicate within ±8s on outcomeSec
    const maxAllowedSec = Number(video.durationSec) > 30 ? Number(video.durationSec) - 1 : Infinity;
    allFrames = allFrames
      .filter(kf => !isNonActionPlay(kf) && (kf.outcomeSec ?? kf.tSec) <= maxAllowedSec + 15)
      .map(kf => {
        const clampedOutcome = Math.round(Math.min(Number(kf.outcomeSec ?? kf.tSec ?? 0), maxAllowedSec));
        const clampedStart = Math.round(Math.max(0, Math.min(Number(kf.playStartSec ?? kf.tSec ?? 0), clampedOutcome)));
        return {
          ...kf,
          playStartSec: clampedStart,
          outcomeSec: clampedOutcome,
          tSec: clampedStart,
          clipDurationSec: Math.max(6, Math.min(35, Math.round(clampedOutcome - clampedStart) + 3)),
          extractionVersion: 2
        };
      })
      .sort((a, b) => a.tSec - b.tSec);
    const keyframes = [];
    for (const kf of allFrames) {
      const kfOut = Number(kf.outcomeSec ?? kf.tSec ?? 0);
      const dupIdx = keyframes.findIndex(prev => {
        const prevOut = Number(prev.outcomeSec ?? prev.tSec ?? 0);
        return Math.abs(kfOut - prevOut) <= 8;
      });
      if (dupIdx < 0) {
        keyframes.push(kf);
      } else if (Number(kf._edgeDist || 0) > Number(keyframes[dupIdx]._edgeDist || 0)) {
        // Prefer the copy located further from a chunk boundary edge
        keyframes[dupIdx] = kf;
      }
    }
    const cleanKeyframes = keyframes.map(({ _edgeDist: _e, ...rest }) => rest);

    if (!cleanKeyframes.length) {
      throw new Error(`Gemini (${model}) did not return valid tactical keyframes for "${video.title}".`);
    }

    return {
      videoId: video.videoId,
      youtubeUrl: video.youtubeUrl || "",
      sourceType: isUpload ? "upload" : "youtube",
      title: video.title,
      durationSec: Number(video.durationSec) || null,
      depth,
      aiMode: "live-gemini",
      aiProvider: provider,
      modelUsed: model,
      extractionMeta,
      keyframes: cleanKeyframes
    };
  } catch (err) {
    if (options.allowDemo) {
      const demo = buildDemoTacticalTimeline(video);
      return {
        ...demo,
        liveError: err.message,
        note: `Live Gemini video timeline failed (${err.message}). Showing demo key-play breakdown so you can still scrub & test.`
      };
    }
    throw err;
  }
}

const METRIC_HALF_LINES = {
  leftX: 3.8,
  rightX: 96.2,
  goalLeftX: 43.07,
  goalRightX: 56.93,
  goalY: 6.5,
  line2mY: 17.67,
  line5mY: 34.42,
  line6mY: 40.0
};

const BOARD_HALF_LINES = {
  leftX: 3.8,
  rightX: 96.2,
  goalLeftX: 37.0,
  goalRightX: 63.0,
  goalY: 6.5,
  line2mY: 15.5,
  line5mY: 34.0,
  line6mY: 40.0
};

const METRIC_X_ANCHORS = [
  METRIC_HALF_LINES.leftX,
  METRIC_HALF_LINES.goalLeftX,
  METRIC_HALF_LINES.goalRightX,
  METRIC_HALF_LINES.rightX
];
const BOARD_X_ANCHORS = [
  BOARD_HALF_LINES.leftX,
  BOARD_HALF_LINES.goalLeftX,
  BOARD_HALF_LINES.goalRightX,
  BOARD_HALF_LINES.rightX
];
const METRIC_Y_ANCHORS = [
  METRIC_HALF_LINES.goalY,
  METRIC_HALF_LINES.line2mY,
  METRIC_HALF_LINES.line5mY,
  METRIC_HALF_LINES.line6mY,
  68.0
];
const BOARD_Y_ANCHORS = [
  BOARD_HALF_LINES.goalY,
  BOARD_HALF_LINES.line2mY,
  BOARD_HALF_LINES.line5mY,
  BOARD_HALF_LINES.line6mY,
  68.0
];

function mapPiecewiseLinear(value, src, dst) {
  if (!Number.isFinite(value)) return value;
  if (value <= src[0]) {
    return dst[0] + (value - src[0]);
  }
  for (let i = 0; i < src.length - 1; i += 1) {
    if (value <= src[i + 1] || i === src.length - 2) {
      const span = src[i + 1] - src[i];
      const t = span !== 0 ? (value - src[i]) / span : 0;
      return dst[i] + t * (dst[i + 1] - dst[i]);
    }
  }
  return value;
}

/**
 * Maps real metric half-pool X (20m tank with 3m cage at 43.07..56.93) onto the
 * schematic PoolBoard.tsx half-court X (with visual cage posts at 37..63),
 * keeping goal-post and far-side player horizontal spacing proportional.
 */
export function metricXToBoardX(mx) {
  return mapPiecewiseLinear(mx, METRIC_X_ANCHORS, BOARD_X_ANCHORS);
}

/**
 * Inverse of metricXToBoardX (PoolBoard X -> metric pool X).
 */
export function boardXToMetricX(bx) {
  return mapPiecewiseLinear(bx, BOARD_X_ANCHORS, METRIC_X_ANCHORS);
}

/**
 * Maps real metric half-pool Y (2m at 17.67, 5m at 34.42, 6m at 40.0) onto the
 * schematic PoolBoard.tsx half-court Y (2m at 15.5, 5m at 34.0, 6m at 40.0).
 */
export function metricYToBoardY(my) {
  return mapPiecewiseLinear(my, METRIC_Y_ANCHORS, BOARD_Y_ANCHORS);
}

/**
 * Inverse of metricYToBoardY (PoolBoard Y -> metric pool Y).
 */
export function boardYToMetricY(by) {
  return mapPiecewiseLinear(by, BOARD_Y_ANCHORS, METRIC_Y_ANCHORS);
}

const CANONICAL_HALF_POOL_DST = [
  { x: METRIC_HALF_LINES.leftX, y: METRIC_HALF_LINES.goalY },
  { x: METRIC_HALF_LINES.rightX, y: METRIC_HALF_LINES.goalY },
  { x: METRIC_HALF_LINES.rightX, y: METRIC_HALF_LINES.line6mY },
  { x: METRIC_HALF_LINES.leftX, y: METRIC_HALF_LINES.line6mY }
];

const CANONICAL_FULL_POOL_DST = [
  { x: 4, y: 64 },
  { x: 4, y: 4 },
  { x: 96, y: 4 },
  { x: 96, y: 64 }
];

function solveLinearSystem(A, b) {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]]);
  for (let col = 0; col < n; col++) {
    let pivotRow = col;
    let maxAbs = Math.abs(M[col][col]);
    for (let r = col + 1; r < n; r++) {
      const v = Math.abs(M[r][col]);
      if (v > maxAbs) {
        maxAbs = v;
        pivotRow = r;
      }
    }
    if (!Number.isFinite(maxAbs) || maxAbs < 1e-10) return null;
    if (pivotRow !== col) {
      const tmp = M[col];
      M[col] = M[pivotRow];
      M[pivotRow] = tmp;
    }
    const pivot = M[col][col];
    for (let j = col; j <= n; j++) M[col][j] /= pivot;
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const factor = M[r][col];
      if (Math.abs(factor) < 1e-12) continue;
      for (let j = col; j <= n; j++) {
        M[r][j] -= factor * M[col][j];
      }
    }
  }
  const sol = M.map((row) => row[n]);
  return sol.every(Number.isFinite) ? sol : null;
}

/**
 * Solves a planar 4-point projective homography (srcPts -> dstPts) using 8x8 Gaussian
 * elimination with partial pivoting (centroid-shifted for numerical stability near the horizon).
 * Returns a 9-element row-major 3x3 matrix H, or null if singular/invalid.
 */
export function solveHomographyDLT(srcPts, dstPts) {
  if (!Array.isArray(srcPts) || !Array.isArray(dstPts) || srcPts.length !== 4 || dstPts.length !== 4) {
    return null;
  }
  const src = [];
  const dst = [];
  for (let i = 0; i < 4; i++) {
    const sx = Number(srcPts[i]?.x ?? srcPts[i]?.u);
    const sy = Number(srcPts[i]?.y ?? srcPts[i]?.v);
    const dx = Number(dstPts[i]?.x ?? dstPts[i]?.u);
    const dy = Number(dstPts[i]?.y ?? dstPts[i]?.v);
    if (!Number.isFinite(sx) || !Number.isFinite(sy) || !Number.isFinite(dx) || !Number.isFinite(dy)) {
      return null;
    }
    src.push({ x: sx, y: sy });
    dst.push({ x: dx, y: dy });
  }

  // Shift source points around their centroid so (0, 0) never falls on the projective horizon
  const cx = (src[0].x + src[1].x + src[2].x + src[3].x) * 0.25;
  const cy = (src[0].y + src[1].y + src[2].y + src[3].y) * 0.25;

  const A = [];
  const b = [];
  for (let i = 0; i < 4; i++) {
    const sx = src[i].x - cx;
    const sy = src[i].y - cy;
    const dx = dst[i].x;
    const dy = dst[i].y;
    A.push([sx, sy, 1, 0, 0, 0, -dx * sx, -dx * sy]);
    b.push(dx);
    A.push([0, 0, 0, sx, sy, 1, -dy * sx, -dy * sy]);
    b.push(dy);
  }

  const h = solveLinearSystem(A, b);
  if (!h) return null;

  // Compose H = Hc * T(-cx, -cy)
  let H = [
    h[0],
    h[1],
    h[2] - h[0] * cx - h[1] * cy,
    h[3],
    h[4],
    h[5] - h[3] * cx - h[4] * cy,
    h[6],
    h[7],
    1 - h[6] * cx - h[7] * cy
  ];
  if (!H.every(Number.isFinite)) return null;

  const det =
    H[0] * (H[4] * H[8] - H[5] * H[7]) -
    H[1] * (H[3] * H[8] - H[5] * H[6]) +
    H[2] * (H[3] * H[7] - H[4] * H[6]);
  if (!Number.isFinite(det) || Math.abs(det) < 1e-10) return null;

  if (Math.abs(H[8]) >= 1e-6) {
    const inv = 1 / H[8];
    H = H.map((v) => v * inv);
  }
  return H;
}

/**
 * Applies a 9-element 3x3 homography matrix H to a 2D point ({ x, y } or { u, v }).
 * Returns { x, y } or null if |w| < 1e-6 or inputs are invalid.
 */
export function applyHomography(H, pt) {
  if (!Array.isArray(H) || H.length !== 9 || !pt || typeof pt !== "object") return null;
  const px = Number(pt.x ?? pt.u);
  const py = Number(pt.y ?? pt.v);
  if (!Number.isFinite(px) || !Number.isFinite(py)) return null;
  const w = H[6] * px + H[7] * py + H[8];
  if (!Number.isFinite(w) || Math.abs(w) < 1e-6) return null;
  const x = (H[0] * px + H[1] * py + H[2]) / w;
  const y = (H[3] * px + H[4] * py + H[5]) / w;
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  return { x, y };
}

/**
 * Validates that a court calibration quad has finite normalized [0..1] corners,
 * strict convex non-degenerate quad area, and sane edge spans/orientation.
 */
export function isValidCourtQuad(cal) {
  if (!cal || typeof cal !== "object") return false;
  const readPt = (p) => {
    if (!p || typeof p !== "object") return null;
    const u = Number(p.u ?? p.x);
    const v = Number(p.v ?? p.y);
    if (!Number.isFinite(u) || !Number.isFinite(v)) return null;
    return { u, v };
  };
  const gl = readPt(cal.goalSideLeft);
  const gr = readPt(cal.goalSideRight);
  const sr = readPt(cal.sixRight);
  const sl = readPt(cal.sixLeft);
  if (!gl || !gr || !sr || !sl) return false;

  const pts = [gl, gr, sr, sl];
  if (pts.some((p) => p.u < -0.85 || p.u > 1.85 || p.v < -0.85 || p.v > 1.85)) return false;

  // Strictly convex polygon [goalSideLeft, goalSideRight, sixRight, sixLeft]
  let sign = 0;
  for (let i = 0; i < 4; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % 4];
    const d = pts[(i + 2) % 4];
    const cross = (b.u - a.u) * (d.v - b.v) - (b.v - a.v) * (d.u - b.u);
    if (Math.abs(cross) < 1e-4) return false;
    const s = cross > 0 ? 1 : -1;
    if (sign === 0) sign = s;
    else if (s !== sign) return false;
  }

  const goalSpan = Math.hypot(gr.u - gl.u, gr.v - gl.v);
  const sixSpan = Math.hypot(sr.u - sl.u, sr.v - sl.v);
  const leftSpan = Math.hypot(sl.u - gl.u, sl.v - gl.v);
  const rightSpan = Math.hypot(sr.u - gr.u, sr.v - gr.v);
  if (goalSpan < 0.08 || sixSpan < 0.08 || leftSpan < 0.05 || rightSpan < 0.05) return false;

  let area = 0;
  for (let i = 0; i < 4; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % 4];
    area += a.u * b.v - b.u * a.v;
  }
  return Math.abs(area) * 0.5 >= 0.015;
}

function normalizeProjectedBeatDetections(rawProjected, { courtMode = "half", attackDirection = "right-cage" } = {}) {
  const isFull = normalizeCourtMode(courtMode) === "full";
  const isGoalMouth = (x, y) =>
    isFull
      ? (x <= 10 || x >= 90) && y >= 24 && y <= 44
      : y <= 14 && x >= 34 && x <= 66;
  const gkRef = isFull
    ? { x: attackDirection === "left-cage" ? 6 : 94, y: 34 }
    : { x: 50, y: 7 };
  let bestBall = null;
  const gkCandidates = [];
  const offRaw = [];
  const defRaw = [];

  for (const d of rawProjected) {
    const rawTeam = String(d?.team || "").toLowerCase();
    const rawId = String(d?.id || d?.label || "").toUpperCase().trim();
    if (rawTeam === "ball" || rawId === "BALL") {
      if (!bestBall || (Number(d.confidence) || 0) > (Number(bestBall.confidence) || 0)) {
        bestBall = { ...d, id: "BALL", team: "ball", label: "BALL" };
      }
      continue;
    }
    if (rawTeam === "gk" || rawId === "GK") {
      gkCandidates.push(d);
      continue;
    }
    if (rawTeam === "defense" || rawId.startsWith("X") || rawId.startsWith("D")) {
      defRaw.push({ ...d, rawId, team: "defense" });
    } else {
      offRaw.push({ ...d, rawId, team: "offense" });
    }
  }

  // Pick single GK closest to goal mouth
  let gk = null;
  if (gkCandidates.length > 0) {
    gkCandidates.sort(
      (a, b) =>
        Math.hypot(a.poolX - gkRef.x, a.poolY - gkRef.y) - Math.hypot(b.poolX - gkRef.x, b.poolY - gkRef.y)
    );
    const chosen = gkCandidates[0];
    gk = { ...chosen, id: "GK", team: "gk", label: "GK" };
  }

  // If no explicit GK, promote an unlabeled defense detection inside goal mouth to GK
  const remainingDefRaw = [];
  for (const d of defRaw) {
    const explicitDefMatch = /^X([1-6])$/.exec(d.rawId);
    if (!gk && !explicitDefMatch && isGoalMouth(d.poolX, d.poolY) && (isFull || d.poolY <= 12)) {
      gk = { ...d, id: "GK", team: "gk", label: "GK" };
    } else {
      remainingDefRaw.push(d);
    }
  }

  // Normalize Offense IDs: keep unique valid O1..O7, spatially assign missing/duplicated
  const claimedOff = new Map();
  const unassignedOff = [];
  for (const d of offRaw) {
    const m = /^O([1-7])$/.exec(d.rawId);
    if (m) {
      const id = `O${m[1]}`;
      const existing = claimedOff.get(id);
      if (!existing) {
        claimedOff.set(id, { ...d, id, team: "offense", label: id });
      } else if ((Number(d.confidence) || 0) > (Number(existing.confidence) || 0)) {
        unassignedOff.push(existing);
        claimedOff.set(id, { ...d, id, team: "offense", label: id });
      } else {
        unassignedOff.push(d);
      }
    } else {
      unassignedOff.push(d);
    }
  }

  if (unassignedOff.length > 0) {
    // Assign O6 near 2m center if unclaimed
    if (!claimedOff.has("O6")) {
      let bestCenterIdx = -1;
      let bestCenterDist = Infinity;
      unassignedOff.forEach((d, idx) => {
        if (d.poolY <= 26 && d.poolX >= 30 && d.poolX <= 70) {
          const dist = Math.hypot(d.poolX - 50, d.poolY - 16);
          if (dist < bestCenterDist) {
            bestCenterDist = dist;
            bestCenterIdx = idx;
          }
        }
      });
      if (bestCenterIdx >= 0) {
        const [centerCap] = unassignedOff.splice(bestCenterIdx, 1);
        claimedOff.set("O6", { ...centerCap, id: "O6", team: "offense", label: "O6" });
      }
    }

    // Order remaining perimeter offense caps left-to-right into unclaimed O1..O5 (then O6, O7)
    unassignedOff.sort((a, b) => a.poolX - b.poolX || a.poolY - b.poolY);
    const perimeterOrder = ["O1", "O2", "O3", "O4", "O5", "O6", "O7"];
    for (const d of unassignedOff) {
      const slot = perimeterOrder.find((id) => !claimedOff.has(id));
      if (!slot) break;
      claimedOff.set(slot, { ...d, id: slot, team: "offense", label: slot });
    }
  }

  const offenseList = [...claimedOff.values()].sort(
    (a, b) => Number(a.id.slice(1)) - Number(b.id.slice(1))
  );

  // Normalize Defense IDs: keep unique valid X1..X6, match missing/duplicated to nearest offensive cap
  const claimedDef = new Map();
  const unassignedDef = [];
  for (const d of remainingDefRaw) {
    const m = /^X([1-6])$/.exec(d.rawId);
    if (m) {
      const id = `X${m[1]}`;
      const existing = claimedDef.get(id);
      if (!existing) {
        claimedDef.set(id, { ...d, id, team: "defense", label: id });
      } else if ((Number(d.confidence) || 0) > (Number(existing.confidence) || 0)) {
        unassignedDef.push(existing);
        claimedDef.set(id, { ...d, id, team: "defense", label: id });
      } else {
        unassignedDef.push(d);
      }
    } else {
      unassignedDef.push(d);
    }
  }

  if (unassignedDef.length > 0) {
    const pendingDef = [...unassignedDef];
    // Greedy nearest-offense matching for unclaimed X1..X6 slots
    while (pendingDef.length > 0 && claimedDef.size < 6) {
      let bestPair = null;
      for (let di = 0; di < pendingDef.length; di++) {
        const d = pendingDef[di];
        for (const o of offenseList) {
          const num = Number(o.id.slice(1));
          if (!Number.isInteger(num) || num < 1 || num > 6) continue;
          const xId = `X${num}`;
          if (claimedDef.has(xId)) continue;
          const dist = Math.hypot(d.poolX - o.poolX, d.poolY - o.poolY);
          if (!bestPair || dist < bestPair.dist) {
            bestPair = { di, xId, dist };
          }
        }
      }
      if (bestPair) {
        const [d] = pendingDef.splice(bestPair.di, 1);
        claimedDef.set(bestPair.xId, { ...d, id: bestPair.xId, team: "defense", label: bestPair.xId });
      } else {
        const d = pendingDef.shift();
        const fallbackId = ["X1", "X2", "X3", "X4", "X5", "X6"].find((id) => !claimedDef.has(id));
        if (!fallbackId) break;
        claimedDef.set(fallbackId, { ...d, id: fallbackId, team: "defense", label: fallbackId });
      }
    }
  }

  const defenseList = [...claimedDef.values()].sort(
    (a, b) => Number(a.id.slice(1)) - Number(b.id.slice(1))
  );

  const stripInternal = ({ rawId: _r, ...rest }) => rest;
  const normalized = [
    ...offenseList.map(stripInternal),
    ...defenseList.map(stripInternal),
    ...(gk ? [stripInternal(gk)] : []),
    ...(bestBall ? [stripInternal(bestBall)] : [])
  ];
  return { normalized, offenseList, defenseList, gk, ball: bestBall };
}

/**
 * Projects key-beat UV player/ball detections into canonical half-pool coordinates via
 * 4-point planar DLT homography, reconstructs real offense/defense starting layouts,
 * and derives grounded swim/pass/shot actions across consecutive beats.
 */
export function projectKeyBeatDetectionsToPool(
  keyBeatDetections,
  courtCalibration,
  {
    formation = "6-on-6 Half-Court",
    defenseScheme = "Half-Court Defense",
    ballHolder = "O3",
    courtMode: requestedCourtMode
  } = {}
) {
  const courtMode = normalizeCourtMode(requestedCourtMode ?? courtCalibration?.courtMode);
  const attackDirection = courtCalibration?.attackDirection === "left-cage" ? "left-cage" : "right-cage";
  const template = buildVerified2DFromPlayMeta({
    formation,
    defenseScheme,
    ballHolder,
    courtMode,
    attackDirection
  });
  const rawBeats = Array.isArray(keyBeatDetections) ? keyBeatDetections : [];

  if (!isValidCourtQuad(courtCalibration) || rawBeats.length === 0) {
    return {
      courtMode,
      enrichedBeats: rawBeats,
      offense: template.offense,
      defense: template.defense,
      ballHolder: template.ballHolder,
      derivedActions: [],
      projectedCount: 0,
      usedHomography: false
    };
  }

  const readCorner = (p) => ({
    x: Number(p.u ?? p.x),
    y: Number(p.v ?? p.y)
  });
  let gl = readCorner(courtCalibration.goalSideLeft);
  let gr = readCorner(courtCalibration.goalSideRight);
  let sr = readCorner(courtCalibration.sixRight);
  let sl = readCorner(courtCalibration.sixLeft);

  // Enforce consistent non-mirrored water-plane winding so Left/Near stays oriented consistently
  const crossOrient = (gr.x - gl.x) * (sl.y - gl.y) - (gr.y - gl.y) * (sl.x - gl.x);
  if (crossOrient < 0) {
    [gl, gr] = [gr, gl];
    [sl, sr] = [sr, sl];
  }

  const dstQuad = courtMode === "full" ? CANONICAL_FULL_POOL_DST : CANONICAL_HALF_POOL_DST;
  const H = solveHomographyDLT([gl, gr, sr, sl], dstQuad);
  if (!H) {
    return {
      courtMode,
      enrichedBeats: rawBeats,
      offense: template.offense,
      defense: template.defense,
      ballHolder: template.ballHolder,
      derivedActions: [],
      projectedCount: 0,
      usedHomography: false
    };
  }

  const clampPoolX = (v) => Math.round(Math.max(4, Math.min(96, v)) * 10) / 10;
  const clampPoolY = (v) =>
    courtMode === "full"
      ? Math.round(Math.max(4, Math.min(64, v)) * 10) / 10
      : Math.round(Math.max(4, Math.min(78, v)) * 10) / 10;
  const clampGoalieCoord = (x, y) => {
    if (courtMode === "full") {
      const targetCageX = attackDirection === "left-cage" ? [5, 11] : [89, 95];
      const cx = x < targetCageX[0] || x > targetCageX[1]
        ? Math.max(targetCageX[0], Math.min(targetCageX[1], x))
        : x;
      const cy = y < 24 || y > 44 ? Math.max(26, Math.min(42, y)) : y;
      return { x: Math.round(cx * 10) / 10, y: Math.round(cy * 10) / 10 };
    }
    const cx = x < 30 || x > 70 ? Math.max(39, Math.min(61, x)) : x;
    const cy = y < 4 || y > 20 ? Math.max(5.5, Math.min(12.5, y)) : y;
    return { x: Math.round(cx * 10) / 10, y: Math.round(cy * 10) / 10 };
  };
  const isGoalMouth = (x, y) =>
    courtMode === "full"
      ? (x <= 10 || x >= 90) && y >= 24 && y <= 44
      : y <= 14 && x >= 34 && x <= 66;

  // Sort beats chronologically while preserving relative order on equal timestamps
  const orderedBeats = rawBeats
    .map((beat, idx) => ({ beat, idx }))
    .sort((a, b) => (Number(a.beat?.timestampSec) || 0) - (Number(b.beat?.timestampSec) || 0) || a.idx - b.idx)
    .map((x) => x.beat);

  const enrichedBeats = [];
  for (const beat of orderedBeats) {
    const dets = Array.isArray(beat?.detections) ? beat.detections : [];
    const projectedRaw = [];
    for (const d of dets) {
      const u = Number(d?.u ?? d?.x);
      const v = Number(d?.v ?? d?.y);
      if (!Number.isFinite(u) || !Number.isFinite(v)) continue;
      const mapped = applyHomography(H, { x: u, y: v });
      if (!mapped) continue;
      const boardX = courtMode === "full" ? mapped.x : metricXToBoardX(mapped.x);
      const boardY = courtMode === "full" ? mapped.y : metricYToBoardY(mapped.y);
      let poolX = clampPoolX(boardX);
      let poolY = clampPoolY(boardY);
      const rawTeam = String(d?.team || "").toLowerCase();
      const rawId = String(d?.id || d?.label || "").toUpperCase().trim();
      if (rawTeam === "gk" || rawId === "GK") {
        const clampedGk = clampGoalieCoord(poolX, poolY);
        poolX = clampedGk.x;
        poolY = clampedGk.y;
      }
      projectedRaw.push({
        ...d,
        u: Math.round(u * 1000) / 1000,
        v: Math.round(v * 1000) / 1000,
        poolX,
        poolY
      });
    }

    const { normalized, offenseList, gk, ball } = normalizeProjectedBeatDetections(projectedRaw, {
      courtMode,
      attackDirection
    });

    // Resolve ballCarrierId for this beat
    const rawCarrier = String(beat?.ballCarrierId || "").toUpperCase().trim();
    let resolvedCarrier =
      /^(O[1-7]|GK|IN_FLIGHT)$/.test(rawCarrier) ? rawCarrier : "";
    if (!resolvedCarrier && ball) {
      if (isGoalMouth(ball.poolX, ball.poolY)) {
        if (gk && Math.hypot(gk.poolX - ball.poolX, gk.poolY - ball.poolY) <= 10) {
          resolvedCarrier = "GK";
        } else {
          resolvedCarrier = "IN_FLIGHT";
        }
      } else {
        let bestCap = null;
        let bestDist = Infinity;
        for (const c of [...offenseList, ...(gk ? [gk] : [])]) {
          const dist = Math.hypot(c.poolX - ball.poolX, c.poolY - ball.poolY);
          if (dist < bestDist) {
            bestDist = dist;
            bestCap = c;
          }
        }
        resolvedCarrier = bestCap && bestDist <= 14 ? bestCap.id : "IN_FLIGHT";
      }
    }

    enrichedBeats.push({
      ...beat,
      timestampSec: Number(beat?.timestampSec) || 0,
      beatLabel: normalizeBeatLabel(beat?.beatLabel, "Beat"),
      ...(resolvedCarrier ? { ballCarrierId: resolvedCarrier } : {}),
      detections: normalized
    });
  }

  // Pick first beat with at least one projected player (offense/defense/gk) as setup frame
  const setupBeat = enrichedBeats.find((b) =>
    b.detections.some((d) => d.team === "offense" || d.team === "defense" || d.team === "gk")
  );
  if (!setupBeat) {
    return {
      courtMode,
      enrichedBeats,
      offense: template.offense,
      defense: template.defense,
      ballHolder: template.ballHolder,
      derivedActions: [],
      projectedCount: 0,
      usedHomography: false
    };
  }

  const setupOffMap = new Map();
  const setupDefMap = new Map();
  let setupPlayerCount = 0;

  for (const d of setupBeat.detections) {
    if (d.team === "offense") {
      setupPlayerCount += 1;
      setupOffMap.set(d.id, {
        id: d.id,
        num: d.id.replace(/\D/g, "") || d.id,
        x: d.poolX,
        y: d.poolY
      });
    } else if (d.team === "defense") {
      setupPlayerCount += 1;
      setupDefMap.set(d.id, {
        id: d.id,
        num: d.id,
        x: d.poolX,
        y: d.poolY
      });
    } else if (d.team === "gk") {
      setupPlayerCount += 1;
    }
  }

  // Blend missing off-camera caps from template ONLY for IDs absent in Setup frame
  for (const tOff of template.offense) {
    if (!setupOffMap.has(tOff.id)) {
      setupOffMap.set(tOff.id, { ...tOff });
    }
  }
  for (const tDef of template.defense) {
    if (!setupDefMap.has(tDef.id)) {
      setupDefMap.set(tDef.id, { ...tDef });
    }
  }

  const offense = [...setupOffMap.values()].sort(
    (a, b) => Number(String(a.id).replace(/\D/g, "")) - Number(String(b.id).replace(/\D/g, ""))
  );
  const defense = [...setupDefMap.values()].sort(
    (a, b) => Number(String(a.id).replace(/\D/g, "")) - Number(String(b.id).replace(/\D/g, ""))
  );

  // Determine starting ballHolder
  let resolvedBallHolder = "";
  if (setupBeat.ballCarrierId && offense.some((p) => p.id === setupBeat.ballCarrierId)) {
    resolvedBallHolder = setupBeat.ballCarrierId;
  } else {
    const reqHolder = String(ballHolder || "").toUpperCase().trim();
    if (offense.some((p) => p.id === reqHolder)) {
      resolvedBallHolder = reqHolder;
    } else {
      const setupBall = setupBeat.detections.find((d) => d.team === "ball");
      if (setupBall && offense.length > 0) {
        let best = offense[0];
        let bestDist = Infinity;
        for (const p of offense) {
          const dist = Math.hypot(p.x - setupBall.poolX, p.y - setupBall.poolY);
          if (dist < bestDist) {
            bestDist = dist;
            best = p;
          }
        }
        resolvedBallHolder = best.id;
      } else {
        resolvedBallHolder = offense[0]?.id || template.ballHolder;
      }
    }
  }

  // Derive grounded swim, pass, and shot actions across consecutive beats
  const derivedActions = [];
  const lastKnownPos = new Map();
  for (const p of [...offense, ...defense]) {
    lastKnownPos.set(p.id, { x: p.x, y: p.y });
  }
  const setupGk = setupBeat.detections.find((d) => d.team === "gk");
  const defaultGk =
    courtMode === "full"
      ? { x: attackDirection === "left-cage" ? 6 : 94, y: 34 }
      : { x: 50, y: 9.5 };
  lastKnownPos.set("GK", setupGk ? { x: setupGk.poolX, y: setupGk.poolY } : defaultGk);

  let lastOffenseCarrier = resolvedBallHolder;
  let nextBeatNum = 1;
  let actionSeq = 1;

  const isOffenseId = (id) => /^O[1-7]$/.test(String(id || ""));

  for (let i = 1; i < enrichedBeats.length; i++) {
    const prev = enrichedBeats[i - 1];
    const curr = enrichedBeats[i];
    const prevMap = new Map(prev.detections.map((d) => [d.id, d]));
    const currMap = new Map(curr.detections.map((d) => [d.id, d]));

    let emittedThisStep = false;
    const stepBeat = nextBeatNum;

    // 1. Swim drives: cap moves >= 6 pool units between consecutive beats
    for (const [id, currDet] of currMap.entries()) {
      if (currDet.team === "ball") continue;
      const prevDet = prevMap.get(id);
      if (!prevDet) continue;
      const dist = Math.hypot(currDet.poolX - prevDet.poolX, currDet.poolY - prevDet.poolY);
      if (dist >= 6) {
        derivedActions.push({
          id: `proj-m-${actionSeq++}`,
          beat: stepBeat,
          type: "swim",
          kind: "swim",
          actorId: id,
          fromId: id,
          toX: currDet.poolX,
          toY: currDet.poolY,
          passType: "drive",
          points: [
            { x: prevDet.poolX, y: prevDet.poolY },
            { x: currDet.poolX, y: currDet.poolY }
          ]
        });
        emittedThisStep = true;
      }
    }

    // 2. Ball pass: ballCarrierId transitions between offense teammates across consecutive beats
    const prevCarrier = isOffenseId(prev.ballCarrierId) ? prev.ballCarrierId : lastOffenseCarrier;
    const currCarrier = isOffenseId(curr.ballCarrierId) ? curr.ballCarrierId : "";

    const prevBall = prevMap.get("BALL");
    const currBall = currMap.get("BALL");
    const ballInGoalMouth = Boolean(currBall && isGoalMouth(currBall.poolX, currBall.poolY));
    const wasInGoalMouth = Boolean(prevBall && isGoalMouth(prevBall.poolX, prevBall.poolY));

    if (prevCarrier && currCarrier && prevCarrier !== currCarrier) {
      const fromDet = prevMap.get(prevCarrier) || currMap.get(prevCarrier);
      const toDet = currMap.get(currCarrier) || prevMap.get(currCarrier);
      const fromPt = fromDet
        ? { x: fromDet.poolX, y: fromDet.poolY }
        : lastKnownPos.get(prevCarrier) || { x: 50, y: 36 };
      const toPt = toDet
        ? { x: toDet.poolX, y: toDet.poolY }
        : lastKnownPos.get(currCarrier) || { x: 50, y: 24 };
      const passType =
        courtMode === "full"
          ? ((toPt.x <= 15 || toPt.x >= 85) && toPt.y >= 22 && toPt.y <= 46
              ? "wet"
              : Math.hypot(toPt.x - fromPt.x, toPt.y - fromPt.y) >= 34
              ? "skip"
              : "dry")
          : currCarrier === "O6" || (toPt.y <= 20 && toPt.x >= 32 && toPt.x <= 68)
          ? "wet"
          : Math.abs(toPt.x - fromPt.x) >= 38
          ? "skip"
          : "dry";

      derivedActions.push({
        id: `proj-p-${actionSeq++}`,
        beat: stepBeat,
        type: "pass",
        kind: "pass",
        actorId: prevCarrier,
        fromId: prevCarrier,
        toId: currCarrier,
        toX: toPt.x,
        toY: toPt.y,
        passType,
        points: [fromPt, toPt]
      });
      lastOffenseCarrier = currCarrier;
      emittedThisStep = true;
    } else if (currCarrier) {
      lastOffenseCarrier = currCarrier;
    }

    // 3. Shot: ball travels into goal mouth (y <= 14, 34 <= x <= 66)
    if (ballInGoalMouth && !wasInGoalMouth) {
      const shooterId = lastOffenseCarrier || resolvedBallHolder || offense[0]?.id || "O3";
      const shooterDet = currMap.get(shooterId) || prevMap.get(shooterId);
      const fromPt = shooterDet
        ? { x: shooterDet.poolX, y: shooterDet.poolY }
        : lastKnownPos.get(shooterId) || { x: 50, y: 34 };
      const shotBeat = prevCarrier && currCarrier && prevCarrier !== currCarrier ? stepBeat + 1 : stepBeat;
      derivedActions.push({
        id: `proj-s-${actionSeq++}`,
        beat: shotBeat,
        type: "shot",
        kind: "shot",
        actorId: shooterId,
        fromId: shooterId,
        toId: "GOAL",
        toX: currBall.poolX,
        toY: currBall.poolY,
        passType: "shot",
        points: [fromPt, { x: currBall.poolX, y: currBall.poolY }]
      });
      if (shotBeat > stepBeat) nextBeatNum = shotBeat;
      emittedThisStep = true;
    }

    // Update lastKnownPos with all caps seen in curr
    for (const [id, currDet] of currMap.entries()) {
      if (currDet.team === "ball") continue;
      lastKnownPos.set(id, { x: currDet.poolX, y: currDet.poolY });
    }

    if (emittedThisStep) {
      nextBeatNum += 1;
    }
  }

  return {
    courtMode,
    enrichedBeats,
    offense,
    defense,
    ballHolder: resolvedBallHolder,
    derivedActions,
    projectedCount: setupPlayerCount,
    usedHomography: true
  };
}

/**
 * Resolves the highest-priority valid saved court calibration for a video
 * (explicit override -> manual coach view -> video metadata -> prior Pass-2 keyframe -> non-preset AI trace view/frame).
 */
export function resolveSavedCourtCalibration({ overrideCal = null, video = null, keyframes = null, traceEntry = null } = {}) {
  const trySanitize = (raw, dirHint, modeHint) => {
    if (!raw || typeof raw !== "object") return null;
    const corners = raw.corners && typeof raw.corners === "object" ? raw.corners : raw;
    return sanitizeCourtCalibration(corners, raw.attackDirection || dirHint, raw.courtMode ?? modeHint);
  };

  const fromOverride = trySanitize(overrideCal, overrideCal?.attackDirection, overrideCal?.courtMode);
  if (fromOverride) return fromOverride;

  const views = Array.isArray(traceEntry?.views) ? traceEntry.views : [];
  const manualViews = views
    .filter((v) => v && v.source === "manual" && !v.cornersFromPreset && v.corners)
    .sort((a, b) => (Number(b.createdAt) || 0) - (Number(a.createdAt) || 0));
  for (const v of manualViews) {
    const cal = trySanitize(v, v.attackDirection, v.courtMode);
    if (cal) return cal;
  }

  const fromVideo = trySanitize(video?.courtCalibration, video?.courtCalibration?.attackDirection, video?.courtCalibration?.courtMode);
  if (fromVideo) return fromVideo;

  const kfs = Array.isArray(keyframes) ? keyframes : [];
  for (let i = kfs.length - 1; i >= 0; i--) {
    const cal = trySanitize(kfs[i]?.courtCalibration, kfs[i]?.courtCalibration?.attackDirection, kfs[i]?.courtCalibration?.courtMode);
    if (cal) return cal;
  }

  const aiViews = views
    .filter((v) => v && !v.cornersFromPreset && v.corners)
    .sort((a, b) => (Number(b.createdAt) || 0) - (Number(a.createdAt) || 0));
  for (const v of aiViews) {
    const cal = trySanitize(v, v.attackDirection, v.courtMode);
    if (cal) return cal;
  }

  const frames = Array.isArray(traceEntry?.frames) ? traceEntry.frames : [];
  const validFrames = frames
    .filter((f) => f && !f.cornersFromPreset && f.corners)
    .sort((a, b) => (Number(b.createdAt) || 0) - (Number(a.createdAt) || 0));
  for (const f of validFrames) {
    const cal = trySanitize(f, f.attackDirection, f.courtMode);
    if (cal) return cal;
  }

  return null;
}

/**
 * Helper to validate & normalize court corners + player/ball detections (shared by Pass-2 unified extractor and Trace frame detector).
 */
function sanitizeCourtCalibration(cIn, attackDirRaw, courtModeRaw) {
  const clampUV = (n, fallback) => {
    let v = Number(n);
    if (!Number.isFinite(v)) return fallback;
    if (v > 2.0 && v <= 1000) v = v / 1000;
    return Math.round(Math.max(-0.85, Math.min(1.85, v)) * 1000) / 1000;
  };
  const attackDirection = attackDirRaw === "right-cage" ? "right-cage" : "left-cage";
  const courtMode = normalizeCourtMode(cIn?.courtMode ?? courtModeRaw);
  const presetCorners = attackDirection === "right-cage"
    ? {
        goalSideLeft: { u: 0.68, v: 0.24 },
        goalSideRight: { u: 0.94, v: 0.58 },
        sixLeft: { u: 0.22, v: 0.28 },
        sixRight: { u: 0.42, v: 0.72 }
      }
    : {
        goalSideLeft: { u: 0.06, v: 0.58 },
        goalSideRight: { u: 0.32, v: 0.24 },
        sixLeft: { u: 0.58, v: 0.72 },
        sixRight: { u: 0.78, v: 0.28 }
      };

  const hasAll = cIn && cIn.goalSideLeft && cIn.goalSideRight && cIn.sixLeft && cIn.sixRight;
  if (!hasAll) return null;
  const candidate = {
    goalSideLeft: {
      u: clampUV(cIn.goalSideLeft?.u ?? cIn.goalSideLeft?.x, presetCorners.goalSideLeft.u),
      v: clampUV(cIn.goalSideLeft?.v ?? cIn.goalSideLeft?.y, presetCorners.goalSideLeft.v)
    },
    goalSideRight: {
      u: clampUV(cIn.goalSideRight?.u ?? cIn.goalSideRight?.x, presetCorners.goalSideRight.u),
      v: clampUV(cIn.goalSideRight?.v ?? cIn.goalSideRight?.y, presetCorners.goalSideRight.v)
    },
    sixLeft: {
      u: clampUV(cIn.sixLeft?.u ?? cIn.sixLeft?.x, presetCorners.sixLeft.u),
      v: clampUV(cIn.sixLeft?.v ?? cIn.sixLeft?.y, presetCorners.sixLeft.v)
    },
    sixRight: {
      u: clampUV(cIn.sixRight?.u ?? cIn.sixRight?.x, presetCorners.sixRight.u),
      v: clampUV(cIn.sixRight?.v ?? cIn.sixRight?.y, presetCorners.sixRight.v)
    }
  };
  if (!isValidCourtQuad(candidate)) return null;
  return { attackDirection, courtMode, ...candidate };
}

function sanitizeDetectedPins(rawList, maxField = 6) {
  const clampUV = (n, fallback) => {
    let v = Number(n);
    if (!Number.isFinite(v)) return fallback;
    if (v > 1.5 && v <= 1000) v = v / 1000;
    return Math.round(Math.max(0.02, Math.min(0.98, v)) * 1000) / 1000;
  };
  const usedOffIds = new Set();
  const usedDefIds = new Set();
  let seenGk = false;
  let seenBall = false;
  const detections = [];

  for (const d of (Array.isArray(rawList) ? rawList : []).slice(0, 24)) {
    const rawTeam = String(d?.team || "").toLowerCase();
    const rawId = String(d?.id || d?.label || "").toUpperCase().trim();
    let team = "offense";
    if (rawTeam === "ball" || rawId === "BALL") team = "ball";
    else if (rawTeam === "gk" || rawId === "GK") team = "gk";
    else if (rawTeam === "defense" || rawId.startsWith("X") || rawId.startsWith("D")) team = "defense";

    const rawBox = Array.isArray(d?.bbox) && d.bbox.length === 4 ? d.bbox.map(Number) : null;
    const validBox = rawBox && rawBox.every(n => Number.isFinite(n))
      ? rawBox.map(n => Math.round(Math.max(0, Math.min(1, n)) * 1000) / 1000)
      : null;

    const uFallback = validBox ? (validBox[1] + validBox[3]) / 2 : 0.5;
    const vFallback = validBox ? (validBox[0] + validBox[2]) / 2 : 0.5;
    const u = clampUV(d?.u, uFallback);
    const v = clampUV(d?.v, vFallback);
    const confidence = Math.max(0, Math.min(1, Number(d?.confidence) || 0.78));

    if (team === "ball") {
      if (seenBall) continue;
      seenBall = true;
      detections.push({ id: "BALL", team: "ball", label: "BALL", u, v, ...(validBox ? { bbox: validBox } : {}), confidence });
      continue;
    }
    if (team === "gk") {
      if (seenGk) continue;
      seenGk = true;
      detections.push({ id: "GK", team: "gk", label: "GK", u, v, ...(validBox ? { bbox: validBox } : {}), confidence });
      continue;
    }

    const prefix = team === "defense" ? "X" : "O";
    const used = team === "defense" ? usedDefIds : usedOffIds;
    if (used.size >= maxField) continue;

    const reqNum = Number(rawId.replace(/\D/g, ""));
    let assignedNum = Number.isInteger(reqNum) && reqNum >= 1 && reqNum <= maxField && !used.has(`${prefix}${reqNum}`)
      ? reqNum
      : 0;
    if (!assignedNum) {
      for (let n = 1; n <= maxField; n++) {
        if (!used.has(`${prefix}${n}`)) {
          assignedNum = n;
          break;
        }
      }
    }
    if (!assignedNum) continue;
    const id = `${prefix}${assignedNum}`;
    used.add(id);
    detections.push({ id, team, label: id, u, v, ...(validBox ? { bbox: validBox } : {}), confidence });
  }
  return detections;
}

/**
 * Pass-2 Visual-First High-FPS Possession Extractor -> Planar Homography Projected 2D Whiteboard Play
 * + Court Homography + Dense 4-6 Beat Player/Ball Detections.
 */
export async function deepAnalyzePlayClip(
  video,
  {
    tSec,
    outcomeSec,
    playStartSec,
    startSec: explicitStartSec,
    endSec: explicitEndSec,
    fps: requestedFps,
    savedCourtCalibration = null,
    tacticalContext = null,
    apiKey = "",
    fallbackApiKey = "",
    projectId = "",
    model = DEFAULT_GEMINI_MODEL
  } = {}
) {
  const apiKeys = resolveGeminiApiKeyCandidates(apiKey, fallbackApiKey);
  if (!apiKeys.length) throw new Error("GEMINI_API_KEY is not configured.");
  const { fileUri, mimeType } = resolveVideoPartUri(video);
  if (!fileUri) throw new Error("Video source URI is missing.");

  const hasExplicitBounds =
    Number.isFinite(Number(explicitStartSec)) &&
    Number.isFinite(Number(explicitEndSec)) &&
    Number(explicitEndSec) > Number(explicitStartSec);
  const hasPlayWindow =
    Number.isFinite(Number(playStartSec)) &&
    Number(playStartSec) >= 0 &&
    Number.isFinite(Number(outcomeSec)) &&
    Number(outcomeSec) > Number(playStartSec);

  const anchorSec = Number.isFinite(Number(outcomeSec)) && Number(outcomeSec) > 0
    ? Number(outcomeSec)
    : (Number.isFinite(Number(playStartSec)) && Number(playStartSec) >= 0
      ? Number(playStartSec) + 14
      : Math.max(4, Number(tSec) || 10));

  const startSec = hasExplicitBounds
    ? Math.max(0, Math.floor(Number(explicitStartSec)))
    : hasPlayWindow
    ? Math.max(0, Math.floor(Number(playStartSec) - 2))
    : Math.max(0, Math.floor(anchorSec - 32));
  const endSec = hasExplicitBounds
    ? Math.min(startSec + 45, Math.ceil(Number(explicitEndSec)))
    : hasPlayWindow
    ? Math.min(startSec + 26, Math.ceil(Number(outcomeSec) + 3))
    : Math.ceil(anchorSec + 4);

  const defaultPlayStartExample = hasPlayWindow
    ? Math.max(startSec, Math.min(endSec - 3, Math.round(Number(playStartSec))))
    : Math.max(startSec, Math.round(anchorSec - 14));
  const defaultOutcomeExample = hasPlayWindow
    ? Math.min(endSec, Math.max(defaultPlayStartExample + 3, Math.round(Number(outcomeSec))))
    : Math.min(endSec, Math.max(defaultPlayStartExample + 3, Math.round(anchorSec)));
  const targetFps = Math.min(5, Math.max(1.5, Number(requestedFps) || 3.0));

  const priorCal = sanitizeCourtCalibration(
    savedCourtCalibration,
    savedCourtCalibration?.attackDirection,
    savedCourtCalibration?.courtMode
  );
  const priorCalBlock = priorCal
    ? `
SAVED CAMERA COURT CALIBRATION PRIOR (verify against the frames and refine if the camera panned/zoomed or switched ends):
${JSON.stringify(priorCal)}
`
    : "";

  const tacticalBlock = formatBlockPrefix(tacticalContext);
  const maxField = getMaxFieldCapsForContext(tacticalContext);
  const prompt = `
${tacticalBlock}You are an Olympic water polo video vision analyst extracting real visual player tracking and tactical sequences from this high-FPS clip (${startSec}s to ${endSec}s) of "${video.title || "Match Film"}".

STRICT VISUAL-FIRST EXTRACTION RULE (MANDATORY):
- DO NOT rely on announcer commentary or audio for player locations, pass order, ball carrier, or formation — extract directly from the VISUAL FRAMES (colored caps in the water, yellow ball, lane line / 2m / 5m / 6m markers, and goal cage).
- Broadcast announcers react 2-6 seconds late and often omit setup passes or misidentify wings. Trust ONLY what you visibly observe on the water surface.
- Return BOTH exact absolute timestamps (strictly ${startSec} <= playStartSec < outcomeSec <= ${endSec}):
  * "playStartSec": exact absolute second within [${startSec}, ${endSec}] when the live attacking possession visibly starts.
  * "outcomeSec": exact absolute second within [${startSec}, ${endSec}] when the goal/save/exclusion/penalty whistle visibly occurs.
${priorCalBlock}
VISUAL EXTRACTION REQUIREMENTS (watch ALL frames carefully, do NOT guess):
1. COURT MODE & HOMOGRAPHY ("courtMode" + "courtCalibration"):
   - Set "courtMode" to "full" whenever the possession or counter-attack spans beyond the 6m perimeter across the half-tank line toward the far cage (or cage-to-cage transition). Otherwise set "courtMode" to "half".
   - Determine which cage offense is visibly attacking ("left-cage" or "right-cage").
   - When "courtMode" is "full", use horizontal full-tank 2D board coordinates: x: 4..96 (Left Cage at x=4 <-> HALF at x=50 <-> Right Cage at x=96) and y: 4..64 (Far Sideline y=4 <-> Near Sideline y=64), and return the 4 full-tank corners in "courtCalibration" (goalSideLeft = Left Goal x Near Sideline, goalSideRight = Left Goal x Far Sideline, sixLeft = Right Goal x Near Sideline, sixRight = Right Goal x Far Sideline).
   - When "courtMode" is "half", return the 4 half-court water-surface corners in normalized 16:9 UV coordinates (u=0 left, u=1 right, v=0 top, v=1 bottom) from OFFENSE'S perspective facing the cage:
     * "goalSideLeft": goal line x offense's LEFT sideline
     * "goalSideRight": goal line x offense's RIGHT sideline
     * "sixLeft": 6m line x offense's LEFT sideline
     * "sixRight": 6m line x offense's RIGHT sideline
   - IMPORTANT PERSPECTIVE RULE: When a broadcast camera is zoomed in on the attacking half and the near sideline or 6m corner extends beyond the frame edge, EXTRAPOLATE those near corners cleanly outside [0..1] (within [-0.85..1.85], e.g. v: 1.08 or u: -0.15) instead of pulling the near boundary inward into the middle of the water, so far-side and near-side player spacing stays true.
2. DENSE CHRONOLOGICAL KEY-BEAT PLAYER TRACKING ("keyBeatDetections"):
   - Extract 4 to 6 chronological snapshots across the possession.
   - CRITICAL: In EACH snapshot, detect EVERY visible cap in the pool water (typically 6 to 13 detections per beat: all visible offense caps "O1".."O${maxField}", all visible defense caps "X1".."X${maxField}", goalie "GK" inside the cage mouth, and the yellow "BALL") — NEVER emit only the ball carrier!
   - For EACH snapshot, provide:
     * "timestampSec": exact second inside [${startSec}, ${endSec}]
     * "beatLabel": crisp, short broadcast-style tactical label (2-4 words max, e.g., "Setup", "GK Outlet Pass", "Lead Counter Pass", "Weak-Side Drive", "Cross-Cage Finish")
     * "ballCarrierId": exact visible cap holding the yellow ball ("O1".."O${maxField}" | "GK" | "IN_FLIGHT")
     * "detections": every visible offense cap ("O1".."O${maxField}"), defense cap ("X1".."X${maxField}"), goalie ("GK"), and the yellow "BALL" with normalized image coordinates (u, v), optional bbox [ymin, xmin, ymax, xmax], and confidence.
   - Map Left Wing (O1) / Left Flat (O2) / Point (O3) / Right Flat (O4) / Right Wing (O5) / Center (O6) consistently across ALL beats from offense's perspective facing the cage.
3. GROUNDED TACTICAL SEQUENCE ("playSequence") & PLAY-BY-PLAY CUES ("stepDescriptions"):
   - Every pass, drive, and shot in "playSequence" MUST match the actual visual ball-carrier transfers and swimmer movements seen across "keyBeatDetections".
   - Emit "stepDescriptions": an array of concise 1-sentence broadcast play-by-play cues per beat matching "playSequence" (for the voice play-by-play engine), alongside "description" / "verifiedCallout".
   - IMPORTANT FOR 5m PENALTIES: If a 5m penalty shot occurs, diagram the LIVE PLAY RIGHT BEFORE THE WHISTLE that DREW the 5m penalty and label verifiedOutcome "5m Penalty Drawn -> Goal" (or "Save").
   - IMPORTANT FOR 6-ON-5 EXCLUSIONS: Show the sequence that drew or executed the man-up.
   - Identify TRUE quarter ("Q1"|"Q2"|"Q3"|"Q4"|"OT1"|"OT2"|"SHOOTOUT"), TRUE live formation, and TRUE defense scheme from the visual frames/scoreboard.

Return STRICT JSON (no markdown fences):
{
  "attackDirection": "left-cage | right-cage",
  "courtMode": "half | full",
  "quarter": "Q1",
  "playStartSec": ${defaultPlayStartExample},
  "outcomeSec": ${defaultOutcomeExample},
  "verifiedFormation": "6-on-5 4-2 | 6-on-5 3-3 | 6-on-6 Half-Court | Transition 3-on-2 | Transition 2-on-1 | 7-on-6",
  "verifiedDefenseScheme": "Full Press | Deep M-Drop | 2-4 Drop | 3-Drop | 5-Man Box | Half-Court Defense | Transition Recovery",
  "verifiedOutcome": "Goal | 5m Penalty Drawn -> Goal | 5m Penalty Drawn -> Save | Exclusion Drawn (6-on-5) | 6-on-5 Goal | 6-on-5 Stop | Save / Block | Steal / Counter | Key Play",
  "offenseCapColor": "white | dark",
  "ballHolder": "O1 | O2 | O3 | O4 | O5 | O6",
  "description": "1-2 accurate broadcast play-by-play sentences describing what visibly happened.",
  "verifiedCallout": "1-2 accurate coaching sentences describing what visibly happened.",
  "stepDescriptions": [
    "Concise 1-sentence play-by-play cue for beat 1."
  ],
  "confidence": "high | medium | low",
  "playSequence": [
    { "beat": 1, "kind": "pass | move | shot", "from": "O1..O6 | X1..X6 | GK", "to": "O1..O6 | GOAL", "toX": 50, "toY": 24, "passType": "dry | wet | skip | lob | shot | drive | swim" }
  ],
  "courtCalibration": {
    "attackDirection": "left-cage | right-cage",
    "courtMode": "half | full",
    "goalSideLeft": { "u": 0.06, "v": 0.58 },
    "goalSideRight": { "u": 0.32, "v": 0.24 },
    "sixLeft": { "u": 0.58, "v": 0.72 },
    "sixRight": { "u": 0.78, "v": 0.28 }
  },
  "keyBeatDetections": [
    {
      "timestampSec": ${defaultPlayStartExample},
      "beatLabel": "Setup",
      "ballCarrierId": "O3",
      "detections": [
        { "id": "O1", "team": "offense", "u": 0.40, "v": 0.34, "confidence": 0.90 },
        { "id": "O3", "team": "offense", "u": 0.54, "v": 0.48, "bbox": [0.45, 0.52, 0.51, 0.56], "confidence": 0.92 },
        { "id": "O5", "team": "offense", "u": 0.62, "v": 0.64, "confidence": 0.89 },
        { "id": "X1", "team": "defense", "u": 0.34, "v": 0.37, "confidence": 0.86 },
        { "id": "X3", "team": "defense", "u": 0.46, "v": 0.47, "confidence": 0.88 },
        { "id": "GK", "team": "gk", "u": 0.22, "v": 0.41, "confidence": 0.91 },
        { "id": "BALL", "team": "ball", "u": 0.55, "v": 0.47, "confidence": 0.90 }
      ]
    }
  ]
}
`.trim();

  let fpsUsed = targetFps;
  const targetModel = model || DEFAULT_GEMINI_MODEL;
  let res;
  try {
    res = await callGeminiGenerateContent({
      apiKey: apiKeys,
      model: targetModel,
      tier: "VISION_TACTICAL",
      projectId,
      payload: {
        contents: [
          {
            role: "user",
            parts: [
              {
                fileData: { fileUri, mimeType },
                videoMetadata: { startOffset: `${startSec}s`, endOffset: `${endSec}s`, fps: targetFps }
              },
              { text: prompt }
            ]
          }
        ],
        generationConfig: {
          responseMimeType: "application/json",
          maxOutputTokens: 12288
        }
      }
    });
  } catch (err) {
    if (targetFps > 2.0) {
      fpsUsed = 2.0;
      res = await callGeminiGenerateContent({
        apiKey: apiKeys,
        model: targetModel,
        tier: "VISION_TACTICAL",
        projectId,
        payload: {
          contents: [
            {
              role: "user",
              parts: [
                {
                  fileData: { fileUri, mimeType },
                  videoMetadata: { startOffset: `${startSec}s`, endOffset: `${endSec}s`, fps: fpsUsed }
                },
                { text: prompt }
              ]
            }
          ],
          generationConfig: {
            responseMimeType: "application/json",
            maxOutputTokens: 12288
          }
        }
      });
    } else {
      throw err;
    }
  }

  const rawText = (res.data?.candidates?.[0]?.content?.parts?.[0]?.text || "")
    .replace(/```json|```/g, "")
    .trim();
  if (!rawText) throw new Error("Gemini returned an empty Pass-2 HD analysis.");
  const parsed = safeParseJson(rawText);

  const rawPlayStart = Number(parsed.playStartSec ?? parsed.correctedStartSec);
  const maxAllowedPlayStart = Math.max(startSec, endSec - 3);
  const fallbackPlayStart = Math.min(maxAllowedPlayStart, Math.max(startSec, defaultPlayStartExample));
  const validPlayStart =
    Number.isFinite(rawPlayStart) && rawPlayStart >= startSec && rawPlayStart <= maxAllowedPlayStart
      ? Math.round(rawPlayStart)
      : fallbackPlayStart;

  const rawOutcome = Number(parsed.outcomeSec);
  const minAllowedOutcome = Math.min(endSec, validPlayStart + 3);
  const fallbackOutcome = Math.min(endSec, Math.max(minAllowedOutcome, defaultOutcomeExample));
  const validOutcome =
    Number.isFinite(rawOutcome) && rawOutcome >= minAllowedOutcome && rawOutcome <= endSec
      ? Math.round(rawOutcome)
      : fallbackOutcome;

  const resolvedAttackDir =
    (parsed.courtCalibration?.attackDirection || parsed.attackDirection) === "right-cage"
      ? "right-cage"
      : "left-cage";
  const detectedCal = sanitizeCourtCalibration(
    parsed.courtCalibration,
    parsed.courtCalibration?.attackDirection || parsed.attackDirection,
    parsed.courtCalibration?.courtMode ?? parsed.courtMode ?? parsed.tactical2D?.courtMode
  );
  const resolvedCourtMode = normalizeCourtMode(
    parsed.courtMode ??
      parsed.tactical2D?.courtMode ??
      detectedCal?.courtMode ??
      (!detectedCal ? savedCourtCalibration?.courtMode : undefined)
  );
  const fallbackSavedCal =
    !detectedCal &&
    savedCourtCalibration &&
    normalizeCourtMode(savedCourtCalibration.courtMode) === resolvedCourtMode
      ? sanitizeCourtCalibration(
          savedCourtCalibration,
          savedCourtCalibration?.attackDirection || parsed.attackDirection,
          resolvedCourtMode
        )
      : null;
  const courtCalibration = detectedCal
    ? { ...detectedCal, courtMode: resolvedCourtMode }
    : fallbackSavedCal;

  const rawKeyBeatDetections = (Array.isArray(parsed.keyBeatDetections) ? parsed.keyBeatDetections : [])
    .slice(0, 6)
    .map((b) => {
      const ts = Math.max(startSec, Math.min(endSec, Math.round(Number(b?.timestampSec ?? validPlayStart))));
      const detections = sanitizeDetectedPins(b?.detections, maxField);
      if (!detections.length) return null;
      const rawCarrier = String(b?.ballCarrierId || "").toUpperCase().trim();
      const ballCarrierId = /^(O[1-7]|GK|IN_FLIGHT)$/.test(rawCarrier) ? rawCarrier : undefined;
      return {
        timestampSec: ts,
        beatLabel: normalizeBeatLabel(b?.beatLabel, "Beat"),
        ...(ballCarrierId ? { ballCarrierId } : {}),
        detections
      };
    })
    .filter(Boolean);

  // Project visual beat detections through planar 4-point DLT homography when valid calibration exists
  const projection = projectKeyBeatDetectionsToPool(rawKeyBeatDetections, courtCalibration, {
    formation: parsed.verifiedFormation,
    defenseScheme: parsed.verifiedDefenseScheme,
    ballHolder: parsed.ballHolder,
    courtMode: resolvedCourtMode
  });

  const useProjected = Boolean(projection.usedHomography && projection.projectedCount >= 3);
  const geo = useProjected
    ? {
        offense: maxField < 6 ? capPlayerListToFormat(projection.offense, maxField) : projection.offense,
        defense: maxField < 6 ? capPlayerListToFormat(projection.defense, maxField) : projection.defense,
        ballHolder: projection.ballHolder
      }
    : buildVerified2DFromPlayMeta({
        formation: parsed.verifiedFormation,
        defenseScheme: parsed.verifiedDefenseScheme,
        ballHolder: parsed.ballHolder,
        courtMode: resolvedCourtMode,
        attackDirection: resolvedAttackDir
      }, tacticalContext);

  const keyBeatDetections = useProjected ? projection.enrichedBeats : rawKeyBeatDetections;
  const projectionSource = useProjected ? "homography-projected" : "template-fallback";

  const projectedGk = useProjected
    ? keyBeatDetections
        .flatMap((b) => b.detections || [])
        .find((d) => d.team === "gk" && Number.isFinite(d.poolX) && Number.isFinite(d.poolY))
    : null;
  const gkObj = projectedGk
    ? { id: "GK", num: "GK", x: projectedGk.poolX, y: projectedGk.poolY }
    : resolvedCourtMode === "full"
    ? { id: "GK", num: "GK", x: resolvedAttackDir === "left-cage" ? 6 : 94, y: 34 }
    : { id: "GK", num: "GK", x: 50, y: 9.5 };
  const allCaps = [...geo.offense, ...geo.defense, gkObj];

  const parsedActions = (Array.isArray(parsed.playSequence) ? parsed.playSequence : [])
    .map((step, idx) => {
      const fromId = String(step.from || geo.ballHolder || geo.offense[0]?.id || "O1").toUpperCase();
      const fromP = allCaps.find((p) => p.id.toUpperCase() === fromId) || geo.offense[0];
      if (!fromP) return null;

      const rawTo = step.to ? String(step.to).toUpperCase().trim() : "";
      const isGoal = rawTo === "GOAL" || String(step.kind || "").toLowerCase() === "shot";
      const toCap = !isGoal && rawTo ? allCaps.find((p) => p.id.toUpperCase() === rawTo) : null;
      const toPt = isGoal
        ? pickShotCornerForShooter(fromP.x, parsed.verifiedCallout || parsed.description, {
            courtMode: resolvedCourtMode,
            attackDirection: resolvedAttackDir
          })
        : toCap
        ? { x: toCap.x, y: toCap.y }
        : Number.isFinite(Number(step.toX)) && Number.isFinite(Number(step.toY))
        ? { x: clampCoordX(step.toX, fromP.x), y: clampCoordY(step.toY, fromP.y) }
        : null;

      if (!toPt) return null;
      const rawKind = String(step.kind || "").toLowerCase();
      const actionType = isGoal
        ? "shot"
        : rawKind === "move" || rawKind === "swim" || rawKind === "drive" || (!toCap && !isGoal)
        ? "swim"
        : "pass";

      return {
        id: `hd-${idx + 1}`,
        beat: Number(step.beat || idx + 1),
        type: actionType,
        kind: actionType,
        actorId: fromP.id,
        fromId: fromP.id,
        toId: isGoal ? "GOAL" : (toCap?.id || undefined),
        toX: toPt.x,
        toY: toPt.y,
        passType: step.passType || (isGoal ? "shot" : actionType === "pass" ? "dry" : undefined),
        points: [{ x: fromP.x, y: fromP.y }, toPt]
      };
    })
    .filter(Boolean);

  let actions;
  if (useProjected && projection.derivedActions.length > 0) {
    const derivedBallCount = projection.derivedActions.filter(
      (a) => a.type === "pass" || a.type === "shot"
    ).length;
    if (parsedActions.length === 0) {
      actions = projection.derivedActions;
    } else if (parsedActions.length < derivedBallCount) {
      const seenKeys = new Set(
        parsedActions.map((a) => `${a.type}:${a.fromId || ""}:${a.toId || ""}`)
      );
      const extras = projection.derivedActions.filter(
        (a) => !seenKeys.has(`${a.type}:${a.fromId || ""}:${a.toId || ""}`)
      );
      const maxBeat = parsedActions.reduce((m, a) => Math.max(m, Number(a.beat) || 1), 0);
      actions = [
        ...parsedActions,
        ...extras.map((a, idx) => ({
          ...a,
          beat: maxBeat + idx + 1
        }))
      ];
    } else {
      actions = parsedActions;
    }
  } else {
    actions =
      parsedActions.length > 0
        ? parsedActions
        : synthesizeActionsFromPlayMeta(
            {
              outcome: parsed.verifiedOutcome,
              callout: parsed.verifiedCallout || parsed.description,
              formation: parsed.verifiedFormation,
              courtMode: resolvedCourtMode,
              attackDirection: resolvedAttackDir
            },
            geo
          );
  }

  const descriptionText = String(parsed.description || parsed.verifiedCallout || "")
    .replace(/\s+/g, " ")
    .trim();
  const calloutText = String(parsed.verifiedCallout || parsed.description || "")
    .replace(/\s+/g, " ")
    .trim();
  const parsedStepDescriptions = sanitizeStepDescriptions(parsed.stepDescriptions);
  const stepDescriptions =
    parsedStepDescriptions.length > 0
      ? parsedStepDescriptions
      : synthesizeStepDescriptionsFromActions(actions, keyBeatDetections, descriptionText);

  const tactical2D = {
    courtMode: resolvedCourtMode,
    formation: String(parsed.verifiedFormation || "6-on-6 Half-Court"),
    players: [
      ...geo.offense.map((p) => ({
        id: p.id,
        label: p.num || String(p.id || "").replace(/^O/i, ""),
        team: "offense",
        x: p.x,
        y: p.y,
        ...(p.id === geo.ballHolder ? { hasBall: true } : {})
      })),
      ...geo.defense.map((p) => ({
        id: p.id,
        label: p.num || p.id,
        team: "defense",
        x: p.x,
        y: p.y
      })),
      { id: "GK", label: "GK", team: "gk", x: gkObj.x, y: gkObj.y }
    ],
    actions,
    ...(stepDescriptions.length ? { stepDescriptions } : {})
  };

  return {
    ...(parsed.quarter ? { quarter: normalizeQuarterLabel(parsed.quarter, validPlayStart, Number(video.durationSec) || 0, { trustedSegment: true }) } : {}),
    playStartSec: validPlayStart,
    outcomeSec: validOutcome,
    tSec: validPlayStart,
    clipDurationSec: Math.max(6, Math.min(35, validOutcome - validPlayStart + 3)),
    originalTSec: anchorSec,
    clipWindow: `${startSec}s-${endSec}s`,
    extractedRange: { startSec, endSec },
    fpsUsed,
    courtMode: resolvedCourtMode,
    formation: String(parsed.verifiedFormation || "6-on-6 Half-Court"),
    defenseScheme: String(parsed.verifiedDefenseScheme || "Half-Court Defense"),
    outcome: String(parsed.verifiedOutcome || "Key Play"),
    offenseCapColor: String(parsed.offenseCapColor || "unknown"),
    description: descriptionText,
    callout: calloutText,
    stepDescriptions,
    confidence: String(parsed.confidence || "medium"),
    ballHolder: geo.ballHolder,
    offense: geo.offense,
    defense: geo.defense,
    actions,
    tactical2D,
    ...(courtCalibration ? { courtCalibration } : {}),
    ...(keyBeatDetections.length ? { keyBeatDetections } : {}),
    projectionSource,
    hdVerified: true,
    extractionVersion: 3,
    modelUsed: res.resolvedModel || targetModel
  };
}

function clampCoordX(v, fallback = 50) {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Number(Math.max(0, Math.min(100, n)).toFixed(1));
}

function clampCoordY(v, fallback = 34) {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Number(Math.max(0, Math.min(68, n)).toFixed(1));
}

export function sanitizeCoachingText(input) {
  if (input === null || input === undefined) return "";
  return String(input)
    .replace(/[\p{Emoji_Presentation}\p{Extended_Pictographic}]/gu, "")
    .replace(/\bgoal\s+cage\b/gi, "goal")
    .replace(/\bthe\s+cage\b/gi, "the goal")
    .replace(/\bcage\b/gi, "goal")
    .replace(/\b(gemini(?:\s+vision|\s+\d+(?:\.\d+)?)?|opus|claude|chatgpt|openai)\b/gi, "tactical coach")
    .replace(/\s{2,}/g, " ")
    .trim();
}

function safeParseJson(raw) {
  const cleaned = String(raw || "")
    .replace(/```json|```/gi, "")
    .trim();
  if (!cleaned) return null;
  try {
    return JSON.parse(cleaned);
  } catch {
    const start = cleaned.indexOf("{");
    const end = cleaned.lastIndexOf("}");
    if (start >= 0 && end > start) {
      const sliced = cleaned
        .slice(start, end + 1)
        .replace(/,\s*([}\]])/g, "$1");
      return JSON.parse(sliced);
    }
    throw new Error("Could not parse play structure from tactical response.");
  }
}

function defaultCapsForFormation(formation = "6-on-5", tacticalContext = null) {
  const f = String(formation || "").toLowerCase();
  const maxField = getMaxFieldCapsForContext(tacticalContext);
  if (/blank|empty/.test(f)) {
    return { offense: [], defense: [] };
  }
  if (/counter|transition|3-on-2|3v2/.test(f)) {
    return {
      offense: [
        { id: "O1", num: "1", x: 24, y: 32 },
        { id: "O3", num: "3", x: 50, y: 38 },
        { id: "O5", num: "5", x: 76, y: 32 }
      ],
      defense: [
        { id: "X3", num: "X3", x: 48, y: 24 },
        { id: "X5", num: "X5", x: 66, y: 22 }
      ]
    };
  }
  if (maxField === 4) {
    const isManUp = /6-on-5|6v5|5-on-6|5v6|4-on-3|4v3|3-on-4|3v4|4-2|2-2|man-?up|man-?down/.test(f);
    return {
      offense: [
        { id: "O1", num: "1", x: 32, y: 16 },
        { id: "O2", num: "2", x: 68, y: 16 },
        { id: "O3", num: "3", x: 32, y: 36 },
        { id: "O4", num: "4", x: 68, y: 36 }
      ],
      defense: isManUp
        ? [
            { id: "X1", num: "X1", x: 36, y: 27 },
            { id: "X2", num: "X2", x: 64, y: 27 },
            { id: "X3", num: "X3", x: 50, y: 16 }
          ]
        : [
            { id: "X1", num: "X1", x: 34, y: 19 },
            { id: "X2", num: "X2", x: 66, y: 19 },
            { id: "X3", num: "X3", x: 35, y: 32 },
            { id: "X4", num: "X4", x: 65, y: 32 }
          ]
    };
  }
  if (maxField === 5) {
    const isManUp = /6-on-5|6v5|5-on-6|5v6|5-on-4|5v4|4-on-5|4v5|3-2|man-?up|man-?down/.test(f);
    return isManUp
      ? {
          offense: [
            { id: "O1", num: "1", x: 16, y: 18 },
            { id: "O2", num: "2", x: 34, y: 34 },
            { id: "O3", num: "3", x: 50, y: 42 },
            { id: "O4", num: "4", x: 66, y: 34 },
            { id: "O5", num: "5", x: 84, y: 18 }
          ],
          defense: [
            { id: "X1", num: "X1", x: 35, y: 29 },
            { id: "X2", num: "X2", x: 65, y: 29 },
            { id: "X3", num: "X3", x: 36, y: 17 },
            { id: "X4", num: "X4", x: 64, y: 17 }
          ]
        }
      : {
          offense: [
            { id: "O1", num: "1", x: 16, y: 20 },
            { id: "O2", num: "2", x: 34, y: 38 },
            { id: "O3", num: "3", x: 66, y: 38 },
            { id: "O4", num: "4", x: 84, y: 20 },
            { id: "O5", num: "5", x: 50, y: 17 }
          ],
          defense: [
            { id: "X1", num: "X1", x: 22, y: 22 },
            { id: "X2", num: "X2", x: 36, y: 34 },
            { id: "X3", num: "X3", x: 64, y: 34 },
            { id: "X4", num: "X4", x: 78, y: 22 },
            { id: "X5", num: "X5", x: 50, y: 14 }
          ]
        };
  }
  if (/3-3/.test(f) && /6-on-5|6v5|man-?up/.test(f)) {
    return {
      offense: [
        { id: "O1", num: "1", x: 15, y: 17 },
        { id: "O2", num: "2", x: 29, y: 36 },
        { id: "O3", num: "3", x: 50, y: 43 },
        { id: "O4", num: "4", x: 71, y: 36 },
        { id: "O5", num: "5", x: 85, y: 17 },
        { id: "O6", num: "6", x: 50, y: 16 }
      ],
      defense: [
        { id: "X1", num: "X1", x: 22, y: 18 },
        { id: "X2", num: "X2", x: 34, y: 30 },
        { id: "X3", num: "X3", x: 50, y: 22 },
        { id: "X4", num: "X4", x: 66, y: 30 },
        { id: "X5", num: "X5", x: 74, y: 18 }
      ]
    };
  }
  if (/6-on-5|6v5|5-on-6|5v6|4-2|man-?up|man-?down/.test(f)) {
    return {
      offense: [
        { id: "O1", num: "1", x: 14, y: 15 },
        { id: "O2", num: "2", x: 38, y: 15 },
        { id: "O3", num: "3", x: 62, y: 15 },
        { id: "O4", num: "4", x: 33, y: 36 },
        { id: "O5", num: "5", x: 66, y: 36 },
        { id: "O6", num: "6", x: 86, y: 15 }
      ],
      defense: [
        { id: "X1", num: "X1", x: 22, y: 18 },
        { id: "X2", num: "X2", x: 39, y: 30 },
        { id: "X3", num: "X3", x: 63, y: 28 },
        { id: "X4", num: "X4", x: 80, y: 17 },
        { id: "X5", num: "X5", x: 49, y: 16 }
      ]
    };
  }
  if (/7-on-6|7v6/.test(f)) {
    return {
      offense: [
        { id: "O1", num: "1", x: 14, y: 16 },
        { id: "O2", num: "2", x: 38, y: 15 },
        { id: "O3", num: "3", x: 62, y: 15 },
        { id: "O4", num: "4", x: 26, y: 37 },
        { id: "O5", num: "5", x: 74, y: 37 },
        { id: "O6", num: "6", x: 86, y: 16 },
        { id: "O7", num: "7", x: 50, y: 44 }
      ],
      defense: [
        { id: "X1", num: "X1", x: 22, y: 19 },
        { id: "X2", num: "X2", x: 35, y: 30 },
        { id: "X3", num: "X3", x: 50, y: 33 },
        { id: "X4", num: "X4", x: 65, y: 30 },
        { id: "X5", num: "X5", x: 78, y: 19 },
        { id: "X6", num: "X6", x: 50, y: 15 }
      ]
    };
  }
  if (/counter|transition|3-on-2|3v2/.test(f)) {
    return {
      offense: [
        { id: "O1", num: "1", x: 24, y: 32 },
        { id: "O3", num: "3", x: 50, y: 38 },
        { id: "O5", num: "5", x: 76, y: 32 }
      ],
      defense: [
        { id: "X3", num: "X3", x: 48, y: 24 },
        { id: "X5", num: "X5", x: 66, y: 22 }
      ]
    };
  }
  if (/blank|empty/.test(f)) {
    return { offense: [], defense: [] };
  }
  return {
    offense: [
      { id: "O1", num: "1", x: 15, y: 21 },
      { id: "O2", num: "2", x: 28, y: 39 },
      { id: "O3", num: "3", x: 50, y: 46 },
      { id: "O4", num: "4", x: 72, y: 39 },
      { id: "O5", num: "5", x: 85, y: 21 },
      { id: "O6", num: "6", x: 50, y: 17 }
    ],
    defense: [
      { id: "X1", num: "X1", x: 21, y: 22 },
      { id: "X2", num: "X2", x: 32, y: 35 },
      { id: "X3", num: "X3", x: 50, y: 40 },
      { id: "X4", num: "X4", x: 68, y: 35 },
      { id: "X5", num: "X5", x: 79, y: 22 },
      { id: "X6", num: "X6", x: 50, y: 13.5 }
    ]
  };
}

function normalizeCoachPlayForAI(raw = {}) {
  const src = raw?.play && typeof raw.play === "object" ? raw.play : raw || {};
  const t2d = src.tactical2D && typeof src.tactical2D === "object" ? src.tactical2D : null;
  const frames = Array.isArray(src.frames) ? src.frames : [];
  const formation = String(src.formation || t2d?.formation || src.category || "6-on-6").trim();

  let offense = [];
  let defense = [];
  let ballHolder = src.initialBallHolder || src.ballHolder || "";

  if (Array.isArray(src.offense) || Array.isArray(src.defense)) {
    offense = (src.offense || []).map((p, i) => ({
      id: String(p.id || `O${i + 1}`),
      num: String(p.num || p.label || String(p.id || `O${i + 1}`).replace(/^O/i, "")),
      x: clampCoordX(p.x, 50),
      y: clampCoordY(p.y, 28)
    }));
    defense = (src.defense || []).map((p, i) => ({
      id: String(p.id || `X${i + 1}`),
      num: String(p.num || p.label || p.id || `X${i + 1}`),
      x: clampCoordX(p.x, 50),
      y: clampCoordY(p.y, 24)
    }));
  } else {
    const rawPlayers = Array.isArray(t2d?.players)
      ? t2d.players
      : Array.isArray(src.players)
      ? src.players
      : [];
    if (rawPlayers.length > 0) {
      for (const p of rawPlayers) {
        if (!p || typeof p !== "object") continue;
        if (p.team === "gk" || String(p.id).toUpperCase() === "GK") continue;
        const isDef = p.team === "defense" || /^[XD]\d/i.test(String(p.id || ""));
        if (isDef) {
          defense.push({
            id: String(p.id),
            num: String(p.label || p.num || p.id),
            x: clampCoordX(p.x, 50),
            y: clampCoordY(p.y, 24)
          });
        } else {
          if (p.hasBall && !ballHolder) ballHolder = String(p.id);
          offense.push({
            id: String(p.id),
            num: String(p.label || p.num || String(p.id).replace(/^O/i, "")),
            x: clampCoordX(p.x, 50),
            y: clampCoordY(p.y, 30)
          });
        }
      }
    } else if (frames.length > 0) {
      const f0 = frames[0] || {};
      offense = (f0.offense || []).map((p, i) => ({
        id: String(p.id || `O${i + 1}`),
        num: String(p.num || p.label || String(p.id || `O${i + 1}`).replace(/^O/i, "")),
        x: clampCoordX(p.x, 50),
        y: clampCoordY(p.y, 28)
      }));
      defense = (f0.defense || []).map((p, i) => ({
        id: String(p.id || `X${i + 1}`),
        num: String(p.num || p.label || p.id || `X${i + 1}`),
        x: clampCoordX(p.x, 50),
        y: clampCoordY(p.y, 24)
      }));
      ballHolder = f0.ballHolder || ballHolder;
    }
  }

  const allCaps = [...offense, ...defense];
  const capMap = new Map(allCaps.map(p => [p.id, p]));

  const rawActions = Array.isArray(src.actions)
    ? src.actions
    : Array.isArray(t2d?.actions)
    ? t2d.actions
    : [];

  let actions = [];
  if (rawActions.length > 0) {
    actions = rawActions
      .map((a, idx) => {
        if (!a || typeof a !== "object") return null;
        const rawType = String(a.kind || a.type || "move").toLowerCase();
        const isOption = Boolean(a.isOption || rawType === "optionb");
        const kind =
          rawType === "shot" || a.toId === "GOAL"
            ? "shot"
            : rawType === "pass"
            ? "pass"
            : rawType === "optionb"
            ? (a.toId || a.passType ? "pass" : "move")
            : "move";
        const actorId = String(a.actorId || a.fromId || offense[0]?.id || "O1");
        const toId = a.toId ? String(a.toId) : (kind === "shot" ? "GOAL" : null);
        const beat = Math.max(1, Math.round(Number(a.beat ?? a.step ?? idx + 1) || 1));
        const fromCap = capMap.get(actorId);
        const toCap = toId && toId !== "GOAL" ? capMap.get(toId) : null;
        let points = Array.isArray(a.points) && a.points.length >= 2
          ? a.points.map(pt => ({ x: clampCoordX(pt.x, 50), y: clampCoordY(pt.y, 30) }))
          : null;
        if (!points) {
          const sx = fromCap ? fromCap.x : 50;
          const sy = fromCap ? fromCap.y : 34;
          const tx = toId === "GOAL" ? 50 : toCap ? toCap.x : clampCoordX(a.toX, sx);
          const ty = toId === "GOAL" ? 6.5 : toCap ? toCap.y : clampCoordY(a.toY, sy);
          points = [{ x: sx, y: sy }, { x: tx, y: ty }];
        }
        const isShotAct = kind === "shot" || toId === "GOAL";
        const isFullCourtNorm = String(src.courtMode || t2d?.courtMode || "") === "full";
        const shotPlace = isShotAct
          ? classifyShotPlacementForAI(points, isFullCourtNorm)
          : null;
        return {
          id: String(a.id || `act-${idx + 1}`),
          beat,
          kind,
          isOption,
          actorId,
          toId,
          passType: a.passType ? String(a.passType) : kind === "shot" ? "shot" : kind === "pass" ? "dry" : null,
          ...(shotPlace ? shotPlace : {}),
          points,
          note: a.note ? String(a.note) : undefined
        };
      })
      .filter(Boolean);
  } else if (frames.length > 1) {
    for (let i = 1; i < frames.length; i++) {
      const prev = frames[i - 1] || {};
      const cur = frames[i] || {};
      for (const op of (cur.offense || [])) {
        const old = (prev.offense || []).find(x => x.id === op.id);
        if (old && Math.hypot(op.x - old.x, op.y - old.y) >= 2) {
          actions.push({
            id: `frm-m-${i}-${op.id}`,
            beat: i,
            kind: "move",
            isOption: false,
            actorId: op.id,
            toId: null,
            passType: null,
            points: [{ x: clampCoordX(old.x), y: clampCoordY(old.y) }, { x: clampCoordX(op.x), y: clampCoordY(op.y) }]
          });
        }
      }
      for (const dp of (cur.defense || [])) {
        const old = (prev.defense || []).find(x => x.id === dp.id);
        if (old && Math.hypot(dp.x - old.x, dp.y - old.y) >= 2) {
          actions.push({
            id: `frm-d-${i}-${dp.id}`,
            beat: i,
            kind: "move",
            isOption: false,
            actorId: dp.id,
            toId: null,
            passType: null,
            points: [{ x: clampCoordX(old.x), y: clampCoordY(old.y) }, { x: clampCoordX(dp.x), y: clampCoordY(dp.y) }]
          });
        }
      }
      if (prev.ballHolder && cur.ballHolder && prev.ballHolder !== cur.ballHolder) {
        const fromP = (prev.offense || []).find(x => x.id === prev.ballHolder) || capMap.get(prev.ballHolder);
        const toP = (cur.offense || []).find(x => x.id === cur.ballHolder) || capMap.get(cur.ballHolder);
        if (fromP && toP) {
          actions.push({
            id: `frm-p-${i}`,
            beat: i,
            kind: "pass",
            isOption: false,
            actorId: prev.ballHolder,
            toId: cur.ballHolder,
            passType: "dry",
            points: [{ x: clampCoordX(fromP.x), y: clampCoordY(fromP.y) }, { x: clampCoordX(toP.x), y: clampCoordY(toP.y) }]
          });
        }
      }
      if (cur.isShot) {
        const shooterId = cur.ballHolder || prev.ballHolder || offense[0]?.id || "O1";
        const sh = (cur.offense || []).find(x => x.id === shooterId) || capMap.get(shooterId);
        actions.push({
          id: `frm-s-${i}`,
          beat: prev.ballHolder !== cur.ballHolder ? i + 1 : i,
          kind: "shot",
          isOption: false,
          actorId: shooterId,
          toId: "GOAL",
          passType: "shot",
          points: [{ x: clampCoordX(sh?.x ?? 50), y: clampCoordY(sh?.y ?? 25) }, { x: 50, y: 6.5 }]
        });
      }
    }
  }

  if (!ballHolder) {
    const firstPassOrShot = actions.find(a => !a.isOption && (a.kind === "pass" || a.kind === "shot"));
    ballHolder = firstPassOrShot?.actorId || offense[0]?.id || "O1";
  }

  const maxBeat = Math.max(1, ...actions.map(a => a.beat || 1));

  return {
    title: sanitizeCoachingText(src.title || src.playTitle || "Coach Play") || "Coach Play",
    formation: formation || "6-on-6",
    side: src.side === "defense" ? "defense" : "offense",
    category: String(src.category || (/6-on-5|6v5|4-2/.test(formation) ? "6-on-5" : /5-on-6|5v6/.test(formation) ? "5-on-6" : /counter/.test(formation.toLowerCase()) ? "transition" : "half-court")),
    initialBallHolder: String(ballHolder),
    offense,
    defense,
    actions,
    maxBeat
  };
}

function simulatePlayToBeat(normPlay, targetBeat) {
  const off = normPlay.offense.map(p => ({ ...p }));
  const def = normPlay.defense.map(p => ({ ...p }));
  const byId = new Map([...off, ...def].map(p => [p.id, p]));
  let ballHolder = normPlay.initialBallHolder || off[0]?.id || "O1";

  const sorted = [...normPlay.actions]
    .filter(a => !a.isOption && a.beat < targetBeat)
    .sort((a, b) => a.beat - b.beat);

  for (const a of sorted) {
    if (a.kind === "move") {
      const cap = byId.get(a.actorId);
      const end = a.points?.[a.points.length - 1];
      if (cap && end) {
        cap.x = clampCoordX(end.x, cap.x);
        cap.y = clampCoordY(end.y, cap.y);
      }
    } else if (a.kind === "pass" && a.toId && a.toId !== "GOAL" && byId.has(a.toId)) {
      ballHolder = a.toId;
    }
  }
  return { offense: off, defense: def, ballHolder };
}

const VALID_SKETCH_SHAPE_HINTS = new Set([
  "circle-o",
  "x-mark",
  "dot",
  "ball",
  "line-motion",
  "curved-motion"
]);

const WATER_POLO_ZONE_CENTERS = [
  { num: "1", x: 15, y: 20 },
  { num: "2", x: 28, y: 39 },
  { num: "3", x: 50, y: 44 },
  { num: "4", x: 72, y: 39 },
  { num: "5", x: 85, y: 20 },
  { num: "6", x: 50, y: 17 }
];

function isDefenseStrokeColor(color = "") {
  const c = String(color || "").toLowerCase();
  return /ef4444|ff5d5d|e11d2e|dc2626|f87171|f97316|b91c1c|991b1b|red|crimson|coral/.test(c);
}

function describeStrokeIntent(color = "") {
  const c = String(color || "").toLowerCase();
  if (/facc15|ffd43b|ffc400|f59e0b|yellow|gold/.test(c)) return "ball pass or shot";
  if (isDefenseStrokeColor(c)) return "defensive rotation or block";
  if (/22d3ee|38bdf8|38d6f5|00d4ff|0077c8|cyan|blue/.test(c)) return "player swim or drive";
  return "tactical movement or read";
}

function computePolylineMetrics(pts = []) {
  if (!pts.length) {
    return {
      minX: 50, maxX: 50, minY: 34, maxY: 34,
      bboxW: 0, bboxH: 0, diag: 0, totalLen: 0, straightDist: 0,
      centroid: { x: 50, y: 34 },
      startPt: { x: 50, y: 34 },
      endPt: { x: 50, y: 34 },
      maxPerpDist: 0
    };
  }
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  let sumX = 0, sumY = 0, totalLen = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
    sumX += p.x;
    sumY += p.y;
    if (i > 0) totalLen += Math.hypot(p.x - pts[i - 1].x, p.y - pts[i - 1].y);
  }
  const bboxW = maxX - minX;
  const bboxH = maxY - minY;
  const diag = Math.hypot(bboxW, bboxH);
  const startPt = pts[0];
  const endPt = pts[pts.length - 1];
  const straightDist = Math.hypot(endPt.x - startPt.x, endPt.y - startPt.y);
  const centroid = {
    x: clampCoordX(sumX / pts.length, startPt.x),
    y: clampCoordY(sumY / pts.length, startPt.y)
  };

  let maxPerpDist = 0;
  if (pts.length >= 3) {
    const dx = endPt.x - startPt.x;
    const dy = endPt.y - startPt.y;
    const segLen = Math.hypot(dx, dy);
    for (let i = 1; i < pts.length - 1; i++) {
      const p = pts[i];
      const d = segLen > 0.001
        ? Math.abs((p.x - startPt.x) * dy - (p.y - startPt.y) * dx) / segLen
        : Math.hypot(p.x - startPt.x, p.y - startPt.y);
      if (d > maxPerpDist) maxPerpDist = d;
    }
  }

  return {
    minX, maxX, minY, maxY, bboxW, bboxH, diag,
    totalLen, straightDist, centroid, startPt, endPt, maxPerpDist
  };
}

function inferSketchShapeHint(pts, metrics = computePolylineMetrics(pts)) {
  if (pts.length <= 1) return "dot";
  const { minX, maxX, minY, maxY, bboxW, bboxH, diag, totalLen, straightDist, startPt, maxPerpDist } = metrics;

  if (diag < 2.2 && totalLen < 4.5) return "dot";

  // Permissive thumb-friendly closed loop / C-loop oval detection for hand-drawn offensive "O" markers
  const maxDim = Math.max(bboxW, bboxH);
  const minDim = Math.min(bboxW, bboxH);
  if (
    pts.length >= 4 &&
    diag >= 1.8 &&
    maxDim <= 20 &&
    minDim >= 1.1 &&
    minDim / Math.max(maxDim, 0.001) >= 0.34 &&
    totalLen >= 4.2
  ) {
    // Reject straight out-and-back lines by verifying points curve onto both sides of the diameter
    let farPt = startPt;
    let farDist = 0;
    for (const p of pts) {
      const d = Math.hypot(p.x - startPt.x, p.y - startPt.y);
      if (d > farDist) { farDist = d; farPt = p; }
    }
    let twoSided = false;
    let spanPerp = 0;
    if (farDist >= Math.max(1.0, diag * 0.35)) {
      const ax = farPt.x - startPt.x;
      const ay = farPt.y - startPt.y;
      let maxPos = 0, minNeg = 0;
      for (const p of pts) {
        const signedPerp = ((p.x - startPt.x) * ay - (p.y - startPt.y) * ax) / farDist;
        if (signedPerp > maxPos) maxPos = signedPerp;
        if (signedPerp < minNeg) minNeg = signedPerp;
      }
      spanPerp = maxPos + Math.abs(minNeg);
      twoSided = maxPos >= farDist * 0.14 && Math.abs(minNeg) >= farDist * 0.14;
    }

    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;
    let totalSweepRad = 0;
    let prevAngle = Math.atan2(pts[0].y - cy, pts[0].x - cx);
    for (let i = 1; i < pts.length; i++) {
      const ang = Math.atan2(pts[i].y - cy, pts[i].x - cx);
      let delta = ang - prevAngle;
      while (delta > Math.PI) delta -= Math.PI * 2;
      while (delta < -Math.PI) delta += Math.PI * 2;
      totalSweepRad += delta;
      prevAngle = ang;
    }
    const sweptLoop = Math.abs(totalSweepRad) >= Math.PI * 1.10;
    const closedEnough =
      straightDist <= Math.max(4.5, 0.68 * totalLen) &&
      totalLen >= 1.50 * Math.max(straightDist, 0.01);
    const hasLoopThickness = twoSided || spanPerp >= farDist * 0.28;

    if (hasLoopThickness && (closedEnough || sweptLoop)) {
      return "circle-o";
    }
  }

  // Curved vs straight motion stroke
  if (
    pts.length >= 3 &&
    (maxPerpDist >= 2.0 ||
      (straightDist > 1.5 && totalLen / straightDist >= 1.12) ||
      (straightDist <= 1.5 && totalLen >= 4.0))
  ) {
    return "curved-motion";
  }

  return "line-motion";
}

function detectIntersectingSlashPair(s1, s2) {
  if (!s1 || !s2) return null;
  if (s1.shapeHint !== "line-motion" || s2.shapeHint !== "line-motion") return null;

  const isShortStraightSlash = (s) =>
    s.metrics.totalLen >= 1.8 &&
    s.metrics.totalLen <= 15 &&
    Math.max(s.metrics.bboxW, s.metrics.bboxH) <= 13 &&
    s.metrics.straightDist / Math.max(s.metrics.totalLen, 0.001) >= 0.78;

  if (!isShortStraightSlash(s1) || !isShortStraightSlash(s2)) return null;
  if (isDefenseStrokeColor(s1.color) !== isDefenseStrokeColor(s2.color)) return null;

  const A = s1.metrics.startPt;
  const B = s1.metrics.endPt;
  const C = s2.metrics.startPt;
  const D = s2.metrics.endPt;
  const abx = B.x - A.x, aby = B.y - A.y;
  const cdx = D.x - C.x, cdy = D.y - C.y;
  const len1 = Math.hypot(abx, aby);
  const len2 = Math.hypot(cdx, cdy);
  if (len1 < 1.5 || len2 < 1.5) return null;

  const denom = abx * cdy - aby * cdx;
  const sinAngle = Math.abs(denom) / (len1 * len2);
  if (sinAngle < 0.38) return null;

  const t = ((C.x - A.x) * cdy - (C.y - A.y) * cdx) / denom;
  const u = ((C.x - A.x) * aby - (C.y - A.y) * abx) / denom;

  if (t >= 0.05 && t <= 0.95 && u >= 0.05 && u <= 0.95) {
    return {
      x: clampCoordX(A.x + t * abx, s1.metrics.centroid.x),
      y: clampCoordY(A.y + t * aby, s1.metrics.centroid.y)
    };
  }

  const mid1 = { x: (A.x + B.x) / 2, y: (A.y + B.y) / 2 };
  const mid2 = { x: (C.x + D.x) / 2, y: (C.y + D.y) / 2 };
  if (
    t >= -0.15 && t <= 1.15 &&
    u >= -0.15 && u <= 1.15 &&
    Math.hypot(mid1.x - mid2.x, mid1.y - mid2.y) <= 4.0
  ) {
    return {
      x: clampCoordX((mid1.x + mid2.x) / 2, mid1.x),
      y: clampCoordY((mid1.y + mid2.y) / 2, mid1.y)
    };
  }
  return null;
}

/**
 * Assigns canonical water polo cap numbers (1..6 or GK) by spatial pool zone,
 * deduplicating against already-used cap numbers and matching defenders to nearby offensive caps.
 */
export function assignWaterPoloNumberByZone(x, y, used = new Set(), { team = "O", offenseCaps = [], maxField = 6 } = {}) {
  const cx = clampCoordX(x, 50);
  const cy = clampCoordY(y, 34);
  const capLimit = Math.max(4, Math.min(6, Number(maxField) || 6));

  if (team === "X") {
    if (cy <= 12 && cx >= 38 && cx <= 62 && !used.has("GK")) {
      used.add("GK");
      return "GK";
    }
    let bestMatch = null;
    let bestDist = 14.0001;
    for (const oc of offenseCaps) {
      const ocNum = String(oc.num || String(oc.id || "").replace(/^O/i, "")).trim();
      const ocInt = Number(ocNum);
      if (!ocNum || used.has(ocNum) || (Number.isFinite(ocInt) && ocInt > capLimit)) continue;
      const d = Math.hypot(oc.x - cx, oc.y - cy);
      if (d < bestDist) {
        bestDist = d;
        bestMatch = ocNum;
      }
    }
    if (bestMatch) {
      used.add(bestMatch);
      return bestMatch;
    }
  }

  let preferred = null;
  if (capLimit < 6) {
    if (cy <= 25 && cx >= 34 && cx <= 66) preferred = String(capLimit);
    else if (cx < 34 && cy <= 32) preferred = "1";
    else if (cx < 50 && cy > 32) preferred = "2";
    else if (cx >= 50 && cy > 32) preferred = "3";
    else if (cx > 66 && cy <= 32) preferred = capLimit >= 5 ? "4" : String(capLimit);
  } else {
    if (cy <= 25 && cx >= 34 && cx <= 66) preferred = "6";
    else if (cx < 34 && cy <= 32) preferred = "1";
    else if (cx < 40 && cy > 32) preferred = "2";
    else if (cx >= 38 && cx <= 62 && cy > 25) preferred = "3";
    else if (cx > 60 && cy > 32) preferred = "4";
    else if (cx > 66 && cy <= 32) preferred = "5";
  }

  if (preferred && !used.has(preferred)) {
    used.add(preferred);
    return preferred;
  }

  const ranked = WATER_POLO_ZONE_CENTERS
    .filter(z => Number(z.num) <= capLimit && !used.has(z.num))
    .sort((a, b) => Math.hypot(a.x - cx, a.y - cy) - Math.hypot(b.x - cx, b.y - cy));

  if (ranked.length > 0) {
    used.add(ranked[0].num);
    return ranked[0].num;
  }

  for (let n = 7; n <= 12; n++) {
    const key = String(n);
    if (!used.has(key)) {
      used.add(key);
      return key;
    }
  }
  return "1";
}

function isArrowheadTickForMotion(cur, prevMotion, lastInteractionEndedAtMs, prevEndCap, findNearestCapFn) {
  if (!cur || !prevMotion) return false;
  if (cur.shapeHint === "circle-o" || cur.shapeHint === "x-mark" || cur.shapeHint === "ball") return false;
  if (cur.metrics.totalLen > 10) return false;
  if (cur.hasExplicitColor && isDefenseStrokeColor(cur.color) !== isDefenseStrokeColor(prevMotion.color)) {
    return false;
  }

  const prevEnd = prevMotion.metrics.endPt;
  const startDist = Math.hypot(cur.metrics.startPt.x - prevEnd.x, cur.metrics.startPt.y - prevEnd.y);
  const endDist = Math.hypot(cur.metrics.endPt.x - prevEnd.x, cur.metrics.endPt.y - prevEnd.y);
  const minDistToTip = Math.min(startDist, endDist);
  if (minDistToTip >= 7) return false;

  // Check timing (< 1500ms from preceding motion / arrowhead interaction)
  const gapFromMotion = cur.startedAtMs !== null && prevMotion.endedAtMs !== null
    ? Math.max(0, cur.startedAtMs - prevMotion.endedAtMs)
    : null;
  const gapFromLast = cur.pauseBeforeMs !== null
    ? cur.pauseBeforeMs
    : (cur.startedAtMs !== null && lastInteractionEndedAtMs !== null
        ? Math.max(0, cur.startedAtMs - lastInteractionEndedAtMs)
        : null);
  const effectiveGap = gapFromLast !== null ? gapFromLast : gapFromMotion;
  if (effectiveGap !== null && effectiveGap >= 1500) return false;
  if (gapFromMotion !== null && gapFromMotion >= 1800) return false;

  // If timing is absent, only absorb compact tip barbs (never an 8-10u forward drive)
  const maxDistFromTip = Math.max(startDist, endDist);
  if (effectiveGap === null && (cur.metrics.totalLen > 6 || maxDistFromTip >= 7)) {
    return false;
  }

  // Protect real short forward passes/shots to another cap or goal
  const endGoal = cur.metrics.endPt.x >= 34 && cur.metrics.endPt.x <= 66 && cur.metrics.endPt.y <= 14;
  const endCap = endGoal ? null : findNearestCapFn(cur.metrics.endPt, 9);
  if ((endGoal || (endCap && endCap.id !== prevEndCap?.id)) && endDist >= 7.5) {
    return false;
  }

  // Barbs either stay compact near tip or angle sideways/backward relative to parent arrow
  const pPts = prevMotion.pts;
  const pFrom = pPts.length >= 2 ? pPts[pPts.length - 2] : prevMotion.metrics.startPt;
  const pvX = prevEnd.x - pFrom.x;
  const pvY = prevEnd.y - pFrom.y;
  const pLen = Math.hypot(pvX, pvY);
  const cvX = cur.metrics.endPt.x - cur.metrics.startPt.x;
  const cvY = cur.metrics.endPt.y - cur.metrics.startPt.y;
  const cLen = Math.hypot(cvX, cvY);
  const cosAngle = pLen > 0.1 && cLen > 0.1 ? (pvX * cvX + pvY * cvY) / (pLen * cLen) : 0;

  return maxDistFromTip < 7.5 || cur.metrics.totalLen <= 5.5 || cosAngle <= 0.35;
}

function deriveIssuePinsFromSuggestions(suggestions, offense, defense, actions = []) {
  const allCaps = [...offense, ...defense];
  const pins = [];
  const usedKeys = new Set();

  suggestions.forEach((rawText, idx) => {
    const text = sanitizeCoachingText(rawText);
    if (!text) return;
    let x = 50;
    let y = 26;
    let matchedCapId = null;

    const capToken = text.match(/\b(O[1-7]|X[1-6]|D[1-6]|GK)\b/i) || text.match(/#([1-7])\b/);
    if (capToken) {
      const tok = capToken[1].toUpperCase();
      const cap = allCaps.find(c =>
        c.id.toUpperCase() === tok ||
        c.id.toUpperCase() === `O${tok}` ||
        String(c.num).toUpperCase() === tok
      );
      if (cap) {
        x = cap.x;
        y = cap.y;
        matchedCapId = cap.id;
      }
    } else if (/goal|post|finish|shot/i.test(text)) {
      x = 50;
      y = 13;
    } else if (/weak[- ]side|right wing/i.test(text)) {
      const c = offense.find(p => p.id === "O5" || p.id === "O6") || offense[offense.length - 1];
      if (c) { x = c.x; y = c.y; matchedCapId = c.id; }
    } else if (/left wing|1-spot/i.test(text)) {
      const c = offense.find(p => p.id === "O1") || offense[0];
      if (c) { x = c.x; y = c.y; matchedCapId = c.id; }
    } else if (/2m|center|hole/i.test(text)) {
      const c = offense.find(p => p.id === "O6") || { x: 50, y: 17 };
      x = c.x;
      y = c.y;
      matchedCapId = c.id || null;
    } else if (/point|perimeter|top/i.test(text)) {
      const c = offense.find(p => p.id === "O3") || { x: 50, y: 42 };
      x = c.x;
      y = c.y;
      matchedCapId = c.id || null;
    } else if (actions[idx]?.points?.length) {
      const end = actions[idx].points[actions[idx].points.length - 1];
      x = end.x;
      y = end.y;
    } else {
      x = 26 + ((idx * 24) % 52);
      y = 20 + ((idx * 11) % 24);
    }

    // Offset slightly if multiple pins hit exact same coordinate
    const key = `${Math.round(x)}-${Math.round(y)}`;
    if (usedKeys.has(key)) {
      x = clampCoordX(x + (idx % 2 === 0 ? 5 : -5), x);
      y = clampCoordY(y + 4, y);
    }
    usedKeys.add(`${Math.round(x)}-${Math.round(y)}`);

    const words = text.split(/\s+/);
    const label = words.slice(0, 5).join(" ").replace(/[.,;:!?]+$/, "");
    pins.push({
      id: `iss-${idx + 1}`,
      x: Number(Math.max(6, Math.min(94, x)).toFixed(1)),
      y: Number(Math.max(8, Math.min(62, y)).toFixed(1)),
      label: label || `Note ${idx + 1}`,
      detail: text,
      ...(matchedCapId ? { capId: matchedCapId } : {})
    });
  });

  return pins;
}

function clampRange(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

function round1(val) {
  return Number(Number(val).toFixed(1));
}

/**
 * Deterministic post-processor that adds realistic, non-destructive automatic
 * defensive shifts (man-up zone slides / even-strength goal-side recovery & help)
 * and goalkeeper (GK) goal-mouth tracking on beats where the coach or AI did not
 * already supply explicit defender or GK moves.
 */
export function applyAutoDefensiveAndGoalieShift({
  offense = [],
  defense = [],
  actions = [],
  initialBallHolder = "",
  formation = "",
  courtMode = "half"
} = {}) {
  const safeActions = Array.isArray(actions) ? actions.filter(Boolean) : [];
  if (safeActions.length === 0) return [];

  const safeOffense = Array.isArray(offense) ? offense.filter(p => p && p.id) : [];
  const safeDefense = Array.isArray(defense) ? defense.filter(p => p && p.id) : [];
  const fieldDefense = safeDefense.filter(d => String(d.id).toUpperCase() !== "GK");
  const explicitGkCap = safeDefense.find(d => String(d.id).toUpperCase() === "GK");

  const isFullCourt = String(courtMode || "").toLowerCase() === "full";
  let attackRight = true;
  if (isFullCourt) {
    const shotPt = safeActions
      .find(a => a.kind === "shot" && Array.isArray(a.points) && a.points.length >= 2)
      ?.points?.slice(-1)?.[0];
    if (shotPt) {
      attackRight = Number(shotPt.x) >= 50;
    } else if (explicitGkCap) {
      attackRight = Number(explicitGkCap.x) >= 50;
    } else if (safeDefense.length > 0) {
      const avgDefX = safeDefense.reduce((acc, d) => acc + Number(d.x ?? 50), 0) / safeDefense.length;
      attackRight = avgDefX >= 50;
    }
  }

  let curGk = explicitGkCap
    ? { x: Number(explicitGkCap.x), y: Number(explicitGkCap.y) }
    : isFullCourt
      ? { x: attackRight ? 95.5 : 4.5, y: 34 }
      : { x: 50, y: 8.5 };

  const posMap = new Map();
  const baseDefMap = new Map();
  for (const o of safeOffense) {
    posMap.set(o.id, { x: Number(o.x), y: Number(o.y) });
  }
  for (const d of fieldDefense) {
    const pt = { x: Number(d.x), y: Number(d.y) };
    posMap.set(d.id, { ...pt });
    baseDefMap.set(d.id, { ...pt });
  }
  posMap.set("GK", { ...curGk });

  const firstBallAction = safeActions.find(a => a.kind === "pass" || a.kind === "shot");
  let ballHolderId =
    (initialBallHolder && posMap.has(initialBallHolder) && initialBallHolder) ||
    (firstBallAction?.actorId && posMap.has(firstBallAction.actorId) && firstBallAction.actorId) ||
    safeOffense[0]?.id ||
    null;
  const initBallPos = (ballHolderId && posMap.get(ballHolderId)) || { x: 50, y: 30 };
  let ballX = initBallPos.x;
  let ballY = initBallPos.y;
  let prevBallX = ballX;
  let prevBallY = ballY;

  const isManUp =
    safeOffense.length > fieldDefense.length ||
    /6v5|6-on-5|5v4|5-on-4|4v3|4-on-3|man-?up/i.test(String(formation || "")) ||
    (fieldDefense.length > 0 && /4-2|3-2|2-2/i.test(String(formation || "")));

  // Identify bottom center/post defender for man-up zone slides
  let bottomPostDefId = null;
  if (fieldDefense.length > 0) {
    const bottomPool = fieldDefense.filter(d => Number(d.y) <= 24);
    const candidates = bottomPool.length > 0 ? bottomPool : fieldDefense;
    let bestScore = Infinity;
    for (const d of candidates) {
      const score = isFullCourt
        ? Math.abs(Number(d.y) - 34) + Math.abs(Number(d.x) - (attackRight ? 88 : 12)) * 2
        : Math.abs(Number(d.x) - 50) + Math.max(0, Number(d.y) - 20) * 2;
      if (score < bestScore) {
        bestScore = score;
        bottomPostDefId = d.id;
      }
    }
  }

  // Pair each defender 1-to-1 with nearest offensive mark for even-strength shadowing
  const defMarkMap = new Map();
  if (!isManUp && fieldDefense.length > 0 && safeOffense.length > 0) {
    const usedOff = new Set();
    for (const d of fieldDefense) {
      let bestOff = null;
      let bestDist = Infinity;
      for (const o of safeOffense) {
        if (usedOff.has(o.id)) continue;
        const dist = Math.hypot(Number(o.x) - Number(d.x), Number(o.y) - Number(d.y));
        if (dist < bestDist) {
          bestDist = dist;
          bestOff = o;
        }
      }
      if (!bestOff) {
        for (const o of safeOffense) {
          const dist = Math.hypot(Number(o.x) - Number(d.x), Number(o.y) - Number(d.y));
          if (dist < bestDist) {
            bestDist = dist;
            bestOff = o;
          }
        }
      }
      if (bestOff) {
        usedOff.add(bestOff.id);
        defMarkMap.set(d.id, bestOff.id);
      }
    }
  }

  const maxBeat = safeActions.reduce(
    (mx, a) => Math.max(mx, Math.max(1, Math.round(Number(a?.beat) || 1))),
    1
  );
  const offenseIdSet = new Set(safeOffense.map(o => o.id));
  const generatedActions = [];

  for (let b = 1; b <= maxBeat; b++) {
    const beatActs = safeActions.filter(a => Math.max(1, Math.round(Number(a?.beat) || 1)) === b);
    if (beatActs.length === 0) continue;

    const explicitMovedCaps = new Set(
      beatActs
        .filter(a => a.kind === "move" || a.kind === "swim")
        .map(a => {
          const raw = String(a.actorId || "");
          return raw.toUpperCase() === "GK" ? "GK" : raw;
        })
    );

    const offMovedDistMap = new Map();
    for (const a of beatActs) {
      if ((a.kind === "move" || a.kind === "swim") && Array.isArray(a.points) && a.points.length >= 2) {
        const rawId = String(a.actorId || "");
        const actorId = rawId.toUpperCase() === "GK" ? "GK" : rawId;
        const endPt = a.points[a.points.length - 1];
        const prevPos = posMap.get(actorId) || a.points[0];
        const movedDist = Math.hypot(Number(endPt.x) - prevPos.x, Number(endPt.y) - prevPos.y);
        const nextPt = { x: Number(endPt.x), y: Number(endPt.y) };
        posMap.set(actorId, nextPt);
        if (actorId === "GK") {
          curGk = { ...nextPt };
        } else if (offenseIdSet.has(actorId) && movedDist >= 4) {
          offMovedDistMap.set(actorId, movedDist);
        }
      }
    }

    const passActs = beatActs.filter(a => a.kind === "pass");
    const shotActs = beatActs.filter(a => a.kind === "shot");
    const carrierMoved = Boolean(ballHolderId && explicitMovedCaps.has(ballHolderId));
    const isBallBeat = passActs.length > 0 || shotActs.length > 0 || carrierMoved;

    let shotTargetPt = null;
    if (passActs.length > 0) {
      const lastPass = passActs[passActs.length - 1];
      if (lastPass.toId && lastPass.toId !== "GOAL" && posMap.has(lastPass.toId)) {
        ballHolderId = lastPass.toId;
        const recvPos = posMap.get(lastPass.toId);
        ballX = recvPos.x;
        ballY = recvPos.y;
      } else if (Array.isArray(lastPass.points) && lastPass.points.length >= 2) {
        const endPt = lastPass.points[lastPass.points.length - 1];
        ballX = Number(endPt.x);
        ballY = Number(endPt.y);
      }
    } else if (shotActs.length > 0) {
      const lastShot = shotActs[shotActs.length - 1];
      const shooterPos =
        (lastShot.actorId && posMap.get(lastShot.actorId)) ||
        (Array.isArray(lastShot.points) && lastShot.points[0]) ||
        { x: ballX, y: ballY };
      ballHolderId = lastShot.actorId || ballHolderId;
      ballX = Number(shooterPos.x);
      ballY = Number(shooterPos.y);
      if (Array.isArray(lastShot.points) && lastShot.points.length >= 2) {
        shotTargetPt = lastShot.points[lastShot.points.length - 1];
      }
    } else if (ballHolderId && posMap.has(ballHolderId)) {
      const cPos = posMap.get(ballHolderId);
      ballX = cPos.x;
      ballY = cPos.y;
    }

    const ballMovedDist = Math.hypot(ballX - prevBallX, ballY - prevBallY);
    const ballLateralDelta = isFullCourt ? Math.abs(ballY - prevBallY) : Math.abs(ballX - prevBallX);
    const anyOffenseDrove = offMovedDistMap.size > 0;

    if (isBallBeat || anyOffenseDrove) {
      // 1. Goalkeeper (GK) goal-mouth lateral tracking
      if (!explicitMovedCaps.has("GK")) {
        let nextGkX;
        let nextGkY;
        if (isFullCourt) {
          const nearAttackingGoal = attackRight ? ballX >= 52 : ballX <= 48;
          if (nearAttackingGoal) {
            const closePost = Math.abs(ballY - 34) < 16;
            nextGkX = attackRight
              ? round1(clampRange(95.5 - (closePost ? 1.0 : 0.4), 94.4, 95.5))
              : round1(clampRange(4.5 + (closePost ? 1.0 : 0.4), 4.5, 5.6));
            const rawTargetY =
              shotTargetPt && Math.abs(Number(shotTargetPt.y) - 34) >= 2 && Math.abs(Number(shotTargetPt.y) - 34) <= 10
                ? Number(shotTargetPt.y)
                : 34 + (ballY - 34) * 0.16;
            nextGkY = round1(clampRange(rawTargetY, 27.5, 40.5));
          } else {
            nextGkX = curGk.x;
            nextGkY = curGk.y;
          }
        } else {
          const aimedCorner =
            shotTargetPt &&
            Math.abs(Number(shotTargetPt.x) - 50) >= 2 &&
            Math.abs(Number(shotTargetPt.x) - 50) <= 10;
          nextGkX = round1(
            clampRange(
              aimedCorner ? Number(shotTargetPt.x) : 50 + (ballX - 50) * 0.16,
              42.5,
              57.5
            )
          );
          nextGkY = round1(
            clampRange(8.5 + (Math.abs(ballX - 50) < 18 ? 1.0 : 0.4), 8.5, 9.6)
          );
        }

        if (Math.hypot(nextGkX - curGk.x, nextGkY - curGk.y) >= 0.9) {
          generatedActions.push({
            id: `auto-${b}-GK`,
            beat: b,
            kind: "move",
            actorId: "GK",
            toId: null,
            passType: null,
            autoGenerated: true,
            points: [
              { x: round1(curGk.x), y: round1(curGk.y) },
              { x: nextGkX, y: nextGkY }
            ]
          });
          curGk = { x: nextGkX, y: nextGkY };
          posMap.set("GK", { ...curGk });
        }
      }

      // 2. Field defenders (X1..Xn) auto shift / recovery
      for (const d of fieldDefense) {
        if (explicitMovedCaps.has(d.id)) continue;
        const curPos = posMap.get(d.id) || { x: Number(d.x), y: Number(d.y) };
        const basePos = baseDefMap.get(d.id) || curPos;
        let targetX = curPos.x;
        let targetY = curPos.y;

        if (isManUp) {
          if (ballLateralDelta >= 4 || passActs.length > 0 || shotActs.length > 0 || anyOffenseDrove) {
            if (isFullCourt) {
              const ballNormY = clampRange((ballY - 34) / 24, -1, 1);
              const isPostDef = d.id === bottomPostDefId && Math.abs(basePos.y - 34) <= 8;
              if (isPostDef) {
                targetY = clampRange(basePos.y + ballNormY * 7, 26, 42);
                targetX = basePos.x + (attackRight ? -1 : 1) * (Math.abs(ballX - (attackRight ? 95.5 : 4.5)) > 16 ? 1.5 : -0.5);
              } else {
                const shiftY = clampRange((ballY - basePos.y) * 0.22, -6, 6);
                const shiftX = clampRange((ballX - basePos.x) * 0.16, -4, 4);
                targetX = basePos.x + shiftX;
                targetY = basePos.y + shiftY;
              }
            } else {
              const ballNorm = clampRange((ballX - 50) / 36, -1, 1);
              const isPostDef = d.id === bottomPostDefId && Math.abs(basePos.x - 50) <= 8;
              const isOppositeTop = basePos.y >= 24 && (basePos.x - 50) * (ballX - 50) < -9;

              if (isPostDef) {
                const postTargetX = ballX >= 50 ? 57 : 43;
                const blend = Math.min(1, Math.abs(ballX - 50) / 30);
                const rawPostX = basePos.x + (postTargetX - basePos.x) * blend;
                targetX = clampRange(rawPostX, basePos.x - 8, basePos.x + 8);
                targetY = basePos.y + (ballY > 25 ? 1.5 : -0.5);
              } else if (isOppositeTop) {
                const inwardSign = basePos.x < 50 ? 1 : -1;
                const pinchAmt = Math.min(8, Math.abs(50 - basePos.x) * 0.6) * Math.abs(ballNorm);
                targetX = basePos.x + inwardSign * pinchAmt;
                targetY = basePos.y - 2.5 * Math.abs(ballNorm);
              } else {
                const shiftX = clampRange((ballX - basePos.x) * 0.22, -6, 6);
                const shiftY = clampRange((ballY - basePos.y) * 0.16, -4, 4);
                targetX = basePos.x + shiftX;
                targetY = basePos.y + shiftY;
              }
            }
          }
        } else {
          // Even-strength: shadow driving mark goal-side (~70% recovery) or subtle help shift
          const markId = defMarkMap.get(d.id);
          const markPos = markId ? posMap.get(markId) : null;
          const markMoveDist = markId ? offMovedDistMap.get(markId) || 0 : 0;

          if (markPos && markMoveDist >= 4) {
            if (isFullCourt) {
              const goalX = attackRight ? 95.5 : 4.5;
              const goalAnchorX = markPos.x + (goalX > markPos.x ? 4.5 : -4.5);
              const goalAnchorY = markPos.y + (34 - markPos.y) * 0.12;
              targetX = curPos.x + (goalAnchorX - curPos.x) * 0.7;
              targetY = curPos.y + (goalAnchorY - curPos.y) * 0.7;
            } else {
              const goalAnchorX = markPos.x + (50 - markPos.x) * 0.12;
              const goalAnchorY = Math.max(12, markPos.y - 4.5);
              targetX = curPos.x + (goalAnchorX - curPos.x) * 0.7;
              targetY = curPos.y + (goalAnchorY - curPos.y) * 0.7;
            }
          } else if (ballMovedDist >= 8) {
            const dx = ballX - curPos.x;
            const dy = ballY - curPos.y;
            const dist = Math.hypot(dx, dy);
            if (dist > 1) {
              const step = clampRange(ballMovedDist * 0.12, 2.0, 3.8);
              const candX = curPos.x + (dx / dist) * step;
              const candY = curPos.y + (dy / dist) * step;
              targetX = clampRange(candX, basePos.x - 4, basePos.x + 4);
              targetY = clampRange(candY, basePos.y - 4, basePos.y + 4);
            }
          }
        }

        const clampedX = round1(isFullCourt ? clampRange(targetX, 6, 94) : clampRange(targetX, 12, 88));
        const clampedY = round1(isFullCourt ? clampRange(targetY, 10, 58) : clampRange(targetY, 12, 46));
        if (Math.hypot(clampedX - curPos.x, clampedY - curPos.y) >= 1.5) {
          generatedActions.push({
            id: `auto-${b}-${d.id}`,
            beat: b,
            kind: "move",
            actorId: d.id,
            toId: null,
            passType: null,
            autoGenerated: true,
            points: [
              { x: round1(curPos.x), y: round1(curPos.y) },
              { x: clampedX, y: clampedY }
            ]
          });
          posMap.set(d.id, { x: clampedX, y: clampedY });
        }
      }
    }

    prevBallX = ballX;
    prevBallY = ballY;
  }

  if (generatedActions.length === 0) {
    return safeActions
      .map((a, idx) => ({ a, idx, beat: Math.max(1, Math.round(Number(a?.beat) || 1)) }))
      .sort((x, y) => x.beat - y.beat || x.idx - y.idx)
      .map(x => x.a);
  }

  const tagged = [
    ...safeActions.map((a, idx) => ({
      a,
      isAuto: false,
      idx,
      beat: Math.max(1, Math.round(Number(a?.beat) || 1))
    })),
    ...generatedActions.map((a, idx) => ({
      a,
      isAuto: true,
      idx,
      beat: a.beat
    }))
  ];
  tagged.sort((x, y) => {
    if (x.beat !== y.beat) return x.beat - y.beat;
    if (x.isAuto !== y.isAuto) return x.isAuto ? 1 : -1;
    return x.idx - y.idx;
  });
  return tagged.map(item => item.a);
}

/**
 * Converts a Coach's real-time marker strokes and/or PNG whiteboard sketch
 * into a formalized, multi-step animated play matching /api/coach/text-to-play output.
 */
export async function convertSketchImageToPlay({
  apiKey,
  fallbackApiKey = "",
  model = DEFAULT_GEMINI_MODEL,
  projectId = "",
  imageBase64 = "",
  strokes = [],
  formation = "6-on-5 (4-2)",
  title = "Timeout Play",
  players = [],
  offense = [],
  defense = [],
  blankCanvas = false,
  tacticalContext = null
}) {
  const apiKeys = resolveGeminiApiKeyCandidates(apiKey, fallbackApiKey);
  const cleanB64 = String(imageBase64 || "").replace(/^data:image\/\w+;base64,/, "").trim();
  const maxField = getMaxFieldCapsForContext(tacticalContext);
  const tacticalBlock = formatBlockPrefix(tacticalContext);

  // 1. Normalize & chronologically sort strokes, preserving sequence telemetry additively
  const rawNormalized = (Array.isArray(strokes) ? strokes : [])
    .map((st, idx) => {
      const rawPts = Array.isArray(st?.points) ? st.points : Array.isArray(st?.pts) ? st.pts : [];
      const pts = rawPts
        .filter(pt => pt && Number.isFinite(Number(pt.x)) && Number.isFinite(Number(pt.y)))
        .map(pt => ({ x: clampCoordX(pt.x, 50), y: clampCoordY(pt.y, 34) }));
      if (pts.length === 0) return null;

      const seq = Number.isFinite(Number(st?.seq)) ? Number(st.seq) : idx + 1;
      let startedAtMs = Number.isFinite(Number(st?.startedAtMs)) ? Number(st.startedAtMs) : null;
      let endedAtMs = Number.isFinite(Number(st?.endedAtMs)) ? Number(st.endedAtMs) : null;
      let durationMs = Number.isFinite(Number(st?.durationMs)) ? Math.max(0, Number(st.durationMs)) : null;

      if (durationMs === null && startedAtMs !== null && endedAtMs !== null) {
        durationMs = Math.max(0, endedAtMs - startedAtMs);
      } else if (endedAtMs === null && startedAtMs !== null && durationMs !== null) {
        endedAtMs = startedAtMs + durationMs;
      } else if (startedAtMs === null && endedAtMs !== null && durationMs !== null) {
        startedAtMs = endedAtMs - durationMs;
      }

      const pauseBeforeMs = Number.isFinite(Number(st?.pauseBeforeMs))
        ? Math.max(0, Number(st.pauseBeforeMs))
        : null;

      const metrics = computePolylineMetrics(pts);
      const rawShape = typeof st?.shapeHint === "string" ? st.shapeHint.trim().toLowerCase() : "";
      const shapeHint = VALID_SKETCH_SHAPE_HINTS.has(rawShape)
        ? rawShape
        : inferSketchShapeHint(pts, metrics);

      const hasExplicitColor = Boolean(typeof st?.color === "string" && st.color.trim());
      return {
        _origIdx: idx,
        seq,
        startedAtMs,
        endedAtMs,
        durationMs,
        pauseBeforeMs,
        shapeHint,
        hasExplicitColor,
        color: String(st?.color || "#38D6F5"),
        pts,
        metrics,
        role: null,
        arrowheadTicks: []
      };
    })
    .filter(Boolean);

  rawNormalized.sort((a, b) => {
    if (a.seq !== b.seq) return a.seq - b.seq;
    const aStart = a.startedAtMs ?? Number.MAX_SAFE_INTEGER;
    const bStart = b.startedAtMs ?? Number.MAX_SAFE_INTEGER;
    if (aStart !== bStart) return aStart - bStart;
    return a._origIdx - b._origIdx;
  });

  const cleanStrokes = rawNormalized.map((st, i) => {
    if (st.pauseBeforeMs === null && i > 0) {
      const prev = rawNormalized[i - 1];
      if (st.startedAtMs !== null && prev.endedAtMs !== null) {
        st.pauseBeforeMs = Math.max(0, st.startedAtMs - prev.endedAtMs);
      }
    }
    return { ...st, idx: i + 1 };
  });

  if (!cleanB64 && cleanStrokes.length === 0) {
    throw new Error("Draw at least one marker stroke on the pool before converting.");
  }

  // 2. Merge provided players/offense/defense & evaluate blank-canvas extraction eligibility
  const normBase = normalizeCoachPlayForAI({ formation, title, players, offense, defense });
  const defaults = defaultCapsForFormation(formation, tacticalContext);
  const hasExplicitPlayers =
    normBase.offense.length > 0 ||
    normBase.defense.length > 0 ||
    (Array.isArray(players) && players.length > 0);
  const isBlankMode = Boolean(blankCanvas) || !hasExplicitPlayers;

  const approxCaps = [
    ...normBase.offense,
    ...normBase.defense,
    ...cleanStrokes
      .filter(s => s.shapeHint === "circle-o" || s.shapeHint === "dot" || s.shapeHint === "x-mark")
      .map((s, idx) => ({ id: `TMP${idx}`, x: s.metrics.centroid.x, y: s.metrics.centroid.y }))
  ];
  const findNearestApproxCap = (pt, maxDist = 14) => {
    let best = null;
    let bestD = maxDist;
    for (const c of approxCaps) {
      const d = Math.hypot(c.x - pt.x, c.y - pt.y);
      if (d < bestD) { bestD = d; best = c; }
    }
    return best;
  };

  // 3. Absorb hand-drawn arrowhead ticks (< 7u from preceding motion end, <= 10u length, < 1500ms)
  let lastMotionForTip = null;
  let lastInteractionEndedAtMs = null;
  let lastMotionEndCap = null;
  for (let i = 0; i < cleanStrokes.length; i++) {
    const cur = cleanStrokes[i];
    if (
      lastMotionForTip &&
      !detectIntersectingSlashPair(lastMotionForTip, cur) &&
      isArrowheadTickForMotion(cur, lastMotionForTip, lastInteractionEndedAtMs, lastMotionEndCap, findNearestApproxCap)
    ) {
      cur.role = "arrowhead-tick";
      cur.absorbedIntoSeq = lastMotionForTip.seq;
      lastMotionForTip.arrowheadTicks.push(cur);
      lastInteractionEndedAtMs = cur.endedAtMs ?? lastInteractionEndedAtMs;
      continue;
    }

    if (cur.shapeHint === "line-motion" || cur.shapeHint === "curved-motion") {
      lastMotionForTip = cur;
      lastInteractionEndedAtMs = cur.endedAtMs;
      lastMotionEndCap = findNearestApproxCap(cur.metrics.endPt, 9);
    } else {
      lastMotionForTip = null;
      lastInteractionEndedAtMs = cur.endedAtMs;
      lastMotionEndCap = null;
    }
  }

  // 4. Detect intersecting short slash pairs -> x-mark defense caps when extracting players
  if (isBlankMode) {
    for (let i = 0; i < cleanStrokes.length; i++) {
      const s1 = cleanStrokes[i];
      if (s1.role !== null || s1.shapeHint !== "line-motion") continue;
      for (let j = i + 1; j < cleanStrokes.length; j++) {
        const s2 = cleanStrokes[j];
        if (s2.role !== null || s2.shapeHint !== "line-motion") continue;
        const hit = detectIntersectingSlashPair(s1, s2);
        if (hit) {
          s1.role = "defense-cap";
          s1.capCenter = hit;
          s1.pairedSeq = s2.seq;
          s2.role = "slash-pair-tail";
          s2.pairedIntoSeq = s1.seq;
          break;
        }
      }
    }
  }

  // 5. Partition setup player shapes (O / X) vs motion strokes
  const firstMotionIdx = cleanStrokes.findIndex(
    s => s.role === null && (s.shapeHint === "line-motion" || s.shapeHint === "curved-motion")
  );
  const rawOffCandidates = [];
  const rawDefCandidates = [];
  const motionStrokes = [];

  for (let i = 0; i < cleanStrokes.length; i++) {
    const st = cleanStrokes[i];
    if (st.role === "arrowhead-tick" || st.role === "slash-pair-tail") continue;
    if (st.role === "defense-cap") {
      rawDefCandidates.push({ stroke: st, center: st.capCenter });
      continue;
    }
    if (st.shapeHint === "x-mark") {
      if (isBlankMode) {
        st.role = "defense-cap";
        st.capCenter = st.metrics.centroid;
        rawDefCandidates.push({ stroke: st, center: st.metrics.centroid });
      } else {
        st.role = "marker";
      }
      continue;
    }
    if (st.shapeHint === "ball") {
      st.role = "ball-marker";
      st.capCenter = st.metrics.centroid;
      continue;
    }
    if (st.shapeHint === "circle-o" || st.shapeHint === "dot") {
      const offenseEligible = !isDefenseStrokeColor(st.color) || firstMotionIdx === -1 || i < firstMotionIdx;
      if (isBlankMode && offenseEligible) {
        st.role = "offense-cap";
        st.capCenter = st.metrics.centroid;
        rawOffCandidates.push({ stroke: st, center: st.metrics.centroid });
      } else {
        st.role = "marker";
      }
      continue;
    }
    motionStrokes.push(st);
  }

  // 6. Spatial water polo cap numbering for extracted O / X shapes
  const usedOffNums = new Set(
    normBase.offense.map(p => String(p.num || String(p.id || "").replace(/^O/i, "")).trim()).filter(Boolean)
  );
  const usedDefNums = new Set(
    normBase.defense.map(p => String(p.num || p.id || "").replace(/^X/i, "").trim()).filter(Boolean)
  );

  const maxOffExtract = maxField < 6 ? maxField : 7;
  const maxDefExtract = maxField < 6 ? maxField + 1 : 7;
  const extractedOffense = rawOffCandidates.slice(0, maxOffExtract).map(({ stroke, center }) => {
    const num = assignWaterPoloNumberByZone(center.x, center.y, usedOffNums, { team: "O", maxField });
    const cap = { id: `O${num}`, num: String(num), x: center.x, y: center.y };
    stroke.extractedCapId = cap.id;
    return cap;
  });

  const offensePoolForDefMatch = [...normBase.offense, ...extractedOffense];
  const rawExtractedDefense = rawDefCandidates.slice(0, maxDefExtract).map(({ stroke, center }) => {
    const num = assignWaterPoloNumberByZone(center.x, center.y, usedDefNums, {
      team: "X",
      offenseCaps: offensePoolForDefMatch,
      maxField
    });
    const cap = num === "GK"
      ? { id: "GK", num: "GK", x: center.x, y: center.y }
      : { id: `X${num}`, num: `X${num}`, x: center.x, y: center.y };
    stroke.extractedCapId = cap.id;
    return cap;
  });
  const extractedDefense = maxField < 6 ? capPlayerListToFormat(rawExtractedDefense, maxField) : rawExtractedDefense;

  let baseOffense;
  let baseDefense;
  if (blankCanvas) {
    baseOffense = [...normBase.offense, ...extractedOffense];
    baseDefense = [...normBase.defense, ...extractedDefense];
  } else if (hasExplicitPlayers) {
    baseOffense = normBase.offense.length ? normBase.offense : defaults.offense;
    baseDefense = normBase.defense.length ? normBase.defense : defaults.defense;
  } else if (extractedOffense.length > 0 || extractedDefense.length > 0) {
    baseOffense = extractedOffense;
    baseDefense = extractedDefense;
  } else {
    baseOffense = defaults.offense;
    baseDefense = defaults.defense;
  }

  // Resolve any starting "ball" marker stroke to the nearest offensive cap
  let explicitBallHolderId = null;
  for (const st of cleanStrokes) {
    if (st.role !== "ball-marker") continue;
    let bestCap = null;
    let bestDist = Infinity;
    for (const oc of baseOffense) {
      const d = Math.hypot(oc.x - st.capCenter.x, oc.y - st.capCenter.y);
      if (d < bestDist) {
        bestDist = d;
        bestCap = oc;
      }
    }
    st.ballHolderCapId = bestCap?.id || null;
    if (!explicitBallHolderId && st.ballHolderCapId) {
      explicitBallHolderId = st.ballHolderCapId;
    }
  }

  // 7. Chronological Multi-Beat Grouping & Action Resolution against live cap positions
  const liveCaps = new Map([...baseOffense, ...baseDefense].map(c => [c.id, { ...c }]));
  const findNearestLiveCap = (pt, maxDist = 14, preferDefense = null) => {
    const searchPool = (pool) => {
      let best = null;
      let bestD = maxDist;
      for (const c of pool) {
        const d = Math.hypot(c.x - pt.x, c.y - pt.y);
        if (d < bestD) { bestD = d; best = c; }
      }
      return best;
    };
    const allLive = Array.from(liveCaps.values());
    if (preferDefense === true) {
      const defHit = searchPool(allLive.filter(c => /^[XD]|^GK$/i.test(c.id)));
      if (defHit) return defHit;
    } else if (preferDefense === false) {
      const offHit = searchPool(allLive.filter(c => /^O/i.test(c.id)));
      if (offHit) return offHit;
    }
    return searchPool(allLive);
  };

  let currentBeat = 1;
  const actorsInBeat = new Set();
  const receiversInBeat = new Set();
  let prevMotion = null;
  const resolvedActions = [];

  for (let mIdx = 0; mIdx < motionStrokes.length; mIdx++) {
    const st = motionStrokes[mIdx];
    const startPt = st.metrics.startPt;
    const endPt = st.metrics.endPt;
    const defColor = isDefenseStrokeColor(st.color);
    const startCap = findNearestLiveCap(startPt, 16, defColor);
    const actorId = startCap?.id || (defColor ? (baseDefense[0]?.id || "X1") : (baseOffense[0]?.id || "O1"));
    const endGoal = endPt.x >= 34 && endPt.x <= 66 && endPt.y <= 14;
    const endCap = endGoal ? null : findNearestLiveCap(endPt, 14, null);
    const intent = describeStrokeIntent(st.color);
    const isPassColor = intent.includes("pass");
    const kind = endGoal && isPassColor ? "shot" : isPassColor ? "pass" : "move";
    const toId = kind === "shot" ? "GOAL" : kind === "pass" && endCap && endCap.id !== actorId ? endCap.id : null;
    const passType = kind === "shot" ? "shot" : kind === "pass" ? (st.shapeHint === "curved-motion" ? "lob" : "dry") : null;

    let beatTransition = "START";
    if (mIdx > 0 && prevMotion) {
      const gapFromPrevMotionEnd =
        st.startedAtMs !== null && prevMotion.lastInteractionEndedAtMs !== null
          ? Math.max(0, st.startedAtMs - prevMotion.lastInteractionEndedAtMs)
          : null;
      const effectivePauseMs =
        st.pauseBeforeMs !== null && gapFromPrevMotionEnd !== null
          ? Math.max(st.pauseBeforeMs, gapFromPrevMotionEnd)
          : st.pauseBeforeMs !== null
            ? st.pauseBeforeMs
            : gapFromPrevMotionEnd;
      const hasTiming = effectivePauseMs !== null;
      const prevEndDist = Math.hypot(startPt.x - prevMotion.endPt.x, startPt.y - prevMotion.endPt.y);
      const isSameActor = Boolean(actorId && actorsInBeat.has(actorId));
      const isPassReceiver = Boolean(actorId && receiversInBeat.has(actorId));
      const startsNearPrevEnd =
        prevEndDist <= 8 || (prevEndDist <= 12 && (isPassReceiver || isSameActor || !startCap));

      const shouldAdvance =
        !hasTiming ||
        effectivePauseMs >= 650 ||
        startsNearPrevEnd ||
        isSameActor ||
        isPassReceiver;

      if (shouldAdvance) {
        currentBeat += 1;
        actorsInBeat.clear();
        receiversInBeat.clear();
        beatTransition = "NEW";
      } else {
        beatTransition = "SAME";
      }
    }

    st.computedBeat = currentBeat;
    st.beatTransition = beatTransition;
    st.computedActorId = actorId;
    st.computedStartCapId = startCap?.id || null;
    st.computedEndCapId = endCap?.id || null;
    st.computedEndGoal = endGoal;
    st.computedKind = kind;
    st.computedToId = toId;

    resolvedActions.push({
      id: `sk-${Date.now()}-${mIdx}`,
      beat: currentBeat,
      kind,
      actorId,
      toId,
      passType,
      points: st.pts
    });

    actorsInBeat.add(actorId);
    if (kind === "pass" && toId && toId !== "GOAL") {
      receiversInBeat.add(toId);
    }
    if (kind === "move" && startCap) {
      liveCaps.set(startCap.id, { ...startCap, x: endPt.x, y: endPt.y });
    }

    const lastTick = st.arrowheadTicks?.length ? st.arrowheadTicks[st.arrowheadTicks.length - 1] : null;
    prevMotion = {
      ...st,
      actorId,
      toId,
      kind,
      endPt,
      beat: currentBeat,
      lastInteractionEndedAtMs: lastTick?.endedAtMs ?? st.endedAtMs
    };
  }

  const buildDeterministicFromStrokes = () => {
    const firstBall =
      explicitBallHolderId ||
      resolvedActions.find(a => a.kind === "pass" || a.kind === "shot")?.actorId ||
      baseOffense[0]?.id ||
      "O1";
    const outFormation = String(formation || "6-on-5");
    const shiftedActions = applyAutoDefensiveAndGoalieShift({
      offense: baseOffense,
      defense: baseDefense,
      actions: resolvedActions,
      initialBallHolder: firstBall,
      formation: outFormation
    });
    const resolvedFallbackTitle = resolveTacticalPlayTitle(title, {
      offense: baseOffense,
      defense: baseDefense,
      actions: shiftedActions,
      formation: outFormation,
      side: /5-on-6|5v6|def/i.test(outFormation) ? "defense" : "offense"
    });
    return {
      aiMode: "stroke-geometry",
      title: resolvedFallbackTitle,
      side: /5-on-6|5v6|def/i.test(formation) ? "defense" : "offense",
      category: /6-on-5|6v5|4-2|3-3/.test(formation) ? "6-on-5" : /counter/.test(formation.toLowerCase()) ? "transition" : "half-court",
      formation: outFormation,
      shotClock: 18,
      initialBallHolder: firstBall,
      offense: baseOffense,
      defense: baseDefense,
      actions: shiftedActions,
      coachingNote: "Converted marker paths directly onto the board. Scrub steps to verify timing and pass types.",
      branchingReads: []
    };
  };

  if (!apiKeys.length) {
    if (cleanStrokes.length > 0) return buildDeterministicFromStrokes();
    throw new Error("Tactical AI service is not configured for image-only sketches.");
  }

  const timedStarts = cleanStrokes.map(s => s.startedAtMs).filter(v => v !== null);
  const t0Ms = timedStarts.length ? Math.min(...timedStarts) : null;

  const strokeDescriptions = cleanStrokes.map(st => {
    const tStr = st.startedAtMs !== null && t0Ms !== null
      ? `t=+${((st.startedAtMs - t0Ms) / 1000).toFixed(1)}s`
      : `seq=${st.seq}`;
    const pauseStr = st.pauseBeforeMs !== null ? `, pause=+${(st.pauseBeforeMs / 1000).toFixed(2)}s` : "";

    if (st.role === "offense-cap") {
      return `Seq ${st.seq} [${tStr}${pauseStr}, shape=${st.shapeHint}, color=${st.color}] -> EXTRACTED OFFENSE CAP ${st.extractedCapId} at (${st.capCenter.x}, ${st.capCenter.y})`;
    }
    if (st.role === "defense-cap") {
      return `Seq ${st.seq} [${tStr}${pauseStr}, shape=x-mark, color=${st.color}] -> EXTRACTED DEFENSE CAP ${st.extractedCapId} at (${st.capCenter.x}, ${st.capCenter.y})`;
    }
    if (st.role === "slash-pair-tail") {
      return `Seq ${st.seq} [${tStr}, shape=x-mark-slash-2, pairedInto=Seq ${st.pairedIntoSeq}]`;
    }
    if (st.role === "arrowhead-tick") {
      return `Seq ${st.seq} [${tStr}, shape=arrowhead-tick, absorbedInto=Seq ${st.absorbedIntoSeq}]`;
    }
    if (st.role === "ball-marker") {
      return `Seq ${st.seq} [${tStr}${pauseStr}, shape=ball, color=${st.color}] -> initialBallHolder near ${st.ballHolderCapId || "O1"} at (${st.capCenter.x}, ${st.capCenter.y})`;
    }
    if (st.role === "marker") {
      return `Seq ${st.seq} [${tStr}${pauseStr}, shape=${st.shapeHint}, color=${st.color}, role=annotation-marker] at (${st.metrics.centroid.x}, ${st.metrics.centroid.y})`;
    }

    const startPt = st.metrics.startPt;
    const endPt = st.metrics.endPt;
    const beatTag = st.beatTransition === "SAME"
      ? ` -> SAME BEAT ${st.computedBeat}`
      : ` -> ${st.beatTransition === "NEW" ? "NEW " : ""}BEAT ${st.computedBeat}`;
    const sampleStep = Math.max(1, Math.floor((st.pts.length - 1) / 4));
    const sampled = st.pts.filter((_, i) => i === 0 || i === st.pts.length - 1 || i % sampleStep === 0).slice(0, 6);
    const tickNote = st.arrowheadTicks?.length ? `, arrowheadBarbs=${st.arrowheadTicks.length}` : "";
    const goalShotMeta = st.computedEndGoal ? classifyShotPlacementForAI([startPt, endPt], false) : null;
    return `Seq ${st.seq} [${tStr}${pauseStr}${beatTag}, shape=${st.shapeHint}, color=${st.color}, likely=${describeStrokeIntent(st.color)}${tickNote}]: start (${startPt.x}, ${startPt.y})${st.computedStartCapId ? ` near ${st.computedStartCapId}` : ""} -> end (${endPt.x}, ${endPt.y})${st.computedEndGoal ? ` AT GOAL (aim=${goalShotMeta.shotPlacement}: ${goalShotMeta.shotPlacementLabel})` : st.computedEndCapId ? ` near ${st.computedEndCapId}` : ""}; waypoints=${JSON.stringify(sampled)}`;
  });

  const prompt = `
${tacticalBlock}You are an Olympic water polo coach & tactical animator.
Convert this coach's timeout sketch (formation: ${formation}, title: "${title}", canvasMode: ${blankCanvas ? "BLANK_CANVAS" : "BOARD"}) into a clean, multi-step animated play on our 2D pool coordinate system (x: 0..100 left-to-right, y: 0..68 top-to-bottom, goal center at x=50, y=6.5, 2m line at y=15.5, 5m line at y=34, 6m line at y=40).

Current caps on board:
Offense: ${JSON.stringify(baseOffense)}
Defense: ${JSON.stringify(baseDefense)}

${strokeDescriptions.length ? `Chronological pen-lift stroke sequence breakdown:\n${strokeDescriptions.join("\n")}\n` : ""}
Color, pen-lift timing & stroke rules:
- Cyan/blue strokes = player swim/drive paths ("move")
- Yellow/gold strokes = ball passes ("pass" with dry/wet/skip/lob) or shots onto goal ("shot", toId="GOAL")
- Red strokes = defensive shifts/rotations/blocks ("move")
- White/dark strokes = infer move, pass, or shot from nearest starting cap and ending target/goal.
- Honor the chronological pen-lift BEAT grouping above: pauses >= 650ms or sequential chains advance to a NEW beat, while rapid strokes (< 650ms) from a different actor stay simultaneous in the SAME beat.
- Preserve curved-motion paths with smooth intermediate waypoints (do not flatten curved drives/lobs into 2 points).
- Preserve exact shot target corners inside the goal mouth (x=38.5..46 near-side/left post, x=50 center, x=54..61.5 far/right post — do NOT recenter all shots to x=50) and note whether the finish is near-side, cross-goal, or center goal in coachingNote.
- Ignore absorbed arrowhead-tick strokes (they only mark arrow direction).
- If a shape=ball marker is listed, set initialBallHolder to that nearby offensive cap.
${isBlankMode ? "- BLANK CANVAS MODE: Honor the hand-drawn O (circle-o/dot) offense markers and X (x-mark / crossing slash pair) defense markers extracted above as the exact starting caps; do NOT invent extra preset formation caps." : `- Keep existing cap IDs (O1..O${maxField}, X1..X${maxField}, GK) consistent between offense/defense and actions.`}

AUTOMATIC DEFENSIVE SHIFT & GOALIE TRACKING:
- Coach Explicit Defense Takes Priority: If the coach drew red defensive strokes or explicitly indicates how specific defenders move, follow those exact defender strokes.
- Auto Defensive Reaction on Ball Movement: Whenever offensive passes/drives are drawn without corresponding red defensive strokes, automatically generate simultaneous "kind": "move" actions on those same beats for existing defenders on the board AND "actorId": "GK":
  - In Man-Up (6v5, 5v4, 4v3): shift the defensive box/triangle toward the ball side (bottom center/post defender slides across to front the strong-side post; weak-side top defender pinches inward toward the cross-post lane).
  - In Even-Strength (6v6, 5v5, 4v4): shadow offensive drives goal-side (~65-75% recovery so the tactical advantage remains clear) and subtly shift help defenders toward the ball.
  - Goalkeeper (GK): emit "actorId": "GK" "kind": "move" tracking the ball laterally across the goal mouth (x: 42.5..57.5, y: 8.5..9.6) on every ball-transfer beat.

Return STRICT JSON (no markdown fences):
{
  "title": "Concise 2-5 word tactical water polo play name (never generic like 'Play 1', 'Blank', or 'Timeout Play')",
  "side": "offense" | "defense",
  "category": "6-on-5" | "5-on-6" | "half-court" | "transition",
  "formation": "${formation}",
  "shotClock": 18,
  "initialBallHolder": "O1",
  "coachingNote": "1-2 sentences explaining the key read.",
  "branchingReads": ["Optional secondary read"],
  "offense": [{ "id": "O1", "num": "1", "x": 14, "y": 15 }],
  "defense": [{ "id": "X1", "num": "X1", "x": 22, "y": 18 }],
  "actions": [
    { "beat": 1, "kind": "move | pass | shot", "actorId": "O1", "toId": "O5 | GOAL | null", "passType": "dry | wet | skip | lob | shot | null", "points": [{ "x": 14, "y": 15 }, { "x": 30, "y": 14 }] }
  ]
}
`.trim();

  const parts = [];
  if (cleanB64) parts.push({ inlineData: { mimeType: "image/png", data: cleanB64 } });
  parts.push({ text: prompt });

  try {
    const res = await callGeminiGenerateContent({
      apiKey: apiKeys,
      model,
      tier: "VISION_TACTICAL",
      projectId,
      timeoutMs: 16000,
      payload: {
        contents: [{ role: "user", parts }],
        generationConfig: {
          responseMimeType: "application/json",
          temperature: 0.3,
          maxOutputTokens: 8192
        }
      }
    });

    const rawText = res.data?.candidates?.[0]?.content?.parts?.[0]?.text || "";
    const parsed = safeParseJson(rawText);
    const rawOutOff = sanitizePlayerList(parsed?.offense, "O", 1) || baseOffense;
    const rawOutDef = sanitizePlayerList(parsed?.defense, "X", 0) || baseDefense;
    const outOff = maxField < 6 ? capPlayerListToFormat(rawOutOff, maxField) : rawOutOff;
    const outDef = maxField < 6 ? capPlayerListToFormat(rawOutDef, maxField) : rawOutDef;
    const outCaps = new Map([...outOff, ...outDef].map(p => [p.id, p]));

    const actions = (Array.isArray(parsed?.actions) ? parsed.actions : [])
      .map((a, idx) => {
        const kind = ["move", "pass", "shot"].includes(a?.kind) ? a.kind : "move";
        const rawActorId = String(a?.actorId || outOff[0]?.id || "O1");
        const actorId = rawActorId.toUpperCase() === "GK" ? "GK" : rawActorId;
        if (maxField < 6 && actorId !== "GK" && !outCaps.has(actorId)) return null;
        const toId = a?.toId ? String(a.toId) : (kind === "shot" ? "GOAL" : null);
        if (maxField < 6 && toId && toId !== "GOAL" && !outCaps.has(toId)) return null;
        const startCap = outCaps.get(actorId);
        const endCap = toId && toId !== "GOAL" ? outCaps.get(toId) : null;
        let pts = Array.isArray(a?.points) && a.points.length >= 2
          ? a.points.map(pt => ({ x: clampCoordX(pt.x, 50), y: clampCoordY(pt.y, 28) }))
          : null;
        if (!pts && (startCap || actorId === "GK")) {
          const sx = startCap ? startCap.x : 50;
          const sy = startCap ? startCap.y : 8.5;
          pts = [
            { x: sx, y: sy },
            toId === "GOAL" ? { x: 50, y: 6.5 } : endCap ? { x: endCap.x, y: endCap.y } : { x: sx, y: sy }
          ];
        }
        if (!pts) return null;
        return {
          id: `sk-ai-${Date.now()}-${idx}`,
          beat: Math.max(1, Math.min(12, Math.round(Number(a?.beat) || 1))),
          kind,
          actorId,
          toId,
          passType: a?.passType ? String(a.passType) : (kind === "shot" ? "shot" : kind === "pass" ? "dry" : null),
          points: pts
        };
      })
      .filter(Boolean);

    if (!actions.length && cleanStrokes.length > 0) {
      return buildDeterministicFromStrokes();
    }

    const outFormation = String(parsed?.formation || formation);
    const initialBallHolder = String(parsed?.initialBallHolder || explicitBallHolderId || outOff[0]?.id || "O1");
    const shiftedActions = applyAutoDefensiveAndGoalieShift({
      offense: outOff,
      defense: outDef,
      actions,
      initialBallHolder,
      formation: outFormation
    });

    return {
      aiMode: "live-gemini",
      title: resolveTacticalPlayTitle(isGenericPlayTitle(parsed?.title) ? title : parsed?.title, {
        offense: outOff,
        defense: outDef,
        actions: shiftedActions,
        formation: outFormation,
        side: parsed?.side === "defense" ? "defense" : "offense"
      }),
      side: parsed?.side === "defense" ? "defense" : "offense",
      category: String(parsed?.category || "half-court"),
      formation: outFormation,
      shotClock: Math.max(4, Math.min(30, Math.round(Number(parsed?.shotClock) || 18))),
      initialBallHolder,
      offense: outOff,
      defense: outDef,
      actions: shiftedActions,
      coachingNote: sanitizeCoachingText(parsed?.coachingNote || "Converted coach marker sketch into animated sequence."),
      branchingReads: Array.isArray(parsed?.branchingReads)
        ? parsed.branchingReads.map(sanitizeCoachingText).filter(Boolean)
        : []
    };
  } catch (err) {
    if (cleanStrokes.length > 0) {
      return buildDeterministicFromStrokes();
    }
    throw err;
  }
}

/**
 * Reviews a Coach Whiteboard play (drawn player paths, Beat sequence, pass types:
 * dry/wet-set/skip/lob/shot) and returns verdict, strengths, suggestions, pinned issues & pauses.
 */
export async function reviewWhiteboardPlayWithGemini({ apiKey, fallbackApiKey = "", model, projectId, play, tacticalContext = null }) {
  const apiKeys = resolveGeminiApiKeyCandidates(apiKey, fallbackApiKey);
  const targetModel = model || DEFAULT_GEMINI_MODEL;
  const norm = normalizeCoachPlayForAI(play);
  const tacticalBlock = formatBlockPrefix(tacticalContext, play);

  const summary = {
    title: norm.title,
    formation: norm.formation,
    side: norm.side,
    category: norm.category,
    offense: norm.offense,
    defense: norm.defense,
    actions: norm.actions.map(a => ({
      beat: a.beat,
      kind: a.isOption ? "optionB" : a.kind,
      actorId: a.actorId,
      toId: a.toId || null,
      passType: a.passType || null,
      ...(a.shotPlacement ? { shotPlacement: a.shotPlacement, shotPlacementLabel: a.shotPlacementLabel } : {}),
      from: a.points?.[0] || null,
      to: a.points?.[a.points.length - 1] || null
    }))
  };

  const buildFallbackReview = () => {
    const passes = norm.actions.filter(a => a.kind === "pass");
    const moves = norm.actions.filter(a => a.kind === "move");
    const shots = norm.actions.filter(a => a.kind === "shot");
    const suggestions = [];
    const strengths = [];

    if (norm.actions.length > 0) {
      strengths.push(`Structured ${norm.actions.length}-action ${norm.formation} sequence across ${norm.maxBeat} step(s).`);
    } else {
      strengths.push(`${norm.formation} alignment has ${norm.offense.length} offensive caps positioned.`);
    }
    if (passes.length >= 2) {
      strengths.push("Multi-pass ball reversal forces horizontal defensive recovery.");
    }

    // Check tight offense spacing
    for (let i = 0; i < norm.offense.length; i++) {
      for (let j = i + 1; j < norm.offense.length; j++) {
        const a = norm.offense[i];
        const b = norm.offense[j];
        if (Math.hypot(a.x - b.x, a.y - b.y) < 11) {
          suggestions.push(`#${a.num} (${a.id}) and #${b.num} (${b.id}) start close together — widen spacing so one defender cannot guard both.`);
          break;
        }
      }
      if (suggestions.length >= 1) break;
    }

    if (passes.length === 0 && norm.actions.length > 0) {
      suggestions.push(`Add a crisp perimeter or entry pass from ${norm.initialBallHolder} before the finish to force a defensive shift.`);
    } else if (shots.length === 0) {
      const lastTarget = passes[passes.length - 1]?.toId || norm.initialBallHolder;
      suggestions.push(`Define a clear finishing shot from ${lastTarget} at the goal so players know the end trigger.`);
    }
    if (moves.length === 0) {
      suggestions.push("Add weak-side off-ball swim movement to occupy help defenders and widen the passing lane.");
    }
    if (!suggestions.length) {
      suggestions.push("Keep weak-side wing hips high on 2m so a skip pass threatens immediately if the defense pinches.");
    }

    const issues = deriveIssuePinsFromSuggestions(suggestions, norm.offense, norm.defense, norm.actions);
    const pauseBeat = passes[0]?.beat || shots[0]?.beat || 1;
    return {
      aiMode: "local-coach",
      verdict: norm.actions.length >= 2
        ? `${norm.title} creates clear rotation pressure across ${norm.maxBeat} steps.`
        : `Add movement and ball transfer steps to test defensive rotation.`,
      strengths,
      suggestions,
      issues,
      recommendedPauses: [
        `Pause at Step ${pauseBeat} right before the primary ball transfer so players read the help defender.`
      ]
    };
  };

  if (!apiKeys.length) {
    return buildFallbackReview();
  }

  const prompt = `
${tacticalBlock}You are an Olympic & NCAA Division I water polo head coach reviewing a play a coach drew on a tactical tablet board.

Play JSON (pool coords: x=0..100 left-to-right, y=0..68 top-to-bottom, goal at x=50, y=6.5; 2m line y=15.5; 5m line y=34; 6m line y=40):
${JSON.stringify(summary)}

Give crisp, high-IQ water polo feedback in STRICT JSON (no markdown fences, no emojis, no word "cage" — say "goal"):
{
  "verdict": "1 concise headline verdict sentence (max 14 words)",
  "strengths": ["1-2 concrete tactical strengths of this play"],
  "suggestions": ["2-3 specific, actionable water polo coaching suggestions (spacing, timing, pass type, or counter-risks)"],
  "issues": [
    {
      "id": "iss-1",
      "x": 33,
      "y": 36,
      "capId": "O4",
      "label": "3-5 word pin title",
      "detail": "1 crisp sentence explaining the tactical issue or adjustment at this pool spot"
    }
  ],
  "recommendedPauses": ["1-2 exact Step numbers where this play should be paused to quiz athletes, and why"]
}
`.trim();

  try {
    const { data, provider } = await callGeminiGenerateContent({
      apiKey: apiKeys,
      model: targetModel,
      tier: "VISION_TACTICAL",
      projectId,
      timeoutMs: 16000,
      payload: {
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: { responseMimeType: "application/json", temperature: 0.3, maxOutputTokens: 2048 }
      }
    });

    const parsed = safeParseJson(data?.candidates?.[0]?.content?.parts?.[0]?.text || "");
    const strengths = Array.isArray(parsed?.strengths) ? parsed.strengths.map(sanitizeCoachingText).filter(Boolean) : [];
    const suggestions = Array.isArray(parsed?.suggestions) ? parsed.suggestions.map(sanitizeCoachingText).filter(Boolean) : [];
    const recommendedPauses = Array.isArray(parsed?.recommendedPauses)
      ? parsed.recommendedPauses.map(sanitizeCoachingText).filter(Boolean)
      : [];
    const rawIssues = Array.isArray(parsed?.issues) ? parsed.issues : [];
    const issues = rawIssues.length
      ? rawIssues.map((iss, idx) => ({
          id: String(iss?.id || `iss-${idx + 1}`),
          x: Number(Math.max(6, Math.min(94, Number(iss?.x ?? 50))).toFixed(1)),
          y: Number(Math.max(8, Math.min(62, Number(iss?.y ?? 28))).toFixed(1)),
          label: sanitizeCoachingText(iss?.label || `Check ${idx + 1}`),
          detail: sanitizeCoachingText(iss?.detail || iss?.label || ""),
          ...(iss?.capId ? { capId: String(iss.capId) } : {})
        }))
      : deriveIssuePinsFromSuggestions(suggestions, norm.offense, norm.defense, norm.actions);

    const verdict = sanitizeCoachingText(parsed?.verdict) || strengths[0] || `${norm.title} reviewed across ${norm.maxBeat} steps.`;
    return {
      aiMode: "live-gemini",
      provider,
      verdict,
      strengths: strengths.length ? strengths : [`Structured ${norm.formation} look.`],
      suggestions,
      issues,
      recommendedPauses
    };
  } catch {
    return buildFallbackReview();
  }
}

/**
 * Generates real AI per-step tactical reasoning, overall summary, and position roles for a play,
 * with clean deterministic template fallback if AI is unavailable.
 */
export async function explainPlayWithGemini({ apiKey, fallbackApiKey = "", model, projectId, play, tacticalContext = null }) {
  const apiKeys = resolveGeminiApiKeyCandidates(apiKey, fallbackApiKey);
  const targetModel = model || DEFAULT_GEMINI_MODEL;
  const norm = normalizeCoachPlayForAI(play);
  const tacticalBlock = formatBlockPrefix(tacticalContext, play);

  const beats = [...new Set(norm.actions.map(a => a.beat))].sort((a, b) => a - b);
  const stepNums = beats.length ? beats : [1];

  const fallbackSteps = stepNums.map((b, idx) => {
    const acts = norm.actions.filter(a => a.beat === b);
    const summary = acts.map(a => {
      if (a.kind === "shot" || a.toId === "GOAL") return `${a.actorId} elevates and shoots ${a.shotPlacementLabel || "at the goal"}`;
      if (a.kind === "pass") return `${a.actorId} snaps a ${a.passType || "dry"} pass to ${a.toId || "open water"}`;
      return `${a.actorId} drives into inside water`;
    }).join("; ") || "Establish initial spacing and threaten the defense.";
    const stepTitle = `Step ${idx + 1}: ${
      acts.some(a => a.kind === "shot" || a.toId === "GOAL")
        ? "Finish at the Goal"
        : acts.some(a => a.kind === "pass")
        ? "Ball Transfer & Shift"
        : "Spacing & Movement"
    }`;
    const text = sanitizeCoachingText(`${summary}. This forces defensive rotation and opens the high-percentage scoring lane.`);
    return {
      index: idx + 1,
      stepNum: idx + 1,
      beat: b,
      title: stepTitle,
      text,
      description: text
    };
  });

  const fallbackPositions = {
    offense: norm.offense.map(p => {
      const myActs = norm.actions.filter(a => a.actorId === p.id || a.toId === p.id);
      const roleText = myActs.length
        ? myActs.map(a =>
            a.actorId === p.id
              ? (a.kind === "pass"
                ? `Pass (${a.passType || "dry"}) to ${a.toId || "teammate"} on Step ${a.beat}`
                : a.kind === "shot"
                ? `Finish at the goal on Step ${a.beat}`
                : `Drive to open water on Step ${a.beat}`)
              : `Catch from ${a.actorId} on Step ${a.beat}`
          ).join(" -> ")
        : "Hold perimeter width to stretch help defenders and stay ready for a dump or rebound.";
      return {
        id: p.id,
        label: `#${p.num} Offense`,
        positioning: `Starts at (${Math.round(p.x)}, ${Math.round(p.y)}) in ${norm.formation}.`,
        assignment: sanitizeCoachingText(roleText),
        technique: "Keep hips high on eggbeater, eyes up on the defense, and passing hand ready."
      };
    }),
    defense: norm.defense.map(p => ({
      id: p.id,
      label: `${p.num} Defense`,
      positioning: `Defends matchup near (${Math.round(p.x)}, ${Math.round(p.y)}).`,
      assignment: "Track ball-side shift, seal inside water, and call switches early.",
      technique: "Stay balanced on hips and raise near-side blocking arm on any release."
    }))
  };

  const fallbackOverview = sanitizeCoachingText(
    `${norm.title} (${norm.formation}) uses coordinated off-ball movement and crisp ball transfers to force defensive rotation and open a clean look at the goal.`
  );
  const fallbackPayload = {
    aiMode: "template-fallback",
    overall: fallbackOverview,
    overview: fallbackOverview,
    whenToUse: sanitizeCoachingText(`Run ${norm.title} in ${norm.formation} situations when you want structured ball movement against an active defense.`),
    bestAgainst: "Defenses that over-shift ball-side or lose track of weak-side cutters.",
    steps: fallbackSteps,
    positionBreakdown: fallbackPositions
  };

  if (!apiKeys.length) return fallbackPayload;

  const prompt = `
${tacticalBlock}You are an Olympic & NCAA Division I water polo head coach writing concise tactical step-by-step reasoning for a play.

Play:
- Title: "${norm.title}"
- Formation: ${norm.formation} (${norm.side}, ${norm.category})
- Initial Ball Holder: ${norm.initialBallHolder}
- Offense: ${JSON.stringify(norm.offense)}
- Defense: ${JSON.stringify(norm.defense)}
- Actions by step: ${JSON.stringify(norm.actions.map(a => ({ step: a.beat, kind: a.isOption ? "optionB" : a.kind, actorId: a.actorId, toId: a.toId, passType: a.passType, ...(a.shotPlacement ? { shotPlacement: a.shotPlacement, shotPlacementLabel: a.shotPlacementLabel } : {}), from: a.points?.[0], to: a.points?.[a.points.length - 1] })))}

Return STRICT JSON (no markdown fences, no emojis, never use the word "cage" — write "goal"):
{
  "overall": "2 crisp coaching sentences explaining the core tactical principle and why the play works",
  "whenToUse": "1 concise sentence on game situation and shot-clock window",
  "bestAgainst": "1 concise sentence on the defensive look this punishes",
  "steps": [
    { "index": 1, "title": "Short step title (3-6 words)", "text": "1-2 sentences explaining what happens on this step AND why it forces the defensive breakdown" }
  ],
  "positionBreakdown": {
    "offense": [{ "id": "O1", "label": "#1 ...", "positioning": "...", "assignment": "...", "technique": "..." }],
    "defense": [{ "id": "X1", "label": "X1 ...", "positioning": "...", "assignment": "...", "technique": "..." }]
  }
}
`.trim();

  try {
    const { data } = await callGeminiGenerateContent({
      apiKey: apiKeys,
      model: targetModel,
      tier: "LITE_WORKHORSE",
      projectId,
      timeoutMs: 16000,
      payload: {
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: { responseMimeType: "application/json", temperature: 0.3, maxOutputTokens: 4096 }
      }
    });
    const parsed = safeParseJson(data?.candidates?.[0]?.content?.parts?.[0]?.text || "");
    const overall = sanitizeCoachingText(parsed?.overall || parsed?.overview) || fallbackOverview;
    const rawSteps = Array.isArray(parsed?.steps) && parsed.steps.length ? parsed.steps : fallbackSteps;
    const steps = rawSteps.map((s, idx) => {
      const text = sanitizeCoachingText(s?.text || s?.description || fallbackSteps[idx]?.text || "");
      const stepTitle = sanitizeCoachingText(s?.title || fallbackSteps[idx]?.title || `Step ${idx + 1}`);
      const index = Math.max(1, Math.round(Number(s?.index ?? s?.stepNum ?? idx + 1) || idx + 1));
      return {
        index,
        stepNum: index,
        beat: fallbackSteps[idx]?.beat ?? index,
        title: stepTitle,
        text,
        description: text
      };
    });
    const sanitizePosList = list =>
      list.map(item => ({
        id: String(item?.id || ""),
        label: sanitizeCoachingText(item?.label || ""),
        positioning: sanitizeCoachingText(item?.positioning || ""),
        assignment: sanitizeCoachingText(item?.assignment || ""),
        technique: sanitizeCoachingText(item?.technique || "")
      }));
    const pos = parsed?.positionBreakdown;
    const positionBreakdown = {
      offense: Array.isArray(pos?.offense) && pos.offense.length ? sanitizePosList(pos.offense) : fallbackPositions.offense,
      defense: Array.isArray(pos?.defense) && pos.defense.length ? sanitizePosList(pos.defense) : fallbackPositions.defense
    };
    return {
      aiMode: "live-gemini",
      overall,
      overview: overall,
      whenToUse: sanitizeCoachingText(parsed?.whenToUse) || fallbackPayload.whenToUse,
      bestAgainst: sanitizeCoachingText(parsed?.bestAgainst) || fallbackPayload.bestAgainst,
      steps,
      positionBreakdown
    };
  } catch {
    return fallbackPayload;
  }
}

function isGenericPlayTitle(rawTitle) {
  const s = String(rawTitle || "").trim();
  if (!s) return true;
  return /^(play\s+\d+(\s*·\s*.*)?|untitled(\s+play)?|timeout(\s+sketch)?\s+play|blank(\s+sketch)?)$/i.test(s);
}

function inferDeterministicPlayTitle({ offense = [], defense = [], actions = [], formation = "", side = "offense", courtMode = "" } = {}) {
  const acts = Array.isArray(actions) ? actions : [];
  const passes = acts.filter(a => a.kind === "pass");
  const shots = acts.filter(a => a.kind === "shot" || a.toId === "GOAL");
  const moves = acts.filter(a => a.kind === "move" && !String(a.actorId || "").match(/^(X|D|GK)/i));
  const isFullCourt = courtMode === "full" || /counter|full|transition/i.test(formation) || [...offense, ...moves.flatMap(m => m.points || [])].some(p => Number(p?.y) > 70);

  if (isFullCourt) {
    return shots.length ? "Full-Court Counter Finish" : passes.length ? "Counter Attack Push" : "Transition Break";
  }

  const fmtClean = String(formation || "").trim();
  const isBlankFmt = !fmtClean || /^blank$/i.test(fmtClean);
  const sideLabel = side === "defense" ? "Defense" : "";

  if (shots.length > 0) {
    const shotPlace = classifyShotPlacementForAI(shots[0]?.points, isFullCourt);
    if (passes.length >= 2) {
      if (shotPlace.shotPlacement === "cross-cage") return isBlankFmt ? "Swing & Cross-Cage Finish" : `${fmtClean} Cross-Cage`;
      if (shotPlace.shotPlacement === "near-side") return isBlankFmt ? "Swing & Near-Side Strike" : `${fmtClean} Near-Side`;
      return isBlankFmt ? "Swing & Quick Finish" : `${fmtClean} Finish`;
    }
    if (shotPlace.shotPlacement === "near-side") return "Near-Side Strike";
    if (shotPlace.shotPlacement === "cross-cage") return "Cross-Cage Finish";
    if (shotPlace.shotPlacement === "center-cage") return "Center Goal Finish";
    const shotPts = shots[0]?.points?.[0];
    if (shotPts && (Number(shotPts.x) < 28 || Number(shotPts.x) > 72)) return "Wing Strike Finish";
    return passes.length ? "Catch & Shoot Finish" : "Quick Strike Finish";
  }
  if (passes.length >= 2) {
    const lastPass = passes[passes.length - 1];
    const startX = Number(lastPass?.points?.[0]?.x ?? 50);
    const endX = Number(lastPass?.points?.[lastPass.points.length - 1]?.x ?? 50);
    const endY = Number(lastPass?.points?.[lastPass.points.length - 1]?.y ?? 30);
    if (Math.abs(endX - startX) >= 34 && endY < 24) return "Skip to Weak Post";
    return isBlankFmt ? "Ball Reversal & Read" : `${fmtClean} Swing`;
  }
  if (passes.length === 1 && moves.length >= 1) {
    return "Drive & Feed Set";
  }
  if (moves.length >= 1) {
    return "Drive & Clear Out";
  }
  if (!isBlankFmt) {
    return `${fmtClean}${sideLabel ? ` ${sideLabel}` : " Set"}`;
  }
  if (offense.length > 0 && defense.length > 0) {
    return `${offense.length}v${defense.length} Tactical Set`;
  }
  if (offense.length > 0) {
    return `${offense.length}-Cap Attack`;
  }
  return "Custom Pool Play";
}

function classifyShotPlacementForAI(points, isFullCourt = false) {
  const pts = Array.isArray(points) ? points : [];
  const shooter = pts[0] || { x: 50, y: 34 };
  const target = pts[pts.length - 1] || {
    x: isFullCourt ? (shooter.x < 50 ? 4.5 : 95.5) : 50,
    y: isFullCourt ? 34 : 6.5
  };

  if (isFullCourt || Number(target.x) < 16 || Number(target.x) > 84) {
    const dyTarget = Number(target.y) - 34;
    if (Math.abs(dyTarget) <= 2.5) {
      return { shotPlacement: "center-cage", shotPlacementLabel: "center goal" };
    }
    const dyShooter = Number(shooter.y) - 34;
    if (Math.abs(dyShooter) > 6) {
      const sameSide = (dyShooter < 0 && dyTarget < 0) || (dyShooter > 0 && dyTarget > 0);
      return sameSide
        ? { shotPlacement: "near-side", shotPlacementLabel: "near-side post" }
        : { shotPlacement: "cross-cage", shotPlacementLabel: "cross-cage far post" };
    }
    return dyTarget < 0
      ? { shotPlacement: "left-corner", shotPlacementLabel: "upper post corner" }
      : { shotPlacement: "right-corner", shotPlacementLabel: "lower post corner" };
  }

  const dxTarget = Number(target.x) - 50;
  if (Math.abs(dxTarget) <= 3.0) {
    return { shotPlacement: "center-cage", shotPlacementLabel: "center goal" };
  }
  const aimLeft = dxTarget < 0;
  if (Number(shooter.x) < 44) {
    return aimLeft
      ? { shotPlacement: "near-side", shotPlacementLabel: "near-side left post" }
      : { shotPlacement: "cross-cage", shotPlacementLabel: "cross-cage far right post" };
  }
  if (Number(shooter.x) > 56) {
    return !aimLeft
      ? { shotPlacement: "near-side", shotPlacementLabel: "near-side right post" }
      : { shotPlacement: "cross-cage", shotPlacementLabel: "cross-cage far left post" };
  }
  return aimLeft
    ? { shotPlacement: "left-corner", shotPlacementLabel: "left post" }
    : { shotPlacement: "right-corner", shotPlacementLabel: "right post" };
}

function resolveTacticalPlayTitle(candidate, playSummary) {
  const cleaned = sanitizeCoachingText(String(candidate || "").replace(/^["'`]+|["'`.,:;!?]+$/g, "").trim());
  if (cleaned && !isGenericPlayTitle(cleaned)) {
    return cleaned.slice(0, 44);
  }
  return inferDeterministicPlayTitle(playSummary);
}

/**
 * Generates a concise 2-5 word tactical play name using Gemini (with fast deterministic fallback).
 */
export async function namePlayWithGemini({ apiKey, fallbackApiKey = "", model, projectId, play, tacticalContext = null }) {
  const apiKeys = resolveGeminiApiKeyCandidates(apiKey, fallbackApiKey);
  const targetModel = model || DEFAULT_GEMINI_MODEL;
  const norm = normalizeCoachPlayForAI(play);
  const fallbackTitle = inferDeterministicPlayTitle({
    offense: norm.offense,
    defense: norm.defense,
    actions: norm.actions,
    formation: norm.formation,
    side: norm.side,
    courtMode: play?.courtMode || ""
  });

  if (!apiKeys.length) {
    return { aiMode: "heuristic-fallback", title: fallbackTitle };
  }

  const tacticalBlock = formatBlockPrefix(tacticalContext, play);
  const actionSummary = norm.actions.map(a => ({
    beat: a.beat,
    kind: a.kind,
    actorId: a.actorId,
    toId: a.toId || null,
    passType: a.passType || null,
    ...(a.shotPlacement ? { shotPlacement: a.shotPlacement, shotPlacementLabel: a.shotPlacementLabel } : {}),
    from: a.points?.[0] || null,
    to: a.points?.[a.points.length - 1] || null
  }));

  const prompt = `
${tacticalBlock}You are an Olympic & NCAA water polo coach naming a play on a tactical board.
Write ONE crisp, authentic 2-5 word tactical play name describing this play's alignment and key action.
Examples: "4-2 Weak Post Skip", "3-3 Strong Wing Drive", "Counter 3v2 Wing Finish", "6v5 Donut Inside Feed", "Press Trap & Drop".
Never return generic names like "Play 1", "Blank", "Untitled", or "Timeout Play".

Formation: ${norm.formation} (${norm.side}, ${norm.category})
Offense caps: ${JSON.stringify(norm.offense.map(p => ({ id: p.id, num: p.num, x: Math.round(p.x), y: Math.round(p.y) })))}
Defense caps: ${JSON.stringify(norm.defense.map(p => ({ id: p.id, num: p.num, x: Math.round(p.x), y: Math.round(p.y) })))}
Actions: ${JSON.stringify(actionSummary)}

Return STRICT JSON: {"title": "Concise 2-5 Word Play Name"}
`.trim();

  try {
    const { data, provider } = await callGeminiGenerateContent({
      apiKey: apiKeys,
      model: targetModel,
      tier: "FAST_TACTICAL",
      projectId,
      timeoutMs: 4500,
      payload: {
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: { responseMimeType: "application/json", temperature: 0.35, maxOutputTokens: 120 }
      }
    });
    const parsed = safeParseJson(data?.candidates?.[0]?.content?.parts?.[0]?.text || "");
    const title = resolveTacticalPlayTitle(parsed?.title, {
      offense: norm.offense,
      defense: norm.defense,
      actions: norm.actions,
      formation: norm.formation,
      side: norm.side,
      courtMode: play?.courtMode || ""
    });
    return { aiMode: "live-gemini", provider, title };
  } catch {
    return { aiMode: "heuristic-fallback", title: fallbackTitle };
  }
}

/**
 * Generates per-step Spotlight instructions ({ index, job, why }) for a single cap in a play.
 */
export async function spotlightCapInPlayWithGemini({ apiKey, fallbackApiKey = "", model, projectId, play, capId, tacticalContext = null }) {
  const apiKeys = resolveGeminiApiKeyCandidates(apiKey, fallbackApiKey);
  const targetModel = model || DEFAULT_GEMINI_MODEL;
  const norm = normalizeCoachPlayForAI(play);
  const tacticalBlock = formatBlockPrefix(tacticalContext, play);

  const reqCap = String(capId || norm.initialBallHolder || "O1").trim();
  const allCaps = [...norm.offense, ...norm.defense, { id: "GK", num: "GK", x: 50, y: 8.5 }];
  const foundCap =
    allCaps.find(c => c.id.toUpperCase() === reqCap.toUpperCase()) ||
    allCaps.find(c => c.id.toUpperCase() === reqCap.toUpperCase().replace(/^D/, "X")) ||
    allCaps.find(c => String(c.num).toUpperCase() === reqCap.toUpperCase().replace(/^#/, "")) ||
    norm.offense[0] ||
    { id: reqCap, num: reqCap, x: 50, y: 30 };

  const resolvedId = foundCap.id;
  const isDefense = resolvedId === "GK" || norm.defense.some(d => d.id === resolvedId) || /^[XD]/i.test(resolvedId);
  const beats = [...new Set(norm.actions.map(a => a.beat))].sort((a, b) => a - b);
  const stepNums = beats.length ? beats : [1];

  const buildFallbackSpotlight = () => {
    const steps = stepNums.map((b, idx) => {
      const beatActs = norm.actions.filter(a => a.beat === b);
      const acting = beatActs.find(a => a.actorId === resolvedId);
      const receiving = beatActs.find(a => a.toId === resolvedId);
      let job = "";
      let why = "";

      if (acting) {
        if (acting.kind === "shot" || acting.toId === "GOAL") {
          job = `Elevate on strong eggbeater and finish ${acting.shotPlacementLabel || "at the open corner"}.`;
          why = `The prior rotation has pulled the help defender and goalie off your ${acting.shotPlacement === "near-side" ? "near-side post" : acting.shotPlacement === "cross-cage" ? "cross-goal far post" : "shooting"} angle.`;
        } else if (acting.kind === "pass") {
          job = `Deliver a crisp ${acting.passType || "dry"} pass to ${acting.toId || "your open outlet"}.`;
          why = `Moving the ball quickly beats the defensive slide before the lane closes.`;
        } else {
          const end = acting.points?.[acting.points.length - 1];
          job = end
            ? `Drive hard toward (${Math.round(end.x)}, ${Math.round(end.y)}) with inside-water position.`
            : `Attack inside water and seal your defender on your back.`;
          why = `Your movement forces the defense to shift and creates a scoring or passing seam.`;
        }
      } else if (receiving) {
        job = `Show a high target hand and catch the ${receiving.passType || "dry"} pass from ${receiving.actorId}.`;
        why = `Receiving on balance lets you immediately shoot or attack before the defense recovers.`;
      } else if (isDefense) {
        const ballAct = beatActs.find(a => a.kind === "pass" || a.kind === "shot");
        job = ballAct
          ? `Shift ball-side and keep hips ready as the ball moves to ${ballAct.toId || "the goal"}.`
          : `Hold inside-water leverage and communicate switches with nearby defenders.`;
        why = `Early anticipation closes the passing window without leaving your assignment exposed.`;
      } else {
        job = `Hold wide spacing and stay visible as a weak-side outlet.`;
        why = `Stretching your defender prevents them from crashing into the primary scoring lane.`;
      }

      return {
        index: idx + 1,
        job: sanitizeCoachingText(job),
        why: sanitizeCoachingText(why)
      };
    });

    return {
      aiMode: "template-fallback",
      capId: resolvedId,
      roleTitle: isDefense ? `${foundCap.num} Defense Role` : `#${foundCap.num} Offense Role`,
      summary: sanitizeCoachingText(`Per-step focus for ${resolvedId} in ${norm.title} (${norm.formation}).`),
      steps
    };
  };

  if (!apiKeys.length) return buildFallbackSpotlight();

  const prompt = `
${tacticalBlock}You are an Olympic water polo coach briefing a single player (${resolvedId}, ${isDefense ? "defense" : "offense"}) on their exact role in every step of a play.

Play:
- Title: "${norm.title}"
- Formation: ${norm.formation}
- Initial Ball Holder: ${norm.initialBallHolder}
- Target Cap: ${resolvedId} (starts at x=${foundCap.x}, y=${foundCap.y})
- Offense: ${JSON.stringify(norm.offense)}
- Defense: ${JSON.stringify(norm.defense)}
- Actions: ${JSON.stringify(norm.actions.map(a => ({ step: a.beat, kind: a.isOption ? "optionB" : a.kind, actorId: a.actorId, toId: a.toId, passType: a.passType, ...(a.shotPlacement ? { shotPlacement: a.shotPlacement, shotPlacementLabel: a.shotPlacementLabel } : {}) })))}
- Total Steps: ${stepNums.length}

Return STRICT JSON (no markdown fences, no emojis, never write "cage" — use "goal"):
{
  "capId": "${resolvedId}",
  "roleTitle": "Short role title for ${resolvedId} (e.g. #5 Weak-Side Finisher)",
  "summary": "1 crisp sentence summarizing this cap's overall job",
  "steps": [
    {
      "index": 1,
      "job": "Short active instruction (8-14 words) for what ${resolvedId} does on this step",
      "why": "1 concise sentence explaining the tactical reason why"
    }
  ]
}
`.trim();

  try {
    const { data } = await callGeminiGenerateContent({
      apiKey: apiKeys,
      model: targetModel,
      tier: "LITE_WORKHORSE",
      projectId,
      timeoutMs: 18000,
      payload: {
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: { responseMimeType: "application/json", maxOutputTokens: 2048 }
      }
    });
    const parsed = safeParseJson(data?.candidates?.[0]?.content?.parts?.[0]?.text || "");
    const fb = buildFallbackSpotlight();
    const rawSteps = Array.isArray(parsed?.steps) && parsed.steps.length ? parsed.steps : fb.steps;
    return {
      aiMode: "live-gemini",
      capId: resolvedId,
      roleTitle: sanitizeCoachingText(parsed?.roleTitle) || fb.roleTitle,
      summary: sanitizeCoachingText(parsed?.summary) || fb.summary,
      steps: rawSteps.map((s, idx) => ({
        index: Math.max(1, Math.round(Number(s?.index ?? idx + 1) || idx + 1)),
        job: sanitizeCoachingText(s?.job || fb.steps[idx]?.job || "Hold strong spacing and read the ball."),
        why: sanitizeCoachingText(s?.why || fb.steps[idx]?.why || "Maintains balance and stretches the defense.")
      }))
    };
  } catch {
    return buildFallbackSpotlight();
  }
}

/**
 * Slices a coach play into a real Pause-and-Predict Drill:
 * freezes at the decisive pass/shot beat, sets correctTargetId to the actual pass receiver or GOAL,
 * and generates 4 tactical whyOptions (1 marked correct + 3 plausible distractors) via AI with fallback.
 */
export async function sliceCoachPlayToDrillsWithGemini({ apiKey, fallbackApiKey = "", model, projectId, play, tacticalContext = null }) {
  const apiKeys = resolveGeminiApiKeyCandidates(apiKey, fallbackApiKey);
  const targetModel = model || DEFAULT_GEMINI_MODEL;
  const norm = normalizeCoachPlayForAI(play);
  const resolvedCtx = resolveServiceTacticalContext(tacticalContext, play);
  const tacticalBlock = formatBlockPrefix(resolvedCtx);

  if (!norm.offense.length) {
    throw new Error("Add offensive players and actions to the board before publishing a drill.");
  }

  const nonOptionActs = [...norm.actions]
    .filter(a => !a.isOption)
    .sort((a, b) => a.beat - b.beat);

  const passOrShot =
    nonOptionActs.find(a => (a.kind === "pass" && a.toId && a.toId !== "GOAL") || a.kind === "shot" || a.toId === "GOAL") ||
    nonOptionActs[0] ||
    null;

  const freezeBeat = passOrShot ? passOrShot.beat : 1;
  const buildupState = simulatePlayToBeat(norm, freezeBeat);
  const carrierId =
    passOrShot?.actorId ||
    buildupState.ballHolder ||
    norm.initialBallHolder ||
    norm.offense[0]?.id ||
    "O1";

  const isShot = Boolean(passOrShot && (passOrShot.kind === "shot" || passOrShot.toId === "GOAL"));
  const hasPassReceiver = Boolean(
    passOrShot &&
    passOrShot.kind === "pass" &&
    passOrShot.toId &&
    passOrShot.toId !== "GOAL" &&
    passOrShot.toId !== carrierId &&
    norm.offense.some(o => o.id === passOrShot.toId)
  );
  const correctTargetId = isShot ? "GOAL" : hasPassReceiver ? passOrShot.toId : "GOAL";
  const targetCap = correctTargetId === "GOAL"
    ? null
    : buildupState.offense.find(o => o.id === correctTargetId);

  const buildupActions = nonOptionActs.filter(a => a.beat < freezeBeat);
  const revealActions = nonOptionActs.filter(a => a.beat >= freezeBeat);

  const targetLabel = correctTargetId === "GOAL"
    ? "Shoot at the goal"
    : `#${targetCap?.num || correctTargetId} (${correctTargetId})`;
  const passTypeWord = passOrShot?.passType && passOrShot.passType !== "shot" ? `${passOrShot.passType} ` : "";

  const fallbackWhyOptions = correctTargetId === "GOAL"
    ? [
        `${carrierId} has an open shooting angle on goal before the weak-side block recovers.`,
        `Forcing a slow perimeter reset wastes the shot clock against the set defense.`,
        `Dumping back into traffic allows the defender to steal inside water.`,
        `Pumping repeatedly lets the goalkeeper square up to the near post.`
      ]
    : [
        `The ${passTypeWord}pass from ${carrierId} hits ${targetLabel} in open water ahead of the defensive slide.`,
        `Holding the ball at ${carrierId} lets the defense lock down inside lanes and stall the possession.`,
        `Forcing a blind shot through a live block surrenders a counterattack.`,
        `Resetting away from the advantage gives the defense time to recover their matchups.`
      ];

  const fallbackWrongReasons = {};
  for (const op of buildupState.offense) {
    if (op.id === correctTargetId) continue;
    fallbackWrongReasons[op.id] = op.id === carrierId && correctTargetId !== "GOAL"
      ? `${carrierId} should move the ball to ${targetLabel} instead of forcing a contested look.`
      : `#${op.num} does not have the cleanest advantage here — look for ${targetLabel}.`;
  }
  if (correctTargetId !== "GOAL") {
    fallbackWrongReasons.GOAL = `Shooting directly from ${carrierId} misses the open ${passTypeWord}pass to ${targetLabel}.`;
  }

  const fallbackPrompt = correctTargetId === "GOAL"
    ? `${carrierId} has the ball in "${norm.title}". Where does the play finish?`
    : `${carrierId} has the ball in "${norm.title}". Who gets the next pass?`;

  let promptText = fallbackPrompt;
  let whyPrompt = "Why is this the best read?";
  let whyOptions = fallbackWhyOptions;
  let correctWhyIndex = 0;
  let wrongReasons = fallbackWrongReasons;
  let whyExplanation = fallbackWhyOptions[0];
  let coachingNote = `Track the defensive shift before releasing the ${correctTargetId === "GOAL" ? "shot" : `${passTypeWord}pass to ${targetLabel}`}.`;

  if (apiKeys.length) {
    const aiPrompt = `
${tacticalBlock}You are an Olympic water polo coach turning a coach's play into a Pause-and-Predict IQ drill.

Play: "${norm.title}" (${norm.formation}, ${norm.category})
Frozen Moment (Step ${freezeBeat}):
- Ball Carrier: ${carrierId}
- Offense at Freeze: ${JSON.stringify(buildupState.offense)}
- Defense at Freeze: ${JSON.stringify(buildupState.defense)}
- Correct Play Read: ${correctTargetId === "GOAL" ? `${carrierId} shoots at the goal` : `${carrierId} throws a ${passTypeWord}pass to ${correctTargetId}`}

Create a spoiler-free decision prompt and 4 tactical "Why" choices (1 correct + 3 plausible distractors).
Return STRICT JSON (no markdown fences, no emojis, never write "cage" — write "goal"):
{
  "prompt": "Spoiler-free 8-12 word question asking where the ball goes next",
  "whyPrompt": "Why does this read work?",
  "whyOptions": [
    "Correct tactical explanation",
    "Plausible distractor 1",
    "Plausible distractor 2",
    "Plausible distractor 3"
  ],
  "correctWhyIndex": 0,
  "wrongReasons": {
    "O1": "Concise 1-sentence reason why O1 is not the right read here"
  },
  "whyExplanation": "1-2 crisp sentences explaining the reveal",
  "coachingNote": "1 crisp transferable IQ takeaway"
}
`.trim();

    try {
      const { data } = await callGeminiGenerateContent({
        apiKey: apiKeys,
        model: targetModel,
        tier: "FAST_TACTICAL",
        projectId,
        timeoutMs: 18000,
        payload: {
          contents: [{ role: "user", parts: [{ text: aiPrompt }] }],
          generationConfig: { responseMimeType: "application/json", maxOutputTokens: 2048 }
        }
      });
      const parsed = safeParseJson(data?.candidates?.[0]?.content?.parts?.[0]?.text || "");
      if (parsed) {
        if (parsed.prompt) promptText = sanitizeCoachingText(parsed.prompt);
        if (parsed.whyPrompt) whyPrompt = sanitizeCoachingText(parsed.whyPrompt);
        if (Array.isArray(parsed.whyOptions) && parsed.whyOptions.length >= 3) {
          const cleanOpts = parsed.whyOptions.slice(0, 4).map(sanitizeCoachingText).filter(Boolean);
          if (cleanOpts.length >= 3) {
            whyOptions = cleanOpts;
            const cIdx = Number(parsed.correctWhyIndex);
            correctWhyIndex = Number.isInteger(cIdx) && cIdx >= 0 && cIdx < cleanOpts.length ? cIdx : 0;
          }
        }
        if (parsed.wrongReasons && typeof parsed.wrongReasons === "object") {
          const merged = { ...fallbackWrongReasons };
          for (const [k, v] of Object.entries(parsed.wrongReasons)) {
            if (k !== correctTargetId && v) merged[k] = sanitizeCoachingText(v);
          }
          wrongReasons = merged;
        }
        if (parsed.whyExplanation) whyExplanation = sanitizeCoachingText(parsed.whyExplanation);
        if (parsed.coachingNote) coachingNote = sanitizeCoachingText(parsed.coachingNote);
      }
    } catch {
      // Keep deterministic fallback
    }
  }

  const toExpoActions = (acts, stepOffset = 0) =>
    acts.map((a, idx) => ({
      type: a.kind === "shot" ? "shot" : a.kind === "pass" ? "pass" : "swim",
      passType: a.passType || (a.kind === "shot" ? "shot" : a.kind === "pass" ? "dry" : undefined),
      actorId: a.actorId,
      fromId: a.kind === "pass" || a.kind === "shot" ? a.actorId : undefined,
      toId: a.toId || undefined,
      toX: a.points?.[a.points.length - 1]?.x,
      toY: a.points?.[a.points.length - 1]?.y,
      points: a.points,
      beat: Math.max(1, (a.beat || idx + 1) - stepOffset)
    }));

  const makePlayers = (offList, defList, holder) => [
    ...offList.map(o => ({
      id: o.id,
      label: String(o.num || o.id.replace(/^O/i, "")),
      team: "offense",
      x: o.x,
      y: o.y,
      hasBall: o.id === holder
    })),
    ...defList.map(d => ({
      id: d.id,
      label: String(d.num || d.id),
      team: "defense",
      x: d.x,
      y: d.y
    })),
    { id: "GK", label: "GK", team: "gk", x: 50, y: 8.5 }
  ];

  const tactical2D = {
    formation: norm.formation,
    players: makePlayers(norm.offense, norm.defense, norm.initialBallHolder),
    freezePlayers: makePlayers(buildupState.offense, buildupState.defense, carrierId),
    actions: toExpoActions(buildupActions)
  };

  const revealTactical2D = {
    formation: norm.formation,
    players: makePlayers(buildupState.offense, buildupState.defense, carrierId),
    actions: toExpoActions(
      revealActions.length
        ? revealActions
        : [{
            beat: freezeBeat,
            kind: correctTargetId === "GOAL" ? "shot" : "pass",
            actorId: carrierId,
            toId: correctTargetId,
            passType: passOrShot?.passType || (correctTargetId === "GOAL" ? "shot" : "dry"),
            points: [
              { x: (buildupState.offense.find(o => o.id === carrierId) || { x: 50 }).x, y: (buildupState.offense.find(o => o.id === carrierId) || { y: 30 }).y },
              correctTargetId === "GOAL"
                ? { x: 50, y: 6.5 }
                : { x: targetCap?.x ?? 50, y: targetCap?.y ?? 20 }
            ]
          }],
      Math.max(0, freezeBeat - 1)
    )
  };

  const drill = {
    id: `coach-drill-${Date.now()}`,
    title: norm.title,
    category: norm.category || "half-court",
    pillar: norm.category || "Tactical Read",
    side: norm.side,
    ...(resolvedCtx?.ageGroup ? { ageGroup: resolvedCtx.ageGroup } : {}),
    ...(resolvedCtx?.playersPerSide ? { playersPerSide: resolvedCtx.playersPerSide } : {}),
    difficulty: "varsity",
    shotClock: 14,
    ballCarrierAtFreeze: carrierId,
    prompt: promptText,
    correctTargetId,
    wrongReasons,
    whyPrompt,
    whyOptions,
    correctWhyIndex,
    conceptName: norm.title,
    whyExplanation,
    coachingNote,
    tactical2D,
    revealTactical2D,
    buildup: {
      offenseStart: norm.offense,
      offenseFreeze: buildupState.offense,
      defenseStart: norm.defense,
      defenseFreeze: buildupState.defense,
      ballEvents: buildupActions
        .filter(a => a.kind === "pass")
        .map(a => ({ from: a.actorId, to: a.toId, passType: a.passType || "dry", holder: a.actorId }))
    },
    reveal: {
      offenseEnd: buildupState.offense,
      defenseEnd: buildupState.defense,
      ballEvents: [{
        from: carrierId,
        to: correctTargetId === "GOAL" ? undefined : correctTargetId,
        toPoint: correctTargetId === "GOAL" ? { x: 50, y: 6.5 } : undefined,
        isShot: correctTargetId === "GOAL"
      }]
    },
    steps: [
      {
        prompt: promptText,
        correctTargetId,
        actionType: correctTargetId === "GOAL" ? "shot" : "pass",
        passType: passOrShot?.passType || (correctTargetId === "GOAL" ? "shot" : "dry"),
        wrongReasons,
        whyPrompt,
        whyOptions,
        correctWhyIndex
      }
    ]
  };

  return { ok: true, count: 1, drills: [drill] };
}

/**
 * Generates a full multi-beat Coach Whiteboard play (initial USA-numbered formation,
 * Beats 1-N player swim paths, defensive drops/shifts, passes/lobs/skips/shots, and
 * branching reads) directly from a coach's typed or voice-dictated natural-language description.
 */
export async function buildWhiteboardPlayFromText({ apiKey, fallbackApiKey = "", model, projectId, description, formation = "6-on-5", tacticalContext = null }) {
  const apiKeys = resolveGeminiApiKeyCandidates(apiKey, fallbackApiKey);
  const targetModel = model || DEFAULT_GEMINI_MODEL;
  const text = String(description || "").trim();
  if (!text) throw new Error("Please describe or dictate your play first.");
  if (!apiKeys.length) {
    throw new Error("Tactical AI service key is not configured.");
  }

  const resolvedCtx = resolveServiceTacticalContext(tacticalContext);
  const tacticalBlock = formatBlockPrefix(resolvedCtx);
  const maxField = getMaxFieldCapsForContext(resolvedCtx);
  const pps = resolvedCtx?.playersPerSide;
  const numberingBlock = pps === 5
    ? `STANDARD 10U SMALL-SIDED WATER POLO NUMBERING (4 Field + GK — strictly follow):
- NEVER output O5, O6, X5, or X6! Maximum 4 offensive field caps (O1..O4) and 3-4 field defenders (X1..X4).
- If 4-on-4 Front Court (2-2 Box / Diamond):
  - O1 (#1) = Left Wing (x≈16, y≈19)
  - O2 (#2) = Left Flat / Post (x≈36, y≈34)
  - O3 (#3) = Right Flat / Post (x≈64, y≈34)
  - O4 (#4) = Right Wing / 2m (x≈84, y≈19)
  - Defense has 4 field defenders: X1..X4 (no X5, no X6).
- If 4-on-3 Man-Up (2-2 Box):
  - O1 (#1) = Left 2m Post (x≈34, y≈16)
  - O2 (#2) = Right 2m Post (x≈66, y≈16)
  - O3 (#3) = Left Perimeter (x≈33, y≈36)
  - O4 (#4) = Right Perimeter (x≈67, y≈36)
  - Defense has 3 field defenders: X1..X3 (triangle zone, no X4..X6).`
    : pps === 6
      ? `STANDARD 12U SMALL-SIDED WATER POLO NUMBERING (5 Field + GK — strictly follow):
- NEVER output O6 or X6! Maximum 5 offensive field caps (O1..O5) and 4-5 field defenders (X1..X5).
- If 5-on-5 Front Court (4-1 Arc):
  - O1 (#1) = Left Wing (x≈16, y≈20)
  - O2 (#2) = Left Flat (x≈34, y≈38)
  - O3 (#3) = Right Flat (x≈66, y≈38)
  - O4 (#4) = Right Wing (x≈84, y≈20)
  - O5 (#5) = 2m Center (x≈50, y≈17)
  - Defense has 5 field defenders: X1..X5 (no X6).
- If 5-on-4 Man-Up (3-2 Umbrella):
  - O1 (#1) = Left Wing / Post (x≈16, y≈18)
  - O2 (#2) = Left Flat (x≈34, y≈34)
  - O3 (#3) = Point / Top (x≈50, y≈42)
  - O4 (#4) = Right Flat (x≈66, y≈34)
  - O5 (#5) = Right Wing / Post (x≈84, y≈18)
  - Defense has 4 field defenders: X1..X4 (2-2 box, no X5, no X6).`
      : `STANDARD USA WATER POLO NUMBERING (strictly follow):
- If 6-on-5 (4-2 Man-Up):
  - O1 (#1) = Left Wing (x≈14, y≈15)
  - O2 (#2) = Near Left Post (x≈38, y≈15)
  - O3 (#3) = Far Right Post (x≈62, y≈15)
  - O4 (#4) = Left Flat (x≈33, y≈36)
  - O5 (#5) = Right Flat (x≈66, y≈36)
  - O6 (#6) = Right Wing (x≈86, y≈15)
  - Defense has 5 field defenders: X1..X5 (no X6).
- If 6-on-6 Front Court (3-3) or 3-3 Man-Up:
  - O1 (#1) = Left Wing (x≈15, y≈19)
  - O2 (#2) = Left Flat (x≈29, y≈38)
  - O3 (#3) = Point / Top (x≈50, y≈46)
  - O4 (#4) = Right Flat (x≈71, y≈38)
  - O5 (#5) = Right Wing (x≈85, y≈19)
  - O6 (#6) = 2m Center (x≈50, y≈17)
  - Defense has 6 field defenders (X1..X6) in 6-on-6, or 5 defenders (X1..X5) in 6-on-5.`;

  const prompt = `
${tacticalBlock}You are an Olympic & NCAA Division I water polo head coach converting a coach's spoken or typed play description into an animated 2D tactical whiteboard play.

COORDINATE SYSTEM (strictly follow):
- x: 10 (left pool edge) to 90 (right pool edge). Goal center is at x=50, y=6.5.
- y: 12 (2m line) to 55 (mid-pool). 5m line is at y=30, 6m line is at y=36. (Full canvas is x: 0..100, y: 0..68.)
- Current board formation hint (use unless description specifies another): ${formation}

${numberingBlock}

COACH DESCRIPTION:
"${text}"

Build a clean, realistic, multi-step animated play using as many Beats/Steps as needed to capture the full sequence accurately (typically 3 to 10 beats, up to 12). Players/defenders who move simultaneously share the same Beat number. Passes/shots happen on the Beat where they occur, with passType one of: "dry", "wet", "skip", "lob", "shot".
Ensure every cap is well-spaced (at least 6 units apart) and stays inside x: 12..88, y: 12..54.

AUTOMATIC DEFENSIVE SHIFT & GOALIE TRACKING:
- Coach Explicit Defense Takes Priority: If the coach explicitly states how specific defenders move (e.g., "X5 drops on 2m", "press #1", "X2 switches onto the driver"), follow those exact defender instructions.
- Auto Defensive Reaction on Ball Movement: Whenever the coach describes offensive passes/drives without detailing defensive moves, automatically generate simultaneous "kind": "move" actions on those same beats for defenders (X1..X6 / X1..X4 / X1..X5 matching the format) AND "actorId": "GK":
  - In Man-Up (6v5, 5v4, 4v3): shift the defensive box/triangle toward the ball side (bottom center/post defender slides across to front the strong-side post; weak-side top defender pinches inward toward the cross-post lane).
  - In Even-Strength (6v6, 5v5, 4v4): shadow offensive drives goal-side (~65-75% recovery so the tactical advantage remains clear) and subtly shift help defenders toward the ball.
  - Goalkeeper (GK): emit "actorId": "GK" "kind": "move" tracking the ball laterally across the goal mouth (x: 42.5..57.5, y: 8.5..9.6) on every ball-transfer beat.

Return STRICT JSON (no markdown fences, no emojis, never use the word "cage" — use "goal"):
{
  "title": "Concise tactical play title",
  "side": "offense" | "defense",
  "category": "6-on-5" | "5-on-6" | "half-court" | "transition",
  "formation": "4-2" | "3-3",
  "shotClock": 18,
  "initialBallHolder": "O1",
  "offense": [{ "id": "O1", "num": "1", "x": 14, "y": 15 }],
  "defense": [{ "id": "X1", "num": "X1", "x": 22, "y": 18 }],
  "actions": [
    {
      "beat": 1,
      "kind": "move" | "pass" | "shot",
      "actorId": "O1",
      "toId": "O6" | "GOAL" | null,
      "passType": "dry" | "wet" | "skip" | "lob" | "shot" | null,
      "points": [{ "x": 14, "y": 15 }, { "x": 22, "y": 14 }]
    }
  ],
  "coachingNote": "1-2 sentences summarizing the key read and any secondary/branching options mentioned by the coach.",
  "branchingReads": ["Optional bullet 1 for alternative reads/options mentioned by the coach", "Optional bullet 2"]
}
`.trim();

  let parsed = null;
  const { data } = await callGeminiGenerateContent({
    apiKey: apiKeys,
    model: targetModel,
    tier: "FAST_TACTICAL",
    projectId,
    timeoutMs: 16000,
    payload: {
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      generationConfig: { responseMimeType: "application/json", temperature: 0.3, maxOutputTokens: 8192 }
    }
  });
  const raw = data?.candidates?.[0]?.content?.parts?.[0]?.text || "";
  if (!raw.trim()) throw new Error("Play builder returned an empty play definition.");
  parsed = safeParseJson(raw);
  if (!parsed) {
    throw new Error("Could not generate a valid play right now. Please try again.");
  }

  const rawOffense = sanitizePlayerList(parsed?.offense, "O", 1);
  const rawDefense = sanitizePlayerList(parsed?.defense, "X", 0) || [];
  if (!rawOffense) {
    throw new Error("Play builder returned invalid player coordinates. Please try rephrasing slightly.");
  }
  const offense = maxField < 6 ? capPlayerListToFormat(rawOffense, maxField) : rawOffense;
  const defense = maxField < 6 ? capPlayerListToFormat(rawDefense, maxField) : rawDefense;

  const allCaps = new Map([...offense, ...defense].map(p => [p.id, p]));
  const clampPt = pt => ({
    x: Number(Math.max(10, Math.min(90, Number(pt?.x ?? 50))).toFixed(1)),
    y: Number(Math.max(6, Math.min(56, Number(pt?.y ?? 28))).toFixed(1))
  });

  const actions = (Array.isArray(parsed.actions) ? parsed.actions : [])
    .map((a, idx) => {
      const kind = ["move", "pass", "shot"].includes(a.kind) ? a.kind : "move";
      const rawActorId = String(a.actorId || offense[0].id);
      const isGkActor = rawActorId.toUpperCase() === "GK";
      if (maxField < 6 && !isGkActor && !allCaps.has(rawActorId)) return null;
      const actorId = isGkActor ? "GK" : allCaps.has(rawActorId) ? rawActorId : offense[0].id;
      const rawToId = a.toId ? String(a.toId) : (kind === "shot" ? "GOAL" : null);
      if (maxField < 6 && rawToId && rawToId !== "GOAL" && !allCaps.has(rawToId)) return null;
      const toId = rawToId;
      let pts = Array.isArray(a.points) && a.points.length >= 2 ? a.points.map(clampPt) : null;
      if (!pts) {
        const fromCap = isGkActor ? { x: 50, y: 8.5 } : allCaps.get(actorId);
        const toCap = toId && toId !== "GOAL" ? allCaps.get(toId) : null;
        if (fromCap) {
          pts = [
            { x: fromCap.x, y: fromCap.y },
            toId === "GOAL" ? { x: 50, y: 6.5 } : toCap ? { x: toCap.x, y: toCap.y } : { x: fromCap.x, y: fromCap.y }
          ];
        }
      }
      if (!pts) return null;
      return {
        id: `ai-${Date.now()}-${idx}`,
        beat: Math.max(1, Math.min(12, Math.round(Number(a.beat) || 1))),
        kind,
        actorId,
        toId,
        passType: a.passType ? String(a.passType) : (kind === "shot" ? "shot" : kind === "pass" ? "dry" : null),
        points: pts
      };
    })
    .filter(Boolean);

  const rawBallHolder = String(parsed.initialBallHolder || offense[0].id);
  const initialBallHolder = allCaps.has(rawBallHolder) ? rawBallHolder : offense[0].id;
  const outCategory = ["6-on-5", "5-on-6", "half-court", "transition"].includes(parsed.category) ? parsed.category : "half-court";
  const outFormation = parsed.formation === "4-2" ? "4-2" : "3-3";
  const shiftFormation = outCategory === "6-on-5" && outFormation !== "4-2" ? `${outFormation} 6-on-5` : outFormation;
  const shiftedActions = applyAutoDefensiveAndGoalieShift({
    offense,
    defense,
    actions,
    initialBallHolder,
    formation: shiftFormation
  });

  return {
    aiMode: "live-gemini",
    title: sanitizeCoachingText(parsed.title || "AI Coach Play") || "AI Coach Play",
    side: parsed.side === "defense" ? "defense" : "offense",
    category: outCategory,
    formation: outFormation,
    shotClock: Math.max(4, Math.min(30, Math.round(Number(parsed.shotClock) || 18))),
    initialBallHolder,
    offense,
    defense,
    actions: shiftedActions,
    coachingNote: sanitizeCoachingText(parsed.coachingNote || ""),
    branchingReads: Array.isArray(parsed.branchingReads)
      ? parsed.branchingReads.map(sanitizeCoachingText).filter(Boolean)
      : []
  };
}

function parseFrameDetectionJson(rawText = "") {
  const cleaned = String(rawText || "").replace(/```json|```/gi, "").trim();
  if (!cleaned) return null;
  const unwrap = (val) => {
    if (Array.isArray(val)) {
      return val.find((item) => item && typeof item === "object" && !Array.isArray(item)) || null;
    }
    return val && typeof val === "object" ? val : null;
  };
  try {
    return unwrap(JSON.parse(cleaned));
  } catch {
    const firstBrace = cleaned.indexOf("{");
    const lastBrace = cleaned.lastIndexOf("}");
    if (firstBrace >= 0 && lastBrace > firstBrace) {
      try {
        return unwrap(JSON.parse(cleaned.slice(firstBrace, lastBrace + 1)));
      } catch {}
    }
    const dirMatch = cleaned.match(/"attackDirection"\s*:\s*"(left-cage|right-cage)"/);
    let courtCorners;
    const ccMatch = cleaned.match(/"courtCorners"\s*:\s*(\{[\s\S]*?\})\s*,\s*"detections"/);
    if (ccMatch) {
      try { courtCorners = JSON.parse(ccMatch[1]); } catch {}
    }
    const detIdx = cleaned.indexOf('"detections"');
    const detections = [];
    if (detIdx >= 0) {
      const tail = cleaned.slice(detIdx);
      const objRe = /\{[^{}]*"box_2d"\s*:\s*\[[^\]]+\][^{}]*\}|\{[^{}]*"u"\s*:[^{}]*"v"\s*:[^{}]*\}/g;
      for (const m of tail.matchAll(objRe)) {
        try { detections.push(JSON.parse(m[0])); } catch {}
      }
    }
    if (dirMatch || courtCorners || detections.length > 0) {
      return {
        attackDirection: dirMatch ? dirMatch[1] : undefined,
        ...(courtCorners ? { courtCorners } : {}),
        detections
      };
    }
    return null;
  }
}

/**
 * Pass-2 single-frame/1s-window detector: detects screen-space swimmer & ball positions
 * and the 4 outer half-court corners (goalSideLeft, goalSideRight, sixLeft, sixRight)
 * using gemini-3.6-flash with Gemini-native box_2d [ymin, xmin, ymax, xmax] grounding & convex quad validation.
 */
export async function detectFramePlayersAndCourt(
  video,
  {
    timestampSec = 0,
    imageBase64 = "",
    offenseCapColor = "white",
    attackDirection = "",
    tacticalContext = null,
    model = "",
    apiKey = "",
    fallbackApiKey = "",
    projectId = ""
  } = {}
) {
  const apiKeys = resolveGeminiApiKeyCandidates(apiKey, fallbackApiKey);
  if (!apiKeys.length) {
    throw new Error("GEMINI_API_KEY is missing. Please configure Gemini API credentials.");
  }
  const hasImage = typeof imageBase64 === "string" && imageBase64.trim().length > 64;
  const { fileUri, mimeType } = resolveVideoPartUri(video);
  if (!hasImage && !fileUri) {
    throw new Error("Provide a video source URI or frame imageBase64 to detect players.");
  }

  const ts = Math.max(0, Math.round(Number(timestampSec) || 0));
  const startSec = Math.max(0, ts);
  const endSec = startSec + 1;
  const chosenModel = model && !/\blite\b/i.test(model) ? model : DEFAULT_GEMINI_MODEL;
  const dirHint =
    attackDirection === "left-cage" || attackDirection === "right-cage"
      ? `Camera view hint: the attacking goal cage is on the ${attackDirection === "right-cage" ? "RIGHT" : "LEFT"} side of the frame.`
      : "";

  const tacticalBlock = formatBlockPrefix(tacticalContext);
  const maxField = getMaxFieldCapsForContext(tacticalContext);
  const prompt = `
${tacticalBlock}Examine the VERY FIRST video frame at exact startOffset t=${ts}s (window ${startSec}s..${endSec}s) and locate EVERY visible water polo player, the defending goalkeeper, the yellow ball, and the pool court corners using full 16:9 frame coordinates.
Use Gemini [ymin, xmin, ymax, xmax] bounding boxes scaled 0..1000 (0=top/left edge of the full video frame, 1000=bottom/right edge). Ignore bottom broadcast scorebugs/tickers when detecting water players.
${dirHint}
Return STRICT JSON only:
{
  "attackDirection": "left-cage | right-cage",
  "courtCorners": {
    "goalSideLeft": { "u": 0..1, "v": 0..1 },
    "goalSideRight": { "u": 0..1, "v": 0..1 },
    "sixLeft": { "u": 0..1, "v": 0..1 },
    "sixRight": { "u": 0..1, "v": 0..1 }
  },
  "detections": [
    { "id": "O1"|"X1"|"GK"|"BALL", "team": "offense"|"defense"|"gk"|"ball", "box_2d": [ymin, xmin, ymax, xmax], "confidence": 0..1 }
  ]
}
Rules:
1. "box_2d": tightly bound ONLY the player's cap/head in the water (or the yellow ball) in the very first frame at t=${ts}s (0..1000 coordinates).
2. Offense wears ${offenseCapColor} caps (IDs O1..O${maxField}, max ${maxField}). Defense wears contrasting caps (IDs X1..X${maxField}, max ${maxField}). Include GK (defending goalie inside the cage) and BALL if visible.
3. For a near-side elevated camera, far wall corners ("goalSideLeft"/"sixLeft" on right-cage, "goalSideRight"/"sixRight" on left-cage) sit upper/more medial than near-side corners.
4. "goalSideLeft" and "goalSideRight" sit on the goal line from offense's perspective facing the cage; "sixLeft" and "sixRight" sit on the 6m line from offense's perspective.
`.trim();

  const parts = [];
  if (hasImage) {
    const cleanB64 = imageBase64.replace(/^data:image\/\w+;base64,/, "").trim();
    parts.push({
      inlineData: {
        mimeType: "image/jpeg",
        data: cleanB64
      }
    });
  } else {
    parts.push({
      fileData: { fileUri, mimeType },
      videoMetadata: { startOffset: `${startSec}s`, endOffset: `${endSec}s`, fps: 1 }
    });
  }
  parts.push({ text: prompt });

  const res = await callGeminiGenerateContent({
    apiKey: apiKeys,
    model: chosenModel,
    tier: "VISION_TACTICAL",
    projectId,
    timeoutMs: 24000,
    payload: {
      contents: [{ role: "user", parts }],
      generationConfig: {
        responseMimeType: "application/json",
        temperature: 0.1,
        maxOutputTokens: 4096,
        thinkingConfig: { thinkingBudget: 0 }
      }
    }
  });
  const usedModel = res.resolvedModel || chosenModel;

  const rawText = res.data?.candidates?.[0]?.content?.parts?.[0]?.text || "";
  const parsed = parseFrameDetectionJson(rawText);
  if (!parsed) throw new Error("Gemini returned an unreadable frame detection payload.");

  const clampUV = (n, fallback) => {
    let v = Number(n);
    if (!Number.isFinite(v)) return fallback;
    if (v > 1.5 && v <= 1000) v = v / 1000;
    return Math.round(Math.max(0.02, Math.min(0.98, v)) * 1000) / 1000;
  };
  const inferredDir =
    attackDirection === "left-cage" || attackDirection === "right-cage"
      ? attackDirection
      : parsed.attackDirection === "right-cage"
        ? "right-cage"
        : "left-cage";
  const attackDir = parsed.attackDirection === "right-cage" || parsed.attackDirection === "left-cage"
    ? parsed.attackDirection
    : inferredDir;
  const presetCorners = attackDir === "right-cage"
    ? {
        goalSideLeft: { u: 0.54, v: 0.22 },
        goalSideRight: { u: 0.96, v: 0.68 },
        sixLeft: { u: 0.14, v: 0.30 },
        sixRight: { u: 0.32, v: 0.82 }
      }
    : {
        goalSideLeft: { u: 0.04, v: 0.68 },
        goalSideRight: { u: 0.46, v: 0.22 },
        sixLeft: { u: 0.68, v: 0.82 },
        sixRight: { u: 0.86, v: 0.30 }
      };

  const cIn = parsed.courtCorners || {};
  const candidateCorners = {
    goalSideLeft: {
      u: clampUV(cIn.goalSideLeft?.u, presetCorners.goalSideLeft.u),
      v: clampUV(cIn.goalSideLeft?.v, presetCorners.goalSideLeft.v)
    },
    goalSideRight: {
      u: clampUV(cIn.goalSideRight?.u, presetCorners.goalSideRight.u),
      v: clampUV(cIn.goalSideRight?.v, presetCorners.goalSideRight.v)
    },
    sixLeft: {
      u: clampUV(cIn.sixLeft?.u, presetCorners.sixLeft.u),
      v: clampUV(cIn.sixLeft?.v, presetCorners.sixLeft.v)
    },
    sixRight: {
      u: clampUV(cIn.sixRight?.u, presetCorners.sixRight.u),
      v: clampUV(cIn.sixRight?.v, presetCorners.sixRight.v)
    }
  };
  const cornersFromPreset = !isValidCourtQuad(candidateCorners);
  const courtCorners = cornersFromPreset ? presetCorners : candidateCorners;

  const usedOffIds = new Set();
  const usedDefIds = new Set();
  let seenGk = false;
  let seenBall = false;
  const detections = [];

  for (const d of (Array.isArray(parsed.detections) ? parsed.detections : []).slice(0, 24)) {
    const rawTeam = String(d?.team || "").toLowerCase();
    const rawId = String(d?.id || d?.label || "").toUpperCase().trim();
    let team = "offense";
    if (rawTeam === "ball" || rawId === "BALL") team = "ball";
    else if (rawTeam === "gk" || rawId === "GK") team = "gk";
    else if (rawTeam === "defense" || rawId.startsWith("X") || rawId.startsWith("D")) team = "defense";

    let rawU = d?.u;
    let rawV = d?.v;
    if (Array.isArray(d?.box_2d) && d.box_2d.length === 4) {
      const [ymin, xmin, ymax, xmax] = d.box_2d.map(Number);
      if ([ymin, xmin, ymax, xmax].every(Number.isFinite)) {
        rawU = (xmin + xmax) / 2000;
        rawV = (ymin + ymax) / 2000;
      }
    }
    const u = clampUV(rawU, 0.5);
    const v = clampUV(rawV, 0.5);
    const confidence = Math.max(0, Math.min(1, Number(d?.confidence) || 0.75));

    if (team === "ball") {
      if (seenBall) continue;
      seenBall = true;
      detections.push({ id: "BALL", team: "ball", label: "BALL", u, v, confidence });
      continue;
    }
    if (team === "gk") {
      if (seenGk) continue;
      seenGk = true;
      detections.push({ id: "GK", team: "gk", label: "GK", u, v, confidence });
      continue;
    }

    const prefix = team === "defense" ? "X" : "O";
    const used = team === "defense" ? usedDefIds : usedOffIds;
    if (used.size >= maxField) continue;

    const reqNum = Number(rawId.replace(/\D/g, ""));
    let assignedNum = Number.isInteger(reqNum) && reqNum >= 1 && reqNum <= maxField && !used.has(`${prefix}${reqNum}`)
      ? reqNum
      : 0;
    if (!assignedNum) {
      for (let n = 1; n <= maxField; n++) {
        if (!used.has(`${prefix}${n}`)) {
          assignedNum = n;
          break;
        }
      }
    }
    if (!assignedNum) continue;
    const id = `${prefix}${assignedNum}`;
    used.add(id);
    detections.push({ id, team, label: id, u, v, confidence });
  }

  return {
    ok: true,
    videoId: String(video?.videoId || ""),
    youtubeUrl: String(video?.youtubeUrl || ""),
    timestampSec: ts,
    attackDirection: attackDir,
    courtCorners,
    rawAiCourtCorners: candidateCorners,
    cornersFromPreset,
    detections,
    modelUsed: usedModel,
    detectedAt: Date.now()
  };
}

function extractBalancedJsonObjects(text, arrayKey) {
  const keyRe = new RegExp(`"${arrayKey}"\\s*:\\s*\\[`);
  const m = keyRe.exec(text);
  if (!m) return [];
  let idx = m.index + m[0].length;
  const items = [];
  let depth = 0;
  let objStart = -1;
  let inString = false;
  let escape = false;

  for (; idx < text.length; idx++) {
    const ch = text[idx];
    if (inString) {
      if (escape) {
        escape = false;
      } else if (ch === "\\") {
        escape = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }
    if (ch === '"') {
      inString = true;
      continue;
    }
    if (ch === "{") {
      if (depth === 0) objStart = idx;
      depth++;
    } else if (ch === "}") {
      if (depth > 0) {
        depth--;
        if (depth === 0 && objStart >= 0) {
          try {
            items.push(JSON.parse(text.slice(objStart, idx + 1)));
          } catch {}
          objStart = -1;
        }
      }
    } else if (ch === "]" && depth === 0) {
      break;
    }
  }
  return items;
}

function parseNarrateBeatJson(raw) {
  const cleaned = String(raw || "")
    .replace(/```json\s*/gi, "")
    .replace(/```/g, "")
    .trim();
  if (!cleaned) return null;
  try {
    return safeParseJson(cleaned);
  } catch {
    const formationMatch = cleaned.match(/"formation"\s*:\s*"([^"]+)"/);
    const calloutMatch = cleaned.match(/"callout"\s*:\s*"([^"]+)"/);
    const timeMatch = cleaned.match(/"videoTimeSec"\s*:\s*([0-9]+(?:\.[0-9]+)?)/);
    const players = extractBalancedJsonObjects(cleaned, "players");
    const actions = extractBalancedJsonObjects(cleaned, "actions");
    if (players.length > 0 || actions.length > 0 || calloutMatch) {
      return {
        ...(formationMatch ? { formation: formationMatch[1] } : {}),
        ...(calloutMatch ? { callout: calloutMatch[1] } : {}),
        ...(timeMatch ? { videoTimeSec: Number(timeMatch[1]) } : {}),
        players,
        actions
      };
    }
    return null;
  }
}

function clampBeatCoord(val, min, max, fallback) {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Number(Math.max(min, Math.min(max, n)).toFixed(1));
}

function normalizeNarrateCapId(rawId, team) {
  const s = String(rawId || "").trim().toUpperCase();
  if (team === "gk" || s === "GK") return "GK";
  if (s === "GOAL") return "GOAL";
  if (team === "defense") {
    const num = s.replace(/\D/g, "");
    return num ? `X${num}` : (s.startsWith("X") ? s : "X1");
  }
  const num = s.replace(/\D/g, "");
  return num ? `O${num}` : (s.startsWith("O") ? s : "O1");
}

function normalizeNarratePlayerList(rawPlayers) {
  if (!Array.isArray(rawPlayers)) return [];
  const out = [];
  const seenIds = new Set();
  let offCount = 0;
  let defCount = 0;
  let gkCount = 0;

  for (const p of rawPlayers) {
    if (!p || typeof p !== "object") continue;
    const rawTeam = String(p.team || "").toLowerCase().trim();
    const rawIdUpper = String(p.id || "").toUpperCase().trim();
    let team = "offense";
    if (rawTeam === "gk" || rawIdUpper === "GK") team = "gk";
    else if (rawTeam === "defense" || rawIdUpper.startsWith("X") || rawIdUpper.startsWith("D")) team = "defense";

    if (team === "offense" && offCount >= 6) continue;
    if (team === "defense" && defCount >= 6) continue;
    if (team === "gk" && gkCount >= 1) continue;

    const id = normalizeNarrateCapId(p.id || p.label || p.num, team);
    if (seenIds.has(id)) continue;
    seenIds.add(id);

    if (team === "offense") offCount++;
    else if (team === "defense") defCount++;
    else gkCount++;

    const rawLabel = String(p.label ?? p.num ?? "").trim();
    const label = rawLabel || (team === "gk" ? "GK" : team === "defense" ? id : id.replace(/^O/i, ""));
    out.push({
      id,
      label,
      team,
      x: clampBeatCoord(p.x, 4, 96, 50),
      y: clampBeatCoord(p.y, 6, 64, team === "gk" ? 7.5 : 28),
      ...(p.hasBall ? { hasBall: true } : {}),
      ...(p.role ? { role: sanitizeCoachingText(p.role) } : {})
    });
  }
  return out;
}

/**
 * Translates a live spoken phrase or timestamped phrase chunks into the next
 * incremental 2D tactical beat (or tweaks the current beat), grounded in `currentPlayers`.
 */
export async function narratePlayBeat({
  utterance = "",
  chunks = [],
  videoTimeSec,
  currentPlayers = [],
  formation = "6-on-6 Half-Court",
  mode = "next-beat",
  tacticalContext = null,
  apiKey = "",
  fallbackApiKey = "",
  projectId = "",
  model = DEFAULT_GEMINI_MODEL
} = {}) {
  const apiKeys = resolveGeminiApiKeyCandidates(apiKey, fallbackApiKey);
  if (!apiKeys.length) {
    throw new Error("Tactical AI service key is not configured.");
  }

  const cleanUtterance = String(utterance || "").trim();
  const cleanChunks = Array.isArray(chunks)
    ? chunks
        .map((c) => {
          if (typeof c === "string") {
            const text = c.trim();
            return text ? { text } : null;
          }
          if (c && typeof c === "object") {
            const text = String(c.text || c.utterance || "").trim();
            if (!text) return null;
            const t = Number(c.videoTimeSec ?? c.timestampSec);
            return Number.isFinite(t) && t >= 0 ? { text, videoTimeSec: Number(t.toFixed(1)) } : { text };
          }
          return null;
        })
        .filter(Boolean)
        .slice(0, 20)
    : [];

  if (!cleanUtterance && cleanChunks.length === 0) {
    throw new Error("Provide an utterance or non-empty chunks to narrate a play beat.");
  }

  const cleanMode = mode === "tweak-current" ? "tweak-current" : "next-beat";
  const cleanFormation = sanitizeCoachingText(formation || "6-on-6 Half-Court") || "6-on-6 Half-Court";
  const groundedPlayers = normalizeNarratePlayerList(currentPlayers);
  const lastChunkTime = [...cleanChunks].reverse().find((c) => Number.isFinite(c.videoTimeSec))?.videoTimeSec;
  const inputTimeNum = Number(videoTimeSec);
  const resolvedInputTime = Number.isFinite(inputTimeNum) && inputTimeNum >= 0
    ? Number(inputTimeNum.toFixed(1))
    : lastChunkTime;

  const phraseBlock = [
    cleanUtterance ? `Primary phrase: "${cleanUtterance}"` : "",
    cleanChunks.length > 0
      ? `Timestamped chunks: ${JSON.stringify(cleanChunks)}`
      : ""
  ].filter(Boolean).join("\n");

  const tacticalBlock = formatBlockPrefix(tacticalContext);
  const maxField = getMaxFieldCapsForContext(tacticalContext);
  const prompt = `
${tacticalBlock}You are an Olympic & NCAA Division I water polo tactical whiteboard assistant translating a coach's live voice narration into a single incremental 2D pool beat.

POOL COORDINATE SYSTEM (strictly follow):
- x: 0 (left pool wall) to 100 (right pool wall); keep players inside x: 4..96.
- y: 6.5 (goal line, goal center is at x=50, y=6.5) to 64 (mid-pool).
- 2m line is y=15.5, 5m line is y=34, 6m line is y=40.
- Current formation: ${cleanFormation}
- Edit mode: ${cleanMode} (${cleanMode === "tweak-current" ? "patch/adjust the current beat positions and actions without advancing to a new step" : "advance incrementally from currentPlayers to the next tactical beat"})
${resolvedInputTime !== undefined ? `- Video timestamp: ${resolvedInputTime}s` : ""}

GROUNDED CURRENT PLAYERS:
${JSON.stringify(groundedPlayers)}

COACH NARRATION:
${phraseBlock}

Return STRICT JSON only (no markdown fences, no emojis, never use the word "cage" — use "goal"):
{
  "formation": "${cleanFormation}",
  "callout": "Concise 1-sentence tactical description of this beat",
  ${resolvedInputTime !== undefined ? `"videoTimeSec": ${resolvedInputTime},` : ""}
  "players": [
    { "id": "O1", "label": "1", "team": "offense", "x": 15.0, "y": 17.0, "hasBall": false }
  ],
  "actions": [
    {
      "type": "swim" | "pass" | "shot" | "block" | "drive",
      "passType": "dry" | "wet" | "skip" | "lob" | "shot" | null,
      "actorId": "O1",
      "fromId": "O1",
      "toId": "O5" | "GOAL" | null,
      "points": [{ "x": 15.0, "y": 17.0 }, { "x": 85.0, "y": 17.0 }],
      "note": "Optional brief cue"
    }
  ]
}
Rules:
1. Ground strictly in currentPlayers: preserve existing cap IDs and teams (max ${maxField} offense O1..O${maxField}, max ${maxField} defense X1..X${maxField}, max 1 goalkeeper GK) and return their updated coordinates for this beat within x: 4..96, y: 6..64.
2. Keep players well-spaced (at least ~5 units apart) and realistic to water polo spacing.
3. Exactly one field player should have "hasBall": true at the end of the beat, OR emit a "shot" action with "toId": "GOAL".
4. Emit 1 to 6 concise actions reflecting only the movements, passes, drives, blocks, or shots described in this beat.
`.trim();

  const chosenModel = model || DEFAULT_GEMINI_MODEL;
  const res = await callGeminiGenerateContent({
    apiKey: apiKeys,
    model: chosenModel,
    tier: "FAST_TACTICAL",
    projectId,
    timeoutMs: 14000,
    payload: {
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      generationConfig: {
        responseMimeType: "application/json",
        temperature: 0.15,
        maxOutputTokens: 2048,
        thinkingConfig: { thinkingBudget: 0 }
      }
    }
  });

  const rawText = res.data?.candidates?.[0]?.content?.parts?.[0]?.text || "";
  const parsed = parseNarrateBeatJson(rawText);
  if (!parsed) {
    throw new Error("Could not parse narrated play beat from tactical response.");
  }

  const parsedPlayers = normalizeNarratePlayerList(parsed.players);
  let players = [];
  if (groundedPlayers.length > 0) {
    const mergedMap = new Map(groundedPlayers.map((p) => [p.id, { ...p, hasBall: false }]));
    let offCount = groundedPlayers.filter((p) => p.team === "offense").length;
    let defCount = groundedPlayers.filter((p) => p.team === "defense").length;
    let gkCount = groundedPlayers.filter((p) => p.team === "gk").length;
    for (const np of parsedPlayers) {
      if (mergedMap.has(np.id)) {
        mergedMap.set(np.id, { ...mergedMap.get(np.id), ...np });
      } else {
        if (np.team === "offense" && offCount >= 6) continue;
        if (np.team === "defense" && defCount >= 6) continue;
        if (np.team === "gk" && gkCount >= 1) continue;
        if (np.team === "offense") offCount++;
        else if (np.team === "defense") defCount++;
        else gkCount++;
        mergedMap.set(np.id, np);
      }
    }
    players = Array.from(mergedMap.values());
  } else {
    players = parsedPlayers;
  }

  const playerMap = new Map(players.map((p) => [p.id, p]));
  const groundedMap = new Map(groundedPlayers.map((p) => [p.id, p]));

  const validActionTypes = new Set(["swim", "pass", "shot", "block", "drive"]);
  const validPassTypes = new Set(["dry", "wet", "skip", "lob", "shot"]);
  const actions = (Array.isArray(parsed.actions) ? parsed.actions : [])
    .slice(0, 12)
    .map((a) => {
      if (!a || typeof a !== "object") return null;
      const rawType = String(a.type || a.kind || "swim").toLowerCase().trim();
      const rawToUpper = String(a.toId || "").toUpperCase().trim();
      let type = "swim";
      if (rawType === "shot" || rawToUpper === "GOAL") type = "shot";
      else if (validActionTypes.has(rawType)) type = rawType;

      const actorGuess = String(a.actorId || a.fromId || "").trim();
      const matchedActor =
        playerMap.get(actorGuess.toUpperCase()) ||
        playerMap.get(normalizeNarrateCapId(actorGuess, actorGuess.toUpperCase().startsWith("X") ? "defense" : "offense")) ||
        players.find((p) => p.team === "offense");
      if (!matchedActor) return null;
      const actorId = matchedActor.id;

      let toId;
      if (type === "shot") {
        toId = "GOAL";
      } else if (a.toId) {
        const rawTo = String(a.toId).trim();
        const targetCap =
          playerMap.get(rawTo.toUpperCase()) ||
          playerMap.get(normalizeNarrateCapId(rawTo, rawTo.toUpperCase().startsWith("X") ? "defense" : "offense"));
        if (targetCap) toId = targetCap.id;
      }

      const startCap = groundedMap.get(actorId) || matchedActor;
      let pts = Array.isArray(a.points)
        ? a.points
            .filter((pt) => pt && Number.isFinite(Number(pt.x)) && Number.isFinite(Number(pt.y)))
            .map((pt) => ({
              x: clampBeatCoord(pt.x, 4, 96, startCap.x),
              y: clampBeatCoord(pt.y, 6, 64, startCap.y)
            }))
        : [];

      if (pts.length < 2) {
        const endPos =
          toId === "GOAL"
            ? { x: 50, y: 6.5 }
            : toId && playerMap.get(toId)
              ? { x: playerMap.get(toId).x, y: playerMap.get(toId).y }
              : { x: matchedActor.x, y: matchedActor.y };
        pts = [{ x: startCap.x, y: startCap.y }, endPos];
      }

      const endPt = pts[pts.length - 1];
      const fromCoord = groundedMap.get(actorId) || pts[0];
      if (
        (type === "swim" || type === "drive") &&
        (
          Math.hypot(endPt.x - fromCoord.x, endPt.y - fromCoord.y) < 2.0 ||
          Math.hypot(endPt.x - pts[0].x, endPt.y - pts[0].y) < 2.0
        )
      ) {
        return null;
      }

      const rawPass = a.passType ? String(a.passType).toLowerCase().trim() : "";
      const passType =
        type === "shot"
          ? "shot"
          : type === "pass"
            ? (validPassTypes.has(rawPass) ? rawPass : "dry")
            : undefined;

      return {
        type,
        ...(passType ? { passType } : {}),
        actorId,
        ...(type === "pass" || type === "shot" ? { fromId: actorId } : {}),
        ...(toId ? { toId } : {}),
        toX: endPt.x,
        toY: endPt.y,
        beat: 1,
        step: 1,
        points: pts,
        ...(a.note ? { note: sanitizeCoachingText(a.note) } : {})
      };
    })
    .filter(Boolean);

  // Enforce a single valid ball carrier unless a shot action resolves the beat
  const hasShot = actions.some((a) => a.type === "shot");
  let seenBall = false;
  for (const p of players) {
    if (!p.hasBall) {
      delete p.hasBall;
    } else if (seenBall || p.team === "gk") {
      delete p.hasBall;
    } else {
      seenBall = true;
    }
  }
  const hasIncomingBall = Array.isArray(currentPlayers) && currentPlayers.some((p) => p && p.hasBall);
  const skipBallFallback = cleanMode === "tweak-current" && !hasIncomingBall;
  if (!seenBall && !hasShot && players.length > 0) {
    const lastPass = [...actions].reverse().find((a) => a.type === "pass" && a.toId && playerMap.has(a.toId));
    const preferred =
      (lastPass && playerMap.get(lastPass.toId)) ||
      players.find((p) => groundedPlayers.some((gp) => gp.id === p.id && gp.hasBall)) ||
      (skipBallFallback ? null : (players.find((p) => p.team === "offense") || players[0]));
    if (preferred && preferred.team !== "gk") {
      preferred.hasBall = true;
    }
  }

  const parsedTime = Number(parsed.videoTimeSec);
  const outTime = resolvedInputTime !== undefined
    ? resolvedInputTime
    : (Number.isFinite(parsedTime) && parsedTime >= 0 ? Number(parsedTime.toFixed(1)) : undefined);
  const fallbackCallout = cleanUtterance || cleanChunks.map((c) => c.text).join(" ").trim();

  return {
    formation: sanitizeCoachingText(parsed.formation || cleanFormation) || cleanFormation,
    callout: sanitizeCoachingText(parsed.callout || fallbackCallout) || fallbackCallout,
    players,
    actions,
    ...(outTime !== undefined ? { videoTimeSec: outTime } : {}),
    modelUsed: res.resolvedModel || chosenModel
  };
}

const ASSISTANT_GUIDE_TARGETS = [
  { role: "both", route: "/(tabs)/playbook", targetId: "playbook-modes", title: "Playbook Filters", desc: "Switch between Team Playbooks, My Plays, Library, and From Film." },
  { role: "both", route: "/(tabs)/playbook", targetId: "playbook-cards", title: "Playbook Library", desc: "Tap any play card to study or animate it." },
  { role: "coach", route: "/(tabs)/playbook", targetId: "play-access-btn", title: "Share & Access Lock", desc: "Control which athletes can view a shared play." },
  { role: "both", route: "/(tabs)/film", targetId: "film-upload", title: "Add Game Film", desc: "Paste a YouTube match link or upload video clips here." },
  { role: "both", route: "/(tabs)/film", targetId: "film-playlists", title: "Playlists", desc: "Browse curated YouTube and uploaded game film folders." },
  { role: "both", route: "/(tabs)/film", targetId: "film-filters", title: "Filter Film", desc: "Filter match clips by team, opponent, or status." },
  { role: "both", route: "/(tabs)/film", targetId: "film-narrate", title: "AI Film Narration", desc: "Play or record voice breakdown while watching film." },
  { role: "both", route: "/(tabs)/film", targetId: "film-ar", title: "2D Sync View", desc: "Inspect the synchronized 2D tactical pool diagram alongside video." },
  { role: "coach", route: "/(tabs)/board", targetId: "board-whiteboard", title: "Board Format Bar", desc: "Switch Blank/formations, Half or Full court, Caps, and Clean mode." },
  { role: "coach", route: "/(tabs)/board", targetId: "board-narrate", title: "Voice AI Play Builder", desc: "Tap the mic to speak a play into live animation or record audio." },
  { role: "coach", route: "/(tabs)/board", targetId: "board-plays", title: "Plays Drawer", desc: "Open your last 10 drawn plays or search your Playbook." },
  { role: "coach", route: "/(tabs)/board", targetId: "board-rail", title: "Drawing & Cap Tools", desc: "Draw O/X strokes, erase, toggle labels, or add caps & ball." },
  { role: "coach", route: "/(tabs)/board", targetId: "board-play", title: "Animate Play", desc: "Play back all animated steps on the Coach Board." },
  { role: "coach", route: "/(tabs)/board", targetId: "board-steps", title: "Multi-Step Beats", desc: "Scrub or add sequential beats to your play." },
  { role: "coach", route: "/(tabs)/team", targetId: "team-roster", title: "Squad Roster & Invite", desc: "Add athletes, assign cap numbers, and share the team join code." },
  { role: "coach", route: "/(tabs)/team", targetId: "team-squads", title: "Squad Switcher", desc: "Switch between 10U/12U/14U/Varsity teams or create a new squad." },
  { role: "coach", route: "/(tabs)/team", targetId: "team-board-preview", title: "Squad Playbook Slider", desc: "Swipe assigned team plays and load any onto the Coach Board." },
  { role: "coach", route: "/(tabs)/team", targetId: "team-message-roster", title: "Message Roster", desc: "Start a team-wide broadcast chat or voice memo." },
  { role: "player", route: "/(tabs)", targetId: "train-challenge", title: "Today's Challenge", desc: "Start today's focused 5-play IQ set." },
  { role: "player", route: "/(tabs)", targetId: "train-start", title: "Blitz & Game Modes", desc: "Launch 8-second Shot-Clock Blitz or live tactical labs." },
  { role: "player", route: "/(tabs)", targetId: "train-worlds", title: "Six Skill Worlds", desc: "Pick Man-Up, Counter, Defense, Center, Perimeter, or Goalie drills." },
  { role: "player", route: "/(tabs)", targetId: "train-see-all", title: "Browse All Drills", desc: "Search and open any of 250+ tactical drills." },
  { role: "player", route: "/(tabs)/me", targetId: "me-card", title: "Athlete Profile & XP", desc: "Check your IQ level, daily streak, and division." },
  { role: "player", route: "/(tabs)/me", targetId: "me-ranks", title: "Leaderboards", desc: "Compare your score across squad and global ranks." },
  { role: "both", route: null, targetId: "floating-comms-btn", title: "Team Comms", desc: "Open 1-on-1 DMs, group chats, voice memos, and alerts from any screen." }
];

const VALID_GUIDE_ROUTES = new Set([
  "/(tabs)",
  "/(tabs)/board",
  "/(tabs)/playbook",
  "/(tabs)/film",
  "/(tabs)/team",
  "/(tabs)/me"
]);

function normalizeAssistantWhiteboard(wb, maxField = 6) {
  if (!wb || typeof wb !== "object") return null;
  const rawOffense = sanitizePlayerList(wb.offense, "O", 1);
  const rawDefense = sanitizePlayerList(wb.defense, "X", 0) || [];
  if (!rawOffense || !rawOffense.length) return null;

  const offense = maxField < 6 ? capPlayerListToFormat(rawOffense, maxField) : rawOffense;
  const defense = maxField < 6 ? capPlayerListToFormat(rawDefense, maxField) : rawDefense;
  const allCaps = new Map([...offense, ...defense].map((p) => [p.id, p]));
  const clampPt = (pt) => ({
    x: Number(Math.max(10, Math.min(90, Number(pt?.x ?? 50))).toFixed(1)),
    y: Number(Math.max(6, Math.min(56, Number(pt?.y ?? 28))).toFixed(1))
  });

  const actions = (Array.isArray(wb.actions) ? wb.actions : [])
    .map((a, idx) => {
      const kind = ["move", "pass", "shot"].includes(a?.kind) ? a.kind : "move";
      const rawActorId = String(a?.actorId || offense[0].id);
      const isGkActor = rawActorId.toUpperCase() === "GK";
      if (maxField < 6 && !isGkActor && !allCaps.has(rawActorId)) return null;
      const actorId = isGkActor ? "GK" : allCaps.has(rawActorId) ? rawActorId : offense[0].id;
      const rawToId = a?.toId ? String(a.toId) : (kind === "shot" ? "GOAL" : null);
      if (maxField < 6 && rawToId && rawToId !== "GOAL" && !allCaps.has(rawToId)) return null;
      const toId = rawToId;
      let pts = Array.isArray(a?.points) && a.points.length >= 2 ? a.points.map(clampPt) : null;
      if (!pts) {
        const fromCap = isGkActor ? { x: 50, y: 8.5 } : allCaps.get(actorId);
        const toCap = toId && toId !== "GOAL" ? allCaps.get(toId) : null;
        if (fromCap) {
          pts = [
            { x: fromCap.x, y: fromCap.y },
            toId === "GOAL" ? { x: 50, y: 6.5 } : toCap ? { x: toCap.x, y: toCap.y } : { x: fromCap.x, y: fromCap.y }
          ];
        }
      }
      if (!pts) return null;
      return {
        id: `ai-wb-${Date.now()}-${idx}`,
        beat: Math.max(1, Math.min(10, Math.round(Number(a?.beat) || 1))),
        kind,
        actorId,
        toId,
        passType: a?.passType ? String(a.passType) : (kind === "shot" ? "shot" : kind === "pass" ? "dry" : null),
        points: pts
      };
    })
    .filter(Boolean);

  const rawHolder = String(wb.initialBallHolder || offense[0].id);
  const initialBallHolder = allCaps.has(rawHolder) ? rawHolder : offense[0].id;
  const outCategory = ["6-on-5", "5-on-6", "half-court", "transition"].includes(wb.category)
    ? wb.category
    : "half-court";
  const outFormation = String(wb.formation || "4-2").includes("4-2") ? "4-2" : "3-3";
  const shiftFormation = outCategory === "6-on-5" && outFormation !== "4-2" ? `${outFormation} 6-on-5` : outFormation;
  const shiftedActions = applyAutoDefensiveAndGoalieShift({
    offense,
    defense,
    actions,
    initialBallHolder,
    formation: shiftFormation
  });

  return {
    title: sanitizeCoachingText(wb.title || "AI Coach Diagram") || "AI Coach Diagram",
    side: wb.side === "defense" ? "defense" : "offense",
    category: outCategory,
    formation: outFormation,
    shotClock: Math.max(4, Math.min(30, Math.round(Number(wb.shotClock) || 18))),
    initialBallHolder,
    offense,
    defense,
    actions: shiftedActions,
    coachingNote: sanitizeCoachingText(wb.coachingNote || "")
  };
}

function buildDeterministicGuideAction(text, userRole) {
  const q = String(text || "").toLowerCase();
  const isCoach = userRole === "coach";
  if (/(upload|youtube|add clip|add video|add film|clip|video|film|2d sync|ar)/.test(q)) {
    const wantsAr = /(2d|ar|sync)/.test(q);
    return {
      route: "/(tabs)/film",
      targetId: wantsAr ? "film-ar" : /(filter|search)/.test(q) ? "film-filters" : /(playlist)/.test(q) ? "film-playlists" : "film-upload",
      spotlightTitle: wantsAr ? "2D Sync Overlay" : "Add Game Film",
      spotlightBody: wantsAr ? "Toggle the live 2D court overlay over match video here." : "Tap here to paste a YouTube URL or upload match video.",
      reply: wantsAr
        ? "Opening the Film tab. Open any clip and tap 2D Sync in the viewer to compare the video against the live pool diagram."
        : "Taking you to Film. Tap Add / Upload at the top right to paste a YouTube game link or upload a clip."
    };
  }
  if (/(share|playbook|library|my plays|assign|lock|access)/.test(q)) {
    const wantsLock = isCoach && /(lock|access|remove|hide|private)/.test(q);
    return {
      route: "/(tabs)/playbook",
      targetId: wantsLock ? "play-access-btn" : "playbook-modes",
      spotlightTitle: wantsLock ? "Player Access Lock" : "Playbook Scopes",
      spotlightBody: wantsLock ? "Tap this shield/lock button inside a play to show or restrict player access." : "Filter between Team Playbooks, My Plays, Library, and From Film here.",
      reply: wantsLock
        ? "Opening Playbook. Open any play card and tap the access shield icon to grant or restrict player visibility."
        : "Taking you to Playbook. Use the top filter chips to switch between Team Playbooks, My Plays, Library, and From Film."
    };
  }
  if (/(voice|mic|dictate|draw|whiteboard|board|half court|full court|plays drawer|step)/.test(q)) {
    if (!isCoach) {
      return {
        route: "/(tabs)/playbook",
        targetId: "playbook-cards",
        spotlightTitle: "Interactive Play Study",
        spotlightBody: "Coach Board authoring is in Coach mode. Tap your profile avatar to switch roles or study plays here.",
        reply: "Drawing on the full Coach Board is available when your profile is in Coach mode. You can ask me in Coach Mode to sketch plays right here, or switch role in your Profile."
      };
    }
    const targetId = /(voice|mic|dictate)/.test(q)
      ? "board-narrate"
      : /(recent|last 10|saved|search)/.test(q)
      ? "board-plays"
      : /(half|full|caps|clean|format)/.test(q)
      ? "board-whiteboard"
      : /(step|beat|timeline)/.test(q)
      ? "board-steps"
      : "board-rail";
    const meta = ASSISTANT_GUIDE_TARGETS.find((t) => t.targetId === targetId) || ASSISTANT_GUIDE_TARGETS[8];
    return {
      route: "/(tabs)/board",
      targetId: meta.targetId,
      spotlightTitle: meta.title,
      spotlightBody: meta.desc,
      reply: `Opening Coach Board and highlighting ${meta.title}: ${meta.desc}`
    };
  }
  if (/(roster|squad|player|invite|code|team|message all|broadcast)/.test(q)) {
    if (isCoach) {
      const targetId = /(message|broadcast|chat)/.test(q) ? "team-message-roster" : /(squad|12u|14u|create)/.test(q) ? "team-squads" : "team-roster";
      const meta = ASSISTANT_GUIDE_TARGETS.find((t) => t.targetId === targetId) || ASSISTANT_GUIDE_TARGETS[14];
      return {
        route: "/(tabs)/team",
        targetId: meta.targetId,
        spotlightTitle: meta.title,
        spotlightBody: meta.desc,
        reply: `Opening Team Hub and highlighting ${meta.title}. ${meta.desc}`
      };
    }
    return {
      route: null,
      targetId: "floating-comms-btn",
      spotlightTitle: "Team Comms",
      spotlightBody: "Tap here to message your coach, teammates, or check team updates.",
      reply: "Tap the highlighted Team Comms button to message your squad or coach from any screen."
    };
  }
  if (/(message|chat|comms|alert|notification|dm)/.test(q)) {
    return {
      route: null,
      targetId: "floating-comms-btn",
      spotlightTitle: "Team Comms",
      spotlightBody: "Open 1-on-1 chats, group threads, voice memos, and alerts here.",
      reply: "Highlighting the floating Team Comms button. Tap it anytime to open chats, share plays or film clips, or send a voice memo."
    };
  }
  if (/(blitz|train|drill|challenge|game|read|world)/.test(q)) {
    if (!isCoach) {
      const targetId = /(world|man-up|counter|goalie|center)/.test(q) ? "train-worlds" : /(all|browse|search)/.test(q) ? "train-see-all" : "train-start";
      const meta = ASSISTANT_GUIDE_TARGETS.find((t) => t.targetId === targetId) || ASSISTANT_GUIDE_TARGETS[18];
      return {
        route: "/(tabs)",
        targetId: meta.targetId,
        spotlightTitle: meta.title,
        spotlightBody: meta.desc,
        reply: `Taking you to Train and highlighting ${meta.title}. ${meta.desc}`
      };
    }
    return {
      route: "/(tabs)/playbook",
      targetId: "playbook-modes",
      spotlightTitle: "Playbook Learn & Plays",
      spotlightBody: "Switch to Player mode in your Avatar profile to play Blitz IQ drills, or study here in Playbook.",
      reply: "You are currently in Coach mode. Tap Playbook to review sets or open your Profile avatar to switch into Player Train & Blitz mode."
    };
  }
  if (/(rank|medal|trophy|xp|streak|profile|leaderboard)/.test(q)) {
    if (!isCoach) {
      return {
        route: "/(tabs)/me",
        targetId: /(rank|leaderboard)/.test(q) ? "me-ranks" : "me-card",
        spotlightTitle: /(rank|leaderboard)/.test(q) ? "Team & Global Ranks" : "XP & Daily Streak",
        spotlightBody: "Track your progression, XP rank, and medals right here.",
        reply: "Taking you to your Me tab to check your XP rank, streak, and leaderboards."
      };
    }
  }
  return null;
}

function buildDeterministicCoachFallback(message, currentPlay, maxField = 6) {
  const q = String(message || "").toLowerCase();
  const basePlay = currentPlay && Array.isArray(currentPlay.offense) && currentPlay.offense.length ? currentPlay : null;

  if (basePlay && /(explain|why|should|wrong|what|who|role|read)/.test(q)) {
    const title = basePlay.title || "this play";
    return {
      mode: "coach",
      reply: `In ${title} (${basePlay.formation || "half-court"}), keep weak-side spacing above the 5M line so help defenders cannot stunt inside early. Attack the side where X help is late—if the post defender drops toward center, snap the skip pass cleanly to the far wing or weak-side post for a quick catch-and-shoot finish.`,
      whiteboard: null,
      guideAction: null,
      followUpChips: ["Draw a skip option", "Show defense drop counter", "Load on Board"]
    };
  }

  const isCounter = /(counter|transition|fast break|full)/.test(q);
  const offenseBase = [
    { id: "O1", num: "1", x: 14, y: 15 },
    { id: "O2", num: "2", x: 38, y: 16 },
    { id: "O3", num: "3", x: 62, y: 16 },
    { id: "O4", num: "4", x: 33, y: 36 },
    { id: "O5", num: "5", x: 67, y: 36 },
    { id: "O6", num: "6", x: 86, y: 15 }
  ];
  const defenseBase = [
    { id: "X1", num: "X1", x: 22, y: 19 },
    { id: "X2", num: "X2", x: 45, y: 19 },
    { id: "X3", num: "X3", x: 56, y: 20 },
    { id: "X4", num: "X4", x: 37, y: 30 },
    { id: "X5", num: "X5", x: 63, y: 30 }
  ];
  const wb = normalizeAssistantWhiteboard(
    isCounter
      ? {
          title: "3v2 Counter Skip Finish",
          side: "offense",
          category: "transition",
          formation: "3-3",
          initialBallHolder: "O4",
          offense: offenseBase,
          defense: defenseBase,
          actions: [
            { beat: 1, kind: "move", actorId: "O1", points: [{ x: 14, y: 15 }, { x: 16, y: 13 }] },
            { beat: 1, kind: "move", actorId: "O6", points: [{ x: 86, y: 15 }, { x: 84, y: 13 }] },
            { beat: 2, kind: "pass", actorId: "O4", toId: "O5", passType: "dry", points: [{ x: 33, y: 36 }, { x: 67, y: 36 }] },
            { beat: 3, kind: "pass", actorId: "O5", toId: "O1", passType: "skip", points: [{ x: 67, y: 36 }, { x: 16, y: 13 }] },
            { beat: 4, kind: "shot", actorId: "O1", toId: "GOAL", passType: "shot", points: [{ x: 16, y: 13 }, { x: 46, y: 6.5 }] }
          ],
          coachingNote: "Commit the top defender to ball side first, then hit the weak-side wing skip before help recovers."
        }
      : {
          title: "4-2 Skip to Weak Post",
          side: "offense",
          category: "6-on-5",
          formation: "4-2",
          initialBallHolder: "O4",
          offense: offenseBase,
          defense: defenseBase,
          actions: [
            { beat: 1, kind: "pass", actorId: "O4", toId: "O5", passType: "dry", points: [{ x: 33, y: 36 }, { x: 67, y: 36 }] },
            { beat: 2, kind: "pass", actorId: "O5", toId: "O6", passType: "dry", points: [{ x: 67, y: 36 }, { x: 86, y: 15 }] },
            { beat: 3, kind: "pass", actorId: "O6", toId: "O2", passType: "skip", points: [{ x: 86, y: 15 }, { x: 38, y: 16 }] },
            { beat: 4, kind: "shot", actorId: "O2", toId: "GOAL", passType: "shot", points: [{ x: 38, y: 16 }, { x: 45, y: 6.5 }] }
          ],
          coachingNote: "Swing the ball across the 5M top to force the bottom-left defender to shift before skipping across to #2 on the weak post."
        },
    maxField
  );

  return {
    mode: "coach",
    reply: isCounter
      ? "Draw the help defender with a sharp lateral exchange above 5M, then hit the weak-side wing in stride for a quick far-side release before the goalie slides across."
      : "Attack the weak post by swinging #4 to #5 to pull the bottom box defender across. Once X5 commits to #6 on the right wing, #6 skips back across the cage mouth to #2 for the quick one-timer.",
    whiteboard: wb,
    guideAction: null,
    followUpChips: ["Where should X2 shift?", "What if X1 fronts the wing?", "Explain step by step"]
  };
}

/**
 * Unified AI Assistant combining Coach Mode (tactical Q&A + live whiteboard diagramming)
 * and Guide Mode (natural-language app navigation + live button spotlighting).
 */
export async function runAiAssistantWithGemini({
  apiKey,
  fallbackApiKey = "",
  model,
  projectId,
  mode = "auto",
  message,
  history = [],
  appContext = {},
  tacticalContext = null
}) {
  const cleanMsg = sanitizeCoachingText(message || "");
  if (!cleanMsg) {
    throw new Error("Ask a question or give a command first.");
  }

  const resolvedMode = mode === "coach" || mode === "guide" ? mode : "auto";
  const userRole = appContext?.role === "coach" ? "coach" : "player";
  const screenName = String(appContext?.screen || (userRole === "coach" ? "board" : "train"));
  const currentPlay = appContext?.currentPlay && typeof appContext.currentPlay === "object" ? appContext.currentPlay : null;
  const maxField = getMaxFieldCapsForContext(tacticalContext, currentPlay);
  const tacticalBlock = formatBlockPrefix(tacticalContext, currentPlay);

  const visibleTargets = ASSISTANT_GUIDE_TARGETS.filter(
    (t) => t.role === "both" || t.role === userRole
  );

  const apiKeys = resolveGeminiApiKeyCandidates(apiKey, fallbackApiKey);
  if (resolvedMode === "guide") {
    const instantGuide = buildDeterministicGuideAction(cleanMsg, userRole);
    if (instantGuide) {
      return {
        aiMode: "instant-guide-router",
        mode: "guide",
        reply: instantGuide.reply,
        whiteboard: null,
        guideAction: {
          route: instantGuide.route,
          targetId: instantGuide.targetId,
          spotlightTitle: instantGuide.spotlightTitle,
          spotlightBody: instantGuide.spotlightBody
        },
        followUpChips:
          userRole === "coach"
            ? ["How do I share a playbook?", "Show me voice AI on Board", "Where do I message my roster?"]
            : ["Where do I start Shot-Clock Blitz?", "How do I open Team Playbooks?", "Where is 2D Film Sync?"]
      };
    }
  }

  if (!apiKeys.length) {
    if (resolvedMode === "guide") {
      const g = buildDeterministicGuideAction(cleanMsg, userRole);
      return {
        aiMode: "deterministic-fallback",
        mode: "guide",
        reply: g?.reply || "Tell me which feature you're looking for (Playbook sharing, Film upload, Coach Board voice builder, or Team Comms) and I'll take you right to it.",
        whiteboard: null,
        guideAction: g ? { route: g.route, targetId: g.targetId, spotlightTitle: g.spotlightTitle, spotlightBody: g.spotlightBody } : null,
        followUpChips: ["Where do I add game film?", "How do I share a playbook?", "Open Team Comms"]
      };
    }
    return {
      aiMode: "deterministic-fallback",
      ...buildDeterministicCoachFallback(cleanMsg, currentPlay, maxField)
    };
  }

  const playContextBlock = currentPlay
    ? `CURRENTLY VIEWED PLAY (${currentPlay.title || "Untitled"}, formation: ${currentPlay.formation || "unknown"}):\n${JSON.stringify({
        title: currentPlay.title,
        formation: currentPlay.formation,
        side: currentPlay.side,
        category: currentPlay.category,
        offense: Array.isArray(currentPlay.offense) ? currentPlay.offense.slice(0, 8) : [],
        defense: Array.isArray(currentPlay.defense) ? currentPlay.defense.slice(0, 8) : [],
        actions: Array.isArray(currentPlay.actions) ? currentPlay.actions.slice(0, 18) : [],
        coachingNote: currentPlay.coachingNote || ""
      })}`
    : "No specific play is currently open.";

  const filmContextBlock = appContext?.currentFilm?.title
    ? `CURRENTLY VIEWED FILM: "${appContext.currentFilm.title}" @ ${Math.round(Number(appContext.currentFilm.timestampSec || 0))}s`
    : "";

  const historyText = (Array.isArray(history) ? history.slice(-6) : [])
    .map((h) => `${h?.role === "assistant" ? "Assistant" : "User"}: ${String(h?.text || "").slice(0, 260)}`)
    .join("\n");

  const modeDirective =
    resolvedMode === "coach"
      ? "The user selected COACH MODE. Answer tactically like an elite water polo coach. Include a live `whiteboard` diagram whenever illustrating a play, counter, tweak, spacing fix, or whenever the user asks you to show/draw a play or scenario (`whiteboard: null` ONLY if a brief verbal answer with no diagram clearly fits better)."
      : resolvedMode === "guide"
      ? "The user selected GUIDE MODE. Help them navigate the GoWaterPoloIQ app and highlight the exact UI button/region to tap using ONLY routes and targetIds from ALLOWED GUIDE TARGETS below (`guideAction`). Keep `whiteboard: null`."
      : "Choose `mode`: use `guide` if the user is asking where to find something or how to use an app feature; otherwise use `coach`.";

  const prompt = `
${tacticalBlock}You are the built-in GoWaterPoloIQ AI Assistant serving BOTH Coaches and Players inside a live floating assistant panel.
ACTIVE USER ROLE: ${userRole}
ACTIVE SCREEN: ${screenName}
${playContextBlock}
${filmContextBlock}
${historyText ? `\nRECENT CHAT:\n${historyText}` : ""}

USER MESSAGE: "${cleanMsg}"

MODE RULE:
${modeDirective}

ALLOWED GUIDE TARGETS (ONLY use exact route and targetId from this list when returning guideAction):
${visibleTargets.map((t) => `- route: ${t.route || "null (current screen)"}, targetId: "${t.targetId}", title: "${t.title}" (${t.desc})`).join("\n")}

WHITEBOARD COORDINATES (when including "whiteboard", use up to ${maxField} field players O1..O${maxField} and X1..X${maxField}):
- x: 12..88, y: 12..54 (2M is y=12, 5M is y=30, 6M is y=36, Goal is x=50, y=6.5).
- Include 2 to 5 clean beats in "actions" with "kind": "move" | "pass" | "shot", and "passType": "dry" | "wet" | "skip" | "lob" | "shot".

Return STRICT JSON (no markdown, no emojis, NEVER say "cage" — say "goal"):
{
  "mode": "coach" | "guide",
  "reply": "Clear, helpful 2-4 sentence answer or coaching explanation.",
  "followUpChips": ["2-3 concise follow-up prompts (< 36 chars each)"],
  "whiteboard": null | {
    "title": "Play diagram title",
    "side": "offense" | "defense",
    "category": "6-on-5" | "5-on-6" | "half-court" | "transition",
    "formation": "4-2" | "3-3",
    "initialBallHolder": "O1",
    "offense": [{ "id": "O1", "num": "1", "x": 14, "y": 15 }],
    "defense": [{ "id": "X1", "num": "X1", "x": 22, "y": 19 }],
    "actions": [{ "beat": 1, "kind": "pass", "actorId": "O1", "toId": "O6", "passType": "dry", "points": [{ "x": 14, "y": 15 }, { "x": 86, "y": 15 }] }],
    "coachingNote": "1 short key coaching cue."
  },
  "guideAction": null | {
    "route": "/(tabs)" | "/(tabs)/board" | "/(tabs)/playbook" | "/(tabs)/film" | "/(tabs)/team" | "/(tabs)/me" | null,
    "targetId": "exact targetId from ALLOWED GUIDE TARGETS",
    "spotlightTitle": "2-4 word callout title",
    "spotlightBody": "1 short sentence explaining what to tap next."
  }
}
`.trim();

  try {
    const targetModel = resolvedMode === "guide" ? "gemini-3.5-flash-lite" : "gemini-4-hydrogen";
    const { data } = await callGeminiGenerateContent({
      apiKey: apiKeys,
      model: targetModel,
      tier: "LITE_WORKHORSE",
      projectId,
      timeoutMs: 8500,
      payload: {
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: { responseMimeType: "application/json", temperature: 0.35, maxOutputTokens: 2048 }
      }
    });
    const raw = data?.candidates?.[0]?.content?.parts?.[0]?.text || "";
    const parsed = safeParseJson(raw);
    if (!parsed || !parsed.reply) {
      throw new Error("Assistant returned incomplete JSON.");
    }

    const outMode = parsed.mode === "guide" || parsed.mode === "coach" ? parsed.mode : (resolvedMode === "guide" ? "guide" : "coach");
    const whiteboard = outMode === "coach" ? normalizeAssistantWhiteboard(parsed.whiteboard, maxField) : null;

    let guideAction = null;
    if (outMode === "guide" && parsed.guideAction && typeof parsed.guideAction === "object") {
      const candTarget = String(parsed.guideAction.targetId || "").trim();
      const validMeta = visibleTargets.find((t) => t.targetId === candTarget);
      const rawRoute = parsed.guideAction.route ? String(parsed.guideAction.route).trim() : null;
      const safeRoute = rawRoute && VALID_GUIDE_ROUTES.has(rawRoute) ? rawRoute : (validMeta?.route || null);
      if (validMeta || safeRoute) {
        guideAction = {
          route: safeRoute,
          targetId: validMeta ? validMeta.targetId : null,
          spotlightTitle: sanitizeCoachingText(parsed.guideAction.spotlightTitle || validMeta?.title || "Here it is"),
          spotlightBody: sanitizeCoachingText(parsed.guideAction.spotlightBody || validMeta?.desc || "")
        };
      }
    }

    if (outMode === "guide" && !guideAction) {
      const g = buildDeterministicGuideAction(cleanMsg, userRole);
      if (g) {
        guideAction = {
          route: g.route,
          targetId: g.targetId,
          spotlightTitle: g.spotlightTitle,
          spotlightBody: g.spotlightBody
        };
      }
    }

    const followUpChips = Array.isArray(parsed.followUpChips)
      ? parsed.followUpChips.map((c) => sanitizeCoachingText(c)).filter(Boolean).slice(0, 3)
      : [];

    return {
      aiMode: "live-gemini",
      mode: outMode,
      reply: sanitizeCoachingText(parsed.reply),
      whiteboard,
      guideAction,
      followUpChips
    };
  } catch {
    if (resolvedMode === "guide") {
      const g = buildDeterministicGuideAction(cleanMsg, userRole);
      return {
        aiMode: "fallback-error",
        mode: "guide",
        reply: g?.reply || "Tell me which screen or tool you want—Playbook sharing, Film upload, Coach Board voice notes, or Team Comms—and I'll highlight it for you.",
        whiteboard: null,
        guideAction: g ? { route: g.route, targetId: g.targetId, spotlightTitle: g.spotlightTitle, spotlightBody: g.spotlightBody } : null,
        followUpChips: ["Where do I add game film?", "How do I share a playbook?", "Open Team Comms"]
      };
    }
    return {
      aiMode: "fallback-error",
      ...buildDeterministicCoachFallback(cleanMsg, currentPlay, maxField)
    };
  }
}

/**
 * Transcribes a recorded voice question or command (native iOS/iPadOS or fallback browsers)
 * with water-polo terminology accuracy ("4-2", "6-on-5", "X5", "2M").
 */
export async function transcribeAudioWithGemini({
  apiKey,
  fallbackApiKey = "",
  model,
  projectId,
  audioBase64,
  mimeType = "audio/mp4"
}) {
  const b64 = String(audioBase64 || "").trim().replace(/^data:[^,]+,/, "");
  if (!b64) {
    throw new Error("Audio recording was empty.");
  }
  const apiKeys = resolveGeminiApiKeyCandidates(apiKey, fallbackApiKey);
  if (!apiKeys.length) {
    throw new Error("Voice transcription service key is not configured.");
  }
  const cleanMime = String(mimeType || "audio/mp4").split(";")[0].trim() || "audio/mp4";
  const { data } = await callGeminiGenerateContent({
    apiKey: apiKeys,
    model: model || "gemini-3.5-flash-lite",
    tier: "LITE_WORKHORSE",
    projectId,
    timeoutMs: 12000,
    payload: {
      contents: [
        {
          role: "user",
          parts: [
            {
              inlineData: {
                mimeType: cleanMime,
                data: b64
              }
            },
            {
              text: "Transcribe this water polo coach or player's spoken question or app navigation command verbatim. Preserve water polo terms cleanly (4-2, 3-3, 6-on-5, 2M, 5M, X1..X6, #1..#6, M-drop, skip pass, goal). Output ONLY the plain transcript text with no quotes or commentary."
            }
          ]
        }
      ],
      generationConfig: { temperature: 0.1, maxOutputTokens: 256 }
    }
  });
  const text = String(data?.candidates?.[0]?.content?.parts?.[0]?.text || "").trim();
  return {
    transcript: sanitizeCoachingText(text)
  };
}
