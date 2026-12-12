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
async function callGeminiGenerateContent({ apiKey, model, payload, projectId = "" }) {
  const modelsToTry = [model, "gemini-4-hydrogen", "gemini-4-neon", "gemini-3.5-flash-lite"]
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
      try {
        res = await fetch(target.url, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": apiKey
          },
          body: JSON.stringify(payload)
        });
      } catch (netErr) {
        errors.push(`${currentModel}/${target.provider}: ${netErr.message}`);
        continue;
      }

      if (res.ok) {
        const data = await res.json();
        return { data, provider: target.provider, resolvedModel: currentModel };
      }

      const errBody = await res.text();
      errors.push(`${currentModel}/${target.provider} HTTP ${res.status}: ${errBody.slice(0, 180)}`);

      if (res.status === 503 || res.status === 429) {
        overloaded = true;
        break; // try next fallback model immediately
      }

      const retryable = res.status === 401 || res.status === 403 || res.status === 404 ||
        (res.status === 400 && /API_KEY_INVALID|API_KEY_SERVICE_BLOCKED|API key not valid/i.test(errBody));
      if (!retryable) {
        throw new Error(`Gemini API (${currentModel} via ${target.provider}) HTTP ${res.status}: ${errBody.slice(0, 300)}`);
      }
    }
    if (!overloaded) break;
  }

  throw new Error(`Gemini API (${model}) failed across surfaces — ${errors.join(" | ")}`);
}

