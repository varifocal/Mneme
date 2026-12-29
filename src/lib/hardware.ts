// Client-side hardware capability probe and low-end device consent helpers

import type { DeviceTier, HardwareReport } from '../types';

const LOW_END_CONSENT_KEY = 'mneme_low_end_consent_v2';
const MODEL_CONSENT_KEY = 'mneme_model_consent_v2';

function checkWasmSimd(): boolean {
  try {
    // Minimal valid WASM module containing a v128.const SIMD instruction
    const bytes = new Uint8Array([
      0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00,
      0x01, 0x05, 0x01, 0x60, 0x00, 0x01, 0x7b,
      0x03, 0x02, 0x01, 0x00,
      0x0a, 0x08, 0x01, 0x06, 0x00, 0x41, 0x00, 0xfd, 0x0f, 0x0b,
    ]);
    return WebAssembly.validate(bytes);
  } catch {
    return false;
  }
}

function probeGpu(): { webgl2: boolean; renderer: string } {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') as WebGL2RenderingContext | null;
    if (!gl) {
      const gl1 = canvas.getContext('webgl');
      if (!gl1) return { webgl2: false, renderer: 'Unavailable (CPU fallback)' };
      const ext = gl1.getExtension('WEBGL_debug_renderer_info');
      const r = ext ? String(gl1.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : 'WebGL 1 GPU';
      return { webgl2: false, renderer: r };
    }
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const renderer = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : 'WebGL2 GPU';
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return { webgl2: true, renderer };
  } catch {
    return { webgl2: false, renderer: 'Unavailable' };
  }
}

let cachedReport: HardwareReport | null = null;

export function probeHardware(forceLowEnd = false): HardwareReport {
  if (cachedReport && !forceLowEnd) return cachedReport;

  const cores = navigator.hardwareConcurrency || 2;
  const rawMem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
  const memoryGb = typeof rawMem === 'number' ? rawMem : null;
  const conn = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  const saveData = Boolean(conn?.saveData);
  const isMobile = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
  const dpr = Math.min(window.devicePixelRatio || 1, 3);
  const hasWebGPU = 'gpu' in navigator;
  const hasWasmSimd = checkWasmSimd();
  const { webgl2: hasWebGL2, renderer: gpuRenderer } = probeGpu();

  const reasons: string[] = [];
  let score = 0;

  if (cores >= 8) score += 3;
  else if (cores >= 4) score += 2;
  else {
    score += 1;
    reasons.push(`Limited CPU threads (${cores} logical cores)`);
  }

  if (memoryGb !== null) {
    if (memoryGb >= 8) score += 3;
    else if (memoryGb >= 4) score += 2;
    else {
      score += 0;
      reasons.push(`Low browser-reported RAM (${memoryGb} GB)`);
    }
  } else {
    score += 2;
  }

  const lowerGpu = gpuRenderer.toLowerCase();
  if (!hasWebGL2) {
    reasons.push('No WebGL2 GPU acceleration detected (will run on CPU/WASM)');
  } else if (/swiftshader|llvmpipe|software|basic render/i.test(lowerGpu)) {
    reasons.push(`Software GPU renderer detected (${gpuRenderer})`);
  } else if (/mali-g5|mali-t|adreno 3|adreno 4|adreno 5|powervr/i.test(lowerGpu)) {
    score += 1;
    reasons.push(`Entry-level mobile GPU (${gpuRenderer})`);
  } else if (/apple|m[1-5]|rtx|gtx|radeon|adreno [678]|mali-g7|immortalis|arc/i.test(lowerGpu)) {
    score += 4;
  } else {
    score += 2;
  }

  if (!hasWasmSimd) {
    reasons.push('Browser lacks WebAssembly SIMD acceleration');
  }
  if (saveData) {
    reasons.push('System Data Saver mode is active');
  }

  const urlForceLow = new URLSearchParams(window.location.search).get('lowend') === '1';
  if (forceLowEnd || urlForceLow) {
    reasons.unshift('Low-end warning preview requested');
  }

  let tier: DeviceTier;
  if (forceLowEnd || urlForceLow || !hasWebGL2 || !hasWasmSimd || (memoryGb !== null && memoryGb <= 2) || score <= 4) {
    tier = 'low';
  } else if (score >= 8 && !isMobile) {
    tier = 'high';
  } else {
    tier = 'mid';
  }

  const report: HardwareReport = {
    tier,
    cores,
    memoryGb,
    hasWebGL2,
    hasWebGPU,
    hasWasmSimd,
    gpuRenderer,
    saveData,
    isMobile,
    dpr,
    reasons,
    recommendedPreset: tier === 'low' ? 'eco' : tier === 'high' ? 'fast' : 'balanced',
    recommendedDetector: tier === 'high' ? 'lite2' : 'lite0',
  };

  if (!forceLowEnd) cachedReport = report;
  return report;
}

export function hasLowEndConsent(): boolean {
  try {
    return localStorage.getItem(LOW_END_CONSENT_KEY) === '1';
  } catch {
    return false;
  }
}

export function saveLowEndConsent(remember: boolean): void {
  if (!remember) return;
  try {
    localStorage.setItem(LOW_END_CONSENT_KEY, '1');
  } catch {}
}

export function clearLowEndConsent(): void {
  try {
    localStorage.removeItem(LOW_END_CONSENT_KEY);
  } catch {}
}

export function hasModelConsent(): boolean {
  try {
    return localStorage.getItem(MODEL_CONSENT_KEY) === '1';
  } catch {
    return false;
  }
}

export function saveModelConsent(): void {
  try {
    localStorage.setItem(MODEL_CONSENT_KEY, '1');
  } catch {}
}

export function clearModelConsent(): void {
  try {
    localStorage.removeItem(MODEL_CONSENT_KEY);
  } catch {}
}
