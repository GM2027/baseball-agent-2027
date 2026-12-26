/** 에이전시 성장 단계, 순위, 업적 화면과 축하 연출, 엔딩 */
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { SCENES, type SceneKind } from '../engine/data/visuals';
import type { EndingId, GameState } from '../engine/types';
import { ageOf, diffDays, fmtDate, won } from '../engine/util';
import { PARTS } from '../engine/feats';
import { ACHIEVEMENTS, bestPerson, GRADES, gradeFx, buzz, keepLine, myScore, progress } from '../engine/legacy';
import { aimOf, clubNet, sizeOf, worldRanking, type RankRow } from '../engine/rivals';
import { Anniversary, MergeDesk } from './Archive';
import { PRIZES } from '../engine/gala';
import { AgencyLogo, RivalLogo } from './Brand';
import { Empty, Logo, Modal, NowAt, Panel, PLink, Tabs, Team } from './parts';
import { clubLogo, TEAM, teamName } from '../engine/data/teams';
import { hasCrest } from './Crest';
import { Portrait } from './Portrait';
import { Ceremony } from './Annual';
import { Art, Emblem, FeatIcon } from './Art';
import { Country } from './Flag';
import { act, closePlayer, useApp, useGame } from './store';
import { play } from './sound';
import { JoinDay } from './DraftShow';
import { CallUp, Champion, Signing } from './Stage';
import { EndingPanel, LiveEnding } from './Ending';

/** 단계 기준 사이의 진행률 */
function step(g: GameState) {
  const at = g.legacy.grade, next = GRADES[at + 1], v = myScore(g);
  return { at, next, v, pct: next ? Math.max(0, Math.min(100, ((v - GRADES[at].min) / (next.min - GRADES[at].min)) * 100)) : 100 };
}

/* ---------- 현황의 성장 카드 ---------- */
export function GradeCard({ open }: { open: (t: 'rank' | 'feat') => void }) {
  const g = useGame(), { at, next, v, pct } = step(g), me = worldRanking(g).find((r) => r.id === 'me')!;
  return <div className="stack" style={{ gap: 10 }}>
    <div className="row" style={{ gap: 14, flexWrap: 'nowrap' }}><Emblem key={at} grade={at} size={76} now /><div className="grow"><b className="gold">{GRADES[at].name}</b><div className="sub small">{next ? `${next.name}까지 ${Math.max(0.1, next.min - v).toFixed(1)}점` : '가장 높은 단계입니다'}</div></div></div>
    <div className="bar lg-bar" role="progressbar" aria-label="다음 단계까지" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100}><i style={{ width: `${pct}%` }} /></div>
    <div className="lg-quick"><button onClick={() => open('rank')}><span className="sub small">국내</span><b className="num">{me.domestic}위</b></button><button onClick={() => open('rank')}><span className="sub small">세계</span><b className="num">{me.world}위</b></button><button onClick={() => open('feat')}><span className="sub small">업적</span><b className="num">{Object.keys(g.legacy.done).length} / {ACHIEVEMENTS.length}</b></button></div>
  </div>;
}

