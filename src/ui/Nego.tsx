/** 계약 협상: ① 조건 확인 → ② 제안 또는 협상 → ③ 최종 승인. 마지막 버튼을 누르기 전에는 계약되지 않는다. */
import { useState } from 'react';
import type { ClubOffer, Negotiation, Player } from '../engine/types';
import { advance } from '../engine/advance';
import { teamName } from '../engine/data/teams';
import { clients, fmtDate, fmtShort, tidy, won } from '../engine/util';
import { feeOf } from '../engine/finance';
import { leagueOf } from '../engine/data/overseas';
import { activeNeg, annual, availableKind, bargain, consent, openNegotiation, openMarket, preference, PUSH, pushOdds, pushTerms, rejectOffer, roleOf, signDeal, unsignedFa, walkRisk, totalOf, wantOf, type Push, type Terms } from '../engine/negotiation';
import { Confirm, Empty, Panel, PLink, Team, type Ask } from './parts';
import { clubNeeds, needsOf } from '../engine/needs';
import { NeedList } from './Needs';
import { Portrait } from './Portrait';
import { act, useGame } from './store';

export function Nego() {
  const g = useGame();
  const ready = clients(g).filter((p) => !activeNeg(g, p.id) && availableKind(g, p));
  const live = g.negotiations.filter((n) => n.status === '진행').sort((a, b) => ((a.deadline ?? '9') < (b.deadline ?? '9') ? -1 : 1));
  const [pick, setPick] = useState<string | null>(null);
  const cur = live.find((n) => n.id === pick) ?? live[0];
  const past = g.negotiations.filter((n) => n.status === '타결').slice(0, 10);
  return (
    <div className="page"><div className={cur && openMarket(cur) ? 'stack' : 'two'}>
      {cur ? <Deal key={cur.id} n={cur} /> : (
        <Panel title="진행 중인 협상"><p>지금은 진행 중인 협상이 없습니다. 협상할 때가 되면 구단의 제안이 자동으로 도착하고 알려 드립니다.</p>
          <dl className="kv when"><dt>연봉 협상</dt><dd>12월 1일 ~ 1월 31일</dd><dt>신인 입단 계약</dt><dd>9월 드래프트 ~ 10월 31일</dd><dt>FA 계약</dt><dd>11월 8일부터</dd><dt>해외 진출</dt><dd>11월 10일 ~ 12월 15일 (1군 7시즌)</dd></dl></Panel>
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
  const o = n.offers.find((x) => x.teamId === open);
  // 보던 제안이 만료되거나 구단이 철회하면 처음 단계로 돌아간다
  const at = o ? step : 0;
  return (
    <section className="panel deal">
      <header><div className="row"><Portrait p={p} size={44} /><div><h2>{p.name} {n.kind} 계약</h2><span className="sub small">{n.deadline ? `마감 ${fmtDate(n.deadline)}` : unsignedFa(g, p) ? '미계약 FA. 시즌 중에도 계약할 수 있습니다' : '기한 없음'}</span></div></div><PLink p={p} label="선수 정보" /></header>
      <ol className="dsteps">{STEPS.map((t, i) => <li key={t} aria-current={i === at ? 'step' : undefined} data-done={i < at}><b>{i + 1}</b>{t}</li>)}</ol>
      {at === 0 && n.kind !== '신인' && !!needsOf(g, p).length && <div className="body needbox"><h3>요구 조건</h3><NeedList p={p} list={needsOf(g, p)} /></div>}
      {at === 0 && (openMarket(n) ? <Bids n={n} pick={(id) => { setOpen(id); setStep(1); }} /> : <Offers n={n} pick={(id) => { setOpen(id); setStep(1); }} />)}
      {at === 1 && o && <Bargain n={n} o={o} back={() => setStep(0)} next={() => setStep(2)} />}
      {at === 2 && o && <Final n={n} o={o} back={() => setStep(1)} />}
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
            <td className="r"><button className="btn sm pri" onClick={() => pick(o.teamId)}>선택</button></td></tr>); })}</tbody></table>
        : <Empty>아직 제안한 구단이 없습니다. 날짜를 진행하면 관심 구단의 제안이 도착하고, 그때 진행이 멈춥니다.</Empty>}
    </>
  );
}

