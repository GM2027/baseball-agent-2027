/** 에이전시(첫 화면), 소속 선수, 선수 발굴, 야구 뉴스 */
import { LookTag, probeLine } from './Probe';
import { levelText } from '../engine/brief';
import { lookOf } from '../engine/probe';
import { AbroadMark, Nat } from './Flag';
import { Abroad } from './Abroad';
import { useMemo, useState, type ReactNode } from 'react';
import type { FirstGoal, GameState, Player, ScoutMission } from '../engine/types';
import { BRANCHES, GROW_GRANT, HQ, MISSION_FINDS, OFFICES } from '../engine/data/config';
import { TEAMS } from '../engine/data/teams';
import { ageOf, clients, diffDays, fmtDate, fmtShort, isPitcher, josa, won } from '../engine/util';
import { recentText } from '../engine/recent';
import { marketValue, potOf } from '../engine/value';
import { upcoming } from '../engine/advance';
import { expectedMonthlyFee, grantFor, monthlyCosts, rentOf, summarize, wageOf } from '../engine/finance';
import { GOALS, GOAL_SCOPE, PHILOSOPHY, setFirstGoal } from '../engine/founding';
import { found, indie, missionCost, missionLimit, missionLock, recruitBlock, recruitScope, scopeText, scoutAgain, startMission, wishOdds } from '../engine/recruiting';
import { moveOffice } from '../engine/management';
import { branchLv, branchReady, hasBranch, landOf, seated, type Seat } from '../engine/branch';
import { OPEN } from '../engine/data/overseas';
import { awaySeats, Branches, BranchNeeds, rosterTitle, seatLine, seatText } from './Branches';
import { activeNeg } from '../engine/negotiation';
import { DutyTag, FaTag, Indie, NowAt, squadOf, Confirm, Empty, Panel, Delta, PLink, Signed, Tabs, Trust, useSort, type Ask } from './parts';
import { agencyLabel } from './PlayerCard';
import { Portrait } from './Portrait';
import { ClubScouts } from './ClubScouts';
import { AgencyLogo, OfficePhoto } from './Brand';
import { MailBox, Todo, todoCount } from './Mail';
import { deskCount, WorkCenter } from './Desk';
import { AgentProfile } from './Job';
import { Cabinet } from './Cabinet';
import { newCups } from '../engine/cabinet';
import { Feats, GradeCard, Ranks } from './Legacy';
import { GRADES } from '../engine/legacy';
import { worldRanking } from '../engine/rivals';
import { DealTabs } from './Fa';
import { MobileBg } from './MobileNav';
import { Awards, Reports } from './Annual';
import { Level } from './Needs';
import { Feed } from './Feed';
import { Finds } from './Finds';
import { DraftInfo, HighSchool } from './Draft';
import { IntlCup } from './Intl';
import { WorldRank } from './Rank';
import { Futures, Games, Leaders, Past, Post, Standings } from './League';
import { Fact, PlayerTile, SortBar, useMobile } from './Mobile';
import { Sponsors } from './Ads';
import { act, go, goTab, openPlayer, setTab, useGame, useTab } from './store';
import { isNative } from '../engine/foreign';

/* ---------- 에이전시 ---------- */
function FirstSteps() {
  const g = useGame(), goal = g.agency.firstGoal;
  const start = (k: FirstGoal) => { act((s) => { setFirstGoal(s, k); }); openScout(k === 'prospect' ? 'amateur' : k); };
  if (goal) return <Panel title="첫 영입 목표" extra={<button className="btn sm pri" onClick={() => start(goal)}>선수 찾기</button>}><b>{GOALS[goal].label}</b><p className="sub">{GOALS[goal].desc} 달성하면 명성이 오릅니다.</p></Panel>;
  return <Panel title="첫 선수를 찾아보세요"><div className="goals">{(Object.keys(GOALS) as FirstGoal[]).filter((k) => GOAL_SCOPE[k] <= recruitScope(g)).map((k) => <button key={k} className="goal" onClick={() => start(k)}><b>{GOALS[k].label}</b><span className="sub small">{GOALS[k].desc}</span></button>)}</div>{recruitScope(g) < 2 && <p className="sub small" style={{ marginTop: 10 }}>스카우팅으로 찾아낸 선수만 영입할 수 있고, 처음에는 고교·대학 유망주와 독립리그 선수만 가능합니다. {scopeText(1)} {scopeText(2)}</p>}</Panel>;
}

const toFinds = () => openScout('finds');
/** 휴대폰에서는 지금 보는 탭과 가까운 것만 위에 두고, 나머지는 더보기로 옮긴다 */
const near = <T extends string>(sets: T[][], at: T) => sets.find((x) => x.includes(at)) ?? [];
const HOME_SETS = [['now'], ['work', 'mail'], ['money', 'ads', 'office', 'report'], ['rank', 'award', 'feat']];
export function Agency() {
  const tab = useTab('home'), g = useGame(), n = g.inbox.length, w = deskCount(g), cups = newCups(g).size, open = (t: string) => setTab('home', t), mob = useMobile(), set = near(HOME_SETS, tab);
  const tabs: [string, string][] = [['now', '현황'], ['mail', n ? `수신함 ${n}` : '수신함'], ['work', w ? `업무 ${w}` : '업무'], ['ads', '스폰서'], ['rank', '순위'], ['award', '시상식'], ['feat', '업적'], ['report', '보고서·기록'], ['money', '수입·지출'], ['office', cups ? `사무실 ${cups}` : '사무실']];
  return (
    <div className="page">{mob ? set.length > 1 && <Tabs label="에이전시" value={tab} onChange={open} tabs={set.map((k) => tabs.find((x) => x[0] === k)!)} /> : <Tabs label="에이전시" value={tab} onChange={open} tabs={tabs} />}{mob && tab === 'now' && <><MobileBg k="office" /><Hero open={open} /></>}
      {tab === 'now' && <Now open={open} />}{tab === 'mail' && <MailBox open={open} scout={toFinds} />}{tab === 'work' && <WorkCenter />}{tab === 'ads' && <Sponsors />}{tab === 'rank' && <Ranks />}{tab === 'award' && <Awards />}{tab === 'feat' && <Feats />}{tab === 'report' && <Reports />}{tab === 'money' && <Money />}{tab === 'office' && <Office />}
    </div>
  );
}

