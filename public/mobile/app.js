/* ==========================================================================
   goWaterPolo IQ — iPhone & Android Mobile Application
   Full Parity: Coach Board, Playbook + Zone Lab, Film Room, Train IQ, Team/Me
   Dual-Theme (Night Session / Pool Deck) · Dual-Orientation (Portrait / Landscape)
   ========================================================================== */

(function () {
  "use strict";

  const PE = window.PoolEngine;

  // Crisp inline SVG icon library (zero external icon font delay)
  const ICONS = {
    board: `<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M12 19l7-7 3 3-7 7-3-3z"/><path d="M18 13l-1.5-7.5L2 2l3.5 14.5L13 18l5-5z"/><path d="M2 2l7.586 7.586"/></svg>`,
    train: `<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polygon points="6 3 20 12 6 21 6 3"/></svg>`,
    playbook: `<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/></svg>`,
    film: `<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="4" width="20" height="16" rx="2.5"/><polygon points="10 9 15 12 10 15 10 9"/></svg>`,
    team: `<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>`,
    me: `<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>`,
    sun: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>`,
    moon: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>`,
    move: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M5 9l-3 3 3 3M9 5l3-3 3 3M15 19l-3 3-3-3M19 9l3 3-3 3M2 12h20M12 2v20"/></svg>`,
    draw: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M17 3a2.85 2.85 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/></svg>`,
    erase: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M20 20H7L3 16a2 2 0 0 1 0-2.8L13.2 3a2 2 0 0 1 2.8 0L21 8a2 2 0 0 1 0 2.8L12 20"/></svg>`,
    plus: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>`,
    trash: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/></svg>`,
    undo: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round"><path d="M3 7v6h6"/><path d="M21 17a9 9 0 0 0-9-9 9 9 0 0 0-6 2.3L3 13"/></svg>`,
    redo: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round"><path d="M21 7v6h-6"/><path d="M3 17a9 9 0 0 1 9-9 9 9 0 0 1 6 2.3L21 13"/></svg>`,
    play: `<svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor"><polygon points="6 4 20 12 6 20 6 4"/></svg>`,
    pause: `<svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/></svg>`,
    sparkle: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"><path d="M12 3l1.9 5.6L19.5 10l-5.6 1.9L12 17.5l-1.9-5.6L4.5 10l5.6-1.4L12 3z"/></svg>`,
    close: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg>`,
    chevronUp: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="m18 15-6-6-6 6"/></svg>`,
    pencil: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M17 3a2.85 2.85 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/></svg>`,
    layers: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"><polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 17 12 22 22 17"/><polyline points="2 12 12 17 22 12"/></svg>`
  };

  const INK_COLORS = ["#FFD43B", "#38D6F5", "#FFFFFF", "#FF5D5D"];

  const FORMATION_PRESETS = {
    "4-2": {
      name: "California (4-2 Man-Up)",
      offense: [
        { id: "O1", num: "1", x: 14, y: 15.5 },
        { id: "O2", num: "2", x: 38, y: 15.5 },
        { id: "O3", num: "3", x: 62, y: 15.5 },
        { id: "O4", num: "4", x: 33, y: 36 },
        { id: "O5", num: "5", x: 66, y: 36 },
        { id: "O6", num: "6", x: 86, y: 15.5 }
      ],
      defense: [
        { id: "X1", num: "X1", x: 22, y: 19 },
        { id: "X2", num: "X2", x: 37, y: 28 },
        { id: "X3", num: "X3", x: 60, y: 27 },
        { id: "X4", num: "X4", x: 78, y: 18 },
        { id: "X5", num: "X5", x: 47, y: 16.5 }
      ],
      gk: { id: "GK", num: "GK", x: 50, y: 10.2 },
      ballHolder: "O4"
    },
    "3-3": {
      name: "Skip-5 (3-3 Umbrella)",
      offense: [
        { id: "O1", num: "1", x: 15, y: 17 },
        { id: "O2", num: "2", x: 29, y: 35 },
        { id: "O3", num: "3", x: 50, y: 43 },
        { id: "O4", num: "4", x: 71, y: 35 },
        { id: "O5", num: "5", x: 85, y: 17 },
        { id: "O6", num: "6", x: 49, y: 17 }
      ],
      defense: [
        { id: "X1", num: "X1", x: 22, y: 18.5 },
        { id: "X2", num: "X2", x: 32, y: 29 },
        { id: "X3", num: "X3", x: 47, y: 21 },
        { id: "X4", num: "X4", x: 65, y: 29 },
        { id: "X5", num: "X5", x: 66, y: 17 }
      ],
      gk: { id: "GK", num: "GK", x: 50, y: 10.2 },
      ballHolder: "O1"
    },
    "6-on-6": {
      name: "Front-Court Press Counter",
      offense: [
        { id: "O1", num: "1", x: 14, y: 17 },
        { id: "O2", num: "2", x: 28, y: 34 },
        { id: "O3", num: "3", x: 50, y: 44 },
        { id: "O4", num: "4", x: 72, y: 34 },
        { id: "O5", num: "5", x: 86, y: 17 },
        { id: "O6", num: "6", x: 50, y: 17 }
      ],
      defense: [
        { id: "X1", num: "X1", x: 19, y: 19 },
        { id: "X2", num: "X2", x: 32, y: 31 },
        { id: "X3", num: "X3", x: 50, y: 39 },
        { id: "X4", num: "X4", x: 68, y: 31 },
        { id: "X5", num: "X5", x: 81, y: 19 },
        { id: "X6", num: "X6", x: 50, y: 13.5 }
      ],
      gk: { id: "GK", num: "GK", x: 50, y: 10.2 },
      ballHolder: "O2"
    },
    "m-drop": {
      name: "M-Drop Zone vs 2m Center",
      offense: [
        { id: "O1", num: "1", x: 14, y: 17 },
        { id: "O2", num: "2", x: 28, y: 35 },
        { id: "O3", num: "3", x: 50, y: 45 },
        { id: "O4", num: "4", x: 72, y: 35 },
        { id: "O5", num: "5", x: 86, y: 17 },
        { id: "O6", num: "6", x: 50, y: 16.5 }
      ],
      defense: [
        { id: "X1", num: "X1", x: 20, y: 18 },
        { id: "X2", num: "X2", x: 40, y: 24 },
        { id: "X3", num: "X3", x: 50, y: 38 },
        { id: "X4", num: "X4", x: 60, y: 24 },
        { id: "X5", num: "X5", x: 80, y: 18 },
        { id: "X6", num: "X6", x: 50, y: 13.5 }
      ],
      gk: { id: "GK", num: "GK", x: 50, y: 10.2 },
      ballHolder: "O3"
    }
  };

  const SHOWCASE_FILMS = [
    {
      videoId: "HiAXQ18yCQQ",
      title: "NCAA Semifinal — 4-2 Weak Post & M-Drop Reads",
      channelTitle: "goWaterPolo Film Showcase",
      gameDate: "2026-11-18",
      tags: ["6-on-5", "M-Drop", "Varsity"],
      coachNotes: "Watch how #5 holds X3 with a high pump before snapping dry to #2 on the weak post.",
      keyframes: [
        {
          id: "kf-1",
          label: "4-2 Weak Post Goal",
          tSec: 72,
          playStartSec: 65,
          outcomeSec: 75,
          hd: true,
          callout: "#4 -> #5 perimeter swing pulls X5 right; weak post #2 seals inside for 1-touch finish.",
          ballHolder: "O5",
          routes: [
            { kind: "pass", points: [{ x: 33, y: 36 }, { x: 65, y: 34 }] },
            { kind: "pass", points: [{ x: 65, y: 34 }, { x: 39, y: 14 }] },
            { kind: "shot", points: [{ x: 39, y: 14 }, { x: 46, y: 6.5 }] }
          ],
          offense: FORMATION_PRESETS["4-2"].offense,
          defense: [
            { id: "X1", num: "X1", x: 23, y: 18 },
            { id: "X2", num: "X2", x: 43, y: 28 },
            { id: "X3", num: "X3", x: 64, y: 28 },
            { id: "X4", num: "X4", x: 79, y: 17 },
            { id: "X5", num: "X5", x: 59, y: 15.5 }
          ]
        },
        {
          id: "kf-2",
          label: "M-Drop Perimeter Skip",
          tSec: 124,
          playStartSec: 118,
          outcomeSec: 128,
          hd: true,
          callout: "X2 & X4 drop deep into M-shape; #2 skips over the drop to #4 for clean 5m step-in.",
          ballHolder: "O4",
          routes: [
            { kind: "pass", points: [{ x: 28, y: 35 }, { x: 72, y: 34 }] },
            { kind: "swim", points: [{ x: 72, y: 34 }, { x: 69, y: 29 }] },
            { kind: "shot", points: [{ x: 69, y: 29 }, { x: 56, y: 6.5 }] }
          ],
          offense: FORMATION_PRESETS["m-drop"].offense,
          defense: FORMATION_PRESETS["m-drop"].defense
        },
        {
          id: "kf-3",
          label: "3-3 Cross-Cage Skip",
          tSec: 188,
          playStartSec: 181,
          outcomeSec: 192,
          hd: false,
          callout: "Left wing #1 freezes GK near-post and zips flat cross-cage skip to #5 weak wing.",
          ballHolder: "O1",
          routes: [
            { kind: "pass", points: [{ x: 15, y: 17 }, { x: 83, y: 15.5 }] },
            { kind: "shot", points: [{ x: 83, y: 15.5 }, { x: 55, y: 6.5 }] }
          ],
          offense: FORMATION_PRESETS["3-3"].offense,
          defense: FORMATION_PRESETS["3-3"].defense
        }
      ]
    },
    {
      videoId: "pGhsUOqfKV0",
      title: "Olympic Gold Final — Press Counters & Wing Drives",
      channelTitle: "World Aquatics Breakdown",
      gameDate: "2026-10-29",
      tags: ["Press", "Counter", "16U Club"],
      coachNotes: "Notice how defenders call 'SWITCH!' the moment the driver crosses below 5m.",
      keyframes: [
        {
          id: "kf-4",
          label: "Backdoor 2-Spot Drive",
          tSec: 94,
          playStartSec: 88,
          outcomeSec: 97,
          hd: true,
          callout: "#2 seals overplayed X2 and drives straight to the left post for a wet entry from #3.",
          ballHolder: "O3",
          routes: [
            { kind: "swim", points: [{ x: 28, y: 34 }, { x: 37, y: 17 }] },
            { kind: "pass", points: [{ x: 50, y: 44 }, { x: 37, y: 17 }] }
          ],
          offense: FORMATION_PRESETS["6-on-6"].offense,
          defense: FORMATION_PRESETS["6-on-6"].defense
        }
      ]
    }
  ];

  // Fallback IQ Drills (upgraded seamlessly once GET /api/drills returns 250 live drills)
  const FALLBACK_DRILLS = [
    {
      id: "fb-1",
      title: "4-2 Weak Post Split",
      category: "6-on-5 Powerplay",
      side: "offense",
      shotClock: 11,
      prompt: "Ball just swung to #5 (Right Flat) and X5 slid right to front #3. Who is wide open inside for the 1-touch finish?",
      correctId: "O2",
      whyCorrect: "X5 over-committed to strong-side post #3, vacating #2 on the weak post with clean inside water.",
      defenseLabel: "5-on-6 Shifting Box",
      ballHolder: "O5",
      offense: FORMATION_PRESETS["4-2"].offense,
      defense: [
        { id: "X1", num: "X1", x: 22, y: 18 },
        { id: "X2", num: "X2", x: 43, y: 29 },
        { id: "X3", num: "X3", x: 64, y: 28 },
        { id: "X4", num: "X4", x: 80, y: 17 },
        { id: "X5", num: "X5", x: 59, y: 15.5 }
      ],
      routes: [{ kind: "pass", points: [{ x: 33, y: 36 }, { x: 66, y: 36 }] }]
    },
    {
      id: "fb-2",
      title: "M-Drop Gap Punishment",
      category: "Drop & Zone Recognition",
      side: "offense",
      shotClock: 9,
      prompt: "Both flat defenders (X2 & X4) sagged deep to suffocate 2m center #6. Tap the perimeter shooter with the cleanest step-in lane.",
      correctId: "O4",
      whyCorrect: "X4 dropped below 4m onto 2m center, gifting #4 a wide-open step-in lane from the right flat.",
      defenseLabel: "M-Drop Zone",
      ballHolder: "O3",
      offense: FORMATION_PRESETS["m-drop"].offense,
      defense: FORMATION_PRESETS["m-drop"].defense,
      routes: [{ kind: "option", points: [{ x: 50, y: 45 }, { x: 72, y: 35 }] }]
    },
    {
      id: "fb-3",
      title: "Shot-Clock Crunch (3.2s Outside 6m)",
      category: "Shot-Clock Crunch",
      side: "offense",
      shotClock: 3,
      prompt: "Ordinary foul just awarded to #3 OUTSIDE the 6m line with 3 seconds left. What is the legal highest-percentage play?",
      correctId: "GOAL",
      whyCorrect: "Outside 6m, an immediate one-motion direct shot is legal — don't hesitate or fake, pick up and rip over the blocker.",
      defenseLabel: "6m Direct Shot Rule",
      ballHolder: "O3",
      offense: FORMATION_PRESETS["6-on-6"].offense,
      defense: FORMATION_PRESETS["6-on-6"].defense,
      routes: [{ kind: "shot", points: [{ x: 50, y: 44 }, { x: 54, y: 6.5 }] }]
    }
  ];

  // Parse URL params for Preview Lab & deep links
  const qs = new URLSearchParams(window.location.search);
  const forcedOrientation = qs.get("orientation") || "auto";
  const simDevice = qs.get("device") || "";

  // Global App State
  const state = {
    role: qs.get("role") === "player" ? "player" : "coach",
    theme: qs.get("theme") === "deck" ? "deck" : "night",
    tab: qs.get("tab") || (qs.get("role") === "player" ? "train" : "board"),
    orientationMode: forcedOrientation, // "auto" | "portrait" | "landscape"
    orientation: "portrait",

    // Coach Board state (normalized 0..100 x 0..68 — survives rotation!)
    board: {
      title: "California (4-2 Man-Up)",
      tool: "move", // "move" | "draw" | "erase"
      inkColor: "#FFD43B",
      dashedMode: false,
      selectedCapId: null,
      spotlightId: null,
      stepIndex: 0,
      playing: false,
      steps: [
        {
          title: "Step 1: Establish 4-2 & Draw Shift",
          description: "#4 holds at 5.5m with hips up, threatening shot to pin X2 while #2 and #3 seal 2m depth.",
          offense: clone(FORMATION_PRESETS["4-2"].offense),
          defense: clone(FORMATION_PRESETS["4-2"].defense),
          gk: clone(FORMATION_PRESETS["4-2"].gk),
          ballHolder: "O4",
          ballPos: null,
          routes: [{ kind: "pass", points: [{ x: 33, y: 36 }, { x: 65, y: 35 }] }],
          inkStrokes: []
        },
        {
          title: "Step 2: Cross-Midline Swing (#4 -> #5)",
          description: "#4 snaps flat dry pass to #5. X5 slides hard right to front #3, vacating weak-side post #2.",
          offense: [
            { id: "O1", num: "1", x: 14, y: 15.5 },
            { id: "O2", num: "2", x: 37, y: 14.5 },
            { id: "O3", num: "3", x: 62, y: 15.5 },
            { id: "O4", num: "4", x: 33, y: 35 },
            { id: "O5", num: "5", x: 65, y: 34 },
            { id: "O6", num: "6", x: 86, y: 15.5 }
          ],
          defense: [
            { id: "X1", num: "X1", x: 22, y: 18 },
            { id: "X2", num: "X2", x: 43, y: 29 },
            { id: "X3", num: "X3", x: 64, y: 28 },
            { id: "X4", num: "X4", x: 80, y: 17 },
            { id: "X5", num: "X5", x: 59, y: 15.5 }
          ],
          gk: { id: "GK", num: "GK", x: 52, y: 10.2 },
          ballHolder: "O5",
          ballPos: null,
          routes: [{ kind: "pass", points: [{ x: 65, y: 34 }, { x: 39, y: 13.5 }] }],
          inkStrokes: []
        },
        {
          title: "Step 3: Pump & Cross-Post Finish (#5 -> #2)",
          description: "#5 pumps once to pin X3 & GK near-post, then fires across to #2 for an instant bar-in finish.",
          offense: [
            { id: "O1", num: "1", x: 14, y: 15.5 },
            { id: "O2", num: "2", x: 39, y: 13.5 },
            { id: "O3", num: "3", x: 63, y: 15.5 },
            { id: "O4", num: "4", x: 34, y: 34 },
            { id: "O5", num: "5", x: 64, y: 33 },
            { id: "O6", num: "6", x: 86, y: 15.5 }
          ],
          defense: [
            { id: "X1", num: "X1", x: 32, y: 18 },
            { id: "X2", num: "X2", x: 46, y: 22 },
            { id: "X3", num: "X3", x: 64, y: 30 },
            { id: "X4", num: "X4", x: 76, y: 18 },
            { id: "X5", num: "X5", x: 49, y: 15.5 }
          ],
          gk: { id: "GK", num: "GK", x: 47, y: 10.2 },
          ballHolder: "O2",
          ballPos: null,
          routes: [{ kind: "shot", points: [{ x: 39, y: 13.5 }, { x: 46, y: 6.5 }] }],
          inkStrokes: []
        }
      ],
      undoStack: [],
      redoStack: []
    },

    // On-Demand Insights Drawer / Sheet
    insights: {
      detent: "closed", // "closed" | "half" | "full"
      segment: "steps", // "steps" | "review" | "spotlight" | "counters"
      activeReviewPin: 0,
      aiRunning: false,
      aiElapsedSec: 0,
      aiResult: null
    },

    // Playbook Hub state
    playbook: {
      subTab: "plays", // "plays" | "zone" | "situations" | "glossary"
      search: "",
      category: "All",
      plays: [],
      situations: [],
      glossary: [],
      zoneScheme: "m-drop",
      zoneShooter: "O4"
    },

    // Film Room state
    film: {
      mode: "viewer", // "viewer" | "library"
      library: clone(SHOWCASE_FILMS),
      activeFilmIdx: 0,
      activeKeyframeIdx: 0,
      videoPlaying: false,
      searchQuery: "",
      searchResults: []
    },

    // Train IQ Arena state (hydrated & persisted in localStorage + /api/attempts)
    train: {
      mode: "pause", // "pause" | "blitz" | "clock" | "radar"
      difficulty: "auto", // "auto" | "club" | "varsity" | "pro"
      consecutiveMisses: 0,
      sideFilter: "all", // "all" | "offense" | "defense"
      drills: clone(FALLBACK_DRILLS),
      index: 0,
      phase: "target", // "target" | "why" | "revealed"
      whyTraySize: "compact", // "peek" | "compact" | "full"
      pickedTargetId: null,
      targetCorrect: false,
      targetWrongReason: "",
      wrongSideNudge: "",
      pickedWhyId: null,
      whyCorrect: false,
      lastXpGain: 0,
      leveledUpTo: null,
      rtStartMs: performance.now(),
      rtElapsedMs: 0,
      rtPauseUntil: 0,
      totalXp: 260,
      spendableXp: 260,
      streak: 3,
      bestStreak: 6,
      iqRating: 1320,
      answeredCount: 0,
      correctCount: 0,
      totalRtMs: 0,
      tutorialDone: false,
      unlockedIds: ["skin-classic", "badge-rookie"],
      equippedSkin: "classic",
      equippedBadge: "badge-rookie"
    },

    // Team & Me state
    team: {
      teams: [
        {
          id: "team-varsity",
          name: "Varsity Squad",
          club: "goWaterPolo Club",
          level: "High School / Club",
          joinCode: "LJU-14N",
          players: [
            { id: "pl-1", name: "Mateo Silva", capNum: "7", position: "Driver", iqRating: 1320, accuracy: 82, avgRtMs: 1620, focusArea: "6-on-5 Powerplay" },
            { id: "pl-2", name: "Maya Chen", capNum: "4", position: "2m Center", iqRating: 1360, accuracy: 86, avgRtMs: 1490, focusArea: "5-on-6 Man-Down" },
            { id: "pl-3", name: "Lucas Vance", capNum: "9", position: "Wing", iqRating: 1295, accuracy: 78, avgRtMs: 1740, focusArea: "Drop Recognition" },
            { id: "pl-4", name: "Elena Morales", capNum: "1", position: "Goalkeeper", iqRating: 1410, accuracy: 91, avgRtMs: 1280, focusArea: "Goalie Reads" }
          ]
        }
      ],
      activeTeamId: "team-varsity",
      leaderboard: [],
      profile: { name: "Alex Rivera", capNum: "7", position: "Driver", handedness: "right" }
    }
  };

  function clone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function esc(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function currentStep() {
    return state.board.steps[state.board.stepIndex] || state.board.steps[0];
  }

  function pushUndo() {
    state.board.undoStack.push(clone({
      steps: state.board.steps,
      stepIndex: state.board.stepIndex,
      title: state.board.title
    }));
    if (state.board.undoStack.length > 35) state.board.undoStack.shift();
    state.board.redoStack = [];
  }

  let toastTimer = null;
  function showToast(message, undoAction = null) {
    const el = document.getElementById("mobileToast");
    if (!el) return;
    el.innerHTML = `<span>${esc(message)}</span>${
      undoAction ? `<button type="button" class="toast-undo-btn" id="toastUndoBtn">Undo</button>` : ""
    }`;
    el.classList.add("show");
    if (undoAction) {
      const btn = document.getElementById("toastUndoBtn");
      if (btn) {
        btn.onclick = () => {
          undoAction();
          el.classList.remove("show");
        };
      }
    }
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove("show"), 3600);
  }

  // =========================================================================
  // ORIENTATION, SAFE AREA & THEME ENGINE
  // =========================================================================

  function applySafeAreaSimulation() {
    const root = document.documentElement;
    if (!simDevice) return;
    const isLand = state.orientation === "landscape";
    if (simDevice === "iphone") {
      root.style.setProperty("--sim-safe-top", isLand ? "0px" : "46px");
      root.style.setProperty("--sim-safe-bottom", isLand ? "14px" : "22px");
      root.style.setProperty("--sim-safe-left", isLand ? "42px" : "0px");
      root.style.setProperty("--sim-safe-right", isLand ? "14px" : "0px");
    } else if (simDevice === "android") {
      root.style.setProperty("--sim-safe-top", isLand ? "0px" : "26px");
      root.style.setProperty("--sim-safe-bottom", isLand ? "10px" : "16px");
      root.style.setProperty("--sim-safe-left", isLand ? "26px" : "0px");
      root.style.setProperty("--sim-safe-right", isLand ? "10px" : "0px");
    }
  }

  function syncOrientation() {
    const prev = state.orientation;
    let next = state.orientationMode;
    if (next === "auto") {
      const w = window.innerWidth;
      const h = window.innerHeight;
      next = w > h && h <= 560 ? "landscape" : "portrait";
    }
    state.orientation = next;
    document.body.dataset.orientation = next;
    applySafeAreaSimulation();

    // Pause IQ drill RT timer for 400ms on physical rotation so players aren't penalized
    if (prev !== next && state.tab === "train" && state.train.phase === "target") {
      state.train.rtPauseUntil = performance.now() + 400;
    }
  }

  function applyTheme(theme) {
    state.theme = theme === "deck" ? "deck" : "night";
    document.documentElement.dataset.theme = state.theme;
    const meta = document.getElementById("metaThemeColor");
    if (meta) meta.setAttribute("content", state.theme === "deck" ? "#E3EEF8" : "#050E1A");
    renderChrome();
    if (state.tab === "team" || state.tab === "me") renderCurrentTab();
  }

  function toggleTheme() {
    applyTheme(state.theme === "night" ? "deck" : "night");
    showToast(state.theme === "deck" ? "Pool Deck Mode (High-Contrast Sunlight)" : "Night Session Mode");
  }

  function switchRole(role) {
    state.role = role === "player" ? "player" : "coach";
    document.body.dataset.role = state.role;
    if (state.role === "coach" && (state.tab === "train" || state.tab === "me")) {
      state.tab = "board";
    } else if (state.role === "player" && (state.tab === "board" || state.tab === "team")) {
      state.tab = "train";
    }
    closeInsights();
    renderChrome();
    renderCurrentTab();
    showToast(state.role === "coach" ? "Switched to Coach Studio" : "Switched to Player IQ Arena");
  }

  function getTabsForRole() {
    return state.role === "coach"
      ? [
          { key: "board", label: "Board", icon: ICONS.board },
          { key: "playbook", label: "Playbook", icon: ICONS.playbook },
          { key: "film", label: "Film", icon: ICONS.film },
          { key: "team", label: "Team", icon: ICONS.team }
        ]
      : [
          { key: "train", label: "Train", icon: ICONS.train },
          { key: "playbook", label: "Playbook", icon: ICONS.playbook },
          { key: "film", label: "Film", icon: ICONS.film },
          { key: "me", label: "Me", icon: ICONS.me }
        ];
  }

  function switchTab(tabKey) {
    state.tab = tabKey;
    document.body.dataset.tab = tabKey;
    if (tabKey !== "board") closeInsights();
    stopBoardPlayback();
    renderChrome();
    renderCurrentTab();
  }

  // =========================================================================
  // CHROME (Portrait Topbar + Bottom Tabs, Landscape Left Nav Rail)
  // =========================================================================

  function renderChrome() {
    const tabs = getTabsForRole();

    // 1. Portrait Bottom Tab Bar
    const tabbar = document.getElementById("mobileTabbar");
    tabbar.innerHTML = tabs
      .map(
        (t) => `
        <button type="button" class="tab-btn ${state.tab === t.key ? "active" : ""}" data-tab="${t.key}">
          ${t.icon}
          <span>${t.label}</span>
        </button>`
      )
      .join("");
    tabbar.querySelectorAll(".tab-btn").forEach((btn) => {
      btn.addEventListener("pointerdown", () => switchTab(btn.dataset.tab));
    });

    // 2. Landscape Left Navigation Rail
    const railTabs = document.getElementById("landscapeNavTabs");
    railTabs.innerHTML = tabs
      .map(
        (t) => `
        <button type="button" class="rail-tab-btn ${state.tab === t.key ? "active" : ""}" data-tab="${t.key}" title="${t.label}">
          ${t.icon}
          <span>${t.label}</span>
        </button>`
      )
      .join("");
    railTabs.querySelectorAll(".rail-tab-btn").forEach((btn) => {
      btn.addEventListener("pointerdown", () => switchTab(btn.dataset.tab));
    });

    const railThemeBtn = document.getElementById("railThemeBtn");
    railThemeBtn.innerHTML = state.theme === "night" ? ICONS.sun : ICONS.moon;
    railThemeBtn.onclick = toggleTheme;

    const railRoleBtn = document.getElementById("railRoleBtn");
    railRoleBtn.textContent = state.role === "coach" ? "COA" : "PLY";
    railRoleBtn.onclick = () => switchRole(state.role === "coach" ? "player" : "coach");

    // 3. Portrait Top Bar (contextual per tab)
    const brandSvg = `<svg class="brand-svg" width="24" height="24" viewBox="0 0 32 32" aria-hidden="true"><rect width="32" height="32" rx="7" fill="#0B4E8A"/><circle cx="16" cy="16" r="10.2" fill="#FFD43B" stroke="#050E1A" stroke-width="1.8"/><path d="M8.5 13.2 Q16 17.8 23.5 13.2 M9 19.6 Q16 15.2 23 19.6" fill="none" stroke="#050E1A" stroke-width="1.6" stroke-linecap="round"/></svg>`;
    const left = document.getElementById("topbarLeft");
    const right = document.getElementById("topbarRight");
    if (state.tab === "board") {
      left.innerHTML = `
        <div class="brand-mark">
          ${brandSvg}
          <button type="button" class="topbar-title-btn" id="editPlayTitleBtn" title="Rename Play">
            <span class="topbar-title-text">${esc(state.board.title)}</span>
            ${ICONS.pencil}
          </button>
        </div>
      `;
      right.innerHTML = `
        <button type="button" class="icon-chip-btn" id="topThemeBtn" aria-label="Toggle Theme">${state.theme === "night" ? ICONS.sun : ICONS.moon}</button>
        <button type="button" class="icon-chip-btn role-pill" id="topRoleBtn">${state.role === "coach" ? "Coach" : "Player"}</button>
        <button type="button" class="icon-chip-btn gold" id="topInsightsBtn">${ICONS.sparkle}<span>IQ</span></button>
      `;
      document.getElementById("editPlayTitleBtn").onclick = openRenamePlayModal;
      document.getElementById("topInsightsBtn").onclick = () => openInsights("half");
    } else {
      const titles = {
        train: "Train IQ Arena",
        playbook: "Playbook Hub",
        film: "Film Room",
        team: "Coach Team",
        me: "Athlete Profile"
      };
      left.innerHTML = `
        <div class="brand-mark">
          ${brandSvg}
          <span class="topbar-page-title">${titles[state.tab] || "goWaterPolo IQ"}</span>
        </div>
      `;
      right.innerHTML = `
        <button type="button" class="icon-chip-btn" id="topThemeBtn" aria-label="Toggle Theme">${state.theme === "night" ? ICONS.sun : ICONS.moon}</button>
        <button type="button" class="icon-chip-btn role-pill" id="topRoleBtn">${state.role === "coach" ? "Coach" : "Player"}</button>
      `;
    }
    document.getElementById("topThemeBtn").onclick = toggleTheme;
    document.getElementById("topRoleBtn").onclick = () => switchRole(state.role === "coach" ? "player" : "coach");
  }

  function renderCurrentTab() {
    document.querySelectorAll(".tab-view").forEach((sec) => {
      sec.classList.toggle("active", sec.dataset.view === state.tab);
    });
    if (state.tab === "board") renderBoardView();
    else if (state.tab === "playbook") renderPlaybookView();
    else if (state.tab === "film") renderFilmView();
    else if (state.tab === "train") renderTrainView();
    else if (state.tab === "team") renderTeamView();
    else if (state.tab === "me") renderMeView();
  }

  // =========================================================================
  // SURFACE 1: COACH BOARD (Touch Drag-Lift, Unified Draw, Steps, Insights)
  // =========================================================================

  let boardPlaybackTimer = null;
  let activeDrag = null;
  let lastTapInfo = { id: null, time: 0 };

  function stopBoardPlayback() {
    if (boardPlaybackTimer) {
      clearInterval(boardPlaybackTimer);
      boardPlaybackTimer = null;
    }
    state.board.playing = false;
  }

  function toggleBoardPlayback() {
    if (state.board.playing) {
      stopBoardPlayback();
      renderBoardView();
      return;
    }
    if (state.board.steps.length < 2) {
      showToast("Add a 2nd step (+ Step) to animate a play sequence");
      return;
    }
    state.board.playing = true;
    renderBoardView();
    boardPlaybackTimer = setInterval(() => {
      state.board.stepIndex = (state.board.stepIndex + 1) % state.board.steps.length;
      renderBoardSvgOnly();
      updateStepPillsUI();
      if (state.insights.detent !== "closed" && state.insights.segment === "steps") {
        renderInsightsBody();
      }
    }, 1500);
  }

  function getBoardReviewPins() {
    // STRICT BUILD 6 RULE: Review pins ONLY appear when Insights is open AND on "review" tab
    if (state.insights.detent === "closed" || state.insights.segment !== "review") return [];
    if (state.insights.aiResult && Array.isArray(state.insights.aiResult.issues)) {
      return state.insights.aiResult.issues;
    }
    return [
      {
        title: "Weak-Side Post Timing",
        body: "Keep #2 inside the left post until #5 catches — stepping out 1 beat early tips off X5's recovery slide.",
        x: 38,
        y: 16
      },
      {
        title: "Cross-Lane Pass Window",
        body: "X2 is splitting the diagonal passing lane at 5m. #4 must elevate high on eggbeater to freeze X2 before swinging.",
        x: 45,
        y: 28
      },
      {
        title: "Near-Post Block Read",
        body: "If X3 takes away #5's near corner cleanly, snap the flat dry pass across to #2 on zero pumps.",
        x: 64,
        y: 33
      }
    ];
  }

  function buildBoardPoolConfig(extra = {}) {
    const st = currentStep();
    return {
      id: "boardPoolSvg",
      offense: st.offense,
      defense: st.defense,
      gk: st.gk,
      ballHolder: st.ballHolder,
      ballPos: st.ballPos,
      routes: st.routes,
      inkStrokes: st.inkStrokes,
      interactive: true,
      selectedId: state.board.selectedCapId,
      spotlightId: state.board.spotlightId,
      reviewPins: getBoardReviewPins(),
      activeReviewPin: state.insights.activeReviewPin,
      ...extra
    };
  }

  function renderBoardSvgOnly(extra = {}) {
    const host = document.getElementById("boardPoolStage");
    if (!host) return;
    host.innerHTML = PE.renderPoolSvgMarkup(buildBoardPoolConfig(extra));
    bindBoardPoolInteractions();
  }

  function updateStepPillsUI() {
    document.querySelectorAll("[data-step-idx]").forEach((btn) => {
      btn.classList.toggle("active", Number(btn.dataset.stepIdx) === state.board.stepIndex);
    });
  }

  function renderBoardView() {
    const container = document.getElementById("view-board");
    const st = currentStep();
    const b = state.board;

    const stepPillsHtml = b.steps
      .map(
        (_, i) =>
          `<button type="button" class="step-pill ${i === b.stepIndex ? "active" : ""}" data-step-idx="${i}">S${i + 1}</button>`
      )
      .join("");

    const swatchesHtml = INK_COLORS.map(
      (col) =>
        `<button type="button" class="ink-swatch ${b.inkColor === col ? "active" : ""}" data-ink-color="${col}" style="background:${col}" aria-label="Ink color ${col}"></button>`
    ).join("");

    const selectedCap =
      [...st.offense, ...st.defense, ...(st.gk ? [st.gk] : [])].find((c) => c.id === b.selectedCapId) || null;

    container.innerHTML = `
      <div class="board-layout">
        <!-- Portrait Step & Playback Strip -->
        <div class="board-step-bar">
          <div class="step-pills-row">
            <button type="button" class="icon-chip-btn ${b.playing ? "gold" : "accent"}" id="boardPlayBtn">
              ${b.playing ? ICONS.pause : ICONS.play}<span>${b.playing ? "Stop" : "Play"}</span>
            </button>
            ${stepPillsHtml}
            <button type="button" class="step-pill add-step" id="boardAddStepBtn">+ Step</button>
          </div>
          <button type="button" class="icon-chip-btn" id="boardAiBuildBtn">${ICONS.sparkle}<span>AI</span></button>
        </div>

        <!-- Center Pool Canvas (Shared single stage across Portrait & Landscape) -->
        <div class="board-canvas-area">
          <!-- Landscape Floating Mini HUD -->
          <div class="board-landscape-hud" id="boardLandHud">
            <button type="button" class="step-pill ${b.playing ? "active" : ""}" id="landPlayBtn" style="height:24px;min-width:28px;padding:0 6px;">
              ${b.playing ? ICONS.pause : ICONS.play}
            </button>
            <strong style="font-family:var(--font-display);font-size:15px;letter-spacing:0.03em;text-transform:uppercase;max-width:150px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(b.title)}</strong>
            ${stepPillsHtml}
            <button type="button" class="step-pill add-step" id="landAddStepBtn" style="height:24px;padding:0 7px;">+</button>
          </div>

          <div class="pool-stage" id="boardPoolStage">
            ${PE.renderPoolSvgMarkup(buildBoardPoolConfig())}
          </div>

          <!-- Contextual CapMenu Pill Strip -->
          <div class="cap-context-strip ${selectedCap ? "open" : ""}" id="capContextStrip">
            ${
              selectedCap
                ? `
                <span class="cap-context-label">${esc(selectedCap.id)}</span>
                <button type="button" class="cap-ctx-btn" id="ctxGiveBallBtn">Give Ball</button>
                <button type="button" class="cap-ctx-btn" id="ctxSpotlightBtn">${b.spotlightId === selectedCap.id ? "Unfocus" : "Spotlight"}</button>
                <button type="button" class="cap-ctx-btn danger" id="ctxDeleteCapBtn">Remove</button>
              `
                : ""
            }
          </div>
        </div>

        <!-- Portrait 2-Row Thumb Tool Dock -->
        <div class="board-thumb-dock">
          <div class="dock-row-primary">
            <button type="button" class="tool-btn ${b.tool === "move" ? "active" : ""}" data-board-tool="move">${ICONS.move}<span>Move</span></button>
            <button type="button" class="tool-btn ${b.tool === "draw" ? "active" : ""}" data-board-tool="draw">${ICONS.draw}<span>Draw</span></button>
            <button type="button" class="tool-btn ${b.tool === "erase" ? "active" : ""}" data-board-tool="erase">${ICONS.erase}<span>Erase</span></button>
            <button type="button" class="tool-btn" id="boardAddBtn">${ICONS.plus}<span>Add</span></button>
            <button type="button" class="tool-btn" id="boardClearBtn">${ICONS.trash}<span>Clear</span></button>
            <button type="button" class="tool-btn gold-btn" id="boardFormationsBtn">${ICONS.layers}<span>Sets</span></button>
          </div>
          <div class="dock-row-secondary">
            <div class="ink-color-strip">
              ${swatchesHtml}
              <button type="button" class="step-pill ${b.dashedMode ? "active" : ""}" id="boardDashToggle" style="height:26px;padding:0 7px;font-size:10px;">
                ${b.dashedMode ? "OPT B" : "SOLID"}
              </button>
            </div>
            <div style="display:flex;gap:5px;">
              <button type="button" class="tool-btn compact" id="boardUndoBtn" ${b.undoStack.length ? "" : "disabled"}>${ICONS.undo}</button>
              <button type="button" class="tool-btn compact" id="boardRedoBtn" ${b.redoStack.length ? "" : "disabled"}>${ICONS.redo}</button>
            </div>
          </div>
        </div>

        <!-- Portrait Insights Peek Bar -->
        <div class="insights-peek-bar" id="insightsPeekBar">
          <div class="insights-peek-left">
            <span class="insights-peek-badge">INSIGHTS</span>
            <span class="insights-peek-text">${esc(st.title || "Steps · Review · Spotlight · Counters")}</span>
          </div>
          ${ICONS.chevronUp}
        </div>

        <!-- Landscape Right Thumb Tool Column -->
        <div class="board-landscape-rail">
          <div class="rail-tool-group">
            <button type="button" class="tool-btn ${b.tool === "move" ? "active" : ""}" data-board-tool="move">${ICONS.move}<span>Move</span></button>
            <button type="button" class="tool-btn ${b.tool === "draw" ? "active" : ""}" data-board-tool="draw">${ICONS.draw}<span>Draw</span></button>
            <button type="button" class="tool-btn ${b.tool === "erase" ? "active" : ""}" data-board-tool="erase">${ICONS.erase}<span>Erase</span></button>
            <button type="button" class="tool-btn" id="landAddBtn">${ICONS.plus}<span>Add</span></button>
          </div>
          <div class="rail-swatch-grid">${swatchesHtml}</div>
          <div class="rail-tool-group">
            <div style="display:flex;gap:3px;">
              <button type="button" class="tool-btn" style="min-width:22px;min-height:30px;" id="landUndoBtn" ${b.undoStack.length ? "" : "disabled"}>${ICONS.undo}</button>
              <button type="button" class="tool-btn" style="min-width:22px;min-height:30px;" id="landRedoBtn" ${b.redoStack.length ? "" : "disabled"}>${ICONS.redo}</button>
            </div>
            <button type="button" class="tool-btn" id="landClearBtn">${ICONS.trash}<span>Clr</span></button>
            <button type="button" class="tool-btn" id="landAiBtn">${ICONS.sparkle}<span>AI</span></button>
            <button type="button" class="tool-btn gold-btn" id="landInsightsBtn">${ICONS.layers}<span>IQ</span></button>
          </div>
        </div>
      </div>
    `;

    // Bind tool controls (Portrait + Landscape unified)
    container.querySelectorAll("[data-board-tool]").forEach((btn) => {
      btn.onclick = () => {
        state.board.tool = btn.dataset.boardTool;
        state.board.selectedCapId = null;
        renderBoardView();
      };
    });
    container.querySelectorAll("[data-ink-color]").forEach((btn) => {
      btn.onclick = () => {
        state.board.inkColor = btn.dataset.inkColor;
        state.board.tool = "draw";
        renderBoardView();
      };
    });
    container.querySelectorAll("[data-step-idx]").forEach((btn) => {
      btn.onclick = () => {
        stopBoardPlayback();
        state.board.stepIndex = Number(btn.dataset.stepIdx);
        state.board.selectedCapId = null;
        renderBoardView();
        if (state.insights.detent !== "closed") renderInsightsBody();
      };
    });

    const addStep = () => {
      pushUndo();
      const prev = clone(currentStep());
      prev.title = `Step ${state.board.steps.length + 1}: Continuation`;
      prev.description = "Drag caps to next positions or draw swim/pass routes.";
      prev.routes = [];
      state.board.steps.push(prev);
      state.board.stepIndex = state.board.steps.length - 1;
      renderBoardView();
      showToast(`Added Step ${state.board.steps.length}`);
    };

    const doUndo = () => {
      if (!state.board.undoStack.length) return;
      state.board.redoStack.push(clone({
        steps: state.board.steps,
        stepIndex: state.board.stepIndex,
        title: state.board.title
      }));
      const prev = state.board.undoStack.pop();
      state.board.steps = prev.steps;
      state.board.stepIndex = prev.stepIndex;
      state.board.title = prev.title;
      renderChrome();
      renderBoardView();
    };
    const doRedo = () => {
      if (!state.board.redoStack.length) return;
      state.board.undoStack.push(clone({
        steps: state.board.steps,
        stepIndex: state.board.stepIndex,
        title: state.board.title
      }));
      const next = state.board.redoStack.pop();
      state.board.steps = next.steps;
      state.board.stepIndex = next.stepIndex;
      state.board.title = next.title;
      renderChrome();
      renderBoardView();
    };

    document.getElementById("boardPlayBtn").onclick = toggleBoardPlayback;
    document.getElementById("landPlayBtn").onclick = toggleBoardPlayback;
    document.getElementById("boardAddStepBtn").onclick = addStep;
    document.getElementById("landAddStepBtn").onclick = addStep;
    document.getElementById("boardUndoBtn").onclick = doUndo;
    document.getElementById("landUndoBtn").onclick = doUndo;
    document.getElementById("boardRedoBtn").onclick = doRedo;
    document.getElementById("landRedoBtn").onclick = doRedo;
    document.getElementById("boardAddBtn").onclick = openAddPieceModal;
    document.getElementById("landAddBtn").onclick = openAddPieceModal;
    document.getElementById("boardFormationsBtn").onclick = openAddPieceModal;
    document.getElementById("boardClearBtn").onclick = openClearModal;
    document.getElementById("landClearBtn").onclick = openClearModal;
    document.getElementById("boardAiBuildBtn").onclick = openAiBuilderModal;
    document.getElementById("landAiBtn").onclick = openAiBuilderModal;
    document.getElementById("insightsPeekBar").onclick = () => openInsights("half");
    document.getElementById("landInsightsBtn").onclick = () =>
      state.insights.detent === "closed" ? openInsights("full") : closeInsights();
    document.getElementById("boardDashToggle").onclick = () => {
      state.board.dashedMode = !state.board.dashedMode;
      renderBoardView();
    };

    if (selectedCap) {
      document.getElementById("ctxGiveBallBtn").onclick = () => {
        pushUndo();
        st.ballHolder = selectedCap.id;
        st.ballPos = null;
        state.board.selectedCapId = null;
        renderBoardView();
        showToast(`Ball transferred to ${selectedCap.id}`);
      };
      document.getElementById("ctxSpotlightBtn").onclick = () => {
        state.board.spotlightId = state.board.spotlightId === selectedCap.id ? null : selectedCap.id;
        renderBoardView();
      };
      document.getElementById("ctxDeleteCapBtn").onclick = () => {
        pushUndo();
        st.offense = st.offense.filter((c) => c.id !== selectedCap.id);
        st.defense = st.defense.filter((c) => c.id !== selectedCap.id);
        if (st.gk && st.gk.id === selectedCap.id) st.gk = null;
        if (st.ballHolder === selectedCap.id) st.ballHolder = null;
        state.board.selectedCapId = null;
        renderBoardView();
        showToast(`Removed ${selectedCap.id}`, doUndo);
      };
    }

    bindBoardPoolInteractions();
  }

  function bindBoardPoolInteractions() {
    const svg = document.getElementById("boardPoolSvg");
    if (!svg) return;

    // Review Pin tap -> highlight card in Insights Review tab
    svg.querySelectorAll("[data-review-pin]").forEach((pinEl) => {
      pinEl.addEventListener("pointerdown", (e) => {
        e.stopPropagation();
        const idx = Number(pinEl.dataset.reviewPin);
        state.insights.activeReviewPin = idx;
        renderBoardSvgOnly();
        renderInsightsBody();
      });
    });

    svg.onpointerdown = (e) => {
      if (e.target.closest("[data-review-pin]")) return;
      stopBoardPlayback();
      svg.setPointerCapture(e.pointerId);
      const pt = PE.clientToPool(svg, e.clientX, e.clientY);
      const st = currentStep();
      const tool = state.board.tool;
      const isTouch = e.pointerType === "touch";

      const hud = document.getElementById("boardLandHud");
      if (hud && tool === "draw") hud.classList.add("drawing-dim");

      if (tool === "erase") {
        pushUndo();
        const erased = eraseAtPoint(st, pt);
        activeDrag = { mode: "erase", erasedAny: erased };
        if (erased) renderBoardSvgOnly();
        return;
      }

      const hit = PE.hitTestPiece(pt, st, tool === "draw");

      if (tool === "move") {
        if (!hit) {
          if (state.board.selectedCapId) {
            state.board.selectedCapId = null;
            renderBoardView();
          }
          return;
        }
        // Double-tap cap -> instant ball transfer
        const now = Date.now();
        if (hit.kind !== "ball" && lastTapInfo.id === hit.id && now - lastTapInfo.time < 320) {
          pushUndo();
          st.ballHolder = hit.id;
          st.ballPos = null;
          state.board.selectedCapId = null;
          lastTapInfo = { id: null, time: 0 };
          renderBoardView();
          showToast(`Ball -> ${hit.id}`);
          return;
        }
        lastTapInfo = { id: hit.id, time: now };

        pushUndo();
        activeDrag = {
          mode: "move",
          hit,
          startPt: pt,
          moved: false,
          liftY: isTouch ? -5.5 : 0
        };
        return;
      }

      if (tool === "draw") {
        pushUndo();
        if (hit && hit.kind === "ball") {
          activeDrag = {
            mode: "draw-ball",
            startPt: { x: hit.x, y: hit.y },
            points: [{ x: hit.x, y: hit.y }, pt]
          };
        } else if (hit) {
          activeDrag = {
            mode: "draw-swim",
            actorId: hit.id,
            points: [{ x: hit.x, y: hit.y }]
          };
        } else {
          activeDrag = {
            mode: "draw-ink",
            points: [pt]
          };
        }
      }
    };

    svg.onpointermove = (e) => {
      if (!activeDrag) return;
      const pt = PE.clientToPool(svg, e.clientX, e.clientY);
      const st = currentStep();

      if (activeDrag.mode === "erase") {
        if (eraseAtPoint(st, pt)) {
          activeDrag.erasedAny = true;
          renderBoardSvgOnly();
        }
        return;
      }

      if (activeDrag.mode === "move") {
        if (Math.hypot(pt.x - activeDrag.startPt.x, pt.y - activeDrag.startPt.y) > 1.2) {
          activeDrag.moved = true;
        }
        const tx = PE.mapX(pt.x);
        const ty = PE.mapY(pt.y + activeDrag.liftY);
        if (activeDrag.hit.kind === "ball") {
          st.ballHolder = null;
          st.ballPos = { x: tx, y: ty };
        } else {
          const list = activeDrag.hit.kind === "offense" ? st.offense : activeDrag.hit.kind === "defense" ? st.defense : st.gk ? [st.gk] : [];
          const cap = list.find((c) => c.id === activeDrag.hit.id);
          if (cap) {
            cap.x = tx;
            cap.y = ty;
          }
        }
        renderBoardSvgOnly({ dragReticle: activeDrag.liftY !== 0 ? { x: tx, y: ty } : null });
        return;
      }

      if (activeDrag.mode === "draw-ball") {
        const snapCap = PE.hitTestPiece(pt, st, false);
        const inGoal = pt.x >= 36 && pt.x <= 64 && pt.y <= 11.5;
        let endPt = pt;
        let kind = "pass";
        let snapTarget = null;
        if (inGoal) {
          endPt = { x: Math.max(41, Math.min(59, pt.x)), y: 6.5 };
          kind = "shot";
          snapTarget = endPt;
        } else if (snapCap && snapCap.kind !== "ball") {
          endPt = { x: snapCap.x, y: snapCap.y };
          snapTarget = endPt;
        }
        activeDrag.kind = kind;
        activeDrag.snapCap = snapCap;
        activeDrag.points = [activeDrag.startPt, endPt];
        renderBoardSvgOnly({
          previewStroke: { kind, points: activeDrag.points, snapTarget }
        });
        return;
      }

      if (activeDrag.mode === "draw-swim" || activeDrag.mode === "draw-ink") {
        const last = activeDrag.points[activeDrag.points.length - 1];
        if (Math.hypot(pt.x - last.x, pt.y - last.y) >= 1.6) {
          activeDrag.points.push(pt);
          renderBoardSvgOnly({
            previewStroke: {
              kind: activeDrag.mode === "draw-ink" ? "ink" : "swim",
              color: state.board.inkColor,
              dashed: state.board.dashedMode,
              points: activeDrag.points
            }
          });
        }
      }
    };

    svg.onpointerup = () => {
      const hud = document.getElementById("boardLandHud");
      if (hud) hud.classList.remove("drawing-dim");
      if (!activeDrag) return;
      const st = currentStep();
      const drag = activeDrag;
      activeDrag = null;

      if (drag.mode === "move") {
        if (!drag.moved && drag.hit.kind !== "ball") {
          state.board.undoStack.pop(); // no movement occurred
          state.board.selectedCapId = state.board.selectedCapId === drag.hit.id ? null : drag.hit.id;
          renderBoardView();
          return;
        }
        // If ball dropped near a cap, snap possession cleanly
        if (drag.hit.kind === "ball" && st.ballPos) {
          const receiver = PE.hitTestPiece(st.ballPos, st, false);
          if (receiver && receiver.kind !== "ball") {
            st.ballHolder = receiver.id;
            st.ballPos = null;
            showToast(`Possession -> ${receiver.id}`);
          }
        }
        renderBoardView();
        return;
      }

      if (drag.mode === "draw-ball" && drag.points.length >= 2) {
        const dist = Math.hypot(drag.points[1].x - drag.points[0].x, drag.points[1].y - drag.points[0].y);
        if (dist >= 4) {
          st.routes.push({
            kind: drag.kind || "pass",
            points: drag.points
          });
        } else {
          state.board.undoStack.pop();
        }
        renderBoardView();
        return;
      }

      if (drag.mode === "draw-swim") {
        if (drag.points.length >= 2) {
          st.routes.push({
            kind: state.board.dashedMode ? "option" : "swim",
            points: drag.points
          });
        } else {
          state.board.undoStack.pop();
        }
        renderBoardView();
        return;
      }

      if (drag.mode === "draw-ink") {
        if (drag.points.length >= 3) {
          st.inkStrokes.push({
            color: state.board.inkColor,
            dashed: state.board.dashedMode,
            width: 1.35,
            points: drag.points
          });
        } else {
          state.board.undoStack.pop();
        }
        renderBoardView();
        return;
      }

      if (drag.mode === "erase" && !drag.erasedAny) {
        state.board.undoStack.pop();
      }
      renderBoardView();
    };
  }

  function eraseAtPoint(st, pt) {
    const prevR = st.routes.length;
    const prevI = st.inkStrokes.length;
    st.routes = st.routes.filter((r) => !PE.pointNearPolyline(pt, r.points, 4.4));
    st.inkStrokes = st.inkStrokes.filter((s) => !PE.pointNearPolyline(pt, s.points, 4.4));
    return st.routes.length !== prevR || st.inkStrokes.length !== prevI;
  }

  // =========================================================================
  // ADAPTIVE INSIGHTS SHEET (Portrait Bottom Sheet <-> Landscape Right Drawer)
  // =========================================================================

  function openInsights(detent = "half") {
    state.insights.detent = state.orientation === "landscape" ? "full" : detent;
    syncInsightsPanel();
  }

  function closeInsights() {
    state.insights.detent = "closed";
    syncInsightsPanel();
  }

  function syncInsightsPanel() {
    const panel = document.getElementById("insightsPanel");
    const scrim = document.getElementById("insightsScrim");
    const playName = document.getElementById("insightsPlayName");
    const detentBtn = document.getElementById("insightsDetentBtn");
    const closeBtn = document.getElementById("insightsCloseBtn");

    panel.dataset.detent = state.insights.detent;
    scrim.classList.toggle("open", state.insights.detent === "full" && state.orientation === "portrait");
    playName.textContent = state.board.title;
    detentBtn.innerHTML = state.insights.detent === "full" ? "Half" : "Full";
    detentBtn.style.display = state.orientation === "landscape" ? "none" : "inline-flex";
    closeBtn.innerHTML = ICONS.close;

    detentBtn.onclick = () => {
      state.insights.detent = state.insights.detent === "full" ? "half" : "full";
      syncInsightsPanel();
    };
    closeBtn.onclick = closeInsights;
    scrim.onclick = closeInsights;

    document.querySelectorAll("#insightsSegments .segmented-item").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.seg === state.insights.segment);
      btn.onclick = () => {
        state.insights.segment = btn.dataset.seg;
        syncInsightsPanel();
      };
    });

    renderInsightsBody();
    if (state.tab === "board") renderBoardSvgOnly(); // Show/hide Review pins automatically!
  }

  let aiTimerInterval = null;
  async function runAiInsights() {
    if (state.insights.aiRunning) return;
    state.insights.aiRunning = true;
    state.insights.aiElapsedSec = 0;
    renderInsightsBody();
    aiTimerInterval = setInterval(() => {
      state.insights.aiElapsedSec += 1;
      const el = document.getElementById("aiElapsedSpan");
      if (el) el.textContent = `${state.insights.aiElapsedSec}s`;
    }, 1000);

    try {
      const st = currentStep();
      const res = await fetch("/api/coach/review-play", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: state.board.title,
          offense: st.offense,
          defense: st.defense,
          ballHolder: st.ballHolder,
          routes: st.routes
        })
      });
      if (res.ok) {
        const data = await res.json();
        const rawIssues = data.issues || data.review?.issues || [];
        if (rawIssues.length) {
          state.insights.aiResult = {
            summary: data.summary || data.review?.summary || "AI tactical audit complete.",
            issues: rawIssues.slice(0, 3).map((it, i) => ({
              title: it.title || it.label || `Tactical Check ${i + 1}`,
              body: it.detail || it.fix || it.description || String(it),
              x: it.x ?? (35 + i * 16),
              y: it.y ?? (18 + i * 8)
            }))
          };
        }
      }
    } catch {
      // Fall back gracefully to local tactical audit
    } finally {
      clearInterval(aiTimerInterval);
      state.insights.aiRunning = false;
      if (!state.insights.aiResult) {
        state.insights.aiResult = {
          summary: "Local Tactical Engine verified spacing, passing angles, and weak-side post timing.",
          issues: getBoardReviewPins()
        };
      }
      renderInsightsBody();
      if (state.tab === "board") renderBoardSvgOnly();
    }
  }

  function renderInsightsBody() {
    const body = document.getElementById("insightsBody");
    const seg = state.insights.segment;

    if (seg === "steps") {
      body.innerHTML = state.board.steps
        .map(
          (st, i) => `
          <div class="insight-card ${i === state.board.stepIndex ? "active-pin" : ""}" data-jump-step="${i}" style="cursor:pointer;">
            <div class="insight-card-head">
              <span class="pin-dot">${i + 1}</span>
              <span class="insight-card-title">${esc(st.title || `Step ${i + 1}`)}</span>
              <span class="telemetry-pill">${st.ballHolder || "Open"}</span>
            </div>
            <p class="insight-card-body">${esc(st.description || "Tap to jump to this step on the pool.")}</p>
          </div>`
        )
        .join("");
      body.querySelectorAll("[data-jump-step]").forEach((card) => {
        card.onclick = () => {
          state.board.stepIndex = Number(card.dataset.jumpStep);
          renderBoardView();
          renderInsightsBody();
        };
      });
      return;
    }

    if (seg === "review") {
      const pins = getBoardReviewPins();
      const optInHtml = state.insights.aiRunning
        ? `<div class="ai-optin-banner">
             <div style="display:flex;align-items:center;justify-content:space-between;">
               <strong>Analyzing spacing & passing lanes...</strong>
               <span class="telemetry-pill accent" id="aiElapsedSpan">${state.insights.aiElapsedSec}s</span>
             </div>
             <p class="insight-card-body">Checking 2m seal, drop coverage angles, and numbered pin placement.</p>
           </div>`
        : !state.insights.aiResult
        ? `<div class="ai-optin-banner">
             <strong style="font-size:13.5px;">Run AI Insights on this play?</strong>
             <p class="insight-card-body">Local pins 1–3 are shown immediately. Run Gemini tactical audit on demand for live coaching fixes.</p>
             <div class="ai-optin-actions">
               <button type="button" class="btn-primary" id="runAiInsightsBtn" style="flex:1;min-height:38px;">Run AI Insights</button>
               <button type="button" class="btn-secondary" id="dismissAiInsightsBtn" style="min-height:38px;">Not now</button>
             </div>
           </div>`
        : `<div class="telemetry-pill success" style="align-self:flex-start;">AI Audit Ready · Tap pins 1–3 on pool</div>`;

      body.innerHTML =
        optInHtml +
        pins
          .map(
            (pin, idx) => `
          <div class="insight-card ${state.insights.activeReviewPin === idx ? "active-pin" : ""}" data-select-pin="${idx}" style="cursor:pointer;">
            <div class="insight-card-head">
              <span class="pin-dot">${idx + 1}</span>
              <span class="insight-card-title">${esc(pin.title)}</span>
            </div>
            <p class="insight-card-body">${esc(pin.body)}</p>
          </div>`
          )
          .join("");

      const runBtn = document.getElementById("runAiInsightsBtn");
      if (runBtn) runBtn.onclick = runAiInsights;
      const disBtn = document.getElementById("dismissAiInsightsBtn");
      if (disBtn) disBtn.onclick = () => { state.insights.aiResult = { summary: "Local", issues: pins }; renderInsightsBody(); };
      body.querySelectorAll("[data-select-pin]").forEach((card) => {
        card.onclick = () => {
          state.insights.activeReviewPin = Number(card.dataset.selectPin);
          renderInsightsBody();
          renderBoardSvgOnly();
        };
      });
      return;
    }

    if (seg === "spotlight") {
      const st = currentStep();
      const roles = [
        { id: "O1", role: "Left Wing (2m)", note: "Hold sideline width to stretch X1 and open the weak-post window." },
        { id: "O2", role: "Left Post (2m)", note: "Seal X5 on back hip; elevate for 1-touch bar-in catch." },
        { id: "O3", role: "Right Post (2m)", note: "Show high target hand to force X5's strong-side slide." },
        { id: "O4", role: "Left Flat (5.5m)", note: "Elevate high on eggbeater to freeze X2 before swinging dry." },
        { id: "O5", role: "Right Flat (5.5m)", note: "Primary decision-maker: 1 high pump -> snap cross-post pass." },
        { id: "O6", role: "Right Wing (2m)", note: "Pin X4 wide; threaten near-wing pop shot if X4 pinches." }
      ].filter((r) => st.offense.some((o) => o.id === r.id));

      body.innerHTML = `
        <p class="insight-card-body">Tap any cap below to spotlight their lane on the pool.</p>
        ${roles
          .map(
            (r) => `
          <div class="insight-card ${state.board.spotlightId === r.id ? "active-pin" : ""}" data-spot-cap="${r.id}" style="cursor:pointer;">
            <div class="insight-card-head">
              <span class="telemetry-pill accent">${r.id}</span>
              <span class="insight-card-title">${esc(r.role)}</span>
            </div>
            <p class="insight-card-body">${esc(r.note)}</p>
          </div>`
          )
          .join("")}
      `;
      body.querySelectorAll("[data-spot-cap]").forEach((el) => {
        el.onclick = () => {
          const id = el.dataset.spotCap;
          state.board.spotlightId = state.board.spotlightId === id ? null : id;
          renderInsightsBody();
          renderBoardSvgOnly();
        };
      });
      return;
    }

    // Counters tab
    body.innerHTML = `
      <div class="insight-card">
        <div class="insight-card-head"><span class="telemetry-pill gold">COUNTER 1</span><span class="insight-card-title">If X2 Drops Early Into #2 Lane</span></div>
        <p class="insight-card-body">#5 immediately pops a quick skip back to #4 for a step-in 5m shot before X2 can recover up.</p>
      </div>
      <div class="insight-card">
        <div class="insight-card-head"><span class="telemetry-pill accent">COUNTER 2</span><span class="insight-card-title">If X5 Stays Home on Weak Post</span></div>
        <p class="insight-card-body">#5 feeds strong-side post #3 directly on the inside water or dumps wide to #6 for the quick near-post shot.</p>
      </div>
      <div class="insight-card">
        <div class="insight-card-head"><span class="telemetry-pill success">DEFENSIVE STOP</span><span class="insight-card-title">How 5-on-6 Defends This</span></div>
        <p class="insight-card-body">X3 seals #5's near corner with left arm straight up while X2 drops 1.5m into the diagonal cross-post window.</p>
      </div>
    `;
  }

  // =========================================================================
  // BOARD MODALS (Rename, Add Pieces & Formations, Clear Menu, AI Text-to-Play)
  // =========================================================================

  function openModal(title, html, onBind) {
    document.getElementById("modalTitle").textContent = title;
    document.getElementById("modalBody").innerHTML = html;
    document.getElementById("modalCloseBtn").innerHTML = ICONS.close;
    document.getElementById("modalCloseBtn").onclick = closeModal;
    document.getElementById("modalScrim").classList.add("open");
    document.getElementById("modalScrim").onclick = (e) => {
      if (e.target.id === "modalScrim") closeModal();
    };
    if (onBind) onBind();
  }

  function closeModal() {
    document.getElementById("modalScrim").classList.remove("open");
  }

  function openRenamePlayModal() {
    openModal(
      "Rename Play",
      `
        <input class="mobile-input" id="renameInput" value="${esc(state.board.title)}" placeholder="Play Call Name" />
        <button type="button" class="btn-primary" id="saveRenameBtn">Save Title</button>
      `,
      () => {
        const inp = document.getElementById("renameInput");
        inp.focus();
        document.getElementById("saveRenameBtn").onclick = () => {
          const val = inp.value.trim();
          if (val) state.board.title = val;
          closeModal();
          renderChrome();
          renderBoardView();
        };
      }
    );
  }

  function findOpenSpot(st, defaultX, defaultY) {
    const all = [...st.offense, ...st.defense, ...(st.gk ? [st.gk] : [])];
    for (let dx = 0; dx <= 30; dx += 6) {
      for (const sgn of [1, -1]) {
        const tx = PE.mapX(defaultX + dx * sgn);
        const ty = PE.mapY(defaultY);
        if (all.every((c) => Math.hypot(c.x - tx, c.y - ty) >= 7.5)) return { x: tx, y: ty };
      }
    }
    return { x: defaultX, y: defaultY };
  }

  function openAddPieceModal() {
    const st = currentStep();
    const canOff = st.offense.length < 7;
    const canDef = st.defense.length < 6;
    const canGk = !st.gk;
    const canBall = !st.ballHolder && !st.ballPos;

    openModal(
      "Add Pieces & Formations",
      `
        <div style="font-size:12px;font-weight:700;color:var(--ink-muted);text-transform:uppercase;">1-Tap Add Piece (Open-Spot Placement)</div>
        <div style="display:grid;grid-template-columns:repeat(2,1fr);gap:8px;">
          <button type="button" class="btn-secondary" id="addOffBtn" ${canOff ? "" : "disabled"}>+ Offense (${st.offense.length}/7)</button>
          <button type="button" class="btn-secondary" id="addDefBtn" ${canDef ? "" : "disabled"}>+ Defense (${st.defense.length}/6)</button>
          <button type="button" class="btn-secondary" id="addGkBtn" ${canGk ? "" : "disabled"}>+ Goalkeeper (${st.gk ? 1 : 0}/1)</button>
          <button type="button" class="btn-secondary" id="addBallBtn" ${canBall ? "" : "disabled"}>+ Ball</button>
        </div>
        <div style="font-size:12px;font-weight:700;color:var(--ink-muted);text-transform:uppercase;margin-top:6px;">Load Formation Preset</div>
        <div style="display:grid;grid-template-columns:repeat(2,1fr);gap:8px;">
          ${Object.entries(FORMATION_PRESETS)
            .map(
              ([k, p]) =>
                `<button type="button" class="btn-secondary" data-preset="${k}">${esc(k.toUpperCase())} · ${esc(p.name.split("(")[0].trim())}</button>`
            )
            .join("")}
        </div>
      `,
      () => {
        document.getElementById("addOffBtn").onclick = () => {
          pushUndo();
          const num = String(st.offense.length + 1);
          const spot = findOpenSpot(st, 50, 38);
          st.offense.push({ id: `O${num}`, num, x: spot.x, y: spot.y });
          closeModal();
          renderBoardView();
          showToast(`Added Offense #${num}`);
        };
        document.getElementById("addDefBtn").onclick = () => {
          pushUndo();
          const num = `X${st.defense.length + 1}`;
          const spot = findOpenSpot(st, 50, 26);
          st.defense.push({ id: num, num, x: spot.x, y: spot.y });
          closeModal();
          renderBoardView();
          showToast(`Added Defense ${num}`);
        };
        document.getElementById("addGkBtn").onclick = () => {
          pushUndo();
          st.gk = { id: "GK", num: "GK", x: 50, y: 10.2 };
          closeModal();
          renderBoardView();
        };
        document.getElementById("addBallBtn").onclick = () => {
          pushUndo();
          st.ballPos = { x: 50, y: 34 };
          closeModal();
          renderBoardView();
        };
        document.querySelectorAll("[data-preset]").forEach((btn) => {
          btn.onclick = () => {
            const p = FORMATION_PRESETS[btn.dataset.preset];
            pushUndo();
            state.board.title = p.name;
            state.board.steps = [
              {
                title: `Step 1: ${p.name}`,
                description: "Formation loaded — drag caps or draw routes.",
                offense: clone(p.offense),
                defense: clone(p.defense),
                gk: clone(p.gk),
                ballHolder: p.ballHolder,
                ballPos: null,
                routes: [],
                inkStrokes: []
              }
            ];
            state.board.stepIndex = 0;
            state.board.selectedCapId = null;
            state.insights.aiResult = null;
            closeModal();
            renderChrome();
            renderBoardView();
            showToast(`Loaded ${p.name}`);
          };
        });
      }
    );
  }

  function openClearModal() {
    const st = currentStep();
    openModal(
      "Clear Pool",
      `
        <button type="button" class="btn-secondary" id="clearInkBtn">Clear Freehand Ink Only</button>
        <button type="button" class="btn-secondary" id="clearRoutesBtn">Clear Swim & Pass Routes</button>
        <button type="button" class="btn-secondary" id="clearBlankBtn" style="border-color:var(--danger);color:var(--danger);">Blank Pool (Remove All Pieces)</button>
      `,
      () => {
        const undoRef = () => {
          if (state.board.undoStack.length) {
            const prev = state.board.undoStack.pop();
            state.board.steps = prev.steps;
            state.board.stepIndex = prev.stepIndex;
            renderBoardView();
          }
        };
        document.getElementById("clearInkBtn").onclick = () => {
          pushUndo();
          st.inkStrokes = [];
          closeModal();
          renderBoardView();
          showToast("Cleared freehand ink", undoRef);
        };
        document.getElementById("clearRoutesBtn").onclick = () => {
          pushUndo();
          st.routes = [];
          st.inkStrokes = [];
          closeModal();
          renderBoardView();
          showToast("Cleared routes & ink", undoRef);
        };
        document.getElementById("clearBlankBtn").onclick = () => {
          pushUndo();
          st.offense = [];
          st.defense = [];
          st.gk = null;
          st.ballHolder = null;
          st.ballPos = null;
          st.routes = [];
          st.inkStrokes = [];
          closeModal();
          renderBoardView();
          showToast("Cleared pool", undoRef);
        };
      }
    );
  }

  function openAiBuilderModal() {
    openModal(
      "AI Play Builder",
      `
        <p class="insight-card-body">Describe a water polo play in plain coaching language — Gemini generates live animated steps directly on your board.</p>
        <textarea class="mobile-input" id="aiPlayPrompt" rows="3" style="height:auto;padding:10px;" placeholder="e.g. 4-2 man-up swing from 4 to 5, pump fake near post, cross-pass to 2 on the weak post..."></textarea>
        <div style="display:flex;gap:6px;flex-wrap:wrap;">
          <button type="button" class="filter-pill" data-ai-sample="3-3 umbrella man-up skip pass from left wing 1 to weak right wing 5 for quick shot">3-3 Skip-5</button>
          <button type="button" class="filter-pill" data-ai-sample="6-on-6 backdoor drive from 2-spot against full press with wet entry from 3">Backdoor Drive</button>
        </div>
        <button type="button" class="btn-primary" id="runAiPlayBtn">${ICONS.sparkle}<span>Build Play on Board</span></button>
      `,
      () => {
        const ta = document.getElementById("aiPlayPrompt");
        document.querySelectorAll("[data-ai-sample]").forEach((btn) => {
          btn.onclick = () => { ta.value = btn.dataset.aiSample; };
        });
        document.getElementById("runAiPlayBtn").onclick = async () => {
          const prompt = ta.value.trim();
          if (!prompt) return;
          const btn = document.getElementById("runAiPlayBtn");
          btn.textContent = "Generating play...";
          btn.disabled = true;
          try {
            const res = await fetch("/api/coach/text-to-play", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ prompt })
            });
            if (res.ok) {
              const data = await res.json();
              const play = data.play || data;
              if (play && Array.isArray(play.steps) && play.steps.length) {
                loadPlayIntoBoard(play);
                closeModal();
                showToast(`Built "${state.board.title}"`);
                return;
              }
            }
          } catch {
            // fallback below
          }
          // Smart instant fallback if no Gemini key is configured locally
          const key = /3-3|umbrella|skip/i.test(prompt) ? "3-3" : /drop|zone/i.test(prompt) ? "m-drop" : /drive|press/i.test(prompt) ? "6-on-6" : "4-2";
          const p = FORMATION_PRESETS[key];
          pushUndo();
          state.board.title = prompt.slice(0, 30);
          state.board.steps = [
            {
              title: "Step 1: AI Generated Setup",
              description: prompt,
              offense: clone(p.offense),
              defense: clone(p.defense),
              gk: clone(p.gk),
              ballHolder: p.ballHolder,
              ballPos: null,
              routes: [{ kind: "pass", points: [{ x: 28, y: 35 }, { x: 72, y: 34 }] }],
              inkStrokes: []
            }
          ];
          state.board.stepIndex = 0;
          closeModal();
          renderChrome();
          renderBoardView();
          showToast("Built play on Coach Board");
        };
      }
    );
  }

  function loadPlayIntoBoard(play) {
    pushUndo();
    state.board.title = play.teamCallName || play.traditionalName || play.title || "Custom Play";
    state.board.steps = (play.steps || []).map((s, idx) => {
      const routes = [];
      const all = [...(s.offense || []), ...(s.defense || [])];
      if (s.passFrom && s.passTo) {
        const a = all.find((x) => x.id === s.passFrom);
        const b = all.find((x) => x.id === s.passTo);
        if (a && b) routes.push({ kind: "pass", points: [{ x: a.x, y: a.y }, { x: b.x, y: b.y }] });
      }
      if (s.shotTo && s.ballHolder) {
        const a = all.find((x) => x.id === s.ballHolder);
        if (a) routes.push({ kind: "shot", points: [{ x: a.x, y: a.y }, { x: s.shotTo.x, y: s.shotTo.y }] });
      }
      return {
        title: s.title || `Step ${idx + 1}`,
        description: s.description || "",
        offense: clone(s.offense || FORMATION_PRESETS["4-2"].offense),
        defense: clone(s.defense || FORMATION_PRESETS["4-2"].defense),
        gk: { id: "GK", num: "GK", x: 50, y: 10.2 },
        ballHolder: s.ballHolder || "O4",
        ballPos: null,
        routes,
        inkStrokes: []
      };
    });
    if (!state.board.steps.length) {
      state.board.steps = [
        {
          title: "Step 1",
          description: play.overallDescription || "",
          offense: clone(FORMATION_PRESETS["4-2"].offense),
          defense: clone(FORMATION_PRESETS["4-2"].defense),
          gk: { id: "GK", num: "GK", x: 50, y: 10.2 },
          ballHolder: "O4",
          ballPos: null,
          routes: [],
          inkStrokes: []
        }
      ];
    }
    state.board.stepIndex = 0;
    state.board.selectedCapId = null;
    state.insights.aiResult = null;
    if (state.role !== "coach") state.role = "coach";
    document.body.dataset.role = "coach";
    switchTab("board");
  }

  // =========================================================================
  // SURFACE 2: PLAYBOOK HUB (Plays, Zone Lab, Situations, Glossary)
  // =========================================================================

  const ZONE_SCHEMES = {
    "1-on-1": {
      label: "1-on-1 Press",
      armRule: "Near-side arm high to take away near-post corner; hips square so shooter can't step inside.",
      gkRule: "GK owns cross-cage far post and explodes laterally on any dry skip."
    },
    "m-drop": {
      label: "M-Drop Zone",
      armRule: "X2 & X4 sag into 2m channel forming an 'M'; crash arms up immediately on any flat shot rise.",
      gkRule: "GK plays slightly deeper to read perimeter skips over the drop while trusting near-post hands."
    },
    "2-4": {
      label: "2-4 Slough",
      armRule: "Strong-side flat defender sloughs halfway to 2m center, recovering out with near-side arm extended.",
      gkRule: "GK tracks ball-side post on entry fake, ready to burst cross-cage on perimeter kickout."
    },
    gapping: {
      label: "5-on-6 Gapping",
      armRule: "Top blockers split the lane between shooters and posts, raising inside arm straight up on shot rise.",
      gkRule: "GK commits to cross-cage corner and anticipates quick 2m post tip-ins."
    }
  };

  function computeZoneOverlay(scheme, shooterId) {
    const off = FORMATION_PRESETS["m-drop"].offense;
    const def = scheme === "1-on-1" ? FORMATION_PRESETS["6-on-6"].defense : FORMATION_PRESETS["m-drop"].defense;
    const shooter = off.find((c) => c.id === shooterId) || off[3];
    const isLeft = shooter.x < 50;
    // Field blocker takes near post; GK takes far post
    const nearPostX = isLeft ? 39 : 61;
    const midGoalX = 50;
    const farPostX = isLeft ? 61 : 39;
    return {
      offense: off,
      defense: def,
      ballHolder: shooter.id,
      zoneOverlay: {
        shooter,
        blockPts: `${shooter.x},${shooter.y} ${nearPostX},7.5 ${midGoalX},7.5`,
        gkPts: `${shooter.x},${shooter.y} ${midGoalX},7.5 ${farPostX},7.5`
      }
    };
  }

  function renderPlaybookView() {
    const container = document.getElementById("view-playbook");
    const pb = state.playbook;
    const cats = ["All", "6-on-5", "6-on-6", "Defense", "Counter"];

    const subTabs = [
      { id: "plays", label: "Plays" },
      { id: "zone", label: "Zone Lab" },
      { id: "situations", label: "Situations" },
      { id: "glossary", label: "Glossary" }
    ];

    let bodyHtml = "";
    if (pb.subTab === "plays") {
      const q = pb.search.trim().toLowerCase();
      const filtered = pb.plays.filter((p) => {
        const matchesCat =
          pb.category === "All" ||
          (p.category || "").toLowerCase().includes(pb.category.toLowerCase()) ||
          (pb.category === "Defense" && p.side === "defense");
        const matchesQ =
          !q ||
          (p.teamCallName || "").toLowerCase().includes(q) ||
          (p.traditionalName || "").toLowerCase().includes(q) ||
          (p.formation || "").toLowerCase().includes(q);
        return matchesCat && matchesQ;
      });

      bodyHtml = `
        <div class="scroll-content">
          <div class="pill-scroller" style="margin-bottom:9px;">
            ${cats
              .map(
                (c) => `<button type="button" class="filter-pill gold-active ${pb.category === c ? "active" : ""}" data-pb-cat="${c}">${c}</button>`
              )
              .join("")}
            <span class="telemetry-pill" style="margin-left:auto;">${filtered.length} plays</span>
          </div>
          <div class="play-grid">
            ${filtered
              .slice(0, 36)
              .map(
                (play) => `
                <button type="button" class="play-card" data-open-play="${esc(play.id)}">
                  ${PE.renderPoolThumbMarkup(play)}
                  <div class="play-card-meta">
                    <span class="play-badge">${esc(play.category || play.formation || "Play")}</span>
                    <span style="font-family:var(--font-mono);font-size:10px;color:var(--ink-muted);">${(play.steps || []).length} steps</span>
                  </div>
                  <div class="play-card-call">${esc(play.teamCallName || play.traditionalName)}</div>
                  <div class="play-card-sub">${esc(play.traditionalName || play.overallDescription || "")}</div>
                </button>`
              )
              .join("")}
          </div>
        </div>
      `;
    } else if (pb.subTab === "zone") {
      const z = computeZoneOverlay(pb.zoneScheme, pb.zoneShooter);
      const spec = ZONE_SCHEMES[pb.zoneScheme];
      bodyHtml = `
        <div class="zone-lab-layout">
          <div class="zone-lab-pool-col">
            <div class="pool-stage">
              ${PE.renderPoolSvgMarkup({
                id: "zonePoolSvg",
                offense: z.offense,
                defense: z.defense,
                ballHolder: z.ballHolder,
                zoneOverlay: z.zoneOverlay
              })}
            </div>
            <div class="pill-scroller">
              ${Object.entries(ZONE_SCHEMES)
                .map(
                  ([k, v]) =>
                    `<button type="button" class="filter-pill ${pb.zoneScheme === k ? "active" : ""}" data-zone-scheme="${k}">${v.label}</button>`
                )
                .join("")}
            </div>
          </div>
          <div class="zone-lab-info-col">
            <div class="surface-card">
              <div style="font-size:11px;font-weight:700;color:var(--ink-muted);text-transform:uppercase;">Shooter Spot</div>
              <div style="display:grid;grid-template-columns:repeat(5,1fr);gap:6px;">
                ${["O1", "O2", "O3", "O4", "O5"]
                  .map(
                    (id) =>
                      `<button type="button" class="filter-pill gold-active ${pb.zoneShooter === id ? "active" : ""}" data-zone-shooter="${id}" style="padding:0;text-align:center;">#${id.slice(1)}</button>`
                  )
                  .join("")}
              </div>
              <div class="insight-card">
                <div class="insight-card-head"><span class="telemetry-pill accent">FIELD BLOCKER</span><span class="insight-card-title">Near-Post Split</span></div>
                <p class="insight-card-body">${esc(spec.armRule)}</p>
              </div>
              <div class="insight-card">
                <div class="insight-card-head"><span class="telemetry-pill gold">GOALKEEPER</span><span class="insight-card-title">Cross-Cage Ownership</span></div>
                <p class="insight-card-body">${esc(spec.gkRule)}</p>
              </div>
            </div>
          </div>
        </div>
      `;
    } else if (pb.subTab === "situations") {
      bodyHtml = `
        <div class="scroll-content" style="display:flex;flex-direction:column;gap:9px;">
          ${pb.situations
            .map(
              (sit) => `
              <div class="surface-card">
                <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
                  <span class="telemetry-pill accent">${esc(sit.category)}</span>
                </div>
                <strong style="font-family:var(--font-display);font-size:20px;text-transform:uppercase;">${esc(sit.title)}</strong>
                <p class="insight-card-body">${esc(sit.summary)}</p>
                <div style="display:flex;flex-direction:column;gap:5px;">
                  ${(sit.keyRules || []).map((r) => `<div style="font-size:12.5px;color:var(--ink);">• ${esc(r)}</div>`).join("")}
                </div>
              </div>`
            )
            .join("")}
        </div>
      `;
    } else {
      const q = pb.search.trim().toLowerCase();
      const terms = pb.glossary.filter(
        (g) => !q || g.term.toLowerCase().includes(q) || g.definition.toLowerCase().includes(q)
      );
      bodyHtml = `
        <div class="scroll-content" style="display:flex;flex-direction:column;gap:8px;">
          ${terms
            .map(
              (g) => `
              <div class="surface-card">
                <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
                  <strong style="font-family:var(--font-display);font-size:19px;text-transform:uppercase;">${esc(g.term)}</strong>
                  <span class="telemetry-pill">${esc(g.category || "General")}</span>
                </div>
                <p class="insight-card-body">${esc(g.definition)}</p>
              </div>`
            )
            .join("")}
        </div>
      `;
    }

    container.innerHTML = `
      <div class="hub-header">
        <div class="search-row">
          <input class="mobile-input" id="pbSearchInput" value="${esc(pb.search)}" placeholder="Search plays, formations, terms..." />
        </div>
        <div class="pill-scroller">
          ${subTabs
            .map(
              (st) =>
                `<button type="button" class="filter-pill ${pb.subTab === st.id ? "active" : ""}" data-pb-sub="${st.id}">${st.label}</button>`
            )
            .join("")}
        </div>
      </div>
      ${bodyHtml}
    `;

    const searchInp = document.getElementById("pbSearchInput");
    searchInp.oninput = (e) => {
      state.playbook.search = e.target.value;
      renderPlaybookView();
      const again = document.getElementById("pbSearchInput");
      if (again) {
        again.focus();
        again.setSelectionRange(again.value.length, again.value.length);
      }
    };
    container.querySelectorAll("[data-pb-sub]").forEach((btn) => {
      btn.onclick = () => { state.playbook.subTab = btn.dataset.pbSub; renderPlaybookView(); };
    });
    container.querySelectorAll("[data-pb-cat]").forEach((btn) => {
      btn.onclick = () => { state.playbook.category = btn.dataset.pbCat; renderPlaybookView(); };
    });
    container.querySelectorAll("[data-open-play]").forEach((card) => {
      card.onclick = () => {
        const play = state.playbook.plays.find((p) => p.id === card.dataset.openPlay);
        if (play) openPlayDetailModal(play);
      };
    });
    container.querySelectorAll("[data-zone-scheme]").forEach((btn) => {
      btn.onclick = () => { state.playbook.zoneScheme = btn.dataset.zoneScheme; renderPlaybookView(); };
    });
    container.querySelectorAll("[data-zone-shooter]").forEach((btn) => {
      btn.onclick = () => { state.playbook.zoneShooter = btn.dataset.zoneShooter; renderPlaybookView(); };
    });
  }

  function openPlayDetailModal(play) {
    let stepIdx = 0;
    const steps = play.steps || [];

    const renderDetail = () => {
      const s = steps[stepIdx] || { offense: [], defense: [] };
      const routes = [];
      const all = [...(s.offense || []), ...(s.defense || [])];
      if (s.passFrom && s.passTo) {
        const a = all.find((x) => x.id === s.passFrom);
        const b = all.find((x) => x.id === s.passTo);
        if (a && b) routes.push({ kind: "pass", points: [{ x: a.x, y: a.y }, { x: b.x, y: b.y }] });
      }
      if (s.shotTo && s.ballHolder) {
        const a = all.find((x) => x.id === s.ballHolder);
        if (a) routes.push({ kind: "shot", points: [{ x: a.x, y: a.y }, { x: s.shotTo.x, y: s.shotTo.y }] });
      }

      openModal(
        `${play.teamCallName || play.traditionalName}`,
        `
          <div class="pool-stage">
            ${PE.renderPoolSvgMarkup({
              offense: s.offense || [],
              defense: s.defense || [],
              ballHolder: s.ballHolder,
              routes
            })}
          </div>
          <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;">
            <div class="pill-scroller">
              ${steps
                .map((_, i) => `<button type="button" class="step-pill ${i === stepIdx ? "active" : ""}" data-modal-step="${i}">Step ${i + 1}</button>`)
                .join("")}
            </div>
            <span class="telemetry-pill accent">${esc(play.formation || play.category || "Play")}</span>
          </div>
          <div class="insight-card">
            <strong class="insight-card-title">${esc(s.title || play.traditionalName)}</strong>
            <p class="insight-card-body">${esc(s.description || play.overallDescription || "")}</p>
          </div>
          ${
            play.whenToUse
              ? `<div class="insight-card"><span class="telemetry-pill gold" style="align-self:flex-start;">WHEN TO USE</span><p class="insight-card-body">${esc(play.whenToUse)}</p></div>`
              : ""
          }
          <button type="button" class="btn-primary" id="openOnBoardBtn">${ICONS.board}<span>Open on Coach Board</span></button>
        `,
        () => {
          document.querySelectorAll("[data-modal-step]").forEach((b) => {
            b.onclick = () => { stepIdx = Number(b.dataset.modalStep); renderDetail(); };
          });
          document.getElementById("openOnBoardBtn").onclick = () => {
            closeModal();
            loadPlayIntoBoard(play);
          };
        }
      );
    };
    renderDetail();
  }

  // =========================================================================
  // SURFACE 3: FILM ROOM (Synced Video + 2D Pool Radar · Portrait & 56/44 Landscape)
  // =========================================================================

  function formatSec(sec) {
    const s = Math.max(0, Math.floor(Number(sec) || 0));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return `${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`;
  }

  function renderFilmView() {
    const container = document.getElementById("view-film");
    const f = state.film;
    const activeFilm = f.library[f.activeFilmIdx] || SHOWCASE_FILMS[0];
    const kfs = activeFilm.keyframes && activeFilm.keyframes.length ? activeFilm.keyframes : SHOWCASE_FILMS[0].keyframes;
    const kf = kfs[f.activeKeyframeIdx] || kfs[0];

    if (f.mode === "library") {
      container.innerHTML = `
        <div class="hub-header">
          <div class="search-row">
            <input class="mobile-input" id="filmSearchInput" value="${esc(f.searchQuery)}" placeholder="Search NCAA / Club water polo YouTube..." />
            <button type="button" class="icon-chip-btn accent" id="filmSearchGoBtn">Go</button>
          </div>
          <div class="pill-scroller">
            <button type="button" class="filter-pill" id="filmBackViewerBtn">Synced Viewer</button>
            <button type="button" class="filter-pill active">Team Film Library (${f.library.length})</button>
          </div>
        </div>
        <div class="scroll-content">
          <div class="film-library-grid">
            ${f.library
              .map(
                (item, idx) => `
                <button type="button" class="film-lib-card" data-pick-film="${idx}">
                  <div class="film-lib-thumb">
                    <span>${esc((item.tags && item.tags[0]) || "GAME FILM")}</span>
                    <span style="color:#FFD43B;font-size:9px;">${(item.keyframes || []).length || 3} CLIPS</span>
                  </div>
                  <div class="film-lib-info">
                    <div class="film-lib-title">${esc(item.title)}</div>
                    <div class="film-lib-meta">${esc(item.channelTitle || "Team Film")} · ${esc(item.gameDate || "Synced")}</div>
                    <div style="display:flex;gap:4px;margin-top:2px;">
                      ${(item.tags || []).slice(0, 3).map((t) => `<span class="play-badge">${esc(t)}</span>`).join("")}
                    </div>
                  </div>
                </button>`
              )
              .join("")}
          </div>
          ${
            f.searchResults.length
              ? `
              <div style="margin:12px 0 6px;font-family:var(--font-mono);font-size:11px;color:var(--accent);">YOUTUBE WATER POLO RESULTS</div>
              <div class="film-library-grid">
                ${f.searchResults
                  .slice(0, 8)
                  .map(
                    (v, i) => `
                    <button type="button" class="film-lib-card" data-yt-pick="${i}">
                      <div class="film-lib-thumb">
                        ${v.thumbnail ? `<img src="${esc(v.thumbnail)}" alt="" />` : `<span>YOUTUBE</span>`}
                      </div>
                      <div class="film-lib-info">
                        <div class="film-lib-title">${esc(v.title)}</div>
                        <div class="film-lib-meta">${esc(v.channelTitle || "YouTube")}</div>
                      </div>
                    </button>`
                  )
                  .join("")}
              </div>`
              : ""
          }
        </div>
      `;

      document.getElementById("filmBackViewerBtn").onclick = () => { f.mode = "viewer"; renderFilmView(); };
      document.getElementById("filmSearchGoBtn").onclick = async () => {
        const q = document.getElementById("filmSearchInput").value.trim();
        f.searchQuery = q;
        if (!q) return;
        showToast(`Searching YouTube for "${q}"...`);
        try {
          const res = await fetch(`/api/youtube/search?q=${encodeURIComponent(q)}&maxResults=8`);
          if (res.ok) {
            const data = await res.json();
            f.searchResults = data.videos || data.items || [];
            renderFilmView();
          }
        } catch {
          showToast("Search unavailable offline");
        }
      };
      container.querySelectorAll("[data-pick-film]").forEach((el) => {
        el.onclick = () => {
          f.activeFilmIdx = Number(el.dataset.pickFilm);
          f.activeKeyframeIdx = 0;
          f.videoPlaying = false;
          f.mode = "viewer";
          renderFilmView();
        };
      });
      container.querySelectorAll("[data-yt-pick]").forEach((el) => {
        el.onclick = () => {
          const v = f.searchResults[Number(el.dataset.ytPick)];
          if (!v) return;
          f.library.unshift({
            videoId: v.videoId || v.id,
            title: v.title,
            channelTitle: v.channelTitle,
            gameDate: "New Scan",
            tags: ["YouTube", "Live"],
            coachNotes: "Tap Re-scan to extract Gemini 1.5fps visual timeline plays from this match.",
            keyframes: clone(SHOWCASE_FILMS[0].keyframes)
          });
          f.activeFilmIdx = 0;
          f.activeKeyframeIdx = 0;
          f.mode = "viewer";
          renderFilmView();
          showToast("Loaded into Synced Film Viewer");
        };
      });
      return;
    }

    // Synced Film Viewer (Portrait stacked <-> Landscape 56/44 Cinema Split!)
    const startSec = kf.playStartSec ?? kf.tSec ?? 0;
    const ytSrc = `https://www.youtube-nocookie.com/embed/${encodeURIComponent(activeFilm.videoId)}?start=${Math.floor(startSec)}&autoplay=1&playsinline=1&rel=0`;

    container.innerHTML = `
      <div class="film-view-wrap">
        <div class="hub-header" style="padding:6px 10px;gap:6px;flex-direction:row;align-items:center;justify-content:space-between;">
          <div style="min-width:0;display:flex;align-items:center;gap:6px;">
            <button type="button" class="icon-chip-btn" id="openFilmLibBtn">Library</button>
            <strong style="font-family:var(--font-display);font-size:17px;text-transform:uppercase;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(activeFilm.title)}</strong>
          </div>
          <div style="display:flex;gap:5px;flex-shrink:0;">
            <button type="button" class="icon-chip-btn accent" id="filmToBoardBtn">To Board</button>
          </div>
        </div>

        <div class="film-split-layout">
          <!-- Left / Top: 16:9 Match Film Player -->
          <div class="film-video-pane">
            ${
              f.videoPlaying
                ? `<iframe src="${ytSrc}" allow="autoplay; encrypted-media; picture-in-picture" allowfullscreen title="Match Film"></iframe>`
                : `
                <div class="film-video-overlay">
                  <div class="film-overlay-top">
                    <span class="telemetry-pill accent">2D SYNC READY · ${formatSec(startSec)}</span>
                    <span class="telemetry-pill gold">${kf.hd ? "HD 1.5 FPS" : "PASS 1"}</span>
                  </div>
                  <div class="film-overlay-center">
                    <button type="button" class="film-play-circle" id="filmStartPlayBtn" aria-label="Play Match Clip">
                      ${ICONS.play}
                    </button>
                  </div>
                  <div class="film-overlay-bottom">
                    <strong style="font-family:var(--font-display);font-size:18px;text-transform:uppercase;">${esc(kf.label)}</strong>
                    <span class="telemetry-pill">${formatSec(startSec)} – ${formatSec(kf.outcomeSec || startSec + 10)}</span>
                  </div>
                </div>`
            }
          </div>

          ${
            activeFilm.coachNotes
              ? `<div class="film-notes-banner"><span class="telemetry-pill gold" style="height:20px;">NOTE</span><span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(activeFilm.coachNotes)}</span></div>`
              : ""
          }

          <!-- Right / Middle: Live Synced 2D Tactical Pool Radar -->
          <div class="film-board-pane">
            <div class="pool-stage">
              ${PE.renderPoolSvgMarkup({
                id: "filmPoolSvg",
                offense: kf.offense || FORMATION_PRESETS["4-2"].offense,
                defense: kf.defense || FORMATION_PRESETS["4-2"].defense,
                ballHolder: kf.ballHolder || "O5",
                routes: kf.routes || []
              })}
            </div>
            <div class="film-callout-strip">
              <span style="flex:1;line-height:1.3;color:var(--ink);">${esc(kf.callout || activeFilm.coachNotes || "Tap any event chip to sync video & 2D pool.")}</span>
            </div>
          </div>

          <!-- Bottom Full-Width Event Timeline Chip Scrubber -->
          <div class="film-chip-scrubber">
            ${kfs
              .map(
                (item, i) => `
                <button type="button" class="event-chip ${i === f.activeKeyframeIdx ? "active" : ""}" data-kf-idx="${i}">
                  <span class="event-chip-time">${formatSec(item.playStartSec ?? item.tSec)}</span>
                  <span>${esc(item.label)}</span>
                </button>`
              )
              .join("")}
          </div>
        </div>
      </div>
    `;

    document.getElementById("openFilmLibBtn").onclick = () => { f.mode = "library"; renderFilmView(); };
    const playBtn = document.getElementById("filmStartPlayBtn");
    if (playBtn) {
      playBtn.onclick = () => { f.videoPlaying = true; renderFilmView(); };
    }
    document.getElementById("filmToBoardBtn").onclick = () => {
      loadPlayIntoBoard({
        teamCallName: kf.label,
        steps: [
          {
            title: kf.label,
            description: kf.callout || "",
            offense: kf.offense || FORMATION_PRESETS["4-2"].offense,
            defense: kf.defense || FORMATION_PRESETS["4-2"].defense,
            ballHolder: kf.ballHolder || "O5"
          }
        ]
      });
      showToast("Clip synced to Coach Board");
    };
    container.querySelectorAll("[data-kf-idx]").forEach((btn) => {
      btn.onclick = () => {
        f.activeKeyframeIdx = Number(btn.dataset.kfIdx);
        renderFilmView();
      };
    });
  }

  // =========================================================================
  // PERSISTENT XP, LEVELING, SPENDABLE LOCKER & 4-STEP TUTORIAL
  // =========================================================================

  const XP_STORAGE_KEY = "gwp_mobile_progress_v2";

  const LEVEL_TIERS = [
    { level: 1, name: "Rookie", minXp: 0 },
    { level: 2, name: "Club Starter", minXp: 150 },
    { level: 3, name: "Varsity Driver", minXp: 400 },
    { level: 4, name: "2m Tactician", minXp: 750 },
    { level: 5, name: "All-CIF Playmaker", minXp: 1200 },
    { level: 6, name: "NCAA Field General", minXp: 1800 },
    { level: 7, name: "Olympic IQ Mind", minXp: 2600 }
  ];

  const LOCKER_SKINS = [
    { id: "skin-classic", skin: "classic", name: "Olympic Classic", cost: 0, preview: "linear-gradient(90deg,#07386A,#0C5596)" },
    { id: "skin-stadium", skin: "stadium", name: "Stadium Night", cost: 100, preview: "linear-gradient(90deg,#04254D,#083B73)" },
    { id: "skin-turquoise", skin: "turquoise", name: "Turquoise Fast-Pool", cost: 200, preview: "linear-gradient(90deg,#066B7A,#0C8FA3)" },
    { id: "skin-gold", skin: "gold", name: "Championship Gold", cost: 350, preview: "linear-gradient(90deg,#09457C,#FFD43B)" },
    { id: "skin-carbon", skin: "carbon", name: "Stealth Carbon", cost: 500, preview: "linear-gradient(90deg,#102030,#224466)" }
  ];

  const LOCKER_BADGES = [
    { id: "badge-rookie", label: "CLUB IQ", name: "Club Starter Tag", cost: 0 },
    { id: "badge-captain", label: "CAPTAIN", name: "Varsity Captain", cost: 120 },
    { id: "badge-trigger", label: "QUICK <1.5S", name: "Quick-Trigger", cost: 250 },
    { id: "badge-lockdown", label: "LOCKDOWN D", name: "Lockdown Defender", cost: 350 },
    { id: "badge-crown", label: "OLYMPIC IQ", name: "Olympic Crown", cost: 600 }
  ];

  function getLevelInfo(totalXp) {
    const xp = Math.max(0, Number(totalXp) || 0);
    let current = LEVEL_TIERS[0];
    let next = LEVEL_TIERS[1] || null;
    for (let i = 0; i < LEVEL_TIERS.length; i++) {
      if (xp >= LEVEL_TIERS[i].minXp) {
        current = LEVEL_TIERS[i];
        next = LEVEL_TIERS[i + 1] || null;
      }
    }
    const span = next ? Math.max(1, next.minXp - current.minXp) : 1;
    const progressPct = next ? Math.min(100, Math.round(((xp - current.minXp) / span) * 100)) : 100;
    const toNext = next ? Math.max(0, next.minXp - xp) : 0;
    return { ...current, next, progressPct, toNext };
  }

  function applyPoolSkin() {
    document.documentElement.dataset.poolSkin = state.train.equippedSkin || "classic";
  }

  function loadTrainProgress() {
    try {
      const raw = localStorage.getItem(XP_STORAGE_KEY);
      if (!raw) return;
      const saved = JSON.parse(raw);
      const tr = state.train;
      if (typeof saved.totalXp === "number") tr.totalXp = saved.totalXp;
      if (typeof saved.spendableXp === "number") tr.spendableXp = saved.spendableXp;
      if (typeof saved.streak === "number") tr.streak = saved.streak;
      if (typeof saved.bestStreak === "number") tr.bestStreak = saved.bestStreak;
      if (typeof saved.iqRating === "number") tr.iqRating = saved.iqRating;
      if (typeof saved.answeredCount === "number") tr.answeredCount = saved.answeredCount;
      if (typeof saved.correctCount === "number") tr.correctCount = saved.correctCount;
      if (typeof saved.totalRtMs === "number") tr.totalRtMs = saved.totalRtMs;
      if (typeof saved.tutorialDone === "boolean") tr.tutorialDone = saved.tutorialDone;
      if (Array.isArray(saved.unlockedIds) && saved.unlockedIds.length) tr.unlockedIds = saved.unlockedIds;
      if (saved.equippedSkin) tr.equippedSkin = saved.equippedSkin;
      if (saved.equippedBadge) tr.equippedBadge = saved.equippedBadge;
      if (saved.difficulty) tr.difficulty = saved.difficulty;
    } catch {
      // ignore storage errors
    }
    applyPoolSkin();
  }

  function saveTrainProgress() {
    try {
      const tr = state.train;
      localStorage.setItem(
        XP_STORAGE_KEY,
        JSON.stringify({
          totalXp: tr.totalXp,
          spendableXp: tr.spendableXp,
          streak: tr.streak,
          bestStreak: tr.bestStreak,
          iqRating: tr.iqRating,
          answeredCount: tr.answeredCount,
          correctCount: tr.correctCount,
          totalRtMs: tr.totalRtMs,
          tutorialDone: tr.tutorialDone,
          unlockedIds: tr.unlockedIds,
          equippedSkin: tr.equippedSkin,
          equippedBadge: tr.equippedBadge,
          difficulty: tr.difficulty
        })
      );
    } catch {
      // ignore storage quota errors
    }
  }

  function openTutorialModal(startStep = 0) {
    let step = startStep;
    const slides = [
      {
        kicker: "STEP 1 OF 4 · READ THE POOL",
        title: "Know Every Cap & Line Instantly",
        body: "White caps (#1–#6) are Offense attacking UP toward the goal cage. Blue caps (X1–X6) are Defense, Red is the Goalkeeper (GK), and Gold is the Ball. Watch the 2m Red, 5m Gold, and 6m Dashed lines.",
        chips: ["⚪ #1–#6 Offense", "🔵 X1–X6 Defense", "🔴 GK Goalie", "🟡 Ball"]
      },
      {
        kicker: "STEP 2 OF 4 · TAP THE RIGHT SIDE",
        title: "Offense Reads vs. Defense Reads",
        body: "Check the top banner on every rep: on OFFENSE reads, tap a White teammate (#1–#6) or the Goal Cage to shoot. On DEFENSE reads, tap a BLUE defender (X1–X6 or GK) directly on the pool or in the blue Quick-Pick row!",
        chips: ["Offense -> Tap White or Cage", "Defense -> Tap Blue X1–X6 / GK", "Switch Club / Varsity / Pro anytime"]
      },
      {
        kicker: "STEP 3 OF 4 · RESIZABLE 'WHY?' (MAX 4)",
        title: "Answer 'Why?' Without Hiding the Pool",
        body: "After locking your target, pick from at most 4 tactical reasons. Need a clearer look at the pool? Tap 'Peek Pool' or 'Compact' on the Why? bar to collapse it out of the way—or rotate sideways for a side-by-side view! Right answers flash bright GREEN; wrong ones flash RED.",
        chips: ["At most 4 Why? choices", "👁 Peek Pool resize toggle", "🔴 Red = Wrong · 🟢 Green = Right"]
      },
      {
        kicker: "STEP 4 OF 4 · LEVEL UP & XP LOCKER",
        title: "Your XP Saves & Unlocks Real Rewards",
        body: "Every completed rep permanently saves your Lifetime Total XP, levels up your Athlete Rank (Rookie -> Olympic IQ Mind), and earns Spendable XP for Pool Water Skins & Profile Badges inside the 'Me' XP Locker!",
        chips: ["Auto-Saved Lifetime XP", "7 Athlete Rank Levels", "Spend XP in Me -> Locker"]
      }
    ];

    const renderSlide = () => {
      const s = slides[step];
      openModal(
        "Quick-Start Player Guide",
        `
          <div class="tut-dots">
            ${slides.map((_, i) => `<span class="tut-dot ${i === step ? "active" : ""}"></span>`).join("")}
          </div>
          <div class="tut-visual-box">
            <span class="telemetry-pill accent" style="align-self:flex-start;">${s.kicker}</span>
            <strong style="font-family:var(--font-display);font-size:22px;text-transform:uppercase;line-height:1.05;">${s.title}</strong>
            <p class="insight-card-body" style="color:var(--ink);font-size:13px;">${s.body}</p>
            <div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:2px;">
              ${s.chips.map((c) => `<span class="telemetry-pill gold">${c}</span>`).join("")}
            </div>
          </div>
          <div style="display:flex;gap:8px;justify-content:space-between;">
            <button type="button" class="btn-secondary" id="tutPrevBtn" style="flex:1;" ${step === 0 ? "disabled" : ""}>Back</button>
            <button type="button" class="btn-primary" id="tutNextBtn" style="flex:1.4;">
              ${step === slides.length - 1 ? "Start Training!" : "Next ->"}
            </button>
          </div>
        `,
        () => {
          const prev = document.getElementById("tutPrevBtn");
          const next = document.getElementById("tutNextBtn");
          if (prev) prev.onclick = () => { if (step > 0) { step -= 1; renderSlide(); } };
          if (next) {
            next.onclick = () => {
              if (step < slides.length - 1) {
                step += 1;
                renderSlide();
              } else {
                state.train.tutorialDone = true;
                saveTrainProgress();
                closeModal();
              }
            };
          }
        }
      );
    };
    renderSlide();
  }

  // =========================================================================
  // SURFACE 4: TRAIN IQ ARENA (2-Phase Target -> 4-Option Resizable Why?)
  // =========================================================================

  let rtRafId = null;

  function startReactionTicker() {
    cancelAnimationFrame(rtRafId);
    const tick = () => {
      if (state.tab !== "train" || state.train.phase !== "target") return;
      const now = performance.now();
      if (now >= state.train.rtPauseUntil) {
        state.train.rtElapsedMs = Math.max(0, Math.round(now - state.train.rtStartMs));
        const el = document.getElementById("trainRtClock");
        if (el) el.textContent = `${(state.train.rtElapsedMs / 1000).toFixed(2)}s`;
      }
      rtRafId = requestAnimationFrame(tick);
    };
    rtRafId = requestAnimationFrame(tick);
  }

  // Adaptive difficulty resolver:
  // In "auto" mode, start easy (Club) to learn, then ramp up to Varsity (streak >= 2 or 3+ right) -> Pro (streak >= 5 or 7+ right)
  function getEffectiveDifficulty() {
    const tr = state.train;
    if (tr.difficulty !== "auto") return tr.difficulty;
    if (tr.consecutiveMisses >= 2) return "club";
    if (tr.streak >= 5 || (tr.correctCount >= 7 && tr.streak >= 2)) return "pro";
    if (tr.streak >= 2 || tr.correctCount >= 3) return "varsity";
    return "club";
  }

  // Realistic Varsity/Pro defensive tightening so Offense reads require real tactical IQ
  function applyDifficultySpacing(offense, defense, correctId, side, difficulty) {
    const defCopy = clone(defense || []);
    if (side !== "offense" || difficulty === "club") return defCopy;
    const pullFactor = difficulty === "pro" ? 0.42 : 0.24;
    const target = (offense || []).find((o) => o.id === correctId);
    if (!target) return defCopy;

    // Pull the nearest defender slightly closer into a realistic stunt/recovery angle (never completely covering, just removing cartoonishly giant gaps)
    let nearest = null;
    let bestD = 999;
    for (const d of defCopy) {
      const dist = Math.hypot(d.x - target.x, d.y - target.y);
      if (dist < bestD) {
        bestD = dist;
        nearest = d;
      }
    }
    if (nearest && bestD > 11.5) {
      nearest.x = Number((nearest.x + (target.x - nearest.x) * pullFactor).toFixed(1));
      nearest.y = Number((nearest.y + (target.y - nearest.y) * pullFactor).toFixed(1));
    }
    return defCopy;
  }

  function getFilteredDrills() {
    const tr = state.train;
    const effDiff = getEffectiveDifficulty();
    let list = tr.drills && tr.drills.length ? tr.drills : FALLBACK_DRILLS;
    if (tr.sideFilter === "offense") {
      const f = list.filter((d) => d.side !== "defense");
      if (f.length) list = f;
    } else if (tr.sideFilter === "defense") {
      const f = list.filter((d) => d.side === "defense");
      if (f.length) list = f;
    }
    if (effDiff === "pro") {
      const hard = list.filter((d) => d.difficulty === "pro" || Number(d.shotClockFreeze || d.shotClock || 15) <= 8);
      if (hard.length >= 6) list = hard;
    } else if (effDiff === "varsity") {
      const mid = list.filter((d) => d.difficulty !== "club");
      if (mid.length >= 6) list = mid;
    } else {
      // Club / Learn: prioritize clean foundational reads first
      const easy = list.filter((d) => d.difficulty === "club" || Number(d.shotClockFreeze || d.shotClock || 12) >= 10);
      if (easy.length >= 6) list = easy;
    }
    return list;
  }

  function normalizeDrillForMobile(raw) {
    if (!raw) return normalizeDrillForMobile(FALLBACK_DRILLS[0]);
    const effDiff = getEffectiveDifficulty();
    const side = raw.side === "defense" ? "defense" : "offense";
    const offense =
      (raw.buildup && raw.buildup.offenseFreeze) ||
      (raw.tactical2D && raw.tactical2D.offense) ||
      raw.offense ||
      FORMATION_PRESETS["4-2"].offense;
    const rawDef =
      (raw.buildup && raw.buildup.defenseFreeze) ||
      (raw.tactical2D && raw.tactical2D.defense) ||
      raw.defense ||
      FORMATION_PRESETS["4-2"].defense;
    const ballHolder =
      raw.ballCarrierAtFreeze ||
      (raw.tactical2D && raw.tactical2D.ballHolder) ||
      raw.ballHolder ||
      "O4";
    const rawCorrect = raw.correctTargetId || raw.correctTarget || raw.correctId || (side === "defense" ? "X3" : "O2");
    // On offense, if the ball carrier shoots directly, accept BOTH carrier cap and GOAL!
    const isDirectShot = side === "offense" && (rawCorrect === "GOAL" || rawCorrect === ballHolder);
    const defense = applyDifficultySpacing(offense, rawDef, rawCorrect, side, effDiff);

    // Strictly cap Why? options at 4 max (preserving correctDefenseId!)
    const rawWhyOpts = Array.isArray(raw.defenseOptions) && raw.defenseOptions.length
      ? raw.defenseOptions
      : [
          { id: "why-correct", label: raw.whyExplanation || raw.whyCorrect || "Exploits the defensive drop and open weak-side lane." },
          { id: "why-d1", label: "Defense is in strict 1-on-1 press with zero weak-side help." },
          { id: "why-d2", label: "Goalkeeper vacated the near post early on a fake lob." },
          { id: "why-d3", label: "Shot clock expired — forced reset outside 6 meters." }
        ];
    const correctWhyId = raw.correctDefenseId || rawWhyOpts[0].id;
    let whyOptions = rawWhyOpts.slice(0, 4);
    if (!whyOptions.some((o) => o.id === correctWhyId)) {
      const match = rawWhyOpts.find((o) => o.id === correctWhyId);
      if (match) whyOptions = [match, ...whyOptions.slice(0, 3)];
    }

    // Build reveal arrow from reveal.ballEvents or fallback routes
    const revealRoutes = [];
    if (raw.reveal && Array.isArray(raw.reveal.ballEvents)) {
      const allP = [...offense, ...defense];
      for (const ev of raw.reveal.ballEvents) {
        if (ev.from && ev.to) {
          const a = allP.find((p) => p.id === ev.from);
          const b = allP.find((p) => p.id === ev.to);
          if (a && b) revealRoutes.push({ kind: "pass", points: [{ x: a.x, y: a.y }, { x: b.x, y: b.y }] });
        } else if (ev.from && ev.toPoint) {
          const a = allP.find((p) => p.id === ev.from);
          if (a) revealRoutes.push({ kind: "shot", points: [{ x: a.x, y: a.y }, { x: ev.toPoint.x, y: ev.toPoint.y }] });
        }
      }
    } else if (Array.isArray(raw.routes)) {
      revealRoutes.push(...raw.routes);
    }

    const shotClock = Number(raw.shotClockFreeze || raw.shotClock || 12);

    return {
      id: raw.id || "drill-1",
      title: raw.blindTitle || raw.title || "Tactical Read",
      conceptName: raw.conceptName || raw.title || "Tactical Read",
      category: raw.pillar || raw.category || "Water Polo IQ",
      side,
      difficulty: effDiff,
      shotClock: effDiff === "pro" ? Math.max(3, Math.min(shotClock, 8)) : shotClock,
      prompt: raw.context || raw.prompt || raw.question || "Read the pool alignment and choose the best tactical play.",
      question: raw.question || (side === "defense" ? "Which BLUE defender must act?" : "Tap the best White target or Shoot Goal."),
      correctId: rawCorrect,
      isDirectShot,
      ballHolder,
      offense,
      defense,
      wrongReasons: raw.wrongReasons || {},
      correctWhyId,
      whyOptions,
      whyExplanation: raw.whyExplanation || raw.explanation || raw.whyCorrect || "Read defender hip angle and weak-side spacing.",
      revealRoutes
    };
  }

  function handleTargetPick(pickedId) {
    const tr = state.train;
    if (tr.phase !== "target") return;
    const list = getFilteredDrills();
    const drill = normalizeDrillForMobile(list[tr.index % list.length]);
    const pid = String(pickedId).toUpperCase();

    // Prevent frustrating wrong-side errors!
    const isDefPiece = pid.startsWith("X") || pid === "GK";
    const isOffPiece = pid.startsWith("O") || pid === "GOAL";
    if (drill.side === "defense" && isOffPiece) {
      tr.wrongSideNudge = `Defense Read! Tap a BLUE defender (X1–X6 or GK) on the pool or in the blue buttons below.`;
      renderTrainView();
      return;
    }
    if (drill.side === "offense" && isDefPiece) {
      tr.wrongSideNudge = `Offense Read! Tap a WHITE teammate (#1–#6) or Shoot Goal.`;
      renderTrainView();
      return;
    }
    tr.wrongSideNudge = "";

    const isRight =
      pid === String(drill.correctId).toUpperCase() ||
      (drill.isDirectShot && (pid === "GOAL" || pid === String(drill.ballHolder).toUpperCase()));

    tr.pickedTargetId = pid;
    tr.targetCorrect = isRight;

    if (isRight) {
      cancelAnimationFrame(rtRafId);
      tr.rtElapsedMs = Math.max(200, Math.round(performance.now() - tr.rtStartMs));
      tr.targetWrongReason = "";
      // On Pass Radar / Shot-Clock quick mode, complete immediately; on Pause & Predict go to 4-option Why?
      if (tr.mode === "radar") {
        finalizeRep(drill, true, true);
      } else {
        tr.phase = "why";
        tr.whyTraySize = state.orientation === "landscape" ? "full" : "compact";
        tr.pickedWhyId = null;
        renderTrainView();
      }
    } else {
      const specific =
        drill.wrongReasons[pid] ||
        (drill.side === "defense"
          ? `${pid} is out of position for this help rotation — check who protects the highest-danger lane.`
          : `${pid === "GOAL" ? "Shot" : "#" + pid.slice(1)} is contested — read defender leverage and shot clock.`);
      tr.targetWrongReason = specific;
      renderTrainView();
    }
  }

  function handleWhyPick(whyId) {
    const tr = state.train;
    if (tr.phase !== "why") return;
    const list = getFilteredDrills();
    const drill = normalizeDrillForMobile(list[tr.index % list.length]);
    const isWhyRight = whyId === drill.correctWhyId;
    tr.pickedWhyId = whyId;
    tr.whyCorrect = isWhyRight;
    finalizeRep(drill, tr.targetCorrect, isWhyRight);
  }

  function finalizeRep(drill, targetOk, whyOk) {
    const tr = state.train;
    cancelAnimationFrame(rtRafId);
    const rtMs = Math.max(200, tr.rtElapsedMs || Math.round(performance.now() - tr.rtStartMs));
    const overallOk = targetOk && whyOk;
    const prevLevel = getLevelInfo(tr.totalXp).level;

    tr.phase = "revealed";
    tr.whyCorrect = whyOk;
    tr.answeredCount += 1;
    tr.totalRtMs += rtMs;

    const prevEffDiff = getEffectiveDifficulty();
    const diffMult = prevEffDiff === "pro" ? 1.5 : prevEffDiff === "varsity" ? 1.25 : 1.0;
    let xpGain = 0;
    if (overallOk) {
      tr.correctCount += 1;
      tr.streak += 1;
      tr.consecutiveMisses = 0;
      if (tr.streak > tr.bestStreak) tr.bestStreak = tr.streak;
      const base = rtMs < 1800 ? 50 : rtMs < 3200 ? 38 : 28;
      xpGain = Math.round(base * diffMult);
      tr.iqRating += prevEffDiff === "pro" ? 14 : 9;
    } else if (targetOk && !whyOk) {
      tr.streak = 0;
      tr.consecutiveMisses += 1;
      xpGain = Math.round(10 * diffMult); // small credit for correct target, clear red miss on Why?
      tr.iqRating = Math.max(900, tr.iqRating - 3);
    } else {
      tr.streak = 0;
      tr.consecutiveMisses += 1;
      tr.iqRating = Math.max(900, tr.iqRating - 7);
    }

    tr.lastXpGain = xpGain;
    tr.totalXp += xpGain;
    tr.spendableXp += xpGain;
    const newLevel = getLevelInfo(tr.totalXp);
    tr.leveledUpTo = newLevel.level > prevLevel ? newLevel : null;
    const nextEffDiff = getEffectiveDifficulty();
    saveTrainProgress();

    if (tr.leveledUpTo) {
      showToast(`LEVEL UP! LV ${tr.leveledUpTo.level} · ${tr.leveledUpTo.name}!`);
    } else if (tr.difficulty === "auto" && nextEffDiff !== prevEffDiff) {
      showToast(
        nextEffDiff === "pro"
          ? "Heating up! Auto ramped -> PRO reads (1.5x XP)"
          : nextEffDiff === "varsity"
          ? "Nice streak! Auto ramped -> VARSITY reads (1.25x XP)"
          : "Auto eased back -> CLUB warm-up reads"
      );
    }

    // Sync telemetry to POST /api/attempts (uses demo token automatically if needed so zero 403s)
    (async () => {
      try {
        if (!state.authToken) {
          const authRes = await fetch("/api/auth/demo", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ role: "athlete" })
          });
          if (authRes.ok) {
            const authData = await authRes.json();
            if (authData && authData.token) state.authToken = authData.token;
          }
        }
        const headers = { "Content-Type": "application/json" };
        if (state.authToken) headers.Authorization = `Bearer ${state.authToken}`;
        await fetch("/api/attempts", {
          method: "POST",
          headers,
          body: JSON.stringify({
            drillId: drill.id,
            mode: tr.mode,
            difficulty: tr.difficulty,
            category: drill.category,
            correct: overallOk,
            reactionMs: rtMs,
            selectedTarget: tr.pickedTargetId || drill.correctId,
            selectedWhy: tr.pickedWhyId || null,
            xpEarned: xpGain,
            totalXp: tr.totalXp
          })
        });
      } catch {
        // local storage already persisted progress
      }
    })();

    renderTrainView();
  }

  function nextDrill() {
    const list = getFilteredDrills();
    state.train.index = (state.train.index + 1) % Math.max(1, list.length);
    state.train.phase = "target";
    state.train.pickedTargetId = null;
    state.train.targetCorrect = false;
    state.train.targetWrongReason = "";
    state.train.wrongSideNudge = "";
    state.train.pickedWhyId = null;
    state.train.whyCorrect = false;
    state.train.lastXpGain = 0;
    state.train.leveledUpTo = null;
    state.train.rtStartMs = performance.now();
    state.train.rtElapsedMs = 0;
    renderTrainView();
  }

  function renderTrainView() {
    const container = document.getElementById("view-train");
    const tr = state.train;
    const list = getFilteredDrills();
    const drill = normalizeDrillForMobile(list[tr.index % list.length]);
    const lvl = getLevelInfo(tr.totalXp);

    const modes = [
      { id: "pause", label: "Target + Why" },
      { id: "blitz", label: "Why? Blitz" },
      { id: "radar", label: "Fast Target" }
    ];

    // If Blitz mode, jump directly into 4-option Why? phase
    if (tr.mode === "blitz" && tr.phase === "target") {
      tr.phase = "why";
      tr.targetCorrect = true;
      tr.pickedTargetId = drill.correctId;
    }

    const poolCfg = {
      id: "trainPoolSvg",
      offense: drill.offense,
      defense: drill.defense,
      ballHolder: drill.ballHolder,
      interactiveSide: drill.side,
      routes: tr.phase === "revealed" ? drill.revealRoutes : [],
      interactive: tr.phase === "target",
      goalInteractive: tr.phase === "target" && drill.side === "offense",
      highlightGoal: tr.phase === "target" && drill.side === "offense" && drill.shotClock <= 5,
      correctId:
        tr.phase === "revealed" || (tr.phase === "why" && tr.targetCorrect)
          ? drill.correctId
          : null,
      wrongId:
        tr.phase === "target" && tr.pickedTargetId && !tr.targetCorrect
          ? tr.pickedTargetId
          : null
    };

    let controlsHtml = "";

    if (tr.phase === "target") {
      const isDef = drill.side === "defense";
      const tierBadge = tr.difficulty === "auto" ? `AUTO · ${drill.difficulty.toUpperCase()}` : drill.difficulty.toUpperCase();
      const targetBanner = isDef
        ? `<div class="side-banner defense"><span>🔵 DEFENSE READ · Tap a BLUE Defender (X1–X6 or GK)</span><span class="telemetry-pill">${tierBadge}</span></div>`
        : `<div class="side-banner offense"><span>⚪ OFFENSE READ · Tap White #1–#6 or Goal Cage</span><span class="telemetry-pill">${tierBadge}</span></div>`;

      const quickChipsHtml = isDef
        ? `
          <div class="cap-quick-grid">
            ${drill.defense
              .map(
                (c) =>
                  `<button type="button" class="answer-btn def-chip ${tr.pickedTargetId === c.id && !tr.targetCorrect ? "wrong" : ""}" data-target-pick="${esc(c.id)}">${esc(c.num || c.id)}</button>`
              )
              .join("")}
            <button type="button" class="answer-btn gk-chip ${tr.pickedTargetId === "GK" && !tr.targetCorrect ? "wrong" : ""}" style="grid-column:span 2;" data-target-pick="GK">GK (Goalie)</button>
          </div>`
        : `
          <div class="cap-quick-grid">
            ${drill.offense
              .map(
                (c) =>
                  `<button type="button" class="answer-btn ${tr.pickedTargetId === c.id && !tr.targetCorrect ? "wrong" : ""}" style="justify-content:center;" data-target-pick="${esc(c.id)}">#${esc(c.num || c.id.slice(1))}</button>`
              )
              .join("")}
            <button type="button" class="answer-btn shoot-btn ${tr.pickedTargetId === "GOAL" && !tr.targetCorrect ? "wrong" : ""}" style="grid-column:span 2;" data-target-pick="GOAL">SHOOT GOAL</button>
          </div>`;

      controlsHtml = `
        ${targetBanner}
        ${tr.wrongSideNudge ? `<div class="wrong-side-nudge">${esc(tr.wrongSideNudge)}</div>` : ""}
        ${
          tr.targetWrongReason
            ? `<div class="result-banner wrong" style="flex-direction:column;align-items:stretch;gap:6px;">
                 <div style="display:flex;justify-content:space-between;align-items:center;">
                   <span class="result-banner-title">✗ NOT THE BEST READ (${esc(tr.pickedTargetId)})</span>
                   <button type="button" class="why-size-btn" id="revealMissedTargetBtn" style="background:rgba(0,0,0,0.3);color:#fff;border-color:rgba(255,255,255,0.35);">Show Answer</button>
                 </div>
                 <div style="font-size:12px;font-weight:600;line-height:1.35;">${esc(tr.targetWrongReason)}</div>
               </div>`
            : `<div class="train-prompt-box">
                 <strong style="display:block;font-family:var(--font-display);font-size:16px;text-transform:uppercase;margin-bottom:2px;">${esc(drill.title)}</strong>
                 ${esc(drill.prompt)}
               </div>`
        }
        ${quickChipsHtml}
      `;
    } else if (tr.phase === "why") {
      controlsHtml = `
        <div class="why-tray" data-size="${tr.whyTraySize}" id="whyTray">
          <div class="why-tray-head">
            <div style="display:flex;align-items:center;gap:6px;min-width:0;">
              <span class="telemetry-pill success" style="height:22px;">✓ ${esc(tr.pickedTargetId || drill.correctId)}</span>
              <strong style="font-family:var(--font-display);font-size:17px;text-transform:uppercase;">WHY IS THIS THE READ? (4 OPTIONS)</strong>
            </div>
            <div class="why-size-controls">
              <button type="button" class="why-size-btn ${tr.whyTraySize === "peek" ? "active" : ""}" data-why-size="peek">👁 Peek Pool</button>
              <button type="button" class="why-size-btn ${tr.whyTraySize === "compact" ? "active" : ""}" data-why-size="compact">Compact</button>
              <button type="button" class="why-size-btn ${tr.whyTraySize === "full" ? "active" : ""}" data-why-size="full">Full</button>
            </div>
          </div>
          <div class="why-sub-copy" style="font-size:11.5px;color:var(--ink-secondary);">
            Tap <strong>Peek Pool</strong> anytime to inspect caps unobstructed.
          </div>
          <div class="why-options-list">
            ${drill.whyOptions
              .slice(0, 4)
              .map(
                (opt, i) => `
                <button type="button" class="why-option-btn" data-why-pick="${esc(opt.id)}">
                  <span><strong style="color:var(--accent);margin-right:5px;">${String.fromCharCode(65 + i)}.</strong>${esc(opt.label)}</span>
                </button>`
              )
              .join("")}
          </div>
        </div>
      `;
    } else {
      // Phase === "revealed" — UNMISTAKABLE RED / GREEN VERDICT + XP GAIN!
      const isOverallRight = tr.targetCorrect && tr.whyCorrect;
      const bannerClass = isOverallRight ? "right" : "wrong";
      const bannerTitle = isOverallRight
        ? `✓ LOCKED IN! +${tr.lastXpGain} XP`
        : tr.targetCorrect && !tr.whyCorrect
        ? `✗ WRONG "WHY?" READ`
        : `✗ MISSED READ · BEST: ${esc(drill.correctId)}`;

      controlsHtml = `
        <div class="result-banner ${bannerClass}">
          <div>
            <div class="result-banner-title">${bannerTitle}</div>
            <div style="font-size:11.5px;opacity:0.92;margin-top:2px;">
              ${isOverallRight ? `RT ${(tr.rtElapsedMs / 1000).toFixed(2)}s · Total ${tr.totalXp} XP` : `See the GREEN correct read below`}
            </div>
          </div>
          <span class="verdict-pill">${isOverallRight ? "RIGHT" : "WRONG"}</span>
        </div>

        ${
          tr.pickedWhyId
            ? `<div class="why-options-list">
                ${drill.whyOptions
                  .slice(0, 4)
                  .map((opt) => {
                    const isCorr = opt.id === drill.correctWhyId;
                    const isPickedWrong = opt.id === tr.pickedWhyId && !isCorr;
                    const cls = isCorr ? "state-correct" : isPickedWrong ? "state-wrong" : "state-dim";
                    const badge = isCorr ? `<span class="verdict-pill">✓ CORRECT</span>` : isPickedWrong ? `<span class="verdict-pill">✗ YOUR PICK</span>` : "";
                    return `<div class="why-option-btn ${cls}" style="cursor:default;"><span>${esc(opt.label)}</span>${badge}</div>`;
                  })
                  .join("")}
              </div>`
            : ""
        }

        <div class="insight-card">
          <div class="insight-card-head">
            <span class="telemetry-pill accent">COACH BREAKDOWN</span>
            <span class="telemetry-pill gold">LV ${lvl.level} · ${tr.totalXp} XP</span>
          </div>
          <p class="insight-card-body">${esc(drill.whyExplanation)}</p>
        </div>

        <button type="button" class="btn-primary" id="nextDrillBtn">Next Rep -></button>
      `;
    }

    container.innerHTML = `
      <div class="train-layout">
        <!-- Live Persistent XP & Level Progress Bar -->
        <div class="train-xp-strip">
          <span class="xp-lvl-pill">LV ${lvl.level} ${lvl.name.toUpperCase()}</span>
          <div class="xp-bar-outer"><div class="xp-bar-fill" style="width:${lvl.progressPct}%;"></div></div>
          <span style="font-family:var(--font-mono);font-size:10.5px;font-weight:700;color:var(--gold);white-space:nowrap;">${tr.totalXp} XP</span>
          <button type="button" class="why-size-btn" id="openTutBtn" title="How to Play Tutorial">? Guide</button>
        </div>

        <!-- Mode + Difficulty + Side Filter Strip -->
        <div class="train-sub-bar">
          <div class="mini-seg">
            ${modes.map((m) => `<button type="button" class="mini-seg-btn ${tr.mode === m.id ? "active" : ""}" data-train-mode="${m.id}">${m.label}</button>`).join("")}
          </div>
          <div class="mini-seg">
            ${["auto", "club", "varsity", "pro"].map((d) => `<button type="button" class="mini-seg-btn ${d === "pro" ? "pro-active" : ""} ${tr.difficulty === d ? "active" : ""}" data-train-diff="${d}">${d}</button>`).join("")}
          </div>
          <div class="mini-seg">
            ${[["all", "Mix"], ["offense", "Off"], ["defense", "Def"]].map(([s, lbl]) => `<button type="button" class="mini-seg-btn ${tr.sideFilter === s ? "active" : ""}" data-train-side="${s}">${lbl}</button>`).join("")}
          </div>
          <div style="display:flex;gap:4px;flex-shrink:0;margin-left:auto;">
            <span class="telemetry-pill ${drill.shotClock <= 5 ? "urgent" : "gold"}" style="height:24px;">:${String(drill.shotClock).padStart(2, "0")}</span>
            <span class="telemetry-pill accent" id="trainRtClock" style="height:24px;">${(tr.rtElapsedMs / 1000).toFixed(2)}s</span>
          </div>
        </div>

        <div class="train-split">
          <div class="train-pool-col">
            <div class="pool-stage" id="trainPoolStage">
              ${PE.renderPoolSvgMarkup(poolCfg)}
            </div>
          </div>

          <div class="train-controls-col">
            ${controlsHtml}
          </div>
        </div>
      </div>
    `;

    // Bind controls
    document.getElementById("openTutBtn").onclick = () => openTutorialModal(0);

    container.querySelectorAll("[data-train-mode]").forEach((btn) => {
      btn.onclick = () => {
        state.train.mode = btn.dataset.trainMode;
        state.train.phase = state.train.mode === "blitz" ? "why" : "target";
        state.train.pickedTargetId = null;
        state.train.pickedWhyId = null;
        state.train.targetWrongReason = "";
        state.train.wrongSideNudge = "";
        state.train.rtStartMs = performance.now();
        renderTrainView();
      };
    });
    container.querySelectorAll("[data-train-diff]").forEach((btn) => {
      btn.onclick = () => {
        state.train.difficulty = btn.dataset.trainDiff;
        saveTrainProgress();
        state.train.index = 0;
        nextDrill();
        showToast(
          state.train.difficulty === "auto"
            ? "AUTO Ramp: Starts easy (Club) -> scales to Varsity & Pro!"
            : state.train.difficulty === "pro"
            ? "PRO Difficulty: Tight defenders & 1.5x XP!"
            : state.train.difficulty === "varsity"
            ? "Varsity Difficulty: Realistic shading & 1.25x XP"
            : "Club Difficulty: Foundational learning reads"
        );
      };
    });
    container.querySelectorAll("[data-train-side]").forEach((btn) => {
      btn.onclick = () => {
        state.train.sideFilter = btn.dataset.trainSide;
        state.train.index = 0;
        nextDrill();
      };
    });

    container.querySelectorAll("[data-target-pick]").forEach((btn) => {
      btn.onclick = () => handleTargetPick(btn.dataset.targetPick);
    });
    container.querySelectorAll("[data-why-pick]").forEach((btn) => {
      btn.onclick = () => handleWhyPick(btn.dataset.whyPick);
    });
    container.querySelectorAll("[data-why-size]").forEach((btn) => {
      btn.onclick = () => {
        state.train.whyTraySize = btn.dataset.whySize;
        const tray = document.getElementById("whyTray");
        if (tray) tray.dataset.size = state.train.whyTraySize;
        container.querySelectorAll("[data-why-size]").forEach((b) =>
          b.classList.toggle("active", b.dataset.whySize === state.train.whyTraySize)
        );
      };
    });

    const revealBtn = document.getElementById("revealMissedTargetBtn");
    if (revealBtn) {
      revealBtn.onclick = () => finalizeRep(drill, false, false);
    }
    const nextBtn = document.getElementById("nextDrillBtn");
    if (nextBtn) nextBtn.onclick = nextDrill;

    // Direct SVG pool tapping for Caps (Offense + Defense + GK) & Goal Cage
    const svg = document.getElementById("trainPoolSvg");
    if (svg && tr.phase === "target") {
      svg.querySelectorAll("[data-piece-id]").forEach((g) => {
        g.addEventListener("pointerdown", (e) => {
          e.stopPropagation();
          const pid = g.dataset.pieceId;
          if (pid && pid !== "BALL") handleTargetPick(pid);
        });
      });
    }

    if (tr.phase === "target") startReactionTicker();

    // Auto-show Quick-Start Tutorial once on first visit on a standalone phone
    if (!tr.tutorialDone && !simDevice) {
      tr.tutorialDone = true;
      saveTrainProgress();
      setTimeout(() => openTutorialModal(0), 250);
    }
  }

  // =========================================================================
  // SURFACE 5A: TEAM (COACH ROLE) & SURFACE 5B: ME (PLAYER + XP LOCKER)
  // =========================================================================

  function renderTeamView() {
    const container = document.getElementById("view-team");
    const teams = state.team.teams;
    const squad = teams.find((t) => t.id === state.team.activeTeamId) || teams[0];
    const players = squad.players || [];
    const avgIq = players.length ? Math.round(players.reduce((s, p) => s + (p.iqRating || 1250), 0) / players.length) : 1320;
    const avgAcc = players.length ? Math.round(players.reduce((s, p) => s + (p.accuracy || 80), 0) / players.length) : 82;

    container.innerHTML = `
      <div class="profile-grid">
        <div class="profile-col-left">
          <div class="surface-card">
            <div class="pill-scroller">
              ${teams
                .map(
                  (t) =>
                    `<button type="button" class="filter-pill ${t.id === squad.id ? "active" : ""}" data-pick-team="${esc(t.id)}">${esc(t.name)}</button>`
                )
                .join("")}
            </div>
            <div class="join-code-row">
              <div>
                <div style="font-size:10.5px;font-weight:700;color:var(--ink-muted);text-transform:uppercase;">Squad Join Code</div>
                <div class="join-code-val">${esc(squad.joinCode || "LJU-14N")}</div>
              </div>
              <button type="button" class="btn-secondary" id="copyJoinCodeBtn" style="min-height:36px;">Copy Code</button>
            </div>
            <div class="kpi-strip">
              <div class="kpi-box"><span class="kpi-val">${players.length}</span><span class="kpi-lbl">Athletes</span></div>
              <div class="kpi-box"><span class="kpi-val">${avgIq}</span><span class="kpi-lbl">Avg IQ</span></div>
              <div class="kpi-box"><span class="kpi-val">${avgAcc}%</span><span class="kpi-lbl">Accuracy</span></div>
            </div>
          </div>

          <div class="surface-card">
            <div style="font-size:11px;font-weight:700;color:var(--ink-muted);text-transform:uppercase;">Poolside Display & Role</div>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
              <button type="button" class="btn-secondary" id="teamThemeBtn">${state.theme === "night" ? ICONS.sun : ICONS.moon}<span>${state.theme === "night" ? "Pool Deck" : "Night Session"}</span></button>
              <button type="button" class="btn-accent" id="teamRoleBtn">Preview Player</button>
            </div>
          </div>
        </div>

        <div class="profile-col-right">
          <div class="surface-card">
            <div style="display:flex;align-items:center;justify-content:space-between;">
              <strong style="font-family:var(--font-display);font-size:19px;text-transform:uppercase;">Active Roster Telemetry</strong>
              <span class="telemetry-pill accent">${esc(squad.level || "Club")}</span>
            </div>
            <div class="roster-list">
              ${players
                .map(
                  (p) => `
                  <div class="roster-row">
                    <span class="cap-circle-badge ${/goal/i.test(p.position || "") ? "gk" : ""}">#${esc(p.capNum || p.cap || "7")}</span>
                    <div style="flex:1;min-width:0;">
                      <div style="font-weight:700;font-size:13.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(p.name)}</div>
                      <div style="font-size:11.5px;color:var(--ink-secondary);">${esc(p.position || "Driver")} · Focus: ${esc(p.focusArea || "6-on-5")}</div>
                    </div>
                    <div style="text-align:right;font-family:var(--font-mono);font-size:11px;">
                      <div style="font-weight:700;color:var(--gold);">IQ ${p.iqRating || 1300}</div>
                      <div style="color:var(--ink-muted);">${p.accuracy || 80}% · ${((p.avgRtMs || 1600) / 1000).toFixed(2)}s</div>
                    </div>
                  </div>`
                )
                .join("")}
            </div>
          </div>
        </div>
      </div>
    `;

    container.querySelectorAll("[data-pick-team]").forEach((btn) => {
      btn.onclick = () => { state.team.activeTeamId = btn.dataset.pickTeam; renderTeamView(); };
    });
    document.getElementById("copyJoinCodeBtn").onclick = () => {
      navigator.clipboard?.writeText(squad.joinCode || "LJU-14N").catch(() => {});
      showToast(`Copied join code ${squad.joinCode || "LJU-14N"}`);
    };
    document.getElementById("teamThemeBtn").onclick = toggleTheme;
    document.getElementById("teamRoleBtn").onclick = () => switchRole("player");
  }

  function renderMeView() {
    const container = document.getElementById("view-me");
    const tr = state.train;
    const p = state.team.profile;
    const lvl = getLevelInfo(tr.totalXp);
    const acc = tr.answeredCount ? Math.round((tr.correctCount / tr.answeredCount) * 100) : 84;
    const avgRt = tr.answeredCount ? (tr.totalRtMs / tr.answeredCount / 1000).toFixed(2) : "1.52";
    const activeBadge = LOCKER_BADGES.find((b) => b.id === tr.equippedBadge) || LOCKER_BADGES[0];

    container.innerHTML = `
      <div class="profile-grid">
        <div class="profile-col-left">
          <div class="surface-card">
            <div class="hero-athlete-row">
              <div class="iq-ring-wrap">
                <span class="iq-ring-num">#${esc(p.capNum || "7")}</span>
                <span class="iq-ring-cap">LV ${lvl.level}</span>
              </div>
              <div style="flex:1;min-width:0;">
                <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                  <strong style="font-family:var(--font-display);font-size:22px;text-transform:uppercase;">${esc(p.name || "Player")}</strong>
                  <span class="telemetry-pill gold" style="height:20px;font-size:9.5px;">${esc(activeBadge.label)}</span>
                </div>
                <div style="font-size:12px;color:var(--ink-secondary);">${esc(lvl.name)} · Lifetime <strong>${tr.totalXp} XP</strong> · Streak ${tr.streak}</div>
                <div class="xp-bar-outer" style="margin-top:6px;"><div class="xp-bar-fill" style="width:${lvl.progressPct}%;"></div></div>
                <div style="font-size:10.5px;color:var(--ink-muted);margin-top:3px;">
                  ${lvl.next ? `${lvl.toNext} XP to LV ${lvl.next.level} (${lvl.next.name})` : "MAX LEVEL REACHED"}
                </div>
              </div>
            </div>
            <div class="kpi-strip">
              <div class="kpi-box"><span class="kpi-val">${tr.iqRating}</span><span class="kpi-lbl">IQ Elo</span></div>
              <div class="kpi-box"><span class="kpi-val">${acc}%</span><span class="kpi-lbl">Accuracy</span></div>
              <div class="kpi-box"><span class="kpi-val">${avgRt}s</span><span class="kpi-lbl">Avg RT</span></div>
            </div>
          </div>

          <div class="surface-card">
            <div style="font-size:11px;font-weight:700;color:var(--ink-muted);text-transform:uppercase;">Display, Guide & Role</div>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
              <button type="button" class="btn-secondary" id="meThemeBtn">${state.theme === "night" ? ICONS.sun : ICONS.moon}<span>${state.theme === "night" ? "Pool Deck" : "Night Session"}</span></button>
              <button type="button" class="btn-primary" id="meRoleBtn">Coach Studio</button>
            </div>
            <button type="button" class="btn-secondary" id="meTutorialBtn">Replay Quick-Start Tutorial</button>
          </div>
        </div>

        <div class="profile-col-right">
          <div class="surface-card">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
              <strong style="font-family:var(--font-display);font-size:19px;text-transform:uppercase;">XP Locker · Spend &amp; Equip</strong>
              <span class="telemetry-pill gold">BALANCE: ${tr.spendableXp} XP</span>
            </div>
            <div style="font-size:11px;font-weight:700;color:var(--ink-muted);text-transform:uppercase;">Pool Water Themes</div>
            <div class="locker-grid">
              ${LOCKER_SKINS.map((item) => {
                const owned = tr.unlockedIds.includes(item.id);
                const equipped = tr.equippedSkin === item.skin;
                return `
                  <button type="button" class="locker-item ${equipped ? "equipped" : ""}" data-buy-skin="${item.id}">
                    <div class="locker-swatch" style="background:${item.preview};"></div>
                    <strong style="font-size:12.5px;">${esc(item.name)}</strong>
                    <span style="font-family:var(--font-mono);font-size:10.5px;color:${equipped ? "var(--gold)" : owned ? "var(--success)" : "var(--accent)"};">
                      ${equipped ? "EQUIPPED" : owned ? "TAP TO EQUIP" : `UNLOCK · ${item.cost} XP`}
                    </span>
                  </button>`;
              }).join("")}
            </div>

            <div style="font-size:11px;font-weight:700;color:var(--ink-muted);text-transform:uppercase;margin-top:4px;">Profile Rank Badges</div>
            <div class="locker-grid">
              ${LOCKER_BADGES.map((item) => {
                const owned = tr.unlockedIds.includes(item.id);
                const equipped = tr.equippedBadge === item.id;
                return `
                  <button type="button" class="locker-item ${equipped ? "equipped" : ""}" data-buy-badge="${item.id}">
                    <span class="telemetry-pill accent" style="align-self:flex-start;height:20px;font-size:9.5px;">${esc(item.label)}</span>
                    <strong style="font-size:12.5px;">${esc(item.name)}</strong>
                    <span style="font-family:var(--font-mono);font-size:10.5px;color:${equipped ? "var(--gold)" : owned ? "var(--success)" : "var(--accent)"};">
                      ${equipped ? "EQUIPPED" : owned ? "TAP TO EQUIP" : `UNLOCK · ${item.cost} XP`}
                    </span>
                  </button>`;
              }).join("")}
            </div>
          </div>
        </div>
      </div>
    `;

    document.getElementById("meThemeBtn").onclick = toggleTheme;
    document.getElementById("meRoleBtn").onclick = () => switchRole("coach");
    document.getElementById("meTutorialBtn").onclick = () => openTutorialModal(0);

    container.querySelectorAll("[data-buy-skin]").forEach((btn) => {
      btn.onclick = () => {
        const item = LOCKER_SKINS.find((s) => s.id === btn.dataset.buySkin);
        if (!item) return;
        if (!tr.unlockedIds.includes(item.id)) {
          if (tr.spendableXp < item.cost) {
            showToast(`Need ${item.cost - tr.spendableXp} more XP to unlock ${item.name}`);
            return;
          }
          tr.spendableXp -= item.cost;
          tr.unlockedIds.push(item.id);
          showToast(`Unlocked & equipped ${item.name}!`);
        } else {
          showToast(`Equipped ${item.name}`);
        }
        tr.equippedSkin = item.skin;
        applyPoolSkin();
        saveTrainProgress();
        fetch("/api/profile/unlock", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ rewardId: item.id })
        }).catch(() => {});
        renderMeView();
      };
    });

    container.querySelectorAll("[data-buy-badge]").forEach((btn) => {
      btn.onclick = () => {
        const item = LOCKER_BADGES.find((b) => b.id === btn.dataset.buyBadge);
        if (!item) return;
        if (!tr.unlockedIds.includes(item.id)) {
          if (tr.spendableXp < item.cost) {
            showToast(`Need ${item.cost - tr.spendableXp} more XP to unlock ${item.name}`);
            return;
          }
          tr.spendableXp -= item.cost;
          tr.unlockedIds.push(item.id);
          showToast(`Unlocked & equipped ${item.name}!`);
        } else {
          showToast(`Equipped ${item.name}`);
        }
        tr.equippedBadge = item.id;
        saveTrainProgress();
        fetch("/api/profile/unlock", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ rewardId: item.id })
        }).catch(() => {});
        renderMeView();
      };
    });
  }

  // =========================================================================
  // LIVE API HYDRATION (Graceful Background Sync with /api/*)
  // =========================================================================

  async function hydrateFromApi() {
    // 1. Playbook (61+ plays, situations, glossary)
    fetch("/api/playbook")
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!data) return;
        if (Array.isArray(data.plays) && data.plays.length) state.playbook.plays = data.plays;
        if (Array.isArray(data.situations)) state.playbook.situations = data.situations;
        if (Array.isArray(data.glossary)) state.playbook.glossary = data.glossary;
        if (state.tab === "playbook") renderPlaybookView();
      })
      .catch(() => {});

    // 2. 250 Tactical Drills
    fetch("/api/drills")
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        const list = Array.isArray(data) ? data : data?.drills;
        if (Array.isArray(list) && list.length) {
          state.train.drills = list;
          if (state.tab === "train") renderTrainView();
        }
      })
      .catch(() => {});

    // 3. Teams & Profile (syncs server-persisted lifetime XP & unlocked rewards)
    fetch("/api/coach/teams")
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        const list = Array.isArray(data) ? data : data?.teams;
        if (Array.isArray(list) && list.length) {
          state.team.teams = list;
          state.team.activeTeamId = list[0].id;
          if (state.tab === "team") renderTeamView();
        }
      })
      .catch(() => {});

    fetch("/api/profile")
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        const prof = data?.profile || data;
        if (prof && prof.name) {
          state.team.profile = prof;
          if (typeof prof.totalXp === "number" && prof.totalXp > state.train.totalXp) {
            state.train.totalXp = prof.totalXp;
            state.train.spendableXp = typeof prof.spendableXp === "number" ? prof.spendableXp : prof.totalXp;
            if (Array.isArray(prof.unlockedIds)) {
              state.train.unlockedIds = [...new Set([...state.train.unlockedIds, ...prof.unlockedIds])];
            }
            if (prof.equippedSkin) state.train.equippedSkin = prof.equippedSkin;
            if (prof.equippedBadge) state.train.equippedBadge = prof.equippedBadge;
            applyPoolSkin();
            saveTrainProgress();
          }
          if (state.tab === "me" || state.tab === "train") renderCurrentTab();
        }
      })
      .catch(() => {});

    // 4. Film Library
    fetch("/api/ai/film-library")
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        const items = data?.items || data?.library || [];
        if (Array.isArray(items) && items.length) {
          const merged = items.map((it) => ({
            videoId: it.videoId || "HiAXQ18yCQQ",
            title: it.title || "Game Film",
            channelTitle: it.channelTitle || "Team Film",
            gameDate: it.gameDate || "Synced",
            tags: it.tags || ["Team Film"],
            coachNotes: it.coachNotes || "",
            keyframes: (it.keyframes && it.keyframes.length) ? it.keyframes : SHOWCASE_FILMS[0].keyframes
          }));
          state.film.library = [...merged, ...SHOWCASE_FILMS];
          if (state.tab === "film") renderFilmView();
        }
      })
      .catch(() => {});
  }

  // Listen to Preview Lab control messages (ZERO-STATE-LOSS live rotation / theme / role / tab sync!)
  window.addEventListener("message", (ev) => {
    const msg = ev.data;
    if (!msg || msg.source !== "gwp-preview-lab") return;
    if (msg.orientation) {
      state.orientationMode = msg.orientation;
      syncOrientation();
      syncInsightsPanel();
    }
    if (msg.theme) applyTheme(msg.theme);
    if (msg.role && msg.role !== state.role) switchRole(msg.role);
    if (msg.tab && msg.tab !== state.tab) switchTab(msg.tab);
  });

  // Boot
  window.addEventListener("resize", () => {
    syncOrientation();
    if (state.insights.detent !== "closed") syncInsightsPanel();
  });
  window.addEventListener("orientationchange", syncOrientation);

  loadTrainProgress();
  applyTheme(state.theme);
  syncOrientation();
  renderChrome();
  renderCurrentTab();
  hydrateFromApi();
})();
