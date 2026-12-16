/* ==========================================================================
   goWaterPolo IQ — Phone-Optimized 2D Water Polo Pool SVG & Touch Engine
   Canonical viewBox: 0 0 100 68 (attacking upward toward rounded goal cage)
   Zero "CAGE" text labels · Finger-Offset Drag Lift · Unified Smart Draw
   ========================================================================== */

(function (global) {
  "use strict";

  const VB_W = 100;
  const VB_H = 68;
  const SVG_NS = "http://www.w3.org/2000/svg";

  function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
  }

  // Map data y (0..60 or 0..68) safely into pool water coordinates (y: 8.5..63.5)
  function mapY(y) {
    const n = Number(y);
    if (!Number.isFinite(n)) return 30;
    return clamp(n, 6.0, 64.0);
  }

  function mapX(x) {
    const n = Number(x);
    if (!Number.isFinite(n)) return 50;
    return clamp(n, 6.0, 94.0);
  }

  function esc(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  // Radial collision-avoidance for numbered Review Pins (1, 2, 3)
  function resolveIssuePinPosition(pin, caps) {
    const base = { x: mapX(pin.x ?? 50), y: mapY(pin.y ?? 26) };
    const all = caps || [];
    const minDist = 7.4;
    const isClear = (cx, cy) =>
      all.every((c) => Math.hypot(cx - c.x, cy - c.y) >= minDist);

    if (isClear(base.x, base.y)) return base;

    for (let r = 6.5; r <= 14; r += 3.5) {
      for (let deg = 0; deg < 360; deg += 45) {
        const rad = (deg * Math.PI) / 180;
        const tx = clamp(base.x + Math.cos(rad) * r, 9, 91);
        const ty = clamp(base.y + Math.sin(rad) * r, 12, 60);
        if (isClear(tx, ty)) return { x: tx, y: ty };
      }
    }
    return base;
  }

  // Tip-trimmed polyline + filled arrowhead geometry
  function buildArrowMarkup(points, color, opts = {}) {
    if (!points || points.length < 2) return "";
    const dashed = opts.dashed ? 'stroke-dasharray="2.4 1.5"' : "";
    const width = opts.width || 1.1;
    const opacity = opts.opacity ?? 0.94;
    const trimEnd = opts.trimEnd ?? 4.2;

    const last = points[points.length - 1];
    const prev = points[points.length - 2];
    const dx = last.x - prev.x;
    const dy = last.y - prev.y;
    const segLen = Math.hypot(dx, dy) || 1;
    const ux = dx / segLen;
    const uy = dy / segLen;
    const actualTrim = Math.min(trimEnd, segLen * 0.45);
    const tipX = last.x - ux * actualTrim;
    const tipY = last.y - uy * actualTrim;

    let d = "";
    if (opts.curved && points.length === 2) {
      const mx = (points[0].x + tipX) / 2 - uy * 3.2;
      const my = (points[0].y + tipY) / 2 + ux * 3.2;
      d = `M ${points[0].x.toFixed(2)} ${points[0].y.toFixed(2)} Q ${mx.toFixed(2)} ${my.toFixed(2)} ${tipX.toFixed(2)} ${tipY.toFixed(2)}`;
    } else {
      const trimmed = points.slice(0, -1).concat([{ x: tipX, y: tipY }]);
      d = trimmed
        .map((p, i) => `${i === 0 ? "M" : "L"} ${p.x.toFixed(2)} ${p.y.toFixed(2)}`)
        .join(" ");
    }

    // Arrowhead triangle at tip
    const headLen = 2.6;
    const headW = 1.6;
    const bx = tipX - ux * headLen;
    const by = tipY - uy * headLen;
    const px = -uy * headW;
    const py = ux * headW;
    const headPts = `${tipX.toFixed(2)},${tipY.toFixed(2)} ${(bx + px).toFixed(2)},${(by + py).toFixed(2)} ${(bx - px).toFixed(2)},${(by - py).toFixed(2)}`;

    return `
      <g opacity="${opacity}">
        <path d="${d}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round" ${dashed} />
        <polygon points="${headPts}" fill="${color}" />
      </g>
    `;
  }

  // Static water, goal cage (ZERO "CAGE" text), lane lines, 2m/5m/6m lines
  function buildPoolBaseMarkup(isThumb = false) {
    const wallStroke = isThumb ? "rgba(255,255,255,0.22)" : "var(--pool-wall)";
    return `
      <rect x="3" y="7.5" width="94" height="58" rx="2.4" fill="transparent" stroke="${wallStroke}" stroke-width="0.6" />
      <!-- Merged lane lines -->
      <path d="M 22 7.5 V 65.5 M 36 7.5 V 65.5 M 50 7.5 V 65.5 M 64 7.5 V 65.5 M 78 7.5 V 65.5"
            fill="none" stroke="var(--pool-lane)" stroke-width="0.38" />
      <!-- Goal line (0m) -->
      <line x1="3" y1="7.5" x2="97" y2="7.5" stroke="var(--pool-line-goal)" stroke-width="0.9" />
      <!-- 2m Red Line -->
      <line x1="3" y1="16.5" x2="97" y2="16.5" stroke="var(--pool-line-2m)" stroke-width="0.82" />
      <circle cx="3" cy="16.5" r="1.0" fill="var(--pool-line-2m)" />
      <circle cx="97" cy="16.5" r="1.0" fill="var(--pool-line-2m)" />
      <!-- 5m Gold Line -->
      <line x1="3" y1="30.0" x2="97" y2="30.0" stroke="var(--pool-line-5m)" stroke-width="0.82" />
      <circle cx="3" cy="30.0" r="1.0" fill="var(--pool-line-5m)" />
      <circle cx="97" cy="30.0" r="1.0" fill="var(--pool-line-5m)" />
      <!-- 6m Dashed White Line -->
      <line x1="3" y1="34.5" x2="97" y2="34.5" stroke="var(--pool-line-6m)" stroke-width="0.62" stroke-dasharray="2.4 2.0" />
      ${isThumb ? "" : `
        <text x="95.4" y="15.3" text-anchor="end" fill="rgba(255,255,255,0.72)" font-family="JetBrains Mono, monospace" font-size="2.2" font-weight="700">2M</text>
        <text x="95.4" y="28.8" text-anchor="end" fill="rgba(255,255,255,0.72)" font-family="JetBrains Mono, monospace" font-size="2.2" font-weight="700">5M</text>
        <text x="95.4" y="38.0" text-anchor="end" fill="rgba(255,255,255,0.62)" font-family="JetBrains Mono, monospace" font-size="2.1" font-weight="700">6M</text>
      `}
      <!-- Clean Rounded Goal Cage (ZERO text labels) -->
      <path d="M 39 7.5 V 4.3 Q 39 2.2 41.2 2.2 H 58.8 Q 61 2.2 61 4.3 V 7.5"
            fill="rgba(255,255,255,0.08)" stroke="var(--pool-cage-frame)" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round" />
      <path d="M 43 2.3 V 7.5 M 47 2.3 V 7.5 M 50 2.3 V 7.5 M 53 2.3 V 7.5 M 57 2.3 V 7.5 M 39.2 4.8 H 60.8"
            fill="none" stroke="var(--pool-cage-net)" stroke-width="0.42" />
    `;
  }

  function buildBallMarkup(bx, by, interactive = false) {
    return `
      <g class="svg-ball-group" data-piece-type="ball" data-piece-id="BALL">
        <circle cx="${bx.toFixed(2)}" cy="${by.toFixed(2)}" r="2.15" fill="var(--ball-fill)" stroke="var(--ball-stroke)" stroke-width="0.58" />
        <path d="M ${(bx - 1.5).toFixed(2)} ${(by - 0.6).toFixed(2)} Q ${bx.toFixed(2)} ${(by + 0.5).toFixed(2)} ${(bx + 1.5).toFixed(2)} ${(by - 0.6).toFixed(2)}
                 M ${(bx - 1.3).toFixed(2)} ${(by + 0.9).toFixed(2)} Q ${bx.toFixed(2)} ${(by - 0.1).toFixed(2)} ${(bx + 1.3).toFixed(2)} ${(by + 0.9).toFixed(2)}"
              fill="none" stroke="var(--ball-stroke)" stroke-width="0.34" />
        ${interactive ? `<circle cx="${bx.toFixed(2)}" cy="${by.toFixed(2)}" r="5.6" fill="transparent" />` : ""}
      </g>
    `;
  }

  function buildCapMarkup(cap, kind, opts = {}) {
    const cx = mapX(cap.x);
    const cy = mapY(cap.y);
    const r = kind === "gk" ? 3.25 : kind === "defense" ? 3.35 : 3.5;
    const fill = kind === "gk" ? "var(--cap-gk-fill)" : kind === "defense" ? "var(--cap-def-fill)" : "var(--cap-off-fill)";
    const stroke = kind === "gk" ? "var(--cap-gk-stroke)" : kind === "defense" ? "var(--cap-def-stroke)" : "var(--cap-off-stroke)";
    const ink = kind === "gk" ? "var(--cap-gk-ink)" : kind === "defense" ? "var(--cap-def-ink)" : "var(--cap-off-ink)";
    const label = kind === "gk" ? "GK" : String(cap.num || cap.id || "");
    const fontSize = kind === "gk" ? 2.65 : kind === "defense" ? 2.95 : 4.1;

    const isSelected = opts.selectedId === cap.id;
    const isBallHolder = opts.ballHolder === cap.id;
    const isCorrect = opts.correctId === cap.id;
    const isWrong = opts.wrongId === cap.id;
    const isSpotlight = opts.spotlightId && opts.spotlightId === cap.id;
    const isDimmed = opts.spotlightId && opts.spotlightId !== cap.id;
    const isDefenseSelectable = opts.interactive && opts.interactiveSide === "defense" && (kind === "defense" || kind === "gk");

    let ring = "";
    if (isCorrect) {
      ring = `<circle cx="${cx.toFixed(2)}" cy="${cy.toFixed(2)}" r="${(r + 1.8).toFixed(2)}" fill="rgba(43,217,154,0.22)" stroke="#2BD99A" stroke-width="1.35" />`;
    } else if (isWrong) {
      ring = `<circle cx="${cx.toFixed(2)}" cy="${cy.toFixed(2)}" r="${(r + 1.8).toFixed(2)}" fill="rgba(255,59,78,0.25)" stroke="#FF3B4E" stroke-width="1.35" />`;
    } else if (isSelected || isSpotlight) {
      ring = `<circle cx="${cx.toFixed(2)}" cy="${cy.toFixed(2)}" r="${(r + 1.5).toFixed(2)}" fill="none" stroke="#38D6F5" stroke-width="1.05" />`;
    } else if (isBallHolder) {
      ring = `<circle cx="${cx.toFixed(2)}" cy="${cy.toFixed(2)}" r="${(r + 1.2).toFixed(2)}" fill="none" stroke="#FFD43B" stroke-width="0.9" />`;
    } else if (isDefenseSelectable) {
      ring = `<circle cx="${cx.toFixed(2)}" cy="${cy.toFixed(2)}" r="${(r + 1.25).toFixed(2)}" fill="none" stroke="rgba(56,214,245,0.68)" stroke-width="0.65" stroke-dasharray="1.6 1.2" />`;
    }

    const hitCircle = opts.interactive
      ? `<circle class="svg-target-hit" cx="${cx.toFixed(2)}" cy="${cy.toFixed(2)}" r="6.4" fill="transparent" />`
      : "";

    return `
      <g class="svg-cap-group" data-piece-type="${kind}" data-piece-id="${esc(cap.id)}" opacity="${isDimmed ? 0.35 : 1}">
        ${ring}
        <circle class="cap-body" cx="${cx.toFixed(2)}" cy="${cy.toFixed(2)}" r="${r}" fill="${fill}" stroke="${stroke}" stroke-width="0.82" />
        <text x="${cx.toFixed(2)}" y="${cy.toFixed(2)}" dy="0.35em" text-anchor="middle"
              fill="${ink}" font-family="Barlow Condensed, sans-serif" font-size="${fontSize}" font-weight="800" pointer-events="none">${esc(label)}</text>
        ${hitCircle}
      </g>
    `;
  }

  // Ultra-fast Playbook Gallery Thumbnail (Zero linearGradient, batched paths)
  function renderPoolThumbMarkup(play) {
    const steps = Array.isArray(play.steps) && play.steps.length ? play.steps : [];
    const first = steps[0] || { offense: [], defense: [] };
    const last = steps[steps.length - 1] || first;
    const focusSide = play.side === "defense" ? "defense" : "offense";

    let arrows = "";
    // Show chained swim movement from step 0 -> last for focused side
    const srcList = focusSide === "defense" ? (first.defense || []) : (first.offense || []);
    const dstList = focusSide === "defense" ? (last.defense || []) : (last.offense || []);
    for (const p0 of srcList) {
      const p1 = dstList.find((x) => x.id === p0.id);
      if (p1 && Math.hypot(p1.x - p0.x, p1.y - p0.y) >= 4.5) {
        arrows += buildArrowMarkup(
          [{ x: mapX(p0.x), y: mapY(p0.y) }, { x: mapX(p1.x), y: mapY(p1.y) }],
          "var(--arrow-swim)",
          { width: 0.95, opacity: 0.86, trimEnd: 3.4 }
        );
      }
    }
    // Show pass / shot arrows from steps
    for (const st of steps) {
      if (st.passFrom && st.passTo) {
        const all = [...(st.offense || []), ...(st.defense || [])];
        const a = all.find((x) => x.id === st.passFrom);
        const b = all.find((x) => x.id === st.passTo);
        if (a && b) {
          arrows += buildArrowMarkup(
            [{ x: mapX(a.x), y: mapY(a.y) }, { x: mapX(b.x), y: mapY(b.y) }],
            "var(--arrow-pass)",
            { dashed: true, curved: true, width: 1.0, opacity: 0.9, trimEnd: 3.6 }
          );
        }
      }
      if (st.shotTo && st.ballHolder) {
        const a = (st.offense || []).find((x) => x.id === st.ballHolder);
        if (a) {
          arrows += buildArrowMarkup(
            [{ x: mapX(a.x), y: mapY(a.y) }, { x: mapX(st.shotTo.x), y: mapY(st.shotTo.y) }],
            "var(--arrow-pass)",
            { width: 1.2, opacity: 0.95, trimEnd: 1.5 }
          );
        }
      }
    }

    const offDots = (first.offense || [])
      .map((c) => `<circle cx="${mapX(c.x).toFixed(1)}" cy="${mapY(c.y).toFixed(1)}" r="2.75" fill="var(--cap-off-fill)" stroke="var(--cap-off-stroke)" stroke-width="0.65" />`)
      .join("");
    const defDots = (first.defense || [])
      .map((c) => `<circle cx="${mapX(c.x).toFixed(1)}" cy="${mapY(c.y).toFixed(1)}" r="2.55" fill="var(--cap-def-fill)" stroke="var(--cap-def-stroke)" stroke-width="0.55" />`)
      .join("");
    const gkDot = `<circle cx="50" cy="10.2" r="2.5" fill="var(--cap-gk-fill)" stroke="var(--cap-gk-stroke)" stroke-width="0.55" />`;

    return `
      <svg class="pool-thumb-svg" viewBox="0 0 ${VB_W} ${VB_H}" aria-hidden="true">
        ${buildPoolBaseMarkup(true)}
        ${arrows}
        ${gkDot}
        ${defDots}
        ${offDots}
      </svg>
    `;
  }

  // Full tactical pool renderer (used by Board, Play Detail, Zone Lab, Film Radar, Train IQ)
  function renderPoolSvgMarkup(cfg) {
    const offense = cfg.offense || [];
    const defense = cfg.defense || [];
    const gk = cfg.gk === false ? null : (cfg.gk || { id: "GK", num: "GK", x: 50, y: 10.2 });
    const allCaps = [...offense, ...defense, ...(gk ? [gk] : [])];
    const interactive = Boolean(cfg.interactive);

    // Optional Zone Lab coverage cones
    let zoneCones = "";
    if (cfg.zoneOverlay) {
      const { shooter, blockPts, gkPts } = cfg.zoneOverlay;
      if (blockPts) {
        zoneCones += `<polygon points="${blockPts}" fill="rgba(56, 214, 245, 0.24)" stroke="#38D6F5" stroke-width="0.65" stroke-dasharray="1.8 1.2" />`;
      }
      if (gkPts) {
        zoneCones += `<polygon points="${gkPts}" fill="rgba(255, 212, 59, 0.20)" stroke="#FFD43B" stroke-width="0.65" />`;
      }
      if (shooter) {
        zoneCones += `<circle cx="${shooter.x}" cy="${shooter.y}" r="5.3" fill="none" stroke="#FFD43B" stroke-width="0.9" stroke-dasharray="1.8 1.2" />`;
      }
    }

    // Routes (swim, pass, shot, option)
    let routesMarkup = "";
    for (const r of cfg.routes || []) {
      const color =
        r.kind === "pass" || r.kind === "shot"
          ? "var(--arrow-pass)"
          : r.kind === "option"
          ? "var(--arrow-option)"
          : "var(--arrow-swim)";
      routesMarkup += buildArrowMarkup(r.points, color, {
        dashed: r.kind === "pass" || r.kind === "option" || r.dashed,
        curved: r.kind === "pass",
        width: r.kind === "shot" ? 1.35 : r.kind === "pass" ? 1.15 : 1.05,
        opacity: r.kind === "option" ? 0.85 : 0.95,
        trimEnd: r.kind === "shot" ? 1.5 : 4.2
      });
    }

    // Freehand coach ink strokes
    let inkMarkup = "";
    for (const stroke of cfg.inkStrokes || []) {
      if (!stroke.points || stroke.points.length < 2) continue;
      const d = stroke.points
        .map((p, i) => `${i === 0 ? "M" : "L"} ${p.x.toFixed(2)} ${p.y.toFixed(2)}`)
        .join(" ");
      const dash = stroke.dashed ? 'stroke-dasharray="2.4 1.6"' : "";
      inkMarkup += `<path d="${d}" fill="none" stroke="${esc(stroke.color || "#FFD43B")}" stroke-width="${stroke.width || 1.35}" stroke-linecap="round" stroke-linejoin="round" ${dash} opacity="0.94" />`;
    }

    // Live preview stroke while drawing
    let previewMarkup = "";
    if (cfg.previewStroke) {
      const ps = cfg.previewStroke;
      if (ps.kind === "ink" && ps.points.length >= 2) {
        const d = ps.points.map((p, i) => `${i === 0 ? "M" : "L"} ${p.x.toFixed(2)} ${p.y.toFixed(2)}`).join(" ");
        previewMarkup = `<path d="${d}" fill="none" stroke="${esc(ps.color)}" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round" ${ps.dashed ? 'stroke-dasharray="2.4 1.6"' : ""} />`;
      } else if (ps.points && ps.points.length >= 2) {
        const color = ps.kind === "pass" || ps.kind === "shot" ? "#FFD43B" : ps.dashed ? "#FFFFFF" : "#7AE7FF";
        previewMarkup = buildArrowMarkup(ps.points, color, {
          dashed: ps.kind === "pass" || ps.dashed,
          curved: ps.kind === "pass",
          width: ps.kind === "shot" ? 1.35 : 1.1,
          trimEnd: 1.5
        });
      }
      if (ps.snapTarget) {
        previewMarkup += `<circle cx="${ps.snapTarget.x.toFixed(2)}" cy="${ps.snapTarget.y.toFixed(2)}" r="5.2" fill="none" stroke="#FFD43B" stroke-width="1.1" />`;
      }
    }

    // Interactive Goal Cage target hit box (for IQ Drills "Shoot Goal")
    const goalTargetHit = cfg.goalInteractive
      ? `<rect class="svg-target-hit" data-piece-type="goal" data-piece-id="GOAL" x="37" y="1.5" width="26" height="9.5" rx="2"
               fill="${cfg.correctId === "GOAL" ? "rgba(43,217,154,0.28)" : cfg.wrongId === "GOAL" ? "rgba(255,93,93,0.28)" : "transparent"}"
               stroke="${cfg.highlightGoal ? "#FFD43B" : "none"}" stroke-width="0.9" stroke-dasharray="2 1.2" />`
      : "";

    // Caps — layer the active target side ON TOP so nearby caps never block taps!
    const capsMarkup =
      cfg.interactiveSide === "defense"
        ? [
            ...offense.map((c) => buildCapMarkup(c, "offense", cfg)),
            gk ? buildCapMarkup(gk, "gk", cfg) : "",
            ...defense.map((c) => buildCapMarkup(c, "defense", cfg))
          ].join("")
        : [
            gk ? buildCapMarkup(gk, "gk", cfg) : "",
            ...defense.map((c) => buildCapMarkup(c, "defense", cfg)),
            ...offense.map((c) => buildCapMarkup(c, "offense", cfg))
          ].join("");

    // Water polo ball
    let ballMarkup = "";
    if (cfg.showBall !== false) {
      let bx = cfg.ballPos?.x;
      let by = cfg.ballPos?.y;
      if ((bx == null || by == null) && cfg.ballHolder) {
        const holder = allCaps.find((c) => c.id === cfg.ballHolder);
        if (holder) {
          bx = mapX(holder.x + 3.4);
          by = mapY(holder.y - 2.4);
        }
      }
      if (bx != null && by != null) {
        ballMarkup = buildBallMarkup(bx, by, interactive);
      }
    }

    // Finger-Offset Drag Reticle (shows exact water drop point beneath lifted cap)
    let reticleMarkup = "";
    if (cfg.dragReticle) {
      const { x, y } = cfg.dragReticle;
      reticleMarkup = `
        <g pointer-events="none">
          <circle cx="${x.toFixed(2)}" cy="${y.toFixed(2)}" r="3.4" fill="rgba(56,214,245,0.16)" stroke="#38D6F5" stroke-width="0.7" stroke-dasharray="1.4 1.1" />
          <circle cx="${x.toFixed(2)}" cy="${y.toFixed(2)}" r="0.85" fill="#38D6F5" />
        </g>
      `;
    }

    // Numbered Circular Review Pins (1, 2, 3) — ONLY rendered when reviewPins array is non-empty
    let pinsMarkup = "";
    if (Array.isArray(cfg.reviewPins) && cfg.reviewPins.length) {
      pinsMarkup = cfg.reviewPins
        .map((pin, idx) => {
          const pos = resolveIssuePinPosition(pin, allCaps);
          const isActive = cfg.activeReviewPin === idx;
          const bg = isActive ? "var(--pin-active-bg)" : "var(--pin-bg)";
          return `
            <g class="svg-review-pin ${isActive ? "active" : ""}" data-review-pin="${idx}">
              <circle cx="${pos.x.toFixed(2)}" cy="${pos.y.toFixed(2)}" r="2.95" fill="${bg}" stroke="var(--pin-stroke)" stroke-width="0.85" />
              <text x="${pos.x.toFixed(2)}" y="${pos.y.toFixed(2)}" dy="0.36em" text-anchor="middle"
                    fill="var(--pin-ink)" font-family="JetBrains Mono, monospace" font-size="3.3" font-weight="800" pointer-events="none">${idx + 1}</text>
              <circle cx="${pos.x.toFixed(2)}" cy="${pos.y.toFixed(2)}" r="5.8" fill="transparent" />
            </g>
          `;
        })
        .join("");
    }

    return `
      <svg class="pool-svg" viewBox="0 0 ${VB_W} ${VB_H}" id="${esc(cfg.id || "")}">
        ${buildPoolBaseMarkup(false)}
        ${zoneCones}
        ${routesMarkup}
        ${inkMarkup}
        ${previewMarkup}
        ${goalTargetHit}
        ${reticleMarkup}
        ${capsMarkup}
        ${ballMarkup}
        ${pinsMarkup}
      </svg>
    `;
  }

  // Convert pointer clientX/clientY to SVG pool coordinates (0..100, 0..68)
  function clientToPool(svgEl, clientX, clientY) {
    const rect = svgEl.getBoundingClientRect();
    const x = ((clientX - rect.left) / Math.max(1, rect.width)) * VB_W;
    const y = ((clientY - rect.top) / Math.max(1, rect.height)) * VB_H;
    return { x: clamp(x, 3, 97), y: clamp(y, 2, 65.5) };
  }

  // Voronoi nearest cap / ball resolver
  function hitTestPiece(pt, state, preferBall = false) {
    const all = [
      ...(state.offense || []).map((c) => ({ ...c, kind: "offense" })),
      ...(state.defense || []).map((c) => ({ ...c, kind: "defense" })),
      ...(state.gk ? [{ ...state.gk, kind: "gk" }] : [])
    ];

    // Compute ball center
    let ballPt = state.ballPos || null;
    if (!ballPt && state.ballHolder) {
      const h = all.find((c) => c.id === state.ballHolder);
      if (h) ballPt = { x: mapX(h.x + 3.4), y: mapY(h.y - 2.4) };
    }

    if (preferBall && ballPt && Math.hypot(pt.x - ballPt.x, pt.y - ballPt.y) <= 6.2) {
      return { kind: "ball", id: "BALL", x: ballPt.x, y: ballPt.y };
    }

    let best = null;
    let bestD = 6.8; // generous phone hit radius (~26px radius = 52px diameter)
    for (const c of all) {
      const d = Math.hypot(pt.x - c.x, pt.y - c.y);
      if (d < bestD) {
        bestD = d;
        best = c;
      }
    }

    if (!best && ballPt && Math.hypot(pt.x - ballPt.x, pt.y - ballPt.y) <= 6.2) {
      return { kind: "ball", id: "BALL", x: ballPt.x, y: ballPt.y };
    }
    return best;
  }

  // Check if point is near any route or ink stroke (for Erase mode)
  function pointNearPolyline(pt, points, tol = 4.2) {
    if (!points || points.length < 2) return false;
    for (let i = 0; i < points.length - 1; i++) {
      const a = points[i];
      const b = points[i + 1];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const len2 = dx * dx + dy * dy || 1;
      const t = clamp(((pt.x - a.x) * dx + (pt.y - a.y) * dy) / len2, 0, 1);
      const px = a.x + t * dx;
      const py = a.y + t * dy;
      if (Math.hypot(pt.x - px, pt.y - py) <= tol) return true;
    }
    return false;
  }

  global.PoolEngine = {
    VB_W,
    VB_H,
    mapX,
    mapY,
    resolveIssuePinPosition,
    renderPoolThumbMarkup,
    renderPoolSvgMarkup,
    clientToPool,
    hitTestPiece,
    pointNearPolyline
  };
})(window);
