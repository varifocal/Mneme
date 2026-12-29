// Mneme — 100% client-side MediaPipe WASM SIMD + AOSP Material 3 controller

import './styles/app.css';
import './ui/material';
import type {
  AccentTheme,
  AppSettings,
  DetectorVariant,
  HardwareReport,
  LogEntry,
  MemoryItem,
  PerformancePreset,
  TrackedDetection,
} from './types';
import { DEFAULT_SETTINGS, MODELS } from './types';
import {
  clearLowEndConsent,
  clearModelConsent,
  hasLowEndConsent,
  hasModelConsent,
  probeHardware,
  saveLowEndConsent,
  saveModelConsent,
} from './lib/hardware';
import { clearModelCache, formatBytes, getCachedModelBytes } from './lib/modelCache';
import { VisionEngine } from './lib/visionEngine';
import { BoxTracker } from './lib/tracker';
import { clearMemories, deleteMemory, listMemories, saveMemory } from './lib/memoryDb';
import { CameraController } from './lib/camera';
import { describePosition, getObjectInsight, summarizeScene } from './lib/knowledge';
import { renderOverlay } from './ui/overlay';
import { applyMonetTheme } from './ui/themes';

const SETTINGS_KEY = 'mneme_settings_v2';
const PRESET_INTERVAL_MS: Record<PerformancePreset, number> = {
  eco: 220,
  balanced: 85,
  fast: 33,
};

const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;

class MnemeApp {
  private settings: AppSettings;
  private hw: HardwareReport;
  private engine = new VisionEngine();
  private tracker = new BoxTracker(3, 0.48);
  private camera = new CameraController();

  private memories: MemoryItem[] = [];
  private logs: LogEntry[] = [];
  private lastLogAt = new Map<string, number>();
  private selectedLogId: string | null = null;

  private generalEnabled = true;
  private memoryEnabled = true;
  private staticMode = false;
  private rafId = 0;
  private lastInferAt = 0;
  private fpsSamples: number[] = [];
  private lastInferenceMs = 0;

  // Add-memory dialog staging state
  private pendingKind: 'person' | 'object' = 'person';
  private pendingEmbeddings: number[][] = [];
  private pendingThumbs: string[] = [];
  private pendingBaseClass: string | undefined;

  constructor() {
    this.hw = probeHardware();
    this.settings = this.loadSettings();
    applyMonetTheme(this.settings.accentTheme, this.settings.surfaceTheme);
  }

  private loadSettings(): AppSettings {
    try {
      const raw = localStorage.getItem(SETTINGS_KEY);
      if (raw) return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
    } catch {}
    return {
      ...DEFAULT_SETTINGS,
      detectorVariant: this.hw.recommendedDetector,
      performancePreset: this.hw.recommendedPreset,
      fineClassification: this.hw.tier !== 'low',
    };
  }

