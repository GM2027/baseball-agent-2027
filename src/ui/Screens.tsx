import { useMemo, useState } from 'react';
import type { GameState, InboxItem, NewsCategory, Player } from '../engine/types';
import { MISSION_COST, OFFICES } from '../engine/data/config';
import { TEAMS, teamName, teamShort } from '../engine/data/teams';
import { ageOf, clients, clubOf, diffDays, fmtDate, fmtShort, isPitcher, josa, WEEK, weekday, won } from '../engine/util';
import { avg, era, ip, latestLine, lineText, ops, rate3, whip } from '../engine/stats';
import { marketValue, visible } from '../engine/value';
import { phase, resolveInbox, upcoming } from '../engine/advance';
import { expectedMonthlyFee, monthlyCosts, rentOf, summarize } from '../engine/finance';
import { GOALS, ORIGINS, PHILOSOPHY, SKILLS } from '../engine/founding';
import { missionLimit, recruitBlock, recruitChance, startMission, wishes } from '../engine/recruiting';
import { fire, hire, moveOffice } from '../engine/management';
import { ranking } from '../engine/rivals';
import { standings } from '../engine/season';
import { Confirm, Empty, Panel, Photo, PLink, Signed, Tabs, Team, Trust, useSort, type Ask } from './parts';
import { agencyLabel } from './PlayerCard';
import { Portrait } from './Portrait';
import { AgencyLogo, OfficePhoto } from './Brand';
import { goToGoal } from './Intro';
import { act, go, openPlayer, useGame } from './store';

/* ---------- 대시보드 ---------- */
export function Inbox() {
  const g = useGame();
  const [ask, setAsk] = useState<Ask | null>(null);
  const run = (it: InboxItem, opt: string) => {
    if ((it.type === 'agentExpiry' || it.type === 'notice') && opt === 'open') { openPlayer(it.playerId!); return; }
    act((s) => resolveInbox(s, it.id, opt));
  };
  const click = (it: InboxItem, o: InboxItem['options'][number]) => {
    if (o.id === 'defer' || o.id === 'refuse') setAsk({ title: `${it.title}: ${o.label}`, body: o.hint, yes: o.label, danger: true, run: () => run(it, o.id) });
    else run(it, o.id);
  };
  const list = [...g.inbox].sort((a, b) => Number(b.blocking) - Number(a.blocking));
  return (
    <Panel title="결재함" extra={g.inbox.length ? <span className="count">{g.inbox.length}</span> : undefined} flush>
      {list.length ? <ul className="items">{list.map((it) => (
        <li key={it.id} className="stack" style={{ gap: 7 }}>
          <div className="hd"><b>{it.title}</b>{it.blocking ? <span className="tag gold">처리 필요</span> : it.expires ? <span className="sub small nw">{fmtShort(it.expires)}까지</span> : null}</div>
          <p className="sub">{it.body}</p>
          <div className="row">{it.options.map((o) => <button key={o.id} title={o.hint} className={`btn sm ${o.primary ? 'pri' : ''}`} onClick={() => click(it, o)}>{o.label}{o.hint && o.id !== 'defer' && o.id !== 'refuse' ? <span style={{ fontWeight: 400 }}>{o.hint}</span> : null}</button>)}
            {it.type === 'negDeadline' && <button className="btn sm" onClick={() => go('nego')}>협상 화면</button>}</div>
        </li>
      ))}</ul> : <Empty>처리할 결재가 없습니다. 날짜를 진행하면 계약, 광고, 운영비 결재가 이곳에 도착합니다.</Empty>}
      <Confirm ask={ask} onClose={() => setAsk(null)} />
    </Panel>
  );
}

