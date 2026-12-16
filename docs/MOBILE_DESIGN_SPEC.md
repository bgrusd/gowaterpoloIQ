# goWaterPolo IQ — iPhone & Android Mobile Design System & Architecture Spec

**Version:** 1.0  
**Targets:** iPhone (iOS HIG, `393×852` / `852×393`) & Android (Material 3, `360×800` – `412×915` Portrait & Landscape)  
**Deliverables:**
1. **Live Phone Web / PWA Client (`/mobile`)** wired directly to the `goWaterPolo IQ` API (`/api/*`) inside this repository (`public/mobile/*`).
2. **Interactive Phone Device Lab (`/mobile/preview`)** to test iPhone 16 Pro & Android Pixel live in both **Portrait** and **Landscape**, **Night Session** & **Pool Deck**, and **Coach** & **Player** roles.
3. **Expo React Native (`gowaterpoloiq-app`) Responsive Porting Blueprint** (Section 6) so the exact same responsive layout & touch mechanics drop straight into the native iOS/Android Expo app.

---

## 1. Feature Parity & Role-Based Mobile Navigation

### Role-Based 4-Tab Shell
| Role | Primary Destinations | Portrait Chrome | Landscape Chrome (`height ≤ 500px`) |
| :--- | :--- | :--- | :--- |
| **Coach** | `Board` · `Playbook` · `Film` · `Team` | Compact `48px` top bar + `58px` (+ `safe-bottom`) bottom tab bar | **Zero top/bottom bars** — `54px` (+ `safe-left`) **Left Nav Rail** + full-height center workspace + `56px` (+ `safe-right`) **Right Tool/Action Rail** |
| **Player** | `Train` · `Playbook` · `Film` · `Me` | Same | Same |

### Full Feature Parity Across All 5 Surfaces
1. **Coach Board:** `Move` vs Unified `Draw` (drag cap = swim route, drag ball = pass/shot with snap-to-cap & snap-to-goal-cage, drag open water = freehand ink), always-visible 4-color ink strip (`#FFD43B`, `#38D6F5`, `#FFFFFF`, `#FF5D5D`), `Erase`, `Clear` menu (`Clear ink` / `Clear routes` / `Blank pool` with Undo), `Undo` / `Redo`, 1-tap `Add` (`+O`, `+X`, `+GK`, `+Ball`), step playback, editable play title, AI Text-to-Play builder (`/api/coach/text-to-play`), and On-Demand **Insights** (`Steps` / `Review` / `Spotlight` / `Counters`) with clean numbered circular Review Pins (`1`, `2`, `3`) using radial cap-collision avoidance.
2. **Playbook Hub:** Live `/api/playbook` library (`6-on-5`, `6-on-6`, `Defense`, `Counter`, `5-on-5`), **Zone Lab** interactive cage-split blocking geometry (`1-on-1`, `M-Drop`, `2-4 Drop`, `Gapping`), **Situations** (`2m Defense`, `Pick & Drive`, `5-Lane Counter`, `6m Direct`), and **Glossary**. Every play previews with animated steps and opens directly on the Coach Board.
3. **Film Room:** Live `/api/ai/film-library` + YouTube Search (`/api/youtube/search`) + Synced Match Film & 2D Tactical Pool Radar + clickable event timeline chips (`playStartSec` / `outcomeSec` / `HD` refinement badge) + Coach Notes banner + Re-scan trigger.
4. **Train IQ Arena (Player):** Live `/api/drills` (250 tactical drills) across 4 timed modes (`Pause & Predict`, `Blitz Coverage ID`, `Shot-Clock Crunch`, `Pass-Lane Radar`), millisecond reaction-time telemetry (`/api/attempts`), one-handed portrait cap quick-chips + direct pool tapping, instant tactical rationale & XP/Streak/IQ rating tracking.
5. **Team (Coach) & Me (Player):** Live `/api/coach/teams`, `/api/leaderboard`, `/api/profile`, shareable Join Code card, squad roster with IQ/Accuracy/RT telemetry, **Night Session / Pool Deck** theme switcher, and **Coach / Player** role switcher.

---

## 2. Portrait vs. Landscape Layout Architecture

