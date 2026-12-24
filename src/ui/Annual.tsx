/** 올해의 에이전트 시상식과 연간 결산 보고서 */
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import type { AnnualReport, GalaKey, GalaRow, Honor, Named } from '../engine/types';
import { won } from '../engine/util';
import { teamName } from '../engine/data/teams';
import { CRITERIA, ORDER, PRIZES, trophies } from '../engine/gala';
import { GRADES } from '../engine/legacy';
import { AgencyLogo, RivalLogo } from './Brand';
import { Panel, PLink, Signed, Tabs } from './parts';
import { Portrait } from './Portrait';
import { Cup } from './Art';
import { Country } from './Flag';
import { Archive } from './Archive';
import { useApp, useGame } from './store';

export const Trophy = ({ size = 44, star }: { size?: number; star?: boolean }) => <svg className="trophy" viewBox="0 0 64 80" width={size * 0.8} height={size} aria-hidden="true">
  <path className="t2" d="M14 12H4c0 14 5 22 15 24l-1-5c-5-2-8-7-8.500-13H15zM50 12h10c0 14-5 22-15 24l1-5c5-2 8-7 8.500-13H49z" /><path d="M13 6h38c0 22-4 36-15 40v10h-8V46C17 42 13 28 13 6z" /><path className="t2" d="M24 56h16l3 8H21zM16 64h32v10H16z" /><path className="t3" d="M19 10h5c0 14 2 24 6 31-8-5-11-16-11-31z" />
  {star && <path className="t3" d="m34 14 2.900 6 6.600.9-4.800 4.600 1.200 6.500-5.900-3.100-5.900 3.100 1.200-6.500-4.800-4.600 6.600-.9z" />}</svg>;
const Who = ({ id, name, size = 24 }: { id: string; name: string; size?: number }) => { const g = useGame(); return <span className="who1">{id === 'me' ? <AgencyLogo a={g.agency} size={size} /> : <RivalLogo r={{ id, name, logo: g.rivals.find((r) => r.id === id)?.logo }} size={size} />}<b className={id === 'me' ? 'gold' : ''}>{id === 'me' ? g.agency.name : name}</b></span>; };

