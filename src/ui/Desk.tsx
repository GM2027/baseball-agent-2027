/** 업무 센터: 접수한 업무, 진행 중인 협상, 언론 대응, 계약 분쟁을 한곳에서 보고, 구단과의 관계를 관리한다 */
import { negoName } from '../engine/dealName';
import { useState, type ReactNode } from 'react';
import type { Dispute, GameState, HomeCase, Negotiation, Player, Press, Work } from '../engine/types';
import { TEAMS, teamName } from '../engine/data/teams';
import { leagueOf } from '../engine/data/overseas';
import { casePic, negoPic, pressPic, workPic, type Pic } from '../engine/data/visuals';
import { CATS, TASKS, type WorkCat } from '../engine/data/workdef';
import { gmOf, memoryText } from '../engine/gm';
import { clubLevel, clubRel, DESK, deskOf, DESK_CLUBS, meetBlock, meetClubs, meetOdds, staffOf, TAGS, type Tag } from '../engine/desk';
import { actWork, baseCost, didOf, DOING, dday, defOf, HI, needsMe, openWorks, STEPS, stepOf, workActs, workPay, type WorkOpt } from '../engine/work';
import { WAY } from '../engine/data/ways';
import { AREAS as SKILLS, JOBS } from '../engine/skill';
import { CASES, openCases } from '../engine/cases';
import { mediaName, mediaOf, openPress } from '../engine/press';
import { arbOpen } from '../engine/arb';
import { CaseDetail } from './Cases';
import { PressDetail } from './Press';
import { homeDue, homeMine, homeNote, homePic, homeStage, homeWait, openHomes } from '../engine/homecoming';
import { HomeDetail } from './Homecoming';
import { diffDays, fmtDate, fmtShort, won } from '../engine/util';
import { SceneBanner, ScenePic } from './Art';
import { AgencyLogo, CompanyLogo } from './Brand';
import { JobMark } from './Job';
import { Confirm, Empty, Panel, PLink, Team, type Ask } from './parts';
import { Portrait } from './Portrait';
import { useMobile } from './Mobile';
import { act, closePlayer, go, setTab, useGame } from './store';

export const Tags = ({ list }: { list: Tag[] }) => <>{list.map((t) => <span key={t} className="tag" title={TAGS[t].hint}>{t}</span>)}</>;
const tone = (v: number) => (v >= 60 ? 'good' : v < 40 ? 'bad' : 'sub');

