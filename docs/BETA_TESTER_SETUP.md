# Beta Tester Onboarding & Access Guide — goWaterPolo IQ

> **Live App & Beta Gate:** `https://iq.gowaterpolo.com/` (redirects authenticated testers to `/app/`)  
> **Firebase Project:** `gwp-iq`  
> **Auth & Allowlist Enforcement:** `worker/index.js` (`getEffectiveAllowlist`, `handleFirebaseLogin`, `/api/admin/allowlist`)  
> **Security Schema:** [`firestore.rules`](../firestore.rules) & [`docs/FIRESTORE_ARCHITECTURE.md`](./FIRESTORE_ARCHITECTURE.md)

---

## 1. How Beta Access Actually Works (Why Firebase Auth Alone Isn't Enough)

Adding a user **only** to **Firebase Console → Authentication → Users** and creating a **`users/{uid}`** document in Firestore will **not** grant login access on its own.

`worker/index.js` enforces **two sequential layers** on both Web (`/api/auth/web-login`) and Mobile (`/api/auth/mobile-login`):

```text
User submits email + password (Create Account OR Sign In)
   │
   ▼
1. Beta Email Allowlist Check — getEffectiveAllowlist() [worker/index.js]
   Merges:
     • Cloudflare Worker secret ALLOWED_BETA_EMAILS
     • Cloudflare Worker secret ADMIN_EMAILS
     • Firestore doc: systemConfig/betaAllowlist  ({ extra: [...], revoked: [...] })
     • Cloudflare KV fallback: betaAllowlistExtra / betaRevokedEmails
   ❌ If email is NOT in this set -> HTTP 403 "This email is not authorized for the private beta."
   │
   ▼
2. Firebase Authentication + Firestore users/{uid} Profile [handleFirebaseLogin()]
   • Sign Up creates a Firebase Auth user (gwp-iq) -> returns uid (localId)
   • Automatically creates (or merges) Firestore document users/{uid}
   • Assigns role: "admin" if email in ADMIN_EMAILS, else preserves existing role or "tester"
```

---

## 2. Recommended Method: Add Email via Admin Allowlist (Tester Sets Their Own Password)

This is the cleanest workflow because you do not need to invent or email temporary passwords, and both Firebase Auth + Firestore `users/{uid}` are created automatically on the tester's first visit.

### Step 1 — Add the tester's email to Firestore `systemConfig/betaAllowlist`

Run this from the repo (using your `EXPO_PUBLIC_GWP_APP_KEY` from `.env.local`):

```bash
APP_KEY="$(grep '^EXPO_PUBLIC_GWP_APP_KEY=' /Users/brandongrusd/gowaterpoloiq-app/.env.local | cut -d= -f2- | tr -d '\"'\''')"

curl -sS -X POST "https://iq.gowaterpolo.com/api/admin/allowlist" \
  -H "Content-Type: application/json" \
  -H "X-GWP-App-Key: $APP_KEY" \
  -d '{"action":"add","email":"tester@example.com"}'
```

Verify the live allowlist:

```bash
curl -sS "https://iq.gowaterpolo.com/api/admin/allowlist" \
  -H "X-GWP-App-Key: $APP_KEY"
```

What this updates:
- Writes `extra` / `revoked` arrays to **Cloud Firestore → `systemConfig/betaAllowlist`**.
- Invalidates the isolate cache on the active Cloudflare Worker (other edge isolates refresh within `300_000` ms / 5 minutes).

### Step 2 — Send the Tester Login Instructions

1. Open **https://iq.gowaterpolo.com/** on iPhone, iPad, or Desktop browser.
2. Click the **Create Account** tab (**Set Password & Enter Beta**).
3. Enter their invited email (`tester@example.com`) and pick a password (6+ characters).
4. Submitting automatically:
   - Creates their **Firebase Auth** account in project `gwp-iq`.
   - Creates their **Firestore `users/{uid}`** document.
   - Signs them into **`/app/`** via an `HttpOnly` 14-day session cookie (`gwp_session`).

*(Note: Once an email has finished **Create Account**, subsequent visits use **Sign In** — tapping **Create Account** again will report that the account already exists.)*

---

## 3. Manual / Pre-Provisioned Method (Firebase Console UI)

If you prefer managing users directly in the **Firebase Console (`gwp-iq`)**:

