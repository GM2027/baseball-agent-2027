/** 업무 센터: 선수가 맡긴 업무, 진행 중인 협상, 언론 대응, 계약 분쟁을 한곳에서 보고, 구단과의 관계를 관리한다 */
import { useState, type ReactNode } from 'react';
import type { Dispute, GameState, Negotiation, Player, Press, Work } from '../engine/types';
import { TEAMS, teamName } from '../engine/data/teams';
import { leagueOf } from '../engine/data/overseas';
import { gmOf, memoryText } from '../engine/gm';
import { clubLevel, clubRel, deskOf, DESK_CLUBS, meetBlock, meetClub, meetOdds, staffOf, TAGS, type Tag } from '../engine/desk';
import { actWork, defOf, dueSoon, HI, openWorks, workActs, workOdds } from '../engine/work';
import { CASES, openCases } from '../engine/cases';
import { mediaName, mediaOf, openPress } from '../engine/press';
import { arbOpen } from '../engine/arb';
import { CaseDetail } from './Cases';
import { PressDetail } from './Press';
import { diffDays, fmtDate, fmtShort, won } from '../engine/util';
import { Empty, Panel, PLink, Team } from './parts';
import { Portrait } from './Portrait';
import { useMobile } from './Mobile';
import { act, closePlayer, go, setTab, useGame } from './store';

export const Tags = ({ list }: { list: Tag[] }) => <>{list.map((t) => <span key={t} className="tag" title={TAGS[t].hint}>{t}</span>)}</>;
const tone = (v: number) => (v >= 60 ? 'good' : v < 40 ? 'bad' : 'sub');

/* ---------- 업무 센터 ---------- */
type Kind = 'all' | 'new' | 'wip' | 'wait' | 'nego' | 'press' | 'case' | 'due' | 'done';
type Sort = 'hi' | 'due' | 'who' | 'st';
const KINDS: [Kind, string][] = [['all', '전체'], ['new', '신규 의뢰'], ['wip', '진행 중'], ['wait', '답변 대기'], ['nego', '계약 협상'], ['press', '언론 대응'], ['case', '계약 분쟁'], ['due', '기한 임박'], ['done', '완료']];
interface Row { id: string; who: Player; title: string; st: string; due: string | null; hi: number; note: string; end?: string; w?: Work; n?: Negotiation; c?: Dispute; y?: Press }
function rowsOf(g: GameState): Row[] {
  const w = (g.works ?? []).filter((x) => g.players[x.pid]).map((x): Row => ({ id: x.id, who: g.players[x.pid], title: defOf(x).title, st: x.st, due: x.end ? null : x.due, hi: x.hi, note: x.end ? x.res ?? '' : defOf(x).want, end: x.end, w: x }));
  const n = g.negotiations.filter((x) => x.status === '진행' && g.players[x.playerId]).map((x): Row => ({ id: x.id, who: g.players[x.playerId], title: `${x.kind} 계약 협상`, st: x.talk?.hold || arbOpen(x) ? '답변 대기' : '협의 중', due: x.deadline, hi: 3, note: arbOpen(x) ? '연봉 조정 진행 중' : x.offers.length ? `제안 ${x.offers.length}건` : '제안을 기다리는 중', n: x }));
  const c = (g.cases ?? []).filter((x) => g.players[x.pid]).map((x): Row => ({ id: x.id, who: g.players[x.pid], title: CASES[x.k].name, st: x.end ? x.res! : x.st, due: x.end || x.st === '결정 도착' ? null : x.due, hi: 3, note: x.end ? x.out ?? '' : `상대 ${x.who}`, end: x.end, c: x }));
  const y = (g.press ?? []).filter((x) => g.players[x.pid]).map((x): Row => ({ id: x.id, who: g.players[x.pid], title: x.t, st: x.end ? '완료' : x.b, due: x.end ? null : x.due, hi: x.big ? 3 : 2, note: x.end ? x.res ?? '' : '답변을 기다리는 취재', end: x.end, y: x }));
  return [...w, ...n, ...c, ...y];
}
const soon = (g: GameState, r: Row) => (r.w ? dueSoon(g, r.w) : !!r.due && diffDays(g.date, r.due) <= 7);
const inKind = (g: GameState, r: Row, k: Kind) => {
  if (k === 'done') return !!r.end;
  if (r.end) return false;
  return k === 'all' || (k === 'new' ? r.st === '신규 의뢰' : k === 'wip' ? !!r.w && (r.st === '검토 중' || r.st === '협의 중') : k === 'wait' ? r.st === '답변 대기' || r.st === '중재 중' : k === 'nego' ? !!r.n : k === 'press' ? !!r.y : k === 'case' ? !!r.c || (!!r.n && arbOpen(r.n)) : soon(g, r));
};
const ORDER = ['결정 도착', '합의안 도착', '확인 중', '협의 중', '신규 의뢰', '공식 발표', '확인된 사실', '언론의 추측', '검토 중', '답변 대기', '중재 중'];
const by: Record<Sort, (a: Row, b: Row) => number> = {
  hi: (a, b) => b.hi - a.hi || (a.due ?? '9').localeCompare(b.due ?? '9'), due: (a, b) => (a.due ?? '9').localeCompare(b.due ?? '9'), who: (a, b) => a.who.name.localeCompare(b.who.name, 'ko'), st: (a, b) => ORDER.indexOf(a.st) - ORDER.indexOf(b.st),
};
let aim: string | null = null;
/** 다른 화면에서 업무 하나를 펼친다 */
export const openWork = (id: string | null) => { aim = id; closePlayer(); go('home'); setTab('home', 'work'); };
const Hi = ({ v }: { v: number }) => <span className={`tag ${v === 3 ? 'gold' : ''}`}>{HI[v]}</span>;

