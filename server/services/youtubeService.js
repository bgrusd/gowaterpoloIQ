/**
 * YouTube Discovery & Metadata Service for the goWaterPolo IQ Coach/Admin Panel.
 *
 * - Uses YouTube Data API v3 when YOUTUBE_API_KEY is configured.
 * - Supports resolving any pasted YouTube URL via oEmbed or ID parsing.
 * - Curated catalog uses real public NCAA, Olympic & World Aquatics water polo matches.
 */

const CURATED_WATER_POLO_CATALOG = [
  {
    videoId: "HiAXQ18yCQQ",
    youtubeUrl: "https://www.youtube.com/watch?v=HiAXQ18yCQQ",
    title: "Cal vs. Stanford — 2026 NCAA Men's Water Polo Semifinals (6-on-5 & Half-Court)",
    channelTitle: "NCAA Championships",
    duration: "Full Match",
    publishedAt: "2026-12-06",
    tags: ["ncaa", "6-on-5", "powerplay", "4-2", "cal", "stanford", "men"],
    thumbnail: "https://i.ytimg.com/vi/HiAXQ18yCQQ/mqdefault.jpg",
    isDemoCatalog: false
  },
  {
    videoId: "pGhsUOqfKV0",
    youtubeUrl: "https://www.youtube.com/watch?v=pGhsUOqfKV0",
    title: "Serbia vs. Croatia — Full Men's Olympic Water Polo Final (Paris 2024)",
    channelTitle: "Olympic Games",
    duration: "Full Final",
    publishedAt: "2026-06-10",
    tags: ["olympic", "m-drop", "zone", "half-court", "serbia", "croatia", "final"],
    thumbnail: "https://i.ytimg.com/vi/pGhsUOqfKV0/mqdefault.jpg",
    isDemoCatalog: false
  },
  {
    videoId: "9yldEqzID18",
    youtubeUrl: "https://www.youtube.com/watch?v=9yldEqzID18",
    title: "Greece vs. Hungary — Women's Gold Medal Match Highlights (World Aquatics 2025)",
    channelTitle: "World Aquatics",
    duration: "Highlights",
    publishedAt: "2025-07-23",
    tags: ["olympic", "women", "6-on-5", "skip", "greece", "hungary", "3-3"],
    thumbnail: "https://i.ytimg.com/vi/9yldEqzID18/mqdefault.jpg",
    isDemoCatalog: false
  },
  {
    videoId: "Zi5zIl62yQw",
    youtubeUrl: "https://www.youtube.com/watch?v=Zi5zIl62yQw",
    title: "UCLA vs. Princeton — 2026 NCAA Men's Water Polo Semifinals Full Replay",
    channelTitle: "NCAA Championships",
    duration: "Full Replay",
    publishedAt: "2026-12-06",
    tags: ["ncaa", "press", "center", "2m", "ucla", "princeton", "drives"],
    thumbnail: "https://i.ytimg.com/vi/Zi5zIl62yQw/mqdefault.jpg",
    isDemoCatalog: false
  },
  {
    videoId: "sTa8ifHcYbY",
    youtubeUrl: "https://www.youtube.com/watch?v=sTa8ifHcYbY",
    title: "Spain vs. Hungary — Men's Gold Medal Match Highlights (World Aquatics 2025)",
    channelTitle: "World Aquatics",
    duration: "Highlights",
    publishedAt: "2025-07-24",
    tags: ["spain", "hungary", "crash", "slough", "wing", "post", "half-court"],
    thumbnail: "https://i.ytimg.com/vi/sTa8ifHcYbY/mqdefault.jpg",
    isDemoCatalog: false
  },
  {
    videoId: "4UFeQSh3d3s",
    youtubeUrl: "https://www.youtube.com/watch?v=4UFeQSh3d3s",
    title: "Hungary vs. Greece — Water Polo World Cup Super Final (Transitions & Counters)",
    channelTitle: "World Aquatics",
    duration: "Full Match",
    publishedAt: "2026-04-05",
    tags: ["hungary", "greece", "counter", "transition", "shot-clock", "3-on-2"],
    thumbnail: "https://i.ytimg.com/vi/4UFeQSh3d3s/mqdefault.jpg",
    isDemoCatalog: false
  },
  {
    videoId: "L_G5N0KJuk8",
    youtubeUrl: "https://www.youtube.com/watch?v=L_G5N0KJuk8",
    title: "UCLA vs. USC — 2025 NCAA Men's Water Polo Championship Highlights",
    channelTitle: "NCAA Championships",
    duration: "Highlights",
    publishedAt: "2025-12-08",
    tags: ["ncaa", "ucla", "usc", "final", "drives", "6-on-5", "shot-clock"],
    thumbnail: "https://i.ytimg.com/vi/L_G5N0KJuk8/mqdefault.jpg",
    isDemoCatalog: false
  },
  {
    videoId: "v5PklLhhRt0",
    youtubeUrl: "https://www.youtube.com/watch?v=v5PklLhhRt0",
    title: "5-on-6 Defense in Water Polo EXPLAINED (All Positions in 5 Minutes)",
    channelTitle: "Waterpolo University",
    duration: "4:57",
    publishedAt: "2025-10-15",
    tags: ["6-on-5", "5-on-6", "defense", "powerplay", "tactics", "coaching"],
    thumbnail: "https://i.ytimg.com/vi/v5PklLhhRt0/mqdefault.jpg",
    isDemoCatalog: false
  },
  {
    videoId: "W_O0W014zmE",
    youtubeUrl: "https://www.youtube.com/watch?v=W_O0W014zmE",
    title: "Stanford vs. USC: 2025 NCAA Women's Water Polo Championship | FULL REPLAY",
    channelTitle: "NCAA Championships",
    duration: "1:23:55",
    publishedAt: "2025-05-12",
    tags: ["ncaa", "women", "stanford", "usc", "championship", "full", "6-on-5"],
    thumbnail: "https://i.ytimg.com/vi/W_O0W014zmE/mqdefault.jpg",
    isDemoCatalog: false
  },
  {
    videoId: "hbEvvT1xHHU",
    youtubeUrl: "https://www.youtube.com/watch?v=hbEvvT1xHHU",
    title: "UCLA vs. Cal: 2026 NCAA Men's Water Polo Championship | FULL REPLAY",
    channelTitle: "NCAA Championships",
    duration: "1:26:01",
    publishedAt: "2026-12-07",
    tags: ["ncaa", "men", "ucla", "cal", "championship", "full", "half-court"],
    thumbnail: "https://i.ytimg.com/vi/hbEvvT1xHHU/mqdefault.jpg",
    isDemoCatalog: false
  },
  {
    videoId: "_cDjBjnHzRU",
    youtubeUrl: "https://www.youtube.com/watch?v=_cDjBjnHzRU",
    title: "Top Man-Up Goals in Water Polo | Best 6 on 5 Moments",
    channelTitle: "Waterpolo Special Page",
    duration: "8:13",
    publishedAt: "2025-09-20",
    tags: ["6-on-5", "man-up", "powerplay", "goals", "skip", "post"],
    thumbnail: "https://i.ytimg.com/vi/_cDjBjnHzRU/mqdefault.jpg",
    isDemoCatalog: false
  },
  {
    videoId: "lOwb4YLBLTA",
    youtubeUrl: "https://www.youtube.com/watch?v=lOwb4YLBLTA",
    title: "Water Polo — 6 on 5 Chalk Talk & Tactical Breakdown",
    channelTitle: "Hungarian Waterpolo Boot Camp",
    duration: "2:18",
    publishedAt: "2025-08-11",
    tags: ["6-on-5", "chalk talk", "hungary", "tactics", "powerplay", "coaching"],
    thumbnail: "https://i.ytimg.com/vi/lOwb4YLBLTA/mqdefault.jpg",
    isDemoCatalog: false
  }
];

