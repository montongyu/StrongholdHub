// StrongholdHub · 从透明城塔原稿直接生成窗口 PNG 和多尺寸 Windows 图标。
const fs = require('node:fs');
const path = require('node:path');
const sharp = require('sharp');

const ROOT = path.resolve(__dirname, '..');
const OUT_PNG = path.join(ROOT, 'assets', 'app-icon.png');
const OUT_ICO = path.join(ROOT, 'build', 'icon.ico');

const SOURCE = path.join(ROOT, 'build', 'stronghold.png');

/** 将多尺寸 PNG 缓冲区封装为标准 Windows ICO 文件（支持 Vista+/Win10/Win11 PNG-in-ICO）。 */
function encodeIco(pngEntries) {
  const count = pngEntries.length;
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);     // reserved
  header.writeUInt16LE(1, 2);     // type = 1 (ICO)
  header.writeUInt16LE(count, 4); // image count

  const dir = Buffer.alloc(count * 16);
  let offset = 6 + count * 16;

  for (let i = 0; i < count; i++) {
    const { size, data } = pngEntries[i];
    const base = i * 16;
    dir[base] = size >= 256 ? 0 : size;
    dir[base + 1] = size >= 256 ? 0 : size;
    dir[base + 2] = 0; // color palette
    dir[base + 3] = 0; // reserved
    dir.writeUInt16LE(1, base + 4);  // color planes
    dir.writeUInt16LE(32, base + 6); // bits per pixel
    dir.writeUInt32LE(data.length, base + 8);
    dir.writeUInt32LE(offset, base + 12);
    offset += data.length;
  }

  return Buffer.concat([header, dir, ...pngEntries.map((e) => e.data)]);
}

(async () => {
  const source = fs.readFileSync(SOURCE);
  const { width, height, hasAlpha } = await sharp(source).metadata();
  if (!hasAlpha || width !== height || width < 256) throw Error('图标原稿须为至少 256px 的透明正方形');
  const sizes = [16, 20, 24, 28, 32, 36, 40, 48, 64, 96, 128, 256];
  const entries = [];
  for (const size of sizes) {
    const data = await sharp(source)
      .resize(size, size, { kernel: sharp.kernel.lanczos3 })
      .png({ compressionLevel: 9 })
      .toBuffer();
    entries.push({ size, data });
  }

  fs.mkdirSync(path.dirname(OUT_PNG), { recursive: true });
  fs.mkdirSync(path.dirname(OUT_ICO), { recursive: true });

  const png256 = entries.find((e) => e.size === 256).data;
  fs.writeFileSync(OUT_PNG, png256);
  const icoBuf = encodeIco(entries);
  fs.writeFileSync(OUT_ICO, icoBuf);

  console.log(`Generated ${path.relative(ROOT, OUT_PNG)} (${(png256.length / 1024).toFixed(1)} KB)`);
  console.log(`Generated ${path.relative(ROOT, OUT_ICO)} (${(icoBuf.length / 1024).toFixed(1)} KB, ${sizes.join('/')}px)`);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
