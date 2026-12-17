# Platform Architecture Audit & Multi-Sport Porting Guide

**Repositories Covered:**
- **Frontend (Expo / React Native / Web PWA):** `/Users/brandongrusd/gowaterpoloiq-app`
- **Backend, Edge Worker, AI & Storage:** `/Users/brandongrusd/gowaterpoloIQ`
- **Production Edge Domain:** `https://iq.gowaterpolo.com` (Web PWA served at `/app/`, REST & Media APIs at `/api/*`)

---

## Executive Summary

Approximately **70% of the platform infrastructure is already sport-agnostic**: authentication & closed-beta gating, Cloudflare Worker + KV + R2 multipart video streaming, Cloud Firestore persistence + security rules, Expo cross-platform UI (iOS/iPadOS/Web), gesture drawing canvas, pen-lift stroke sequence capture, DLT planar homography math, 2-pass Gemini video extraction, TTS audio synthesis & Range streaming, synced coach voice memos, multi-team playbook collections, and roster IQ analytics.

The remaining **~30% is coupled to Water Polo** across geometry/markings, cap counts (`4+GK` to `6+GK`), tactical action verbs (`swim`, `wet`, `dry`, `skip`, `lob`), period/shot-clock rules, YouTube search filters, Gemini prompts, and seed drill/playbook libraries. Extracting those touchpoints into a shared **`SportConfig`** registry enables porting to **Basketball, Soccer, Futsal, Lacrosse, Field Hockey (`11v11`, `Hockey5s`, `Indoor`), American Football (`Flag`, `7s`, `8-Man`, `11v11`)**, and several additional high-fit team sports (**Ice Hockey, Team Handball, Rugby, Volleyball, Ultimate Frisbee**) on top of one shared engine.

All core collaboration modules — **per-player/per-team Play Access Controls (`PlayAccessSheet`)**, **in-app Notifications (`notifications`)**, **context-aware Floating Comms (`CommsProvider` / `FloatingCommsButton` / `CommsHubModal`)**, and **R2 Voice Memos** — are **100% sport-agnostic** and ship ready for every sport on day one.

---

## 1. End-to-End Platform Architecture

```mermaid
flowchart TB
    subgraph Client["Frontend: gowaterpoloiq-app (Expo ~58.1.2 / RN 0.88.2 / Metro Web + iOS Native)"]
        UI["Navigation: app/(tabs)/_layout.tsx\nCoach: Board | Playbook | Film | Team\nPlayer: Train | Playbook | Film | Me"]
        Canvas["Tactical 2D Engine\nPoolBoard + PoolThumb + BoardCanvas + model.ts"]
        FilmUI["Film Studio & Homography\nFilmViewer + TraceFrameOverlay + homography.ts"]
        Walk["Onboarding Walkthrough & Tours\nWalkthroughModal + ProductTour"]
        Storage["Client Persistence\nAsyncStorage (gwpiq_*) + 45s Memory Cache"]
    end

    subgraph Edge["Cloudflare Edge: worker/index.js (wrangler.toml)"]
        Gate["Auth & Beta Gate\nHMAC gwp_session Cookie / Bearer / X-GWP-App-Key / 6h Media Sig"]
        KV["Cloudflare KV (APP_STORE)\nNon-Comms Cache + Local Fallback (0 Comms Ops in Prod)"]
        R2["Cloudflare R2 (FILM_MEDIA: gwpiq-film)\nVideos, Proxies, Thumbs, Voice Notes, TTS MP3s"]
        Assets["Static ASSETS (public/)\nWeb App (/app/), Playbook MP3s, Video"]
    end

    subgraph Cloud["External Managed Services"]
        FBAuth["Firebase Identity Toolkit\nEmail/Password Sign-In & Sign-Up"]
        Firestore["Cloud Firestore REST v1 (gwp-iq)\n17 Root Collections + 8 Subcollections"]
        Gemini["Google AI Studio / Vertex AI\ngemini-3.8-flash / gemini-4-hydrogen / 3.5-flash-lite / 2.5-flash-preview-tts"]
        YT["YouTube Data API v3 / Playlist RSS & IFrame"]
    end

    Client -->|HTTPS + Bearer / Cookie / X-GWP-App-Key| Gate
    Gate --> Assets
    Gate <--> KV
    Gate <--> R2
    Gate <--> FBAuth
    Gate <--> Firestore
    Gate <--> Gemini
    Gate <--> YT
```

---

## 2. Frontend Architecture Audit (`gowaterpoloiq-app`)

### 2.1 Framework, Build Targets & Entrypoint
- **Stack:** Pure **Expo (`~58.1.2`) + Expo Router (`~58.0.35`) + React Native (`0.88.2`) + React `19.3.0`** (Hermes + React Native New Architecture/Fabric enabled; no Capacitor).
- **Web Build:** Metro single-output export (`experiments.baseUrl: "/app"` in `app.json` / `app.config.js`), deployed into `gowaterpoloIQ/public/app/`.
- **Native iOS / iPadOS (`ios/`):** `goWaterPoloIQ.xcworkspace` (`com.gowaterpoloiq.app`, `LSMinimumSystemVersion 12.0`, `supportsTablet: true`, CocoaPods min target `16.4`).
- **Root Shell (`app/_layout.tsx`):** `SafeAreaProvider` → `AppProvider` (`src/theme.tsx`) → `ChromeProvider` → `UndoToastProvider` → `ProductTourProvider` → `<Stack>` + `<WelcomeModal />` + `<ProfileSheet />`.

### 2.2 Navigation & Role Gating (`app/(tabs)/_layout.tsx`, `src/ui/ChromeContext.tsx`)
- **Responsive Chrome:**
  - `isPhonePortrait` (`width < 768 && !isPhoneLandscape`): Bottom tab bar.
  - `isPhoneLandscape` (`height <= 520 && width > height`): Left icon rail (`56px`/`64px`).
  - `isWide` (`width >= 768 && !isPhoneLandscape`): Floating top-center `<TopTabBar />` (`topInset = max(insets.top, 10) + 64`).
  - `useHideChrome(shouldHide)` hides navigation chrome in full-screen drills, `PlayTheater`, `ZoneLab`, and `Present` / `Clean` focus views.
  - Persistent top-bar `<NotificationBellButton />` (`TopHeader`, wide `ipadChrome`, and Board top strip) surfaces unread share alerts & chat counts across every screen.
