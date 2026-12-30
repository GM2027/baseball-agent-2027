/** 계약 협상: ① 조건 확인 → ② 제안 또는 협상 → ③ 최종 승인. 마지막 버튼을 누르기 전에는 계약되지 않는다. */
import { useState, type ReactNode } from 'react';
import type { ClubOffer, Negotiation, Player } from '../engine/types';
import { advance } from '../engine/advance';
import { teamName } from '../engine/data/teams';
import { ageOf, clients, fmtDate, fmtShort, incOf, won } from '../engine/util';
import { feeOf } from '../engine/finance';
import { bonusFeeOf } from '../engine/agentTerms';
import { inCurrency, leagueOf, postingFeeOf } from '../engine/data/overseas';
import { farmTitle, offerClub } from '../engine/data/farm';
import { landCause, landText } from '../engine/taste';
import { allowed, OPT_HINT, OPT_NAME, optionText, outAfter, START, startFor, PERF_RULE, PLAY_RULE, termBlock, termYears, withPlan, type Extra, type Plan } from '../engine/options';
import { lineText } from '../engine/stats';
import { marketValue } from '../engine/value';
import { similar } from '../engine/market';
import { gradeEdge, GRADES } from '../engine/legacy';
import { MOVES, moveBlock, moveOdds, movesFor, playMove } from '../engine/moves';
import { adviseSalary, clubRoom, holdBlock, holdTalk, salaryTalk, setYears, yearsBlock, TALKS, TALK, talkOdds, talkTerms, pushList, ROUNDS, type TalkMode, activeNeg, annual, availableKind, bargain, consent, openNegotiation, openMarket, preference, PUSH, clubOdds, endLong, pushTerms, persuade, rejectOffer, reopen, REOPENS, reopenBlock, roleOf, softBlock, softOdds, signDeal, unsignedFa, clubWalk, floorOf, totalOf, wantOf, yearsWanted, type Terms } from '../engine/negotiation';
import { Confirm, Empty, Modal, NowAt, Panel, PLink, Tabs, Team, type Ask } from './parts';
import { clubNeeds, needsOf } from '../engine/needs';
import { NeedList } from './Needs';
import { GmTalk } from './Gm';
import { Arbitration } from './Cases';
import { arbDone, arbOpen } from '../engine/arb';
import { askTime, bestTags, leverage, leverBlock, rivalOffer, seekBlock, seekOffers, tune, tuneOdds, tuneTerms, TUNES, waitBlock, type Tune } from '../engine/bids';
import { Clubs } from './Desk';
import { Portrait } from './Portrait';
import { DealTabs, Strategies } from './Fa';
import { RookieHead } from './DraftShow';
import { kindName, negoName } from '../engine/dealName';
import { negoPic } from '../engine/data/visuals';
import { jobBlock, JOB_NEGO, useJob as playJob } from '../engine/jobs';
import { originOf } from '../engine/skill';
import { SceneBanner } from './Art';
import { JobMark } from './Job';
import { useMobile } from './Mobile';
import { MobileBg } from './MobileNav';
import { act, openPlayer, useGame } from './store';
import { jobless } from '../engine/rehire';
import { compText } from '../engine/homecoming';
import { compOf, homeLine, homeRule } from '../engine/trip';

export function Nego() {
  const g = useGame();
  const ready = clients(g).filter((p) => !activeNeg(g, p.id) && availableKind(g, p));
  const live = g.negotiations.filter((n) => n.status === '진행').sort((a, b) => ((a.deadline ?? '9') < (b.deadline ?? '9') ? -1 : 1));
  const [pick, setPick] = useState<string | null>(null), mob = useMobile();
  const cur = live.find((n) => n.id === pick) ?? live[0];
  const past = g.negotiations.filter((n) => n.status === '타결').slice(0, 10);
  return (
    <div className="page">{mob && <><MobileBg k={cur?.kind === '해외' ? 'lounge' : 'deal'} /><DealTabs at="nego" /></>}{mob && cur && live.length > 1 && <Tabs label="진행 중인 협상" value={cur.id} onChange={setPick} tabs={live.map((n) => [n.id, g.players[n.playerId].name] as const)} />}<div className={cur && openMarket(cur) ? 'stack' : 'two'}>
      {cur ? <Deal key={cur.id} n={cur} /> : (
        <Panel title="진행 중인 협상"><p>지금은 진행 중인 협상이 없습니다. 협상할 때가 되면 구단의 제안이 자동으로 도착하고 알려 드립니다.</p>
          <dl className="kv when"><dt>연봉 협상</dt><dd>해마다 12월 1일 ~ 1월 31일, 1년 계약이 기본</dd><dt>비FA 다년계약</dt><dd>1군 3시즌부터. 연봉 협상 때 기간을 고르거나 2월 ~ 10월에 논의</dd><dt>연봉 조정</dt><dd>1월 5일 ~ 20일 신청</dd><dt>신인 계약</dt><dd>9월 드래프트 지명 ~ 10월 31일</dd><dt>육성선수 계약</dt><dd>지명받지 못한 선수, 구단 제안이나 입단 테스트 뒤 언제든</dd><dt>FA 계약</dt><dd>11월 8일 신청, 11월 11일부터 협상</dd><dt>해외 진출</dt><dd>11월 10일 ~ 12월 15일 (1군 7시즌)</dd></dl></Panel>
      )}
      <div className="stack">
        {!mob && live.length > 1 && <Panel title={`진행 중 ${live.length}건`} flush><ul className="items">{live.map((n) => (
          <li key={n.id} className="row"><span className="grow b">{g.players[n.playerId].name}</span><span className="tag">{negoName(n, g.players[n.playerId])}</span><span className="sub small nw">{n.deadline ? `${fmtShort(n.deadline)}까지` : `제안 ${n.offers.length}`}</span><button className="btn sm" disabled={n.id === cur?.id} onClick={() => setPick(n.id)}>{n.id === cur?.id ? '보는 중' : '보기'}</button></li>
        ))}</ul></Panel>}
        {!!ready.length && <Panel title="협상을 시작할 수 있는 선수" flush><ul className="items">{ready.map((p) => (
          <li key={p.id} className="row"><span className="grow"><PLink p={p} /> <span className="sub">{p.pos}</span></span><span className="tag gold">{kindName(availableKind(g, p)!.kind, p)}</span>
            <button className="btn sm pri" onClick={() => { const r = act((s) => openNegotiation(s, p.id)); if (r && typeof r !== 'string') setPick(r.id); }}>제안 받기</button></li>
        ))}</ul></Panel>}
        <Clubs tour={cur ? undefined : 'nego'} />
        <Panel title="최근 체결" flush>{past.length ? <ul className="items">{past.map((n) => { const p = g.players[n.playerId]; return <li key={n.id}><div className="hd">{p ? <PLink p={p} /> : <span>-</span>}<span className="tag">{negoName(n, p)}</span></div><div className="sub small">{n.log[0]?.date && fmtShort(n.log[0].date)} {n.log[0]?.text}</div></li>; })}</ul> : <Empty>아직 체결한 계약이 없습니다.</Empty>}</Panel>
      </div>
    </div></div>
  );
}

