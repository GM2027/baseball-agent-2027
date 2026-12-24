/** 야구 뉴스의 해외 탭: 미국과 일본 리그의 순위, 최근 경기, 뛰는 선수, 역대 우승 */
import { useState } from 'react';
import { AREA } from '../engine/world';
import { abroadStandings, clubLeague, GAMES } from '../engine/abroad';
import { FULL_NAME, GROUPS, LEAGUES, MAJORS, type MajorId } from '../engine/data/overseas';
import { fmtDate } from '../engine/util';
import { lineText, rate3 } from '../engine/stats';
import { clubLogo } from '../engine/data/teams';
import { Logo, Empty, Panel, PLink, Team } from './parts';
import { useGame } from './store';

export function Abroad() {
  const g = useGame(), [k, setK] = useState<MajorId>('AMB'), [back, setBack] = useState(0);
  const jp = k === 'JPL', days = (g.os?.y === g.year ? g.os.days : []).map((x) => ({ d: x.d, g: x.g.filter((y) => clubLeague(y[0]) === k) })).filter((x) => x.g.length), day = days[Math.min(back, days.length - 1)];
  const rank = (p: { agencyId: string | null; nationality: string }) => (p.agencyId === 'me' ? 2 : p.nationality === '대한민국' ? 1 : 0);
  const men = Object.values(g.players).filter((p) => p.status === '해외' && clubLeague(p.overseas!) === k).sort((a, b) => rank(b) - rank(a) || b.ovr - a.ovr);
  const past = (g.osLog ?? []).filter((x) => x.win[k]);
  return <>
    <div className="row" role="group" aria-label="해외 리그">{MAJORS.map((x) => <button key={x} type="button" className={`btn ${x === k ? 'pri' : ''}`} aria-pressed={x === k} onClick={() => { setK(x); setBack(0); }}>{AREA[x]}</button>)}{clubLogo(k) && <Logo id={k} size={30} />}<span className="sub small"><b>{LEAGUES[k].name}</b> {FULL_NAME[k]}, {GROUPS[k].reduce((n, x) => n + x.ids.length, 0)}개 구단, 팀당 {GAMES[k]}경기, 1군 영입 기준 기량 OVR {LEAGUES[k].bar}</span></div>
    <div className="futs os">{GROUPS[k].map((G) => <Panel key={G.name} title={`${g.year} ${G.name}`} flush><div className="scroll fit"><table><thead><tr><th className="r">순위</th><th>구단</th><th className="r">승</th><th className="r">패</th>{jp && <th className="r">무</th>}<th className="r">승률</th><th className="r">승차</th><th className="r hm">득실</th><th className="r hm">연속</th></tr></thead>
      <tbody>{abroadStandings(g, G.ids).map((t) => <tr key={t.id}><td className="r">{t.rank}</td><td><Team id={t.id} /></td><td className="r">{t.w}</td><td className="r">{t.l}</td>{jp && <td className="r">{t.t}</td>}<td className="r b">{rate3(t.pct)}</td><td className="r">{t.gb || '-'}</td><td className="r hm">{t.rs - t.ra > 0 ? '+' : ''}{t.rs - t.ra}</td><td className="r hm">{t.streak ? `${Math.abs(t.streak)}${t.streak > 0 ? '승' : '패'}` : '-'}</td></tr>)}</tbody></table></div></Panel>)}</div>
    <Panel title={day ? `최근 경기, ${fmtDate(day.d)}` : '최근 경기'} extra={days.length > 1 && <div className="row"><button type="button" className="btn sm" disabled={back >= days.length - 1} onClick={() => setBack(back + 1)}>이전 날</button><button type="button" className="btn sm" disabled={!back} onClick={() => setBack(back - 1)}>다음 날</button></div>}>
      {day ? <ul className="osg">{day.g.map(([h, a, hs, as]) => <li key={h}><Team id={a} /><b className="num">{as} : {hs}</b><Team id={h} /></li>)}</ul> : <p className="sub">3월 27일에 개막하고, 10월 28일에 우승 팀이 정해집니다.</p>}</Panel>
    <div className="two"><Panel title={`${AREA[k]}에서 뛰는 선수`} flush>{men.length ? <div className="scroll"><table><thead><tr><th>선수</th><th>구단</th><th className="r">OVR</th><th className="hm">올해 성적</th></tr></thead><tbody>{men.slice(0, 15).map((p) => <tr key={p.id} className={p.agencyId === 'me' ? 'me' : ''}><td><PLink p={p} /> <span className="sub small">{p.pos}</span></td><td><Team id={p.overseas} /></td><td className="r b">{p.ovr}</td><td className="hm small">{lineText(p.osBat, p.osPit)}</td></tr>)}</tbody></table></div> : <Empty>표시할 선수가 없습니다.</Empty>}</Panel>
      <Panel title="역대 우승" flush>{past.length ? <table><tbody>{past.map((x) => { const w = x.win[k]; return <tr key={x.y}><td className="num">{x.y}</td><td className="b"><Team id={w.id} /></td><td className="sub small"><span className="nw">{w.g[0]}승 {w.g[1]}패</span>, 상대 <Team id={w.lose} /></td></tr>; })}</tbody></table> : <Empty>첫 시즌이 끝나면 우승 팀이 기록됩니다.</Empty>}</Panel></div>
  </>;
}
