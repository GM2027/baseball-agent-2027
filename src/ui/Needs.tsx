/** 선수의 요구 조건, 영입 난이도, 성공률에 준 영향 */
import type { Need, Player } from '../engine/types';
import { areaText, NEEDS } from '../engine/needs';
import { LEVELS, levelOf } from '../engine/recruiting';
import { useGame } from './store';

/** ok가 없으면 조건만, 있으면 충족 여부까지 보여 준다. null은 이 계약과 상관없는 조건이다 */
export function NeedList({ p, list }: { p: Player; list: (Need & { ok?: boolean | null; why?: string })[] }) {
  const g = useGame();
  if (!list.length) return null;
  return <ul className="needs">{list.map((x) => { const area = areaText(g, p, x.k); return (
    <li key={x.k} title={NEEDS[x.k].hint}><span className={`tag ${x.must ? 'gold' : ''}`}>{x.must ? '필수' : '선호'}</span><span className="grow">{NEEDS[x.k].name}{area && ` (${area})`}{x.why && <span className="sub small"> {x.why}</span>}</span>
      {x.ok !== undefined && <span className={`small nw ${x.ok ? 'good' : x.ok === false ? 'bad' : 'sub'}`}>{x.ok ? '충족' : x.ok === false ? '미충족' : '해당 없음'}</span>}</li>); })}</ul>;
}
export const levelTone = (odds: number) => { const n = levelOf(odds); return n < 2 ? 'good' : n > 2 ? 'bad' : ''; };
export const Level = ({ odds }: { odds: number }) => <span className={`nw ${levelTone(odds)}`}>{LEVELS[levelOf(odds)][1]}</span>;
/** 성공률을 올리고 내린 요인을 큰 것부터 보여 준다 */
export function Factors({ list }: { list: { name: string; v: number }[] }) {
  const top = list.filter((x) => x.name && Math.abs(x.v) >= 0.5).sort((a, b) => Math.abs(b.v) - Math.abs(a.v)).slice(0, 7);
  if (!top.length) return null;
  const word = (v: number) => { const a = Math.abs(v); return `${v > 0 ? '유리' : '불리'}${a >= 12 ? ' (매우 큼)' : a >= 5 ? ' (큼)' : ''}`; };
  return <details><summary>성공률에 준 영향</summary><ul className="needs">{top.map((x) => <li key={x.name}><span className="grow">{x.name}</span><span className={`small nw ${x.v > 0 ? 'good' : 'bad'}`}>{word(x.v)}</span></li>)}</ul></details>;
}