/** 제안한 리그. 하부리그 계약이면 단계 이름 */
const ofName = (o: ClubOffer) => (o.farm ? farmTitle(o.farm) : leagueOf(o.teamId)?.name ?? '');
const desc = (n: Negotiation, o: Terms) => (n.kind === '신인' ? `계약금 ${won(o.bonus)}, 연봉 ${won(o.salary)}` : `${o.years}년, 연봉 ${won(o.salary)}${o.bonus ? `, 계약금 ${won(o.bonus)}` : ''}${incOf(o) ? `, 인센티브 연 최대 ${won(incOf(o))}` : ''}${o.opt || o.out || o.role || o.start || o.post ? `, ${optionText(o)}` : ''}`);
/** 휴대폰에서 계약 조건을 한눈에 보는 칸 */
const Cells = ({ o }: { o: Terms }) => { const inc = incOf(o); return <dl className="cells">{([['계약 기간', `${o.years}년`], ['연봉', won(o.salary)], ['계약금', o.bonus ? won(o.bonus) : '없음'], ['인센티브(연)', inc ? won(inc) : '없음'], ...(o.opt || o.out || o.role || o.start || o.post ? [['옵션', optionText(o)]] : [])] as [string, string][]).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>; };
/** 휴대폰에서 구단에 요구할 조건을 고르는 하단 패널. 하나를 고르면 닫힌다 */
const AskSheet = ({ onClose, children }: { onClose: () => void; children: ReactNode }) => <Modal label="협상 제안" narrow onClose={onClose}><div className="dhead"><h2 className="grow">협상 제안</h2><button type="button" className="btn" onClick={onClose}>닫기</button></div>
  <div className="dbody" onClick={(e) => { const b = (e.target as HTMLElement).closest<HTMLButtonElement>('.push, .way'); if (b && !b.disabled) onClose(); }}>{children}</div></Modal>;
const STEPS = ['조건 확인', '제안 또는 협상', '최종 승인'];

function Deal({ n }: { n: Negotiation }) {
  const g = useGame();
  const p = g.players[n.playerId];
  const [quit, setQuit] = useState<Ask | null>(null), rookie = n.kind === '신인' && n.offers.length === 1;
  const [open, setOpen] = useState<string | null>(rookie ? n.offers[0].teamId : null);
  // 신인은 지명한 구단 하나뿐이라 바로 협상 단계에서 시작한다
  const [step, setStep] = useState(rookie ? 1 : 0), [plan, setPlan] = useState<Plan>({});
  const choose = (id: string) => { setOpen(id); setPlan({}); setStep(1); };
  const o = n.offers.find((x) => x.teamId === open);
  // 보던 제안이 만료되거나 구단이 철회하면 처음 단계로 돌아간다
  const at = o ? step : 0, mob = useMobile();
  return (
    <section className="panel deal">
      <header><div className="row"><Portrait p={p} size={mob ? 64 : 44} /><div><h2>{p.name} {negoName(n, p)} 계약</h2><span className="sub small">{n.deadline ? `마감 ${fmtDate(n.deadline)}` : unsignedFa(g, p) ? '미계약 FA. 시즌 중에도 계약할 수 있습니다' : '기한 없음'}</span>{mob && <span className="deal-who"><NowAt p={p} /><span>{p.pos}, {ageOf(g, p)}세</span><b>OVR {p.ovr}</b></span>}</div></div><PLink p={p} label="선수 정보" /></header>
      {n.kind === '신인' ? <RookieHead n={n} /> : mob ? <p className="body small">{n.log[0]?.text}</p> : <SceneBanner pic={negoPic(n)} cls="low"><p className="small">{n.log[0]?.text}</p></SceneBanner>}
      <ol className="dsteps">{STEPS.map((t, i) => <li key={t} aria-current={i === at ? 'step' : undefined} data-done={i < at}><b>{i + 1}</b>{t}</li>)}</ol>
      {at === 0 && n.kind !== '신인' && !!needsOf(g, p).length && <div className="body needbox"><h3>요구 조건</h3><NeedList p={p} list={needsOf(g, p)} /></div>}
      {at === 0 && (openMarket(n) ? <Bids n={n} pick={choose} /> : <Offers n={n} pick={choose} />)}
      {at === 1 && o && <Bargain n={n} base={o} plan={plan} setPlan={setPlan} back={() => setStep(0)} next={() => setStep(2)} />}
      {n.kind === '다년' && at === 0 && <div className="dfoot"><span className="sub small grow">마음이 바뀌면 논의를 끝낼 수 있습니다. 지금 계약은 그대로입니다.</span><button className="btn" onClick={() => setQuit({ title: '다년계약 논의를 끝낼까요?', body: `올해는 ${teamName(p.teamId)}에서 다시 제안하지 않습니다. 시즌 뒤 연봉 협상이나 FA 신청은 그대로 할 수 있습니다.`, yes: '논의 끝내기', danger: true, run: () => act((s) => endLong(s, n.id)) })}>협상 그만두기</button></div>}
      {quit && <Confirm ask={quit} onClose={() => setQuit(null)} />}
      {at === 2 && o && <Final n={n} base={o} plan={plan} back={() => setStep(1)} />}
    </section>
  );
}

/** 선수의 희망 조건. 세 단계에서 같은 값을 쓰고, 리그마다 시세가 달라 제안이 여러 리그에서 오면 나눠 적는다 */
function Wants({ n, list }: { n: Negotiation; list: ClubOffer[] }) {
  const by = new Map(list.map((o) => [ofName(o) || '국내', o] as const)), rows = by.size ? [...by] : [['', null] as const], years = [...new Set(rows.map(([, o]) => (o ? yearsWanted(n, o) : n.wantYears)))].sort((a, b) => a - b);
  return <>{rows.map(([k, o]) => <div key={k}><span className="sub small">선수 희망 연평균{rows.length > 1 && ` (${k})`}</span><b className="num gold">{won(o ? wantOf(n, o.teamId, o.farm) : n.want)}</b></div>)}
    <div><span className="sub small">희망 기간</span><b>{years.length > 1 ? `${years[0]}~${years.at(-1)}년` : `${years[0]}년`}</b></div></>;
}
function Offers({ n, pick }: { n: Negotiation; pick: (teamId: string) => void }) {
  const g = useGame(), p = g.players[n.playerId];
  const list = [...n.offers].sort((a, b) => annual(b) - annual(a)), mob = useMobile();
  return (
    <>
      <div className="body facts">
        <Wants n={n} list={list} />
        <div><span className="sub small">현재 연봉</span><b className="num">{p.contract ? won(p.contract.salary) : '없음'}</b></div>
        <div><span className="sub small">신뢰도</span><b className="num">{Math.round(p.trust)}</b></div>
      </div>
      {list.length && mob ? <div className="ocs">{list.map((o) => { const c = consent(g, n, o), L = leagueOf(o.teamId); return (
        <div key={o.teamId} className="oc"><div><span><Team id={offerClub(o)} />{L && <span className="sub small"> {ofName(o)}</span>}</span><span className={`tag ${c.ok ? 'good' : 'bad'}`}>{c.label}</span></div>
          <Cells o={o} />
          <div><span><small className="sub">연평균 </small><b className="num gold">{won(annual(o))}</b> <Gap n={n} o={o} />{!n.deadline || n.kind === '해외' ? <small className="sub"> {fmtShort(o.expires)}까지</small> : null}</span><button type="button" className="btn sm pri" onClick={() => pick(o.teamId)}>선택</button></div></div>); })}</div>
        : list.length ? <table><thead><tr><th>구단</th><th>제안 조건</th><th className="r hm">연평균</th><th>선수 반응</th><th /></tr></thead>
        <tbody>{list.map((o) => { const c = consent(g, n, o); return (
          <tr key={o.teamId}><td><Team id={offerClub(o)} />{leagueOf(o.teamId) && <div className="sub small">{ofName(o)}</div>}</td>
            <td>{desc(n, o)}{!n.deadline || n.kind === '해외' ? <div className="sub small">{fmtShort(o.expires)}까지</div> : null}</td>
            <td className="r b hm">{won(annual(o))}<div><Gap n={n} o={o} /></div></td><td><span className={c.ok ? 'good' : 'bad'}>{c.label}</span></td>
            <td className="r"><button className="btn sm pri" onClick={() => pick(o.teamId)}>선택</button></td></tr>); })}</tbody></table>
        : <Empty>아직 제안한 구단이 없습니다. 날짜를 진행하면 관심 구단의 제안이 도착하고, 그때 진행이 멈춥니다.</Empty>}
    </>
  );
}

/** 계약 기간 동안 받을 것으로 예상되는 수수료. 인센티브는 달성해야 받으므로 넣지 않는다 */
const feeAll = (p: Player, o: ClubOffer) => feeOf(o.bonus, bonusFeeOf(p.agent!)) + feeOf(o.salary, p.agent!.fee) * o.years;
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
        <Wants n={n} list={list} />
        {(n.kind === 'FA' || n.kind === '해외' || n.kind === '입단') && p.nationality === '대한민국' && <div><span className="sub small">선호 리그</span><b>{landText(g, p)}</b><span className="sub small">{landCause(g, p)}</span></div>}
        <div><span className="sub small">제안한 구단</span><b>{list.length}곳</b></div>
        <div><span className="sub small">신뢰도</span><b className="num">{Math.round(p.trust)}</b></div>
      </div>
      {list.length ? <div className="scroll"><table className="bids"><thead><tr><th>구단</th><th className="r">기간</th><th className="r">연봉</th><th className="r">계약금</th><th className="r">인센티브(연)</th><th className="r">보장 금액</th><th className="r">최대 총액</th><th>예상 역할</th><th>선호도</th><th className="r">적합도</th><th>선수 반응</th><th className="r">예상 수수료</th><th /></tr></thead>
        <tbody>{list.map((o) => { const c = consent(g, n, o), L = leagueOf(o.teamId), like = preference(g, p, o.teamId); return (
          <tr key={o.teamId}><td className="club"><Team id={offerClub(o)} /><div className="sub small">{L ? `${ofName(o)}, ` : ''}{fmtShort(o.expires)}까지{o.agreed ? ', 요구 수용' : o.final ? ', 최종안' : ''}{o.trainee || o.prep ? ', 육성선수 계약' : ''}{compOf(g, p, o.teamId) ? `, ${compOf(g, p, o.teamId)}등급 보상` : ''}{o.invite ? ', 스프링캠프 초청' : ''}</div><Gap n={n} o={o} />{n.offers.length > 1 && <div className="best">{bestTags(n, o).map((t) => <span key={t} className="tag gold">{t}</span>)}</div>}</td>
            <Cell name="기간" v={`${o.years}년`} /><Cell name="연봉" v={won(o.salary)} hi={o.salary === top.salary} /><Cell name="계약금" v={o.bonus ? won(o.bonus) : '없음'} hi={!!o.bonus && o.bonus === top.bonus} /><Cell name="인센티브(연)" v={o.incentive ? won(o.incentive) : '없음'} />
            <Cell name="보장 금액" v={won(sure(o))} hi={sure(o) === top.sure} /><Cell name="최대 총액" v={won(totalOf(o))} hi={totalOf(o) === top.total} />
            <td data-l="예상 역할">{o.farm ? '승격 경쟁' : L ? '현지 경쟁' : roleOf(g, p, o.teamId)}</td><td data-l="선호도"><span className={like === '낮음' ? 'bad' : like === '보통' ? '' : 'good'}>{like}</span></td><td data-l="적합도" className="r" title={c.reasons.join(', ')}><b className="num">{c.fit}</b></td><td data-l="선수 반응"><span className={c.ok ? 'good' : 'bad'} title={c.reasons.join(', ')}>{c.label}</span></td>
            <Cell name="예상 수수료" v={won(feeAll(p, o))} hi={feeAll(p, o) === top.fee} />
            <td className="acts"><button className="btn sm pri" onClick={() => pick(o.teamId)}>협상·계약</button><button className="btn sm" onClick={() => setAsk({ title: `${teamName(offerClub(o))}의 제안을 거절할까요?`, body: '이번 협상에서는 다시 제안하지 않습니다. 다른 구단과의 협상은 계속됩니다.', yes: '거절', danger: true, run: () => act((s) => rejectOffer(s, n.id, o.teamId)) })}>거절</button></td></tr>); })}</tbody></table></div>
        : <Empty>아직 제안한 구단이 없습니다. 날짜를 진행하면 관심 구단의 제안이 도착하고, 그때 진행이 멈춥니다.</Empty>}
      {n.kind === 'FA' && unsignedFa(g, p) && <div className="body"><Strategies p={p} /></div>}
      {homeRule(g, p) && homeRule(g, p)!.status !== '복귀 가능' && <div className="body"><p className="warn">{homeLine(g, p)}</p></div>}
      <div className="dfoot wait"><span className="sub small grow">기다리면 새 구단이 나서거나 조건이 오를 수 있지만, 제안이 만료되거나 구단이 물러날 수도 있습니다. 예상 역할은 구단의 계획이며 출전을 보장하지 않습니다. 적합도는 금액, 기간, 구단, 선수의 요구 조건을 함께 본 값이고, 마지막 결정은 선수와 함께 합니다.</span><button className="btn" disabled={!!seekBlock(g, n)} title={seekBlock(g, n) ?? '활동력 1. 아직 제안하지 않은 구단에 뜻을 묻습니다'} onClick={() => act((s) => seekOffers(s, n.id))}>추가 제안 요청</button>{jobless(p) && <button className="btn" onClick={() => openPlayer(p.id, 'deal')}>구단에 직접 알아보기</button>}<button className="btn" onClick={() => act((s) => { const r = advance(s, 'week'); return { ok: r.days > 0, msg: r.msg }; })}>일주일 진행하며 기다리기</button></div>
      <Confirm ask={ask} onClose={() => setAsk(null)} />
    </>
  );
}

