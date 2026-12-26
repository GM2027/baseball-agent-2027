/** 야구 뉴스의 해외 탭: 미국, 일본, 대만의 1군과 하부리그 순위, 최근 경기, 뛰는 선수, 역대 우승 */
import { useState } from 'react';
import { AREA } from '../engine/world';
import { abroadStandings, clubLeague, GAMES, HALF, halfTable, twSeeds, type Row } from '../engine/abroad';
import { farmDay, farmPast, farmTable } from '../engine/farm';
import { clubAt, FARM, FARM_FULL, farmGroups, FARMS, farmTitle, single, type FarmId } from '../engine/data/farm';
import { FULL_NAME, GROUPS, inCurrency, LEAGUES, OPEN, type OpenId } from '../engine/data/overseas';
import { ageOf, fmtDate, won } from '../engine/util';
import { avg, era, rate3 } from '../engine/stats';
import { foreignLeft, TW_FOREIGN } from '../engine/interest';
import type { BatLine, PitLine, Player } from '../engine/types';
import { Nat } from './Flag';
import { Portrait } from './Portrait';
import { recentText } from '../engine/recent';
import { clubLogo } from '../engine/data/teams';
import { Logo, Empty, Panel, PLink, Team } from './parts';
import { BridgeDesk } from './Bridge';
import { HomeList } from './Homecoming';
import { useGame } from './store';

export function Abroad() {
  const [k, setK] = useState<OpenId>('AMB'), [lv, setLv] = useState<FarmId | null>(null), levels = FARMS.filter((x) => FARM[x].of === k);
  return <>
    <div className="row" role="group" aria-label="해외 리그">{OPEN.map((x) => <button key={x} type="button" className={`btn ${x === k ? 'pri' : ''}`} aria-pressed={x === k} onClick={() => { setK(x); setLv(null); }}>{AREA[x]}</button>)}<span className="oslv" role="group" aria-label="단계">{[null, ...levels].map((x) => <button key={x ?? 'top'} type="button" className={`btn sm ${x === lv ? 'pri' : ''}`} aria-pressed={x === lv} onClick={() => setLv(x)}>{x ? farmTitle(x) : `${LEAGUES[k].name} 1군`}</button>)}</span></div>
    <HomeList />
    <BridgeDesk />
    {lv ? <Farm key={lv} k={lv} /> : <Top key={k} k={k} />}
  </>;
}
const Rows = ({ rows, jp }: { rows: Row[]; jp: boolean }) => <div className="scroll fit"><table><thead><tr><th className="r">순위</th><th>구단</th><th className="r">승</th><th className="r">패</th>{jp && <th className="r">무</th>}<th className="r">승률</th><th className="r">승차</th><th className="r hm">득실</th><th className="r hm">연속</th></tr></thead>
  <tbody>{rows.map((t) => <tr key={t.id}><td className="r">{t.rank}</td><td><Team id={t.id} /></td><td className="r">{t.w}</td><td className="r">{t.l}</td>{jp && <td className="r">{t.t}</td>}<td className="r b">{rate3(t.pct)}</td><td className="r">{t.gb || '-'}</td><td className="r hm">{t.rs - t.ra > 0 ? '+' : ''}{t.rs - t.ra}</td><td className="r hm">{t.streak ? `${Math.abs(t.streak)}${t.streak > 0 ? '승' : '패'}` : '-'}</td></tr>)}</tbody></table></div>;
const Scores = ({ g }: { g: [string, string, number, number][] }) => <ul className="osg">{g.map(([h, a, hs, as]) => <li key={h}><Team id={a} /><b className="num">{as} : {hs}</b><Team id={h} /></li>)}</ul>;

