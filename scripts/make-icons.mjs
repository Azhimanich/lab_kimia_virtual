// Generates the PNG app icons (192, 512, 512-maskable) without external dependencies.
// Usage: node scripts/make-icons.mjs
import { writeFileSync, mkdirSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

const FLASK = [[206,96],[306,96],[306,120],[292,120],[292,224],[396,388],[402,414],[384,440],[128,440],[110,414],[116,388],[220,224],[220,120],[206,120]];
const LIQUID = [[168,330],[344,330],[388,398],[386,416],[374,424],[138,424],[126,416],[124,398]];
const BUBBLES = [[232,372,12],[276,392,8]];

function inPoly(x, y, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
function inRoundRect(x, y, r) {
  const cx = Math.min(Math.max(x, r), 512 - r), cy = Math.min(Math.max(y, r), 512 - r);
  return (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
}
// Colour of the 512-unit design at (x, y). `maskable` = full-bleed background, artwork shrunk to the safe zone.
function sample(x, y, maskable) {
  if (maskable) { x = 256 + (x - 256) / 0.72; y = 256 + (y - 256) / 0.72; }
  else if (!inRoundRect(x, y, 112)) return null;
  for (const [cx, cy, r] of BUBBLES) if ((x - cx) ** 2 + (y - cy) ** 2 <= r * r) return [247, 182, 211];
  if (inPoly(x, y, LIQUID)) return [226, 69, 143];
  if (inPoly(x, y, FLASK)) return [234, 246, 249];
  return [15, 95, 115];
}

function render(size, maskable) {
  const SS = 4, px = Buffer.alloc(size * size * 4);
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    let r = 0, g = 0, b = 0, a = 0;
    for (let sj = 0; sj < SS; sj++) for (let si = 0; si < SS; si++) {
      const c = sample(((i + (si + 0.5) / SS) / size) * 512, ((j + (sj + 0.5) / SS) / size) * 512, maskable);
      if (c) { r += c[0]; g += c[1]; b += c[2]; a++; }
    }
    const o = (j * size + i) * 4;
    if (a) { px[o] = r / a; px[o + 1] = g / a; px[o + 2] = b / a; }
    px[o + 3] = Math.round((a / (SS * SS)) * 255);
  }
  return png(size, size, px);
}

const CRC = new Uint32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc32 = buf => { let c = 0xffffffff; for (const b of buf) c = CRC[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function png(w, h, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6;
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) rgba.copy(raw, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

const out = new URL('../public/icons/', import.meta.url);
mkdirSync(out, { recursive: true });
writeFileSync(new URL('icon-192.png', out), render(192, false));
writeFileSync(new URL('icon-512.png', out), render(512, false));
writeFileSync(new URL('icon-512-maskable.png', out), render(512, true));
console.log('Icons written to public/icons/');
