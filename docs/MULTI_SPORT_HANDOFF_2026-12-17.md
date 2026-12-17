# Multi-Sport Expansion Handoff Document

**Date:** `2026-12-17`
**Target Workspace Folders:**
- **Frontend (Expo / React Native / Web PWA):** `/Users/brandongrusd/gowaterpoloiq-app`
- **Backend (Cloudflare Worker / AI Services / Firestore Rules / Docs):** `/Users/brandongrusd/gowaterpoloIQ`

**Required Companion Docs (Read These First in Any New Chat):**
- `docs/MULTI_SPORT_ARCHITECTURE_AND_PORTING_GUIDE.md` — Platform coupling audit, 11-sport evaluation (`Futsal 5v5`, `Basketball`, `Lacrosse`, `Soccer`, `Field Hockey Hockey5s/Indoor/11v11`, `Football Flag/7s/8s/11v11`, `Team Handball`, `Ice Hockey`, `Ultimate Frisbee`, `Rugby`, `Volleyball`), and `SportConfig` contract.
- `docs/FIRESTORE_ARCHITECTURE.md` — Complete Firestore (`17` root collections + `8` subcollections), Cloudflare R2 (`gwpiq-film`), KV (`APP_STORE`), `AsyncStorage`, Worker API route index, and security rules spec.

---

## 1. Quick-Start Prompt for a New Conversation

Open a fresh Antigravity conversation in `/Users/brandongrusd/gowaterpoloIQ` (or with both workspaces open) and start with:

> Read `docs/MULTI_SPORT_HANDOFF_2026-12-17.md`, `docs/MULTI_SPORT_ARCHITECTURE_AND_PORTING_GUIDE.md`, and `docs/FIRESTORE_ARCHITECTURE.md`. Use `/plan` so we stay on `feat/sport-config`, keep Water Polo 100% green, and extract `SportConfig` for Sport #2 (`<CHOOSE SPORT: e.g. Futsal 5v5 / Basketball 5v5 / Lacrosse / Soccer>`).

---

## 2. Verified Baseline Snapshot (`2026-12-17`)

| Item | Current Verified State |
| --- | --- |
| **Backend Repo (`gowaterpoloIQ`)** | Branch `main` synced (includes co-coach `assistantCoachUids` routes, strict Club/School team siloing, Web cookie precedence, auto-synced Beta Testers chat, and updated architecture docs) |
| **Frontend Repo (`gowaterpoloiq-app`)** | Branch `main` synced (Unified Board + `Clean` View, Blank default startup + `Plays & History` last-10 & Playbook search drawer, formation-aware auto-cap limits, permissive mouse/trackpad `X` conversion, `1ST`/`2ND` + `DRY`/`LOB`/`SHOT` labels + 1-tap `Labels` toggle, `InsightsDrawer` right handle & unblocked close `X`, Top `NotificationBellButton` across all screens, compact `CommsHubModal` + waveform `VoiceNotePlayer`, Chapter 10 female Coach Elena memo) |
| **Live Production Edge + Web PWA** | `https://iq.gowaterpolo.com` (`iq.gowaterpolo.com/app/`, Worker Version `76561bdd-79c6-4ded-808e-c74aeb60222a`) |
| **Physical iPad Release Build** | `com.gowaterpoloiq.app` installed on `Brandon 12.9` iPad Pro (`databaseSequenceNumber: 4020`) |
| **Backend Unit/Integration Suite** | `node --test server/tests/*.test.js` -> **71 passed, 0 failed** |
| **Frontend TypeScript Check** | `npx tsc --noEmit` -> **0 errors in app/src files** (1 pre-existing Expo template error at `components/ExternalLink.tsx:11`) |
| **Sport-Agnostic Systems Already Built** | Auth/Beta Gate (`gwp_session` cookie priority over `X-GWP-App-Key`, auto-synced `team-beta-testers` open beta chat), Co-Coach management (`assistantCoachUids` via `POST/DELETE /api/coach/teams/:teamId/coaches` & `RosterPane` UI), Strict Per-Team Playbook/Film/Chat Siloing (`?teamId=` scoping for multi-team Club + High School athletes), Unified Coach Board (Blank half-court startup + `Plays & History` last-10 & Playbook search drawer, `Clean` Focus View, formation-aware auto-cap limits, permissive touch/mouse/trackpad `O` & `X` recognition, `1ST`/`2ND` + pass/shot pills, auto-2nd drive detection, `Labels` toggle, `InsightsDrawer`), R2 Multipart Video + Signed Audio Streaming, Top-of-Screen `NotificationBellButton` + Context-Aware `FloatingCommsButton` + Compact `CommsHubModal` (`#0C4A84` / `#FFD43B` bubbles, waveform `VoiceNotePlayer`, horizontal 2D Play & Film carousels), In-App Notifications (`notifications`), Per-Player/Team Play Access Controls (`PlayAccessSheet`), Interactive Product Tours (`ProductTour`), 11-Chapter Animated Walkthrough (female Coach Elena Ch10 voice memo), Split First/Last Names, Leaderboard Ranking |
| **Pending Infrastructure Note** | `firebase deploy --only firestore:rules,firestore:indexes --project gwp-iq` returned `HTTP 403` from this CLI session; deploy updated `firestore.rules` and `firebase/firestore.indexes.json` from an owner/Firebase Rules Admin CLI/Console session before relying on direct client Firestore SDK reads/writes to `notifications` or `teamThreads`. Worker REST API already runs cleanly via service account. |