function sanitizePlayerList(list, prefix) {
  if (!Array.isArray(list) || list.length < 3) return null;
  const cleaned = list
    .filter(p => p && typeof p === "object" && Number.isFinite(Number(p.x)) && Number.isFinite(Number(p.y)))
    .slice(0, 6)
    .map((p, i) => {
      const id = String(p.id || `${prefix}${i + 1}`);
      const num = String(p.num || (prefix === "O" ? id.replace(/^O/i, "") : id));
      return {
        id,
        num,
        x: Math.max(8, Math.min(92, Number(p.x))),
        y: Math.max(11, Math.min(60, Number(p.y)))
      };
    });
  return cleaned.length >= 3 ? cleaned : null;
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

CRITICAL GROUND-TRUTH RULE (DO NOT HALLUCINATE):
- NEVER invent, guess, or pad plays to hit a number. If you can only visually confirm 3 plays in this window, return ONLY 3 plays.
- ONLY log a play when you see concrete visual evidence in the frames:
  1. GOAL: Ball enters cage AND/OR teams swim back to half-pool for a center restart / scoreboard increments.
  2. 5m PENALTY DRAWN: Players clear outside 5m for a penalty shot -> rewind 15-28s BEFORE the penalty shot to the live play that drew the foul, label "5m Penalty Drawn -> Goal" (or "Save").
  3. EXCLUSION / 6-ON-5: A defender swims to the ejection corner/box OR offense visibly sets up 6-on-5 (4-2 or 3-3) around the 2m line. Log "Exclusion Drawn (6-on-5)" and/or "6-on-5 Goal" / "6-on-5 Stop".
  4. SAVE / COUNTER: Clear goalie block/save or breakaway counterattack with caps visibly separating down pool.
- NEVER log generic filler like "opening possession battle" or "perimeter steal" unless you clearly see the turnover and transition.
- NEVER LOG BROADCAST REPLAYS / SLOW-MOTION REPLAYS: On televised games, a goal is often re-shown in slow motion 10-45 seconds later. SKIP all slow-mo replays, alternate camera angles, and replay graphics — log ONLY the original LIVE play!
- NEVER log pre-game treading water, warm-ups, halftime breaks, or dead-ball lulls.
- ACCURACY RULE: Only label "Deep M-Drop", "2-4 Drop", or "3-Drop" if you CLEARLY see the flat/point defenders dropped deep onto 2m. Otherwise use "Half-Court Defense".

Output up to ${count} (ONLY confirmed!) chronological key plays sorted by ascending "relSec" (seconds from the START OF THIS CLIP, starting at 0 — NEVER guess absolute video time; we add the clip start offset automatically!).

Return STRICT COMPACT JSON (no markdown fences):
{
  "plays": [
    {
      "relSec": 45,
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
        fps: 0.5,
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
    const frames = rawList
      .map(kf => {
        // Deterministic offset math: prefer relSec (0..chunkDur) + offsetSec; fallback cleanly if model returned absolute tSec
        let tSec;
        if (kf.relSec !== undefined && kf.relSec !== null && Number.isFinite(Number(kf.relSec))) {
          const rel = Math.max(0, Number(kf.relSec));
          tSec = rel <= chunkDur + 20 ? offsetSec + rel : rel;
        } else {
          const raw = Math.max(0, Number(kf.tSec || 0));
          tSec = (offsetSec > 0 && raw <= chunkDur + 20) ? offsetSec + raw : raw;
        }
        const geo = buildVerified2DFromPlayMeta(kf);
        return {
          tSec,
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
      // Split any game > 25 min into 4 quarter-aligned chunks so Q1 & Q2 each get dedicated sensitivity!
      const numChunks = totalDur <= 1500 ? 2 : 4;
      const chunkLen = Math.ceil(totalDur / numChunks);
      const qTags = ["Q1", "Q2", "Q3", "Q4"];
      const windows = Array.from({ length: numChunks }, (_, i) => {
        const s = i * chunkLen;
        const e = Math.min(totalDur, (i + 1) * chunkLen);
        return {
          label: `${Math.floor(s / 60)}-${Math.floor(e / 60)}m`,
          quarterTag: qTags[Math.min(i, 3)],
          count: 14,
          startOffset: `${s}s`,
          endOffset: `${e}s`,
          focusInstructions: `Log ONLY visually confirmed plays strictly between ${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")} and ${Math.floor(e / 60)}:${String(e % 60).padStart(2, "0")} (${s}s to ${e}s). Do NOT invent plays to fill a quota. Report absolute tSec between ${s} and ${e} (NEVER > ${totalDur}). Default quarter label for this window is ${qTags[Math.min(i, 3)]} unless a visible scoreboard clearly shows another quarter.`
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
        focusInstructions: "Spread evenly across the active gameplay of the entire video, tagging each play with its actual quarter (Q1, Q2, Q3, or Q4)."
      });
      provider = single.provider || provider;
      allFrames = single.frames;
    }

    // Sort chronologically, clamp to real video duration, drop non-action, normalize quarters, & deduplicate within 4s
    const maxAllowedSec = Number(video.durationSec) > 30 ? Number(video.durationSec) - 1 : Infinity;
    allFrames = allFrames
      .filter(kf => !isNonActionPlay(kf) && kf.tSec <= maxAllowedSec + 15)
      .map(kf => {
        const clamped = Math.min(kf.tSec, maxAllowedSec);
        return {
          ...kf,
          tSec: clamped,
          quarter: normalizeQuarterLabel(kf.quarter, clamped, Number(video.durationSec) || 0)
        };
      })
      .sort((a, b) => a.tSec - b.tSec);
    const keyframes = [];
    for (const kf of allFrames) {
      const prev = keyframes[keyframes.length - 1];
      if (!prev || Math.abs(kf.tSec - prev.tSec) >= 4) {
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
 * Inspects a focused 12-second clip ([tSec - 8s, tSec + 4s]) at fps: 1.0 (~12 crisp frames)
 * to accurately recognize the TRUE formation, defense scheme, cap colors, outcome, and
 * exact pass/drive/shot sequence, then renders it as a clean, geometrically verified 2D whiteboard play.
 */
export async function deepAnalyzePlayClip(video, { tSec, apiKey = "", projectId = "", model = DEFAULT_GEMINI_MODEL } = {}) {
  const key = resolveGeminiApiKey(apiKey);
  if (!key) throw new Error("GEMINI_API_KEY is not configured.");
  const centerSec = Math.max(4, Number(tSec) || 10);
  const startSec = Math.max(0, Math.floor(centerSec - 24));
  const endSec = Math.ceil(centerSec + 6);

  const prompt = `
You are an Olympic water polo video analyst converting a full 30-second possession window (${startSec}s to ${endSec}s) of "${video.title}" into a CLEAN, ACCURATE 2D tactical whiteboard play.

Watch ALL frames of this 30-second possession window carefully (do NOT guess):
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
  "correctedStartSec": ${Math.max(startSec, centerSec - 8)},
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
              videoMetadata: { startOffset: `${startSec}s`, endOffset: `${endSec}s`, fps: 0.75 }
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

  const rawCorrected = Number(parsed.correctedStartSec);
  const snappedSec = Number.isFinite(rawCorrected) && rawCorrected >= startSec && rawCorrected <= endSec
    ? Math.round(rawCorrected)
    : centerSec;

  return {
    tSec: snappedSec,
    originalTSec: centerSec,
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
    modelUsed: model
  };
}

/**
 * Converts a Coach's real-time grease-pen whiteboard PNG sketch (base64 data URL)
 * into a formalized, multi-step animated play using Gemini Multimodal Vision!
 */
export async function convertSketchImageToPlay({ apiKey, model = DEFAULT_GEMINI_MODEL, projectId = "", imageBase64, formation = "6-on-5 (4-2)", title = "Timeout Play", players = [] }) {
  const key = resolveGeminiApiKey(apiKey);
  if (!key) throw new Error("GEMINI_API_KEY is not configured.");
  const cleanB64 = String(imageBase64 || "").replace(/^data:image\/\w+;base64,/, "").trim();
  if (!cleanB64) throw new Error("Whiteboard sketch image is required.");

  const prompt = `
You are an Olympic water polo coach & tactical animator.
Look at this coach's hand-drawn timeout whiteboard sketch (formation: ${formation}, title: "${title}").
Color legend on the sketch:
- Cyan strokes = player swim / drive paths
- Gold / Yellow strokes = ball passes, skips, lobs, or shots
- Red strokes = defensive rotations or blocks
- White strokes = coaching callouts / arrows

Convert the hand-drawn sketch into a clean, formalized multi-step animated play on our 2D pool coordinate system (x: 10..90, goal at x=50, y: 12..55). Use as many beats/steps as needed (typically 4 to 10 beats, up to 12 — do NOT artificially limit to 4 steps!) so every swim, defensive shift, pass, and shot animates in accurate chronological order.
Use standard USA Water Polo numbering:
- 6-on-5 (4-2): O1=Left Wing, O2=Near Left Post, O3=Far Right Post, O4=Left Flat, O5=Right Flat, O6=Right Wing; X1..X5 defense.
- 6-on-6 (3-3): O1=Left Wing, O2=Left Flat, O3=Point, O4=Right Flat, O5=Right Wing, O6=2m Center; X1..X6 defense.

Return STRICT JSON (no markdown fences):
{
  "title": "Descriptive play name",
  "formation": "${formation}",
  "initialBallHolder": "O4",
  "coachingNote": "2-sentence explanation of what the coach drew and why it works.",
  "offense": [{ "id": "O1", "num": "1", "x": 14, "y": 15 }],
  "defense": [{ "id": "X1", "num": "X1", "x": 22, "y": 18 }],
  "actions": [
    { "id": "a1", "beat": 1, "kind": "move | pass | shot", "actorId": "O4", "toId": "O5 | GOAL | null", "passType": "dry | wet | skip | lob | shot | null", "points": [{ "x": 33, "y": 36 }, { "x": 66, "y": 36 }] }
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
            { inlineData: { mimeType: "image/png", data: cleanB64 } },
            { text: prompt }
          ]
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
  if (!rawText) throw new Error("Gemini returned an empty response for the sketch.");
  const parsed = JSON.parse(rawText);
  return {
    title: String(parsed.title || title),
    formation: String(parsed.formation || formation),
    initialBallHolder: String(parsed.initialBallHolder || "O1"),
    coachingNote: String(parsed.coachingNote || "Converted from coach's timeout grease-pen sketch."),
    offense: sanitizePlayerList(parsed.offense, "O") || players.filter(p => String(p.id).startsWith("O")),
    defense: sanitizePlayerList(parsed.defense, "X") || players.filter(p => String(p.id).startsWith("X")),
    actions: Array.isArray(parsed.actions) ? parsed.actions : [],
    modelUsed: model
  };
}

/**
 * Reviews a Coach Whiteboard play (drawn player paths, Beat sequence, pass types:
 * dry/wet-set/skip/lob/shot) using Gemini and returns tactical suggestions & pause recommendations.
 */
export async function reviewWhiteboardPlayWithGemini({ apiKey, model, projectId, play }) {
  const key = resolveGeminiApiKey(apiKey);
  const targetModel = model || DEFAULT_GEMINI_MODEL;

  const summary = {
    title: play.title || "Coach Play",
    side: play.side || "offense",
    category: play.category || "half-court",
    actions: (play.actions || []).map(a => ({
      beat: a.beat,
      kind: a.kind, // "move" | "pass" | "shot"
      actorId: a.actorId,
      toId: a.toId || null,
      passType: a.passType || null,
      from: a.points?.[0] || null,
      to: a.points?.[a.points.length - 1] || null
    })),
    offenseCount: (play.offense || []).length,
    defenseCount: (play.defense || []).length
  };

  if (!key) {
    return {
      aiMode: "local-coach",
      modelUsed: "Tactical Rules Engine",
      strengths: [
        `Structured ${summary.actions.length}-action ${summary.category} sequence with clear Beat timing.`
      ],
      suggestions: [
        "Make sure weak-side perimeter players hold wide spacing (at least 4m from 2m center) so defenders cannot easily crash and recover.",
        "Use a wet entry pass into 2m set when defenders are pressing tight, or a flat skip pass when the weak-side defender pinches inside."
      ],
      recommendedPauses: [
        "Pause right before the primary pass or shot beat so athletes have to read the defensive rotation before seeing the reveal."
      ]
    };
  }

  const prompt = `
You are an Olympic & NCAA Division I water polo head coach reviewing a play a coach just drew on a tactical tablet whiteboard.

Play JSON (pool coords: x=10..90 left-to-right, goal at x=50, y=6; y=16 is 2m line, y=30 is 5m line, y=36 is 6m line):
${JSON.stringify(summary)}

Give crisp, high-IQ water polo feedback in STRICT JSON (no markdown fences):
{
  "strengths": ["1-2 concrete tactical strengths of this play"],
  "suggestions": ["2-3 specific, actionable water polo coaching suggestions (spacing, timing between beats, pass type like wet-entry vs lob vs skip, or defensive counter-risks)"],
  "recommendedPauses": ["1-2 exact Beat numbers where this play should be paused to quiz athletes in Pause-and-Predict, and why"]
}
`.trim();

  const { data, provider } = await callGeminiGenerateContent({
    apiKey: key,
    model: targetModel,
    projectId,
    payload: {
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      generationConfig: { responseMimeType: "application/json", maxOutputTokens: 2048 }
    }
  });

  const raw = (data?.candidates?.[0]?.content?.parts?.[0]?.text || "").replace(/```json|```/g, "").trim();
  const parsed = JSON.parse(raw);
  return {
    aiMode: "live-gemini",
    provider,
    modelUsed: targetModel,
    strengths: Array.isArray(parsed.strengths) ? parsed.strengths : [],
    suggestions: Array.isArray(parsed.suggestions) ? parsed.suggestions : [],
    recommendedPauses: Array.isArray(parsed.recommendedPauses) ? parsed.recommendedPauses : []
  };
}

/**
 * Generates a full multi-beat Coach Whiteboard play (initial USA-numbered formation,
 * Beats 1-4 player swim paths, defensive drops/shifts, passes/lobs/skips/shots, and
 * branching reads) directly from a coach's typed or voice-dictated natural-language description.
 */
export async function buildWhiteboardPlayFromText({ apiKey, model, projectId, description }) {
  const key = resolveGeminiApiKey(apiKey);
  const targetModel = model || DEFAULT_GEMINI_MODEL;
  const text = String(description || "").trim();
  if (!text) throw new Error("Please describe or dictate your play first.");
  if (!key) {
    throw new Error("GEMINI_API_KEY is not configured in .env. Add it to generate animated plays from text/voice.");
  }

  const prompt = `
You are an Olympic & NCAA Division I water polo head coach converting a coach's spoken or typed play description into an animated 2D tactical whiteboard play.

COORDINATE SYSTEM (strictly follow):
- x: 10 (left pool edge) to 90 (right pool edge). Goal center is at x=50, y=6.5.
- y: 12 (2m line) to 55 (mid-pool). 5m line is at y=30, 6m line is at y=36.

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

Build a clean, realistic, multi-step animated play using as many Beats/Steps as needed to capture the full sequence accurately (typically 4 to 10 beats, up to 12 — do NOT cram a complex play into only 4 steps!). Players/defenders who move simultaneously share the same Beat number. Passes/shots happen on the Beat where they occur, with passType one of: "dry", "wet", "skip", "lob", "shot".
Ensure every cap is well-spaced (at least 6 units apart) and stays inside x: 12..88, y: 12..54.

Return STRICT JSON (no markdown fences):
{
  "title": "Concise tactical play title",
  "side": "offense" | "defense",
  "category": "6-on-5" | "5-on-6" | "half-court" | "transition",
  "formation": "4-2" | "3-3",
  "shotClock": 18,
  "initialBallHolder": "O1",
  "offense": [{ "id": "O1", "num": "1", "x": 14, "y": 15 }, ...],
  "defense": [{ "id": "X1", "num": "X1", "x": 22, "y": 18 }, ...],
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

  const { data, provider } = await callGeminiGenerateContent({
    apiKey: key,
    model: targetModel,
    projectId,
    payload: {
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      generationConfig: { responseMimeType: "application/json", maxOutputTokens: 4096 }
    }
  });

  const raw = (data?.candidates?.[0]?.content?.parts?.[0]?.text || "").replace(/```json|```/g, "").trim();
  if (!raw) throw new Error("Gemini returned an empty play definition.");
  const parsed = JSON.parse(raw);

  const offense = sanitizePlayerList(parsed.offense, "O");
  const defense = sanitizePlayerList(parsed.defense, "X");
  if (!offense || !defense) {
    throw new Error("Gemini returned invalid player coordinates. Please try rephrasing slightly.");
  }

  const clampPt = pt => ({
    x: Number(Math.max(10, Math.min(90, Number(pt?.x ?? 50))).toFixed(1)),
    y: Number(Math.max(6, Math.min(56, Number(pt?.y ?? 28))).toFixed(1))
  });

  const actions = (Array.isArray(parsed.actions) ? parsed.actions : [])
    .map((a, idx) => {
      const pts = Array.isArray(a.points) && a.points.length >= 2 ? a.points.map(clampPt) : null;
      if (!pts) return null;
      return {
        id: `ai-${Date.now()}-${idx}`,
        beat: Math.max(1, Math.min(12, Math.round(Number(a.beat) || 1))),
        kind: ["move", "pass", "shot"].includes(a.kind) ? a.kind : "move",
        actorId: String(a.actorId || offense[0].id),
        toId: a.toId ? String(a.toId) : null,
        passType: a.passType ? String(a.passType) : (a.kind === "shot" ? "shot" : a.kind === "pass" ? "dry" : null),
        points: pts
      };
    })
    .filter(Boolean);

  return {
    aiMode: "live-gemini",
    provider,
    modelUsed: targetModel,
    title: String(parsed.title || "AI Coach Play"),
    side: parsed.side === "defense" ? "defense" : "offense",
    category: ["6-on-5", "5-on-6", "half-court", "transition"].includes(parsed.category) ? parsed.category : "half-court",
    formation: parsed.formation === "4-2" ? "4-2" : "3-3",
    shotClock: Math.max(4, Math.min(30, Math.round(Number(parsed.shotClock) || 18))),
    initialBallHolder: String(parsed.initialBallHolder || offense[0].id),
    offense,
    defense,
    actions,
    coachingNote: String(parsed.coachingNote || ""),
    branchingReads: Array.isArray(parsed.branchingReads) ? parsed.branchingReads.map(String) : []
  };
}
