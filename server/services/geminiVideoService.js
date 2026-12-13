/**
 * Automated Multimodal Gemini Video Analysis Service (Dec 2026 Active Models).
 *
 * Uses current active Gemini models (Gemini 2.5 Pro/Flash are EOL):
 *   - gemini-3.8-flash       (Default GA multimodal + Agentic Video Understanding)
 *   - gemini-4-hydrogen      (Gemini 4 fast everyday multimodal with free tier)
 *   - gemini-4-neon          (Gemini 4 fast high-volume synthesis)
 *   - gemini-4-carbon        (Gemini 4 top tactical reasoning)
 *   - gemini-3.5-flash-lite  (Lowest-cost high-volume multimodal)
 *
 * Passes public YouTube URLs directly via native `fileData.fileUri`—no CLI or manual
 * video download required.
 */

export const SUPPORTED_GEMINI_MODELS = [
  { id: "gemini-3.8-flash", label: "Gemini 3.8 Flash (Recommended — GA Multimodal Video)", tier: "GA" },
  { id: "gemini-4-hydrogen", label: "Gemini 4 Hydrogen (Fast Multimodal · Free Tier)", tier: "Gemini 4" },
  { id: "gemini-4-neon", label: "Gemini 4 Neon (High-Speed Tactical Synthesis)", tier: "Gemini 4" },
  { id: "gemini-4-carbon", label: "Gemini 4 Carbon (Deepest Tactical Reasoning)", tier: "Gemini 4" },
  { id: "gemini-3.5-flash-lite", label: "Gemini 3.5 Flash-Lite (Lowest Cost Batch Scan)", tier: "Flash-Lite" }
];

export const DEFAULT_GEMINI_MODEL = process.env.GEMINI_DEFAULT_MODEL || "gemini-3.8-flash";

