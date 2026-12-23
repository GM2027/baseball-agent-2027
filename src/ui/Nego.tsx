/** 계약 협상: ① 조건 확인 → ② 제안 또는 협상 → ③ 최종 승인. 마지막 버튼을 누르기 전에는 계약되지 않는다. */
import { useState } from 'react';
import type { ClubOffer, Negotiation } from '../engine/types';
import { teamName } from '../engine/data/teams';
import { clients, fmtDate, fmtShort, tidy, won } from '../engine/util';
import { feeOf } from '../engine/finance';
import { leagueOf } from '../engine/data/overseas';
import { features } from '../engine/features';
import { activeNeg, annual, availableKind, bargain, consent, openNegotiation, PUSH, pushOdds, pushTerms, signDeal, totalOf, wantOf, type Push, type Terms } from '../engine/negotiation';
import { Empty, Panel, PLink, Team } from './parts';
import { Portrait } from './Portrait';
import { act, openShop, useGame } from './store';

export function Nego() {
  const g = useGame();
  const ready = clients(g).filter((p) => !activeNeg(g, p.id) && availableKind(g, p));
  const live = g.negotiations.filter((n) => n.status === '진행').sort((a, b) => ((a.deadline ?? '9') < (b.deadline ?? '9') ? -1 : 1));
  const [pick, setPick] = useState<string | null>(null);
  const cur = live.find((n) => n.id === pick) ?? live[0];
  const past = g.negotiations.filter((n) => n.status === '타결').slice(0, 10);
  return (
    <div className="page"><div className="two">
      {cur ? <Deal key={cur.id} n={cur} /> : (
        <Panel title="진행 중인 협상"><p>지금은 진행 중인 협상이 없습니다. 협상할 때가 되면 구단의 제안이 자동으로 도착하고 알려 드립니다.</p>
          <dl className="kv when"><dt>연봉 협상</dt><dd>12월 1일 ~ 1월 31일</dd><dt>신인 입단 계약</dt><dd>9월 드래프트 ~ 10월 31일</dd><dt>FA 계약</dt><dd>11월 8일부터</dd><dt>해외 진출</dt><dd>{features.global ? '11월 10일 ~ 12월 15일 (1군 7시즌)' : 'GLOBAL BASEBALL 필요'}</dd></dl></Panel>
      )}
      <div className="stack">
        {live.length > 1 && <Panel title={`진행 중 ${live.length}건`} flush><ul className="items">{live.map((n) => (
          <li key={n.id} className="row"><span className="grow b">{g.players[n.playerId].name}</span><span className="tag">{n.kind}</span><span className="sub small nw">{n.deadline ? `${fmtShort(n.deadline)}까지` : `제안 ${n.offers.length}`}</span><button className="btn sm" disabled={n.id === cur?.id} onClick={() => setPick(n.id)}>{n.id === cur?.id ? '보는 중' : '보기'}</button></li>
        ))}</ul></Panel>}
        {!!ready.length && <Panel title="협상을 시작할 수 있는 선수" flush><ul className="items">{ready.map((p) => (
          <li key={p.id} className="row"><span className="grow"><PLink p={p} /> <span className="sub">{p.pos}</span></span><span className="tag gold">{availableKind(g, p)!.kind}</span>
            <button className="btn sm pri" onClick={() => { const r = act((s) => openNegotiation(s, p.id)); if (r && typeof r !== 'string') setPick(r.id); }}>제안 받기</button></li>
        ))}</ul></Panel>}
        <Panel title="최근 체결" flush>{past.length ? <ul className="items">{past.map((n) => { const p = g.players[n.playerId]; return <li key={n.id}><div className="hd">{p ? <PLink p={p} /> : <span>-</span>}<span className="tag">{n.kind}</span></div><div className="sub small">{n.log[0]?.date && fmtShort(n.log[0].date)} {n.log[0]?.text}</div></li>; })}</ul> : <Empty>아직 체결한 계약이 없습니다.</Empty>}</Panel>
      </div>
    </div></div>
  );
}

const desc = (n: Negotiation, o: Terms) => (n.kind === '신인' ? `계약금 ${won(o.bonus)}, 연봉 ${won(o.salary)}` : `${o.years}년, 연봉 ${won(o.salary)}${o.bonus ? `, 계약금 ${won(o.bonus)}` : ''}${o.incentive ? `, 인센티브 연 ${won(o.incentive)}` : ''}`);
const STEPS = ['조건 확인', '제안 또는 협상', '최종 승인'];

function Deal({ n }: { n: Negotiation }) {
  const g = useGame();
  const p = g.players[n.playerId];
  const [open, setOpen] = useState<string | null>(null);
  const [step, setStep] = useState(0);
  const o = n.offers.find((x) => x.teamId === open) ?? n.offers[0];
  // 보던 제안이 만료되면 처음 단계로 돌아간다
  const at = o ? step : 0;
  return (
    <section className="panel deal">
      <header><div className="row"><Portrait p={p} size={44} /><div><h2>{p.name} {n.kind} 계약</h2><span className="sub small">{n.deadline ? `마감 ${fmtDate(n.deadline)}` : '기한 없음'}</span></div></div><PLink p={p} label="선수 정보" /></header>
      <ol className="dsteps">{STEPS.map((t, i) => <li key={t} aria-current={i === at ? 'step' : undefined} data-done={i < at}><b>{i + 1}</b>{t}</li>)}</ol>
      {at === 0 && <Offers n={n} pick={(id) => { setOpen(id); setStep(1); }} />}
      {at === 1 && <Bargain n={n} o={o} back={() => setStep(0)} next={() => setStep(2)} />}
      {at === 2 && <Final n={n} o={o} back={() => setStep(1)} />}
    </section>
  );
}

