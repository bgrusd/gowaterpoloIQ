#!/usr/bin/env node
/**
 * goWaterPolo IQ — Desktop Fast Film Compressor & Uploader (`gwp-upload.mjs`)
 *
 * Uses local hardware encoding (`h264_videotoolbox` on macOS, `h264_nvenc` / `h264_qsv` on Windows,
 * falling back to `libx264`) via `ffmpeg` to turn raw 4K60 H.265/H.264 camera files (30–50 GB)
 * into:
 *   1. A crisp, universal 1080p30 H.264 `faststart` MP4 (~1.5–2.5 GB) for instant team playback
 *   2. A lightweight 480p 0.5 fps AI proxy (~20–35 MB) for Pass-1 full-match indexing
 * And streams both in 8 MB multipart chunks directly to https://iq.gowaterpolo.com.
 *
 * Usage:
 *   node gwp-upload.mjs <path-to-game.mp4> --email you@example.com --password yourpass [--title "Match Title"] [--team team-varsity]
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync, spawn } from "node:child_process";

const API_BASE = process.env.GWP_API_BASE || "https://iq.gowaterpolo.com";
const CHUNK_BYTES = 8 * 1024 * 1024;

function parseArgs(argv) {
  const out = { file: "", email: "", password: "", title: "", team: "", date: new Date().toISOString().slice(0, 10) };
  for (let i = 2; i < argv.length; i += 1) {
    const a = argv[i];
    if (!a.startsWith("-") && !out.file) {
      out.file = a;
    } else if (a === "--email" && argv[i + 1]) {
      out.email = argv[++i];
    } else if (a === "--password" && argv[i + 1]) {
      out.password = argv[++i];
    } else if (a === "--title" && argv[i + 1]) {
      out.title = argv[++i];
    } else if (a === "--team" && argv[i + 1]) {
      out.team = argv[++i];
    } else if (a === "--date" && argv[i + 1]) {
      out.date = argv[++i];
    }
  }
  return out;
}

function runCmd(cmd, args) {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args, { stdio: ["ignore", "pipe", "pipe"] });
    let err = "";
    p.stderr.on("data", (d) => { err += d.toString(); });
    p.on("close", (code) => {
      if (code === 0) resolve();
      else reject(new Error(`${cmd} exited ${code}: ${err.slice(-300)}`));
    });
  });
}

function detectEncoder() {
  const probe = spawnSync("ffmpeg", ["-hide_banner", "-encoders"], { encoding: "utf8" });
  if (probe.status !== 0) {
    throw new Error("ffmpeg is required. Install it via `brew install ffmpeg` (Mac) or `winget install Gyan.FFmpeg` (Windows).");
  }
  const list = probe.stdout || "";
  if (process.platform === "darwin" && list.includes("h264_videotoolbox")) {
    return { name: "h264_videotoolbox", args: ["-c:v", "h264_videotoolbox", "-b:v", "4500k", "-maxrate", "6000k", "-bufsize", "9000k"] };
  }
  if (list.includes("h264_nvenc")) {
    return { name: "h264_nvenc", args: ["-c:v", "h264_nvenc", "-preset", "p4", "-cq", "24", "-b:v", "4500k"] };
  }
  if (list.includes("h264_qsv")) {
    return { name: "h264_qsv", args: ["-c:v", "h264_qsv", "-global_quality", "24"] };
  }
  return { name: "libx264", args: ["-c:v", "libx264", "-preset", "veryfast", "-crf", "23"] };
}

function probeMedia(filePath) {
  const res = spawnSync(
    "ffprobe",
    ["-v", "error", "-show_entries", "format=duration:stream=codec_name,width,height", "-of", "json", filePath],
    { encoding: "utf8" }
  );
  if (res.status !== 0) return { durationSec: 0, codec: "h264" };
  try {
    const json = JSON.parse(res.stdout || "{}");
    const durationSec = Math.round(Number(json?.format?.duration || 0));
    const vStream = (json?.streams || []).find((s) => s.width && s.height) || {};
    return { durationSec, codec: String(vStream.codec_name || "h264") };
  } catch {
    return { durationSec: 0, codec: "h264" };
  }
}

async function uploadMultipartFile(videoId, kind, uploadId, filePath, token) {
  const totalBytes = fs.statSync(filePath).size;
  const fd = fs.openSync(filePath, "r");
  const parts = [];
  let offset = 0;
  let partNumber = 1;
  try {
    while (offset < totalBytes) {
      const len = Math.min(CHUNK_BYTES, totalBytes - offset);
      const buf = Buffer.allocUnsafe(len);
      fs.readSync(fd, buf, 0, len, offset);
      const url = `${API_BASE}/api/film/upload/${encodeURIComponent(videoId)}/part?kind=${kind}&uploadId=${encodeURIComponent(uploadId)}&partNumber=${partNumber}`;
      const res = await fetch(url, {
        method: "PUT",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/octet-stream"
        },
        body: buf
      });
      if (!res.ok) throw new Error(`Part ${partNumber} (${kind}) failed: HTTP ${res.status}`);
      const json = await res.json();
      parts.push({ partNumber: json.partNumber, etag: json.etag });
      offset += len;
      const pct = Math.min(100, Math.round((offset / totalBytes) * 100));
      process.stdout.write(`\r  Uploading ${kind}: ${pct}% (${partNumber} parts)`);
      partNumber += 1;
    }
    process.stdout.write("\n");
  } finally {
    fs.closeSync(fd);
  }
  return parts;
}

async function main() {
  const args = parseArgs(process.argv);
  if (!args.file || !args.email || !args.password) {
    console.error('Usage: node gwp-upload.mjs <video.mp4> --email coach@team.com --password "..." [--title "Game Title"] [--team team-varsity]');
    process.exit(1);
  }
  const absInput = path.resolve(args.file);
  if (!fs.existsSync(absInput)) {
    throw new Error(`Input file not found: ${absInput}`);
  }

  console.log("1/4 Signing in to goWaterPolo IQ...");
  const loginRes = await fetch(`${API_BASE}/api/auth/mobile-login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: args.email, password: args.password, mode: "signin" })
  });
  const loginJson = await loginRes.json();
  if (!loginRes.ok || !loginJson.token) {
    throw new Error(loginJson.error || `Login failed (${loginRes.status})`);
  }
  const token = loginJson.token;

  const encoder = detectEncoder();
  const info = probeMedia(absInput);
  const title = args.title || path.basename(absInput, path.extname(absInput)).replace(/[_-]+/g, " ");
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "gwpiq-"));
  const playbackOut = path.join(tmpDir, "playback-1080p.mp4");
  const proxyOut = path.join(tmpDir, "ai-proxy-480p.mp4");
  const thumbOut = path.join(tmpDir, "thumb.jpg");

  try {
    console.log(`2/4 Transcoding to 1080p30 H.264 (${encoder.name}) + 480p AI proxy...`);
    await runCmd("ffmpeg", [
      "-y", "-i", absInput,
      "-vf", "scale='min(1920,iw)':-2,fps=30",
      "-pix_fmt", "yuv420p",
      ...encoder.args,
      "-c:a", "aac", "-b:a", "128k",
      "-movflags", "+faststart",
      playbackOut
    ]);
    await runCmd("ffmpeg", [
      "-y", "-i", absInput,
      "-vf", "fps=0.5,scale=854:-2",
      "-an",
      "-c:v", "libx264", "-preset", "veryfast", "-crf", "28",
      "-movflags", "+faststart",
      proxyOut
    ]);
    await runCmd("ffmpeg", [
      "-y", "-ss", String(Math.min(10, Math.floor((info.durationSec || 20) / 4))),
      "-i", playbackOut, "-vframes", "1", "-q:v", "4", thumbOut
    ]);

    const playbackBytes = fs.statSync(playbackOut).size;
    const thumbDataUrl = fs.existsSync(thumbOut)
      ? `data:image/jpeg;base64,${fs.readFileSync(thumbOut).toString("base64")}`
      : "";

    console.log(`3/4 Initializing upload (${(playbackBytes / 1048576).toFixed(1)} MB playback)...`);
    const initRes = await fetch(`${API_BASE}/api/film/upload/init`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        title,
        durationSec: info.durationSec,
        fileSizeBytes: playbackBytes,
        codec: "h264",
        recordedDate: args.date,
        hasProxy: true,
        assignedTeamIds: args.team ? [args.team] : []
      })
    });
    const initJson = await initRes.json();
    if (!initRes.ok) throw new Error(initJson.error || "Upload init failed");

    const playbackParts = await uploadMultipartFile(initJson.videoId, "playback", initJson.playbackUploadId, playbackOut, token);
    const proxyParts = await uploadMultipartFile(initJson.videoId, "proxy", initJson.proxyUploadId, proxyOut, token);

    const compRes = await fetch(`${API_BASE}/api/film/upload/${encodeURIComponent(initJson.videoId)}/complete`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        playbackUploadId: initJson.playbackUploadId,
        playbackParts,
        proxyUploadId: initJson.proxyUploadId,
        proxyParts,
        durationSec: info.durationSec,
        fileSizeBytes: playbackBytes,
        thumbnailDataUrl: thumbDataUrl
      })
    });
    const compJson = await compRes.json();
    if (!compRes.ok) throw new Error(compJson.error || "Upload complete failed");

    console.log(`4/4 Uploaded! Starting Pass-1 tactical scan for "${title}"...`);
    const tlRes = await fetch(`${API_BASE}/api/ai/film-timeline`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ videoId: initJson.videoId, depth: "full" })
    });
    const tlJson = await tlRes.json();
    console.log(`Done! Video ID: ${initJson.videoId} · Extracted ${(tlJson.keyframes || []).length} key plays.`);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error("Upload failed:", err?.message || err);
  process.exit(1);
});