| Surface | Portrait (`393×852` / `360×800`) | Landscape (`852×393` / `800×360`) |
| :--- | :--- | :--- |
| **Coach Board** | Top play bar (`48px`) -> Full-width `100:68` SVG Pool (`~256px` H) -> 2-row Thumb Tool Dock (`Move`, `Draw`, `Erase`, `Add`, `Clear`, `Play` + 4-color strip, `Undo`/`Redo`, `AI`) -> Bottom Sheet Insights (`Peek` / `Half` / `Full` detents) -> Bottom Tab Bar (`58px`). | Left `54px` Nav Rail -> **Full-Height Pool Canvas (`88%–94%` viewport height!)** with floating mini title/step pill -> Right `56px` Thumb Tool Rail -> `320px` Right Slide-Over Insights Drawer (keeping pool + Review pins live side-by-side). |
| **Playbook Hub** | Sticky search + sub-module pills (`Plays`, `Zone Lab`, `Situations`, `Glossary`) + 2-column SVG thumbnail grid. Tapping opens animated Play Sheet. | Compact combined top bar (`42px`) + 3-column Play grid; Play Detail & Zone Lab use a **55% / 45% side-by-side split** (live animated pool left, roles/steps/arm-block breakdown right). |
| **Film Room** | Sticky `16:9` YouTube player (`~215px`) -> Coach Notes strip -> Synced 2D Pool Radar (`~210px`) -> Horizontal Event Timeline Chips + Transport Controls. | **56% / 44% Cinema Split**: Left `56%` Match Video + Transport; Right `44%` Live Synced 2D Tactical Pool + Callout; Full-width compact Event Chip Scrubber docked along bottom (`44px`). |
| **Train IQ Arena** | Mode selector strip + compact HUD (`Shot Clock`, `RT ms`, `IQ`) -> Interactive 2D Pool -> Thumb-zone Cap Quick-Chips / 2×2 Tactical Answer Cards -> Instant feedback + `Next Drill`. | **56% / 44% Split**: Left `56%` Interactive 2D Pool + floating HUD; Right `44%` large hit-target Answer Cards + Rationale + bottom-right thumb-pinned `Next Drill` (zero vertical scrolling). |
| **Team / Me** | Single-column Hero Card (IQ ring / Join Code) + KPI strip + scrollable Roster / Skill Breakdown cards + Theme & Role controls. | **2-Column Master-Detail**: Left `38%` Squad/Profile Hero + Join Code + Theme/Role toggles; Right `62%` 2-column Roster / Telemetry & Leaderboard. |

### Zero-State-Loss Rotation Continuity Contract
- Single mounted SVG `<PoolEngine>` instance and persistent normalized coordinates (`x: 0..100`, `y: 0..68`) — never remounted on rotation, so active drawings, caps, undo stack, AI Insights results, and drill state survive Portrait ↔ Landscape flips with zero data loss.
- On orientation resize during an active IQ drill, pause the millisecond reaction timer for `400ms` during layout settle.

---

## 3. Dual-Theme Visual Design System

### Night Session (`[data-theme="night"]`, Default)
- **Surfaces:** `#050E1A` (`--bg`), `#0A1828` (`--bg-elevated`), `#0E2034` (`--surface`), `#13283F` (`--surface-muted`), `rgba(10,24,40,0.88)` floating HUD glass with `blur(16px)`.
- **Accents:** `#38D6F5` (Pool Cyan active/selection), `#FFD43B` (Whistle Gold primary CTA / ball / 5m line), `#2BD99A` (Success), `#FF5D5D` (Danger / 2m line).
- **Typography:** `#F4F8FC` primary ink, `#A6BED6` secondary, `#6C86A3` muted.

### Pool Deck (`[data-theme="deck"]`, Outdoor Sunlight Mode)
- **Strictly Opaque Surfaces:** `#E3EEF8` deck base, `#F2F7FC` elevated bars, `#FFFFFF` primary cards/rails/sheets (`backdrop-filter: none` everywhere so sunlight never washes out chrome).
- **Crisp Structural Borders:** `1.5px` `#9EB9D4` / `#071526` strong borders.
- **High-Contrast Ink & Accents:** `#071526` deep navy ink (15.8:1 contrast on `#FFFFFF`), `#0077C8` competition water blue, `#FFC400` deck gold paired exclusively with `#071526` ink.