/** 여러 구단과 협상할 때만 쓰는 방법: 경쟁 제안 알리기, 조건 조정, 답변 보류 */
function Rivalry({ n, o }: { n: Negotiation; o: ClubOffer }) {
  const g = useGame(), top = rivalOffer(n, o), lever = leverBlock(g, n, o), wait = waitBlock(n, o), list = (Object.keys(TUNES) as Tune[]).map((k) => ({ k, t: tuneTerms(n, o, k) })).filter((x) => x.t);
  return <details className="opts"><summary>다른 제안 활용과 조건 조정</summary><div className="pushes" style={{ paddingTop: 10 }}>
    <button type="button" className="push" disabled={!!lever} onClick={() => act((s) => leverage(s, n.id, o.teamId))}><b>경쟁 제안 알리기</b><span>{top ? `실제로 받은 ${teamName(offerClub(top))}의 연평균 ${won(annual(top))} 제안을 알립니다` : '실제로 받은 더 좋은 제안만 알릴 수 있습니다'}</span><span className="sub small">{lever ?? '활동력 1. 상향, 유지, 인센티브 추가, 최종 제안, 철수 가운데 하나로 답합니다'}</span></button>
    {list.map(({ k, t }) => <button key={k} type="button" className="push" disabled={!!o.tuned} onClick={() => act((s) => tune(s, n.id, o.teamId, k))}><b>{TUNES[k].label}</b><span>{desc(n, t!)}</span><span className={o.tuned ? 'sub small' : 'gold small'}>{o.tuned ? '조정은 구단마다 한 번만 가능' : `수락 확률 ${Math.round(tuneOdds(g, o, t!) * 100)}%`}</span></button>)}
    <button type="button" className="push" disabled={!!wait} onClick={() => act((s) => askTime(s, n.id, o.teamId))}><b>답변 보류</b><span>{fmtShort(o.expires)}까지인 기한을 일주일 늘려 달라고 요청합니다</span><span className="sub small">{wait ?? '한 번만 가능'}</span></button>
  </div></details>;
}