/** 휴대폰 첫 화면의 머리: 회사와 핵심 숫자 네 가지 */
function Hero({ open }: { open: (t: string) => void }) {
  const g = useGame(), a = g.agency, n = todoCount(g), stop = g.inbox.some((i) => i.blocking), mine = clients(g).length;
  const Tile = ({ name, sub, bad, to, children }: { name: string; sub: string; bad?: boolean; to: () => void; children: ReactNode }) => <button type="button" onClick={to}><span>{name}</span><b className="num">{children}</b><small className={bad ? 'bad' : ''}>{sub}</small></button>;
  return <section className="m-hero"><div className="m-firm"><AgencyLogo a={a} size={52} /><div><h1>{a.name}</h1><span>{GRADES[g.legacy.grade].name}, {OFFICES[a.office].name}</span></div></div>
    <div className="m-kpi" data-tour="kpis">
      <Tile name="보유 자금" sub={`월 고정 지출 ${won(monthlyCosts(g).total)}`} to={() => open('money')}><span className="gold">{won(a.cash)}</span></Tile>
      <Tile name="처리할 업무" sub={stop ? '승인할 일이 있습니다' : n ? '아래에서 확인' : '모두 처리했습니다'} bad={stop} to={() => document.querySelector('[data-tour=inbox]')?.scrollIntoView({ block: 'start', behavior: 'smooth' })}>{n}건</Tile>
      <Tile name="소속 선수" sub={seatLine(g)} to={() => go('clients')}>{mine}명</Tile>
      <Tile name="에이전시 명성" sub={`국내 ${worldRanking(g).find((r) => r.id === 'me')!.domestic}위`} to={() => open('rank')}>{a.reputation.toFixed(1)}</Tile>
    </div></section>;
}

function Now({ open }: { open: (t: 'rank' | 'feat' | 'report') => void }) {
  const g = useGame(), a = g.agency, mob = useMobile();
  const mine = clients(g).sort((x, y) => y.ovr - x.ovr);
  const y = summarize(g, `${g.year}-01-01`, g.date);
  const news = g.news.filter((n) => diffDays(n.date, g.date) <= 31).sort((p, q) => Number(q.mine) - Number(p.mine)).slice(0, mob ? 3 : 5);
  return (
    <div className="two">
      <div className="stack">
        {!a.firstGoalDone && (a.firstGoal || !mine.length) && <FirstSteps />}
        <Todo open={open} scout={toFinds} />
        {!!mine.length && <Panel title={rosterTitle(g)} extra={<button className="btn sm" onClick={() => go('clients')}>전체 보기</button>} flush>
          {mob ? <ul className="pcs">{mine.slice(0, 3).map((p) => <PlayerTile key={p.id} p={p} sub={<><NowAt p={p} /><span>신뢰도 <Trust v={p.trust} /></span></>} line={recentText(g, p)} />)}</ul> : <div className="scroll"><table><thead><tr><th>선수</th><th>소속</th><th className="r">OVR</th><th className="r">POT</th><th className="r">신뢰도</th><th className="hm">최근 성적</th></tr></thead>
            <tbody>{mine.slice(0, 8).map((p) => <tr key={p.id}><td><PLink p={p} /> <Nat n={p.nationality} short /> <span className="sub small">{p.pos}</span> <AbroadMark p={p} /> <DutyTag p={p} /><FaTag p={p} /></td><td><NowAt p={p} /></td><td className="r">{p.ovr}</td><td className="r gold">{potOf(p)}</td><td className="r"><Trust v={p.trust} /></td><td className="hm recl">{recentText(g, p)}</td></tr>)}</tbody></table></div>}</Panel>}
      </div>
      <div className="stack">
        <Panel title="회사" tour="grade"><div className="stack">
          {!mob && <div className="row" style={{ gap: 14, flexWrap: 'nowrap' }}><AgencyLogo a={a} size={60} /><div className="grow"><b>{a.name}</b><div className="sub small">{a.region && `${a.region} `}{OFFICES[a.office].name}, 대표 {g.agent.name}</div><div className="sub small">명성 {a.reputation.toFixed(1)}</div></div></div>}
          <GradeCard open={open} />
          {a.philosophy && <p className="sub small">경영 철학 {PHILOSOPHY[a.philosophy].label}: {PHILOSOPHY[a.philosophy].desc}</p>}</div></Panel>
        <AgentProfile />
        <Panel title="재정"><dl className="kv">
          {!mob && <><dt>보유 자금</dt><dd className="num gold b">{won(a.cash)}</dd></>}<dt>올해 수입</dt><dd className="num good">{won(y.revenue)}</dd><dt>올해 지출</dt><dd className="num bad">{won(y.expense)}</dd>
          <dt>월 연봉 수수료 (2~11월)</dt><dd className="num">{won(expectedMonthlyFee(g))}</dd>{!!grantFor(g).length && <><dt>월 육성 지원금 (2~11월)</dt><dd className="num">{won(grantFor(g).length * GROW_GRANT)}</dd></>}<dt>월 고정 지출</dt><dd className="num">{won(monthlyCosts(g).total)}</dd>
          {a.rehab && <><dt className="bad">회생 절차</dt><dd className="num">{won(a.rehab.debt)}, {a.rehab.left}회 남음</dd></>}{a.overdue > 0 && <><dt className="bad">미납금</dt><dd className="num bad">{won(a.overdue)}</dd></>}</dl></Panel>
        <Panel title="주요 일정"><dl className="kv">{upcoming(g, 5).map((e) => <div key={e.date + e.name} style={{ display: 'contents' }}><dt className="num">{fmtShort(e.date)}</dt><dd>{e.name} <span className="sub small">{diffDays(g.date, e.date)}일 뒤</span></dd></div>)}</dl></Panel>
        <Panel title="최근 소식" extra={<button className="btn sm" onClick={() => go('news')}>야구 뉴스</button>} flush>{news.length ? <ul className="items">{news.map((n) => <li key={n.id}><span className={n.mine ? 'gold b' : ''}>{n.title}</span> <span className="sub small num nw">{fmtShort(n.date)}</span></li>)}</ul> : <Empty>최근 한 달 동안 소식이 없습니다.</Empty>}</Panel>
      </div>
    </div>
  );
}