- **Role-Based Tabs (`role: "player" | "coach"`):**
  - **Coach:** `board` (`Board`), `playbook` (`Playbook`), `film` (`Film`), `team` (`Team`). Routes `index` and `me` redirect to `/(tabs)/board`; coach reaches profile/settings via top-left avatar (`ProfileSheet`).
  - **Player:** `index` (`Train`), `playbook` (`Playbook`), `film` (`Film`), `me` (`Me`). Routes `board` and `team` redirect to `/(tabs)`.
  - **Legacy/Alias Routes (`href: null`):** `coach.tsx`, `ranks.tsx` (re-exports `./me`).
- **Auth UI (`src/ui/ProfileSheet.tsx`):** Email/password sign-in/sign-up, API server URL override, light/dark toggle, Pool Deck Mode, split First/Last name & cap editor, tour replay, and live Coach/Player role switch `<Segmented>`.

### 2.3 Design System & Theming (`src/theme.tsx`, `src/ui/`)
- **Palettes:** `DARK_PALETTE` ("Night Session", player default) and `LIGHT_PALETTE` ("Pool Deck", coach default).
- **Pool Deck Mode (Coach-only):** Forces high-contrast light surface, disables floating shadows, thickens borders (`1.5`), and expands touch targets (`TARGETS.poolDeck = 72` vs `TARGETS.player = 60`, `TARGETS.coach = 56`, `TARGETS.capHit = 56`).
- **Typography & Layout Tokens:** `SPACING` (`xs:4`..`xxxl:48`), `RADIUS` (`chip/pill:9999, button:16, panel:22, sheet:28`), `TYPE` (`display`, `title`, `headline`, `body`, `label`, `caption`), `CAP_COLOR_PRESETS` (8 presets), `LEVEL_TIERS` (6 XP tiers from Rookie `@ 0` to Olympian `@ 2400`).
- **Sport-Coupled Palette Keys inside `Palette`:** `poolWaterTop`, `poolWaterBottom`, `poolLane`, `pool2m`, `pool5m`, `pool6m`, `poolBorder`, `capOffenseBg`, `capOffenseText`, `capDefenseBg`, `capGoalieBg`, `ballColor`, `ballSeam`, `swimPath`, `passPath`, `optionBPath`.

### 2.4 Feature Modules & Component Map