/* ---------- 시상식 ---------- */
export function Awards() {
  const g = useGame(), list = [...g.honors].reverse(), [y, setY] = useState<number | null>(null), h = list.find((x) => x.year === y) ?? list[0], mine = trophies(g);
  if (!h) return <Panel title="올해의 에이전트 시상식"><p>시즌이 끝나고 새해가 되면 국내와 해외의 모든 에이전시를 같은 기준으로 평가해 시상합니다. 수상하면 명성이 오르고 한 해 동안 선수 영입이 쉬워집니다.</p><Criteria /></Panel>;
  return <div className="two">
    <div className="stack">
      <Panel title={`${h.year} 올해의 에이전트 시상식`} extra={<Years list={list.map((x) => x.year)} value={h.year} onChange={setY} />} flush><Winners h={h} /></Panel>
      <Panel title="종합 점수" extra={<span className="sub small">국내 {h.me.of}곳</span>} flush><Scores rows={h.top} me={h.me} /></Panel>
    </div>
    <div className="stack">
      <Panel title={`우리 회사의 트로피 ${mine.length}개`}>{mine.length ? <ul className="shelf">{mine.reverse().map((x) => <li key={`${x.year}${x.k}`}><Trophy size={52} star={x.k === 'agent' || x.k === 'world'} /><b>{PRIZES[x.k].name}</b><span className="sub small num">{x.year}년</span></li>)}</ul> : <p className="sub">아직 받은 상이 없습니다. {h.year}년에는 국내 {h.me.of}곳 중 {h.me.rank}위였습니다.</p>}</Panel>
      <Panel title="평가 기준"><Criteria me={h.me} /></Panel>
      <Panel title="세계 종합 순위" flush><table><tbody>{h.world.map((r, i) => <tr key={r.id} className={r.id === 'me' ? 'me' : ''}><td className="r b">{i + 1}</td><td><Who id={r.id} name={r.name} /></td><td><Country id={r.id} short /></td><td className="r">{r.score.toFixed(1)}</td></tr>)}</tbody></table></Panel>
    </div>
  </div>;
}
const Years = ({ list, value, onChange }: { list: number[]; value: number; onChange: (y: number) => void }) => <select aria-label="연도" style={{ width: 'auto' }} value={value} onChange={(e) => onChange(Number(e.target.value))}>{list.map((x) => <option key={x} value={x}>{x}년</option>)}</select>;
function Winners({ h }: { h: Honor }) {
  return <ul className="wins">{[...ORDER].reverse().map((k: GalaKey) => { const w = h.win.find((x) => x.k === k); return <li key={k} data-me={w?.id === 'me'}><Trophy size={k === 'agent' || k === 'world' ? 50 : 40} star={k === 'agent' || k === 'world'} /><div className="grow"><b>{PRIZES[k].name}</b><div className="sub small">{PRIZES[k].how}</div></div>{w ? <div className="r"><Who id={w.id} name={w.name} /><div className="sub small">{w.agent}, <span className="num">{w.score.toFixed(1)}점</span></div></div> : <span className="sub small">수상자 없음</span>}</li>; })}</ul>;
}
function Scores({ rows, me }: { rows: GalaRow[]; me: Honor['me'] }) {
  const list = rows.some((r) => r.id === 'me') ? rows : [...rows, me];
  return <div className="scroll"><table><thead><tr><th className="r">순위</th><th>에이전시</th>{CRITERIA.map(([n]) => <th key={n} className="r hm">{n}</th>)}<th className="r">종합</th></tr></thead><tbody>{list.map((r, i) => <tr key={r.id} className={r.id === 'me' ? 'me' : ''}><td className="r b">{r.id === 'me' ? me.rank : i + 1}</td><td><Who id={r.id} name={r.name} /></td>{r.parts.map((v, k) => <td key={k} className="r hm">{v.toFixed(0)}</td>)}<td className="r b">{r.score.toFixed(1)}</td></tr>)}</tbody></table></div>;
}
const Criteria = ({ me }: { me?: Honor['me'] }) => <div className="lg-score" style={{ marginTop: 6 }}>{CRITERIA.map(([n, w, hint], i) => <div key={n} title={hint}><span>{n} <span className="sub small">{Math.round(w * 100)}%</span></span><span className="bar lg-bar"><i style={{ width: `${me?.parts[i] ?? 0}%` }} /></span><b className="num">{me ? me.parts[i].toFixed(0) : '-'}</b></div>)}<p className="sub small">항목마다 가장 좋은 회사가 100점입니다. 큰 계약 하나로 앞서 나가지 못하도록 차이를 줄여 계산합니다.</p></div>;

/** 새해의 시상식 창 */
export function Ceremony({ year, done }: { year: number; done: () => void }) {
  const g = useGame(), h = g.honors.find((x) => x.year === year), mine = h?.win.filter((x) => x.id === 'me') ?? [], best = mine.at(-1), star = h?.win.find((x) => x.k === 'agent');
  return <dialog ref={(d) => { if (d && !d.open) d.showModal(); }} className="lg-up gala" aria-label="올해의 에이전트 시상식" onCancel={(e) => { e.preventDefault(); done(); }}>
    {best && <i className="lg-rays" />}<p className="lg-from">{year} 올해의 에이전트 시상식</p>
    <span className="lg-emblem"><Trophy size={best ? 150 : 104} star /></span>
    <h2>{best ? mine.map((x) => PRIZES[x.k].name).join(', ') : star?.name ?? '시상식 종료'}</h2><p>{best ? `${g.agency.name}, ${g.agent.name} 에이전트` : star ? `올해의 에이전트, ${star.agent}` : ''}</p>
    {h && <ul className="glist">{[...ORDER].reverse().filter((k) => best || k !== 'agent').map((k) => { const w = h.win.find((x) => x.k === k); return w && <li key={k} data-me={w.id === 'me'}><span>{PRIZES[k].name}</span><b>{w.name}</b></li>; })}</ul>}
    <p className="lg-fx">{best ? `명성이 오르고 ${year + 1}년 동안 선수 영입이 쉬워집니다.` : h ? `우리 회사는 국내 ${h.me.of}곳 중 ${h.me.rank}위, 종합 ${h.me.score.toFixed(1)}점입니다.` : ''}</p>
    <button className="btn pri big" autoFocus onClick={done}>확인</button></dialog>;
}