/** 계약 기간 동안 받을 것으로 예상되는 수수료. 인센티브는 달성해야 받으므로 넣지 않는다 */
const feeAll = (p: Player, o: ClubOffer) => feeOf(o.bonus, p.agent!.fee) + feeOf(o.salary, p.agent!.fee) * o.years;
/** 여러 구단의 제안을 한 화면에서 비교한다. PC는 표, 모바일은 카드 */
function Bids({ n, pick }: { n: Negotiation; pick: (teamId: string) => void }) {
  const g = useGame(), p = g.players[n.playerId], [ask, setAsk] = useState<Ask | null>(null);
  const list = [...n.offers].sort((a, b) => totalOf(b) - totalOf(a));
  const sure = (o: ClubOffer) => o.salary * o.years + o.bonus, best = (f: (o: ClubOffer) => number) => Math.max(...list.map(f));
  const top = { salary: best((o) => o.salary), bonus: best((o) => o.bonus), sure: best(sure), total: best(totalOf), fee: best((o) => feeAll(p, o)) };
  const Cell = ({ name, v, hi }: { name: string; v: string; hi?: boolean }) => <td className={`r${hi && list.length > 1 ? ' gold b' : ''}`} data-l={name}>{v.replace(/ 원$/, '')}</td>;
  return (
    <>
      <div className="body facts">
        <div><span className="sub small">선수 희망 연평균</span><b className="num gold">{won(n.want)}</b></div>
        <div><span className="sub small">희망 기간</span><b>{n.wantYears}년</b></div>
        <div><span className="sub small">제안한 구단</span><b>{list.length}곳</b></div>
        <div><span className="sub small">신뢰도</span><b className="num">{Math.round(p.trust)}</b></div>
      </div>
      {list.length ? <div className="scroll"><table className="bids"><thead><tr><th>구단</th><th className="r">기간</th><th className="r">연봉</th><th className="r">계약금</th><th className="r">인센티브(연)</th><th className="r">보장 금액</th><th className="r">최대 총액</th><th>예상 역할</th><th>선호도</th><th>선수 반응</th><th className="r">예상 수수료</th><th /></tr></thead>
        <tbody>{list.map((o) => { const c = consent(g, n, o), L = leagueOf(o.teamId), like = preference(g, p, o.teamId); return (
          <tr key={o.teamId}><td className="club"><Team id={o.teamId} /><div className="sub small">{L ? `${L.name}, ` : ''}{fmtShort(o.expires)}까지{o.agreed ? ', 요구 수용' : o.final ? ', 최종안' : ''}</div></td>
            <Cell name="기간" v={`${o.years}년`} /><Cell name="연봉" v={won(o.salary)} hi={o.salary === top.salary} /><Cell name="계약금" v={o.bonus ? won(o.bonus) : '없음'} hi={!!o.bonus && o.bonus === top.bonus} /><Cell name="인센티브(연)" v={o.incentive ? won(o.incentive) : '없음'} />
            <Cell name="보장 금액" v={won(sure(o))} hi={sure(o) === top.sure} /><Cell name="최대 총액" v={won(totalOf(o))} hi={totalOf(o) === top.total} />
            <td data-l="예상 역할">{L ? '현지 경쟁' : roleOf(g, p, o.teamId)}</td><td data-l="선호도"><span className={like === '낮음' ? 'bad' : like === '보통' ? '' : 'good'}>{like}</span></td><td data-l="선수 반응"><span className={c.ok ? 'good' : 'bad'} title={c.reasons.join(', ')}>{c.label}</span></td>
            <Cell name="예상 수수료" v={won(feeAll(p, o))} hi={feeAll(p, o) === top.fee} />
            <td className="acts"><button className="btn sm pri" onClick={() => pick(o.teamId)}>협상·계약</button><button className="btn sm" onClick={() => setAsk({ title: `${teamName(o.teamId)}의 제안을 거절할까요?`, body: '이번 협상에서는 다시 제안하지 않습니다. 다른 구단과의 협상은 계속됩니다.', yes: '거절', danger: true, run: () => act((s) => rejectOffer(s, n.id, o.teamId)) })}>거절</button></td></tr>); })}</tbody></table></div>
        : <Empty>아직 제안한 구단이 없습니다. 날짜를 진행하면 관심 구단의 제안이 도착하고, 그때 진행이 멈춥니다.</Empty>}
      <div className="dfoot wait"><span className="sub small grow">기다리면 새 구단이 나서거나 조건이 오를 수 있지만, 제안이 만료되거나 구단이 물러날 수도 있습니다. 예상 역할은 구단의 계획이며 출전을 보장하지 않습니다.</span><button className="btn" onClick={() => act((s) => { const r = advance(s, 'week'); return { ok: r.days > 0, msg: r.msg }; })}>일주일 진행하며 기다리기</button></div>
      <Confirm ask={ask} onClose={() => setAsk(null)} />
    </>
  );
}

