# Team Pilot → Paid Subscriptions & Usage Metering Roadmap

> **Purpose:** Actionable engineering & operations playbook for moving goWaterPolo IQ from **Private Beta** (`iq.gowaterpolo.com`) → **Closed Team Pilot** → **Public Paid Launch** (Web + iOS App Store).  
> **Codebase References:**  
> - Backend & Auth Gate: [`worker/index.js`](../worker/index.js)  
> - Security Rules Schema: [`firestore.rules`](../firestore.rules)  
> - Data Architecture: [`docs/FIRESTORE_ARCHITECTURE.md`](./FIRESTORE_ARCHITECTURE.md)  
> - Current Beta Tester Guide: [`docs/BETA_TESTER_SETUP.md`](./BETA_TESTER_SETUP.md)

---

## Architecture Principles (Why This Stays Simple & Secure)

Because all Web and iOS clients authenticate through `worker/index.js` and [`firestore.rules`](../firestore.rules) prevents clients from elevating `role` or mutating server-controlled fields:
1. **Single Entitlement Truth:** Subscription status (`plan`, `status`, `seatLimit`, `currentPeriodEnd`) lives in Firestore (`users/{uid}.subscription` and `teams/{teamId}.subscription`), written **exclusively** by Worker webhook handlers using the Service Account.
2. **Team-First Licensing:** A Coach or Club buys a **Team/Club Plan** once -> every player on `teams/{teamId}.memberUids[]` inherits Pro playbooks & Film Room automatically without forcing 12U–18U athletes to enter credit cards.
3. **Meter Before Expensive AI/Storage Calls:** Gemini video analysis, TTS synthesis, and R2 multipart film uploads pass through `worker/index.js`, so monthly quota enforcement and cost tracking require **zero client trust**.

---

## Phase 1: Testing With a Live Team (Team Pilot Checklist)

Do **not** open public self-serve billing yet. Run 1–2 real squads for 2–4 weeks in **"Observe-Only Metering"** mode so you capture real per-team AI and storage costs.

### Step 1 — Provision the Pilot Squad & Coach
1. Follow [`docs/BETA_TESTER_SETUP.md`](./BETA_TESTER_SETUP.md) to allowlist the head coach + assistant coaches (or bulk-import athlete emails via `POST /api/admin/allowlist` / `ALLOWED_BETA_EMAILS`).
   - *Shortcut for larger team pilots:* Add a **Team Pilot Promo Code** mode in `worker/index.js` (`betaCodes/{code}` — already outlined in `firestore.rules:373-385`) so entering an invite code on signup auto-allowlists the email, links the athlete to `teams/{teamId}`, and sets a pilot expiration date (`expiresAt`).
2. Coach creates their squad on the **Team** tab (choosing `ageGroup`, `division`, and `playersPerSide` — `10U 4+GK`, `12U 5+GK`, or `14U+ 6+GK`) and shares the generated **`joinCode`**.
3. If pilot testers use native iOS instead of the Safari/Chrome PWA (`https://iq.gowaterpolo.com/app/`), invite their Apple IDs in **App Store Connect → TestFlight**.

### Step 2 — Turn On Observe-Only Usage Telemetry (Before Enforcing Caps)
Add lightweight **non-blocking** metering (`ctx.waitUntil(...)`) inside `worker/index.js` so latency stays ~0 ms while collecting real unit-cost metrics in Firestore `usageMeters/{ownerKey}_{YYYY-MM}`:

| Tracked Metric | Where It Increments in `worker/index.js` | Why We Measure It |
| --- | --- | --- |
| `filmAnalysesCount` & `geminiInputTokensEst` | Pass 1 & Pass 2 film clip extractors (`geminiVideoService.js`) | Primary variable AI cost per team/month |
| `boardAiCount` | `/api/coach/voice-to-play`, `/api/coach/sketch-to-play`, insights | Coach board AI frequency |
| `ttsGenerationsCount` | `/api/ai/play-voice` *(only on R2 cache miss)* | Confirms SHA-256 `play-voice/{hash}.mp3` cache hit rate |
| `videoStorageBytes` | `/api/film/upload/complete` (`+bytes`) & `DELETE` (`-bytes`) | R2 storage footprint per squad |
| `activeAthletesCount` / `drillsCompleted` | `/api/attempts`, `/api/playbook/:id/study` | Measures weekly player engagement for renewal proof |

### Step 3 — Pilot Exit Criteria
Before flipping on payments, verify across the pilot squad:
- Average monthly Gemini + R2 cost per active squad fits cleanly inside planned pricing (< 20–30% COGS).
- Players & coaches consistently stay signed in without allowlist friction (`14-day` cookie/token refresh works cleanly).
- Playbook voiceover & Film → 2D workflows complete reliably on pool-deck Wi-Fi/LTE.

