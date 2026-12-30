#!/usr/bin/env node
// Dessine les icônes PNG de la PWA (ADR-0053) à partir des formes de `icone.svg` : Android et iOS
// ne prennent pas le SVG seul pour installer l'application. Sans dépendance : rectangles à coins
// arrondis, lissés par sur-échantillonnage, encodés en PNG avec zlib.
// Usage : node scripts/icones.mjs (réécrit packages/client/public/icone-*.png).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';

const OUT = fileURLToPath(new URL('../packages/client/public/', import.meta.url));

/** Les formes de icone.svg, dans un carré de 64 : x, y, largeur, hauteur, rayon, couleur, opacité. */
const BACKGROUND = { color: '#0f1115', radius: 14 };
const TILES = [
  [10, 12, 20, 17, 3, '#6c8cff', 1],
  [34, 12, 20, 17, 3, '#3fb68b', 1],
  [10, 35, 20, 17, 3, '#e0a43a', 1],
  [34, 35, 20, 17, 3, '#6c8cff', 0.6],
];

const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

function insideRounded(px, py, x, y, w, h, r) {
  if (px < x || py < y || px > x + w || py > y + h) return false;
  const cx = Math.min(Math.max(px, x + r), x + w - r);
  const cy = Math.min(Math.max(py, y + r), y + h - r);
  return (px - cx) ** 2 + (py - cy) ** 2 <= r * r;
}

/**
 * Une icône de `size` pixels. `maskable` : fond plein jusqu'aux bords et dessin réduit à la zone
 * sûre (80 %), que le téléphone découpe à sa forme ; sinon fond à coins arrondis, transparent
 * autour.
 */
function draw(size, maskable) {
  const scale = maskable ? 0.8 : 1;
  const offset = (64 * (1 - scale)) / 2;
  const samples = 4;
  const pixels = Buffer.alloc(size * size * 4);
  const bg = rgb(BACKGROUND.color);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      for (let sy = 0; sy < samples; sy++) {
        for (let sx = 0; sx < samples; sx++) {
          const u = ((x + (sx + 0.5) / samples) / size) * 64;
          const v = ((y + (sy + 0.5) / samples) / size) * 64;
          let color;
          let alpha = 0;
          if (maskable || insideRounded(u, v, 0, 0, 64, 64, BACKGROUND.radius)) {
            color = bg;
            alpha = 1;
          }
          const tu = (u - offset) / scale;
          const tv = (v - offset) / scale;
          for (const [tx, ty, tw, th, tr, hex, opacity] of TILES) {
            if (alpha && insideRounded(tu, tv, tx, ty, tw, th, tr)) {
              const c = rgb(hex);
              color = color.map((k, i) => k * (1 - opacity) + c[i] * opacity);
            }
          }
          if (alpha) {
            r += color[0];
            g += color[1];
            b += color[2];
            a += 1;
          }
        }
      }
      const n = samples * samples;
      const at = (y * size + x) * 4;
      pixels[at] = a ? Math.round(r / a) : 0;
      pixels[at + 1] = a ? Math.round(g / a) : 0;
      pixels[at + 2] = a ? Math.round(b / a) : 0;
      pixels[at + 3] = Math.round((a / n) * 255);
    }
  }
  return png(size, pixels);
}

const CRC = new Int32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c;
});

function crc32(buffer) {
  let c = -1;
  for (const byte of buffer) c = CRC[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ -1) >>> 0;
}

function chunk(type, data) {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(data.length, 0);
  head.write(type, 4, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), data])), 0);
  return Buffer.concat([head, data, crc]);
}

function png(size, pixels) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header[8] = 8; // 8 bits par canal
  header[9] = 6; // RGBA
  const raw = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) {
    pixels.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const ICONS = [
  ['icone-180.png', 180, true], // iOS : l'écran d'accueil arrondit lui-même
  ['icone-192.png', 192, false],
  ['icone-512.png', 512, false],
  ['icone-maskable-512.png', 512, true],
];

for (const [name, size, maskable] of ICONS) {
  fs.writeFileSync(path.join(OUT, name), draw(size, maskable));
  console.log(`${name} (${size} px)`);
}
