import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import { fileURLToPath } from 'node:url';

function buildCrcTable() {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
}

const CRC_TABLE = buildCrcTable();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function encodePng(width, height, rgbaBuffer) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4 + 1;
  const raw = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    raw[y * stride] = 0;
    rgbaBuffer.copy(raw, y * stride + 1, y * width * 4, (y + 1) * width * 4);
  }

  const compressed = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', compressed),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function distToSegment(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(px - x1, py - y1);
  let t = ((px - x1) * dx + (py - y1) * dy) / lenSq;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

function distToArc(px, py, cx, cy, r, startDeg, endDeg) {
  const angle = Math.atan2(py - cy, px - cx);
  let deg = (angle * 180) / Math.PI;
  while (deg < startDeg) deg += 360;
  if (deg <= endDeg) {
    return Math.abs(Math.hypot(px - cx, py - cy) - r);
  }
  const rad1 = (startDeg * Math.PI) / 180;
  const rad2 = (endDeg * Math.PI) / 180;
  const d1 = Math.hypot(px - (cx + r * Math.cos(rad1)), py - (cy + r * Math.sin(rad1)));
  const d2 = Math.hypot(px - (cx + r * Math.cos(rad2)), py - (cy + r * Math.sin(rad2)));
  return Math.min(d1, d2);
}

function roundedBoxSdf(px, py, halfW, halfH, radius) {
  const qx = Math.abs(px) - halfW + radius;
  const qy = Math.abs(py) - halfH + radius;
  return Math.min(Math.max(qx, qy), 0) + Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) - radius;
}

function mixPixel(buf, idx, r, g, b, alpha) {
  if (alpha <= 0) return;
  const a = Math.min(1, Math.max(0, alpha));
  const inv = 1 - a;
  buf[idx] = Math.round(buf[idx] * inv + r * a);
  buf[idx + 1] = Math.round(buf[idx + 1] * inv + g * a);
  buf[idx + 2] = Math.round(buf[idx + 2] * inv + b * a);
  buf[idx + 3] = Math.min(255, Math.round(buf[idx + 3] + (255 - buf[idx + 3]) * a));
}

function renderIcon(size, { maskable = false, fullSquare = false } = {}) {
  const rgba = Buffer.alloc(size * size * 4);
  const aa = 1.4 / size;
  const glyphScale = maskable ? 0.68 : 0.92;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      const nx = (x + 0.5) / size;
      const ny = (y + 0.5) / size;

      let bgAlpha = 1;
      if (!maskable && !fullSquare) {
        const sdf = roundedBoxSdf(nx - 0.5, ny - 0.5, 0.48, 0.48, 0.21);
        bgAlpha = Math.max(0, Math.min(1, 0.5 - sdf / aa));
      }

      if (bgAlpha > 0) {
        const grad = ny * 0.28;
        rgba[idx] = Math.round(15 * (1 - grad) + 10 * grad);
        rgba[idx + 1] = Math.round(107 * (1 - grad) + 82 * grad);
        rgba[idx + 2] = Math.round(82 * (1 - grad) + 64 * grad);
        rgba[idx + 3] = Math.round(bgAlpha * 255);
      }

      const gx = (nx - 0.5) / glyphScale + 0.5;
      const gy = (ny - 0.5) / glyphScale + 0.5;
      const strokeHalf = 0.032 / glyphScale;
      const localAa = aa / glyphScale;

      const dTop = Math.min(
        distToSegment(gx, gy, 0.22, 0.39, 0.57, 0.39),
        distToArc(gx, gy, 0.57, 0.30, 0.09, -155, 90)
      ) - strokeHalf;

      const dMid = Math.min(
        distToSegment(gx, gy, 0.22, 0.51, 0.71, 0.51),
        distToArc(gx, gy, 0.71, 0.415, 0.095, -90, 90)
      ) - strokeHalf;

      const dBot = Math.min(
        distToSegment(gx, gy, 0.22, 0.63, 0.61, 0.63),
        distToArc(gx, gy, 0.61, 0.72, 0.09, -90, 155)
      ) - strokeHalf;

      const dDot = Math.hypot(gx - 0.75, gy - 0.66) - 0.048 / glyphScale;

      const aTop = Math.max(0, Math.min(1, 0.5 - dTop / localAa)) * bgAlpha;
      const aMid = Math.max(0, Math.min(1, 0.5 - dMid / localAa)) * bgAlpha;
      const aBot = Math.max(0, Math.min(1, 0.5 - dBot / localAa)) * bgAlpha;
      const aDot = Math.max(0, Math.min(1, 0.5 - dDot / localAa)) * bgAlpha;

      mixPixel(rgba, idx, 209, 250, 229, aMid);
      mixPixel(rgba, idx, 255, 255, 255, Math.max(aTop, aBot));
      mixPixel(rgba, idx, 52, 211, 153, aDot);
    }
  }

  return encodePng(size, size, rgba);
}

const backendDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.resolve(backendDir, '../Frontend/public');
fs.mkdirSync(outDir, { recursive: true });

const outputs = [
  { file: 'pwa-192x192.png', size: 192, opts: {} },
  { file: 'pwa-512x512.png', size: 512, opts: {} },
  { file: 'pwa-maskable-512x512.png', size: 512, opts: { maskable: true } },
  { file: 'apple-touch-icon.png', size: 180, opts: { fullSquare: true } },
];

for (const item of outputs) {
  const buf = renderIcon(item.size, item.opts);
  fs.writeFileSync(path.join(outDir, item.file), buf);
  console.log(`Generated Frontend/public/${item.file} (${item.size}x${item.size}, ${buf.length} bytes)`);
}