### Typography & Touch Targets
- **Fonts:** `Barlow Condensed` (display KPIs, play titles, cap numbers), `DM Sans` (UI controls, coaching notes), `JetBrains Mono` (`tabular-nums` shot clocks, millisecond RT, timestamps).
- **Wet-Finger Targets:** Minimum `44×44px` (iOS HIG) / `48×48px` primary Android CTAs; expanded invisible SVG hit circles (`r = 6.2` SVG units ≈ `46px` diameter on 393px width).

---

## 4. Water Polo Pool SVG Grammar & Phone Touch Mechanics

- **Canonical `viewBox="0 0 100 68"`** attacking upward toward a clean rounded top goal cage (`x: 39..61`, `y: 2.2..7.5`) with merged net mesh and **zero `"CAGE"` text labels**.
- **Regulation Markings:** Goal line `y=7.5`, red `2m` line `y=16.5`, gold `5m` line `y=30.0`, dashed white `6m` line `y=34.5`, subtle lane lines.
- **Finger-Offset Drag Lift (Phone Touch):** When dragging a cap with a finger (`pointerType === 'touch'`), lift the visual cap `-26px` upward above the fingertip while displaying a precision drop-reticle ring at the true pool coordinate so the user's thumb never occludes placement.
- **Voronoi Nearest-Cap Hit Resolution:** Prioritize the nearest cap centroid within `24px` (prioritizing the ball in `Draw` mode for effortless pass/shot arrows).
- **Unified Smart Draw:** Drag cap -> cyan swim polyline (`#7AE7FF`) with tip-trimmed arrowhead; drag ball -> gold dashed pass (`#FFD43B`) snapping to teammate cap (`r=7.5u`) or solid shot snapping to goal cage (`y<=10`); drag water -> freehand coach ink in active 4-color swatch.
- **Clean Review Pins (`1`, `2`, `3`):** Circular numbered badges with radial cap-collision avoidance (`minDist >= 6.8u`), shown only when Insights is open on the `Review` tab.

---

## 5. Safe-Area & PWA Configuration

- `<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover">`
- CSS `env(safe-area-inset-top/right/bottom/left)` applied to top bar, bottom tab bar, landscape left/right rails, and drawers so Dynamic Island, rounded corners, home indicator, and Android gesture bars never overlap interactive controls.
- `touch-action: none` on `.pool-stage` and `overscroll-behavior: none` on `html, body` to prevent Safari pull-to-refresh during downward cap drags.
- Installable Web App Manifest (`public/mobile/manifest.json`) with `"orientation": "any"`, `"display": "standalone"`, and `"theme_color": "#050E1A"`.

---

## 6. Native Expo React Native (`gowaterpoloiq-app`) Porting Blueprint

Once `gowaterpoloiq-app` is updated for iPhone & Android phones:

1. **Orientation Unlock (`app.json` + `app/_layout.tsx`):**
   - Change `"orientation": "landscape"` to `"orientation": "default"`, set `"ios.requireFullScreen": false`, and configure Android `configChanges="keyboard|keyboardHidden|orientation|screenSize|screenLayout|smallestScreenSize"`.
   - Call `ScreenOrientation.lockAsync(OrientationLock.ALL_BUT_UPSIDE_DOWN)` when `shortSide < 600`.
2. **Add `src/hooks/useDeviceLayout.ts`:**
   - Compute `shortSide = Math.min(width, height)`, `isPhone = shortSide < 600`, `isLandscape = width > height`, `navMode = isPhone && !isLandscape ? 'bottom-tabs' : 'left-rail'`, `insightsMode = isPhone && !isLandscape ? 'bottom-sheet' : 'side-drawer'`, `galleryColumns = isPhone ? (isLandscape ? 3 : 2) : (isLandscape ? 4 : 3)`, `filmSplitMode = isLandscape || !isPhone ? 'side-by-side' : 'stacked'`, and `dragLiftOffsetY = isPhone ? -32 : 0`.
3. **Adaptive Tab Shell (`app/(tabs)/_layout.tsx`):**
   - Render Bottom Tab Bar (`49pt`/`56dp` + `insets.bottom`) when `navMode === 'bottom-tabs'`, and Left Navigation Rail (`56pt`/`52dp` + `insets.left`) when `navMode === 'left-rail'`. Keep `freezeOnBlur: true` and frame-0 `pendingLeaf` highlight.