/** 이전한 뒤의 한 달 손익 예상 */
const outlook = (g: GameState, fixed: number) => {
  const fee = Math.round((expectedMonthlyFee(g) * 10) / 12), m = monthlyCosts(g), net = fee - fixed - m.care - m.branch;
  return `지금 선수들의 예상 수수료(월평균 ${won(fee)})에서 고정비와 관리비${m.branch ? ', 해외 지사 운영비' : ''}를 빼면 한 달에 약 ${won(Math.abs(net))} ${net < 0 ? '적자입니다. 계약금 같은 목돈이 없으면 자금이 줄어듭니다.' : '흑자입니다.'}`;
};
let roomAt: 'branch' | null = null;
/** 사무실의 해외 지사 탭을 바로 연다 */
const openBranches = () => { roomAt = 'branch'; goTab('home', 'office'); };
function Office() {
  const g = useGame(), cups = newCups(g).size, [t, setT] = useState<'room' | 'branch' | 'cup'>(() => { const at = roomAt; roomAt = null; return at ?? (cups ? 'cup' : 'room'); });
  return <><Tabs label="사무실" value={t} onChange={setT} tabs={[['room', '사무실'], ['branch', '해외 지사'], ['cup', cups && t !== 'cup' ? `트로피 진열장 ${cups}` : '트로피 진열장']]} />{t === 'room' ? <Rooms /> : t === 'branch' ? <Branches /> : <Cabinet />}</>;
}
function Rooms() {
  const g = useGame(), a = g.agency, o = OFFICES[a.office];
  const [ask, setAsk] = useState<Ask | null>(null), mob = useMobile();
  const Move = ({ x, i }: { x: (typeof OFFICES)[number]; i: number }) => { const up = i > a.office, cost = rentOf(g, i) + wageOf(g, i); return i === a.office ? <span className="tag gold">사용 중</span> : <button className={`btn sm ${up ? 'pri' : ''}`} disabled={(up && a.cash < x.price) || seated(g, 'home').length > x.clients || (i < HQ && hasBranch(g))} onClick={() => setAsk({ title: `${josa(x.name, '으로/로')} 이전할까요?`, body: `${up ? `이전 비용 ${won(x.price)}을 지금 지출합니다. ${g.done[`office-lv${i}`] ? '' : `명성이 ${x.rep} 오릅니다. `}` : ''}매달 임대료와 인건비로 ${won(cost)}이 나갑니다. ${outlook(g, cost)}`, yes: '이전', run: () => act((s) => moveOffice(s, i)) })}>{up ? '이전' : '축소'}</button>; };
  return (
    <Panel title="사무실" extra={<span className="sub small">등급이 오르면 관리할 수 있는 선수가 늘고, 전담팀이 영입·협상·스카우팅을 돕습니다.</span>} flush>
      {a.office <= 1 && <p className="sub small" style={{ padding: '10px 14px 0', margin: 0 }}>소형과 중형 사무실을 쓰는 동안에는 연봉 5,000만 원 이하 프로 선수 한 명마다 매달 {won(GROW_GRANT)}의 육성 지원금을 받습니다(2~11월). 대형 오피스로 옮기면 지원이 끝납니다.</p>}
      <div className="onow"><OfficePhoto level={a.office} /><div><span className="sub small">현재 사무실{a.region && `, ${a.region}`}</span><b>{o.name}</b></div></div>
      {mob ? <ul className="rooms">{OFFICES.map((x, i) => <li key={x.name} data-on={i === a.office}><OfficePhoto level={i} /><div className="grow"><b>{x.name}</b><dl className="cells"><div><dt>선수 정원</dt><dd>{x.clients}명</dd></div><div><dt>전담팀</dt><dd>{x.crew ? `${x.crew}명` : '없음'}</dd></div><div><dt>월 비용</dt><dd>{won(rentOf(g, i) + wageOf(g, i))}</dd></div>{i > a.office && <div><dt>이전 비용</dt><dd>{won(x.price)}</dd></div>}</dl></div><Move x={x} i={i} /></li>)}</ul> : <div className="scroll fit"><table><thead><tr><th>등급</th><th className="r">선수 정원</th><th className="r">전담팀</th><th className="r">월 임대료·인건비</th><th className="r">이전 비용</th><th /></tr></thead><tbody>{OFFICES.map((x, i) => { const up = i > a.office, cost = rentOf(g, i) + wageOf(g, i); return (
        <tr key={x.name} className={i === a.office ? 'me' : ''}><td className="b nw"><span className="oname"><OfficePhoto level={i} /><span>{x.name}<small className="ocap">선수 {x.clients}명<br />{x.crew ? `전담팀 ${x.crew}명` : '대표 혼자'}</small></span></span></td>
          <td className="r">{x.clients}명</td><td className="r">{x.crew ? `${x.crew}명` : '없음'}</td><td className="r">{won(cost)}</td><td className="r">{up ? won(x.price) : '-'}</td>
          <td className="r"><Move x={x} i={i} /></td></tr>); })}</tbody></table></div>}
      <Confirm ask={ask} onClose={() => setAsk(null)} />
    </Panel>
  );
}