---

## 3. Core Architecture Decision: 1 Shared Codebase, Separate Deployments

**Do NOT fork separate codebases per sport.** Keeping one shared engine while stamping out separate branded deployments preserves ~75%–97% code reuse:

| Layer | Shared vs. Separate | Why |
| --- | --- | --- |
| **Source Code (`app` + `worker`)** | **1 Shared Codebase** | DLT homography (`homography.ts`), `Wide View` off-screen corner math, 2-Pass Gemini pipeline (`geminiVideoService.js`), live pen-lift sketch conversion, shot-aim geometry, Voice Memos, Notifications, Comms, and Play Access Controls ship improvements to every sport at once. |
| **Sport Definitions** | **Modular `SportConfig` Packs** | Each sport provides a data/component pack (`water-polo`, `futsal`, `basketball`, `lacrosse`, `soccer`, `field-hockey`, `football`, etc.). |
| **Expo Build Target & Store App** | **Separate App Store / Play Store Listing** | Dynamic `app.config.js` keyed by `APP_SPORT` builds dedicated apps (`com.gofutsaliq.app`, `com.gobasketballiq.app`, `com.golaxiq.app`) with native sport vocabulary and zero multi-sport UI clutter. |
| **Cloudflare Worker + R2 + KV** | **Separate `wrangler.toml` Env per Sport** | Same `worker/index.js` code deployed with `SPORT_ID=<sport>`, isolated R2 bucket, KV namespace, secrets, and billing. |
| **Firebase / Firestore Project** | **Separate Firebase Project per Sport** | Clean user auth pools, separate rate limits/quotas, tailored `playersPerSide` bounds (`3..15`), and zero risk of cross-sport data leaks. |

---

## 4. Step-by-Step Implementation Plan

### Phase 0 — Git Safety & Rules Baseline (Do First)
1. **Tag the known-good Water Polo release in both repos:**
   ```bash
   cd /Users/brandongrusd/gowaterpoloIQ && git tag v1.0-waterpolo-baseline
   cd /Users/brandongrusd/gowaterpoloiq-app && git tag v1.0-waterpolo-baseline
   ```
2. **Create a feature branch in both repos** so `main` stays releasable for live `iq.gowaterpolo.com` Water Polo fixes at all times:
   ```bash
   cd /Users/brandongrusd/gowaterpoloIQ && git checkout -b feat/sport-config
   cd /Users/brandongrusd/gowaterpoloiq-app && git checkout -b feat/sport-config
   ```
3. *(When credentialed on `gwp-iq`)* Deploy pending Firestore rules & composite indexes:
   ```bash
   cd /Users/brandongrusd/gowaterpoloIQ
   npx firebase-tools deploy --only firestore:rules,firestore:indexes --project gwp-iq
   ```

---

### Phase 1 — Extract `SportConfig` Inside Existing Folders (Water Polo as Pack #1)
Refactor **in place** inside `/Users/brandongrusd/gowaterpoloiq-app` and `/Users/brandongrusd/gowaterpoloIQ` first (no repo rename or Xcode/Wrangler path disruption yet). Water Polo must pass every check running as `sportId: "water-polo"` before adding Sport #2.

1. **Create Shared `SportConfig` Contract (`src/sports/types.ts` + server mirror `server/sports/sportConfig.js`):**
   - `sportId`, `brand` (`appName`, `bundleId`, `scheme`, `storagePrefix`),
   - `surface` (`aspectRatio`, half/full court dimensions, `goalKind: "cage" | "hoop" | "endzone" | "net"`, `behindGoalDepth`, court palette tokens, homography landmark metric coordinates),
   - `roster` (`minPerSide`, `maxPerSide`, `hasGoalie`, `ageFormats[]`, `positions[]`, zone numbering presets, `formations[]`),
   - `grammar` (`periods[]`, `defaultClockSec`, `passTypes[]`, `actionTypes[]`, defensive reaction plugin ID),
   - `ai` (`youtubeRequiredTerms[]`, `youtubeExcludeTerms[]`, Gemini visual/tactical prompt blocks),
   - `gamification` (`worlds[]`, `leaderboardCategories[]`, `achievements[]`, SFX/voice pack manifest).
