import { useEffect, useRef, useState } from 'preact/hooks';
import { ChevronRight, Search, Star, X } from 'lucide-preact';
import type { Edition } from '../../../src/hub/workbench';

export const originals = [
  ['41', '0.8.41', 'AlphaArk 0.4 · 啊噗噜派 · V8 通才'],
  ['39', '0.8.39', '血狼 P2 · Solo20 · 智能路由'],
  ['38', '0.8.38', '低换位 · 四策略 · 阿米娅与复奏 V4'],
  ['82', '8.2', '血狼 P2 超叠 · Tiny3 联机'],
  ['81', '8.1', '血狼破军 · 变形者专精（单人）'],
] as const;

export type Choice = { id: string; name: string; edition: Edition };
// Shortcuts point at the edition with the matching weights. The original
// library remains authoritative for installed and user-imported models.
const shortcuts: [Edition, string, string][] = [
  ['81', 'alphaark_bloodwolf', '血狼破军'],
  ['82', 'alphaark_bloodwolf', '血狼 P2 超叠'],
  ['81', 'alphaark_damaztic', '变形者集群专精'],
  ['41', 'alphaark_v040', 'AlphaArk 0.4.0'],
  ['41', 'uabq_gf_split', '啊噗噜派 0.6'],
  ['41', 'metav3_split_d2', 'MetaV3 Split D2'],
  ['41', 'alphaark_rain_hs5', '幻雨之秋 · 高叠层'],
  ['41', 'siracusa_v23', '叙拉古 V23'],
  ['41', 'victoria_v1', '维多利亚 V1 · 变形者'],
  ['41', 'models/local_solo2801.onnx', 'V8 通才'],
  ['39', 'alphaark_bloodwolf', '血狼 P2'],
  ['39', 'solo20', 'Solo20'],
  ['39', 'auto_route', '智能路由'],
  ['39', 'alphaark_carry_v2', 'AlphaArk 兜底 V2'],
  ['39', 'alphaark_cond_v031', 'AlphaArk 通用条件'],
  ['39', 'unified_metav3', 'MetaV3 上限'],
  ['38', 'alphaark', 'AlphaArk 原版'],
  ['38', 'alphaark_stable', 'AlphaArk 低换位'],
  ['38', 'unified_metav3_carry', 'MetaV3 兜底'],
  ['38', 'alphaark_carry_v23', 'AlphaArk 四策略 V2.3'],
  ['38', 'alphaark_carry_v4_amiya', '阿米娅 V4'],
  ['38', 'alphaark_carry_v4_bonus', '复奏 V4'],
  ['82', 'models/solo20_junge_tiny3.onnx', 'Tiny3 · Junge'],
  ['82', 'models/solo20_tiny3_recruit.onnx', 'Tiny3 · 招募'],
  ['82', 'models/solo20_tiny3_facing.onnx', 'Tiny3 · 朝向'],
];

export function recommended(model: 'pojun' | 'p2' | 'damaztic' | 'v8'): Choice {
  const name = {pojun:'血狼破军',p2:'血狼 P2 超叠',damaztic:'变形者集群专精',v8:'V8 通才'}[model];
  const [edition,id] = shortcuts.find(([, ,label])=>label===name)!;
  return {edition,id,name};
}

function favoriteModels(): string[] {
  try {
    const value = JSON.parse(localStorage.getItem('hub.ai.favorites') || '[]');
    return Array.isArray(value) ? value.filter(x=>typeof x==='string') : [];
  } catch { return []; }
}
export function ModelFinder({ disabled, choose, current }: {disabled: boolean; current: Edition; choose: (choice: Choice) => void}) {
  const modal = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const [filter, select] = useState<'all' | 'here' | 'stars'>('all');
  const [stars, setStars] = useState(favoriteModels);
  const mark = (key: Edition, id: string) => key + ':' + id;
  function toggle(key: string) {
    const next = stars.includes(key) ? stars.filter(value=>value!==key) : [...stars, key];
    setStars(next);
    localStorage.setItem('hub.ai.favorites', JSON.stringify(next));
  }
  const normal = (text: string) => text.toLowerCase().replace(/\s+/g, '');
  const results = shortcuts.filter(([key, id, name]) =>
    (filter === 'all' || (filter === 'here' ? key===current : stars.includes(mark(key,id)))) &&
    normal(name + id + originals.find(([v]) => v === key)?.[1]).includes(normal(query)));
  useEffect(() => { if (disabled) modal.current?.close(); }, [disabled]);
  return <>
    <button class="ai-find" disabled={disabled} aria-haspopup="dialog" aria-label="查找模型"
      title="查找模型"
      onClick={() => {
        setQuery('');
        select('all');
        modal.current?.showModal();
        modal.current!.querySelector('.ai-results')!.scrollTop = 0;
        input.current?.focus();
      }}>
      <Search size={17} /><span>查找模型</span>
    </button>
    <dialog class="ai-models" ref={modal} aria-label="跨版本查找模型"
      onClick={(e) => { if (e.target === e.currentTarget) modal.current?.close(); }}
      onKeyDown={(e) => {
        e.stopPropagation();
        const list = modal.current!.querySelectorAll<HTMLButtonElement>('.ai-result');
        const i = Array.from(list).indexOf(document.activeElement as HTMLButtonElement);
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
          e.preventDefault();
          const n = i + (e.key === 'ArrowDown' ? 1 : -1);
          (list[n] || input.current)?.focus();
        } else if (e.key === 'Enter' && e.target === input.current && !e.isComposing) {
          e.preventDefault();
          list[0]?.click();
        }
      }}>
      <div class="ai-search">
        <Search size={20} />
        <input type="search" placeholder="搜索模型或版本" aria-label="搜索模型或版本" ref={input}
          value={query} onInput={(e) => {setQuery(e.currentTarget.value); modal.current!.querySelector('.ai-results')!.scrollTop = 0;}} />
        <button aria-label="关闭查找" onClick={() => modal.current?.close()}><X size={18}/></button>
      </div>
      <div class="ai-scope" role="group" aria-label="模型范围">
        {(['all','here','stars'] as const).map(k=><button key={k} aria-pressed={filter===k}
          onClick={()=>{ select(k); modal.current!.querySelector('.ai-results')!.scrollTop = 0; }}>
          {{all:'全部',here:'当前版本',stars:'收藏'}[k]}
        </button>)}
      </div>
      <div class="ai-results" data-scroll-pane>
        {results.map(([edition, id, name]) => <div class="ai-match" key={mark(edition,id)}>
          <button class="ai-star" aria-label={'收藏'+name+' '+edition} title={stars.includes(mark(edition,id))?'取消收藏':'收藏模型'}
            aria-pressed={stars.includes(mark(edition,id))} onClick={()=>toggle(mark(edition,id))}>
            <Star size={17}/>
          </button>
          <button class="ai-result" disabled={disabled}
          onClick={() => { modal.current?.close(); choose({ edition, id, name }); }}>
          <strong>{name}</strong>
          {edition === '81' && <span>仅单人</span>}
          <span>{originals.find(([v]) => v === edition)?.[1]}</span><ChevronRight size={16}/>
        </button></div>)}
        {!results.length && <p role="status">{filter==='stars' && !stars.length ? '点模型旁的星标即可收藏' : '没有匹配的预装模型'}</p>}
      </div>
    </dialog>
  </>;
}
