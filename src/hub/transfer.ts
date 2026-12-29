import type { Market } from './market-catalog';
import type { CycleCatalog } from './cycle-catalog';
import type { Preset } from './presets';
import { keepKey } from './cycle';

export function transferCatalog(m: Market, c: CycleCatalog) {
  const available = new Set(m.cards.filter((o) => !o.substitute && !o.personal).map((o) => o.id));
  const products = [
    ...m.season.map(({ name, id }) => ({
      key: keepKey('char', id),
      line: '干员 ' + name,
      available: available.has(id),
    })),
    ...c.gear.map(({ name, id }) => ({ key: keepKey('item', id), line: '道具 ' + name, available: true })),
  ];
  const byLine = new Map(products.map((p) => [p.line, p]));
  const byKey = new Map(products.map((p) => [p.key, p]));
  if (
    m.version !== c.version ||
    m.modeId !== c.mode ||
    byLine.size !== products.length ||
    byKey.size !== products.length
  )
    throw Error('版本或商品目录不一致');
  return { byKey, byLine, header: '卫戍终端 保留方案 ' + m.version };
}
type Catalog = ReturnType<typeof transferCatalog>;

// Only export plain labels and the selected list. No game, player or replay metadata.
export function encodePreset(preset: Preset, db: Catalog) {
  const lines = preset.keep.map((key) => {
    const product = db.byKey.get(key);
    if (!product) throw Error('有无法识别的保留项，未导出');
    return product.line;
  });
  return [db.header, '名称 ' + preset.name, ...lines].join('\n');
}

export function decodePreset(raw: string, db: Catalog) {
  if (raw.length > 16000) throw Error('文本过长');
  const [header, label, ...lines] = raw
    .trim()
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  if (header !== db.header) throw Error('请使用「' + db.header + '」开头的同版本方案');
  if (!label?.startsWith('名称 ')) throw Error('第二行应为方案名称');
  const name = label.slice(3).trim();
  if (!name || name.length > 24 || /[\u0000-\u001f\u007f]/.test(name)) throw Error('名称应为 1 至 24 个字符');
  if (lines.length > 500) throw Error('保留项过多');
  const keep: string[] = [],
    missing: string[] = [];
  for (const [i, line] of lines.entries()) {
    const product = db.byLine.get(line);
    if (!product) throw Error('第 ' + (i + 1) + ' 项无法识别，请核对干员或道具名');
    if (keep.includes(product.key)) continue;
    keep.push(product.key);
    if (!product.available) missing.push(product.line.slice(3));
  }
  return { name, keep, missing };
}
