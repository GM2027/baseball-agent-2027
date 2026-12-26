/** 야구 뉴스 안의 리그 기록 탭 */
import { lgOf, warOf } from '../engine/value';
import { useMemo, useState } from 'react';
import type { FutName, Player } from '../engine/types';
import { hasCrest } from './Crest';
import { clubLogo, HOME, TEAM, TEAMS, teamName, teamShort, FUT_CLUBS } from '../engine/data/teams';
import { fmtDate, fmtShort, josa, WEEK, weekday } from '../engine/util';
import { avg, era, ip, ops, rate3, whip } from '../engine/stats';
import { phase } from '../engine/advance';
import { standings } from '../engine/season';
import { smMen } from '../engine/duty';
import { DIVISIONS, futColor, futName, futStandings, type Side } from '../engine/futures';
import { Logo, Empty, Panel, PLink, Team, useSort, NowAt } from './parts';
import { Cup, cupOf } from './Art';
import { SortBar, useMobile } from './Mobile';
import { useGame } from './store';

export function Standings() {
  const g = useGame();
  return <Panel title={`${g.year} ${HOME.KPB} 순위`} extra={<span className="row sub small">{phase(g)}{clubLogo('KPB') && <Logo id="KPB" size={26} />}</span>} flush><div className="scroll fit"><table><thead><tr><th className="r">순위</th><th>구단</th><th className="r hm">경기</th><th className="r">승</th><th className="r">패</th><th className="r">무</th><th className="r">승률</th><th className="r">승차</th><th className="r hm">득점</th><th className="r hm">실점</th><th className="r hm">연속</th></tr></thead>
        <tbody>{standings(g).map((t) => <tr key={t.id}><td className="r">{t.rank}</td><td><Team id={t.id} /></td><td className="r hm">{t.w + t.l + t.t}</td><td className="r">{t.w}</td><td className="r">{t.l}</td><td className="r">{t.t}</td><td className="r b">{rate3(t.pct)}</td><td className="r">{t.gb || '-'}</td><td className="r hm">{t.rs}</td><td className="r hm">{t.ra}</td><td className="r hm">{t.streak ? `${Math.abs(t.streak)}${t.streak > 0 ? '승' : '패'}` : '-'}</td></tr>)}</tbody></table></div></Panel>;
}
/** 퓨처스리그 북부와 남부 순위 */
export function Futures() {
  const g = useGame();
  return <><div className="futs">{(Object.keys(DIVISIONS) as Side[]).map((side) => <Panel key={side} title={`${g.year} ${HOME.FUT} ${side}`} flush><div className="scroll fit"><table><thead><tr><th className="r">순위</th><th>팀</th><th className="r hm">경기</th><th className="r">승</th><th className="r">패</th><th className="r">무</th><th className="r">승률</th><th className="r">승차</th><th className="r hm">득점</th><th className="r hm">실점</th><th className="r hm">연속</th></tr></thead>
    <tbody>{futStandings(g, side).map((t) => <tr key={t.id}><td className="r">{t.rank}</td><td><FutTeam id={t.id} /></td><td className="r hm">{t.w + t.l + t.t}</td><td className="r">{t.w}</td><td className="r">{t.l}</td><td className="r">{t.t}</td><td className="r b">{rate3(t.pct)}</td><td className="r">{t.gb || '-'}</td><td className="r hm">{t.rs}</td><td className="r hm">{t.ra}</td><td className="r hm">{t.streak ? `${Math.abs(t.streak)}${t.streak > 0 ? '승' : '패'}` : '-'}</td></tr>)}</tbody></table></div></Panel>)}</div>
    <p className="sub small">각 구단 2군과 퓨처스 전용 팀인 {josa(FUT_CLUBS.map((c) => c.name).join(', '), '이/가')} 화요일부터 토요일까지 경기합니다. 2군 선수들의 능력치와 컨디션이 결과를 정합니다. 상무에서는 입대한 프로 선수들이 뜁니다.</p><SmTeam /><FutPast /></>;
}
const FutTeam = ({ id }: { id: string }) => (TEAMS.some((x) => x.id === id) || clubLogo(id) || hasCrest(id) ? <Team id={id} /> : <span className="team"><i style={{ background: futColor(id), margin: '0 7px' }} />{futName(id)}</span>);
const Who = ({ x }: { x: FutName }) => { const p = useGame().players[x.pid]; return p ? <PLink p={p} /> : <span>{x.name}</span>; };
/** 상무에서 복무 중인 선수 */
function SmTeam() {
  const g = useGame(), l = smMen(g);
  if (!l.length) return null;
  return <Panel title={`${teamShort('SM')} 선수단`} extra={<span className="sub small">{l.length}명</span>} flush><div className="scroll fit"><table><thead><tr><th>선수</th><th>원소속</th><th className="r">OVR</th><th className="r">성적</th><th className="r">전역</th></tr></thead>
    <tbody>{l.slice(0, 40).map((p) => <tr key={p.id} className={p.agencyId === 'me' ? 'me' : ''}><td><PLink p={p} /> <span className="sub small">{p.pos}</span></td><td><NowAt p={p} /></td><td className="r b">{p.ovr}</td><td className="r">{p.minorPit ? `ERA ${era(p.minorPit).toFixed(2)}` : p.minorBat ? rate3(avg(p.minorBat)) : '-'}</td><td className="r nw">{p.duty!.until!.slice(2).replace(/-/g, '.')}</td></tr>)}</tbody></table></div></Panel>;
}
function FutPast() {
  const g = useGame(), list = (g.futLog ?? []).filter((x) => x.win);
  return <Panel title={`${HOME.FUT} 역대 기록`}>{list.length ? <ul className="items">{list.map((x) => <li key={x.y} className="fyr"><b className="num">{x.y}</b><div className="grow"><div className="fwin">{x.win!.map((w, i) => <span key={w.id}><span className="sub small">{i ? '남부' : '북부'} 우승</span> <FutTeam id={w.id} /> <span className="sub small num">{w.w}승 {w.l}패 {w.t}무</span></span>)}</div>
    <div className="ftit">{x.best?.map((b) => <span key={b.k}><span className="sub small">{b.k}</span> <Who x={b} /> <span className="sub small num">{b.t}</span></span>)}</div></div></li>)}</ul> : <p className="sub">정규시즌이 끝나면 북부와 남부 우승 팀, 타격·홈런·평균자책점·탈삼진 1위가 기록됩니다.</p>}</Panel>;
}
export function Past() {
  const g = useGame();
  return <>{g.history.length ? g.history.map((h) => <Panel key={h.year} title={`${h.year}시즌 우승 ${teamName(h.champion)}`} extra={<span className="sub small">우리 에이전시 {h.agencyRank}위</span>} flush><div className="scroll"><table className="past"><tbody>{h.awards.map((a, i) => { const p = g.players[a.playerId]; return <tr key={i}><td className="sub nw"><span className="who1"><span className="cupbox">{cupOf(a.name) && <Cup kind={cupOf(a.name)!} h={34} />}</span>{a.name}</span></td><td>{p ? <PLink p={p} /> : a.playerName}</td><td><Team id={a.teamId} /></td><td className="r">{a.note}</td></tr>; })}</tbody></table></div></Panel>) : <Panel title="역대 시즌"><p className="sub">첫 시즌이 끝나면 우승 팀과 수상자가 기록됩니다.</p></Panel>}</>;
}

