# Mneme

Client-side real-time object and face recognition that runs directly in the browser on GitHub Pages. No backend, no telemetry, and no uploads.

Live demo: [varifocal.github.io/Mneme](https://varifocal.github.io/Mneme/)

## What changed in this rewrite

The original prototype loaded TensorFlow.js (`coco-ssd`) and `@vladmandic/face-api` from CDNs, bundled older model weights in `public/`, and matched custom objects by aliasing class names.

This version replaces both the inference stack and the interface from the ground up:

- **WebAssembly SIMD + WebGL inference** via `@mediapipe/tasks-vision` (C++ LiteRT compiled to WASM with WebGL GPU delegation and automatic CPU fallback).
- **Four coordinated models** instead of a single coarse detector:
  - `EfficientDet-Lite0` (4.6 MB, int8) or `EfficientDet-Lite2` (7.5 MB, int8) for multi-object bounding boxes.
  - `BlazeFace` short-range (0.23 MB, fp16) for face detection.
  - `MobileNetV3-Small` (4.1 MB, fp32) for 1024-D L2-normalized visual embeddings, allowing cosine-similarity matching for saved people and specific personal items rather than renaming an entire class.
  - `EfficientNet-Lite0` (5.4 MB, int8, optional) for 1,000-class ImageNet refinement on detected crops, paired with an on-device object knowledge card and live scene summary.
- **Hardware gate for low-end devices** that inspects `deviceMemory`, `hardwareConcurrency`, WebGL2/WebGPU support, GPU renderer strings, WASM SIMD support, and `saveData`. Slower devices get a clear warning screen with detected specs and can still pass through with explicit consent in either Lite mode (smaller model, throttled cadence, fine classifier off) or full mode. Append `?lowend=1` to the URL to preview the gate on any machine.
- **AOSP Material 3 interface** built with official `@material/web` components, Material Symbols Rounded, grouped AOSP Settings cards, adaptive Navigation Rail / Navigation Bar layout, and four Monet-inspired dynamic palettes (Pixel Blue, Sage, Terracotta, Iris) in dark and light themes.
- **Local persistence** using the browser Cache API (`mneme-models-v2`) for downloaded `.tflite` weights and IndexedDB (`mneme-memory-v2`) for saved people, objects, thumbnails, and embeddings.

## Running locally

Requires Node.js 20+.

```bash
npm install
npm run dev
```

To type-check and build the static GitHub Pages bundle:

```bash
npx tsc --noEmit
npm run build
npm run preview
```

## Project layout

```text
src/
  types.ts              Domain types and verified MediaPipe model catalog
  main.ts               App controller, boot gates, camera loop, Memory CRUD, Settings
  lib/
    hardware.ts         Hardware capability probe, tiering, and consent storage
    modelCache.ts       CacheStorage streaming downloader with speed and byte tracking
    visionEngine.ts     MediaPipe WASM/GPU detector, face detector, embedder, and classifier
    tracker.ts          IoU track matcher with EMA bounding-box smoothing
    knowledge.ts        On-device knowledge cards, spatial framing, and scene summary
    memoryDb.ts         IndexedDB store for visual memory profiles and embeddings
    camera.ts           Camera stream lifecycle and front/rear switching
  ui/
    material.ts         @material/web component registration
    themes.ts           AOSP Monet dark and light token palettes
    overlay.ts          Canvas2D bounding box, corner tick, and pill renderer
  styles/
    app.css             Material 3 layout, boot gates, viewfinder dock, and AOSP Settings
```

## Privacy

Camera frames, uploaded test photos, embeddings, and detection logs stay inside your browser session and local IndexedDB/CacheStorage. Clearing site data or using the storage controls in Settings removes everything stored locally.

## Credits

Forked from [bthavanish/Mneme](https://github.com/bthavanish/Mneme) and rebuilt with MediaPipe Tasks Vision and Material Web.
