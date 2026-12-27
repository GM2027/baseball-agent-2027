/** FA 자격까지의 1군 등록일 */
import { useState } from 'react';
import { regOf } from '../engine/season';
import type { Player } from '../engine/types';
import { ageOf, clients } from '../engine/util';
import { Empty, Panel, PLink } from './parts';
import { useGame } from './store';

const n = (v: number) => v.toLocaleString();
const Bar = ({ v, max, name }: { v: number; max: number; name: string }) => <div className="bar reg-bar" role="img" aria-label={`${name} ${n(max)}일 중 ${n(v)}일`}><i style={{ width: `${Math.min(100, (v / max) * 100)}%` }} /></div>;
/** 올해 등록일이 한 시즌으로 인정되는지 */
function yearText(r: ReturnType<typeof regOf>) {
  if (r.st === 'off') return '올해 결산을 마쳤습니다. 다음 시즌 등록일은 개막일부터 셉니다.';
  if (r.st === 'full') return r.now >= r.need ? '올해 기준을 채웠습니다. 11월 1일 결산에서 1시즌으로 인정됩니다.' : `모아 둔 ${r.bank}일과 합쳐 기준을 채웠습니다. 11월 1일 결산에서 1시즌으로 인정됩니다.`;
  if (r.st === 'miss') return `올해는 1시즌이 되지 않지만, 등록일은 사라지지 않고 다음 시즌과 합쳐집니다. 정규시즌은 ${r.rest}일 남았습니다.`;
  return `${r.bank ? `모아 둔 ${r.bank}일과 합쳐 ` : ''}${r.more}일을 더 채우면 1시즌으로 인정됩니다. 정규시즌은 ${r.rest}일 남았습니다.`;
}
/** 선수 화면의 FA 자격 칸 */
export function RegInfo({ p }: { p: Player }) {
  const g = useGame(), r = regOf(g, p);
  return <div className="reg">
    <b>{r.seasons ? `${n(r.left)}일 남음` : '취득'}</b>
    {!!r.seasons && <><Bar v={r.days} max={r.total} name="FA까지 1군 등록" /><span className="sub small num">{n(r.days)} / {n(r.total)}일, {r.all - r.seasons} / {r.all}시즌</span></>}
    {r.st !== 'off' && <span className="small num">올해 1군 등록 {r.now} / {r.need}일</span>}
    {!!r.bank && <span className="small num">이전 시즌·국가대표에서 모은 날 {r.bank}일</span>}
    <span className="sub small">{yearText(r)}</span></div>;
}
/** 소속 선수 전체의 등록일. 자격이 가까운 순서 */
export function RegPanel() {
  const g = useGame(), [all, setAll] = useState(false), l = clients(g).filter((p) => p.status === '프로' && p.nationality === '대한민국').map((p) => ({ p, r: regOf(g, p) })).sort((a, b) => a.r.left - b.r.left || b.p.ovr - a.p.ovr), need = regOf(g, l[0]?.p ?? Object.values(g.players)[0]).need;
  return <Panel title="소속 선수의 FA 등록일" extra={<span className="sub small">한 시즌 기준 {need}일</span>} flush>{l.length ? <ul className="items reg-list">{l.slice(0, all ? l.length : 8).map(({ p, r }) => <li key={p.id}>
    <div className="row"><span className="grow"><PLink p={p} /> <span className="sub small">{p.pos}, {ageOf(g, p)}세</span></span><b className="num small">{r.seasons ? `${n(r.left)}일 남음` : `취득, ${p.contract?.endYear ?? g.year}년 계약 종료 뒤`}</b></div>
    {!!r.seasons && <Bar v={r.days} max={r.total} name={`${p.name} FA까지 1군 등록`} />}
    <span className="sub small num">{r.st !== 'off' && `올해 ${r.now} / ${r.need}일${r.st === 'full' ? ', 기준 충족' : r.st === 'miss' ? ', 다음 시즌과 합산' : ''}`}{!!r.seasons && `${r.st !== 'off' ? ' · ' : ''}${r.all}시즌 중 ${r.all - r.seasons}시즌`}{!!r.bank && ` · 모은 날 ${r.bank}일`}</span></li>)}{l.length > 8 && <li><button type="button" className="btn sm" onClick={() => setAll(!all)}>{all ? '접기' : `나머지 ${l.length - 8}명 보기`}</button></li>}</ul> : <Empty>국내 구단에서 뛰는 소속 선수가 없습니다.</Empty>}</Panel>;
}