/* ---------- 순위 ---------- */
export function Ranks() {
  const g = useGame();
  const [area, setArea] = useState<'home' | 'world'>('home');
  const [pick, setPick] = useState<string | null>(null);
  const rows = worldRanking(g), me = rows.find((r) => r.id === 'me')!, home = area === 'home', list = home ? rows.filter((r) => r.domestic) : rows, at = home ? 0 : 1;
  const chosen = rows.find((r) => r.id === pick), { at: grade, next, v } = step(g), past = [...g.legacy.ranks].reverse();
  return <div className="two">
    <Panel title="에이전시 순위" extra={<Tabs label="순위 범위" value={area} onChange={setArea} tabs={[['home', `국내 ${rows.filter((r) => r.domestic).length}곳`], ['world', `세계 ${rows.length}곳`]]} />} flush>
      <div className="scroll fit"><table><thead><tr><th className="r">순위</th><th className="r">변동</th><th>에이전시</th>{!home && <th>나라</th>}<th className="r">점수</th><th className="r hm">선수</th><th className="r">누적 계약</th><th className="r hm">MVP</th><th className="r hm">해외 진출</th></tr></thead>
        <tbody>{list.map((r) => { const now = home ? r.domestic : r.world, old = g.legacy.prev[r.id]?.[at], d = old ? old - now : 0; return <tr key={r.id} className={r.id === 'me' ? 'me' : ''}><td className="r b">{now}</td><td className="r">{d ? <span className={d > 0 ? 'good' : 'bad'}>{d > 0 ? '▲' : '▼'}{Math.abs(d)}</span> : <span className="sub">-</span>}</td><td><span className="who1">{r.id === 'me' ? <AgencyLogo a={g.agency} size={24} /> : <RivalLogo r={{ ...r, logo: g.rivals.find((x) => x.id === r.id)?.logo }} size={24} />}<button className="link" onClick={() => setPick(r.id)}>{r.name}</button></span></td>{!home && <td><Country id={r.id} short /></td>}<td className="r">{r.score.toFixed(1)}</td><td className="r hm">{r.n}</td><td className="r">{won(r.feats.total >= 1e6 ? Math.round(r.feats.total / 1e4) * 1e4 : r.feats.total)}</td><td className="r hm">{r.feats.mvp}</td><td className="r hm">{r.feats.abroad}</td></tr>; })}</tbody></table></div>
    </Panel>
    <div className="stack">
      <Panel title="우리 회사 점수" extra={<b className="num gold">{v.toFixed(1)}점</b>}><div className="stack" style={{ gap: 10 }}><Score row={me} /><p className="sub small">{next ? `${next.min}점이 되면 ${next.name}로 성장합니다. ` : ''}현재 효과: {gradeFx(grade)}.{buzz(g) > 0 && ' 꾸준히 프로 선수를 맡아 온 덕에 입소문이 나 매달 명성이 조금씩 오르고 있습니다.'}</p><p className={`small ${grade && v < keepLine(grade) ? 'bad' : 'sub'}`}>{grade ? `새해 평가에서 ${keepLine(grade)}점보다 낮으면 한 단계 내려갑니다. ` : ''}지난 계약과 수상은 새해마다 10%씩 덜 반영되고 명성도 조금씩 줄어, 새 실적이 없으면 순위가 내려갑니다.</p></div></Panel>
      <Panel title="시즌별 확정 순위" extra={<span className="sub small">매년 1월 1일 확정</span>} flush>{past.length ? <table><thead><tr><th>시즌</th><th className="r">국내</th><th className="r">세계</th><th className="r">점수</th><th className="r">평가</th></tr></thead><tbody>{past.map((r) => <tr key={r.year}><td>{r.year}</td><td className="r">{r.domestic}위</td><td className="r">{r.world ? `${r.world}위` : '-'}</td><td className="r">{r.world ? r.score.toFixed(1) : '-'}</td><td className="r b">{r.world ? GRADES[r.grade].name : '-'}</td></tr>)}</tbody></table> : <Empty>첫 시즌이 끝나고 새해가 되면 순위가 확정됩니다. 변동 표시는 그때부터 나옵니다.</Empty>}</Panel>
      <Panel title="성장 단계" extra={<span className="sub small">뒤로 갈수록 어렵습니다</span>} flush><table><tbody>{GRADES.map((x, i) => <tr key={x.name} className={i === grade ? 'me' : ''}><td className="b"><span className="who1"><Emblem grade={i} size={34} /><span>{x.name}<small className="sub small nx">{i ? `수락 확률 +${i * 2}%p, 금액 한도 +${(i * 1.2).toFixed(1)}%` : '시작 단계'}</small></span></span></td><td className="r">{x.min}점</td></tr>)}</tbody></table></Panel>
    </div>
    {chosen && <Rival row={chosen} me={me} onClose={() => setPick(null)} />}
  </div>;
}
function Score({ row }: { row: RankRow }) {
  return <div className="lg-score">{PARTS.map(([k, label, w, hint]) => <div key={k} title={hint}><span>{label} <span className="sub small">{w * 100}%</span></span><span className="bar lg-bar"><i style={{ width: `${row.parts[k]}%` }} /></span><b className="num">{row.parts[k].toFixed(0)}</b></div>)}</div>;
}
/** 다른 회사의 실적과 소속 선수 */
function Rival({ row, me, onClose }: { row: RankRow; me: RankRow; onClose: () => void }) {
  const g = useGame(), abroad = !row.domestic, mine = row.id === 'me', R = g.rivals.find((r) => r.id === row.id);
  const grade = GRADES.filter((x) => row.score >= x.min).at(-1)?.name ?? GRADES[0].name;
  const stars = abroad ? g.world.stars.filter((x) => x.agencyId === row.id).sort((a, b) => b.ovr - a.ovr) : [];
  const list = abroad ? [] : Object.values(g.players).filter((p) => p.agencyId === row.id && p.status !== '은퇴').sort((a, b) => b.ovr - a.ovr);
  const won1 = g.honors.flatMap((h) => h.win.filter((w) => w.id === row.id).map((w) => `${h.year} ${PRIZES[w.k].name}`));
  const cmp: [string, (r: RankRow) => string][] = [['순위', (r) => `세계 ${r.world}위${r.domestic ? `, 국내 ${r.domestic}위` : ''}`], ['종합 점수', (r) => r.score.toFixed(1)], ['명성', (r) => r.reputation.toFixed(1)], ['누적 계약 총액', (r) => won(r.feats.total)], ['소속 선수 연봉 총액', (r) => won(r.pay)], ['MVP / 신인왕', (r) => `${r.feats.mvp} / ${r.feats.roy}`], ['타이틀 / 베스트9', (r) => `${r.feats.titles} / ${r.feats.best}`], ['국가대표 / 해외 진출', (r) => `${r.feats.nat} / ${r.feats.abroad}`]];
  return <Modal label={row.name} onClose={onClose} sheet><div className="dhead">{mine ? <AgencyLogo a={g.agency} size={56} /> : <RivalLogo r={{ ...row, logo: R?.logo }} size={56} />}<div className="grow"><h2>{row.name}</h2><p className="sub small"><Country id={row.id} />{R && ` ${R.region} 본사, ${R.founded}년 설립`}{row.specialty !== '-' && `, 전문 분야 ${row.specialty}`}{row.style !== '-' && `, 영업 성향 ${row.style}`}</p></div><button className="btn sm" onClick={onClose}>닫기</button></div>
    <div className="dbody"><table className="lg-cmp"><thead><tr><th>비교</th><th className="r">{row.name}</th>{!mine && <th className="r">우리 회사</th>}</tr></thead><tbody>{cmp.map(([k, f]) => <tr key={k}><td className="sub">{k}</td><td className="r">{f(row)}</td>{!mine && <td className="r">{f(me)}</td>}</tr>)}</tbody></table>
      <dl className="kv" style={{ maxWidth: 420 }}><dt>평가</dt><dd>{grade}</dd><dt>회사 규모</dt><dd>{sizeOf(row.n)}, 선수 {row.n}명</dd>{R && <><dt>협상 능력</dt><dd className="num">{R.negotiation}</dd><dt>유망주 발굴 능력</dt><dd className="num">{R.scouting}</dd><dt>영입 전략</dt><dd>{aimOf(R)}</dd><dt>재정</dt><dd>{R.trouble ? '자금난' : R.cash > 40000 ? '넉넉함' : R.cash > 9000 ? '안정적' : '빠듯함'}</dd><dt>올해 구단 계약</dt><dd className="num">{Math.max(0, R.feats.deals - (R.base?.f.deals ?? R.feats.deals))}건</dd><dt>가까운 구단</dt><dd>{clubNet(g, R.id).map(([id, n]) => <span key={id} className="nw"><Team id={id} /> <span className="sub small">{n}명</span> </span>)}{!clubNet(g, R.id).length && '없음'}</dd></>}{won1.length > 0 && <><dt>시상식 수상</dt><dd>{won1.slice(-5).join(', ')}</dd></>}</dl>
      {R && <MergeDesk r={R} onDone={onClose} />}
      {R && <div><h3>최근 영입 활동</h3>{R.moves.length ? R.moves.map((m, i) => <div key={i} className="small"><span className="sub num">{fmtDate(m.d)}</span> {m.t}</div>) : <p className="sub small">아직 눈에 띄는 영입이 없습니다.</p>}</div>}
      <h3>소속 선수 {row.n}명</h3>
      {row.n ? <div className="scroll"><table><thead><tr><th>선수</th><th>소속</th><th className="r">나이</th>{abroad && <th className="r">OVR</th>}<th className="r">연봉</th></tr></thead><tbody>
        {list.map((p) => <tr key={p.id}><td><PLink p={p} /> <span className="sub small">{p.pos}</span></td><td>{p.school ? p.school.name : <NowAt p={p} />}</td><td className="r">{ageOf(g, p)}</td><td className="r">{p.contract ? won(p.contract.salary) : '-'}</td></tr>)}
        {stars.map((x) => <tr key={x.id}><td><b>{x.name}</b> <span className="sub small">{x.pos}</span>{x.last && <div className="sub small">{x.last}</div>}</td><td><Team id={x.club} /></td><td className="r">{g.year - x.born}</td><td className="r">{x.ovr}</td><td className="r">{won(x.salary)}</td></tr>)}</tbody></table></div> : <Empty>소속 선수가 없습니다.</Empty>}</div></Modal>;
}