/* ---------- 업무 한 건 ---------- */
/** 업무, 협상, 분쟁, 취재를 같은 줄로 보여 주기 위한 모양 */
export interface Row { id: string; pic: Pic; who?: Player; team?: string | null; brand?: string; title: string; st: string; due: string | null; hi: number; note: string; cat: WorkCat; /** 우리가 답할 차례 */ mine: boolean; fresh?: boolean; wait?: boolean; late?: boolean; end?: string; w?: Work; n?: Negotiation; c?: Dispute; y?: Press; h?: HomeCase }
const clubOf = (p?: Player) => p?.teamId ?? p?.overseas ?? null;
export function rowsOf(g: GameState): Row[] {
  const w = (g.works ?? []).filter((x) => !x.pid || g.players[x.pid]).map((x): Row => { const D = defOf(x), p = g.players[x.pid] as Player | undefined; return { id: x.id, pic: workPic(x), who: p, team: D.who === '구단' ? clubOf(p) : null, brand: x.brand, title: D.title, st: x.st, due: x.end ? null : x.due, hi: x.hi, note: x.end ? x.res ?? '' : x.turn && x.turn !== '-' ? x.turn : D.want, cat: TASKS[D.img].cat, mine: needsMe(x), fresh: x.st === '신규 의뢰', wait: !!x.ans, late: x.late, end: x.end, w: x }; });
  const n = g.negotiations.filter((x) => x.status === '진행' && g.players[x.playerId]).map((x): Row => ({ id: x.id, pic: negoPic(x), who: g.players[x.playerId], team: x.offers.length === 1 ? x.offers[0].teamId : clubOf(g.players[x.playerId]), title: `${negoName(x, g.players[x.playerId])} 계약 협상`, st: x.talk?.hold || arbOpen(x) || !x.offers.length ? '답변 대기' : '협의 중', due: x.deadline, hi: 3, note: arbOpen(x) ? '연봉 조정 진행 중' : x.offers.length ? `받은 제안 ${x.offers.length}건` : '제안을 기다리는 중', cat: '계약 협상', mine: !!x.offers.length && !x.talk?.hold && !arbOpen(x), wait: !!x.talk?.hold || arbOpen(x) || !x.offers.length, n: x }));
  const c = (g.cases ?? []).filter((x) => g.players[x.pid]).map((x): Row => ({ id: x.id, pic: casePic(x), who: g.players[x.pid], team: x.tid, title: CASES[x.k].name, st: x.end ? x.res! : x.st, due: x.end || x.st === '결정 도착' ? null : x.due, hi: 3, note: x.end ? x.out ?? '' : `상대 ${x.who}`, cat: '언론·법무', mine: !x.end && x.st !== '답변 대기' && x.st !== '중재 중', wait: x.st === '답변 대기' || x.st === '중재 중', fresh: x.st === '확인 중' && !x.chk && !x.met, end: x.end, c: x }));
  const y = (g.press ?? []).filter((x) => g.players[x.pid]).map((x): Row => ({ id: x.id, pic: pressPic(x), who: g.players[x.pid], team: x.tid, title: x.t, st: x.end ? '완료' : x.b, due: x.end ? null : x.due, hi: x.big ? 3 : 2, note: x.end ? x.res ?? '' : '답변을 기다리는 취재', cat: '언론·법무', mine: !x.end, fresh: !x.end && !x.conf, end: x.end, y: x }));
  const h = (g.homes ?? []).filter((x) => g.players[x.pid]).map((x): Row => ({ id: x.id, pic: homePic(g, x), who: g.players[x.pid], team: clubOf(g.players[x.pid]), title: '국내 복귀', st: homeStage(g, x), due: homeDue(g, x), hi: 3, note: homeNote(g, x), cat: '계약 협상', mine: homeMine(g, x), wait: homeWait(g, x), fresh: !x.end && homeStage(g, x) === '신규 의뢰', end: x.end, h: x }));
  return [...h, ...w, ...n, ...c, ...y];
}
const FINAL = new Set(['결정 대기', '결정 도착', '합의안 도착']);
const left = (g: GameState, r: Row) => (r.due ? diffDays(g.date, r.due) : 999);
/** 우리가 답할 차례이고 사흘 안에 끝나거나 최종 결정만 남은 일 */
export const urgent = (g: GameState, r: Row) => !r.end && r.mine && (left(g, r) <= 3 || FINAL.has(r.st));
/** 급한 일, 우리가 답할 일, 중요도, 마감 순서 */
export const byRank = (g: GameState) => (a: Row, b: Row) => Number(urgent(g, b)) - Number(urgent(g, a)) || Number(b.mine) - Number(a.mine) || b.hi - a.hi || left(g, a) - left(g, b);

/** 마감까지 남은 날. 사흘 안이면 빨강, 일주일 안이면 주황 */
export function Due({ g, to, end }: { g: GameState; to: string | null | undefined; end?: string }) {
  if (end) return <span className="due">{fmtShort(end)}</span>;
  if (!to) return null;
  const n = diffDays(g.date, to);
  return <span className="due num" data-hot={n <= 3 ? 'red' : n <= 7 ? 'orange' : undefined} title={`${fmtDate(to)}까지`}>{dday(g.date, to)}</span>;
}
const Hi = ({ v }: { v: number }) => <span className="hi" data-v={v} title={`중요도 ${HI[v]}`}>{HI[v]}</span>;
/** 관련 구단 또는 기업의 로고와 이름 */
const Side = ({ r }: { r: Row }) => (r.brand ? <span className="who1 firm1"><CompanyLogo name={r.brand} size={20} />{r.brand}</span> : r.team ? <Team id={r.team} /> : null);
export function RowBody({ g, r }: { g: GameState; r: Row }) {
  return <><ScenePic pic={r.pic} cls="wpic" /><span className="wtxt"><b>{r.title}</b><small>{r.who ? r.who.name : g.agency.name}<Side r={r} /></small><em>{r.note}</em></span><span className="wend"><Due g={g} to={r.due} end={r.end} /><span className="st" data-st={r.end ? 'end' : urgent(g, r) ? 'red' : r.wait ? 'wait' : r.fresh ? 'new' : undefined}>{r.st}</span><Hi v={r.hi} /></span></>;
}

