import { useState } from 'react';
import type { ClubOffer, Negotiation } from '../engine/types';
import { MIN_SALARY } from '../engine/data/config';
import { teamName } from '../engine/data/teams';
import { clients, fmtDate, fmtShort, josa, tidy, won } from '../engine/util';
import { feeOf } from '../engine/finance';
import { leagueOf } from '../engine/data/overseas';
import { activeNeg, annual, availableKind, consent, counter, openNegotiation, reopenTalks, signDeal, totalOf, validateTerms, wantOf, type Terms } from '../engine/negotiation';
import { Confirm, Empty, Panel, PLink, Team, type Ask } from './parts';
import { act, useGame } from './store';

export function Nego() {
  const g = useGame();
  const [ask, setAsk] = useState<Ask | null>(null);
  const ready = clients(g).filter((p) => !activeNeg(g, p.id) && availableKind(g, p));
  const live = g.negotiations.filter((n) => n.status === '진행');
  const [pick, setPick] = useState<string | null>(null);
  const cur = live.find((n) => n.id === pick) ?? live[0];
  const past = g.negotiations.filter((n) => n.status === '타결').slice(0, 10);
  return (
    <div className="page">
      {!!ready.length && (
        <Panel title="협상을 시작할 수 있는 선수" flush>
          <ul className="items">{ready.map((p) => (
            <li key={p.id} className="row"><span className="grow"><PLink p={p} /> <span className="sub">{p.pos} · {teamName(p.teamId ?? p.draft?.teamId)}</span></span><span className="tag gold">{availableKind(g, p)!.kind}</span>
              <button className="btn sm pri" onClick={() => { const r = act((s) => openNegotiation(s, p.id)); if (r && typeof r !== 'string') setPick(r.id); }}>협상 시작</button></li>
          ))}</ul>
        </Panel>
      )}
      <div className="two">
        {cur ? <Detail key={cur.id} n={cur} ask={setAsk} /> : (
          <Panel title="진행 중인 협상"><p className="sub">진행 중인 협상이 없습니다. 연봉 협상은 12월부터 1월 말까지, 신인 계약은 9월 드래프트 이후, FA는 11월에 열립니다. 계약 마지막 해인 1군 3시즌 이상 선수는 2~10월에 다년 계약을 논의할 수 있습니다. 1군 7시즌을 채운 선수는 11월 10일부터 12월 15일까지 선수 화면의 관리 탭에서 해외 포스팅을 신청할 수 있습니다. 무소속 선수는 언제든 새 구단을 찾을 수 있습니다.</p></Panel>
        )}
        <div className="stack">
          {live.length > 0 && <Panel title={`진행 중 ${live.length}건`} flush><ul className="items">{live.map((n) => (
            <li key={n.id} className="row"><span className="grow b">{g.players[n.playerId].name}</span><span className="tag">{n.kind}</span><span className="sub small">제안 {n.offers.length}</span><button className="btn sm" disabled={n.id === cur?.id} onClick={() => setPick(n.id)}>{n.id === cur?.id ? '보는 중' : '보기'}</button></li>
          ))}</ul></Panel>}
          <Panel title="최근 체결" flush>{past.length ? <ul className="items">{past.map((n) => { const p = g.players[n.playerId]; return <li key={n.id}><div className="hd">{p ? <PLink p={p} /> : <span>-</span>}<span className="tag">{n.kind}</span></div><div className="sub small">{n.log[0]?.date && fmtShort(n.log[0].date)} {n.log[0]?.text}</div></li>; })}</ul> : <Empty>아직 체결한 계약이 없습니다.</Empty>}</Panel>
        </div>
      </div>
      <Confirm ask={ask} onClose={() => setAsk(null)} />
    </div>
  );
}

const desc = (n: Negotiation, o: Terms) => (n.kind === '신인' ? `계약금 ${won(o.bonus)}, 연봉 ${won(o.salary)}` : `${o.years}년, 연봉 ${won(o.salary)}${o.bonus ? `, 계약금 ${won(o.bonus)}` : ''}${o.incentive ? `, 인센티브 연 ${won(o.incentive)}` : ''}`);

