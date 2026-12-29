// MediaPipe WASM SIMD + WebGL GPU vision engine (ObjectDetector, FaceDetector, ImageEmbedder, ImageClassifier)

import {
  FaceDetector,
  FilesetResolver,
  ImageClassifier,
  ImageEmbedder,
  ObjectDetector,
} from '@mediapipe/tasks-vision';
import type {
  BBox,
  DelegateMode,
  DetectorVariant,
  MemoryItem,
  RawDetection,
  RuntimeTelemetry,
} from '../types';
import { MODELS, WASM_BASE_URL } from '../types';
import { fetchModelBytes, type DownloadProgress } from './modelCache';

type WasmFileset = Awaited<ReturnType<typeof FilesetResolver.forVisionTasks>>;

function dotCosine(a: ArrayLike<number>, b: ArrayLike<number>): number {
  const len = Math.min(a.length, b.length);
  if (len === 0) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < len; i++) {
    const x = a[i];
    const y = b[i];
    dot += x * y;
    normA += x * x;
    normB += y * y;
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom > 1e-8 ? dot / denom : 0;
}

function cleanLabel(raw: string): string {
  // Format ImageNet / COCO labels cleanly ("golden_retriever" -> "Golden retriever")
  const primary = raw.split(',')[0].replace(/_/g, ' ').trim();
  if (!primary) return raw;
  return primary.charAt(0).toUpperCase() + primary.slice(1);
}

export class VisionEngine {
  private wasm: WasmFileset | null = null;
  private objectDetector: ObjectDetector | null = null;
  private faceDetector: FaceDetector | null = null;
  private embedder: ImageEmbedder | null = null;
  private classifier: ImageClassifier | null = null;

  private delegate: DelegateMode = 'GPU';
  private activeDetector: DetectorVariant = 'lite0';
  private lastTs = 0;
  private cropCanvas: HTMLCanvasElement;
  private cropCtx: CanvasRenderingContext2D;

  // Throttle heavy per-box classification so frame rate stays high
  private lastClassifyAt = 0;

  constructor() {
    this.cropCanvas = document.createElement('canvas');
    this.cropCanvas.width = 224;
    this.cropCanvas.height = 224;
    const ctx = this.cropCanvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('2D canvas unavailable');
    this.cropCtx = ctx;
  }

  getTelemetry(fps: number, inferenceMs: number): RuntimeTelemetry {
    return {
      fps,
      inferenceMs,
      delegate: this.delegate,
      activeDetector: this.activeDetector,
      classifierLoaded: Boolean(this.classifier),
      embedderLoaded: Boolean(this.embedder),
    };
  }

  private nextTimestamp(): number {
    const now = Math.round(performance.now());
    this.lastTs = now > this.lastTs ? now : this.lastTs + 1;
    return this.lastTs;
  }

  async init(
    detectorVariant: DetectorVariant,
    preferGpu: boolean,
    loadClassifier: boolean,
    onStatus?: (msg: string) => void,
    onProgress?: (p: DownloadProgress) => void,
  ): Promise<void> {
    this.delegate = preferGpu ? 'GPU' : 'CPU';

    if (!this.wasm) {
      onStatus?.('Loading MediaPipe WebAssembly SIMD runtime...');
      this.wasm = await FilesetResolver.forVisionTasks(WASM_BASE_URL);
    }

    await this.loadObjectDetector(detectorVariant, onStatus, onProgress);

    if (!this.faceDetector) {
      onStatus?.('Loading BlazeFace detector...');
      const bytes = await fetchModelBytes(MODELS.faceDetector, onProgress);
      this.faceDetector = await this.createWithFallback(
        (del) =>
          FaceDetector.createFromOptions(this.wasm!, {
            baseOptions: { modelAssetBuffer: bytes.slice(), delegate: del },
            runningMode: 'VIDEO',
            minDetectionConfidence: 0.45,
          }),
      );
    }

    if (!this.embedder) {
      onStatus?.('Loading MobileNetV3 visual embedder...');
      const bytes = await fetchModelBytes(MODELS.embedder, onProgress);
      this.embedder = await this.createWithFallback(
        (del) =>
          ImageEmbedder.createFromOptions(this.wasm!, {
            baseOptions: { modelAssetBuffer: bytes.slice(), delegate: del },
            runningMode: 'IMAGE',
            l2Normalize: true,
          }),
      );
    }

    if (loadClassifier && !this.classifier) {
      await this.ensureClassifier(onStatus, onProgress);
    }
  }