/** 하부리그: 모든 값을 볼 때 계산한다 */
function Farm({ k }: { k: FarmId }) {
  const g = useGame(), F = FARM[k], G = farmGroups(k), day = farmDay(g, k), past = farmPast(g, k), jp = single(k), men = Object.values(g.players).filter((p) => p.status === '해외' && p.minor?.at === k).sort((a, b) => Number(b.agencyId === 'me') - Number(a.agencyId === 'me') || b.ovr - a.ovr);
  return <>
    <p className="sub small"><b>{farmTitle(k)}</b> {k === 'TDL' ? `${FARM_FULL.TDL}. 대만 6개 구단의 2군` : jp ? `${FARM_FULL.JDL}. 산하 2군 12개와 독립 참가 구단 2개` : `${FARM_FULL.APDL}. ${LEAGUES.AMB.name} 30개 구단의 산하 팀`}, 팀당 {F.games}경기. 영입 기준 기량 OVR {F.bar}</p>
    <div className="futs os">{G.map((x) => <Panel key={x.name} title={`${g.year} ${x.name}${jp || k === 'RK' ? '' : ' 산하'}`} flush><Rows rows={farmTable(g, k, x.ids)} jp={jp} /></Panel>)}</div>
    <Panel title={day ? `최근 경기, ${fmtDate(day.d)}` : '최근 경기'}>{day ? <Scores g={day.g} /> : <p className="sub">{k === 'RK' ? '6월 3일에 개막해 8월 26일까지 짧은 시즌을 치릅니다. 우승 팀은 9월 25일에 발표합니다.' : '4월 3일에 개막하고, 9월 25일에 우승 팀이 정해집니다.'}</p>}</Panel>
    <div className="two"><Panel title={`${farmTitle(k)}의 한국 선수`} flush>{men.length ? <div className="scroll"><table><thead><tr><th>선수</th><th>구단</th><th className="r">OVR</th><th className="hm">최근 성적</th></tr></thead><tbody>{men.map((p) => <tr key={p.id} className={p.agencyId === 'me' ? 'me' : ''}><td><PLink p={p} /> <span className="sub small">{p.pos}</span></td><td><Team id={clubAt(p)} /></td><td className="r b">{p.ovr}</td><td className="hm recl">{recentText(g, p)}</td></tr>)}</tbody></table></div> : <Empty>지금 이 단계에서 뛰는 한국 선수가 없습니다.</Empty>}</Panel>
    <Panel title="역대 우승" flush>{past.length ? <table><tbody>{past.map((x) => <tr key={x.y}><td className="num">{x.y}</td><td className="b"><Team id={x.id} /></td><td className="sub small"><span className="nw">{x.w}승 {x.l}패</span>, 결승 상대 <Team id={x.lose} /></td></tr>)}</tbody></table> : <Empty>첫 시즌이 끝나면 우승 팀이 나옵니다.</Empty>}</Panel></div>
  </>;
}

