// Generates the application icon source (1024x1024 PNG) without external dependencies.
// Concept: graphite rounded tile, a stylised "M" drawn as one stroke and a text cursor
// bar in the accent colour ("editing Markdown"). Rendered with signed distance fields
// and 4x4 supersampling, encoded with zlib.
import { writeFileSync } from "node:fs";
import { deflateSync } from "node:zlib";

const N = 1024;
const SS = 4;
const bg = [0x23, 0x21, 0x2e];
const tile2 = [0x2d, 0x29, 0x3f];
const fg = [0xf2, 0xf0, 0xf8];
const accent = [0x9a, 0x8f, 0xd6];

function sdRoundRect(x, y, cx, cy, hw, hh, r) {
  const qx = Math.abs(x - cx) - hw + r;
  const qy = Math.abs(y - cy) - hh + r;
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
}
function sdSegment(x, y, ax, ay, bx, by) {
  const px = x - ax, py = y - ay, dx = bx - ax, dy = by - ay;
  const h = Math.max(0, Math.min(1, (px * dx + py * dy) / (dx * dx + dy * dy)));
  return Math.hypot(px - dx * h, py - dy * h);
}
function sdPolyline(x, y, pts) {
  let d = Infinity;
  for (let i = 0; i < pts.length - 1; i++) d = Math.min(d, sdSegment(x, y, ...pts[i], ...pts[i + 1]));
  return d;
}

// Geometry in 1024 space.
const M = [[250, 720], [250, 320], [420, 540], [590, 320], [590, 720]];
const stroke = 78;
const cursor = [[770, 290], [770, 730]];

const px = Buffer.alloc(N * N * 4);
for (let y = 0; y < N; y++) {
  for (let x = 0; x < N; x++) {
    let acc = [0, 0, 0, 0];
    for (let sy = 0; sy < SS; sy++) {
      for (let sx = 0; sx < SS; sx++) {
        const fx = x + (sx + 0.5) / SS, fy = y + (sy + 0.5) / SS;
        let c = null, a = 0;
        if (sdRoundRect(fx, fy, 512, 512, 470, 470, 190) <= 0) {
          c = fy > 512 ? bg : bg;
          a = 1;
          if (sdRoundRect(fx, fy, 512, 512, 470, 470, 190) > -26) c = tile2;
          if (sdPolyline(fx, fy, M) <= stroke / 2) c = fg;
          if (sdPolyline(fx, fy, cursor) <= 34) c = accent;
        }
        if (c) {
          acc[0] += c[0]; acc[1] += c[1]; acc[2] += c[2]; acc[3] += 255 * a;
        }
      }
    }
    const n = SS * SS, i = (y * N + x) * 4;
    const al = acc[3] / n;
    const cov = acc[3] / 255 || 1;
    px[i] = Math.round(acc[0] / cov);
    px[i + 1] = Math.round(acc[1] / cov);
    px[i + 2] = Math.round(acc[2] / cov);
    px[i + 3] = Math.round(al);
  }
}

function crc32(buf) {
  let c, crc = 0xffffffff;
  for (let n = 0; n < buf.length; n++) {
    c = (crc ^ buf[n]) & 0xff;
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
const raw = Buffer.alloc((N * 4 + 1) * N);
for (let y = 0; y < N; y++) {
  raw[y * (N * 4 + 1)] = 0;
  px.copy(raw, y * (N * 4 + 1) + 1, y * N * 4, (y + 1) * N * 4);
}
const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(N, 0); ihdr.writeUInt32BE(N, 4);
ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
const png = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  chunk("IHDR", ihdr),
  chunk("IDAT", deflateSync(raw, { level: 9 })),
  chunk("IEND", Buffer.alloc(0)),
]);
const out = process.argv[2] ?? "app-icon.png";
writeFileSync(out, png);
console.log("written", out, png.length);
