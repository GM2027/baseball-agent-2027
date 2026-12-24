/** 야구 뉴스 해외 탭의 우리 회사 업무: 쇼케이스와 현지 에이전시 제휴 */
import { useState } from 'react';
import { endPartner, openShow, PARTNER_YEARS, partnerList, partnerOf, SHOW, showBlock, showList, signPartner } from '../engine/bridge';
import { MAJORS, type MajorId } from '../engine/data/overseas';
import { recruitScope } from '../engine/recruiting';
import { AREA } from '../engine/world';
import { fmtDate, josa, won } from '../engine/util';
import { Confirm, Modal, Panel, Team, type Ask } from './parts';
import { act, useGame } from './store';

export function BridgeDesk() {
  const g = useGame(), [open, setOpen] = useState<'show' | MajorId | null>(null), [ask, setAsk] = useState<Ask | null>(null);
  if (recruitScope(g) < 2) return null;
  const stop = showBlock(g), last = g.shows?.[0], name = (id: string) => g.world.agencies.find((a) => a.id === id)?.name ?? '제휴 회사';
  return <Panel title="우리 회사의 해외 업무" flush>
    <ul className="items">
      <li><div className="row"><div className="grow"><b>해외 쇼케이스</b><div className="sub small">해외 구단 관계자를 초청해 선수를 보여 줍니다. 1년에 한 번, {won(SHOW.cost)}, 활동력 {SHOW.ap}. 평가에 따라 관심이 오르거나 내립니다.</div></div><button className="btn sm" disabled={!!stop} onClick={() => setOpen('show')}>{stop ?? '선수 고르기'}</button></div>
        {last && <details><summary>{last.y}년 결과, 구단 {last.clubs.length}곳 참가</summary><div className="scroll fit"><table><thead><tr><th>선수</th><th>평가</th><th className="r">관심 상승</th><th className="r">하락</th><th className="hm">영입 검토</th></tr></thead><tbody>{last.rows.map((r) => <tr key={r.pid}><td>{r.name}</td><td>{r.t}</td><td className="r">{r.up}곳</td><td className="r">{r.down}곳</td><td className="hm">{r.ask.length ? r.ask.slice(0, 3).map((c) => <Team key={c} id={c} />) : '없음'}</td></tr>)}</tbody></table></div></details>}</li>
      {MAJORS.map((k) => { const x = partnerOf(g, k); return <li key={k} className="row"><div className="grow"><b>{AREA[k]} 제휴 에이전시</b><div className="sub small">{x ? `${name(x.id)}, ${fmtDate(x.end)}까지. 구단 관심도 +${x.lift}, 현지 적응이 빨라짐. 이 나라 선수의 연봉 수수료에서 ${x.cut}% 배분` : '함께 구단을 만나고 선수의 적응을 돕습니다. 그 나라에서 생기는 연봉 수수료를 나눕니다.'}</div></div>
        {x ? <button className="btn sm" onClick={() => setAsk({ title: `${josa(name(x.id), '과/와')}의 제휴를 끝낼까요?`, body: '계약금은 돌려받지 못하고 관심도 효과가 바로 사라집니다.', yes: '제휴 종료', danger: true, run: () => act((s) => endPartner(s, x.id)) })}>제휴 종료</button> : <button className="btn sm" onClick={() => setOpen(k)}>회사 고르기</button>}</li>; })}
    </ul>
    {open === 'show' && <ShowPick onClose={() => setOpen(null)} />}{open && open !== 'show' && <PartnerPick k={open} onClose={() => setOpen(null)} />}
    <Confirm ask={ask} onClose={() => setAsk(null)} /></Panel>;
}
function ShowPick({ onClose }: { onClose: () => void }) {
  const g = useGame(), list = showList(g).sort((a, b) => b.ovr - a.ovr), [on, setOn] = useState<string[]>(() => list.slice(0, 3).map((p) => p.id));
  const flip = (id: string) => setOn((x) => (x.includes(id) ? x.filter((y) => y !== id) : x.length < SHOW.max ? [...x, id] : x));
  return <Modal label="쇼케이스 참가 선수" onClose={onClose} narrow><div className="dbody"><h2>쇼케이스 참가 선수</h2><p className="sub small">{SHOW.max}명까지 고를 수 있습니다. 부상 중이거나 해외로 갈 수 없는 신분의 선수는 빠져 있습니다.</p>
    <ul className="items">{list.map((p) => <li key={p.id}><label className="row"><input type="checkbox" checked={on.includes(p.id)} disabled={!on.includes(p.id) && on.length >= SHOW.max} onChange={() => flip(p.id)} /><span className="grow">{p.name} <span className="sub small">{p.pos}, {p.status === '프로' ? p.squad : p.status}</span></span><b className="num">{p.ovr}</b></label></li>)}</ul></div>
    <div className="dfoot"><button className="btn" onClick={onClose}>취소</button><button className="btn pri" disabled={!on.length} onClick={() => { act((s) => openShow(s, on)); onClose(); }}>{won(SHOW.cost)} 내고 열기</button></div></Modal>;
}
function PartnerPick({ k, onClose }: { k: MajorId; onClose: () => void }) {
  const g = useGame(), all = partnerList(g, k), list = [...all.filter((x) => x.ok).slice(0, 6), ...all.filter((x) => !x.ok).slice(-2)], [id, setId] = useState(list.find((x) => x.ok)?.a.id), x = list.find((y) => y.a.id === id);
  return <Modal label={`${AREA[k]} 제휴 회사`} onClose={onClose} narrow><div className="dbody"><h2>{AREA[k]} 제휴 회사</h2><p className="sub small">{PARTNER_YEARS}년 계약입니다. 이름난 회사일수록 효과가 크지만 계약금과 배분 비율도 높습니다. 우리 명성이 부족하면 거절합니다.</p>
    <ul className="items">{list.map(({ a, ok, cost, cut, lift }) => <li key={a.id}><label className="row"><input type="radio" name="partner" checked={id === a.id} disabled={!ok} onChange={() => setId(a.id)} /><span className="grow"><b>{a.name}</b><span className="sub small"> 명성 {a.reputation.toFixed(0)}</span><br /><span className="sub small">{ok ? `계약금 ${won(cost)}, 수수료 배분 ${cut}%, 관심도 +${lift}` : '우리 회사가 더 성장해야 응합니다'}</span></span></label></li>)}</ul></div>
    <div className="dfoot"><button className="btn" onClick={onClose}>취소</button><button className="btn pri" disabled={!x?.ok || g.agency.ap < 2 || g.agency.cash < x.cost} onClick={() => { act((s) => signPartner(s, id!)); onClose(); }}>{x ? `${won(x.cost)} 내고 제휴` : '제휴'}, 활동력 2</button></div></Modal>;
}
