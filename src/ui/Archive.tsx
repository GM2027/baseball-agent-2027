/** 기록 보관소, 창립 기념, 에이전시 인수. 모두 저장된 실제 기록만 보여 준다 */
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Anniv, GameState, RivalAgency } from '../engine/types';
import { finale } from '../engine/endings';
import { dealName } from '../engine/dealName';
import { GRADES, HOF_POINTS } from '../engine/legacy';
import { lookInto, looked, MERGE, mergeBlock, mergeView, takeOver } from '../engine/merge';
import { PRIZES, trophies } from '../engine/gala';
import { fmtDate, won } from '../engine/util';
import { AgencyLogo } from './Brand';
import { Confirm, Empty, Panel, PLink, Tabs, Team, type Ask } from './parts';
import { Portrait } from './Portrait';
import { act, useGame } from './store';
import { play } from './sound';

type Tab = 'people' | 'deals' | 'draft' | 'abroad' | 'years' | 'prize' | 'time';
const TABS: [Tab, string][] = [['people', '역대 선수'], ['deals', '최고 계약'], ['draft', '드래프트'], ['abroad', '해외 진출'], ['years', '순위와 재정'], ['prize', '수상'], ['time', '성장 연대기']];
const Name = ({ g, id, name }: { g: GameState; id: string; name: string }) => (g.players[id] ? <PLink p={g.players[id]} label={name} /> : <b>{name}</b>);
const Tbl = ({ head, rows, none }: { head: ReactNode; rows: ReactNode[]; none: string }) => { const [n, setN] = useState(30); return rows.length ? <><div className="scroll fit"><table><thead><tr>{head}</tr></thead><tbody>{rows.slice(0, n)}</tbody></table></div>{rows.length > n && <div className="body"><button className="btn sm" onClick={() => setN(n + 50)}>더 보기</button></div>}</> : <Empty>{none}</Empty>; };

/** 예전에 '입단'으로 적힌 육성선수 계약도 입단 기록을 보고 바로 부른다 */
const kindOf = (g: GameState, x: { id: string; k: string; d: string; team: string }) => { const e = g.players[x.id]?.entry; return x.k === '입단' && e?.teamId === x.team && String(e.year) === x.d.slice(0, 4) ? '육성' : x.k; };