const WATER_POLO_REQUIRED_RE = /\b(water\s*polo|waterpolo|usawp|kap7|world\s*aquatics|fina\s*water|len\s*champions|pallanuoto|vaterpolo|vizilabda|wasserball)\b/i;
const NON_WATER_POLO_BLOCK_RE = /\b(polo\s*shirt|ralph\s*lauren|horse\s*polo|marco\s*polo|volkswagen\s*polo|vw\s*polo|polo\s*g\b|minecraft|roblox|fortnite)\b/i;

export function buildWaterPoloScopedQuery(rawQuery) {
  const cleaned = String(rawQuery || "")
    .replace(/[^\w\s\-:/'"]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned) return "water polo NCAA Olympic 6-on-5";
  if (/water\s*polo|waterpolo/i.test(cleaned)) return cleaned;
  return `water polo ${cleaned}`;
}

export function isStrictlyWaterPoloVideo(video, rawQuery = "") {
  const hay = `${video.title || ""} ${video.channelTitle || ""} ${video.description || ""} ${(video.tags || []).join(" ")}`;
  if (NON_WATER_POLO_BLOCK_RE.test(hay)) return false;
  if (WATER_POLO_REQUIRED_RE.test(hay)) return true;

  const stopWords = new Set(["water", "polo", "vs", "game", "full"]);
  const queryTokens = String(rawQuery || "")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 2 && !stopWords.has(t));

  if (queryTokens.length > 0) {
    const hayLower = hay.toLowerCase();
    return queryTokens.every((tok) => hayLower.includes(tok));
  }
  return false;
}

export function extractYouTubeVideoId(inputUrl) {
  if (!inputUrl) return null;
  try {
    const u = new URL(inputUrl.trim());
    if (u.hostname.includes("youtu.be")) {
      return u.pathname.replace("/", "").slice(0, 11) || null;
    }
    if (u.searchParams.get("v")) {
      return u.searchParams.get("v").slice(0, 11);
    }
    const match = u.pathname.match(/\/(embed|shorts|live)\/([a-zA-Z0-9_-]{11})/);
    if (match) return match[2];
  } catch (_) {}
  return null;
}

export function extractYouTubePlaylistId(input) {
  const raw = String(input || "").trim();
  if (!raw) return null;
  const listMatch = raw.match(/[?&]list=([A-Za-z0-9_-]{10,})/);
  if (listMatch) return listMatch[1];
  try {
    const u = new URL(raw);
    const listParam = u.searchParams.get("list");
    if (listParam && /^[A-Za-z0-9_-]{10,}$/.test(listParam)) return listParam;
  } catch (_) {}
  if (/^(PL|UU)[A-Za-z0-9_-]{10,}$/.test(raw)) return raw;
  return null;
}

function decodeXmlEntities(str) {
  return String(str || "")
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, "\"")
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .trim();
}