2. **Create `src/sports/waterpolo/` & `server/sports/waterpolo.js`:**
   - Move/wrap `waterPoloFormat.ts/.js`, `POOL_*` court markings (`PoolBoard.tsx`, `PoolThumb.tsx`), 6 Water Polo `WORLDS` (`worlds.ts`), 13 `ACHIEVEMENT_CATALOG` badges, `ZoneLabView` presets, and Gemini prompt text out of hardcoded components into the Water Polo pack.
3. **Decouple Core Components to Consume Active `SportConfig`:**
   - **2D Surface Renderer:** Split surface SVG markings (`HalfCourtMarkings` / `FullCourtMarkings`) into a pluggable renderer selected by `SportConfig.surface` while keeping shared gesture canvas (`BoardCanvas.tsx`), keyframe playback (`playback.ts`), and SVG token caps (`100 × 68` coordinate engine).
   - **DLT Homography (`homography.ts` & `TraceFrameOverlay.tsx`):** Parameterize landmark metric definitions (`goalSideLeft`, `sixLeft`, etc. -> `config.surface.landmarks`) rather than fixed `20m` pool coordinates.
   - **AI Pipelines (`geminiVideoService.js` & `youtubeService.js`):** Inject `SportConfig.ai` prompt rules, shot-clock context, player slot rules, and YouTube query/exclude filters dynamically from active `SPORT_ID`.
   - **Token Scaling & Youth Format Resolver:** Ensure cap/token sizing scales cleanly on `390px` phones when a sport uses `8v8`, `10v10`, or `11v11` (`capScale`).
   - **Backend Data & Rules Prep (`firestore.rules` & `workerDataService.js`):** Generalize `playersPerSide` bounds from `5..7` to `3..15` (supporting `3v3`, `5v5`, `7s`, `8s`, `10v10`, `11v11`, `15s`), support `sportId` metadata, and scope global leaderboard keys as `leaderboards/{sportId}_global` (preserving `leaderboards/global` alias for Water Polo).
4. **Gate Criteria Before Phase 2:**
   - `node --test server/tests/*.test.js` passes all 71+ tests (plus new `SportConfig` tests).
   - `npx expo export --platform web` succeeds cleanly.
   - Live Playwright visual check & iPad build show **zero visual/behavioral regressions** on Water Polo.

---

### Phase 2 — Implement Sport #2 (Fastest Launch Wedge)
Recommended **Tier-S (~94%–97% reuse)** first launch candidates:
- **Futsal (`5v5`, `4+GK`):** Fits existing 5-player/side density and `100×68` half/full court immediately; hardwood penalty arc gives ultra-high DLT homography accuracy; `4s` restarts match Blitz clock.
- **Basketball (`5v5` / Youth `3v3`/`4v4`):** Massive commercial market; requires adding `"screen"` (T-bar) & `"dribble"` stroke/path visuals, `hoop` target, weak-side help defense reaction, and `2-3`/`3-2` Zone Lab presets.
- **Lacrosse (`6v6` / `Box Sixes` / `10v10`):** Nearly identical perimeter/EMO grammar + crease goalie tracking; requires behind-cage `"X"` canvas margin (`behindGoalDepth`).

*(Also ready in `MULTI_SPORT_ARCHITECTURE_AND_PORTING_GUIDE.md`: **Field Hockey `Hockey5s`/`Indoor 6v6`/`11v11`** and **American Football `Flag 5v5`/`7s`/`8-Man 8s`/`11v11`**.)*

Per-Sport Build Checklist for any new Sport Pack (`packages/sport-<id>` or `src/sports/<id>`):
1. SVG Half & Full Playing Surface markings + Theme color palette (`surface`)
2. Homography Metric Landmarks (min 4 primary + 4 secondary visible landmarks)
3. Roster Formations, Positions, Divisions/Age Formats (`playersPerSide`), and Role Names (`roster`)
4. Action/Pass Grammar, Shot/Reaction Clock Rules, and Deterministic Defense Reaction Plugin (`grammar`)
5. Gemini Pass 1/2 Vision Prompts, Sketch/Voice-to-Play Prompts, Curated YouTube Filter + Starter Film Catalog (`ai`)
6. Starter Playbook (`15–30` foundational plays + pre-generated Gemini TTS audio briefs) + Starter Drill Library (`worlds` + 6 categories + SFX/voice callouts)
7. Updated Onboarding Walkthrough & Screen Tours driven from `SportConfig` labels/previews

