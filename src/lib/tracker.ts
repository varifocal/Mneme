// IoU + exponential moving average box tracker to eliminate frame-to-frame jitter

import type { BBox, RawDetection, TrackedDetection } from '../types';

function iou(a: BBox, b: BBox): number {
  const x1 = Math.max(a.x, b.x);
  const y1 = Math.max(a.y, b.y);
  const x2 = Math.min(a.x + a.w, b.x + b.w);
  const y2 = Math.min(a.y + a.h, b.y + b.h);
  const inter = Math.max(0, x2 - x1) * Math.max(0, y2 - y1);
  if (inter <= 0) return 0;
  const union = a.w * a.h + b.w * b.h - inter;
  return union > 0 ? inter / union : 0;
}

function blendBox(prev: BBox, next: BBox, alpha: number): BBox {
  return {
    x: prev.x + (next.x - prev.x) * alpha,
    y: prev.y + (next.y - prev.y) * alpha,
    w: prev.w + (next.w - prev.w) * alpha,
    h: prev.h + (next.h - prev.h) * alpha,
  };
}

export class BoxTracker {
  private tracks: TrackedDetection[] = [];
  private nextId = 1;
  private readonly maxMissed: number;
  private readonly smoothAlpha: number;

  constructor(maxMissed = 3, smoothAlpha = 0.48) {
    this.maxMissed = maxMissed;
    this.smoothAlpha = smoothAlpha;
  }

  update(detections: RawDetection[]): TrackedDetection[] {
    const matchedTracks = new Set<number>();
    const nextTracks: TrackedDetection[] = [];

    for (const det of detections) {
      let bestIdx = -1;
      let bestScore = 0.28;

      for (let i = 0; i < this.tracks.length; i++) {
        if (matchedTracks.has(i)) continue;
        const tr = this.tracks[i];
        if (tr.kind !== det.kind) continue;
        if (det.kind === 'object' && tr.baseClass !== det.baseClass) continue;
        const overlap = iou(tr.bbox, det.bbox);
        if (overlap > bestScore) {
          bestScore = overlap;
          bestIdx = i;
        }
      }

      if (bestIdx >= 0) {
        matchedTracks.add(bestIdx);
        const prev = this.tracks[bestIdx];
        nextTracks.push({
          ...det,
          bbox: blendBox(prev.bbox, det.bbox, this.smoothAlpha),
          // Preserve fine-grained label if not refreshed on this exact frame
          fineLabel: det.fineLabel ?? prev.fineLabel,
          memoryMatch: det.memoryMatch ?? (prev.missed === 0 ? prev.memoryMatch : undefined),
          trackId: prev.trackId,
          age: prev.age + 1,
          missed: 0,
        });
      } else {
        nextTracks.push({
          ...det,
          trackId: this.nextId++,
          age: 1,
          missed: 0,
        });
      }
    }

    // Briefly hold lost tracks so brief occlusions do not cause flicker
    for (let i = 0; i < this.tracks.length; i++) {
      if (matchedTracks.has(i)) continue;
      const tr = this.tracks[i];
      if (tr.missed + 1 <= this.maxMissed) {
        nextTracks.push({
          ...tr,
          missed: tr.missed + 1,
          score: tr.score * 0.92,
        });
      }
    }

    this.tracks = nextTracks;
    return nextTracks;
  }

  reset(): void {
    this.tracks = [];
  }
}