/** 시즌이 끝나고 수상자가 정해진 날 한 번 보여 준다. 저장 자료는 건드리지 않고, 불러온 게임의 지난 시상식은 다시 띄우지 않는다 */
export function SeasonAwards() {
  const g = useGame(), { intro } = useApp(), last = Math.max(0, ...g.history.map((h) => h.year)), [seen, setSeen] = useState({ id: g.id, y: last });
  if (seen.id !== g.id || last < seen.y) { setSeen({ id: g.id, y: last }); return null; }
  const h = last > seen.y && !intro && !g.legacy.queue.length && !g.gameOver ? g.history.find((x) => x.year === last) : null, mvp = h?.awards.find((a) => a.name === 'MVP'), p = mvp && g.players[mvp.playerId];
  if (!h || !mvp) return null;
  const done = () => setSeen({ id: g.id, y: last }), my = (id: string) => g.players[id]?.agencyId === 'me';
  return <dialog ref={(d) => { if (d && !d.open) d.showModal(); }} className="lg-up gala night" aria-label="시즌 시상식" onCancel={(e) => { e.preventDefault(); done(); }}>
    <i className="lg-rays" /><p className="lg-from">{h.year}시즌 시상식</p>
    <span className="cups glow"><Cup kind="mvp" h={190} now />{p && <Portrait p={p} size={112} />}</span>
    <h2>MVP {mvp.playerName}</h2><p>{mvp.note}{my(mvp.playerId) && `, ${g.agency.name} 소속`}</p>
    <div className="nine"><Cup kind="glove" h={96} now /><ul>{h.awards.filter((a) => a.name.startsWith('베스트9')).map((a, i) => <li key={i} data-me={my(a.playerId)}><span>{a.name.slice(4)}</span><b>{a.playerName}</b></li>)}</ul></div>
    <button className="btn pri big" autoFocus onClick={done}>확인</button></dialog>;
}