/** 금액을 요구하기 전에 쓰는 전술. 구단마다 한 번씩 쓰고, 계약은 체결되지 않는다 */
function Moves({ n, o }: { n: Negotiation; o: ClubOffer }) {
  const g = useGame(), p = g.players[n.playerId], list = movesFor(n, o, p); if (o.final || !list.length) return null;
  return <div><h3>협상 전술</h3>{!!o.hint && <p className="small">면담에서 짐작한 이 구단의 한도는 연평균 <b className="gold num">{won(o.hint)}</b> 안팎입니다.</p>}{!!o.lift && <p className="small good">다음 요구의 수락 확률이 {Math.round(o.lift * 100)}%p 올랐습니다.</p>}
    <div className="pushes mv">{list.map((k) => { const M = MOVES[k], b = moveBlock(g, n, o, k); return <button key={k} type="button" className="push" disabled={!!b} onClick={() => act((s) => playMove(s, n.id, o.teamId, k))}><b>{M.label}</b><span>{M.hint}</span><span className={b ? 'sub small' : 'gold small'}>{b ?? `${k === 'give' ? '항상 가능' : `성공 확률 ${Math.round(moveOdds(g, n, o, k) * 100)}%`}${M.ap ? `, 활동력 ${M.ap}` : ''}`}</span>{M.risk && <span className="sub small">위험: {M.risk}</span>}</button>; })}</div></div>;
}
/** 구단 제안이 선수 희망에 얼마나 가까운지 */
const Gap = ({ n, o }: { n: Negotiation; o: ClubOffer }) => { const v = Math.round((annual(o) / wantOf(n, o.teamId, o.farm) - 1) * 100); return <span className={`small nw ${v >= 0 ? 'good' : v <= -15 ? 'bad' : 'sub'}`}>{v === 0 ? '희망과 같음' : `희망보다 ${Math.abs(v)}% ${v > 0 ? '높음' : '낮음'}`}</span>; };