---

### Phase 3 — Multi-Target Build, Cloud Environments & Store Config
1. **Replace static `app.json` with dynamic `app.config.js`:**
   - Read `process.env.APP_SPORT || "water-polo"` to dynamically select:
     - `name`, `slug`, `scheme`
     - `ios.bundleIdentifier` (e.g., `com.gofutsaliq.app`, `com.gobasketballiq.app`)
     - App icon, splash background, and permission usage strings (`NSMicrophoneUsageDescription`, etc.)
     - `EXPO_PUBLIC_SPORT_ID` & default API origin (`https://iq.gosport.com`)
2. **Add `wrangler.toml` environments per sport** (deployed from the same `gowaterpoloIQ` Worker codebase):
   - Set `[env.<sport>.vars]` (`SPORT_ID`, `FIREBASE_PROJECT_ID`, `COACH_INVITE_CODE`)
   - Bind dedicated `APP_STORE` KV namespace + `FILM_MEDIA` R2 bucket + route/custom domain
   - Set per-sport Wrangler secrets (`GEMINI_API_KEY`, `FIREBASE_API_KEY`, `FIREBASE_SERVICE_ACCOUNT_JSON`, `YOUTUBE_API_KEY`, `SESSION_SIGNING_SECRET`, `APP_ACCESS_KEY`, `ALLOWED_BETA_EMAILS`, `ADMIN_EMAILS`).
3. **Provision Dedicated Firebase Project per Sport:**
   - Enable Email/Password Identity Toolkit auth + Cloud Firestore, then deploy shared `firestore.rules` and `firebase/firestore.indexes.json`.

---

### Phase 4 — Optional Clean Monorepo Consolidation (Once 2+ Sports Are Active)
Once Water Polo + Sport #2 are both shipping smoothly, optionally consolidate into a brand-neutral parent directory (e.g., `/Users/brandongrusd/gosportsiq/`):
- `apps/mobile/` (Expo + iOS/Android)
- `apps/worker/` (Cloudflare Worker + Node dev server + tests)
- `packages/core/` (shared `SportConfig` types, DLT math, `100×68` canvas coordinate math)
- `packages/sports/` (`water-polo/`, `futsal/`, `basketball/`, `lacrosse/`, ...)

*(Do NOT reorganize folders mid-refactor; finish Phase 1 & Phase 2 in the current two repos first so nothing breaks live deploys or Xcode signing.)*

---

## 5. Standard Build, Test & Deploy Commands (Verified)

```bash
# 1. Backend tests (run in /Users/brandongrusd/gowaterpoloIQ)
cd /Users/brandongrusd/gowaterpoloIQ && node --test server/tests/*.test.js

# 2. Frontend TypeScript check (run in /Users/brandongrusd/gowaterpoloiq-app)
cd /Users/brandongrusd/gowaterpoloiq-app && npx tsc --noEmit

# 3. Export Expo Web PWA & mirror into Worker ASSETS
cd /Users/brandongrusd/gowaterpoloiq-app && npx expo export --platform web --clear
rm -rf /Users/brandongrusd/gowaterpoloIQ/public/app
cp -R /Users/brandongrusd/gowaterpoloiq-app/dist /Users/brandongrusd/gowaterpoloIQ/public/app

# 4. Deploy Cloudflare Worker
cd /Users/brandongrusd/gowaterpoloIQ && env -u http_proxy -u https_proxy -u HTTP_PROXY -u HTTPS_PROXY npx wrangler deploy

# 5. Build & install Release iOS to connected USB iPad (example UDID: Brandon 12.9)
cd /Users/brandongrusd/gowaterpoloiq-app
xcodebuild -workspace ios/goWaterPoloIQ.xcworkspace -scheme goWaterPoloIQ -configuration Release -destination 'id=00008103-0012183E22A0801E' -derivedDataPath ios/build DEVELOPMENT_TEAM=Y88RY8G5WA build
xcrun devicectl device install app --device 00008103-0012183E22A0801E ios/build/Build/Products/Release-iphoneos/goWaterPoloIQ.app

# 6. Git push (bypass local proxy vars if configured on host)
env -u http_proxy -u https_proxy -u HTTP_PROXY -u HTTPS_PROXY git push origin <branch>
```