| Feature Area | Key Files | Capabilities & Key Details |
| --- | --- | --- |
| **Client Data Layer** | `src/types.ts`, `src/api.ts` | `PlaybookPlay`, `PlaybookCollection`, `Tactical2D`, `PoolPlayer`, `PoolAction`, `CoachTeam`, `TeamRosterPlayer`, `FilmLibraryItem` (`FilmGameSummary`); 45s in-memory TTL cache + request deduplication; `AsyncStorage` persistence (`gwpiq_*` keys); `toServerPlay` / `fromServerPlay` hydration. |
| **Tactical 2D Engine** | `src/components/PoolBoard.tsx`, `PoolThumb.tsx`, `board/model.ts`, `BoardCanvas.tsx`, `board/playback.ts`, `board/PathMenu.tsx` | Unified Blank-default Coach Board + `Clean` Focus View (`markerOn: false` keeps cap/ball hit-testing consistent), canonical `100 × 68` SVG viewBox with piecewise half-court Y warp (`toSvgY`/`fromSvgY`), horizontal `FullCourtPoolMarkings` (`4..96 × 2.2..65.8`), multi-step keyframe playback, `BoardCanvas` pan/draw/erase/pinch-zoom gestures, formation-aware auto-cap limits (`getFormationAutoCapLimits`, e.g., 5 defenders on 6v5), permissive touch/mouse/trackpad live conversion (`circle-o`, 2-stroke & single-stroke hourglass `x-mark`, lines/curves → `swim`/`pass`/`shot`), auto-2nd drive detection + `PathMenu` `1st|2nd` toggle, unified `1ST`/`2ND` + `DRY`/`LOB`/`SHOT` labels + 1-tap `Labels` toggle, near-side/cross-cage/center shot aim preservation, `computePoolAdvisory` legality warnings. |
| **Board AI Panels** | `src/components/board/panels/` (`MakeItAPlay.tsx`, `VoiceAISheet.tsx`, `InsightsDrawer.tsx`, `PublishSheet.tsx`, `TemplatesSheet.tsx`, `RosterDrawer.tsx`, `PlaysSheet.tsx`) | Sketch-to-Play (chronological stroke timing + PNG vision + instant heuristic fallback), Voice/Text-to-Play, AI Play Review + pinned issue markers, Step-by-Step Explanations (`InsightsDrawer` with right-aligned drag handle & `topOffset` clearing top-bar Bell), `Plays & History` slide-out (`PlaysSheet` with Last 10 drawn plays + full Playbook search), AI Play Naming, Per-Cap Spotlight, Slice Play to Drills, Roster-to-Cap auto-mapping, Save/Publish to team Playbooks. |
| **Train & Gamification** | `app/(tabs)/index.tsx`, `src/components/train/` (`TrainLobby.tsx`, `DrillSession.tsx`, `worlds.ts`, `sound.ts`, `voiceClips.ts`, `SessionComplete.tsx`, `DrillBrowserSheet.tsx`) | 6 Skill Worlds (`man-up`, `front-court`, `counterattack`, `defense-press`, `drops-zones`, `goalie-blocks`), 4 interactive game modes (`tap`, `drag-position`, `draw-path`, `pass-craft`), `Shot-Clock Blitz` (`8s`/`12s`), shot-clock expiration `Turnover` lockout + Web Audio whistle/horn, 13 pre-baked voice feedback MP3s, 13 unlockable `ACHIEVEMENT_CATALOG` badges (`src/ui/AthleticBadges.tsx`). |
| **Playbook, Access & Comms** | `app/(tabs)/playbook.tsx`, `src/components/playbook/` (`PlayGallery.tsx`, `PlayTheater.tsx`, `PlayAccessSheet.tsx`, `ZoneLabView.tsx`, `PlaybookCollectionSheet.tsx`), `src/components/comms/` (`CommsContext.tsx`, `FloatingCommsButton.tsx`, `NotificationBellButton.tsx`, `CommsHubModal.tsx`) | Multi-collection & strict per-team `?teamId=` squad-silo filters (`All Squads` / Club vs. High School), per-player & per-team Play Access Controls (`allowedPlayerUids`, `revokedPlayerUids`, 1-tap unshare/delete), synced Coach Brief voice audio (31 manifest MP3s), `ZoneLabView`, `From Film` deep links, in-app `notifications` (`NotificationBellButton` across every screen), non-overlapping `FloatingCommsButton` (`topOffset` on phone Board + unread message badge), and compact `CommsHubModal` (**draggable, minimizable `56px`, backdrop-free floating window on wide screens `>= 768px`**, bottom sheet on phones) supporting continuous Team Broadcast, Unit Groups (`participantKey` continuity + optional custom topics), and 1-on-1 DMs (Coach <-> Player, Player <-> Teammate, and auto-synced `Beta Testers` open chat), resolving both Web `gwp_session` cookies and Native Bearer tokens via `fetchAuthMe()`, asymmetric bubbles + delivery checks, horizontal Play Diagram & Game Video attachment carousels, and waveform `VoiceNotePlayer` R2 Voice Memos. |
| **AI Coach & Guide Assistant** | `src/components/ai/` (`AssistantContext.tsx`, `MiniCoachWhiteboard.tsx`, `FloatingAssistantWindow.tsx`, `AssistantTriggerButton.tsx`), `src/components/tour/ProductTour.tsx` | Top-bar `AI` launcher across every screen opening a draggable/minimizable non-blocking floating panel on Desktop/iPad (bottom sheet on phones). **Coach Mode** reads open Playbook/Board geometry + Film context, responds with **Voice (`Charon` neural TTS via `/api/ai/play-voice` + Web Speech fallback) + Text + animated inline 2D whiteboards (`MiniCoachWhiteboard` with `Load on Board`)**, and accepts **Voice Input** (Web `SpeechRecognition` or `useVoiceRecorder` -> `POST /api/ai/transcribe`) or text. **Guide Mode** routes natural-language commands against validated `ASSISTANT_GUIDE_TARGETS` and pulses a **non-blocking Spotlight Beacon (`spotlightGuideTarget`)** on live `TourTarget` controls. |
| **Film Studio & Homography** | `app/(tabs)/film.tsx`, `src/components/film/` (`FilmLibraryView.tsx`, `FilmViewer.tsx`, `TraceFrameOverlay.tsx`, `homography.ts`, `FilmPlaybookModal.tsx`, `NarratePlayBar.tsx`, `FilmUploadSheet.tsx`, `filmHelpers.ts`) | Merged YouTube + multipart R2 upload library with strict team/private/shared ACLs (`?teamId=` siloing for multi-squad Club/School isolation); Hartley centroid-shifted DLT homography (`solveHomographyDLT`, `solveFromVisibleLandmarks` for off-screen corners, Half/Full toggle); live AR player/line overlay; Video Playbook timeline, Beat Markers, Voice Sync (`UnifiedPlayVoiceBar`), and YouTube IFrame quality/no-captions configuration. |
| **Team Command & Lineups** | `app/(tabs)/team.tsx`, `src/components/team/` (`SquadListPane.tsx`, `RosterPane.tsx`, `TeamBoardPreviewCard.tsx`, `TeamInsightsSection.tsx`, `TeamSheets.tsx`, `teamHelpers.ts`) | Squad switching, Head Coach + Co-Coach (`assistantCoaches`) invite/removal panel, Join Code sharing, swipe-to-delete roster rows, cap/first/last sort, split first/last names, Shared Playbook assignment, Team Insights & leaderboard ranks, plus the swipeable **Squad Plays & 2D Board Preview** carousel with athlete-to-cap highlighting/subbing, inline `+ Add Athlete`, and `Load on Board` handoff (`gwpiq_riff_play`). |
| **Walkthrough & Tours** | `src/components/WalkthroughModal.tsx`, `src/components/walkthrough/`, `src/components/tour/` (`ProductTour.tsx`, `tourDefinitions.ts`) | **12-chapter kinetic onboarding walkthrough** (`CANONICAL_CHAPTERS`, including **Ch 10 Team Comms, Alerts & Access** with female Coach Elena memo and **Ch 11 AI Coach & App Guide** with `Charon` Coach voice reply + Guide spotlight) using pre-baked `Charon` voiceovers (`walkthroughAudio.ts`) and frame-tracked hero video homography (`heroFilmTracking.ts`), plus 8 updated interactive screen spotlight tours anchored via `<TourTarget>` (including `ai-assistant-btn`) and non-blocking Guide Mode beacons. |

---

## 3. Infrastructure, Backend & Storage Audit (`gowaterpoloIQ`)

### 3.1 Dual Runtime: Edge Production vs Local Node Dev
- **Production (`worker/index.js`, `wrangler.toml`):** Cloudflare Workers (`compatibility_flags = ["nodejs_compat"]`, `run_worker_first = true` over `./public`) with KV (`APP_STORE`), R2 (`FILM_MEDIA` → `gwpiq-film`), Cloud Firestore REST API v1 (`gwp-iq`), and `ISOLATE_CACHE` (60s–300s per-isolate TTL).
- **Local / Container Dev (`server/index.js`, `server/db.js`):** Zero-dependency Node `>= 22` `node:http` server (`Dockerfile` / `render.yaml` / `firebase.json` Cloud Run rewrite option), backed by local disk JSON (`server/data/store.json`), holding legacy admin ingestion/grading endpoints (`/api/admin/ingest`, `/api/coach/grade`, `/api/watched`, `/api/srs`).
- **Environment Vars (`wrangler.toml` `[vars]` + secrets):**
  - Public vars: `FIREBASE_PROJECT_ID`, `DEFAULT_GEMINI_MODEL` (`gemini-3.8-flash`), `COACH_INVITE_CODE` (`GWP-COACH-2026`).
  - Secrets: `GEMINI_API_KEY`, `FIREBASE_API_KEY`, `FIREBASE_SERVICE_ACCOUNT_JSON`, `YOUTUBE_API_KEY`, `ALLOWED_BETA_EMAILS`, `ADMIN_EMAILS`, `APP_ACCESS_KEY`, `SESSION_SIGNING_SECRET`.