export function Leaders() {
  const g = useGame();
  const years = useMemo(() => [...new Set(Object.values(g.players).flatMap((p) => p.career.map((c) => c.year)))].sort((a, b) => b - a), [g]);
  const live = Object.values(g.players).some((p) => p.bat || p.pit);
  const [year, setYear] = useState(live ? 0 : years[0]);
  const [kind, setKind] = useState<'bat' | 'pit'>('bat');
  const [team, setTeam] = useState('');
  const b = useSort<'avg' | 'hr' | 'rbi' | 'h' | 'sb' | 'ops' | 'pa' | 'war'>('ops');
  const t = useSort<'era' | 'w' | 'so' | 'sv' | 'hld' | 'outs' | 'whip' | 'war'>('era', false);
  const rows = Object.values(g.players).flatMap((p) => { const r = year ? p.career.find((c) => c.year === year) : { teamId: p.teamId, bat: p.bat, pit: p.pit }; return r && (!team || r.teamId === team) ? [{ p, teamId: r.teamId, bat: r.bat, pit: r.pit }] : []; });
  const teamG = year ? Math.max(1, ...(g.history.find((h) => h.year === year)?.standings.map((x) => x.w + x.l + x.t) ?? [144])) : Math.max(1, ...Object.values(g.teams).map((x) => x.w + x.l + x.t));
  const bats = rows.filter((r) => r.bat && (b.key === 'avg' || b.key === 'ops' ? r.bat.pa >= teamG * 3.1 : r.bat.pa > 0));
  const pits = rows.filter((r) => r.pit && (t.key === 'era' || t.key === 'whip' ? r.pit.outs >= teamG * 3 : r.pit.bf > 0));
  const lg = lgOf(g, year || g.year), war = (r: (typeof rows)[number], pit: boolean) => warOf(r.p, { y: year || g.year, ...(pit ? { pit: r.pit } : { bat: r.bat }) }, lg) ?? 0;
  const bv = (r: (typeof rows)[number]) => (b.key === 'war' ? war(r, false) : b.key === 'avg' ? avg(r.bat!) : b.key === 'ops' ? ops(r.bat!) : r.bat![b.key]);
  const pv = (r: (typeof rows)[number]) => (t.key === 'war' ? war(r, true) : t.key === 'era' ? era(r.pit!) : t.key === 'whip' ? whip(r.pit!) : r.pit![t.key]);
  bats.sort((x, y) => (bv(y) - bv(x)) * (b.desc ? 1 : -1)); pits.sort((x, y) => (pv(y) - pv(x)) * (t.desc ? 1 : -1));
  const cls = (p: Player) => (p.agencyId === 'me' ? 'me' : ''), mob = useMobile();
  // 휴대폰: 고른 부문을 크게, 나머지 핵심 기록은 작게
  const line = (r: (typeof rows)[number]): Record<string, [string, string]> => (kind === 'bat'
    ? { ops: ['OPS', rate3(ops(r.bat!))], avg: ['타율', rate3(avg(r.bat!))], hr: ['홈런', `${r.bat!.hr}`], rbi: ['타점', `${r.bat!.rbi}`], h: ['안타', `${r.bat!.h}`], sb: ['도루', `${r.bat!.sb}`], war: ['WAR', war(r, false).toFixed(1)], pa: ['타석', `${r.bat!.pa}`] }
    : { era: ['ERA', era(r.pit!).toFixed(2)], w: ['승', `${r.pit!.w}`], so: ['삼진', `${r.pit!.so}`], sv: ['세이브', `${r.pit!.sv}`], hld: ['홀드', `${r.pit!.hld}`], whip: ['WHIP', whip(r.pit!).toFixed(2)], outs: ['이닝', ip(r.pit!.outs)], war: ['WAR', war(r, true).toFixed(1)] });
  const cards = () => { const top = kind === 'bat' ? b.key : t.key; return <><div className="m-sort pad">{kind === 'bat' ? <SortBar value={b.key} desc={b.desc} set={b.set} opts={[['ops', 'OPS'], ['avg', '타율'], ['hr', '홈런'], ['rbi', '타점'], ['h', '안타'], ['sb', '도루'], ['war', 'WAR'], ['pa', '타석']]} /> : <SortBar value={t.key} desc={t.desc} set={t.set} opts={[['era', 'ERA'], ['w', '승'], ['so', '삼진'], ['sv', '세이브'], ['hld', '홀드'], ['whip', 'WHIP'], ['outs', '이닝'], ['war', 'WAR']]} />}</div>
    <ol className="lead">{(kind === 'bat' ? bats : pits).slice(0, 50).map((r, i) => { const l = line(r); return <li key={r.p.id} className={cls(r.p)}><b className="num sub">{i + 1}</b><div className="grow"><div className="row"><PLink p={r.p} /><Team id={r.teamId} /></div><span className="sub small">{Object.entries(l).filter(([k]) => k !== top).slice(0, 4).map(([k, [n, v]]) => <span key={k}>{n} <span className="num">{v}</span></span>)}</span></div><div className="r"><b className="num">{l[top][1]}</b><small className="sub">{l[top][0]}</small></div></li>; })}</ol></>; };
  return (
    <Panel title="선수 기록" extra={<div className="row">
      <select aria-label="시즌" style={{ width: 'auto' }} value={year ?? ''} onChange={(e) => setYear(Number(e.target.value))}>{live && <option value={0}>{g.year} (진행 중)</option>}{years.map((y) => <option key={y} value={y}>{y}</option>)}</select>
      <select aria-label="기록 종류" style={{ width: 'auto' }} value={kind} onChange={(e) => setKind(e.target.value as 'bat')}><option value="bat">타자</option><option value="pit">투수</option></select>
      <select aria-label="구단" style={{ width: 'auto' }} value={team} onChange={(e) => setTeam(e.target.value)}><option value="">전체 구단</option>{TEAMS.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></div>} flush>
      {(kind === 'bat' ? bats : pits).length ? mob ? cards() : <div className="scroll">{kind === 'bat' ? <table><thead><tr><th className="r">#</th><th>선수</th><th>구단</th><th className="r hm">경기</th><b.Th k="pa" cls="r hm">타석</b.Th><b.Th k="avg" cls="r">타율</b.Th><b.Th k="h" cls="r hm">안타</b.Th><b.Th k="hr" cls="r">홈런</b.Th><b.Th k="rbi" cls="r">타점</b.Th><b.Th k="sb" cls="r">도루</b.Th><b.Th k="ops" cls="r">OPS</b.Th><b.Th k="war" cls="r hm">WAR</b.Th></tr></thead>
        <tbody>{bats.slice(0, 50).map((r, i) => <tr key={r.p.id} className={cls(r.p)}><td className="r">{i + 1}</td><td><PLink p={r.p} /></td><td><Team id={r.teamId} /></td><td className="r hm">{r.bat!.g}</td><td className="r hm">{r.bat!.pa}</td><td className="r">{rate3(avg(r.bat!))}</td><td className="r hm">{r.bat!.h}</td><td className="r">{r.bat!.hr}</td><td className="r">{r.bat!.rbi}</td><td className="r">{r.bat!.sb}</td><td className="r">{rate3(ops(r.bat!))}</td><td className="r hm">{war(r, false).toFixed(1)}</td></tr>)}</tbody></table>
        : <table><thead><tr><th className="r">#</th><th>선수</th><th>구단</th><th className="r hm">경기</th><t.Th k="outs" cls="r">이닝</t.Th><t.Th k="era" cls="r">ERA</t.Th><t.Th k="w" cls="r">승</t.Th><th className="r">패</th><t.Th k="sv" cls="r">세</t.Th><t.Th k="hld" cls="r hm">홀드</t.Th><t.Th k="so" cls="r">삼진</t.Th><t.Th k="whip" cls="r hm">WHIP</t.Th><t.Th k="war" cls="r hm">WAR</t.Th></tr></thead>
          <tbody>{pits.slice(0, 50).map((r, i) => <tr key={r.p.id} className={cls(r.p)}><td className="r">{i + 1}</td><td><PLink p={r.p} /></td><td><Team id={r.teamId} /></td><td className="r hm">{r.pit!.g}</td><td className="r">{ip(r.pit!.outs)}</td><td className="r">{era(r.pit!).toFixed(2)}</td><td className="r">{r.pit!.w}</td><td className="r">{r.pit!.l}</td><td className="r">{r.pit!.sv}</td><td className="r hm">{r.pit!.hld}</td><td className="r">{r.pit!.so}</td><td className="r hm">{whip(r.pit!).toFixed(2)}</td><td className="r hm">{war(r, true).toFixed(1)}</td></tr>)}</tbody></table>}</div> : <Empty>표시할 기록이 없습니다.</Empty>}
    </Panel>
  );
}

/** 홈 팀의 구장 */
const Park = ({ id }: { id: string }) => <div className="sub small park">{TEAM[id].stadium}</div>;
export function Games() {
  const g = useGame();
  const days = useMemo(() => [...new Set(g.schedule.map((x) => x.d))], [g.schedule]);
  const near = Math.max(0, days.findIndex((d) => d >= g.date) === -1 ? days.length - 1 : days.findIndex((d) => d >= g.date));
  const [off, setOff] = useState(0);
  const at = Math.min(days.length - 1, Math.max(0, near + off)), d = days[at];
  return (
    <Panel title={`${fmtDate(d)} (${WEEK[weekday(d)]})`} extra={<div className="row"><button className="btn sm" disabled={!at} onClick={() => setOff(at - near - 1)}>이전 경기일</button><button className="btn sm" disabled={at >= days.length - 1} onClick={() => setOff(at - near + 1)}>다음 경기일</button></div>} flush>
      <table><thead><tr><th>원정</th><th className="r">점수</th><th>홈</th></tr></thead><tbody>{g.schedule.filter((x) => x.d === d).map((x) => <tr key={x.h}><td className={x.as > x.hs ? 'b' : ''}><Team id={x.a} /></td><td className="r">{x.done ? `${x.as} : ${x.hs}` : '예정'}</td><td className={x.hs > x.as ? 'b' : ''}><Team id={x.h} /><Park id={x.h} /></td></tr>)}</tbody></table>
    </Panel>
  );
}
export function Post() {
  const g = useGame();
  if (!g.post) return <Panel title="포스트시즌"><p className="sub">정규시즌이 끝나면 상위 5개 팀이 우승을 다툽니다. 4위와 5위는 와일드카드 결정전부터 시작하고, 1위는 챔피언십 시리즈에 직행합니다.</p></Panel>;
  return <div className="stack">{g.post.champion && <p className="warn b">{g.year}시즌 우승: {teamName(g.post.champion)}</p>}{[...g.post.series].reverse().map((s) => <Panel key={s.round} title={s.name} extra={<b className="num">{teamShort(s.hi)} {s.hiW} : {s.loW} {teamShort(s.lo)}</b>} flush>{s.games.length ? <table><tbody>{s.games.map((x, i) => <tr key={i}><td className="sub nw">{i + 1}차전 {fmtShort(x.d)}</td><td><Team id={x.a} /></td><td className="r b">{x.as} : {x.hs}</td><td><Team id={x.h} /><Park id={x.h} /></td></tr>)}</tbody></table> : <Empty>{fmtShort(g.post!.next)} 1차전 예정</Empty>}</Panel>)}</div>;
}