/* ---------- 연간 결산 보고서 ---------- */
type Tab = 'firm' | 'deal' | 'player' | 'plan';
export function Reports() {
  const [old, setOld] = useState<'year' | 'all'>('year');
  return <><Tabs label="기록" value={old} onChange={setOld} tabs={[['year', '연간 보고서'], ['all', '기록 보관소']]} />{old === 'year' ? <Yearly /> : <Archive />}</>;
}
function Yearly() {
  const g = useGame(), list = [...g.reports].reverse(), [y, setY] = useState<number | null>(null), [tab, setTab] = useState<Tab>('firm');
  const r = list.find((x) => x.year === y) ?? list[0];
  if (!r) return <Panel title="연간 보고서"><p>첫 시즌을 마치고 새해가 되면 회사 실적, 계약, 선수 성과, 다음 시즌 전망을 담은 보고서가 자동으로 만들어집니다. 해마다 쌓이고 지워지지 않습니다.</p></Panel>;
  const was = g.reports.find((x) => x.year === r.year - 1);
  return <section className="panel ar">
    <div className="ar-top"><AgencyLogo a={g.agency} size={64} /><div className="grow"><p className="gold small">{r.year} 연간 보고서</p><h2>{g.agency.name}</h2><p className="sub small">{r.year}년 1월 1일부터 12월 31일까지{r.partial && '. 이전 버전에서 이어 온 해라 신규 영입과 계약 종료 등 일부 기록이 빠져 있을 수 있습니다'}</p></div><Years list={list.map((x) => x.year)} value={r.year} onChange={setY} /></div>
    <dl className="ar-key"><Key name="수입" v={won(r.revenue)} was={was?.revenue} now={r.revenue} /><Key name="순이익" v={won(r.revenue - r.expense)} was={was && was.revenue - was.expense} now={r.revenue - r.expense} /><Key name="기말 자산" v={won(r.cash[1])} was={was?.cash[1]} now={r.cash[1]} /><Key name="소속 선수" v={`${r.n}명`} was={was?.n} now={r.n} /></dl>
    <Tabs label="보고서" value={tab} onChange={setTab} tabs={[['firm', '회사 실적'], ['deal', '계약 실적'], ['player', '선수 성과'], ['plan', `${r.year + 1} 전망`]]} />
    <div className="body">{tab === 'firm' ? <Firm r={r} was={was} /> : tab === 'deal' ? <Deals r={r} was={was} /> : tab === 'player' ? <Players r={r} was={was} /> : <Plan r={r} />}</div>
  </section>;
}
/** 전년 대비 증감률. 지난해가 0 이하이면 비율이 뜻을 잃으므로 보여 주지 않는다 */
const rate = (now: number, was?: number) => (was === undefined || was <= 0 ? null : (now - was) / was);
const Rate = ({ now, was }: { now: number; was?: number }) => { const r = rate(now, was); return r === null ? <span className="sub">-</span> : <span className={`num ${r > 0 ? 'good' : r < 0 ? 'bad' : 'sub'}`}>{r > 0 ? '+' : ''}{Math.round(r * 100)}%</span>; };
const Key = ({ name, v, now, was }: { name: string; v: string; now: number; was?: number }) => <div><dt>{name}</dt><dd><b className="num">{v}</b><span className="small">{rate(now, was) === null ? <span className="sub">{was === undefined ? '첫 보고서' : '비율 계산 불가'}</span> : <><span className="sub">전년 대비 </span><Rate now={now} was={was} /></>}</span></dd></div>;
type Row = [string, number | null, number | null | undefined, ((v: number) => string)?, ReactNode?];
/** 올해, 지난해, 증감률 */
function Cmp({ rows, year }: { rows: Row[]; year: number }) {
  return <table className="ar-cmp"><thead><tr><th>항목</th><th className="r">{year}년</th><th className="r">{year - 1}년</th><th className="r">증감</th></tr></thead><tbody>{rows.map(([n, a, b, f = (v) => `${v}`, more]) => <tr key={n}><td>{n}{more && <div className="sub small">{more}</div>}</td><td className="r b">{a === null ? '-' : f(a)}</td><td className="r">{b === null || b === undefined ? '-' : f(b)}</td><td className="r">{a !== null && b !== null && b !== undefined ? <Rate now={a} was={b} /> : <span className="sub">-</span>}</td></tr>)}</tbody></table>;
}
const People = ({ title, list, none }: { title: string; list: Named[]; none: string }) => { const g = useGame(); return <div><h3>{title} <span className="sub small num">{list.length}</span></h3>{list.length ? <ul className="names">{list.map((x, i) => <li key={x.id + i}>{g.players[x.id] ? <PLink p={g.players[x.id]} label={x.name} /> : <b>{x.name}</b>}{x.t && <span className="sub small"> {x.t}</span>}</li>)}</ul> : <p className="sub small">{none}</p>}</div>; };

