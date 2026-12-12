/* ==========================================================================
   goWaterPolo IQ — Clean-Sheet Mobile & iPad-First App Engine
   ========================================================================== */
(() => {
  "use strict";

  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, m => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[m]));
  const lerp = (a, b, t) => a + (b - a) * t;
  const ease = (t) => t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;

  const KEYS = {
    theme: "gowaterpoloiq_theme_v1",
    sfx: "gowaterpoloiq_sfx_v1",
    gamify: "gowaterpoloiq_gamify_v1",
    completed: "gowaterpoloiq_completed_plays_v1",
    lastDrill: "gowaterpoloiq_last_drill_v1",
    pbNotes: "gowaterpoloiq_pb_notes_v1",
    onboard: "gowaterpoloiq_onboard_v3",
    tours: "gowaterpoloiq_tours_v3"
  };

  const RANKS = [
    { lvl: 1, name: "Rookie", min: 0 },
    { lvl: 2, name: "Club", min: 150 },
    { lvl: 3, name: "Varsity", min: 400 },
    { lvl: 4, name: "All-CIF", min: 800 },
    { lvl: 5, name: "D1 Commit", min: 1400 },
    { lvl: 6, name: "Olympian", min: 2200 }
  ];

  const ACCENTS = ["#00d4ff", "#a855f7", "#ffb300", "#00e676", "#ff4757", "#38bdf8"];
  const BEAT_COLORS = { 1: "#00d4ff", 2: "#00e676", 3: "#ffb300", 4: "#a855f7" };

  const app = {
    view: "play",
    drills: [],
    filter: "all",
    curId: null,
    phase: "idle", // idle | buildup | occluded | chain_anim | wrong_reveal | reveal | complete
    animProgress: 0,
    raf: null,
    rtTimer: null,
    occludeAt: 0,
    lockedMs: null,
    chainIdx: 0,
    selectedId: null,
    wrongId: null,
    hoveredId: null,
    shuffledWhy: null,
    stageMode: "pool",
    sfx: localStorage.getItem(KEYS.sfx) !== "0",
    gamify: { xp: 0, streak: 0, bestStreak: 0 },
    token: "",
    pb: { loaded: false, plays: [], techniques: [], situations: [], glossary: [], gamePlans: [], strategies: [], studyLog: {}, activeId: null, stepIdx: 0, playing: false, raf: null, side: "offense", highlightId: null, scope: "all", cat: "all", search: "", zbSpot: "O2", zbHand: "right", zbScheme: "m-drop", zbShowOff: true, zbShowDef: true, zbShowOutlets: true, sitCat: "all", stratFocus: "all", stratSearch: "" },
    lb: { mode: "correct", category: "all" },
    film: { timeline: null, activeIdx: 0 },
    wb: { tool: "draw", beat: 1, arc: "dry", offense: [], defense: [], ballHolder: "O4", actions: [], selectedId: null, snap: null, liveStroke: null, dragging: null, playing: false, raf: null, showRoster: false, rosterMap: {}, dropPreview: null, draggingRosterPlayer: null },
    teams: { list: [], activeId: null }
  };

  try {
    app.gamify = { ...app.gamify, ...(JSON.parse(localStorage.getItem(KEYS.gamify) || "{}") || {}) };
  } catch (_) {}

  // ---------- TOAST ----------
  let toastTimer = null;
  function toast(msg) {
    const el = $("toast");
    if (!el) return;
    el.textContent = msg;
    el.classList.remove("hidden");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.add("hidden"), 2600);
  }

  // ---------- THEME & SOUND ----------
  function applyTheme(t) {
    const mode = t === "light" ? "light" : "dark";
    document.documentElement.setAttribute("data-theme", mode);
    try { localStorage.setItem(KEYS.theme, mode); } catch (_) {}
    $("sunSvg")?.classList.toggle("hidden", mode !== "dark");
    $("moonSvg")?.classList.toggle("hidden", mode !== "light");
    renderCurrentViewCanvases();
  }
  $("themeBtn")?.addEventListener("click", () => {
    applyTheme(document.documentElement.getAttribute("data-theme") === "light" ? "dark" : "light");
  });

  function updateSfxUi() {
    $("sfxOnSvg")?.classList.toggle("hidden", !app.sfx);
    $("sfxOffSvg")?.classList.toggle("hidden", app.sfx);
  }
  $("sfxBtn")?.addEventListener("click", () => {
    app.sfx = !app.sfx;
    try { localStorage.setItem(KEYS.sfx, app.sfx ? "1" : "0"); } catch (_) {}
    updateSfxUi();
    toast(app.sfx ? "Sound ON" : "Sound Muted");
  });

  function playSfx(kind) {
    if (!app.sfx) return;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      const ctx = playSfx._c || (playSfx._c = new AC());
      if (ctx.state === "suspended") ctx.resume();
      const now = ctx.currentTime;
      const notes = kind === "win" ? [523.25, 659.25, 783.99, 1046.5] : [210, 165];
      notes.forEach((f, i) => {
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.type = kind === "win" ? "triangle" : "sawtooth";
        o.frequency.setValueAtTime(f, now + i * 0.075);
        g.gain.setValueAtTime(kind === "win" ? 0.12 : 0.08, now + i * 0.075);
        g.gain.exponentialRampToValueAtTime(0.001, now + i * 0.075 + 0.24);
        o.connect(g); g.connect(ctx.destination);
        o.start(now + i * 0.075); o.stop(now + i * 0.075 + 0.25);
      });
    } catch (_) {}
  }

  // ---------- GAMIFICATION HUD ----------
  function updateHud() {
    let rank = RANKS[0];
    for (const r of RANKS) if (app.gamify.xp >= r.min) rank = r;
    $("hudLevelPill").textContent = `LVL ${rank.lvl} · ${app.gamify.xp} XP`;
    $("hudStreakVal").textContent = String(app.gamify.streak);
    $("hudStreakPill").classList.toggle("streak-hot", app.gamify.streak >= 3);
  }
  function saveGamify() {
    try { localStorage.setItem(KEYS.gamify, JSON.stringify(app.gamify)); } catch (_) {}
  }

  // ---------- COMPLETED PLAYS MEMORY ----------
  function getCompletedMap() {
    try { return JSON.parse(localStorage.getItem(KEYS.completed) || "{}") || {}; } catch (_) { return {}; }
  }
  function markCompleted(id, score, ok) {
    try {
      const m = getCompletedMap();
      const prev = m[id] || {};
      m[id] = { done: true, best: Math.max(prev.best || 0, score), ok: Boolean(prev.ok || ok), ts: Date.now() };
      localStorage.setItem(KEYS.completed, JSON.stringify(m));
    } catch (_) {}
    updatePlayProgressUi();
  }
  function updatePlayProgressUi() {
    const m = getCompletedMap();
    const total = app.drills.length || 250;
    const done = app.drills.filter(d => m[d.id]?.done).length;
    $("playDoneCount").textContent = `${done} / ${total}`;
    $("playProgressFill").style.width = `${Math.max(2, Math.round((done / Math.max(1, total)) * 100))}%`;
    const cur = getCurDrill();
    $("hudDoneChip")?.classList.toggle("hidden", !(cur && m[cur.id]?.done));
  }

  // ---------- SHARED 2D WATER POLO POOL ENGINE ----------
  function getPoolPalette() {
    const light = document.documentElement.getAttribute("data-theme") === "light";
    return light ? {
      w1: "#0c87c4", w2: "#086da3", lane: "rgba(255,255,255,0.22)",
      line2m: "#ef4444", line5m: "#facc15", line6m: "rgba(255,255,255,0.45)",
      offFill: "#ffffff", offStroke: "#0f172a", offText: "#0f172a",
      defFill: "#1e3a8a", defStroke: "#93c5fd", defText: "#ffffff",
      gkFill: "#dc2626", gkStroke: "#fecaca", ballFill: "#facc15", ballStroke: "#713f12"
    } : {
      w1: "#0b4f7c", w2: "#073454", lane: "rgba(186,230,253,0.16)",
      line2m: "#ff4757", line5m: "#facc15", line6m: "rgba(226,232,240,0.34)",
      offFill: "#f8fafc", offStroke: "#0f172a", offText: "#0f172a",
      defFill: "#1d4ed8", defStroke: "#93c5fd", defText: "#ffffff",
      gkFill: "#dc2626", gkStroke: "#fca5a5", ballFill: "#facc15", ballStroke: "#422006"
    };
  }

  function sizeCanvas(canvas, ratio = 0.68) {
    const r = canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(300, Math.round(r.width || 680));
    const h = Math.round(w * ratio);
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    return { w, h, dpr };
  }

  function drawPoolBase(ctx, w, h, dpr, pal) {
    ctx.save();
    ctx.scale(dpr, dpr);
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, pal.w1); g.addColorStop(1, pal.w2);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    const padX = w * 0.03, padY = h * 0.04, pw = w - padX * 2, ph = h - padY * 2;
    const toX = lx => padX + (lx / 100) * pw;
    const toY = ly => padY + (ly / 68) * ph;

    // Subtle water lanes
    ctx.strokeStyle = pal.lane; ctx.lineWidth = 1;
    for (let x = 20; x <= 80; x += 15) {
      ctx.beginPath(); ctx.moveTo(toX(x), padY); ctx.lineTo(toX(x), padY + ph); ctx.stroke();
    }

    // Pool perimeter
    ctx.strokeStyle = "rgba(255,255,255,0.45)"; ctx.lineWidth = 2;
    ctx.strokeRect(padX, padY, pw, ph);

    // 2m (red), 5m (yellow), 6m (white dashed)
    const drawLine = (ly, col, dash, lbl) => {
      ctx.save();
      ctx.strokeStyle = col; ctx.lineWidth = 2;
      if (dash) ctx.setLineDash(dash);
      ctx.beginPath(); ctx.moveTo(padX, toY(ly)); ctx.lineTo(padX + pw, toY(ly)); ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = col; ctx.font = "800 10px Nunito, sans-serif"; ctx.textAlign = "left";
      ctx.fillText(lbl, padX + 6, toY(ly) - 4);
      ctx.restore();
    };
    drawLine(14, pal.line2m, [6, 5], "2M");
    drawLine(30, pal.line5m, [8, 5], "5M");
    drawLine(37, pal.line6m, [4, 6], "6M");

    // Goal Cage (x: 40..60, y: 2..8.5)
    const gx1 = toX(40), gx2 = toX(60), gy1 = toY(1.5), gy2 = toY(8.5);
    ctx.fillStyle = "rgba(255,255,255,0.16)";
    ctx.fillRect(gx1, gy1, gx2 - gx1, gy2 - gy1);
    ctx.strokeStyle = "#ffffff"; ctx.lineWidth = 3;
    ctx.strokeRect(gx1, gy1, gx2 - gx1, gy2 - gy1);

    ctx.restore();
    return { padX, padY, pw, ph, toX, toY };
  }

  function drawArrow(ctx, x1, y1, x2, y2, color, dashed = false) {
    ctx.save();
    ctx.strokeStyle = color; ctx.fillStyle = color; ctx.lineWidth = 3; ctx.lineCap = "round";
    if (dashed) ctx.setLineDash([7, 5]);
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
    ctx.setLineDash([]);
    const a = Math.atan2(y2 - y1, x2 - x1), hl = 10;
    ctx.beginPath();
    ctx.moveTo(x2, y2);
    ctx.lineTo(x2 - hl * Math.cos(a - Math.PI / 6), y2 - hl * Math.sin(a - Math.PI / 6));
    ctx.lineTo(x2 - hl * Math.cos(a + Math.PI / 6), y2 - hl * Math.sin(a + Math.PI / 6));
    ctx.closePath(); ctx.fill();
    ctx.restore();
  }

  function interpPlayers(a, b, t) {
    const et = ease(Math.max(0, Math.min(1, t)));
    return (a || []).map((p, i) => {
      const q = (b || [])[i] || p;
      return { ...p, x: lerp(p.x, q.x, et), y: lerp(p.y, q.y, et) };
    });
  }

  function computeBallPos(players, events, t) {
    let pos = { x: 50, y: 34, pump: false, shotImpact: false };
    const find = id => (players || []).find(p => p.id === id) || (players || [])[0];
    (events || []).forEach(ev => {
      if (t >= ev.t) {
        if (ev.holder) {
          const p = find(ev.holder);
          if (p) pos = { x: p.x + 2.4, y: p.y - 2.2, pump: !!ev.pump, shotImpact: false };
        } else if (ev.from) {
          const lt = Math.max(0, Math.min(1, (t - ev.t) / Math.max(0.01, ev.duration || 0.28)));
          const pf = find(ev.from), dst = ev.toPoint || find(ev.to);
          if (pf && dst) {
            pos = {
              x: lerp(pf.x, dst.x, lt),
              y: lerp(pf.y, dst.y, lt) - Math.sin(lt * Math.PI) * (ev.isShot ? 1.5 : 2.8),
              pump: false,
              shotImpact: Boolean(ev.isShot && lt >= 0.9)
            };
          }
        }
      }
    });
    return pos;
  }

  // ---------- NAVIGATION (BOTTOM TAB BAR) ----------
  function switchView(view) {
    if (tour.active) closeTour();
    stopPlayAnim();
    stopPbAnim();
    stopWbAnim();
    // Stop any embedded video when switching away from Play or Film
    if (app.view === "play" && view !== "play") $("splitYtIframe").src = "about:blank";
    app.view = view;
    ["play", "playbook", "ranks", "film", "coach"].forEach(v => {
      $(`view-${v}`)?.classList.toggle("hidden", v !== view);
    });
    document.querySelectorAll(".bnav-btn").forEach(b => {
      b.setAttribute("data-active", b.getAttribute("data-view") === view ? "true" : "false");
    });
    if (view === "play") renderPlayCanvas();
    else if (view === "playbook") initPlaybook();
    else if (view === "ranks") renderRanks();
    else if (view === "film") { loadSharedFilmLibrary(); renderFilmBoard(); }
    else if (view === "coach") { renderWbCanvas(); loadTeams(); }

    // First-visit interactive spotlight tour per screen
    try {
      const seen = JSON.parse(localStorage.getItem(KEYS.tours) || "{}") || {};
      if (localStorage.getItem(KEYS.onboard) && !seen[view]) {
        setTimeout(() => { if (app.view === view) startTour(view, false); }, 300);
      }
    } catch (_) {}
  }

  document.querySelectorAll(".bnav-btn").forEach(b => {
    b.addEventListener("click", () => switchView(b.getAttribute("data-view")));
  });

  function renderCurrentViewCanvases() {
    if (app.view === "play") renderPlayCanvas();
    else if (app.view === "playbook") { renderPbCanvas(); renderZbCanvas(); }
    else if (app.view === "film") renderFilmBoard();
    else if (app.view === "coach") renderWbCanvas();
  }

  // =========================================================================
  // SCREEN 1: PLAY (250 PLAYS + MULTI-CLICK CHAINS + TAPPABLE GOAL + FX)
  // =========================================================================
  function getFilteredDrills() {
    const m = getCompletedMap();
    let list = app.drills;
    if (app.filter === "unplayed") {
      const u = list.filter(d => !m[d.id]?.done);
      return u.length ? u : list;
    }
    if (app.filter === "offense") return list.filter(d => d.side !== "defense");
    if (app.filter === "defense") return list.filter(d => d.side === "defense");
    if (app.filter !== "all") return list.filter(d => d.category === app.filter);
    return list;
  }

  function getCurDrill() {
    return app.drills.find(d => d.id === app.curId) || app.drills[0] || null;
  }

  function stopPlayAnim() {
    if (app.raf) cancelAnimationFrame(app.raf);
    app.raf = null;
    clearInterval(app.rtTimer);
    app.rtTimer = null;
  }

  function buildShuffledWhy(d) {
    const base = (d.defenseOptions || []).map(o => ({ ...o }));
    for (let i = base.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = base[i]; base[i] = base[j]; base[j] = tmp;
    }
    return base;
  }

  function loadPlay(drillId) {
    stopPlayAnim();
    app.curId = drillId;
    try { localStorage.setItem(KEYS.lastDrill, drillId); } catch (_) {}
    const d = getCurDrill();
    if (!d) return;

    app.phase = "idle";
    app.animProgress = 0;
    app.chainIdx = 0;
    app.selectedId = null;
    app.wrongId = null;
    app.lockedMs = null;
    app.shuffledWhy = buildShuffledWhy(d);

    const isDef = d.side === "defense";
    $("hudSideChip").textContent = isDef ? "DEFENSE" : "OFFENSE";
    $("hudSideChip").style.background = isDef ? "var(--warning)" : "var(--primary)";
    $("hudCatChip").textContent = ({ "6-on-5": "6-on-5", "5-on-6": "5-on-6", "half-court": "6-on-6", "transition": "Counter" })[d.category] || d.category;
    $("hudClockChip").textContent = `:${String(d.shotClockStart || 17).padStart(2, "0")}`;
    $("hudSpeedChip").textContent = "0.00s";

    // Only show Split Video toggle for real AI-parsed YouTube clips!
    const hasRealVideo = Boolean(d.aiMode === "live-gemini" || String(d.aiMode || "").startsWith("cached-"));
    $("videoModeWrap").classList.toggle("hidden", !hasRealVideo);
    if (!hasRealVideo) {
      app.stageMode = "pool";
      $("splitVideoBox").classList.add("hidden");
      $("splitYtIframe").src = "about:blank";
    }

    $("conceptCard").classList.add("hidden");
    $("reveal3sBtn").disabled = true;
    updatePlayProgressUi();
    updatePlayOverlayUi();
    renderPlayCanvas();
  }

  function updatePlayOverlayUi() {
    const isIdle = app.phase === "idle";
    const isOcc = app.phase === "occluded";
    $("centerPlayOverlay").classList.toggle("hidden", !isIdle);
    $("questionSheet").classList.toggle("hidden", !isOcc);
    $("qStep1").classList.toggle("hidden", !(isOcc && !app.selectedId));
    $("qStep2").classList.toggle("hidden", !(isOcc && app.selectedId));
  }

  function renderPlayOptions() {
    const d = getCurDrill();
    if (!d) return;
    const isDef = d.side === "defense";
    const activeChain = d.chainSteps?.[app.chainIdx];
    $("qStep1Title").textContent = activeChain
      ? activeChain.prompt
      : (isDef ? "Tap the defender who must rotate" : "Tap a teammate to pass or tap the Cage to shoot");

    const opts = (d.targetOptions || []).map(o => ({ ...o }));
    if (!isDef && !opts.some(o => o.id === "GOAL")) opts.push({ id: "GOAL", label: "Cage — Shoot" });
    $("qCapGrid").innerHTML = opts.map((o, i) => `
      <button type="button" data-cap="${esc(o.id)}" class="answer-tile" style="border-left-color:${ACCENTS[i % ACCENTS.length]};min-height:46px;padding:8px 10px;font-size:14px;">
        ${esc(o.label.split("—")[0].trim())}
      </button>
    `).join("");
    $("qCapGrid").querySelectorAll("[data-cap]").forEach(b => b.addEventListener("click", () => handleCapPick(b.getAttribute("data-cap"))));

    $("qWhyGrid").innerHTML = (app.shuffledWhy || []).map((o, i) => `
      <button type="button" data-why="${esc(o.id)}" class="answer-tile" style="border-left-color:${ACCENTS[i % ACCENTS.length]};">
        ${esc(o.label)}
      </button>
    `).join("");
    $("qWhyGrid").querySelectorAll("[data-why]").forEach(b => b.addEventListener("click", () => handleWhyPick(b.getAttribute("data-why"))));
  }

  function startBuildup() {
    const d = getCurDrill();
    if (!d) return;
    stopPlayAnim();
    app.phase = "buildup";
    app.animProgress = 0;
    app.chainIdx = 0;
    app.selectedId = null;
    app.wrongId = null;
    app.lockedMs = null;
    $("conceptCard").classList.add("hidden");
    $("reveal3sBtn").disabled = true;
    updatePlayOverlayUi();
    renderPlayCanvas();

    const durMs = (d.buildup?.duration || 2.5) * 1000;
    let t0 = null;
    function step(now) {
      if (app.phase !== "buildup") return;
      if (t0 === null) t0 = now;
      const t = Math.min(1, (now - t0) / durMs);
      app.animProgress = t;
      $("hudClockChip").textContent = `:${String(Math.round(lerp(d.shotClockStart || 17, d.shotClockFreeze || 14, t))).padStart(2, "0")}`;
      renderPlayCanvas();
      if (t < 1) app.raf = requestAnimationFrame(step);
      else enterFreeze();
    }
    app.raf = requestAnimationFrame(step);
  }

  function enterFreeze() {
    app.phase = "occluded";
    app.occludeAt = performance.now();
    renderPlayOptions();
    updatePlayOverlayUi();
    renderPlayCanvas();
    clearInterval(app.rtTimer);
    app.rtTimer = setInterval(() => {
      if (app.lockedMs !== null) return;
      $("hudSpeedChip").textContent = `${((performance.now() - app.occludeAt) / 1000).toFixed(2)}s`;
    }, 40);
  }

  function lockSpeed() {
    if (app.lockedMs !== null) return;
    clearInterval(app.rtTimer);
    app.lockedMs = Math.max(180, Math.round(performance.now() - app.occludeAt));
    $("hudSpeedChip").textContent = `${(app.lockedMs / 1000).toFixed(2)}s`;
  }

  function animateChainNext(d, idx) {
    stopPlayAnim();
    app.phase = "chain_anim";
    app.chainIdx = idx;
    app.animProgress = 0;
    updatePlayOverlayUi();
    let t0 = null;
    function step(now) {
      if (app.phase !== "chain_anim") return;
      if (t0 === null) t0 = now;
      const t = Math.min(1, (now - t0) / 800);
      app.animProgress = t;
      renderPlayCanvas();
      if (t < 1) app.raf = requestAnimationFrame(step);
      else {
        app.chainIdx = idx + 1;
        app.phase = "occluded";
        app.selectedId = null;
        renderPlayOptions();
        updatePlayOverlayUi();
        renderPlayCanvas();
      }
    }
    app.raf = requestAnimationFrame(step);
  }

  function handleCapPick(id) {
    if (app.phase !== "occluded") return;
    const d = getCurDrill();
    if (!d) return;

    // Multi-click chain play (Move 1 -> animate shift -> Move 2 Goal finish!)
    if (Array.isArray(d.chainSteps) && d.chainSteps.length >= 2) {
      const step = d.chainSteps[app.chainIdx];
      if (step && app.chainIdx < d.chainSteps.length - 1) {
        if (id === step.correctId) {
          lockSpeed();
          playSfx("win");
          toast(`Move ${app.chainIdx + 1}/${d.chainSteps.length} right — defense shifted!`);
          animateChainNext(d, app.chainIdx);
          return;
        }
      } else if (step && app.chainIdx === d.chainSteps.length - 1) {
        const matched = (step.correctId === "GOAL" && (id === "GOAL" || id === step.carrierId)) || id === step.correctId;
        app.selectedId = matched ? d.correctTargetId : id;
        app.pickedRawId = id;
        $("qPickedLabel").textContent = id === "GOAL" ? "Cage — Shoot" : id;
        updatePlayOverlayUi();
        renderPlayCanvas();
        return;
      }
    }

    lockSpeed();
    const resolved = (id === "GOAL" && d.side !== "defense") ? d.ballCarrierAtFreeze : id;
    app.selectedId = resolved;
    app.pickedRawId = id;
    const lbl = id === "GOAL" ? "Cage — Shoot" : ((d.targetOptions || []).find(o => o.id === resolved)?.label || resolved);
    $("qPickedLabel").textContent = lbl;
    updatePlayOverlayUi();
    renderPlayCanvas();
  }

  function handleWhyPick(whyId) {
    const d = getCurDrill();
    if (!d || !app.selectedId) return;
    const activeChain = d.chainSteps?.[app.chainIdx];
    const secMap = activeChain?.secondaryTargets || d.secondaryTargets || {};
    const partialNote = secMap[app.pickedRawId || app.selectedId] || null;
    const tOk = app.selectedId === d.correctTargetId;
    const isPartial = !tOk && Boolean(partialNote);
    const dOk = whyId === d.correctDefenseId;
    const rtMs = app.lockedMs || 1800;
    const score = (tOk ? 50 : isPartial ? 30 : 0) + (dOk ? 50 : 0);

    markCompleted(d.id, score, tOk && dOk);
    // Log attempt to server silently if online
    fetch("/api/attempts", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(app.token ? { Authorization: `Bearer ${app.token}` } : {}) },
      body: JSON.stringify({ mode: "Play", category: d.pillar || d.category, clipId: d.id, clipTitle: d.title, score, correct: tOk && dOk, reactionMs: rtMs })
    }).catch(() => {});

    // Gamified FX + XP + Streak + Sound
    const stage = $("poolStage");
    if (tOk && dOk) {
      app.gamify.streak += 1;
      app.gamify.bestStreak = Math.max(app.gamify.bestStreak, app.gamify.streak);
      const earned = app.gamify.streak >= 3 ? 75 : 50;
      app.gamify.xp += earned;
      saveGamify(); updateHud();
      playSfx("win");
      fireConfetti();
      popXp(app.gamify.streak >= 3 ? `+${earned} XP · ${app.gamify.streak}x STREAK` : `+${earned} XP`, true);
      stage.classList.remove("anim-win"); void stage.offsetWidth; stage.classList.add("anim-win");
    } else if (tOk) {
      app.gamify.xp += 20; saveGamify(); updateHud();
      playSfx("win");
      popXp("+20 XP · RIGHT CAP", true);
    } else if (isPartial) {
      const earned = dOk ? 35 : 25;
      app.gamify.xp += earned; saveGamify(); updateHud();
      playSfx("win");
      popXp(`+${earned} XP · PARTIAL CREDIT`, true);
    } else {
      app.gamify.streak = 0; saveGamify(); updateHud();
      playSfx("miss");
      popXp("TURNOVER", false);
      stage.classList.remove("anim-shake"); void stage.offsetWidth; stage.classList.add("anim-shake");
    }

    // Populate Always-On Concept Card
    const card = $("conceptCard");
    card.className = `concept-card ${tOk && dOk ? "win" : isPartial ? "win" : "miss"}`;
    $("conceptVerdictBadge").textContent = tOk && dOk
      ? "NICE READ · 100%"
      : (tOk ? "RIGHT CAP · CHECK WHY" : (isPartial ? "PARTIAL CREDIT · SAFE RESET" : "TURNOVER"));
    $("conceptVerdictBadge").style.background = tOk && dOk ? "var(--success)" : (tOk || isPartial ? "var(--warning)" : "var(--error)");
    $("conceptVerdictBadge").style.color = (tOk || isPartial) ? "#031522" : "#ffffff";
    $("conceptSpeedBadge").textContent = `${(rtMs / 1000).toFixed(2)}s`;

    if (!tOk) {
      $("conceptWrongBox").classList.remove("hidden");
      $("conceptWrongText").textContent = partialNote || d.wrongReasons?.[app.selectedId] || "That pass/shot is covered by the defender — see why the open read works below.";
    } else {
      $("conceptWrongBox").classList.add("hidden");
    }
    $("conceptNameText").textContent = d.conceptName || d.title;
    $("conceptWhyText").textContent = d.whyExplanation || d.actualPlaySummary || "";
    $("conceptKeyText").textContent = d.coachingNote ? `Pool Key: ${d.coachingNote}` : "";

    $("reveal3sBtn").disabled = false;
    if (!tOk) startWrongAnim(app.selectedId);
    else startReveal3s();
  }

  function startWrongAnim(wrongId) {
    stopPlayAnim();
    app.phase = "wrong_reveal";
    app.wrongId = wrongId;
    app.animProgress = 0;
    updatePlayOverlayUi();
    let t0 = null;
    function step(now) {
      if (app.phase !== "wrong_reveal") return;
      if (t0 === null) t0 = now;
      const t = Math.min(1, (now - t0) / 1200);
      app.animProgress = t;
      renderPlayCanvas();
      if (t < 1) app.raf = requestAnimationFrame(step);
    }
    app.raf = requestAnimationFrame(step);
  }

  function startReveal3s() {
    stopPlayAnim();
    app.phase = "reveal";
    app.animProgress = 0;
    updatePlayOverlayUi();
    let t0 = null;
    function step(now) {
      if (app.phase !== "reveal") return;
      if (t0 === null) t0 = now;
      const t = Math.min(1, (now - t0) / 2600);
      app.animProgress = t;
      renderPlayCanvas();
      if (t < 1) app.raf = requestAnimationFrame(step);
      else { app.phase = "complete"; renderPlayCanvas(); }
    }
    app.raf = requestAnimationFrame(step);
  }

  function fireConfetti() {
    const c = $("fxCanvas");
    if (!c) return;
    const r = c.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    c.width = Math.round(r.width * dpr); c.height = Math.round(r.height * dpr);
    const ctx = c.getContext("2d");
    const parts = Array.from({ length: 44 }, () => {
      const a = Math.random() * Math.PI * 2, s = 2.6 + Math.random() * 5.8;
      return { x: r.width / 2, y: r.height * 0.36, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 2, sz: 5 + Math.random() * 5, col: ACCENTS[Math.floor(Math.random() * ACCENTS.length)], life: 1 };
    });
    function tick() {
      ctx.save(); ctx.scale(dpr, dpr); ctx.clearRect(0, 0, r.width, r.height);
      let alive = false;
      for (const p of parts) {
        p.x += p.vx; p.y += p.vy; p.vy += 0.17; p.life -= 0.022;
        if (p.life > 0) { alive = true; ctx.globalAlpha = p.life; ctx.fillStyle = p.col; ctx.fillRect(p.x, p.y, p.sz, p.sz * 0.65); }
      }
      ctx.restore();
      if (alive) requestAnimationFrame(tick);
      else ctx.clearRect(0, 0, c.width, c.height);
    }
    requestAnimationFrame(tick);
  }

  function popXp(txt, good) {
    const layer = $("xpPopLayer");
    if (!layer) return;
    const el = document.createElement("div");
    el.className = "xp-pop";
    el.style.background = good ? "var(--success)" : "var(--error)";
    el.style.color = good ? "#031a0d" : "#ffffff";
    el.textContent = txt;
    layer.appendChild(el);
    setTimeout(() => el.remove(), 1450);
  }

  function renderPlayCanvas() {
    const canvas = $("poolCanvas");
    const d = getCurDrill();
    if (!canvas || !d?.buildup) return;
    const ctx = canvas.getContext("2d");
    const { w, h, dpr } = sizeCanvas(canvas, 0.66);
    const pal = getPoolPalette();
    const geom = drawPoolBase(ctx, w, h, dpr, pal);
    const capR = Math.max(13, Math.min(18, geom.pw * 0.026));

    let off, def, ball;
    if (app.phase === "idle") {
      off = d.buildup.offenseStart; def = d.buildup.defenseStart;
      ball = computeBallPos(off, d.buildup.ballEvents, 0);
    } else if (app.phase === "buildup") {
      off = interpPlayers(d.buildup.offenseStart, d.buildup.offenseFreeze, app.animProgress);
      def = interpPlayers(d.buildup.defenseStart, d.buildup.defenseFreeze, app.animProgress);
      ball = computeBallPos(off, d.buildup.ballEvents, app.animProgress);
    } else if (app.phase === "chain_anim" && d.chainSteps?.[app.chainIdx]) {
      const st = d.chainSteps[app.chainIdx];
      off = interpPlayers(st.offenseStart, st.offenseAfter, app.animProgress);
      def = interpPlayers(st.defenseStart, st.defenseAfter, app.animProgress);
      const pf = off.find(p => p.id === st.carrierId) || off[0];
      const pt = st.passEvent?.to ? (off.find(p => p.id === st.passEvent.to) || off[0]) : (st.shotPoint || { x: 50, y: 6.5 });
      ball = { x: lerp(pf.x, pt.x, ease(app.animProgress)), y: lerp(pf.y, pt.y, ease(app.animProgress)) - Math.sin(app.animProgress * Math.PI) * 2.5 };
    } else if (app.phase === "occluded") {
      const st = d.chainSteps?.[app.chainIdx];
      off = st ? st.offenseStart : d.buildup.offenseFreeze;
      def = st ? st.defenseStart : d.buildup.defenseFreeze;
      const car = off.find(p => p.id === (st ? st.carrierId : d.ballCarrierAtFreeze)) || off[0];
      ball = { x: car.x + 2.4, y: car.y - 2.2 };
    } else if (app.phase === "wrong_reveal") {
      off = d.buildup.offenseFreeze; def = d.buildup.defenseFreeze;
      const car = off.find(p => p.id === d.ballCarrierAtFreeze) || off[0];
      const tgt = off.find(p => p.id === app.wrongId) || { x: 50, y: 12 };
      const ix = lerp(car.x, tgt.x, 0.72), iy = lerp(car.y, tgt.y, 0.72);
      ball = { x: lerp(car.x, ix, ease(Math.min(1, app.animProgress * 1.3))), y: lerp(car.y, iy, ease(Math.min(1, app.animProgress * 1.3))) };
    } else {
      const rt = app.phase === "complete" ? 1 : app.animProgress;
      off = interpPlayers(d.buildup.offenseFreeze, d.reveal.offenseEnd, rt);
      def = interpPlayers(d.buildup.defenseFreeze, d.reveal.defenseEnd, rt);
      ball = computeBallPos(off, d.reveal.ballEvents, rt);
    }

    renderPlayCanvas._hits = [];
    ctx.save(); ctx.scale(dpr, dpr);
    const isDef = d.side === "defense";

    // Tappable Cage hitbox on offense (neutral — never spoils when Shoot is the answer!)
    if (!isDef && app.phase === "occluded") {
      const gx1 = geom.toX(38), gx2 = geom.toX(62), gy1 = geom.toY(1.5), gy2 = geom.toY(11);
      const hov = app.hoveredId === "GOAL";
      renderPlayCanvas._hits.push({ id: "GOAL", rect: true, x1: gx1 - 6, y1: gy1 - 6, x2: gx2 + 6, y2: gy2 + 6 });
      ctx.beginPath(); ctx.roundRect(gx1, gy1, gx2 - gx1, gy2 - gy1, 8);
      ctx.fillStyle = hov ? "rgba(0,212,255,0.22)" : "rgba(255,255,255,0.06)"; ctx.fill();
      ctx.strokeStyle = hov ? "#00d4ff" : "rgba(255,255,255,0.45)"; ctx.lineWidth = hov ? 3 : 1.5;
      ctx.stroke();
      ctx.fillStyle = "#ffffff"; ctx.font = "900 11px Nunito, sans-serif"; ctx.textAlign = "center";
      ctx.fillText("CAGE", (gx1 + gx2) / 2, gy2 + 14);
    }

    // GK
    const gkX = geom.toX(50 + (ball.x - 50) * 0.14), gkY = geom.toY(8.5);
    if (isDef && app.phase === "occluded") renderPlayCanvas._hits.push({ id: "GK", x: gkX, y: gkY, r: capR + 10 });
    ctx.beginPath(); ctx.arc(gkX, gkY, capR * 0.9, 0, Math.PI * 2);
    ctx.fillStyle = pal.gkFill; ctx.fill(); ctx.strokeStyle = pal.gkStroke; ctx.lineWidth = 2.5; ctx.stroke();
    ctx.fillStyle = "#fff"; ctx.font = "900 12px Nunito, sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText("GK", gkX, gkY);

    // Defense
    def.forEach(p => {
      const cx = geom.toX(p.x), cy = geom.toY(p.y);
      if (isDef && app.phase === "occluded") renderPlayCanvas._hits.push({ id: p.id, x: cx, y: cy, r: capR + 12 });
      if (isDef && app.phase === "occluded") {
        ctx.beginPath(); ctx.arc(cx, cy, capR + 5, 0, Math.PI * 2);
        ctx.strokeStyle = app.hoveredId === p.id ? "#00d4ff" : "rgba(250,204,21,0.55)"; ctx.lineWidth = 2.5; ctx.stroke();
      }
      ctx.beginPath(); ctx.arc(cx, cy, capR, 0, Math.PI * 2);
      ctx.fillStyle = pal.defFill; ctx.fill(); ctx.strokeStyle = pal.defStroke; ctx.lineWidth = 2.4; ctx.stroke();
      ctx.fillStyle = pal.defText; ctx.fillText(p.num, cx, cy);
    });

    // Offense
    const carId = d.chainSteps?.[app.chainIdx]?.carrierId || d.ballCarrierAtFreeze;
    off.forEach(p => {
      const cx = geom.toX(p.x), cy = geom.toY(p.y);
      if (!isDef && app.phase === "occluded") {
        renderPlayCanvas._hits.push({ id: p.id, x: cx, y: cy, r: capR + 12 });
        ctx.beginPath(); ctx.arc(cx, cy, capR + 5, 0, Math.PI * 2);
        ctx.strokeStyle = app.hoveredId === p.id ? "#00d4ff" : "rgba(255,255,255,0.55)"; ctx.lineWidth = app.hoveredId === p.id ? 3.5 : 2; ctx.stroke();
      }
      ctx.beginPath(); ctx.arc(cx, cy, capR, 0, Math.PI * 2);
      ctx.fillStyle = pal.offFill; ctx.fill();
      ctx.strokeStyle = p.id === carId ? "#facc15" : pal.offStroke; ctx.lineWidth = p.id === carId ? 3.5 : 2.2; ctx.stroke();
      ctx.fillStyle = pal.offText; ctx.fillText(p.num, cx, cy);
    });

    // Ball
    ctx.beginPath(); ctx.arc(geom.toX(ball.x), geom.toY(ball.y), Math.max(7, capR * 0.46), 0, Math.PI * 2);
    ctx.fillStyle = pal.ballFill; ctx.fill(); ctx.strokeStyle = pal.ballStroke; ctx.lineWidth = 2; ctx.stroke();
    ctx.restore();
  }

  $("poolCanvas").addEventListener("pointermove", (e) => {
    if (app.phase !== "occluded") return;
    const r = $("poolCanvas").getBoundingClientRect();
    const x = e.clientX - r.left, y = e.clientY - r.top;
    const hit = (renderPlayCanvas._hits || []).find(h => h.rect ? (x >= h.x1 && x <= h.x2 && y >= h.y1 && y <= h.y2) : Math.hypot(h.x - x, h.y - y) <= h.r);
    const nid = hit ? hit.id : null;
    if (nid !== app.hoveredId) { app.hoveredId = nid; renderPlayCanvas(); }
  });
  $("poolCanvas").addEventListener("click", (e) => {
    if (app.phase === "idle") { startBuildup(); return; }
    if (app.phase !== "occluded") return;
    const r = $("poolCanvas").getBoundingClientRect();
    const x = e.clientX - r.left, y = e.clientY - r.top;
    const hit = (renderPlayCanvas._hits || []).find(h => h.rect ? (x >= h.x1 && x <= h.x2 && y >= h.y1 && y <= h.y2) : Math.hypot(h.x - x, h.y - y) <= h.r + 4);
    if (hit) handleCapPick(hit.id);
  });

  function goRelativePlay(delta) {
    const list = getFilteredDrills();
    if (!list.length) return;
    const idx = list.findIndex(d => d.id === app.curId);
    const nextIdx = (idx < 0 ? 0 : (idx + delta + list.length) % list.length);
    loadPlay(list[nextIdx].id);
  }

  $("centerPlayBtn").addEventListener("click", startBuildup);
  $("replayPlayBtn").addEventListener("click", startBuildup);
  $("reveal3sBtn").addEventListener("click", startReveal3s);
  $("prevPlayBtn").addEventListener("click", () => goRelativePlay(-1));
  $("nextPlayBtn").addEventListener("click", () => goRelativePlay(1));
  $("conceptNextBtn").addEventListener("click", () => goRelativePlay(1));
  $("qChangePickBtn").addEventListener("click", () => { app.selectedId = null; updatePlayOverlayUi(); });
  $("shuffleBtn").addEventListener("click", () => {
    const list = getFilteredDrills();
    if (!list.length) return;
    loadPlay(list[Math.floor(Math.random() * list.length)].id);
  });

  // Filter Sheet
  $("openFilterBtn").addEventListener("click", () => $("filterModal").classList.remove("hidden"));
  $("closeFilterBtn").addEventListener("click", () => $("filterModal").classList.add("hidden"));
  $("filterModal").addEventListener("click", (e) => { if (e.target === $("filterModal")) $("filterModal").classList.add("hidden"); });
  document.querySelectorAll(".flt-opt").forEach(btn => btn.addEventListener("click", () => {
    app.filter = btn.getAttribute("data-flt");
    $("activeFilterLabel").textContent = btn.textContent;
    document.querySelectorAll(".flt-opt").forEach(b => b.className = b === btn ? "btn-3d sm primary flt-opt" : "btn-3d sm ghost flt-opt");
    $("filterModal").classList.add("hidden");
    const list = getFilteredDrills();
    if (list.length) loadPlay(list[0].id);
  }));

  // =========================================================================
  // SCREEN 2: PLAYBOOK & INTERACTIVE ZONE-BLOCKING LAB
  // =========================================================================
  function stopPbAnim() {
    app.pb.playing = false;
    if (app.pb.raf) cancelAnimationFrame(app.pb.raf);
    app.pb.raf = null;
    $("pbPlaySeqLabel").textContent = "Animate";
  }

  async function initPlaybook(force = false) {
    if (!app.pb.loaded || force) {
      try {
        const res = await fetch("/api/playbook");
        const data = await res.json();
        app.pb.plays = data.plays || [];
        app.pb.techniques = data.techniques || [];
        app.pb.situations = data.situations || [];
        app.pb.glossary = data.glossary || [];
        app.pb.gamePlans = data.gamePlans || [];
        app.pb.strategies = data.strategies || [];
        app.pb.studyLog = data.studyLog || {};
        app.pb.loaded = true;
      } catch (_) {}
    }
    if (app.pb.plays.length && !app.pb.plays.some(p => p.id === app.pb.activeId)) {
      app.pb.activeId = app.pb.plays[0].id;
    }
    renderPbStrip();
    renderPbActive();
    renderZbCanvas();
    renderTechGrid();
    renderGamePlans();
    renderSituations();
    renderGlossary();
    renderStrategies();
  }

  function getFilteredPbPlays() {
    const q = (app.pb.search || "").trim().toLowerCase();
    return (app.pb.plays || []).filter(p => {
      const isTeam = Boolean(p.isCoachCustom || p.isStandard === false);
      if (app.pb.scope === "standard" && isTeam) return false;
      if (app.pb.scope === "team" && !isTeam) return false;
      if (app.pb.cat !== "all" && p.category !== app.pb.cat) return false;
      if (q) {
        const hay = `${p.teamCallName} ${p.traditionalName} ${p.category} ${p.overallDescription || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }

  function getPbPlay() {
    const list = getFilteredPbPlays();
    return list.find(p => p.id === app.pb.activeId) || list[0] || app.pb.plays[0] || null;
  }

  function renderPbStrip() {
    const list = getFilteredPbPlays();
    if (list.length && !list.some(p => p.id === app.pb.activeId)) app.pb.activeId = list[0].id;
    if (!list.length) {
      $("pbCardStrip").innerHTML = `<div style="padding:14px;color:var(--muted);font-weight:700;">No plays match this filter yet. Try switching to All or Standard, or save a custom play from Coach!</div>`;
      return;
    }
    $("pbCardStrip").innerHTML = list.map(p => {
      const isTeam = Boolean(p.isCoachCustom || p.isStandard === false);
      return `
      <button type="button" data-pb="${esc(p.id)}" class="pb-card ${p.id === app.pb.activeId ? "active" : ""}">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;margin-bottom:6px;">
          <span class="hud-pill ${isTeam ? "gold" : "primary"}" style="height:26px;font-size:12px;padding:0 10px;">${esc(p.teamCallName)}</span>
          <span style="font-size:11px;font-weight:800;color:var(--muted);">${isTeam ? "TEAM" : esc(p.category)}</span>
        </div>
        <div style="font-size:15px;font-weight:900;line-height:1.25;">${esc(p.traditionalName)}</div>
      </button>`;
    }).join("");
    $("pbCardStrip").querySelectorAll("[data-pb]").forEach(b => b.addEventListener("click", () => {
      stopPbAnim();
      app.pb.activeId = b.getAttribute("data-pb");
      app.pb.stepIdx = 0;
      app.pb.highlightId = null;
      renderPbStrip(); renderPbActive();
    }));
  }

  document.querySelectorAll(".pb-scope-btn").forEach(b => b.addEventListener("click", () => {
    app.pb.scope = b.getAttribute("data-pb-scope");
    document.querySelectorAll(".pb-scope-btn").forEach(x => x.classList.toggle("active", x === b));
    renderPbStrip(); renderPbActive();
  }));
  $("pbCatFilter")?.addEventListener("change", (e) => { app.pb.cat = e.target.value; renderPbStrip(); renderPbActive(); });
  $("pbSearchInput")?.addEventListener("input", (e) => { app.pb.search = e.target.value; renderPbStrip(); renderPbActive(); });
  $("pbClearSpotBtn")?.addEventListener("click", () => { app.pb.highlightId = null; updatePbSpotlight(); renderPbCanvas(); });

  function updatePbSpotlight() {
    const banner = $("pbSpotlightBanner");
    const play = getPbPlay();
    if (!banner || !play || !app.pb.highlightId) {
      banner?.classList.add("hidden");
      return;
    }
    const allPos = [...(play.positionBreakdown?.offense || []), ...(play.positionBreakdown?.defense || [])];
    const info = allPos.find(x => x.id === app.pb.highlightId);
    $("pbSpotTitle").textContent = info ? info.label : `Cap ${app.pb.highlightId}`;
    $("pbSpotBody").innerHTML = info
      ? `<div><strong>What to do:</strong> ${esc(info.assignment)}</div><div style="margin-top:4px;"><strong>Positioning:</strong> ${esc(info.positioning)}</div><div style="margin-top:4px;color:var(--primary);"><strong>Key Technique:</strong> ${esc(info.technique)}</div>`
      : `<div>Hold spacing, keep hips high, and stay ready for the next pass or defensive rotation in <strong>${esc(play.traditionalName)}</strong>.</div>`;
    banner.classList.remove("hidden");
  }

  // Click any cap directly on the Playbook pool to spotlight that player!
  $("pbCanvas")?.addEventListener("click", (e) => {
    const play = getPbPlay();
    if (!play || !play.steps?.length) return;
    const st = play.steps[Math.min(app.pb.stepIdx, play.steps.length - 1)];
    const r = $("pbCanvas").getBoundingClientRect();
    const padX = r.width * 0.03, padY = r.height * 0.04, pw = r.width - padX * 2, ph = r.height - padY * 2;
    const sx = e.clientX - r.left, sy = e.clientY - r.top;
    const allCaps = [...(st.offense || []), ...(st.defense || []), { id: "GK", x: 50, y: 8.5 }];
    const hit = allCaps.find(p => Math.hypot(padX + (p.x / 100) * pw - sx, padY + (p.y / 68) * ph - sy) <= 24);
    if (hit) {
      app.pb.highlightId = app.pb.highlightId === hit.id ? null : hit.id;
      if (hit.id.startsWith("X") || hit.id === "GK") app.pb.side = "defense";
      else app.pb.side = "offense";
      updatePbSpotlight();
      renderPbPositions();
      renderPbCanvas();
    }
  });

  function renderPbCanvas(frame = null) {
    const c = $("pbCanvas"), play = getPbPlay();
    if (!c || !play || !play.steps?.length) return;
    const st = play.steps[Math.min(app.pb.stepIdx, play.steps.length - 1)];
    const ctx = c.getContext("2d");
    const { w, h, dpr } = sizeCanvas(c, 0.64);
    const pal = getPoolPalette();
    const geom = drawPoolBase(ctx, w, h, dpr, pal);
    const capR = Math.max(12, Math.min(16, geom.pw * 0.024));
    const off = frame ? frame.off : (st.offense || []);
    const def = frame ? frame.def : (st.defense || []);
    const bp = frame?.bp || (() => { const car = off.find(p => p.id === st.ballHolder) || off[0]; return car ? { x: car.x + 2.4, y: car.y - 2.2 } : { x: 50, y: 30 }; })();

    ctx.save(); ctx.scale(dpr, dpr);
    if (!frame && st.passFrom && st.passTo) {
      const a = off.find(p => p.id === st.passFrom), b = off.find(p => p.id === st.passTo);
      if (a && b) drawArrow(ctx, geom.toX(a.x), geom.toY(a.y), geom.toX(b.x), geom.toY(b.y), "#facc15", true);
    }
    if (!frame && st.shotTo) {
      const a = off.find(p => p.id === st.ballHolder) || off[0];
      if (a) drawArrow(ctx, geom.toX(a.x), geom.toY(a.y), geom.toX(st.shotTo.x), geom.toY(st.shotTo.y), "#00e676", true);
    }

    const drawC = (id, num, x, y, fill, stroke, txt) => {
      const cx = geom.toX(x), cy = geom.toY(y);
      const hasSpot = Boolean(app.pb.highlightId);
      const isSpot = app.pb.highlightId === id;
      ctx.save();
      if (hasSpot && !isSpot) ctx.globalAlpha = 0.38;
      if (isSpot) {
        ctx.beginPath(); ctx.arc(cx, cy, capR + 8, 0, Math.PI * 2);
        ctx.strokeStyle = "#00d4ff"; ctx.lineWidth = 4; ctx.stroke();
      }
      ctx.beginPath(); ctx.arc(cx, cy, capR, 0, Math.PI * 2);
      ctx.fillStyle = fill; ctx.fill(); ctx.strokeStyle = stroke; ctx.lineWidth = 2.4; ctx.stroke();
      ctx.fillStyle = txt; ctx.font = "900 12px Nunito, sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillText(num, cx, cy);
      ctx.restore();
    };
    drawC("GK", "GK", 50, 8.5, pal.gkFill, pal.gkStroke, "#fff");
    def.forEach(p => drawC(p.id, p.num, p.x, p.y, pal.defFill, pal.defStroke, pal.defText));
    off.forEach(p => drawC(p.id, p.num, p.x, p.y, pal.offFill, p.id === st.ballHolder ? "#facc15" : pal.offStroke, pal.offText));
    ctx.beginPath(); ctx.arc(geom.toX(bp.x), geom.toY(bp.y), 7, 0, Math.PI * 2);
    ctx.fillStyle = pal.ballFill; ctx.fill(); ctx.strokeStyle = pal.ballStroke; ctx.lineWidth = 2; ctx.stroke();
    ctx.restore();
  }

  function renderPbActive() {
    const play = getPbPlay();
    if (!play) return;
    $("pbCallBadge").textContent = play.teamCallName;
    $("pbCatBadge").textContent = play.category;
    $("pbTradTitle").textContent = play.traditionalName;
    $("pbDescText").textContent = play.overallDescription || "";
    $("pbWhenText").textContent = play.whenToUse || "";
    $("pbBestText").textContent = play.bestAgainst || "";
    const notes = (() => { try { return JSON.parse(localStorage.getItem(KEYS.pbNotes) || "{}"); } catch (_) { return {}; } })();
    $("pbNoteInput").value = notes[play.id] || "";

    // Film-Linked Clip button visibility & label
    const watchBtn = $("pbWatchFilmBtn");
    if (watchBtn) {
      if (play.filmLink?.youtubeUrl) {
        const fm = Math.floor((play.filmLink.timestampSec || 0) / 60);
        const fs = String(Math.floor((play.filmLink.timestampSec || 0) % 60)).padStart(2, "0");
        watchBtn.textContent = `Watch Real Clip (${fm}:${fs})`;
        watchBtn.classList.remove("hidden");
      } else {
        watchBtn.classList.add("hidden");
      }
    }

    // Read-receipt & study counter
    const entries = app.pb.studyLog?.[play.id] || [];
    const me = (myProfile?.name || "Player").toLowerCase();
    const myEntry = entries.find(e => String(e.playerName || "").toLowerCase() === me);
    if ($("pbStudyBtn")) {
      $("pbStudyBtn").textContent = myEntry ? (myEntry.quizPassed ? "Studied + Quiz ✓" : "Studied ✓") : "Mark Studied";
      $("pbStudyBtn").className = myEntry ? "btn-3d sm success" : "btn-3d sm ghost";
    }
    if ($("pbStudyCountBadge")) {
      $("pbStudyCountBadge").textContent = entries.length ? `Studied by ${entries.length} ${entries.length === 1 ? "player" : "players"}` : "";
    }

    const steps = play.steps || [];
    const st = steps[Math.min(app.pb.stepIdx, Math.max(0, steps.length - 1))];
    $("pbStepHeading").textContent = st ? st.title : "Setup";
    $("pbStepBody").textContent = st ? st.description : "";
    $("pbStepDots").innerHTML = steps.map((_, i) => `
      <button type="button" data-pbst="${i}" class="icon-btn" style="width:34px;height:34px;font-weight:900;${i === app.pb.stepIdx ? "background:var(--primary);color:var(--primary-fg);border-color:var(--primary);" : ""}">${i + 1}</button>
    `).join("");
    $("pbStepDots").querySelectorAll("[data-pbst]").forEach(b => b.addEventListener("click", () => {
      stopPbAnim(); app.pb.stepIdx = Number(b.getAttribute("data-pbst")); renderPbActive();
    }));
    renderPbPositions();
    renderPbCanvas();
    renderPbPlayLinks(play);
  }

  function renderPbPositions() {
    const play = getPbPlay();
    if (!play) return;
    const list = play.positionBreakdown?.[app.pb.side] || [];
    if (!list.length) {
      $("pbPosChips").innerHTML = "";
      $("pbPosDetail").innerHTML = `<div style="color:var(--muted);">No ${app.pb.side} notes for this play yet.</div>`;
      return;
    }
    if (!app.pb.highlightId || !list.some(x => x.id === app.pb.highlightId)) app.pb.highlightId = list[0].id;
    $("pbPosChips").innerHTML = list.map(p => `
      <button type="button" data-ppos="${esc(p.id)}" class="btn-3d sm ${p.id === app.pb.highlightId ? "primary" : "ghost"}">${esc(p.label)}</button>
    `).join("");
    $("pbPosChips").querySelectorAll("[data-ppos]").forEach(b => b.addEventListener("click", () => {
      app.pb.highlightId = b.getAttribute("data-ppos"); updatePbSpotlight(); renderPbPositions(); renderPbCanvas();
    }));
    const sel = list.find(x => x.id === app.pb.highlightId) || list[0];
    $("pbPosDetail").innerHTML = `
      <div style="font-size:17px;font-weight:900;color:var(--primary);margin-bottom:8px;">${esc(sel.label)}</div>
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:10px;font-size:14px;">
        <div><strong style="color:var(--muted);display:block;font-size:12px;text-transform:uppercase;">Positioning</strong>${esc(sel.positioning)}</div>
        <div><strong style="color:var(--muted);display:block;font-size:12px;text-transform:uppercase;">Assignment</strong>${esc(sel.assignment)}</div>
        <div><strong style="color:var(--success);display:block;font-size:12px;text-transform:uppercase;">Key Technique</strong>${esc(sel.technique)}</div>
      </div>
    `;
  }

  // Interactive Team Zone-Blocking Canvas (with Full 6v6 Offense/Defense & M-Drop, 2-4 Drop, 3-Drop, Gapping)
  const ZB_SPOTS = {
    O1: { label: "#1 Left Wing", sx: 16, sy: 20, bx: 23, by: 18 },
    O2: { label: "#2 Left Flat", sx: 30, sy: 38, bx: 34, by: 31 },
    O3: { label: "#3 Point", sx: 50, sy: 46, bx: 50, by: 37 },
    O4: { label: "#4 Right Flat", sx: 70, sy: 38, bx: 66, by: 31 },
    O5: { label: "#5 Right Wing", sx: 84, sy: 20, bx: 77, by: 18 }
  };
  const ZB_ALL_OFF = [
    { id: "O1", num: "1", x: 16, y: 20 },
    { id: "O2", num: "2", x: 30, y: 38 },
    { id: "O3", num: "3", x: 50, y: 46 },
    { id: "O4", num: "4", x: 70, y: 38 },
    { id: "O5", num: "5", x: 84, y: 20 },
    { id: "O6", num: "6", x: 50, y: 17 }
  ];
  const ZB_SCHEMES = {
    "m-drop": {
      name: "M-Drop (Team Zone)",
      teamCue: "X2 and X4 drop into the 2m passing lanes forming the 'M' while X1, X3, and X5 hold perimeter depth. On a flat/point shot, the dropped flat defender elevates with their inside arm to create a double-layer zone block wall.",
      def: [
        { id: "X1", num: "X1", x: 22, y: 20 },
        { id: "X2", num: "X2", x: 39, y: 24 },
        { id: "X3", num: "X3", x: 50, y: 38 },
        { id: "X4", num: "X4", x: 61, y: 24 },
        { id: "X5", num: "X5", x: 78, y: 20 },
        { id: "X6", num: "X6", x: 50, y: 14 }
      ]
    },
    "2-4-drop": {
      name: "2-4 Drop (Double Flat Slough)",
      teamCue: "Both X2 and X4 slough deep off the flats onto #6 Center, daring perimeter shots. Because the flat shooters have space, X2/X4 must explode vertically on the pump fake and lock their zone-block arm to seal the near half while GK owns the far half.",
      def: [
        { id: "X1", num: "X1", x: 21, y: 19 },
        { id: "X2", num: "X2", x: 42, y: 21 },
        { id: "X3", num: "X3", x: 50, y: 36 },
        { id: "X4", num: "X4", x: 58, y: 21 },
        { id: "X5", num: "X5", x: 79, y: 19 },
        { id: "X6", num: "X6", x: 50, y: 13.5 }
      ]
    },
    "3-drop": {
      name: "3-Drop (Point Slough)",
      teamCue: "X3 drops straight back from the Point to front/double #6 Center. If #3 walks in to shoot, X3 lunges up on the shooting shoulder while X2 and X4 pinch their inside arms into the lane so the goalie only has to defend one side.",
      def: [
        { id: "X1", num: "X1", x: 21, y: 20 },
        { id: "X2", num: "X2", x: 34, y: 32 },
        { id: "X3", num: "X3", x: 50, y: 25 },
        { id: "X4", num: "X4", x: 66, y: 32 },
        { id: "X5", num: "X5", x: 79, y: 20 },
        { id: "X6", num: "X6", x: 50, y: 13.5 }
      ]
    },
    "gapping": {
      name: "Gapping / Split-Zone",
      teamCue: "Defenders split the gaps between adjacent perimeter attackers to stop drives and quick passes. When the ball lands on a shooter, the nearest gapper closes out to the shooting shoulder and seals the near post with a high vertical block.",
      def: [
        { id: "X1", num: "X1", x: 24, y: 24 },
        { id: "X2", num: "X2", x: 39, y: 34 },
        { id: "X3", num: "X3", x: 55, y: 34 },
        { id: "X4", num: "X4", x: 71, y: 26 },
        { id: "X5", num: "X5", x: 76, y: 18 },
        { id: "X6", num: "X6", x: 50, y: 14 }
      ]
    },
    "single": {
      name: "1-on-1 Blocker View",
      teamCue: "Isolated shot-blocking geometry: field player takes away the strong/near half (cyan) and the goalie owns the opposite half (green).",
      def: []
    }
  };

  function renderZbCanvas() {
    const c = $("zbCanvas");
    if (!c) return;
    const spot = ZB_SPOTS[app.pb.zbSpot] || ZB_SPOTS.O2;
    const scheme = ZB_SCHEMES[app.pb.zbScheme] || ZB_SCHEMES["m-drop"];
    const righty = app.pb.zbHand === "right";
    const blockLeft = (app.pb.zbSpot === "O1" || app.pb.zbSpot === "O2") ? true : (app.pb.zbSpot === "O4" || app.pb.zbSpot === "O5") ? false : righty;
    const arm = blockLeft ? "RIGHT ARM UP" : "LEFT ARM UP";

    const ctx = c.getContext("2d");
    const { w, h, dpr } = sizeCanvas(c, 0.64);
    const pal = getPoolPalette();
    const geom = drawPoolBase(ctx, w, h, dpr, pal);
    ctx.save(); ctx.scale(dpr, dpr);

    // 1. Draw Blocker (Cyan) vs Goalie (Green) shot cones
    const cone = (x1, x2, fill, stroke) => {
      ctx.beginPath(); ctx.moveTo(geom.toX(spot.sx), geom.toY(spot.sy));
      ctx.lineTo(geom.toX(x1), geom.toY(7)); ctx.lineTo(geom.toX(x2), geom.toY(7)); ctx.closePath();
      ctx.fillStyle = fill; ctx.fill(); ctx.strokeStyle = stroke; ctx.lineWidth = 2; ctx.stroke();
    };
    const bR = blockLeft ? [40, 50] : [50, 60];
    const gR = blockLeft ? [50, 60] : [40, 50];
    cone(bR[0], bR[1], "rgba(0,212,255,0.24)", "#00d4ff");
    cone(gR[0], gR[1], "rgba(0,230,118,0.22)", "#00e676");

    // 2. Draw Goalkeeper
    const gkX = blockLeft ? 54 : 46;
    ctx.beginPath(); ctx.arc(geom.toX(gkX), geom.toY(9.5), 13.5, 0, Math.PI * 2);
    ctx.fillStyle = pal.gkFill; ctx.fill(); ctx.strokeStyle = "#00e676"; ctx.lineWidth = 3; ctx.stroke();
    ctx.fillStyle = "#fff"; ctx.font = "900 11px Nunito, sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText("GK", geom.toX(gkX), geom.toY(9.5));

    // 3. Draw Defense (either full 6-player team scheme or single blocker)
    const primaryDefId = "X" + app.pb.zbSpot.slice(1);
    const defList = (app.pb.zbShowDef && scheme.def.length)
      ? scheme.def
      : [{ id: primaryDefId, num: primaryDefId, x: spot.bx, y: spot.by }];

    defList.forEach(d => {
      const dx = geom.toX(d.x), dy = geom.toY(d.y);
      const isPrimary = d.id === primaryDefId;
      // Show raised zone-block arm on primary defender AND any dropped helper near the shot lane
      const inShotLane = isPrimary || (d.id !== "X6" && Math.hypot(d.x - (spot.sx + 50) / 2, d.y - (spot.sy + 10) / 2) < 16);
      if (inShotLane) {
        const aOff = blockLeft ? -15 : 15;
        ctx.beginPath(); ctx.moveTo(dx + aOff * 0.45, dy); ctx.lineTo(dx + aOff, dy - 22);
        ctx.strokeStyle = isPrimary ? "#00d4ff" : "rgba(0,212,255,0.75)";
        ctx.lineWidth = isPrimary ? 5 : 3.5; ctx.lineCap = "round"; ctx.stroke();
      }
      ctx.beginPath(); ctx.arc(dx, dy, isPrimary ? 15 : 13, 0, Math.PI * 2);
      ctx.fillStyle = pal.defFill; ctx.fill();
      ctx.strokeStyle = isPrimary ? "#00d4ff" : pal.defStroke;
      ctx.lineWidth = isPrimary ? 3 : 2; ctx.stroke();
      ctx.fillStyle = "#fff"; ctx.font = "900 11px Nunito, sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillText(d.num, dx, dy);
    });

    // 4. Draw Offense (either full 6-player offense or shooter only)
    const offList = app.pb.zbShowOff
      ? ZB_ALL_OFF
      : ZB_ALL_OFF.filter(o => o.id === app.pb.zbSpot);

    offList.forEach(o => {
      const ox = geom.toX(o.x), oy = geom.toY(o.y);
      const isShooter = o.id === app.pb.zbSpot;
      ctx.beginPath(); ctx.arc(ox, oy, isShooter ? 15 : 13, 0, Math.PI * 2);
      ctx.fillStyle = pal.offFill; ctx.fill();
      ctx.strokeStyle = isShooter ? "#facc15" : pal.offStroke;
      ctx.lineWidth = isShooter ? 3.5 : 2; ctx.stroke();
      ctx.fillStyle = pal.offText; ctx.font = "900 12px Nunito, sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillText(o.num, ox, oy);
      if (isShooter) {
        ctx.beginPath(); ctx.arc(ox + 12, oy - 10, 6.5, 0, Math.PI * 2);
        ctx.fillStyle = pal.ballFill; ctx.fill(); ctx.strokeStyle = pal.ballStroke; ctx.lineWidth = 1.8; ctx.stroke();
      }
    });
    // 5. Optional Goalie Counterattack Outlet Lanes (Weak-side wing release + strong-side seam)
    if (app.pb.zbShowOutlets) {
      const weakWing = blockLeft ? { x: 84, y: 34 } : { x: 16, y: 34 };
      const strongSeam = blockLeft ? { x: 66, y: 44 } : { x: 34, y: 44 };
      ctx.save();
      ctx.setLineDash([6, 5]);
      drawArrow(ctx, geom.toX(gkX), geom.toY(11), geom.toX(weakWing.x), geom.toY(weakWing.y), "#facc15", true);
      drawArrow(ctx, geom.toX(gkX), geom.toY(11), geom.toX(strongSeam.x), geom.toY(strongSeam.y), "#fbbf24", false);
      ctx.restore();
    }
    ctx.restore();

    const gkVerbal = blockLeft
      ? "\"Right arm up! Seal left post, I own cross-cage!\""
      : "\"Left arm up! Seal right post, I own cross-cage!\"";

    $("zbInfoCard").innerHTML = `
      <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:8px;">
        <span class="hud-pill primary">${arm}</span>
        <span class="hud-pill" style="height:30px;font-size:12px;">${scheme.name}</span>
        <strong style="font-size:16px;">${spot.label} · ${righty ? "Righty" : "Lefty"}</strong>
      </div>
      <p style="margin:0 0 8px;font-size:15px;color:var(--text);">
        Lock your <strong>${blockLeft ? "RIGHT" : "LEFT"}</strong> arm straight up at 12 o'clock to seal the <strong>${blockLeft ? "Left Half (Cyan)" : "Right Half (Cyan)"}</strong> of the cage. Your goalkeeper owns the <strong>${blockLeft ? "Right Half (Green)" : "Left Half (Green)"}</strong>.
      </p>
      <p style="margin:0 0 8px;font-size:14px;color:#86efac;">
        <strong>Goalie Call &amp; Sync:</strong> ${gkVerbal} GK holds the ${blockLeft ? "right" : "left"} post-to-center split, ready to launch a gold dashed counter outlet down the weak-side lane on any block.
      </p>
      <p style="margin:0;font-size:14px;color:var(--muted);">
        <strong>Team Defense Context:</strong> ${scheme.teamCue}
      </p>
    `;
  }

  function renderTechGrid() {
    $("pbTechGrid").innerHTML = app.pb.techniques.map(t => `
      <div class="card" style="display:flex;flex-direction:column;gap:8px;">
        <span class="hud-pill" style="height:26px;font-size:12px;width:fit-content;color:var(--primary);">${esc(t.category)}</span>
        <h3 style="margin:0;font-size:17px;font-weight:900;">${esc(t.title)}</h3>
        <p style="margin:0;font-size:14px;color:var(--muted);">${esc(t.summary)}</p>
        <ul style="margin:4px 0 0;padding-left:18px;font-size:14px;display:flex;flex-direction:column;gap:4px;">
          ${(t.keyPoints || []).map(k => `<li>${esc(k)}</li>`).join("")}
        </ul>
      </div>
    `).join("");
  }

  // Unified 6-Tab Playbook Navigation + Matchup Strategy & Interactive Modules
  function setPbSubTab(tab) {
    if (tab !== "plays") stopPbAnim();
    const paneMap = {
      plays: "pbPlaysPane",
      strategy: "pbStrategyPane",
      zone: "pbZonePane",
      plans: "pbPlansPane",
      situations: "pbSituationsPane",
      glossary: "pbGlossaryPane"
    };
    const btnMap = {
      plays: "pbTabPlays",
      strategy: "pbTabStrategy",
      zone: "pbTabZone",
      plans: "pbTabPlans",
      situations: "pbTabSituations",
      glossary: "pbTabGlossary"
    };
    Object.keys(paneMap).forEach(k => {
      $(paneMap[k])?.classList.toggle("hidden", k !== tab);
      $(btnMap[k])?.classList.toggle("active", k === tab);
    });
    if (tab === "plays") renderPbCanvas();
    if (tab === "strategy") renderStrategies();
    if (tab === "zone") renderZbCanvas();
    if (tab === "plans") renderGamePlans();
    if (tab === "situations") renderSituations();
    if (tab === "glossary") renderGlossary();
  }
  $("pbTabPlays")?.addEventListener("click", () => setPbSubTab("plays"));
  $("pbTabStrategy")?.addEventListener("click", () => setPbSubTab("strategy"));
  $("pbTabZone")?.addEventListener("click", () => setPbSubTab("zone"));
  $("pbTabPlans")?.addEventListener("click", () => setPbSubTab("plans"));
  $("pbTabSituations")?.addEventListener("click", () => setPbSubTab("situations"));
  $("pbTabGlossary")?.addEventListener("click", () => setPbSubTab("glossary"));

  $("zbOutletToggleBtn")?.addEventListener("click", () => {
    app.pb.zbShowOutlets = !app.pb.zbShowOutlets;
    $("zbOutletToggleBtn").textContent = `Goalie Outlet Lanes: ${app.pb.zbShowOutlets ? "ON" : "OFF"}`;
    $("zbOutletToggleBtn").className = app.pb.zbShowOutlets ? "btn-3d sm primary" : "btn-3d sm ghost";
    renderZbCanvas();
  });

  // Watch Real Clip & Link Film to Play
  $("pbWatchFilmBtn")?.addEventListener("click", async () => {
    const play = getPbPlay();
    if (!play?.filmLink?.youtubeUrl) return;
    switchView("film");
    if ($("filmUrlInput")) $("filmUrlInput").value = play.filmLink.youtubeUrl;
    await $("analyzeFilmBtn")?.click();
    setTimeout(() => {
      const kfs = app.film.timeline?.keyframes || [];
      if (kfs.length) {
        let bestIdx = 0, bestDiff = Infinity;
        kfs.forEach((k, i) => {
          const diff = Math.abs(Number(k.tSec || 0) - Number(play.filmLink.timestampSec || 0));
          if (diff < bestDiff) { bestDiff = diff; bestIdx = i; }
        });
        selectFilmKeyframe(bestIdx);
      }
      loadOrSeekYt(play.filmLink.videoId, play.filmLink.timestampSec || 0, true);
    }, 500);
  });

  let pbFilmGamesCache = [];
  $("pbLinkFilmBtn")?.addEventListener("click", async () => {
    const play = getPbPlay();
    if (!play) return;
    try {
      const r = await fetch("/api/ai/film-library");
      const j = await r.json();
      pbFilmGamesCache = j.games || [];
    } catch (_) { pbFilmGamesCache = []; }
    const gSel = $("pbFilmGameSelect");
    const mSel = $("pbFilmMomentSelect");
    if (!pbFilmGamesCache.length) {
      toast("Analyze a YouTube game in Film Room first so you can link its clips here!");
      return;
    }
    gSel.innerHTML = pbFilmGamesCache.map(g => `<option value="${esc(g.videoId)}">${esc(g.title)}</option>`).join("");
    const loadGameMoments = async (vid) => {
      const game = pbFilmGamesCache.find(x => x.videoId === vid);
      if (!game) return;
      try {
        const res = await fetch("/api/ai/youtube-tactical-timeline", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ youtubeUrl: game.youtubeUrl })
        });
        const tl = await res.json();
        const kfs = tl.keyframes || [];
        mSel.innerHTML = kfs.map(k => {
          const fm = Math.floor(k.tSec / 60), fs = String(Math.floor(k.tSec % 60)).padStart(2, "0");
          return `<option value="${Math.floor(k.tSec)}">${k.quarter || "Q1"} ${fm}:${fs} — ${esc(k.outcome || "")}: ${esc((k.callout || "").slice(0, 48))}</option>`;
        }).join("") || `<option value="0">Start of game (0:00)</option>`;
      } catch (_) { mSel.innerHTML = `<option value="0">0:00</option>`; }
    };
    gSel.onchange = () => loadGameMoments(gSel.value);
    await loadGameMoments(gSel.value);
    if ($("pbFilmSecInput")) $("pbFilmSecInput").value = "";
    $("pbFilmLinkModal")?.classList.remove("hidden");
  });
  $("pbFilmLinkCloseBtn")?.addEventListener("click", () => $("pbFilmLinkModal")?.classList.add("hidden"));
  $("pbFilmLinkSaveBtn")?.addEventListener("click", async () => {
    const play = getPbPlay();
    const vid = $("pbFilmGameSelect")?.value;
    const game = pbFilmGamesCache.find(x => x.videoId === vid);
    if (!play || !game) return;
    const rawTyped = ($("pbFilmSecInput")?.value || "").trim();
    let tSec = Number($("pbFilmMomentSelect")?.value || 0);
    if (rawTyped) {
      if (rawTyped.includes(":")) {
        const [mm, ss] = rawTyped.split(":").map(Number);
        if (Number.isFinite(mm) && Number.isFinite(ss)) tSec = mm * 60 + ss;
      } else if (Number.isFinite(Number(rawTyped))) {
        tSec = Number(rawTyped);
      }
    }
    const r = await fetch(`/api/playbook/${encodeURIComponent(play.id)}/film-link`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ videoId: game.videoId, youtubeUrl: game.youtubeUrl, title: game.title, timestampSec: tSec })
    });
    const j = await r.json();
    if (r.ok && j.play) {
      play.filmLink = j.play.filmLink;
      $("pbFilmLinkModal")?.classList.add("hidden");
      renderPbActive();
      toast("Film clip linked to play!");
    }
  });

  // Mark Studied + Quick Knowledge Check Quiz
  async function recordPlayStudy(playId, quizPassed = false) {
    const r = await fetch(`/api/playbook/${encodeURIComponent(playId)}/study`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        playerName: myProfile?.name || "Player",
        capNum: myProfile?.capNum || "7",
        quizPassed
      })
    });
    const j = await r.json();
    if (r.ok && j.entries) {
      app.pb.studyLog[playId] = j.entries;
      renderPbActive();
    }
  }
  $("pbStudyBtn")?.addEventListener("click", async () => {
    const play = getPbPlay();
    if (!play) return;
    await recordPlayStudy(play.id, false);
    toast("Marked studied for your coach!");
  });

  $("pbQuizBtn")?.addEventListener("click", () => {
    const play = getPbPlay();
    if (!play) return;
    const offList = play.positionBreakdown?.offense || [];
    const targetPos = offList[0] || { label: "#3 Point", assignment: play.steps?.[1]?.description || play.overallDescription };
    const stepTarget = play.steps?.[Math.min(1, (play.steps?.length || 1) - 1)];
    const correctAns = stepTarget?.description || targetPos.assignment || play.whenToUse;
    const otherPlays = (app.pb.plays || []).filter(x => x.id !== play.id);
    const d1 = otherPlays[0]?.steps?.[1]?.description || "Force an immediate double-teamed entry straight into 2m without perimeter movement.";
    const d2 = otherPlays[2]?.steps?.[1]?.description || "All perimeter attackers sprint straight toward the 2m line to crowd the middle.";
    const choices = [
      { text: correctAns, ok: true },
      { text: d1, ok: false },
      { text: d2, ok: false }
    ].sort(() => Math.random() - 0.5);

    if ($("pbQuizTitle")) $("pbQuizTitle").textContent = `Check: ${play.teamCallName || play.traditionalName}`;
    if ($("pbQuizPrompt")) $("pbQuizPrompt").textContent = `Key Tactical Read (${stepTarget?.title || targetPos.label}): What should execute here?`;
    const fb = $("pbQuizFeedback");
    fb?.classList.add("hidden");
    $("pbQuizChoices").innerHTML = choices.map((c, idx) => `
      <button type="button" data-qopt="${idx}" class="btn-3d sm ghost" style="text-align:left;white-space:normal;line-height:1.35;padding:10px 12px;">${esc(c.text)}</button>
    `).join("");
    $("pbQuizChoices").querySelectorAll("[data-qopt]").forEach(btn => btn.addEventListener("click", async () => {
      const picked = choices[Number(btn.getAttribute("data-qopt"))];
      fb.classList.remove("hidden");
      if (picked.ok) {
        fb.style.background = "rgba(34,197,94,0.16)";
        fb.style.color = "#4ade80";
        fb.textContent = "Correct! Logged as Studied + Quiz Passed for your coach.";
        await recordPlayStudy(play.id, true);
      } else {
        fb.style.background = "rgba(255,77,109,0.16)";
        fb.style.color = "#fda4af";
        fb.textContent = `Not quite — review the play steps and try again! Hint: ${play.bestAgainst || ""}`;
      }
    }));
    $("pbQuizModal")?.classList.remove("hidden");
  });
  $("pbQuizCloseBtn")?.addEventListener("click", () => $("pbQuizModal")?.classList.add("hidden"));

  // Game Plans / Opponent Scout Folders
  function renderGamePlans() {
    const listEl = $("pbPlansList");
    if (!listEl) return;
    const plans = app.pb.gamePlans || [];
    if (!plans.length) {
      listEl.innerHTML = `<div class="card" style="color:var(--muted);font-weight:700;">No game plans yet. Click + New Game Plan to build your weekend scout packet!</div>`;
      return;
    }
    listEl.innerHTML = plans.map(gp => {
      const linkedPlays = (gp.playIds || []).map(pid => (app.pb.plays || []).find(p => p.id === pid)).filter(Boolean);
      return `
        <div class="card" style="display:flex;flex-direction:column;gap:10px;">
          <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:10px;">
            <div>
              <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:4px;">
                <span class="hud-pill primary" style="height:26px;font-size:11px;">${esc(gp.opponent || "Scout")}</span>
                <span style="font-size:12px;font-weight:800;color:var(--muted);">${esc(gp.dateLabel || "")}</span>
              </div>
              <h3 style="margin:0;font-size:18px;font-weight:900;">${esc(gp.title)}</h3>
            </div>
            <button type="button" data-del-gp="${esc(gp.id)}" class="btn-3d sm ghost" style="color:var(--error);min-height:32px;padding:4px 10px;">Delete</button>
          </div>
          ${gp.notes ? `<p style="margin:0;font-size:14px;color:var(--text);line-height:1.45;padding:10px 12px;border-radius:12px;background:var(--bg);border:1px solid var(--border);">${esc(gp.notes)}</p>` : ""}
          <div style="display:flex;flex-wrap:wrap;gap:8px;">
            ${linkedPlays.map(p => `
              <button type="button" data-jump-play="${esc(p.id)}" class="btn-3d sm ghost" style="border-color:var(--primary);">
                ${esc(p.teamCallName || p.traditionalName)} · ${esc(p.category)} &rsaquo;
              </button>
            `).join("") || `<span style="font-size:12px;color:var(--muted);">No plays pinned yet.</span>`}
          </div>
        </div>
      `;
    }).join("");
    listEl.querySelectorAll("[data-jump-play]").forEach(b => b.addEventListener("click", () => {
      jumpToPlaybookPlay(b.getAttribute("data-jump-play"));
    }));
    listEl.querySelectorAll("[data-del-gp]").forEach(b => b.addEventListener("click", async () => {
      const id = b.getAttribute("data-del-gp");
      const r = await fetch(`/api/playbook/game-plans/${encodeURIComponent(id)}`, { method: "DELETE" });
      const j = await r.json();
      if (r.ok) { app.pb.gamePlans = j.gamePlans || []; renderGamePlans(); toast("Game plan deleted."); }
    }));
  }

  function jumpToPlaybookPlay(playId) {
    if (!playId) return;
    app.pb.scope = "all"; app.pb.cat = "all"; app.pb.search = "";
    if ($("pbCatFilter")) $("pbCatFilter").value = "all";
    if ($("pbSearchInput")) $("pbSearchInput").value = "";
    document.querySelectorAll(".pb-scope-btn").forEach(x => x.classList.toggle("active", x.getAttribute("data-pb-scope") === "all"));
    app.pb.activeId = playId;
    app.pb.stepIdx = 0;
    app.pb.highlightId = null;
    setPbSubTab("plays");
    renderPbStrip();
    renderPbActive();
    $("pbPlaysPane")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function renderGpPlayChecklist(precheckedIds = []) {
    if (!$("gpPlayChecklist")) return;
    const set = new Set(precheckedIds || []);
    $("gpPlayChecklist").innerHTML = (app.pb.plays || []).map(p => `
      <label style="display:flex;align-items:center;gap:8px;padding:6px 8px;border-radius:10px;background:var(--bg);border:1px solid var(--border);font-size:12px;font-weight:800;cursor:pointer;">
        <input type="checkbox" class="gp-play-chk" value="${esc(p.id)}" ${set.has(p.id) ? "checked" : ""} />
        <span style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(p.teamCallName)} — ${esc(p.traditionalName)}</span>
      </label>
    `).join("");
  }

  function renderPbPlayLinks(play) {
    const box = $("pbPlayLinksBox");
    if (!box || !play) return;
    const strats = (app.pb.strategies || []).filter(s =>
      (s.defensiveStrategy?.playIds || []).includes(play.id) ||
      (s.offensiveStrategy?.playIds || []).includes(play.id)
    );
    if (!strats.length) {
      box.classList.add("hidden");
      box.innerHTML = "";
      return;
    }

    const paired = [];
    const seen = new Set([play.id]);
    strats.forEach(s => {
      const inOff = (s.offensiveStrategy?.playIds || []).includes(play.id);
      const inDef = (s.defensiveStrategy?.playIds || []).includes(play.id);
      if (inOff) {
        (s.defensiveStrategy?.playIds || []).forEach(id => {
          if (!seen.has(id)) { seen.add(id); paired.push({ id, sideTag: "def" }); }
        });
      }
      if (inDef) {
        (s.offensiveStrategy?.playIds || []).forEach(id => {
          if (!seen.has(id)) { seen.add(id); paired.push({ id, sideTag: "off" }); }
        });
      }
    });
    const pairedPlays = paired
      .map(item => ({ sideTag: item.sideTag, play: (app.pb.plays || []).find(p => p.id === item.id) }))
      .filter(x => Boolean(x.play))
      .slice(0, 6);

    box.innerHTML = `
      <div>
        <div class="pb-link-section-lbl" style="margin-bottom:6px;">Matchup Strategies Using This Play</div>
        <div style="display:flex;flex-wrap:wrap;gap:6px;">
          ${strats.map(s => `
            <button type="button" data-open-strat="${esc(s.id)}" class="pb-play-link-chip">
              <span class="pb-play-link-tag ${s.focus === "defense" ? "def" : "off"}">${s.focus === "defense" ? "Defense" : s.focus === "offense" ? "Offense" : "Special"}</span>
              <span>${esc(s.opponentTrait)}</span>
            </button>
          `).join("")}
        </div>
      </div>
      ${pairedPlays.length ? `
        <div style="padding-top:6px;border-top:1px solid var(--border);">
          <div class="pb-link-section-lbl" style="margin-bottom:6px;">Counter &amp; Paired Plays (Offense &harr; Defense)</div>
          <div style="display:flex;flex-wrap:wrap;gap:6px;">
            ${pairedPlays.map(item => `
              <button type="button" data-link-jump="${esc(item.play.id)}" class="pb-play-link-chip">
                <span class="pb-play-link-tag ${item.sideTag}">${item.sideTag === "def" ? "DEF" : "OFF"}</span>
                <span>${esc(item.play.teamCallName || item.play.traditionalName)}</span>
              </button>
            `).join("")}
          </div>
        </div>
      ` : ""}
    `;
    box.classList.remove("hidden");

    box.querySelectorAll("[data-open-strat]").forEach(b => b.addEventListener("click", () => {
      const sid = b.getAttribute("data-open-strat");
      app.pb.stratFocus = "all";
      app.pb.stratSearch = "";
      if ($("pbStratSearch")) $("pbStratSearch").value = "";
      document.querySelectorAll(".pb-strat-flt-btn").forEach(btn => {
        btn.className = btn.getAttribute("data-strat-flt") === "all" ? "btn-3d sm primary pb-strat-flt-btn" : "btn-3d sm ghost pb-strat-flt-btn";
      });
      setPbSubTab("strategy");
      setTimeout(() => {
        document.querySelector(`[data-strat-card="${sid}"]`)?.scrollIntoView({ behavior: "smooth", block: "center" });
      }, 60);
    }));
    box.querySelectorAll("[data-link-jump]").forEach(b => b.addEventListener("click", () => {
      jumpToPlaybookPlay(b.getAttribute("data-link-jump"));
    }));
  }

  function renderStrategies() {
    const box = $("pbStrategyList");
    if (!box) return;
    const q = (app.pb.stratSearch || "").trim().toLowerCase();
    const list = (app.pb.strategies || []).filter(s => {
      if (app.pb.stratFocus !== "all" && s.focus !== app.pb.stratFocus) return false;
      if (!q) return true;
      const playTitles = [...(s.defensiveStrategy?.playIds || []), ...(s.offensiveStrategy?.playIds || [])]
        .map(id => {
          const p = (app.pb.plays || []).find(x => x.id === id);
          return p ? `${p.teamCallName} ${p.traditionalName}` : "";
        }).join(" ");
      const hay = `${s.opponentTrait} ${s.headline || ""} ${s.overview || ""} ${(s.defensiveStrategy?.keys || []).join(" ")} ${(s.offensiveStrategy?.keys || []).join(" ")} ${playTitles}`.toLowerCase();
      return hay.includes(q);
    });

    if (!list.length) {
      box.innerHTML = `<div class="card" style="color:var(--muted);font-weight:700;">No matchup strategies match that filter. Try switching to All or create a custom strategy above.</div>`;
      return;
    }

    const renderPlayChips = (ids, sideTag) => {
      const chips = (ids || []).map(id => {
        const p = (app.pb.plays || []).find(x => x.id === id);
        if (!p) return "";
        return `
          <button type="button" data-strat-jump="${esc(p.id)}" class="pb-play-link-chip">
            <span class="pb-play-link-tag ${sideTag}">${esc(p.teamCallName || sideTag.toUpperCase())}</span>
            <span>${esc(p.traditionalName)}</span>
          </button>
        `;
      }).filter(Boolean).join("");
      return chips || `<span style="font-size:12px;color:var(--muted);">No plays linked yet.</span>`;
    };

    box.innerHTML = list.map(s => {
      const focusLabel = s.focus === "defense" ? "STOP OPPONENT" : s.focus === "offense" ? "BEAT THEIR DEFENSE" : "6-ON-5 & SPECIAL";
      const focusCls = s.focus === "defense" ? "gold" : "primary";
      return `
        <div class="card" data-strat-card="${esc(s.id)}" style="display:flex;flex-direction:column;gap:12px;">
          <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:10px;flex-wrap:wrap;">
            <div>
              <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:4px;">
                <span class="hud-pill ${focusCls}" style="height:26px;font-size:11px;">${focusLabel}</span>
                ${s.zoneScheme ? `<span style="font-size:11px;font-weight:800;color:var(--muted);text-transform:uppercase;">Zone: ${esc(s.zoneScheme.replace(/-/g, " "))}</span>` : ""}
              </div>
              <h3 style="margin:0;font-size:19px;font-weight:900;">${esc(s.opponentTrait)}</h3>
              ${s.headline ? `<div style="font-size:14px;font-weight:800;color:var(--primary);margin-top:2px;">${esc(s.headline)}</div>` : ""}
            </div>
            <div style="display:flex;gap:6px;flex-wrap:wrap;">
              ${s.zoneScheme ? `<button type="button" data-strat-zone="${esc(s.zoneScheme)}" class="btn-3d sm ghost" style="min-height:34px;padding:4px 10px;font-size:12px;">Zone Lab</button>` : ""}
              <button type="button" data-strat-to-gp="${esc(s.id)}" class="btn-3d sm primary" style="min-height:34px;padding:4px 12px;font-size:12px;">Send to Game Plan</button>
              ${s.isCustom ? `<button type="button" data-del-strat="${esc(s.id)}" class="btn-3d sm ghost" style="color:var(--error);min-height:34px;padding:4px 10px;font-size:12px;">Delete</button>` : ""}
            </div>
          </div>
          ${s.overview ? `<p style="margin:0;font-size:14px;color:var(--muted);line-height:1.45;">${esc(s.overview)}</p>` : ""}

          <div class="pb-strat-split">
            <div class="pb-strat-box def">
              <div style="font-size:12px;font-weight:900;color:#fbbf24;text-transform:uppercase;">Defense to Run · ${esc(s.defensiveStrategy?.label || "")}</div>
              <ul style="margin:0;padding-left:18px;font-size:13px;display:flex;flex-direction:column;gap:4px;line-height:1.4;">
                ${(s.defensiveStrategy?.keys || []).map(k => `<li>${esc(k)}</li>`).join("")}
              </ul>
              <div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:4px;">
                ${renderPlayChips(s.defensiveStrategy?.playIds, "def")}
              </div>
            </div>

            <div class="pb-strat-box off">
              <div style="font-size:12px;font-weight:900;color:var(--primary);text-transform:uppercase;">Offense to Run · ${esc(s.offensiveStrategy?.label || "")}</div>
              <ul style="margin:0;padding-left:18px;font-size:13px;display:flex;flex-direction:column;gap:4px;line-height:1.4;">
                ${(s.offensiveStrategy?.keys || []).map(k => `<li>${esc(k)}</li>`).join("")}
              </ul>
              <div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:4px;">
                ${renderPlayChips(s.offensiveStrategy?.playIds, "off")}
              </div>
            </div>
          </div>
        </div>
      `;
    }).join("");

    box.querySelectorAll("[data-strat-jump]").forEach(b => b.addEventListener("click", () => {
      jumpToPlaybookPlay(b.getAttribute("data-strat-jump"));
    }));
    box.querySelectorAll("[data-strat-zone]").forEach(b => b.addEventListener("click", () => {
      const sch = b.getAttribute("data-strat-zone");
      setPbSubTab("zone");
      const btn = document.querySelector(`.zb-scheme-btn[data-zb-scheme="${sch}"]`);
      if (btn) btn.click();
    }));
    box.querySelectorAll("[data-strat-to-gp]").forEach(b => b.addEventListener("click", () => {
      const s = (app.pb.strategies || []).find(x => x.id === b.getAttribute("data-strat-to-gp"));
      if (!s) return;
      const allIds = [...new Set([...(s.defensiveStrategy?.playIds || []), ...(s.offensiveStrategy?.playIds || [])])];
      setPbSubTab("plans");
      $("pbPlanCreator")?.classList.remove("hidden");
      if ($("gpTitleInput")) $("gpTitleInput").value = `Game Plan: vs. ${s.opponentTrait}`;
      if ($("gpOppInput")) $("gpOppInput").value = s.opponentTrait;
      const notes = [
        `DEFENSE: ${(s.defensiveStrategy?.keys || []).join(" ")}`,
        `OFFENSE: ${(s.offensiveStrategy?.keys || []).join(" ")}`
      ].filter(Boolean).join("\n");
      if ($("gpNotesInput")) $("gpNotesInput").value = notes;
      renderGpPlayChecklist(allIds);
      toast(`Loaded ${allIds.length} plays into new Game Plan!`);
    }));
    box.querySelectorAll("[data-del-strat]").forEach(b => b.addEventListener("click", async () => {
      const id = b.getAttribute("data-del-strat");
      const r = await fetch(`/api/playbook/strategies/${encodeURIComponent(id)}`, { method: "DELETE" });
      const j = await r.json();
      if (r.ok) { app.pb.strategies = j.strategies || []; renderStrategies(); renderPbActive(); toast("Strategy removed."); }
    }));
  }

  document.querySelectorAll(".pb-strat-flt-btn").forEach(btn => btn.addEventListener("click", () => {
    app.pb.stratFocus = btn.getAttribute("data-strat-flt") || "all";
    document.querySelectorAll(".pb-strat-flt-btn").forEach(b => b.className = b === btn ? "btn-3d sm primary pb-strat-flt-btn" : "btn-3d sm ghost pb-strat-flt-btn");
    renderStrategies();
  }));
  $("pbStratSearch")?.addEventListener("input", (e) => {
    app.pb.stratSearch = e.target.value || "";
    renderStrategies();
  });
  $("pbNewStratToggleBtn")?.addEventListener("click", () => {
    const cr = $("pbStratCreator");
    if (!cr) return;
    const willOpen = cr.classList.contains("hidden");
    cr.classList.toggle("hidden");
    if (willOpen) {
      const fill = (el, sideFilter) => {
        if (!el) return;
        const list = (app.pb.plays || []).filter(p => p.side === sideFilter || /Special/i.test(p.category || ""));
        el.innerHTML = list.map(p => `
          <label style="display:flex;align-items:center;gap:6px;font-size:11.5px;font-weight:700;cursor:pointer;">
            <input type="checkbox" value="${esc(p.id)}" />
            <span style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(p.teamCallName)} — ${esc(p.traditionalName)}</span>
          </label>
        `).join("");
      };
      fill($("stDefPlayChecklist"), "defense");
      fill($("stOffPlayChecklist"), "offense");
    }
  });
  $("stCancelBtn")?.addEventListener("click", () => $("pbStratCreator")?.classList.add("hidden"));
  $("stSaveBtn")?.addEventListener("click", async () => {
    const opponentTrait = ($("stTraitInput")?.value || "").trim();
    if (!opponentTrait) return toast("Enter the opponent strength or look first.");
    const splitLines = (v) => String(v || "").split(/\n+/).map(x => x.trim()).filter(Boolean);
    const defIds = Array.from(document.querySelectorAll("#stDefPlayChecklist input:checked")).map(x => x.value);
    const offIds = Array.from(document.querySelectorAll("#stOffPlayChecklist input:checked")).map(x => x.value);
    const r = await fetch("/api/playbook/strategies", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        opponentTrait,
        focus: $("stFocusSelect")?.value || "defense",
        overview: ($("stOverviewInput")?.value || "").trim(),
        defensiveStrategy: { label: "Defensive Plan", keys: splitLines($("stDefKeysInput")?.value), playIds: defIds },
        offensiveStrategy: { label: "Offensive Counter", keys: splitLines($("stOffKeysInput")?.value), playIds: offIds }
      })
    });
    const j = await r.json();
    if (r.ok) {
      app.pb.strategies = j.strategies || [];
      $("pbStratCreator")?.classList.add("hidden");
      if ($("stTraitInput")) $("stTraitInput").value = "";
      if ($("stOverviewInput")) $("stOverviewInput").value = "";
      if ($("stDefKeysInput")) $("stDefKeysInput").value = "";
      if ($("stOffKeysInput")) $("stOffKeysInput").value = "";
      renderStrategies();
      renderPbActive();
      toast("Matchup strategy saved!");
    }
  });

  $("pbNewPlanToggleBtn")?.addEventListener("click", () => {
    const cr = $("pbPlanCreator");
    if (!cr) return;
    const willOpen = cr.classList.contains("hidden");
    cr.classList.toggle("hidden");
    if (willOpen) renderGpPlayChecklist();
  });
  $("gpCancelBtn")?.addEventListener("click", () => $("pbPlanCreator")?.classList.add("hidden"));
  $("gpSaveBtn")?.addEventListener("click", async () => {
    const title = ($("gpTitleInput")?.value || "").trim();
    if (!title) return toast("Enter a game plan title.");
    const playIds = Array.from(document.querySelectorAll(".gp-play-chk:checked")).map(x => x.value);
    const r = await fetch("/api/playbook/game-plans", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title,
        opponent: $("gpOppInput")?.value.trim(),
        dateLabel: $("gpDateInput")?.value.trim(),
        notes: $("gpNotesInput")?.value.trim(),
        playIds
      })
    });
    const j = await r.json();
    if (r.ok) {
      app.pb.gamePlans = j.gamePlans || [];
      $("pbPlanCreator")?.classList.add("hidden");
      if ($("gpTitleInput")) $("gpTitleInput").value = "";
      if ($("gpNotesInput")) $("gpNotesInput").value = "";
      renderGamePlans();
      toast("Game plan saved!");
    }
  });

  // Tactical Situations Renderer
  function renderSituations() {
    const box = $("pbSituationsList");
    if (!box) return;
    const list = (app.pb.situations || []).filter(s => app.pb.sitCat === "all" || s.category === app.pb.sitCat);
    box.innerHTML = list.map(s => `
      <div class="card" style="display:flex;flex-direction:column;gap:10px;">
        <span class="hud-pill" style="height:26px;font-size:11px;width:fit-content;color:var(--primary);">${esc(s.category)}</span>
        <h3 style="margin:0;font-size:18px;font-weight:900;">${esc(s.title)}</h3>
        <p style="margin:0;font-size:14px;color:var(--muted);line-height:1.45;">${esc(s.summary)}</p>
        <ul style="margin:2px 0;padding-left:18px;font-size:13.5px;display:flex;flex-direction:column;gap:5px;line-height:1.4;">
          ${(s.keyRules || []).map(k => `<li>${esc(k)}</li>`).join("")}
        </ul>
        <div style="display:flex;flex-wrap:wrap;gap:6px;padding-top:6px;border-top:1px solid var(--border);">
          ${(s.calls || []).map(c => `<span style="font-size:12px;font-weight:800;padding:4px 9px;border-radius:8px;background:var(--bg);border:1px solid var(--border);color:var(--primary);">${esc(c)}</span>`).join("")}
        </div>
      </div>
    `).join("");
  }
  document.querySelectorAll(".pb-sit-cat-btn").forEach(btn => btn.addEventListener("click", () => {
    app.pb.sitCat = btn.getAttribute("data-sit-cat") || "all";
    document.querySelectorAll(".pb-sit-cat-btn").forEach(b => b.className = b === btn ? "btn-3d sm primary pb-sit-cat-btn" : "btn-3d sm ghost pb-sit-cat-btn");
    renderSituations();
  }));

  // Editable Team Terminology / Call-Word Glossary
  function renderGlossary() {
    const box = $("pbGlossaryList");
    if (!box) return;
    const q = ($("pbGlossarySearch")?.value || "").trim().toLowerCase();
    const list = (app.pb.glossary || [])
      .filter(g => !q || `${g.term} ${g.category} ${g.definition}`.toLowerCase().includes(q))
      .sort((a, b) => String(a.term || "").localeCompare(String(b.term || "")));
    box.innerHTML = list.map(g => `
      <div class="card" style="padding:12px 14px;display:flex;align-items:flex-start;justify-content:space-between;gap:12px;">
        <div style="min-width:0;flex:1;">
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:3px;">
            <strong style="font-size:16px;color:var(--text);">${esc(g.term)}</strong>
            <span style="font-size:11px;font-weight:900;padding:2px 8px;border-radius:7px;background:var(--bg);border:1px solid var(--border);color:var(--primary);">${esc(g.category || "Team Call")}</span>
          </div>
          <div style="font-size:14px;color:var(--muted);line-height:1.45;">${esc(g.definition)}</div>
        </div>
        <button type="button" data-del-gl="${esc(g.id)}" title="Delete term" style="background:none;border:0;color:var(--muted);font-size:18px;font-weight:900;cursor:pointer;padding:2px 6px;">&times;</button>
      </div>
    `).join("") || `<div class="card" style="color:var(--muted);">No matching terms. Add a custom team call word above!</div>`;
    box.querySelectorAll("[data-del-gl]").forEach(btn => btn.addEventListener("click", async () => {
      const id = btn.getAttribute("data-del-gl");
      const r = await fetch(`/api/playbook/glossary/${encodeURIComponent(id)}`, { method: "DELETE" });
      const j = await r.json();
      if (r.ok) { app.pb.glossary = j.glossary || []; renderGlossary(); toast("Term removed."); }
    }));
  }
  $("pbGlossarySearch")?.addEventListener("input", renderGlossary);
  $("glAddBtn")?.addEventListener("click", async () => {
    const term = ($("glTermInput")?.value || "").trim();
    const definition = ($("glDefInput")?.value || "").trim();
    const category = ($("glCatInput")?.value || "Team Call").trim();
    if (!term || !definition) return toast("Enter both a term and its definition.");
    const r = await fetch("/api/playbook/glossary", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ term, category, definition })
    });
    const j = await r.json();
    if (r.ok) {
      app.pb.glossary = j.glossary || [];
      $("glTermInput").value = ""; $("glDefInput").value = "";
      renderGlossary();
      toast(`Added "${term}" to Glossary!`);
    }
  });
  $("pbNewPlayBtn").addEventListener("click", () => switchView("coach"));
  $("pbInfoTabOverview").addEventListener("click", () => {
    $("pbOverviewBox").classList.remove("hidden"); $("pbPositionsBox").classList.add("hidden");
    $("pbInfoTabOverview").classList.add("active"); $("pbInfoTabPositions").classList.remove("active");
    app.pb.highlightId = null; renderPbCanvas();
  });
  $("pbInfoTabPositions").addEventListener("click", () => {
    $("pbOverviewBox").classList.add("hidden"); $("pbPositionsBox").classList.remove("hidden");
    $("pbInfoTabPositions").classList.add("active"); $("pbInfoTabOverview").classList.remove("active");
    renderPbPositions(); renderPbCanvas();
  });
  $("pbSideOff").addEventListener("click", () => { app.pb.side = "offense"; $("pbSideOff").classList.add("active"); $("pbSideDef").classList.remove("active"); renderPbPositions(); renderPbCanvas(); });
  $("pbSideDef").addEventListener("click", () => { app.pb.side = "defense"; $("pbSideDef").classList.add("active"); $("pbSideOff").classList.remove("active"); renderPbPositions(); renderPbCanvas(); });
  $("pbPrevStep").addEventListener("click", () => { const p = getPbPlay(); if (!p) return; stopPbAnim(); app.pb.stepIdx = (app.pb.stepIdx - 1 + p.steps.length) % p.steps.length; renderPbActive(); });
  $("pbNextStep").addEventListener("click", () => { const p = getPbPlay(); if (!p) return; stopPbAnim(); app.pb.stepIdx = (app.pb.stepIdx + 1) % p.steps.length; renderPbActive(); });
  $("pbPlaySeqBtn").addEventListener("click", () => {
    if (app.pb.playing) { stopPbAnim(); renderPbCanvas(); return; }
    const play = getPbPlay();
    if (!play || play.steps.length < 2) return;
    app.pb.playing = true; $("pbPlaySeqLabel").textContent = "Stop";
    const segMs = 1600, total = play.steps.length - 1;
    let t0 = null;
    function tick(now) {
      if (!app.pb.playing) return;
      if (t0 === null) t0 = now;
      const el = now - t0, idx = Math.min(total - 1, Math.floor(el / segMs)), lt = Math.min(1, (el - idx * segMs) / segMs);
      const a = play.steps[idx], b = play.steps[idx + 1];
      if (app.pb.stepIdx !== idx + 1 && lt > 0.15) { app.pb.stepIdx = idx + 1; $("pbStepHeading").textContent = b.title; $("pbStepBody").textContent = b.description; }
      const off = interpPlayers(a.offense, b.offense, lt), def = interpPlayers(a.defense, b.defense, lt);
      let bp = null;
      if (b.passFrom && b.passTo) {
        const pf = off.find(x => x.id === b.passFrom) || off[0], pt = off.find(x => x.id === b.passTo) || off[0];
        bp = { x: lerp(pf.x, pt.x, ease(lt)), y: lerp(pf.y, pt.y, ease(lt)) - Math.sin(lt * Math.PI) * 2.5 };
      } else if (b.shotTo) {
        const sh = off.find(x => x.id === b.ballHolder) || off[0];
        bp = { x: lerp(sh.x, b.shotTo.x, ease(lt)), y: lerp(sh.y, b.shotTo.y, ease(lt)) };
      }
      renderPbCanvas({ off, def, bp });
      if (el < total * segMs) app.pb.raf = requestAnimationFrame(tick);
      else { stopPbAnim(); app.pb.stepIdx = play.steps.length - 1; renderPbActive(); }
    }
    app.pb.raf = requestAnimationFrame(tick);
  });
  $("pbNoteInput").addEventListener("input", (e) => {
    const p = getPbPlay(); if (!p) return;
    try { const m = JSON.parse(localStorage.getItem(KEYS.pbNotes) || "{}"); m[p.id] = e.target.value; localStorage.setItem(KEYS.pbNotes, JSON.stringify(m)); } catch (_) {}
    $("pbNoteSaved").style.opacity = "1";
    clearTimeout($("pbNoteSaved")._t); $("pbNoteSaved")._t = setTimeout(() => $("pbNoteSaved").style.opacity = "0", 1200);
  });
  $("pbEditCallBtn").addEventListener("click", async () => {
    const p = getPbPlay(); if (!p) return;
    const next = prompt("Set your team's call name:", p.teamCallName || "");
    if (!next) return;
    const res = await fetch(`/api/playbook/${encodeURIComponent(p.id)}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ teamCallName: next.trim() }) });
    if (res.ok) { p.teamCallName = next.trim(); renderPbStrip(); renderPbActive(); toast(`Renamed to "${p.teamCallName}"`); }
  });
  document.querySelectorAll(".zb-btn").forEach(b => b.addEventListener("click", () => {
    app.pb.zbSpot = b.getAttribute("data-zb");
    document.querySelectorAll(".zb-btn").forEach(x => x.className = x === b ? "btn-3d sm primary zb-btn" : "btn-3d sm ghost zb-btn");
    renderZbCanvas();
  }));
  document.querySelectorAll(".zb-scheme-btn").forEach(b => b.addEventListener("click", () => {
    app.pb.zbScheme = b.getAttribute("data-zb-scheme");
    document.querySelectorAll(".zb-scheme-btn").forEach(x => x.className = x === b ? "btn-3d sm primary zb-scheme-btn" : "btn-3d sm ghost zb-scheme-btn");
    if (app.pb.zbScheme === "single") {
      app.pb.zbShowOff = false; app.pb.zbShowDef = false;
    } else {
      app.pb.zbShowOff = true; app.pb.zbShowDef = true;
    }
    if ($("zbToggleOffBtn")) { $("zbToggleOffBtn").textContent = `All Offense (6): ${app.pb.zbShowOff ? "ON" : "OFF"}`; $("zbToggleOffBtn").className = app.pb.zbShowOff ? "btn-3d sm primary" : "btn-3d sm ghost"; }
    if ($("zbToggleDefBtn")) { $("zbToggleDefBtn").textContent = `All Defense (6): ${app.pb.zbShowDef ? "ON" : "OFF"}`; $("zbToggleDefBtn").className = app.pb.zbShowDef ? "btn-3d sm primary" : "btn-3d sm ghost"; }
    renderZbCanvas();
  }));
  $("zbToggleOffBtn")?.addEventListener("click", () => {
    app.pb.zbShowOff = !app.pb.zbShowOff;
    $("zbToggleOffBtn").textContent = `All Offense (6): ${app.pb.zbShowOff ? "ON" : "OFF"}`;
    $("zbToggleOffBtn").className = app.pb.zbShowOff ? "btn-3d sm primary" : "btn-3d sm ghost";
    renderZbCanvas();
  });
  $("zbToggleDefBtn")?.addEventListener("click", () => {
    app.pb.zbShowDef = !app.pb.zbShowDef;
    $("zbToggleDefBtn").textContent = `All Defense (6): ${app.pb.zbShowDef ? "ON" : "OFF"}`;
    $("zbToggleDefBtn").className = app.pb.zbShowDef ? "btn-3d sm primary" : "btn-3d sm ghost";
    renderZbCanvas();
  });
  $("zbRightBtn").addEventListener("click", () => { app.pb.zbHand = "right"; $("zbRightBtn").classList.add("active"); $("zbLeftBtn").classList.remove("active"); renderZbCanvas(); });
  $("zbLeftBtn").addEventListener("click", () => { app.pb.zbHand = "left"; $("zbLeftBtn").classList.add("active"); $("zbRightBtn").classList.remove("active"); renderZbCanvas(); });

  // =========================================================================
  // SCREEN 3: RANKS (LIVE TEAM LEADERBOARD)
  // =========================================================================
  async function renderRanks() {
    try {
      const res = await fetch(`/api/leaderboard?category=${encodeURIComponent(app.lb.category)}`);
      const data = await res.json();
      const list = app.lb.mode === "speed" ? (data.bySpeed || []) : (data.byCorrect || []);
      const metric = (r) => app.lb.mode === "speed" ? `${(r.avgRtMs / 1000).toFixed(2)}s` : `${r.correctCount} correct`;
      const p3 = [list[1], list[0], list[2]];
      const cls = ["second", "first", "third"];
      const lbl = ["2ND", "1ST", "3RD"];
      $("lbPodium").innerHTML = p3.map((p, i) => p ? `
        <div class="podium-card ${cls[i]}">
          <div style="display:flex;justify-content:space-between;align-items:center;">
            <span class="hud-pill primary" style="height:26px;font-size:12px;">${lbl[i]}</span>
            <span style="font-size:13px;font-weight:800;color:var(--muted);">Cap #${esc(p.capNum)}</span>
          </div>
          <div>
            <div style="font-size:19px;font-weight:900;">${esc(p.name)}</div>
            <div style="font-size:13px;color:var(--muted);">${esc(p.position)}</div>
          </div>
          <div style="display:flex;justify-content:space-between;align-items:baseline;">
            <span style="font-size:20px;font-weight:900;">${metric(p)}</span>
            <span style="font-size:13px;font-weight:800;color:var(--success);">${p.accuracy}%</span>
          </div>
        </div>
      ` : "<div></div>").join("");

      $("lbMyRankBadge").textContent = `${list.length} Teammates`;
      $("lbList").innerHTML = list.map((p, i) => `
        <div style="display:flex;justify-content:space-between;align-items:center;padding:12px 14px;border-radius:16px;background:var(--bg);border:1.5px solid ${i === 0 ? "#facc15" : "var(--border)"};">
          <div style="display:flex;align-items:center;gap:12px;">
            <span style="width:34px;height:34px;border-radius:12px;display:flex;align-items:center;justify-content:center;font-weight:900;background:var(--surface);border:1.5px solid var(--border);">${i + 1}</span>
            <div>
              <div style="font-size:16px;font-weight:900;">${esc(p.name)}</div>
              <div style="font-size:13px;color:var(--muted);">Cap #${esc(p.capNum)} · ${esc(p.position)}</div>
            </div>
          </div>
          <div style="text-align:right;">
            <div style="font-size:16px;font-weight:900;">${metric(p)}</div>
            <div style="font-size:13px;color:var(--muted);">${p.accuracy}% · ${p.avgRtMs ? (p.avgRtMs / 1000).toFixed(2) + "s" : "—"}</div>
          </div>
        </div>
      `).join("");
    } catch (_) {}
  }

  $("lbCorrectBtn").addEventListener("click", () => { app.lb.mode = "correct"; $("lbCorrectBtn").classList.add("active"); $("lbSpeedBtn").classList.remove("active"); renderRanks(); });
  $("lbSpeedBtn").addEventListener("click", () => { app.lb.mode = "speed"; $("lbSpeedBtn").classList.add("active"); $("lbCorrectBtn").classList.remove("active"); renderRanks(); });
  $("lbCatSelect").addEventListener("change", (e) => { app.lb.category = e.target.value; renderRanks(); });
  $("resetStatsBtn").addEventListener("click", () => {
    if (!confirm("Reset all your XP, streak, and completed plays?")) return;
    localStorage.removeItem(KEYS.completed); localStorage.removeItem(KEYS.gamify); localStorage.removeItem(KEYS.lastDrill);
    app.gamify = { xp: 0, streak: 0, bestStreak: 0 };
    updateHud(); updatePlayProgressUi(); toast("Stats reset!");
  });

  // =========================================================================
  // SCREEN 4: FILM (UNIFIED 1-BUTTON WATCH & LEARN + GEMINI HUD)
  // =========================================================================
  let hudInt = null, hudHide = null;
  async function runGemini({ title, sub, eta = "Est. ~12–20s", targetView, fn }) {
    const hud = $("geminiHud");
    clearInterval(hudInt); clearTimeout(hudHide);
    const t0 = Date.now();
    $("geminiHudTitle").textContent = title;
    $("geminiHudSub").textContent = sub;
    $("geminiHudTime").textContent = "0s";
    $("geminiHudEta").textContent = eta;
    $("geminiHudNote").textContent = "Safe to switch tabs — we'll notify you";
    $("geminiHudGoBtn").classList.add("hidden");
    hud.classList.remove("hidden");
    hudInt = setInterval(() => { $("geminiHudTime").textContent = `${Math.floor((Date.now() - t0) / 1000)}s`; }, 500);
    try {
      const res = await fn();
      clearInterval(hudInt);
      $("geminiHudTitle").textContent = `Ready: ${title}`;
      $("geminiHudSub").textContent = `Done in ${Math.max(1, Math.round((Date.now() - t0) / 1000))}s`;
      if (targetView && app.view !== targetView) {
        $("geminiHudNote").textContent = "Result ready!";
        $("geminiHudGoBtn").classList.remove("hidden");
        $("geminiHudGoBtn").onclick = () => { switchView(targetView); hud.classList.add("hidden"); };
      } else {
        hudHide = setTimeout(() => hud.classList.add("hidden"), 2400);
      }
      return res;
    } catch (err) {
      clearInterval(hudInt);
      $("geminiHudTitle").textContent = "Error";
      $("geminiHudSub").textContent = err.message;
      hudHide = setTimeout(() => hud.classList.add("hidden"), 5500);
      throw err;
    }
  }

  let filmAnimRaf = null;

  function renderFilmBoard() {
    const c = $("filmBoardCanvas");
    if (!c) return;
    if (filmAnimRaf) { cancelAnimationFrame(filmAnimRaf); filmAnimRaf = null; }
    const kf = app.film.timeline?.keyframes?.[app.film.activeIdx];
    const ctx = c.getContext("2d");
    const { w, h, dpr } = sizeCanvas(c, 0.68);
    const pal = getPoolPalette();
    if (!kf) {
      drawPoolBase(ctx, w, h, dpr, pal);
      return;
    }

    // Build beat-by-beat animated steps from HD actions (or a live formation shift fallback while HD upgrades)
    const rawActions = Array.isArray(kf.actions) ? kf.actions.filter(a => a.points && a.points.length >= 2) : [];
    const beats = [...new Set(rawActions.map(a => Number(a.beat || 1)))].sort((a, b) => a - b);
    const beatMs = 1350;
    const totalBeats = Math.max(1, beats.length);
    const loopMs = totalBeats * beatMs + 900;
    const startedAt = performance.now();

    function drawFrame(now) {
      const elapsed = (now - startedAt) % loopMs;
      const geom = drawPoolBase(ctx, w, h, dpr, pal);
      ctx.save();
      ctx.scale(dpr, dpr);
      const capR = 13;

      // Clone base positions so player drives animate smoothly
      const offMap = {};
      (kf.offense || []).forEach(p => { offMap[p.id] = { ...p }; });
      const defList = (kf.defense || []).map(p => ({ ...p }));

      const curBeatIdx = Math.min(totalBeats - 1, Math.floor(elapsed / beatMs));
      const curBeatNum = beats[curBeatIdx] || 1;
      const beatProg = Math.min(1, (elapsed - curBeatIdx * beatMs) / (beatMs * 0.82));
      const ease = 1 - Math.pow(1 - beatProg, 3);

      // Apply completed & active player moves
      rawActions.forEach(a => {
        const b = Number(a.beat || 1);
        if (a.kind === "move" && offMap[a.actorId]) {
          const p0 = a.points[0], p1 = a.points[a.points.length - 1];
          if (b < curBeatNum) {
            offMap[a.actorId].x = p1.x; offMap[a.actorId].y = p1.y;
          } else if (b === curBeatNum) {
            offMap[a.actorId].x = p0.x + (p1.x - p0.x) * ease;
            offMap[a.actorId].y = p0.y + (p1.y - p0.y) * ease;
          }
        }
      });

      // Draw faint completed arrows + bright active beat arrows
      let ballPos = null;
      const holder = offMap[kf.ballHolder] || Object.values(offMap)[0];
      if (holder) ballPos = { x: holder.x + 2.6, y: holder.y - 2.2 };

      rawActions.forEach(a => {
        const b = Number(a.beat || 1);
        const p0 = a.points[0], p1 = a.points[a.points.length - 1];
        const col = a.kind === "shot" ? "#22c55e" : a.kind === "pass" ? "#facc15" : "#00d4ff";
        if (b < curBeatNum) {
          ctx.globalAlpha = 0.25;
          drawArrow(ctx, geom.toX(p0.x), geom.toY(p0.y), geom.toX(p1.x), geom.toY(p1.y), col, a.kind !== "move");
          ctx.globalAlpha = 1;
          if (a.kind === "pass" || a.kind === "shot") ballPos = { x: p1.x, y: p1.y };
        } else if (b === curBeatNum) {
          const cx = p0.x + (p1.x - p0.x) * ease;
          const cy = p0.y + (p1.y - p0.y) * ease;
          drawArrow(ctx, geom.toX(p0.x), geom.toY(p0.y), geom.toX(cx), geom.toY(cy), col, a.kind !== "move");
          if (a.kind === "pass" || a.kind === "shot") {
            const arcLift = (a.passType === "lob" || a.passType === "skip") ? Math.sin(ease * Math.PI) * 5.5 : Math.sin(ease * Math.PI) * 1.8;
            ballPos = { x: cx, y: cy - arcLift };
          }
        }
      });

      // Draw Goalkeeper
      ctx.beginPath(); ctx.arc(geom.toX(50), geom.toY(10.5), capR - 1, 0, Math.PI * 2);
      ctx.fillStyle = "#ef4444"; ctx.fill(); ctx.strokeStyle = "#fff"; ctx.lineWidth = 2; ctx.stroke();
      ctx.fillStyle = "#fff"; ctx.font = "900 10px Nunito, sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillText("GK", geom.toX(50), geom.toY(10.5));

      // Draw Defense
      defList.forEach(p => {
        ctx.beginPath(); ctx.arc(geom.toX(p.x), geom.toY(p.y), capR, 0, Math.PI * 2);
        ctx.fillStyle = pal.defFill; ctx.fill(); ctx.strokeStyle = pal.defStroke; ctx.lineWidth = 2; ctx.stroke();
        ctx.fillStyle = "#fff"; ctx.font = "900 11px Nunito, sans-serif";
        ctx.fillText(p.num, geom.toX(p.x), geom.toY(p.y));
      });

      // Draw Offense
      Object.values(offMap).forEach(p => {
        ctx.beginPath(); ctx.arc(geom.toX(p.x), geom.toY(p.y), capR, 0, Math.PI * 2);
        ctx.fillStyle = pal.offFill; ctx.fill();
        ctx.strokeStyle = p.id === kf.ballHolder ? "#facc15" : pal.offStroke;
        ctx.lineWidth = 2.5; ctx.stroke();
        ctx.fillStyle = pal.offText; ctx.font = "900 12px Nunito, sans-serif";
        ctx.fillText(p.num, geom.toX(p.x), geom.toY(p.y));
      });

      // Draw Animated Yellow Water Polo Ball
      if (ballPos) {
        const bx = geom.toX(ballPos.x), by = geom.toY(ballPos.y);
        ctx.beginPath(); ctx.arc(bx, by, 7.5, 0, Math.PI * 2);
        ctx.fillStyle = "#facc15"; ctx.fill();
        ctx.strokeStyle = "#1c1000"; ctx.lineWidth = 2; ctx.stroke();
      }

      // Live Step HUD Pill on top-left of board
      const hudText = rawActions.length
        ? `STEP ${curBeatIdx + 1} / ${totalBeats} · LIVE 2D PLAY`
        : kf._hdLoading
          ? "ANIMATING 2D PLAY..."
          : "FORMATION SNAPSHOT";
      ctx.fillStyle = "rgba(4, 11, 22, 0.82)";
      ctx.fillRect(10, 10, Math.min(w - 20, hudText.length * 6.8 + 20), 24);
      ctx.fillStyle = rawActions.length ? "#00d4ff" : "#fbbf24";
      ctx.font = "900 10px Nunito, sans-serif"; ctx.textAlign = "left"; ctx.textBaseline = "middle";
      ctx.fillText(hudText, 20, 22);

      ctx.restore();
      if (rawActions.length && !$("view-film")?.classList.contains("hidden")) {
        filmAnimRaf = requestAnimationFrame(drawFrame);
      }
    }

    filmAnimRaf = requestAnimationFrame(drawFrame);
  }

  // YouTube IFrame API controller (instant seekTo without reloading + automatic getCurrentTime() for 1-tap Mark Play!)
  let ytPlayer = null;
  let ytLoadedVideoId = null;

  function loadOrSeekYt(videoId, startSec, autoplay = true) {
    const t = Math.max(0, Math.floor(Number(startSec) || 0));
    if (ytPlayer && ytLoadedVideoId === videoId && typeof ytPlayer.seekTo === "function") {
      ytPlayer.seekTo(t, true);
      if (autoplay && typeof ytPlayer.playVideo === "function") ytPlayer.playVideo();
      return;
    }
    ytLoadedVideoId = videoId;
    const frame = $("filmYtFrame");
    if (!frame) return;
    frame.src = `https://www.youtube.com/embed/${videoId}?start=${t}&autoplay=${autoplay ? 1 : 0}&rel=0&playsinline=1&iv_load_policy=3&modestbranding=1&enablejsapi=1`;
    if (window.YT && window.YT.Player) {
      try {
        if (ytPlayer && typeof ytPlayer.destroy === "function") ytPlayer.destroy();
      } catch (_) {}
      ytPlayer = new window.YT.Player("filmYtFrame", {
        events: {
          onReady: () => {
            if (autoplay && typeof ytPlayer.playVideo === "function") ytPlayer.playVideo();
          }
        }
      });
    }
  }

  // 2-View Film Room Navigation (Library Home <-> Full-Focus Game Viewer)
  function showFilmLibraryHome() {
    if (filmAnimRaf) { cancelAnimationFrame(filmAnimRaf); filmAnimRaf = null; }
    $("filmViewerStage")?.classList.add("hidden");
    $("filmLibraryHome")?.classList.remove("hidden");
    if (ytPlayer && typeof ytPlayer.pauseVideo === "function") {
      try { ytPlayer.pauseVideo(); } catch (_) {}
    } else if ($("filmYtFrame")) {
      $("filmYtFrame").src = "about:blank";
    }
    ytLoadedVideoId = null;
  }
  function showFilmViewer(data) {
    $("filmLibraryHome")?.classList.add("hidden");
    $("filmViewerStage")?.classList.remove("hidden");
    if ($("filmViewerTitle")) $("filmViewerTitle").textContent = data.title || "Game Film";
    if ($("filmViewerSub")) $("filmViewerSub").textContent = `${(data.keyframes || []).length} plays`;
  }

  $("filmBackToLibBtn")?.addEventListener("click", showFilmLibraryHome);
  $("filmPasteUrlToggleBtn")?.addEventListener("click", () => {
    $("filmUrlDrawer")?.classList.toggle("hidden");
    if (!$("filmUrlDrawer")?.classList.contains("hidden")) $("filmUrlInput")?.focus();
  });
  $("filmCloseYtResultsBtn")?.addEventListener("click", () => {
    $("filmYtResultsWrap")?.classList.add("hidden");
  });

  // 1-Tap "Mark This Play": automatically reads the live YouTube player timestamp — zero typing!
  $("filmMarkTimeBtn")?.addEventListener("click", async () => {
    const data = app.film.timeline;
    if (!data?.youtubeUrl) return;
    let sec = null;
    if (ytPlayer && typeof ytPlayer.getCurrentTime === "function") {
      const cur = Number(ytPlayer.getCurrentTime());
      if (Number.isFinite(cur) && cur > 0) sec = Math.floor(cur);
    }
    if (sec === null) {
      sec = Math.floor(data.keyframes?.[app.film.activeIdx]?.tSec || 0);
      toast("Play the video first so we can grab the exact live timestamp — analyzing current play...");
    }
    const mm = Math.floor(sec / 60), ss = String(Math.floor(sec % 60)).padStart(2, "0");
    try {
      const play = await runGemini({
        title: `Analyzing ${mm}:${ss}`,
        sub: "Scanning this possession and building the 2D animation...",
        eta: "Est. ~10s",
        targetView: "film",
        fn: async () => {
          const r = await fetch("/api/ai/deep-analyze-play", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ youtubeUrl: data.youtubeUrl, tSec: sec })
          });
          const j = await r.json();
          if (!r.ok) throw new Error(j.error || `HTTP ${r.status}`);
          return j.play;
        }
      });
      if (play) {
        const entry = { ...play, quarter: play.quarter || "Q1", hdVerified: true };
        data.keyframes.push(entry);
        data.keyframes.sort((a, b) => a.tSec - b.tSec);
        const newIdx = data.keyframes.indexOf(entry);
        if ($("filmViewerSub")) $("filmViewerSub").textContent = `${data.keyframes.length} plays`;
        selectFilmKeyframe(Math.max(0, newIdx));
        toast(`Marked & animated play at ${mm}:${ss}!`);
      }
    } catch (err) {
      toast(err.message || "Could not analyze this moment.");
    }
  });

  // One smart bar: auto-detects YouTube URL vs. YouTube search + live library filter!
  async function handleFilmSmartGo() {
    const val = ($("filmSmartInput")?.value || "").trim();
    if (!val) return;
    if (/youtu(\.be|be\.com)/i.test(val)) {
      $("filmUrlInput").value = val;
      $("analyzeFilmBtn").click();
      return;
    }
    await runFilmYtSearch(val);
  }

  // Embedded In-App YouTube Search
  async function runFilmYtSearch(overrideQuery = "") {
    const q = (overrideQuery || $("filmSmartInput")?.value || "").trim() || "NCAA water polo full game";
    const wrap = $("filmYtResultsWrap");
    const box = $("filmYtResults");
    if (!box) return;
    wrap?.classList.remove("hidden");
    box.innerHTML = `<div style="padding:12px;color:var(--muted);font-weight:700;">Searching YouTube for "${esc(q)}"...</div>`;
    try {
      const r = await fetch(`/api/youtube/search?q=${encodeURIComponent(q)}`);
      const j = await r.json();
      const vids = j.videos || [];
      if (!vids.length) {
        box.innerHTML = `<div style="padding:12px;color:var(--muted);font-weight:700;">No public videos found. Try another search or paste a YouTube link.</div>`;
        return;
      }
      box.innerHTML = vids.slice(0, 8).map(v => `
        <button type="button" data-pick-yt="${esc(v.youtubeUrl)}" class="film-gallery-card">
          <div class="film-gallery-thumb-wrap">
            <img src="${esc(v.thumbnail || `https://i.ytimg.com/vi/${v.videoId}/mqdefault.jpg`)}" alt="" />
            <span class="film-gallery-badge">${esc(v.duration || "YouTube")}</span>
          </div>
          <div class="film-gallery-body">
            <div class="film-gallery-title">${esc(v.title)}</div>
            <div class="film-gallery-sub">Click to open &amp; analyze</div>
          </div>
        </button>
      `).join("");
      box.querySelectorAll("[data-pick-yt]").forEach(btn => btn.addEventListener("click", () => {
        $("filmUrlInput").value = btn.getAttribute("data-pick-yt");
        $("analyzeFilmBtn").click();
      }));
    } catch (err) {
      box.innerHTML = `<div style="padding:12px;color:var(--error);font-weight:700;">Search failed: ${esc(err.message)}</div>`;
    }
  }
  $("filmSmartGoBtn")?.addEventListener("click", handleFilmSmartGo);
  $("filmSmartInput")?.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); handleFilmSmartGo(); } });
  $("filmSmartInput")?.addEventListener("input", () => renderFilmLibraryGrid());

  app.film.libraryGames = [];
  function renderFilmLibraryGrid() {
    const q = ($("filmSmartInput")?.value || "").trim().toLowerCase();
    const isUrl = /youtu(\.be|be\.com)/i.test(q);
    const games = (app.film.libraryGames || []).filter(g => !q || isUrl || String(g.title || "").toLowerCase().includes(q));
    if ($("filmLibraryCountLbl")) $("filmLibraryCountLbl").textContent = `Saved Games (${games.length})`;
    const shelf = $("filmSharedShelf");
    if (!shelf) return;
    if (!games.length) {
      shelf.innerHTML = `<div style="padding:20px;color:var(--muted);font-size:14px;font-weight:700;">No saved games match "${esc(q)}". Hit Go to search YouTube.</div>`;
      return;
    }
    const shortForm = (f) => {
      const s = String(f || "");
      if (/6-on-5/i.test(s)) return "6-on-5";
      if (/6-on-6/i.test(s)) return "6-on-6";
      if (/transition|counter/i.test(s)) return "Counter";
      if (/7-on-6/i.test(s)) return "7-on-6";
      return s;
    };
    shelf.innerHTML = games.map(g => {
      const tags = [...new Set((g.formations || []).map(shortForm).filter(Boolean))].slice(0, 3);
      return `
      <button type="button" data-shared-yt="${esc(g.youtubeUrl)}" class="film-gallery-card">
        <div class="film-gallery-thumb-wrap">
          <img src="https://i.ytimg.com/vi/${esc(g.videoId)}/mqdefault.jpg" alt="" />
          <span class="film-gallery-badge">${g.keyframeCount} plays</span>
        </div>
        <div class="film-gallery-body">
          <div class="film-gallery-title">${esc(g.title)}</div>
          <div class="film-gallery-sub">${esc(tags.join(" · ") || "Watch & Breakdown")}</div>
        </div>
      </button>
    `;
    }).join("");
    shelf.querySelectorAll("[data-shared-yt]").forEach(btn => btn.addEventListener("click", () => {
      $("filmUrlInput").value = btn.getAttribute("data-shared-yt");
      $("analyzeFilmBtn").click();
    }));
  }

  async function loadSharedFilmLibrary() {
    try {
      const r = await fetch("/api/ai/film-library");
      const j = await r.json();
      app.film.libraryGames = j.games || [];
      renderFilmLibraryGrid();
    } catch (_) {}
  }

  $("filmPrevPlayBtn")?.addEventListener("click", () => {
    const kfs = app.film.timeline?.keyframes;
    if (!kfs?.length) return;
    const nextIdx = Math.max(0, app.film.activeIdx - 1);
    selectFilmKeyframe(nextIdx);
  });
  $("filmNextPlayBtn")?.addEventListener("click", () => {
    const kfs = app.film.timeline?.keyframes;
    if (!kfs?.length) return;
    const nextIdx = Math.min(kfs.length - 1, app.film.activeIdx + 1);
    selectFilmKeyframe(nextIdx);
  });
  $("filmReplay2dBtn")?.addEventListener("click", () => {
    renderFilmBoard();
  });

  // Quick Coach Edit Play Modal (2-second fix or delete bad play)
  $("filmQuickEditBtn")?.addEventListener("click", () => {
    const data = app.film.timeline;
    const kf = data?.keyframes?.[app.film.activeIdx];
    if (!kf) return;
    const m = Math.floor(kf.tSec / 60), s = String(Math.floor(kf.tSec % 60)).padStart(2, "0");
    if ($("feEditTime")) $("feEditTime").value = `${m}:${s}`;
    if ($("feEditQuarter")) $("feEditQuarter").value = ["Q1", "Q2", "Q3", "Q4"].includes(kf.quarter) ? kf.quarter : "Q1";
    if ($("feEditOutcome")) $("feEditOutcome").value = kf.outcome || "Goal";
    if ($("feEditFormation")) $("feEditFormation").value = kf.formation || "6-on-6 Half-Court";
    if ($("feEditCallout")) $("feEditCallout").value = kf.callout || "";
    $("filmEditModal")?.classList.remove("hidden");
  });
  $("filmEditCloseBtn")?.addEventListener("click", () => $("filmEditModal")?.classList.add("hidden"));
  $("filmEditSaveBtn")?.addEventListener("click", async () => {
    const data = app.film.timeline;
    if (!data?.videoId) return;
    const rawT = ($("feEditTime")?.value || "").trim();
    let tSec = data.keyframes[app.film.activeIdx]?.tSec || 0;
    if (rawT.includes(":")) {
      const [mm, ss] = rawT.split(":").map(Number);
      if (Number.isFinite(mm) && Number.isFinite(ss)) tSec = mm * 60 + ss;
    } else if (Number.isFinite(Number(rawT)) && rawT !== "") {
      tSec = Number(rawT);
    }
    const r = await fetch("/api/ai/film-play", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        videoId: data.videoId,
        keyframeIdx: app.film.activeIdx,
        tSec,
        quarter: $("feEditQuarter")?.value,
        outcome: $("feEditOutcome")?.value,
        formation: $("feEditFormation")?.value,
        callout: $("feEditCallout")?.value
      })
    });
    const j = await r.json();
    if (r.ok && j.keyframes) {
      data.keyframes = j.keyframes;
      $("filmEditModal")?.classList.add("hidden");
      renderFilmMomentChips();
      renderFilmBoard();
      toast("Play updated for your team!");
    } else {
      toast(j.error || "Could not save edit.");
    }
  });
  $("filmEditDeleteBtn")?.addEventListener("click", async () => {
    const data = app.film.timeline;
    if (!data?.videoId) return;
    const r = await fetch("/api/ai/film-play", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ videoId: data.videoId, keyframeIdx: app.film.activeIdx, action: "delete" })
    });
    if (r.ok) {
      data.keyframes.splice(app.film.activeIdx, 1);
      app.film.activeIdx = Math.max(0, Math.min(app.film.activeIdx, data.keyframes.length - 1));
      $("filmEditModal")?.classList.add("hidden");
      renderFilmMomentChips();
      renderFilmBoard();
      toast("Play removed.");
    }
  });

  function selectFilmKeyframe(idx) {
    const data = app.film.timeline;
    if (!data?.keyframes?.[idx]) return;
    app.film.activeIdx = idx;
    const k = data.keyframes[idx];
    loadOrSeekYt(data.videoId, k.tSec, true);
    renderFilmMomentChips();
    renderFilmBoard();
    // Hybrid Auto-HD on click: seamlessly upgrade any non-HD play in background & cache forever
    if (k && !k.hdVerified && !k._hdLoading && data.aiMode === "live-gemini") {
      k._hdLoading = true;
      renderFilmMomentChips();
      fetch("/api/ai/deep-analyze-play", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ youtubeUrl: data.youtubeUrl, tSec: k.tSec, keyframeIdx: idx })
      })
        .then(r => r.ok ? r.json() : null)
        .then(j => {
          k._hdLoading = false;
          if (j?.play && data.keyframes[idx]) {
            data.keyframes[idx] = { ...data.keyframes[idx], ...j.play, hdVerified: true };
            renderFilmMomentChips();
            if (app.film.activeIdx === idx) renderFilmBoard();
          }
        })
        .catch(() => { k._hdLoading = false; });
    }
  }

  app.film.quarter = "all";
  app.film.outcome = "all";

  document.querySelectorAll(".film-q-btn").forEach(b => b.addEventListener("click", () => {
    app.film.quarter = b.getAttribute("data-fq");
    document.querySelectorAll(".film-q-btn").forEach(x => x.classList.toggle("active", x === b));
    renderFilmMomentChips();
  }));
  document.querySelectorAll(".film-o-btn").forEach(b => b.addEventListener("click", () => {
    app.film.outcome = b.getAttribute("data-fo");
    document.querySelectorAll(".film-o-btn").forEach(x => x.classList.toggle("active", x === b));
    renderFilmMomentChips();
  }));

  function renderFilmMomentChips() {
    const data = app.film.timeline;
    if (!data?.keyframes?.length) return;
    const q = ($("filmPlaySearch")?.value || "").trim().toLowerCase();
    const matched = data.keyframes
      .map((k, origIdx) => ({ k, origIdx }))
      .filter(({ k }) => {
        if (app.film.quarter !== "all" && String(k.quarter || "").toUpperCase() !== app.film.quarter) return false;
        const txt = `${k.outcome || ""} ${k.formation || ""} ${k.defenseScheme || ""} ${k.callout || ""}`.toLowerCase();
        if (app.film.outcome === "goal" && !/goal|scores|scored|converts|conversion|finish/.test(txt)) return false;
        if (app.film.outcome === "6on5" && !/6-on-5|6\/5|man-up|extra-man|4-2/.test(txt)) return false;
        if (app.film.outcome === "stop" && !/stop|save|block|steal|turnover|denies|intercept/.test(txt)) return false;
        if (q && !txt.includes(q)) return false;
        return true;
      });

    const cur = data.keyframes[app.film.activeIdx];
    if ($("filmCounterLabel")) $("filmCounterLabel").textContent = `${app.film.activeIdx + 1} / ${data.keyframes.length}`;
    if (cur) {
      const m = Math.floor(cur.tSec / 60), s = String(Math.floor(cur.tSec % 60)).padStart(2, "0");
      const qTag = cur.quarter ? `${cur.quarter} · ` : "";
      const oTag = cur.outcome ? ` · ${cur.outcome}` : "";
      if ($("filmCalloutMeta")) $("filmCalloutMeta").textContent = `${qTag}${m}:${s} · ${cur.formation || "Half-Court"}${oTag}`;
      $("filmCalloutText").textContent = cur.callout || "";
    }

    $("filmMomentChips").innerHTML = matched.map(({ k, origIdx }) => {
      const m = Math.floor(k.tSec / 60), s = String(Math.floor(k.tSec % 60)).padStart(2, "0");
      const active = origIdx === app.film.activeIdx;
      const o = String(k.outcome || k.formation || "Play");
      const isGoal = /goal/i.test(o);
      const isPen = /penalty/i.test(o);
      const isEx = /exclusion|6-on-5/i.test(o);
      const badgeCls = isGoal ? "goal" : isPen ? "penalty" : isEx ? "excl" : "neutral";
      return `
        <button type="button" data-kf="${origIdx}" class="film-play-row ${active ? "active" : ""}">
          <span class="fpr-time">${m}:${s}</span>
          <span class="fpr-q">${esc(k.quarter || "Q1")}</span>
          <span class="fpr-badge ${badgeCls}">${esc(o)}</span>
          <span class="fpr-text">${esc(k.callout || k.formation || "")}</span>
          ${k.hdVerified ? `<span class="fpr-hd">HD</span>` : ""}
        </button>
      `;
    }).join("") || `<div style="padding:16px;color:var(--muted);font-size:14px;font-weight:700;text-align:center;">No plays match this filter.</div>`;

    $("filmMomentChips").querySelectorAll("[data-kf]").forEach(b => b.addEventListener("click", () => {
      selectFilmKeyframe(Number(b.getAttribute("data-kf")));
    }));
  }

  $("filmPlaySearch")?.addEventListener("input", renderFilmMomentChips);

  // 1-Click Pass-2 HD Deep-Analyze Play (30s full possession window -> clean animated 2D whiteboard!)
  $("filmHdTrackBtn")?.addEventListener("click", async () => {
    const data = app.film.timeline;
    const kf = data?.keyframes?.[app.film.activeIdx];
    if (!kf) return toast("Analyze a video first.");
    try {
      const res = await runGemini({
        title: "30s HD Play Recognition (Pass 2)",
        sub: "Inspecting full 30-second possession window for exact formation, defense, and animated 2D steps...",
        eta: "Est. ~10–15s",
        targetView: "film",
        fn: async () => {
          const r = await fetch("/api/ai/deep-analyze-play", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ youtubeUrl: data.youtubeUrl, tSec: kf.tSec, keyframeIdx: app.film.activeIdx })
          });
          const j = await r.json();
          if (!r.ok) throw new Error(j.error || `HTTP ${r.status}`);
          return j.play;
        }
      });
      data.keyframes[app.film.activeIdx] = { ...kf, ...res, hdVerified: true };
      renderFilmMomentChips();
      renderFilmBoard();
      toast(`HD Verified: ${res.formation} · ${res.defenseScheme} (${(res.actions || []).length} steps)`);
    } catch (err) {
      toast(err.message || "HD analysis failed.");
    }
  });

  // 1-Click: Save active extracted film play as Coach's own private Team Playbook copy!
  $("filmSaveToPbBtn")?.addEventListener("click", async () => {
    const data = app.film.timeline;
    const kf = data?.keyframes?.[app.film.activeIdx];
    if (!kf) return toast("Analyze a video first.");
    const m = Math.floor(kf.tSec / 60), s = String(Math.floor(kf.tSec % 60)).padStart(2, "0");
    const call = prompt("Name this play for YOUR Team Playbook:", `${kf.formation || "Film Play"} (${m}:${s})`) || `Film Play ${m}:${s}`;
    const body = {
      traditionalName: `${kf.formation || "Film Play"} — ${data.title.slice(0, 42)} @ ${m}:${s}`,
      teamCallName: call.trim(),
      category: /6-on-5|man-up|4-2/i.test(kf.formation || "") ? "6-on-5 Offense" : /counter|transition/i.test(kf.formation || "") ? "Counterattack" : "6-on-6 Offense",
      side: "offense",
      formation: kf.formation || "3-3",
      overallDescription: kf.callout || `Extracted from ${data.title} at ${m}:${s}.`,
      whenToUse: `Game film reference @ ${m}:${s} (${data.youtubeUrl}&t=${Math.floor(kf.tSec)}s).`,
      bestAgainst: kf.defenseScheme || "Opposing half-court defense.",
      steps: [{ title: `Step 1: Film Snapshot (${m}:${s})`, description: kf.callout || "", ballHolder: kf.ballHolder || "O3", offense: kf.offense || [], defense: kf.defense || [] }],
      sourceVideoId: data.videoId,
      sourceTimestampSec: kf.tSec
    };
    const r = await fetch("/api/playbook", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    if (r.ok) {
      const j = await r.json();
      app.pb.loaded = false;
      app.pb.scope = "team";
      app.pb.activeId = j.play.id;
      switchView("playbook");
      toast(`Saved "${call}" to your Team Playbook!`);
    }
  });

  // 1-Click: Load active extracted film play onto the Coach Whiteboard to riff & draw!
  $("filmRiffWbBtn")?.addEventListener("click", () => {
    const data = app.film.timeline;
    const kf = data?.keyframes?.[app.film.activeIdx];
    if (!kf) return toast("Analyze a video first.");
    const m = Math.floor(kf.tSec / 60), s = String(Math.floor(kf.tSec % 60)).padStart(2, "0");
    pushWbHistory();
    app.wb.offense = (kf.offense || []).map(p => ({ ...p }));
    app.wb.defense = (kf.defense || []).map(p => ({ ...p }));
    app.wb.ballHolder = kf.ballHolder || app.wb.offense[0]?.id || "O1";
    app.wb.actions = Array.isArray(kf.actions) ? kf.actions.map(a => ({ ...a })) : [];
    app.wb.stepCount = Math.max(3, ...app.wb.actions.map(a => a.beat || 1));
    app.wb.beat = 1;
    $("wbTitleInput").value = `${kf.formation || "Film Riff"} (${m}:${s})`;
    switchView("coach");
    renderWbSteps();
    renderWbRosterSlots();
    renderWbCanvas();
    toast(`Loaded ${m}:${s} snapshot onto Whiteboard — draw your riff!`);
  });

  $("analyzeFilmBtn").addEventListener("click", async () => {
    const url = $("filmUrlInput").value.trim();
    if (!url) return toast("Paste a YouTube URL first");
    $("filmStatusMsg").classList.add("hidden");
    $("filmReadyBar").classList.add("hidden");
    try {
      const data = await runGemini({
        title: "Opening Game Film",
        sub: "Loading plays and 2D tactical breakdown...",
        eta: "Est. ~1–30s",
        targetView: "film",
        fn: async () => {
          const depth = $("filmDepthSelect")?.value || "full";
          const r = await fetch("/api/ai/youtube-tactical-timeline", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ youtubeUrl: url, depth, allowDemo: true, maxKeyframes: 20 }) });
          const j = await r.json();
          if (!r.ok) throw new Error(j.error || `HTTP ${r.status}`);
          return j;
        }
      });
      app.film.timeline = data;
      app.film.activeIdx = 0;
      showFilmViewer(data);
      loadOrSeekYt(data.videoId, data.keyframes?.[0]?.tSec || 0, false);
      $("filmCalloutBox").classList.remove("hidden");
      if ($("filmPlaySearch")) $("filmPlaySearch").value = "";
      renderFilmMomentChips();
      renderFilmBoard();
      loadSharedFilmLibrary();

      // Background drill extraction
      fetch("/api/ai/youtube-to-drills", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ youtubeUrl: url, side: "both", maxDrills: 8 }) })
        .then(r => r.json()).then(async ex => {
          if (Array.isArray(ex?.drills) && ex.drills.length) {
            await fetchDrills();
            $("filmReadyText").textContent = `${ex.drills.length} interactive plays ready in Play!`;
            $("filmReadyBar").classList.remove("hidden");
            $("filmOpenTrainBtn").onclick = () => { switchView("play"); loadPlay(ex.drills[0].id); };
          }
        }).catch(() => {});
    } catch (err) {
      $("filmStatusMsg").textContent = `Film analysis failed: ${err.message}`;
    }
  });

  // =========================================================================
  // SCREEN 5: COACH (IPAD POOL-DECK WHITEBOARD + VOICE AI + TEAMS)
  // =========================================================================
  function loadWbPreset(type) {
    stopWbAnim();
    if (type === "4-2") {
      app.wb.offense = [{id:"O1",num:"1",x:14,y:15},{id:"O2",num:"2",x:38,y:15},{id:"O3",num:"3",x:62,y:15},{id:"O4",num:"4",x:33,y:36},{id:"O5",num:"5",x:66,y:36},{id:"O6",num:"6",x:86,y:15}];
      app.wb.defense = [{id:"X1",num:"X1",x:22,y:18},{id:"X2",num:"X2",x:39,y:30},{id:"X3",num:"X3",x:63,y:28},{id:"X4",num:"X4",x:80,y:17},{id:"X5",num:"X5",x:47,y:16}];
      app.wb.ballHolder = "O4";
      app.wb.actions = [
        { id: "a1", beat: 1, kind: "pass", actorId: "O4", toId: "O5", passType: "dry", points: [{x:33,y:36},{x:66,y:36}] },
        { id: "a2", beat: 1, kind: "move", actorId: "X5", points: [{x:47,y:16},{x:59,y:15}] },
        { id: "a3", beat: 2, kind: "pass", actorId: "O5", toId: "O2", passType: "skip", points: [{x:66,y:36},{x:38,y:15}] },
        { id: "a4", beat: 3, kind: "shot", actorId: "O2", toId: "GOAL", passType: "shot", points: [{x:38,y:15},{x:47,y:6.5}] }
      ];
    } else if (type === "3-3-manup") {
      app.wb.offense = [{id:"O1",num:"1",x:15,y:17},{id:"O2",num:"2",x:29,y:36},{id:"O3",num:"3",x:50,y:43},{id:"O4",num:"4",x:71,y:36},{id:"O5",num:"5",x:84,y:16},{id:"O6",num:"6",x:49,y:16}];
      app.wb.defense = [{id:"X1",num:"X1",x:22,y:18},{id:"X2",num:"X2",x:33,y:30},{id:"X3",num:"X3",x:48,y:22},{id:"X4",num:"X4",x:65,y:30},{id:"X5",num:"X5",x:66,y:17}];
      app.wb.ballHolder = "O2"; app.wb.actions = [];
    } else if (type === "counter") {
      app.wb.offense = [{id:"O1",num:"1",x:24,y:48},{id:"O3",num:"3",x:50,y:46},{id:"O5",num:"5",x:76,y:48}];
      app.wb.defense = [{id:"X3",num:"X3",x:50,y:34},{id:"X5",num:"X5",x:66,y:30}];
      app.wb.ballHolder = "O3"; app.wb.actions = [];
    } else {
      app.wb.offense = [{id:"O1",num:"1",x:16,y:20},{id:"O2",num:"2",x:28,y:39},{id:"O3",num:"3",x:50,y:47},{id:"O4",num:"4",x:72,y:39},{id:"O5",num:"5",x:84,y:20},{id:"O6",num:"6",x:50,y:17}];
      app.wb.defense = [{id:"X1",num:"X1",x:21,y:22},{id:"X2",num:"X2",x:31,y:36},{id:"X3",num:"X3",x:50,y:42},{id:"X4",num:"X4",x:69,y:36},{id:"X5",num:"X5",x:79,y:22},{id:"X6",num:"X6",x:50,y:13}];
      app.wb.ballHolder = "O3"; app.wb.actions = [];
    }
    if (typeof renderWbRosterSlots === "function") renderWbRosterSlots();
    renderWbCanvas();
  }

  function smoothPts(raw) {
    if (!raw || raw.length <= 2) return raw || [];
    const dec = [raw[0]];
    for (let i = 1; i < raw.length - 1; i++) {
      if (Math.hypot(raw[i].x - dec[dec.length - 1].x, raw[i].y - dec[dec.length - 1].y) >= 3) dec.push(raw[i]);
    }
    dec.push(raw[raw.length - 1]);
    let pts = dec;
    for (let p = 0; p < 2; p++) {
      const nxt = [pts[0]];
      for (let i = 0; i < pts.length - 1; i++) {
        nxt.push({ x: +(0.75 * pts[i].x + 0.25 * pts[i + 1].x).toFixed(1), y: +(0.75 * pts[i].y + 0.25 * pts[i + 1].y).toFixed(1) });
        nxt.push({ x: +(0.25 * pts[i].x + 0.75 * pts[i + 1].x).toFixed(1), y: +(0.25 * pts[i].y + 0.75 * pts[i + 1].y).toFixed(1) });
      }
      nxt.push(pts[pts.length - 1]);
      pts = nxt;
    }
    return pts;
  }

  function stopWbAnim() {
    app.wb.playing = false;
    if (app.wb.raf) cancelAnimationFrame(app.wb.raf);
    app.wb.raf = null;
    if ($("wbAnimateBtn")) $("wbAnimateBtn").textContent = "Animate";
  }

  function renderWbCanvas(frame = null) {
    const c = $("wbCanvas");
    if (!c) return;
    const ctx = c.getContext("2d");
    const { w, h, dpr } = sizeCanvas(c, 0.64);
    const pal = getPoolPalette();
    const geom = drawPoolBase(ctx, w, h, dpr, pal);
    const capR = Math.max(13, Math.min(17, geom.pw * 0.025));
    const off = frame ? frame.off : app.wb.offense;
    const def = frame ? frame.def : app.wb.defense;

    ctx.save(); ctx.scale(dpr, dpr);
    const acts = app.wb.liveStroke ? [...app.wb.actions, app.wb.liveStroke] : app.wb.actions;
    acts.forEach(a => {
      if (!a.points || a.points.length < 2) return;
      const isOpt = Boolean(a.isOption);
      const col = isOpt ? "#fbbf24" : (a.kind === "move" ? (BEAT_COLORS[a.beat] || "#00d4ff") : "#facc15");
      ctx.save(); ctx.strokeStyle = col; ctx.fillStyle = col; ctx.lineWidth = isOpt ? 2.4 : 3; ctx.lineCap = "round";
      if (isOpt) ctx.setLineDash([4, 5]);
      else if (a.kind !== "move") ctx.setLineDash([7, 5]);
      ctx.globalAlpha = isOpt ? 0.78 : 1;
      ctx.beginPath();
      const p0 = a.points[0], pEnd = a.points[a.points.length - 1];
      if (a.passType === "lob") {
        ctx.moveTo(geom.toX(p0.x), geom.toY(p0.y));
        ctx.quadraticCurveTo(geom.toX((p0.x + pEnd.x) / 2), geom.toY(Math.min(p0.y, pEnd.y) - 11), geom.toX(pEnd.x), geom.toY(pEnd.y));
      } else {
        ctx.moveTo(geom.toX(p0.x), geom.toY(p0.y));
        for (let i = 1; i < a.points.length; i++) ctx.lineTo(geom.toX(a.points[i].x), geom.toY(a.points[i].y));
      }
      ctx.stroke(); ctx.setLineDash([]);
      const prev = a.points[a.points.length - 2];
      drawArrow(ctx, geom.toX(prev.x), geom.toY(prev.y), geom.toX(pEnd.x), geom.toY(pEnd.y), col, false);
      if (isOpt) {
        const mid = a.points[Math.floor(a.points.length / 2)] || pEnd;
        ctx.font = "900 9px Nunito, sans-serif"; ctx.textAlign = "center"; ctx.fillStyle = "#fbbf24";
        ctx.fillText("OPT B", geom.toX(mid.x), geom.toY(mid.y) - 7);
      }
      ctx.restore();
    });

    const allCaps = [...off, ...def];
    const drawCap = (p, isOff) => {
      const cx = geom.toX(p.x), cy = geom.toY(p.y);
      const sel = app.wb.selectedId === p.id;
      const snp = app.wb.snap?.id === p.id;
      if (sel || snp) {
        ctx.beginPath(); ctx.arc(cx, cy, capR + 7, 0, Math.PI * 2);
        ctx.strokeStyle = "#00d4ff"; ctx.lineWidth = 3.5; ctx.stroke();
      }
      ctx.beginPath(); ctx.arc(cx, cy, capR, 0, Math.PI * 2);
      ctx.fillStyle = isOff ? pal.offFill : pal.defFill; ctx.fill();
      ctx.strokeStyle = (isOff && p.id === app.wb.ballHolder) ? "#facc15" : (isOff ? pal.offStroke : pal.defStroke);
      ctx.lineWidth = (isOff && p.id === app.wb.ballHolder) ? 3.5 : 2.2; ctx.stroke();
      ctx.fillStyle = isOff ? pal.offText : pal.defText;
      ctx.font = "900 12px Nunito, sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillText(p.num, cx, cy);

      // Smart Non-Overlapping Roster Tag (dynamically repelled from nearest neighbor & walls!)
      if (isOff && app.wb.showRoster && app.wb.rosterMap?.[p.id]) {
        const rp = app.wb.rosterMap[p.id];
        const tag = `#${rp.capNum || rp.cap || "?"} ${String(rp.name || "").split(" ")[0]}`;
        let rx = 0, ry = 0;
        allCaps.forEach(other => {
          if (other.id === p.id) return;
          const dx = p.x - other.x, dy = p.y - other.y;
          const dist = Math.hypot(dx, dy);
          if (dist > 0.1 && dist < 24) {
            const wt = (24 - dist) / 24;
            rx += (dx / dist) * wt;
            ry += (dy / dist) * wt;
          }
        });
        if (p.y < 19) ry += 1.2;
        if (p.y > 46) ry -= 1.2;
        const placeBelow = ry >= 0;
        const tx = Math.max(46, Math.min(w - 46, cx + (Math.abs(rx) > 0.6 ? Math.sign(rx) * 14 : 0)));
        const ty = placeBelow ? cy + capR + 13 : cy - capR - 13;
        ctx.save();
        ctx.font = "800 11px Nunito, sans-serif";
        const tw = ctx.measureText(tag).width + 12;
        ctx.fillStyle = "rgba(8, 18, 35, 0.88)";
        ctx.strokeStyle = "#00d4ff";
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.roundRect(tx - tw / 2, ty - 9, tw, 18, 9);
        ctx.fill(); ctx.stroke();
        ctx.fillStyle = "#f8fafc";
        ctx.textAlign = "center"; ctx.textBaseline = "middle";
        ctx.fillText(tag, tx, ty + 0.5);
        ctx.restore();
      }
    };
    ctx.beginPath(); ctx.arc(geom.toX(50), geom.toY(8.5), capR * 0.9, 0, Math.PI * 2);
    ctx.fillStyle = pal.gkFill; ctx.fill(); ctx.strokeStyle = pal.gkStroke; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = "#fff"; ctx.font = "900 11px Nunito, sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText("GK", geom.toX(50), geom.toY(8.5));
    if (app.wb.showRoster && app.wb.rosterMap?.GK) {
      const gkp = app.wb.rosterMap.GK;
      const gTag = `#${gkp.capNum || gkp.cap || "1"} ${String(gkp.name || "").split(" ")[0]}`;
      ctx.save();
      ctx.font = "800 10.5px Nunito, sans-serif";
      const gw = ctx.measureText(gTag).width + 12;
      const gx = geom.toX(50), gy = geom.toY(8.5) + capR + 11;
      ctx.fillStyle = "rgba(8, 18, 35, 0.88)";
      ctx.strokeStyle = "#f87171";
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.roundRect(gx - gw / 2, gy - 8.5, gw, 17, 8.5);
      ctx.fill(); ctx.stroke();
      ctx.fillStyle = "#f8fafc";
      ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillText(gTag, gx, gy + 0.5);
      ctx.restore();
    }
    def.forEach(p => drawCap(p, false));
    off.forEach(p => drawCap(p, true));

    if (app.wb.dropPreview?.player) {
      const dp = app.wb.dropPreview;
      const rp = dp.player;
      const first = String(rp.name || "Player").split(" ")[0];
      const capLbl = `#${rp.capNum || rp.cap || "?"}`;
      let tx = geom.toX(dp.lx), ty = geom.toY(dp.ly);
      let badgeText = `+ Add ${capLbl} ${first}`;
      if (dp.targetCapId === "GK") {
        tx = geom.toX(50); ty = geom.toY(8.5);
        badgeText = `Assign GK -> ${capLbl} ${first}`;
      } else if (dp.targetCapId) {
        const tgt = off.find(p => p.id === dp.targetCapId);
        if (tgt) {
          tx = geom.toX(tgt.x); ty = geom.toY(tgt.y);
          badgeText = `Assign #${tgt.num} -> ${capLbl} ${first}`;
        }
      } else {
        ctx.save();
        ctx.beginPath();
        ctx.arc(tx, ty, capR, 0, Math.PI * 2);
        ctx.fillStyle = "rgba(0, 212, 255, 0.25)";
        ctx.fill();
        ctx.strokeStyle = "#00d4ff";
        ctx.lineWidth = 2.5;
        ctx.stroke();
        ctx.fillStyle = "#f8fafc";
        ctx.font = "900 11px Nunito, sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(String(rp.capNum || rp.cap || "+"), tx, ty);
        ctx.restore();
      }
      ctx.save();
      ctx.beginPath();
      ctx.setLineDash([5, 4]);
      ctx.arc(tx, ty, capR + 9, 0, Math.PI * 2);
      ctx.strokeStyle = "#00d4ff";
      ctx.lineWidth = 2.5;
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.font = "800 11px Nunito, sans-serif";
      const bw = ctx.measureText(badgeText).width + 14;
      const bx = Math.max(bw / 2 + 8, Math.min(w - bw / 2 - 8, tx));
      const by = ty + capR + 22 > h - 10 ? ty - capR - 18 : ty + capR + 18;
      ctx.fillStyle = "rgba(4, 14, 28, 0.92)";
      ctx.strokeStyle = "#00d4ff";
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.roundRect(bx - bw / 2, by - 10, bw, 20, 10);
      ctx.fill(); ctx.stroke();
      ctx.fillStyle = "#00d4ff";
      ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillText(badgeText, bx, by + 0.5);
      ctx.restore();
    }

    const bp = frame?.bp || (() => { const h = off.find(p => p.id === app.wb.ballHolder) || off[0]; return h ? { x: h.x + 2.8, y: h.y - 2.4 } : null; })();
    if (bp) {
      ctx.beginPath(); ctx.arc(geom.toX(bp.x), geom.toY(bp.y), 7.5, 0, Math.PI * 2);
      ctx.fillStyle = pal.ballFill; ctx.fill(); ctx.strokeStyle = pal.ballStroke; ctx.lineWidth = 2; ctx.stroke();
    }
    ctx.restore();
  }

  function wbPt(e) {
    const r = $("wbCanvas").getBoundingClientRect();
    const padX = r.width * 0.03, padY = r.height * 0.04, pw = r.width - padX * 2, ph = r.height - padY * 2;
    const sx = e.clientX - r.left, sy = e.clientY - r.top;
    return { sx, sy, lx: Math.max(8, Math.min(92, ((sx - padX) / pw) * 100)), ly: Math.max(6, Math.min(60, ((sy - padY) / ph) * 68)), padX, padY, pw, ph };
  }

  let wbLpTimer = null, wbCtxId = null;
  function openWbCtx(x, y, id) {
    wbCtxId = id; app.wb.selectedId = id;
    $("wbSelChip").textContent = `Selected: ${id}`;
    $("wbCtxHeader").textContent = `Cap ${id}`;
    const m = $("wbCtxMenu"); m.classList.remove("hidden");
    m.style.left = `${Math.max(8, Math.min(window.innerWidth - 220, x))}px`;
    m.style.top = `${Math.max(8, Math.min(window.innerHeight - 230, y))}px`;
    renderWbCanvas();
  }
  document.addEventListener("click", (e) => { if (!e.target.closest?.("#wbCtxMenu")) $("wbCtxMenu").classList.add("hidden"); });
  $("wbCanvas").addEventListener("contextmenu", (e) => {
    e.preventDefault();
    const pt = wbPt(e);
    const hit = [...app.wb.offense, ...app.wb.defense].find(p => Math.hypot(pt.padX + (p.x / 100) * pt.pw - pt.sx, pt.padY + (p.y / 68) * pt.ph - pt.sy) <= 26);
    if (hit) openWbCtx(e.clientX, e.clientY, hit.id);
  });
  document.querySelectorAll("[data-ctx]").forEach(b => b.addEventListener("click", () => {
    const act = b.getAttribute("data-ctx"), id = wbCtxId;
    $("wbCtxMenu").classList.add("hidden");
    if (!id) return;
    if (act === "ball" && !id.startsWith("X")) { app.wb.ballHolder = id; renderWbCanvas(); }
    else if (act === "draw") setWbTool("draw");
    else if (act === "move") setWbTool("move");
    else if (act === "pass") setWbTool("pass");
    else if (act === "clear") { app.wb.actions = app.wb.actions.filter(a => a.actorId !== id); renderWbCanvas(); }
    else if (act === "remove") { removeWbCap(id); }
  }));

  // Dynamic Steps + Full Undo/Redo Stack
  app.wb.stepCount = Math.max(3, ...app.wb.actions.map(a => a.beat || 1));
  app.wb.history = [];
  app.wb.future = [];

  function wbSnapshot() {
    return JSON.stringify({
      offense: app.wb.offense,
      defense: app.wb.defense,
      ballHolder: app.wb.ballHolder,
      actions: app.wb.actions,
      stepCount: app.wb.stepCount,
      rosterMap: app.wb.rosterMap || {},
      showRoster: Boolean(app.wb.showRoster)
    });
  }
  function pushWbHistory() {
    app.wb.history.push(wbSnapshot());
    if (app.wb.history.length > 50) app.wb.history.shift();
    app.wb.future = [];
  }
  function restoreWbSnap(snapStr) {
    const s = JSON.parse(snapStr);
    app.wb.offense = s.offense;
    app.wb.defense = s.defense;
    app.wb.ballHolder = s.ballHolder;
    app.wb.actions = s.actions;
    app.wb.stepCount = s.stepCount || 3;
    if (s.rosterMap) app.wb.rosterMap = s.rosterMap;
    if (typeof s.showRoster === "boolean") app.wb.showRoster = s.showRoster;
    if ($("wbRosterToggleBtn")) {
      $("wbRosterToggleBtn").textContent = `Names: ${app.wb.showRoster ? "ON" : "OFF"}`;
      $("wbRosterToggleBtn").className = app.wb.showRoster ? "btn-3d sm primary" : "btn-3d sm ghost";
    }
    renderWbSteps();
    renderWbRosterSlots();
    renderWbCanvas();
  }
  function wbUndo() {
    stopWbAnim();
    if (!app.wb.history.length) return toast("Nothing to undo");
    app.wb.future.push(wbSnapshot());
    restoreWbSnap(app.wb.history.pop());
  }
  function wbRedo() {
    stopWbAnim();
    if (!app.wb.future.length) return toast("Nothing to redo");
    app.wb.history.push(wbSnapshot());
    restoreWbSnap(app.wb.future.pop());
  }

  let wbCloudSaveTimer = null;
  app.wb.draftId = localStorage.getItem("gwpiq_wb_draft_id") || `wb-${Date.now()}`;

  function autoSaveWbDraft() {
    const payload = {
      title: $("wbTitleInput")?.value || "Untitled Play Draft",
      offense: app.wb.offense,
      defense: app.wb.defense,
      ballHolder: app.wb.ballHolder,
      actions: app.wb.actions,
      stepCount: app.wb.stepCount || 1,
      beat: app.wb.beat || 1,
      rosterMap: app.wb.rosterMap || {},
      showRoster: Boolean(app.wb.showRoster)
    };
    try {
      localStorage.setItem("gwpiq_wb_draft_id", app.wb.draftId);
      localStorage.setItem("gwpiq_wb_draft_v1", JSON.stringify(payload));
    } catch (_) {}
    if ($("wbAutoSaveTag")) $("wbAutoSaveTag").textContent = "Saving...";
    clearTimeout(wbCloudSaveTimer);
    wbCloudSaveTimer = setTimeout(async () => {
      try {
        const r = await fetch("/api/coach/drafts", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id: app.wb.draftId, type: "animated", title: payload.title, payload })
        });
        if (r.ok) {
          if ($("wbAutoSaveTag")) $("wbAutoSaveTag").textContent = "Saved to Cloud";
          loadCoachDrafts();
        }
      } catch (_) {
        if ($("wbAutoSaveTag")) $("wbAutoSaveTag").textContent = "Saved locally";
      }
    }, 1200);
  }

  async function loadCoachDrafts() {
    const box = $("wbDraftsList");
    if (!box) return;
    try {
      const r = await fetch("/api/coach/drafts");
      const j = await r.json();
      const drafts = j.drafts || [];
      if (!drafts.length) {
        box.innerHTML = `<div style="font-size:12px;color:var(--muted);padding:4px 2px;">No saved drafts yet. Start drawing and it auto-saves here.</div>`;
        return;
      }
      box.innerHTML = drafts.map(d => {
        const active = d.id === app.wb.draftId;
        const tag = d.type === "quickboard" ? "Quick" : "Studio";
        return `
          <div style="display:flex;align-items:center;gap:6px;padding:6px 8px;border-radius:10px;background:${active ? "rgba(0,212,255,0.12)" : "var(--bg)"};border:1px solid ${active ? "var(--primary)" : "var(--border)"};">
            <button type="button" data-open-draft="${esc(d.id)}" style="flex:1;min-width:0;text-align:left;background:none;border:0;color:var(--text);cursor:pointer;padding:0;">
              <div style="font-size:12px;font-weight:800;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(d.title)}</div>
              <div style="font-size:10px;font-weight:800;color:var(--muted);">${tag} · ${new Date(d.updatedAt || Date.now()).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</div>
            </button>
            <button type="button" data-del-draft="${esc(d.id)}" title="Delete draft" style="background:none;border:0;color:var(--muted);font-size:15px;font-weight:900;cursor:pointer;padding:2px 6px;">&times;</button>
          </div>
        `;
      }).join("");
      box.querySelectorAll("[data-open-draft]").forEach(btn => btn.addEventListener("click", () => {
        const d = drafts.find(x => x.id === btn.getAttribute("data-open-draft"));
        if (!d) return;
        if (d.type === "quickboard") {
          qb.draftId = d.id;
          qb.preset = d.payload?.preset || "65-42";
          qb.strokes = Array.isArray(d.payload?.strokes) ? d.payload.strokes : [];
          $("coachTabQuick")?.click();
          loadQbPreset(qb.preset);
          qb.strokes = Array.isArray(d.payload?.strokes) ? d.payload.strokes : [];
          renderQbCanvas();
          toast(`Opened Quick Board draft: ${d.title}`);
        } else {
          app.wb.draftId = d.id;
          app.wb.offense = d.payload?.offense || app.wb.offense;
          app.wb.defense = d.payload?.defense || app.wb.defense;
          app.wb.ballHolder = d.payload?.ballHolder || "O1";
          app.wb.actions = Array.isArray(d.payload?.actions) ? d.payload.actions : [];
          app.wb.stepCount = Math.max(1, Number(d.payload?.stepCount) || 1);
          app.wb.beat = 1;
          app.wb.rosterMap = d.payload?.rosterMap || {};
          app.wb.showRoster = Boolean(d.payload?.showRoster);
          if ($("wbTitleInput")) $("wbTitleInput").value = d.title || "Untitled Play";
          if ($("wbTimelineScrubber")) $("wbTimelineScrubber").value = "0";
          renderWbSteps();
          renderWbRosterSlots();
          renderWbCanvas();
          loadCoachDrafts();
          toast(`Opened draft: ${d.title}`);
        }
      }));
      box.querySelectorAll("[data-del-draft]").forEach(btn => btn.addEventListener("click", async () => {
        const id = btn.getAttribute("data-del-draft");
        await fetch(`/api/coach/drafts/${encodeURIComponent(id)}`, { method: "DELETE" });
        loadCoachDrafts();
      }));
    } catch (_) {}
  }

  $("wbNewDraftBtn")?.addEventListener("click", () => {
    app.wb.draftId = `wb-${Date.now()}`;
    if ($("wbTitleInput")) $("wbTitleInput").value = "New Play Draft";
    loadWbPreset($("wbPresetSelect")?.value || "4-2");
    app.wb.actions = [];
    app.wb.stepCount = 1;
    app.wb.beat = 1;
    if ($("wbTimelineScrubber")) $("wbTimelineScrubber").value = "0";
    renderWbSteps();
    renderWbCanvas();
    toast("Started a new auto-saved draft.");
  });
  setTimeout(loadCoachDrafts, 600);

  function restoreWbDraft() {
    try {
      const raw = localStorage.getItem("gwpiq_wb_draft_v1");
      if (!raw) return false;
      const d = JSON.parse(raw);
      if (Array.isArray(d.offense) && d.offense.length) {
        app.wb.offense = d.offense;
        app.wb.defense = d.defense || [];
        app.wb.ballHolder = d.ballHolder || "O1";
        app.wb.actions = Array.isArray(d.actions) ? d.actions : [];
        app.wb.stepCount = Math.max(1, Number(d.stepCount) || 1);
        app.wb.beat = Math.min(app.wb.stepCount, Math.max(1, Number(d.beat) || 1));
        if (d.rosterMap) app.wb.rosterMap = d.rosterMap;
        if (typeof d.showRoster === "boolean") app.wb.showRoster = d.showRoster;
        if (d.title && $("wbTitleInput")) $("wbTitleInput").value = d.title;
        return true;
      }
    } catch (_) {}
    return false;
  }

  function computeWbFrameAt(norm01) {
    const totalSteps = Math.max(1, app.wb.stepCount || 1, ...app.wb.actions.map(a => a.beat || 1));
    const clamped = Math.max(0, Math.min(1, Number(norm01) || 0));
    const scaled = clamped * totalSteps;
    const stepIdx = Math.min(totalSteps - 1, Math.floor(scaled)); // 0-based
    const curStepNum = stepIdx + 1;
    const lt = scaled >= totalSteps ? 1 : (scaled - stepIdx);

    const off = app.wb.offense.map(p => ({ ...p }));
    const def = app.wb.defense.map(p => ({ ...p }));
    let bp = null;
    const activeBranch = app.wb.animBranch === "B";

    const chosen = app.wb.actions.filter(a => {
      if ((a.beat || 1) > curStepNum) return false;
      if (activeBranch) {
        const hasB = app.wb.actions.some(x => x.isOption && x.actorId === a.actorId && x.beat === a.beat && x.kind === a.kind);
        return hasB ? Boolean(a.isOption) : !a.isOption;
      }
      return !a.isOption;
    });

    chosen.forEach(a => {
      const b = a.beat || 1;
      const f = b < curStepNum ? 1 : ease(lt);
      if (a.kind === "move" && a.points?.length >= 2) {
        const p = [...off, ...def].find(x => x.id === a.actorId);
        if (p) {
          const idxF = f * (a.points.length - 1);
          const i0 = Math.min(a.points.length - 2, Math.floor(idxF));
          const segT = idxF - i0;
          p.x = lerp(a.points[i0].x, a.points[i0 + 1].x, segT);
          p.y = lerp(a.points[i0].y, a.points[i0 + 1].y, segT);
        }
      } else if (a.points?.length >= 2) {
        const p0 = a.points[0], p1 = a.points[a.points.length - 1];
        if (b < curStepNum) {
          bp = { x: p1.x, y: p1.y };
        } else if (b === curStepNum && lt > 0) {
          bp = { x: lerp(p0.x, p1.x, f), y: lerp(p0.y, p1.y, f) - (a.passType === "lob" ? Math.sin(f * Math.PI) * 10 : 0) };
        }
      }
    });

    if ($("wbScrubLabel")) {
      $("wbScrubLabel").textContent = `STEP ${Math.min(totalSteps, curStepNum)}.${Math.min(9, Math.floor(lt * 10))}`;
    }
    return { off, def, bp, curStepNum };
  }

  function renderWbSteps() {
    const wrap = $("wbStepsWrap");
    if (!wrap) return;
    const maxUsed = Math.max(app.wb.stepCount || 1, ...app.wb.actions.map(a => a.beat || 1));
    app.wb.stepCount = maxUsed;
    let html = "";
    for (let s = 1; s <= maxUsed; s++) {
      const cnt = app.wb.actions.filter(a => a.beat === s).length;
      const active = app.wb.beat === s ? "active" : "";
      html += `<button type="button" data-step="${s}" class="seg-btn wb-step-btn ${active}" style="min-height:34px;padding:4px 10px;font-size:12px;">Step ${s}${cnt ? ` (${cnt})` : ""}</button>`;
    }
    wrap.innerHTML = html;
    wrap.querySelectorAll(".wb-step-btn").forEach(b => b.addEventListener("click", () => {
      stopWbAnim();
      app.wb.beat = Number(b.getAttribute("data-step"));
      const norm = (app.wb.beat - 1) / Math.max(1, app.wb.stepCount);
      if ($("wbTimelineScrubber")) $("wbTimelineScrubber").value = String(Math.round(norm * 1000));
      renderWbSteps();
      // Jump pool board live to where players & ball are at the start of this step!
      renderWbCanvas(app.wb.beat === 1 ? null : computeWbFrameAt(norm));
      setWbTool(app.wb.tool || "move");
    }));
    autoSaveWbDraft();
  }

  $("wbTimelineScrubber")?.addEventListener("input", (e) => {
    stopWbAnim();
    const norm = Number(e.target.value || 0) / 1000;
    const frame = computeWbFrameAt(norm);
    app.wb.beat = frame.curStepNum;
    document.querySelectorAll(".wb-step-btn").forEach(b => b.classList.toggle("active", Number(b.getAttribute("data-step")) === app.wb.beat));
    renderWbCanvas(norm === 0 ? null : frame);
  });

  $("wbAddStepBtn")?.addEventListener("click", () => {
    pushWbHistory();
    app.wb.stepCount = (app.wb.stepCount || 1) + 1;
    app.wb.beat = app.wb.stepCount;
    const norm = (app.wb.beat - 1) / Math.max(1, app.wb.stepCount);
    if ($("wbTimelineScrubber")) $("wbTimelineScrubber").value = String(Math.round(norm * 1000));
    renderWbSteps();
    renderWbCanvas(computeWbFrameAt(norm));
  });

  $("wbInsertStepBtn")?.addEventListener("click", () => {
    pushWbHistory();
    const after = app.wb.beat || 1;
    app.wb.actions.forEach(a => { if ((a.beat || 1) > after) a.beat = (a.beat || 1) + 1; });
    app.wb.stepCount = (app.wb.stepCount || 1) + 1;
    app.wb.beat = after + 1;
    const norm = (app.wb.beat - 1) / Math.max(1, app.wb.stepCount);
    if ($("wbTimelineScrubber")) $("wbTimelineScrubber").value = String(Math.round(norm * 1000));
    renderWbSteps();
    renderWbCanvas(computeWbFrameAt(norm));
    toast(`Inserted Step ${app.wb.beat}`);
  });

  $("wbDelStepBtn")?.addEventListener("click", () => {
    if ((app.wb.stepCount || 1) <= 1) return toast("Play must have at least 1 step.");
    pushWbHistory();
    const del = app.wb.beat || 1;
    app.wb.actions = app.wb.actions.filter(a => (a.beat || 1) !== del);
    app.wb.actions.forEach(a => { if ((a.beat || 1) > del) a.beat = (a.beat || 1) - 1; });
    app.wb.stepCount = Math.max(1, (app.wb.stepCount || 1) - 1);
    app.wb.beat = Math.min(app.wb.stepCount, del);
    const norm = (app.wb.beat - 1) / Math.max(1, app.wb.stepCount);
    if ($("wbTimelineScrubber")) $("wbTimelineScrubber").value = String(Math.round(norm * 1000));
    renderWbSteps();
    renderWbCanvas(app.wb.beat === 1 ? null : computeWbFrameAt(norm));
    toast(`Removed Step ${del}`);
  });

  $("wbTitleInput")?.addEventListener("input", autoSaveWbDraft);
  restoreWbDraft();
  renderWbSteps();

  // Keyboard Undo/Redo shortcuts (Cmd+Z / Ctrl+Z, Cmd+Shift+Z / Ctrl+Y)
  document.addEventListener("keydown", (e) => {
    if (app.view !== "coach") return;
    if (e.target && ["INPUT", "TEXTAREA", "SELECT"].includes(e.target.tagName)) return;
    const mod = e.metaKey || e.ctrlKey;
    if (!mod) return;
    if (e.key.toLowerCase() === "z" && !e.shiftKey) {
      e.preventDefault();
      wbUndo();
    } else if ((e.key.toLowerCase() === "z" && e.shiftKey) || e.key.toLowerCase() === "y") {
      e.preventDefault();
      wbRedo();
    }
  });

  // Floating Pass / Shot Type Popup on Ball Release
  function closePassPopup() { $("wbPassPopup")?.classList.add("hidden"); }
  function openPassPopup(sx, sy, actionObj, isGoal) {
    const pop = $("wbPassPopup");
    const btns = $("wbPassPopupBtns");
    if (!pop || !btns) return;
    $("wbPassPopupTitle").textContent = isGoal ? "Choose Shot Type" : "Choose Pass Type";
    const opts = isGoal
      ? [{ id: "shot", lbl: "Power Shot" }, { id: "skip", lbl: "Skip Shot" }, { id: "lob", lbl: "Lob Shot" }]
      : [{ id: "dry", lbl: "Dry" }, { id: "wet", lbl: "Wet" }, { id: "skip", lbl: "Skip" }, { id: "lob", lbl: "Lob" }];
    btns.innerHTML = opts.map(o => `<button type="button" data-ptype="${o.id}" class="btn-3d sm ghost" style="padding:6px 10px;min-height:36px;">${o.lbl}</button>`).join("");
    btns.querySelectorAll("[data-ptype]").forEach(btn => btn.addEventListener("click", () => {
      actionObj.passType = btn.getAttribute("data-ptype");
      if (isGoal) actionObj.kind = "shot";
      closePassPopup();
      renderWbCanvas();
      toast(`${btn.textContent} set for Step ${actionObj.beat}`);
    }));
    const r = $("wbCanvas").getBoundingClientRect();
    pop.style.left = `${Math.max(10, Math.min(r.width - 190, sx))}px`;
    pop.style.top = `${Math.max(10, Math.min(r.height - 110, sy))}px`;
    pop.classList.remove("hidden");
  }
  document.addEventListener("click", (e) => {
    if (!e.target.closest?.("#wbPassPopup") && !e.target.closest?.("#wbCanvas")) closePassPopup();
  });

  function setWbTool(t) {
    app.wb.tool = t;
    $("wbMoveBtn")?.classList.toggle("active", t === "move");
    $("wbDrawBtn")?.classList.toggle("active", t === "draw");
    $("wbPassBtn")?.classList.toggle("active", t === "pass");
    $("wbOptionBtn")?.classList.toggle("active", t === "option");
    const hints = {
      move: "Drag cap to move · Shift+Drag (or Apple Pencil) to draw path · Drag ball to pass",
      draw: `Draw Swim mode (Step ${app.wb.beat}) · Drag from any cap to draw its swim path`,
      pass: `Pass / Shoot mode (Step ${app.wb.beat}) · Drag from any white cap to a teammate or Cage`,
      option: `Option B mode (Step ${app.wb.beat}) · Draw a dashed secondary read branch from any cap`
    };
    if ($("wbSelChip")) $("wbSelChip").textContent = hints[t] || hints.move;
  }
  $("wbMoveBtn")?.addEventListener("click", () => setWbTool("move"));
  $("wbDrawBtn")?.addEventListener("click", () => setWbTool("draw"));
  $("wbPassBtn")?.addEventListener("click", () => setWbTool("pass"));
  $("wbOptionBtn")?.addEventListener("click", () => setWbTool("option"));
  setWbTool("move");
  $("wbPresetSelect").addEventListener("change", (e) => { pushWbHistory(); loadWbPreset(e.target.value); renderWbSteps(); });
  $("wbUndoBtn").addEventListener("click", wbUndo);
  $("wbRedoBtn")?.addEventListener("click", wbRedo);
  $("wbClearBtn").addEventListener("click", () => { stopWbAnim(); pushWbHistory(); app.wb.actions = []; renderWbSteps(); renderWbCanvas(); });

  let wbHoldMoveTimer = null;
  let wbDownPos = null;
  let wbPendingCap = null;
  let wbDraggedBall = false;

  $("wbCanvas").addEventListener("pointerdown", (e) => {
    if (e.button === 2) return;
    e.preventDefault(); stopWbAnim(); closePassPopup();
    const pt = wbPt(e);
    const hr = e.pointerType === "touch" ? 32 : 24;
    wbDownPos = { sx: pt.sx, sy: pt.sy };
    wbDraggedBall = false;
    clearTimeout(wbHoldMoveTimer);
    clearTimeout(wbLpTimer);

    // 1. Check if grabbing the Ball -> Auto-Pass / Auto-Shot!
    const holder = app.wb.offense.find(p => p.id === app.wb.ballHolder) || app.wb.offense[0];
    if (holder) {
      const bx = pt.padX + ((holder.x + 2.8) / 100) * pt.pw;
      const by = pt.padY + ((holder.y - 2.4) / 68) * pt.ph;
      if (Math.hypot(bx - pt.sx, by - pt.sy) <= (e.pointerType === "touch" ? 28 : 20)) {
        wbDraggedBall = true;
        app.wb.selectedId = holder.id;
        $("wbSelChip").textContent = `Passing from #${holder.num} · Drop on teammate or Cage`;
        app.wb.liveStroke = {
          id: `a-${Date.now()}`, beat: app.wb.beat,
          kind: "pass", actorId: holder.id, toId: null, passType: app.wb.arc || "dry",
          points: [{ x: holder.x, y: holder.y }]
        };
        $("wbCanvas").setPointerCapture?.(e.pointerId);
        renderWbCanvas();
        return;
      }
    }

    // 2. Check if tapping a player cap:
    //    - Mouse/Trackpad: Drag = Move Cap; Shift+Drag = Draw Swim Path; Alt+Shift+Drag = Draw Option B branch
    //    - Apple Pencil (pointerType === "pen"): automatically draws path! Finger drags move caps (or follow active mode button)
    const hit = [...app.wb.offense, ...app.wb.defense].find(p => Math.hypot(pt.padX + (p.x / 100) * pt.pw - pt.sx, pt.padY + (p.y / 68) * pt.ph - pt.sy) <= hr);
    if (!hit) return;
    app.wb.selectedId = hit.id;
    wbPendingCap = hit;

    const forceDraw = e.shiftKey || e.pointerType === "pen";
    if (app.wb.tool === "move" && !forceDraw) {
      pushWbHistory();
      app.wb.dragging = hit;
      $("wbSelChip").textContent = `Moving #${hit.num} · Hold Shift (or Apple Pencil) to draw path`;
      $("wbCanvas").setPointerCapture?.(e.pointerId);
      renderWbCanvas();
      return;
    }

    const isPass = app.wb.tool === "pass" && !hit.id.startsWith("X");
    const alreadyHasPrimary = app.wb.actions.some(a => !a.isOption && a.actorId === hit.id && a.beat === app.wb.beat && a.kind === (isPass ? "pass" : "move"));
    const isOptBranch = app.wb.tool === "option" || e.altKey || alreadyHasPrimary;
    $("wbSelChip").textContent = isOptBranch
      ? `Drawing Option B branch for #${hit.num} · Step ${app.wb.beat}`
      : isPass
        ? `Passing from #${hit.num} · Step ${app.wb.beat}`
        : `Drawing swim path for #${hit.num} · Step ${app.wb.beat}`;
    app.wb.liveStroke = {
      id: `a-${Date.now()}`, beat: app.wb.beat,
      kind: isPass ? (app.wb.arc === "shot" ? "shot" : "pass") : "move",
      actorId: hit.id, toId: null, passType: isPass ? app.wb.arc : null,
      isOption: isOptBranch,
      points: [{ x: hit.x, y: hit.y }]
    };
    $("wbCanvas").setPointerCapture?.(e.pointerId);
    renderWbCanvas();
  });

  $("wbCanvas").addEventListener("pointermove", (e) => {
    if (!app.wb.dragging && !app.wb.liveStroke) return;
    const pt = wbPt(e);
    if (wbDownPos && Math.hypot(pt.sx - wbDownPos.sx, pt.sy - wbDownPos.sy) > 6) {
      clearTimeout(wbHoldMoveTimer);
    }
    clearTimeout(wbLpTimer);
    if (app.wb.dragging) { app.wb.dragging.x = +pt.lx.toFixed(1); app.wb.dragging.y = +pt.ly.toFixed(1); renderWbCanvas(); return; }
    const last = app.wb.liveStroke.points[app.wb.liveStroke.points.length - 1];
    if (Math.hypot(pt.lx - last.x, pt.ly - last.y) >= 1.6) {
      app.wb.liveStroke.points.push({ x: +pt.lx.toFixed(1), y: +pt.ly.toFixed(1) });
      if (app.wb.liveStroke.kind !== "move") {
        let snap = null;
        if (pt.lx >= 36 && pt.lx <= 64 && pt.ly <= 13) snap = { id: "GOAL", x: 50, y: 6.5 };
        else {
          for (const p of app.wb.offense) {
            if (p.id !== app.wb.liveStroke.actorId && Math.hypot(p.x - pt.lx, p.y - pt.ly) <= 13) { snap = p; break; }
          }
        }
        app.wb.snap = snap;
        $("wbSnapChip").classList.toggle("hidden", !snap);
        if (snap) $("wbSnapChip").textContent = snap.id === "GOAL" ? "Snap: Cage" : `Snap: #${snap.num}`;
      }
      renderWbCanvas();
    }
  });

  $("wbCanvas").addEventListener("pointerup", (e) => {
    clearTimeout(wbHoldMoveTimer);
    clearTimeout(wbLpTimer);
    wbPendingCap = null;
    if (app.wb.dragging) { app.wb.dragging = null; autoSaveWbDraft(); renderWbCanvas(); return; }
    if (!app.wb.liveStroke) return;
    const s = app.wb.liveStroke, sn = app.wb.snap;
    const pt = wbPt(e);
    app.wb.liveStroke = null; app.wb.snap = null; $("wbSnapChip").classList.add("hidden");
    if (s.points.length < 2) return renderWbCanvas();
    pushWbHistory();
    if (s.kind === "move") {
      s.points = smoothPts(s.points);
    } else {
      if (sn) {
        s.toId = sn.id;
        if (sn.id === "GOAL") { s.kind = "shot"; s.passType = "shot"; }
        s.points = [s.points[0], { x: sn.x, y: sn.y }];
      }
    }
    app.wb.actions.push(s);
    syncWbBranchToggle();
    renderWbSteps();
    renderWbCanvas();
    // Show quick pass/shot type popup right where the ball was released!
    if (s.kind === "pass" || s.kind === "shot" || wbDraggedBall) {
      openPassPopup(pt.sx, pt.sy, s, s.toId === "GOAL" || s.kind === "shot");
    }
    wbDraggedBall = false;
  });

  app.wb.animBranch = "A";
  function syncWbBranchToggle() {
    const hasOptB = (app.wb.actions || []).some(a => a.isOption);
    const btn = $("wbAnimBranchBtn");
    if (!btn) return;
    btn.classList.toggle("hidden", !hasOptB);
    btn.textContent = `Branch: Opt ${app.wb.animBranch}`;
  }
  $("wbAnimBranchBtn")?.addEventListener("click", () => {
    app.wb.animBranch = app.wb.animBranch === "A" ? "B" : "A";
    syncWbBranchToggle();
    toast(`Animator set to Option ${app.wb.animBranch}`);
  });

  $("wbAnimateBtn").addEventListener("click", () => {
    if (app.wb.playing) { stopWbAnim(); renderWbCanvas(); return; }
    const totalSteps = Math.max(1, app.wb.stepCount || 1, ...app.wb.actions.map(a => a.beat || 1));
    if (!app.wb.actions.length) return toast("Draw a path or pass first!");
    app.wb.playing = true; $("wbAnimateBtn").textContent = "Stop";
    const totalMs = totalSteps * 1200; let t0 = null;
    function tick(now) {
      if (!app.wb.playing) return;
      if (t0 === null) t0 = now;
      const norm = Math.min(1, (now - t0) / totalMs);
      if ($("wbTimelineScrubber")) $("wbTimelineScrubber").value = String(Math.round(norm * 1000));
      const frame = computeWbFrameAt(norm);
      renderWbCanvas(frame);
      if (norm < 1) app.wb.raf = requestAnimationFrame(tick);
      else { stopWbAnim(); }
    }
    app.wb.raf = requestAnimationFrame(tick);
  });

  // Studio Right Inspector Rail Tabs (Setup · AI Builder · Roster) — zero vertical scrolling!
  function setWbRailTab(tab) {
    document.querySelectorAll(".wb-rail-tab").forEach(b => b.classList.toggle("active", b.getAttribute("data-wb-rail") === tab));
    $("wbRailPlay")?.classList.toggle("hidden", tab !== "play");
    $("wbRailAi")?.classList.toggle("hidden", tab !== "ai");
    $("wbRailRoster")?.classList.toggle("hidden", tab !== "roster");
    if (tab === "roster") {
      (app.teams.list?.length ? Promise.resolve() : loadTeams()).then(() => renderWbRosterSlots());
    }
  }
  document.querySelectorAll(".wb-rail-tab").forEach(b => b.addEventListener("click", () => setWbRailTab(b.getAttribute("data-wb-rail"))));

  // Top "Voice / AI Play" button jumps directly to the AI Builder rail tab
  $("wbOpenAiSheetBtn").addEventListener("click", () => setWbRailTab("ai"));
  let rec = null, recOn = false;
  $("wbMicBtn").addEventListener("click", () => {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) return toast("Use Chrome/Safari for voice dictation, or type directly.");
    if (recOn && rec) { rec.stop(); return; }
    rec = new SR(); rec.continuous = true; rec.interimResults = true; rec.lang = "en-US";
    const base = $("wbAiText").value ? $("wbAiText").value.trim() + " " : "";
    recOn = true; $("wbMicBtn").classList.add("mic-live"); $("wbMicLabel").textContent = "Listening...";
    rec.onresult = (ev) => { let t = ""; for (let i = 0; i < ev.results.length; i++) t += ev.results[i][0].transcript; $("wbAiText").value = (base + t).trim(); };
    rec.onend = rec.onerror = () => { recOn = false; $("wbMicBtn").classList.remove("mic-live"); $("wbMicLabel").textContent = "Voice"; };
    rec.start();
  });

  $("wbBuildAiBtn").addEventListener("click", async () => {
    const desc = $("wbAiText").value.trim();
    if (!desc) return toast("Describe or dictate your play first.");
    try {
      const d = await runGemini({
        title: "Building Animated Play",
        sub: "Mapping USA numbering, Beats 1–4 & passes...",
        eta: "Est. ~10–18s",
        targetView: "coach",
        fn: async () => {
          const r = await fetch("/api/coach/text-to-play", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ description: desc }) });
          const j = await r.json();
          if (!r.ok) throw new Error(j.error || `HTTP ${r.status}`);
          return j;
        }
      });
      app.wb.offense = d.offense; app.wb.defense = d.defense; app.wb.ballHolder = d.initialBallHolder || "O1";
      app.wb.actions = d.actions || [];
      $("wbTitleInput").value = d.title || "AI Coach Play";
      $("wbAiOutput").classList.remove("hidden");
      $("wbAiOutput").innerHTML = `<strong>${esc(d.title)}</strong><p style="margin:6px 0 0;color:var(--muted);">${esc(d.coachingNote || "")}</p>`;
      renderWbCanvas();
      toast(`Built "${d.title}"!`);
      setTimeout(() => $("wbAnimateBtn").click(), 250);
    } catch (err) { toast(err.message); }
  });

  $("wbCritiqueAiBtn").addEventListener("click", async () => {
    try {
      const d = await runGemini({
        title: "AI Coach Review",
        sub: "Checking spacing & Beat timing...",
        eta: "Est. ~8–15s",
        targetView: "coach",
        fn: async () => {
          const r = await fetch("/api/coach/review-play", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ title: $("wbTitleInput").value, offense: app.wb.offense, defense: app.wb.defense, actions: app.wb.actions }) });
          const j = await r.json();
          if (!r.ok) throw new Error(j.error || `HTTP ${r.status}`);
          return j;
        }
      });
      $("wbAiOutput").classList.remove("hidden");
      $("wbAiOutput").innerHTML = `<strong>AI Suggestions</strong><ul style="margin:6px 0 0;padding-left:18px;">${(d.suggestions || []).map(s => `<li>${esc(s)}</li>`).join("")}</ul>`;
    } catch (err) { toast(err.message); }
  });

  // Coach Searchable Animated Template Picker
  function renderWbTemplates() {
    const listEl = $("wbTplList");
    if (!listEl) return;
    const q = ($("wbTplSearch")?.value || "").trim().toLowerCase();
    const flt = $("wbTplFilter")?.value || "all";
    const plays = (app.pb.plays || []).filter(p => {
      if (flt === "offense" && p.side === "defense") return false;
      if (flt === "defense" && p.side !== "defense") return false;
      if (!["all", "offense", "defense"].includes(flt) && p.category !== flt) return false;
      if (q && !`${p.teamCallName} ${p.traditionalName} ${p.category} ${p.overallDescription || ""}`.toLowerCase().includes(q)) return false;
      return true;
    });
    listEl.innerHTML = plays.map(p => `
      <button type="button" data-wbtpl="${esc(p.id)}" class="pb-card" style="width:100%;flex:none;">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;margin-bottom:4px;">
          <span class="hud-pill ${p.side === "defense" ? "gold" : "primary"}" style="height:24px;font-size:11px;padding:0 8px;">${esc(p.side === "defense" ? "DEFENSE" : "OFFENSE")}</span>
          <span style="font-size:11px;font-weight:800;color:var(--muted);">${esc(p.category)}</span>
        </div>
        <div style="font-size:14px;font-weight:900;line-height:1.25;">${esc(p.traditionalName)}</div>
      </button>
    `).join("") || `<div style="color:var(--muted);padding:12px;">No templates match that search.</div>`;

    listEl.querySelectorAll("[data-wbtpl]").forEach(btn => btn.addEventListener("click", () => {
      const play = (app.pb.plays || []).find(x => x.id === btn.getAttribute("data-wbtpl"));
      if (!play || !play.steps?.length) return;
      pushWbHistory();
      const s0 = play.steps[0];
      app.wb.offense = (s0.offense || []).map(p => ({ ...p }));
      app.wb.defense = (s0.defense || []).map(p => ({ ...p }));
      app.wb.ballHolder = s0.ballHolder || app.wb.offense[0]?.id || "O1";
      // Convert multi-step playbook frames into editable Whiteboard actions!
      const acts = [];
      for (let i = 1; i < play.steps.length; i++) {
        const prev = play.steps[i - 1], cur = play.steps[i];
        (cur.offense || []).forEach(p => {
          const old = (prev.offense || []).find(x => x.id === p.id);
          if (old && Math.hypot(p.x - old.x, p.y - old.y) >= 2.5) {
            acts.push({ id: `tpl-m-${i}-${p.id}`, beat: i, kind: "move", actorId: p.id, points: [{ x: old.x, y: old.y }, { x: p.x, y: p.y }] });
          }
        });
        (cur.defense || []).forEach(p => {
          const old = (prev.defense || []).find(x => x.id === p.id);
          if (old && Math.hypot(p.x - old.x, p.y - old.y) >= 2.5) {
            acts.push({ id: `tpl-d-${i}-${p.id}`, beat: i, kind: "move", actorId: p.id, points: [{ x: old.x, y: old.y }, { x: p.x, y: p.y }] });
          }
        });
        if (cur.passFrom && cur.passTo) {
          const a = (cur.offense || []).find(x => x.id === cur.passFrom) || (prev.offense || []).find(x => x.id === cur.passFrom);
          const b = [...(cur.offense || []), ...(cur.defense || [])].find(x => x.id === cur.passTo);
          if (a && b) acts.push({ id: `tpl-p-${i}`, beat: i, kind: "pass", actorId: cur.passFrom, toId: cur.passTo, passType: "dry", points: [{ x: a.x, y: a.y }, { x: b.x, y: b.y }] });
        }
        if (cur.shotTo) {
          const sh = (cur.offense || []).find(x => x.id === cur.ballHolder);
          if (sh) acts.push({ id: `tpl-s-${i}`, beat: i + 1, kind: "shot", actorId: sh.id, toId: "GOAL", passType: "shot", points: [{ x: sh.x, y: sh.y }, { x: cur.shotTo.x, y: cur.shotTo.y }] });
        }
      }
      app.wb.actions = acts;
      app.wb.stepCount = Math.max(3, ...acts.map(a => a.beat || 1));
      app.wb.beat = 1;
      $("wbTitleInput").value = play.traditionalName;
      $("wbTemplateModal").classList.add("hidden");
      renderWbSteps();
      renderWbRosterSlots();
      renderWbCanvas();
      toast(`Loaded template "${play.traditionalName}" — tweak anything or Animate!`);
    }));
  }

  $("wbOpenTemplateBtn")?.addEventListener("click", async () => {
    if (!app.pb.loaded) await initPlaybook(true);
    renderWbTemplates();
    $("wbTemplateModal").classList.remove("hidden");
  });
  $("wbCloseTemplateBtn")?.addEventListener("click", () => $("wbTemplateModal").classList.add("hidden"));
  $("wbTplSearch")?.addEventListener("input", renderWbTemplates);
  $("wbTplFilter")?.addEventListener("change", renderWbTemplates);

  // AI Step-by-Step Reasoning Review Modal before Saving to Team Playbook
  let wbPendingExplain = null;
  $("wbSavePbBtn").addEventListener("click", async () => {
    const title = $("wbTitleInput").value.trim() || "Coach Play";
    const formation = $("wbPresetSelect").value;
    try {
      const explained = await runGemini({
        title: "Generating Step-by-Step Reasoning",
        sub: "Writing tactical cues for each step & position...",
        eta: "Est. ~4–10s",
        targetView: "coach",
        fn: async () => {
          const r = await fetch("/api/coach/explain-play", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ title, formation, offense: app.wb.offense, defense: app.wb.defense, actions: app.wb.actions })
          });
          return r.json();
        }
      });
      wbPendingExplain = explained;
      $("wbExCallInput").value = title.split(":")[0].trim();
      $("wbExCatInput").value = formation === "4-2" || formation === "3-3-manup" ? "6-on-5" : formation === "counter" ? "counterattack" : "half-court";
      $("wbExOverview").value = explained.overview || "";
      $("wbExWhen").value = explained.whenToUse || "";
      $("wbExBest").value = explained.bestAgainst || "";
      const exSteps = explained.steps || [{ stepNum: 1, title: "Step 1: Setup", description: "Establish spacing." }];
      $("wbExStepsWrap").innerHTML = exSteps.map((s, i) => `
        <div style="padding:10px;border-radius:14px;background:var(--bg);border:1.5px solid var(--border);display:flex;flex-direction:column;gap:6px;">
          <input data-ex-st-title="${i}" type="text" value="${esc(s.title || `Step ${i + 1}`)}" style="width:100%;padding:6px 10px;border-radius:10px;background:var(--surface);border:1px solid var(--border);font-size:14px;font-weight:900;" />
          <textarea data-ex-st-desc="${i}" rows="2" style="width:100%;padding:8px 10px;border-radius:10px;background:var(--surface);border:1px solid var(--border);font-size:13px;">${esc(s.description || "")}</textarea>
        </div>
      `).join("");
      $("wbExplainModal").classList.remove("hidden");
    } catch (err) {
      toast(err.message || "Could not generate steps.");
    }
  });

  $("wbCloseExplainBtn")?.addEventListener("click", () => $("wbExplainModal").classList.add("hidden"));
  $("wbConfirmSavePbBtn")?.addEventListener("click", async () => {
    const title = $("wbTitleInput").value.trim() || "Coach Play";
    const call = $("wbExCallInput").value.trim() || "Team Call";
    const category = $("wbExCatInput").value || "half-court";
    const overview = $("wbExOverview").value.trim();
    const whenToUse = $("wbExWhen").value.trim();
    const bestAgainst = $("wbExBest").value.trim();
    const stepTitles = [...document.querySelectorAll("[data-ex-st-title]")].map(el => el.value.trim());
    const stepDescs = [...document.querySelectorAll("[data-ex-st-desc]")].map(el => el.value.trim());
    const steps = stepTitles.map((t, i) => ({
      title: t || `Step ${i + 1}`,
      description: stepDescs[i] || "",
      ballHolder: app.wb.ballHolder,
      offense: app.wb.offense,
      defense: app.wb.defense
    }));
    const r = await fetch("/api/playbook", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        traditionalName: title,
        teamCallName: call,
        category,
        overallDescription: overview,
        whenToUse,
        bestAgainst,
        steps,
        positionBreakdown: wbPendingExplain?.positionBreakdown || { offense: [], defense: [] }
      })
    });
    if (r.ok) {
      const j = await r.json();
      $("wbExplainModal").classList.add("hidden");
      app.pb.loaded = false;
      app.pb.scope = "all";
      app.pb.activeId = j.play.id;
      switchView("playbook");
      toast(`Published "${call}" with AI step-by-step guide to Team Playbook!`);
    }
  });

  $("wbPublishBtn").addEventListener("click", async () => {
    const demo = await fetch("/api/auth/demo", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ role: "admin" }) }).then(r => r.json());
    if (demo.token) app.token = demo.token;
    const frames = [
      { label: "Setup", ballHolder: app.wb.ballHolder, isShot: false, offense: app.wb.offense, defense: app.wb.defense },
      { label: "Finish", ballHolder: app.wb.actions.find(a => a.toId && a.toId !== "GOAL")?.toId || app.wb.ballHolder, isShot: true, offense: app.wb.offense, defense: app.wb.defense }
    ];
    const r = await fetch("/api/coach/slice-play", { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${app.token}` }, body: JSON.stringify({ playTitle: $("wbTitleInput").value, side: "offense", category: "6-on-5", frames, publish: true }) });
    if (r.ok) { await fetchDrills(); toast("Published to Play!"); switchView("play"); }
  });

  // Coach Sub-Tabs (Quick Grease-Pen Board | Animated Studio | My Teams)
  function switchCoachSub(sub) {
    $("coachQuickPane")?.classList.toggle("hidden", sub !== "quick");
    $("coachWbPane")?.classList.toggle("hidden", sub !== "wb");
    $("coachTeamsPane")?.classList.toggle("hidden", sub !== "teams");
    $("coachTabQuick")?.classList.toggle("active", sub === "quick");
    $("coachTabWb")?.classList.toggle("active", sub === "wb");
    $("coachTabTeams")?.classList.toggle("active", sub === "teams");
    if (sub === "quick") renderQbCanvas();
    else if (sub === "wb") renderWbCanvas();
    else if (sub === "teams") loadTeams();
  }
  $("coachTabQuick")?.addEventListener("click", () => switchCoachSub("quick"));
  $("coachTabWb").addEventListener("click", () => switchCoachSub("wb"));
  $("coachTabTeams").addEventListener("click", () => switchCoachSub("teams"));

  // =========================================================================
  // QUICK GREASE-PEN TIMEOUT WHITEBOARD (1-CLICK SETUPS + FREEHAND -> AI ANIM)
  // =========================================================================
  const qb = {
    preset: "65-42",
    color: "#00d4ff",
    offense: [],
    defense: [],
    strokes: [],
    liveStroke: null,
    draggingCap: null
  };

  function loadQbPreset(key) {
    qb.preset = key;
    qb.strokes = [];
    if (key === "65-42" || key === "56-def") {
      qb.offense = [{id:"O1",num:"1",x:14,y:15},{id:"O2",num:"2",x:38,y:15},{id:"O3",num:"3",x:62,y:15},{id:"O4",num:"4",x:33,y:36},{id:"O5",num:"5",x:66,y:36},{id:"O6",num:"6",x:86,y:15}];
      qb.defense = [{id:"X1",num:"X1",x:22,y:18},{id:"X2",num:"X2",x:39,y:30},{id:"X3",num:"X3",x:63,y:28},{id:"X4",num:"X4",x:80,y:17},{id:"X5",num:"X5",x:49,y:16}];
    } else if (key === "65-33") {
      qb.offense = [{id:"O1",num:"1",x:15,y:17},{id:"O2",num:"2",x:29,y:36},{id:"O3",num:"3",x:50,y:43},{id:"O4",num:"4",x:71,y:36},{id:"O5",num:"5",x:85,y:17},{id:"O6",num:"6",x:50,y:16}];
      qb.defense = [{id:"X1",num:"X1",x:22,y:18},{id:"X2",num:"X2",x:34,y:30},{id:"X3",num:"X3",x:50,y:22},{id:"X4",num:"X4",x:66,y:30},{id:"X5",num:"X5",x:74,y:18}];
    } else if (key === "66") {
      qb.offense = [{id:"O1",num:"1",x:15,y:21},{id:"O2",num:"2",x:28,y:39},{id:"O3",num:"3",x:50,y:46},{id:"O4",num:"4",x:72,y:39},{id:"O5",num:"5",x:85,y:21},{id:"O6",num:"6",x:50,y:17}];
      qb.defense = [{id:"X1",num:"X1",x:21,y:22},{id:"X2",num:"X2",x:32,y:35},{id:"X3",num:"X3",x:50,y:40},{id:"X4",num:"X4",x:68,y:35},{id:"X5",num:"X5",x:79,y:22},{id:"X6",num:"X6",x:50,y:13.5}];
    } else if (key === "76") {
      qb.offense = [{id:"O1",num:"1",x:14,y:16},{id:"O2",num:"2",x:38,y:15},{id:"O3",num:"3",x:62,y:15},{id:"O4",num:"4",x:26,y:37},{id:"O5",num:"5",x:74,y:37},{id:"O6",num:"6",x:86,y:16},{id:"O7",num:"7",x:50,y:44}];
      qb.defense = [{id:"X1",num:"X1",x:22,y:19},{id:"X2",num:"X2",x:35,y:30},{id:"X3",num:"X3",x:50,y:33},{id:"X4",num:"X4",x:65,y:30},{id:"X5",num:"X5",x:78,y:19},{id:"X6",num:"X6",x:50,y:15}];
    } else {
      qb.offense = []; qb.defense = [];
    }
    renderQbCanvas();
  }

  function renderQbCanvas() {
    const c = $("qbCanvas");
    if (!c) return;
    const ctx = c.getContext("2d");
    const { w, h, dpr } = sizeCanvas(c, 0.64);
    const pal = getPoolPalette();
    const geom = drawPoolBase(ctx, w, h, dpr, pal);
    const capR = Math.max(12, Math.min(16, geom.pw * 0.024));
    ctx.save(); ctx.scale(dpr, dpr);

    // Draw GK + caps
    if (qb.preset !== "blank") {
      ctx.beginPath(); ctx.arc(geom.toX(50), geom.toY(8.5), capR * 0.9, 0, Math.PI * 2);
      ctx.fillStyle = pal.gkFill; ctx.fill(); ctx.strokeStyle = pal.gkStroke; ctx.lineWidth = 2; ctx.stroke();
      ctx.fillStyle = "#fff"; ctx.font = "900 11px Nunito, sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillText("GK", geom.toX(50), geom.toY(8.5));
    }
    qb.defense.forEach(p => {
      const cx = geom.toX(p.x), cy = geom.toY(p.y);
      ctx.beginPath(); ctx.arc(cx, cy, capR, 0, Math.PI * 2);
      ctx.fillStyle = pal.defFill; ctx.fill(); ctx.strokeStyle = pal.defStroke; ctx.lineWidth = 2; ctx.stroke();
      ctx.fillStyle = pal.defText; ctx.font = "900 11px Nunito, sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillText(p.num, cx, cy);
    });
    qb.offense.forEach(p => {
      const cx = geom.toX(p.x), cy = geom.toY(p.y);
      ctx.beginPath(); ctx.arc(cx, cy, capR, 0, Math.PI * 2);
      ctx.fillStyle = pal.offFill; ctx.fill(); ctx.strokeStyle = pal.offStroke; ctx.lineWidth = 2.2; ctx.stroke();
      ctx.fillStyle = pal.offText; ctx.font = "900 12px Nunito, sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillText(p.num, cx, cy);
    });

    // Draw all freehand grease-pen strokes with smooth arrows
    const allStrokes = qb.liveStroke ? [...qb.strokes, qb.liveStroke] : qb.strokes;
    allStrokes.forEach(st => {
      if (!st.pts || st.pts.length < 2) return;
      ctx.save();
      ctx.strokeStyle = st.color;
      ctx.lineWidth = 4;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      if (st.color === "#facc15") ctx.setLineDash([8, 6]);
      ctx.beginPath();
      ctx.moveTo(geom.toX(st.pts[0].x), geom.toY(st.pts[0].y));
      for (let i = 1; i < st.pts.length; i++) ctx.lineTo(geom.toX(st.pts[i].x), geom.toY(st.pts[i].y));
      ctx.stroke();
      ctx.setLineDash([]);
      if (st.pts.length >= 3) {
        const a = st.pts[st.pts.length - 2], b = st.pts[st.pts.length - 1];
        drawArrow(ctx, geom.toX(a.x), geom.toY(a.y), geom.toX(b.x), geom.toY(b.y), st.color, false);
      }
      ctx.restore();
    });
    ctx.restore();
  }

  function qbPt(e) {
    const r = $("qbCanvas").getBoundingClientRect();
    const padX = r.width * 0.03, padY = r.height * 0.04, pw = r.width - padX * 2, ph = r.height - padY * 2;
    const sx = e.clientX - r.left, sy = e.clientY - r.top;
    return { sx, sy, lx: Math.max(6, Math.min(94, ((sx - padX) / pw) * 100)), ly: Math.max(5, Math.min(62, ((sy - padY) / ph) * 68)) };
  }

  $("qbCanvas")?.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    const pt = qbPt(e);
    qb.liveStroke = { color: qb.color, pts: [{ x: +pt.lx.toFixed(1), y: +pt.ly.toFixed(1) }] };
    $("qbCanvas").setPointerCapture?.(e.pointerId);
    renderQbCanvas();
  });
  $("qbCanvas")?.addEventListener("pointermove", (e) => {
    if (!qb.liveStroke) return;
    const pt = qbPt(e);
    const last = qb.liveStroke.pts[qb.liveStroke.pts.length - 1];
    if (Math.hypot(pt.lx - last.x, pt.ly - last.y) >= 1.2) {
      qb.liveStroke.pts.push({ x: +pt.lx.toFixed(1), y: +pt.ly.toFixed(1) });
      renderQbCanvas();
    }
  });
  $("qbCanvas")?.addEventListener("pointerup", () => {
    if (!qb.liveStroke) return;
    if (qb.liveStroke.pts.length >= 2) { qb.strokes.push(qb.liveStroke); saveQbDraft(); }
    qb.liveStroke = null;
    renderQbCanvas();
  });

  document.querySelectorAll(".qb-preset-btn").forEach(b => b.addEventListener("click", () => {
    document.querySelectorAll(".qb-preset-btn").forEach(x => x.className = x === b ? "btn-3d sm primary qb-preset-btn" : "btn-3d sm ghost qb-preset-btn");
    loadQbPreset(b.getAttribute("data-qb-preset"));
    saveQbDraft();
  }));
  document.querySelectorAll(".qb-color-btn").forEach(b => b.addEventListener("click", () => {
    qb.color = b.getAttribute("data-qb-color");
    document.querySelectorAll(".qb-color-btn").forEach(x => x.className = x === b ? "btn-3d sm primary qb-color-btn" : "btn-3d sm ghost qb-color-btn");
  }));
  let qbCloudTimer = null;
  qb.draftId = localStorage.getItem("gwpiq_qb_draft_id") || `qb-${Date.now()}`;
  function saveQbDraft() {
    try {
      localStorage.setItem("gwpiq_qb_draft_id", qb.draftId);
      localStorage.setItem("gwpiq_qb_draft_v1", JSON.stringify({ preset: qb.preset, strokes: qb.strokes }));
    } catch (_) {}
    clearTimeout(qbCloudTimer);
    qbCloudTimer = setTimeout(() => {
      fetch("/api/coach/drafts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: qb.draftId,
          type: "quickboard",
          title: `Timeout Sketch (${qb.preset})`,
          payload: { preset: qb.preset, strokes: qb.strokes }
        })
      }).then(() => loadCoachDrafts()).catch(() => {});
    }, 1500);
  }
  try {
    const savedQb = JSON.parse(localStorage.getItem("gwpiq_qb_draft_v1") || "null");
    if (savedQb?.strokes) { qb.preset = savedQb.preset || qb.preset; qb.strokes = savedQb.strokes; }
  } catch (_) {}
  $("qbUndoBtn")?.addEventListener("click", () => { qb.strokes.pop(); saveQbDraft(); renderQbCanvas(); });
  $("qbWipeBtn")?.addEventListener("click", () => { qb.strokes = []; saveQbDraft(); renderQbCanvas(); });

  $("qbConvertAiBtn")?.addEventListener("click", async () => {
    const c = $("qbCanvas");
    if (!c) return;
    const imageBase64 = c.toDataURL("image/png");
    try {
      const converted = await runGemini({
        title: "Converting Grease-Pen Sketch",
        sub: "Gemini Vision is turning your timeout drawing into an animated play...",
        eta: "Est. ~10–18s",
        targetView: "coach",
        fn: async () => {
          const r = await fetch("/api/coach/sketch-to-play", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              imageBase64,
              formation: qb.preset,
              title: `Timeout Play (${qb.preset})`,
              players: [...qb.offense, ...qb.defense]
            })
          });
          const j = await r.json();
          if (!r.ok) throw new Error(j.error || `HTTP ${r.status}`);
          return j;
        }
      });
      pushWbHistory();
      app.wb.offense = converted.offense || qb.offense;
      app.wb.defense = converted.defense || qb.defense;
      app.wb.ballHolder = converted.initialBallHolder || "O1";
      app.wb.actions = converted.actions || [];
      app.wb.stepCount = Math.max(3, ...app.wb.actions.map(a => a.beat || 1));
      $("wbTitleInput").value = converted.title || "Timeout Play";
      switchCoachSub("wb");
      renderWbSteps();
      renderWbCanvas();
      toast(`Converted sketch to "${converted.title}" (${app.wb.actions.length} animated actions)!`);
      setTimeout(() => $("wbAnimateBtn")?.click(), 250);
    } catch (err) {
      toast(err.message || "Could not convert sketch.");
    }
  });

  loadQbPreset("65-42");

  async function loadTeams() {
    try {
      const r = await fetch("/api/coach/teams"); const d = await r.json();
      app.teams.list = d.teams || [];
      if (app.teams.list.length && !app.teams.list.some(t => t.id === app.teams.activeId)) app.teams.activeId = app.teams.list[0].id;
      $("teamTabsWrap").innerHTML = app.teams.list.map(t => `<button type="button" data-tm="${esc(t.id)}" class="btn-3d sm ${t.id === app.teams.activeId ? "primary" : "ghost"}">${esc(t.name)} (${(t.players || []).length})</button>`).join("");
      $("teamTabsWrap").querySelectorAll("[data-tm]").forEach(b => b.addEventListener("click", () => { app.teams.activeId = b.getAttribute("data-tm"); loadTeams(); }));
      const cur = app.teams.list.find(t => t.id === app.teams.activeId);
      if (cur && $("teamJoinCodeVal")) {
        $("teamJoinCodeVal").textContent = cur.joinCode || "LJU-14N";
        $("copyTeamJoinBtn").onclick = () => {
          const link = cur.shareUrl || `https://iq.gowaterpolo.com/?join=${cur.joinCode}`;
          navigator.clipboard?.writeText(link).catch(() => {});
          toast(`Copied Join Link (${cur.joinCode})!`);
        };
      }
      app.teams.sortBy = app.teams.sortBy || "cap";
      const sortedPlayers = [...(cur?.players || [])].sort((a, b) => {
        if (app.teams.sortBy === "first") return String(a.name || "").localeCompare(String(b.name || ""));
        if (app.teams.sortBy === "last") {
          const la = String(a.name || "").trim().split(/\s+/).slice(-1)[0] || "";
          const lb = String(b.name || "").trim().split(/\s+/).slice(-1)[0] || "";
          return la.localeCompare(lb) || String(a.name || "").localeCompare(String(b.name || ""));
        }
        const na = parseInt(a.capNum, 10), nb = parseInt(b.capNum, 10);
        if (Number.isFinite(na) && Number.isFinite(nb) && na !== nb) return na - nb;
        return String(a.capNum || "").localeCompare(String(b.capNum || ""));
      });

      $("teamPlayersList").innerHTML = sortedPlayers.map(p => {
        const avHtml = p.avatarUrl
          ? `<img src="${esc(p.avatarUrl)}" alt="" style="width:38px;height:38px;border-radius:50%;object-fit:cover;border:1.5px solid var(--primary);flex-shrink:0;" />`
          : `<div style="width:38px;height:38px;border-radius:50%;background:var(--surface-2);border:1.5px solid var(--border);display:flex;align-items:center;justify-content:center;font-size:13px;font-weight:900;color:var(--primary);flex-shrink:0;">#${esc(p.capNum)}</div>`;
        return `
        <div data-edit-pl="${esc(p.id)}" style="padding:10px 14px;border-radius:14px;background:var(--bg);border:1.5px solid var(--border);display:flex;align-items:center;gap:12px;cursor:pointer;">
          ${avHtml}
          <span style="min-width:34px;font-size:15px;font-weight:900;color:var(--primary);font-variant-numeric:tabular-nums;">#${esc(p.capNum)}</span>
          <div style="min-width:0;flex:1;">
            <div style="font-size:15px;font-weight:900;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(p.name)}</div>
            <div style="font-size:12px;color:var(--muted);">${esc(p.position)}${p.handedness === "left" ? " · Lefty" : ""} · IQ ${p.iqRating || 1240}</div>
          </div>
          <span style="font-size:14px;font-weight:800;color:var(--primary);min-width:44px;text-align:right;">${p.accuracy != null ? p.accuracy + "%" : "—"}</span>
          <button type="button" data-edit-pl="${esc(p.id)}" class="btn-3d sm ghost" style="min-height:30px;padding:3px 10px;font-size:12px;">Edit</button>
        </div>`;
      }).join("");
      $("teamPlayersList").querySelectorAll("[data-edit-pl]").forEach(el => el.addEventListener("click", (e) => {
        e.stopPropagation();
        const pid = el.getAttribute("data-edit-pl");
        const pl = (cur?.players || []).find(x => x.id === pid);
        if (!pl) return;
        app.teams.editingPlayerId = pid;
        if ($("editPlName")) $("editPlName").value = pl.name || "";
        if ($("editPlCap")) $("editPlCap").value = pl.capNum || "";
        if ($("editPlPos")) $("editPlPos").value = pl.position || "Driver";
        if ($("editPlHand")) $("editPlHand").value = pl.handedness === "left" ? "left" : "right";
        $("editPlayerModal")?.classList.remove("hidden");
      }));
      renderWbRosterSlots();
    } catch (_) {}
  }

  document.querySelectorAll(".roster-sort-btn").forEach(btn => btn.addEventListener("click", () => {
    app.teams.sortBy = btn.getAttribute("data-roster-sort") || "cap";
    document.querySelectorAll(".roster-sort-btn").forEach(b => b.classList.toggle("active", b === btn));
    loadTeams();
  }));

  // ---------- PLAYER SELF-SERVICE PROFILE & PHOTO UPLOAD (PROPER OBJECT STORAGE) ----------
  let myProfile = { name: "Player", capNum: "7", position: "Driver", handedness: "right", avatarUrl: "" };
  function syncTopbarAvatar() {
    const img = $("topbarAvatarImg"), fb = $("topbarAvatarFallback");
    if (myProfile.avatarUrl && img && fb) {
      img.src = myProfile.avatarUrl;
      img.classList.remove("hidden");
      fb.classList.add("hidden");
    }
  }
  async function loadMyProfile() {
    try {
      const r = await fetch("/api/profile");
      const j = await r.json();
      if (j.profile) { myProfile = j.profile; syncTopbarAvatar(); }
    } catch (_) {}
  }
  loadMyProfile();

  $("profileBtn")?.addEventListener("click", async () => {
    await loadMyProfile();
    if ($("profNameInput")) $("profNameInput").value = myProfile.name || "";
    if ($("profCapInput")) $("profCapInput").value = myProfile.capNum || "7";
    if ($("profPosSelect")) $("profPosSelect").value = myProfile.position || "Driver";
    if ($("profHandSelect")) $("profHandSelect").value = myProfile.handedness === "left" ? "left" : "right";
    if ($("profPreviewCap")) $("profPreviewCap").textContent = `#${myProfile.capNum || "7"}`;
    if (myProfile.avatarUrl) {
      $("profPreviewImg").src = myProfile.avatarUrl;
      $("profPreviewImg").classList.remove("hidden");
      $("profPreviewCap").classList.add("hidden");
    } else {
      $("profPreviewImg")?.classList.add("hidden");
      $("profPreviewCap")?.classList.remove("hidden");
    }
    $("profileModal")?.classList.remove("hidden");
  });
  $("profCloseBtn")?.addEventListener("click", () => $("profileModal")?.classList.add("hidden"));

  // Auto-crop & compress uploaded photo to 256x256 JPEG (~18KB) before uploading to /api/media/avatar!
  $("profPhotoInput")?.addEventListener("change", (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = async () => {
        const size = 256;
        const cv = document.createElement("canvas");
        cv.width = size; cv.height = size;
        const ctx = cv.getContext("2d");
        const minSide = Math.min(img.width, img.height);
        const sx = (img.width - minSide) / 2, sy = (img.height - minSide) / 2;
        ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);
        const dataUrl = cv.toDataURL("image/jpeg", 0.82);
        const r = await fetch("/api/media/avatar", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ dataUrl })
        });
        const j = await r.json();
        if (r.ok && j.avatarUrl) {
          myProfile.avatarUrl = j.avatarUrl;
          $("profPreviewImg").src = j.avatarUrl;
          $("profPreviewImg").classList.remove("hidden");
          $("profPreviewCap").classList.add("hidden");
          syncTopbarAvatar();
          toast("Photo uploaded! Click Save Profile to sync to your team roster.");
        } else {
          toast(j.error || "Could not upload photo.");
        }
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });

  $("profSaveBtn")?.addEventListener("click", async () => {
    const r = await fetch("/api/profile", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: $("profNameInput")?.value.trim(),
        capNum: $("profCapInput")?.value.trim(),
        position: $("profPosSelect")?.value,
        handedness: $("profHandSelect")?.value,
        avatarUrl: myProfile.avatarUrl
      })
    });
    const j = await r.json();
    if (r.ok && j.profile) {
      myProfile = j.profile;
      syncTopbarAvatar();
      $("profileModal")?.classList.add("hidden");
      loadTeams();
      toast("Profile saved & synced to roster!");
    }
  });

  $("renameTeamBtn")?.addEventListener("click", async () => {
    const cur = (app.teams.list || []).find(t => t.id === app.teams.activeId);
    if (!cur) return;
    const nextName = prompt("Rename squad:", cur.name);
    if (!nextName || !nextName.trim() || nextName.trim() === cur.name) return;
    const r = await fetch(`/api/coach/teams/${encodeURIComponent(cur.id)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: nextName.trim() })
    });
    if (r.ok) { await loadTeams(); toast(`Renamed to ${nextName.trim()}`); }
  });

  $("editPlCloseBtn")?.addEventListener("click", () => $("editPlayerModal")?.classList.add("hidden"));
  $("editPlSaveBtn")?.addEventListener("click", async () => {
    const tid = app.teams.activeId, pid = app.teams.editingPlayerId;
    if (!tid || !pid) return;
    const r = await fetch(`/api/coach/teams/${encodeURIComponent(tid)}/players/${encodeURIComponent(pid)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: $("editPlName")?.value.trim(),
        capNum: $("editPlCap")?.value.trim(),
        position: $("editPlPos")?.value,
        handedness: $("editPlHand")?.value
      })
    });
    if (r.ok) {
      $("editPlayerModal")?.classList.add("hidden");
      await loadTeams();
      toast("Player updated!");
    }
  });
  $("editPlDelBtn")?.addEventListener("click", async () => {
    const tid = app.teams.activeId, pid = app.teams.editingPlayerId;
    if (!tid || !pid) return;
    const r = await fetch(`/api/coach/teams/${encodeURIComponent(tid)}/players/${encodeURIComponent(pid)}`, { method: "DELETE" });
    if (r.ok) {
      $("editPlayerModal")?.classList.add("hidden");
      await loadTeams();
      toast("Player removed.");
    }
  });

  // Roster-Linked Whiteboard Controls (Draggable Vertical Bench + Smart Player-Count Warnings)
  function evaluateWbPoolWarnings(announce = false) {
    const offCount = (app.wb.offense || []).length;
    const defCount = (app.wb.defense || []).length;
    const gkAssigned = Boolean(app.wb.rosterMap?.GK);
    const fieldGks = (app.wb.offense || []).filter(c => /goal/i.test(app.wb.rosterMap?.[c.id]?.position || ""));
    const seenIds = new Map();
    let hasDuplicate = false;
    Object.values(app.wb.rosterMap || {}).forEach(pl => {
      if (!pl) return;
      const key = pl.id || pl.name;
      if (seenIds.has(key)) hasDuplicate = true;
      else seenIds.set(key, true);
    });

    if ($("wbPoolCounts")) {
      $("wbPoolCounts").textContent = `${offCount} OFF · ${defCount} DEF · ${gkAssigned ? "GK Set" : "GK"}`;
    }

    const msgs = [];
    let severity = "ok";
    let pillLabel = "Legal";

    if (offCount >= 8) {
      severity = "alert";
      pillLabel = "Over Limit";
      msgs.push(`${offCount} offensive field players in pool exceeds legal water polo rules (max 6 field + GK, or 7 field in 7-on-6). Allowed for drills.`);
    } else if (offCount === 7) {
      severity = "warn";
      pillLabel = "7-on-6";
      msgs.push(gkAssigned
        ? "7 offensive field players plus a goalkeeper assigned — in 7-on-6 empty net the goalkeeper must be pulled."
        : "7 offensive field players in pool — 7-on-6 empty-net setup (ensure goalkeeper is pulled).");
    } else if (offCount > 0 && offCount <= 4) {
      severity = "warn";
      pillLabel = "Short-Handed";
      msgs.push(`Only ${offCount} offensive players in pool (short-handed or partial-court drill).`);
    }

    if (defCount >= 7) {
      severity = "alert";
      pillLabel = "Over Limit";
      msgs.push(`${defCount} defenders in pool exceeds 6 legal field defenders.`);
    }

    if (fieldGks.length) {
      if (severity === "ok") { severity = "warn"; pillLabel = "GK Out"; }
      const gkList = fieldGks.map(c => `#${app.wb.rosterMap[c.id].capNum || "?"}`).join(", ");
      msgs.push(`Goalkeeper ${gkList} is in a field spot (drop onto GK cage cap to assign in goal).`);
    }

    if (hasDuplicate) {
      if (severity === "ok") { severity = "warn"; pillLabel = "Duplicate"; }
      msgs.push("A player is assigned to multiple caps in the pool.");
    }

    const pill = $("wbPoolStatusPill");
    if (pill) {
      pill.textContent = pillLabel;
      pill.className = `wb-count-pill ${severity}`;
    }

    const warnEl = $("wbRosterWarn");
    if (warnEl) {
      if (msgs.length) {
        warnEl.className = `wb-roster-warn ${severity}`;
        warnEl.innerHTML = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" style="flex-shrink:0;margin-top:1px;"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg><span>${esc(msgs.join(" "))}</span>`;
      } else {
        warnEl.className = "wb-roster-warn hidden";
        warnEl.innerHTML = "";
      }
    }

    if (announce && msgs.length) toast(msgs[0]);
  }

  function findRosterSpotForPlayer(player) {
    if (!player) return null;
    const targetKey = player.id || player.name;
    for (const [spot, rp] of Object.entries(app.wb.rosterMap || {})) {
      if (rp && (rp.id || rp.name) === targetKey) return spot;
    }
    return null;
  }

  function nextOffenseCapSpec() {
    const usedNums = new Set((app.wb.offense || []).map(c => Number(c.num)).filter(Number.isFinite));
    const usedIds = new Set((app.wb.offense || []).map(c => c.id));
    let n = 1;
    while (usedNums.has(n) || usedIds.has(`O${n}`)) n++;
    return { id: `O${n}`, num: String(n) };
  }

  function findWbDropTargetCap(pt) {
    const gkDist = Math.hypot(pt.padX + 0.5 * pt.pw - pt.sx, pt.padY + (8.5 / 68) * pt.ph - pt.sy);
    if (gkDist <= 26) return { id: "GK" };
    return (app.wb.offense || []).find(p => Math.hypot(pt.padX + (p.x / 100) * pt.pw - pt.sx, pt.padY + (p.y / 68) * pt.ph - pt.sy) <= 28) || null;
  }

  function removeWbCap(capId) {
    if (!capId) return;
    pushWbHistory();
    if (capId === "GK") {
      if (app.wb.rosterMap) delete app.wb.rosterMap.GK;
    } else {
      app.wb.offense = (app.wb.offense || []).filter(p => p.id !== capId);
      app.wb.defense = (app.wb.defense || []).filter(p => p.id !== capId);
      if (app.wb.rosterMap) delete app.wb.rosterMap[capId];
      app.wb.actions = (app.wb.actions || []).filter(a => a.actorId !== capId && a.toId !== capId);
      if (app.wb.ballHolder === capId) app.wb.ballHolder = app.wb.offense[0]?.id || null;
      if (app.wb.selectedId === capId) app.wb.selectedId = null;
    }
    renderWbSteps();
    renderWbRosterSlots();
    renderWbCanvas();
    evaluateWbPoolWarnings(true);
    autoSaveWbDraft();
  }

  function dropRosterPlayerAt(player, pt) {
    if (!player || !pt) return;
    const hit = findWbDropTargetCap(pt);
    pushWbHistory();
    if (!app.wb.rosterMap) app.wb.rosterMap = {};
    app.wb.showRoster = true;
    if ($("wbRosterToggleBtn")) {
      $("wbRosterToggleBtn").textContent = "Names: ON";
      $("wbRosterToggleBtn").className = "btn-3d sm primary";
    }
    const prevSpot = findRosterSpotForPlayer(player);
    const first = String(player.name || "Player").split(" ")[0];
    const capLbl = `#${player.capNum || player.cap || "?"}`;

    if (hit && hit.id === "GK") {
      if (prevSpot && prevSpot !== "GK") delete app.wb.rosterMap[prevSpot];
      app.wb.rosterMap.GK = player;
      toast(`Assigned ${capLbl} ${first} to GK`);
    } else if (hit) {
      if (prevSpot && prevSpot !== hit.id) {
        if (app.wb.rosterMap[hit.id]) app.wb.rosterMap[prevSpot] = app.wb.rosterMap[hit.id];
        else delete app.wb.rosterMap[prevSpot];
      }
      app.wb.rosterMap[hit.id] = player;
      toast(`Assigned ${capLbl} ${first} to Spot #${hit.num}`);
    } else if (prevSpot && prevSpot !== "GK") {
      const existingCap = (app.wb.offense || []).find(p => p.id === prevSpot);
      if (existingCap) {
        existingCap.x = +pt.lx.toFixed(1);
        existingCap.y = +pt.ly.toFixed(1);
        toast(`Moved ${capLbl} ${first} in pool`);
      } else {
        const spec = nextOffenseCapSpec();
        app.wb.offense.push({ id: spec.id, num: spec.num, x: +pt.lx.toFixed(1), y: +pt.ly.toFixed(1) });
        delete app.wb.rosterMap[prevSpot];
        app.wb.rosterMap[spec.id] = player;
      }
    } else {
      if (prevSpot === "GK") delete app.wb.rosterMap.GK;
      const spec = nextOffenseCapSpec();
      app.wb.offense.push({ id: spec.id, num: spec.num, x: +pt.lx.toFixed(1), y: +pt.ly.toFixed(1) });
      app.wb.rosterMap[spec.id] = player;
      toast(`Added ${capLbl} ${first} (#${spec.num}) to pool`);
    }

    app.wb.dropPreview = null;
    renderWbRosterSlots();
    renderWbCanvas();
    evaluateWbPoolWarnings(true);
    autoSaveWbDraft();
  }

  function quickAddRosterPlayer(player) {
    if (!player) return;
    if (/goal/i.test(player.position || "") && !app.wb.rosterMap?.GK) {
      pushWbHistory();
      if (!app.wb.rosterMap) app.wb.rosterMap = {};
      const prevSpot = findRosterSpotForPlayer(player);
      if (prevSpot) delete app.wb.rosterMap[prevSpot];
      app.wb.rosterMap.GK = player;
      app.wb.showRoster = true;
      if ($("wbRosterToggleBtn")) {
        $("wbRosterToggleBtn").textContent = "Names: ON";
        $("wbRosterToggleBtn").className = "btn-3d sm primary";
      }
      renderWbRosterSlots();
      renderWbCanvas();
      evaluateWbPoolWarnings(true);
      autoSaveWbDraft();
      toast(`Assigned #${player.capNum || "1"} to GK`);
      return;
    }

    const openCap = (app.wb.offense || []).find(c => !app.wb.rosterMap?.[c.id]);
    const c = $("wbCanvas");
    const r = c ? c.getBoundingClientRect() : { left: 0, top: 0, width: 600, height: 400 };
    if (openCap) {
      const padX = r.width * 0.03, padY = r.height * 0.04, pw = r.width - padX * 2, ph = r.height - padY * 2;
      dropRosterPlayerAt(player, {
        sx: padX + (openCap.x / 100) * pw,
        sy: padY + (openCap.y / 68) * ph,
        lx: openCap.x,
        ly: openCap.y,
        padX, padY, pw, ph
      });
      return;
    }
    const extraCount = Math.max(0, (app.wb.offense || []).length - 6);
    const lx = Math.max(15, Math.min(85, 50 + ((extraCount % 3) - 1) * 14));
    const ly = Math.max(18, Math.min(54, 34 + Math.floor(extraCount / 3) * 8));
    const padX = r.width * 0.03, padY = r.height * 0.04, pw = r.width - padX * 2, ph = r.height - padY * 2;
    dropRosterPlayerAt(player, {
      sx: padX + (lx / 100) * pw,
      sy: padY + (ly / 68) * ph,
      lx, ly, padX, padY, pw, ph
    });
  }

  function autoFillWbRoster() {
    const curTeam = (app.teams.list || []).find(t => t.id === app.teams.activeId) || app.teams.list?.[0];
    const pls = (curTeam?.players || []).filter(p => !/goal/i.test(p.position || ""));
    if (!pls.length) return toast("Add players to My Teams first (or share your Join Code)!");
    const map = {};
    const used = new Set();
    const pick = (pred) => {
      const found = pls.find(p => !used.has(p.id) && pred(p));
      if (found) used.add(found.id);
      return found;
    };
    const center = pick(p => /center|set|2m/i.test(p.position || ""));
    if (center) map.O6 = center;
    const lefty = pick(p => p.handedness === "left" || /left/i.test(p.position || ""));
    if (lefty) map.O4 = lefty;
    (app.wb.offense || []).slice(0, 6).forEach(cap => {
      if (!map[cap.id]) {
        const next = pick(() => true);
        if (next) map[cap.id] = next;
      }
    });
    const gk = (curTeam?.players || []).find(p => /goal/i.test(p.position || ""));
    if (gk) map.GK = gk;
    app.wb.rosterMap = map;
    app.wb.showRoster = true;
    if ($("wbRosterToggleBtn")) {
      $("wbRosterToggleBtn").textContent = "Names: ON";
      $("wbRosterToggleBtn").className = "btn-3d sm primary";
    }
    if ($("wbRosterSummary")) {
      $("wbRosterSummary").textContent = `Showing ${curTeam.name} — drag players onto caps or open water.`;
    }
    renderWbRosterSlots();
    renderWbCanvas();
    evaluateWbPoolWarnings(false);
    autoSaveWbDraft();
  }

  let wbTouchDrag = null;
  function clearWbTouchDrag() {
    if (wbTouchDrag?.timer) clearTimeout(wbTouchDrag.timer);
    if (wbTouchDrag?.ghost) wbTouchDrag.ghost.remove();
    if (wbTouchDrag?.rowEl) wbTouchDrag.rowEl.classList.remove("dragging");
    wbTouchDrag = null;
    app.wb.draggingRosterPlayer = null;
    app.wb.dropPreview = null;
    $("wbCanvas")?.parentElement?.classList.remove("drop-active");
  }

  function renderWbRosterSlots() {
    const teamSel = $("wbTeamSelect");
    const bench = $("wbRosterBench");
    const teams = app.teams.list || [];
    if (teamSel && teams.length) {
      teamSel.innerHTML = teams.map(t => `<option value="${esc(t.id)}" ${t.id === app.teams.activeId ? "selected" : ""}>${esc(t.name)}</option>`).join("");
    }
    if ($("wbRosterToggleBtn")) {
      $("wbRosterToggleBtn").textContent = `Names: ${app.wb.showRoster ? "ON" : "OFF"}`;
      $("wbRosterToggleBtn").className = app.wb.showRoster ? "btn-3d sm primary" : "btn-3d sm ghost";
    }
    evaluateWbPoolWarnings(false);

    if (!bench) return;
    const curTeam = teams.find(t => t.id === app.teams.activeId) || teams[0];
    const rawPlayers = curTeam?.players || [];
    if (!rawPlayers.length) {
      bench.innerHTML = `<div style="font-size:12px;color:var(--muted);padding:10px 4px;">No players on this squad yet. Add players in My Teams to drag them into the pool.</div>`;
      return;
    }

    const sorted = [...rawPlayers].sort((a, b) => {
      const na = parseInt(a.capNum || a.cap, 10), nb = parseInt(b.capNum || b.cap, 10);
      if (Number.isFinite(na) && Number.isFinite(nb) && na !== nb) return na - nb;
      return String(a.name || "").localeCompare(String(b.name || ""));
    });

    bench.innerHTML = sorted.map((pl, idx) => {
      const pid = pl.id || pl.name || `p-${idx}`;
      const spotId = findRosterSpotForPlayer(pl);
      const capObj = spotId && spotId !== "GK" ? (app.wb.offense || []).find(c => c.id === spotId) : null;
      const inPool = spotId === "GK" || Boolean(capObj);
      const spotText = spotId === "GK" ? "GK" : (capObj ? `Spot #${capObj.num}` : "");
      const capNum = pl.capNum || pl.cap || "?";
      const avHtml = pl.avatarUrl
        ? `<img src="${esc(pl.avatarUrl)}" alt="" />`
        : `#${esc(capNum)}`;
      const meta = `${esc(pl.position || "Player")}${pl.handedness === "left" ? " · Lefty" : ""}`;
      return `
        <div class="wb-bench-row ${inPool ? "in-pool" : ""}" draggable="true" data-bench-idx="${idx}">
          <span class="wb-bench-grip" title="Drag into pool">
            <svg width="12" height="14" viewBox="0 0 12 14" fill="currentColor"><circle cx="3" cy="2.5" r="1.2"/><circle cx="9" cy="2.5" r="1.2"/><circle cx="3" cy="7" r="1.2"/><circle cx="9" cy="7" r="1.2"/><circle cx="3" cy="11.5" r="1.2"/><circle cx="9" cy="11.5" r="1.2"/></svg>
          </span>
          <div class="wb-bench-avatar">${avHtml}</div>
          <div class="wb-bench-info">
            <div class="wb-bench-name">#${esc(capNum)} ${esc(pl.name)}</div>
            <div class="wb-bench-sub">${meta}</div>
          </div>
          ${inPool
            ? `<span class="wb-bench-spot">${esc(spotText)}</span><button type="button" class="wb-bench-act remove" data-bench-remove="${esc(spotId)}" title="Remove from pool">&times;</button>`
            : `<button type="button" class="wb-bench-act" data-bench-add="${idx}" title="Add to pool">+</button>`}
        </div>
      `;
    }).join("");

    bench.querySelectorAll("[data-bench-add]").forEach(btn => btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const pl = sorted[Number(btn.getAttribute("data-bench-add"))];
      if (pl) quickAddRosterPlayer(pl);
    }));

    bench.querySelectorAll("[data-bench-remove]").forEach(btn => btn.addEventListener("click", (e) => {
      e.stopPropagation();
      removeWbCap(btn.getAttribute("data-bench-remove"));
    }));

    bench.querySelectorAll(".wb-bench-row").forEach(row => {
      const pl = sorted[Number(row.getAttribute("data-bench-idx"))];
      if (!pl) return;

      row.addEventListener("dragstart", (e) => {
        app.wb.draggingRosterPlayer = pl;
        row.classList.add("dragging");
        if (e.dataTransfer) {
          e.dataTransfer.effectAllowed = "copyMove";
          e.dataTransfer.setData("text/plain", String(pl.id || pl.name || "player"));
        }
      });

      row.addEventListener("dragend", () => {
        row.classList.remove("dragging");
        app.wb.draggingRosterPlayer = null;
        app.wb.dropPreview = null;
        $("wbCanvas")?.parentElement?.classList.remove("drop-active");
        renderWbCanvas();
      });

      row.addEventListener("touchstart", (e) => {
        if (e.target.closest(".wb-bench-act") || e.touches.length !== 1) return;
        const t = e.touches[0];
        clearWbTouchDrag();
        const startedOnGrip = Boolean(e.target.closest(".wb-bench-grip"));
        const state = {
          player: pl,
          rowEl: row,
          startX: t.clientX,
          startY: t.clientY,
          active: startedOnGrip,
          ghost: null,
          timer: null
        };
        if (startedOnGrip) {
          row.classList.add("dragging");
          const g = document.createElement("div");
          g.className = "wb-touch-ghost";
          g.textContent = `#${pl.capNum || pl.cap || "?"} ${String(pl.name || "").split(" ")[0]}`;
          g.style.left = `${t.clientX}px`;
          g.style.top = `${t.clientY}px`;
          document.body.appendChild(g);
          state.ghost = g;
        } else {
          state.timer = setTimeout(() => {
            if (!wbTouchDrag || wbTouchDrag !== state) return;
            state.active = true;
            row.classList.add("dragging");
            const g = document.createElement("div");
            g.className = "wb-touch-ghost";
            g.textContent = `#${pl.capNum || pl.cap || "?"} ${String(pl.name || "").split(" ")[0]}`;
            g.style.left = `${state.startX}px`;
            g.style.top = `${state.startY}px`;
            document.body.appendChild(g);
            state.ghost = g;
          }, 190);
        }
        wbTouchDrag = state;
      }, { passive: true });

      row.addEventListener("touchmove", (e) => {
        if (!wbTouchDrag || wbTouchDrag.rowEl !== row || !e.touches.length) return;
        const t = e.touches[0];
        const dx = t.clientX - wbTouchDrag.startX;
        const dy = t.clientY - wbTouchDrag.startY;
        if (!wbTouchDrag.active) {
          if (Math.abs(dy) > 10 && Math.abs(dy) >= Math.abs(dx)) {
            clearWbTouchDrag();
            return;
          }
          if (dx < -14 && Math.abs(dx) > Math.abs(dy)) {
            if (wbTouchDrag.timer) clearTimeout(wbTouchDrag.timer);
            wbTouchDrag.active = true;
            row.classList.add("dragging");
            const g = document.createElement("div");
            g.className = "wb-touch-ghost";
            g.textContent = `#${pl.capNum || pl.cap || "?"} ${String(pl.name || "").split(" ")[0]}`;
            document.body.appendChild(g);
            wbTouchDrag.ghost = g;
          } else {
            return;
          }
        }
        e.preventDefault();
        if (wbTouchDrag.ghost) {
          wbTouchDrag.ghost.style.left = `${t.clientX}px`;
          wbTouchDrag.ghost.style.top = `${t.clientY}px`;
        }
        const cv = $("wbCanvas");
        if (!cv) return;
        const r = cv.getBoundingClientRect();
        const over = t.clientX >= r.left && t.clientX <= r.right && t.clientY >= r.top && t.clientY <= r.bottom;
        cv.parentElement?.classList.toggle("drop-active", over);
        if (over) {
          const pt = wbPt({ clientX: t.clientX, clientY: t.clientY });
          const target = findWbDropTargetCap(pt);
          app.wb.dropPreview = { lx: pt.lx, ly: pt.ly, targetCapId: target?.id || null, player: wbTouchDrag.player };
        } else {
          app.wb.dropPreview = null;
        }
        renderWbCanvas();
      }, { passive: false });

      row.addEventListener("touchend", (e) => {
        if (!wbTouchDrag || wbTouchDrag.rowEl !== row) return;
        const state = wbTouchDrag;
        const wasActive = state.active;
        const t = e.changedTouches?.[0];
        clearWbTouchDrag();
        if (wasActive && t) {
          const cv = $("wbCanvas");
          const r = cv?.getBoundingClientRect();
          if (r && t.clientX >= r.left && t.clientX <= r.right && t.clientY >= r.top && t.clientY <= r.bottom) {
            dropRosterPlayerAt(state.player, wbPt({ clientX: t.clientX, clientY: t.clientY }));
            return;
          }
        }
        renderWbCanvas();
      });

      row.addEventListener("touchcancel", () => {
        clearWbTouchDrag();
        renderWbCanvas();
      });
    });
  }

  let lastDragRenderPos = null;
  $("wbCanvas")?.addEventListener("dragover", (e) => {
    if (!app.wb.draggingRosterPlayer) return;
    e.preventDefault();
    if (e.dataTransfer) e.dataTransfer.dropEffect = "copy";
    $("wbCanvas").parentElement?.classList.add("drop-active");
    const pt = wbPt(e);
    if (lastDragRenderPos && Math.hypot(pt.lx - lastDragRenderPos.lx, pt.ly - lastDragRenderPos.ly) < 0.5) return;
    lastDragRenderPos = { lx: pt.lx, ly: pt.ly };
    const target = findWbDropTargetCap(pt);
    app.wb.dropPreview = { lx: pt.lx, ly: pt.ly, targetCapId: target?.id || null, player: app.wb.draggingRosterPlayer };
    renderWbCanvas();
  });
  $("wbCanvas")?.addEventListener("dragleave", (e) => {
    if (e.relatedTarget && $("wbCanvas").contains(e.relatedTarget)) return;
    app.wb.dropPreview = null;
    lastDragRenderPos = null;
    $("wbCanvas").parentElement?.classList.remove("drop-active");
    renderWbCanvas();
  });
  $("wbCanvas")?.addEventListener("drop", (e) => {
    if (!app.wb.draggingRosterPlayer) return;
    e.preventDefault();
    const pl = app.wb.draggingRosterPlayer;
    app.wb.draggingRosterPlayer = null;
    lastDragRenderPos = null;
    $("wbCanvas").parentElement?.classList.remove("drop-active");
    dropRosterPlayerAt(pl, wbPt(e));
  });

  $("wbTeamSelect")?.addEventListener("change", (e) => {
    app.teams.activeId = e.target.value;
    autoFillWbRoster();
  });

  $("wbRosterToggleBtn")?.addEventListener("click", async () => {
    if (!app.teams.list?.length) await loadTeams();
    if (!app.wb.showRoster && !Object.keys(app.wb.rosterMap || {}).length) {
      autoFillWbRoster();
      return;
    }
    app.wb.showRoster = !app.wb.showRoster;
    renderWbRosterSlots();
    renderWbCanvas();
    autoSaveWbDraft();
  });
  $("wbAutoFillLineupBtn")?.addEventListener("click", async () => {
    if (!app.teams.list?.length) await loadTeams();
    autoFillWbRoster();
    toast("Auto-filled Starting 6 by position & handedness!");
  });
  $("addTeamBtn").addEventListener("click", async () => {
    const name = $("newTeamInput").value.trim(); if (!name) return;
    await fetch("/api/coach/teams", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name }) });
    $("newTeamInput").value = ""; loadTeams(); toast(`Created ${name}`);
  });
  $("addPlayerBtn").addEventListener("click", async () => {
    const name = $("newPlayerName").value.trim(), capNum = $("newPlayerCap").value.trim() || "—";
    if (!name || !app.teams.activeId) return;
    await fetch(`/api/coach/teams/${encodeURIComponent(app.teams.activeId)}/players`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name, capNum, position: "Driver" }) });
    $("newPlayerName").value = ""; $("newPlayerCap").value = ""; loadTeams(); toast(`Added ${name}`);
  });

  // =========================================================================
  // 1-TAP ROLE WELCOME & LIVE SPOTLIGHT WALKTHROUGH (?)
  // =========================================================================
  const TOURS = {
    play: [
      { sel: "#centerPlayBtn", fallback: "#replayPlayBtn", title: "1. Hit PLAY", body: "Watch the quick play buildup before it freezes." },
      { sel: "#poolStage", title: "2. Tap the Open Player or Goal", body: "Tap a cap to pass, or tap the Goal Cage to shoot! Many plays chain 2 moves." },
      { sel: "#openFilterBtn", title: "3. Filter & Track Progress", body: "Filter by 6-on-5, Defense, or Unplayed Only — every play you finish is saved." }
    ],
    playbook: [
      { sel: "#pbCardStrip", title: "1. Team Plays", body: "Scroll through plays with your Coach's Team Call Name and traditional name." },
      { sel: "#pbPlaySeqBtn", title: "2. Step-by-Step Animation", body: "Animate the full play with live coaching narration on every beat." },
      { sel: "#pbTabZone", title: "3. Zone Blocking Lab", body: "Interactive demo showing which arm to raise and how you split the cage with your goalie." }
    ],
    ranks: [
      { sel: "#lbPodium", title: "Team Podium", body: "Compete for Most Correct or Fastest Reads overall or by game situation." }
    ],
    film: [
      { sel: "#analyzeFilmBtn", title: "1-Tap Game Film Analysis", body: "Paste any YouTube match — Gemini builds a synced 2D board AND extracts drills into Play." }
    ],
    coach: [
      { sel: "#wbCanvas", title: "1. Pool-Deck Whiteboard", body: "Drag any cap to draw smooth paths, drag passes to snap to teammates, or right-click / long-press any cap." },
      { sel: "#wbOpenAiSheetBtn", title: "2. Voice or Text-to-Play AI", body: "Speak or type a play sequence and Gemini builds the full animated play on your board." },
      { sel: "#wbSavePbBtn", title: "3. Save to Team Playbook", body: "Push plays straight to your team's Playbook or Publish to Play as quizzes." }
    ]
  };

  const tour = { active: false, view: "play", steps: [], idx: 0 };
  function getTourEl(s) {
    const el = document.querySelector(s.sel) || (s.fallback ? document.querySelector(s.fallback) : null);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return (r.width > 0 && r.height > 0) ? el : null;
  }
  function posTour() {
    if (!tour.active) return;
    const el = getTourEl(tour.steps[tour.idx]);
    if (!el) return closeTour();
    const r = el.getBoundingClientRect(), p = 8;
    const sp = $("tourSpotlight"), pop = $("tourPopover");
    sp.style.top = `${Math.max(4, r.top - p)}px`; sp.style.left = `${Math.max(4, r.left - p)}px`;
    sp.style.width = `${Math.min(window.innerWidth - 8, r.width + p * 2)}px`; sp.style.height = `${Math.min(window.innerHeight - 8, r.height + p * 2)}px`;
    const pw = Math.min(320, window.innerWidth - 24), ph = pop.offsetHeight || 160;
    let top = r.bottom + 14;
    if (top + ph > window.innerHeight - 14) top = Math.max(14, r.top - ph - 14);
    pop.style.top = `${top}px`;
    pop.style.left = `${Math.max(12, Math.min(window.innerWidth - pw - 12, r.left + r.width / 2 - pw / 2))}px`;
  }
  function renderTour() {
    const s = tour.steps[tour.idx];
    const el = getTourEl(s);
    if (!el) return closeTour();
    el.scrollIntoView({ behavior: "smooth", block: "center" });
    $("tourCount").textContent = `${tour.idx + 1} / ${tour.steps.length}`;
    $("tourTitle").textContent = s.title;
    $("tourBody").textContent = s.body;
    $("tourPrev").disabled = tour.idx === 0;
    $("tourNext").textContent = tour.idx === tour.steps.length - 1 ? "Got It" : "Next →";
    posTour(); setTimeout(posTour, 260);
  }
  function startTour(v, force = false) {
    const steps = (TOURS[v] || []).filter(getTourEl);
    if (!steps.length) return;
    tour.active = true; tour.view = v; tour.steps = steps; tour.idx = 0;
    $("tourOverlay").classList.remove("hidden");
    renderTour();
  }
  function closeTour() {
    if (!tour.active) return;
    try { const m = JSON.parse(localStorage.getItem(KEYS.tours) || "{}"); m[tour.view] = true; localStorage.setItem(KEYS.tours, JSON.stringify(m)); } catch (_) {}
    tour.active = false; $("tourOverlay").classList.add("hidden");
  }
  $("tourBtn").addEventListener("click", () => startTour(app.view, true));
  $("tourSkip").addEventListener("click", closeTour);
  $("tourBackdrop").addEventListener("click", closeTour);
  $("tourPrev").addEventListener("click", () => { if (tour.idx > 0) { tour.idx--; renderTour(); } });
  $("tourNext").addEventListener("click", () => { if (tour.idx < tour.steps.length - 1) { tour.idx++; renderTour(); } else closeTour(); });

  $("welcomePlayerBtn").addEventListener("click", () => {
    $("onboardPlayerForm")?.classList.remove("hidden");
    $("onboardCoachForm")?.classList.add("hidden");
    $("welcomePlayerBtn").className = "btn-3d primary";
    $("welcomeCoachBtn").className = "btn-3d ghost";
  });
  $("welcomeCoachBtn").addEventListener("click", () => {
    $("onboardCoachForm")?.classList.remove("hidden");
    $("onboardPlayerForm")?.classList.add("hidden");
    $("welcomeCoachBtn").className = "btn-3d primary";
    $("welcomePlayerBtn").className = "btn-3d ghost";
  });
  $("obPlayerJoinCode")?.addEventListener("input", async (e) => {
    const code = e.target.value.trim().toUpperCase();
    if (code.length < 5) { $("obJoinStatus").textContent = ""; return; }
    try {
      const r = await fetch(`/api/teams/join/${encodeURIComponent(code)}`);
      const j = await r.json();
      $("obJoinStatus").textContent = r.ok ? `Joining: ${j.team.name} (${j.team.playerCount} players)` : j.error;
    } catch (_) {}
  });
  $("obSubmitPlayerBtn")?.addEventListener("click", async () => {
    const name = $("obPlayerName").value.trim() || "Athlete";
    const joinCode = $("obPlayerJoinCode").value.trim().toUpperCase();
    const capNum = $("obPlayerCap").value.trim();
    const position = $("obPlayerPos").value;
    const handedness = $("obPlayerHand").value;
    const r = await fetch("/api/auth/onboard", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ role: "player", name, joinCode, capNum, position, handedness })
    });
    const j = await r.json();
    if (!r.ok) return toast(j.error || "Check your Team Join Code");
    try { localStorage.setItem(KEYS.onboard, "player"); } catch (_) {}
    $("welcomeModal").classList.add("hidden");
    switchView("play");
    toast(`Welcome #${j.profile.capNum} ${name} — added to ${j.team?.name || "Play Arena"}!`);
  });
  $("obSkipPlayerBtn")?.addEventListener("click", () => {
    try { localStorage.setItem(KEYS.onboard, "player"); } catch (_) {}
    $("welcomeModal").classList.add("hidden");
    switchView("play");
  });
  $("obSubmitCoachBtn")?.addEventListener("click", async () => {
    const name = $("obCoachName").value.trim() || "Coach";
    const club = $("obCoachClub").value.trim();
    const teamName = $("obCoachTeam").value.trim() || "Varsity Squad";
    const inviteCode = $("obCoachInvite").value.trim();
    const r = await fetch("/api/auth/onboard", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ role: "coach", name, club, teamName, inviteCode })
    });
    const j = await r.json();
    if (!r.ok) return toast(j.error || "Invalid Coach Invite Code");
    try { localStorage.setItem(KEYS.onboard, "coach"); } catch (_) {}
    $("welcomeModal").classList.add("hidden");
    app.teams.activeId = j.team?.id;
    switchView("coach");
    toast(`Created "${teamName}"! Share Join Code: ${j.team?.joinCode}`);
  });
  $("obSkipCoachBtn")?.addEventListener("click", () => {
    try { localStorage.setItem(KEYS.onboard, "coach"); } catch (_) {}
    $("welcomeModal").classList.add("hidden");
    switchView("coach");
  });
  const urlJoinCode = new URLSearchParams(window.location.search).get("join");
  if (urlJoinCode) {
    $("welcomeModal").classList.remove("hidden");
    $("welcomePlayerBtn").click();
    if ($("obPlayerJoinCode")) {
      $("obPlayerJoinCode").value = urlJoinCode.toUpperCase();
      $("obPlayerJoinCode").dispatchEvent(new Event("input"));
    }
  }

  // Keyboard shortcuts
  document.addEventListener("keydown", (e) => {
    const tag = (e.target?.tagName || "").toLowerCase();
    if (tag === "input" || tag === "textarea" || tag === "select") return;
    if (e.key === "Escape") { closeTour(); $("filterModal").classList.add("hidden"); $("wbCtxMenu").classList.add("hidden"); }
    if (app.view === "play") {
      if (e.key === " ") { e.preventDefault(); startBuildup(); }
      else if (e.key === "ArrowRight") goRelativePlay(1);
      else if (e.key === "ArrowLeft") goRelativePlay(-1);
    }
  });
  window.addEventListener("resize", () => { renderCurrentViewCanvases(); if (tour.active) posTour(); });

  // ---------- BOOT ----------
  async function fetchDrills() {
    const r = await fetch("/api/drills");
    const d = await r.json();
    app.drills = Array.isArray(d.drills) ? d.drills : [];
    return app.drills;
  }

  async function boot() {
    applyTheme(localStorage.getItem(KEYS.theme) || "dark");
    updateSfxUi();
    updateHud();
    loadWbPreset("4-2");
    await fetchDrills();
    const m = getCompletedMap();
    const last = localStorage.getItem(KEYS.lastDrill);
    const resume = (last && app.drills.some(d => d.id === last) && !m[last]?.done)
      ? last
      : (app.drills.find(d => !m[d.id]?.done)?.id || app.drills[0]?.id);
    if (resume) loadPlay(resume);
    if (!localStorage.getItem(KEYS.onboard)) {
      $("welcomeModal").classList.remove("hidden");
    }
  }
  boot();
})();
