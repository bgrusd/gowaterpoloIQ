/**
 * Cloudflare Worker Entrypoint for https://iq.gowaterpolo.com
 *
 * Serves:
 *   - Static Web App assets via env.ASSETS (public/index.html, app.css, app.js, icons)
 *   - Core API routes (/api/health, /api/drills, /api/playbook, /api/youtube/search,
 *     /api/ai/youtube-tactical-timeline, /api/coach/text-to-play, /api/coach/explain-play)
 *     backed by Firebase Firestore (gwp-iq) + Gemini API secrets stored in Cloudflare.
 */

import { generate250TacticalDrills } from "../server/playbooks/tacticalLibrary250.js";
import { INITIAL_PLAYBOOK_PLAYS, WATER_POLO_TECHNIQUES } from "../server/playbooks/teamPlaybookData.js";
import { searchYouTubeVideos, resolveYouTubeUrl } from "../server/services/youtubeService.js";
import {
  extractTacticalGameTimeline,
  buildWhiteboardPlayFromText,
  reviewWhiteboardPlayWithGemini
} from "../server/services/geminiVideoService.js";
import {
  fetchTacticalTimelineFromFirestore,
  saveTacticalTimelineToFirestore
} from "../server/services/firebaseService.js";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET,POST,PATCH,DELETE,OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization"
};

let cachedDrills = null;
function getDrills() {
  if (!cachedDrills) cachedDrills = generate250TacticalDrills();
  return cachedDrills;
}

function jsonRes(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", ...CORS_HEADERS }
  });
}

export default {
  async fetch(request, env) {
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    const url = new URL(request.url);
    const p = url.pathname;
    const fbCfg = {
      projectId: env.FIREBASE_PROJECT_ID || "gwp-iq",
      apiKey: env.FIREBASE_API_KEY || ""
    };

    if (p === "/api/health") {
      return jsonRes({
        ok: true,
        runtime: "cloudflare-worker",
        domain: "iq.gowaterpolo.com",
        firebaseProjectId: fbCfg.projectId,
        geminiConfigured: Boolean(env.GEMINI_API_KEY)
      });
    }

    if (p === "/api/drills" && request.method === "GET") {
      return jsonRes({ drills: getDrills() });
    }

    if (p === "/api/playbook" && request.method === "GET") {
      return jsonRes({ plays: INITIAL_PLAYBOOK_PLAYS, techniques: WATER_POLO_TECHNIQUES });
    }

    if (p === "/api/youtube/search" && request.method === "GET") {
      const q = url.searchParams.get("q") || "NCAA water polo";
      const res = await searchYouTubeVideos(q, { apiKey: env.YOUTUBE_API_KEY || "" });
      return jsonRes(res);
    }

    if (p === "/api/ai/youtube-tactical-timeline" && request.method === "POST") {
      const body = await request.json().catch(() => ({}));
      const video = await resolveYouTubeUrl(String(body.youtubeUrl || ""));
      const depth = body.depth === "quick" ? "quick" : "full";
      if (!body.forceReanalyze) {
        const fsHit = await fetchTacticalTimelineFromFirestore(video.videoId, "", fbCfg);
        if (fsHit.found && fsHit.timeline) {
          return jsonRes({ ...fsHit.timeline, cached: true, cacheSource: "firestore-shared-repo" });
        }
      }
      const timeline = await extractTacticalGameTimeline(video, {
        apiKey: env.GEMINI_API_KEY || "",
        projectId: fbCfg.projectId,
        model: env.DEFAULT_GEMINI_MODEL || "gemini-3.8-flash",
        depth,
        allowDemo: body.allowDemo !== false
      });
      if (timeline.aiMode === "live-gemini") {
        await saveTacticalTimelineToFirestore({ ...timeline, analyzedAt: Date.now() }, "", fbCfg);
      }
      return jsonRes({ ...timeline, cached: false });
    }

    if (p === "/api/coach/text-to-play" && request.method === "POST") {
      const body = await request.json().catch(() => ({}));
      const generated = await buildWhiteboardPlayFromText({
        apiKey: env.GEMINI_API_KEY || "",
        projectId: fbCfg.projectId,
        model: env.DEFAULT_GEMINI_MODEL || "gemini-3.8-flash",
        description: body.description || ""
      });
      return jsonRes(generated);
    }

    if (p === "/api/coach/review-play" && request.method === "POST") {
      const body = await request.json().catch(() => ({}));
      const review = await reviewWhiteboardPlayWithGemini({
        apiKey: env.GEMINI_API_KEY || "",
        projectId: fbCfg.projectId,
        model: env.DEFAULT_GEMINI_MODEL || "gemini-3.8-flash",
        play: body
      });
      return jsonRes(review);
    }

    // Serve static multi-page editorial site (/, /platform, /pricing, /about) & app (/app)
    if (env.ASSETS) {
      if (p === "/" && url.searchParams.get("join")) {
        return Response.redirect(new URL(`/app${url.search}`, url.origin).toString(), 302);
      }
      const routeMap = {
        "/": "/landing.html",
        "/platform": "/platform.html",
        "/platform/": "/platform.html",
        "/pricing": "/pricing.html",
        "/pricing/": "/pricing.html",
        "/about": "/about.html",
        "/about/": "/about.html",
        "/app": "/index.html",
        "/app/": "/index.html"
      };
      if (routeMap[p]) {
        return env.ASSETS.fetch(new Request(new URL(routeMap[p], url.origin), request));
      }
      return env.ASSETS.fetch(request);
    }
    return jsonRes({ error: "Not found" }, 404);
  }
};