### 3.2 Authentication & Security Model (`worker/index.js`, `workerDataService.js`, `firestore.rules`)
- **Closed-Beta Gate:** Worker intercepts `/app/*`, `/api/*`, and static HTML/media before serving `ASSETS` (allowing only `/audio/playbook/*.mp3`, `/` login page, `/api/auth/*-login|logout`, and HMAC-signed media URLs without session auth).
- **Allowlist + Firebase Identity Toolkit:** Emails checked against `ALLOWED_BETA_EMAILS`, `ADMIN_EMAILS`, and Firestore `systemConfig/betaAllowlist` (`extra` / `revoked`). Authenticated users receive a Worker HMAC-SHA256 session token (`SESSION_MAX_AGE_SEC = 604800` / 7 days) delivered via `HttpOnly; Secure; SameSite=Lax` cookie `gwp_session` (Web) or Bearer token (iOS/mobile). Worker verifies Bearer > Web `gwp_session` cookie > `X-GWP-App-Key` fallback (`admin-owner`), ensuring Web beta users resolve to their own Firebase UID even when Web JS embeds `EXPO_PUBLIC_GWP_APP_KEY`. All allowlisted users also auto-sync into `team-beta-testers` (`ensureBetaTestersTeamSynced`) for open beta chat testing.
- **Signed Media URLs:** Video playback, proxies, voice notes, and cached TTS MP3s mint 6h HMAC-SHA256 `?exp=...&sig=...` tokens so `<video>`, `AVPlayer`, and `expo-audio` stream `206` Byte Ranges cleanly without cookies.
- **Role & Team ACLs:** `isAdmin`, `isActorTeamCoach` (`coachUid` / `assistantCoachUids`), `isActorTeamMember` (`memberUids` / `users.teamIds` / `players[].uid`), film visibility (`system | team | shared | private`), and strict `?teamId=` Playbook/Film/Thread siloing so dual-team (Club + School) athletes and multi-team coaches stay cleanly isolated per squad.

### 3.3 Persistence Architecture: Firestore + KV + R2

```mermaid
flowchart LR
    API["worker/index.js API"] -->|1. Read Check| Cache["ISOLATE_CACHE\n(60s–300s TTL)"]
    Cache -->|Miss| FS["Cloud Firestore (gwp-iq)\nService Account RS256 REST v1"]
    API -->|2. Dual-Write Mirror / Fallback| KV["Cloudflare KV (APP_STORE)"]
    API -->|3. Binary Media & Range Stream| R2["Cloudflare R2 (gwpiq-film)"]
```

- **Cloud Firestore (`firestore.rules`, 17 Root Collections + 8 Subcollections):**
  - `users/{uid}` (+ subcollections `attempts/{attemptId}`, `playNotes/{playId}`)
  - `teams/{teamId}` (+ subcollections `playOverrides/{playId}`, `gamePlans/{planId}`, `matchupStrategies/{strategyId}`, `glossary/{termId}`, `studyLogs/{logId}`)
  - `teamThreads/{threadId}` (subcollection `messages/{messageId}`), `notifications/{notificationId}`, `coachDrafts/{draftId}`, `playbookPlays/{playId}`, `playbookCollections/{collectionId}`
  - `tacticalTimelines/{videoId}`, `filmTraceStore/{videoId}`, `filmCatalog/{videoId}`, `videoAnalyses/{videoId}`
  - `drills/{drillId}`, `mediaAvatars/{avatarId}`, `voiceNotes/{targetType}_{safeTargetId}`
  - `leaderboards/global` (singleton capped at 200 opaque-hashed entries for 1-read global ranks), `betaCodes/{codeId}`, `systemConfig/{docId}`
  - Default-deny root catch-all + strict schema validators (`hasOnlyAllowedFields`, size bounds) + 6 composite indexes (`firebase/firestore.indexes.json`).
- **Cloudflare R2 Objects (`gwpiq-film`):**
  - `users/{safeOwner}/videos/{videoId}.mp4` (8 MB multipart chunks)
  - `users/{safeOwner}/proxies/{videoId}.mp4` (<= 450 MB, fed to Gemini Files API)
  - `users/{safeOwner}/thumbs/{videoId}.jpg`
  - `voice-notes/{targetType}/{safeTargetId}/{noteId}.{ext}` (<= 5 MB audio memos)
  - `play-voice/{sha256Hash}.mp3` (content-addressed Gemini TTS cache)
- **Cloudflare KV Keys (`APP_STORE`):** Hot mirrors & fallbacks for `user:{uid}`, `teams`, `betaAllowlistExtra`, `betaRevokedEmails`, `timeline:{videoId}`, `filmTrace:{videoId}`, `filmMeta`, `filmPlaylists`, `playbookCollections`, `playbookCustomPlays`, `coachDrafts`, `customDrills`, `voice-note:*`, `leaderboard:global`, `avatar:{id}`.

### 3.4 Complete API Route Surface (`worker/index.js`)
- **Auth/Admin:** `GET /api/health`, `POST /api/auth/web-login|mobile-login|web-logout|demo|onboard`, `GET /api/auth/me`, `GET/POST /api/admin/allowlist`, `POST /api/admin/migrate-kv-to-firestore`.
- **Profile/Media:** `GET/PATCH /api/profile`, `POST /api/media/avatar`, `GET /api/media/avatar/:id`.
- **Train/Leaderboard:** `GET /api/drills`, `POST /api/attempts`, `POST /api/progress/reset`, `GET /api/leaderboard`.
- **Teams:** `GET /api/teams/join/:code`, `GET/POST /api/coach/teams`, `PATCH /api/coach/teams/:teamId`, `POST/DELETE /api/coach/teams/:teamId/coaches`, `POST/PATCH/DELETE /api/coach/teams/:teamId/players`.
- **Board/Playbook/AI:** `GET/POST/DELETE /api/coach/drafts`, `GET/POST/PATCH /api/playbook*` (`collections`, `strategies`, `game-plans`, `glossary`, `study`, `film-link`), `POST /api/coach/text-to-play`, `sketch-to-play`, `review-play`, `explain-play`, `name-play`, `spotlight`, `slice-play`, `POST /api/ai/assistant`, `POST /api/ai/transcribe`.
- **Film/AI Vision/Voice:** `GET /api/youtube/search`, `GET /api/ai/film-library`, `PATCH /api/ai/film-meta`, `GET/POST/DELETE /api/film/playlists*`, `POST/PUT/GET/DELETE /api/film/upload/*` & `/api/film/media*`, `POST /api/ai/youtube-tactical-timeline`, `film-timeline`, `deep-analyze-play`, `extract-clip`, `detect-frame`, `film-play`, `youtube-to-drills`, `GET/POST /api/film/trace`, `POST/GET /api/ai/play-voice*`, `POST /api/ai/narrate-step`, `GET/POST/DELETE /api/voice-notes*`.