function Firm({ r, was }: { r: AnnualReport; was?: AnnualReport }) {
  const g = useGame(), rank = (y: number) => g.legacy.ranks.find((x) => x.year === y), a = rank(r.year), b = rank(r.year - 1), h = g.honors.find((x) => x.year === r.year), place = (v: number) => `${v}위`;
  return <div className="stack" style={{ gap: 18 }}>
    <Trend at={r.year} />
    <div className="half"><div>
      <h3>손익</h3><Cmp year={r.year} rows={[['수입', r.revenue, was?.revenue, won], ['지출', r.expense, was?.expense, won], ['순이익', r.revenue - r.expense, was && was.revenue - was.expense, won], ['기초 자산', r.cash[0], was?.cash[0], won], ['기말 자산', r.cash[1], was?.cash[1], won]]} />
    </div><div>
      <h3>평가</h3><table className="ar-cmp"><thead><tr><th>항목</th><th className="r">연초</th><th className="r">연말</th></tr></thead><tbody>
        <tr><td>회사 등급</td><td className="r">{GRADES[r.grade[0]].name}</td><td className="r b">{GRADES[r.grade[1]].name}</td></tr><tr><td>명성</td><td className="r">{r.rep[0].toFixed(1)}</td><td className="r b">{r.rep[1].toFixed(1)}</td></tr>
        <tr><td>국내 순위</td><td className="r">{b ? place(b.domestic) : '-'}</td><td className="r b">{a ? place(a.domestic) : '-'}</td></tr><tr><td>세계 순위</td><td className="r">{b?.world ? place(b.world) : '-'}</td><td className="r b">{a?.world ? place(a.world) : '-'}</td></tr>
        {h && <tr><td>시상식 종합 점수</td><td className="r">-</td><td className="r b">{h.me.score.toFixed(1)}점, {h.me.rank}위</td></tr>}</tbody></table>
    </div></div>
    <div><h3>항목별 수입과 지출</h3><dl className="kv ar-by">{Object.entries(r.by).sort((x, y) => y[1] - x[1]).map(([k, v]) => <div key={k} style={{ display: 'contents' }}><dt>{k}</dt><dd><Signed v={v} text={won(v)} /></dd></div>)}</dl></div>
  </div>;
}
const KIND: Record<string, string> = { 신인: '신인 계약', 연봉: '연봉 계약', 다년: '다년 계약', FA: 'FA 계약', 입단: '입단 계약', 해외: '해외 계약', 옵션: '옵션 행사' };
function Deals({ r, was }: { r: AnnualReport; was?: AnnualReport }) {
  const g = useGame(), all = (x?: AnnualReport) => x && Object.values(x.kinds).reduce((n, k) => n + k[1], 0), top = r.top, wonRate = (x?: AnnualReport) => (x && x.renewed + x.failed ? Math.round((x.renewed / (x.renewed + x.failed)) * 100) : null);
  const kinds = Object.keys(KIND).filter((k) => r.kinds[k] || was?.kinds[k]);
  return <div className="stack" style={{ gap: 18 }}>
    <div className="ar-pair"><div><span className="sub small">선수가 맺은 계약의 총액</span><b className="num">{won(all(r)!)}</b><span className="sub small">선수가 여러 해에 걸쳐 받는 돈입니다. 우리 수입이 아닙니다.</span></div><div><span className="sub small">회사가 실제로 받은 수수료</span><b className="num gold">{won(r.fees)}</b><span className="sub small">{r.year}년에 입금된 금액만 더했습니다.</span></div></div>
    <Cmp year={r.year} rows={[['구단 계약 총액', all(r)!, all(was), won], ...kinds.map((k): Row => [KIND[k], r.kinds[k]?.[1] ?? 0, was && (was.kinds[k]?.[1] ?? 0), won, `${r.kinds[k]?.[0] ?? 0}건`]), ['광고 계약 총액', r.ads[1], was?.ads[1], won, `${r.ads[0]}건`], ['실제 수수료 수입', r.fees, was?.fees, won],
      ['신규 영입', r.joined.length, was?.joined.length, (v) => `${v}명`], ['에이전트 계약 종료', r.left.length, was?.left.length, (v) => `${v}명`], ['에이전트 재계약 성공률', wonRate(r), wonRate(was), (v) => `${v}%`, `성공 ${r.renewed}, 실패 ${r.failed}`]]} />
    {top && <p>시즌 최고액 계약은 {g.players[top.id] ? <PLink p={g.players[top.id]} label={top.name} /> : <b>{top.name}</b>}, {teamName(top.team)} {KIND[top.k] ?? top.k} {top.y}년 <b className="gold num">{won(top.v)}</b>입니다.</p>}
    <div className="half"><People title="신규 영입" list={r.joined} none="새로 영입한 선수가 없습니다." /><People title="계약 종료" list={r.left} none="떠난 선수가 없습니다." /></div>
  </div>;
}
function Players({ r, was }: { r: AnnualReport; was?: AnnualReport }) {
  const g = useGame(), cap = (x: Named | undefined, t: string) => x && <div><span className="sub small">{t}</span><b>{g.players[x.id] ? <PLink p={g.players[x.id]} label={x.name} /> : x.name}</b><span className="sub small">{x.t}</span></div>, n = (v: number) => `${v}명`;
  return <div className="stack" style={{ gap: 18 }}>
    {(r.best || r.grown) && <div className="ar-pair">{cap(r.best, '최고의 소속 선수')}{cap(r.grown, '가장 성장한 선수')}</div>}
    <Cmp year={r.year} rows={[['연말 소속 선수', r.n, was?.n, n], ['평균 OVR', r.ovr[1], was?.ovr[1], (v) => v.toFixed(1), `연초 ${r.ovr[0].toFixed(1)}`], ['프로 진출', r.debut.length, was?.debut.length, n], ['드래프트 지명', r.drafted.length, was?.drafted.length, n], ['국가대표', r.nat.length, was?.nat.length, n], ['수상', r.awards.length, was?.awards.length, (v) => `${v}회`], ['해외 구단 소속', r.abroad.length, was?.abroad.length, n]]} />
    <div className="half"><People title="드래프트 지명" list={r.drafted} none="지명된 선수가 없습니다." /><People title="프로 진출" list={r.debut} none="새로 입단한 선수가 없습니다." /><People title="수상" list={r.awards} none="수상한 선수가 없습니다." /><People title="국가대표" list={r.nat} none="선발된 선수가 없습니다." /><People title="해외 구단 소속" list={r.abroad} none="해외에서 뛰는 선수가 없습니다." /><People title="은퇴와 방출" list={[...r.retired.map((x) => ({ ...x, t: `은퇴 ${x.t ?? ''}` })), ...r.released.map((x) => ({ ...x, t: `방출 ${x.t ?? ''}` }))]} none="은퇴하거나 방출된 선수가 없습니다." /></div>
  </div>;
}
function Plan({ r }: { r: AnnualReport }) {
  const p = r.plan, y = r.year + 1, net = p.sure + p.maybe - p.cost;
  return <div className="stack" style={{ gap: 18 }}>
    <p className="warn">{y}년 1월 1일에 계산한 추정입니다. 실제 결과는 성적과 새 계약에 따라 달라집니다.</p>
    <div className="half"><div><h3>예상 수입과 지출</h3><dl className="kv"><dt>확정된 계약의 연봉 수수료 <span className="tag">예상</span></dt><dd className="num">{won(p.sure)}</dd><dt>협상 중인 계약과 광고 <span className="tag">예상</span></dt><dd className="num">{won(p.maybe)}</dd><dt>고정 지출 1년 <span className="tag">예상</span></dt><dd className="num">{won(p.cost)}</dd><dt className="b">차액 <span className="tag">예상</span></dt><dd className="b"><Signed v={net} text={won(net)} /></dd></dl></div>
      <div><h3>주요 운영 목표</h3><ol className="ar-goal">{p.goals.map((t) => <li key={t}>{t}</li>)}</ol></div></div>
    <div className="half"><People title="에이전트 계약 만료 예정" list={p.agents} none={`${y}년에 끝나는 계약이 없습니다.`} /><People title="구단 계약 만료 예정" list={p.clubs} none={`${y}년에 끝나는 계약이 없습니다.`} /><People title="FA 자격 예정" list={p.fa} none="FA를 앞둔 선수가 없습니다." /><People title="관심 선수" list={p.watch} none="별표를 누른 선수가 여기에 나옵니다." /></div>
  </div>;
}

