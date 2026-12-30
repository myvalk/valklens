import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const extRoot = path.resolve(__dirname, '..');
const repoRoot = path.resolve(extRoot, '../..');

function resolveModuleFile(relPath) {
  const candidates = [
    path.join(extRoot, 'node_modules', relPath),
    path.join(repoRoot, 'node_modules', relPath),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate;
  }
  throw new Error(`Could not locate module asset: ${relPath}`);
}

function copyAsset(srcRel, destRel) {
  const src = resolveModuleFile(srcRel);
  const dest = path.join(extRoot, 'public', destRel);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.copyFileSync(src, dest);
  console.log(`[copy-assets] ${destRel} (${(fs.statSync(dest).size / 1024).toFixed(1)} KB)`);
}

// 1. ONNX Chess Tile Classifier (~1.3 MB, MIT)
copyAsset('@scoriiu/fenshot/model/chess-tiles-v2.onnx', 'models/chess-tiles-v2.onnx');

// 2. ONNX Runtime Web WASM pair
copyAsset('onnxruntime-web/dist/ort-wasm-simd-threaded.mjs', 'ort/ort-wasm-simd-threaded.mjs');
copyAsset('onnxruntime-web/dist/ort-wasm-simd-threaded.wasm', 'ort/ort-wasm-simd-threaded.wasm');

// 3. Stockfish 19 Lite Single-Threaded WASM engine
copyAsset('stockfish/bin/stockfish-19-lite-single.js', 'engine/stockfish.js');
copyAsset('stockfish/bin/stockfish-19-lite-single.wasm', 'engine/stockfish.wasm');

// 4. Decode source Valk Knight-in-V logo PNG and generate ValkLens icons with viewfinder brackets
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function encodePng(width, height, rgba) {
  const raw = Buffer.alloc(height * (1 + width * 4));
  for (let y = 0; y < height; y++) {
    const rowStart = y * (1 + width * 4);
    raw[rowStart] = 0;
    rgba.copy(raw, rowStart + 1, y * width * 4, (y + 1) * width * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  return Buffer.concat([
    sig,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', zlib.deflateSync(raw)),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function paeth(a, b, c) {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

function decodeRgbaPng(filePath) {
  const buf = fs.readFileSync(filePath);
  let offset = 8;
  let width = 0;
  let height = 0;
  const idatChunks = [];
  while (offset < buf.length) {
    const len = buf.readUInt32BE(offset);
    const type = buf.subarray(offset + 4, offset + 8).toString('ascii');
    const data = buf.subarray(offset + 8, offset + 8 + len);
    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
    } else if (type === 'IDAT') {
      idatChunks.push(data);
    } else if (type === 'IEND') {
      break;
    }
    offset += 12 + len;
  }

  const inflated = zlib.inflateSync(Buffer.concat(idatChunks));
  const bpp = 4;
  const stride = width * bpp;
  const rgba = Buffer.alloc(width * height * bpp);

  for (let y = 0; y < height; y++) {
    const filter = inflated[y * (stride + 1)];
    const srcRow = y * (stride + 1) + 1;
    const dstRow = y * stride;
    for (let x = 0; x < stride; x++) {
      const raw = inflated[srcRow + x];
      const a = x >= bpp ? rgba[dstRow + x - bpp] : 0;
      const b = y > 0 ? rgba[dstRow - stride + x] : 0;
      const c = x >= bpp && y > 0 ? rgba[dstRow - stride + x - bpp] : 0;
      let val = raw;
      if (filter === 1) val = (raw + a) & 0xff;
      else if (filter === 2) val = (raw + b) & 0xff;
      else if (filter === 3) val = (raw + ((a + b) >> 1)) & 0xff;
      else if (filter === 4) val = (raw + paeth(a, b, c)) & 0xff;
      rgba[dstRow + x] = val;
    }
  }
  return { width, height, rgba };
}

function blendPixel(rgba, width, height, x, y, r, g, b, alpha) {
  if (x < 0 || y < 0 || x >= width || y >= height || alpha <= 0) return;
  const idx = (y * width + x) * 4;
  const a = Math.min(1, alpha);
  const inv = 1 - a;
  const dstA = rgba[idx + 3] / 255;
  const outA = a + dstA * inv;
  if (outA <= 0) return;
  rgba[idx] = Math.round((r * a + rgba[idx] * dstA * inv) / outA);
  rgba[idx + 1] = Math.round((g * a + rgba[idx + 1] * dstA * inv) / outA);
  rgba[idx + 2] = Math.round((b * a + rgba[idx + 2] * dstA * inv) / outA);
  rgba[idx + 3] = Math.round(outA * 255);
}

function buildMasterValkLensIcon(src) {
  const size = src.width; // 192
  const out = Buffer.alloc(size * size * 4);
  const cx = (size - 1) / 2;
  const cy = (size - 1) / 2;

  // 1. Warm Atelier Stone (#F7F6F3) rounded square tile with subtle hairline border (#D4D1CA)
  const half = size * 0.485;
  const cornerR = size * 0.21;
  const borderW = size * 0.022;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = Math.abs(x - cx) - (half - cornerR);
      const dy = Math.abs(y - cy) - (half - cornerR);
      const sdf = Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) + Math.min(Math.max(dx, dy), 0) - cornerR;

      const idx = (y * size + x) * 4;
      if (sdf > 1.2) {
        out[idx + 3] = 0;
        continue;
      }

      const cov = Math.max(0, Math.min(1, (1.2 - sdf) / 2.0));
      // Subtle paper-stone fill (#F7F6F3) with hairline border (#D4D1CA)
      let r = 247;
      let g = 246;
      let b = 243;

      if (sdf > -borderW) {
        const borderMix = Math.max(0, Math.min(1, (sdf + borderW) / (borderW * 0.7)));
        r = Math.round(r * (1 - borderMix) + 212 * borderMix);
        g = Math.round(g * (1 - borderMix) + 209 * borderMix);
        b = Math.round(b * (1 - borderMix) + 202 * borderMix);
      }

      out[idx] = r;
      out[idx + 1] = g;
      out[idx + 2] = b;
      out[idx + 3] = Math.round(cov * 255);
    }
  }

  // 2. Composite the attached Valk Knight-in-V mark centered at 94% scale
  const scale = 0.94;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const sx = (x - cx) / scale + cx;
      const sy = (y - cy) / scale + cy;
      if (sx < 1 || sy < 1 || sx >= src.width - 2 || sy >= src.height - 2) continue;

      const x0 = Math.floor(sx);
      const y0 = Math.floor(sy);
      const fx = sx - x0;
      const fy = sy - y0;

      const sample = (ox, oy, ch) => src.rgba[((y0 + oy) * src.width + (x0 + ox)) * 4 + ch];
      const interp = (ch) =>
        sample(0, 0, ch) * (1 - fx) * (1 - fy) +
        sample(1, 0, ch) * fx * (1 - fy) +
        sample(0, 1, ch) * (1 - fx) * fy +
        sample(1, 1, ch) * fx * fy;

      const sr = interp(0);
      const sg = interp(1);
      const sb = interp(2);
      const sa = interp(3) / 255;

      // Key out the light off-white background of the source image cleanly so only the Knight-V ink composites
      const lum = (sr + sg + sb) / 3;
      const inkWeight = Math.max(0, Math.min(1, (238 - lum) / 48)) * sa;
      if (inkWeight > 0.01) {
        blendPixel(out, size, size, x, y, sr, sg, sb, inkWeight);
      }
    }
  }

  // 3. Add Valk parchment-bronze (#855425) viewfinder corner brackets (subtle lens accent)
  const inset = Math.round(size * 0.11);
  const armLen = Math.round(size * 0.14);
  const thick = Math.max(3, Math.round(size * 0.034));
  const br = 133;
  const bg = 84;
  const bb = 37;

  const drawRect = (x0, y0, w, h) => {
    for (let y = y0; y < y0 + h; y++) {
      for (let x = x0; x < x0 + w; x++) {
        blendPixel(out, size, size, x, y, br, bg, bb, 0.94);
      }
    }
  };

  // Top-left
  drawRect(inset, inset, armLen, thick);
  drawRect(inset, inset, thick, armLen);
  // Top-right
  drawRect(size - inset - armLen, inset, armLen, thick);
  drawRect(size - inset - thick, inset, thick, armLen);
  // Bottom-left
  drawRect(inset, size - inset - thick, armLen, thick);
  drawRect(inset, size - inset - armLen, thick, armLen);
  // Bottom-right
  drawRect(size - inset - armLen, size - inset - thick, armLen, thick);
  drawRect(size - inset - thick, size - inset - armLen, thick, armLen);

  return { width: size, height: size, rgba: out };
}