function extractYtInitialData(html) {
  const idx = html.indexOf("ytInitialData");
  if (idx === -1) return null;
  const eqIdx = html.indexOf("=", idx);
  if (eqIdx === -1) return null;
  const start = html.indexOf("{", eqIdx);
  if (start === -1) return null;
  let depth = 0;
  let inString = false;
  let escape = false;
  for (let i = start; i < html.length; i++) {
    const ch = html[i];
    if (inString) {
      if (escape) {
        escape = false;
      } else if (ch === "\\") {
        escape = true;
      } else if (ch === "\"") {
        inString = false;
      }
      continue;
    }
    if (ch === "\"") {
      inString = true;
    } else if (ch === "{") {
      depth += 1;
    } else if (ch === "}") {
      depth -= 1;
      if (depth === 0) {
        try {
          return JSON.parse(html.slice(start, i + 1));
        } catch (_) {
          return null;
        }
      }
    }
  }
  return null;
}

function parseYouTubePlaylistRss(xmlText) {
  const firstEntryIdx = xmlText.indexOf("<entry>");
  const headerXml = firstEntryIdx >= 0 ? xmlText.slice(0, firstEntryIdx) : xmlText;
  const headerTitleMatch = headerXml.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const playlistTitle = headerTitleMatch ? decodeXmlEntities(headerTitleMatch[1]) : "";

  const entries = [];
  const entryRe = /<entry>([\s\S]*?)<\/entry>/gi;
  let m;
  while ((m = entryRe.exec(xmlText)) !== null) {
    const block = m[1];
    const vid = (block.match(/<yt:videoId>([^<]+)<\/yt:videoId>/i)?.[1] || "").trim();
    if (!/^[A-Za-z0-9_-]{11}$/.test(vid)) continue;
    const title = decodeXmlEntities(block.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || "");
    const publishedRaw = (block.match(/<published>([^<]+)<\/published>/i)?.[1] || "").trim();
    const publishedMatch = publishedRaw.match(/^(\d{4}-\d{2}-\d{2})/);
    const publishedAt = publishedMatch ? publishedMatch[1] : "";
    const authorBlock = block.match(/<author>([\s\S]*?)<\/author>/i)?.[1] || "";
    const channelTitle = decodeXmlEntities(authorBlock.match(/<name[^>]*>([\s\S]*?)<\/name>/i)?.[1] || "");
    const description = decodeXmlEntities(block.match(/<media:description[^>]*>([\s\S]*?)<\/media:description>/i)?.[1] || "");
    const thumb = (block.match(/<media:thumbnail[^>]+url=["']([^"']+)["']/i)?.[1] || "").trim();
    entries.push({
      videoId: vid,
      youtubeUrl: `https://www.youtube.com/watch?v=${vid}`,
      title: title || `Water Polo Video (${vid})`,
      channelTitle: channelTitle || "YouTube",
      publishedAt,
      duration: "",
      thumbnail: thumb || `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`,
      description
    });
  }
  return { playlistTitle, entries };
}