function Bargain({ n, o, back, next }: { n: Negotiation; o: ClubOffer; back: () => void; next: () => void }) {
  const g = useGame(), p = g.players[n.playerId];
  const c = consent(g, n, o);
  return (
    <>
      <div className="body stack">
        <div className="offer"><Team id={o.teamId} /><b>{desc(n, o)}</b><span className="small">선수 반응: <span className={c.ok ? 'good' : 'bad'}>{c.label}</span> <span className="sub">({c.reasons.join(', ')})</span></span></div>
        {clubNeeds(g, p, n, o).some((x) => x.ok !== null) && <div><NeedList p={p} list={clubNeeds(g, p, n, o).filter((x) => x.ok !== null)} /><p className="sub small">출전 기회와 주전 자리는 구단의 현재 계획입니다. 계약으로 보장하지 않습니다.</p></div>}
        {o.final ? <p className="sub">{o.agreed ? '구단이 우리 조건을 받아들였습니다.' : '구단이 이 조건을 최종안으로 확정했습니다.'}{!c.ok && (n.deadline ? ' 선수가 아직 망설이고 있습니다. 마감이 가까워지면 마음이 바뀔 수 있습니다.' : ' 선수가 받아들이지 않습니다. 다른 구단의 제안을 살펴보세요.')}</p> : <>
          <p>더 좋은 조건을 한 번 요구할 수 있습니다. 거절당하면 지금 제안이 최종안이 됩니다.{openMarket(n) && ' 무리하게 요구하면 구단이 제안을 거둬들일 수 있습니다.'} 선수 희망은 연평균 {won(wantOf(n, o.teamId))}입니다.</p>
          <div className="pushes">{(Object.keys(PUSH) as Push[]).map((k) => { const t = pushTerms(n, o, k); return (
            <button key={k} className="push" onClick={() => act((s) => bargain(s, n.id, o.teamId, k))}><b>{PUSH[k].label}</b><span>{desc(n, t)}</span><span className="gold small">수락 확률 {Math.round(pushOdds(o, t) * 100)}%</span>{walkRisk(n, k) > 0 && <span className="bad small">철회 위험 {Math.round((1 - pushOdds(o, t)) * walkRisk(n, k) * 100)}%</span>}</button>); })}</div></>}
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
        {o.incentive > 0 && <><dt>보장 금액</dt><dd>{won(o.salary * o.years + o.bonus)}</dd></>}<dt>{o.incentive > 0 ? '최대 총액' : '총액'}</dt><dd className="b">{won(totalOf(o))}</dd>
        <dt>에이전트 수수료율</dt><dd>{p.agent!.fee}%</dd>
        {o.bonus > 0 && <><dt>바로 받을 수수료</dt><dd className="gold b">{won(feeOf(o.bonus, p.agent!.fee))}</dd></>}
        <dt>해마다 받을 수수료</dt><dd className="gold b">{won(feeOf(o.salary, p.agent!.fee))}</dd>
        {L && n.kind === '해외' && <><dt>포스팅 비용</dt><dd>{won(tidy(totalOf(o) * L.postingFee))} <span className="sub small">해외 구단 부담</span></dd></>}
      </dl></div>
      <div className="dfoot"><button className="btn" onClick={back}>이전</button><button className="btn pri" disabled={!c.ok} onClick={() => act((s) => signDeal(s, n.id, o.teamId))}>최종 승인, 계약 체결</button></div>
    </>
  );
}