function Detail({ n, ask }: { n: Negotiation; ask: (a: Ask) => void }) {
  const g = useGame();
  const p = g.players[n.playerId];
  const [open, setOpen] = useState<string | null>(null);
  const sel = n.offers.find((o) => o.teamId === open) ?? n.offers[0];
  return (
    <div className="stack">
      <Panel title={`${p.name} ${n.kind} 협상`} extra={<span className="sub small">{n.deadline ? `마감 ${fmtDate(n.deadline)}` : '기한 없음'}</span>}>
        <div className="row" style={{ gap: 28 }}>
          <div><div className="sub small">선수 희망 (연평균{sel && leagueOf(sel.teamId) ? ', 해외' : ''})</div><b className="num gold">{won(sel ? wantOf(n, sel.teamId) : n.want)}</b></div>
          <div><div className="sub small">희망 기간</div><b>{n.wantYears}년</b></div>
          <div><div className="sub small">현재 연봉</div><b className="num">{p.contract ? won(p.contract.salary) : '-'}</b></div>
          <div><div className="sub small">신뢰도</div><b className="num">{Math.round(p.trust)}</b></div>
          <PLink p={p} />
        </div>
      </Panel>
      <Panel title="구단 제안" flush>
        {n.offers.length ? <div className="scroll"><table>
          <thead><tr><th>구단</th><th className="hm">관심도</th><th>조건</th><th className="r">연평균</th><th>선수 반응</th><th /></tr></thead>
          <tbody>{n.offers.map((o) => { const c = consent(g, n, o); return (
            <tr key={o.teamId} className={o === sel && n.offers.length > 1 ? 'me' : ''}>
              <td><Team id={o.teamId} />{leagueOf(o.teamId) && <div className="sub small">{leagueOf(o.teamId)!.name}</div>}{o.final && <div className="tag gold">최종안</div>}{o.agreed && !o.final && <div className="tag good">합의</div>}</td>
              <td className="hm num">{o.interest}</td><td>{desc(n, o)}{n.kind === 'FA' || n.kind === '입단' || n.kind === '해외' ? <div className="sub small">{fmtShort(o.expires)}까지 유효</div> : null}</td>
              <td className="r b">{won(annual(o))}</td><td><span className={c.ok ? 'good' : 'bad'}>{c.label}</span></td>
              <td className="r">{n.offers.length > 1 && <button className="btn sm" onClick={() => setOpen(o.teamId)}>{o === sel ? '선택됨' : '협상'}</button>}</td>
            </tr>); })}</tbody></table></div> : <Empty>아직 제안한 구단이 없습니다. 날짜를 진행하면 관심 구단이 나타날 수 있습니다.</Empty>}
      </Panel>
      {sel && <Counter key={`${sel.teamId}:${annual(sel)}:${sel.years}`} n={n} o={sel} ask={ask} />}
      <Panel title="협상 기록" flush><ul className="items">{n.log.slice(0, 12).map((l, i) => <li key={i}><span className="sub num small">{fmtShort(l.date)}</span> {l.text}</li>)}</ul></Panel>
    </div>
  );
}