function parseYouTubePlaylistHtml(html) {
  const data = extractYtInitialData(html);
  if (!data) return { playlistTitle: "", entries: [] };

  const playlistTitle = String(
    data.metadata?.playlistMetadataRenderer?.title ||
    data.header?.playlistHeaderRenderer?.title?.simpleText ||
    (data.header?.playlistHeaderRenderer?.title?.runs || []).map(r => r.text).join("") ||
    ""
  ).trim();

  const seen = new Set();
  const entries = [];
  const walk = (node) => {
    if (!node || typeof node !== "object") return;
    if (node.playlistVideoRenderer && node.playlistVideoRenderer.videoId) {
      const pvr = node.playlistVideoRenderer;
      const vid = pvr.videoId;
      if (!seen.has(vid) && /^[A-Za-z0-9_-]{11}$/.test(vid)) {
        seen.add(vid);
        const title = (pvr.title?.runs || []).map(x => x.text).join("").trim() || pvr.title?.simpleText || "";
        const channelTitle = (pvr.shortBylineText?.runs || []).map(x => x.text).join("").trim() || "YouTube";
        const duration = pvr.lengthText?.simpleText || (pvr.lengthText?.runs || []).map(x => x.text).join("").trim() || "";
        const thumbs = pvr.thumbnail?.thumbnails || [];
        const thumbUrl = thumbs[thumbs.length - 1]?.url || `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`;
        entries.push({
          videoId: vid,
          youtubeUrl: `https://www.youtube.com/watch?v=${vid}`,
          title: title || `Water Polo Video (${vid})`,
          channelTitle,
          publishedAt: "",
          duration,
          thumbnail: thumbUrl,
          description: ""
        });
      }
    }
    if (Array.isArray(node)) {
      for (const item of node) walk(item);
    } else {
      for (const val of Object.values(node)) walk(val);
    }
  };
  walk(data);
  return { playlistTitle, entries };
}