/** 보장 금액, 최대 인센티브, 최대 총액을 나눠 보여 준다 */
function Split({ o }: { o: Terms }) {
  const L = 'teamId' in o ? leagueOf((o as ClubOffer).teamId) : null, inc = incOf(o) * o.years, cur = (v: number) => (L ? <div className="sub small">{inCurrency(L, v)}</div> : null);
  return <div className="facts split">{([['보장 금액', o.salary * o.years + o.bonus], ['최대 인센티브', inc], ['최대 총액', totalOf(o)]] as [string, number][]).map(([k, v]) => <div key={k}><span className="sub small">{k}</span><b className="num">{v ? won(v) : '없음'}</b>{v > 0 && cur(v)}</div>)}</div>;
}
/** 접어 두는 세부 옵션. 리그 규정과 계약 종류에 맞는 것만 나온다 */
function Options({ n, o, plan, set }: { n: Negotiation; o: ClubOffer; plan: Plan; set: (p: Plan) => void }) {
  const g = useGame(), p = g.players[n.playerId], ok = allowed(n, o), L = leagueOf(o.teamId);
  if (!ok.size) return null;
  const extras = (['연장', '선수', '구단', '상호'] as Extra[]).filter((x) => ok.has(x));
  const Check = ({ k, text }: { k: 'play' | 'perf' | 'honor' | 'ring' | 'post' | 'out' | 'role' | 'start'; text: string }) => <label className="opt"><input type="checkbox" checked={!!plan[k]} onChange={(e) => set({ ...plan, [k]: e.target.checked, ...(e.target.checked && k === 'start' ? { role: false } : e.target.checked && k === 'role' ? { start: false } : {}) })} /><span><b>{OPT_NAME[k]}</b><span className="sub small">{text}</span></span></label>;
  return (
    <details className="opts"><summary>세부 옵션 정하기 <span className="sub small">{ok.size}가지 가능</span></summary>
      <p className="sub small">계약의 전체 가치는 비슷하게 두고 받는 방식을 바꿉니다. 고르지 않으면 구단 제안 그대로 계약합니다. 인센티브는 달성한 해에만 받습니다.</p>
      <div className="optgrid">
        {ok.has('play') && <Check k="play" text={`보장 금액의 8%를 돌려, ${PLAY_RULE(p.pos, !!L)} 이상이면 더 크게 받습니다`} />}
        {ok.has('perf') && <Check k="perf" text={`보장 금액의 6%를 돌려, ${PERF_RULE(p.pos)}이면 더 크게 받습니다`} />}
        {ok.has('honor') && <Check k="honor" text="보장 금액의 4%를 돌려, MVP·신인왕·개인 타이틀·베스트9 가운데 하나를 받은 해에 네 배로 받습니다" />}
        {ok.has('ring') && <Check k="ring" text="보장 금액의 3%를 돌려, 1군에서 리그 우승을 한 해에 여섯 배 넘게 받습니다" />}
        {ok.has('post') && <Check k="post" text="포스팅 자격을 채워 신청하면 구단이 막지 않습니다. 보장 금액 3% 감소" />}
        {ok.has('out') && <Check k="out" text={`${n.startYear + outAfter(o.years) - 1}년 시즌이 끝나면 남은 계약을 포기하고 시장에 나갈 수 있습니다. 보장 금액 5% 감소`} />}
        {ok.has('start') && <Check k="start" text={`${n.startYear + startFor(o.years) - 1}년까지 주전으로 씁니다. 출장이 주전의 ${START.share * 100}%에 못 미치면 그해 연봉의 ${START.pay * 100}%를 보상합니다. ${START.hurt}일 넘게 다친 해는 빼고, 보장 금액이 5% 줄어듭니다`} />}
        {ok.has('role') && <Check k="role" text={`${n.startYear}년 6월까지 출전 기회를 먼저 주기로 약속합니다. 부진하면 자리를 잃을 수 있습니다. 보장 금액 3% 감소`} />}
        {ok.has('bonus') && <label className="field"><span>계약금 비중</span><select value={plan.bonus ?? ''} onChange={(e) => set({ ...plan, bonus: (e.target.value || undefined) as Plan['bonus'] })}><option value="">구단 제안대로</option><option value="high">계약금을 늘리고 연봉을 줄임</option><option value="none">계약금 없이 연봉으로</option></select></label>}
        {!!extras.length && <label className="field"><span>계약 뒤 1년 옵션</span><select value={plan.extra ?? ''} onChange={(e) => set({ ...plan, extra: (e.target.value || undefined) as Extra | undefined })}><option value="">없음</option>{extras.map((x) => <option key={x} value={x}>{OPT_NAME[x]}</option>)}</select>{plan.extra && <span className="sub small">{OPT_HINT[plan.extra]}</span>}</label>}
      </div>
      {L && <p className="sub small">{L.name} 규정: {L.rule}. 최장 {L.years}년.</p>}
    </details>
  );
}
/** 이전 직업의 경험을 살리는 방법. 협상마다 한 번 */
function JobCard({ n }: { n: Negotiation }) {
  const g = useGame(), o = originOf(g), T = JOB_NEGO[o], b = jobBlock(g, n);
  if (n.job !== undefined) return <p className="small"><JobMark k={o} /> {n.job ? T.ok : o === 'player' && n.log.some((l) => l.text === T.ok) ? T.ok : T.no}</p>;
  return <button type="button" className="way" data-job="true" disabled={!!b} onClick={() => act((s) => playJob(s, n.id))}><span className="wtags"><JobMark k={o} /></span><b>{T.label}</b><span className="small">{T.hint}</span><span className="small view">{b ?? '활동력 1, 협상마다 한 번'}</span></button>;
}
/** 우리 회사의 성장 단계가 주는 협상 이점. 아래 확률에 이미 들어 있다 */
function Edge() {
  const at = useGame().legacy.grade;
  return <p className="sub small"><b className="gold">{GRADES[at].name}</b> {at ? `협상 이점: ${gradeEdge(at)}` : '단계입니다. 에이전시가 성장할수록 구단이 우리 요구를 더 잘 받아들입니다.'}</p>;
}
/** 계약 기간 고르기. 구단이 제안한 가장 긴 기간까지 자유롭게 바꾼다 */
function Years({ n, o }: { n: Negotiation; o: ClubOffer }) {
  const b = yearsBlock(n, o), up = Math.round((n.step ?? 0) * 100);
  return <div><h3>계약 기간</h3><div className="row yrs" role="group" aria-label="계약 기간">{Array.from({ length: o.maxYears }, (_, i) => i + 1).map((y) => <button key={y} type="button" className={`btn sm ${y === o.years ? 'pri' : ''}`} aria-pressed={y === o.years} disabled={!!b && y !== o.years} onClick={() => act((s) => setYears(s, n.id, y), { silent: true })}>{y === 1 ? '1년 (기본)' : `${y}년`}</button>)}</div><p className="sub small">{b ?? `1년 계약은 다음 겨울에 성적을 보고 연봉을 다시 정합니다. 2년부터는 비FA 다년계약이며 기간 동안 연봉이 그대로입니다.${up ? ` 앞으로 오를 몫을 미리 받아 1년에 ${up}%p씩 높아집니다.` : ''}${n.buy && n.buy.left < o.maxYears ? ` ${n.buy.left + 1}년 이상이면 FA 신청이 계약이 끝날 때까지 늦어지는 대신 연봉이 더 오릅니다.` : ''}`}</p></div>;
}
/** 연봉 협상이 아닌 계약의 기간 고르기. 최종 승인 전까지 제안은 바뀌지 않는다 */
function TermPick({ n, o, plan, set }: { n: Negotiation; o: ClubOffer; plan: Plan; set: (p: Plan) => void }) {
  const b = termBlock(n, o), now = termYears(n, o, plan.years).years; if (o.maxYears < 2 || (b && !o.final)) return null;
  return <div><h3>계약 기간</h3><div className="row yrs" role="group" aria-label="계약 기간">{Array.from({ length: o.maxYears }, (_, i) => i + 1).map((y) => <button key={y} type="button" className={`btn sm ${y === now ? 'pri' : ''}`} aria-pressed={y === now} disabled={!!b && y !== now} onClick={() => set({ ...plan, years: y })}>{y}년{y === o.years && ' (제안)'}</button>)}</div>
    <p className="sub small">{b ?? `선수 희망은 ${yearsWanted(n, o)}년입니다. 연평균 금액은 그대로이고, 구단 제안보다 길게 묶으면 1년에 3%씩 낮아집니다. 희망보다 짧으면 선수가 덜 반깁니다.`}</p></div>;
}
/** 연봉 협상: 수락, 희망 연봉 요구, 중간 금액 타협, 보류 */
function Salary({ n, o, ask, setAsk }: { n: Negotiation; o: ClubOffer; ask: boolean; setAsk: (v: boolean) => void }) {
  const mob = useMobile();
  const g = useGame(), p = g.players[n.playerId], now = p.contract?.salary ?? 0, used = n.talk?.n ?? 0, hold = holdBlock(g, n), rate = now ? Math.round((o.salary / now - 1) * 100) : 0;
  const recs = [...p.career].reverse().filter((c) => c.bat || c.pit).slice(0, 3), like = similar(g, p).slice(0, 4);
  if (arbOpen(n) || arbDone(n)) return <Arbitration n={n} />;
  const Ask = ({ mode, label = TALK[mode].label }: { mode: TalkMode; label?: string }) => { const t = talkTerms(n, o, mode); return <button className="push" disabled={!!n.talk?.hold} onClick={() => act((s) => salaryTalk(s, n.id, mode))}><b>{label}</b><span>연봉 {won(t.salary)}{t.incentive > o.incentive ? `, 인센티브 연 ${won(t.incentive)}` : ''}</span><span className="sub small">{TALK[mode].hint}</span><span className="gold small">수락 확률 {Math.round(talkOdds(g, n, o, mode) * 100)}%</span></button>; };
  const talk = <><Edge /><JobCard n={n} />
    <div className="pushes"><Ask mode="ask" label={n.want > o.salary * 1.05 ? '희망 연봉 요구' : '인상 요구'} /><Ask mode="mid" /><Ask mode="inc" /><Ask mode="small" /><Ask mode="high" /><button className="push" disabled={!!hold} onClick={() => act((s) => holdTalk(s, n.id))}><b>협상 보류</b><span>12일 뒤 구단의 답을 듣습니다</span><span className="sub small">{hold ?? '한 번만 가능, 금액이 안 오를 수도 있음'}</span></button></div><Moves n={n} o={o} /></>;
  return (
    <div className="stack">
      <div className="facts split">{([['현재 연봉', now], ['구단 첫 제안', n.talk?.first ?? o.salary], ['지금 제안', o.salary], ['선수 희망', n.want], ['추천 연봉', adviseSalary(g, n, o)], ['FA 시장 가치', marketValue(g, p)]] as [string, number][]).map(([k, v]) => <div key={k}><span className="sub small">{k}</span><b className={`num ${k === '추천 연봉' ? 'gold' : ''}`}>{v ? won(v) : '없음'}</b>{k === '지금 제안' && !!rate && <span className={`small ${rate > 0 ? 'good' : 'bad'}`}>{rate > 0 ? '+' : ''}{rate}%</span>}</div>)}</div>
      {o.maxYears > 1 && <Years n={n} o={o} />}
      <details><summary>성적과 연봉 비교 자료</summary><div className="half" style={{ paddingTop: 8 }}>
        <div><h3>최근 시즌</h3>{recs.length ? <dl className="kv">{recs.map((c, i) => <div key={i} style={{ display: 'contents' }}><dt>{c.year}년</dt><dd>{lineText(c.bat, c.pit)}<div className="sub small">연봉 {won(c.salary)}</div></dd></div>)}</dl> : <p className="sub">1군 기록이 없습니다.</p>}<p className="sub small">팀 내 역할 {roleOf(g, p, o.teamId)}, 구단 연봉 여력 {clubRoom(g, o.teamId)}. 부진했거나 출전이 적으면 동결이나 삭감 제안이 나올 수 있습니다.</p></div>
        <div><h3>비슷한 선수의 연봉</h3>{like.length ? <dl className="kv">{like.map((x) => <div key={x.id} style={{ display: 'contents' }}><dt><PLink p={x} /> <span className="small">{x.pos} OVR {x.ovr}</span></dt><dd>{won(x.contract!.salary)}</dd></div>)}</dl> : <p className="sub">비교할 선수가 없습니다.</p>}</div></div></details>
      {o.final ? <p className="sub">{o.agreed ? '구단이 요구한 금액을 받아들였습니다.' : '구단이 이 금액을 최종안으로 통보했습니다.'}</p> : <>
        <p>{n.talk?.hold ? `협상을 보류했습니다. ${fmtShort(n.talk.hold)}에 구단이 다시 연락합니다. 지금 제안은 그대로 받아들일 수 있습니다.` : `금액을 ${TALKS - used}번 더 제시할 수 있습니다. 거절당해도 구단이 조금 다가올 수 있지만, 희망 연봉을 고집하면 최종안을 통보하기도 합니다.`}</p>
        {!mob && talk}{mob && ask && <AskSheet onClose={() => setAsk(false)}>{talk}</AskSheet>}</>}
      {!o.agreed && <Arbitration n={n} />}
    </div>
  );
}

