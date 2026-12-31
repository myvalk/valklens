import {
  boardness,
  extractTiles,
  findBlurredBoardCandidates,
  findChessboardCorners,
  probsToPlacement,
  recognizeGray,
  resolveOrientation,
  rgbaToGray,
  snapCorners,
  CONFIDENCE_FLOOR,
  type GrayImage,
} from '@scoriiu/fenshot';
import {
  inferTurnFromLastMove,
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
  /** Algebraic squares (e.g. "e4") where tile confidence was low and should be verified. */
  lowConfidenceSquares?: string[];
  thumbnailDataUrl?: string;
}

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'] as const;

function extractLowConfidenceSquares(
  confidences: number[],
  orientation: Orientation,
  plausible: boolean
): string[] {
  const toSquare = (idx: number): string => {
    const r = Math.floor(idx / 8); // 0 = rank 1 .. 7 = rank 8 (as read white-at-bottom)
    const f = idx % 8; // 0 = file a .. 7 = file h
    const mappedFile = orientation === 'black' ? 7 - f : f;
    const mappedRank = orientation === 'black' ? 8 - r : r + 1;
    return `${FILES[mappedFile]}${mappedRank}`;
  };

  const belowFloor: { sq: string; conf: number }[] = [];
  for (let i = 0; i < confidences.length && i < 64; i++) {
    if (confidences[i] < CONFIDENCE_FLOOR) {
      belowFloor.push({ sq: toSquare(i), conf: confidences[i] });
    }
  }

  if (belowFloor.length > 0) {
    return belowFloor
      .sort((a, b) => a.conf - b.conf)
      .slice(0, 6)
      .map((entry) => entry.sq);
  }

  // If the board failed king plausibility despite all tiles >= floor,
  // point the user to the 2 least-confident squares under 95%.
  if (!plausible) {
    return confidences
      .map((conf, idx) => ({ sq: toSquare(idx), conf }))
      .filter((entry) => entry.conf < 0.95)
      .sort((a, b) => a.conf - b.conf)
      .slice(0, 2)
      .map((entry) => entry.sq);
  }

  return [];
}

const MAX_DETECT_DIM = 1600;
const MAX_DETECTED_BOARDS = 8;
const EXTRA_BOARD_MIN_CONFIDENCE = 0.72;
const CANDIDATE_MIN_BOARDNESS = 0.68;

type CornerBox = { x0: number; y0: number; x1: number; y1: number };

function cropGraySubimage(gray: GrayImage, x0: number, y0: number, x1: number, y1: number): GrayImage {
  const cw = x1 - x0;
  const ch = y1 - y0;
  const data = new Float32Array(cw * ch);
  for (let y = 0; y < ch; y++) {
    const srcStart = (y0 + y) * gray.width + x0;
    data.set(gray.data.subarray(srcStart, srcStart + cw), y * cw);
  }
  return { width: cw, height: ch, data };
}

function cornersOverlap(a: CornerBox, b: CornerBox): boolean {
  const ix = Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0));
  const iy = Math.max(0, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0));
  const minArea = Math.min((a.x1 - a.x0) * (a.y1 - a.y0), (b.x1 - b.x0) * (b.y1 - b.y0));
  return minArea > 0 && (ix * iy) / minArea > 0.3;
}

function createBoardThumbnail(
  img: ImageBitmap | HTMLImageElement,
  corners: CornerBox,
  padPx: number,
  scale: number
): string | undefined {
  try {
    const rawW = 'naturalWidth' in img ? img.naturalWidth : img.width;
    const rawH = 'naturalHeight' in img ? img.naturalHeight : img.height;
    const sx = Math.max(0, Math.round((corners.x0 - padPx) / scale));
    const sy = Math.max(0, Math.round((corners.y0 - padPx) / scale));
    const sw = Math.min(rawW - sx, Math.max(1, Math.round((corners.x1 - corners.x0) / scale)));
    const sh = Math.min(rawH - sy, Math.max(1, Math.round((corners.y1 - corners.y0) / scale)));
    const thumbPx = 96;
    const canvas = document.createElement('canvas');
    canvas.width = thumbPx;
    canvas.height = thumbPx;
    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;
    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, thumbPx, thumbPx);
    return canvas.toDataURL('image/jpeg', 0.82);
  } catch {
    return undefined;
  }
}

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

