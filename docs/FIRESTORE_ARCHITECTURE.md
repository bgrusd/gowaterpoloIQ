# goWaterPoloIQ — System Architecture, Firestore Schema & End-to-End Data Flow Reference

> **API & Worker Repository:** `/Users/brandongrusd/gowaterpoloIQ` (`iq.gowaterpolo.com`)  
> **Client Repository:** `/Users/brandongrusd/gowaterpoloiq-app` (Expo iPad, iPhone & Web PWA served at `/app/`)  
> **Firebase Project:** `gwp-iq` (`firebase.json` -> root [`firestore.rules`](../firestore.rules))  
> **Cloudflare Bindings (`wrangler.toml`):** R2 `FILM_MEDIA` (`gwpiq-film`), KV `APP_STORE` (`10977e7cf2314c33ad0d592c10f59202`), Static Assets `ASSETS` (`./public`)  
> **Last Audited:** December 2026

---

## Table of Contents

1. [System Architecture Overview & Read/Write Resolution](#1-system-architecture-overview--readwrite-resolution)
2. [Master Datum-by-Datum Storage Map](#2-master-datum-by-datum-storage-map)
3. [End-to-End Data Flows (App -> Cloudflare -> Firestore / R2 / KV / Gemini -> App)](#3-end-to-end-data-flows-app---cloudflare---firestore--r2--kv--gemini---app)
4. [Teams <-> Players <-> Coaches Cross-Linking Model](#4-teams---players---coaches-cross-linking-model)
5. [Entity-Relationship Diagram](#5-entity-relationship-diagram)
6. [Complete Firestore Schema Reference (15 Root Collections & 7 Subcollections)](#6-complete-firestore-schema-reference-15-root-collections--7-subcollections)
7. [File, Audio & Object Storage Directory (R2, Static Assets, KV, Client AsyncStorage)](#7-file-audio--object-storage-directory-r2-static-assets-kv-client-asyncstorage)
8. [Worker API Route Index](#8-worker-api-route-index)
9. [Security Model & Audit Findings Checklist](#9-security-model--audit-findings-checklist)

---

## 1. System Architecture Overview & Read/Write Resolution

goWaterPoloIQ separates **structured metadata & relational records** (Cloud Firestore), **large binary audio/video objects** (Cloudflare R2), **low-latency edge caches & test fallbacks** (Cloudflare KV), and **static pre-generated assets** (Cloudflare Worker `ASSETS`) behind a single authenticated Cloudflare Worker API gateway (`worker/index.js`).

Why this matters:
- **Firestore stays small, fast, and cheap:** Firestore has a hard **1 MB document cap** and charges per read/write/egress. Audio voice memos, AI TTS MP3s, and uploaded MP4 game videos never enter Firestore as blobs — only compact metadata documents and `r2Key` pointers live in Firestore.
- **R2 serves binary audio & video directly at the edge:** Voice notes, AI play-by-play voiceovers, and uploaded game film stream via Worker HTTP `Range` (`206 Partial Content`) endpoints authorized with short-lived **HMAC-SHA256 signed URLs**, so mobile `<audio>` / `<video>` players (`expo-audio`, HTML5 video) can seek instantly without cookies.
- **Centralized Server RBAC:** Production clients never write directly to Firestore. Every request hits `worker/index.js`, which verifies the caller's session token, enforces role & team-membership rules, and speaks to Firestore via a Service Account OAuth2 token. Root [`firestore.rules`](../firestore.rules) remains a defense-in-depth wall against direct Firebase Client SDK access.

### Full System Topology

```mermaid
flowchart TB
  subgraph Tier1["Tier 1: Clients (gowaterpoloiq-app)"]
    iOS["Expo Native App (iPad & iPhone)"]
    Web["Expo Web App (iq.gowaterpolo.com/app/)"]
    LocalCache["Local Device Cache (AsyncStorage gwpiq_*)"]
    iOS --> LocalCache
    Web --> LocalCache
  end

  subgraph Tier2["Tier 2: Cloudflare Edge Gateway (worker/index.js)"]
    AuthMW["Token Verifier (gwp_session Cookie or Bearer Token + X-GWP-App-Key)"]
    RBAC["Server RBAC & Actor Resolver (uid, role, isAdmin, teamIds)"]
    IsolateCache["In-Memory Isolate TTL Cache (getCached)"]
    Signer["HMAC-SHA256 Media Signer & Service Account OAuth2"]
    AuthMW --> RBAC --> IsolateCache
    RBAC --> Signer
  end

  subgraph Tier3["Tier 3: Cloud Data & Object Stores"]
    FS["Cloud Firestore (Project gwp-iq: 15 root collections + 7 subcollections)"]
    R2["Cloudflare R2 (FILM_MEDIA -> gwpiq-film bucket)"]
    KV["Cloudflare KV (APP_STORE namespace 10977e7c...)"]
    Assets["Worker Static Assets (public/app/, hero video, 25 playbook MP3s)"]
  end

  subgraph Tier4["Tier 4: External Auth, Video & AI Services"]
    FBAuth["Firebase Auth Identity Toolkit (verifyPassword / signUp)"]
    GeminiText["Gemini Multimodal AI (gemini-3.8-flash, 4-hydrogen, 3.6-flash, 3.5-flash-lite)"]
    GeminiTTS["Gemini Neural TTS (gemini-2.5-flash-preview-tts Charon voice)"]
    YT["YouTube Data API v3 & IFrame Player"]
  end

  iOS -->|"HTTPS JSON + Multipart"| AuthMW
  Web -->|"HTTPS JSON + Multipart"| AuthMW

  IsolateCache <-->|"REST v1 + Service Account JWT (Comms & Primary Data)"| FS
  IsolateCache <-->|"Non-Comms fallback & offline mirror"| KV
  Signer <-->|"Put / Head / Range Get"| R2
  AuthMW -->|"Static assets"| Assets

  AuthMW <-->|"Email & Password Auth"| FBAuth
  RBAC <-->|"Video / Frame / Play AI"| GeminiText
  RBAC -->|"On-demand voice synthesis"| GeminiTTS
  RBAC <-->|"Playlist & Search"| YT
```

### Read & Write Resolution Order

```mermaid
flowchart LR
  AppReq["Client API Request"] --> Mem{"1. Worker Isolate Cache (getCached)?"}
  Mem -->|"Hit (within TTL)"| ReturnFast["Return JSON"]
  Mem -->|"Miss"| FSCheck{"2. Cloud Firestore (Source of Truth)"}
  FSCheck -->|"Found / Synced"| Hydrate["Update Isolate Cache & Return"]
  FSCheck -->|"Disabled / Unavailable (Local Dev)"| KVFallback{"3. Cloudflare KV (APP_STORE Fallback)"}
  KVFallback --> ReturnFallback["Return Cached / Seed Data"]

  WriteReq["Client Mutation (POST / PATCH / DELETE)"] --> Guard["Verify Token + Server RBAC"]
  Guard --> WriteFS["Write Primary Doc to Firestore"]
  WriteFS --> SyncCache["Write/Invalidate KV Mirror & Isolate Cache"]
  Guard -->|"If Media (Audio/Video)"| WriteR2["Put Binary Object to R2 (gwpiq-film)"]
```

---

## 2. Master Datum-by-Datum Storage Map

Every concrete piece of data created or read in goWaterPoloIQ is mapped below to its exact authoritative store, cache mirror, client persistence key, and access control boundary.

| Datum | Primary Authoritative Store | Edge Cache / Mirror | Client Local Store (`AsyncStorage`) | Primary Endpoint(s) | Read / Write Access |
| --- | --- | --- | --- | --- | --- |
| **User Profile (`firstName`, `lastName`, `capNum`, `position`, `handedness`, `division`, `ageGroup`, `role`, `teamIds`, `activeTeamId`)** | Firestore `users/{uid}` | KV `user:{uid}` (fallback/mirror) + Isolate cache | Profile context hydrated on launch | `GET/PATCH /api/profile`, `POST /api/auth/onboard` | Self R/W (role/admin escalation blocked); team coach & admin read |
| **Auth Session Token** | Signed by Worker HMAC (`signSessionToken`, 14-day TTL) via Firebase Auth | Stateless HMAC signature verification | Native/Mobile: `gwpiq_auth_session_v1`; Web: `HttpOnly` cookie `gwp_session` | `POST /api/auth/web-login`, `POST /api/auth/mobile-login` | Bearer header or Cookie per request |
| **Profile Avatar Photo** | Firestore `mediaAvatars/{avatarId}` (JPEG/PNG/WebP base64) | KV `avatar:{avatarId}` | `gwpiq_roster_avatars_v1` (local fallback map) | `POST /api/media/avatar`, `GET /api/media/avatar/:id` | Any signed-in user creates; avatar URL cached public GET |
| **IQ Drill Attempt History** | Firestore `users/{uid}/attempts/{attemptId}` | Aggregate mirrored onto `users/{uid}` & `teams/{teamId}.players[]` | `gwpiq_progress_v1` (fast UI hydration) | `POST /api/attempts`, `POST /api/progress/reset` | Owner appends & reads; team coach & admin read |
| **XP, Streak, Rank Title, Badges & Personal Records** | Firestore `users/{uid}` (`xp`, `streak`, `bestStreak`, `fastestReadMs`, `rankTitle`, `achievements`, `personalRecords`, `categoryStats`) | KV `user:{uid}` | `gwpiq_progress_v1` | `POST /api/attempts`, `GET /api/profile` | Server-computed in Worker on attempt |
| **Global Leaderboard (`Top XP`, `Fastest`, `Most Correct`)** | Firestore `leaderboards/global` (single compact summary doc) | KV `leaderboard:global` + Worker memory (`globalLbCache`, 60s TTL) | React state only | `GET /api/leaderboard?scope=global&category=...` | **1 Firestore read** max; privacy-safe (no emails); opt-out respected |
| **Team & Roster (`coachUid`, `memberUids[]`, `players[]`, `ageGroup`, `division`, `playersPerSide`, `joinCode`)** | Firestore `teams/{teamId}` | KV `teams` + Isolate cache | `gwpiq_selected_coach_team` (Coach Board selected team ID) | `GET/POST/PATCH /api/coach/teams`, `GET /api/teams/join/:code` | Members & coaches read; head/assistant coach mutates roster & format |
| **Team Play Overrides, Game Plans, Matchup Strategies, Glossary** | Firestore `teams/{teamId}/{playOverrides, gamePlans, matchupStrategies, glossary}` | KV `playbookGamePlans`, `playbookStrategies`, `playbookGlossary` | Cached inside `gwpiq_playbook_cache_v1` | `GET /api/playbook`, `POST /api/playbook/strategies`, `POST /api/playbook/game-plans`, `POST /api/playbook/glossary` | Team members read; team coaches write |
| **Player Play Study Logs** | Firestore `teams/{teamId}/studyLogs/{logId}` | KV `playbookStudyLog` | Included in `/api/playbook` | `POST /api/playbook/:id/study` | Players log own study; coaches read team progress |
| **Named Playbook Collections (`12U`, `14U`, `Varsity`)** | Firestore `playbookCollections/{collectionId}` | KV `playbookCollections` + Isolate `playbook:` | Cached inside `gwpiq_playbook_cache_v1` | `POST/DELETE /api/playbook/collections` | Owner coach / admin creates & assigns `assignedTeamIds[]`, optional `allowedPlayerUids[]` / `revokedPlayerUids[]`; authorized team members read |
| **Custom, Team & Personal Playbook Plays (`filmLink`, `courtMode`, ACLs)** | Firestore `playbookPlays/{playId}` | KV `playbookCustomPlays` + Isolate `playbook:` | `gwpiq_playbook_cache_v1` | `GET/POST /api/playbook`, `PATCH/DELETE /api/playbook/:id`, `PATCH /api/playbook/:id/access`, `POST /api/playbook/:id/film-link` | Public plays read by all; `team` plays enforce `assignedTeamIds` + `allowedPlayerUids` + `revokedPlayerUids`; coaches can unshare (`private`) or delete anytime |
| **In-App Notifications (`play_shared`, `playbook_shared`, `coach_message`, `player_question`, `voice_note`)** | **Firestore Only (Prod):** `notifications/{notificationId}` | **None in Prod** (Isolate `notifications:{uid}` 30s TTL; KV fallback only when Firestore disabled) | Live state in `CommsProvider` (60s poll, paused in hidden web tabs) | `GET /api/notifications`, `POST /api/notifications/read`, `DELETE /api/notifications/:id` | Recipient-isolated read/mark-read/delete; emitted on playbook/play shares & team messages |
| **Coach <-> Player Threads & Messages (`broadcast \| group \| direct`, Play/Film Links & Voice Memos)** | **Firestore Only (Prod):** `teamThreads/{threadId}` + `teamThreads/{threadId}/messages/{messageId}` | **None in Prod** (Isolate `teamThreads:all` 30s / `teamMessages:{id}` 20s; KV fallback only when Firestore disabled) | Live state in `CommsProvider` (15s open / 60s closed) | `GET /api/messages/inbox`, `POST /api/messages/threads`, `GET/DELETE /api/messages/threads/:id`, `POST /api/messages/threads/:id/messages` | Broadcast/Group coaches-write & team/subset read; Direct 1-on-1 Coach <-> Player; R2 voice notes via `targetType: "message"` |
| **Personal Athlete Notes on a Play** | Firestore `users/{uid}/playNotes/{playId}` | Included on `/api/playbook` merge | Step explanations cached at `gwpiq_play_explanations_v1:{playId}` | `POST/PATCH /api/playbook/:id` (`scope: "personal"` / `playerNotes`) | Owner read/write only |
| **Coach Whiteboard / Quickboard Drafts** | Firestore `coachDrafts/{draftId}` | KV `coachDrafts` | Editor auto-save + `/api/coach/drafts` | `GET/POST /api/coach/drafts` | Owner coach / admin read & write |
| **Built-in Playbook Coach Brief Audio (25 Plays)** | Worker Static Assets `public/audio/playbook/{playId}.mp3` | Cloudflare Edge CDN (`max-age=604800`) | Browser / AVPlayer HTTP cache | `GET /audio/playbook/:id.mp3` | Public static asset (works seamlessly in web & native `expo-audio`) |
| **Coach & Film Clip Voice Memos (Actual Audio Bytes)** | **R2 `gwpiq-film`:** `voice-notes/{targetType}/{safeTargetId}/{noteId}.{ext}` (<= 5 MB) | KV `voice-note:audio:{noteId}` (local test env only) | Recorded locally, uploaded immediately | `POST /api/voice-notes`, `GET /api/voice-notes/:id/audio` (6h HMAC-signed + HTTP `Range`) | Coach/admin/private-owner writes; 6h signed URL streams binary MP3/M4A/WebM |
| **Voice Memo Metadata (`r2Key`, `durationSec`, `authorUid`)** | Firestore `voiceNotes/{targetType}_{safeTargetId}` | KV `voice-note:{targetType}:{targetId}` & `voice-note:id:{noteId}` | Attached to `/api/playbook` & timeline clips | `GET/POST /api/voice-notes`, `DELETE /api/voice-notes/:id` | Author, coach, or admin deletes; authenticated users read (`clip` checks film access; `play` checks play visibility) |
| **On-Demand AI Play-by-Play Voice (Film AI / Coach Board)** | **R2 `gwpiq-film`:** `play-voice/{sha256Hash}.mp3` | KV `playVoice:{hash}` (fallback if no R2 bucket) | In-memory URL reuse during playback | `POST /api/ai/play-voice`, `GET /api/ai/play-voice/:hash.mp3` (6h HMAC-signed) | Any signed-in user requests synthesis; cached permanently by `SHA-256(playKey::script)` |
| **Uploaded Game Videos & Proxies (Binary MP4)** | **R2 `gwpiq-film`:** `users/{safeOwner}/videos/{videoId}.mp4` & `proxies/{videoId}.mp4` | Direct R2 `Range` (`206`) streaming | Multipart uploaded in `8 MB` chunks | `POST /api/film/upload/init`, `PUT .../part`, `POST .../complete`, `GET /api/film/media/:id` | Owner/coach/admin uploads & deletes; 6h HMAC-signed streaming URL scoped by film visibility |
| **Uploaded Film Thumbnails** | **R2 `gwpiq-film`:** `users/{safeOwner}/thumbs/{videoId}.jpg` | Edge `Cache-Control: private, max-age=3600` | Uploaded on `/complete` (`<= 400 KB` base64 -> JPEG) | `GET /api/film/media/:id?kind=thumb` | Same access scope as film entry |
| **Film Library Catalog (YouTube & Uploaded Metadata)** | Firestore `filmCatalog/{videoId}` | KV `filmMeta` + Isolate cache | Synced on Film tab load | `GET /api/ai/film-library`, `PATCH /api/ai/film-meta`, `DELETE /api/film/upload/:id` | `public`/`system` all users; `team` assigned teams; `private` owner/shared |
| **Subscribed YouTube Playlists** | Firestore `systemConfig/filmPlaylists` | KV `filmPlaylists` + Isolate `film:playlists` | Rendered in Film Room playlists | `GET/POST/DELETE /api/film/playlists`, `POST /api/film/playlists/sync` | Access-filtered per playlist `visibility` & `assignedTeamIds` |
| **2D Tactical Timelines (Keyframes, Beats, AI vs Coach Plays)** | Firestore `tacticalTimelines/{videoId}` | KV `tacticalTimelines` & `timeline:{videoId}` | Synced with Video Player | `POST/PATCH /api/ai/film-play`, `GET /api/ai/film-library` | Inherits film visibility; coaches, film managers, & clip authors edit |
| **Film Homography & Player Coordinate Traces** | Firestore `filmTraceStore/{videoId}` | KV `filmTraceStore` & `filmTrace:{videoId}` | `gwpiq_film_trace_v1:{videoId}` (offline/instant cache) | `GET/POST /api/film/trace` | Inherits film visibility; coaches & film managers write |
| **Gemini Video Analysis Results** | Firestore `videoAnalyses/{videoId}` | Loaded alongside Film Room catalog | Returned by Film AI endpoints | `POST /api/ai/film-play`, `POST /api/ai/youtube-to-drills` | Signed-in film viewers read; Worker persists |
| **Custom Coach IQ Drills** | Firestore `drills/{drillId}` | KV `customDrills` + Isolate `drills:custom` | Merged into `GET /api/drills` | `GET /api/drills`, `POST /api/ai/youtube-to-drills` | `system` readable by all; `team` readable by `teamIds[]` |
| **Beta Allowlist & Coach Invite Config** | Firestore `systemConfig/{docId}` | KV `betaAllowlistExtra`, `betaRevokedEmails`, env `ADMIN_EMAILS` & `COACH_INVITE_CODE` | Admin UI | `/api/admin/allowlist` | Admin only |
| **UI, Theme, Handedness, Tours & Audio Preferences** | Client Device Only (no Firestore needed) | N/A | `gwpiq_theme`, `gwpiq_pool_deck_v1`, `gwpiq_handedness_v1`, `gwpiq_finger_draws_v1`, `gwpiq_cap_colors_v1`, `gwpiq_tours_seen_v1`, `@gwp/sound-*` | Client ThemeProvider | Per-device persistent preferences |

---

## 3. End-to-End Data Flows (App -> Cloudflare -> Firestore / R2 / KV / Gemini -> App)

### Flow A: Authentication & Session Bootstrap (Web & Native Mobile)

```mermaid
sequenceDiagram
  autonumber
  participant App as Expo App (Web or Native iOS)
  participant AS as AsyncStorage (gwpiq_auth_session_v1)
  participant Worker as Cloudflare Worker (worker/index.js)
  participant FBAuth as Firebase Auth Identity Toolkit
  participant FS as Cloud Firestore (users/{uid})
  participant KV as Cloudflare KV (APP_STORE)

  App->>Worker: POST /api/auth/mobile-login (or web-login) with email + password
  Worker->>FBAuth: accounts:signInWithPassword (or accounts:signUp)
  FBAuth-->>Worker: localId (uid), email, idToken
  Worker->>FS: GET users/{uid}
  alt Existing user
    FS-->>Worker: User doc (role, name, teamIds, xp...)
    Worker->>FS: Merge email, role, updatedAt into users/{uid}
  else First login
    Worker->>FS: Create baseline users/{uid} doc
  end
  Worker->>Worker: signSessionToken(uid, email, role, exp 14d) with HMAC-SHA256
  alt Native / Mobile Login
    Worker-->>App: JSON { token, uid, role, profile }
    App->>AS: Save session token to gwpiq_auth_session_v1
  else Web Beta Login
    Worker-->>App: Set-Cookie gwp_session (HttpOnly, Secure) + redirect /app
  end

  Note over App,KV: Subsequent App Launch & Data Bootstrap
  App->>Worker: GET /api/profile + Authorization: Bearer token (or gwp_session cookie)
  Worker->>Worker: verifySessionToken -> resolveActor(uid, email, role, isAdmin)
  Worker->>FS: Load users/{uid} + accessible teams/{teamId}
  opt Firestore unavailable in local dev
    Worker->>KV: Fallback read user:{uid} & teams
  end
  Worker-->>App: Hydrated user profile (firstName, lastName, role, teamIds, stats)
```

---

### Flow B: Teams <-> Players <-> Coaches Bidirectional Cross-Link

```mermaid
sequenceDiagram
  autonumber
  participant Coach as Coach App
  participant Player as Player App
  participant Worker as Cloudflare Worker (worker/index.js)
  participant TeamFS as Firestore teams/{teamId}
  participant UserFS as Firestore users/{uid}

  Note over Coach,UserFS: 1. Coach creates a new squad
  Coach->>Worker: POST /api/coach/teams (or /api/auth/onboard role=coach)
  Worker->>Worker: Generate unique joinCode & teamId (team-{ts})
  par Atomic-style dual write
    Worker->>TeamFS: Create teams/{teamId} { coachUid, assistantCoachUids: [], memberUids: [coachUid], players: [] }
    Worker->>UserFS: Merge activeTeamId = teamId, teamIds = [...prev, teamId] on users/{coachUid}
  end
  Worker-->>Coach: 201 Created { team, joinCode }

  Note over Player,UserFS: 2. Athlete joins via Join Code
  Player->>Worker: GET /api/teams/join/{code}
  Worker->>TeamFS: Lookup team by uppercase joinCode
  Worker-->>Player: Team preview (id, name, club, level, playerCount)
  Player->>Worker: POST /api/auth/onboard { role: "player", joinCode, firstName, lastName, capNum, position }
  par Bidirectional cross-link update
    Worker->>TeamFS: Append playerUid to memberUids[] & upsert roster card { id, uid: playerUid, firstName, lastName, capNum } in players[]
    Worker->>UserFS: Merge firstName, lastName, capNum, position, activeTeamId = teamId, teamIds[] on users/{playerUid}
  end
  Worker-->>Player: 201 Created { profile, team }
```

> **Note:** When a coach manually adds a roster placeholder (`POST /api/coach/teams/:id/players`) for an athlete who has not signed up yet, it appends to `teams/{teamId}.players[]` without a `uid`. Removing a linked player (`DELETE /api/coach/teams/:id/players/:playerId`) bidirectionally removes them from `players[]`, `memberUids[]`, and `users/{uid}.teamIds[]` (see [Section 9.2](#92-worker-cross-link--access-edge-cases-workerindexjs--fixed)).

---

### Flow C: Coach Voice Memo Recording & Playback (Firestore Metadata + R2 Binary Stream)

```mermaid
sequenceDiagram
  autonumber
  participant Coach as Coach App (Playbook or Film Clip)
  participant Worker as Cloudflare Worker (worker/index.js)
  participant R2 as Cloudflare R2 (gwpiq-film)
  participant FS as Cloud Firestore (voiceNotes)
  participant KV as Cloudflare KV (APP_STORE)
  participant Player as Player App (expo-audio / HTML5 Audio)

  Coach->>Worker: POST /api/voice-notes (multipart/form-data OR base64 audio <= 5 MB, targetType="play"|"clip", targetId, videoId)
  Worker->>Worker: Verify RBAC (Coach/Admin, clip author, or private play owner)
  Worker->>FS: Load previous voiceNotes/{targetType}_{safeTargetId}
  opt Existing memo present
    Worker->>R2: DELETE previous prev.r2Key
    Worker->>KV: DELETE old voice-note:id:{prev.id} & voice-note:audio:{prev.id}
  end
  Worker->>R2: PUT voice-notes/{targetType}/{safeTargetId}/{noteId}.{ext} (audio bytes)
  par Persist metadata & mirrors
    Worker->>FS: SET voiceNotes/{targetType}_{safeTargetId} { id: noteId, targetType, targetId, videoId, r2Key, mimeType, durationSec, sizeBytes, authorUid }
    Worker->>KV: Mirror voice-note:{type}:{id} & voice-note:id:{noteId}
  end
  Worker->>Worker: Build 6-hour HMAC-signed URL (/api/voice-notes/{noteId}/audio?exp=...&sig=...)
  Worker-->>Coach: 200 OK { voiceNote (with audioUrl) }

  Note over Player,R2: Later Playback by Player or Teammate
  Player->>Worker: GET /api/playbook (or GET /api/voice-notes?targetType=...&targetId=...)
  Worker->>FS: Read voiceNotes metadata (or KV mirror)
  Worker-->>Player: Returns fresh 6h signed audioUrl
  Player->>Worker: GET /api/voice-notes/{noteId}/audio?exp=...&sig=... (Range: bytes=0-)
  Worker->>Worker: Verify HMAC signature & expiry (no cookie required for native AVPlayer)
  Worker->>R2: Range-read voice-notes/.../{noteId}.{ext}
  R2-->>Worker: ReadableStream audio chunk
  Worker-->>Player: 206 Partial Content (Accept-Ranges: bytes, audio bytes)
```

---

### Flow D: On-Demand AI Play-by-Play Voice Synthesis & R2 Content-Addressed Caching

```mermaid
sequenceDiagram
  autonumber
  participant Client as UnifiedPlayVoiceBar (Playbook / Board / Film 2D)
  participant Worker as Cloudflare Worker (/api/ai/play-voice)
  participant R2 as Cloudflare R2 (gwpiq-film)
  participant Gemini as Gemini 2.5 Flash Preview TTS (Charon)

  Client->>Worker: POST /api/ai/play-voice { playKey, script }
  Worker->>Worker: hash = SHA-256(playKey + "::" + script[0..900])
  Worker->>R2: HEAD play-voice/{hash}.mp3
  alt Cache Hit in R2
    R2-->>Worker: Object exists
    Worker-->>Client: { ok: true, cached: true, audioUrl: 6h-signed /api/ai/play-voice/{hash}.mp3 }
  else Cache Miss
    Worker->>Gemini: generateContent (responseModalities: AUDIO, voiceName: Charon)
    Gemini-->>Worker: PCM / MP3 audio bytes
    Worker->>R2: PUT play-voice/{hash}.mp3
    Worker-->>Client: { ok: true, cached: false, audioUrl: 6h-signed /api/ai/play-voice/{hash}.mp3 }
  end
  Client->>Worker: GET /api/ai/play-voice/{hash}.mp3?exp=...&sig=... (Range)
  Worker->>R2: Stream cached audio bytes
  R2-->>Client: 200 / 206 Audio stream synced to 2D play phases
```

*(Note: The 25 built-in standard Playbook plays do not call this endpoint — their pre-generated Coach Brief MP3s are served straight from Worker Static Assets at `/audio/playbook/{playId}.mp3`.)*

---

### Flow E: Game Film Multipart Upload + 2-Pass AI Play Extraction & 2D Homography Sync

```mermaid
sequenceDiagram
  autonumber
  participant Coach as Coach / Analyst App
  participant Worker as Cloudflare Worker (worker/index.js)
  participant R2 as Cloudflare R2 (gwpiq-film)
  participant Gemini as Gemini Multimodal Video AI (gemini-3.8-flash)
  participant FS as Cloud Firestore (filmCatalog, videoAnalyses, tacticalTimelines, filmTraceStore)

  Note over Coach,FS: Phase 1 — Chunked Multipart Video Upload
  Coach->>Worker: POST /api/film/upload/init { title, durationSec, fileSizeBytes, hasProxy, hasThumb, visibility, assignedTeamIds }
  Worker->>R2: createMultipartUpload(users/{safeOwner}/videos/{videoId}.mp4 + optional proxy)
  Worker->>FS: Create filmCatalog/{videoId} (uploadStatus: "uploading", r2Key, visibility)
  Worker-->>Coach: { videoId, playbackUploadId, proxyUploadId, chunkSizeBytes: 8 MB }
  loop Each 8 MB Chunk
    Coach->>Worker: PUT /api/film/upload/{videoId}/part?partNumber=N&uploadId=...
    Worker->>R2: uploadPart(partNumber, request.body)
    R2-->>Coach: { partNumber, etag }
  end
  Coach->>Worker: POST /api/film/upload/{videoId}/complete { playbackParts, thumbnailDataUrl }
  Worker->>R2: complete multipart upload + PUT users/{safeOwner}/thumbs/{videoId}.jpg
  Worker->>FS: Update filmCatalog/{videoId} (uploadStatus: "ready", hasThumb: true)

  Note over Coach,FS: Phase 2 — Two-Pass AI Extraction, Homography & Editable Clips
  Coach->>Worker: POST /api/ai/film-play (or POST /api/ai/detect-frame) { videoId, frameImage/videoUri, homography }
  Worker->>Gemini: Pass 1 (Locate possessions & full/half court) -> Pass 2 (Player coordinates & broadcast beats)
  Gemini-->>Worker: Keyframes, player/ball coordinates, courtMode, beat labels, narration script
  par Persist AI outputs
    Worker->>FS: SET videoAnalyses/{videoId} (drillsJson, modelUsed)
    Worker->>FS: SET tacticalTimelines/{videoId} (keyframesJson with source="ai"|"coach", beats, players, paths)
    Worker->>FS: SET filmTraceStore/{videoId} (homography corners, rms, traces)
  end
  Worker-->>Coach: Timeline keyframes, beats & traces (mirrored to AsyncStorage gwpiq_film_trace_v1:{videoId})
  opt Coach edits beat labels or draws custom Coach Play on same clip
    Coach->>Worker: PATCH /api/ai/film-play (updates beats, source="coach", or separate Coach Play)
    Worker->>FS: Update tacticalTimelines/{videoId}
  end
```

---

### Flow F: Drill Completion -> XP, Badges & Quota-Safe 1-Read Global Leaderboard

```mermaid
sequenceDiagram
  autonumber
  participant Athlete as Player App (Train Mode)
  participant Worker as Cloudflare Worker (/api/attempts & /api/leaderboard)
  participant FSUser as Firestore users/{uid} & attempts
  participant FSLB as Firestore leaderboards/global
  participant KV as Cloudflare KV (leaderboard:global)
  participant FSTeam as Firestore teams/{teamId}

  Athlete->>Worker: POST /api/attempts { drillId, category, gameMode, countdownMode, correct, reactionMs }
  Worker->>Worker: Compute xpDelta, streak, bestStreak, accuracy, iqRating, fastestReadMs, achievements[]
  par Persist attempt & profile updates
    Worker->>FSUser: SET users/{uid}/attempts/{attemptId} (immutable record)
    Worker->>FSUser: MERGE users/{uid} (xp, streak, bestStreak, completedDrills, categoryStats, personalRecords, achievements)
  end
  opt User linked to a team roster card
    Worker->>FSTeam: Sync player iqRating/accuracy/avgRtMs on teams/{teamId}.players[]
  end
  Worker->>FSLB: Load leaderboards/global, merge privacy-safe compact row (no email; omit if showOnGlobalLeaderboard=false), sort top N, SET leaderboards/global
  Worker->>KV: PUT leaderboard:global & invalidate 60s memory cache
  Worker-->>Athlete: { xpEarned, newTotalXp, newlyUnlockedAchievements, personalRecords }

  Note over Athlete,FSLB: Loading Global Leaderboard Ranks (Quota-Safe: At Most 1 Firestore Read)
  Athlete->>Worker: GET /api/leaderboard?scope=global&category=6-on-5
  Worker->>Worker: Check 60s globalLbCache -> else READ singleton leaderboards/global (1 doc!) -> else KV leaderboard:global
  Worker-->>Athlete: Ranked leaderboard + highlighted current user row & percentile
```

---

## 4. Teams <-> Players <-> Coaches Cross-Linking Model

### Do we need a separate `teamMemberships` join collection?

**No — bidirectional array cross-linking on `teams/{teamId}` and `users/{uid}` is optimal here.**

A separate join collection in Firestore (`teamMembers/{uid}_{teamId}`) is only necessary when a single group scales to **thousands of members** (exceeding Firestore's 1 MB document size limit) or requires independent per-membership queries with hundreds of memberships per user. In water polo:
- A team typically has **12–40 athletes** and **1–4 coaches** (well under ~100 members -> ~15–30 KB per team document, <3% of the 1 MB limit).
- An athlete or coach typically belongs to **1–8 teams** (`users/{uid}.teamIds[]` is tiny).

Using **bidirectional arrays** lets both the Cloudflare Worker and `firestore.rules` evaluate team membership and coach authority in a **single document lookup**, while `teams/{teamId}.players[]` cleanly supports **pre-signup roster slots** added by coaches before athletes create Firebase accounts.

### Multi-Coach Teams, Multi-Team Coaches & Dual-Team (Club + School) Siloing
- **Two or more coaches per team (`assistantCoachUids`):** Head coaches (`team.coachUid`) and admins can invite/remove co-coaches via `POST /api/coach/teams/:teamId/coaches` and `DELETE /api/coach/teams/:teamId/coaches/:coachUid` (surfaces in **Team → Coaching Staff**; in-memory `assistantCoaches[]` preserves strict `firestore.rules` field validation). Co-coaches share coaching authority on that squad via `isActorTeamCoach`, while only the Head Coach or Admin may mutate `assistantCoachUids`.
- **Dual-team athletes (e.g., Club + High School) & multi-team coaches:**
  - **Team Comms (`teamThreads`):** Strictly scoped to a single `teamId` + explicit `participantUids` (one squad at a time; cross-team DMs are rejected with `403`, and coaches message one squad per thread rather than combining rosters).
  - **Playbooks (`GET /api/playbook?teamId=...`):** Passing `?teamId=<id>` (triggered via the **Playbook** top squad-silo switcher when a user belongs to 2+ squads) strictly isolates custom plays and collections to that squad (`targetTeamId`) so Club and High School playbooks never intermingle.
  - **Film Library (`GET /api/ai/film-library?teamId=...`):** Passing `?teamId=<id>` filters team-scoped uploads and analyses strictly to `assignedTeamIds` matching that squad alongside global system/personal items.
  - **Open Beta Testing Chat (`teams/team-beta-testers`):** Managed automatically by `ensureBetaTestersTeamSynced` so all signed-in beta allowlist testers can test 1-on-1, Group, and Beta Channel messaging regardless of their primary squad.

### Cross-Link Fields

| Side | Document | Cross-Link Fields | Notes |
| --- | --- | --- | --- |
| **Team Side** | `teams/{teamId}` | `coachUid: string`<br>`assistantCoachUids: string[]`<br>`memberUids: string[]`<br>`players: TeamRosterPlayer[]` (linked rows include `uid`) | `memberUids[]` authorizes team reads across Playbooks, Film, and Team Leaderboards; `players[]` stores full roster display cards (cap #, position, split name, live stats). |
| **User Side** | `users/{uid}` | `teamIds: string[]`<br>`activeTeamId: string \| null`<br>`teamId: string \| null` (legacy alias)<br>`role: "player" \| "coach" \| "admin"` | Lets the client and Worker scope Playbook, Film Room, and Team Ranks immediately on boot without scanning all `teams` docs. |

---

## 5. Entity-Relationship Diagram

```mermaid
erDiagram
  USERS ||--o{ ATTEMPTS : "subcollection users/{uid}/attempts"
  USERS ||--o{ PLAY_NOTES : "subcollection users/{uid}/playNotes"
  USERS }o--o{ TEAMS : "teamIds[] <-> memberUids[]"
  USERS ||--o{ TEAMS : "coachUid / assistantCoachUids[]"
  USERS ||--o{ PLAYBOOK_COLLECTIONS : "coachUid"
  USERS ||--o{ PLAYBOOK_PLAYS : "ownerUid / coachUid"
  USERS ||--o{ COACH_DRAFTS : "ownerUid"
  USERS ||--o{ MEDIA_AVATARS : "ownerUid"

  TEAMS ||--o{ PLAY_OVERRIDES : "subcollection playOverrides"
  TEAMS ||--o{ GAME_PLANS : "subcollection gamePlans"
  TEAMS ||--o{ MATCHUP_STRATEGIES : "subcollection matchupStrategies"
  TEAMS ||--o{ GLOSSARY : "subcollection glossary"
  TEAMS ||--o{ STUDY_LOGS : "subcollection studyLogs"
  TEAMS }o--o{ PLAYBOOK_COLLECTIONS : "assignedTeamIds[]"
  TEAMS }o--o{ PLAYBOOK_PLAYS : "assignedTeamIds[] / teamId"
  TEAMS }o--o{ FILM_CATALOG : "teamId / assignedTeamIds[]"
  TEAMS }o--o{ DRILLS : "teamId"

  PLAYBOOK_COLLECTIONS }o--o{ PLAYBOOK_PLAYS : "playbookIds[] <-> playIds[]"
  PLAYBOOK_PLAYS ||--o| FILM_CATALOG : "filmLink.videoId"
  PLAYBOOK_PLAYS ||--o| VOICE_NOTES : "targetType=play, targetId=playId"

  FILM_CATALOG ||--|| TACTICAL_TIMELINES : "same videoId"
  FILM_CATALOG ||--|| FILM_TRACE_STORE : "same videoId"
  FILM_CATALOG ||--|| VIDEO_ANALYSES : "same videoId"
  TACTICAL_TIMELINES ||--o| VOICE_NOTES : "targetType=clip, targetId=clipId"

  VOICE_NOTES ||--|| R2_MEDIA : "r2Key -> gwpiq-film"
  FILM_CATALOG ||--o| R2_MEDIA : "r2Key / r2ProxyKey / thumbKey"
```

---

## 6. Complete Firestore Schema Reference (15 Root Collections & 7 Subcollections)

### 6.1 Users & Progress Domain

#### 1. `users/{uid}`
- **Doc ID:** Firebase Auth `uid` (sanitized via `safeDocId`)
- **Fields:**
  - **Identity & Role:** `uid` (`string`), `id` (`string`), `email` (`string`), `role` (`"player" | "coach" | "admin" | "tester"`), `firstName` (`string`), `lastName` (`string`), `name` (`string`), `club` (`string`), `avatarUrl` (`string`, e.g. `/api/media/avatar/{id}`)
  - **Athlete / Coaching Attributes:** `capNum` (`string`), `cap` (`string`), `position` (`string`), `handedness` (`"right" | "left"`), `division` (`"Girls" | "Boys" | "Women" | "Men" | "Co-Ed" | ""`), `ageGroup` (`string`), `joinCode` (`string`, on coaches)
  - **Team Links:** `teamIds` (`string[]`), `activeTeamId` (`string | null`), `teamId` (`string | null`)
  - **Gamification & Stats:** `xp` (`number`), `rankTitle` (`string`), `streak` (`number`), `bestStreak` (`number`), `iqRating` (`number`), `accuracy` (`number`), `avgRtMs` (`number`), `fastestReadMs` (`number | null`), `totalAttempts` (`number`), `correctAttempts` (`number`), `totalReactionMs` (`number`), `olympicClears` (`number`), `playmakerClears` (`number`), `blitzClears` (`number`)
  - **Structured Progress Maps:** `completedDrills` (`map<drillId, { correct, bestMs }>`, capped at 400 recent keys), `categoryStats` (`map`), `gameModeStats` (`map`), `personalRecords` (`map`), `achievements` (`string[]`)
  - **Privacy & Audit:** `showOnGlobalLeaderboard` (`boolean`, default `true`), `createdAt` (`number`), `updatedAt` (`number`)
- **RBAC:** User reads/updates own safe profile fields; Worker blocks self-elevation to `role: "coach" | "admin"` without valid invite/onboarding flow; coaches read teammate profiles; admin reads/writes all.

#### 2. `users/{uid}/attempts/{attemptId}` *(Subcollection)*
- **Doc ID:** `attempt-{ts}-{rand}`
- **Fields:** `id` (`string`), `uid` (`string`), `drillId` (`string`), `category` (`string`), `gameMode` (`string`), `countdownMode` (`boolean`), `correct` (`boolean`), `selectedOption` (`string | number`), `reactionMs` (`number`), `xpEarned` (`number`), `teamId` (`string | null`), `createdAt` (`number`)
- **RBAC:** Append-only on attempt submission; readable by owner, team coach, and admin (and cleared only via `POST /api/progress/reset`).

#### 3. `users/{uid}/playNotes/{playId}` *(Subcollection)*
- **Doc ID:** Playbook `playId`
- **Fields:** `playId` (`string`), `uid` (`string`), `playerNotes` (`string`), `updatedAt` (`number`)
- **RBAC:** Strict owner read/write only (`uid == actor.uid`).

---

### 6.2 Teams & Team-Scoped Subcollections Domain

#### 4. `teams/{teamId}`
- **Doc ID:** `team-{timestamp}` (or seeded `team-*` ID)
- **Fields:** `id` (`string`), `name` (`string`), `club` (`string`), `level` (`string`), `ageGroup` (`string`), `division` (`"Girls" | "Boys" | "Women" | "Men" | "Co-Ed" | ""`), `playersPerSide` (`5 | 6 | 7`, where `5` = `4+GK` 10U, `6` = `5+GK` 12U, `7` = `6+GK` 14U+), `joinCode` (`string`, uppercase lookup token), `coachUid` (`string`), `coachName` (`string`), `assistantCoachUids` (`string[]`), `memberUids` (`string[]`), `players` (`TeamRosterPlayer[]`: `{ id, uid?, name, firstName, lastName, capNum, cap, position, handedness, iqRating, accuracy, avgRtMs, totalAttempts, joinedAt? }`), `createdAt` (`number`), `updatedAt` (`number`)
- **RBAC:** Members (`memberUids[]`) and coaches (`coachUid`, `assistantCoachUids[]`) read; team coaches mutate roster & squad metadata; admin full access.

#### 5–9. Team Subcollections under `teams/{teamId}/...`
All 5 share the core shape `{ id, teamId, updatedAt, ...payload }`:
1. **`teams/{teamId}/playOverrides/{playId}`** — Coach custom tweaks/notes overlaid onto built-in plays for that squad, plus optional `hiddenFromTeam` / `allowedPlayerUids` / `revokedPlayerUids` ACL overrides (Team reads; Coach writes).
2. **`teams/{teamId}/gamePlans/{planId}`** — Named opponent scouting/game plans linking ordered `playIds[]` and coaching keys (Team reads; Coach writes).
3. **`teams/{teamId}/matchupStrategies/{stratId}`** — `{ id, focus ("defense"|"offense"|"special"), opponentTrait, headline, overview, zoneScheme, offensePlan, defensePlan, updatedAt }` (Team reads; Coach writes).
4. **`teams/{teamId}/glossary/{termId}`** — `{ id, term, definition, category, updatedAt }` (Team reads; Coach writes).
5. **`teams/{teamId}/studyLogs/{logId}`** — `{ id, uid, playId, durationSec, completedAt, updatedAt }` (Athletes write own study logs; Coaches read squad engagement).

---

### 6.3 Playbooks, Named Multi-Team Collections & Coach Whiteboard Domain

#### 10. `playbookCollections/{collectionId}`
- **Doc ID:** `pbc-{timestamp}-{rand}`
- **Fields:**
  - `id` (`string`), `name` (`string`, e.g., `"12U Offense"`, `"14U Defense"`)
  - `ageGroup` (`string`), `division` (`"Girls" | "Boys" | "Women" | "Men" | "Co-Ed" | ""`), `playersPerSide` (`5 | 6 | 7`), `description` (`string`), `accent` (`string`, hex color)
  - `coachUid` (`string`), `coachName` (`string`)
  - `assignedTeamIds` (`string[]`, teams whose roster receives this named playbook)
  - `allowedPlayerUids` / `revokedPlayerUids` (`string[]`, optional per-athlete inclusion/exclusion ACL lists)
  - `playIds` (`string[]`, optional linked play IDs)
  - `createdAt` (`number`), `updatedAt` (`number`)
- **RBAC:** Owner coach or admin creates/updates/deletes; team coaches & assigned team athletes read collections where `assignedTeamIds` intersects `user.teamIds[]`.

#### 11. `playbookPlays/{playId}`
- **Doc ID:** `play-{timestamp}` or standard ID
- **Fields:**
  - **Core:** `id` (`string`), `name` (`string`), `category` (`string`, e.g. `6-on-5`, `10U 4-on-3 Man-Up`, `12U 5-on-5`, `Counter Attack`, `Defense`), `ageGroup` (`string`), `playersPerSide` (`5 | 6 | 7`), `courtMode` (`"half" | "full"`), `isStandard` (`boolean`), `summary` (`string`), `coachNotes` (`string`)
  - **Scope & Ownership:** `visibility` (`"system" | "public" | "team" | "private"`), `teamId` (`string | null`), `assignedTeamIds` (`string[]`), `playbookIds` (`string[]`, links into `playbookCollections`), `allowedPlayerUids` (`string[]`, optional restrict list), `revokedPlayerUids` (`string[]`, optional block list), `coachUid` (`string`), `ownerUid` (`string`), `authorRole` (`"coach" | "player" | "admin"`), `authorName` (`string`)
  - **Tactical Geometry:** `phases` (`array` of step animations/keyframes), `markers` (`array`), `paths` (`array`)
  - **Film Deep-Link:** `filmLink` (`{ videoId, timestampSec, clipId?, title? }` — powers the `"From Film"` badge & click-to-jump back to the Film Room timestamp)
  - **Timestamps:** `createdAt` (`number`), `updatedAt` (`number`)
- **RBAC:** `public`/`system` plays readable by all; `team` plays readable when caller's `teamIds[]` matches `teamId`, `assignedTeamIds[]`, or an assigned `playbookCollection`; `private` plays visible & editable strictly to `ownerUid`/`coachUid`; both coaches & athletes can save personal (`visibility: "private"`) plays.

#### 12. `coachDrafts/{draftId}`
- **Doc ID:** `draft-{timestamp}`
- **Fields:** `id` (`string`), `type` (`"animated" | "quickboard"`), `title` (`string`), `ownerUid` (`string`), `teamId` (`string`, optional), `payloadJson` (`string` serialized phases/strokes/courtMode), `createdAt` (`number`), `updatedAt` (`number`)
- **RBAC:** Filtered by `ownerUid == actor.uid` (or admin).

---

### 6.4 Film Room, Homography & 2D Extraction Domain

#### 13. `filmCatalog/{videoId}`
- **Doc ID:** YouTube video ID or `upl_{base36ts}_{rand}`
- **Fields:**
  - `videoId` (`string`), `sourceType` (`"youtube" | "upload"`), `storageLabel` (`string`), `visibility` (`"public" | "system" | "team" | "private"`)
  - **YouTube fields:** `youtubeUrl`, `channelTitle`, `playlistId`, `publishedAt`
  - **R2 Upload fields:** `r2Key`, `r2ProxyKey`, `thumbKey`, `hasThumb`, `uploadStatus` (`"uploading" | "ready"`), `durationSec`, `fileSizeBytes`, `codec`, `recordedDate`
  - **Sharing & Ownership:** `ownerUid`, `uploaderUid`, `uploaderName`, `ownerRole`, `teamId`, `assignedTeamIds` (`string[]`), `sharedWithEmails` (`string[]`), `sharedWithUids` (`string[]`), `tags` (`string[]`), `coachNotes`, `updatedAt`
- **RBAC (`canActorAccessFilm`):** `public`/`system` -> all authenticated users; `team` -> `assignedTeamIds` / `teamId` in caller's `teamIds[]`; `private` -> `ownerUid`/`uploaderUid` or `sharedWithUids`/`sharedWithEmails`. Deleting or editing metadata requires `canActorManageFilm` (owner, coach, or admin).

#### 14. `tacticalTimelines/{videoId}`
- **Doc ID:** Matches `filmCatalog.videoId`
- **Fields:**
  - `videoId` (`string`), `youtubeUrl` (`string`), `title` (`string`), `aiMode` (`string`), `modelUsed` (`string`, e.g. `"gemini-3.8-flash"`), `keyframeCount` (`number`), `analyzedAt` (`number`), `updatedAt` (Firestore timestamp)
  - `keyframesJson` (`string` JSON array of keyframes/clips: `{ id, timestampSec, startSec, endSec, title, source: "ai" | "coach", courtMode: "half" | "full", beats: [{ t, label, note }], players: [...], paths: [...], narration, authorUid, updatedAt }`)
- **RBAC:** Inherits access from `filmCatalog/{videoId}`; mutating keyframes requires coach, film manager, or clip `authorUid`.

#### 15. `filmTraceStore/{videoId}`
- **Doc ID:** Matches `filmCatalog.videoId`
- **Fields:** `videoId` (`string`), `viewCount` (`number`), `frameCount` (`number`), `updatedAt` (`number`), `payloadJson` (`string` serialized `{ homography (pool corners, courtMode, rms, off-screen virtual points), views[], frames[], traces[] }`)
- **RBAC:** Inherits access from `filmCatalog/{videoId}`; writes require coach, film manager, or admin.

#### 16. `videoAnalyses/{videoId}`
- **Doc ID:** Matches `videoId`
- **Fields:** `videoId` (`string`), `youtubeUrl` (`string`), `title` (`string`), `channelTitle` (`string`), `thumbnail` (`string`), `modelUsed` (`string`), `aiProvider` (`"ai-studio"`), `drillCount` (`number`), `analyzedAt` (`number`), `drillsJson` (`string` serialized Gemini Pass 1 / Pass 2 extracted drills), `updatedAt` (Firestore timestamp)
- **RBAC:** Signed-in users read; Worker persists AI output.

---

### 6.5 Voice Memos, Leaderboards, Drills, Avatars & System Config Domain

#### 17. `voiceNotes/{targetType}_{safeTargetId}`
- **Doc ID:** Deterministic composite ID, e.g., `play_pb-6v5-umbrella`, `clip_kf-17659123`, or `message_msg-1797...`
- **Fields:** `id` (`"vn-{ts}-{rand}"`), `targetType` (`"play" | "clip" | "message"`), `targetId` (`string`), `videoId` (`string`, present when `targetType == "clip"`), `threadId` (`string`, optional when `targetType == "message"`), `r2Key` (`"voice-notes/{targetType}/{safeTargetId}/{noteId}.{ext}"`), `mimeType` (`string`), `durationSec` (`number`), `sizeBytes` (`number`), `authorUid` (`string`), `authorName` (`string`), `updatedAt` (`number`)
- **RBAC:** Coaches/admins, clip authors, private play owners, and team message thread participants can upload/replace; authors/coaches/admins can delete; actual audio bytes live in R2 and stream via 6h HMAC-signed `/api/voice-notes/{noteId}/audio`.

#### 18. `notifications/{notificationId}`
- **Doc ID:** `ntf-{timestamp}-{rand}`
- **Fields:** `id`, `recipientUid`, `senderUid`, `senderName`, `senderRole`, `teamId`, `type` (`"play_shared" | "playbook_shared" | "film_shared" | "coach_message" | "player_question" | "voice_note" | "access_updated"`), `title`, `body`, `targetKind` (`"play" | "playbook" | "film" | "thread" | "team"`), `targetId`, `secondaryId`, `timestampSec`, `read` (`bool`), `readAt`, `createdAt`, `updatedAt`
- **RBAC:** Recipient (`recipientUid == uid`) or admin reads, marks read (`read` / `readAt`), or deletes; Worker fans out notifications automatically when plays/playbooks are shared or messages/voice notes are sent.

#### 19. `teamThreads/{threadId}` & Subcollection `teamThreads/{threadId}/messages/{messageId}`
- **Thread Doc ID:** `thr-{timestamp}-{rand}`
- **Thread Fields:** `id`, `teamId`, `coachUid`, `kind` (`"broadcast" | "group" | "direct"`), `title`, `participantUids[]`, `participantKey` (sorted pipe-joined `participantUids` for continuous thread reuse per grouping), `recipientLabels[]`, `createdByUid`, `createdByName`, `createdByRole`, `lastMessageText`, `lastMessageHasVoice`, `lastAttachmentTitle`, `lastAttachmentKind` (`"" | "play" | "film"`), `lastSenderUid`, `lastSenderName`, `lastMessageAt`, `lastReadAtByUid` (per-UID read timestamps), `createdAt`, `updatedAt`
- **Message Subdoc Fields (`teamThreads/{threadId}/messages/{messageId}`):** `id`, `threadId`, `teamId`, `senderUid`, `senderName`, `senderRole`, `senderCapNum`, `text`, `attachment` (`{ kind: "play" | "film", targetId, title, subtitle?, timestampSec?, youtubeUrl?, videoId?, playId? }`), `voiceNoteId` (linked R2 `voiceNotes` record), `createdAt`, `updatedAt`
- **RBAC & Continuity:** Any squad member (coach or player) can start or reply to continuous `direct` (1-on-1 Coach <-> Player OR Player <-> Teammate) and `group` threads (`includeCoach` optional for player units); `broadcast` (continuous team-wide channel) is restricted to team coaches/admins. Exact participant sets automatically resume their existing continuous thread unless a distinct custom topic `title` or `createNewThread: true` is specified. Only thread `participantUids` (and team-channel members for `broadcast`, plus admins) access a thread, so private player-to-player chats stay isolated from non-participating coaches' inboxes.

#### 20. `leaderboards/global` *(Singleton Summary Document)*
- **Doc ID:** `"global"`
- **Fields:**
  - `updatedAt` (`number`)
  - `entries` (`array` capped at `MAX_GLOBAL_LB_ENTRIES`): Each entry stores `{ id (opaque leaderboard hash), name (privacy-safe format, NO email), capNumber, position, team, correctCount, totalAttempts, accuracyPct, avgReactionMs, fastestMs, xp, streak, bestStreak, iqRating, rankTitle, badges[], categoryStats }`
- **RBAC:** Client reads only via `GET /api/leaderboard`; Worker-only write so athletes cannot forge XP or times. Users with `showOnGlobalLeaderboard: false` are stripped automatically.

#### 19. `drills/{drillId}`
- **Doc ID:** `drillId`
- **Fields:** `id` (`string`), `title` (`string`), `category` (`string`), `pillar` (`string`), `status` (`"published"`), `visibility` (`"system" | "team"`), `teamId` (`string`), `coachUid` (`string`), `youtubeUrl` (`string`), `filmFreezeSec` (`number`), `drillJson` (`string` serialized interactive court/pass/defend/multi-step challenge), `createdAt` (`number`), `updatedAt` (`number`)

#### 20. `mediaAvatars/{avatarId}`
- **Doc ID:** `av-{timestamp}-{rand}`
- **Fields:** `id` (`string`), `ownerUid` (`string`), `mime` (`"image/jpeg" | "image/png" | "image/webp"`), `base64` (`string`), `createdAt` (`number`)

#### 21. `systemConfig/{docId}` & `betaCodes/{code}`
- **`systemConfig/filmPlaylists`:** `{ id: "filmPlaylists", playlists: { [playlistId]: { id, url, title, visibility, assignedTeamIds, ownerUid, videoIds[], updatedAt } }, updatedAt }`
- **`systemConfig/betaAllowlist`:** Additional approved tester emails & revoked email controls alongside `env.ADMIN_EMAILS`.
- **`betaCodes/{code}`:** Coach/beta invite codes (protected, admin/Worker managed).

*(Summary: 17 top-level root collections — adding `notifications` and `teamThreads` — plus 8 subcollections including `teamThreads/{threadId}/messages`, `users/{uid}/attempts`, `users/{uid}/playNotes`, and 5 subcollections under `teams/{teamId}`.)*

---

## 7. File, Audio & Object Storage Directory (R2, Static Assets, KV, Client AsyncStorage)

### 7.1 Cloudflare R2 (`FILM_MEDIA` -> Bucket `gwpiq-film`)

| Object Key Pattern | Max Size / Format | Lifecycle & Cleanup | Signed Delivery Endpoint |
| --- | --- | --- | --- |
| `users/{safeOwner}/videos/{videoId}.mp4` | Multipart upload (`8 MB` parts) | Deleted automatically on `DELETE /api/film/upload/:id` | `GET /api/film/media/:id?exp=...&sig=...` (`206` Range) |
| `users/{safeOwner}/proxies/{videoId}.mp4` | Optional playback/AI proxy (`8 MB` parts) | Deleted on upload delete | `GET /api/film/media/:id?kind=proxy&exp=...&sig=...` |
| `users/{safeOwner}/thumbs/{videoId}.jpg` | JPEG thumbnail (`<= 400 KB` base64 source) | Deleted on upload delete | `GET /api/film/media/:id?kind=thumb&exp=...&sig=...` |
| `voice-notes/{targetType}/{safeTargetId}/{noteId}.{ext}` | Audio `.webm` / `.m4a` / `.mp3` / `.ogg` / `.wav` (`<= 5 MB`) | Old R2 key deleted automatically when memo is replaced or deleted | `GET /api/voice-notes/:noteId/audio?exp=...&sig=...` (6h TTL, `206` Range) |
| `play-voice/{sha256Hash}.mp3` | Content-addressed Gemini TTS (`Charon`) audio | Immutable cache keyed by `SHA-256(playKey::script)` | `GET /api/ai/play-voice/:hash.mp3?exp=...&sig=...` (6h TTL, `206` Range) |

### 7.2 Cloudflare Worker Static Assets (`public/`, served via `ASSETS`)

- `public/app/` — Compiled Expo Web SPA/PWA served at `https://iq.gowaterpolo.com/app/`
- `public/hero-waterpolo.mp4` — Full-bleed looping game footage for Splash & Walkthrough backgrounds
- `public/audio/playbook/{playId}.mp3` — 25 pre-generated Coach Brief audio tracks (`Cache-Control: public, max-age=604800`)
- `public/audio/walkthrough-*.mp3` — Pre-generated neural walkthrough narration clips (including `walkthrough-voice-to-play.mp3`)

### 7.3 Cloudflare KV (`APP_STORE` -> Namespace `10977e7cf2314c33ad0d592c10f59202`)

Used as a fast edge cache and fallback/local-test mirror (Firestore remains the authoritative database in production; **Comms & Notifications skip KV completely in production** when Firestore is enabled to prevent KV `put`/`list` quota exhaustion on polling):
- **Identity & Teams (KV skipped for `list("user:")` when Firestore returns users):** `user:{uid}`, `activeProfile`, `teams`, `attempts`, `betaAllowlistExtra`, `betaRevokedEmails`
- **Comms & Notifications (Offline / Test Fallback Only):** `notifications:{uid}`, `teamThreads`, `teamMessages:{threadId}` *(never read or written in production when Firestore is configured)*
- **Playbooks & Board:** `playbookCollections`, `playbookCustomPlays`, `playbookGlossary`, `playbookGamePlans`, `playbookStrategies`, `playbookStudyLog`, `coachDrafts`
- **Film & Drills:** `customDrills`, `tacticalTimelines`, `timeline:{videoId}`, `filmMeta`, `filmTraceStore`, `filmTrace:{videoId}`, `filmPlaylists`
- **Voice, Avatars & Leaderboard:** `voice-note:{targetType}:{targetId}`, `voice-note:id:{noteId}`, `voice-note:audio:{noteId}` *(local-test audio fallback)*, `playVoice:{hash}` *(fallback if no R2 binding)*, `leaderboard:global`, `avatar:{avatarId}`

### 7.4 Client Device Cache (`AsyncStorage` in `gowaterpoloiq-app`)

| Key Pattern | Contents | Sync / Persistence Role |
| --- | --- | --- |
| `gwpiq_auth_session_v1` | `{ token, uid, email, role, ... }` | Bearer auth session for native/mobile clients |
| `gwpiq_api_url` | Active API base URL | Allows switching Worker origin if overridden |
| `gwpiq_playbook_cache_v1` | Last fetched plays, collections, strategies, game plans | Instant Playbook load before network refresh |
| `gwpiq_film_trace_v1:{videoId}` | Homography & trace backup per video | Prevents losing manual trace edits offline |
| `gwpiq_progress_v1` | XP, streak, completed drills, badges snapshot | Instant UI progress display on launch |
| `gwpiq_play_explanations_v1:{playId}` | Cached step-by-step coach explanations | Instant playback overlay |
| `gwpiq_selected_coach_team` | Last selected team ID in Coach Board Roster Drawer | Remembers active squad on whiteboard |
| `gwpiq_roster_avatars_v1` | Local roster avatar cache | Fast teammate avatar rendering |
| `gwpiq_theme`, `gwpiq_pool_deck_v1`, `gwpiq_role`, `gwpiq_onboarded`, `gwpiq_handedness_v1`, `gwpiq_finger_draws_v1`, `gwpiq_cap_colors_v1`, `gwpiq_tours_seen_v1`, `gwpiq_open_playbook_scope`, `@gwp/sound-muted`, `@gwp/sound-mode` | UI theme, Pool Deck high-contrast toggle, handedness, Apple Pencil draw mode, cap colors, `?` tour completion state, deep-link scope, sound preferences | Purely per-device UX preferences |

---

## 8. Worker API Route Index

| Domain | Endpoints (`worker/index.js`) |
| --- | --- |
| **Auth & Onboarding** | `POST /api/auth/web-login`, `POST /api/auth/mobile-login`, `POST /api/auth/web-logout`, `GET /logout`, `GET /api/auth/me`, `POST /api/auth/demo`, `GET /api/teams/join/:code`, `POST /api/auth/onboard` |
| **Profile, Drills & Leaderboard** | `GET/PATCH /api/profile`, `GET /api/drills`, `POST /api/attempts`, `POST /api/progress/reset`, `GET /api/leaderboard` |
| **Teams & Rosters** | `GET/POST /api/coach/teams`, `PATCH /api/coach/teams/:teamId`, `POST /api/coach/teams/:teamId/coaches`, `DELETE /api/coach/teams/:teamId/coaches/:coachUid`, `POST /api/coach/teams/:teamId/players`, `PATCH/DELETE /api/coach/teams/:teamId/players/:playerId` |
| **Playbooks, Collections, Access & Drafts** | `GET/POST /api/playbook` (`?teamId=` siloing), `PATCH/DELETE /api/playbook/:id`, `PATCH /api/playbook/:id/access`, `POST /api/playbook/:id/study`, `POST /api/playbook/:id/film-link`, `POST/DELETE /api/playbook/collections`, `POST /api/playbook/strategies`, `POST /api/playbook/game-plans`, `POST /api/playbook/glossary`, `GET/POST /api/coach/drafts` |
| **In-App Notifications & Team Comms** | `GET /api/notifications`, `POST/PATCH /api/notifications/read`, `DELETE /api/notifications/:id`, `GET /api/messages/inbox`, `POST /api/messages/threads`, `GET/DELETE /api/messages/threads/:threadId`, `POST /api/messages/threads/:threadId/messages`, `POST /api/messages/threads/:threadId/read` |
| **Voice Memos & Media** | `GET/POST /api/voice-notes`, `DELETE /api/voice-notes/:noteId`, `GET/HEAD /api/voice-notes/:noteId/audio`, `POST /api/ai/play-voice`, `GET/HEAD /api/ai/play-voice/:hash.mp3`, `GET /audio/playbook/:id.mp3`, `POST /api/media/avatar`, `GET /api/media/avatar/:id` |
| **Film Room & Uploads** | `GET /api/ai/film-library` (`?teamId=` siloing), `PATCH /api/ai/film-meta`, `GET /api/film/playlists`, `POST/DELETE /api/film/playlists`, `POST /api/film/playlists/sync`, `POST /api/film/upload/init`, `PUT /api/film/upload/:id/part`, `POST /api/film/upload/:id/complete`, `GET /api/film/media-url/:id`, `GET/HEAD /api/film/media/:id`, `DELETE /api/film/upload/:id`, `GET/POST /api/film/trace` |
| **AI Coaching, Guide & Video Extraction** | `POST /api/ai/assistant` (Coach Mode tactical Q&A + live 2D whiteboards; Guide Mode navigation + `TourTarget` spotlight routing), `POST /api/ai/transcribe` (spoken audio STT), `POST /api/coach/text-to-play`, `POST /api/coach/review-play`, `POST /api/coach/sketch-to-play`, `POST /api/coach/explain-play`, `POST /api/coach/spotlight`, `POST /api/coach/slice-play`, `POST /api/ai/detect-frame`, `POST /api/ai/narrate-step`, `POST/PATCH /api/ai/film-play`, `POST /api/ai/youtube-to-drills`, `GET /api/youtube/search` |
| **Admin & Health** | `GET /api/health`, `/api/admin/allowlist`, `POST /api/admin/migrate-kv-to-firestore` |

---

## 9. Security Model & Audit Hardening Status

Production traffic is protected because **all client requests authenticate through the Cloudflare Worker (`worker/index.js`)**, which enforces RBAC before invoking the Firestore REST API or R2, and issues expiring HMAC-SHA256 signed URLs for media playback. Every finding from the December 2026 security and schema audit has been resolved:

### 9.1 Defense-in-Depth [`firestore.rules`](../firestore.rules) — Hardened
1. **`voiceNotes/{noteId}` added:** Allows authenticated reads and denies direct client creates/updates/deletes so only the Worker mutates Firestore + R2 atomically.
2. **`playbookCollections/{collectionId}` + `isValidPlaybookCollection(data)` added:** Scoped reads by owner coach or `assignedTeamIds[]`, owner-coach/admin writes, immutable `coachUid`/`createdAt`.
3. **`leaderboards/{docId}` added:** Authenticated reads on `leaderboards/global` with all direct client writes denied so XP, streaks, and fastest times cannot be forged.
4. **`isValidUser(data, uid)` updated:** Synced allowlist + validators for `id`, `firstName`, `lastName`, `showOnGlobalLeaderboard`, `bestStreak`, `fastestReadMs`, `rankTitle`, `achievements`, `personalRecords`, `categoryStats`, `gameModeStats`, `completedDrills`, `correctAttempts`, `totalReactionMs`, `olympicClears`, `playmakerClears`, and `blitzClears`.
5. **`isValidTeam(data)` & `playbookPlays/{playId}` updated:** Added `ageGroup` on teams, added `name`, `courtMode`, `summary`, `coachNotes`, `phases`, `markers`, `paths`, `ownerUid`, `authorRole`, `authorName`, `assignedTeamIds`, `playbookIds` on plays, added `assignedTeamIds` / `public` read scoping, and permitted players to create/manage their own personal (`visibility == 'private'`) plays.
6. **Stale duplicate rules removed:** Deleted the legacy unused `firebase/firestore.rules` draft so root [`firestore.rules`](../firestore.rules) (referenced by [`firebase.json`](../firebase.json)) is the single source of truth.
   *(Deployment note: deploy updated rules to project `gwp-iq` via `firebase deploy --only firestore:rules --project gwp-iq` from an authenticated Firebase CLI session.)*

### 9.2 Worker Cross-Link & Access Edge Cases (`worker/index.js`) — Fixed
1. **Player removal bidirectional unlink (`DELETE /api/coach/teams/:teamId/players/:playerId`):** Removing a player now removes their card from `teams/{teamId}.players[]`, removes their `uid` from `teams/{teamId}.memberUids[]`, removes `teamId` from `users/{uid}.teamIds[]` (and clears matching `activeTeamId`/`teamId`), and invalidates `user:{uid}` + `playbook:` caches so removed players immediately lose team playbook/film access.
2. **Play voice-note read check (`GET /api/voice-notes?targetType=play`):** Now verifies play visibility via `loadPlaybookForActor` for custom plays (`private` or `team`), denying unauthorized callers with `403`.
3. **Web cookie identity precedence (`gwp_session` vs `X-GWP-App-Key`):** `worker/index.js` always verifies the signed `gwp_session` cookie (and `Authorization: Bearer`) ahead of `X-GWP-App-Key`, so Web beta testers always resolve to their own Firebase account rather than `admin-owner`.
4. **Co-coach management (`assistantCoachUids`):** Only Head Coach (`team.coachUid`) or Admin can add/remove co-coaches via `/api/coach/teams/:teamId/coaches`, preserving strict `firestore.rules` immutability for assistant coaches.

### 9.3 Future Media Optimization Note
- **`mediaAvatars`:** Currently stores small base64 profile photos directly in Firestore + KV. While capped to small thumbnails this stays well under Firestore limits, and can later migrate to R2 (`users/{uid}/avatar.jpg`) if full-resolution avatars are introduced.