export function Dashboard() {
  const g = useGame();
  const mine = clients(g).sort((a, b) => b.ovr - a.ovr);
  const cost = monthlyCosts(g).total, fee = expectedMonthlyFee(g);
  const y = summarize(g, `${g.year}-01-01`, g.date);
  const rank = ranking(g).find((r) => r.id === 'me')!.rank;
  const news = [...g.news].sort((a, b) => Number(b.mine) - Number(a.mine) || 0).filter((n) => diffDays(n.date, g.date) <= 21).slice(0, 7);
  return (
    <div className="page"><div className="two">
      <div className="stack">
        {!mine.length && <Panel title="첫 선수를 찾아보세요"><p>선수 시장에서 조건에 맞는 선수를 고르고 계약을 제안하세요. 명성이 낮을 때는 2군 선수나 아마추어 유망주, 소속 에이전시가 없는 선수의 성공률이 높습니다.</p><div className="row" style={{ marginTop: 10 }}><button className="btn pri" onClick={() => go('market')}>선수 시장 열기</button><button className="btn" onClick={() => go('scout')}>유망주 발굴</button></div></Panel>}
        {g.agency.firstGoal && !g.agency.firstGoalDone && <Panel title="첫 영입 목표" extra={<button className="btn sm pri" onClick={() => goToGoal(g.agency.firstGoal!)}>선수 찾기</button>}><b>{GOALS[g.agency.firstGoal].label}</b><p className="sub">{GOALS[g.agency.firstGoal].desc} 달성하면 명성이 오릅니다.</p></Panel>}
        <Inbox />
        {!!mine.length && <Panel title={`소속 선수 ${mine.length}명`} extra={<button className="btn sm" onClick={() => go('clients')}>전체 보기</button>} flush>
          <div className="scroll"><table><thead><tr><th>선수</th><th>소속</th><th className="r">OVR</th><th className="r">신뢰도</th><th className="hm">올해 성적</th></tr></thead>
            <tbody>{mine.slice(0, 8).map((p) => <tr key={p.id}><td><PLink p={p} /> <span className="sub small">{p.pos}</span></td><td><Team id={clubOf(p)} /></td><td className="r">{p.ovr}</td><td className="r"><Trust v={p.trust} /></td><td className="hm small">{lineText(p.bat ?? p.osBat, p.pit ?? p.osPit)}</td></tr>)}</tbody></table></div></Panel>}
      </div>
      <div className="stack">
        <Panel title="경영 현황"><dl className="kv">
          <dt>업계 순위</dt><dd><b className="gold">{rank}위</b> / 51</dd><dt>올해 수입</dt><dd className="num good">{won(y.revenue)}</dd><dt>올해 지출</dt><dd className="num bad">{won(y.expense)}</dd>
          <dt>월 연봉 수수료 (2~11월)</dt><dd className="num">{won(fee)}</dd><dt>월 운영비</dt><dd className="num">{won(cost)}</dd>
          {g.agency.overdue > 0 && <><dt className="bad">미납금</dt><dd className="num bad">{won(g.agency.overdue)}</dd></>}</dl></Panel>
        <Panel title="다가오는 일정"><dl className="kv">{upcoming(g, 5).map((e) => <div key={e.date + e.name} style={{ display: 'contents' }}><dt className="num">{fmtShort(e.date)}</dt><dd>{e.name} <span className="sub small">{diffDays(g.date, e.date)}일 뒤</span></dd></div>)}</dl></Panel>
        <Panel title="최근 소식" extra={<button className="btn sm" onClick={() => go('news')}>뉴스</button>} flush>{news.length ? <ul className="items">{news.map((n) => <li key={n.id}><span className={n.mine ? 'gold b' : ''}>{n.title}</span> <span className="sub small num nw">{fmtShort(n.date)}</span></li>)}</ul> : <Empty>최근 3주간 소식이 없습니다.</Empty>}</Panel>
      </div>
    </div></div>
  );
}

/* ---------- 소속 선수 ---------- */
export function Clients() {
  const g = useGame();
  const { key, desc, Th } = useSort<'ovr' | 'trust' | 'salary' | 'end' | 'age' | 'fame'>('ovr');
  const val = (p: Player) => (key === 'salary' ? p.contract?.salary ?? 0 : key === 'end' ? Date.parse(p.agent!.end) : key === 'age' ? ageOf(g, p) : p[key]);
  const list = clients(g).sort((a, b) => (val(b) - val(a)) * (desc ? 1 : -1));
  const o = OFFICES[g.agency.office];
  return (
    <div className="page"><Panel title={`소속 선수 ${list.length} / ${o.clients}명`} extra={<span className="sub small">이름을 누르면 면담, 훈련, 광고, 재계약을 할 수 있습니다.</span>} flush>
      {list.length ? <div className="scroll"><table><thead><tr><th>선수</th><th>소속</th><Th k="age" cls="r hm">나이</Th><Th k="ovr" cls="r">OVR</Th><th className="r">POT</th><Th k="salary" cls="r">연봉</Th><Th k="trust" cls="r">신뢰도</Th><Th k="fame" cls="r hm">인지도</Th><Th k="end" cls="hm">에이전트 계약</Th><th className="hm">성적</th></tr></thead>
        <tbody>{list.map((p) => { const l = latestLine(p); const left = diffDays(g.date, p.agent!.end); return (
          <tr key={p.id}><td><Portrait p={p} size={40} /> <PLink p={p} /> <span className="sub small">{p.pos}</span>{p.injury && <> <span className="tag bad">부상</span></>}</td><td><Team id={clubOf(p)} /> <span className="sub small">{p.status === '프로' ? p.squad : p.status}</span></td><td className="r hm">{ageOf(g, p)}</td><td className="r b">{p.ovr}</td><td className="r">{p.pot}</td><td className="r">{p.contract ? won(p.contract.salary) : '-'}</td><td className="r"><Trust v={p.trust} /></td><td className="r hm">{p.fame}</td><td className="hm nw"><span className={left <= 60 ? 'bad' : ''}>{fmtDate(p.agent!.end)}</span> <span className="sub small">{p.agent!.fee}%</span></td><td className="hm small">{lineText(l.bat, l.pit)}</td></tr>); })}</tbody></table></div>
        : <Empty>아직 소속 선수가 없습니다. <button className="link gold" onClick={() => go('market')}>선수 시장에서 영입하기</button></Empty>}
    </Panel></div>
  );
}

