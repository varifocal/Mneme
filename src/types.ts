// Domain types and model catalog for Mneme

export type DeviceTier = 'high' | 'mid' | 'low';
export type DelegateMode = 'GPU' | 'CPU';
export type DetectorVariant = 'lite0' | 'lite2';
export type PerformancePreset = 'eco' | 'balanced' | 'fast';
export type AccentTheme = 'pixel' | 'sage' | 'terracotta' | 'iris';
export type SurfaceTheme = 'dark' | 'light';

export interface HardwareReport {
  tier: DeviceTier;
  cores: number;
  memoryGb: number | null;
  hasWebGL2: boolean;
  hasWebGPU: boolean;
  hasWasmSimd: boolean;
  gpuRenderer: string;
  saveData: boolean;
  isMobile: boolean;
  dpr: number;
  reasons: string[];
  recommendedPreset: PerformancePreset;
  recommendedDetector: DetectorVariant;
}

export interface ModelSpec {
  id: string;
  label: string;
  description: string;
  url: string;
  sizeBytes: number;
}

export const WASM_BASE_URL = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.5.0/wasm';

export const MODELS = {
  detectorLite0: {
    id: 'efficientdet_lite0',
    label: 'EfficientDet-Lite0 (Int8)',
    description: 'Fast 80-class detector tuned for phones and laptops',
    url: 'https://storage.googleapis.com/mediapipe-models/object_detector/efficientdet_lite0/int8/1/efficientdet_lite0.tflite',
    sizeBytes: 4_602_795,
  },
  detectorLite2: {
    id: 'efficientdet_lite2',
    label: 'EfficientDet-Lite2 (Int8)',
    description: 'Higher-accuracy 80-class detector for stronger GPUs',
    url: 'https://storage.googleapis.com/mediapipe-models/object_detector/efficientdet_lite2/int8/1/efficientdet_lite2.tflite',
    sizeBytes: 7_515_971,
  },
  faceDetector: {
    id: 'blaze_face_short_range',
    label: 'BlazeFace Short-Range (FP16)',
    description: 'Sub-10ms face bounding box and 6-keypoint detector',
    url: 'https://storage.googleapis.com/mediapipe-models/face_detector/blaze_face_short_range/float16/1/blaze_face_short_range.tflite',
    sizeBytes: 229_746,
  },
  embedder: {
    id: 'mobilenet_v3_small',
    label: 'MobileNetV3-Small Embedder',
    description: '1024-D L2-normalized visual embeddings for Memory matching',
    url: 'https://storage.googleapis.com/mediapipe-models/image_embedder/mobilenet_v3_small/float32/1/mobilenet_v3_small.tflite',
    sizeBytes: 4_117_670,
  },
  classifier: {
    id: 'efficientnet_lite0',
    label: 'EfficientNet-Lite0 (1000-class)',
    description: 'Fine-grained visual classifier for species, breeds, and specific items',
    url: 'https://storage.googleapis.com/mediapipe-models/image_classifier/efficientnet_lite0/int8/1/efficientnet_lite0.tflite',
    sizeBytes: 5_434_517,
  },
} as const satisfies Record<string, ModelSpec>;

export interface BBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface RawDetection {
  kind: 'object' | 'face';
  label: string;
  baseClass: string;
  score: number;
  bbox: BBox;
  memoryMatch?: {
    id: string;
    name: string;
    similarity: number;
  };
  fineLabel?: {
    name: string;
    score: number;
  };
}

export interface TrackedDetection extends RawDetection {
  trackId: number;
  age: number;
  missed: number;
}

export interface MemoryItem {
  id: string;
  kind: 'person' | 'object';
  name: string;
  baseClass?: string;
  createdAt: number;
  thumbnails: string[];
  embeddings: number[][];
}

export interface LogEntry {
  id: string;
  label: string;
  baseClass: string;
  kind: 'object' | 'face';
  score: number;
  timestamp: number;
  memoryName?: string;
  fineLabel?: string;
  thumb?: string;
  bbox: BBox;
  frameWidth: number;
  frameHeight: number;
}

export interface AppSettings {
  detectorVariant: DetectorVariant;
  performancePreset: PerformancePreset;
  scoreThreshold: number;
  memoryThreshold: number;
  maxBoxes: number;
  showConfidence: boolean;
  mirrorCamera: boolean;
  fineClassification: boolean;
  accentTheme: AccentTheme;
  surfaceTheme: SurfaceTheme;
}

export const DEFAULT_SETTINGS: AppSettings = {
  detectorVariant: 'lite0',
  performancePreset: 'balanced',
  scoreThreshold: 0.45,
  memoryThreshold: 0.62,
  maxBoxes: 10,
  showConfidence: true,
  mirrorCamera: false,
  fineClassification: true,
  accentTheme: 'pixel',
  surfaceTheme: 'dark',
};

export interface RuntimeTelemetry {
  fps: number;
  inferenceMs: number;
  delegate: DelegateMode;
  activeDetector: DetectorVariant;
  classifierLoaded: boolean;
  embedderLoaded: boolean;
}