function Top({ k }: { k: OpenId }) {
  const g = useGame(), [back, setBack] = useState(0);
  const jp = k !== 'AMB', days = (g.os?.y === g.year ? g.os.days : []).map((x) => ({ d: x.d, g: x.g.filter((y) => clubLeague(y[0]) === k) })).filter((x) => x.g.length), day = days[Math.min(back, days.length - 1)];
  const rank = (p: { agencyId: string | null; nationality: string }) => (p.agencyId === 'me' ? 2 : p.nationality === '대한민국' ? 1 : 0);
  const men = Object.values(g.players).filter((p) => p.status === '해외' && !p.minor?.at && clubLeague(p.overseas!) === k).sort((a, b) => rank(b) - rank(a) || b.ovr - a.ovr);
  const past = (g.osLog ?? []).filter((x) => x.win[k]);
  return <>
    <div className="row">{clubLogo(k) && <Logo id={k} size={30} />}<span className="sub small"><b>{LEAGUES[k].name}</b> {FULL_NAME[k]}, {GROUPS[k].reduce((n, x) => n + x.ids.length, 0)}개 구단, 팀당 {GAMES[k]}경기, 1군 영입 기준 기량 OVR {LEAGUES[k].bar}</span></div>
    <div className="futs os">{GROUPS[k].map((G) => <Panel key={G.name} title={`${g.year} ${G.name}`} flush><Rows rows={abroadStandings(g, G.ids)} jp={jp} /></Panel>)}</div>
    {k === 'TWL' && <Taiwan />}
    <Panel title={day ? `최근 경기, ${fmtDate(day.d)}` : '최근 경기'} extra={days.length > 1 && <div className="row"><button type="button" className="btn sm" disabled={back >= days.length - 1} onClick={() => setBack(back + 1)}>이전 날</button><button type="button" className="btn sm" disabled={!back} onClick={() => setBack(back - 1)}>다음 날</button></div>}>
      {day ? <Scores g={day.g} /> : <p className="sub">3월 27일에 개막하고, 10월 28일에 우승 팀이 정해집니다.</p>}</Panel>
    <div className="two"><Panel title={`${AREA[k]}에서 뛰는 선수`} flush>{men.length ? <div className="scroll"><table><thead><tr><th>선수</th><th>구단</th><th className="r">OVR</th><th className="hm">최근 성적</th></tr></thead><tbody>{men.slice(0, 15).map((p) => <tr key={p.id} className={p.agencyId === 'me' ? 'me' : ''}><td><PLink p={p} /> <span className="sub small">{p.pos}</span></td><td><Team id={p.overseas} /></td><td className="r b">{p.ovr}</td><td className="hm recl">{recentText(g, p)}</td></tr>)}</tbody></table></div> : <Empty>표시할 선수가 없습니다.</Empty>}</Panel>
      <Panel title="역대 우승" flush>{past.length ? <table><tbody>{past.map((x) => { const w = x.win[k]; return <tr key={x.y}><td className="num">{x.y}</td><td className="b"><Team id={w.id} /></td><td className="sub small"><span className="nw">{w.g[0]}승 {w.g[1]}패</span>, 상대 <Team id={w.lose} />{k === 'TWL' && x.semi && <div>도전 시리즈 <Team id={x.semi.id} /> {x.semi.g[0]}승 {x.semi.g[1]}패</div>}{k === 'TWL' && x.tw && <details><summary>수상</summary>{x.tw.map(([a, id, n, c]) => <div key={a}>{a} {g.players[id] ? <PLink p={g.players[id]} /> : n} <Team id={c} /></div>)}</details>}</td></tr>; })}</tbody></table> : <Empty>첫 시즌이 끝나면 우승 팀이 기록됩니다.</Empty>}</Panel></div>
  </>;
}