---

## Phase 2: Product Tiers & Entitlement Matrix

Implement a single server helper `resolveEntitlements(actor, userDoc, accessibleTeams)` inside `worker/index.js`:

| Tier Key | Who Buys | Product Access | Monthly Usage Quotas |
| --- | --- | --- | --- |
| `free` | Any open signup | • Daily capped IQ drills (e.g., 10/day), basic profile & stats<br>• **Full Team access** if linked to an active paid `teamId`<br>• 1 saved local board draft | `0` film uploads, `0` Film AI scans, `2` Board AI tries/mo |
| `player_pro` | Individual athlete (iOS IAP or Web Stripe) | • Unlimited Blitz, Sequence, Countdown & Global Ranks + Badges<br>• Full library voice playback + personal `playNotes` | `10` Voice/Sketch AI plays/mo |
| `coach_team` | Head Coach / Booster Club (1 squad, up to 25 active seats) | • Unlocks `coach_team` Playbook & Film perks for **all 25 squad members**<br>• Unlimited Coach Boards, Playbook Collections & Athlete IQ Analytics<br>• Film Room Uploads + YouTube Playlist Sync | `50 GB` R2 storage<br>`25` Film AI analyses/mo<br>`50` Board AI/mo<br>`150` new TTS/mo |
| `club_pro` | Club / HS Athletics Program (unlimited squads) | • Multi-squad roster management + shared club library<br>• Custom seat cap (`100+`), Club Analytics, overage add-ons | `250 GB` R2 storage<br>`150` Film AI analyses/mo + top-up packs |

> **Entitlement Resolution Rule:** A user's effective tier is `max(userDoc.subscription, highestActiveSubscriptionAcrossUserTeams)`. If a user leaves or is removed from a paid team (`DELETE /api/coach/teams/:id/players/:playerId`), their team-inherited perks drop automatically back to their personal tier (`free` or `player_pro`).

---

## Phase 3: Payments Integration (Apple IAP + Stripe -> One Source of Truth)

To comply with Apple App Store rules **and** keep B2B Stripe checkout simple on Web:

```text
  Web / Club Invoice / Team Checkout           Native iOS App (iPhone & iPad)
  ──────────────────────────────────           ──────────────────────────────
     Stripe Checkout + Billing Portal            Apple StoreKit 2 / RevenueCat
                  │                                           │
                  ▼                                           ▼
        POST /api/billing/stripe-webhook      POST /api/billing/revenuecat-webhook
        (Verify Stripe-Signature HMAC)        (Verify Authorization Bearer secret)
                  └───────────────────┬───────────────────────┘
                                      ▼
                    Cloudflare Worker (worker/index.js)
                    Update Firestore transactionally:
                      • users/{uid}.subscription  (if personal plan)
                      • teams/{teamId}.subscription (if team/club plan)
                      • billingEvents/{eventId} (idempotency log)
```

### Billing Implementation Tasks
1. **Stripe Setup (Web + B2B Clubs):**
   - Create Stripe Products & Prices (`player_pro_monthly/annual`, `coach_team_monthly/annual`, `club_pro_annual`, optional AI credit top-up pack).
   - Add endpoints in `worker/index.js`:
     - `POST /api/billing/checkout-session` — passes `client_reference_id = uid` and `metadata: { uid, teamId, planKey }`, returns hosted Stripe Checkout URL.
     - `POST /api/billing/portal-session` — opens Stripe Customer Portal so coaches/players update cards, download receipts, or cancel cleanly without custom UI.
     - `POST /api/billing/stripe-webhook` — handles `checkout.session.completed`, `customer.subscription.updated`, `customer.subscription.deleted`, and `invoice.payment_failed`. Verify Stripe webhook signature and dedupe via Firestore `billingEvents/{stripeEventId}`.
2. **iOS In-App Purchases (RevenueCat + StoreKit 2):**
   - Configure products in App Store Connect matching `player_pro` and `coach_team`.
   - Use **RevenueCat SDK** initialized with `appUserID = uid` (Firebase Auth UID!) so purchases on iPhone/iPad map 1:1 to `users/{uid}`.
   - Configure RevenueCat Webhook -> `POST /api/billing/revenuecat-webhook` updating the exact same `users/{uid}.subscription` shape in Firestore.
   - *(Web vs. iOS UI parity rule: Show native IAP purchase sheet on iOS; show Stripe Checkout button on Web (`Platform.OS === "web"`); show `"Manage Plan"` syncing read-only entitlement badges across both.)*