4. **Board & Canvas (`board.tsx`, `BoardCanvas.tsx`, `CapMenu.tsx`, `Sheet.tsx`):**
   - Dock tools cleanly (2-row bottom thumb dock in Portrait, right thumb column in Landscape) instead of free-floating iPad toolbars on phones.
   - Add `-32pt` finger-offset drag lift + 2-finger pinch zoom (`1.0×–2.2×`) + `gestureEnabled: false` to block iOS swipe-back while drawing.
   - Support 3-detent bottom sheet (`52pt` / `44%` / `85%`) in Portrait and `320pt` side drawer in Landscape in `Sheet.tsx`.
5. **Playbook, Film & Drills:**
   - Keep `PoolThumbPure` 120fps rules intact (`shouldRasterizeIOS` off, `removeClippedSubviews={false}`, exact `getItemLayout` keyed by `galleryColumns`).
   - Keep a **single persistent `<YouTubePlayer />`** across orientation changes in `FilmViewer.tsx` (flip container `flexDirection` only).
   - Add Portrait Cap Quick-Chips (`#1–#6` / `Shoot`) and a `400ms` orientation-settle RT timer guard in `DrillSession`.


---

## 7. Player Playtest Feedback Parity Fixes (Live in Backend + `/mobile`, Ready for `gowaterpoloiq-app`)

1. **Quick-Start 4-Step Interactive Tutorial:** Auto-opens once on first entry to Player Train (persisted) and always replayable via `? Guide` in Train HUD & `Me` tab. Explains cap colors, Offense vs Defense tapping, resizable "Why?", and XP Locker rewards.
2. **Strictly ≤ 4 "Why?" Options (Global Backend + Client Fix):** Updated [`server/playbooks/tacticalLibrary250.js`](file:///home/antigravity/bgrusd/gowaterpoloIQ/server/playbooks/tacticalLibrary250.js) (`buildBalancedShuffledWhyOptions`) so all 250 drills return **exactly 4** shuffled choices (always preserving `correctDefenseId` + 3 distractors).
3. **Unmistakable Bright Red / Emerald Green Verdict Feedback:** Wrong "Why?" picks turn solid crimson (`#D92638`) with horizontal shake + `✗ YOUR PICK` pill while highlighting the true answer solid emerald (`#109E6B`) with `✓ CORRECT`, paired with a bold red/green Result Banner.
4. **Resizable / Peekable "Why?" Panel (Never Covers the Pool):** Portrait keeps the pool pinned above the "Why?" card with `👁 Peek Pool` / `Compact` / `Full` controls; Landscape shows a continuous 52/48 side-by-side split so the pool is always 100% visible while answering "Why?".
5. **Bulletproof Defense Cap Clicking:** Added `interactiveSide` to backend drills and layered Defense (`X1–X6`) + `GK` caps ON TOP of Offense caps in SVG DOM order during Defense drills, added blue Defense Quick-Pick chips (`X1–X6`, `GK`), and replaced confusing `"#X is covered. Look weak side"` errors on wrong-side taps with a clear coaching nudge (`"Defense Read! Tap a BLUE defender (X1–X6 or GK)"`). *(For `gowaterpoloiq-app`: ensure `PoolBoard.tsx` binds `onTapTarget` to defense/GK caps whenever `drill.side === "defense"` rather than filtering to offense caps only!)*
6. **Challenging Offense Difficulty Tiers (`Club` / `Varsity` / `Pro`):** Added difficulty & side (`Mix`/`Off`/`Def`) toggles. `Varsity` (`1.25× XP`) and `Pro` (`1.5× XP`) tighten realistic defender lane shading so offense reads require genuine tactical reading instead of clicking one blatantly unguarded dot.
7. **Persistent Lifetime XP, 7-Tier Leveling & Spendable XP Locker:** Auto-saves `totalXp`, `spendableXp`, `level`, `streak`, and `unlockedIds` in `localStorage` + `/api/attempts`. Players level up (`Rookie` → `Olympic IQ Mind`) and spend XP in the `Me` XP Locker to unlock & equip live Pool Water Skins (`Stadium Night`, `Turquoise Fast-Pool`, `Championship Gold`, `Stealth Carbon`) and Profile Rank Badges.
