/** 계약 분쟁 상세와 연봉 조정 */
import { useState, type ReactNode } from 'react';
import type { Dispute, Negotiation } from '../engine/types';
import { actCase, CASES, CASE, caseActs, caseOdds, dropCase, settleCase } from '../engine/cases';
import { ARB, arbAsks, arbBlock, arbCase, ARB_NOTE, arbOpen, dropArb, fileArb } from '../engine/arb';
import { diffDays, fmtDate, fmtShort, won } from '../engine/util';
import { Confirm, type Ask } from './parts';
import { casePic } from '../engine/data/visuals';
import { outlookOf } from '../engine/work';
import { SceneBanner } from './Art';
import { Due, People, Steps } from './Desk';
import { act, useGame } from './store';

const STEPS = ['기록 확인', '선수 면담', '공식 답변', '합의안', '중재·조정', '결과 확정'];
const stepOf = (c: Dispute) => (c.end || c.st === '결정 도착' ? 5 : c.st === '중재 중' ? 4 : c.st === '합의안 도착' ? 3 : c.st === '답변 대기' || c.met ? 2 : c.chk ? 1 : 0);
export function CaseDetail({ c }: { c: Dispute }) {
  const g = useGame(), p = g.players[c.pid], D = CASES[c.k], [ask, setAsk] = useState<Ask | null>(null), at = stepOf(c), pct = c.st === '결정 도착' ? c.dec : c.off, v = Math.round(c.amt * (pct ?? 0));
  const kv: [string, ReactNode][] = [['상대', c.who], ['발생일', fmtDate(c.d)], ['처리 기한', c.end ? '종료' : c.st === '결정 도착' ? '없음' : `${fmtDate(c.due)} (${Math.max(0, diffDays(g.date, c.due))}일 남음)`], [D.us ? '요구 금액' : '상대가 요구한 금액', c.amt ? won(c.amt) : '없음'], ['예상 기간', D.days], ['예상 비용', D.us || c.k === 'ad' ? `중재하면 ${won(CASE.cost)}` : '없음'], ['전망', c.end ? '-' : outlookOf(caseOdds(g, c))]];
  const effect = c.k === 'late' ? `구단이 연봉 ${won(c.amt)}을 지급하고 우리 수수료 ${won(c.fee!)}이 들어옵니다.` : c.k === 'fee' ? `우리 회사가 ${won(v)}을 선수에게 돌려줍니다.` : c.k === 'ad' ? `선수가 ${won(v)}을 부담합니다. 우리 회사의 비용은 없습니다.` : c.k === 'read' ? '해석 기준만 문서로 남기며 계약 금액은 바뀌지 않습니다.' : `선수가 ${won(v)}을 받고, 그 ${c.pct}%가 우리 수수료로 들어옵니다.`;
  return <article className="stack">
    <SceneBanner pic={casePic(c)}><span className="nmeta"><span className="tag">계약 분쟁</span><Due g={g} to={c.end || c.st === '결정 도착' ? null : c.due} /></span><h3>{D.name}</h3><p className="small">{c.end ? c.res : c.st}</p></SceneBanner>
    <People p={p} team={c.tid} />
    <p>{c.txt}</p>
    <p><span className="sub">관련 조항 </span><b>{D.clause}</b></p>
    <dl className="wk-kv">{kv.map(([k, x]) => <div key={k}><dt>{k}</dt><dd>{x}</dd></div>)}</dl>
    <Steps list={STEPS} at={at} end={!!c.end} />
    {c.end ? <p className="mdone"><b>{c.res}</b><span className="sub small">{fmtDate(c.end)}</span><span>{c.out}</span></p> : <>
      {(c.st === '답변 대기' || c.st === '중재 중') && <p>{fmtShort(c.ans!)}쯤 {c.st === '중재 중' ? '중재 결정이' : '답이'} 옵니다. 날짜를 진행하면 그날 알려 드립니다.</p>}
      {pct !== undefined && c.st !== '중재 중' && <div className="offer"><b>{c.st === '결정 도착' ? '중재 결정' : '합의안'}: {c.k === 'read' ? (pct >= 0.5 ? '선수에게 유리한 해석' : '기존 문구 유지') : won(v)}</b><span className="small">{effect}</span>
        <div className="row"><button className="btn pri" onClick={() => setAsk({ title: c.st === '결정 도착' ? '결정을 확정할까요?' : '합의안을 받아들일까요?', body: `${effect} 확정하면 되돌릴 수 없습니다.`, yes: '최종 승인', run: () => act((s) => settleCase(s, c.id)) })}>{c.st === '결정 도착' ? '결과 확정' : '합의하기'}</button></div></div>}
      <div className="asks">{caseActs(g, c).map((a) => <button key={a.id} className={a.primary ? 'on' : ''} disabled={!!a.block} onClick={() => act((s) => actCase(s, c.id, a.id))}><b>{a.label}</b><span className="sub small">{a.block ?? a.hint}</span></button>)}
        {c.st !== '중재 중' && c.st !== '결정 도착' && <button onClick={() => setAsk({ title: D.us ? '요구를 거둘까요?' : '요구를 받아들이지 않을까요?', body: D.us ? '기존 계약대로 진행하고 분쟁을 끝냅니다. 선수가 조금 서운해할 수 있습니다.' : '기존 계약대로 진행하고 분쟁을 끝냅니다. 돈은 움직이지 않습니다.', yes: '분쟁 종료', danger: true, run: () => act((s) => dropCase(s, c.id)) })}><b>종료</b><span className="sub small">{D.us ? '신청을 거두고' : '요구를 거절하고'} 기존 계약을 유지합니다</span></button>}</div></>}
    <details><summary>진행 기록</summary><ul className="items">{c.log.map((l, i) => <li key={i} className="small" style={{ paddingInline: 0 }}><span className="sub num">{fmtShort(l.d)}</span> {l.t}</li>)}</ul></details>
    <Confirm ask={ask} onClose={() => setAsk(null)} />
  </article>;
}