/* ---------- 업적 ---------- */
export function Feats() {
  const g = useGame(), L = g.legacy;
  const [film, setFilm] = useState(false);
  return <div className="two">
    <Panel title="업적" extra={<span className="sub small">{Object.keys(L.done).length} / {ACHIEVEMENTS.length} 달성</span>} flush>
      <ul className="lg-feats">{ACHIEVEMENTS.map((a) => { const on = L.done[a.id], v = a.now(g), pct = progress(g, a) * 100; return <li key={a.id} data-on={!!on}><FeatIcon id={a.id} on={!!on} /><div className="grow"><b>{a.name}</b><p className="sub small">{a.desc}</p>{on ? <p className="gold small">{fmtDate(on)} 달성</p> : <div className="lg-prog"><span className="bar lg-bar"><i style={{ width: `${pct}%` }} /></span><span className="num small">{a.show ? a.show(v) : v}{a.id !== 'home1' && a.id !== 'world1' && ` / ${a.show ? a.show(a.goal) : a.goal}`}</span></div>}</div></li>; })}</ul>
    </Panel>
    <div className="stack">
      <EndingPanel />
      <Panel title="세계 1위 기념 영상">{L.ending ? <div className="stack"><p>{fmtDate(L.ending)}, 세계 1위 에이전시가 됐습니다.</p><button className="btn pri" style={{ justifySelf: 'start' }} onClick={() => setFilm(true)}>영상 다시 보기</button></div> : <p className="sub">시즌 순위에서 세계 1위에 오르면 우리 회사의 기록으로 만든 기념 영상이 열립니다.</p>}</Panel>
      <Panel title="에이전시 연혁" flush><Timeline g={g} /></Panel>
    </div>
    {film && <Ending onClose={() => setFilm(false)} />}
  </div>;
}
const Timeline = ({ g }: { g: GameState }) => <ol className="lg-time">{g.legacy.timeline.map((t, i) => <li key={i}><span className="num sub">{t.date.slice(0, 7).replace('-', '.')}</span><span>{t.text}</span></li>)}</ol>;

