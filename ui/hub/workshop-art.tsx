import type { RecordItem } from './atlas';
export const asset = (a?: RecordItem) =>
  a?.icon ? '../../../assets/' + a.icon.split('/').map(encodeURIComponent).join('/') : '';
export function Art({ a }: { a?: RecordItem }) {
  return a?.icon ? <img class="wk-art" src={asset(a)} alt="" draggable={false} /> : <span>{a?.name[0]}</span>;
}