function buildIngestionPrompt(videoTitle, options) {
  const count = Math.max(1, Math.min(25, Number(options.maxDrills) || 10));
  const side = options.side === "offense" || options.side === "defense" ? options.side : "both";
  const avoidTs = Array.isArray(options.existingTimestamps) && options.existingTimestamps.length
    ? `\nIMPORTANT: Avoid duplicating plays within ±8 seconds of these already-extracted timestamps: [${options.existingTimestamps.map(t => Number(t).toFixed(1) + "s").join(", ")}]. Find NEW moments across other parts of the match.`
    : "";

  const sideInstruction = side === "offense"
    ? `Extract ALL ${count} drills from the OFFENSIVE decision-making perspective ("side": "offense") — prioritizing normal 6-on-6 front-court possessions (escaping heavy press to find an open outlet/V-cut, reading M-drops & wing crashes, wet center entries, backdoor/cross drives, 2m kick-outs), transition counters, AND 6-on-5 powerplays.`
    : side === "defense"
      ? `Extract ALL ${count} drills from the DEFENSIVE decision-making perspective ("side": "defense") — prioritizing 6-on-6 front-court defense (press traps, M-drop & 2m center help timing, fronting with back-side lob help, drive switches, goalie reads), transition defense, AND 5-on-6 man-down rotations.`
      : `Extract a BALANCED MIX of approximately HALF OFFENSE ("side": "offense") and HALF DEFENSE ("side": "defense") drills across the ${count} total plays — covering normal 6-on-6 front-court offense & defense (heavy press escapes where a pressed ball carrier must find the open teammate, M-drops, crashes, center seals, drives, press traps, defensive switches), transition counters, AND 6-on-5 / 5-on-6 special teams (do NOT limit plays to 6-on-5).`;

  return `
You are an Olympic and NCAA Division I water polo video analyst building comprehensive, full-game "Pause-and-Predict" (Temporal Occlusion) IQ training drills from match film.

Analyze this ENTIRE water polo video ("${videoTitle}") and extract ${count} distinct, high-value "Pause-and-Predict" drills spread EVENLY across the full timeline of the video (early, middle, and late game / across all quarters shown — do NOT cluster all clips at the start).${avoidTs}

${sideInstruction}

For EACH drill:
1. Identify the exact timestamp in seconds ("filmFreezeSec") RIGHT AS the ball reaches the key decision player OR right as the offensive/defensive rotation trigger occurs.
2. Set "revealEndSec" = filmFreezeSec + 3.0 (exact 3.0-second reveal window).
3. Set "side" to either "offense" or "defense":
   - For "offense" drills:
     * "question": "Where is the open pass or shot, and what is the defense giving up?"
     * "correctTargetId" and "targetOptions" MUST use offensive cap IDs from ["O1","O2","O3","O4","O5","O6"] (Left Wing #1, Left Flat #2, Point #3, Right Flat #4, Right Wing #5, Center #6).
     * "defenseOptions" describe what defensive breakdown/gap the defense surrendered.
     * "pillar" from: "6-on-5 Powerplay", "Drop & Zone Recognition", "Center Entry & Seal", "Press Counters & Drives", "Transition & Counterattack", "Shot-Clock Crunch".
     * "templateKey" from: "6on5-weak-post", "6on5-skip-wing", "hc-mdrop", "hc-wing-crash", "hc-center-seal", "hc-backdoor-drive", "counter-3on2".
   - For "defense" drills:
     * "question": "Which defender must rotate or drop, and what offensive threat must you shut down?"
     * "correctTargetId" and "targetOptions" MUST use defensive cap IDs from ["X1","X2","X3","X4","X5","X6","GK"] (X1–X6 defenders or GK goalkeeper).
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

export function resolveGeminiApiKey(explicitKey = "") {
  return String(
    explicitKey ||
    process.env.GEMINI_RAW_API_KEY ||
    process.env.GOOGLE_AI_KEY ||
    process.env.GEMINI_API_KEY ||
    ""
  ).trim();
}

/**
 * Calls Gemini generateContent with automatic dual-surface routing for 2026 `AQ.` keys:
 *   1. Google AI Studio (generativelanguage.googleapis.com/v1beta/models/{model}:generateContent)
 *   2. Vertex AI Express / Agent Platform (aiplatform.googleapis.com/v1/publishers/google/models/{model}:generateContent)
 *   3. Project-scoped Vertex AI global endpoint if projectId is configured
 */
async function callGeminiGenerateContent({ apiKey, model, payload, projectId = "", timeoutMs = 0 }) {
  const modelsToTry = [model, "gemini-4-neon", "gemini-4-hydrogen", "gemini-3.5-flash-lite"]
    .filter((m, idx, arr) => m && arr.indexOf(m) === idx);
  const resolvedProject = String(projectId || process.env.GOOGLE_CLOUD_PROJECT || process.env.FIREBASE_PROJECT_ID || "").trim();

  const errors = [];
  for (const currentModel of modelsToTry) {
    const encodedModel = encodeURIComponent(currentModel);
    const targets = [
      {
        provider: "ai-studio",
        url: `https://generativelanguage.googleapis.com/v1beta/models/${encodedModel}:generateContent`
      },
      {
        provider: "vertex-express",
        url: `https://aiplatform.googleapis.com/v1/publishers/google/models/${encodedModel}:generateContent`
      }
    ];
    if (resolvedProject) {
      targets.push({
        provider: "vertex-project",
        url: `https://aiplatform.googleapis.com/v1/projects/${encodeURIComponent(resolvedProject)}/locations/global/publishers/google/models/${encodedModel}:generateContent`
      });
    }

    let overloaded = false;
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
            "x-goog-api-key": apiKey
          },
          body: JSON.stringify(payload),
          ...(controller ? { signal: controller.signal } : {})
        });
      } catch (netErr) {
        errors.push(`${currentModel}/${target.provider}: ${netErr.message}`);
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
        return { data, provider: target.provider, resolvedModel: currentModel };
      }

      const errBody = await res.text();
      errors.push(`${currentModel}/${target.provider} HTTP ${res.status}: ${errBody.slice(0, 180)}`);

      if (res.status === 429 || res.status >= 500) {
        overloaded = true;
        break; // try next fallback model immediately on 429/5xx/524
      }

      const retryable = res.status === 401 || res.status === 403 || res.status === 404 ||
        (res.status === 400 && /API_KEY_INVALID|API_KEY_SERVICE_BLOCKED|API key not valid/i.test(errBody));
      if (!retryable) {
        throw new Error(`Tactical AI request failed (HTTP ${res.status}): ${sanitizeCoachingText(errBody.slice(0, 240))}`);
      }
    }
    if (!overloaded) break;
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
  const apiKey = resolveGeminiApiKey(options.apiKey);
  const model = options.model || DEFAULT_GEMINI_MODEL;

  if (!apiKey) {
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
    apiKey,
    model,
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

export async function gradeRationaleWithGemini({ apiKey, model, drill, selectedTarget, selectedDefense, rationale, reactionMs, projectId }) {
  const key = resolveGeminiApiKey(apiKey);
  const targetModel = model || DEFAULT_GEMINI_MODEL;
  if (!key) return null;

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
    apiKey: key,
    model: targetModel,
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

function buildVerified2DFromPlayMeta(kf) {
  const form = String(kf.formation || "").toLowerCase();
  const def = String(kf.defenseScheme || "").toLowerCase();
  const carrier = String(kf.ballHolder || "O3").toUpperCase();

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
  const validCarrier = offense.some(p => p.id === carrier) ? carrier : offense[0].id;
  return { offense, defense, ballHolder: validCarrier };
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

function normalizeQuarterLabel(rawQuarter, tSec, totalDur) {
  const q = String(rawQuarter || "").toUpperCase().trim();
  const valid = ["Q1", "Q2", "Q3", "Q4"].includes(q) ? q : null;
  if (!totalDur || totalDur < 300) return valid || "Q1";
  const frac = Math.max(0, Math.min(0.999, Number(tSec || 0) / totalDur));
  const estIdx = Math.min(3, Math.floor(frac * 4)); // 0=Q1, 1=Q2, 2=Q3, 3=Q4
  const estQ = `Q${estIdx + 1}`;
  if (!valid) return estQ;
  const qIdx = Number(valid.slice(1)) - 1;
  // Respect broadcast scoreboards, but fix obvious silent-game drift (off by >=2 quarters, or Q3 in first 35% / Q1 in last 40%)
  if (Math.abs(qIdx - estIdx) >= 2) return estQ;
  if (qIdx >= 2 && frac < 0.36) return estQ;
  if (qIdx === 0 && frac > 0.42) return estQ;
  return valid;
}

export async function extractTacticalGameTimeline(video, options = {}) {
  const apiKey = resolveGeminiApiKey(options.apiKey);
  const model = options.model || DEFAULT_GEMINI_MODEL;
  const depth = options.depth === "quick" ? "quick" : "full";

  if (!apiKey) {
    if (options.allowDemo) return buildDemoTacticalTimeline(video);
    throw new Error("GEMINI_API_KEY is not configured. Add your Gemini API key in Settings or .env to extract a live Tactical Game View from YouTube.");
  }

  const isRealYouTubeId = video.videoId && /^[a-zA-Z0-9_-]{11}$/.test(video.videoId);
  if (!isRealYouTubeId) {
    throw new Error(`Invalid YouTube video ID ("${video.videoId}").`);
  }

  async function extractSingleWindow({ label, quarterTag, focusInstructions, count, startOffset, endOffset }) {
    const prompt = `
You are an Olympic water polo video analyst logging ONLY VISUALLY CONFIRMED key plays in "${video.title}".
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
      fileData: { fileUri: video.youtubeUrl, mimeType: "video/*" },
      videoMetadata: {
        fps: 1.0,
        ...(startOffset ? { startOffset } : {}),
        ...(endOffset ? { endOffset } : {})
      }
    };

    const res = await callGeminiGenerateContent({
      apiKey,
      model,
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

        const geo = buildVerified2DFromPlayMeta(kf);
        return {
          playStartSec: roundedStart,
          outcomeSec: roundedOutcome,
          tSec: roundedStart,
          clipDurationSec,
          extractionVersion: 2,
          quarter: String(kf.quarter || quarterTag || "Q1").toUpperCase(),
          outcome: String(kf.outcome || "Key Play"),
          formation: String(kf.formation || "6-on-6 Half-Court"),
          defenseScheme: String(kf.defenseScheme || "Half-Court Defense"),
          ballHolder: geo.ballHolder,
          callout: String(kf.callout || ""),
          offense: geo.offense,
          defense: geo.defense
        };
      })
      .filter(f => f.callout && !isNonActionPlay(f));
    return { provider: res.provider || "gemini-api", frames };
  }

  let provider = "gemini-api";
  try {
    let allFrames = [];
    const totalDur = Number(video.durationSec) > 60 ? Number(video.durationSec) : 4800;
    if (depth === "full") {
      // Tighten chunking to ~6-10 min visual windows so Gemini observes live play starts cleanly
      const numChunks = totalDur <= 900 ? 2 : totalDur <= 1800 ? 4 : 6;
      const chunkLen = Math.ceil(totalDur / numChunks);
      const qTags = ["Q1", "Q2", "Q3", "Q4"];
      const windows = Array.from({ length: numChunks }, (_, i) => {
        const s = i * chunkLen;
        const e = Math.min(totalDur, (i + 1) * chunkLen);
        const defaultQ = qTags[Math.min(3, Math.floor((i / numChunks) * 4))];
        return {
          label: `${Math.floor(s / 60)}-${Math.floor(e / 60)}m`,
          quarterTag: defaultQ,
          count: 14,
          startOffset: `${s}s`,
          endOffset: `${e}s`,
          focusInstructions: `Log ONLY visually confirmed plays strictly within this clip window (${s}s to ${e}s of the full game, duration ${Math.max(1, e - s)}s). Do NOT invent plays to fill a quota. Report relative "playStartRelSec" and "outcomeRelSec" in seconds from the start of THIS clip (0 to ${Math.max(1, e - s)}s). Default quarter label for this window is ${defaultQ} unless a visible scoreboard clearly shows another quarter.`
        };
      });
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
        quarterTag: "Q1",
        count: maxFrames,
        focusInstructions: "Spread evenly across the active gameplay of the entire video, tagging each play with its actual quarter (Q1, Q2, Q3, or Q4) and visual playStartRelSec / outcomeRelSec."
      });
      provider = single.provider || provider;
      allFrames = single.frames;
    }

    // Sort chronologically, clamp to real video duration, drop non-action, normalize quarters, & deduplicate within 6s on outcomeSec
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
          extractionVersion: 2,
          quarter: normalizeQuarterLabel(kf.quarter, clampedStart, Number(video.durationSec) || 0)
        };
      })
      .sort((a, b) => a.tSec - b.tSec);
    const keyframes = [];
    for (const kf of allFrames) {
      const kfOut = Number(kf.outcomeSec ?? kf.tSec ?? 0);
      const isDup = keyframes.some(prev => {
        const prevOut = Number(prev.outcomeSec ?? prev.tSec ?? 0);
        return Math.abs(kfOut - prevOut) < 6;
      });
      if (!isDup) {
        keyframes.push(kf);
      }
    }

    if (!keyframes.length) {
      throw new Error(`Gemini (${model}) did not return valid tactical keyframes for "${video.title}".`);
    }

    return {
      videoId: video.videoId,
      youtubeUrl: video.youtubeUrl,
      title: video.title,
      durationSec: Number(video.durationSec) || null,
      depth,
      aiMode: "live-gemini",
      aiProvider: provider,
      modelUsed: model,
      keyframes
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

/**
 * Pass-2 HD Play Recognition -> Clean Animated 2D Whiteboard Representation:
 * Inspects a full 36-second lookback window ([anchorSec - 32s, anchorSec + 4s]) at fps: 1.5 (~54 crisp frames)
 * to accurately recognize the TRUE visual play start, outcome timestamp, formation, defense scheme,
 * cap colors, and exact pass/drive/shot sequence, then renders it as a clean 2D whiteboard play.
 */
export async function deepAnalyzePlayClip(video, { tSec, outcomeSec, playStartSec, apiKey = "", projectId = "", model = DEFAULT_GEMINI_MODEL } = {}) {
  const key = resolveGeminiApiKey(apiKey);
  if (!key) throw new Error("GEMINI_API_KEY is not configured.");
  const anchorSec = Number.isFinite(Number(outcomeSec)) && Number(outcomeSec) > 0
    ? Number(outcomeSec)
    : (Number.isFinite(Number(playStartSec)) && Number(playStartSec) >= 0
      ? Number(playStartSec) + 14
      : Math.max(4, Number(tSec) || 10));
  const startSec = Math.max(0, Math.floor(anchorSec - 32));
  const endSec = Math.ceil(anchorSec + 4);
  const defaultPlayStartExample = Math.max(startSec, Math.round(anchorSec - 14));
  const defaultOutcomeExample = Math.min(endSec, Math.max(defaultPlayStartExample + 3, Math.round(anchorSec)));

  const prompt = `
You are an Olympic water polo video analyst converting a full 36-second possession window (${startSec}s to ${endSec}s) of "${video.title}" into a CLEAN, ACCURATE 2D tactical whiteboard play.

VISUAL-FIRST TIMING RULE (CRITICAL):
- IGNORE broadcast announcer timing — announcers react 2-6 seconds after the shot or whistle.
- Watch the visual frames from start to finish and ground every pass, drive, cap color, and timestamp in what you actually SEE.
- Return BOTH exact absolute timestamps (strictly ${startSec} <= playStartSec < outcomeSec <= ${endSec}):
  * "playStartSec": exact absolute second within [${startSec}, ${endSec}] when the live attacking possession visibly starts (crossing half-pool, front-court setup, counterattack launch, or 6-on-5 restart).
  * "outcomeSec": exact absolute second within [${startSec}, ${endSec}] when the goal/save/exclusion/penalty whistle visibly occurs.

Watch ALL frames of this 36-second possession window carefully (do NOT guess):
1. IMPORTANT FOR 5m PENALTIES: If a 5m penalty shot occurs in this clip, DO NOT diagram the static 1-on-GK penalty shot. Instead, diagram the LIVE PLAY RIGHT BEFORE THE WHISTLE that DREW the 5m penalty (e.g., 2m center inside-water seal + wet entry, backdoor wing drive beating a press, or counterattack foul from behind), label verifiedOutcome "5m Penalty Drawn -> Goal" (or "Save"), and explain BOTH how offense created the penalty and what the defender did wrong!
2. IMPORTANT FOR 6-ON-5 EXCLUSIONS: If an exclusion is drawn in this clip, explain HOW it was drawn (e.g., hole set sealing inside water / bad hole-D positioning, wing beating a press inside, or counter foul) AND show the sequence of steps!
3. Identify the TRUE live formation ("6-on-5 4-2", "6-on-5 3-3", "6-on-6 Half-Court", "Transition 3-on-2", "Transition 2-on-1", or "7-on-6") and TRUE defense scheme (only say "Deep M-Drop", "2-4 Drop", or "3-Drop" if clearly visible; otherwise say "Full Press", "Half-Court Defense", "5-Man Box", or "Transition Recovery").
4. SPATIAL ORIENTATION RULE (CRITICAL FOR LEFT vs RIGHT ACCURACY): First determine which cage on screen offense is attacking ("left-cage" or "right-cage"). From the ATTACKING OFFENSE'S perspective facing the cage:
   - If attacking the LEFT cage on screen: Left Wing (O1) / Left Flat (O2) are on the FAR side of the pool (top of frame), and Right Wing (O5) / Right Flat (O4) are on the NEAR side (bottom of frame).
   - If attacking the RIGHT cage on screen: Left Wing (O1) / Left Flat (O2) are on the NEAR side (bottom of frame), and Right Wing (O5) / Right Flat (O4) are on the FAR side (top of frame).
   Use this orientation to assign exact USA cap positions (6-on-6: 1=L Wing, 2=L Flat, 3=Point, 4=R Flat, 5=R Wing, 6=2m Center; 6-on-5 4-2: 1=L Wing, 2=L Post, 3=R Post, 4=L Flat, 5=R Flat, 6=R Wing).
5. Identify the FULL tactical sequence of passes, drives, defensive shifts, and shots using as many beats/steps as needed (typically 4 to 10 beats — do NOT cram everything into 3-4 steps!).

Return STRICT JSON (no markdown fences):
{
  "attackDirection": "left-cage | right-cage",
  "playStartSec": ${defaultPlayStartExample},
  "outcomeSec": ${defaultOutcomeExample},
  "verifiedFormation": "6-on-5 4-2 | 6-on-5 3-3 | 6-on-6 Half-Court | Transition 3-on-2 | Transition 2-on-1 | 7-on-6",
  "verifiedDefenseScheme": "Full Press | Deep M-Drop | 2-4 Drop | 3-Drop | 5-Man Box | Half-Court Defense | Transition Recovery",
  "verifiedOutcome": "Goal | 5m Penalty Drawn -> Goal | 5m Penalty Drawn -> Save | Exclusion Drawn (6-on-5) | 6-on-5 Goal | 6-on-5 Stop | Save / Block | Steal / Counter | Key Play",
  "offenseCapColor": "white | dark",
  "ballHolder": "O1 | O2 | O3 | O4 | O5 | O6",
  "verifiedCallout": "1-2 accurate coaching sentences describing what happened (for penalties, explain how offense drew the 5m and what defense did wrong).",
  "confidence": "high | medium | low",
  "playSequence": [
    { "beat": 1, "kind": "pass | move | shot", "from": "O4", "to": "O5 | GOAL", "passType": "dry | wet | skip | lob | shot" }
  ]
}
`.trim();

  const res = await callGeminiGenerateContent({
    apiKey: key,
    model,
    projectId,
    payload: {
      contents: [
        {
          role: "user",
          parts: [
            {
              fileData: { fileUri: video.youtubeUrl, mimeType: "video/*" },
              videoMetadata: { startOffset: `${startSec}s`, endOffset: `${endSec}s`, fps: 1.5 }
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

  const rawText = (res.data?.candidates?.[0]?.content?.parts?.[0]?.text || "")
    .replace(/```json|```/g, "")
    .trim();
  if (!rawText) throw new Error("Gemini returned an empty Pass-2 HD analysis.");
  const parsed = JSON.parse(rawText);

  // Build crisp, geometrically verified whiteboard formation + animated actions from recognized sequence!
  const geo = buildVerified2DFromPlayMeta({
    formation: parsed.verifiedFormation,
    defenseScheme: parsed.verifiedDefenseScheme,
    ballHolder: parsed.ballHolder
  });

  const actions = (Array.isArray(parsed.playSequence) ? parsed.playSequence : [])
    .map((step, idx) => {
      const fromP = geo.offense.find(p => p.id === step.from) || geo.offense[0];
      const toP = step.to === "GOAL"
        ? { x: 50, y: 6.5 }
        : geo.offense.find(p => p.id === step.to);
      if (!fromP || !toP) return null;
      return {
        id: `hd-${idx + 1}`,
        beat: Number(step.beat || idx + 1),
        kind: step.to === "GOAL" || step.kind === "shot" ? "shot" : step.kind === "move" ? "move" : "pass",
        actorId: fromP.id,
        toId: step.to === "GOAL" ? "GOAL" : (toP.id || null),
        passType: step.passType || (step.to === "GOAL" ? "shot" : "dry"),
        points: [{ x: fromP.x, y: fromP.y }, { x: toP.x, y: toP.y }]
      };
    })
    .filter(Boolean);

  const rawPlayStart = Number(parsed.playStartSec ?? parsed.correctedStartSec);
  const maxAllowedPlayStart = Math.max(startSec, endSec - 3);
  const fallbackPlayStart = Math.min(maxAllowedPlayStart, Math.max(startSec, Math.round(anchorSec - 14)));
  const validPlayStart =
    Number.isFinite(rawPlayStart) && rawPlayStart >= startSec && rawPlayStart <= maxAllowedPlayStart
      ? Math.round(rawPlayStart)
      : fallbackPlayStart;

  const rawOutcome = Number(parsed.outcomeSec);
  const minAllowedOutcome = Math.min(endSec, validPlayStart + 3);
  const fallbackOutcome = Math.min(endSec, Math.max(minAllowedOutcome, Math.round(anchorSec)));
  const validOutcome =
    Number.isFinite(rawOutcome) && rawOutcome >= minAllowedOutcome && rawOutcome <= endSec
      ? Math.round(rawOutcome)
      : fallbackOutcome;

  return {
    playStartSec: validPlayStart,
    outcomeSec: validOutcome,
    tSec: validPlayStart,
    clipDurationSec: Math.max(6, Math.min(35, validOutcome - validPlayStart + 3)),
    originalTSec: anchorSec,
    clipWindow: `${startSec}s-${endSec}s`,
    formation: String(parsed.verifiedFormation || "6-on-6 Half-Court"),
    defenseScheme: String(parsed.verifiedDefenseScheme || "Half-Court Defense"),
    outcome: String(parsed.verifiedOutcome || "Key Play"),
    offenseCapColor: String(parsed.offenseCapColor || "unknown"),
    callout: String(parsed.verifiedCallout || ""),
    confidence: String(parsed.confidence || "medium"),
    ballHolder: geo.ballHolder,
    offense: geo.offense,
    defense: geo.defense,
    actions,
    hdVerified: true,
    extractionVersion: 2,
    modelUsed: model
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

function defaultCapsForFormation(formation = "6-on-5") {
  const f = String(formation || "").toLowerCase();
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
        return {
          id: String(a.id || `act-${idx + 1}`),
          beat,
          kind,
          isOption,
          actorId,
          toId,
          passType: a.passType ? String(a.passType) : kind === "shot" ? "shot" : kind === "pass" ? "dry" : null,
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

function describeStrokeIntent(color = "") {
  const c = String(color || "").toLowerCase();
  if (/facc15|ffd43b|ffc400|f59e0b|yellow|gold/.test(c)) return "ball pass or shot";
  if (/ef4444|ff5d5d|e11d2e|dc2626|red/.test(c)) return "defensive rotation or block";
  if (/22d3ee|38bdf8|38d6f5|00d4ff|0077c8|cyan|blue/.test(c)) return "player swim or drive";
  return "tactical movement or read";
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

/**
 * Converts a Coach's real-time marker strokes and/or PNG whiteboard sketch
 * into a formalized, multi-step animated play matching /api/coach/text-to-play output.
 */
export async function convertSketchImageToPlay({
  apiKey,
  model = DEFAULT_GEMINI_MODEL,
  projectId = "",
  imageBase64 = "",
  strokes = [],
  formation = "6-on-5 (4-2)",
  title = "Timeout Play",
  players = [],
  offense = [],
  defense = []
}) {
  const key = resolveGeminiApiKey(apiKey);
  const cleanB64 = String(imageBase64 || "").replace(/^data:image\/\w+;base64,/, "").trim();
  const cleanStrokes = (Array.isArray(strokes) ? strokes : [])
    .map((st, idx) => {
      const rawPts = Array.isArray(st?.points) ? st.points : Array.isArray(st?.pts) ? st.pts : [];
      const pts = rawPts
        .filter(pt => pt && Number.isFinite(Number(pt.x)) && Number.isFinite(Number(pt.y)))
        .map(pt => ({ x: clampCoordX(pt.x, 50), y: clampCoordY(pt.y, 34) }));
      if (pts.length < 2) return null;
      return { idx: idx + 1, color: String(st?.color || "#38D6F5"), pts };
    })
    .filter(Boolean);

  if (!cleanB64 && cleanStrokes.length === 0) {
    throw new Error("Draw at least one marker stroke on the pool before converting.");
  }

  // Merge provided players/offense/defense, falling back to preset formation caps if blank
  const normBase = normalizeCoachPlayForAI({ formation, title, players, offense, defense });
  const defaults = defaultCapsForFormation(formation);
  const baseOffense = normBase.offense.length ? normBase.offense : defaults.offense;
  const baseDefense = normBase.defense.length ? normBase.defense : defaults.defense;
  const allCaps = [...baseOffense, ...baseDefense];

  const findNearestCap = (pt, maxDist = 14) => {
    let best = null;
    let bestD = maxDist;
    for (const c of allCaps) {
      const d = Math.hypot(c.x - pt.x, c.y - pt.y);
      if (d < bestD) { bestD = d; best = c; }
    }
    return best;
  };

  const buildDeterministicFromStrokes = () => {
    const detActions = cleanStrokes.map((st, idx) => {
      const startPt = st.pts[0];
      const endPt = st.pts[st.pts.length - 1];
      const startCap = findNearestCap(startPt, 16) || baseOffense[0] || { id: "O1", x: startPt.x, y: startPt.y };
      const endGoal = endPt.x >= 34 && endPt.x <= 66 && endPt.y <= 14;
      const endCap = endGoal ? null : findNearestCap(endPt, 14);
      const intent = describeStrokeIntent(st.color);
      const isPassColor = intent.includes("pass");
      const kind = endGoal && isPassColor ? "shot" : isPassColor ? "pass" : "move";
      return {
        id: `sk-${Date.now()}-${idx}`,
        beat: idx + 1,
        kind,
        actorId: startCap.id,
        toId: kind === "shot" ? "GOAL" : kind === "pass" && endCap && endCap.id !== startCap.id ? endCap.id : null,
        passType: kind === "shot" ? "shot" : kind === "pass" ? "dry" : null,
        points: st.pts
      };
    });
    const firstBall = detActions.find(a => a.kind === "pass" || a.kind === "shot")?.actorId || baseOffense[0]?.id || "O1";
    return {
      aiMode: "stroke-geometry",
      title: sanitizeCoachingText(title || `Timeout Play (${formation})`),
      side: /5-on-6|5v6|def/i.test(formation) ? "defense" : "offense",
      category: /6-on-5|6v5|4-2|3-3/.test(formation) ? "6-on-5" : /counter/.test(formation.toLowerCase()) ? "transition" : "half-court",
      formation: String(formation || "6-on-5"),
      shotClock: 18,
      initialBallHolder: firstBall,
      offense: baseOffense,
      defense: baseDefense,
      actions: detActions,
      coachingNote: "Converted marker paths directly onto the board. Scrub steps to verify timing and pass types.",
      branchingReads: []
    };
  };

  if (!key) {
    if (cleanStrokes.length > 0) return buildDeterministicFromStrokes();
    throw new Error("Tactical AI service is not configured for image-only sketches.");
  }

  const strokeDescriptions = cleanStrokes.map(st => {
    const startPt = st.pts[0];
    const endPt = st.pts[st.pts.length - 1];
    const startCap = findNearestCap(startPt);
    const endGoal = endPt.x >= 34 && endPt.x <= 66 && endPt.y <= 14;
    const endCap = endGoal ? null : findNearestCap(endPt);
    const sampleStep = Math.max(1, Math.floor((st.pts.length - 1) / 4));
    const sampled = st.pts.filter((_, i) => i === 0 || i === st.pts.length - 1 || i % sampleStep === 0).slice(0, 6);
    return `Stroke ${st.idx} (color=${st.color}, likely=${describeStrokeIntent(st.color)}): start (${startPt.x}, ${startPt.y})${startCap ? ` near ${startCap.id}` : ""} -> end (${endPt.x}, ${endPt.y})${endGoal ? " AT GOAL" : endCap ? ` near ${endCap.id}` : ""}; waypoints=${JSON.stringify(sampled)}`;
  });

  const prompt = `
You are an Olympic water polo coach & tactical animator.
Convert this coach's timeout sketch (formation: ${formation}, title: "${title}") into a clean, multi-step animated play on our 2D pool coordinate system (x: 0..100 left-to-right, y: 0..68 top-to-bottom, goal center at x=50, y=6.5, 2m line at y=15.5, 5m line at y=34, 6m line at y=40).

Current caps on board:
Offense: ${JSON.stringify(baseOffense)}
Defense: ${JSON.stringify(baseDefense)}

${strokeDescriptions.length ? `Drawn marker polylines in drawing order:\n${strokeDescriptions.join("\n")}\n` : ""}
Color & stroke rules:
- Cyan/blue strokes = player swim/drive paths ("move")
- Yellow/gold strokes = ball passes ("pass" with dry/wet/skip/lob) or shots onto goal ("shot", toId="GOAL")
- Red strokes = defensive shifts/rotations/blocks ("move")
- White/dark strokes = infer move, pass, or shot from nearest starting cap and ending target/goal.
- Keep existing cap IDs (O1..O7, X1..X6) consistent between offense/defense and actions.
- Group simultaneous actions on the same beat (1..N) and sequential actions on subsequent beats.

Return STRICT JSON (no markdown fences):
{
  "title": "Concise tactical play name",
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
      apiKey: key,
      model,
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
    const outOff = sanitizePlayerList(parsed?.offense, "O", 1) || baseOffense;
    const outDef = sanitizePlayerList(parsed?.defense, "X", 0) || baseDefense;
    const outCaps = new Map([...outOff, ...outDef].map(p => [p.id, p]));

    const actions = (Array.isArray(parsed?.actions) ? parsed.actions : [])
      .map((a, idx) => {
        const kind = ["move", "pass", "shot"].includes(a?.kind) ? a.kind : "move";
        const actorId = String(a?.actorId || outOff[0]?.id || "O1");
        const toId = a?.toId ? String(a.toId) : (kind === "shot" ? "GOAL" : null);
        const startCap = outCaps.get(actorId);
        const endCap = toId && toId !== "GOAL" ? outCaps.get(toId) : null;
        let pts = Array.isArray(a?.points) && a.points.length >= 2
          ? a.points.map(pt => ({ x: clampCoordX(pt.x, 50), y: clampCoordY(pt.y, 28) }))
          : null;
        if (!pts && startCap) {
          pts = [
            { x: startCap.x, y: startCap.y },
            toId === "GOAL" ? { x: 50, y: 6.5 } : endCap ? { x: endCap.x, y: endCap.y } : { x: startCap.x, y: startCap.y }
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

    return {
      aiMode: "live-gemini",
      title: sanitizeCoachingText(parsed?.title || title) || "Timeout Play",
      side: parsed?.side === "defense" ? "defense" : "offense",
      category: String(parsed?.category || "half-court"),
      formation: String(parsed?.formation || formation),
      shotClock: Math.max(4, Math.min(30, Math.round(Number(parsed?.shotClock) || 18))),
      initialBallHolder: String(parsed?.initialBallHolder || outOff[0]?.id || "O1"),
      offense: outOff,
      defense: outDef,
      actions,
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
export async function reviewWhiteboardPlayWithGemini({ apiKey, model, projectId, play }) {
  const key = resolveGeminiApiKey(apiKey);
  const targetModel = model || DEFAULT_GEMINI_MODEL;
  const norm = normalizeCoachPlayForAI(play);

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

  if (!key) {
    return buildFallbackReview();
  }

  const prompt = `
You are an Olympic & NCAA Division I water polo head coach reviewing a play a coach drew on a tactical tablet board.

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
      apiKey: key,
      model: targetModel,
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
export async function explainPlayWithGemini({ apiKey, model, projectId, play }) {
  const key = resolveGeminiApiKey(apiKey);
  const targetModel = model || DEFAULT_GEMINI_MODEL;
  const norm = normalizeCoachPlayForAI(play);

  const beats = [...new Set(norm.actions.map(a => a.beat))].sort((a, b) => a - b);
  const stepNums = beats.length ? beats : [1];

  const fallbackSteps = stepNums.map((b, idx) => {
    const acts = norm.actions.filter(a => a.beat === b);
    const summary = acts.map(a => {
      if (a.kind === "shot" || a.toId === "GOAL") return `${a.actorId} elevates and shoots at the goal`;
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

  if (!key) return fallbackPayload;

  const prompt = `
You are an Olympic & NCAA Division I water polo head coach writing concise tactical step-by-step reasoning for a play.

Play:
- Title: "${norm.title}"
- Formation: ${norm.formation} (${norm.side}, ${norm.category})
- Initial Ball Holder: ${norm.initialBallHolder}
- Offense: ${JSON.stringify(norm.offense)}
- Defense: ${JSON.stringify(norm.defense)}
- Actions by step: ${JSON.stringify(norm.actions.map(a => ({ step: a.beat, kind: a.isOption ? "optionB" : a.kind, actorId: a.actorId, toId: a.toId, passType: a.passType, from: a.points?.[0], to: a.points?.[a.points.length - 1] })))}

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
      apiKey: key,
      model: targetModel,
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

/**
 * Generates per-step Spotlight instructions ({ index, job, why }) for a single cap in a play.
 */
export async function spotlightCapInPlayWithGemini({ apiKey, model, projectId, play, capId }) {
  const key = resolveGeminiApiKey(apiKey);
  const targetModel = model || DEFAULT_GEMINI_MODEL;
  const norm = normalizeCoachPlayForAI(play);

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
          job = `Elevate on strong eggbeater and shoot cleanly toward the open corner.`;
          why = `The prior rotation has pulled the help defender and goalie off your shooting angle.`;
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

  if (!key) return buildFallbackSpotlight();

  const prompt = `
You are an Olympic water polo coach briefing a single player (${resolvedId}, ${isDefense ? "defense" : "offense"}) on their exact role in every step of a play.

Play:
- Title: "${norm.title}"
- Formation: ${norm.formation}
- Initial Ball Holder: ${norm.initialBallHolder}
- Target Cap: ${resolvedId} (starts at x=${foundCap.x}, y=${foundCap.y})
- Offense: ${JSON.stringify(norm.offense)}
- Defense: ${JSON.stringify(norm.defense)}
- Actions: ${JSON.stringify(norm.actions.map(a => ({ step: a.beat, kind: a.isOption ? "optionB" : a.kind, actorId: a.actorId, toId: a.toId, passType: a.passType })))}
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
      apiKey: key,
      model: targetModel,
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
export async function sliceCoachPlayToDrillsWithGemini({ apiKey, model, projectId, play }) {
  const key = resolveGeminiApiKey(apiKey);
  const targetModel = model || DEFAULT_GEMINI_MODEL;
  const norm = normalizeCoachPlayForAI(play);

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

  if (key) {
    const aiPrompt = `
You are an Olympic water polo coach turning a coach's play into a Pause-and-Predict IQ drill.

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
        apiKey: key,
        model: targetModel,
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
export async function buildWhiteboardPlayFromText({ apiKey, model, projectId, description, formation = "6-on-5" }) {
  const key = resolveGeminiApiKey(apiKey);
  const targetModel = model || DEFAULT_GEMINI_MODEL;
  const text = String(description || "").trim();
  if (!text) throw new Error("Please describe or dictate your play first.");
  if (!key) {
    throw new Error("Tactical AI service key is not configured.");
  }

  const prompt = `
You are an Olympic & NCAA Division I water polo head coach converting a coach's spoken or typed play description into an animated 2D tactical whiteboard play.

COORDINATE SYSTEM (strictly follow):
- x: 10 (left pool edge) to 90 (right pool edge). Goal center is at x=50, y=6.5.
- y: 12 (2m line) to 55 (mid-pool). 5m line is at y=30, 6m line is at y=36. (Full canvas is x: 0..100, y: 0..68.)
- Current board formation hint (use unless description specifies another): ${formation}

STANDARD USA WATER POLO NUMBERING (strictly follow):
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
  - Defense has 6 field defenders (X1..X6) in 6-on-6, or 5 defenders (X1..X5) in 6-on-5.

COACH DESCRIPTION:
"${text}"

Build a clean, realistic, multi-step animated play using as many Beats/Steps as needed to capture the full sequence accurately (typically 3 to 10 beats, up to 12). Players/defenders who move simultaneously share the same Beat number. Passes/shots happen on the Beat where they occur, with passType one of: "dry", "wet", "skip", "lob", "shot".
Ensure every cap is well-spaced (at least 6 units apart) and stays inside x: 12..88, y: 12..54.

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
  let lastErr = null;
  const attempts = [targetModel, targetModel === "gemini-4-neon" ? "gemini-3.5-flash-lite" : "gemini-4-neon"];
  for (const tryModel of attempts) {
    try {
      const { data } = await callGeminiGenerateContent({
        apiKey: key,
        model: tryModel,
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
      if (parsed) break;
    } catch (err) {
      lastErr = err;
    }
  }
  if (!parsed) {
    throw lastErr || new Error("Could not generate a valid play right now. Please try again.");
  }

  const offense = sanitizePlayerList(parsed?.offense, "O", 1);
  const defense = sanitizePlayerList(parsed?.defense, "X", 0) || [];
  if (!offense) {
    throw new Error("Play builder returned invalid player coordinates. Please try rephrasing slightly.");
  }

  const allCaps = new Map([...offense, ...defense].map(p => [p.id, p]));
  const clampPt = pt => ({
    x: Number(Math.max(10, Math.min(90, Number(pt?.x ?? 50))).toFixed(1)),
    y: Number(Math.max(6, Math.min(56, Number(pt?.y ?? 28))).toFixed(1))
  });

  const actions = (Array.isArray(parsed.actions) ? parsed.actions : [])
    .map((a, idx) => {
      const kind = ["move", "pass", "shot"].includes(a.kind) ? a.kind : "move";
      const actorId = String(a.actorId || offense[0].id);
      const toId = a.toId ? String(a.toId) : (kind === "shot" ? "GOAL" : null);
      let pts = Array.isArray(a.points) && a.points.length >= 2 ? a.points.map(clampPt) : null;
      if (!pts) {
        const fromCap = allCaps.get(actorId);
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

  return {
    aiMode: "live-gemini",
    title: sanitizeCoachingText(parsed.title || "AI Coach Play") || "AI Coach Play",
    side: parsed.side === "defense" ? "defense" : "offense",
    category: ["6-on-5", "5-on-6", "half-court", "transition"].includes(parsed.category) ? parsed.category : "half-court",
    formation: parsed.formation === "4-2" ? "4-2" : "3-3",
    shotClock: Math.max(4, Math.min(30, Math.round(Number(parsed.shotClock) || 18))),
    initialBallHolder: String(parsed.initialBallHolder || offense[0].id),
    offense,
    defense,
    actions,
    coachingNote: sanitizeCoachingText(parsed.coachingNote || ""),
    branchingReads: Array.isArray(parsed.branchingReads)
      ? parsed.branchingReads.map(sanitizeCoachingText).filter(Boolean)
      : []
  };
}
