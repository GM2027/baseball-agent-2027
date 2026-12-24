/** 신인 드래프트(참가 명단, 구단 수요, 당일 발표, 결과)와 고교야구 대회 */
import { useMemo, useState } from 'react';
import type { Cup } from '../engine/types';
import { teamName } from '../engine/data/teams';
import { ageOf, fmtShort } from '../engine/util';
import { stageText } from '../engine/gems';
import { board, clubPlans, DRAFT_DAY, expectAt, expectText } from '../engine/draft';
import { CUPS, ROUND } from '../engine/cups';
import { Indie, Empty, Panel, PLink, Team } from './parts';
import { Report, Show } from './DraftShow';
import { Portrait } from './Portrait';
import { RecoButton } from './Reco';
import { openPlayer, useGame } from './store';

/* ---------- 드래프트 ---------- */
export function DraftInfo() {
  const g = useGame(), [again, setAgain] = useState(false);
  const done = g.draft?.year === g.year, before = !g.done[`draft:${g.year}`];
  return <>
    {before && <Before />}
    {!before && !done && <Panel title="신인 드래프트"><p className="sub">올해 드래프트는 이미 끝났습니다. 내년부터 지명 과정과 결과를 볼 수 있습니다.</p></Panel>}
    {g.draft && <Panel title={`${g.draft.year} 신인 드래프트 결과`} extra={done && <button className="btn sm" onClick={() => setAgain(true)}>발표 다시 보기</button>}><Report /></Panel>}
    {again && <Show onClose={() => setAgain(false)} />}
  </>;
}

function Before() {
  const g = useGame(), [n, setN] = useState(20), [club, setClub] = useState('');
  const list = useMemo(() => board(g), [g]), plans = useMemo(() => clubPlans(g, list), [g, list]), mine = list.filter((p) => p.agencyId === 'me');
  const shown = club ? plans.find((x) => x.id === club)!.likes : list.slice(0, n);
  return <>
    <Panel title={`우리 유망주 ${mine.length}명`} extra={<span className="sub small">{fmtShort(`${g.year}-${DRAFT_DAY}`)} 드래프트, 지명은 구단이 정합니다</span>} tour="draft" flush>
      {mine.length ? <ul className="items">{mine.map((p) => { const c = plans.filter((x) => x.likes.includes(p)); return <li key={p.id} className="row"><Portrait p={p} size={44} /><div className="grow"><PLink p={p} /> <span className="sub small">{p.pos}, {p.school?.name ?? p.indie}, OVR {p.ovr}</span><div className="small">예상 {expectText(expectAt(list.indexOf(p)))}</div></div><span className="small">{c.length ? <>{c.slice(0, 3).map((x) => <span key={x.id} style={{ marginLeft: 8 }}><Team id={x.id} /></span>)}</> : <span className="sub">관심 구단 없음</span>}</span><RecoButton p={p} /></li>; })}</ul>
        : <Empty>올해 드래프트에 나가는 소속 선수가 없습니다. 고교 3학년과 대학 4학년 선수를 영입하거나, 대학 2학년 선수의 얼리 드래프트를 신청하면 이곳에 나옵니다.</Empty>}</Panel>
    <div className="two">
      <Panel title={club ? `${teamName(club)}의 관심 선수` : `드래프트 참가 명단 ${list.length}명`} extra={<select aria-label="구단별 관심 선수" style={{ width: 'auto' }} value={club} onChange={(e) => setClub(e.target.value)}><option value="">전체 명단</option>{plans.map((x) => <option key={x.id} value={x.id}>{teamName(x.id)}</option>)}</select>} flush>
        <table className="dr-list"><tbody>{shown.map((p) => <tr key={p.id} className={p.agencyId === 'me' ? 'me' : ''}><td className="r">{list.indexOf(p) + 1}</td><td><PLink p={p} /> <span className="sub small">{p.pos}, {ageOf(g, p)}세</span><div className="sub small">{p.school?.name ?? (p.indie && <Indie name={p.indie} />)}{p.early === g.year && ', 얼리 드래프트'}{stageText(p) && `, ${stageText(p)}`}</div></td><td className="r b">{p.ovr}</td><td className="r small">{expectText(expectAt(list.indexOf(p)))}</td></tr>)}</tbody></table>
        {!club && list.length > n && <div className="body"><button className="btn sm" onClick={() => setN(n + 30)}>더 보기</button></div>}</Panel>
      <Panel title="구단별 포지션 수요" extra={<span className="sub small">현재 지명 순서</span>} flush><table><tbody>{plans.map((x, i) => <tr key={x.id}><td className="r sub">{i + 1}</td><td><Team id={x.id} /></td><td>{x.needs.map((k, j) => <span key={k} className={`tag ${j ? '' : 'gold'}`} style={{ marginRight: 4 }}>{k}</span>)}</td></tr>)}</tbody></table>
        <p className="body sub small">예상 라운드는 OVR, 올해 성적, 학교를 보고 매깁니다. 구단의 내부 평가는 알 수 없어 실제 지명과 다를 수 있습니다.</p></Panel>
    </div></>;
}