function Money() {
  const g = useGame();
  const [range, setRange] = useState('year');
  const [n, setN] = useState(60), mob = useMobile();
  const years = Array.from({ length: g.year - Number(g.startDate.slice(0, 4)) + 1 }, (_, i) => g.year - i);
  const ym = g.date.slice(0, 7);
  const [from, to] = range === 'all' ? ['0', '9'] : range === 'month' ? [`${ym}-01`, `${ym}-31`] : range === 'year' ? [`${g.year}-01-01`, `${g.year}-12-31`] : [`${range}-01-01`, `${range}-12-31`];
  const f = summarize(g, from, to);
  const list = g.ledger.filter((l) => l.date >= from && l.date <= to).reverse();
  return <div className="two">
    <Panel title="거래 내역" extra={<select aria-label="기간" style={{ width: 'auto' }} value={range} onChange={(e) => { setRange(e.target.value); setN(60); }}><option value="month">이번 달</option><option value="year">올해</option>{years.slice(1).map((y) => <option key={y} value={y}>{y}년</option>)}<option value="all">전체</option></select>} flush>
      {list.length ? <>{mob ? <ul className="items led">{list.slice(0, n).map((l) => <li key={l.key}><div className="grow">{l.memo}<div className="sub small"><span className="num">{l.date.slice(2).replaceAll('-', '.')}</span> {l.category}</div></div><div className="r"><b><Signed v={l.amount} text={won(l.amount)} /></b><div className="sub small num">{won(l.balance)}</div></div></li>)}</ul> : <div className="scroll"><table><thead><tr><th>날짜</th><th>내용</th><th className="r">금액</th><th className="r">잔액</th></tr></thead><tbody>{list.slice(0, n).map((l) => <tr key={l.key}><td className="num sub nw">{l.date.slice(2).replaceAll('-', '.')}</td><td>{l.memo}<div className="sub small">{l.category}</div></td><td className="r"><Signed v={l.amount} text={won(l.amount)} /></td><td className="r">{won(l.balance)}</td></tr>)}</tbody></table></div>}{list.length > n && <div className="body"><button className="btn sm" onClick={() => setN(n + 100)}>더 보기</button></div>}</> : <Empty>이 기간에는 거래가 없습니다.</Empty>}
    </Panel>
    <div className="stack"><Panel title="월 정산"><label className="row" style={{ flexWrap: 'nowrap', alignItems: 'flex-start' }}><input type="checkbox" checked={!!g.agency.autoPay} onChange={(e) => { const on = e.target.checked; act((s) => { s.agency.autoPay = on; }); }} /><span>매달 임대료·인건비·선수 관리비를 자동으로 승인<br /><span className="sub small">켜면 정산 때마다 묻지 않습니다. 자금이 부족하면 멈추고 알립니다. 다음 달 예상 금액은 {won(monthlyCosts(g).total)}입니다.</span></span></label></Panel>
    <Panel title="손익 요약"><dl className="kv">{Object.entries(f.by).sort((a, b) => b[1] - a[1]).map(([k, v]) => <div key={k} style={{ display: 'contents' }}><dt>{k}</dt><dd><Signed v={v} text={won(v)} /></dd></div>)}<dt>수입</dt><dd className="num">{won(f.revenue)}</dd><dt>지출</dt><dd className="num">{won(f.expense)}</dd><dt className="b">순이익</dt><dd className="b"><Signed v={f.net} text={won(f.net)} /></dd></dl></Panel></div>
  </div>;
}