function downscaleBox(src, targetSize) {
  const out = Buffer.alloc(targetSize * targetSize * 4);
  const ratio = src.width / targetSize;
  for (let y = 0; y < targetSize; y++) {
    const sy0 = y * ratio;
    const sy1 = (y + 1) * ratio;
    for (let x = 0; x < targetSize; x++) {
      const sx0 = x * ratio;
      const sx1 = (x + 1) * ratio;

      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      let wSum = 0;

      for (let sy = Math.floor(sy0); sy < Math.ceil(sy1); sy++) {
        const wy = Math.min(sy + 1, sy1) - Math.max(sy, sy0);
        const cy = Math.max(0, Math.min(src.height - 1, sy));
        for (let sx = Math.floor(sx0); sx < Math.ceil(sx1); sx++) {
          const wx = Math.min(sx + 1, sx1) - Math.max(sx, sx0);
          const cx = Math.max(0, Math.min(src.width - 1, sx));
          const weight = wx * wy;
          const idx = (cy * src.width + cx) * 4;
          const pa = src.rgba[idx + 3] / 255;
          r += src.rgba[idx] * pa * weight;
          g += src.rgba[idx + 1] * pa * weight;
          b += src.rgba[idx + 2] * pa * weight;
          a += pa * weight;
          wSum += weight;
        }
      }

      const outIdx = (y * targetSize + x) * 4;
      const avgA = wSum > 0 ? a / wSum : 0;
      if (avgA > 0.001) {
        out[outIdx] = Math.round(Math.min(255, r / a));
        out[outIdx + 1] = Math.round(Math.min(255, g / a));
        out[outIdx + 2] = Math.round(Math.min(255, b / a));
        out[outIdx + 3] = Math.round(Math.min(255, avgA * 255));
      }
    }
  }
  return out;
}

const sourceLogoPath = path.join(extRoot, 'assets/valk-logo-source.png');
const decoded = decodeRgbaPng(sourceLogoPath);
const master = buildMasterValkLensIcon(decoded);

const iconsDir = path.join(extRoot, 'public/icons');
fs.mkdirSync(iconsDir, { recursive: true });
for (const size of [16, 32, 48, 128, 192]) {
  const rgba = size === master.width ? master.rgba : downscaleBox(master, size);
  fs.writeFileSync(path.join(iconsDir, `icon-${size}.png`), encodePng(size, size, rgba));
}
console.log('[copy-assets] Generated ValkLens icons from Valk logo (16, 32, 48, 128, 192)');