/** 최종안이 나왔거나 선수가 거부해 막혔을 때 할 수 있는 일 */
function Stuck({ n, o, ok, back }: { n: Negotiation; o: ClubOffer; ok: boolean; back: () => void }) {
  const g = useGame(), p = g.players[n.playerId], re = reopenBlock(g, n, o), soft = softBlock(g, n);
  if (!o.final && ok) return null;
  return <div><h3>{ok ? '더 요구하고 싶다면' : '선수가 동의하지 않을 때'}</h3><div className="pushes">
    {o.final && <button type="button" className="push" disabled={!!re} onClick={() => act((s) => reopen(s, n.id, o.teamId))}><b>재협상 요청</b><span>지금 조건에서 다시 요구합니다</span><span className="sub small">{re ?? `활동력 1, ${REOPENS - (o.re ?? 0)}번 남음. 수락 확률이 낮아집니다`}</span></button>}
    {!ok && <button type="button" className="push" disabled={!!soft} onClick={() => act((s) => persuade(s, n.id, o.teamId))}><b>선수 설득</b><span>희망 금액을 낮추도록 이야기합니다</span><span className={soft ? 'sub small' : 'gold small'}>{soft ?? `성공 확률 ${Math.round(softOdds(p) * 100)}%, 활동력 1`}</span></button>}
    {!ok && openMarket(n) && <button type="button" className="push" onClick={back}><b>다른 구단 보기</b><span>{n.offers.length > 1 ? `다른 제안 ${n.offers.length - 1}건` : '기다리면 새 제안이 올 수 있습니다'}</span></button>}
  </div>{!ok && n.kind === '신인' && <p className="sub small">신인은 지명한 구단하고만 계약할 수 있습니다. 마감({n.deadline ? fmtShort(n.deadline) : '10월 31일'})이 가까워지면 마음이 기울기도 합니다. 끝내 입단을 거부하면 {p.early ? '학교에 남아 4학년에 다시 드래프트에 나갑니다' : p.school?.level === '고교' ? '대학에 진학해 다음 드래프트를 준비합니다' : '무소속이 되어 입단 테스트, 독립리그, 다른 구단을 알아봅니다'}.</p>}</div>;
}

