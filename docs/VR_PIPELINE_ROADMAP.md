# goWaterPolo IQ Phase 2/3 Roadmap: Automated YouTube → First-Person VR Water Polo Pipeline

## Vision
Allow a Coach or Admin to pick any NCAA/Olympic match clip from YouTube in the Admin Panel and automatically convert a Pause-and-Predict possession into a **water-level, first-person VR training experience** (Meta Quest, Apple Vision Pro, or WebXR browser)—placing the athlete literally in the cap of the `#3` Point, `#1` Wing, or Goalkeeper as the play unfolds and freezes.

---

## Why "Tracking → 3D Engine Reconstruction" Beats Raw 2D-to-3D Video Conversion

Water polo broadcast footage is shot from an elevated single camera with heavy specular water glare and splash occlusion. Direct monocular 2D-to-3D video filters distort badly when dropping the camera down to water-eye level (`~0.45m` above the surface).

Instead, the production-proven architecture (used by elite sports VR platforms) separates **AI Tactical Perception** from **3D VR Rendering**:

```text
YouTube Broadcast Clip
   │
   ▼
[1. Admin Panel + Gemini 3.8/4] ──► Detects exact possession window (freezeSec - 4s → freezeSec + 3s)
   │
   ▼
[2. CV Pool Calibration + Tracking Worker (Python/GPU)]
   ├─ Pool Homography (2m red, 5m yellow, goalposts → real-world meters)
   ├─ Multi-Object Tracking (13–14 caps: White/Dark/Red GK + Yellow Ball 3D arc)
   └─ Upper-Body Pose & Head Yaw (arm raised for block/pump, hips turned)
   │
   ▼
[3. Canonical vrSceneSpec.json] ──► Stored in Cloud Firestore / Cloud Storage alongside the drill
   │
   ├──► [Path A: Headless Blender (bpy) Render Farm]
   │      Binds JSON keyframes to a 3D Olympic Pool template + rigged swimmers,
   │      places a Stereoscopic 360°/180° VR camera at the POV player's eye level,
   │      and outputs a spatial MP4 playable in any VR headset.
   │
   └──► [Path B: Real-Time WebXR / Unity OpenXR (Recommended for Interactivity)]
          Streams the lightweight JSON directly to Three.js WebXR or Unity,
          giving instant 6DoF head tracking, hand-pointing target selection during
          occlusion freeze, and 1-click POV switching (Point ↔ Wing ↔ Goalie).
```

---

## Canonical `vrSceneSpec` Data Contract (Future-Proof Schema)

Every drill in `server/db.js` and Firestore can attach an optional `vrSceneSpec` object:

```json
{
  "schema": "gowaterpoloiq-vr-scene-v1",
  "poolMeters": { "width": 20.0, "halfLength": 15.0 },
  "fps": 30,
  "freezeSec": 4.0,
  "revealEndSec": 7.0,
  "defaultPovCapId": "O3",
  "cameraEyeHeightM": 0.45,
  "frames": [
    {
      "t": 0.0,
      "ball": { "x": 6.4, "y": 7.2, "z": 0.55 },
      "players": [
        { "id": "O3", "team": "white", "cap": "3", "x": 10.0, "y": 8.6, "yawDeg": 0, "armRaised": false },
        { "id": "X3", "team": "dark",  "cap": "3", "x": 10.0, "y": 5.2, "yawDeg": 180, "armRaised": true }
      ]
    }
  ]
}
```

> Notice our existing 2D Tactical Pool coordinates (`0..100` width × `0..68` half-court depth) already map linearly to metric water polo pool coordinates (`20m × 15m`), meaning every 2D drill we have today can also be previewed in 3D/WebXR immediately once the renderer is added!

---

## Automated Headless Blender (`bpy`) Worker Blueprint

When triggered by an Admin Panel toggle (`"Generate VR180/VR360 Video"`), a cloud GPU worker (Cloud Run Jobs / Modal / RunPod) executes:

```bash
blender --background assets/olympic_pool_template.blend \
  --python workers/render_vr_drill.py -- \
  --scene vrSceneSpec.json \
  --pov O3 \
  --output out/drill_vr180.mp4
```

Key `render_vr_drill.py` steps:
1. Load `vrSceneSpec.json` and map each player ID (`O1..O6`, `X1..X6`, `GK`) to pre-rigged swimmer armatures with white/dark/red caps and eggbeater loop animations.
2. Insert location & rotation keyframes across frames `0..210` (7s @ 30fps) plus parabolic ball keyframes.
3. Parent a **Cycles Panoramic Equirectangular Stereo Camera** (`interocular_distance = 0.065m`, `VR180` or `360° Top-Bottom`) to the `defaultPovCapId` rig at water-eye level (`z = 0.45m`).
4. Render frames (or hold the occlusion freeze frame with a floating 3D HUD prompt), encode with FFmpeg + Google Spatial Media VR metadata, and upload the final VR video URL back to Firestore (`drills/{drillId}.vrVideoUrl`).

---

## Phased Rollout Plan

1. **Phase 1 (Complete):** Full-stack web app, Admin YouTube → Gemini 3.8/4 drill automation, 4 timed IQ modes, Firebase Auth/Firestore, millisecond reaction dashboard.
2. **Phase 2 (Fastest VR Win — WebXR First-Person Preview):** Add a **Three.js + WebXR** 3D water-level view powered directly by our existing 2D drill coordinates—zero render wait time, works instantly on desktop, phone gyroscope, and Meta Quest browser.
3. **Phase 3 (Broadcast-to-VR Computer Vision + Blender Farm):** Add a Python GPU worker (`SAM2` / `YOLO` + pool homography + pose estimation) that extracts real 30fps player/ball tracks from YouTube clips into `vrSceneSpec.json` and optionally triggers headless Blender stereo VR rendering or live Unity/WebXR playback.
