// Material You Canvas2D overlay renderer with corner brackets and crisp pill labels

import type { TrackedDetection } from '../types';

export interface OverlayRenderOptions {
  sourceWidth: number;
  sourceHeight: number;
  mirror: boolean;
  showConfidence: boolean;
  dpr: number;
}

export function renderOverlay(
  canvas: HTMLCanvasElement,
  tracks: TrackedDetection[],
  opts: OverlayRenderOptions,
): void {
  const rect = canvas.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0 || opts.sourceWidth <= 0 || opts.sourceHeight <= 0) return;

  const targetW = Math.round(rect.width * opts.dpr);
  const targetH = Math.round(rect.height * opts.dpr);
  if (canvas.width !== targetW || canvas.height !== targetH) {
    canvas.width = targetW;
    canvas.height = targetH;
  }

  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.save();
  ctx.scale(opts.dpr, opts.dpr);
  ctx.clearRect(0, 0, rect.width, rect.height);

  // Match object-fit: cover coordinate mapping
  const scale = Math.max(rect.width / opts.sourceWidth, rect.height / opts.sourceHeight);
  const drawnW = opts.sourceWidth * scale;
  const drawnH = opts.sourceHeight * scale;
  const offsetX = (rect.width - drawnW) / 2;
  const offsetY = (rect.height - drawnH) / 2;

  const styles = getComputedStyle(document.documentElement);
  const primary = styles.getPropertyValue('--md-sys-color-primary').trim() || '#A8C7FA';
  const tertiary = styles.getPropertyValue('--md-sys-color-tertiary').trim() || '#6DD58C';
  const onPrimary = styles.getPropertyValue('--md-sys-color-on-primary').trim() || '#062E6F';
  const onSurface = '#FFFFFF';

  for (const tr of tracks) {
    const rawX = offsetX + tr.bbox.x * scale;
    const w = tr.bbox.w * scale;
    const h = tr.bbox.h * scale;
    const x = opts.mirror ? rect.width - rawX - w : rawX;
    const y = offsetY + tr.bbox.y * scale;

    const isMemory = Boolean(tr.memoryMatch);
    const accent = isMemory ? tertiary : tr.kind === 'face' ? '#FFD580' : primary;
    const alpha = tr.missed > 0 ? Math.max(0.35, 1 - tr.missed * 0.25) : 1;

    ctx.globalAlpha = alpha;

    // Subtle translucent bounding box + crisp AOSP viewfinder corner arcs
    const r = Math.min(14, w / 4, h / 4);
    ctx.strokeStyle = accent;
    ctx.lineWidth = isMemory ? 2.5 : 1.8;
    roundRectPath(ctx, x, y, w, h, r);
    ctx.stroke();

    // Accent corner ticks for visual precision
    const tick = Math.min(18, w * 0.24, h * 0.24);
    ctx.lineWidth = 3.2;
    ctx.lineCap = 'round';
    drawCornerTicks(ctx, x, y, w, h, tick, r);

    // Label pill
    const pct = `${Math.round(tr.score * 100)}%`;
    const mainName = tr.memoryMatch
      ? tr.memoryMatch.name
      : tr.fineLabel
        ? `${tr.label} · ${tr.fineLabel.name}`
        : tr.label;
    const text = opts.showConfidence ? `${mainName}  ${pct}` : mainName;

    ctx.font = '600 12px "Roboto Flex", system-ui, sans-serif';
    const textW = ctx.measureText(text).width;
    const pillH = 24;
    const pillW = textW + 18;
    const pillX = Math.max(6, Math.min(x, rect.width - pillW - 6));
    const pillY = y >= pillH + 8 ? y - pillH - 6 : y + 6;

    ctx.fillStyle = isMemory ? accent : 'rgba(17, 19, 24, 0.84)';
    roundRectPath(ctx, pillX, pillY, pillW, pillH, 12);
    ctx.fill();

    if (!isMemory) {
      ctx.strokeStyle = accent;
      ctx.lineWidth = 1;
      roundRectPath(ctx, pillX, pillY, pillW, pillH, 12);
      ctx.stroke();
    }

    ctx.fillStyle = isMemory ? onPrimary : onSurface;
    ctx.textBaseline = 'middle';
    ctx.fillText(text, pillX + 9, pillY + pillH / 2 + 0.5);
  }

  ctx.restore();
}

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawCornerTicks(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  tick: number,
  r: number,
): void {
  ctx.beginPath();
  // Top-left
  ctx.moveTo(x, y + r + tick);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.lineTo(x + r + tick, y);
  // Top-right
  ctx.moveTo(x + w - r - tick, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + r + tick);
  // Bottom-right
  ctx.moveTo(x + w, y + h - r - tick);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + w - r - tick, y + h);
  // Bottom-left
  ctx.moveTo(x + r + tick, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + h - r - tick);
  ctx.stroke();
}