export async function fetchYouTubePlaylistVideos(playlistUrlOrId, { maxResults = 50 } = {}) {
  const playlistId = extractYouTubePlaylistId(playlistUrlOrId);
  if (!playlistId) {
    throw new Error("Could not extract a valid YouTube playlist ID (expected a URL with ?list=... or a PL.../UU... ID).");
  }
  const playlistUrl = `https://www.youtube.com/playlist?list=${encodeURIComponent(playlistId)}`;
  const rssUrl = `https://www.youtube.com/feeds/videos.xml?playlist_id=${encodeURIComponent(playlistId)}`;
  const headers = {
    "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
    "Accept-Language": "en-US,en;q=0.9"
  };

  const [rssRes, htmlRes] = await Promise.allSettled([
    fetch(rssUrl, { headers }).then(async (r) => {
      if (!r.ok) throw new Error(`RSS HTTP ${r.status}`);
      return parseYouTubePlaylistRss(await r.text());
    }),
    fetch(playlistUrl, { headers }).then(async (r) => {
      if (!r.ok) throw new Error(`Playlist page HTTP ${r.status}`);
      return parseYouTubePlaylistHtml(await r.text());
    })
  ]);

  const rssData = rssRes.status === "fulfilled" ? rssRes.value : null;
  const htmlData = htmlRes.status === "fulfilled" ? htmlRes.value : null;
  if (!rssData && !htmlData) {
    throw new Error("Could not load that YouTube playlist. Make sure the playlist is Public or Unlisted.");
  }

  const rssById = new Map();
  for (const e of rssData?.entries || []) {
    rssById.set(e.videoId, e);
  }

  const mergedMap = new Map();
  // Start with HTML entries (captures >15 videos in playlist order) and enrich with RSS dates/descriptions
  for (const e of htmlData?.entries || []) {
    const rssHit = rssById.get(e.videoId);
    mergedMap.set(e.videoId, {
      videoId: e.videoId,
      youtubeUrl: e.youtubeUrl,
      title: rssHit?.title || e.title,
      channelTitle: rssHit?.channelTitle || e.channelTitle || "YouTube",
      publishedAt: rssHit?.publishedAt || e.publishedAt || "",
      duration: e.duration || "",
      thumbnail: rssHit?.thumbnail || e.thumbnail || `https://i.ytimg.com/vi/${e.videoId}/hqdefault.jpg`,
      description: rssHit?.description || e.description || ""
    });
  }
  // Include any RSS entries not present in HTML (or if HTML failed)
  for (const e of rssData?.entries || []) {
    if (!mergedMap.has(e.videoId)) {
      mergedMap.set(e.videoId, e);
    }
  }

  const filtered = [];
  for (const item of mergedMap.values()) {
    const hay = `${item.title || ""} ${item.channelTitle || ""} ${item.description || ""}`;
    if (NON_WATER_POLO_BLOCK_RE.test(hay)) continue;
    filtered.push(item);
  }

  // Sort newest-first when dates are present; undated items follow in playlist order
  const withOrder = filtered.map((v, idx) => ({ v, idx }));
  withOrder.sort((a, b) => {
    const da = a.v.publishedAt || "";
    const db = b.v.publishedAt || "";
    if (da && db && da !== db) return db.localeCompare(da);
    if (da && !db) return -1;
    if (!da && db) return 1;
    return a.idx - b.idx;
  });

  const title = htmlData?.playlistTitle || rssData?.playlistTitle || `YouTube Playlist (${playlistId})`;
  const cap = Math.max(1, Math.min(200, Number(maxResults) || 50));

  return {
    playlistId,
    playlistUrl,
    title,
    videos: withOrder.slice(0, cap).map(x => x.v)
  };
}