/* ---------- 업무 센터 ---------- */
type Kind = 'all' | 'hot' | 'today' | 'new' | 'wip' | 'wait' | 'done' | 'late';
type Sort = 'hi' | 'due' | 'who' | 'st';
const KINDS: [Kind, string][] = [['all', '전체'], ['hot', '긴급'], ['today', '오늘 마감'], ['new', '신규 의뢰'], ['wip', '진행 중'], ['wait', '답변 대기'], ['done', '완료'], ['late', '기한 초과']];
const inKind = (g: GameState, r: Row, k: Kind) => (k === 'done' ? !!r.end && !r.late : k === 'late' ? !!r.end && !!r.late : r.end ? false : k === 'all' || (k === 'hot' ? urgent(g, r) : k === 'today' ? left(g, r) <= 0 : k === 'new' ? !!r.fresh : k === 'wait' ? !!r.wait : !r.fresh && !r.wait));
let aim: string | null = null;
/** 다른 화면에서 업무 하나를 펼친다 */
export const openWork = (id: string | null) => { aim = id; closePlayer(); go('home'); setTab('home', 'work'); };

export function WorkCenter() {
  const g = useGame(), mob = useMobile(), [kind, setKind] = useState<Kind>('all'), [sort, setSort] = useState<Sort>('hi'), [who, setWho] = useState(''), [cat, setCat] = useState<WorkCat | ''>(''), [id, setId] = useState<string | null>(() => { const x = aim; aim = null; return x; });
  const all = rowsOf(g), men = [...new Map(all.filter((r) => r.who).map((r) => [r.who!.id, r.who!.name]))], name = (r: Row) => r.who?.name ?? '';
  const by: Record<Sort, (a: Row, b: Row) => number> = { hi: byRank(g), due: (a, b) => left(g, a) - left(g, b), who: (a, b) => name(a).localeCompare(name(b), 'ko'), st: (a, b) => a.st.localeCompare(b.st, 'ko') || left(g, a) - left(g, b) }, past = kind === 'done' || kind === 'late';
  const list = all.filter((r) => inKind(g, r, kind) && (!who || r.who?.id === who) && (!cat || r.cat === cat)).sort(past ? (a, b) => (b.end ?? '').localeCompare(a.end ?? '') : by[sort]);
  // 방금 끝낸 업무도 결과를 읽을 수 있게 계속 펼쳐 둔다
  const cur = all.find((r) => r.id === id) ?? (mob ? undefined : list[0]);
  const show = (k: Kind) => { setKind(k); setId(null); };
  return <div className="stack">
    <Panel title="업무 센터" extra={<span className="sub small">언론 평가 <b>{Math.round(mediaOf(g))}</b> {mediaName(mediaOf(g))}</span>} flush>
      <div className="wk-sum" role="group" aria-label="업무 분류">{KINDS.map(([k, t]) => { const n = all.filter((r) => inKind(g, r, k)).length; return <button key={k} aria-pressed={kind === k} data-hot={n > 0 && (k === 'hot' ? 'red' : k === 'today' ? 'orange' : undefined)} onClick={() => show(k)}><b className="num">{n}</b>{t}</button>; })}</div>
      <div className="mail" data-open={mob && !!cur}>
        <div className="mlist"><div className="wk-sort"><select aria-label="정렬" value={sort} disabled={past} onChange={(e) => setSort(e.target.value as Sort)}><option value="hi">중요한 순서</option><option value="due">마감일순</option><option value="who">선수순</option><option value="st">상태순</option></select>
          <select aria-label="선수" value={who} onChange={(e) => { setWho(e.target.value); setId(null); }}><option value="">모든 선수</option>{men.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select>
          <select aria-label="유형" value={cat} onChange={(e) => { setCat(e.target.value as WorkCat | ''); setId(null); }}><option value="">모든 유형</option>{CATS.map((c) => <option key={c}>{c}</option>)}</select></div>
          {list.length ? <ul>{list.map((r) => <li key={r.id}><button className="mrow wrow" aria-current={cur?.id === r.id} data-new={!!r.fresh} onClick={() => setId(r.id)}><RowBody g={g} r={r} /></button></li>)}</ul>
            : <Empty>{kind === 'done' ? '마친 업무가 아직 없습니다.' : kind === 'late' ? '기한을 넘긴 업무가 없습니다.' : '이 분류에 해당하는 업무가 없습니다. 선수와 회사의 상황에 따라 새 의뢰가 들어옵니다.'}</Empty>}</div>
        <div className="mread" onClickCapture={() => { if (cur) setId(cur.id); }}>{cur ? <>{mob && <button className="btn sm" style={{ marginBottom: 10 }} onClick={() => setId(null)}>목록으로</button>}{cur.w ? <Detail key={cur.id} w={cur.w} p={cur.who} /> : cur.c ? <CaseDetail key={cur.id} c={cur.c} /> : cur.y ? <PressDetail key={cur.id} y={cur.y} /> : cur.h ? <HomeDetail key={cur.id} c={cur.h} /> : <article className="stack"><SceneBanner pic={cur.pic}><span className="nmeta"><span className="tag">계약 협상</span><Due g={g} to={cur.due} /></span><h3>{cur.title}</h3></SceneBanner><People p={cur.who} team={cur.team} /><p>{cur.n!.log[0]?.text ?? cur.note}</p><div className="row"><button className="btn pri" onClick={() => go('nego')}>협상 화면 열기</button></div></article>}</> : <Empty>읽을 업무를 골라 주세요.</Empty>}</div>
      </div>
    </Panel>
    <Clubs />
  </div>;
}
/** 의뢰한 선수, 관련 구단과 기업 */
export function People({ p, team, brand, who }: { p?: Player; team?: string | null; brand?: string; who?: string }) {
  const g = useGame();
  return <div className="wppl">{p ? <span className="who1"><Portrait p={p} size={44} /><span><PLink p={p} /><small className="sub">{p.pos}, 신뢰도 {Math.round(p.trust)}</small></span></span> : <span className="who1"><AgencyLogo a={g.agency} size={44} /><span><b>{g.agency.name}</b><small className="sub">회사 업무</small></span></span>}
    {team && <span className="who1"><span><small className="sub">관련 구단</small><Team id={team} /></span></span>}{brand && <span className="who1"><CompanyLogo name={brand} size={40} /><span><small className="sub">관련 기업</small><b>{brand}</b></span></span>}{who && <span className="who1"><span><small className="sub">협의 상대</small><b>{who}</b></span></span>}</div>;
}
/** 진행 단계 */
export const Steps = ({ list, at, end }: { list: string[]; at: number; end?: boolean }) => <ol className="case-steps" style={{ gridTemplateColumns: `repeat(${list.length}, minmax(0, 1fr))` }}>{list.map((t, i) => <li key={t} data-on={i === at} data-done={i < at || (end && i === at)} aria-current={i === at ? 'step' : undefined}>{t}</li>)}</ol>;

/** 대응 방법 한 장 */
function WayCard({ o, pick, tip }: { o: WorkOpt; pick: () => void; tip: boolean }) {
  const y = o.way!;
  return <button type="button" className="way" data-job={!!y.job} disabled={!!o.block} onClick={pick}>
    <span className="wtags">{y.job ? <JobMark k={y.job} /> : y.area ? <span className="tag gold">{SKILLS[y.area].name} 전문</span> : y.rel ? <span className="tag good">{y.rel === 'club' ? '구단 신뢰' : y.rel === 'trust' ? '선수 신뢰' : '기업 신뢰'}</span> : null}{tip && <span className="tag good">직원 추천</span>}</span>
    <b>{o.label}</b>{y.job && <small className="gold">{JOBS[y.job].how}</small>}<span className="small">{o.hint}</span><span className="small sub">위험: {o.risk}</span><span className="small view">{o.block ?? o.view}</span></button>;
}
function Detail({ w, p }: { w: Work; p?: Player }) {
  const g = useGame(), D = defOf(w), T = TASKS[D.img], [ask, setAsk] = useState<Ask | null>(null), pay = workPay(g, w), acts = workActs(g, w), ways = acts.filter((a) => a.way), rest = acts.filter((a) => !a.way), club = D.who === '구단' ? clubOf(p) : null;
  const run = (id: string) => { act((s) => actWork(s, w.id, id)); };
  const pick = (o: WorkOpt) => (o.cost ? setAsk({ title: `${o.label}, 비용 ${won(o.cost)}`, body: `지금 ${won(o.cost)}을 지출합니다. 결과와 관계없이 돌려받지 못합니다.`, yes: '지출 승인', run: () => run(o.id) }) : o.id === 'drop' && w.st !== '신규 의뢰' ? setAsk({ title: '협의를 중단할까요?', body: '지금까지 진행한 협의를 끝냅니다. 쓴 비용은 돌아오지 않습니다.', yes: '협의 중단', danger: true, run: () => run(o.id) }) : run(o.id));
  const kv: [string, ReactNode][] = [['접수일', fmtDate(w.d)], ['마감일', w.end ? '종료' : <>{fmtShort(w.due)} <Due g={g} to={w.due} /></>], ['중요도', HI[w.hi]], ['예상 수입', pay ? `수수료 ${won(pay)}` : '없음'], ['기본 비용', D.cost ? (w.paid ? '지급함' : won(baseCost(g, w))) : '없음'], ['예상 처리 기간', `${D.days}일 안팎`]];
  return <article className="stack">
    <SceneBanner pic={workPic(w)}><span className="nmeta"><span className="tag">{T.cat}</span><span className="tag">{T.name}</span><Due g={g} to={w.end ? null : w.due} /></span><h3>{D.title}</h3><p className="small">{w.st}{w.ans && `, ${fmtShort(w.ans)}쯤 ${w.st === '직원 검토' ? '의견' : '답변'} 예정`}</p></SceneBanner>
    <People p={p} team={club} brand={w.brand} who={D.who} />
    <Steps list={STEPS} at={stepOf(w)} end={!!w.end} />
    <div className="wbg"><p>{D.body}</p>{w.x && <p className="sub small">{w.x}</p>}<p><span className="sub">{p ? '선수의 요구 조건' : '목표'} </span><b>{D.want}</b></p></div>
    <dl className="wk-kv">{kv.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
    {w.info && <p className="mdone"><b>확인한 자료</b><span>{w.info}</span></p>}
    {w.op && !w.end && <p className="mdone"><b>직원 검토 의견</b><span>{w.op.t}</span></p>}
    {w.end ? <p className="mdone" data-res={w.st === '해결 완료' ? 'ok' : w.st === '부분 해결' ? 'mid' : 'no'}><b>{w.st}</b><span className="sub small">{fmtDate(w.end)}</span><span>{w.res}</span></p> : <>
      {w.turn && w.turn !== '-' && <p className="mdone" data-res="mid"><b>상대의 답변</b><span>{w.turn}</span></p>}
      {w.ans ? <p className="wwait">{w.st === '직원 검토' ? '직원이 자료를 살펴보고 있습니다.' : `'${WAY.get(w.ways?.at(-1) ?? '')?.t ?? '협의'}' 방법으로 진행하고 있습니다.`} 날짜를 진행하면 {fmtShort(w.ans)}쯤 {w.st === '직원 검토' ? '의견이' : '답이'} 옵니다. 그동안 한 일은 아래 진행 기록에 남습니다.</p> : w.win ? <div className="asks">{rest.map((a) => <button key={a.id} className={a.primary ? 'on' : ''} disabled={!!a.block} onClick={() => pick(a)}><b>{a.label}</b><span className="sub small">{a.block ?? a.hint}</span></button>)}</div>
        : <><div><h3>대응 방법</h3><div className="ways">{ways.map((o) => <WayCard key={o.id} o={o} tip={w.op?.way === o.way!.id} pick={() => pick(o)} />)}</div></div>
          <div className="wmore">{rest.map((a) => <button key={a.id} className="btn sm" disabled={!!a.block} title={a.hint} onClick={() => pick(a)}>{a.label}{a.block && <small>{a.block}</small>}</button>)}</div></>}</>}
    {w.end && !!didOf(w).length && <div className="wrep"><h3>결과 보고: 우리가 한 일</h3><ol>{didOf(w).map((l, i) => <li key={i}><span className="sub num small">{fmtShort(l.d)}</span> {l.who !== DOING && <b>{l.who}. </b>}{l.t}</li>)}</ol></div>}
    <div><h3>진행 기록</h3><ol className="wlog">{w.log.map((l, i) => <li key={i}><span className="num sub">{fmtShort(l.d)}</span><span>{l.who && <b>{l.who} </b>}{l.t}</span></li>)}</ol></div>
    <Confirm ask={ask} onClose={() => setAsk(null)} />
  </article>;
}
/** 아직 답하거나 정하지 않은 일의 수: 새 의뢰, 결정할 업무, 취재, 답이 온 분쟁 */
export const freshCount = (g: GameState) => openWorks(g).filter((w) => w.st === '신규 의뢰' || w.win).length + openPress(g).length + openCases(g).filter((c) => c.st !== '답변 대기' && c.st !== '중재 중').length + openHomes(g).filter((c) => homeMine(g, c)).length;
export const deskCount = (g: GameState) => openHomes(g).length + openWorks(g).length + openPress(g).length + openCases(g).length;
/** 선수 화면의 업무 목록 */
export function PlayerWorks({ p }: { p: Player }) {
  const g = useGame(), l = rowsOf(g).filter((r) => (r.w || r.h) && !r.end && r.who?.id === p.id);
  return l.length ? <div><h3>맡긴 업무</h3><ul className="wlist">{l.map((r) => <li key={r.id}><button className="mrow wrow" onClick={() => openWork(r.id)}><RowBody g={g} r={r} /></button></li>)}</ul></div> : null;
}

/* ---------- 구단 관계 ---------- */
const AREAS = [['KR', '국내'], ['AMB', '미국'], ['JPL', '일본'], ['TWL', '대만']] as const;
/** 구단을 한 줄에 한 곳씩 보여 주고, 체크한 구단에 한꺼번에 면담을 요청한다 */
export function Clubs({ tour }: { tour?: string }) {
  const g = useGame(), [area, setArea] = useState<(typeof AREAS)[number][0]>('KR'), [sel, setSel] = useState<string[]>([]), [open, setOpen] = useState<string | null>(null);
  const ids = area === 'KR' ? TEAMS.map((t) => t.id) : DESK_CLUBS.filter((id) => leagueOf(id)?.id === area);
  const ap = g.agency.ap, can = ids.filter((id) => !meetBlock(g, id)), on = can.filter((id) => sel.includes(id)).slice(0, ap), max = Math.min(can.length, ap), all = max > 0 && on.length === max;
  const flip = (id: string) => setSel(on.includes(id) ? on.filter((x) => x !== id) : [...on, id]);
  return <Panel title="구단 관계와 면담" extra={<span className="sub small">관계가 좋으면 답이 빠르고 협의가 잘 통합니다</span>} tour={tour} flush><div className="clubs">
    <div className="mbox" role="group" aria-label="리그">{AREAS.map(([k, t]) => <button key={k} aria-pressed={area === k} onClick={() => { setArea(k); setSel([]); setOpen(null); }}>{t}</button>)}</div>
    <div className="cl-bar"><label><input type="checkbox" checked={all} disabled={!max} onChange={() => setSel(all ? [] : can.slice(0, ap))} /><b>전체 선택</b></label>
      <span className="sub small grow">{!can.length ? (ap < 1 ? '활동력이 부족합니다' : '지금 면담할 수 있는 구단이 없습니다') : `${on.length}곳 선택, 활동력 ${ap} 중 ${on.length} 사용${can.length > ap ? `. 이번에는 ${ap}곳까지` : ''}`}</span>
      <button className="btn pri" disabled={!on.length} onClick={() => { act((s) => meetClubs(s, on)); setSel([]); }}>{on.length ? `${on.length}곳에 ` : ''}면담 요청</button></div>
    <div className="cl-row cl-head" aria-hidden="true"><span /><span>구단</span><span>관계</span><span>담당자</span><span>면담</span><span /></div>
    {ids.map((id) => <Club key={id} id={id} on={on.includes(id)} full={on.length >= ap} flip={() => flip(id)} open={open === id} toggle={() => setOpen(open === id ? null : id)} />)}</div></Panel>;
}
function Club({ id, on, full, flip, open, toggle }: { id: string; on: boolean; full: boolean; flip: () => void; open: boolean; toggle: () => void }) {
  const g = useGame(), v = Math.round(clubRel(g, id)), D = deskOf(g, id), who = staffOf(g, id), gm = gmOf(id, g), block = meetBlock(g, id), was = D.asked && diffDays(D.asked, g.date) < DESK.meetGap;
  return <div className="cl-item" data-on={on}><div className="cl-row">
    <label className="cl-name"><input type="checkbox" checked={on} disabled={!!block || (full && !on)} onChange={flip} /><Team id={id} /></label>
    <div className="cl-rel"><b className="num">{v}</b><span className={`small nw ${tone(v)}`}>{clubLevel(v)}</span><div className="bar"><i style={{ width: `${v}%`, background: v >= 60 ? 'var(--good)' : v < 40 ? 'var(--bad)' : 'var(--gold)' }} /></div></div>
    <div className="cl-who"><span className="nw">{who.name} {who.role}</span><span className="sub small">{who.tags.join(', ')}</span></div>
    <div className="cl-meet small">{was && <span className={D.last === D.asked ? 'good b' : 'sub b'}>{D.last === D.asked ? '만남' : '일정 안 맞음'}</span>}<span className="sub">{block ? (was ? `다음 요청 ${block}` : block) : `가능성 ${Math.round(meetOdds(g, id) * 100)}%`}</span></div>
    <button className="btn sm" aria-expanded={open} aria-label={`${teamName(id)} 자세히`} onClick={toggle}>{open ? '접기' : '자세히'}</button></div>
    {open && <div className="stack cl-more" style={{ gap: 10 }}>
      <p className="sub small">{who.tags.map((t) => TAGS[t].hint).join('. ')}.{gm && ` ${gm.trait.hint}. ${memoryText(g, id)}.`}</p>
      <dl className="wk-kv">{([['상호 신뢰도', Math.round(D.bond)], ['계약 성사', `${D.ok}회`], ['결렬', `${D.fail}회`], ['분쟁', `${D.cases}회`], ['마지막 면담', D.last ? fmtDate(D.last) : '없음']] as const).map(([k, x]) => <div key={k}><dt>{k}</dt><dd>{x}</dd></div>)}</dl>
      {D.log.length ? <ul className="items">{D.log.slice(0, 5).map((l, i) => <li key={i} className="small hd" style={{ paddingInline: 0 }}><span><span className="sub num">{fmtShort(l.d)}</span> {l.t}</span>{l.v !== 0 && <span className={`num ${l.v > 0 ? 'good' : 'bad'}`}>{l.v > 0 ? '+' : ''}{l.v}</span>}</li>)}</ul> : <p className="sub small">아직 관계가 달라진 일이 없습니다.</p>}
    </div>}</div>;
}
