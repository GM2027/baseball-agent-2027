/** 선수 화면의 언론·팬 활동, 개인 브랜드, 해외 현지 지원, 해외 구단 상세, 영입 경쟁 비교 */
import { useState } from 'react';
import type { FanKind, Player, RivalAgency } from '../engine/types';
import { BRAND_KINDS, brandBlock, brandPay, BRANDS, FAN_KINDS, fanBlock, FANS, freeDay, openBrand, planFan } from '../engine/brand';
import { AID_KINDS, aidBlock, AIDS, clubView, comeHome, giveAid, homeBlock } from '../engine/bridge';
import { STAGES, type Watcher } from '../engine/interest';
import { leagueOf } from '../engine/data/overseas';
import { adFeeOf } from '../engine/agentTerms';
import { feeOf } from '../engine/finance';
import { versus, VERSUS } from '../engine/rivals';
import { addDays, fmtDate, fmtShort, won } from '../engine/util';
import { Team, type Ask } from './parts';
import { act, useGame } from './store';

type Asker = (a: Ask) => void;
/** 언론·팬 활동과 개인 브랜드 */
export function Studio({ p, ask }: { p: Player; ask: Asker }) {
  const g = useGame(), [k, setK] = useState<FanKind>('언론 인터뷰');
  if (p.status !== '프로' && p.status !== '해외') return null;
  const plan = g.plans?.find((x) => x.pid === p.id), stop = fanBlock(g, p), day = stop ? null : freeDay(g, p, addDays(g.date, 5)), F = FANS[k], b = p.brand;
  return <>
    <div><h3 style={{ marginBottom: 4 }}>언론·팬 활동</h3>
      {plan ? <p className="small">{fmtShort(plan.d)}에 {plan.k} 일정이 있습니다. 그날 다치면 취소되고 비용을 돌려받습니다.</p> : <>
        <div className="row" style={{ alignItems: 'end' }}><label className="field grow"><span>활동</span><select value={k} onChange={(e) => setK(e.target.value as FanKind)}>{FAN_KINDS.map((x) => <option key={x} value={x}>{x}{FANS[x].cost ? `, ${won(FANS[x].cost)}` : ', 무료'}</option>)}</select></label>
          <button className="btn sm" disabled={!!stop || !day || g.agency.cash < F.cost} onClick={() => act((s) => planFan(s, p.id, k, day!))}>{stop ?? (day ? `${fmtShort(day)}로 잡기` : '비는 날 없음')}</button></div>
        <p className="sub small">{F.desc}. 경기, 부상, 대표팀, 광고 촬영과 겹치지 않는 가장 가까운 날입니다. 활동력 1</p></>}</div>
    <div><h3 style={{ marginBottom: 4 }}>개인 브랜드</h3>
      {b ? <p className="small"><b>{b.k}</b> {fmtDate(b.end)}까지 판매. 지금까지 선수 {won(b.earned)}, 수수료 {won(b.fee)}</p>
        : <ul className="items">{BRAND_KINDS.map((x) => { const no = brandBlock(g, p, x), v = brandPay(p, x), fee = feeOf(v, adFeeOf(p.agent)); return <li key={x} className="row" style={{ padding: '7px 0' }}><div className="grow"><b>{x}</b><div className="sub small">{BRANDS[x].desc}. 월 예상 선수 {won(v - fee)}, 수수료 {won(fee)}</div></div>
          <button className="btn sm" disabled={!!no} onClick={() => ask({ title: `${p.name}의 ${x}, 출시할까요?`, body: `제작비 ${won(BRANDS[x].cost)}을 지금 지출하고 1년 동안 판매합니다. 판매량은 인지도와 최근 수상에 따라 달라집니다.`, yes: '출시', run: () => act((s) => openBrand(s, p.id, x)) })}>{no ?? `출시, ${won(BRANDS[x].cost)}`}</button></li>; })}</ul>}</div>
  </>;
}

/** 해외에서 뛰는 선수의 현지 지원과 조기 복귀 */
export function AidDesk({ p, ask }: { p: Player; ask: Asker }) {
  const g = useGame(), home = homeBlock(g, p);
  if (p.status !== '해외' || p.nationality !== '대한민국') return null;
  return <div><h3 style={{ marginBottom: 4 }}>현지 지원</h3>
    <ul className="items">{AID_KINDS.map((k) => { const A = AIDS[k], no = aidBlock(g, p, k); return <li key={k} className="row" style={{ padding: '7px 0' }}><div className="grow"><b>{A.name}</b><div className="sub small">{A.desc}. {won(A.cost)}{A.ap ? `, 활동력 ${A.ap}` : ''}</div></div><button className="btn sm" disabled={!!no} onClick={() => act((s) => giveAid(s, p.id, k))}>{no ?? '지원하기'}</button></li>; })}
      <li className="row" style={{ padding: '7px 0' }}><div className="grow"><b>국내 복귀 상담</b><div className="sub small">남은 연봉을 포기하고 계약을 끝낸 뒤 새 팀을 찾습니다. {p.goal === '해외 진출' ? '해외에서 뛰는 것이 목표라 반기지 않습니다.' : '선수도 받아들일 뜻이 있습니다.'}</div></div>
        <button className="btn sm" disabled={!!home} onClick={() => ask({ title: `${p.name}의 해외 계약을 끝낼까요?`, body: `${p.contract!.endYear}년까지 남은 연봉 ${won(p.contract!.salary)}씩을 받지 못합니다. 되돌릴 수 없습니다.`, yes: '계약 해지', danger: true, run: () => act((s) => comeHome(s, p.id)) })}>{home ?? '복귀 추진'}</button></li></ul></div>;
}

/** 관심 구단 한 곳의 자세한 사정 */
export function WatchRow({ p, x }: { p: Player; x: Watcher }) {
  const g = useGame(), v = clubView(g, p, x.id);
  return <li><details className="wrow"><summary className="row"><span className="grow"><Team id={x.id} /> <span className="sub small">{leagueOf(x.id)!.country}, {p.pos} {v.need}</span></span><span className={`tag ${x.stage >= 3 ? 'gold' : ''}`}>{STAGES[x.stage]}</span></summary>
    <dl className="kv small"><dt>관심도</dt><dd className="num">{x.v}</dd><dt>스카우트 평가</dt><dd>{v.eye}</dd><dt>구단 예산</dt><dd>{v.budget}</dd><dt>예상 배치</dt><dd>{v.level}</dd><dt>활용 계획</dt><dd>{v.plan}</dd><dt>예상 연봉</dt><dd className="num">{v.pay[1] ? `${won(v.pay[0])}~${won(v.pay[1])}` : '하부리그 규정 연봉'}</dd></dl></details></li>;
}

/** 경쟁 에이전시와 여섯 항목 비교 */
export function Versus({ p, r, fee }: { p: Player; r: RivalAgency; fee: number }) {
  const g = useGame(), v = versus(g, p, r, fee, p.rivalBid!.fee);
  return <details open><summary>영입 경쟁 비교</summary><table className="lg-cmp"><thead><tr><th>항목</th><th className="r">{g.agency.name}</th><th className="r">{r.name}</th></tr></thead><tbody>{VERSUS.map((n, i) => <tr key={n}><td className="sub">{n}</td><td className={`r ${v.me[i] > v.them[i] ? 'good b' : ''}`}>{v.me[i]}</td><td className={`r ${v.them[i] > v.me[i] ? 'good b' : ''}`}>{v.them[i]}</td></tr>)}</tbody></table></details>;
}