/* ---------- 축하 연출 ---------- */
/** 새 업적은 화면 위 알림으로, 성장과 엔딩은 창으로 하나씩 보여 준다 */
export function Celebrate() {
  const g = useGame(), { intro } = useApp(), q = g.legacy.queue[0];
  const next = () => { act((s) => { s.legacy.queue.shift(); }, { silent: true }); };
  if (!q || intro || (g.gameOver && q.type !== 'end')) return null;
  const key = `${q.type}${q.id}${g.legacy.queue.length}`;
  if (q.type === 'award') return <Banner key={key} id={q.id} done={next} />;
  if (q.type === 'grade') return <Promotion key={key} to={Number(q.id)} done={next} />;
  if (q.type === 'call') return <CallUp key={key} id={q.id} done={next} />;
  if (q.type === 'champ') return <Champion key={key} id={q.id} done={next} />;
  if (q.type === 'deal' && q.id.split('|')[5] === 'abroad') return <Signing key={key} id={q.id} done={next} />;
  if (q.type === 'deal') return <BigDeal key={key} id={q.id} done={next} />;
  if (q.type === 'join') return <JoinDay key={key} id={q.id} />;
  if (q.type === 'end') return <LiveEnding key={key} id={q.id as EndingId} done={() => { next(); closePlayer(); }} />;
  if (q.type === 'anniv') return <Anniversary key={key} y={Number(q.id)} done={next} />;
  if (q.type === 'gala') return <Ceremony key={key} year={Number(q.id)} done={next} />;
  return <Ending key={key} onClose={() => { next(); closePlayer(); }} />;
}
function Banner({ id, done }: { id: string; done: () => void }) {
  const ref = useRef<HTMLButtonElement>(null), a = ACHIEVEMENTS.find((x) => x.id === id), end = useRef(done);
  useEffect(() => { end.current = done; });
  useEffect(() => { play('award'); }, []);
  useEffect(() => { try { ref.current?.showPopover?.(); } catch { /* 이미 열린 상태 */ } const t = setTimeout(() => end.current(), 4200); return () => clearTimeout(t); }, []);
  return <button ref={ref} popover="manual" className="lg-banner" onClick={done}><span role="status"><FeatIcon id={id} on now /><span><small>업적 달성</small><b>{a?.name ?? id}</b><span>{a?.desc}</span></span></span></button>;
}
/** 뜻깊은 계약, 은퇴, 방출의 결과. 결렬과 방출은 화려한 효과 없이 차분하게 알린다 */
function BigDeal({ id, done }: { id: string; done: () => void }) {
  const g = useGame(), [pid, team, years, total, from, k = 'fa', fee = '0', trust = '0', rep = '0', bonus = '0', salary = '0'] = id.split('|'), S = SCENES[k as SceneKind] ?? SCENES.fa, p = g.players[pid], sum = Number(total), [v, setV] = useState(0), deal = sum > 0, stay = !from || from === team;
  useEffect(() => {
    if (!sum) return;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) { setV(sum); return; }
    const t0 = performance.now() + 700; let f = 0;
    const tick = (t: number) => { const k = Math.min(1, Math.max(0, (t - t0) / 1100)); setV(Math.round((sum * (1 - (1 - k) ** 3)) / 100) * 100); if (k < 1) f = requestAnimationFrame(tick); else setV(sum); };
    f = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(f);
  }, [sum]);
  useEffect(() => { if (S.calm) return; const t = setTimeout(() => play('award'), 350); return () => clearTimeout(t); }, [S]);
  const sign = (x: string) => `${Number(x) > 0 ? '+' : ''}${x}`, c = p?.career ?? [], seasons = new Set(c.map((x) => x.year)).size;
  const facts: [string, string][] = deal ? [['계약 기간', `${years}년`], ...(Number(bonus) > 0 ? [['계약금', won(Number(bonus))] as [string, string]] : []), ...(Number(salary) > 0 ? [['연봉', won(Number(salary))] as [string, string]] : []), ...(Number(fee) > 0 ? [['오늘 받은 수수료', won(Number(fee))] as [string, string]] : []), ...(Number(trust) ? [['선수 신뢰도', sign(trust)] as [string, string]] : []), ...(Number(rep) ? [['명성', sign(rep)] as [string, string]] : [])] : k === 'retire' ? [['프로 시즌', `${seasons}시즌`], ['수상', `${p?.awards.length ?? 0}회`]] : [];
  const text = k === 'retire' ? '긴 여정을 마치고 유니폼을 벗습니다.' : k === 'release' ? `${teamName(team)}에서 나왔습니다. 계약 협상과 선수 화면에서 새 팀을 함께 찾을 수 있습니다.` : k === 'fail' ? '기한 안에 합의하지 못했습니다. 지금 소속으로 다음 기회를 준비합니다.' : '';
  return <dialog ref={(d) => { if (d && !d.open) d.showModal(); }} className="lg-up scene" data-calm={!!S.calm} style={{ '--co': g.agency.color ?? '#d9b566' } as CSSProperties} aria-label={S.title} onCancel={(e) => { e.preventDefault(); done(); }}>
    {/* 팀을 옮긴 대형 FA는 유니폼 공개, 남은 선수는 악수 장면 */}
    <Art src={`event/${k === 'fa' && stay ? 'deal_handshake' : S.img}`} w={352} h={352} cls="scene-bg" now /><i className="scene-dim" />
    <div className="scene-body"><p className={`lg-from${k === 'fa' ? ' mega' : ''}`}>{S.title}</p><div className="scene-man">{p && <Portrait p={p} size={96} />}<div><h2>{p?.name ?? '선수'}</h2><p className="who1">{hasClub(team) && <Logo id={team} size={34} />}{deal && !stay ? `${teamName(from)} → ` : ''}{team ? teamName(team) : ''}{deal && stay ? (k === 'fa' || k === 'renew' ? ' 잔류' : '') : ''}</p></div></div>
      {deal && <p className="lg-sum num" aria-label={won(sum)}>{won(v)}</p>}{text && <p>{text}</p>}
      {!!facts.length && <dl className="scene-kv">{facts.map(([a, b]) => <div key={a}><dt>{a}</dt><dd className="num">{b}</dd></div>)}</dl>}
      {!S.calm && <p className="lg-fx who1"><AgencyLogo a={g.agency} size={26} />{g.agency.name}, {g.agent.name} 에이전트</p>}
      <button className="btn pri big" autoFocus onClick={done}>확인</button></div></dialog>;
}
const hasClub = (id: string) => !!TEAM[id] || !!clubLogo(id) || hasCrest(id);
function Promotion({ to, done }: { to: number; done: () => void }) {
  const g = useGame(), G = GRADES[to];
  useEffect(() => { const t = setTimeout(() => play('up'), 250); return () => clearTimeout(t); }, []);
  return <dialog ref={(d) => { if (d && !d.open) d.showModal(); }} className="lg-up" aria-label="회사 성장" onCancel={(e) => { e.preventDefault(); done(); }}>
    <i className="lg-rays" /><p className="lg-from">{to > 0 && `${GRADES[to - 1].name}에서 한 단계 위로`}</p><span className="lg-emblem glow"><Emblem grade={to} size={176} now /></span><h2>{G.name}</h2><p>{g.agency.name}</p><p className="lg-fx">{gradeFx(to)}</p><button className="btn pri big" autoFocus onClick={done}>확인</button></dialog>;
}