export function Archive() {
  const g = useGame(), [t, setT] = useState<Tab>('people'), L = g.legacy, [film, setFilm] = useState<Anniv | null>(null);
  const drafted = useMemo(() => Object.values(g.players).filter((p) => p.draft?.by === 'me' || (!p.draft && p.entry && (p.entry.by ?? 'me') === 'me')).map((p) => ({ p, y: (p.draft ?? p.entry)!.year, t: (p.draft ?? p.entry)!.teamId, n: p.draft ? p.draft.round * 100 + p.draft.pick : 9999 })).sort((a, b) => b.y - a.y || a.n - b.n), [g.players]);
  const people = [...L.people].sort((a, b) => b.points - a.points || b.peak - a.peak), abroad = [...L.ids.abroad].reverse();
  const years = [...new Set([...L.ranks.map((r) => r.year), ...g.reports.map((r) => r.year)])].sort((a, b) => b - a);
  const hof = new Set(L.ids.hof), num = new Set(L.ids.numbers);
  return <Panel title="기록 보관소" extra={<span className="sub small">{fmtDate(g.startDate)}부터</span>} flush>
    <Tabs label="기록 보관소" value={t} onChange={setT} tabs={TABS} />
    {t === 'people' && <Tbl none="첫 선수와 계약하면 기록이 시작됩니다." head={<><th>선수</th><th className="hm">계약한 날</th><th className="r">함께한 시즌</th><th className="r">최고 OVR</th><th className="r">수상</th><th className="r hm">통산 점수</th></>} rows={people.map((x) => <tr key={x.id}><td><Name g={g} id={x.id} name={x.name} /> <span className="sub small">{x.pos}</span>{hof.has(x.id) && <span className="tag gold" style={{ marginLeft: 6 }}>명예의 전당</span>}{num.has(x.id) && <span className="tag" style={{ marginLeft: 6 }}>영구결번</span>}</td><td className="hm num">{x.from}</td><td className="r">{x.seasons}</td><td className="r">{x.peak}</td><td className="r">{x.awards}</td><td className="r hm">{x.points}</td></tr>)} />}
    {t === 'deals' && <Tbl none="구단과 맺은 계약이 아직 없습니다." head={<><th className="r">순위</th><th>선수</th><th>구단</th><th className="hm">종류</th><th className="r">기간</th><th className="r">총액</th></>} rows={(L.deals ?? []).map((x, i) => <tr key={i}><td className="r b">{i + 1}</td><td><Name g={g} id={x.id} name={x.name} /></td><td><Team id={x.team} /></td><td className="hm">{dealName(kindOf(g, x))}, {x.d.slice(0, 4)}년</td><td className="r">{x.y}년</td><td className="r b">{won(x.v)}</td></tr>)} />}
    {t === 'draft' && <Tbl none="신인 드래프트에서 지명된 소속 선수가 아직 없습니다." head={<><th>연도</th><th>선수</th><th>구단</th><th className="r">지명</th><th className="r">현재 OVR</th></>} rows={drafted.map(({ p, y, t }) => <tr key={p.id}><td className="num">{y}</td><td><PLink p={p} /> <span className="sub small">{p.pos}</span></td><td><Team id={t} /></td><td className="r">{p.draft ? `${p.draft.round}라운드 ${p.draft.pick}순위` : '육성선수 입단'}</td><td className="r">{p.status === '은퇴' ? '은퇴' : p.ovr}</td></tr>)} />}
    {t === 'abroad' && <Tbl none="해외 구단에 진출한 선수가 아직 없습니다." head={<><th>선수</th><th>구단</th><th className="r hm">해외 시즌</th><th>현재</th></>} rows={abroad.map((id) => { const p = g.players[id], x = L.people.find((y) => y.id === id), c = p?.career.filter((y) => y.overseas) ?? []; return <tr key={id}><td><Name g={g} id={id} name={p?.name ?? x?.name ?? '선수'} /></td><td><Team id={p?.overseas ?? c.at(-1)?.overseas} /></td><td className="r hm">{c.length}</td><td>{p?.status ?? '-'}</td></tr>; })} />}
    {t === 'years' && <Tbl none="첫 시즌이 끝나고 새해가 되면 기록됩니다." head={<><th>시즌</th><th className="r">국내</th><th className="r">세계</th><th className="r hm">단계</th><th className="r">수입</th><th className="r">순이익</th><th className="r hm">기말 자산</th></>} rows={years.map((y) => { const r = L.ranks.find((x) => x.year === y), f = g.reports.find((x) => x.year === y); return <tr key={y}><td className="num b">{y}</td><td className="r">{r ? `${r.domestic}위` : '-'}</td><td className="r">{r?.world ? `${r.world}위` : '-'}</td><td className="r hm">{r?.world ? GRADES[r.grade].name : '-'}</td><td className="r">{f ? won(f.revenue) : '-'}</td><td className="r">{f ? won(f.revenue - f.expense) : '-'}</td><td className="r hm">{f ? won(f.cash[1]) : '-'}</td></tr>; })} />}
    {t === 'prize' && <Tbl none="회사와 소속 선수의 수상 기록이 아직 없습니다." head={<><th>연도</th><th>상</th><th>받은 사람</th></>} rows={[...trophies(g).map((x) => ({ y: x.year, a: PRIZES[x.k].name, id: '', n: g.agency.name })), ...g.reports.flatMap((r) => r.awards.map((x) => ({ y: r.year, a: x.t ?? '수상', id: x.id, n: x.name })))].sort((a, b) => b.y - a.y).map((x, i) => <tr key={i}><td className="num">{x.y}</td><td>{x.a}</td><td>{x.id ? <Name g={g} id={x.id} name={x.n} /> : <b className="gold">{x.n}</b>}</td></tr>)} />}
    {t === 'time' && <div className="body stack">
      {!!g.annivs?.length && <div className="row">{g.annivs.map((a) => <button key={a.y} className="btn sm" onClick={() => setFilm(a)}>창립 {a.y}주년 기념 보기</button>)}</div>}
      {!!g.merged?.length && <p className="small">인수한 회사: {g.merged.map((m) => `${m.name}(${m.d.slice(0, 4)}년, 선수 ${m.n}명)`).join(', ')}</p>}
      <ol className="lg-time" style={{ padding: 0 }}>{[...L.timeline].reverse().map((x, i) => <li key={i}><span className="num sub">{x.date.slice(0, 7).replace('-', '.')}</span><span>{x.text}</span></li>)}</ol></div>}
    {t === 'people' && people.length > 0 && <p className="sub small" style={{ padding: '8px 14px' }}>통산 점수는 시즌 성적과 수상을 더한 값입니다. 은퇴 3년 뒤 {HOF_POINTS}점 이상이면 명예의 전당에 오릅니다.</p>}
    {film && <Anniversary y={film.y} done={() => setFilm(null)} />}
  </Panel>;
}