/* ---------- 선수 시장 ---------- */
const PAGE = 40;
const init = { q: '', status: '', pos: '', team: '', age: '', ovr: '', access: 'open', short: false };
let kept = { ...init };
/** 다른 화면에서 조건을 정해 선수 시장을 연다 */
export const presetMarket = (p: Partial<typeof init>) => { kept = { ...init, ...p }; };
/** 선수가 원하는 조건을 그대로 제시했을 때의 성공률 */
const odds = (g: GameState, p: Player) => { const w = wishes(g, p); return recruitChance(g, p, w.fee, w.years); };
export function Market() {
  const g = useGame();
  const [f, setF0] = useState(kept);
  const [page, setPage] = useState(0);
  const setF = (p: Partial<typeof init>) => { kept = { ...f, ...p }; setF0(kept); setPage(0); };
  const { key, desc, Th } = useSort<'ovr' | 'pot' | 'age' | 'value' | 'salary' | 'chance'>('ovr');
  const list = useMemo(() => {
    const [a0, a1] = f.age ? f.age.split('-').map(Number) : [0, 99];
    const rows = Object.values(g.players).filter((p) => {
      if (p.agencyId === 'me' || (p.status === '은퇴' && f.status !== '은퇴')) return false;
      if (f.q && !p.name.includes(f.q.trim())) return false;
      if (f.status && (f.status === 'FA' ? !p.faMarket : p.status !== f.status)) return false;
      if (f.pos && (f.pos === 'P' ? !isPitcher(p) : f.pos === 'H' ? isPitcher(p) : p.pos !== f.pos)) return false;
      if (f.team && p.teamId !== f.team) return false;
      const a = ageOf(g, p);
      if (a < a0 || a > a1) return false;
      const v = visible(p, g.year);
      if (f.ovr && v.ovrLo < Number(f.ovr)) return false;
      if (f.short && !p.shortlist) return false;
      if (f.access === 'open' && recruitBlock(g, p)) return false;
      if (f.access === 'none' && p.agencyId) return false;
      return true;
    }).map((p) => { const v = visible(p, g.year); return { p, v, s: key === 'ovr' ? v.ovrLo : key === 'pot' ? (v.potLo + v.potHi) / 2 : key === 'age' ? ageOf(g, p) : key === 'value' ? marketValue(g, p) : key === 'chance' ? odds(g, p) : p.contract?.salary ?? 0 }; });
    return rows.sort((a, b) => (b.s - a.s) * (desc ? 1 : -1));
  }, [g, f, key, desc]);
  const pages = Math.max(1, Math.ceil(list.length / PAGE)), at = Math.min(page, pages - 1);
  const sel = (label: string, k: 'status' | 'pos' | 'team' | 'age' | 'ovr' | 'access', opts: [string, string][]) => (
    <label className="field"><span>{label}</span><select value={f[k]} onChange={(e) => setF({ [k]: e.target.value })}>{opts.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select></label>
  );
  return (
    <div className="page"><Panel title="선수 시장" extra={<span className="sub">{list.length}명</span>} flush>
      <div className="body filters" style={{ borderBottom: '1px solid var(--line)' }}>
        <label className="field"><span>이름</span><input value={f.q} placeholder="이름 검색" onChange={(e) => setF({ q: e.target.value })} /></label>
        {sel('영입 가능 여부', 'access', [['open', '지금 제안 가능'], ['none', '에이전시 없음'], ['', '전체 선수']])}
        {sel('신분', 'status', [['', '전체'], ['프로', '프로'], ['아마추어', '아마추어'], ['무소속', '무소속'], ['FA', 'FA'], ['해외', '해외'], ['은퇴', '은퇴']])}
        {sel('포지션', 'pos', [['', '전체'], ['P', '투수 전체'], ['H', '야수 전체'], ...['SP', 'RP', 'C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF'].map((x) => [x, x] as [string, string])])}
        {sel('구단', 'team', [['', '전체'], ...TEAMS.map((t) => [t.id, t.name] as [string, string])])}
        {sel('나이', 'age', [['', '전체'], ['0-20', '20세 이하'], ['21-25', '21~25세'], ['26-30', '26~30세'], ['31-99', '31세 이상']])}
        {sel('최소 OVR', 'ovr', [['', '전체'], ...[45, 50, 55, 60, 65, 70, 75, 80].map((x) => [`${x}`, `${x} 이상`] as [string, string])])}
        <label className="row" style={{ minHeight: 34 }}><input type="checkbox" checked={f.short} onChange={(e) => setF({ short: e.target.checked })} />관심 선수만</label>
        <button className="btn" onClick={() => setF(init)}>조건 초기화</button>
      </div>
      {list.length ? <PlayerTable rows={list.slice(at * PAGE, at * PAGE + PAGE).map((x) => x.p)} Th={Th} /> : <Empty>조건에 맞는 선수가 없습니다. 조건을 줄이거나 초기화해 보세요.</Empty>}
      {pages > 1 && <div className="body row" style={{ justifyContent: 'center' }}><button className="btn sm" disabled={!at} onClick={() => setPage(at - 1)}>이전</button><span className="num">{at + 1} / {pages}</span><button className="btn sm" disabled={at >= pages - 1} onClick={() => setPage(at + 1)}>다음</button></div>}
    </Panel></div>
  );
}
type SortTh = ReturnType<typeof useSort<'ovr' | 'pot' | 'age' | 'value' | 'salary' | 'chance'>>['Th'];
function PlayerTable({ rows, Th }: { rows: Player[]; Th?: SortTh }) {
  const g = useGame();
  const H = Th ?? (({ children, cls }: { k: string; children: React.ReactNode; cls?: string }) => <th className={cls}>{children}</th>);
  return (
    <div className="scroll"><table><thead><tr><th><span className="sr">관심</span></th><th>선수</th><th>소속</th><H k="age" cls="r hm">나이</H><H k="ovr" cls="r">OVR</H><H k="pot" cls="r">POT</H><H k="salary" cls="r hm">연봉</H><H k="value" cls="r hm">시장 가치</H><H k="chance" cls="r">성공률</H><th className="hm">에이전시</th><th /></tr></thead>
      <tbody>{rows.map((p) => { const v = visible(p, g.year); return (
        <tr key={p.id}><td><button className="link" aria-label={`${p.name} 관심 선수`} aria-pressed={!!p.shortlist} onClick={() => act((s) => { s.players[p.id].shortlist = !p.shortlist; })}><span className={p.shortlist ? 'gold' : 'sub'}>{p.shortlist ? '★' : '☆'}</span></button></td>
          <td><PLink p={p} /> <span className="sub small">{p.pos}</span></td><td>{p.school ? <span className="nw">{p.school.name}</span> : <Team id={clubOf(p)} />} {p.status === '프로' && <span className="sub small">{p.squad}</span>}</td><td className="r hm">{ageOf(g, p)}</td><td className="r b">{v.ovr}</td><td className="r">{v.pot}</td><td className="r hm">{p.contract ? won(p.contract.salary) : '-'}</td><td className="r hm">{won(marketValue(g, p))}</td><td className="r">{recruitBlock(g, p) ? <span className="sub">-</span> : `${Math.round(odds(g, p) * 100)}%`}</td><td className="hm small">{agencyLabel(g, p)}</td>
          <td className="r"><button className="btn sm" onClick={() => openPlayer(p.id)}>상세</button></td></tr>); })}</tbody></table></div>
  );
}

/* ---------- 스카우팅 ---------- */
export function Scouting() {
  const g = useGame();
  const short = Object.values(g.players).filter((p) => p.shortlist && p.agencyId !== 'me' && p.status !== '은퇴').sort((a, b) => visible(b, g.year).potHi - visible(a, g.year).potHi);
  const full = g.missions.length >= missionLimit(g);
  const why = full ? '진행 중인 발굴이 끝나면 다시 시작할 수 있습니다.' : g.agency.ap < 2 ? '활동력이 부족합니다. 월요일에 회복됩니다.' : g.agency.cash < MISSION_COST ? '자금이 부족합니다.' : '';
  return (
    <div className="page">
      <Panel title="유망주 발굴" extra={<span className="sub small">진행 {g.missions.length} / {missionLimit(g)}</span>}>
        <div className="stack">
          <p className="sub">약 일주일 동안 현장을 돌며 잠재력 높은 선수 3명을 찾습니다. 스카우터를 고용하면 정확도가 오르고 동시에 여러 건을 진행할 수 있습니다.</p>
          <div className="row">{(['고교', '대학', '2군'] as const).map((k) => <button key={k} className="btn" disabled={!!why} onClick={() => act((s) => startMission(s, k))}>{k} 발굴</button>)}<span className="sub small">1건당 {won(MISSION_COST)}, 활동력 2</span></div>
          {why && <p className="small gold">{why}</p>}
          {g.missions.map((m) => <p key={m.id}>{m.focus} 발굴 진행 중, {fmtShort(m.due)} 완료 예정</p>)}
        </div>
      </Panel>
      <Panel title={`관심 선수 ${short.length}명`} flush>{short.length ? <PlayerTable rows={short} /> : <Empty>관심 선수가 없습니다. 발굴을 시작하거나 선수 시장에서 별표를 눌러 등록하세요.</Empty>}</Panel>
    </div>
  );
}

/* ---------- 리그 ---------- */
export function League() {
  const g = useGame();
  const [tab, setTab] = useState<'table' | 'leaders' | 'games' | 'post' | 'history'>('table');
  return (
    <div className="page"><Tabs label="리그" value={tab} onChange={setTab} tabs={[['table', '순위'], ['leaders', '선수 기록'], ['games', '일정·결과'], ['post', '포스트시즌'], ['history', '역대 시즌']]} />
      {tab === 'table' && <Panel title={`${g.year} 정규시즌 순위`} extra={<span className="sub small">{phase(g)}</span>} flush><div className="scroll"><table><thead><tr><th className="r">순위</th><th>구단</th><th className="r">경기</th><th className="r">승</th><th className="r">패</th><th className="r">무</th><th className="r">승률</th><th className="r">승차</th><th className="r hm">득점</th><th className="r hm">실점</th><th className="r">연속</th></tr></thead>
        <tbody>{standings(g).map((t) => <tr key={t.id}><td className="r">{t.rank}</td><td><Team id={t.id} /></td><td className="r">{t.w + t.l + t.t}</td><td className="r">{t.w}</td><td className="r">{t.l}</td><td className="r">{t.t}</td><td className="r b">{rate3(t.pct)}</td><td className="r">{t.gb || '-'}</td><td className="r hm">{t.rs}</td><td className="r hm">{t.ra}</td><td className="r">{t.streak ? `${Math.abs(t.streak)}${t.streak > 0 ? '승' : '패'}` : '-'}</td></tr>)}</tbody></table></div></Panel>}
      {tab === 'leaders' && <Leaders />}{tab === 'games' && <Games />}{tab === 'post' && <Post />}
      {tab === 'history' && (g.history.length ? g.history.map((h) => <Panel key={h.year} title={`${h.year}시즌 우승 ${teamName(h.champion)}`} extra={<span className="sub small">우리 에이전시 {h.agencyRank}위</span>} flush><div className="scroll"><table><tbody>{h.awards.map((a, i) => { const p = g.players[a.playerId]; return <tr key={i}><td className="sub nw">{a.name}</td><td>{p ? <PLink p={p} /> : a.playerName}</td><td><Team id={a.teamId} /></td><td className="r">{a.note}</td></tr>; })}</tbody></table></div></Panel>) : <Panel title="역대 시즌"><p className="sub">첫 시즌이 끝나면 우승 팀과 수상자가 기록됩니다.</p></Panel>)}
    </div>
  );
}

function Leaders() {
  const g = useGame();
  const years = useMemo(() => [...new Set(Object.values(g.players).flatMap((p) => p.career.map((c) => c.year)))].sort((a, b) => b - a), [g]);
  const live = Object.values(g.players).some((p) => p.bat || p.pit);
  const [year, setYear] = useState(live ? 0 : years[0]);
  const [kind, setKind] = useState<'bat' | 'pit'>('bat');
  const [team, setTeam] = useState('');
  const b = useSort<'avg' | 'hr' | 'rbi' | 'h' | 'sb' | 'ops' | 'pa'>('ops');
  const t = useSort<'era' | 'w' | 'so' | 'sv' | 'hld' | 'outs' | 'whip'>('era', false);
  const rows = Object.values(g.players).flatMap((p) => { const r = year ? p.career.find((c) => c.year === year) : { teamId: p.teamId, bat: p.bat, pit: p.pit }; return r && (!team || r.teamId === team) ? [{ p, teamId: r.teamId, bat: r.bat, pit: r.pit }] : []; });
  const teamG = year ? 144 : Math.max(1, ...Object.values(g.teams).map((x) => x.w + x.l + x.t));
  const bats = rows.filter((r) => r.bat && (b.key === 'avg' || b.key === 'ops' ? r.bat.pa >= teamG * 3.1 : r.bat.pa > 0));
  const pits = rows.filter((r) => r.pit && (t.key === 'era' || t.key === 'whip' ? r.pit.outs >= teamG * 3 : r.pit.bf > 0));
  const bv = (r: (typeof rows)[number]) => (b.key === 'avg' ? avg(r.bat!) : b.key === 'ops' ? ops(r.bat!) : r.bat![b.key]);
  const pv = (r: (typeof rows)[number]) => (t.key === 'era' ? era(r.pit!) : t.key === 'whip' ? whip(r.pit!) : r.pit![t.key]);
  bats.sort((x, y) => (bv(y) - bv(x)) * (b.desc ? 1 : -1)); pits.sort((x, y) => (pv(y) - pv(x)) * (t.desc ? 1 : -1));
  const cls = (p: Player) => (p.agencyId === 'me' ? 'me' : '');
  return (
    <Panel title="선수 기록" extra={<div className="row">
      <select aria-label="시즌" style={{ width: 'auto' }} value={year ?? ''} onChange={(e) => setYear(Number(e.target.value))}>{live && <option value={0}>{g.year} (진행 중)</option>}{years.map((y) => <option key={y} value={y}>{y}</option>)}</select>
      <select aria-label="기록 종류" style={{ width: 'auto' }} value={kind} onChange={(e) => setKind(e.target.value as 'bat')}><option value="bat">타자</option><option value="pit">투수</option></select>
      <select aria-label="구단" style={{ width: 'auto' }} value={team} onChange={(e) => setTeam(e.target.value)}><option value="">전체 구단</option>{TEAMS.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></div>} flush>
      {(kind === 'bat' ? bats : pits).length ? <div className="scroll">{kind === 'bat' ? <table><thead><tr><th className="r">#</th><th>선수</th><th>구단</th><th className="r hm">경기</th><b.Th k="pa" cls="r hm">타석</b.Th><b.Th k="avg" cls="r">타율</b.Th><b.Th k="h" cls="r hm">안타</b.Th><b.Th k="hr" cls="r">홈런</b.Th><b.Th k="rbi" cls="r">타점</b.Th><b.Th k="sb" cls="r">도루</b.Th><b.Th k="ops" cls="r">OPS</b.Th></tr></thead>
        <tbody>{bats.slice(0, 50).map((r, i) => <tr key={r.p.id} className={cls(r.p)}><td className="r">{i + 1}</td><td><PLink p={r.p} /></td><td><Team id={r.teamId} /></td><td className="r hm">{r.bat!.g}</td><td className="r hm">{r.bat!.pa}</td><td className="r">{rate3(avg(r.bat!))}</td><td className="r hm">{r.bat!.h}</td><td className="r">{r.bat!.hr}</td><td className="r">{r.bat!.rbi}</td><td className="r">{r.bat!.sb}</td><td className="r">{rate3(ops(r.bat!))}</td></tr>)}</tbody></table>
        : <table><thead><tr><th className="r">#</th><th>선수</th><th>구단</th><th className="r hm">경기</th><t.Th k="outs" cls="r">이닝</t.Th><t.Th k="era" cls="r">ERA</t.Th><t.Th k="w" cls="r">승</t.Th><th className="r">패</th><t.Th k="sv" cls="r">세</t.Th><t.Th k="hld" cls="r hm">홀드</t.Th><t.Th k="so" cls="r">삼진</t.Th><t.Th k="whip" cls="r hm">WHIP</t.Th></tr></thead>
          <tbody>{pits.slice(0, 50).map((r, i) => <tr key={r.p.id} className={cls(r.p)}><td className="r">{i + 1}</td><td><PLink p={r.p} /></td><td><Team id={r.teamId} /></td><td className="r hm">{r.pit!.g}</td><td className="r">{ip(r.pit!.outs)}</td><td className="r">{era(r.pit!).toFixed(2)}</td><td className="r">{r.pit!.w}</td><td className="r">{r.pit!.l}</td><td className="r">{r.pit!.sv}</td><td className="r hm">{r.pit!.hld}</td><td className="r">{r.pit!.so}</td><td className="r hm">{whip(r.pit!).toFixed(2)}</td></tr>)}</tbody></table>}</div> : <Empty>표시할 기록이 없습니다.</Empty>}
    </Panel>
  );
}

function Games() {
  const g = useGame();
  const days = useMemo(() => [...new Set(g.schedule.map((x) => x.d))], [g.schedule]);
  const near = Math.max(0, days.findIndex((d) => d >= g.date) === -1 ? days.length - 1 : days.findIndex((d) => d >= g.date));
  const [off, setOff] = useState(0);
  const at = Math.min(days.length - 1, Math.max(0, near + off)), d = days[at];
  return (
    <Panel title={`${fmtDate(d)} (${WEEK[weekday(d)]})`} extra={<div className="row"><button className="btn sm" disabled={!at} onClick={() => setOff(at - near - 1)}>이전 경기일</button><button className="btn sm" disabled={at >= days.length - 1} onClick={() => setOff(at - near + 1)}>다음 경기일</button></div>} flush>
      <table><thead><tr><th>원정</th><th className="r">점수</th><th>홈</th></tr></thead><tbody>{g.schedule.filter((x) => x.d === d).map((x) => <tr key={x.h}><td className={x.as > x.hs ? 'b' : ''}><Team id={x.a} /></td><td className="r">{x.done ? `${x.as} : ${x.hs}` : '예정'}</td><td className={x.hs > x.as ? 'b' : ''}><Team id={x.h} /></td></tr>)}</tbody></table>
    </Panel>
  );
}
function Post() {
  const g = useGame();
  if (!g.post) return <Panel title="포스트시즌"><p className="sub">정규시즌이 끝나면 상위 5개 팀이 우승을 다툽니다. 4위와 5위는 와일드카드 결정전부터 시작하고, 1위는 챔피언십 시리즈에 직행합니다.</p></Panel>;
  return <div className="stack">{g.post.champion && <p className="warn b">{g.year}시즌 우승: {teamName(g.post.champion)}</p>}{[...g.post.series].reverse().map((s) => <Panel key={s.round} title={s.name} extra={<b className="num">{teamShort(s.hi)} {s.hiW} : {s.loW} {teamShort(s.lo)}</b>} flush>{s.games.length ? <table><tbody>{s.games.map((x, i) => <tr key={i}><td className="sub nw">{i + 1}차전 {fmtShort(x.d)}</td><td><Team id={x.a} /></td><td className="r b">{x.as} : {x.hs}</td><td><Team id={x.h} /></td></tr>)}</tbody></table> : <Empty>{fmtShort(g.post!.next)} 1차전 예정</Empty>}</Panel>)}</div>;
}

/* ---------- 에이전시 경영 ---------- */
export function AgencyView() {
  const g = useGame();
  const [tab, setTab] = useState<'money' | 'staff' | 'office' | 'rank' | 'me'>('money');
  const [ask, setAsk] = useState<Ask | null>(null);
  const a = g.agency, o = OFFICES[a.office];
  return (
    <div className="page"><Tabs label="에이전시 경영" value={tab} onChange={setTab} tabs={[['money', '재정'], ['staff', '직원'], ['office', '사무실'], ['rank', '업계 순위'], ['me', '에이전트']]} />
      {tab === 'money' && <Money />}
      {tab === 'staff' && <div className="half">
        <Panel title={`직원 ${a.staff.length} / ${o.staff}명`} flush>{a.staff.length ? <ul className="items">{a.staff.map((x) => <li key={x.id} className="row"><div className="grow"><b>{x.name}</b> <span className="sub">{x.role}</span><div className="small num">능력 {x.skill} · 월급 {won(x.salary)}</div></div><button className="btn sm danger" onClick={() => setAsk({ title: `${x.name} 직원을 내보낼까요?`, body: `퇴직금으로 한 달 치 급여 ${won(x.salary)}을 지급합니다.`, yes: '퇴직 처리', danger: true, run: () => act((s) => fire(s, x.id)) })}>퇴직</button></li>)}</ul> : <Empty>아직 직원이 없습니다. 스카우터는 발굴, 계약 담당자는 연봉 협상, 홍보 담당자는 영입과 광고에 도움이 됩니다. 직원 1명당 주간 활동력도 2 늘어납니다.</Empty>}</Panel>
        <Panel title="지원자" extra={<span className="sub small">매월 1일 교체</span>} flush><ul className="items">{a.candidates.map((x) => <li key={x.id} className="row"><div className="grow"><b>{x.name}</b> <span className="sub">{x.role}</span><div className="small num">능력 {x.skill} · 월급 {won(x.salary)}</div></div><button className="btn sm" disabled={a.staff.length >= o.staff} onClick={() => setAsk({ title: `${x.name} ${x.role}, 채용할까요?`, body: `다음 달부터 매월 ${won(x.salary)}의 급여가 운영비 결재에 포함됩니다. 현재 자금은 ${won(a.cash)}입니다.`, yes: '채용', run: () => act((s) => hire(s, x.id)) })}>채용</button></li>)}</ul></Panel></div>}
      {tab === 'office' && <Panel title="사무실" flush><div className="onow"><OfficePhoto level={a.office} /><div><span className="sub small">현재 사무실{a.region && ` · ${a.region}`}</span><b>{o.name}</b></div></div><div className="scroll"><table><thead><tr><th>규모</th><th className="r">월 임대료</th><th className="r">직원</th><th className="r">선수</th><th className="r">이전 비용</th><th /></tr></thead><tbody>{OFFICES.map((x, i) => <tr key={x.name} className={i === a.office ? 'me' : ''}><td className="b nw"><span className="oname"><OfficePhoto level={i} /><span>{x.name}<small className="ocap">직원 {x.staff}명<br />선수 {x.clients}명</small></span></span></td><td className="r">{won(rentOf(g, i))}</td><td className="r">{x.staff}명</td><td className="r">{x.clients}명</td><td className="r">{i > a.office ? won(x.price) : '-'}</td><td className="r">{i === a.office ? <span className="tag gold">사용 중</span> : <button className="btn sm" disabled={i > a.office && a.cash < x.price} onClick={() => setAsk({ title: `${josa(x.name, '으로/로')} 이전할까요?`, body: `${i > a.office ? `이전 비용 ${won(x.price)}을 지금 지출합니다. ` : ''}월 임대료는 ${won(rentOf(g, i))}입니다.`, yes: '이전', run: () => act((s) => moveOffice(s, i)) })}>이전</button>}</td></tr>)}</tbody></table></div></Panel>}
      {tab === 'me' && <div className="half">
        <Panel title="에이전트"><dl className="kv"><dt>이름</dt><dd>{g.agent.name}</dd><dt>나이</dt><dd>{g.agent.age + g.year - Number(g.startDate.slice(0, 4))}세</dd>{g.agent.region && <><dt>출신 지역</dt><dd>{g.agent.region}</dd></>}{g.agent.origin && <><dt>이전 직업</dt><dd>{ORIGINS[g.agent.origin].label}</dd></>}</dl>
          <div className="skills" style={{ marginTop: 14 }}>{SKILLS.map(([k, label, hint]) => <div key={k}><div className="skill"><span>{label}</span><span className="bar"><i style={{ width: `${g.agent.skills[k]}%` }} /></span><b className="num">{Math.floor(g.agent.skills[k])}</b></div><p className="sub small">{hint}</p></div>)}</div></Panel>
        <Panel title="회사"><div className="row" style={{ gap: 14, alignItems: 'flex-start' }}><AgencyLogo a={a} size={64} /><dl className="kv grow"><dt>상호</dt><dd>{a.name}</dd>{a.region && <><dt>본사</dt><dd>{a.region}</dd></>}<dt>창립</dt><dd>{fmtDate(g.startDate)}</dd>{a.philosophy && <><dt>경영 철학</dt><dd>{PHILOSOPHY[a.philosophy].label}<div className="sub small">{PHILOSOPHY[a.philosophy].desc}</div></dd></>}</dl></div></Panel></div>}
      {tab === 'rank' && <Panel title="업계 순위" extra={<span className="sub small">명성과 소속 선수 연봉 총액 기준</span>} flush><div className="scroll"><table><thead><tr><th className="r">순위</th><th>에이전시</th><th className="r">명성</th><th className="r">선수</th><th className="r">연봉 총액</th><th className="r hm">자본</th><th className="hm">전문 분야</th><th className="hm">영업 성향</th><th className="r hm">협상력</th></tr></thead><tbody>{ranking(g).map((r) => <tr key={r.id} className={r.id === 'me' ? 'me' : ''}><td className="r">{r.rank}</td><td className="b">{r.name}</td><td className="r">{r.reputation.toFixed(1)}</td><td className="r">{r.n}</td><td className="r">{won(r.pay)}</td><td className="r hm">{won(r.cash)}</td><td className="hm">{r.specialty}</td><td className="hm">{r.style}</td><td className="r hm">{r.negotiation || '-'}</td></tr>)}</tbody></table></div></Panel>}
      <Confirm ask={ask} onClose={() => setAsk(null)} />
    </div>
  );
}
function Money() {
  const g = useGame();
  const [range, setRange] = useState('year');
  const [n, setN] = useState(60);
  const years = Array.from({ length: g.year - Number(g.startDate.slice(0, 4)) + 1 }, (_, i) => g.year - i);
  const ym = g.date.slice(0, 7);
  const [from, to] = range === 'all' ? ['0', '9'] : range === 'month' ? [`${ym}-01`, `${ym}-31`] : range === 'year' ? [`${g.year}-01-01`, `${g.year}-12-31`] : [`${range}-01-01`, `${range}-12-31`];
  const f = summarize(g, from, to);
  const list = g.ledger.filter((l) => l.date >= from && l.date <= to).reverse();
  return <div className="two">
    <Panel title="거래 내역" extra={<select aria-label="기간" style={{ width: 'auto' }} value={range} onChange={(e) => { setRange(e.target.value); setN(60); }}><option value="month">이번 달</option><option value="year">올해</option>{years.slice(1).map((y) => <option key={y} value={y}>{y}년</option>)}<option value="all">전체</option></select>} flush>
      {list.length ? <><div className="scroll"><table><thead><tr><th>날짜</th><th>내용</th><th className="r">금액</th><th className="r">잔액</th></tr></thead><tbody>{list.slice(0, n).map((l) => <tr key={l.key}><td className="num sub nw">{l.date.slice(2).replaceAll('-', '.')}</td><td>{l.memo}<div className="sub small">{l.category}</div></td><td className="r"><Signed v={l.amount} text={won(l.amount)} /></td><td className="r">{won(l.balance)}</td></tr>)}</tbody></table></div>{list.length > n && <div className="body"><button className="btn sm" onClick={() => setN(n + 100)}>더 보기</button></div>}</> : <Empty>이 기간에는 거래가 없습니다.</Empty>}
    </Panel>
    <Panel title="손익 요약"><dl className="kv">{Object.entries(f.by).sort((a, b) => b[1] - a[1]).map(([k, v]) => <div key={k} style={{ display: 'contents' }}><dt>{k}</dt><dd><Signed v={v} text={won(v)} /></dd></div>)}<dt>수입</dt><dd className="num">{won(f.revenue)}</dd><dt>지출</dt><dd className="num">{won(f.expense)}</dd><dt className="b">순이익</dt><dd className="b"><Signed v={f.net} text={won(f.net)} /></dd></dl></Panel>
  </div>;
}

/* ---------- 뉴스 ---------- */
export function News() {
  const g = useGame();
  const [cat, setCat] = useState<'mine' | 'all' | NewsCategory>('all');
  const [n, setN] = useState(40);
  const list = g.news.filter((x) => (cat === 'all' ? true : cat === 'mine' ? x.mine : x.category === cat));
  const cats: NewsCategory[] = ['리그', '계약', '에이전시', '선수', '드래프트', '부상', '업계'];
  return (
    <div className="page"><Tabs label="뉴스 분류" value={cat} onChange={(c) => { setCat(c); setN(40); }} tabs={[['all', '전체'], ['mine', '우리 소식'], ...cats.map((c) => [c, c] as const)]} />
      <section className="panel">{list.length ? <ul className="items">{list.slice(0, n).map((x) => { const p = x.playerId ? g.players[x.playerId] : undefined; const img = x.image ?? p?.photo; return (
        <li key={x.id} className="row" style={{ alignItems: 'flex-start', gap: 12, flexWrap: 'nowrap' }}>{img && <Photo small p={{ name: p?.name ?? x.title, photo: img }} />}<div className="grow"><div className="hd"><b className={x.mine ? 'gold' : ''}>{x.title}</b><span className="sub small num nw">{x.date.replaceAll('-', '.')}</span></div><p className="sub">{x.body}</p>{p && <button className="link small gold" onClick={() => openPlayer(p.id)}>{p.name} 보기</button>}</div></li>); })}</ul> : <Empty>이 분류의 소식이 아직 없습니다.</Empty>}
        {list.length > n && <div className="body"><button className="btn sm" onClick={() => setN(n + 40)}>더 보기</button></div>}</section></div>
  );
}
