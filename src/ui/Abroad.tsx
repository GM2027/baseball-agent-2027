/** 야구 뉴스의 해외 탭: 미국과 일본의 1군과 하부리그 순위, 최근 경기, 뛰는 선수, 역대 우승 */
import { useState } from 'react';
import { AREA } from '../engine/world';
import { abroadStandings, clubLeague, GAMES, type Row } from '../engine/abroad';
import { farmDay, farmPast, farmTable } from '../engine/farm';
import { clubAt, FARM, FARM_FULL, farmGroups, FARMS, farmTitle, type FarmId } from '../engine/data/farm';
import { FULL_NAME, GROUPS, LEAGUES, MAJORS, type MajorId } from '../engine/data/overseas';
import { fmtDate } from '../engine/util';
import { rate3 } from '../engine/stats';
import { recentText } from '../engine/recent';
import { clubLogo } from '../engine/data/teams';
import { Logo, Empty, Panel, PLink, Team } from './parts';
import { BridgeDesk } from './Bridge';
import { HomeList } from './Homecoming';
import { useGame } from './store';

export function Abroad() {
  const [k, setK] = useState<MajorId>('AMB'), [lv, setLv] = useState<FarmId | null>(null), levels = FARMS.filter((x) => FARM[x].of === k);
  return <>
    <div className="row" role="group" aria-label="해외 리그">{MAJORS.map((x) => <button key={x} type="button" className={`btn ${x === k ? 'pri' : ''}`} aria-pressed={x === k} onClick={() => { setK(x); setLv(null); }}>{AREA[x]}</button>)}<span className="oslv" role="group" aria-label="단계">{[null, ...levels].map((x) => <button key={x ?? 'top'} type="button" className={`btn sm ${x === lv ? 'pri' : ''}`} aria-pressed={x === lv} onClick={() => setLv(x)}>{x ? farmTitle(x) : `${LEAGUES[k].name} 1군`}</button>)}</span></div>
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
  const g = useGame(), F = FARM[k], G = farmGroups(k), day = farmDay(g, k), past = farmPast(g, k), jp = k === 'JDL', men = Object.values(g.players).filter((p) => p.status === '해외' && p.minor?.at === k).sort((a, b) => Number(b.agencyId === 'me') - Number(a.agencyId === 'me') || b.ovr - a.ovr);
  return <>
    <p className="sub small"><b>{farmTitle(k)}</b> {jp ? `${FARM_FULL.JDL}. 산하 2군 12개와 독립 참가 구단 2개` : `${FARM_FULL.APDL}. ${LEAGUES.AMB.name} 30개 구단의 산하 팀`}, 팀당 {F.games}경기. 영입 기준 기량 OVR {F.bar}</p>
    <div className="futs os">{G.map((x) => <Panel key={x.name} title={`${g.year} ${x.name}${jp || k === 'RK' ? '' : ' 산하'}`} flush><Rows rows={farmTable(g, k, x.ids)} jp={jp} /></Panel>)}</div>
    <Panel title={day ? `최근 경기, ${fmtDate(day.d)}` : '최근 경기'}>{day ? <Scores g={day.g} /> : <p className="sub">{k === 'RK' ? '6월 3일에 개막해 8월 26일까지 짧은 시즌을 치릅니다. 우승 팀은 9월 25일에 발표합니다.' : '4월 3일에 개막하고, 9월 25일에 우승 팀이 정해집니다.'}</p>}</Panel>
    <div className="two"><Panel title={`${farmTitle(k)}의 한국 선수`} flush>{men.length ? <div className="scroll"><table><thead><tr><th>선수</th><th>구단</th><th className="r">OVR</th><th className="hm">최근 성적</th></tr></thead><tbody>{men.map((p) => <tr key={p.id} className={p.agencyId === 'me' ? 'me' : ''}><td><PLink p={p} /> <span className="sub small">{p.pos}</span></td><td><Team id={clubAt(p)} /></td><td className="r b">{p.ovr}</td><td className="hm recl">{recentText(g, p)}</td></tr>)}</tbody></table></div> : <Empty>지금 이 단계에서 뛰는 한국 선수가 없습니다.</Empty>}</Panel>
    <Panel title="역대 우승" flush>{past.length ? <table><tbody>{past.map((x) => <tr key={x.y}><td className="num">{x.y}</td><td className="b"><Team id={x.id} /></td><td className="sub small"><span className="nw">{x.w}승 {x.l}패</span>, 결승 상대 <Team id={x.lose} /></td></tr>)}</tbody></table> : <Empty>첫 시즌이 끝나면 우승 팀이 나옵니다.</Empty>}</Panel></div>
  </>;
}

