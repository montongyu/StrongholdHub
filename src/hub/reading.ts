import type { Recording } from './state';

export type LocalEntry = { file: string; time: number; key: string };
export type Progress = { fingerprint: string; frame: number; round: number; time: number };
export const progressKey = (key: string) => 'hub.progress.v1.' + key;
export const pinKey = (key: string) => 'hub.pin.v1.' + key;

export function capture(rec: Recording, at: number): Progress {
  const {
    frame,
    time,
    state: { round },
  } = rec.steps[at];
  return { fingerprint: rec.fingerprint, frame, round, time };
}
export function decodeProgress(raw: string | null): Progress | undefined {
  if (!raw) return;
  try {
    const item = JSON.parse(raw);
    if (typeof item?.fingerprint !== 'string' || !/^[a-f0-9]{64}$/.test(item.fingerprint)) return;
    if (
      !Number.isSafeInteger(item.frame) ||
      item.frame < 0 ||
      !Number.isSafeInteger(item.round) ||
      item.round < 1 ||
      !Number.isFinite(item.time) ||
      item.time < 0
    )
      return;
    return item;
  } catch {
    return;
  }
}
export function resumeAt(rec: Recording, saved: Progress) {
  if (saved.fingerprint !== rec.fingerprint) return -1;
  return rec.steps.findIndex(
    (s) => s.frame === saved.frame && s.time === saved.time && s.state.round === saved.round,
  );
}
export function searchLibrary(text: string, query: string) {
  const normalize = (s: string) =>
    s
      .normalize('NFKC')
      .toLowerCase()
      .replace(/[\s./:_·-]+/g, '');
  const source = normalize(text);
  return query
    .trim()
    .split(/\s+/)
    .every((word) => source.includes(normalize(word)));
}
