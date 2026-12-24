/** 신인 드래프트(참가 명단, 구단 수요, 당일 발표, 결과)와 고교야구 대회 */
import { useEffect, useMemo, useState } from 'react';
import type { Cup, DraftPick } from '../engine/types';
import { teamName } from '../engine/data/teams';
import { ageOf, fmtShort } from '../engine/util';
import { stageText } from '../engine/gems';
import { board, clubPlans, DRAFT_DAY, draftScore, expectAt, expectText } from '../engine/draft';
import { CUPS, ROUND } from '../engine/cups';
import { RULES } from '../engine/data/teams';
import { Indie, Empty, Logo, Modal, Panel, PLink, Team } from './parts';
import { Portrait } from './Portrait';
import { RecoButton } from './Reco';
import { play } from './sound';
import { act, go, openPlayer, useGame } from './store';

/* ---------- 드래프트 ---------- */
const mark = (x: DraftPick) => (x.r < x.ex[0] ? <span className="tag good">예상보다 일찍</span> : x.r > x.ex[1] ? <span className="tag bad">예상보다 늦게</span> : null);

export function DraftInfo() {
  const g = useGame(), [again, setAgain] = useState(false), [tab, setTab] = useState(1);
  const done = g.draft?.year === g.year, before = !g.done[`draft:${g.year}`];
  return <>
    {before && <Before />}
    {!before && !done && <Panel title="신인 드래프트"><p className="sub">올해 드래프트는 이미 끝났습니다. 내년부터 지명 과정과 결과를 볼 수 있습니다.</p></Panel>}
    {g.draft && <>
      <Panel title={`${g.draft.year} 신인 드래프트 결과`} extra={<div className="row"><select aria-label="라운드" style={{ width: 'auto' }} value={tab} onChange={(e) => setTab(Number(e.target.value))}>{Array.from({ length: RULES.rounds }, (_, i) => <option key={i} value={i + 1}>{i + 1}라운드</option>)}</select>{done && <button className="btn sm" onClick={() => setAgain(true)}>발표 다시 보기</button>}</div>} flush>
        <table className="dr-list"><tbody>{g.draft.picks.filter((x) => x.r === tab).map((x) => <tr key={x.id} className={x.by === 'me' ? 'me' : ''}><td className="r">{x.n}</td><td><Team id={x.t} /></td><td>{g.players[x.id] ? <PLink p={g.players[x.id]} /> : x.name} <span className="sub small">{x.pos}</span><div className="sub small">{x.from}{x.early && ', 얼리 드래프트'}</div></td><td className="r">{x.ovr}</td><td className="r hm">{mark(x)}</td></tr>)}</tbody></table></Panel>
      <div className="two"><Mine /><Panel title="에이전시별 드래프트 실적" flush>{draftScore(g).length ? <table><thead><tr><th>에이전시</th><th className="r">지명</th><th className="r">1라운드</th><th className="r">최고 순번</th></tr></thead><tbody>{draftScore(g).slice(0, 10).map((x) => <tr key={x.id} className={x.id === 'me' ? 'me' : ''}><td>{x.name}</td><td className="r">{x.n}명</td><td className="r">{x.first || '-'}</td><td className="r">{x.best.r}라운드 {x.best.n}순위</td></tr>)}</tbody></table> : <Empty>에이전시와 계약한 지명 선수가 없습니다.</Empty>}</Panel></div></>}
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

function Mine() {
  const g = useGame(), D = g.draft!, list = D.picks.filter((x) => x.by === 'me');
  return <Panel title="우리 선수 결과" flush>{list.length || D.out.length ? <ul className="items">{list.map((x) => { const p = g.players[x.id]; return <li key={x.id} className="row"><Logo id={x.t} size={34} /><div className="grow">{p ? <PLink p={p} /> : <b>{x.name}</b>} {mark(x)}<div className="sub small">{teamName(x.t)} {x.r}라운드 {x.n}순위 (예상 {expectText(x.ex)})</div></div>{p?.agencyId === 'me' && p.status === '아마추어' && !p.contract ? <button className="btn sm pri" onClick={() => go('nego')}>계약금 협상</button> : p?.contract ? <span className="tag good">입단 확정</span> : null}</li>; })}
    {D.out.map((x) => { const p = g.players[x.id]; return <li key={x.id} className="row"><div className="grow">{p ? <PLink p={p} /> : <b>{x.name}</b>}<div className="sub small">미지명{x.back ? ', 학교에 남음' : p?.school?.level === '대학' ? `, ${p.school.name} 진학` : p?.indie ? `, 독립리그 ${p.indie}${p.retry ? ' (내년 재도전)' : ''}` : p?.teamId ? `, ${teamName(p.teamId)} 입단` : ''}</div></div></li>; })}</ul> : <Empty>올해는 참가한 소속 선수가 없습니다.</Empty>}</Panel>;
}

/** 드래프트 당일. 결과는 이미 구단이 정했고, 여기서는 순서대로 발표만 한다 */
export function DraftDay() {
  return <Show onClose={() => act((s) => { if (s.draft) s.draft.seen = true; }, { silent: true })} />;
}
function Show({ onClose }: { onClose: () => void }) {
  const g = useGame(), list = g.draft!.picks, [i, setI] = useState(0), end = i >= list.length;
  const x = list[Math.min(i, list.length - 1)], me = x?.by === 'me', first = i === 0, p = x && g.players[x.id];
  useEffect(() => { if (end) return; const t = setTimeout(() => setI(i + 1), first ? 4200 : me ? 3600 : x.r === 1 ? 1500 : x.r <= 3 ? 650 : 280); return () => clearTimeout(t); }, [i, end]); // eslint-disable-line
  useEffect(() => { if (!end) play(me ? 'pick' : 'tick'); }, [i]); // eslint-disable-line
  const jump = () => { const n = list.findIndex((y, k) => k > i && y.r > x.r); setI(n < 0 ? list.length : n); };
  const r = end ? RULES.rounds : x.r, mine = list.filter((y) => y.by === 'me'), here = list.filter((y, k) => y.r === r && (end || k <= i));
  return <Modal label={`${g.draft!.year} 신인 드래프트`} onClose={onClose}>
    <div className="dhead"><div className="grow"><h2 style={{ fontSize: 19 }}>{g.draft!.year} 신인 드래프트</h2><span className="sub small">{end ? '모든 지명이 끝났습니다' : `${x.r}라운드 ${x.n}순위 지명 중`}</span></div><button className="btn sm" onClick={onClose}>닫기</button></div>
    <div className="dbody">
      {!end ? <div className="dr-now" data-me={me} data-first={first} key={x.id}>
        {first && <p className="dr-one">전체 1순위</p>}
        <div className="dr-pick"><Logo id={x.t} size={first ? 104 : 76} />{p ? <Portrait p={p} size={first ? 132 : 100} /> : null}
          <div><span className="sub">{teamName(x.t)}의 선택</span><b className="dr-name">{x.name}</b><span>{x.pos}, {x.from}{x.early && ' (얼리 드래프트)'}, OVR {x.ovr}</span><span className="row" style={{ gap: 6 }}>{me && <span className="tag gold">우리 선수</span>}{mark(x)}</span></div></div>
        {me && <p className="gold b">{g.agency.name} 소속 {x.name} 선수가 지명됐습니다.</p>}</div>
        : <div><h3>우리 선수</h3>{mine.length || g.draft!.out.length ? <ul className="items">{mine.map((y) => <li key={y.id} className="row"><Logo id={y.t} size={32} /><b className="grow">{y.name}</b><span>{y.r}라운드 {y.n}순위</span>{mark(y)}</li>)}{g.draft!.out.map((y) => <li key={y.id} className="row"><b className="grow">{y.name}</b><span className="sub">미지명</span></li>)}</ul> : <p className="sub">참가한 소속 선수가 없습니다.</p>}
          <h3 style={{ marginTop: 14 }}>1라운드</h3></div>}
      <ol className="dr-row">{(end ? list.filter((y) => y.r === 1) : here).map((y) => <li key={y.id} data-me={y.by === 'me'}><span className="num sub">{y.n}</span><Logo id={y.t} size={24} /><b>{y.name}</b><span className="sub small">{y.pos}</span></li>)}</ol>
    </div>
    <div className="dfoot">{!end ? <><button className="btn" onClick={() => setI(list.length)}>전체 결과 보기</button><button className="btn" onClick={jump}>라운드 건너뛰기</button><button className="btn pri" onClick={() => setI(i + 1)}>다음 지명</button></>
      : mine.some((y) => g.players[y.id]?.status === '아마추어' && !g.players[y.id].contract) ? <><button className="btn" onClick={onClose}>닫기</button><button className="btn pri" onClick={() => { onClose(); go('nego'); }}>신인 계약금 협상</button></> : <button className="btn pri" onClick={onClose}>확인</button>}</div>
  </Modal>;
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