  private saveSettings(): void {
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(this.settings));
    } catch {}
  }

  async boot(): Promise<void> {
    this.bindNavigation();
    this.bindControls();
    this.bindSettings();
    this.bindMemoryDialog();
    this.syncSettingsUI();

    if (this.hw.tier === 'low' && !hasLowEndConsent()) {
      this.showLowEndGate(this.hw);
      return;
    }

    await this.continueAfterHardwareGate();
  }

  private showLowEndGate(report: HardwareReport, isPreview = false): void {
    $('boot-screen').classList.remove('hidden');
    $('low-end-gate').classList.remove('hidden');
    $('model-gate').classList.add('hidden');
    $('loader-card').classList.add('hidden');

    const grid = $('low-end-hw-grid');
    grid.innerHTML = `
      <div class="hw-stat"><span class="hw-stat__label">CPU Threads</span><span class="hw-stat__value">${report.cores} logical cores</span></div>
      <div class="hw-stat"><span class="hw-stat__label">Memory</span><span class="hw-stat__value">${report.memoryGb ? `${report.memoryGb} GB` : 'Restricted by browser'}</span></div>
      <div class="hw-stat"><span class="hw-stat__label">GPU Renderer</span><span class="hw-stat__value" title="${escapeHtml(report.gpuRenderer)}">${escapeHtml(report.gpuRenderer)}</span></div>
      <div class="hw-stat"><span class="hw-stat__label">WASM SIMD</span><span class="hw-stat__value">${report.hasWasmSimd ? 'Supported' : 'Not detected'}</span></div>
    `;

    const reasons = $('low-end-reasons');
    reasons.innerHTML = report.reasons
      .map((r) => `<li><span class="material-symbols-rounded">info</span><span>${escapeHtml(r)}</span></li>`)
      .join('');

    const rememberEl = $('low-end-remember') as HTMLElement & { checked: boolean };
    rememberEl.checked = false;

    const proceed = async (lite: boolean) => {
      if (!isPreview) saveLowEndConsent(Boolean(rememberEl.checked));
      if (lite) {
        this.settings.performancePreset = 'eco';
        this.settings.detectorVariant = 'lite0';
        this.settings.fineClassification = false;
        this.saveSettings();
        this.syncSettingsUI();
      }
      $('low-end-gate').classList.add('hidden');
      if (isPreview) {
        $('boot-screen').classList.add('hidden');
        this.toast(lite ? 'Switched to Lite mode' : 'Kept current mode');
      } else {
        await this.continueAfterHardwareGate();
      }
    };

    $('btn-low-end-lite').onclick = () => void proceed(true);
    $('btn-low-end-full').onclick = () => void proceed(false);
  }

  private async continueAfterHardwareGate(): Promise<void> {
    if (!hasModelConsent()) {
      this.showModelGate();
      return;
    }
    await this.launchEngine();
  }

  private showModelGate(): void {
    $('boot-screen').classList.remove('hidden');
    $('model-gate').classList.remove('hidden');
    $('loader-card').classList.add('hidden');

    const detSpec = this.settings.detectorVariant === 'lite2' ? MODELS.detectorLite2 : MODELS.detectorLite0;
    const specs: Array<(typeof MODELS)[keyof typeof MODELS]> = [detSpec, MODELS.faceDetector, MODELS.embedder];
    if (this.settings.fineClassification) specs.push(MODELS.classifier);

    $('model-breakdown').innerHTML = specs
      .map(
        (m) => `
          <div class="model-breakdown__row">
            <span>${escapeHtml(m.label)}</span>
            <span class="model-breakdown__meta">${formatBytes(m.sizeBytes)}</span>
          </div>
        `,
      )
      .join('');

    $('btn-start-models').onclick = async () => {
      saveModelConsent();
      $('model-gate').classList.add('hidden');
      await this.launchEngine();
    };
  }

  private async launchEngine(): Promise<void> {
    $('boot-screen').classList.remove('hidden');
    $('loader-card').classList.remove('hidden');
    const logEl = $('loader-log');
    const statusEl = $('loader-status');
    const progressEl = $('loader-progress') as HTMLElement & { value: number; indeterminate: boolean };
    const pctEl = $('loader-pct');
    const speedEl = $('loader-speed');

    const logLine = (msg: string) => {
      const div = document.createElement('div');
      div.textContent = `> ${msg}`;
      logEl.appendChild(div);
      logEl.scrollTop = logEl.scrollHeight;
    };

    try {
      await this.engine.init(
        this.settings.detectorVariant,
        this.hw.hasWebGL2,
        this.settings.fineClassification,
        (status) => {
          statusEl.textContent = status;
          logLine(status);
        },
        (p) => {
          const ratio = p.total > 0 ? Math.min(1, p.loaded / p.total) : 0;
          progressEl.indeterminate = false;
          progressEl.value = ratio;
          pctEl.textContent = p.fromCache ? `${p.label} (cached)` : `${Math.round(ratio * 100)}%`;
          speedEl.textContent =
            p.fromCache || p.speedBytesPerSec <= 0
              ? formatBytes(p.loaded)
              : `${formatBytes(p.loaded)} / ${formatBytes(p.total)} · ${formatBytes(p.speedBytesPerSec)}/s`;
        },
      );

      this.memories = await listMemories();
      this.renderMemoryGrids();
      await this.refreshStorageSummary();

      logLine('Vision engine ready.');
      $('boot-screen').classList.add('hidden');
      $('app-shell').classList.remove('hidden');

      await this.startLiveCamera();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      statusEl.textContent = `Initialization failed: ${msg}`;
      logLine(`ERROR: ${msg}`);
    }
  }

  private async startLiveCamera(): Promise<void> {
    this.staticMode = false;
    $('static-image').classList.add('hidden');
    $('camera-video').classList.remove('hidden');
    $('camera-fallback').classList.add('hidden');

    try {
      await this.camera.start($<HTMLVideoElement>('camera-video'));
      this.updateCameraMirror();
      $('icon-toggle-camera').textContent = 'videocam';
      this.startLoop();
    } catch (err) {
      $('camera-fallback').classList.remove('hidden');
      $('camera-fallback-desc').textContent =
        err instanceof Error
          ? `${err.message} You can still upload any photo to test local detection.`
          : 'Camera permission was denied. Upload any photo to test local detection.';
      $('icon-toggle-camera').textContent = 'videocam_off';
    }
  }

  private startLoop(): void {
    cancelAnimationFrame(this.rafId);
    const step = () => {
      this.rafId = requestAnimationFrame(step);
      if (this.staticMode || !this.camera.isActive) return;

      const video = $<HTMLVideoElement>('camera-video');
      if (video.readyState < 2 || video.videoWidth === 0) return;

      const now = performance.now();
      const minGap = PRESET_INTERVAL_MS[this.settings.performancePreset];
      if (now - this.lastInferAt < minGap) return;

      const t0 = performance.now();
      const raw = this.engine.analyzeFrame(video, {
        generalEnabled: this.generalEnabled,
        memoryEnabled: this.memoryEnabled,
        fineClassification: this.settings.fineClassification,
        scoreThreshold: this.settings.scoreThreshold,
        memoryThreshold: this.settings.memoryThreshold,
        maxBoxes: this.settings.maxBoxes,
        memories: this.memories,
      });
      this.lastInferenceMs = performance.now() - t0;
      this.lastInferAt = now;

      this.fpsSamples.push(now);
      while (this.fpsSamples.length > 0 && now - this.fpsSamples[0] > 1500) {
        this.fpsSamples.shift();
      }
      const fps = this.fpsSamples.length > 1 ? Math.round((this.fpsSamples.length - 1) / 1.5) : 0;

      const tracks = this.tracker.update(raw);
      renderOverlay($<HTMLCanvasElement>('detect-overlay'), tracks, {
        sourceWidth: video.videoWidth,
        sourceHeight: video.videoHeight,
        mirror: this.settings.mirrorCamera,
        showConfidence: this.settings.showConfidence,
        dpr: this.hw.dpr,
      });

      this.updateSceneAndTelemetry(tracks, fps);
      this.recordDetections(tracks, video, video.videoWidth, video.videoHeight);
    };
    this.rafId = requestAnimationFrame(step);
  }

  private inspectStaticPhoto(img: HTMLImageElement): void {
    this.staticMode = true;
    this.camera.stop($<HTMLVideoElement>('camera-video'));
    this.tracker.reset();
    $('camera-video').classList.add('hidden');
    $('camera-fallback').classList.add('hidden');
    $('static-image').classList.remove('hidden');
    $('icon-toggle-camera').textContent = 'videocam_off';

    const t0 = performance.now();
    const raw = this.engine.analyzeFrame(img, {
      generalEnabled: this.generalEnabled,
      memoryEnabled: this.memoryEnabled,
      fineClassification: this.settings.fineClassification,
      scoreThreshold: this.settings.scoreThreshold,
      memoryThreshold: this.settings.memoryThreshold,
      maxBoxes: this.settings.maxBoxes,
      memories: this.memories,
    });
    this.lastInferenceMs = performance.now() - t0;
    const tracks = this.tracker.update(raw);

    renderOverlay($<HTMLCanvasElement>('detect-overlay'), tracks, {
      sourceWidth: img.naturalWidth,
      sourceHeight: img.naturalHeight,
      mirror: false,
      showConfidence: this.settings.showConfidence,
      dpr: this.hw.dpr,
    });

    this.updateSceneAndTelemetry(tracks, 0);
    this.recordDetections(tracks, img, img.naturalWidth, img.naturalHeight, true);
    this.toast(`Inspected photo in ${Math.round(this.lastInferenceMs)} ms (${tracks.length} found)`);
  }

  private updateSceneAndTelemetry(tracks: TrackedDetection[], fps: number): void {
    const summary = summarizeScene(tracks);
    $('scene-title').textContent = summary.title;
    $('scene-counts').textContent = summary.counts;

    const tel = this.engine.getTelemetry(fps, this.lastInferenceMs);
    const ms = Math.round(tel.inferenceMs);
    const fpsPart = fps > 0 ? ` · ${fps} fps` : '';
    $('telemetry-text').textContent = `WASM ${tel.delegate} · ${tel.activeDetector} · ${ms} ms${fpsPart}`;
  }

  private recordDetections(
    tracks: TrackedDetection[],
    source: HTMLVideoElement | HTMLImageElement,
    frameWidth: number,
    frameHeight: number,
    force = false,
  ): void {
    const now = Date.now();
    let changed = false;

    for (const tr of tracks) {
      if (tr.missed > 0) continue;
      const key = tr.memoryMatch ? `mem:${tr.memoryMatch.id}` : `${tr.kind}:${tr.baseClass}`;
      const prev = this.lastLogAt.get(key) ?? 0;
      if (!force && now - prev < 4500) continue;
      this.lastLogAt.set(key, now);

      const thumb = this.engine.makeThumbnail(source, tr.bbox);
      const entry: LogEntry = {
        id: `${now}_${Math.random().toString(36).slice(2, 7)}`,
        label: tr.label,
        baseClass: tr.baseClass,
        kind: tr.kind,
        score: tr.score,
        timestamp: now,
        memoryName: tr.memoryMatch?.name,
        fineLabel: tr.fineLabel?.name,
        thumb,
        bbox: { ...tr.bbox },
        frameWidth,
        frameHeight,
      };
      this.logs.unshift(entry);
      if (this.logs.length > 60) this.logs.pop();
      changed = true;
    }

    if (changed) this.renderLogs();
  }

  private renderLogs(): void {
    const empty = $('log-empty');
    const list = $('log-list');
    if (this.logs.length === 0) {
      empty.classList.remove('hidden');
      list.classList.add('hidden');
      return;
    }

    empty.classList.add('hidden');
    list.classList.remove('hidden');
    list.innerHTML = this.logs
      .map((entry) => {
        const time = new Date(entry.timestamp).toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        });
        const sub = entry.fineLabel ? `${entry.fineLabel} · ${time}` : `${entry.baseClass} · ${time}`;
        const sel = entry.id === this.selectedLogId ? 'selected' : '';
        return `
          <button class="log-item ${sel}" data-log-id="${entry.id}" type="button">
            <img class="log-item__thumb" src="${entry.thumb || ''}" alt="">
            <div class="log-item__body">
              <div class="log-item__name">${escapeHtml(entry.label)}</div>
              <div class="log-item__meta">${escapeHtml(sub)}</div>
            </div>
            <span class="log-item__score">${Math.round(entry.score * 100)}%</span>
          </button>
        `;
      })
      .join('');

    list.querySelectorAll<HTMLButtonElement>('.log-item').forEach((btn) => {
      btn.onclick = () => {
        const entry = this.logs.find((l) => l.id === btn.dataset.logId);
        if (entry) this.openInspector(entry);
      };
    });
  }

  private openInspector(entry: LogEntry): void {
    this.selectedLogId = entry.id;
    this.renderLogs();

    const insight = getObjectInsight(entry.baseClass, entry.fineLabel);
    const pos = describePosition(entry.bbox, entry.frameWidth, entry.frameHeight);

    $('inspector-card').classList.remove('hidden');
    $('inspector-category').textContent = insight.category;
    $('inspector-title').textContent = entry.memoryName
      ? `${entry.memoryName} (${entry.baseClass})`
      : entry.fineLabel
        ? `${entry.label} · ${entry.fineLabel}`
        : entry.label;
    $('inspector-summary').textContent = insight.summary;
    $('inspector-material').textContent = `Type: ${insight.materialOrGroup}`;
    $('inspector-position').textContent = `Placement: ${pos}`;
    $('inspector-tip').textContent = `Note: ${insight.tip}`;

    $('btn-quick-save-memory').onclick = () => {
      this.openAddMemoryDialog(entry.kind === 'face' ? 'person' : 'object', entry.thumb, entry.baseClass);
    };
  }

  private bindNavigation(): void {
    document.querySelectorAll<HTMLButtonElement>('.nav-item').forEach((btn) => {
      btn.addEventListener('click', () => {
        const tab = btn.dataset.tab;
        if (!tab) return;
        document.querySelectorAll('.nav-item').forEach((n) => {
          const active = (n as HTMLElement).dataset.tab === tab;
          n.classList.toggle('active', active);
          n.querySelector('.material-symbols-rounded')?.classList.toggle('filled', active);
        });
        $('view-detect').classList.toggle('hidden', tab !== 'detect');
        $('view-memory').classList.toggle('hidden', tab !== 'memory');
        $('view-settings').classList.toggle('hidden', tab !== 'settings');
      });
    });

    $('btn-about').addEventListener('click', () => {
      ($('about-dialog') as HTMLElement & { show: () => void }).show();
    });
    $('btn-close-about').addEventListener('click', () => {
      ($('about-dialog') as HTMLElement & { close: () => void }).close();
    });
  }

  private bindControls(): void {
    const chipGeneral = $('chip-general') as HTMLElement & { selected: boolean };
    const chipMemory = $('chip-memory') as HTMLElement & { selected: boolean };
    const chipKnowledge = $('chip-knowledge') as HTMLElement & { selected: boolean };

    chipGeneral.addEventListener('click', () => {
      this.generalEnabled = chipGeneral.selected;
      if (this.staticMode) this.rerunStatic();
    });
    chipMemory.addEventListener('click', () => {
      this.memoryEnabled = chipMemory.selected;
      if (this.staticMode) this.rerunStatic();
    });
    chipKnowledge.addEventListener('click', async () => {
      this.settings.fineClassification = chipKnowledge.selected;
      this.saveSettings();
      this.syncSettingsUI();
      if (this.settings.fineClassification) {
        this.toast('Loading 1,000-class knowledge model…');
        await this.engine.ensureClassifier();
        this.toast('1,000-class knowledge ready');
      }
      if (this.staticMode) this.rerunStatic();
    });

    $('btn-flip-camera').addEventListener('click', async () => {
      try {
        await this.camera.flip($<HTMLVideoElement>('camera-video'));
        this.staticMode = false;
        $('static-image').classList.add('hidden');
        $('camera-video').classList.remove('hidden');
        this.startLoop();
      } catch {
        this.toast('Only one camera available');
      }
    });

    $('btn-toggle-camera').addEventListener('click', async () => {
      if (this.camera.isActive) {
        this.camera.stop($<HTMLVideoElement>('camera-video'));
        $('icon-toggle-camera').textContent = 'videocam_off';
        this.toast('Camera paused');
      } else {
        await this.startLiveCamera();
      }
    });

    $('btn-retry-camera').addEventListener('click', () => void this.startLiveCamera());

    // Tap-to-focus on live camera viewfinder
    const stageCard = document.querySelector<HTMLElement>('.stage-card');
    if (stageCard) {
      stageCard.addEventListener('pointerdown', (ev) => {
        if (this.staticMode || !this.camera.isActive) return;
        const target = ev.target as HTMLElement | null;
        if (target?.closest('.camera-bar, .scene-banner, .camera-fallback')) return;

        const rect = stageCard.getBoundingClientRect();
        const px = ev.clientX - rect.left;
        const py = ev.clientY - rect.top;
        const normX = rect.width > 0 ? px / rect.width : 0.5;
        const normY = rect.height > 0 ? py / rect.height : 0.5;

        const ring = document.createElement('span');
        ring.className = 'focus-ring';
        ring.style.left = `${px}px`;
        ring.style.top = `${py}px`;
        stageCard.appendChild(ring);
        window.setTimeout(() => ring.remove(), 650);

        void this.camera.refocus(normX, normY);
      });
    }

    const openFile = () => $<HTMLInputElement>('photo-file-input').click();
    $('btn-upload-photo').addEventListener('click', openFile);
    $('btn-upload-fallback').addEventListener('click', openFile);

    $<HTMLInputElement>('photo-file-input').addEventListener('change', (ev) => {
      const file = (ev.target as HTMLInputElement).files?.[0];
      if (!file) return;
      const url = URL.createObjectURL(file);
      const img = $<HTMLImageElement>('static-image');
      img.onload = () => {
        this.inspectStaticPhoto(img);
        URL.revokeObjectURL(url);
      };
      img.src = url;
      (ev.target as HTMLInputElement).value = '';
    });

    $('btn-close-inspector').addEventListener('click', () => {
      this.selectedLogId = null;
      $('inspector-card').classList.add('hidden');
      this.renderLogs();
    });

    $('btn-clear-log').addEventListener('click', () => {
      this.logs = [];
      this.lastLogAt.clear();
      this.selectedLogId = null;
      $('inspector-card').classList.add('hidden');
      this.renderLogs();
      this.toast('Detection history cleared');
    });

    $('btn-export-log').addEventListener('click', () => {
      if (this.logs.length === 0) {
        this.toast('No detections to export yet');
        return;
      }
      const clean = this.logs.map(({ thumb: _t, ...rest }) => rest);
      const blob = new Blob([JSON.stringify(clean, null, 2)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `mneme-detections-${Date.now()}.json`;
      a.click();
      URL.revokeObjectURL(a.href);
      this.toast(`Exported ${clean.length} detections`);
    });
  }

  private rerunStatic(): void {
    const img = $<HTMLImageElement>('static-image');
    if (img.naturalWidth > 0) this.inspectStaticPhoto(img);
  }

  private bindSettings(): void {
    // Monet accent swatches
    document.querySelectorAll<HTMLButtonElement>('[data-accent]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const accent = btn.dataset.accent as AccentTheme;
        this.settings.accentTheme = accent;
        this.saveSettings();
        applyMonetTheme(this.settings.accentTheme, this.settings.surfaceTheme);
        this.syncSettingsUI();
      });
    });

    const swDark = $('sw-dark-theme') as HTMLElement & { selected: boolean };
    swDark.addEventListener('change', () => {
      this.settings.surfaceTheme = swDark.selected ? 'dark' : 'light';
      this.saveSettings();
      applyMonetTheme(this.settings.accentTheme, this.settings.surfaceTheme);
    });

    document.querySelectorAll<HTMLButtonElement>('[data-detector]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const variant = btn.dataset.detector as DetectorVariant;
        if (variant === this.settings.detectorVariant) return;
        this.settings.detectorVariant = variant;
        this.saveSettings();
        this.syncSettingsUI();
        this.toast(`Switching to ${variant === 'lite2' ? 'EfficientDet-Lite2' : 'EfficientDet-Lite0'}…`);
        await this.engine.loadObjectDetector(variant);
        await this.refreshStorageSummary();
        this.toast('Detector model updated');
      });
    });

    document.querySelectorAll<HTMLButtonElement>('[data-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.settings.performancePreset = btn.dataset.preset as PerformancePreset;
        this.saveSettings();
        this.syncSettingsUI();
      });
    });

    const swFine = $('sw-fine-classify') as HTMLElement & { selected: boolean };
    swFine.addEventListener('change', async () => {
      this.settings.fineClassification = swFine.selected;
      this.saveSettings();
      this.syncSettingsUI();
      if (this.settings.fineClassification) {
        this.toast('Loading EfficientNet-Lite0…');
        await this.engine.ensureClassifier();
        await this.refreshStorageSummary();
        this.toast('Fine-grained classifier enabled');
      }
    });

    const slScore = $('sl-score-thresh') as HTMLElement & { value: number };
    slScore.addEventListener('input', () => {
      this.settings.scoreThreshold = slScore.value / 100;
      $('val-score-thresh').textContent = `${slScore.value}%`;
      this.saveSettings();
    });

    const slMem = $('sl-mem-thresh') as HTMLElement & { value: number };
    slMem.addEventListener('input', () => {
      this.settings.memoryThreshold = slMem.value / 100;
      $('val-mem-thresh').textContent = `${slMem.value}%`;
      this.saveSettings();
    });

    const slBoxes = $('sl-max-boxes') as HTMLElement & { value: number };
    slBoxes.addEventListener('input', () => {
      this.settings.maxBoxes = slBoxes.value;
      $('val-max-boxes').textContent = String(slBoxes.value);
      this.saveSettings();
    });

    const swConf = $('sw-show-conf') as HTMLElement & { selected: boolean };
    swConf.addEventListener('change', () => {
      this.settings.showConfidence = swConf.selected;
      this.saveSettings();
    });

    const swMirror = $('sw-mirror') as HTMLElement & { selected: boolean };
    swMirror.addEventListener('change', () => {
      this.settings.mirrorCamera = swMirror.selected;
      this.saveSettings();
      this.updateCameraMirror();
    });

    $('btn-preview-low-end').addEventListener('click', () => {
      this.showLowEndGate(probeHardware(true), true);
    });

    $('btn-clear-memories').addEventListener('click', async () => {
      await clearMemories();
      this.memories = [];
      this.renderMemoryGrids();
      this.toast('All local memories deleted');
    });

    $('btn-clear-models').addEventListener('click', async () => {
      await clearModelCache();
      clearModelConsent();
      await this.refreshStorageSummary();
      this.toast('Cached models cleared (will re-download next launch)');
    });

    $('btn-reset-settings').addEventListener('click', () => {
      clearLowEndConsent();
      this.settings = { ...DEFAULT_SETTINGS };
      this.saveSettings();
      applyMonetTheme(this.settings.accentTheme, this.settings.surfaceTheme);
      this.syncSettingsUI();
      this.toast('Settings reset to defaults');
    });
  }

  private syncSettingsUI(): void {
    document.querySelectorAll<HTMLButtonElement>('[data-accent]').forEach((b) => {
      b.classList.toggle('active', b.dataset.accent === this.settings.accentTheme);
    });
    document.querySelectorAll<HTMLButtonElement>('[data-detector]').forEach((b) => {
      b.classList.toggle('active', b.dataset.detector === this.settings.detectorVariant);
    });
    document.querySelectorAll<HTMLButtonElement>('[data-preset]').forEach((b) => {
      b.classList.toggle('active', b.dataset.preset === this.settings.performancePreset);
    });

    ($('sw-dark-theme') as HTMLElement & { selected: boolean }).selected = this.settings.surfaceTheme === 'dark';
    ($('sw-fine-classify') as HTMLElement & { selected: boolean }).selected = this.settings.fineClassification;
    ($('chip-knowledge') as HTMLElement & { selected: boolean }).selected = this.settings.fineClassification;
    ($('sw-show-conf') as HTMLElement & { selected: boolean }).selected = this.settings.showConfidence;
    ($('sw-mirror') as HTMLElement & { selected: boolean }).selected = this.settings.mirrorCamera;

    const scorePct = Math.round(this.settings.scoreThreshold * 100);
    ($('sl-score-thresh') as HTMLElement & { value: number }).value = scorePct;
    $('val-score-thresh').textContent = `${scorePct}%`;

    const memPct = Math.round(this.settings.memoryThreshold * 100);
    ($('sl-mem-thresh') as HTMLElement & { value: number }).value = memPct;
    $('val-mem-thresh').textContent = `${memPct}%`;

    ($('sl-max-boxes') as HTMLElement & { value: number }).value = this.settings.maxBoxes;
    $('val-max-boxes').textContent = String(this.settings.maxBoxes);

    $('settings-hw-summary').textContent =
      `Tier: ${this.hw.tier.toUpperCase()} · ${this.hw.cores} cores · ` +
      `${this.hw.memoryGb ? `${this.hw.memoryGb} GB RAM` : 'RAM hidden'} · ${this.hw.gpuRenderer}`;
  }

  private async refreshStorageSummary(): Promise<void> {
    const info = await getCachedModelBytes();
    $('settings-cache-summary').textContent =
      info.count > 0
        ? `${info.count} cached LiteRT model(s) on disk (${formatBytes(info.totalBytes)})`
        : 'No cached models on disk yet';
  }

  private updateCameraMirror(): void {
    $<HTMLVideoElement>('camera-video').classList.toggle('mirrored', this.settings.mirrorCamera);
  }

  // ---- Visual Memory Management ----

  private bindMemoryDialog(): void {
    $('btn-open-add-memory').addEventListener('click', () => this.openAddMemoryDialog('person'));

    document.querySelectorAll<HTMLButtonElement>('[data-mem-kind]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.pendingKind = btn.dataset.memKind as 'person' | 'object';
        this.syncMemoryDialogKind();
      });
    });

    $('btn-capture-sample').addEventListener('click', () => {
      const capVid = $<HTMLVideoElement>('capture-video');
      if (capVid.readyState < 2) {
        this.toast('Camera preview not ready — try Upload photo');
        return;
      }
      const res = this.engine.extractSampleFromFrame(capVid, this.pendingKind);
      if (!res) {
        this.toast(this.pendingKind === 'person' ? 'No face found in frame — move closer' : 'Could not extract sample');
        return;
      }
      this.pendingEmbeddings.push(res.embedding);
      this.pendingThumbs.push(res.thumbnail);
      if (res.baseClass) this.pendingBaseClass = res.baseClass;
      this.renderPendingSamples();
    });

    $('btn-upload-sample').addEventListener('click', () => $<HTMLInputElement>('sample-file-input').click());

    $<HTMLInputElement>('sample-file-input').addEventListener('change', (ev) => {
      const file = (ev.target as HTMLInputElement).files?.[0];
      if (!file) return;
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        const res = this.engine.extractSampleFromFrame(img, this.pendingKind);
        URL.revokeObjectURL(url);
        if (!res) {
          this.toast(this.pendingKind === 'person' ? 'No clear face found in that photo' : 'Could not embed photo');
          return;
        }
        this.pendingEmbeddings.push(res.embedding);
        this.pendingThumbs.push(res.thumbnail);
        if (res.baseClass) this.pendingBaseClass = res.baseClass;
        this.renderPendingSamples();
      };
      img.src = url;
      (ev.target as HTMLInputElement).value = '';
    });

    $('btn-cancel-memory').addEventListener('click', () => this.closeAddMemoryDialog());

    $('btn-save-memory').addEventListener('click', async () => {
      const input = $('memory-name-input') as HTMLElement & { value: string };
      const name = input.value.trim();
      if (!name) {
        this.toast('Enter a name first');
        return;
      }
      if (this.pendingEmbeddings.length === 0) {
        this.toast('Capture or upload at least one sample photo');
        return;
      }
      const item: MemoryItem = {
        id: `mem_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        kind: this.pendingKind,
        name,
        baseClass: this.pendingBaseClass,
        createdAt: Date.now(),
        thumbnails: [...this.pendingThumbs],
        embeddings: [...this.pendingEmbeddings],
      };
      await saveMemory(item);
      this.memories = await listMemories();
      this.renderMemoryGrids();
      this.closeAddMemoryDialog();
      this.toast(`Saved "${name}" to local memory`);
    });
  }

  private openAddMemoryDialog(kind: 'person' | 'object', prefillThumb?: string, baseClass?: string): void {
    this.pendingKind = kind;
    this.pendingEmbeddings = [];
    this.pendingThumbs = [];
    this.pendingBaseClass = baseClass;

    ($('memory-name-input') as HTMLElement & { value: string }).value = '';
    this.syncMemoryDialogKind();
    this.renderPendingSamples();

    // Reuse active camera stream inside dialog preview if running
    const mainVid = $<HTMLVideoElement>('camera-video');
    const capVid = $<HTMLVideoElement>('capture-video');
    if (mainVid.srcObject) {
      capVid.srcObject = mainVid.srcObject;
      capVid.play().catch(() => {});
    }

    if (prefillThumb) {
      const img = new Image();
      img.onload = () => {
        const vec = this.engine.embedCanvas(this.engine.cropRegion(img, { x: 0, y: 0, w: img.width, h: img.height }, 0));
        if (vec) {
          this.pendingEmbeddings.push(vec);
          this.pendingThumbs.push(prefillThumb);
          this.renderPendingSamples();
        }
      };
      img.src = prefillThumb;
    }

    ($('memory-dialog') as HTMLElement & { show: () => void }).show();
  }

  private closeAddMemoryDialog(): void {
    const capVid = $<HTMLVideoElement>('capture-video');
    capVid.srcObject = null;
    ($('memory-dialog') as HTMLElement & { close: () => void }).close();
  }

  private syncMemoryDialogKind(): void {
    document.querySelectorAll<HTMLButtonElement>('[data-mem-kind]').forEach((b) => {
      b.classList.toggle('active', b.dataset.memKind === this.pendingKind);
    });
  }

  private renderPendingSamples(): void {
    const count = this.pendingEmbeddings.length;
    $('capture-status').textContent =
      count === 0
        ? 'Take 1–3 clear angles or upload a photo.'
        : `${count} sample${count > 1 ? 's' : ''} embedded (1024-D vector ready)`;
    $('capture-thumbs').innerHTML = this.pendingThumbs.map((src) => `<img src="${src}" alt="Sample">`).join('');
    ($('btn-save-memory') as HTMLElement & { disabled: boolean }).disabled = count === 0;
  }

  private renderMemoryGrids(): void {
    const people = this.memories.filter((m) => m.kind === 'person');
    const objects = this.memories.filter((m) => m.kind === 'object');
    this.renderGrid($('memory-people-grid'), people, 'No people saved yet. Tap "Add sample" to enroll someone locally.');
    this.renderGrid($('memory-objects-grid'), objects, 'No objects saved yet. Save a specific bottle, mug, or bag to match it by appearance.');
  }

  private renderGrid(container: HTMLElement, items: MemoryItem[], emptyMsg: string): void {
    if (items.length === 0) {
      container.innerHTML = `<div class="empty-card">${escapeHtml(emptyMsg)}</div>`;
      return;
    }
    container.innerHTML = items
      .map(
        (m) => `
          <article class="memory-card">
            <img class="memory-card__img" src="${m.thumbnails[0] || ''}" alt="${escapeHtml(m.name)}">
            <div class="memory-card__info">
              <div>
                <div class="memory-card__name">${escapeHtml(m.name)}</div>
                <div class="memory-card__sub">${m.embeddings.length} sample${m.embeddings.length > 1 ? 's' : ''}${m.baseClass ? ` · ${escapeHtml(m.baseClass)}` : ''}</div>
              </div>
              <md-icon-button data-del-mem="${m.id}" aria-label="Delete ${escapeHtml(m.name)}">
                <span class="material-symbols-rounded">delete</span>
              </md-icon-button>
            </div>
          </article>
        `,
      )
      .join('');

    container.querySelectorAll<HTMLElement>('[data-del-mem]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = btn.dataset.delMem;
        if (!id) return;
        await deleteMemory(id);
        this.memories = await listMemories();
        this.renderMemoryGrids();
        this.toast('Removed from memory');
      });
    });
  }

  private toast(msg: string): void {
    const stack = $('toast-stack');
    const el = document.createElement('div');
    el.className = 'toast';
    el.textContent = msg;
    stack.appendChild(el);
    setTimeout(() => el.remove(), 2800);
  }
}

function escapeHtml(str: string): string {
  return str.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]!));
}

const app = new MnemeApp();
void app.boot();