### 3.5 Multimodal Gemini Pipeline (`server/services/geminiVideoService.js`)
- **Model Tiers:** `VISION_TACTICAL` (`gemini-3.8-flash` → `gemini-4-hydrogen` → `3.6-flash` → `3-flash-preview` → `3.5-flash-lite`), `FAST_TACTICAL`, and `LITE_WORKHORSE` with automatic AI Studio → Vertex AI fallback, 429/timeout model cascading, and `thinkingConfig` strip retry.
- **2-Pass Video Breakdown:**
  - **Pass 1 (`0.5–1.0 fps`):** Full-game structure (`segments` + `deadZones`) + sliding window visual-first action extraction (`<= 660s` chunks, `60s` overlap, ±8s edge dedup), preserving user edits/markers. Triggers background Auto-HD (`ctx.waitUntil` top 3 in Worker).
  - **Pass 2 (`3.0 fps → 2.0 fps` fallback):** Tightened `[start-2, end+3]` clip analysis extracting `courtMode`, `attackDirection`, 4-corner `courtCalibration`, `keyBeatDetections` (`u, v, bbox, ballCarrierId`), `playSequence`, `stepDescriptions`. DLT homography projects video detections into canonical 2D coordinates; deterministic `applyAutoDefensiveAndGoalieShift` populates defender/GK movement whenever omitted.
- **Speech & Audio:** `gemini-2.5-flash-preview-tts` (`Charon` voice) generates RIFF/WAV-wrapped PCM cached by SHA-256 hash in R2; `narratePlayBeat` translates real-time voice chunks into incremental 2D beats.

---

## 4. Complete Coupling Audit: What Must Be Abstracted for Multi-Sport

| Coupling Category | Current Water Polo Implementation | Files Affected | Target Multi-Sport Abstraction |
| --- | --- | --- | --- |
| **1. Playing Surface & Geometry** | `100 × 68` pool viewBox, piecewise `toSvgY` warp, `2m/5m/6m` lines, fixed goal cage (`x=37..63`), full-court horizontal tank (`25m×20m`) | `PoolBoard.tsx`, `PoolThumb.tsx`, `BoardCanvas.tsx`, `homography.ts`, `board/model.ts`, `geminiVideoService.js` | `SportSurfaceConfig`: `renderHalfSurface()`, `renderFullSurface()`, `metricDims`, `goalGeometry` (`cage \| hoop \| endzone \| net`), `landmarks[]` |
| **2. Homography Landmarks** | Hardcoded `goalSideLeft`, `goalSideRight`, `sixLeft`, `sixRight` (`3m` cage, `6m` line, `20m` width) | `homography.ts`, `TraceFrameOverlay.tsx`, `geminiVideoService.js`, `filmLibraryService.js` | `homographySpec.landmarks[4..N]` with per-sport metric coordinate presets + visible-point solver mapping |
| **3. Players, Caps & Formations** | `playersPerSide: 5..7` (`4+GK..6+GK`), `O1..O7`/`X1..X6`/`GK`, perimeter zone map (`assignWaterPoloNumberByZone`), 13 Water Polo presets | `waterPoloFormat.js/.ts`, `firestore.rules`, `board/model.ts`, `teamHelpers.ts`, `RosterPane.tsx` | `rosterSpec`: `minPerSide`, `maxPerSide` (up to 11+11 / 15+15), `youthFormatMatrix`, `positions[]`, `slotLabelStyle` (`cap \| number \| role-badge`), `formations[]` |
| **4. Actions, Passes & Clock** | `passType: dry \| wet \| skip \| lob \| shot`, `shotClock: 4..30s`, `swim` verb, GK tracking | `types.ts`, `PassTypePicker.tsx`, `playback.ts`, `geminiVideoService.js` (`applyAutoDefensiveAndGoalieShift`), `DrillSession.tsx` | `tacticalGrammar`: `actionTypes[]` (add `screen`, `dribble`, `handoff`, `kick`, `slide`), `passTypes[]`, `periodLabels[]`, `clockRule`, `defensiveReactionPlugin` |
| **5. Rules Validation & Zone Lab** | `computePoolAdvisory` checks `6+GK` & GK pull; `ZoneLab` simulates `m-drop`, `2-4-drop`, `3-drop`, `gapping`, `single` | `board/model.ts`, `ZoneLabView.tsx`, `playbookUtils.ts` | Per-sport `rulesValidator` & pluggable `TacticalLabConfig` (e.g., Basketball 2-3/3-2 Zone, Soccer Pressing Traps, Football Cover 2/3) |
| **6. Training Worlds & Taxonomy** | 6 Water Polo worlds (`man-up`, `front-court`, etc.), `LEADERBOARD_CATEGORIES`, 13 badges (`six-on-five`, etc.), 13 drill MP3s | `worlds.ts`, `api.ts`, `workerDataService.js`, `teamHelpers.ts`, `voiceClips.ts`, `sound.ts` | Sport-indexed `worlds[]`, `leaderboardCategories[]`, `achievements[]`, whistle/buzzer SFX pack, and voice callout pack |
| **7. AI Prompts & YouTube Search** | Hardcoded cap colors, `yellow ball`, `exclusion box`, `WATER_POLO_REQUIRED_RE`, `CURATED_WATER_POLO_CATALOG`, `ASSISTANT_GUIDE_TARGETS` & Coach Mode Water Polo rules | `geminiVideoService.js`, `youtubeService.js`, `playNarration.ts`, `AssistantContext.tsx` | Prompt template builders & `ASSISTANT_GUIDE_TARGETS` hydrated from `SportConfig` (`visualCues`, `rulesBlock`, `roleNames`, `youtubeQueryTerms`, `blocklistTerms`, sport STT vocabulary) |
| **8. Seed Libraries & Pre-Baked Audio** | 462 drills (`tacticalLibrary250.js`), 74 plays (`teamPlaybookData.js`), 31 MP3s (`public/audio/playbook/`), 15 hero MP3s | `server/playbooks/*`, `public/audio/playbook/*`, `assets/sfx/voice/*`, `src/data/*` | Sport content pack folders `packs/{sportId}/` (drills, starter plays, glossary, TTS audio manifest) |
| **9. Branding, Auth Keys & Firestore Rules** | `goWaterPolo IQ`, `gwpiq_*` AsyncStorage keys, `X-GWP-App-Key`, `GWP-COACH-2026`, `firestore.rules` `5..7` bounds | `app.json`, `api.ts`, `theme.tsx`, `worker/index.js`, `firestore.rules` | White-label `TENANT_CONFIG` / `sportId` fields on `users`, `teams`, `playbookPlays`, `filmCatalog`, `drills`, and `leaderboards/{sportId}_global` |