  async loadObjectDetector(
    variant: DetectorVariant,
    onStatus?: (msg: string) => void,
    onProgress?: (p: DownloadProgress) => void,
  ): Promise<void> {
    if (!this.wasm) {
      this.wasm = await FilesetResolver.forVisionTasks(WASM_BASE_URL);
    }
    if (this.objectDetector && this.activeDetector === variant) return;

    const spec = variant === 'lite2' ? MODELS.detectorLite2 : MODELS.detectorLite0;
    onStatus?.(`Loading ${spec.label}...`);
    const bytes = await fetchModelBytes(spec, onProgress);

    if (this.objectDetector) {
      try {
        this.objectDetector.close();
      } catch {}
      this.objectDetector = null;
    }

    this.objectDetector = await this.createWithFallback(
      (del) =>
        ObjectDetector.createFromOptions(this.wasm!, {
          baseOptions: { modelAssetBuffer: bytes.slice(), delegate: del },
          runningMode: 'VIDEO',
          maxResults: 20,
          scoreThreshold: 0.25,
        }),
    );
    this.activeDetector = variant;
  }

  async ensureClassifier(
    onStatus?: (msg: string) => void,
    onProgress?: (p: DownloadProgress) => void,
  ): Promise<void> {
    if (this.classifier || !this.wasm) return;
    onStatus?.('Loading EfficientNet-Lite0 (1,000-class knowledge model)...');
    const bytes = await fetchModelBytes(MODELS.classifier, onProgress);
    this.classifier = await this.createWithFallback(
      (del) =>
        ImageClassifier.createFromOptions(this.wasm!, {
          baseOptions: { modelAssetBuffer: bytes.slice(), delegate: del },
          runningMode: 'IMAGE',
          maxResults: 2,
          scoreThreshold: 0.25,
        }),
    );
  }

  private async createWithFallback<T>(factory: (delegate: DelegateMode) => Promise<T>): Promise<T> {
    if (this.delegate === 'GPU') {
      try {
        return await factory('GPU');
      } catch {
        this.delegate = 'CPU';
      }
    }
    return factory('CPU');
  }

  /** Extract a 224x224 crop from a video/image/canvas into the reusable offscreen canvas */
  cropRegion(
    source: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement,
    bbox: BBox,
    padRatio = 0.08,
  ): HTMLCanvasElement {
    const srcW = source instanceof HTMLVideoElement ? source.videoWidth : source.width;
    const srcH = source instanceof HTMLVideoElement ? source.videoHeight : source.height;
    const padX = bbox.w * padRatio;
    const padY = bbox.h * padRatio;
    const sx = Math.max(0, bbox.x - padX);
    const sy = Math.max(0, bbox.y - padY);
    const sw = Math.min(srcW - sx, bbox.w + padX * 2);
    const sh = Math.min(srcH - sy, bbox.h + padY * 2);

    this.cropCtx.clearRect(0, 0, 224, 224);
    if (sw > 4 && sh > 4) {
      this.cropCtx.drawImage(source, sx, sy, sw, sh, 0, 0, 224, 224);
    }
    return this.cropCanvas;
  }

  makeThumbnail(
    source: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement,
    bbox: BBox,
  ): string {
    this.cropRegion(source, bbox, 0.12);
    return this.cropCanvas.toDataURL('image/jpeg', 0.78);
  }

  embedCanvas(canvas: HTMLCanvasElement): number[] | null {
    if (!this.embedder) return null;
    try {
      const res = this.embedder.embed(canvas);
      const vec = res.embeddings?.[0]?.floatEmbedding;
      return vec ? Array.from(vec) : null;
    } catch {
      return null;
    }
  }

