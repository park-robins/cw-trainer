// Generates the app icons (a dit and a dah) as PNGs with no image dependencies.
import { writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

const BG = [15, 18, 22], FG = [79, 179, 255];

function crc32(buf) {
  let c, crc = 0xffffffff;
  for (const b of buf) {
    c = (crc ^ b) & 0xff;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crc = (crc >>> 8) ^ c;
  }
  return (crc ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function png(size, pixel) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    for (let x = 0; x < size; x++) raw.set(pixel(x / size, y / size), y * (size * 4 + 1) + 1 + x * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
// Dit (circle) + dah (rounded bar), centered; content kept inside the maskable safe zone (inner 80%).
function inShape(u, v) {
  const r = 0.085;
  if ((u - 0.24) ** 2 + (v - 0.5) ** 2 < r * r) return true;
  const x0 = 0.5, x1 = 0.76;
  if (u >= x0 && u <= x1 && Math.abs(v - 0.5) < r) return true;
  return (u - x0) ** 2 + (v - 0.5) ** 2 < r * r || (u - x1) ** 2 + (v - 0.5) ** 2 < r * r;
}
const pixel = (u, v) => [...(inShape(u, v) ? FG : BG), 255];
for (const s of [192, 512]) writeFileSync(`public/icon-${s}.png`, png(s, pixel));
writeFileSync('public/apple-touch-icon.png', png(180, pixel));
console.log('icons written');
