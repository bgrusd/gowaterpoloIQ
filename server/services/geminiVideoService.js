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
    ? `Extract ALL ${count} drills from the OFFENSIVE decision-making perspective ("side": "offense") — reading open passes, skip lanes, 6-on-5 finishes, M-drop walk-ins, center entries, backdoor drives, and counterattack overloads.`
    : side === "defense"
      ? `Extract ALL ${count} drills from the DEFENSIVE decision-making perspective ("side": "defense") — 5-on-6 man-down rotations, M-drop & 2m center help timing, weak-side crash & recovery, field-block/goalie lane protection, press switches, and counterattack transition defense.`
      : `Extract a BALANCED MIX of approximately HALF OFFENSE ("side": "offense") and HALF DEFENSE ("side": "defense") drills across the ${count} total plays — covering BOTH offensive reads (6-on-5 powerplay, M-drop punishment, center entries, drives, counters) AND defensive IQ reads (5-on-6 man-down rotations, 2m center fronting/drop help, crash timing, shot-blocking/goalie reads, transition defense).`;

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
      "title": "Short tactical title",
      "category": "6-on-5 | 5-on-6 | half-court | transition",
      "pillar": "Matching offensive or defensive situation pillar",
      "filmFreezeSec": 42.5,
      "revealEndSec": 45.5,
      "shotClockFreeze": 13,
      "context": "1-2 sentences setting up the possession before pause.",
      "question": "Core tactical Pause-and-Predict question.",
      "templateKey": "6on5-skip-wing",
      "correctTargetId": "O5",
      "targetOptions": [
        { "id": "O5", "label": "Right Wing (#5) — Cross-cage skip pass" },
        { "id": "O6", "label": "Center Post (#6) — Crowded post" },
        { "id": "O2", "label": "Left Flat (#2) — Perimeter reset" },
        { "id": "O1", "label": "Left Wing (#1) — Tight-angle near shot" }
      ],
      "correctDefenseId": "read_1",
      "defenseOptions": [
        { "id": "read_1", "label": "Exact defensive breakdown surrendered (offense) OR offensive threat to neutralize (defense)" },
        { "id": "read_2", "label": "Plausible distractor read" },
        { "id": "read_3", "label": "Plausible distractor read" }
      ],
      "keywords": ["skip", "weak", "wing", "rotation"],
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
  const encodedModel = encodeURIComponent(model);
  const resolvedProject = String(projectId || process.env.GOOGLE_CLOUD_PROJECT || process.env.FIREBASE_PROJECT_ID || "").trim();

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

  const errors = [];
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
      errors.push(`${target.provider}: ${netErr.message}`);
      continue;
    }

    if (res.ok) {
      const data = await res.json();
      return { data, provider: target.provider };
    }

    const errBody = await res.text();
    errors.push(`${target.provider} HTTP ${res.status}: ${errBody.slice(0, 220)}`);

    // Only retry alternate surface on auth/key-routing errors (400 key invalid/blocked, 401, 403, 404 model path)
    const retryable = res.status === 401 || res.status === 403 || res.status === 404 ||
      (res.status === 400 && /API_KEY_INVALID|API_KEY_SERVICE_BLOCKED|API key not valid/i.test(errBody));
    if (!retryable) {
      throw new Error(`Gemini API (${model} via ${target.provider}) HTTP ${res.status}: ${errBody.slice(0, 300)}`);
    }
  }

  throw new Error(`Gemini API (${model}) failed across surfaces — ${errors.join(" | ")}`);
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
    return {
      ...d,
      side,
      id: `gem-${video.videoId}-${Date.now()}-${idx}`,
      source: `${video.channelTitle || "YouTube"} (${model} · LIVE)`,
      youtubeVideoId: video.videoId,
      youtubeUrl: video.youtubeUrl,
      youtubeTitle: video.title,
      thumbnail: video.thumbnail || `https://i.ytimg.com/vi/${video.videoId}/mqdefault.jpg`,
      filmFreezeSec: Number(d.filmFreezeSec || 15),
      revealEndSec: Number(d.revealEndSec || (Number(d.filmFreezeSec || 15) + 3.0)),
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