function Offers({ n, pick }: { n: Negotiation; pick: (teamId: string) => void }) {
  const g = useGame(), p = g.players[n.playerId];
  const list = [...n.offers].sort((a, b) => annual(b) - annual(a));
  return (
    <>
      <div className="body facts">
        <div><span className="sub small">선수 희망 연평균</span><b className="num gold">{won(n.want)}</b></div>
        <div><span className="sub small">희망 기간</span><b>{n.wantYears}년</b></div>
        <div><span className="sub small">현재 연봉</span><b className="num">{p.contract ? won(p.contract.salary) : '없음'}</b></div>
        <div><span className="sub small">신뢰도</span><b className="num">{Math.round(p.trust)}</b></div>
      </div>
      {list.length ? <table><thead><tr><th>구단</th><th>제안 조건</th><th className="r hm">연평균</th><th>선수 반응</th><th /></tr></thead>
        <tbody>{list.map((o) => { const c = consent(g, n, o); return (
          <tr key={o.teamId}><td><Team id={o.teamId} />{leagueOf(o.teamId) && <div className="sub small">{leagueOf(o.teamId)!.name}</div>}</td>
            <td>{desc(n, o)}{!n.deadline || n.kind === '해외' ? <div className="sub small">{fmtShort(o.expires)}까지</div> : null}</td>
            <td className="r b hm">{won(annual(o))}</td><td><span className={c.ok ? 'good' : 'bad'}>{c.label}</span></td>
            <td className="r">{leagueOf(o.teamId) && !features.global ? <button className="btn sm" onClick={() => openShop()}>DLC 필요</button> : <button className="btn sm pri" onClick={() => pick(o.teamId)}>선택</button>}</td></tr>); })}</tbody></table>
        : <Empty>아직 제안한 구단이 없습니다. 날짜를 진행하면 관심 구단의 제안이 도착하고, 그때 진행이 멈춥니다.</Empty>}
    </>
  );
}

function Bargain({ n, o, back, next }: { n: Negotiation; o: ClubOffer; back: () => void; next: () => void }) {
  const g = useGame();
  const c = consent(g, n, o);
  return (
    <>
      <div className="body stack">
        <div className="offer"><Team id={o.teamId} /><b>{desc(n, o)}</b><span className="small">선수 반응: <span className={c.ok ? 'good' : 'bad'}>{c.label}</span> <span className="sub">({c.reasons.join(', ')})</span></span></div>
        {o.final ? <p className="sub">{o.agreed ? '구단이 우리 조건을 받아들였습니다.' : '구단이 이 조건을 최종안으로 확정했습니다.'}{!c.ok && (n.deadline ? ' 선수가 아직 망설이고 있습니다. 마감이 가까워지면 마음이 바뀔 수 있습니다.' : ' 선수가 받아들이지 않습니다. 다른 구단의 제안을 살펴보세요.')}</p> : <>
          <p>더 좋은 조건을 한 번 요구할 수 있습니다. 거절당하면 지금 제안이 최종안이 됩니다. 선수 희망은 연평균 {won(wantOf(n, o.teamId))}입니다.</p>
          <div className="pushes">{(Object.keys(PUSH) as Push[]).map((k) => { const t = pushTerms(n, o, k); return (
            <button key={k} className="push" onClick={() => act((s) => bargain(s, n.id, o.teamId, k))}><b>{PUSH[k].label}</b><span>{desc(n, t)}</span><span className="gold small">수락 확률 {Math.round(pushOdds(o, t) * 100)}%</span></button>); })}</div></>}
      </div>
      <div className="dfoot"><button className="btn" onClick={back}>다른 제안 보기</button><button className="btn pri" disabled={!c.ok} onClick={next}>{c.ok ? '이 조건으로 진행' : '선수가 동의하지 않음'}</button></div>
    </>
  );
}

function Final({ n, o, back }: { n: Negotiation; o: ClubOffer; back: () => void }) {
  const g = useGame(), p = g.players[n.playerId], L = leagueOf(o.teamId), c = consent(g, n, o);
  return (
    <>
      <div className="body"><dl className="kv final">
        <dt>구단</dt><dd><Team id={o.teamId} /> {teamName(o.teamId)}{L ? ` (${L.country})` : ''}</dd>
        <dt>계약 기간</dt><dd>{n.startYear}~{n.startYear + o.years - 1}년 ({o.years}년)</dd><dt>연봉</dt><dd>{won(o.salary)}</dd>
        {o.bonus > 0 && <><dt>계약금</dt><dd>{won(o.bonus)}</dd></>}{o.incentive > 0 && <><dt>인센티브</dt><dd>연 {won(o.incentive)}</dd></>}
        <dt>총액</dt><dd className="b">{won(totalOf(o))}</dd>
        <dt>에이전트 수수료율</dt><dd>{p.agent!.fee}%</dd>
        {o.bonus > 0 && <><dt>바로 받을 수수료</dt><dd className="gold b">{won(feeOf(o.bonus, p.agent!.fee))}</dd></>}
        <dt>해마다 받을 수수료</dt><dd className="gold b">{won(feeOf(o.salary, p.agent!.fee))}</dd>
        {L && n.kind === '해외' && <><dt>포스팅 비용</dt><dd>{won(tidy(totalOf(o) * L.postingFee))} <span className="sub small">해외 구단 부담</span></dd></>}
      </dl></div>
      <div className="dfoot"><button className="btn" onClick={back}>이전</button><button className="btn pri" disabled={!c.ok} onClick={() => act((s) => signDeal(s, n.id, o.teamId))}>최종 승인, 계약 체결</button></div>
    </>
  );
}