1. **Always add them to the Allowlist document in Firestore (`systemConfig/betaAllowlist`):**
   - Firebase Console → **Firestore Database** → collection `systemConfig` → document `betaAllowlist`.
   - Under the `extra` array field, add the lowercase email string (e.g., `"tester@example.com"`), and make sure it is not in `revoked`.
   - *(Alternative permanent env list: update Cloudflare Worker secret `ALLOWED_BETA_EMAILS` with `npx wrangler secret put ALLOWED_BETA_EMAILS` inside `/Users/brandongrusd/gowaterpoloIQ`.)*

2. *(Optional)* **Pre-create the Firebase Auth account:**
   - Firebase Console → **Authentication → Users → Add user**.
   - Enter their email + temporary password. Copy the generated **User UID**.
   - *(Note: If you do this, tell the tester to use **Sign In**, not **Create Account**, and give them the temporary password.)*

3. *(Optional)* **Pre-create `users/{uid}` in Firestore (auto-created on first sign-in if omitted):**
   - Note that [`firestore.rules`](../firestore.rules) expects `role` to be one of `'player'`, `'coach'`, or `'admin'` if a document is edited by Client SDK (`worker/index.js` uses the Service Account and also handles `'tester'` until onboarding sets `'player'` or `'coach'`).
   - Recommended initial document at `users/{uid}`:

```json
{
  "uid": "<FIREBASE_AUTH_UID>",
  "id": "<FIREBASE_AUTH_UID>",
  "email": "tester@example.com",
  "name": "First Last",
  "firstName": "First",
  "lastName": "Last",
  "role": "player",
  "capNum": "7",
  "position": "Driver",
  "handedness": "right",
  "avatarUrl": "",
  "xp": 0,
  "streak": 0,
  "bestStreak": 0,
  "iqRating": 1240,
  "accuracy": 80,
  "avgRtMs": 1650,
  "totalAttempts": 0,
  "completedDrills": {},
  "teamIds": [],
  "activeTeamId": null,
  "createdAt": 1765920000000,
  "updatedAt": 1765920000000
}
```

---

## 4. Setting Appropriate App Access (Coach, Player, Admin, Squads, TestFlight)

| Access Need | How It Is Granted |
| --- | --- |
| **Player / Coach switching** | Inside the app (`Profile & Settings`), beta testers can switch between **Player** and **Coach** modes. During signup onboarding (`POST /api/auth/onboard`), selecting Coach uses beta invite code **`GWP-COACH-2026`** (configured in `wrangler.toml` `[vars].COACH_INVITE_CODE`). |
| **Team Roster & Shared Playbooks** | Either share the team's **Join Code** (e.g., `GWP-16U`) so the tester joins in the app (`GET /api/teams/join/:code`), or add them directly on the Coach **Team** tab. Team membership populates `teams/{teamId}.memberUids` and `users/{uid}.teamIds`. Coaches can also add co-coaches by email in **Team → Coaching Staff** (`POST /api/coach/teams/:teamId/coaches`). |
| **Beta Testers Open Chat (`team-beta-testers`)** | Every allowlisted beta tester automatically joins the shared **Beta Testers** squad (`team-beta-testers`) upon their first sign-in (`ensureBetaTestersTeamSynced`), allowing all signed-in beta testers to test **1-on-1**, **Group**, and **Beta Channel** chats right away without entering a join code. Allowlisted emails that have not signed in yet display under **Awaiting first sign-in** until their first login. *(Note: On Web, `gwp_session` cookies take precedence over compiled `X-GWP-App-Key` so each tester resolves to their own Firebase account.)* |
| **Admin Permissions** | Add the email to Cloudflare Worker secret **`ADMIN_EMAILS`** (`npx wrangler secret put ADMIN_EMAILS`), and set `role: "admin"` on `users/{uid}` if needed for direct Firestore console rules (`isAdmin()`). |
| **Native iOS App (iPhone / iPad)** | Web (`https://iq.gowaterpolo.com/`) requires **no** Apple invite. If they will install the native iOS build via **TestFlight**, you must also invite their Apple ID email in **App Store Connect → TestFlight** (separate from Firebase/Cloudflare). |

---

## 5. Revoking a Beta Tester

```bash
curl -sS -X POST "https://iq.gowaterpolo.com/api/admin/allowlist" \
  -H "Content-Type: application/json" \
  -H "X-GWP-App-Key: $APP_KEY" \
  -d '{"action":"revoke","email":"tester@example.com"}'
```

And optionally disable/delete the user inside **Firebase Console → Authentication → Users**. Adding to `revoked` blocks new logins immediately and invalidates active `gwp_session` cookies because `worker/index.js` re-checks `allowlist.has(verified.email)` on every request (`worker/index.js:1751-1754`).