function Bargain({ n, base, plan, setPlan, back, next }: { n: Negotiation; base: ClubOffer; plan: Plan; setPlan: (p: Plan) => void; back: () => void; next: () => void }) {
  const g = useGame(), p = g.players[n.playerId], o = withPlan(n, base, plan), mob = useMobile(), [ask, setAsk] = useState(false);
  const b1 = termYears(n, base, plan.years), pickY = b1.years === plan.years ? plan.years : undefined;
  const c = consent(g, n, o), canAsk = !base.final && !(n.kind === '연봉' && (arbOpen(n) || arbDone(n)));
  const talk = !base.final && n.kind !== '연봉' && <><Edge /><JobCard n={n} />
    <div className="pushes">{pushList(n, b1).map((k) => { const t = pushTerms(n, b1, k, !!pickY); return (
      <button key={k} className="push" disabled={!!n.talk?.hold} onClick={() => act((s) => bargain(s, n.id, o.teamId, k, pickY))}><b>{PUSH[k].label}</b><span>{desc(n, t)}</span><span className="gold small">수락 확률 {Math.round(clubOdds(g, b1, t) * 100)}%</span>{clubWalk(g, n, base, k) > 0 && <span className="bad small">철회 위험 {Math.round((1 - clubOdds(g, b1, t)) * clubWalk(g, n, base, k) * 100)}%</span>}</button>); })}{n.kind === '신인' && <button className="push" disabled={!!holdBlock(g, n) || !!n.talk?.hold} onClick={() => act((s) => holdTalk(s, n.id))}><b>협상 보류</b><span>12일 뒤 구단의 답을 듣습니다</span><span className="sub small">{holdBlock(g, n) ?? '한 번만 가능, 금액이 안 오를 수도 있음'}</span></button>}</div><Moves n={n} o={base} /></>;
  return (
    <>
      <div className="body stack">
        <GmTalk n={n} o={base} />
        <div className="offer"><Team id={offerClub(o)} />{mob ? <Cells o={o} /> : <b>{desc(n, o)}</b>}<span className="small">선수 반응: <span className={c.ok ? 'good' : 'bad'}>{c.label}</span> <span className="sub">({c.reasons.join(', ')})</span></span></div>
        {clubNeeds(g, p, n, o).some((x) => x.ok !== null) && <div><NeedList p={p} list={clubNeeds(g, p, n, o).filter((x) => x.ok !== null)} /><p className="sub small">출전 기회와 주전 자리는 구단의 현재 계획입니다.{base.starter ? ' 세부 옵션에서 주전 보장을 넣으면 계약으로 약속받습니다.' : ' 이 계약에는 주전 보장을 넣을 수 없습니다.'}</p></div>}
        {n.kind !== '신인' && n.kind !== '연봉' && <div className="facts"><Wants n={n} list={[base]} /><div><span className="sub small">지금 조건의 연평균</span><b className="num">{won(annual(o))}</b></div></div>}
        {n.kind !== '신인' && <Split o={o} />}
        <TermPick n={n} o={base} plan={plan} set={setPlan} />
        {openMarket(n) && <Rivalry n={n} o={base} />}
        <Options n={n} o={b1} plan={plan} set={setPlan} />
        {n.kind === '연봉' ? <Salary n={n} o={base} ask={ask} setAsk={setAsk} /> : base.final ? <p className="sub">{n.home === 'direct' && !leagueOf(o.teamId) ? '해외로 바로 갔던 선수의 첫 계약은 규약에 따라 계약금 없이 최저 연봉으로 정해져 있어 금액을 협상하지 않습니다.' : o.agreed ? '구단이 우리 조건을 받아들였습니다.' : '구단이 이 조건을 최종안으로 확정했습니다.'}</p> : <>
          <p>{o.farm ? '하부리그 연봉은 단계마다 정해져 있어 계약금만 더 요구할 수 있습니다.' : `금액을 ${ROUNDS - (base.n ?? 0)}번 더 요구할 수 있습니다.`} 받아들여지면 그 조건에서 다시 요구할 수 있고, 거절당하면 구단이 조금 다가오거나 최종안을 통보합니다.{openMarket(n) && ' 무리하게 요구하면 구단이 제안을 거둬들일 수 있습니다.'}</p>
          {!mob && talk}
          {n.talk?.hold && <p>협상을 보류했습니다. {fmtShort(n.talk.hold)}에 구단이 다시 연락합니다. 지금 제안은 그대로 받아들일 수 있습니다.</p>}
        </>}
        <Stuck n={n} o={base} ok={c.ok} back={back} />
      </div>
      {mob && ask && talk && <AskSheet onClose={() => setAsk(false)}>{talk}</AskSheet>}
      <div className="dfoot">{n.kind !== '신인' && <button className="btn" onClick={back}>{mob ? '목록' : '다른 제안 보기'}</button>}{mob && canAsk && <button className="btn" disabled={!!n.talk?.hold} onClick={() => setAsk(true)}>{n.talk?.hold ? '협상 보류 중' : '협상 제안'}</button>}<button className="btn pri" disabled={!c.ok} onClick={next}>{!c.ok ? (mob ? '선수 반대' : '선수가 동의하지 않음') : mob ? '조건 수락' : '이 조건으로 진행'}</button></div>
    </>
  );
}