/* ---------- 소속 선수 ---------- */
/** 휴대폰의 선수 관리에서 소속 선수와 발굴을 오가는 탭 */
const ManTabs = ({ at }: { at: 'clients' | 'scout' }) => <Tabs label="선수 관리" value={at} onChange={(v) => go(v)} tabs={[['clients', '소속 선수'], ['scout', '선수 발굴']] as const} />;
export function Clients() {
  const g = useGame(), tab = useTab('clients'), mob = useMobile(), a = awaySeats(g), men = clients(g).filter((p) => landOf(p)), show = hasBranch(g) || branchReady(g) || g.agency.office >= HQ || men.length > 0, away = show && tab === 'away';
  return <div className="page">{mob && <ManTabs at="clients" />}{show && <Tabs label="소속 선수 구분" value={away ? 'away' : 'home'} onChange={(t) => setTab('clients', t)} tabs={[['home', `한국 선수 ${seated(g, 'home').length}`], ['away', `해외 선수 ${a.n}`]] as [string, string][]} />}
    {!away ? <Roster at="home" /> : hasBranch(g) ? <>{OPEN.filter((k) => branchLv(g, k)).map((k) => <Roster key={k} at={k} />)}{OPEN.some((k) => !branchLv(g, k)) && <button className="btn br-more" onClick={openBranches}>다른 나라에 지사 열기</button>}</>
      : <Panel title="아직 해외 지사가 없습니다" extra={<button className="btn sm pri" onClick={openBranches}>해외 지사 보기</button>} flush><p className="sub small br-note">미국, 일본, 대만에 지사를 열면 현지 선수를 영입해 이곳에서 따로 관리합니다.</p><BranchNeeds /></Panel>}</div>;
}
function Roster({ at }: { at: Seat }) {
  const g = useGame();
  const [q, setQ] = useState(''), mob = useMobile();
  const { key, desc, Th, set } = useSort<'ovr' | 'pot' | 'up' | 'trust' | 'salary' | 'end' | 'age'>('ovr');
  const val = (p: Player) => (key === 'salary' ? p.contract?.salary ?? 0 : key === 'end' ? Date.parse(p.agent!.end) : key === 'age' ? ageOf(g, p) : key === 'up' ? up(p) : key === 'pot' ? potOf(p) ?? 0 : p[key]);
  const all = seated(g, at), list = all.filter((p) => p.name.includes(q.trim())).sort((a, b) => (val(b) - val(a)) * (desc ? 1 : -1));
  return (
    <Panel title={`${at === 'home' ? (hasBranch(g) ? '한국 선수' : '소속 선수') : `${BRANCHES[at].land} 지사 선수`} ${seatText(g, at)}`} extra={all.length > 5 ? <input className="find" aria-label="소속 선수 이름 검색" placeholder="이름 검색" value={q} onChange={(e) => setQ(e.target.value)} /> : undefined} flush>
      {all.length && mob ? <><div className="m-sort pad"><SortBar value={key} desc={desc} set={set} opts={[['ovr', 'OVR'], ['pot', 'POT'], ['up', 'OVR 변화'], ['trust', '신뢰도'], ['salary', '연봉'], ['end', '에이전트 계약 만료'], ['age', '나이']]} /></div>
        <ul className="pcs">{list.map((p) => { const left = diffDays(g.date, p.agent!.end); return (
          <PlayerTile key={p.id} p={p} tags={p.injury && <span className="tag bad">부상</span>} sub={<>{p.school ? <span>{p.school.name} {p.school.grade}학년</span> : <NowAt p={p} />}<span>{p.status === '프로' ? squadOf(p) : p.school ? '' : p.status} {ageOf(g, p)}세</span></>} line={recentText(g, p)}>
            <Fact name="신뢰도"><Trust v={p.trust} /></Fact><Fact name="연봉">{p.contract ? won(p.contract.salary) : '-'}</Fact><Fact name={`에이전트 계약 ${p.agent!.fee}%`}><span className={left <= 60 ? 'bad' : ''}>{p.agent!.end.slice(0, 7).replace('-', '.')}까지</span></Fact>
            {activeNeg(g, p.id) && <button type="button" className="btn sm pri" onClick={() => go('nego')}>협상 중</button>}
          </PlayerTile>); })}</ul></> : all.length ? <div className="scroll fit"><table><thead><tr><th>선수</th><th>소속</th><Th k="age" cls="r hm">나이</Th><Th k="ovr" cls="r">OVR</Th><Th k="pot" cls="r">POT</Th><Th k="up" cls="r">변화</Th><Th k="salary" cls="r hm">연봉</Th><th className="hm">구단 계약</th><Th k="trust" cls="r">신뢰도</Th><Th k="end" cls="hm">에이전트 계약</Th><th className="hm">최근 성적</th></tr></thead>
        <tbody>{list.map((p) => { const left = diffDays(g.date, p.agent!.end), c = p.nextContract ?? p.contract; return (
          <tr key={p.id}><td><span className="who1"><Portrait p={p} size={40} /><span><PLink p={p} /> <Nat n={p.nationality} short /> <span className="sub small">{p.pos}</span> <AbroadMark p={p} /> <DutyTag p={p} /><FaTag p={p} />{p.injury && <> <span className="tag bad">부상</span></>}{activeNeg(g, p.id) && <> <button className="tag gold" onClick={() => go('nego')}>협상 중</button></>}</span></span></td><td>{p.school ? p.school.name : <NowAt p={p} />} <span className="sub small hm">{p.status === '프로' ? squadOf(p) : p.school ? `${p.school.grade}학년` : p.status}</span></td><td className="r hm">{ageOf(g, p)}</td><td className="r b">{p.ovr}</td><td className="r b gold">{potOf(p)}</td><td className="r"><Delta p={p} /></td><td className="r hm">{p.contract ? won(p.contract.salary) : '-'}</td><td className="hm nw">{c ? `${c.endYear}년까지` : '-'}</td><td className="r"><Trust v={p.trust} /></td><td className="hm nw"><span className={left <= 60 ? 'bad' : ''}>{fmtDate(p.agent!.end)}</span> <span className="sub small">{p.agent!.fee}%</span></td><td className="hm recl">{recentText(g, p)}</td></tr>); })}</tbody></table></div>
        : <Empty>아직 {at === 'home' ? '소속 선수가' : '영입한 현지 선수가'} 없습니다. <button className="link gold" onClick={() => (at === 'home' ? go('scout') : openScout('away'))}>선수 발굴에서 찾아보기</button></Empty>}
    </Panel>
  );
}