---

## 5. Multi-Sport Fit Assessment & Porting Blueprint

Below is an evaluation of the **five requested sports** plus **five additional high-fit sports** (10 sports total) ranked by architectural overlap, homography feasibility, youth-format alignment, and unique engine additions required.

### Fit Summary Matrix

| Sport | Fit Tier | Est. Code Reuse | Typical Players / Youth Pathway | Surface & Camera Fit | Key New Engine Feature Needed |
| --- | --- | --- | --- | --- | --- |
| **Lacrosse (Field & Box)** | **Tier S** | ~96% | 6v6 / 10v10 · 6v5 EMO; Youth 4v4 / 7v7 | Grass/turf crease & GLE lines; clean elevated sideline DLT | Behind-goal ("X") space above cage line; optional 10v10 tokens |
| **Team Handball** | **Tier S** | ~97% | 7v7 (`6+GK`); Youth 4v4 / 5v5 | Identical court ratios, `6m`/`9m` arcs, 2-min exclusion | Arc rendering & jump-shot / pivot screen semantics |
| **Ice Hockey** | **Tier S** | ~94% | 6v6 (`5+G`) · 5v4 PP; Youth cross-ice 3v3/4v4 | High-contrast white ice, red/blue lines, faceoff dots = rock-solid DLT | Behind-net trapezoid space + board-rim dump/rim pass paths |
| **Basketball** | **Tier S** | ~95% | 5v5 · Youth 3v3 / 4v4 | Hardwood baseline/sideline/paint/3pt arc = ideal half/full court & DLT | No GK; `"screen"` (T-bar) & `"dribble"` stroke/render types; Zone Lab (2-3, 3-2) |
| **Ultimate Frisbee** | **Tier S** | ~95% | 7v7 (exact match!) · Youth 5v5 | Flat turf/brick marks; elevated sideline/endzone cameras | End-zone line target (instead of cage); stack/force terminology |
| **Soccer** | **Tier A+** | ~88% | 11v11 (`10+GK`); **4v4 → 7v7 → 9v9 → 11v11** | Full pitch (`105×68m`) matches `100×68` ratio; box/touchline DLT | Lift `playersPerSide` cap to `11`; compact mobile token sizing; pressing-trap timer |
| **Futsal** | **Tier S** | ~97% | **5v5 (`4+GK`)** (`40m × 20m` hard court) | Basketball-sized hardwood court with penalty arcs = near-100% DLT accuracy | Fits existing `5` players/side validator immediately! Swap pool markings for court penalty arc + `4s` kick-in/GK restart rules |
| **Field Hockey (`11v11`, `Hockey5s`, `Indoor`)** | **Tier A+** | ~90% | **Hockey5s (5v5) · Indoor (6v6) · 11v11 · 7v7/9v9 youth** | Shooting circle ("D"), `23m` line, penalty corners, Hockey5s perimeter boards | Shooting circle D landmark & Hockey5s sideboards (`5v5` / `6v6` fit current schema out of the box!); `push \| hit \| sweep \| aerial \| drag-flick` |
| **Rugby (7s & 15s)** | **Tier A** | ~85% | Rugby 7s (`7v7` exact!) · 15v15 · Youth 7s/10s | Rectangular grass 22m / half / try-line grid | Enforce backward-pass visual validation + forward kick arrows; ruck/set-piece origins |
| **Volleyball** | **Tier A** | ~85% | 6v6 · Youth 4v4 | Fixed 18m×9m court + elevated end/side cameras = super accurate DLT | Center net divider, Rotation 1–6 tracker, 3D arc height badge (`tempo/set`) |
| **American Football (`Flag 5v5`, `7s`, `8-Man / 8s`, `11v11`)** | **Tier B+** | ~75% | **Flag 5v5 · 7v7 Passing/7s · 8-Man (`8s`) · 11v11 Tackle** | Yard-line + hash intersections; All-22 / End-zone / 7v7 40-yd cameras | Advancing Line of Scrimmage + downs/yardage; Pre-snap vs Post-snap; O-line/DB shapes (`5s`/`7s` already near existing `5..7` token budgets!) |

---

### 5.1 Deep Dive: Five Requested Sports

#### 1. Basketball — **Tier S (~95% Reuse)**
- **Why It Maps Cleanly:** Basketball is the single largest commercial port with almost zero friction. Half-Court (`Half`) vs Full-Court (`Full`) transition breaks mirror our existing `BoardCanvas`, `PlayTheater`, and `FilmViewer` toggles directly. High-contrast hardwood court lines (baselines, sidelines, free-throw lane corners, half-court line) make 4-corner DLT homography (`homography.ts`) dramatically more accurate than open water.
- **Format & Grammar:**
  - Positions: `1` Point Guard, `2` Shooting Guard, `3` Small Forward, `4` Power Forward, `5` Center (plus youth `3v3` / `4v4` formats via `ageGroup` → `playersPerSide` mapping).
  - Actions: `cut` / `move`, `dribble` (wavy/scalloped path optional or toggleable), `screen` (perpendicular T-cap end marker for Pick-and-Roll), `pass` (`chest`, `bounce`, `skip`, `lob`, `outlet`), `shot` (`layup`, `mid`, `3pt`, aimed at hoop `(50, 6.5)`).
  - Defensive Shift Plugin: Replace GK goal-mouth tracking with weak-side help (`I`/`nail` help shifting toward ball side + closeout recovery + screen switch/hedge/drop).
  - Clocks & Lab: Native `24s` (FIBA/NBA), `30s` (NCAA), or `35s` (HS) shot clock; `ZoneLabView` maps cleanly to **2-3 Zone, 3-2 Zone, 1-3-1, Pack-Line, and Box-and-1**.