/* ---------- 엔딩: 짧은 다큐멘터리 뒤에 회사의 기록을 보여 준다 ---------- */
const shot = (f: string) => `${import.meta.env.BASE_URL}prologue/${f}.webp`;
const SCENE = 5200;
/** 창립일부터의 운영 기간 */
export function span(from: string, to: string) {
  const [a, b] = [from, to].map((d) => d.split('-').map(Number));
  const m = (b[0] - a[0]) * 12 + b[1] - a[1] - (b[2] < a[2] ? 1 : 0);
  return m < 1 ? `${diffDays(from, to)}일` : `${m >= 12 ? `${Math.floor(m / 12)}년` : ''}${m % 12 ? `${m >= 12 ? ' ' : ''}${m % 12}개월` : ''}`;
}
export function Ending({ onClose }: { onClose: () => void }) {
  const g = useGame(), L = g.legacy, a = g.agency, F = L.feats, best = bestPerson(g), star = best && g.players[best.id], first = L.people[0], day = L.ending ?? g.date;
  const box = useRef<HTMLDialogElement>(null);
  const scenes: { img: string; at?: string; dark?: boolean; body: React.ReactNode }[] = [
    { img: 'field', body: <><p className="lg-year">{L.timeline[0].date.slice(0, 4)}</p><p>아무도 주목하지 않았던 재능을 발견하고,<br />그들의 가능성을 믿었던 당신.</p></> },
    ...(first ? [{ img: 'talent', at: '40%', body: <><p className="lg-cap">{fmtDate(first.from)}, 첫 번째 계약</p><p className="lg-name">{first.name}</p><p>모든 이야기는 이 선수에게서 시작됐다.</p></> }] : []),
    { img: 'contract', at: '66%', body: <><p className="lg-cap">{span(g.startDate, day)} 동안 성사한 계약</p><p className="lg-name">{won(F.total)}</p><p>함께한 선수 {L.people.length}명, 해외로 떠난 선수 {L.ids.abroad.length}명</p></> },
    ...(best ? [{ img: 'office', dark: true, body: <>{star && <Portrait p={star} size={190} />}<p className="lg-cap">역대 최고의 소속 선수</p><p className="lg-name">{best.name}</p></> }] : []),
    { img: 'night', at: '84%', body: <><AgencyLogo a={a} size={110} /><p className="lg-name">{a.name}</p><p>이제 당신의 이름은<br />야구 역사에 남았습니다.</p></> },
  ];
  const [n, setN] = useState(() => (matchMedia('(prefers-reduced-motion: reduce)').matches ? 99 : 0));
  const film = n < scenes.length;
  useEffect(() => { if (box.current && !box.current.open) box.current.showModal(); }, []);
  useEffect(() => { if (!film) { box.current?.scrollTo(0, 0); return; } const t = setTimeout(() => setN((x) => x + 1), SCENE); return () => clearTimeout(t); }, [n, film]);
  const facts: [string, string][] = [['창립', `${g.startDate.slice(0, 4)}년`], ['운영 기간', span(g.startDate, g.date)], ['누적 계약 총액', won(F.total)], ['역대 소속 선수', `${L.people.length}명`], ['해외 진출 선수', `${L.ids.abroad.length}명`], ['현재 평가', GRADES[L.grade].name]];
  const honors: [string, number][] = [['MVP', F.mvp], ['신인왕', F.roy], ['개인 타이틀', F.titles], ['베스트9', F.best], ['국가대표', F.nat], ['영구결번', L.ids.numbers.length], ['명예의 전당', L.ids.hof.length]];
  return <dialog ref={box} className="lg-end" aria-label="엔딩" onCancel={(e) => { e.preventDefault(); if (film) setN(99); else onClose(); }}>
    {film ? <div className="lg-film" onClick={() => setN(n + 1)}><div className="lg-shot" key={n}><img src={shot(scenes[n].img)} alt="" style={{ objectPosition: `${scenes[n].at ?? '50%'} 50%`, ...(scenes[n].dark ? { filter: 'brightness(.2) blur(3px)' } : {}) }} /><div className="lg-say">{scenes[n].body}</div></div><button className="btn" onClick={(e) => { e.stopPropagation(); setN(99); }}>건너뛰기</button></div>
      : <div className="lg-book"><header style={{ backgroundImage: `linear-gradient(#070d1899, #070d18), url(${shot('night')})` }}><AgencyLogo a={a} size={96} /><h2>{a.name}</h2><p className="lg-cap">{fmtDate(day)}, 세계 1위 에이전시</p><blockquote>아무도 주목하지 않았던 재능을 발견하고, 그들의 가능성을 믿었던 당신.<br />이제 당신의 이름은 야구 역사에 남았습니다.</blockquote></header>
        <dl className="lg-facts">{facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
        {best && <section><h3>역대 최고의 소속 선수</h3><div className="lg-best">{star && <Portrait p={star} size={112} />}<div><b>{best.name}</b><p className="sub">{best.pos}, 최고 OVR {best.peak}, 우리 회사와 {best.seasons}시즌{best.awards ? `, 함께한 동안 수상 ${best.awards}회` : ''}</p>{!!star?.awards.length && <p className="small">{star.awards.slice(-6).join(', ')}</p>}</div></div></section>}
        <section><h3>소속 선수 수상 기록</h3><dl className="lg-honor">{honors.map(([k, v]) => <div key={k}><dd className="num">{v}</dd><dt>{k}</dt></div>)}</dl></section>
        <section><h3>업적 {Object.keys(L.done).length} / {ACHIEVEMENTS.length}</h3><p>{ACHIEVEMENTS.filter((x) => L.done[x.id]).map((x) => x.name).join(', ')}</p></section>
        <section><h3>에이전시 연혁</h3><Timeline g={g} /></section>
        <footer><p className="sub">기록은 여기서 끝나지 않습니다. 지금 회사 그대로 계속 운영할 수 있습니다.</p><button className="btn pri big" onClick={onClose}>계속 운영하기</button></footer></div>}
  </dialog>;
}
