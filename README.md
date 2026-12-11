# goWaterPolo IQ — Full-Stack AI Water Polo IQ & Reaction Training Platform

Full-stack web application built for water polo athletes and coaches, combining **Temporal Occlusion ("Pause-and-Predict")**, **3 additional timed IQ games**, **millisecond reaction-time telemetry**, **Firebase Auth & Cloud Firestore**, and an **Admin YouTube AI Automation Panel** powered by **Gemini 3.8 Flash & Gemini 4** (no CLI required).

## Key Features

1. **Admin YouTube Film Curator & Automated AI Pipeline (No CLI)**
   - Search YouTube directly from the Admin Panel (via YouTube Data API v3 or curated NCAA/Olympic catalog) or paste any public YouTube match URL.
   - Multi-select matches and choose an active Gemini multimodal model (**`gemini-3.8-flash`**, **`gemini-4-hydrogen`**, **`gemini-4-neon`**, **`gemini-4-carbon`**, or **`gemini-3.5-flash-lite`** — Gemini 2.5 Pro/Flash reached EOL in Dec 2026).
   - Passes YouTube URLs natively to Gemini via `fileData.fileUri` to auto-detect 6-on-5 man-ups, M-drops, wing crashes, press counters, and counterattacks, extracting exact freeze timestamps (`filmFreezeSec`) + **3.0-second reveal windows**, options, and coaching keys.
   - Review drafts in the Admin Queue and publish live to all athletes in one click.

2. **4 Timed Water Polo IQ Training Modes (Millisecond Reaction Time)**
   - **Pause & Predict (Temporal Occlusion):** 2D animated tactical pool + Real Match Film (MP4/MOV/YouTube) with automatic freeze, pool/frame click target picking, AI Tactical Coach grading, and exact 3.0s reveal.
   - **Blitz Coverage ID:** 5-round rapid-fire defensive scheme identification (M-Drop, Full Press, 1-Spot Crash, 6-on-5 Box-and-1, Double Flat Drop) timed in milliseconds.
   - **Shot-Clock Crunch:** Under-5-second high-pressure situational & rules reads (outside vs. inside 6m direct free-throw shot rules, 1-goal lead clock bleed, out-of-position keeper lob).
   - **Pass-Lane Radar:** Visual-spatial speed drill—tap the one unmarked teammate directly on the 2D pool canvas as fast as possible.

3. **Athlete Login, Firebase Backend & Metrics Dashboard**
   - Sign Up / Log In with **Firebase Auth + Cloud Firestore** (or local persistent database fallback out of the box) plus Role-Based Access (`Coach / Admin` vs. `Athlete`).
   - Categorized analytics across 6 game situations (`6-on-5 Powerplay`, `Drop & Zone Recognition`, `Center Entry & Seal`, `Press Counters & Drives`, `Transition & Counterattack`, `Shot-Clock Crunch`), millisecond **Reaction Time Trend Chart**, **Mode Comparison**, **Watched Videos/Clips Log**, and **Spaced Repetition Queue**.

## Deploy Live (Phone & Desktop Ready — Free HTTPS)

Deploy straight from GitHub so you get a real `https://` URL with **live inline clipped YouTube playback**, **Water-Polo-Only YouTube search**, **Gemini 3.8 Flash / Gemini 4 AI extraction**, and **Firebase (`gwp-iq`) Auth + Firestore caching**:

### Option A: 1-Click Deploy on Render (Easiest, Free Tier)

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/bgrusd/gowaterpoloIQ)

1. Click **Deploy to Render** above (reads [`render.yaml`](./render.yaml) automatically).
2. Paste your **`GEMINI_API_KEY`** and **`FIREBASE_API_KEY`** when prompted (`FIREBASE_PROJECT_ID=gwp-iq` and `GEMINI_DEFAULT_MODEL=gemini-3.8-flash` are pre-filled).
3. Click **Apply** — in ~60 seconds Render gives you a live `https://gowaterpoloiq.onrender.com` link you can open right on your phone.

### Option B: Google Cloud Run + Firebase Hosting (`gwp-iq`)

```bash
# 1. Deploy the Node 22 container to Cloud Run (uses Dockerfile)
gcloud run deploy gowaterpoloiq \
  --source . \
  --project gwp-iq \
  --region us-central1 \
  --allow-unauthenticated \
  --set-env-vars "FIREBASE_PROJECT_ID=gwp-iq,GEMINI_DEFAULT_MODEL=gemini-3.8-flash,GEMINI_API_KEY=YOUR_GEMINI_KEY,FIREBASE_API_KEY=YOUR_FIREBASE_WEB_KEY"

# 2. Publish Firestore security rules + optional Firebase Hosting rewrite
firebase deploy --project gwp-iq --only firestore:rules,hosting
```

### Option C: Run Locally

Requires Node.js 22+ (zero external `npm` dependencies needed to run).

```bash
cp .env.example .env
# Add GEMINI_API_KEY, FIREBASE_API_KEY, FIREBASE_PROJECT_ID=gwp-iq

npm start
# Server boots on http://localhost:3000
```

Run the full-stack API integration tests:

```bash
npm test
```

## Project Layout

- `server/index.js` — Full-stack HTTP API (`/api/*`) + static SPA server.
- `server/db.js` — Persistent disk-backed store & 2D tactical hydration templates.
- `server/services/youtubeService.js` — YouTube Data API v3 search, oEmbed URL resolver & NCAA/Olympic catalog fallback.
- `server/services/geminiVideoService.js` — Active Gemini 3.8 Flash / Gemini 4 multimodal YouTube URL ingestion & live rationale grading.
- `server/services/firebaseService.js` — Firebase Auth & Cloud Firestore REST sync (`users/{uid}`, `drills/{drillId}`).
- `firebase/firestore.rules` & `firebase/firestore.indexes.json` — Role-based Firestore security rules & composite indexes.
- `public/index.html` — Full-stack web client.