/** 대만 리그: 전·후반기 순위, 가을 야구 대진, 개인 기록, 구단별 선수단 */
const BATS: [string, (b: BatLine) => number, (b: BatLine) => string, boolean][] = [['타율', avg, (b) => rate3(avg(b)), true], ['홈런', (b) => b.hr, (b) => `${b.hr}`, false], ['타점', (b) => b.rbi, (b) => `${b.rbi}`, false], ['도루', (b) => b.sb, (b) => `${b.sb}`, false]];
const PITS: [string, (l: PitLine) => number, (l: PitLine) => string, boolean][] = [['평균자책점', (l) => -era(l), (l) => era(l).toFixed(2), true], ['다승', (l) => l.w, (l) => `${l.w}`, false], ['탈삼진', (l) => l.so, (l) => `${l.so}`, false], ['세이브', (l) => l.sv, (l) => `${l.sv}`, false]];
function Taiwan() {
  const g = useGame(), L = LEAGUES.TWL, [club, setClub] = useState('TWL-TP'), n = abroadStandings(g, GROUPS.TWL[0].ids).reduce((m, t) => Math.max(m, t.w + t.l + t.t), 0), seeds = n >= GAMES.TWL ? twSeeds(g) : null;
  const all = Object.values(g.players).filter((p) => p.status === '해외' && clubLeague(p.overseas!) === 'TWL' && !p.minor?.at), men = all.filter((p) => p.overseas === club).sort((a, b) => b.ovr - a.ovr), alien = TW_FOREIGN - foreignLeft(g, club);
  // 가을에는 지난 시즌 기록으로 옮겨 가므로 커리어에서 찾는다
  const line = (p: Player) => { const c = p.career.find((x) => x.year === g.year && leagueIs(x.overseas)); return { bat: p.osBat ?? c?.osBat, pit: p.osPit ?? c?.osPit }; };
  const top = <T,>(get: (p: Player) => T | undefined, v: (x: T) => number, ok: (x: T) => boolean) => all.flatMap((p) => { const x = get(p); return x && ok(x) ? [{ p, x }] : []; }).sort((a, b) => v(b.x) - v(a.x)).slice(0, 5);
  const lists = [...BATS.map(([name, v, t, rate]) => ({ name, rows: top((p) => line(p).bat, v, (b) => (rate ? b.pa >= n * 2.7 && b.pa > 0 : v(b) > 0)).map((r) => ({ p: r.p, t: t(r.x) })) })), ...PITS.map(([name, v, t, rate]) => ({ name, rows: top((p) => line(p).pit, v, (l) => (rate ? l.outs >= n * 2.4 && l.outs > 0 : v(l) > 0)).map((r) => ({ p: r.p, t: t(r.x) })) }))];
  return <>
    <p className="sub small">60경기씩 전반기와 후반기로 나눠 우승 팀을 정합니다. 종합 승률이 높은 반기 우승 팀은 결승에 직행하고, 나머지는 1승을 안은 5전 3승제 도전 시리즈로 상대를 가립니다. 결승은 7전 4승제입니다. 연봉은 {L.cur}로 받으며 최저 {inCurrency(L, L.min)}({won(L.min)})입니다.</p>
    <div className="futs os"><Panel title={`${g.year} 전반기${n >= HALF ? ' (확정)' : ''}`} flush><Rows rows={halfTable(g, 1)} jp /></Panel><Panel title={`${g.year} 후반기${n >= GAMES.TWL ? ' (확정)' : ''}`} flush><Rows rows={halfTable(g, 2)} jp /></Panel></div>
    {seeds && <Panel title="가을 야구"><p>결승 직행 <Team id={seeds[0]} />. 도전 시리즈 <Team id={seeds[1]} /> (1승 안고 시작) 대 <Team id={seeds[2]} /></p></Panel>}
    <Panel title="개인 기록">{lists.some((l) => l.rows.length) ? <div className="twl-lead">{lists.map((l) => <section key={l.name}><h3>{l.name}</h3><ol>{l.rows.map((r) => <li key={r.p.id}><PLink p={r.p} /> <Team id={r.p.overseas} /><b className="num">{r.t}</b></li>)}</ol></section>)}</div> : <p className="sub">시즌이 열리면 부문별 상위 다섯 명이 나옵니다.</p>}</Panel>
    <Panel title="구단 선수단" extra={<span className="sub small">외국인 선수 {alien}/{TW_FOREIGN}명</span>} flush><div className="twl-tabs row" role="group" aria-label="대만 구단">{GROUPS.TWL[0].ids.map((id) => <button key={id} type="button" className={`btn sm ${id === club ? 'pri' : ''}`} aria-pressed={id === club} onClick={() => setClub(id)}><Team id={id} /></button>)}</div>
      <div className="scroll fit"><table><thead><tr><th>선수</th><th className="r">나이</th><th className="r">OVR</th><th className="r">연봉</th><th className="hm">최근 성적</th></tr></thead><tbody>{men.map((p) => <tr key={p.id} className={p.agencyId === 'me' ? 'me' : ''}><td><span className="who1"><Portrait p={p} size={36} /><span><PLink p={p} /> {p.nationality !== '대만' && <Nat n={p.nationality} short />} <span className="sub small">{p.pos}</span></span></span></td><td className="r">{ageOf(g, p)}</td><td className="r b">{p.ovr}</td><td className="r">{p.contract ? <>{inCurrency(L, p.contract.salary)}<div className="sub small">{won(p.contract.salary)}</div></> : '-'}</td><td className="hm recl">{recentText(g, p)}</td></tr>)}</tbody></table></div></Panel>
  </>;
}
const leagueIs = (id: string | undefined) => !!id && clubLeague(id) === 'TWL';
