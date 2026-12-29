import { readdir, stat } from 'node:fs/promises';
import { join } from 'node:path';

export async function recentRecords(folder: string) {
  const files = await readdir(folder, { withFileTypes: true }).catch((error: NodeJS.ErrnoException) => {
    if (error.code === 'ENOENT') return [];
    throw error;
  });
  const items = files.filter((f) => f.isFile() && f.name.toLowerCase().endsWith('.jsonl'));
  const rows = await Promise.all(
    items.map(async (f) => {
      const info = await stat(join(folder, f.name)).catch(() => null);
      if (!info || info.size === 0 || info.size > 32 * 1024 * 1024) return null;
      return { file: f.name, time: info.mtimeMs };
    }),
  );
  return rows
    .filter((v): v is { file: string; time: number } => v !== null)
    .sort((a, b) => b.time - a.time)
    .slice(0, 8);
}