/* ---------- 선수 발굴 ---------- */
type Pool = 'amateur' | 'indie' | 'pro' | 'free' | 'away' | 'star' | 'finds';
const POOLS: [Pool, string][] = [['amateur', '고교·대학 유망주'], ['indie', '독립리그'], ['pro', '프로 선수'], ['free', 'FA·무소속'], ['away', '해외 선수'], ['star', '관심 선수'], ['finds', '발굴 보고서']];
const inPool: Record<Pool, (p: Player) => boolean> = {
  amateur: (p) => p.status === '아마추어', indie, pro: (p) => p.status === '프로', free: (p) => p.status === '무소속' && !indie(p), away: (p) => p.status === '해외' && isNative(p), star: (p) => !!p.shortlist && p.status !== '은퇴', finds: () => false,
};
const init = { q: '', pos: '', team: '', age: '', ovr: '', open: true };
let kept = { pool: 'amateur' as Pool, f: { ...init } };
/** 다른 화면에서 분류를 정해 선수 발굴을 연다 */
function openScout(pool: Pool) { kept = { pool, f: { ...init } }; go('scout'); }
const up = (p: Player) => (p.lastOvr === undefined ? -99 : p.ovr - p.lastOvr);

export function Scout() {
  const [pool, setPool0] = useState(kept.pool);
  const setPool = (p: Pool) => { kept.pool = p; setPool0(p); }, mob = useMobile();
  return <div className="page">{mob && <ManTabs at="scout" />}<Tabs label="선수 분류" value={pool} onChange={setPool} tabs={POOLS} />{pool === 'amateur' ? <Missions kinds={['고교', '대학']} /> : pool === 'indie' ? <Missions kinds={['독립리그']} /> : pool === 'pro' ? <Missions kinds={['1군', '2군']} /> : pool === 'free' ? <Missions kinds={['무소속']} /> : pool === 'away' ? <><Missions kinds={['미국']} /><Missions kinds={['일본']} /><Missions kinds={['대만']} /></> : pool === 'finds' ? <Missions kinds={['고교', '대학', '독립리그', '1군', '2군', '무소속']} /> : null}{pool === 'finds' ? <Finds /> : <PlayerList key={pool} pool={pool} />}</div>;
}
const Chance = ({ v }: { v: number }) => <><Level odds={v} /> <span className="sub small num hm">{Math.round(v * 100)}%</span></>;
function Missions({ kinds }: { kinds: ScoutMission['focus'][] }) {
  const g = useGame();
  const lock = kinds.every((k) => missionLock(g, k)) ? missionLock(g, kinds.at(-1)!) : null, later = !lock && kinds.includes('1군') ? missionLock(g, '1군') : null;
  const land = ['미국', '일본', '대만'].includes(kinds[0]), cost = missionCost(kinds[0]);
  if (lock && land) return <section className="panel mission"><div className="grow"><b>{kinds[0]} 선수</b><p className="sub small">{lock}</p></div><button className="btn" onClick={openBranches}>해외 지사 보기</button></section>;
  if (lock) return <section className="panel mission"><div className="grow"><b>아직 영입할 수 없습니다</b><p className="sub small">{lock} 유망주를 영입해 드래프트와 신인 계약을 도우면 회사가 성장합니다.</p></div></section>;
  const again = scoutAgain(g, kinds[0]), why = again ? `${fmtShort(again)}부터 다시 할 수 있습니다.` : g.missions.length >= missionLimit(g) ? '' : g.agency.ap < 2 ? '활동력이 부족합니다. 월요일에 회복됩니다.' : g.agency.cash < cost ? '자금이 부족합니다.' : '';
  const full = g.missions.length >= missionLimit(g);
  return (
    <section className="panel mission" data-tour="mission"><div className="grow"><b>{land ? `${kinds[0]} 지사 스카우팅` : '스카우팅'}</b><p className="sub small">{g.missions.some((m) => !land || m.focus === kinds[0]) ? g.missions.filter((m) => !land || m.focus === kinds[0]).map((m) => `${m.focus} 발굴 중, ${fmtShort(m.due)} 완료`).join(' / ') : `일주일쯤 뒤 선수 ${MISSION_FINDS}명의 발굴 보고서가 도착합니다. 비용 ${won(cost)}, 활동력 2, 한 달에 한 번`}{why && <span className="gold"> {why}</span>}</p>{!!g.probes?.length && <p className="sub small gold">{probeLine(g)}</p>}{later && <p className="sub small">{later}</p>}</div>
      {kinds.filter((k) => kinds.length === 1 || !missionLock(g, k)).map((k) => <button key={k} className="btn" disabled={full || !!why} onClick={() => act((s) => startMission(s, k))}>{again ? `${k} 발굴, ${fmtShort(again)}부터` : `${k} 발굴 시작`}</button>)}</section>
  );
}
function PlayerList({ pool }: { pool: Pool }) {
  const g = useGame();
  const [f, setF0] = useState(kept.f), mob = useMobile(), PAGE = mob ? 20 : 40;
  const [page, setPage] = useState(0);
  const setF = (p: Partial<typeof init>) => { kept.f = { ...f, ...p }; setF0(kept.f); setPage(0); };
  const { key, desc, Th, set } = useSort<'ovr' | 'look' | 'up' | 'age' | 'value' | 'salary' | 'chance'>('ovr');
  const star = pool === 'star';
  const list = useMemo(() => {
    const [a0, a1] = f.age ? f.age.split('-').map(Number) : [0, 99];
    return Object.values(g.players).filter((p) => {
      if (p.agencyId === 'me' || !inPool[pool](p) || (!star && !found(p))) return false;
      if (f.q && !p.name.includes(f.q.trim())) return false;
      if (f.pos && (f.pos === 'P' ? !isPitcher(p) : f.pos === 'H' ? isPitcher(p) : p.pos !== f.pos)) return false;
      if (pool === 'pro' && f.team && p.teamId !== f.team) return false;
      const a = ageOf(g, p);
      if (a < a0 || a > a1 || (f.ovr && p.ovr < Number(f.ovr))) return false;
      return !f.open || star || !recruitBlock(g, p);
    }).map((p) => { return { p, s: key === 'ovr' ? p.ovr : key === 'look' ? lookOf(g, p)?.mid ?? 0 : key === 'up' ? up(p) : key === 'age' ? ageOf(g, p) : key === 'value' ? marketValue(g, p) : key === 'chance' ? wishOdds(g, p) : p.contract?.salary ?? 0 }; })
      .sort((a, b) => (b.s - a.s) * (desc ? 1 : -1));
  }, [g, f, key, desc, pool, star]);
  const known = star || Object.values(g.players).some((p) => p.agencyId !== 'me' && inPool[pool](p) && found(p));
  const pages = Math.max(1, Math.ceil(list.length / PAGE)), at = Math.min(page, pages - 1);
  const sel = (label: string, k: 'pos' | 'team' | 'age' | 'ovr', opts: [string, string][]) => (
    <label className="field"><span>{label}</span><select value={f[k]} onChange={(e) => setF({ [k]: e.target.value })}>{opts.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select></label>
  );
  const more = [f.team, f.age, f.ovr].filter(Boolean).length;
  const turn = (to: number) => { setPage(to); if (mob) document.querySelector('[data-tour=list]')?.scrollIntoView({ block: 'start' }); };
  return (
    <Panel title={`${POOLS.find((x) => x[0] === pool)![1]} ${list.length}명`} tour="list" extra={!star && <label className="row"><input type="checkbox" checked={f.open} onChange={(e) => setF({ open: e.target.checked })} />지금 제안할 수 있는 선수만</label>} flush>
      <div className="body stack" style={{ borderBottom: '1px solid var(--line)', gap: 8 }}>
        <div className="quick"><input aria-label="이름 검색" placeholder="이름 검색" value={f.q} onChange={(e) => setF({ q: e.target.value })} /><select aria-label="포지션" value={f.pos} onChange={(e) => setF({ pos: e.target.value })}>{[['', '전체 포지션'], ['P', '투수 전체'], ['H', '야수 전체'], ...['SP', 'RP', 'C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF'].map((x) => [x, x])].map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select></div>
        <details open={more > 0 || undefined}><summary>상세 조건{more ? ` ${more}개 적용` : ''}</summary><div className="filters">
          {pool === 'pro' && sel('소속', 'team', [['', '전체'], ...TEAMS.map((t) => [t.id, t.name] as [string, string])])}
          {sel('나이', 'age', [['', '전체'], ['0-20', '20세 이하'], ['21-25', '21~25세'], ['26-30', '26~30세'], ['31-99', '31세 이상']])}
          {sel('최소 OVR', 'ovr', [['', '전체'], ...[45, 50, 55, 60, 65, 70, 75, 80].map((x) => [`${x}`, `${x} 이상`] as [string, string])])}
          <button className="btn" onClick={() => setF(init)}>조건 초기화</button></div></details>
        {mob && <SortBar value={key} desc={desc} set={set} opts={[['ovr', 'OVR'], ['look', 'POT 조사'], ['up', 'OVR 변화'], ['age', '나이'], ['value', '시장 가치'], ...(pool !== 'amateur' ? [['salary', '연봉'] as ['salary', string]] : []), ['chance', '영입 확률']]} />}
      </div>
      {list.length && mob ? <ul className="pcs">{list.slice(at * PAGE, at * PAGE + PAGE).map(({ p }) => { const no = !!recruitBlock(g, p); return (
        <PlayerTile key={p.id} p={p} sub={<>{p.school ? <span>{p.school.name} {p.school.grade}학년</span> : <NowAt p={p} />}<span>{p.status === '프로' ? squadOf(p) : p.faMarket ? 'FA' : p.indie ? <Indie name={p.indie} /> : ''} {ageOf(g, p)}세</span></>} line={<>에이전시 {agencyLabel(g, p)}</>}>
          <button type="button" className="pc-star" aria-label={`${p.name} 관심 선수`} aria-pressed={!!p.shortlist} onClick={() => act((s) => { s.players[p.id].shortlist = !p.shortlist; })}>{p.shortlist ? '★' : '☆'}</button>
          <Fact name="시장 가치">{won(marketValue(g, p))}</Fact>{pool === 'away' && p.contract && <><Fact name="연봉">{won(p.contract.salary)}</Fact><Fact name="계약">{p.contract.endYear}년까지</Fact></>}{!no && <Fact name="영입 난이도"><Level odds={wishOdds(g, p)} /></Fact>}
          {no ? <button type="button" className="btn sm" onClick={() => openPlayer(p.id)}>보기</button> : <button type="button" className="btn sm pri" onClick={() => openPlayer(p.id, 'deal')}>영입</button>}
        </PlayerTile>); })}</ul> : list.length ? <div className="scroll fit"><table><thead><tr><th><span className="sr">관심</span></th><th>선수</th><th>소속</th><Th k="age" cls="r hm">나이</Th><Th k="ovr" cls="r">OVR</Th><Th k="look" cls="r">POT 조사</Th><Th k="up" cls="r">변화</Th>{pool !== 'amateur' && <Th k="salary" cls="r hm">연봉</Th>}<Th k="value" cls="r hm">시장 가치</Th><Th k="chance" cls="r">영입 난이도</Th><th className="hm">에이전시</th><th /></tr></thead>
        <tbody>{list.slice(at * PAGE, at * PAGE + PAGE).map(({ p }) => { const no = !!recruitBlock(g, p); return (
          <tr key={p.id}><td><button className="link star" aria-label={`${p.name} 관심 선수`} aria-pressed={!!p.shortlist} onClick={() => act((s) => { s.players[p.id].shortlist = !p.shortlist; })}><span className={p.shortlist ? 'gold' : 'sub'}>{p.shortlist ? '★' : '☆'}</span></button></td>
            <td><PLink p={p} /> <Nat n={p.nationality} short /> <span className="sub small">{p.pos}</span> <AbroadMark p={p} /> <DutyTag p={p} /><FaTag p={p} /></td><td>{p.school ? <span className="nw">{p.school.name} <span className="sub small hm">{p.school.grade}학년</span></span> : <><NowAt p={p} /> <span className="sub small hm">{p.status === '프로' ? squadOf(p) : p.faMarket ? 'FA' : p.indie ? <Indie name={p.indie} /> : ''}</span></>}</td><td className="r hm">{ageOf(g, p)}</td><td className="r b">{p.ovr}{pool === 'away' && <div className="sub small nw">{levelText(p)}</div>}</td><td className="r"><LookTag p={p} /></td><td className="r"><Delta p={p} /></td>{pool !== 'amateur' && <td className="r hm">{p.contract ? won(p.contract.salary) : '-'}{pool === 'away' && p.contract && <div className="sub small">{p.contract.endYear}년까지</div>}</td>}<td className="r hm">{won(marketValue(g, p))}</td><td className="r">{no ? <span className="sub">-</span> : <Chance v={wishOdds(g, p)} />}</td><td className="hm small">{agencyLabel(g, p)}</td>
            <td className="r">{no ? <button className="btn sm" onClick={() => openPlayer(p.id)}>보기</button> : <button className="btn sm pri" onClick={() => openPlayer(p.id, 'deal')}>영입</button>}</td></tr>); })}</tbody></table></div>
        : <Empty>{star ? '관심 선수가 없습니다. 스카우팅을 시작하거나 목록에서 별표를 누르세요.' : !known ? `아직 발굴한 선수가 없습니다. 스카우팅을 시작하면 일주일쯤 뒤 선수 ${MISSION_FINDS}명이 이곳에 나옵니다.` : (pool === 'pro' || pool === 'free') && recruitScope(g) < 2 ? '"지금 제안할 수 있는 선수만"을 끄면 발굴한 선수를 볼 수 있습니다.' : '조건에 맞는 선수가 없습니다. 조건을 줄이거나 초기화해 보세요.'}</Empty>}
      {pages > 1 && <div className="body row" style={{ justifyContent: 'center' }}><button className="btn sm" disabled={!at} onClick={() => turn(at - 1)}>이전</button><span className="num">{at + 1} / {pages}</span><button className="btn sm" disabled={at >= pages - 1} onClick={() => turn(at + 1)}>다음</button></div>}
    </Panel>
  );
}

/* ---------- 야구 뉴스 ---------- */
type NewsTab = 'news' | 'table' | 'futures' | 'abroad' | 'leaders' | 'games' | 'post' | 'past' | 'draft' | 'scouts' | 'school' | 'intl' | 'world';
const NEWS_SETS: NewsTab[][] = [['news'], ['table', 'futures', 'leaders', 'past'], ['games', 'post'], ['draft', 'scouts'], ['school', 'intl', 'world'], ['abroad']];
export function News() {
  const tab = useTab('news') as NewsTab;
  const view: Record<NewsTab, () => ReactNode> = { news: Feed, table: Standings, futures: Futures, abroad: Abroad, leaders: Leaders, games: Games, post: Post, past: Past, draft: DraftInfo, scouts: ClubScouts, school: HighSchool, intl: IntlCup, world: WorldRank };
  const View = view[tab], mob = useMobile(), set = near(NEWS_SETS, tab);
  const tabs: [NewsTab, string][] = [['news', '소식'], ['table', '순위'], ['futures', '퓨처스'], ['abroad', '해외'], ['leaders', '선수 기록'], ['games', '일정·결과'], ['post', '포스트시즌'], ['past', '역대 시즌'], ['draft', '드래프트'], ['scouts', '구단 스카우트'], ['school', '고교야구'], ['intl', '국제대회'], ['world', '세계 랭킹']];
  return <div className="page">{!mob ? <Tabs label="야구 뉴스" value={tab} onChange={(t) => setTab('news', t)} tabs={tabs} /> : tab === 'abroad' ? <><MobileBg k="lounge" /><DealTabs at="abroad" /></> : set.length > 1 && <Tabs label="야구 뉴스" value={tab} onChange={(t) => setTab('news', t)} tabs={set.map((k) => tabs.find((x) => x[0] === k)!)} />}<View /></div>;
}
