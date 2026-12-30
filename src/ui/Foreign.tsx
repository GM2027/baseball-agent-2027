/** 해외 현지 선수의 영입 정보. 선수 화면의 프로필과 영입 탭에 함께 나온다 */
import type { Player } from '../engine/types';
import { foreignBrief } from '../engine/brief';
import { useGame } from './store';

export function ForeignBrief({ p }: { p: Player }) {
  const g = useGame(), b = foreignBrief(g, p); if (!b) return null;
  return <div><h3>{p.agencyId === 'me' ? '현지 정보' : '영입 정보'}</h3>
    <dl className="brief">{b.rows.map((r) => <div key={r.k}><dt>{r.k}</dt><dd><b>{r.v}</b>{r.sub && <span className="sub small">{r.sub}</span>}</dd></div>)}</dl>
    {!!b.note.length && <ul className="bnote small">{b.note.map((t) => <li key={t}>{t}</li>)}</ul>}</div>;
}
