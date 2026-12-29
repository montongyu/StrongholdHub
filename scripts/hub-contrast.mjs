import { readFileSync } from 'node:fs';
import { strict as assert } from 'node:assert';
const css = readFileSync('ui/hub/hub.css', 'utf8');
const luminance = (hex) =>
  hex
    .match(/../g)
    .map((h) => parseInt(h, 16) / 255)
    .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
    .reduce((a, v, i) => a + v * [0.2126, 0.7152, 0.0722][i], 0);
const palettes = [...css.matchAll(/:root\s*\{([^}]+)\}/g)].slice(0, 2);
assert.equal(palettes.length, 2);
for (const [index, [, block]] of palettes.entries()) {
  const p = Object.fromEntries(
    [...(palettes[0][1] + block).matchAll(/--([\w-]+):\s*#([\da-f]+)\s*;/gi)].map(([, k, v]) => [
      k,
      v.length === 3 ? [...v].map((c) => c + c).join('') : v,
    ]),
  );
  p.white = 'ffffff';
  p.phase = [0, 2, 4]
    .map((i) =>
      Math.round(0.1 * parseInt(p.pos.slice(i, i + 2), 16) + 0.9 * parseInt(p.paper.slice(i, i + 2), 16))
        .toString(16)
        .padStart(2, '0'),
    )
    .join('');
  console.log(index ? 'Dark' : 'Light');
  const pairs = {
    ink: ['paper', 'rail', 'surface', 'ground', 'tint'],
    muted: ['paper', 'rail', 'surface', 'ground'],
    blue: ['paper', 'rail', 'ground', 'tint'],
    pos: ['paper', 'phase'],
    neg: ['paper', 'surface'],
    gold: ['paper', 'surface', 'tint'],
    white: ['strong'],
  };
  for (const [text, backs] of Object.entries(pairs)) {
    const values = backs.map((b) => {
      const [a, z] = [luminance(p[text]), luminance(p[b])].sort((x, y) => y - x);
      const ratio = (a + 0.05) / (z + 0.05);
      assert.ok(ratio >= 4.5, text + ' / ' + b + ' ' + ratio);
      return b + ' ' + ratio.toFixed(2);
    });
    console.log(text, values.join(' | '));
  }
}
