import {
  extractTiles,
  probsToPlacement,
  recognizeGray,
  resolveOrientation,
  rgbaToGray,
  CONFIDENCE_FLOOR,
  type GrayImage,
} from '@scoriiu/fenshot';
import {
  normalizeFen,
  resolveCheckTurn,
  type Orientation,
  type RecognitionOptions,
  type RecognitionResult,
  type SideColor,
} from '@valklens/core';
import type { CropRect } from '../../shared/messages';

export interface ValkLensScanResult extends RecognitionResult {
  minConfidence: number;
  reliable: boolean;
  plausible: boolean;
}

const MAX_DETECT_DIM = 1600;
const MAX_DETECTED_BOARDS = 6;
const EXTRA_BOARD_MIN_CONFIDENCE = 0.72;

function maskGrayRegion(
  gray: GrayImage,
  corners: { x0: number; y0: number; x1: number; y1: number },
  margin = 4
): void {
  const x0 = Math.max(0, corners.x0 - margin);
  const y0 = Math.max(0, corners.y0 - margin);
  const x1 = Math.min(gray.width, corners.x1 + margin);
  const y1 = Math.min(gray.height, corners.y1 + margin);
  for (let y = y0; y < y1; y++) {
    const row = y * gray.width;
    for (let x = x0; x < x1; x++) {
      gray.data[row + x] = 128;
    }
  }
}

function boxesOverlapSignificantly(
  a: { x: number; y: number; width: number; height: number },
  b: { x: number; y: number; width: number; height: number }
): boolean {
  const ix0 = Math.max(a.x, b.x);
  const iy0 = Math.max(a.y, b.y);
  const ix1 = Math.min(a.x + a.width, b.x + b.width);
  const iy1 = Math.min(a.y + a.height, b.y + b.height);
  const iw = Math.max(0, ix1 - ix0);
  const ih = Math.max(0, iy1 - iy0);
  const inter = iw * ih;
  if (inter <= 0) return false;
  const minArea = Math.min(a.width * a.height, b.width * b.height);
  return minArea > 0 && inter / minArea > 0.35;
}

function resolveExtensionUrl(relPath: string): string {
  if (typeof chrome !== 'undefined' && chrome.runtime?.getURL) {
    return chrome.runtime.getURL(relPath);
  }
  return new URL(relPath, window.location.href).href;
}

type OrtModule = typeof import('onnxruntime-web/wasm');

let ortPromise: Promise<OrtModule> | null = null;
let sessionPromise: Promise<import('onnxruntime-web/wasm').InferenceSession> | null = null;

async function getOrt(): Promise<OrtModule> {
  if (!ortPromise) {
    ortPromise = import('onnxruntime-web/wasm').then((ort) => {
      ort.env.wasm.wasmPaths = resolveExtensionUrl('ort/');
      ort.env.wasm.numThreads = 1;
      ort.env.wasm.proxy = false;
      return ort;
    });
  }
  return ortPromise;
}

async function getSession() {
  if (!sessionPromise) {
    sessionPromise = (async () => {
      const ort = await getOrt();
      const modelUrl = resolveExtensionUrl('models/chess-tiles-v2.onnx');
      return ort.InferenceSession.create(modelUrl, {
        executionProviders: ['wasm'],
      });
    })();
  }
  return sessionPromise;
}

export function warmUpRecognizer(): void {
  void getSession().catch(() => undefined);
}

function sourceToGray(img: ImageBitmap | HTMLImageElement, padPx = 0): GrayImage {
  const rawW = 'naturalWidth' in img ? img.naturalWidth : img.width;
  const rawH = 'naturalHeight' in img ? img.naturalHeight : img.height;
  const scale = Math.min(1, MAX_DETECT_DIM / Math.max(rawW, rawH));
  const dw = Math.max(1, Math.round(rawW * scale));
  const dh = Math.max(1, Math.round(rawH * scale));
  const cw = dw + padPx * 2;
  const ch = dh + padPx * 2;

  const canvas = document.createElement('canvas');
  canvas.width = cw;
  canvas.height = ch;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('Canvas 2D context unavailable.');

  if (padPx > 0) {
    ctx.fillStyle = '#808080';
    ctx.fillRect(0, 0, cw, ch);
  }
  ctx.drawImage(img, padPx, padPx, dw, dh);
  const imageData = ctx.getImageData(0, 0, cw, ch);
  return rgbaToGray(imageData.data, cw, ch);
}

function isPlausible(placement: string): boolean {
  let wk = 0;
  let bk = 0;
  for (const ch of placement) {
    if (ch === 'K') wk++;
    else if (ch === 'k') bk++;
  }
  return wk === 1 && bk === 1;
}