/** 창립 기념일의 회고. 기념 엠블럼은 회사 로고에 주년 띠를 두른다 */
export function Anniversary({ y, done }: { y: number; done: () => void }) {
  const g = useGame(), a = g.annivs?.find((x) => x.y === y), star = a?.best && g.players[a.best.id], f = finale(g, null);
  useEffect(() => { play('up'); }, []);
  if (!a) return null;
  const facts: [string, string][] = [['함께한 선수', `${a.people}명`], ['프로 입단', `${a.pros}명`], ['해외 진출', `${a.abroad}명`], ['선수 수상', `${a.awards}회`], ['누적 계약', won(a.total)], ['국내 순위', a.rank ? `${a.rank}위` : '집계 전']];
  return <dialog ref={(d) => { if (d && !d.open) d.showModal(); }} className="lg-up anniv" aria-label={`창립 ${y}주년`} onCancel={(e) => { e.preventDefault(); done(); }}>
    <i className="lg-rays" /><p className="lg-from">{fmtDate(a.d)}</p><span className="lg-emblem an-ring"><AgencyLogo a={g.agency} size={112} /><b className="num">{y}<small>주년</small></b></span>
    <h2>{g.agency.name}</h2><p>{f.first ? `${f.first.name} 선수와 맺은 첫 계약에서 시작해 ${GRADES[a.grade].name}가 됐습니다.` : `${GRADES[a.grade].name}로 창립 ${y}주년을 맞았습니다.`}</p>
    <dl className="an-facts">{facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd className="num">{v}</dd></div>)}</dl>
    {a.best && <p className="an-best">{star && <Portrait p={star} size={56} />}<span><small>회사를 대표하는 선수</small><b>{a.best.name}</b></span></p>}
    <button className="btn pri big" autoFocus onClick={done}>확인</button></dialog>;
}

/** 다른 회사 창의 인수 상담. 실사와 최종 승인 두 단계 */
export function MergeDesk({ r, onDone }: { r: RivalAgency; onDone: () => void }) {
  const g = useGame(), [ask, setAsk] = useState<Ask | null>(null), stop = mergeBlock(g, r), saw = looked(g, r), v = saw ? mergeView(g, r) : null, yes = v?.men.filter((x) => x.yes) ?? [];
  if (g.legacy.grade < MERGE.grade) return null;
  return <div><h3>인수 상담</h3>
    {!v ? <div className="row"><p className="sub small grow">{stop ?? '재정과 부채, 선수들의 뜻을 먼저 확인합니다.'}</p>{!stop && <button className="btn sm" disabled={g.agency.ap < MERGE.ap} onClick={() => act((s) => lookInto(s, r.id))}>실사하기, 활동력 {MERGE.ap}</button>}</div>
      : <div className="stack" style={{ gap: 8 }}><dl className="kv" style={{ maxWidth: 420 }}><dt>인수 대금</dt><dd className="num">{won(v.value)}</dd><dt>떠안는 부채</dt><dd className="num">{won(v.debt)}</dd><dt>넘겨받는 자금</dt><dd className="num">{won(v.cash)}</dd><dt className="b">실제 지출</dt><dd className="num b">{won(v.net)}</dd><dt>동의한 선수</dt><dd>{v.men.length}명 중 {yes.length}명</dd></dl>
        {yes.length > 0 && <p className="small">{yes.slice(0, 12).map((x) => `${x.p.name}(OVR ${x.p.ovr})`).join(', ')}{yes.length > 12 && ` 외 ${yes.length - 12}명`}</p>}
        <div className="row"><p className="sub small grow">{stop ?? '동의하지 않은 선수는 새 에이전시를 찾습니다. 합류한 선수의 수수료와 계약 기간은 그대로입니다.'}</p>{!stop && <button className="btn sm pri" onClick={() => setAsk({ title: `${r.name}, 인수할까요?`, body: `실제 지출은 ${won(v.net)}이고 선수 ${yes.length}명이 합류합니다. 되돌릴 수 없습니다.`, yes: '인수 승인', run: () => { if (act((s) => takeOver(s, r.id))?.ok) onDone(); } })}>인수하기</button>}</div></div>}
    <Confirm ask={ask} onClose={() => setAsk(null)} /></div>;
}