  classifyCanvas(canvas: HTMLCanvasElement): { name: string; score: number } | null {
    if (!this.classifier) return null;
    try {
      const res = this.classifier.classify(canvas);
      const top = res.classifications?.[0]?.categories?.[0];
      if (!top || !top.categoryName) return null;
      return { name: cleanLabel(top.categoryName), score: top.score };
    } catch {
      return null;
    }
  }

  /** Capture a sample embedding from a still frame (person uses BlazeFace, object uses detector or center crop) */
  extractSampleFromFrame(
    source: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement,
    kind: 'person' | 'object',
  ): { embedding: number[]; thumbnail: string; baseClass?: string; bbox: BBox } | null {
    const srcW = source instanceof HTMLVideoElement ? source.videoWidth : source.width;
    const srcH = source instanceof HTMLVideoElement ? source.videoHeight : source.height;
    if (srcW <= 0 || srcH <= 0) return null;

    let bbox: BBox | null = null;
    let baseClass: string | undefined;

    if (kind === 'person' && this.faceDetector) {
      const res = this.faceDetector.detectForVideo(source, this.nextTimestamp());
      const best = res.detections
        .filter((d) => d.boundingBox)
        .sort((a, b) => (b.boundingBox!.width * b.boundingBox!.height) - (a.boundingBox!.width * a.boundingBox!.height))[0];
      if (best?.boundingBox) {
        bbox = {
          x: best.boundingBox.originX,
          y: best.boundingBox.originY,
          w: best.boundingBox.width,
          h: best.boundingBox.height,
        };
        baseClass = 'face';
      }
    } else if (kind === 'object' && this.objectDetector) {
      const res = this.objectDetector.detectForVideo(source, this.nextTimestamp());
      const best = res.detections
        .filter((d) => d.boundingBox && (d.categories?.[0]?.categoryName?.toLowerCase() !== 'person'))
        .sort((a, b) => (b.categories?.[0]?.score ?? 0) - (a.categories?.[0]?.score ?? 0))[0];
      if (best?.boundingBox) {
        bbox = {
          x: best.boundingBox.originX,
          y: best.boundingBox.originY,
          w: best.boundingBox.width,
          h: best.boundingBox.height,
        };
        baseClass = best.categories?.[0]?.categoryName;
      }
    }

    // Fallback to centered 60% crop if detector did not lock onto a specific object
    if (!bbox) {
      if (kind === 'person') return null;
      const w = srcW * 0.6;
      const h = srcH * 0.6;
      bbox = { x: (srcW - w) / 2, y: (srcH - h) / 2, w, h };
    }

    const crop = this.cropRegion(source, bbox, kind === 'person' ? 0.18 : 0.08);
    const embedding = this.embedCanvas(crop);
    if (!embedding) return null;
    const thumbnail = crop.toDataURL('image/jpeg', 0.8);
    return { embedding, thumbnail, baseClass, bbox };
  }

