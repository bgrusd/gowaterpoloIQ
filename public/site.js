(() => {
  "use strict";

  const $ = (id) => document.getElementById(id);

  // ---------- STICKY BAR & MOBILE MENU ----------
  const topbar = $("topbar");
  const mobileNav = $("mobileNav");
  $("burgerBtn")?.addEventListener("click", () => mobileNav?.classList.toggle("open"));
  mobileNav?.querySelectorAll("a").forEach(a => a.addEventListener("click", () => mobileNav.classList.remove("open")));

  // ---------- REAL SCROLL-LINKED PARALLAX ENGINE (60FPS RAF) ----------
  const parallaxEls = Array.from(document.querySelectorAll("[data-parallax]"));
  let ticking = false;
  function updateParallax() {
    ticking = false;
    const y = window.scrollY || 0;
    const vh = window.innerHeight || 800;
    if (topbar) topbar.classList.toggle("scrolled", y > 24);

    for (const el of parallaxEls) {
      const speed = parseFloat(el.dataset.parallax || "0.2");
      const mode = el.dataset.parallaxMode || "hero";
      if (mode === "hero") {
        // Move hero video smoothly slower than scroll
        const shift = Math.min(y * speed, 220);
        el.style.transform = `translate3d(0, ${shift.toFixed(1)}px, 0) scale(1.06)`;
      } else {
        // Element-relative parallax as it travels through viewport
        const rect = el.parentElement.getBoundingClientRect();
        const centerOffset = (rect.top + rect.height * 0.5 - vh * 0.5) / vh;
        const shift = Math.max(-48, Math.min(48, centerOffset * speed * 120));
        el.style.transform = `translate3d(0, ${shift.toFixed(1)}px, 0)`;
      }
    }
  }
  window.addEventListener("scroll", () => {
    if (!ticking) {
      ticking = true;
      requestAnimationFrame(updateParallax);
    }
  }, { passive: true });
  updateParallax();

  // ---------- ELASTIC SPRING-BOUNCE SCROLL REVEALS ----------
  const springEls = document.querySelectorAll(".spring-in");
  if (springEls.length) {
    const io = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        const delay = Number(entry.target.dataset.delay || 0);
        if (delay) entry.target.style.transitionDelay = `${delay}ms`;
        entry.target.classList.add("in-view");
        io.unobserve(entry.target);
      });
    }, { threshold: 0.12, rootMargin: "0px 0px -30px 0px" });
    springEls.forEach(el => io.observe(el));
  }

  // ---------- INTERACTIVE LIVE 2D POOL READ (ON HOME PAGE) ----------
  const svg = $("livePoolSvg");
  if (svg) {
    const READS = [
      {
        tag: "6-ON-5 (4-2) / SHOT CLOCK :11",
        prompt: "X5 just slid to the left post. Tap the open white cap.",
        carrier: "O4",
        correct: "O3",
        partial: ["O5"],
        offense: [
          { id: "O1", num: "1", x: 14, y: 16 },
          { id: "O2", num: "2", x: 38, y: 16 },
          { id: "O3", num: "3", x: 63, y: 16 },
          { id: "O4", num: "4", x: 33, y: 38 },
          { id: "O5", num: "5", x: 67, y: 38 },
          { id: "O6", num: "6", x: 86, y: 16 }
        ],
        defStart: [
          { id: "X1", num: "X1", x: 22, y: 19 },
          { id: "X2", num: "X2", x: 38, y: 29 },
          { id: "X3", num: "X3", x: 61, y: 29 },
          { id: "X4", num: "X4", x: 78, y: 19 },
          { id: "X5", num: "X5", x: 52, y: 16 }
        ],
        defEnd: [
          { id: "X1", num: "X1", x: 22, y: 19 },
          { id: "X2", num: "X2", x: 36, y: 31 },
          { id: "X3", num: "X3", x: 56, y: 28 },
          { id: "X4", num: "X4", x: 77, y: 20 },
          { id: "X5", num: "X5", x: 42, y: 16 }
        ],
        ok: "Correct. X5 over-shifted to #2, leaving the weak post (#3) open for a quick finish.",
        partialMsg: "Safe swing to #5. Keeps possession alive, though #3 is already open on the weak post.",
        wrong: "Covered lane. Watch X5 commit left and look across the cage to #3."
      },
      {
        tag: "6-ON-6 HALF-COURT / SHOT CLOCK :14",
        prompt: "X1 crashed hard onto 2m center. Tap the open white cap.",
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
        defStart: [
          { id: "X1", num: "X1", x: 22, y: 21 },
          { id: "X2", num: "X2", x: 32, y: 35 },
          { id: "X3", num: "X3", x: 50, y: 41 },
          { id: "X4", num: "X4", x: 69, y: 35 },
          { id: "X5", num: "X5", x: 79, y: 21 },
          { id: "X6", num: "X6", x: 50, y: 13.5 }
        ],
        defEnd: [
          { id: "X1", num: "X1", x: 43, y: 18 },
          { id: "X2", num: "X2", x: 34, y: 34 },
          { id: "X3", num: "X3", x: 52, y: 40 },
          { id: "X4", num: "X4", x: 69, y: 36 },
          { id: "X5", num: "X5", x: 80, y: 21 },
          { id: "X6", num: "X6", x: 50, y: 13.5 }
        ],
        ok: "Correct. X1 abandoned the left wing to crash 2m. Skip it to #1 for an uncontested walk-in.",
        partialMsg: "Relay through #3 works, though the direct skip to #1 beats X1 before recovery.",
        wrong: "Traffic in that lane. Look weak-side where X1 left #1 unmarked."
      }
    ];

    let readIdx = 0;
    let timer = null;
    const mk = (tag, attrs = {}) => {
      const el = document.createElementNS("http://www.w3.org/2000/svg", tag);
      for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
      return el;
    };

    function drawRead(idx) {
      readIdx = idx % READS.length;
      const r = READS[readIdx];
      if (timer) clearTimeout(timer);
      if ($("liveReadTag")) $("liveReadTag").textContent = r.tag;
      const msg = $("liveReadMsg");
      if (msg) { msg.className = "tactical-msg"; msg.textContent = r.prompt; }

      const pLayer = $("poolPlayers");
      const aLayer = $("poolArrows");
      const bLayer = $("poolBall");
      pLayer.innerHTML = "";
      aLayer.innerHTML = "";
      bLayer.innerHTML = "";

      // GK
      const gk = mk("g");
      gk.appendChild(mk("circle", { cx: 50, cy: 10, r: 2.8, fill: "#ef4444", stroke: "#fff", "stroke-width": 0.65 }));
      const gkt = mk("text", { x: 50, y: 11, fill: "#fff", "font-size": 2.3, "font-weight": 800, "text-anchor": "middle" });
      gkt.textContent = "GK";
      gk.appendChild(gkt);
      pLayer.appendChild(gk);

      // Defense
      const defEls = r.defStart.map(d => {
        const g = mk("g", { style: "transition: transform 0.9s cubic-bezier(0.34, 1.56, 0.64, 1);" });
        g.style.transform = `translate(${d.x}px, ${d.y}px)`;
        g.appendChild(mk("circle", { cx: 0, cy: 0, r: 3.1, fill: "#1d4ed8", stroke: "#93c5fd", "stroke-width": 0.65 }));
        const t = mk("text", { x: 0, y: 1.0, fill: "#e0f2fe", "font-size": 2.3, "font-weight": 800, "text-anchor": "middle" });
        t.textContent = d.num;
        g.appendChild(t);
        pLayer.appendChild(g);
        return { id: d.id, g };
      });

      // Offense
      r.offense.forEach(o => {
        const g = mk("g", { class: "cap-hit", transform: `translate(${o.x}, ${o.y})` });
        if (o.id !== r.carrier) {
          g.appendChild(mk("circle", { class: "cap-ring-pulse", cx: 0, cy: 0, r: 4.1, fill: "none", stroke: "#00d4ff", "stroke-width": 0.5 }));
        }
        g.appendChild(mk("circle", {
          class: "cap-base", cx: 0, cy: 0, r: 3.35,
          fill: "#f5f7fa",
          stroke: o.id === r.carrier ? "#ffb800" : "#00d4ff",
          "stroke-width": o.id === r.carrier ? 1.15 : 0.75
        }));
        const t = mk("text", { x: 0, y: 1.15, fill: "#05070b", "font-size": 3.0, "font-weight": 900, "text-anchor": "middle" });
        t.textContent = o.num;
        g.appendChild(t);
        g.addEventListener("click", () => {
          if (o.id === r.carrier) return;
          const carrier = r.offense.find(p => p.id === r.carrier);
          const isOk = o.id === r.correct;
          const isPart = (r.partial || []).includes(o.id);
          aLayer.innerHTML = "";
          const mx = (carrier.x + o.x) / 2;
          const my = Math.min(carrier.y, o.y) - 6;
          aLayer.appendChild(mk("path", {
            d: `M ${carrier.x} ${carrier.y} Q ${mx} ${my} ${o.x} ${o.y}`,
            fill: "none",
            stroke: isOk ? "#22c55e" : isPart ? "#ffb800" : "#ff3b5c",
            "stroke-width": 1.25,
            "stroke-dasharray": isOk ? "none" : "2 1.5"
          }));
          const bn = $("poolBallNode");
          if (bn) bn.style.transform = `translate(${o.x + 2.8}px, ${o.y - 2.4}px)`;
          if (msg) {
            msg.className = `tactical-msg ${isOk ? "ok" : isPart ? "partial" : "wrong"}`;
            msg.textContent = isOk ? r.ok : isPart ? r.partialMsg : r.wrong;
          }
        });
        pLayer.appendChild(g);
      });

      const car = r.offense.find(p => p.id === r.carrier);
      const ball = mk("g", { id: "poolBallNode", style: "transition: transform 0.6s cubic-bezier(0.34, 1.56, 0.64, 1);" });
      ball.style.transform = `translate(${car.x + 3.2}px, ${car.y - 2.4}px)`;
      ball.appendChild(mk("circle", { cx: 0, cy: 0, r: 2.0, fill: "#ffb800", stroke: "#05070b", "stroke-width": 0.5 }));
      bLayer.appendChild(ball);

      timer = setTimeout(() => {
        r.defEnd.forEach(de => {
          const hit = defEls.find(x => x.id === de.id);
          if (hit) hit.g.style.transform = `translate(${de.x}px, ${de.y}px)`;
        });
      }, 380);
    }

    $("replayReadBtn")?.addEventListener("click", () => drawRead(readIdx));
    $("nextReadBtn")?.addEventListener("click", () => drawRead(readIdx + 1));
    drawRead(0);
  }

  // ---------- LIVE ANIMATED GAME FILM ENGINE DEMO (CHAPTER 02) ----------
  const feSvg = $("feBoardSvg");
  if (feSvg) {
    const FE_PLAYS = [
      {
        label: "Q1 05:01 / 6-ON-5 GOAL",
        callout: "O4 swings dry to O5, freezes the weak defender, and hits O3 at the post for the finish.",
        offense: [
          { id: "O1", num: "1", x: 14, y: 16 }, { id: "O2", num: "2", x: 38, y: 16 },
          { id: "O3", num: "3", x: 63, y: 16 }, { id: "O4", num: "4", x: 33, y: 38 },
          { id: "O5", num: "5", x: 67, y: 38 }, { id: "O6", num: "6", x: 86, y: 16 }
        ],
        defense: [
          { id: "X1", num: "X1", x: 22, y: 19 }, { id: "X2", num: "X2", x: 38, y: 29 },
          { id: "X3", num: "X3", x: 60, y: 29 }, { id: "X4", num: "X4", x: 78, y: 19 },
          { id: "X5", num: "X5", x: 45, y: 16 }
        ],
        seq: [
          { from: "O4", to: "O5", color: "#00d4ff" },
          { from: "O5", to: "O3", color: "#00d4ff" },
          { from: "O3", to: "GOAL", color: "#ffb800" }
        ]
      },
      {
        label: "Q1 11:38 / 5M PENALTY DRAWN",
        callout: "O3 dumps a wet entry inside to O6 sealing at 2m. Defender X6 drags from behind to draw the 5m penalty.",
        offense: [
          { id: "O1", num: "1", x: 15, y: 20 }, { id: "O2", num: "2", x: 29, y: 39 },
          { id: "O3", num: "3", x: 50, y: 46 }, { id: "O4", num: "4", x: 71, y: 39 },
          { id: "O5", num: "5", x: 85, y: 20 }, { id: "O6", num: "6", x: 50, y: 17 }
        ],
        defense: [
          { id: "X1", num: "X1", x: 21, y: 22 }, { id: "X2", num: "X2", x: 32, y: 35 },
          { id: "X3", num: "X3", x: 50, y: 41 }, { id: "X4", num: "X4", x: 68, y: 35 },
          { id: "X5", num: "X5", x: 79, y: 22 }, { id: "X6", num: "X6", x: 50, y: 13.5 }
        ],
        seq: [
          { from: "O2", to: "O3", color: "#00d4ff" },
          { from: "O3", to: "O6", color: "#22c55e" },
          { from: "O6", to: "GOAL", color: "#ffb800" }
        ]
      },
      {
        label: "Q2 19:22 / EXCLUSION DRAWN",
        callout: "O1 beats the press inside off the left wing, forcing a holding exclusion and setting up the 6-on-5.",
        offense: [
          { id: "O1", num: "1", x: 24, y: 18 }, { id: "O2", num: "2", x: 29, y: 39 },
          { id: "O3", num: "3", x: 50, y: 46 }, { id: "O4", num: "4", x: 71, y: 39 },
          { id: "O5", num: "5", x: 85, y: 20 }, { id: "O6", num: "6", x: 54, y: 17 }
        ],
        defense: [
          { id: "X1", num: "X1", x: 18, y: 22 }, { id: "X2", num: "X2", x: 32, y: 36 },
          { id: "X3", num: "X3", x: 50, y: 41 }, { id: "X4", num: "X4", x: 68, y: 35 },
          { id: "X5", num: "X5", x: 79, y: 22 }, { id: "X6", num: "X6", x: 55, y: 13.5 }
        ],
        seq: [
          { from: "O3", to: "O2", color: "#00d4ff" },
          { from: "O2", to: "O1", color: "#22c55e" }
        ]
      }
    ];

    const mkFe = (tag, attrs = {}) => {
      const el = document.createElementNS("http://www.w3.org/2000/svg", tag);
      for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
      return el;
    };

    let feIdx = 0;
    let feStep = 0;
    let feInterval = null;

    function renderFePlay(idx) {
      feIdx = idx % FE_PLAYS.length;
      feStep = 0;
      const play = FE_PLAYS[feIdx];
      if ($("feClipLabel")) $("feClipLabel").textContent = play.label;
      if ($("feCallout")) $("feCallout").textContent = play.callout;
      document.querySelectorAll(".fe-tab").forEach((b, i) => b.classList.toggle("active", i === feIdx));

      const pL = $("fePlayers"), aL = $("feArrows"), bL = $("feBall");
      pL.innerHTML = ""; aL.innerHTML = ""; bL.innerHTML = "";

      // GK
      pL.appendChild(mkFe("circle", { cx: 50, cy: 10, r: 2.6, fill: "#ef4444", stroke: "#fff", "stroke-width": 0.6 }));
      play.defense.forEach(d => {
        const g = mkFe("g", { transform: `translate(${d.x}, ${d.y})` });
        g.appendChild(mkFe("circle", { cx: 0, cy: 0, r: 2.9, fill: "#1d4ed8", stroke: "#93c5fd", "stroke-width": 0.6 }));
        const t = mkFe("text", { x: 0, y: 1, fill: "#e0f2fe", "font-size": 2.2, "font-weight": 800, "text-anchor": "middle" });
        t.textContent = d.num;
        g.appendChild(t);
        pL.appendChild(g);
      });
      play.offense.forEach(o => {
        const g = mkFe("g", { transform: `translate(${o.x}, ${o.y})` });
        g.appendChild(mkFe("circle", { cx: 0, cy: 0, r: 3.1, fill: "#f5f7fa", stroke: "#00d4ff", "stroke-width": 0.7 }));
        const t = mkFe("text", { x: 0, y: 1.05, fill: "#05070b", "font-size": 2.7, "font-weight": 900, "text-anchor": "middle" });
        t.textContent = o.num;
        g.appendChild(t);
        pL.appendChild(g);
      });

      const first = play.offense.find(p => p.id === play.seq[0].from) || play.offense[0];
      const ball = mkFe("g", { id: "feBallNode", style: "transition: transform 0.7s cubic-bezier(0.34, 1.56, 0.64, 1);" });
      ball.style.transform = `translate(${first.x + 2.8}px, ${first.y - 2.2}px)`;
      ball.appendChild(mkFe("circle", { cx: 0, cy: 0, r: 2.0, fill: "#ffb800", stroke: "#05070b", "stroke-width": 0.5 }));
      bL.appendChild(ball);

      if (feInterval) clearInterval(feInterval);
      const stepTick = () => {
        const st = play.seq[feStep % play.seq.length];
        const fromP = play.offense.find(p => p.id === st.from);
        const toP = st.to === "GOAL" ? { x: 50, y: 6.5 } : play.offense.find(p => p.id === st.to);
        if (fromP && toP) {
          aL.innerHTML = "";
          const mx = (fromP.x + toP.x) / 2;
          const my = Math.min(fromP.y, toP.y) - 5;
          aL.appendChild(mkFe("path", {
            d: `M ${fromP.x} ${fromP.y} Q ${mx} ${my} ${toP.x} ${toP.y}`,
            fill: "none", stroke: st.color, "stroke-width": 1.25, "stroke-linecap": "round"
          }));
          const bn = $("feBallNode");
          if (bn) bn.style.transform = `translate(${toP.x + (st.to === "GOAL" ? 0 : 2.6)}px, ${toP.y - (st.to === "GOAL" ? 0 : 2.2)}px)`;
          const bar = $("feProgressBar");
          if (bar) bar.style.width = `${Math.round(((feStep % play.seq.length) + 1) / play.seq.length * 100)}%`;
        }
        feStep += 1;
      };
      setTimeout(stepTick, 350);
      feInterval = setInterval(stepTick, 1650);
    }

    document.querySelectorAll(".fe-tab").forEach(btn => {
      btn.addEventListener("click", () => renderFePlay(Number(btn.dataset.feIdx || 0)));
    });
    renderFePlay(0);
  }

  // ---------- PRICING PAGE INTERACTIVE TOGGLE ----------
  const priceMatrix = $("priceMatrix");
  if (priceMatrix) {
    const PLANS = [
      {
        name: "Free Starter",
        desc: "Try the IQ arena and playbook previews with no card required.",
        monthly: "$0", season: "$0", annual: "$0",
        uM: "/forever", uS: "/forever", uA: "/forever",
        nM: "15 interactive reads included", nS: "15 interactive reads included", nA: "15 interactive reads included",
        cta: "Start Free", cls: "btn-outline", href: "/app",
        feats: ["15 tactical reads", "Playbook & Zone Lab preview", "Shared Film Library access", "iPad, iPhone & Web"]
      },
      {
        name: "Player Pro",
        desc: "Full IQ training, personal playbook notes, and synced film study.",
        monthly: "$9.99", season: "$26.99", annual: "$99.99",
        uM: "/mo", uS: "/3-mo season", uA: "/yr",
        nM: "Cancel anytime", nS: "$9.00/mo · Save 10% per season", nA: "$8.33/mo · 2 months free",
        cta: "Start Player Pro", cls: "btn-solid", href: "/app",
        feats: ["All 250+ offense & defense reads", "61-play Playbook + personal notes", "XP streaks & team leaderboards", "HD synced match film"]
      },
      {
        name: "Coach Pro",
        desc: "AI game film breakdown, timeout grease-pen board, and custom playbooks.",
        monthly: "$29.99", season: "$79.99", annual: "$299.99",
        uM: "/mo", uS: "/3-mo season", uA: "/yr",
        nM: "For individual & varsity coaches", nS: "$26.66/mo · Built for a full season", nA: "$25.00/mo · 2 months free",
        cta: "Start Coach Pro", cls: "btn-solid", href: "/app",
        feats: ["YouTube Film AI (Hybrid Auto-HD)", "Timeout grease-pen to animated play", "Custom Team Playbook + 61 templates", "Voice/text AI play builder & cap tags"]
      },
      {
        name: "Single Team",
        highlight: true,
        badge: "POPULAR",
        desc: "1 to 2 coaches plus up to 18 players on one connected roster.",
        monthly: "$149", season: "$399", annual: "$1,490",
        uM: "/mo", uS: "/3-mo season", uA: "/yr",
        nM: "~$8.25/player · Coach Pro included", nS: "$133/mo · One seasonal payment", nA: "$124/mo · 2 months free",
        cta: "Start Team Plan", cls: "btn-cyan", href: "/app",
        feats: ["Up to 2 Coaches + 18 Players", "6-character Team Join Code", "Auto-populated roster & IQ telemetry", "Assign custom plays straight to training"]
      },
      {
        name: "Club Plan",
        desc: "Up to 6 teams sharing club terminology, playbooks, and film.",
        monthly: "$699", season: "$1,890", annual: "$6,990",
        uM: "/mo", uS: "/3-mo season", uA: "/yr",
        nM: "~$116/team/mo · Up to 100 players", nS: "$630/mo · Single seasonal invoice", nA: "$582/mo · 2 months free",
        cta: "Contact for Club", cls: "btn-outline", legal: "contact",
        feats: ["Up to 6 squads across age groups", "Shared club playbook & terminology", "Film AI & whiteboards for all coaches", "Priority coach & roster onboarding"]
      },
      {
        name: "Full Club / Pro",
        desc: "10+ teams or collegiate, national, and professional programs.",
        monthly: "$1,099", season: "$2,990", annual: "$10,990",
        uM: "/mo", uS: "/3-mo season", uA: "/yr",
        nM: "Unlimited rosters & coaches", nS: "$997/mo · Fall, Winter, Spring or Summer", nA: "$916/mo · 2 months free",
        cta: "Talk to Us", cls: "btn-outline", legal: "contact",
        feats: ["10+ Teams & unlimited athlete seats", "Director analytics & shared film vault", "Custom program setup & support", "Direct onboarding with our team"]
      }
    ];

    function renderPricing(mode) {
      priceMatrix.innerHTML = PLANS.map(p => {
        const val = mode === "monthly" ? p.monthly : mode === "annual" ? p.annual : p.season;
        const unit = mode === "monthly" ? p.uM : mode === "annual" ? p.uA : p.uS;
        const note = mode === "monthly" ? p.nM : mode === "annual" ? p.nA : p.nS;
        const btn = p.legal
          ? `<button type="button" class="btn ${p.cls}" style="width:100%;" data-legal="${p.legal}">${p.cta}</button>`
          : `<a href="${p.href}" class="btn ${p.cls}" style="width:100%;">${p.cta}</a>`;
        return `
          <div class="price-col ${p.highlight ? "highlight" : ""}">
            <div class="price-name">
              <span>${p.name}</span>
              ${p.badge ? `<span class="price-badge">${p.badge}</span>` : ""}
            </div>
            <p class="price-summary">${p.desc}</p>
            <div class="price-figure">
              <span class="price-num">${val}</span>
              <span class="price-unit">${unit}</span>
            </div>
            <div class="price-note mono">${note}</div>
            <ul class="price-list">${p.feats.map(f => `<li><span>${f}</span></li>`).join("")}</ul>
            ${btn}
          </div>
        `;
      }).join("");
      priceMatrix.querySelectorAll("[data-legal]").forEach(b => b.addEventListener("click", () => openLegal(b.dataset.legal)));
    }

    document.querySelectorAll(".billing-opt").forEach(btn => {
      btn.addEventListener("click", () => {
        document.querySelectorAll(".billing-opt").forEach(b => b.classList.remove("active"));
        btn.classList.add("active");
        renderPricing(btn.dataset.billing);
      });
    });
    renderPricing("season");
  }

  // ---------- TEAM CODE & LEGAL MODALS ----------
  const openModal = (id) => $(id)?.classList.add("open");
  const closeModal = (id) => $(id)?.classList.remove("open");

  document.querySelectorAll("[data-open-join]").forEach(btn => {
    btn.addEventListener("click", () => {
      mobileNav?.classList.remove("open");
      openModal("joinModal");
      setTimeout(() => $("joinCodeInput")?.focus(), 80);
    });
  });

  $("joinCodeForm")?.addEventListener("submit", (e) => {
    e.preventDefault();
    const code = ($("joinCodeInput")?.value || "").trim().toUpperCase();
    if (code) window.location.href = `/app?join=${encodeURIComponent(code)}`;
  });

  const LEGAL = {
    privacy: {
      title: "Privacy Policy",
      html: `<p>goWaterPolo IQ stores only the account details required to run training progress, team rosters, playbooks, and film study. We never sell athlete or parent data to third parties. Team playbooks and rosters remain private to authorized team members. Contact <strong style="color:#00d4ff;">support@gowaterpolo.com</strong> for data export or deletion.</p>`
    },
    terms: {
      title: "Terms of Service",
      html: `<p>Monthly and Annual plans renew automatically until canceled. 3-Month Season Passes provide 90 days of full access for the selected season. Coaches and programs retain ownership of their custom playbooks and notes. Contact <strong style="color:#00d4ff;">support@gowaterpolo.com</strong> with questions.</p>`
    },
    contact: {
      title: "Club & Program Inquiries",
      html: `<p>Setting up a club, high school, college, or professional roster? Reach us directly at <strong style="color:#00d4ff;">coaches@gowaterpolo.com</strong> or jump into the app to explore immediately.</p><a href="/app" class="btn btn-cyan" style="width:100%;margin-top:14px;">Launch App</a>`
    }
  };

  function openLegal(key) {
    const item = LEGAL[key] || LEGAL.contact;
    if ($("legalTitle")) $("legalTitle").textContent = item.title;
    if ($("legalBody")) $("legalBody").innerHTML = item.html;
    openModal("legalModal");
  }
  document.querySelectorAll("[data-legal]").forEach(b => b.addEventListener("click", () => openLegal(b.dataset.legal)));
  document.querySelectorAll("[data-close-modal]").forEach(b => b.addEventListener("click", () => closeModal(b.dataset.closeModal)));
  document.querySelectorAll(".modal-bg").forEach(bg => bg.addEventListener("click", (e) => { if (e.target === bg) bg.classList.remove("open"); }));
})();