3. **Grace Periods & Downgrades (Do NOT Delete User Data):**
   - On `past_due`: allow a 7-day grace window before switching `status` to `"expired"`.
   - On downgrade to `free`: switch read/upload checks to read-only (`POST /api/film/upload/init` blocked until storage is under quota or renewed) without deleting existing coach plays or film so renewals recover seamlessly.

---

## Phase 4: Enforcement Changes Required Before Public Launch

### 1. Open Signup Flag in `worker/index.js` & `wrangler.toml`
- Add env var `AUTH_GATE_MODE`:
  - `"private_beta"` *(current default)* -> enforces `getEffectiveAllowlist()`.
  - `"invite_code"` *(optional pilot)* -> allows signup with valid `betaCodes` doc OR allowlisted email.
  - `"public"` *(commercial launch)* -> removes mandatory allowlist gate on `/api/auth/web-login` and `/api/auth/mobile-login`, enabling Sign In / Sign Up for anyone + email verification / password reset links.

### 2. Server-Side Quota & Feature Guards in `worker/index.js`
Add `requireFeature(entitlements, capability)` and `consumeMonthlyQuota(env, fbCfg, ownerKey, metric, limit)` helpers:
- Before Gemini Video Extraction (`POST /api/ai/film-play`, `POST /api/ai/youtube-to-drills`): verify `coach_team` / `club_pro` + `meter.filmAnalysesCount < entitlements.maxFilmAnalyses`.
- Before Video Upload (`POST /api/film/upload/init`): verify `meter.videoStorageBytes + requestedSizeBytes <= entitlements.maxStorageBytes`.
- Before Coach Roster Additions (`POST /api/coach/teams/:id/players` & `/api/auth/onboard` join): check `team.memberUids.length < team.seatLimit`.
- Before Daily Drill Play (`GET /api/drills` / `POST /api/attempts`): enforce free-tier daily cap if not `player_pro` and not on an active team plan.
- Return consistent `402 Payment Required` JSON `{ error, code: "UPGRADE_REQUIRED", requiredPlan, currentUsage, limit }` so client UI opens a clean **Upgrade Sheet** with context.

### 3. Firestore Security Rules Updates ([`firestore.rules`](../firestore.rules))
Add locked-down schema blocks (using the exact same Worker Service Account–only write pattern already used for `leaderboards` and `systemConfig`):
- `usageMeters/{meterId}` — Client SDK `allow read` for owner/team coach; `allow write: if false` (Worker Service Account only).
- `billingEvents/{eventId}` — Client SDK `allow read, write: if false` (Worker webhook idempotency only).
- Lock `users/{uid}.subscription` and `teams/{teamId}.subscription` in Client SDK update rules so authenticated users cannot overwrite their own `plan`, `status`, or `seatLimit`.

---

## Phase 5: Usage Analytics & Cost Monitoring

1. **Worker Analytics Engine / `ctx.waitUntil`:**
   - Emit compact non-blocking telemetry events (`eventType`, `plan`, `role`, `latencyMs`, `geminiTokens`, `cacheHit`) per API call via `ctx.waitUntil(...)` so you can graph **DAU/WAU**, **Drills/User**, **Film AI Conversion**, and **Cost per Active Team** inside Cloudflare without burning Firestore write quota.
2. **Firestore Daily Summary & Leaderboard Cache:**
   - Continue keeping aggregate leaderboard reads at **1 read** (`leaderboards/global`), and reuse hashed assets (`play-voice/{sha256Hash}.mp3`, cached `videoAnalyses/{videoId}`) to maximize margin as user volume grows.

---

## Pre-Launch Verification Checklist
- [ ] Run backend test suite (`node --test server/tests/*.test.js`) with new unit tests covering:
  - Entitlement inheritance (`free` player joins `coach_team` -> gets team Pro; removed -> reverts to `free`)
  - Quota enforcement (`402 UPGRADE_REQUIRED` when `filmAnalysesCount` or `videoStorageBytes` hits limit)
  - Webhook signature verification + idempotent replay handling (`billingEvents/{eventId}`)
- [ ] Verify Stripe Checkout, upgrades, failed payment (`past_due`), and cancellation in **Stripe Test Mode** using Stripe Test Clocks.
- [ ] Verify StoreKit 2 / RevenueCat purchase, restore purchases, and renewal webhook in **Apple Sandbox** on physical iPhone/iPad.
- [ ] Deploy updated [`firestore.rules`](../firestore.rules) (`firebase deploy --only firestore:rules --project gwp-iq`) and verify client SDK cannot tamper with `subscription` or `usageMeters`.
- [ ] Switch `AUTH_GATE_MODE` from `"private_beta"` -> `"public"` in Cloudflare Worker and run end-to-end QA across Web, iPhone, and iPad.