async function searchYouTubePublicWaterPolo(scopedQuery, maxResults = 12, rawQuery = "") {
  const url = `https://www.youtube.com/results?search_query=${encodeURIComponent(scopedQuery)}`;
  const res = await fetch(url, {
    headers: {
      "User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
      "Accept-Language": "en-US,en;q=0.9"
    }
  });
  if (!res.ok) throw new Error(`YouTube public search HTTP ${res.status}`);
  const html = await res.text();
  const match = html.match(/var ytInitialData = (\{.*?\});<\/script>/);
  if (!match) throw new Error("Could not parse YouTube search page.");

  const data = JSON.parse(match[1]);
  const seen = new Set();
  const found = [];

  const walk = node => {
    if (!node || typeof node !== "object" || found.length >= maxResults * 2) return;
    if (node.videoRenderer && node.videoRenderer.videoId) {
      const vr = node.videoRenderer;
      const vid = vr.videoId;
      if (!seen.has(vid) && /^[a-zA-Z0-9_-]{11}$/.test(vid)) {
        seen.add(vid);
        const title = (vr.title?.runs || []).map(x => x.text).join("").trim();
        const channelTitle = (vr.ownerText?.runs || vr.longBylineText?.runs || []).map(x => x.text).join("").trim() || "YouTube";
        const description = (vr.detailedMetadataSnippets?.[0]?.snippetText?.runs || vr.descriptionSnippet?.runs || []).map(x => x.text).join("").trim();
        const duration = vr.lengthText?.simpleText || "Match Video";
        const publishedAt = vr.publishedTimeText?.simpleText || "";
        const viewCount = vr.shortViewCountText?.simpleText || vr.viewCountText?.simpleText || "";
        const item = {
          videoId: vid,
          youtubeUrl: `https://www.youtube.com/watch?v=${vid}`,
          title: title || `Water Polo Video (${vid})`,
          channelTitle,
          description,
          duration,
          publishedAt,
          viewCount,
          thumbnail: `https://i.ytimg.com/vi/${vid}/mqdefault.jpg`,
          isDemoCatalog: false
        };
        if (isStrictlyWaterPoloVideo(item, rawQuery)) {
          found.push(item);
        }
      }
    }
    for (const val of Object.values(node)) walk(val);
  };
  walk(data);

  return found.slice(0, maxResults);
}

export async function searchYouTubeVideos(query, { apiKey = process.env.YOUTUBE_API_KEY, maxResults = 12 } = {}) {
  const rawQuery = (query || "NCAA Olympic 6-on-5").trim();
  const scopedQuery = buildWaterPoloScopedQuery(rawQuery);

  // 1. Official YouTube Data API v3 (if key configured)
  if (apiKey) {
    try {
      const searchUrl = new URL("https://www.googleapis.com/youtube/v3/search");
      searchUrl.searchParams.set("part", "snippet");
      searchUrl.searchParams.set("type", "video");
      searchUrl.searchParams.set("videoEmbeddable", "true");
      searchUrl.searchParams.set("safeSearch", "strict");
      searchUrl.searchParams.set("maxResults", String(Math.min(20, maxResults + 6)));
      searchUrl.searchParams.set("q", scopedQuery);

      const res = await fetch(searchUrl.toString(), {
        headers: { "X-Goog-Api-Key": apiKey }
      });
      if (!res.ok) throw new Error(`YouTube Data API HTTP ${res.status}`);
      const data = await res.json();

      const items = (data.items || []).map(item => ({
        videoId: item.id?.videoId,
        youtubeUrl: `https://www.youtube.com/watch?v=${item.id?.videoId}`,
        title: item.snippet?.title || "Water Polo Match Clip",
        channelTitle: item.snippet?.channelTitle || "YouTube",
        description: item.snippet?.description || "",
        duration: "Match Clip",
        publishedAt: (item.snippet?.publishedAt || "").slice(0, 10),
        thumbnail: item.snippet?.thumbnails?.medium?.url || item.snippet?.thumbnails?.default?.url || "",
        isDemoCatalog: false
      })).filter(v => v.videoId && isStrictlyWaterPoloVideo(v, rawQuery)).slice(0, maxResults);

      if (items.length > 0) {
        return { source: "youtube-api-v3", query: rawQuery, scopedQuery, waterPoloOnly: true, videos: items };
      }
    } catch (err) {
      console.warn("[YouTubeService] YouTube Data API failed, trying live public water polo search:", err.message);
    }
  }

  // 2. Live YouTube Water Polo Search (strictly filtered to water polo — no YouTube API key required)
  try {
    const liveItems = await searchYouTubePublicWaterPolo(scopedQuery, maxResults, rawQuery);
    if (liveItems.length > 0) {
      return {
        source: "youtube-live-waterpolo",
        query: rawQuery,
        scopedQuery,
        waterPoloOnly: true,
        videos: liveItems
      };
    }
  } catch (err) {
    console.warn("[YouTubeService] Live YouTube search unavailable, falling back to curated catalog:", err.message);
  }

  // 3. Curated real NCAA / Olympic / World Aquatics catalog fallback
  const terms = scopedQuery.toLowerCase().split(/\s+/).filter(Boolean);
  const scored = CURATED_WATER_POLO_CATALOG.map(v => {
    const hay = `${v.title} ${v.channelTitle} ${v.tags.join(" ")}`.toLowerCase();
    const score = terms.reduce((s, t) => s + (hay.includes(t) ? 1 : 0), 0);
    return { v, score };
  });
  scored.sort((a, b) => b.score - a.score);
  const videos = scored.slice(0, maxResults).map(x => x.v);

  return {
    source: "curated-catalog",
    query: rawQuery,
    scopedQuery,
    waterPoloOnly: true,
    note: "Verified NCAA/Olympic/World Aquatics water polo videos.",
    videos
  };
}

