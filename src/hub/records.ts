import { readdir, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import type { LocalEntry } from './reading';

export const localKey = (file: string) => 'local.' + createHash('sha256').update(file).digest('hex');

export async function recentRecords(folder: string, limit = 8) {
  const files = await readdir(folder, { withFileTypes: true }).catch((error: NodeJS.ErrnoException) => {
    if (error.code === 'ENOENT') return [];
    throw error;
  });
  const items = files.filter((f) => f.isFile() && f.name.toLowerCase().endsWith('.jsonl'));
  const rows = await Promise.all(
    items.map(async (f) => {
      const info = await stat(join(folder, f.name)).catch(() => null);
      if (!info || info.size === 0 || info.size > 32 * 1024 * 1024) return null;
      return { file: f.name, time: info.mtimeMs, key: localKey(f.name) };
    }),
  );
  return rows
    .filter((v): v is LocalEntry => v !== null)
    .sort((a, b) => b.time - a.time)
    .slice(0, limit);
}