/* ---------- 성장 지표 그래프 ---------- */
type Metric = 'cash' | 'rev' | 'net' | 'rep';
const METRIC: Record<Metric, { name: string; of: (r: AnnualReport) => number; f: (v: number) => string }> = {
  cash: { name: '자산', of: (r) => r.cash[1], f: won }, rev: { name: '수입', of: (r) => r.revenue, f: won }, net: { name: '순이익', of: (r) => r.revenue - r.expense, f: won }, rep: { name: '명성', of: (r) => r.rep[1], f: (v) => v.toFixed(1) },
};
const short = (m: Metric, v: number) => (m === 'rep' ? `${Math.round(v)}` : Math.abs(v) >= 10000 ? `${(v / 10000).toFixed(Math.abs(v) >= 100000 ? 0 : 1).replace('.0', '')}억` : `${Math.round(v).toLocaleString()}만`);
function Trend({ at: year }: { at: number }) {
  const g = useGame(), [m, setM] = useState<Metric>('rev'), box = useRef<HTMLDivElement>(null), [w, setW] = useState(560), [hover, setHover] = useState<number | null>(null);
  useLayoutEffect(() => { const el = box.current; if (!el) return; const ro = new ResizeObserver(() => setW(Math.max(260, el.clientWidth))); ro.observe(el); setW(Math.max(260, el.clientWidth)); return () => ro.disconnect(); }, []);
  const M = METRIC[m], list = g.reports.map((r) => ({ y: r.year, v: M.of(r) })), H = 176, L = 54, R = 18, T = 14, B = 24;
  const hi = Math.max(0, ...list.map((x) => x.v)), lo = Math.min(0, ...list.map((x) => x.v)), raw = (hi - lo) / 3 || 1, mag = 10 ** Math.floor(Math.log10(raw)), step = [1, 2, 2.5, 5, 10].map((k) => k * mag).find((v) => v >= raw * 0.98) ?? raw;
  const top = Math.ceil(hi / step) * step, bot = Math.floor(lo / step) * step, ticks = Array.from({ length: Math.round((top - bot) / step) + 1 }, (_, i) => bot + step * i);
  const x = (i: number) => (list.length === 1 ? (L + w - R) / 2 : L + 14 + (i / (list.length - 1)) * (w - L - R - 28)), y = (v: number) => T + (1 - (v - bot) / (top - bot || 1)) * (H - T - B), cur = hover ?? Math.max(0, list.findIndex((v) => v.y === year)), c = list[cur];
  const move = (e: React.PointerEvent<SVGSVGElement>) => { const q = e.clientX - e.currentTarget.getBoundingClientRect().left; setHover(list.reduce((b, _, i) => (Math.abs(x(i) - q) < Math.abs(x(b) - q) ? i : b), 0)); }, every = Math.ceil(46 / (list.length > 1 ? (w - L - R) / list.length : w));
  return <div className="mk ar-chart"><Tabs label="성장 지표" value={m} onChange={setM} tabs={(Object.keys(METRIC) as Metric[]).map((k) => [k, METRIC[k].name] as const)} />
    <figure><div ref={box}><figcaption><span className="sub small">연도별 {M.name}</span><span className="small"><span className="sub">{c.y}년</span> <b className="num">{M.f(c.v)}</b></span></figcaption>
      <svg width={w} height={H} viewBox={`0 0 ${w} ${H}`} role="img" tabIndex={0} aria-label={`연도별 ${M.name} 그래프. ${list[0].y}년 ${M.f(list[0].v)}, ${list.at(-1)!.y}년 ${M.f(list.at(-1)!.v)}`} onPointerMove={move} onPointerDown={move} onPointerLeave={() => setHover(null)}
        onKeyDown={(e) => { if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); setHover(Math.max(0, Math.min(list.length - 1, cur + (e.key === 'ArrowLeft' ? -1 : 1)))); } }}>
        {ticks.map((v) => <g key={v}><line className="ax" x1={L} x2={w - R} y1={y(v)} y2={y(v)} /><text x={L - 8} y={y(v) + 4} textAnchor="end">{v ? short(m, v) : '0'}</text></g>)}
        {list.map((v, i) => ((list.length - 1 - i) % every ? null : <text key={v.y} x={x(i)} y={H - 6} textAnchor="middle">{v.y}</text>))}
        {hover !== null && <line className="hair" x1={x(cur)} x2={x(cur)} y1={T} y2={H - B} />}
        <polyline points={list.map((v, i) => `${x(i)},${y(v.v)}`).join(' ')} />{list.map((v, i) => <circle key={v.y} cx={x(i)} cy={y(v.v)} r={i === cur ? 5.5 : 4} />)}
      </svg></div>
      <details><summary>수치로 보기</summary><div className="mk-num">{[...list].reverse().map((v) => <span key={v.y}><span className="sub">{v.y}년</span> <b className="num">{M.f(v.v)}</b></span>)}</div></details></figure></div>;
}