/** 연봉 협상 화면의 조정 신청 */
export function Arbitration({ n }: { n: Negotiation }) {
  const g = useGame(), p = g.players[n.playerId], [ask, setAsk] = useState<Ask | null>(null), A = n.arb, block = arbBlock(g, n), o = n.offers[0];
  if (A) return <div className="stack arb"><h3>연봉 조정</h3><p>{A.res === '조정 결정' ? `위원회가 ${A.win ? '선수' : '구단'} 측 금액을 골랐습니다. 연봉 ${won(o.salary)}이며, 최종 승인하면 계약됩니다.` : A.res ? `조정 결과: ${A.res}` : `우리는 ${won(A.ask)}, 구단은 ${won(A.club)}을 냈습니다. ${fmtShort(A.ans)}에 결정이 나옵니다. 그 전에 지금 제안으로 합의할 수도 있습니다.`}</p>{arbOpen(n) && <div className="row"><button className="btn sm" onClick={() => act((s) => dropArb(s, n.id))}>신청 철회</button></div>}</div>;
  const C = arbCase(g, p);
  return <details className="arb"><summary>연봉 조정 신청 {block && <span className="sub small">{block}</span>}</summary><div className="stack" style={{ paddingTop: 8 }}>
    <p className="sub small">{ARB_NOTE}</p>
    <dl className="kv">{C.list.map((x) => <div key={x.k} style={{ display: 'contents' }}><dt>{x.k}</dt><dd>{x.v} <span className={`small ${x.w > 0 ? 'good' : x.w < 0 ? 'bad' : 'sub'}`}>{x.w > 0 ? '선수에게 유리' : x.w < 0 ? '구단에 유리' : '중립'}</span></dd></div>)}<dt>대리인 의견</dt><dd>자료로 본 알맞은 연봉은 {won(Math.round(C.fair / 100) * 100)} 안팎</dd><dt>구단 의견</dt><dd>연봉 {won(o.salary)}</dd></dl>
    <div className="pushes">{arbAsks(g, n).map((x) => <button key={x.id} type="button" className="push" disabled={!!block} onClick={() => setAsk({ title: '연봉 조정을 신청할까요?', body: `우리 금액 ${won(x.v)}, 구단 금액 ${won(o.salary)}. 신청 비용은 ${won(ARB.KPB!.cost)}이고 활동력 1을 씁니다. 결정된 뒤에도 최종 승인은 직접 합니다.`, yes: '신청', run: () => act((s) => fileArb(s, n.id, x.id)) })}><b>{x.label}</b><span>연봉 {won(x.v)}</span><span className="gold small">받아들여질 가능성 {Math.round(x.odds * 100)}%</span></button>)}</div>
    <Confirm ask={ask} onClose={() => setAsk(null)} /></div></details>;
}
