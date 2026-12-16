# Native Expo App (`gowaterpoloiq-app`) — All-Version Player Feedback Porting Guide

This guide pairs with the **already-live shared backend upgrades** in `bgrusd/gowaterpoloIQ` (`server/playbooks/tacticalLibrary250.js`, `server/services/xpProgression.js`, `worker/index.js`, `server/index.js`) and the **already-built `/mobile` PWA** (`public/mobile/*`).

Once `gowaterpoloiq-app` is opened locally or attached to this workspace, apply these 7 focused client changes so **iPadOS, iPhone, Android, and `/app` Web** match 100%:

---

## Already Live Globally via Backend API (Zero Client Change Needed)
1. **Strictly ≤ 4 "Why?" Options:** `GET /api/drills` now returns **exactly 4** shuffled choices in `defenseOptions` for all 250 drills (always preserving `correctDefenseId`).
2. **Explicit Side & Difficulty Metadata:** Every drill now returns `interactiveSide: "offense" | "defense"` and `difficulty: "club" | "varsity" | "pro"`.
3. **Server-Persisted Lifetime XP, Levels & Spendable Rewards:**
   - `POST /api/attempts` atomically awards XP, persists `totalXp`, `spendableXp`, `level`, `levelName`, `streak`, `bestStreak` into `activeProfile` (Cloudflare KV / local store), and returns `{ ok, xpGain, leveledUp, profile }`.
   - `GET /api/profile` returns `{ profile, rewards, levels }` with full lifetime XP and unlock state.
   - `POST /api/profile/unlock` with `{ rewardId }` spends `spendableXp` and unlocks/equips Pool Water Skins & Profile Badges across devices.

---

## 7 Client Changes to Apply in `gowaterpoloiq-app`

### 1. Fix Defense Player Clicking (`PoolBoard.tsx` & `DrillSession.tsx`)
**Root Cause:** In `PoolBoard.tsx`, `interactiveTargets` only wired tap targets to offensive caps (so on `drill.side === "defense"` drills, clicking a blue defender `X1–X6` or `GK` did nothing, while tapping a white offensive player triggered the fallback `"#X is covered. Look weak side."`).

- Pass `interactiveSide={drill.interactiveSide || drill.side}` into `<PoolBoard />`.
- In `PoolBoard.tsx`:
  - Render **Defense + GK caps AFTER (on top of) Offense caps** whenever `interactiveSide === "defense"` so adjacent white caps never steal touches.
  - Enable `onTapTarget(player.id)` on **all caps** (or all `interactiveSide` caps), and render a subtle dashed cyan selectable halo around blue defenders (`X1–X6`, `GK`) during defense drills.
- In `DrillSession.tsx`:
  - If `drill.side === "defense"` and the tapped `id` starts with `"O"` or is `"GOAL"`, do **not** mark wrong with `"is covered"` — display an inline coaching nudge: `"Defense Read! Tap a BLUE defender (X1–X6 or GK)."`.
  - Render blue `X1–X6` + `GK` quick-pick chips in Portrait when `drill.side === "defense"`.

### 2. Unmistakable Bright Red / Emerald Green "Why?" Verdicts (`DrillSession.tsx`)
- On `whyPickedId`:
  - Selected wrong option: `backgroundColor: "#D92638"`, `borderColor: "#FF6B7A"`, white bold text + `"✗ YOUR PICK"` pill + Reanimated horizontal shake (`translateX: [-6, 6, -4, 3, 0]`).
  - True `correctDefenseId` option: `backgroundColor: "#109E6B"`, `borderColor: "#4AE8AD"`, white bold text + `"✓ CORRECT"` pill + subtle spring pop.
  - Pair with a full-width top Result Banner (`#D92638` for `✗ WRONG "WHY?" READ` / `#109E6B` for `✓ LOCKED IN! +XX XP`).

### 3. Resizable / Peekable "Why?" Panel (`DrillSession.tsx` + `Sheet.tsx`)
- Never render a blocking full-screen modal over the pool during the `"why"` phase!
- In **Portrait / narrow viewports**: keep `<PoolBoard />` visible above a 3-state collapsible **"Why?" Tray** with `👁 Peek Pool` (`44pt` collapsed header strip) | `Compact` | `Full` controls (or draggable `Reanimated` sheet detents).
- In **Landscape / iPad**: use a persistent side-by-side split (`52–56%` Pool left, `44–48%` 4-option Why? panel right) so 100% of the pool remains visible at all times.

### 4. Interactive 4-Step Quick-Start Tutorial (`src/components/PlayerTutorialModal.tsx`)
- Auto-launch once when `!profile.tutorialDone` on first entry into `Train` (persist via `PATCH /api/profile { tutorialDone: true }` + `AsyncStorage`).
- Always replayable from a **`? Guide`** button in the Train HUD and `Me` screen.
- 4 concise slides: (1) Cap Colors & 2m/5m/6m Lines, (2) Offense vs. Defense Reads, (3) Resizable 4-Option "Why?" & Red/Green Feedback, (4) Persistent Lifetime XP, Levels & Spendable XP Locker.

### 5. Adaptive `Auto` Difficulty Ramp (`Auto | Club | Varsity | Pro`)
- Default Train mode to `difficulty: "auto"`:
  - **Warm-up / Learn (`Club`, 1.0× XP):** Start new sessions on foundational spacing so athletes learn comfortably.
  - **Streak ≥ 2 or 3+ right (`Varsity`, 1.25× XP):** Tighten nearest non-covering defender 24% closer into a realistic stunt/recovery angle.
  - **Streak ≥ 5 or 7+ right (`Pro`, 1.5× XP):** Prioritize late-clock (`≤ 8s`) & tight reads with 42% realistic defensive shading.
  - **2 misses in a row:** Gently step back down to `Club` warm-up reads.
- Keep manual `Auto | Club | Varsity | Pro` and `Mix | Off | Def` pills directly in the Train sub-bar.

### 6. Server-Synced Persistent XP, Levels & Spendable XP Locker (`app/(tabs)/me.tsx` & `src/context/AppContext.tsx`)
- Hydrate `totalXp`, `spendableXp`, `level`, `levelName`, `unlockedIds`, `equippedSkin`, `equippedBadge` from `GET /api/profile` on app boot and update directly from `POST /api/attempts` responses (so XP **always saves** across restarts and devices!).
- Add the **XP Locker** section inside `Me` calling `POST /api/profile/unlock { rewardId }` to unlock & equip Pool Water Skins (passed into `POOL_COLORS`) and Profile Rank Badges.

### 7. Responsive iPhone & Android Portrait + Landscape Shell
- Follow Section 6 of [`docs/MOBILE_DESIGN_SPEC.md`](file:///home/antigravity/bgrusd/gowaterpoloIQ/docs/MOBILE_DESIGN_SPEC.md) (`useDeviceLayout()`, `app.json` `"orientation": "default"`, Bottom Tabs in Phone Portrait ↔ Left Nav Rail in Phone Landscape).