/* ---------- 고교야구 ---------- */
export function HighSchool() {
  const g = useGame(), [pick, setPick] = useState(0), c: Cup | undefined = g.cups[Math.min(pick, g.cups.length - 1)];
  const next = [...CUPS.map((x) => ({ ...x, d: `${g.year}-${x.at}` })), { ...CUPS[0], d: `${g.year + 1}-${CUPS[0].at}` }].find((x) => x.d > g.date)!;
  const mine = (id?: string) => !!id && g.players[id]?.agencyId === 'me';
  if (!c) return <Panel title="고교야구 대회"><p>{fmtShort(next.d)} {next.name}가 열립니다. 해마다 5월, 7월, 8월에 16개 학교가 우승을 다투며, 선수들의 성적은 학교 기록에 남습니다.</p></Panel>;
  const live = !!c.next, hot = live ? [] : c.best;
  return <>
    <Panel title={`${c.y} ${c.name} 전국고교야구대회`} extra={<select aria-label="대회 선택" style={{ width: 'auto' }} value={Math.min(pick, g.cups.length - 1)} onChange={(e) => setPick(Number(e.target.value))}>{g.cups.map((x, i) => <option key={x.y + x.id} value={i}>{x.y} {x.name}</option>)}</select>}>
      {live ? <p>대회가 진행 중입니다. 다음 경기는 {fmtShort(c.next!)}에 열립니다.</p> : <p><b className="gold">{c.win} 우승</b>, 준우승 {c.lose}. 다음 대회는 {fmtShort(next.d)} {next.name}입니다.</p>}</Panel>
    <div className="two">
      <div className="stack">{[3, 2, 1, 0].map((r) => { const l = c.games.filter((x) => x.r === r); return !!l.length && <Panel key={r} title={ROUND[r]} flush><ul className="items">{l.map((x) => <li key={x.a + x.b}><div className="hs-game"><span className={x.as > x.bs ? 'b' : 'sub'}>{x.a}</span><b className="num">{x.as} : {x.bs}</b><span className={x.bs > x.as ? 'b' : 'sub'}>{x.b}</span></div>{x.name && <div className="small hs-star">{g.players[x.pid!] ? <button className={`link ${mine(x.pid) ? 'gold' : ''}`} onClick={() => openPlayer(x.pid!)}>{x.name}</button> : x.name} <span className="sub">{x.t}</span></div>}</li>)}</ul></Panel>; })}</div>
      <div className="stack">{!!hot.length && <Panel title="주요 활약 선수" flush><ul className="items">{hot.map((x, i) => { const p = g.players[x.pid]; return <li key={x.pid} className="row">{p && <Portrait p={p} size={44} />}<div className="grow">{p ? <PLink p={p} /> : <b>{x.name}</b>} <span className="sub small">{x.pos}, {x.school}</span> {!i && <span className="tag gold">MVP</span>}{mine(x.pid) && <span className="tag">우리 선수</span>}<div className="small">{x.t}</div></div></li>; })}</ul></Panel>}
        <Panel title="역대 우승 학교" flush><table><tbody>{g.cups.filter((x) => x.win).slice(0, 15).map((x) => <tr key={x.y + x.id}><td className="num sub">{x.y}</td><td>{x.name}</td><td className="b">{x.win}</td><td className="sub">{x.best[0]?.name} MVP</td></tr>)}</tbody></table></Panel></div>
    </div></>;
}