- **Pause-and-Predict IQ:** *"Read the tag / weak-side skip vs pocket pass off ball screen"* — instant match with Blitz (`8s`) & 4 interaction modes.

#### 2. Soccer — **Tier A+ (~88% Reuse)**
- **Why It Maps Cleanly:** Full pitch dimensions (`~105m × 68m`) match our `100 × 68` SVG aspect ratio almost 1:1. Furthermore, US Soccer / UEFA small-sided pathways (**4v4 U8 → 7v7 U10 → 9v9 U12 → 11v11 U13+**) plug directly into our existing squad `ageGroup` → `playersPerSide` format resolver!
- **Surface & Homography:**
  - Full-Court mode = Full Pitch (`left` and `right` 18-yard boxes & halfway line); Half-Court mode = Attacking Half / Final Third (`18-yard box`, `6-yard box`, penalty spot, goal mouth).
  - DLT landmarks: `penaltyBoxTopLeft`, `penaltyBoxTopRight`, `touchlineLeft`, `touchlineRight` (or `sixYardLeft/Right`, halfway intersection). Our `Wide View 0.62×` off-screen corner placer handles tight touchline sideline cameras out-of-the-box.
- **Required Engine Additions:**
  - Raise `playersPerSide` schema validation in `firestore.rules`, `waterPoloFormat`, and `model.ts` from `5..7` up to `4..11`, and tighten token radius (`capScale ~ 0.78`) when `playersPerSide >= 9` on 390px phone screens.
  - Grammar: `run` / `overlap` / `underlap`, `through-ball`, `cross`, `switch`, `wall-pass`, `shot`, `pressing trap` (reaction countdown `5s`–`12s` instead of shot clock).
  - Tactical Lab: Pressing traps, compact 4-4-2 mid-block, 4-3-3 high press vs build-out.

#### 3. Lacrosse (Men's Field, Women's Field & Box / Sixes) — **Tier S (~96% Reuse)**
- **Why It Maps Cleanly:** Water polo's **6v6 perimeter + 2m center** and **6-on-5 EMO** are nearly identical to **6v6 Lacrosse offense (`3A + 3M`)** and **Box / Olympic Sixes (`5+1`)**! Goalie tracks inside the crease (`applyAutoDefensiveAndGoalieShift`), adjacent/crease slides rotate on ball skips, and `20s / 30s / 80s` shot clocks fit our timer directly.
- **Required Engine Additions:**
  - **Behind-the-Cage (`"X"` spot) Canvas Space:** Adjust half-court `top` padding (`POOL_Y_GOAL` shifted from `6.5` down to `~15`) so attackers/feeders can operate behind Goal Line Extended (`GLE`) in Men's & Women's Field Lacrosse!
  - Support `10v10` (`3 Attack, 3 Midfield, 3 Defense, GK`) alongside `6v6` / `Sixes` / Youth `7v7`, plus `1-4-1`, `2-3-1`, `1-3-2` Box sets.

#### 4. Field Hockey (`11v11`, `Indoor 6v6`, & `Hockey5s`) — **Tier A+ (~90% Reuse)**
- **Why It Maps Cleanly:** Hockey **Penalty Corners** (injector, stopper, drag-flicker/variant options vs 4 defenders + GK inside the shooting circle) and **attacking 23m zone** entries map directly to Half-Court + Man-Up plays! **Hockey5s (`5v5` with rebound boards)** and **Indoor Hockey (`6v6`)** share exact player counts with Youth/Varsity Water Polo and immediately use our `5..6` players/side format without waiting for `11v11` token compaction!
- **Required Engine Additions:**
  - Draw the **14.63m semicircular Shooting Circle ("D")**, broken `5m` dotted circle, `23m` line, and optional **Hockey5s perimeter rebound sideboards** on `SportBoard`.
  - Allow up to `11v11` (Full-Field) alongside `Hockey5s (5v5)`, `Indoor (6v6)`, `7v7`, and `9v9` youth formats.
  - Action types: `push`, `slap`, `hit`, `aerial`, `drag-flick`, `shot`, plus backboard rebound paths in `Hockey5s`.
  - Gemini video prompts trained to detect blue/green turf + circular D arc + backboards.

#### 5. American Football (`Flag 5v5`, `7v7 / 7s`, `8-Man Football / 8s`, & `11v11 Tackle`) — **Tier B+ (~75% Reuse)**
- **Why It Maps Cleanly:** Pre-snap motion, route trees (`slant`, `post`, `corner`, `wheel`, `seam`), **RPO / Read-Option / QB progression reads (`1st Read → 2nd Read`)**, and coverage recognition (**Cover 1 / 2 / 3 / 4 / Tampa 2 / Man Blitz**) are extraordinary fits for our Pause-and-Predict IQ loop, **`Opt A / Opt B (2nd Read)`** branching, and Voice/Sketch-to-Play (`Coach draws WR routes → animates play + defensive coverage`)!
- **Small-Sided Variants as Fast Launch Wedge (`5v5 Flag`, `7v7 Passing / 7s`, `8-Man Football / 8s`):**
  - **`Flag 5v5` & `7v7 / 7s`:** Match our existing `5` to `7` players-per-side token density cleanly (no linemen trench clutter; pure route concepts + LB/DB zone drops on a 40-yard half-field + end zone). Ideal first football launch!
  - **`8-Man Football (8s)`:** Widely played in small high schools & youth leagues (`5` on O-line / skill balance: `C`, `2 Guards/Ends`, `QB`, `RB`, `2-3 WRs`) — slightly widens `playersPerSide` to `8` on an `80 × 40` yard field without the visual density of full `11v11`.
- **Required Engine Additions:**
  - Replace fixed top goal cage with an **End Zone + Yard Lines / Hash Marks / Line of Scrimmage (LOS)** renderer supporting 40-yard `7s` mode, `80yd` `8-man` mode, and `100yd` `11v11` (`Red Zone`, `Backed Up`, `Open Field`).
  - Distinct token shapes: Offense circles/squares (`C` square + OL/WR/TE/RB), Defense `X`s (`DL`, `LB`, `CB`, `S`), plus optional directional cone/zone shading (`ZoneLabView` → **Coverage Cloud Visualizer**).
  - Pre-snap vs Post-snap Step 0 phase separation.
  - Up to `11v11` (`22` players) canvas scaling + All-22 / Sideline yard-line intersection homography.

