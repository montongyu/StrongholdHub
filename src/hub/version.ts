export const preview = 5;
export const releasesUrl = 'https://github.com/montongyu/StrongholdHub/releases';

export function latestPreview(entries: unknown): number | null {
  if (!Array.isArray(entries)) return null;
  let latest = 0;
  for (const entry of entries) {
    if (!entry || entry.draft !== false || typeof entry.tag_name !== 'string') continue;
    const match = /^hub-preview-([1-9]\d{0,5})$/.exec(entry.tag_name);
    if (!match || !Array.isArray(entry.assets)) continue;
    const complete = ['StrongholdHub-Setup-x64.exe', 'SHA256SUMS.txt'].every(
      name => entry.assets.some((asset: {name?: string; state?: string; size?: number}) =>
        asset?.name === name && asset.state === 'uploaded' && (asset.size ?? 0) > 0));
    if (complete) latest = Math.max(latest, Number(match[1]));
  }
  return latest || null;
}

export async function checkPreview() {
  try {
    const response = await fetch('https://api.github.com/repos/montongyu/StrongholdHub/releases?per_page=20', {
      redirect: 'error', signal: AbortSignal.timeout(8000), headers: { Accept: 'application/vnd.github+json' },
    });
    return response.ok ? latestPreview(await response.json()) : null;
  } catch {
    return null;
  }
}