export function WorkCenter() {
  const g = useGame(), mob = useMobile(), [kind, setKind] = useState<Kind>('all'), [sort, setSort] = useState<Sort>('hi'), [who, setWho] = useState(''), [id, setId] = useState<string | null>(aim);
  const all = rowsOf(g), men = [...new Map(all.map((r) => [r.who.id, r.who.name]))];
  let list = all.filter((r) => inKind(g, r, kind) && (!who || r.who.id === who)); list = [...list].sort(kind === 'done' ? (a, b) => (b.end ?? '').localeCompare(a.end ?? '') : by[sort]);
  // 방금 끝낸 업무도 결과를 읽을 수 있게 계속 펼쳐 둔다
  const cur = all.find((r) => r.id === id) ?? (mob ? undefined : list[0]);
  const show = (k: Kind) => { setKind(k); setId(null); };
  return <div className="stack">
    <Panel title="업무 센터" extra={<span className="sub small">언론 평가 <b>{Math.round(mediaOf(g))}</b> {mediaName(mediaOf(g))}. 출전과 기용은 구단이 정합니다</span>} flush>
      <div className="wk-sum" role="group" aria-label="업무 분류">{KINDS.map(([k, t]) => <button key={k} aria-pressed={kind === k} onClick={() => show(k)}><b className="num">{all.filter((r) => inKind(g, r, k)).length}</b>{t}</button>)}</div>
      <div className="mail" data-open={mob && !!cur}>
        <div className="mlist"><div className="wk-sort"><select aria-label="정렬" value={sort} disabled={kind === 'done'} onChange={(e) => setSort(e.target.value as Sort)}><option value="hi">중요도순</option><option value="due">마감일순</option><option value="who">선수순</option><option value="st">상태순</option></select>
          <select aria-label="선수" value={who} onChange={(e) => { setWho(e.target.value); setId(null); }}><option value="">모든 선수</option>{men.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select></div>
          {list.length ? <ul>{list.map((r) => <li key={r.id}><button className="mrow" aria-current={cur?.id === r.id} data-new={r.st === '신규 의뢰'} onClick={() => setId(r.id)}><Portrait p={r.who} size={38} /><span className="mtxt"><small><b>{r.who.name}</b><i className={!r.end && soon(g, r) ? 'bad' : ''}>{r.end ? fmtShort(r.end) : r.due ? `${fmtShort(r.due)}까지` : ''}</i></small><span>{r.title}</span><em>{r.st}, {r.note}</em></span><Hi v={r.hi} /></button></li>)}</ul>
            : <Empty>{kind === 'done' ? '마친 업무가 아직 없습니다.' : '이 분류에 해당하는 업무가 없습니다. 선수의 상황에 따라 새 의뢰가 들어옵니다.'}</Empty>}</div>
        <div className="mread" onClickCapture={() => { if (cur) setId(cur.id); }}>{cur ? <>{mob && <button className="btn sm" style={{ marginBottom: 10 }} onClick={() => setId(null)}>목록으로</button>}{cur.w ? <Detail key={cur.id} w={cur.w} p={cur.who} /> : cur.c ? <CaseDetail key={cur.id} c={cur.c} /> : cur.y ? <PressDetail key={cur.id} y={cur.y} /> : <article className="stack"><header><Portrait p={cur.who} size={54} /><div className="grow"><h3>{cur.title}</h3><div className="sub small"><PLink p={cur.who} />{cur.due && `, ${fmtDate(cur.due)}까지`}</div></div></header><p>{cur.n!.log[0]?.text ?? cur.note}</p><div className="row"><button className="btn pri" onClick={() => go('nego')}>협상 화면 열기</button></div></article>}</> : <Empty>읽을 업무를 골라 주세요.</Empty>}</div>
      </div>
    </Panel>
    <Clubs />
  </div>;
}
function Detail({ w, p }: { w: Work; p: Player }) {
  const g = useGame(), D = defOf(w), facts: [string, ReactNode][] = [['발생일', fmtDate(w.d)], ['처리 기한', w.end ? '종료' : `${fmtDate(w.due)} (${diffDays(g.date, w.due)}일 남음)`], ['중요도', HI[w.hi]], ['예상 소요 기간', `${D.days}일 안팎`], ['예상 비용', D.cost ? `${won(D.cost)}${w.paid ? ' (지급함)' : ''}` : '없음'], ['협의 상대', D.who === '구단' && p.teamId ? teamName(p.teamId) : D.who]];
  return <article className="stack">
    <header><Portrait p={p} size={54} /><div className="grow"><h3>{D.title}</h3><div className="sub small"><PLink p={p} />, {D.cat} 업무</div></div><span className={`tag ${w.st === '해결 완료' || w.st === '신규 의뢰' ? 'gold' : ''}`}>{w.st}</span></header>
    <p>{D.body}</p>
    <p><span className="sub">선수의 요구 조건 </span><b>{D.want}</b></p>
    <dl className="wk-kv">{facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
    {w.info && <p className="mdone"><b>확인한 정보</b><span>{w.info}</span></p>}
    {w.end ? <p className="mdone"><b>{w.st}</b><span className="sub small">{fmtDate(w.end)}</span><span>{w.res}</span></p> : <>
      {w.st !== '신규 의뢰' && w.st !== '답변 대기' && <p className="sub small">지금 협의하면 잘 풀릴 가능성 {Math.round(workOdds(g, w) * 100)}%. 다 이루지 못해도 충분히 설명하면 선수의 신뢰를 얻습니다.</p>}
      <div className="asks">{workActs(g, w).map((a) => <button key={a.id} className={a.primary ? 'on' : ''} disabled={!!a.block} onClick={() => act((s) => actWork(s, w.id, a.id))}><b>{a.label}</b><span className="sub small">{a.block ?? a.hint}</span></button>)}</div></>}
    <details><summary>진행 기록</summary><ul className="items">{w.log.map((l, i) => <li key={i} className="small" style={{ paddingInline: 0 }}><span className="sub num">{fmtShort(l.d)}</span> {l.t}</li>)}</ul></details>
  </article>;
}
/** 아직 답하거나 정하지 않은 일의 수: 새 의뢰, 취재, 답이 온 분쟁 */
export const freshCount = (g: GameState) => openWorks(g).filter((w) => w.st === '신규 의뢰').length + openPress(g).length + openCases(g).filter((c) => c.st !== '답변 대기' && c.st !== '중재 중').length;
export const deskCount = (g: GameState) => openWorks(g).length + openPress(g).length + openCases(g).length;
/** 첫 화면의 요약. 급한 업무 세 건까지 보인다 */
export function WorkBox() {
  const g = useGame(), l = [...openWorks(g)].filter((w) => g.players[w.pid]).sort((a, b) => Number(a.st === '답변 대기') - Number(b.st === '답변 대기') || b.hi - a.hi || a.due.localeCompare(b.due));
  const more = [...openCases(g).map((c) => ({ id: c.id, t: `${g.players[c.pid]?.name}, ${CASES[c.k].name}`, d: `계약 분쟁, ${c.st}` })), ...openPress(g).map((y) => ({ id: y.id, t: y.t, d: `언론 대응, ${fmtShort(y.due)}까지` }))];
  if (!l.length && !more.length) return null;
  return <Panel title="업무 센터" extra={<div className="row"><span className="count">{l.length + more.length}</span><button className="btn sm" onClick={() => openWork(null)}>업무 센터</button></div>} flush><ul className="items">{more.slice(0, 2).map((x) => <li key={x.id} className="row" style={{ flexWrap: 'nowrap' }}><div className="grow"><b>{x.t}</b><div className="sub small">{x.d}</div></div><button className="btn sm" onClick={() => openWork(x.id)}>보기</button></li>)}{l.slice(0, 3).map((w) => <Line key={w.id} w={w} name={g.players[w.pid].name} />)}</ul></Panel>;
}
function Line({ w, name }: { w: Work; name?: string }) {
  const g = useGame();
  return <li className="row" style={{ flexWrap: 'nowrap' }}><div className="grow"><b>{name ? `${name}, ` : ''}{defOf(w).title}</b><div className="sub small">{w.st}, <span className={dueSoon(g, w) ? 'bad' : ''}>{fmtShort(w.due)}까지</span></div></div><Hi v={w.hi} /><button className="btn sm" onClick={() => openWork(w.id)}>{w.st === '신규 의뢰' ? '확인' : '보기'}</button></li>;
}
/** 선수 화면의 업무 목록 */
export function PlayerWorks({ p }: { p: Player }) {
  const g = useGame(), l = openWorks(g).filter((w) => w.pid === p.id);
  return l.length ? <div><h3>맡긴 업무</h3><ul className="items">{l.map((w) => <Line key={w.id} w={w} />)}</ul></div> : null;
}

/* ---------- 구단 관계 ---------- */
const AREAS = [['KR', '국내'], ['AMB', '미국'], ['JPL', '일본']] as const;
export function Clubs({ tour }: { tour?: string }) {
  const g = useGame(), [area, setArea] = useState<(typeof AREAS)[number][0]>('KR');
  const ids = area === 'KR' ? TEAMS.map((t) => t.id) : DESK_CLUBS.filter((id) => leagueOf(id)?.id === area);
  return <Panel title="구단 관계" extra={<span className="sub small">관계가 좋으면 답이 빠르고 협의가 잘 통합니다</span>} tour={tour} flush><div className="clubs">
    <div className="mbox" role="group" aria-label="리그">{AREAS.map(([k, t]) => <button key={k} aria-pressed={area === k} onClick={() => setArea(k)}>{t}</button>)}</div>
    {[...ids].sort((a, b) => clubRel(g, b) - clubRel(g, a)).map((id) => <Club key={id} id={id} />)}</div></Panel>;
}
function Club({ id }: { id: string }) {
  const g = useGame(), v = Math.round(clubRel(g, id)), D = deskOf(g, id), who = staffOf(g, id), gm = gmOf(id, g), block = meetBlock(g, id);
  return <details><summary><Team id={id} /><span className="nw"><b className="num">{v}</b> <span className={`small ${tone(v)}`}>{clubLevel(v)}</span></span><div className="bar"><i style={{ width: `${v}%`, background: v >= 60 ? 'var(--good)' : v < 40 ? 'var(--bad)' : 'var(--gold)' }} /></div></summary>
    <div className="stack" style={{ gap: 10 }}>
      <div className="row" style={{ gap: 6 }}><b>{who.name} {who.role}</b><Tags list={who.tags} /></div>
      <p className="sub small">{who.tags.map((t) => TAGS[t].hint).join('. ')}.{gm && ` ${gm.trait.hint}. ${memoryText(g, id)}.`}</p>
      <dl className="wk-kv">{([['상호 신뢰도', Math.round(D.bond)], ['계약 성사', `${D.ok}회`], ['결렬', `${D.fail}회`], ['분쟁', `${D.cases}회`], ['마지막 면담', D.last ? fmtDate(D.last) : '없음']] as const).map(([k, x]) => <div key={k}><dt>{k}</dt><dd>{x}</dd></div>)}</dl>
      {D.log.length ? <ul className="items">{D.log.slice(0, 5).map((l, i) => <li key={i} className="small hd" style={{ paddingInline: 0 }}><span><span className="sub num">{fmtShort(l.d)}</span> {l.t}</span>{l.v !== 0 && <span className={`num ${l.v > 0 ? 'good' : 'bad'}`}>{l.v > 0 ? '+' : ''}{l.v}</span>}</li>)}</ul> : <p className="sub small">아직 관계가 달라진 일이 없습니다.</p>}
      <div className="row"><button className="btn sm" disabled={!!block} onClick={() => act((s) => meetClub(s, id))}>면담 요청</button><span className="sub small">{block ?? `활동력 1, 만날 가능성 ${Math.round(meetOdds(g, id) * 100)}%`}</span></div>
    </div></details>;
}