export async function resolveYouTubeUrl(url) {
  const videoId = extractYouTubeVideoId(url);
  if (!videoId) {
    throw new Error("Could not extract a valid 11-character YouTube video ID from that URL.");
  }
  const canonicalUrl = `https://www.youtube.com/watch?v=${videoId}`;

  let durationSec = 0;
  let publishedAt = null;
  try {
    const pageRes = await fetch(canonicalUrl, {
      headers: {
        "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/126.0.0.0 Safari/537.36",
        "Accept-Language": "en-US,en;q=0.9"
      }
    });
    if (pageRes.ok) {
      const html = await pageRes.text();
      const lm = html.match(/"lengthSeconds":"(\d+)"/);
      if (lm) durationSec = Number(lm[1]) || 0;
      const pm =
        html.match(/"publishDate":"(\d{4}-\d{2}-\d{2})/) ||
        html.match(/"uploadDate":"(\d{4}-\d{2}-\d{2})/) ||
        html.match(/itemprop="(?:datePublished|uploadDate)"[^>]*content="(\d{4}-\d{2}-\d{2})/i);
      if (pm) publishedAt = pm[1];
    }
  } catch (_) {}

  try {
    const oembedUrl = `https://www.youtube.com/oembed?url=${encodeURIComponent(canonicalUrl)}&format=json`;
    const res = await fetch(oembedUrl);
    if (res.ok) {
      const data = await res.json();
      const mins = Math.floor(durationSec / 60), secs = String(durationSec % 60).padStart(2, "0");
      return {
        videoId,
        youtubeUrl: canonicalUrl,
        title: data.title || `YouTube Water Polo Video (${videoId})`,
        channelTitle: data.author_name || "YouTube",
        thumbnail: data.thumbnail_url || `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`,
        duration: durationSec ? `${mins}:${secs}` : "Auto-detected",
        durationSec,
        publishedAt,
        isDemoCatalog: false
      };
    }
  } catch (_) {}

  return {
    videoId,
    youtubeUrl: canonicalUrl,
    title: `YouTube Match Clip (${videoId})`,
    channelTitle: "YouTube",
    thumbnail: `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`,
    duration: durationSec ? `${Math.floor(durationSec / 60)}:${String(durationSec % 60).padStart(2, "0")}` : "Unknown",
    durationSec,
    publishedAt,
    isDemoCatalog: false
  };
}