interface ImageBuffers {
  gray: GrayImage;
  rgba: Uint8ClampedArray;
  width: number;
  height: number;
}

function sourceToBuffers(img: ImageBitmap | HTMLImageElement, padPx = 0): ImageBuffers {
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
  return {
    gray: rgbaToGray(imageData.data, cw, ch),
    rgba: imageData.data,
    width: cw,
    height: ch,
  };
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
    const rawW = 'naturalWidth' in img ? img.naturalWidth : img.width;
    const rawH = 'naturalHeight' in img ? img.naturalHeight : img.height;
    const detectScale = Math.min(1, MAX_DETECT_DIM / Math.max(rawW, rawH));

    const originalBuffers = sourceToBuffers(img, padPx);
    const originalGray = originalBuffers.gray;
    const workingGray: GrayImage = {
      width: originalGray.width,
      height: originalGray.height,
      data: new Float32Array(originalGray.data),
    };

    const results: ValkLensScanResult[] = [];
    const acceptedCorners: CornerBox[] = [];

    const classifyAndAdd = async (
      box: CornerBox,
      buffers: ImageBuffers = originalBuffers
    ): Promise<boolean> => {
      const srcGray = buffers.gray;
      const snapped = snapCorners(srcGray, box);
      const readA = await classifyBox(srcGray, box);
      const sameSnap =
        snapped.x0 === box.x0 &&
        snapped.y0 === box.y0 &&
        snapped.x1 === box.x1 &&
        snapped.y1 === box.y1;
      const readB = sameSnap ? null : await classifyBox(srcGray, snapped);
      const useSnap = Boolean(readB && readB.meanConfidence > readA.meanConfidence);
      const bestBox = useSnap ? snapped : box;
      const bestRead = useSnap && readB ? readB : readA;

      const plausible = isPlausible(bestRead.placement);
      const reliable = bestRead.minConfidence >= CONFIDENCE_FLOOR;
      const effectivePad = buffers === originalBuffers ? padPx : 0;
      const bbox = {
        x: Math.max(0, bestBox.x0 - effectivePad),
        y: Math.max(0, bestBox.y0 - effectivePad),
        width: bestBox.x1 - bestBox.x0,
        height: bestBox.y1 - bestBox.y0,
      };

      if (
        results.some(
          (existing) => existing.bbox && boxesOverlapSignificantly(existing.bbox, bbox)
        )
      ) {
        return false;
      }

      if (
        results.length > 0 &&
        (!plausible || bestRead.meanConfidence < EXTRA_BOARD_MIN_CONFIDENCE)
      ) {
        return false;
      }

      let finalPlacement = bestRead.placement;
      let orientation: Orientation = options.orientation ?? 'white';

      if (!options.orientation) {
        const resolved = resolveOrientation(bestRead.placement);
        finalPlacement = resolved.placement;
        orientation = resolved.orientation;
      }

      const detectedTurn = inferTurnFromLastMove(
        buffers,
        bestBox,
        finalPlacement,
        orientation
      );
      const fen = resolveCheckTurn(normalizeFen(finalPlacement, detectedTurn ?? defaultTurn));
      const elapsedMs = Math.round(performance.now() - t0);
      const thumbnailDataUrl = createBoardThumbnail(img, bestBox, effectivePad, detectScale);

      acceptedCorners.push(bestBox);
      if (buffers === originalBuffers) {
        maskGrayRegion(workingGray, bestBox, 6);
      }

      const lowConfidenceSquares = extractLowConfidenceSquares(
        bestRead.confidences,
        orientation,
        plausible
      );

      results.push({
        placement: finalPlacement,
        fen,
        orientation,
        confidence: bestRead.meanConfidence,
        minConfidence: bestRead.minConfidence,
        reliable,
        plausible,
        lowConfidenceSquares,
        bbox,
        thumbnailDataUrl,
        elapsedMs,
        engine: 'valklens-onnx-v2',
      });
      return true;
    };

    const collectDistinctCandidates = (subGray: GrayImage, ox: number, oy: number): CornerBox[] => {
      const rawCands: CornerBox[] = [];
      const direct = findChessboardCorners(subGray);
      if (direct) {
        rawCands.push(direct);
        rawCands.push(snapCorners(subGray, direct));
      }
      rawCands.push(...findBlurredBoardCandidates(subGray, rawCands));

      const unique: CornerBox[] = [];
      for (const c of rawCands) {
        const cw = c.x1 - c.x0;
        const ch = c.y1 - c.y0;
        if (cw < 64 || ch < 64) continue;
        if (Math.abs(cw - ch) / Math.max(cw, ch) > 0.1) continue;
        if (boardness(subGray, c) < CANDIDATE_MIN_BOARDNESS) continue;
        const abs: CornerBox = { x0: c.x0 + ox, y0: c.y0 + oy, x1: c.x1 + ox, y1: c.y1 + oy };
        if (
          acceptedCorners.some((existing) => cornersOverlap(existing, abs)) ||
          unique.some((existing) => cornersOverlap(existing, abs))
        ) {
          continue;
        }
        unique.push(abs);
      }
      return unique;
    };

    if (preCropped) {
      const scan = await recognizeGray(workingGray, (corners) =>
        classifyBox(originalGray, corners)
      );
      if (scan) {
        await classifyAndAdd(scan.corners);
      } else {
        const rawBuffers = sourceToBuffers(img, 0);
        const fullCorners = {
          x0: 0,
          y0: 0,
          x1: rawBuffers.width,
          y1: rawBuffers.height,
        };
        await classifyAndAdd(fullCorners, rawBuffers);
      }
    } else {
      // Phase 1: Iterative full-frame multi-candidate passes
      for (let pass = 0; pass < MAX_DETECTED_BOARDS && results.length < MAX_DETECTED_BOARDS; pass++) {
        const cands = collectDistinctCandidates(workingGray, 0, 0);
        let addedAny = false;
        for (const box of cands) {
          if (results.length >= MAX_DETECTED_BOARDS) break;
          if (await classifyAndAdd(box)) {
            addedAny = true;
          }
        }
        if (!addedAny) {
          // Fallback to fenshot's full recognizeGray on pass 0 for dim/photo-textured boards
          if (pass === 0) {
            const fallbackScan = await recognizeGray(workingGray, (corners) =>
              classifyBox(originalGray, corners)
            );
            if (fallbackScan) {
              await classifyAndAdd(fallbackScan.corners);
            }
          }
          break;
        }
      }

      // Phase 2: Row-band sliding-window probe for side-by-side tournament grids
      // (prevents ~1-square gutters between adjacent boards from merging global Hough peaks)
      const seedBoards = [...acceptedCorners];
      for (const ref of seedBoards) {
        if (results.length >= MAX_DETECTED_BOARDS) break;
        const size = ref.x1 - ref.x0;
        const ry0 = Math.max(0, Math.round(ref.y0 - size * 0.25));
        const ry1 = Math.min(originalGray.height, Math.round(ref.y1 + size * 0.25));
        const winW = Math.min(originalGray.width, Math.round(size * 1.65));
        const step = Math.max(32, Math.round(size * 0.6));

        for (let wx0 = 0; wx0 < originalGray.width - size * 0.85; wx0 += step) {
          if (results.length >= MAX_DETECTED_BOARDS) break;
          const wx1 = Math.min(originalGray.width, wx0 + winW);
          if (wx1 - wx0 < size * 0.9) continue;
          const cx = (wx0 + wx1) / 2;
          const cy = (ref.y0 + ref.y1) / 2;
          if (
            acceptedCorners.some(
              (f) => cx >= f.x0 && cx <= f.x1 && cy >= f.y0 && cy <= f.y1
            )
          ) {
            continue;
          }
          const sub = cropGraySubimage(workingGray, wx0, ry0, wx1, ry1);
          const subCands = collectDistinctCandidates(sub, wx0, ry0);
          for (const box of subCands) {
            if (results.length >= MAX_DETECTED_BOARDS) break;
            await classifyAndAdd(box);
          }
        }
      }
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