export async function cropDataUrlToBlob(
  dataUrl: string,
  cropRect?: CropRect
): Promise<Blob> {
  const res = await fetch(dataUrl);
  const blob = await res.blob();
  if (!cropRect) return blob;

  const bitmap = await createImageBitmap(blob);
  const dpr = cropRect.dpr || 1;
  const sx = Math.max(0, Math.round(cropRect.x * dpr));
  const sy = Math.max(0, Math.round(cropRect.y * dpr));
  const sw = Math.min(bitmap.width - sx, Math.max(1, Math.round(cropRect.width * dpr)));
  const sh = Math.min(bitmap.height - sy, Math.max(1, Math.round(cropRect.height * dpr)));

  const canvas = document.createElement('canvas');
  canvas.width = sw;
  canvas.height = sh;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    bitmap.close();
    throw new Error('Could not initialize crop canvas.');
  }
  ctx.drawImage(bitmap, sx, sy, sw, sh, 0, 0, sw, sh);
  bitmap.close();

  return await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((out) => {
      if (out) resolve(out);
      else reject(new Error('Failed to encode cropped image.'));
    }, 'image/png');
  });
}

export async function recognizeAllChessboards(
  source: Blob | File | ImageBitmap | HTMLImageElement,
  options: RecognitionOptions = {}
): Promise<ValkLensScanResult[]> {
  const t0 = performance.now();
  const defaultTurn: SideColor = options.defaultTurn ?? 'w';
  const preCropped = Boolean(options.preCropped);

  const img =
    source instanceof Blob ? await createImageBitmap(source) : source;
  const ownedBitmap = source instanceof Blob ? (img as ImageBitmap) : null;

  try {
    const [ort, session] = await Promise.all([getOrt(), getSession()]);

    const classifyBox = async (
      grayImg: GrayImage,
      corners: { x0: number; y0: number; x1: number; y1: number }
    ) => {
      const tiles = extractTiles(grayImg, corners);
      const out = await session.run({
        tiles: new ort.Tensor('float32', tiles, [64, 1024]),
      });
      const probs = out['probs'].data as Float32Array;
      return probsToPlacement(probs);
    };

    const padPx = preCropped ? 16 : 0;
    const originalGray = sourceToGray(img, padPx);
    const workingGray: GrayImage = {
      width: originalGray.width,
      height: originalGray.height,
      data: new Float32Array(originalGray.data),
    };

    const results: ValkLensScanResult[] = [];
    const maxPasses = preCropped ? 1 : MAX_DETECTED_BOARDS;

    for (let pass = 0; pass < maxPasses; pass++) {
      let scan = await recognizeGray(workingGray, (corners) =>
        classifyBox(originalGray, corners)
      );

      if (!scan && preCropped && pass === 0) {
        const rawGray = sourceToGray(img, 0);
        const fullCorners = { x0: 0, y0: 0, x1: rawGray.width, y1: rawGray.height };
        const direct = await classifyBox(rawGray, fullCorners);
        scan = {
          ...direct,
          corners: fullCorners,
          reliable: direct.minConfidence >= CONFIDENCE_FLOOR,
          plausible: isPlausible(direct.placement),
        };
      }

      if (!scan) break;

      const bbox = {
        x: Math.max(0, scan.corners.x0 - padPx),
        y: Math.max(0, scan.corners.y0 - padPx),
        width: scan.corners.x1 - scan.corners.x0,
        height: scan.corners.y1 - scan.corners.y0,
      };

      maskGrayRegion(workingGray, scan.corners);

      const isDuplicate = results.some(
        (existing) => existing.bbox && boxesOverlapSignificantly(existing.bbox, bbox)
      );
      if (isDuplicate) continue;

      // For secondary boards on a multi-board screen, require a plausible high-confidence board
      if (results.length > 0 && (!scan.plausible || scan.meanConfidence < EXTRA_BOARD_MIN_CONFIDENCE)) {
        continue;
      }

      let finalPlacement = scan.placement;
      let orientation: Orientation = options.orientation ?? 'white';

      if (!options.orientation) {
        const resolved = resolveOrientation(scan.placement);
        finalPlacement = resolved.placement;
        orientation = resolved.orientation;
      }

      const fen = resolveCheckTurn(normalizeFen(finalPlacement, defaultTurn));
      const elapsedMs = Math.round(performance.now() - t0);

      results.push({
        placement: finalPlacement,
        fen,
        orientation,
        confidence: scan.meanConfidence,
        minConfidence: scan.minConfidence,
        reliable: scan.reliable,
        plausible: scan.plausible,
        bbox,
        elapsedMs,
        engine: 'valklens-onnx-v2',
      });
    }

    // Sort multiple boards in natural reading order (top-to-bottom rows, left-to-right)
    results.sort((a, b) => {
      const ba = a.bbox;
      const bb = b.bbox;
      if (!ba || !bb) return 0;
      const rowThreshold = Math.min(ba.height, bb.height) * 0.4;
      if (Math.abs(ba.y - bb.y) <= rowThreshold) {
        return ba.x - bb.x;
      }
      return ba.y - bb.y;
    });

    return results;
  } finally {
    ownedBitmap?.close();
  }
}

export async function recognizeChessboardImage(
  source: Blob | File | ImageBitmap | HTMLImageElement,
  options: RecognitionOptions = {}
): Promise<ValkLensScanResult | null> {
  const all = await recognizeAllChessboards(source, options);
  return all[0] ?? null;
}