function Final({ n, base, plan, back }: { n: Negotiation; base: ClubOffer; plan: Plan; back: () => void }) {
  const g = useGame(), p = g.players[n.playerId], o = withPlan(n, base, plan), inc = incOf(o), L = leagueOf(o.teamId), c = consent(g, n, o);
  return (
    <>
      <div className="body"><dl className="kv final">
        <dt>구단</dt><dd><Team id={offerClub(o)} /> {teamName(offerClub(o))}{L ? ` (${L.country})` : ''}{o.farm && <div className="sub small">{farmTitle(o.farm)}, {teamName(o.teamId)} 산하</div>}</dd>
        <dt>계약 기간</dt><dd>{n.startYear}~{n.startYear + o.years - 1}년 ({o.years}년)</dd><dt>연봉</dt><dd>{won(o.salary)}{L && <span className="sub small"> {inCurrency(L, o.salary)}</span>}</dd>
        {o.bonus > 0 && <><dt>계약금</dt><dd>{won(o.bonus)}</dd></>}{o.incentive > 0 && <><dt>출장 인센티브</dt><dd>연 {won(o.incentive)} <span className="sub small">{PLAY_RULE(p.pos, !!L)} 이상</span></dd></>}{!!o.perf && <><dt>성적 인센티브</dt><dd>연 {won(o.perf)} <span className="sub small">{PERF_RULE(p.pos)}</span></dd></>}{!!o.honor && <><dt>수상 인센티브</dt><dd>연 {won(o.honor)} <span className="sub small">MVP, 신인왕, 개인 타이틀, 베스트9 가운데 하나</span></dd></>}{!!o.ring && <><dt>우승 인센티브</dt><dd>연 {won(o.ring)} <span className="sub small">1군에서 리그 우승</span></dd></>}{(o.opt || o.out || o.role || o.start || o.post) && <><dt>옵션</dt><dd>{optionText(o, n.startYear)}</dd></>}
        {inc > 0 && <><dt>보장 금액</dt><dd>{won(o.salary * o.years + o.bonus)}</dd></>}<dt>{inc > 0 ? '최대 총액' : '총액'}</dt><dd className="b">{won(totalOf(o))}</dd>
        <dt>선수의 위임 범위</dt><dd>연평균 {won(floorOf(n, o.teamId, o.farm))} 이상<div className="sub small">희망은 연평균 {won(wantOf(n, o.teamId, o.farm))}, {yearsWanted(n, base)}년입니다. {annual(o) >= floorOf(n, o.teamId, o.farm) ? '맡긴 범위 안의 조건이고 ' : '맡긴 범위를 벗어난 조건이라 선수에게 직접 확인했고 '}{c.ok ? '선수가 최종 동의했습니다' : '선수가 동의하지 않았습니다'}</div></dd>
        <dt>에이전트 수수료율</dt><dd>{p.agent!.fee}%{o.bonus > 0 && bonusFeeOf(p.agent!) !== p.agent!.fee && `, 계약금은 ${bonusFeeOf(p.agent!)}%`}</dd>{p.status === '아마추어' && L && <><dt>드래프트</dt><dd>나가지 않음<div className="sub small">계약하면 올해 신인 드래프트 대신 {n.startYear}년부터 해외에서 뜁니다.</div></dd></>}{o.farm && <><dt>계약 형태</dt><dd>{o.prep ? '육성선수' : '하부리그'} 계약{o.invite ? ', 스프링캠프 초청' : ''}<div className="sub small">1군에 오르면 있는 동안 연봉 {won(o.up!)}. 승격은 매달 능력치와 성적으로 다투며 보장되지 않습니다. 방출되면 남은 연봉을 받지 못합니다.{o.prep ? ' 정식 선수로 전환돼야 1군에 오를 수 있습니다.' : ''}</div></dd></>}{o.trainee && <><dt>계약 형태</dt><dd>육성선수 <span className="sub small">정식 전환 전에는 1군에 나설 수 없습니다</span></dd></>}
        {compText(g, p, o.teamId) && <><dt>구단 간 보상</dt><dd>{compText(g, p, o.teamId)}<div className="sub small">선수와 우리 회사가 내는 돈은 없습니다</div></dd></>}{n.home && !L && p.trip && <><dt>국내 복귀</dt><dd>{p.trip.k === 'direct' ? '계약금 없이 첫해 최저 연봉' : p.trip.k === 'undrafted' ? '첫 국내 프로 계약' : p.trip.k === 'released' ? '자유계약선수 신분으로 복귀' : `계약하면 1군 ${g.rules?.faAgain ?? 4}시즌 뒤 FA 자격을 얻습니다`}</dd></>}
        {o.bonus > 0 && <><dt>바로 받을 수수료</dt><dd className="gold b">{won(feeOf(o.bonus, bonusFeeOf(p.agent!)))}</dd></>}
        <dt>해마다 받을 수수료</dt><dd className="gold b">{won(feeOf(o.salary, p.agent!.fee))}</dd>
        {L?.posting && p.status === '프로' && n.kind === '해외' && <><dt>포스팅 비용</dt><dd>{won(postingFeeOf(L, o))} <span className="sub small">해외 구단이 {teamName(p.teamId)}에 냅니다. {o.farm ? '하부리그 계약은 계약금의 25%' : L.id === 'AMB' ? '보장 금액 2,500만 달러까지 20%, 다음 2,500만 달러까지 17.5%, 그 위로 15%' : `보장 금액의 ${Math.round(L.postingFee * 100)}%`}</span></dd></>}
      </dl></div>
      <div className="dfoot"><button className="btn" onClick={back}>이전</button><button className="btn pri" disabled={!c.ok} onClick={() => act((s) => signDeal(s, n.id, o.teamId, plan))}>최종 승인, 계약 체결</button></div>
    </>
  );
}