  /** Run live detection frame: General objects + Face detection + Real cosine-similarity Memory + Optional 1000-class refinement */
  analyzeFrame(
    source: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement,
    options: {
      generalEnabled: boolean;
      memoryEnabled: boolean;
      fineClassification: boolean;
      scoreThreshold: number;
      memoryThreshold: number;
      maxBoxes: number;
      memories: MemoryItem[];
    },
  ): RawDetection[] {
    const out: RawDetection[] = [];
    const ts = this.nextTimestamp();
    const people = options.memories.filter((m) => m.kind === 'person');
    const savedObjects = options.memories.filter((m) => m.kind === 'object');

    const nowMs = performance.now();
    const shouldClassifyThisFrame = options.fineClassification && Boolean(this.classifier) && nowMs - this.lastClassifyAt > 650;
    if (shouldClassifyThisFrame) this.lastClassifyAt = nowMs;

    // 1. General object detection (EfficientDet-Lite0 / Lite2)
    if (this.objectDetector && (options.generalEnabled || (options.memoryEnabled && savedObjects.length > 0))) {
      const res = this.objectDetector.detectForVideo(source, ts);
      const sorted = res.detections
        .filter((d) => d.boundingBox && (d.categories?.[0]?.score ?? 0) >= options.scoreThreshold)
        .sort((a, b) => (b.categories?.[0]?.score ?? 0) - (a.categories?.[0]?.score ?? 0))
        .slice(0, options.maxBoxes);

      for (let i = 0; i < sorted.length; i++) {
        const d = sorted[i];
        const cat = d.categories[0];
        const bb = d.boundingBox!;
        const bbox: BBox = { x: bb.originX, y: bb.originY, w: bb.width, h: bb.height };
        const baseClass = cat.categoryName || 'object';

        let memoryMatch: RawDetection['memoryMatch'];
        let fineLabel: RawDetection['fineLabel'];

        const needsCrop =
          (options.memoryEnabled && savedObjects.length > 0 && baseClass.toLowerCase() !== 'person') ||
          (shouldClassifyThisFrame && i < 3 && baseClass.toLowerCase() !== 'person');

        if (needsCrop) {
          const crop = this.cropRegion(source, bbox, 0.06);

          if (options.memoryEnabled && savedObjects.length > 0 && baseClass.toLowerCase() !== 'person') {
            const vec = this.embedCanvas(crop);
            if (vec) {
              const hit = matchEmbedding(vec, savedObjects, options.memoryThreshold);
              if (hit) memoryMatch = hit;
            }
          }

          if (shouldClassifyThisFrame && i < 3 && baseClass.toLowerCase() !== 'person') {
            const fine = this.classifyCanvas(crop);
            if (fine && fine.score >= 0.35) {
              fineLabel = fine;
            }
          }
        }

        if (options.generalEnabled || memoryMatch) {
          out.push({
            kind: 'object',
            label: memoryMatch ? memoryMatch.name : cleanLabel(baseClass),
            baseClass,
            score: memoryMatch ? memoryMatch.similarity : cat.score,
            bbox,
            memoryMatch,
            fineLabel,
          });
        }
      }
    }

    // 2. Face detection & cosine-similarity person memory (BlazeFace + MobileNetV3)
    if (this.faceDetector && options.memoryEnabled) {
      const res = this.faceDetector.detectForVideo(source, this.nextTimestamp());
      const faces = res.detections.filter((d) => d.boundingBox).slice(0, 6);

      for (const f of faces) {
        const bb = f.boundingBox!;
        const bbox: BBox = { x: bb.originX, y: bb.originY, w: bb.width, h: bb.height };
        let memoryMatch: RawDetection['memoryMatch'];

        if (people.length > 0) {
          const crop = this.cropRegion(source, bbox, 0.18);
          const vec = this.embedCanvas(crop);
          if (vec) {
            const hit = matchEmbedding(vec, people, options.memoryThreshold);
            if (hit) memoryMatch = hit;
          }
        }

        out.push({
          kind: 'face',
          label: memoryMatch ? memoryMatch.name : 'Unknown face',
          baseClass: 'face',
          score: memoryMatch ? memoryMatch.similarity : (f.categories?.[0]?.score ?? 0.8),
          bbox,
          memoryMatch,
        });
      }
    }

    return out;
  }

  dispose(): void {
    try { this.objectDetector?.close(); } catch {}
    try { this.faceDetector?.close(); } catch {}
    try { this.embedder?.close(); } catch {}
    try { this.classifier?.close(); } catch {}
    this.objectDetector = null;
    this.faceDetector = null;
    this.embedder = null;
    this.classifier = null;
  }
}

function matchEmbedding(
  vec: number[],
  items: MemoryItem[],
  threshold: number,
): { id: string; name: string; similarity: number } | undefined {
  let best: { id: string; name: string; similarity: number } | undefined;
  for (const item of items) {
    for (const sample of item.embeddings) {
      const sim = dotCosine(vec, sample);
      if (sim >= threshold && (!best || sim > best.similarity)) {
        best = { id: item.id, name: item.name, similarity: sim };
      }
    }
  }
  return best;
}