---

### 5.2 Recommended Additional High-Fit Sports (Now 6 Additional Sports!)

1. **Futsal (`5v5` — `4+GK`) — Tier S (~97% Reuse):** Arguably an even cleaner hardware/board match than 11v11 outdoor Soccer! `4` court players + `1` GK (`playersPerSide = 5`, already supported out-of-the-box!), crisp hardwood/sport-court baselines & penalty arcs give **rock-solid 4-corner DLT homography**, `4-0` / `3-1` pivot rotations mirror Water Polo front-court shifts, and `4-second` restart/set-piece clocks map straight to our Blitz countdown.
2. **Team Handball (`7v7` — `6+GK`) — Tier S (~97% Reuse):** Exact **7v7 (`6 court + GK`)**, identical `6m` & `9m` arcs, 2-minute exclusion (`6v5`), pivot + backcourt + wing numbering (`1..6 + GK`), nearly 1:1 with Water Polo.
3. **Lacrosse (`Field 10v10`, `Box / Sixes 6v6`) — Tier S (~96% Reuse):** Already detailed above alongside Water Polo's perimeter & EMO structures.
4. **Ultimate Frisbee (`7v7` & `5v5`) — Tier S (~95% Reuse):** Exact **7v7** standard (and `5v5` indoor/beach), rectangular turf with brick marks, end zones, vertical/horizontal stack formations, `force` / `dump-swing` reads — very fast launch with tiny asset lift.
5. **Ice Hockey (`6v6` — `5+GK`) — Tier S (~94% Reuse):** Exact `5 skaters + 1 GK` (`6v6`), `5v4`/`5v3` powerplay, blue lines & faceoff circles give ultra-reliable homography, behind-the-net trapezoid is cleanly modeled alongside Lacrosse's "X" space, and youth cross-ice `3v3`/`4v4` matches our small-sided format model.
6. **Rugby (`7s` & `15s`) & Volleyball (`6v6`) — Tier A (~85% Reuse):** **Rugby 7s** already matches `7` players per side (with backward-pass geometry & try zones), and **Volleyball `6v6`** (`Rot 1–6`, center net, super crisp elevated court DLT) excels at Pause-and-Predict setter/block reads.

---

## 6. Recommended Multi-Sport Technical Refactoring Blueprint

To avoid forking 5–10 separate repos, structure a shared **`SportConfig`** layer used by both the Cloudflare Worker (AI prompts, schemas, category mapping) and Expo Client (board renderer, formats, tours, badges).

```ts
// Shared SportConfig Contract (conceptual blueprint)
export interface SportConfig {
  sportId: "water-polo" | "basketball" | "soccer" | "lacrosse" | "field-hockey" | "football" | "ice-hockey" | string;
  brand: { appName: string; bundleId: string; appKeyHeader?: string };
  surface: {
    aspectRatio: number; // e.g. 100/68
    halfCourt: { widthM: number; depthM: number; goalKind: "cage" | "hoop" | "endzone" | "net"; behindGoalDepth?: number };
    fullCourt: { lengthM: number; widthM: number };
    paletteTokens: Record<string, string>; // field green, hardwood maple, ice white, pool blue
    landmarks: Array<{ id: string; label: string; metricX: number; metricY: number }>;
  };
  roster: {
    minPerSide: number;
    maxPerSide: number; // raise validator cap from 7 -> 11+
    hasGoalie: boolean;
    ageFormats: Array<{ ageGroup: string; playersPerSide: number; label: string }>;
    positions: string[];
    zoneAssignments: Array<{ num: string | number; x: number; y: number }>;
  };
  grammar: {
    periods: string[]; // Q1..Q4 vs H1..H2 vs P1..P3
    defaultClockSec: number | null; // 24/30s vs null (pressing timer)
    passTypes: string[];
    actionTypes: Array<"move" | "pass" | "shot" | "screen" | "dribble" | "handoff" | "kick" | "block">;
    starterFormations: FormationPreset[];
  };
  ai: {
    youtubeRequiredTerms: string[];
    youtubeExcludeTerms: string[];
    promptContext: string;
    defensiveReactionMode: "goalie-and-manup" | "basketball-help" | "soccer-compact" | "lacrosse-slide" | "football-coverage";
  };
  gamification: {
    worlds: SkillWorld[];
    leaderboardCategories: string[];
    achievements: AchievementSpec[];
  };
}
```

### Key Backend / Database Changes for Multi-Sport Scale
1. **`firestore.rules` Updates:**
   - Widen `teams.playersPerSide` & `users.playersPerSide` validation from `>= 5 && <= 7` to configurable `>= 3 && <= 15` (so 3v3 Basketball, 11v11 Soccer/Football, and 15s Rugby validate cleanly).
   - Allow `sportId` (optional in existing Water Polo docs, indexed on `teams`, `playbookPlays`, `playbookCollections`, `drills`, `filmCatalog`).
   - Add `color` (or normalize on `accent`) in `isValidPlaybookCollection`.
2. **Global Leaderboard Scoping:** Key the single-doc cache in `workerDataService.js` as `leaderboards/{sportId}_global` (keeping `leaderboards/global` as backward-compatible alias for Water Polo) so cross-sport players never pollute each other's rankings.
3. **White-Label Apps vs Unified Multi-Sport Hub:**
   - **Shared Codebase, Separate Branded Builds (Recommended First):** Build `goBasketball IQ`, `goSoccer IQ`, `goLax IQ` from ONE Expo + Worker monorepo using `APP_SPORT=basketball` at build time (`app.config.js`) + `SPORT_ID` env var per Cloudflare Worker deployment & separate Firebase project/App Store bundle ID (`com.gobasketballiq.app`). Coaches/athletes get zero UI bloat and sport-native branding.
   - **Unified Engine Benefit:** Any improvement to DLT homography, pen-lift sketch conversion, shot-aim AI geometry, Voice Sync, or Team Playbook sharing ships to **every sport simultaneously**.