function Top({ k }: { k: MajorId }) {
  const g = useGame(), [back, setBack] = useState(0);
  const jp = k === 'JPL', days = (g.os?.y === g.year ? g.os.days : []).map((x) => ({ d: x.d, g: x.g.filter((y) => clubLeague(y[0]) === k) })).filter((x) => x.g.length), day = days[Math.min(back, days.length - 1)];
  const rank = (p: { agencyId: string | null; nationality: string }) => (p.agencyId === 'me' ? 2 : p.nationality === '대한민국' ? 1 : 0);
  const men = Object.values(g.players).filter((p) => p.status === '해외' && !p.minor?.at && clubLeague(p.overseas!) === k).sort((a, b) => rank(b) - rank(a) || b.ovr - a.ovr);
  const past = (g.osLog ?? []).filter((x) => x.win[k]);
  return <>
    <div className="row">{clubLogo(k) && <Logo id={k} size={30} />}<span className="sub small"><b>{LEAGUES[k].name}</b> {FULL_NAME[k]}, {GROUPS[k].reduce((n, x) => n + x.ids.length, 0)}개 구단, 팀당 {GAMES[k]}경기, 1군 영입 기준 기량 OVR {LEAGUES[k].bar}</span></div>
    <div className="futs os">{GROUPS[k].map((G) => <Panel key={G.name} title={`${g.year} ${G.name}`} flush><Rows rows={abroadStandings(g, G.ids)} jp={jp} /></Panel>)}</div>
    <Panel title={day ? `최근 경기, ${fmtDate(day.d)}` : '최근 경기'} extra={days.length > 1 && <div className="row"><button type="button" className="btn sm" disabled={back >= days.length - 1} onClick={() => setBack(back + 1)}>이전 날</button><button type="button" className="btn sm" disabled={!back} onClick={() => setBack(back - 1)}>다음 날</button></div>}>
      {day ? <Scores g={day.g} /> : <p className="sub">3월 27일에 개막하고, 10월 28일에 우승 팀이 정해집니다.</p>}</Panel>
    <div className="two"><Panel title={`${AREA[k]}에서 뛰는 선수`} flush>{men.length ? <div className="scroll"><table><thead><tr><th>선수</th><th>구단</th><th className="r">OVR</th><th className="hm">최근 성적</th></tr></thead><tbody>{men.slice(0, 15).map((p) => <tr key={p.id} className={p.agencyId === 'me' ? 'me' : ''}><td><PLink p={p} /> <span className="sub small">{p.pos}</span></td><td><Team id={p.overseas} /></td><td className="r b">{p.ovr}</td><td className="hm recl">{recentText(g, p)}</td></tr>)}</tbody></table></div> : <Empty>표시할 선수가 없습니다.</Empty>}</Panel>
      <Panel title="역대 우승" flush>{past.length ? <table><tbody>{past.map((x) => { const w = x.win[k]; return <tr key={x.y}><td className="num">{x.y}</td><td className="b"><Team id={w.id} /></td><td className="sub small"><span className="nw">{w.g[0]}승 {w.g[1]}패</span>, 상대 <Team id={w.lose} /></td></tr>; })}</tbody></table> : <Empty>첫 시즌이 끝나면 우승 팀이 기록됩니다.</Empty>}</Panel></div>
  </>;
}