function Counter({ n, o, ask }: { n: Negotiation; o: ClubOffer; ask: (a: Ask) => void }) {
  const g = useGame();
  const p = g.players[n.playerId];
  const base = (): Terms => ({ salary: o.salary, years: o.years, bonus: o.bonus, incentive: o.incentive });
  const [t, setT] = useState<Terms>(base);
  const c = consent(g, n, o);
  const hasBonus = n.kind !== '연봉' && n.kind !== '입단';
  const err = validateTerms(n, o, t);
  const send = (x: Terms) => { act((s) => counter(s, n.id, o.teamId, x)); };
  // 현재 제안을 기준으로 비율을 올려 바로 제시한다
  const scaled = (k: number): Terms => ({
    salary: n.kind === '신인' ? MIN_SALARY : Math.max(MIN_SALARY, tidy(o.salary * k)), years: o.years,
    bonus: hasBonus ? tidy(o.bonus * k) : 0, incentive: o.incentive,
  });
  const num = (k: keyof Terms, label: string, dis = false) => (
    <label className="field"><span>{label}</span><input type="number" inputMode="numeric" min={0} step={k === 'years' ? 1 : 100} disabled={dis || o.final} value={Number.isNaN(t[k]) ? '' : t[k]} onChange={(e) => setT({ ...t, [k]: e.target.value === '' ? NaN : Number(e.target.value) })} /></label>
  );
  const same = t.salary === o.salary && t.years === o.years && t.bonus === o.bonus && t.incentive === o.incentive;
  return (
    <Panel title={`${josa(teamName(o.teamId), '과/와')}의 협상`} extra={<span className="sub small">{o.final ? '구단 최종안' : `남은 협상 여지 ${'●'.repeat(Math.max(0, o.patience))}`}</span>}>
      <div className="stack">
        {!o.final && <>
          <div className="row"><span className="sub">빠른 제시</span>{([[1.08, '8% 인상'], [1.15, '15% 인상'], [1.25, '25% 인상']] as const).map(([k, l]) => <button key={k} className="btn sm" onClick={() => send(scaled(k))}>{l}</button>)}</div>
          <div className="filters">
            {num('salary', '연봉 (만원)', n.kind === '신인')}
            <label className="field"><span>기간</span><select disabled={o.maxYears === 1} value={t.years} onChange={(e) => setT({ ...t, years: Number(e.target.value) })}>{Array.from({ length: o.maxYears }, (_, i) => <option key={i} value={i + 1}>{i + 1}년</option>)}</select></label>
            {hasBonus && num('bonus', '계약금 총액 (만원)')}
            {n.kind !== '신인' && num('incentive', '인센티브 (만원/년)')}
            <button className="btn" disabled={!!err || same} onClick={() => send(t)}>이 조건 제시</button>
          </div>
          {err ? <p className="bad small">{err}</p> : <p className="sub small">제시 조건의 연평균은 {won(annual(t))}입니다. 인센티브는 출전 기준을 채운 해에만 지급되므로 절반만 반영됩니다. 무리한 요구는 협상 여지를 빨리 소진시킵니다.</p>}
        </>}
        <div className="row" style={{ borderTop: '1px solid var(--line)', paddingTop: 12 }}>
          <div className="grow"><b>{desc(n, o)}</b><div className="small">선수 반응: <span className={c.ok ? 'good' : 'bad'}>{c.label}</span> <span className="sub">({c.reasons.join(', ')})</span></div></div>
          {o.final && !c.ok && <button className="btn" disabled={g.agency.ap < 1 || !!g.done[`reopen:${n.id}:${o.teamId}`]} onClick={() => act((s) => reopenTalks(s, n.id, o.teamId))}>재협상 요청 · 활동력 1</button>}
          <button className="btn pri" disabled={!c.ok} onClick={() => ask({
            title: `${p.name} 계약을 체결할까요?`, yes: '계약 체결', run: () => { act((s) => signDeal(s, n.id, o.teamId)); },
            body: <dl className="kv"><dt>구단</dt><dd>{teamName(o.teamId)}{leagueOf(o.teamId) ? ` (${leagueOf(o.teamId)!.country})` : ''}</dd><dt>기간</dt><dd>{n.startYear}~{n.startYear + o.years - 1}년</dd><dt>연봉</dt><dd>{won(o.salary)}</dd>{o.bonus > 0 && <><dt>계약금</dt><dd>{won(o.bonus)}</dd></>}{o.incentive > 0 && <><dt>인센티브</dt><dd>연 {won(o.incentive)}</dd></>}<dt>총액</dt><dd className="b">{won(totalOf(o))}</dd><dt>즉시 받을 수수료</dt><dd className="gold">{won(feeOf(o.bonus, p.agent!.fee))}</dd><dt>연간 연봉 수수료</dt><dd className="gold">{won(feeOf(o.salary, p.agent!.fee))}</dd>{leagueOf(o.teamId) && n.kind === '해외' && <><dt>원소속구단 포스팅 비용</dt><dd>{won(tidy(totalOf(o) * leagueOf(o.teamId)!.postingFee))} <span className="sub small">해외 구단 부담</span></dd></>}</dl>,
          })}>{c.ok ? '이 제안으로 체결' : '선수가 동의하지 않음'}</button>
        </div>
      </div>
    </Panel>
  );
}
