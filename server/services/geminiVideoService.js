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
  const count = options.maxDrills || 4;
  return `
You are an Olympic and NCAA Division I water polo video analyst building automated IQ training drills from match film.

Analyze this water polo video ("${videoTitle}") and extract ${count} high-value "Pause-and-Predict" (Temporal Occlusion) drills covering diverse game situations (6-on-5 Powerplay, Drop & Zone Recognition, Center Entry & Seal, Press Counters & Drives, Transition & Counterattack, Shot-Clock Crunch).

For EACH drill:
1. Identify the exact timestamp in seconds ("filmFreezeSec") RIGHT AS the ball reaches the point/flat/wing decision player OR as a defensive zone shifts/crashes.
2. Set "revealEndSec" = filmFreezeSec + 3.0 (exact 3.0-second reveal window).
3. Write the Pause-and-Predict context, core question ("Where is the open pass, and what is the defense giving up?"), 4 target options, 3 defensive vulnerability options, the correct IDs, what the college/pro player actually executed during the 3-second reveal, and a concise coaching note.
4. Also assign a matching 2D template key ("templateKey") from: "6on5-weak-post", "6on5-skip-wing", "hc-mdrop", "hc-wing-crash", "hc-center-seal", "hc-backdoor-drive", "counter-3on2".

Return STRICT JSON (no markdown fences) with this exact structure:
{
  "drills": [
    {
      "title": "Short tactical title",
      "category": "6-on-5 | half-court | transition",
      "pillar": "6-on-5 Powerplay | Drop & Zone Recognition | Center Entry & Seal | Press Counters & Drives | Transition & Counterattack | Shot-Clock Crunch",
      "filmFreezeSec": 42.5,
      "revealEndSec": 45.5,
      "shotClockFreeze": 13,
      "context": "1-2 sentences setting up the possession before pause.",
      "question": "Where is the open pass, and what is the defense giving up?",
      "templateKey": "6on5-skip-wing",
      "correctTargetId": "O5",
      "targetOptions": [
        { "id": "O5", "label": "Right Wing (#5) — Cross-cage skip pass" },
        { "id": "O6", "label": "Center Post (#6) — Crowded post" },
        { "id": "O2", "label": "Left Flat (#2) — Perimeter reset" },
        { "id": "O1", "label": "Left Wing (#1) — Tight-angle near shot" }
      ],
      "correctDefenseId": "def_1",
      "defenseOptions": [
        { "id": "def_1", "label": "Exact defensive breakdown surrendered" },
        { "id": "def_2", "label": "Plausible distractor read" },
        { "id": "def_3", "label": "Plausible distractor read" }
      ],
      "keywords": ["skip", "weak", "wing", "pinch"],
      "actualPlaySummary": "What happened in the 3.0-second reveal.",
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

export async function analyzeYouTubeVideoToDrills(video, options = {}) {
  const apiKey = options.apiKey || process.env.GEMINI_API_KEY;
  const model = options.model || DEFAULT_GEMINI_MODEL;

  // Attempt live Gemini API native YouTube URL ingestion if key is configured and video is a real YouTube ID
  const isRealYouTubeId = video.videoId && /^[a-zA-Z0-9_-]{11}$/.test(video.videoId) && !video.isDemoCatalog;

  if (apiKey && isRealYouTubeId) {
    try {
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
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
          responseMimeType: "application/json"
        }
      };

      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });

      if (!res.ok) {
        const errBody = await res.text();
        throw new Error(`Gemini API HTTP ${res.status}: ${errBody.slice(0, 200)}`);
      }

      const data = await res.json();
      const rawText = (data?.candidates?.[0]?.content?.parts?.[0]?.text || "")
        .replace(/```json|```/g, "")
        .trim();
      const parsed = JSON.parse(rawText);
      const drills = (parsed.drills || []).map((d, idx) => ({
        ...d,
        id: `gem-${video.videoId}-${Date.now()}-${idx}`,
        source: `${video.channelTitle || "YouTube"} (${model})`,
        youtubeVideoId: video.videoId,
        youtubeUrl: video.youtubeUrl,
        youtubeTitle: video.title,
        thumbnail: video.thumbnail || `https://i.ytimg.com/vi/${video.videoId}/mqdefault.jpg`,
        filmFreezeSec: Number(d.filmFreezeSec || 15),
        revealEndSec: Number(d.revealEndSec || (Number(d.filmFreezeSec || 15) + 3.0)),
        aiMode: "live-gemini",
        modelUsed: model
      }));

      if (drills.length > 0) {
        return { aiMode: "live-gemini", modelUsed: model, drills };
      }
    } catch (err) {
      console.warn(`[GeminiVideoService] Live Gemini YouTube analysis fell back (${err.message})`);
      const fallback = generateSimulatedDrillsForVideo(video, { ...options, model });
      return {
        aiMode: "fallback-after-error",
        warning: err.message,
        modelUsed: model,
        drills: fallback
      };
    }
  }

  return {
    aiMode: "simulated-demo",
    modelUsed: model,
    drills: generateSimulatedDrillsForVideo(video, { ...options, model })
  };
}

export async function gradeRationaleWithGemini({ apiKey, model, drill, selectedTarget, selectedDefense, rationale, reactionMs }) {
  const key = apiKey || process.env.GEMINI_API_KEY;
  const targetModel = model || DEFAULT_GEMINI_MODEL;
  if (!key || !rationale?.trim()) return null;

  try {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(targetModel)}:generateContent?key=${encodeURIComponent(key)}`;
    const prompt = [
      "You are an Olympic & NCAA D1 water polo coach evaluating an athlete's Pause-and-Predict read.",
      `Drill: ${drill.title} (${drill.pillar || drill.category})`,
      `Context: ${drill.context}`,
      `Player Read: Target=${selectedTarget}, Defense=${selectedDefense}, ReactionTime=${reactionMs}ms`,
      `Player Written Explanation: "${rationale.trim()}"`,
      `Correct Coaching Key: ${drill.coachingNote}`,
      "Give 2 concise, encouraging, high-IQ coaching sentences addressing their reasoning and reaction timing."
    ].join("\n");

    const res = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] })
    });
    if (!res.ok) return null;
    const data = await res.json();
    const text = data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
    return text ? { engine: targetModel, text } : null;
  } catch (_) {
    return null;
  }
}
