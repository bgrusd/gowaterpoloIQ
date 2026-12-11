(() => {
  "use strict";

  const $ = (id) => document.getElementById(id);

  // ---------- STICKY NAV & MOBILE DRAWER ----------
  const topNav = $("topNav");
  window.addEventListener("scroll", () => {
    if (!topNav) return;
    topNav.classList.toggle("scrolled", window.scrollY > 24);
  }, { passive: true });

  const mobileMenuBtn = $("mobileMenuBtn");
  const mobileDrawer = $("mobileDrawer");
  mobileMenuBtn?.addEventListener("click", () => {
    mobileDrawer?.classList.toggle("open");
  });
  document.querySelectorAll(".drawer-link").forEach(a => {
    a.addEventListener("click", () => mobileDrawer?.classList.remove("open"));
  });

  if ($("yearNow")) $("yearNow").textContent = String(new Date().getFullYear());

  // ---------- REAL-TIME ANIMATED POOL CAUSTICS & WATER SHIMMER CANVAS ----------
  (function initHeroCaustics() {
    const canvas = $("heroCausticsCanvas");
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let w = 0, h = 0;
    const drops = Array.from({ length: 34 }, () => ({
      x: Math.random(),
      y: Math.random(),
      r: 1.2 + Math.random() * 2.6,
      vx: (Math.random() - 0.5) * 0.00028,
      vy: -0.00018 - Math.random() * 0.00035,
      alpha: 0.18 + Math.random() * 0.45,
      gold: Math.random() > 0.78
    }));

    function resize() {
      const rect = canvas.parentElement.getBoundingClientRect();
      w = canvas.width = Math.max(320, Math.floor(rect.width * 0.75));
      h = canvas.height = Math.max(240, Math.floor(rect.height * 0.75));
    }
    resize();
    window.addEventListener("resize", resize, { passive: true });

    let t = 0;
    function frame() {
      t += 0.014;
      ctx.clearRect(0, 0, w, h);

      // Soft drifting aquatic caustic ribbons across lower pool water
      for (let i = 0; i < 4; i++) {
        const yBase = h * (0.56 + i * 0.11);
        ctx.beginPath();
        for (let x = 0; x <= w; x += 28) {
          const wave = Math.sin(x * 0.008 + t * (1.1 + i * 0.25) + i * 1.7) * 14
            + Math.cos(x * 0.015 - t * 0.8 + i) * 7;
          if (x === 0) ctx.moveTo(x, yBase + wave);
          else ctx.lineTo(x, yBase + wave);
        }
        ctx.strokeStyle = i % 2 === 0 ? "rgba(0, 212, 255, 0.14)" : "rgba(56, 189, 248, 0.09)";
        ctx.lineWidth = 2.2;
        ctx.stroke();
      }

      // Floating mist / illuminated water droplets catching stadium lights
      for (const d of drops) {
        d.x += d.vx;
        d.y += d.vy;
        if (d.y < -0.05) { d.y = 1.05; d.x = Math.random(); }
        if (d.x < -0.05) d.x = 1.05;
        if (d.x > 1.05) d.x = -0.05;
        const pulse = d.alpha * (0.65 + 0.35 * Math.sin(t * 2.4 + d.x * 12));
        ctx.beginPath();
        ctx.arc(d.x * w, d.y * h, d.r, 0, Math.PI * 2);
        ctx.fillStyle = d.gold ? `rgba(255, 200, 60, ${pulse})` : `rgba(110, 232, 255, ${pulse})`;
        ctx.fill();
      }
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  })();

  // ---------- SCROLL REVEAL + ANIMATED COUNTERS ----------
  const revealEls = document.querySelectorAll(".reveal");
  const io = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (!entry.isIntersecting) return;
      entry.target.classList.add("visible");
      const counter = entry.target.querySelector?.("[data-count]");
      if (counter && !counter.dataset.animated) {
        counter.dataset.animated = "1";
        animateCounter(counter);
      }
      io.unobserve(entry.target);
    });
  }, { threshold: 0.14 });
  revealEls.forEach(el => io.observe(el));

  function animateCounter(el) {
    const target = Number(el.dataset.count || 0);
    const suffix = el.dataset.suffix || "";
    const duration = 900;
    const start = performance.now();
    function tick(now) {
      const p = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - p, 3);
      el.textContent = `${Math.round(target * eased)}${suffix}`;
      if (p < 1) requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);
  }

  // ---------- LIVE PLAYABLE 2D POOL CHALLENGE IN HERO ----------
  const HERO_READS = [
    {
      badge: "LIVE IQ DEMO · READ 1 OF 2",
      clock: "SHOT CLOCK :11",
      title: "6-on-5 Powerplay (4-2): Tap the open teammate!",
      sub: "Ball is at Left Flat (#4). X5 just slid to double-team the left post (#2) — tap any white cap to deliver the pass.",
      carrier: "O4",
      correct: "O3",
      partial: ["O5"],
      offense: [
        { id: "O1", num: "1", x: 14, y: 16 },
        { id: "O2", num: "2", x: 38, y: 16 },
        { id: "O3", num: "3", x: 63, y: 16 },
        { id: "O4", num: "4", x: 33, y: 37 },
        { id: "O5", num: "5", x: 67, y: 37 },
        { id: "O6", num: "6", x: 86, y: 16 }
      ],
      defenseStart: [
        { id: "X1", num: "X1", x: 22, y: 19 },
        { id: "X2", num: "X2", x: 38, y: 29 },
        { id: "X3", num: "X3", x: 61, y: 29 },
        { id: "X4", num: "X4", x: 78, y: 19 },
        { id: "X5", num: "X5", x: 52, y: 16 }
      ],
      defenseShifted: [
        { id: "X1", num: "X1", x: 22, y: 19 },
        { id: "X2", num: "X2", x: 36, y: 31 },
        { id: "X3", num: "X3", x: 56, y: 28 },
        { id: "X4", num: "X4", x: 77, y: 20 },
        { id: "X5", num: "X5", x: 42, y: 16 }
      ],
      winMsg: "+100 XP · ELITE READ! X5 over-shifted onto #2, leaving Right Post (#3) wide open on the back door for a quick catch-and-finish.",
      partialMsg: "+35 XP · SAFE SWING! Swinging to #5 keeps possession moving, but #3 was already open on the weak post right now.",
      wrongMsg: "Defended lane! X5 crashed toward the left side — look across the cage to the weak post (#3) left unguarded."
    },
    {
      badge: "LIVE IQ DEMO · READ 2 OF 2",
      clock: "SHOT CLOCK :14",
      title: "6-on-6 Half-Court: Read the Weak-Side Crash!",
      sub: "Ball swings to Right Flat (#4) as X1 crashes all the way onto 2m Center (#6). Tap the open player to punish the crash.",
      carrier: "O4",
      correct: "O1",
      partial: ["O3"],
      offense: [
        { id: "O1", num: "1", x: 15, y: 20 },
        { id: "O2", num: "2", x: 29, y: 39 },
        { id: "O3", num: "3", x: 50, y: 47 },
        { id: "O4", num: "4", x: 71, y: 39 },
        { id: "O5", num: "5", x: 85, y: 20 },
        { id: "O6", num: "6", x: 50, y: 17 }
      ],
      defenseStart: [
        { id: "X1", num: "X1", x: 22, y: 21 },
        { id: "X2", num: "X2", x: 32, y: 35 },
        { id: "X3", num: "X3", x: 50, y: 41 },
        { id: "X4", num: "X4", x: 69, y: 35 },
        { id: "X5", num: "X5", x: 79, y: 21 },
        { id: "X6", num: "X6", x: 50, y: 13.5 }
      ],
      defenseShifted: [
        { id: "X1", num: "X1", x: 43, y: 18 },
        { id: "X2", num: "X2", x: 34, y: 34 },
        { id: "X3", num: "X3", x: 52, y: 40 },
        { id: "X4", num: "X4", x: 69, y: 36 },
        { id: "X5", num: "X5", x: 80, y: 21 },
        { id: "X6", num: "X6", x: 50, y: 13.5 }
      ],
      winMsg: "+100 XP · LOCKED IN! X1 abandoned Left Wing (#1) to crash 2m — a crisp cross-pool skip gives #1 a wide-open walk-in shot.",
      partialMsg: "+35 XP · SMART RELAY! Swinging through Point (#3) works, though the direct skip to Left Wing (#1) beats X1's recovery.",
      wrongMsg: "Too much traffic there! X1 left Left Wing (#1) completely unmarked on the weak side when crashing into center."
    }
  ];

  let activeReadIdx = 0;
  let demoXP = 0;
  let demoAnswered = false;
  let shiftTimer = null;

  function svgEl(tag, attrs = {}) {
    const el = document.createElementNS("http://www.w3.org/2000/svg", tag);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
    return el;
  }

  function renderHeroRead(idx, animateShift = true) {
    activeReadIdx = idx % HERO_READS.length;
    const read = HERO_READS[activeReadIdx];
    demoAnswered = false;
    if (shiftTimer) clearTimeout(shiftTimer);

    $("demoBadge").textContent = read.badge;
    $("demoClock").textContent = read.clock;
    $("demoPromptTitle").textContent = read.title;
    $("demoPromptSub").textContent = read.sub;
    const fb = $("demoFeedback");
    fb.className = "demo-feedback";
    fb.textContent = "";

    const playersLayer = $("demoPlayersLayer");
    const arrowsLayer = $("demoArrowsLayer");
    const ballLayer = $("demoBallLayer");
    playersLayer.innerHTML = "";
    arrowsLayer.innerHTML = "";
    ballLayer.innerHTML = "";

    // Goalkeeper
    const gkG = svgEl("g");
    gkG.appendChild(svgEl("circle", { cx: 50, cy: 10, r: 2.9, fill: "#ef4444", stroke: "#ffffff", "stroke-width": 0.7 }));
    const gkT = svgEl("text", { x: 50, y: 11.1, fill: "#fff", "font-size": 2.4, "font-weight": 900, "text-anchor": "middle" });
    gkT.textContent = "GK";
    gkG.appendChild(gkT);
    playersLayer.appendChild(gkG);

    // Defense caps (start at defenseStart, smoothly animate to defenseShifted)
    const defNodes = read.defenseStart.map((d) => {
      const g = svgEl("g", { style: "transition: transform 0.85s cubic-bezier(.22,1,.36,1);" });
      g.style.transform = `translate(${d.x}px, ${d.y}px)`;
      g.appendChild(svgEl("circle", { cx: 0, cy: 0, r: 3.1, fill: "#1d4ed8", stroke: "#93c5fd", "stroke-width": 0.7 }));
      const t = svgEl("text", { x: 0, y: 1.05, fill: "#e0f2fe", "font-size": 2.35, "font-weight": 800, "text-anchor": "middle" });
      t.textContent = d.num;
      g.appendChild(t);
      playersLayer.appendChild(g);
      return { id: d.id, g };
    });

    // Offense caps (clickable!)
    read.offense.forEach((o) => {
      const g = svgEl("g", { class: "cap-node", transform: `translate(${o.x}, ${o.y})` });
      if (o.id !== read.carrier) {
        g.appendChild(svgEl("circle", { class: "cap-pulse", cx: 0, cy: 0, r: 4.1, fill: "none", stroke: "#00d4ff", "stroke-width": 0.55 }));
      }
      g.appendChild(svgEl("circle", {
        class: "cap-ring",
        cx: 0, cy: 0, r: 3.4,
        fill: "#ffffff",
        stroke: o.id === read.carrier ? "#ffb800" : "#0ea5e9",
        "stroke-width": o.id === read.carrier ? 1.1 : 0.85
      }));
      const t = svgEl("text", { x: 0, y: 1.15, fill: "#041122", "font-size": 3.0, "font-weight": 900, "text-anchor": "middle" });
      t.textContent = o.num;
      g.appendChild(t);
      g.addEventListener("click", () => handleHeroCapTap(o, read));
      playersLayer.appendChild(g);
    });

    // Ball on carrier
    const carrier = read.offense.find(p => p.id === read.carrier) || read.offense[0];
    const ballG = svgEl("g", { id: "heroBallNode", style: "transition: transform 0.55s cubic-bezier(.22,1,.36,1);" });
    ballG.style.transform = `translate(${carrier.x + 3.4}px, ${carrier.y - 2.4}px)`;
    ballG.appendChild(svgEl("circle", { cx: 0, cy: 0, r: 2.1, fill: "#ffb800", stroke: "#1c1000", "stroke-width": 0.55, filter: "url(#glowCyan)" }));
    ballLayer.appendChild(ballG);

    if (animateShift) {
      shiftTimer = setTimeout(() => {
        read.defenseShifted.forEach((ds) => {
          const match = defNodes.find(n => n.id === ds.id);
          if (match) match.g.style.transform = `translate(${ds.x}px, ${ds.y}px)`;
        });
      }, 360);
    } else {
      read.defenseShifted.forEach((ds) => {
        const match = defNodes.find(n => n.id === ds.id);
        if (match) match.g.style.transform = `translate(${ds.x}px, ${ds.y}px)`;
      });
    }
  }

  function handleHeroCapTap(target, read) {
    if (target.id === read.carrier) return;
    const carrier = read.offense.find(p => p.id === read.carrier);
    const arrowsLayer = $("demoArrowsLayer");
    arrowsLayer.innerHTML = "";

    const isWin = target.id === read.correct;
    const isPartial = (read.partial || []).includes(target.id);
    const stroke = isWin ? "#22c55e" : isPartial ? "#ffb800" : "#ff4d6d";

    // Draw pass arc
    const mx = (carrier.x + target.x) / 2;
    const my = Math.min(carrier.y, target.y) - 6;
    arrowsLayer.appendChild(svgEl("path", {
      d: `M ${carrier.x} ${carrier.y} Q ${mx} ${my} ${target.x} ${target.y}`,
      fill: "none",
      stroke,
      "stroke-width": 1.25,
      "stroke-dasharray": isWin ? "none" : "2 1.5",
      "stroke-linecap": "round"
    }));

    // Animate ball to target
    const ball = $("heroBallNode");
    if (ball) ball.style.transform = `translate(${target.x + 2.8}px, ${target.y - 2.4}px)`;

    const fb = $("demoFeedback");
    fb.className = `demo-feedback show ${isWin ? "ok" : isPartial ? "partial" : "wrong"}`;
    fb.textContent = isWin ? read.winMsg : isPartial ? read.partialMsg : read.wrongMsg;

    if (!demoAnswered) {
      demoAnswered = true;
      if (isWin) demoXP += 100;
      else if (isPartial) demoXP += 35;
      $("demoXp").textContent = demoXP > 0 ? `DEMO SCORE: ${demoXP} XP — KEEP GOING!` : "TRY ANOTHER CAP OR HIT NEXT READ";
    }
  }

  $("demoReplayBtn")?.addEventListener("click", () => renderHeroRead(activeReadIdx, true));
  $("demoNextBtn")?.addEventListener("click", () => renderHeroRead(activeReadIdx + 1, true));
  renderHeroRead(0, true);

  // ---------- INTERACTIVE ROLE SWITCHER ----------
  const ROLE_DATA = {
    athlete: {
      items: [
        {
          title: "250+ Bite-Sized Tactical Reads",
          desc: "Practice 6-on-5 man-up, 6-on-6 M-drops, press escapes, and counters with instant coaching explanations and smart partial credit.",
          icon: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>`
        },
        {
          title: "XP Streaks & Team Leaderboards",
          desc: "Compete with teammates for top accuracy and fastest read speed. Built to feel like a game kids actually want to open between practices.",
          icon: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6"/><path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18"/><path d="M4 22h16"/><path d="M18 2H6v7a6 6 0 0 0 12 0V2Z"/></svg>`
        },
        {
          title: "Position-by-Position Playbook & Notes",
          desc: "Tap your cap number to spotlight your exact job on every play, take personal notes, and master arm-up zone blocking.",
          icon: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20"/></svg>`
        }
      ],
      visualTitle: "ATHLETE IQ ARENA · LIVE PREVIEW",
      visualBadge: "STREAK: 7 DAYS",
      rows: [
        { left: "6-on-5 4-2 Weak Post Skip", right: "+100 XP · 1.4s", active: true },
        { left: "Deep M-Drop 6m Walk-In", right: "+100 XP · 1.8s", active: false },
        { left: "Weak-Side 1-Spot Crash Read", right: "+35 XP · Safe Reset", active: false },
        { left: "Team Leaderboard · #7 Max", right: "94% Accuracy · #1", active: false }
      ]
    },
    coach: {
      items: [
        {
          title: "YouTube Film → Synced 2D Board",
          desc: "Paste any game link or search water polo games in-app. Hybrid Auto-HD extracts all 4 quarters and upgrades goals, exclusions, and penalties to 30s HD.",
          icon: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><polygon points="23 7 16 12 23 17 23 7"/><rect x="1" y="5" width="15" height="14" rx="2"/></svg>`
        },
        {
          title: "Grease-Pen Timeout Board + AI Whiteboard",
          desc: "Sketch plays live on your iPad during a timeout, then let AI convert the sketch — or a voice/text prompt — into a multi-step animated play with your roster cap numbers.",
          icon: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>`
        },
        {
          title: "1-Click Team Join Codes & Roster Stats",
          desc: "Share a 6-character code (e.g. LJU-14N). Players auto-populate your roster so you can track who completed film study and which reads the team misses most.",
          icon: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>`
        }
      ],
      visualTitle: "COACH FILM & PLAYBOOK ENGINE",
      visualBadge: "HYBRID AUTO-HD",
      rows: [
        { left: "Q1 05:01 · 6-on-5 4-2 Skip Goal", right: "30s HD Verified", active: true },
        { left: "Q1 11:38 · 5m Penalty Drawn -> Goal", right: "30s HD Verified", active: false },
        { left: "Q2 19:22 · Exclusion Drawn (2m Seal)", right: "30s HD Verified", active: false },
        { left: "1-Click Action: Save to Team Playbook", right: "Roster Ready", active: false }
      ]
    }
  };

  function renderRole(roleKey) {
    const data = ROLE_DATA[roleKey] || ROLE_DATA.athlete;
    $("roleList").innerHTML = data.items.map(it => `
      <div class="role-item">
        <div class="role-icon">${it.icon}</div>
        <div>
          <h3>${it.title}</h3>
          <p>${it.desc}</p>
        </div>
      </div>
    `).join("");

    $("roleVisual").innerHTML = `
      <div class="visual-top">
        <span>${data.visualTitle}</span>
        <span class="hd-pill">${data.visualBadge}</span>
      </div>
      <div class="film-sync-bars">
        ${data.rows.map(r => `
          <div class="film-chip-row ${r.active ? "active" : ""}">
            <span>${r.left}</span>
            <span style="color:${r.active ? "#00d4ff" : "#93adc9"};font-size:12px;">${r.right}</span>
          </div>
        `).join("")}
      </div>
      <div style="margin-top:16px;display:flex;justify-content:flex-end;">
        <a href="/app" class="btn btn-primary btn-sm">Try ${roleKey === "coach" ? "Coach Studio" : "Athlete Arena"} Live</a>
      </div>
    `;
  }

  document.querySelectorAll(".role-tab").forEach(btn => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".role-tab").forEach(b => {
        b.classList.remove("active");
        b.setAttribute("aria-selected", "false");
      });
      btn.classList.add("active");
      btn.setAttribute("aria-selected", "true");
      renderRole(btn.dataset.role);
    });
  });
  renderRole("athlete");

  // ---------- INTERACTIVE 3-WAY PRICING TOGGLE ----------
  const PLANS = [
    {
      name: "Free Starter",
      desc: "Jump into the pool with zero credit card required.",
      monthly: "$0", season: "$0", annual: "$0",
      unitMonthly: "/forever", unitSeason: "/forever", unitAnnual: "/forever",
      subMonthly: "Great for trying your first 15 reads",
      subSeason: "Great for trying your first 15 reads",
      subAnnual: "Great for trying your first 15 reads",
      cta: "Start Free",
      ctaStyle: "btn-ghost",
      href: "/app",
      features: [
        "15 interactive Water Polo IQ reads",
        "Preview standard playbook plays & zone lab",
        "Browse Shared Game Film Library",
        "Works on iPad, iPhone & Web"
      ]
    },
    {
      name: "Player Pro",
      desc: "Full IQ arena, playbook notes & film study for one athlete.",
      monthly: "$9.99", season: "$26.99", annual: "$99.99",
      unitMonthly: "/mo", unitSeason: "/3-mo season", unitAnnual: "/yr",
      subMonthly: "Cancel anytime",
      subSeason: "$9.00/mo · Save 10% for one full season",
      subAnnual: "$8.33/mo · 2 months free",
      cta: "Start Player Pro",
      ctaStyle: "btn-primary",
      href: "/app",
      features: [
        "All 250+ offense & defense tactical reads",
        "Full 61-play animated Playbook + personal notes",
        "Team leaderboards, XP streaks & speed tracking",
        "Watch synced HD game film anytime"
      ]
    },
    {
      name: "Coach Pro",
      desc: "Complete film AI, grease-pen timeout board & playbook studio.",
      monthly: "$29.99", season: "$79.99", annual: "$299.99",
      unitMonthly: "/mo", unitSeason: "/3-mo season", unitAnnual: "/yr",
      subMonthly: "Ideal for individual & high school coaches",
      subSeason: "$26.66/mo · Perfect for a CIF / club season",
      subAnnual: "$25.00/mo · 2 months free",
      cta: "Start Coach Pro",
      ctaStyle: "btn-primary",
      href: "/app",
      features: [
        "AI YouTube Film Analyzer (Hybrid Auto-HD)",
        "Grease-Pen Timeout Board -> Animated Play AI",
        "Custom Team Playbook + 61 editable templates",
        "Voice/text AI play builder & roster cap tags"
      ]
    },
    {
      name: "Single Team",
      featured: true,
      badge: "MOST POPULAR",
      desc: "Everything for 1–2 coaches and up to 18 players on one roster.",
      monthly: "$149", season: "$399", annual: "$1,490",
      unitMonthly: "/mo", unitSeason: "/3-mo season", unitAnnual: "/yr",
      subMonthly: "~$8.25/player · Coach Pro included",
      subSeason: "$133/mo · Beats GameChanger Team Pass",
      subAnnual: "$124/mo · 2 months free vs. monthly",
      cta: "Launch Team Plan",
      ctaStyle: "btn-primary",
      href: "/app",
      features: [
        "Up to 2 Coaches + 18 Players (1-click Join Code)",
        "Auto-populated team roster & IQ stat dashboard",
        "Shared team playbook, film library & leaderboard",
        "Assign custom plays straight to player training"
      ]
    },
    {
      name: "Club Plan",
      desc: "Built for growing clubs running up to 6 age-group teams.",
      monthly: "$699", season: "$1,890", annual: "$6,990",
      unitMonthly: "/mo", unitSeason: "/3-mo season", unitAnnual: "/yr",
      subMonthly: "~$116/team/mo · Up to 100 athletes",
      subSeason: "$630/mo · One invoice per club season",
      subAnnual: "$582/mo · 2 months free",
      cta: "Request Club Setup",
      ctaStyle: "btn-gold",
      legal: "contact",
      features: [
        "Up to 6 Teams (e.g. 10U, 12U, 14U Boys & Girls)",
        "Club-wide shared playbook & standard terminology",
        "All coaches get Film AI & Timeout Whiteboards",
        "Priority onboarding for coaches & parents"
      ]
    },
    {
      name: "Full Club",
      desc: "Unlimited squads for premier multi-age clubs (10+ teams).",
      monthly: "$1,099", season: "$2,990", annual: "$10,990",
      unitMonthly: "/mo", unitSeason: "/3-mo season", unitAnnual: "/yr",
      subMonthly: "Unlimited rosters across 10U–18U Boys & Girls",
      subSeason: "$997/mo · Fall, Winter, Spring or JO season",
      subAnnual: "$916/mo · 2 months free",
      cta: "Talk to Us",
      ctaStyle: "btn-ghost",
      legal: "contact",
      features: [
        "10+ Teams & unlimited athlete seats",
        "Dedicated club director analytics & film vault",
        "Custom club branding & shared tournament film",
        "Direct founder support & onboarding call"
      ]
    }
  ];

  const CHECK_SVG = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>`;

  function renderPricing(mode) {
    const grid = $("pricingGrid");
    if (!grid) return;
    grid.innerHTML = PLANS.map(p => {
      const price = mode === "monthly" ? p.monthly : mode === "annual" ? p.annual : p.season;
      const unit = mode === "monthly" ? p.unitMonthly : mode === "annual" ? p.unitAnnual : p.unitSeason;
      const sub = mode === "monthly" ? p.subMonthly : mode === "annual" ? p.subAnnual : p.subSeason;
      const actionHtml = p.legal
        ? `<button type="button" class="btn ${p.ctaStyle}" style="width:100%;" data-legal="${p.legal}">${p.cta}</button>`
        : `<a href="${p.href}" class="btn ${p.ctaStyle}" style="width:100%;">${p.cta}</a>`;
      return `
        <div class="price-card ${p.featured ? "featured" : ""}">
          ${p.badge ? `<span class="popular-pill">${p.badge}</span>` : ""}
          <div class="price-tier">${p.name}</div>
          <div class="price-desc">${p.desc}</div>
          <div class="price-amount">
            <span class="price-val">${price}</span>
            <span class="price-unit">${unit}</span>
          </div>
          <div class="price-subline">${sub}</div>
          <ul class="price-features">
            ${p.features.map(f => `<li>${CHECK_SVG}<span>${f}</span></li>`).join("")}
          </ul>
          ${actionHtml}
        </div>
      `;
    }).join("");

    grid.querySelectorAll("[data-legal]").forEach(b => {
      b.addEventListener("click", () => openLegalModal(b.dataset.legal));
    });
  }

  document.querySelectorAll(".billing-btn").forEach(btn => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".billing-btn").forEach(b => b.classList.remove("active"));
      btn.classList.add("active");
      renderPricing(btn.dataset.billing);
    });
  });
  renderPricing("season");

  // ---------- TEAM JOIN CODE & LEGAL MODALS ----------
  function openModal(id) {
    $(id)?.classList.add("open");
  }
  function closeModal(id) {
    $(id)?.classList.remove("open");
  }

  ["openJoinModalBtn", "heroJoinBtn", "mobileJoinBtn", "footerJoinBtn"].forEach(id => {
    $(id)?.addEventListener("click", () => {
      mobileDrawer?.classList.remove("open");
      openModal("joinModal");
      setTimeout(() => $("joinCodeInput")?.focus(), 80);
    });
  });

  $("joinCodeForm")?.addEventListener("submit", (e) => {
    e.preventDefault();
    const code = ($("joinCodeInput")?.value || "").trim().toUpperCase();
    if (!code) return;
    window.location.href = `/app?join=${encodeURIComponent(code)}`;
  });

  const LEGAL_CONTENT = {
    privacy: {
      title: "Privacy Policy",
      html: `<p><strong>Effective Date:</strong> December 2026</p>
        <p>goWaterPolo IQ collects only the account details needed to deliver training progress, team rosters, playbooks, and film study (such as name, email, role, cap number, and training telemetry).</p>
        <p>We never sell athlete or parent data to third parties. Youth team rosters and custom coach playbooks remain private to the team's authorized members. To request data export or deletion at any time, email <strong style="color:#00d4ff;">support@gowaterpolo.com</strong>.</p>`
    },
    terms: {
      title: "Terms of Service",
      html: `<p><strong>Subscriptions &amp; Season Passes:</strong> Monthly and Annual plans renew automatically until canceled. 3-Month Season Passes grant 90 days of full access for the selected season without surprise renewals.</p>
        <p><strong>Game Film &amp; Content:</strong> Coaches and clubs retain ownership of their custom playbooks and notes. Public YouTube game analyses may be cached in the shared tactical repository to reduce duplicate AI processing.</p>
        <p>Questions? Contact <strong style="color:#00d4ff;">support@gowaterpolo.com</strong>.</p>`
    },
    contact: {
      title: "Club Setup &amp; Beta Access",
      html: `<p>Setting up a club or high school program (6+ teams) or want early access for your 10U–18U squad?</p>
        <p style="padding:14px;border-radius:12px;background:#050f1f;border:1px solid rgba(0,212,255,0.3);color:#f3f8ff;">
          <strong>Email:</strong> <span style="color:#00d4ff;">coaches@gowaterpolo.com</span><br/>
          <strong>Web:</strong> iq.gowaterpolo.com
        </p>
        <p>You can also jump into the app right now to test the Coach Studio, 61-play Playbook, and Film AI free.</p>
        <a href="/app" class="btn btn-primary" style="width:100%;margin-top:8px;">Open goWaterPolo IQ App</a>`
    }
  };

  function openLegalModal(key) {
    const item = LEGAL_CONTENT[key] || LEGAL_CONTENT.contact;
    $("legalModalTitle").innerHTML = item.title;
    $("legalModalBody").innerHTML = item.html;
    openModal("legalModal");
  }

  document.querySelectorAll("[data-legal]").forEach(btn => {
    btn.addEventListener("click", () => openLegalModal(btn.dataset.legal));
  });

  document.querySelectorAll("[data-close-modal]").forEach(btn => {
    btn.addEventListener("click", () => closeModal(btn.dataset.closeModal));
  });
  document.querySelectorAll(".modal-backdrop").forEach(bd => {
    bd.addEventListener("click", (e) => {
      if (e.target === bd) bd.classList.remove("open");
    });
  });
})();
