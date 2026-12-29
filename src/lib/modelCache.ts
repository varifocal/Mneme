// CacheStorage-backed model downloader with streaming progress

import type { ModelSpec } from '../types';

const CACHE_NAME = 'mneme-models-v2';

export interface DownloadProgress {
  modelId: string;
  label: string;
  loaded: number;
  total: number;
  speedBytesPerSec: number;
  fromCache: boolean;
}

export async function isModelCached(spec: ModelSpec): Promise<boolean> {
  if (!('caches' in window)) return false;
  try {
    const cache = await caches.open(CACHE_NAME);
    const match = await cache.match(spec.url);
    return Boolean(match);
  } catch {
    return false;
  }
}

export async function fetchModelBytes(
  spec: ModelSpec,
  onProgress?: (p: DownloadProgress) => void,
): Promise<Uint8Array> {
  if ('caches' in window) {
    try {
      const cache = await caches.open(CACHE_NAME);
      const cached = await cache.match(spec.url);
      if (cached) {
        const buf = new Uint8Array(await cached.arrayBuffer());
        onProgress?.({
          modelId: spec.id,
          label: spec.label,
          loaded: buf.byteLength,
          total: buf.byteLength,
          speedBytesPerSec: 0,
          fromCache: true,
        });
        return buf;
      }
    } catch {
      // Fall through to network fetch
    }
  }

  const response = await fetch(spec.url, { mode: 'cors' });
  if (!response.ok) {
    throw new Error(`Failed to fetch ${spec.label} (HTTP ${response.status})`);
  }

  const total = Number(response.headers.get('content-length')) || spec.sizeBytes;
  const reader = response.body?.getReader();

  if (!reader) {
    const buf = new Uint8Array(await response.arrayBuffer());
    await storeInCache(spec.url, buf);
    onProgress?.({
      modelId: spec.id,
      label: spec.label,
      loaded: buf.byteLength,
      total: buf.byteLength,
      speedBytesPerSec: 0,
      fromCache: false,
    });
    return buf;
  }

  const chunks: Uint8Array[] = [];
  let loaded = 0;
  const startMs = performance.now();

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    loaded += value.byteLength;
    const elapsedSec = Math.max((performance.now() - startMs) / 1000, 0.05);
    onProgress?.({
      modelId: spec.id,
      label: spec.label,
      loaded,
      total,
      speedBytesPerSec: loaded / elapsedSec,
      fromCache: false,
    });
  }

  const out = new Uint8Array(loaded);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }

  await storeInCache(spec.url, out);
  return out;
}

async function storeInCache(url: string, bytes: Uint8Array): Promise<void> {
  if (!('caches' in window)) return;
  try {
    const cache = await caches.open(CACHE_NAME);
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    await cache.put(
      url,
      new Response(copy.buffer, {
        status: 200,
        headers: {
          'Content-Type': 'application/octet-stream',
          'Content-Length': String(bytes.byteLength),
        },
      }),
    );
  } catch {
    // Quota exceeded or private browsing — model still runs from memory
  }
}

export async function getCachedModelBytes(): Promise<{ count: number; totalBytes: number }> {
  if (!('caches' in window)) return { count: 0, totalBytes: 0 };
  try {
    const cache = await caches.open(CACHE_NAME);
    const keys = await cache.keys();
    let totalBytes = 0;
    for (const req of keys) {
      const res = await cache.match(req);
      if (res) {
        const len = Number(res.headers.get('content-length'));
        if (len > 0) totalBytes += len;
        else totalBytes += (await res.arrayBuffer()).byteLength;
      }
    }
    return { count: keys.length, totalBytes };
  } catch {
    return { count: 0, totalBytes: 0 };
  }
}

export async function clearModelCache(): Promise<void> {
  if (!('caches' in window)) return;
  try {
    await caches.delete(CACHE_NAME);
  } catch {}
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
