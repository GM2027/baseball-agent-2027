/** 신인 드래프트 행사: 개막식, 지명 발표, 우리 선수 지명, 입단식, 미지명 진로, 결과 보고서. 지명 결과는 engine/draft.ts가 정한다 */
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import type { DraftPick, Negotiation } from '../engine/types';
import { resolveInbox } from '../engine/advance';
import { bonusFeeOf } from '../engine/agentTerms';
import { feeOf } from '../engine/finance';
import { closeJoin, draftScore, expectText } from '../engine/draft';
import { RULES, TEAM, TEAMS, teamName } from '../engine/data/teams';
import { wantOf } from '../engine/negotiation';
import { fmtShort, won } from '../engine/util';
import { Empty, Logo, PLink, Tabs, Team } from './parts';
import { Portrait } from './Portrait';
import { play } from './sound';
import { act, go, useGame } from './store';

type Scene = 'stage' | 'announcement' | 'selected' | 'negotiation' | 'signing' | 'undrafted';
const src = (s: Scene) => `${import.meta.env.BASE_URL}draft/draft_${s}.webp`;
const tint = (t?: string) => ({ '--tc': (t && TEAM[t]?.color) || '#8ea6c8' }) as CSSProperties;
const wait = (d: number) => ({ animationDelay: `${d}s` });

/** 사진을 원본 비율로 화면에 채운다. children은 사진 위의 자리에 맞춰 놓인다. 사진을 못 불러오면 기본 배경만 남는다 */
function Shot({ scene, children, dim }: { scene: Scene; children?: ReactNode; dim?: boolean }) {
  const [bad, setBad] = useState(false);
  return <div className="dft-shot" data-scene={scene} data-dim={dim} data-bad={bad}><div className="dft-cam" key={scene}>{!bad && <img src={src(scene)} alt="" onError={() => setBad(true)} />}{children}</div></div>;
}
/** 전체 화면 행사 창 */
function Stage({ label, onClose, children, style }: { label: string; onClose: () => void; children: ReactNode; style?: CSSProperties }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { const d = ref.current; if (d && !d.open) d.showModal(); return () => d?.close(); }, []);
  return <dialog ref={ref} className="lg-end dft" style={style} aria-label={label} onCancel={(e) => { e.preventDefault(); e.stopPropagation(); onClose(); }}>{children}</dialog>;
}

/* ---------- 개막식과 지명 발표 ---------- */
const BEAMS = [2.6, 11.7, 26.7, 35.1, 47.9, 62.7, 71.4, 88.9, 97.6];
export const early = (x: DraftPick) => x.r < x.ex[0];
export const mark = (x: DraftPick) => (early(x) ? <span className="tag good">예상보다 일찍</span> : x.r > x.ex[1] ? <span className="tag bad">예상보다 늦게</span> : null);

/** 드래프트 당일. 본 곳까지 저장해 두었다가 이어서 보여 준다 */
export function DraftDay() {
  return <Show live onClose={() => act((s) => { if (s.draft) s.draft.seen = true; }, { silent: true })} />;
}
export function Show({ onClose, live }: { onClose: () => void; live?: boolean }) {
  const g = useGame(), D = g.draft!, list = D.picks, [i, setI] = useState(live ? D.at ?? -1 : -1), [only, setOnly] = useState(false);
  const end = i >= list.length, x = list[i] as DraftPick | undefined, me = x?.by === 'me', p = x && g.players[x.id], quick = !!x && !me && x.r > 1;
  const nextMine = (from: number) => { const n = list.findIndex((y, k) => k >= from && y.by === 'me'); return n < 0 ? list.length : n; };
  const step = (from = i + 1) => setI(only ? nextMine(from) : from);
  useEffect(() => { for (const s of ['announcement', 'selected'] as const) new Image().src = src(s); }, []);
  // 라운드가 바뀔 때와 우리 선수가 나올 때 본 곳을 저장한다
  useEffect(() => { if (live && i >= 0) act((s) => { if (s.draft) s.draft.at = i; }, { silent: true }); }, [x?.r, me, end]); // eslint-disable-line
  useEffect(() => {
    if (!x) return;
    const t = setTimeout(() => step(), me ? 12000 : i === 0 ? 5200 : x.r === 1 ? 3800 : x.r <= 3 ? 1500 : 750), s = setTimeout(() => play(me ? 'pick' : 'tick'), me ? 200 : quick ? 0 : 1000);
    return () => { clearTimeout(t); clearTimeout(s); };
  }, [i, only]); // eslint-disable-line
  const title = `${D.year} 신인 드래프트`;
  if (i < 0) return <Stage label={title} onClose={onClose}>
    <Shot scene="stage">{BEAMS.map((l, k) => <i key={l} className="dft-beam" style={{ left: `${l}%`, ...wait(0.3 + k * 0.22) }} />)}
      <div className="dft-led"><b className="dft-year">{D.year}</b><b className="dft-title">ROOKIE DRAFT</b><span>신인 드래프트</span><ol>{list.slice(0, TEAMS.length).map((y, k) => <li key={y.t} style={wait(2.6 + k * 0.16)}><Logo id={y.t} size={40} /></li>)}</ol></div></Shot>
    <div className="dft-body dft-open"><div className="dft-order" aria-label="지명 순서">{list.slice(0, TEAMS.length).map((y, k) => <span key={y.t} style={wait(2.6 + k * 0.16)}><b className="num">{k + 1}</b>{teamName(y.t)}</span>)}</div></div>
    <div className="dft-foot"><button className="btn" onClick={() => setI(list.length)}>결과만 보기</button><button className="btn" onClick={() => { play('open'); setOnly(true); setI(nextMine(0)); }}>내 선수만 보기</button><button className="btn pri big" autoFocus onClick={() => { play('open'); setI(0); }}>드래프트 시작</button></div>
  </Stage>;
  if (end) return <Stage label={title} onClose={onClose}><Shot scene="stage" dim />
    <div className="dft-sheet"><h2>{title} 결과</h2><Report leave={onClose} /></div>
    <div className="dft-foot">{list.some((y) => y.by === 'me' && g.players[y.id]?.status === '아마추어' && !g.players[y.id].contract) ? <><button className="btn" onClick={onClose}>닫기</button><button className="btn pri" onClick={() => { onClose(); go('nego'); }}>신인 계약금 협상</button></> : <button className="btn pri" onClick={onClose}>확인</button>}</div>
  </Stage>;
  const y = x!, club = <><span className="dft-logo"><Logo id={y.t} size={58} /></span><span className="dft-club"><small>{y.r}라운드 {y.n}순위 · 전체 {i + 1}순위</small><b>{teamName(y.t)}</b></span></>;
  return <Stage label={title} onClose={() => setI(list.length)} style={tint(y.t)}>
    {me ? <Shot scene="selected" /> : <Shot scene="announcement"><span className="dft-card" key={y.id} data-quick={quick}><Logo id={y.t} size={120} /></span></Shot>}
    <div className="dft-top"><b>{title}</b><span>{y.r}라운드</span></div>
    {me && (y.r === 1 || early(y)) && <i className="dft-sweep" key={`s${y.id}`} />}
    <div className="dft-body" key={y.id} data-quick={quick}>
      <div className="dft-low" data-me={me}>{me && <p className="dft-mine">{g.agency.name} 소속 선수 지명{y.r === 1 && <span className="tag gold">{i ? '1라운드 지명' : '전체 1순위'}</span>}{early(y) && <span className="tag good">예상보다 높은 순위</span>}</p>}
        <div className="dft-row a1">{club}</div>
        <div className="dft-row dft-man a2">{p && <Portrait p={p} size={me ? 120 : 84} />}<div><b className="dft-name">{y.name}</b><span className="a3">{y.from}{y.early && ' (얼리 드래프트)'}</span><span className="a4">{y.pos} · OVR {y.ovr}</span></div>
          {me && <dl className="dft-facts a4"><div><dt>예상</dt><dd>{expectText(y.ex)}</dd></div><div><dt>실제</dt><dd>{y.r}라운드 {y.n}순위</dd></div>{!!y.up && <div><dt>에이전시 평판</dt><dd className="good num">+{y.up}</dd></div>}</dl>}</div></div>
    </div>
    <div className="dft-foot"><label className="dft-only"><input type="checkbox" checked={only} onChange={(e) => { setOnly(e.target.checked); if (e.target.checked && !me) setI(nextMine(i)); }} />내 선수만 보기</label><button className="btn" onClick={() => setI(list.length)}>전체 결과</button><button className="btn" onClick={() => { const n = list.findIndex((z, k) => k > i && z.r > y.r); step(n < 0 ? list.length : n); }}>다음 라운드</button><button className="btn pri" onClick={() => step()}>다음 지명</button></div>
  </Stage>;
}

/* ---------- 결과 보고서 ---------- */
export function MyPicks({ leave }: { leave?: () => void }) {
  const g = useGame(), D = g.draft!, list = D.picks.filter((x) => x.by === 'me');
  if (!list.length && !D.out.length) return <Empty>올해는 참가한 소속 선수가 없습니다.</Empty>;
  return <ul className="items">{list.map((x) => { const p = g.players[x.id]; return <li key={x.id} className="row"><Logo id={x.t} size={34} /><div className="grow">{p ? <PLink p={p} /> : <b>{x.name}</b>} {mark(x)}<div className="sub small">{teamName(x.t)} {x.r}라운드 {x.n}순위 (예상 {expectText(x.ex)}){!!x.up && `, 평판 +${x.up}`}</div></div>{p?.agencyId === 'me' && p.status === '아마추어' && !p.contract ? <button className="btn sm pri" onClick={() => { leave?.(); go('nego'); }}>계약금 협상</button> : p?.contract?.type === '신인' ? <span className="tag good">입단, 계약금 {won(p.contract.bonus)}</span> : p?.contract ? <span className="tag good">입단 확정</span> : null}</li>; })}
    {D.out.map((x) => <li key={x.id} className="row"><div className="grow">{g.players[x.id] ? <PLink p={g.players[x.id]} /> : <b>{x.name}</b>}<div className="sub small">미지명, {fate(g.players[x.id], x.back)}</div></div></li>)}</ul>;
}
/** 지명받지 못한 선수의 지금 */
const fate = (p: ReturnType<typeof useGame>['players'][string] | undefined, back?: boolean) => (!p ? '선수 생활을 마침' : back ? '학교에 남음' : p.school?.level === '대학' ? `${p.school.name} 진학` : p.indie ? `독립리그 ${p.indie}${p.retry ? ' (내년 재도전)' : ''}` : p.teamId ? `${teamName(p.teamId)} ${p.entry ? '육성선수 ' : ''}입단` : p.status === '무소속' ? '입단할 구단을 찾는 중' : '진로를 정하는 중');
const VIEWS = [['mine', '내 선수'], ['round', '라운드별'], ['club', '구단별'], ['agency', '에이전시별'], ['left', '미지명']] as const;
export function Report({ leave }: { leave?: () => void }) {
  const g = useGame(), D = g.draft!, [v, setV] = useState<(typeof VIEWS)[number][0]>('mine'), [r, setR] = useState(1), [t, setT] = useState(D.picks[0]?.t ?? 'SD');
  const mine = D.picks.filter((x) => x.by === 'me'), all = mine.length + D.out.length, left = D.left ?? D.out.map((x) => ({ ...x, pos: '', from: '', ovr: 0, by: 'me' }));
  const bonus = (l: DraftPick[]) => l.reduce((n, x) => { const c = g.players[x.id]?.contract; return n + (c?.type === '신인' ? c.bonus : 0); }, 0), up = mine.filter(early).length;
  const facts: [string, string][] = [['지명 성공률', all ? `${Math.round((mine.length / all) * 100)}% (${mine.length}/${all})` : '참가 없음'], ['예상보다 높은 지명', `${up}명`], ['내 선수 계약금', bonus(mine) ? won(bonus(mine)) : '계약 전'], ['전체 계약금', bonus(D.picks) ? won(bonus(D.picks)) : '계약 전'], ['에이전시 평판', D.rep ? `+${D.rep}` : '변화 없음']];
  const Rows = ({ l }: { l: DraftPick[] }) => <table className="dr-list"><tbody>{l.map((x) => <tr key={x.id} className={x.by === 'me' ? 'me' : ''}><td className="r nw">{v === 'club' ? `${x.r}R` : x.n}</td>{v !== 'club' && <td><Team id={x.t} /></td>}<td>{g.players[x.id] ? <PLink p={g.players[x.id]} /> : x.name} <span className="sub small">{x.pos}</span><div className="sub small">{x.from}{x.early && ', 얼리 드래프트'}</div></td><td className="r">{x.ovr}</td><td className="r hm">{mark(x)}</td></tr>)}</tbody></table>;
  return <div className="dft-report"><dl className="dft-sum">{facts.map(([k, x]) => <div key={k}><dt>{k}</dt><dd className="num">{x}</dd></div>)}</dl>
    <Tabs label="드래프트 결과" value={v} onChange={setV} tabs={VIEWS} />
    {v === 'mine' ? <MyPicks leave={leave} />
      : v === 'round' ? <><select aria-label="라운드" value={r} onChange={(e) => setR(Number(e.target.value))}>{Array.from({ length: Math.max(RULES.rounds, D.picks.at(-1)?.r ?? 1) }, (_, k) => <option key={k} value={k + 1}>{k + 1}라운드</option>)}</select><Rows l={D.picks.filter((x) => x.r === r)} /></>
        : v === 'club' ? <><select aria-label="구단" value={t} onChange={(e) => setT(e.target.value)}>{TEAMS.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select><Rows l={D.picks.filter((x) => x.t === t)} /></>
          : v === 'agency' ? (draftScore(g).length ? <table><thead><tr><th>에이전시</th><th className="r">지명</th><th className="r">1라운드</th><th className="r">최고 순번</th></tr></thead><tbody>{draftScore(g).map((x) => <tr key={x.id} className={x.id === 'me' ? 'me' : ''}><td>{x.name}</td><td className="r">{x.n}명</td><td className="r">{x.first || '-'}</td><td className="r">{x.best.r}라운드 {x.best.n}순위</td></tr>)}</tbody></table> : <Empty>에이전시와 계약한 지명 선수가 없습니다.</Empty>)
            : left.length ? <><p className="sub small">참가 선수 {D.picks.length + left.length}명 가운데 {left.length}명이 지명받지 못했습니다.</p><table className="dr-list"><tbody>{[...left].sort((a, b) => Number(b.by === 'me') - Number(a.by === 'me') || b.ovr - a.ovr).map((x) => <tr key={x.id} className={x.by === 'me' ? 'me' : ''}><td className="r">{x.ovr || ''}</td><td>{g.players[x.id] ? <PLink p={g.players[x.id]} /> : x.name} <span className="sub small">{x.pos}</span><div className="sub small">{x.from}</div></td><td className="r small">{fate(g.players[x.id], D.out.find((y) => y.id === x.id)?.back)}</td></tr>)}</tbody></table></> : <Empty>모든 참가 선수가 지명받았습니다.</Empty>}
  </div>;
}

/* ---------- 신인 계약금 협상의 머리 화면 ---------- */
export function RookieHead({ n }: { n: Negotiation }) {
  const g = useGame(), p = g.players[n.playerId], o = n.offers[0], d = p.draft;
  if (!o || !d || !p.agent) return null;
  const rate = bonusFeeOf(p.agent), state = n.talk?.hold ? `보류 중, ${fmtShort(n.talk.hold)} 답변` : o.agreed ? '요구 수용' : o.final ? '구단 최종안' : '협상 중';
  const facts: [string, string][] = [['구단 제시 계약금', won(o.bonus)], ['선수 희망 계약금', won(Math.max(0, wantOf(n, o.teamId) - o.salary))], [`에이전트 수수료 ${rate}%`, won(feeOf(o.bonus, rate))], ['협상 상태', state]];
  return <div className="dft-nego" style={{ ...tint(o.teamId), backgroundImage: `linear-gradient(90deg, #070d18f2 20%, #070d1899 60%, #070d18d9), url("${src('negotiation')}")` }}>
    <div className="dft-row"><span className="dft-logo"><Logo id={o.teamId} size={44} /></span><span className="dft-club"><small>{d.round}라운드 {d.pick}순위 · 전체 {(d.round - 1) * TEAMS.length + d.pick}순위</small><b>{p.name}, {teamName(o.teamId)}</b></span></div>
    <dl>{facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd className="num">{v}</dd></div>)}</dl></div>;
}

/* ---------- 입단식 ---------- */
export function JoinDay({ id }: { id: string }) {
  const g = useGame(), [pid, team, bonus, round, pick] = id.split('|'), p = g.players[pid], done = () => { act(closeJoin, { silent: true }); };
  useEffect(() => { const t = setTimeout(() => play('award'), 500); return () => clearTimeout(t); }, []);
  const facts: [string, string][] = [['계약금', won(Number(bonus))], ['지명 순위', `${round}라운드 ${pick}순위 (전체 ${(Number(round) - 1) * TEAMS.length + Number(pick)}순위)`], ['소속 에이전시', g.agency.name]];
  return <Stage label="프로 입단식" onClose={done} style={tint(team)}>
    <Shot scene="signing"><span className="dft-shirt"><Logo id={team} size={200} /></span><i className="dft-flash" style={{ left: '11%', top: '22%', ...wait(0.9) }} /><i className="dft-flash" style={{ left: '4%', top: '34%', ...wait(2.1) }} /><i className="dft-flash" style={{ left: '95%', top: '80%', ...wait(3.4) }} /></Shot>
    <div className="dft-body dft-left"><div className="dft-low" data-me><div className="dft-row a1"><span className="dft-logo"><Logo id={team} size={54} /></span><span className="dft-club"><small>프로 입단식</small><b>{teamName(team)}</b></span></div>
      <div className="dft-row dft-man a3">{p && <Portrait p={p} size={112} />}<div><small className="sub">선수 프로필</small><b className="dft-name">{p?.name ?? '선수'}</b><span>{p?.pos} · OVR {p?.ovr}</span></div></div>
      <dl className="dft-facts a4">{facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl></div></div>
    <div className="dft-foot"><button className="btn pri big" autoFocus onClick={done}>입단식 마치기</button></div>
  </Stage>;
}

/* ---------- 미지명 선수의 진로 ---------- */
export function Undrafted() {
  const g = useGame(), [later, setLater] = useState(false), it = g.inbox.find((i) => i.type === 'path'), p = it && g.players[it.playerId!];
  if (!it || !p || later || g.gameOver) return null;
  return <Stage key={it.id} label="미지명 선수의 진로" onClose={() => setLater(true)}><Shot scene="undrafted" />
    <div className="dft-body dft-left"><div className="dft-low" data-me><div className="dft-row dft-man a1"><Portrait p={p} size={104} /><div><small className="sub">{it.data?.refused ? '신인 계약 결렬' : '드래프트 미지명'}</small><b className="dft-name">{p.name}</b><span>{p.pos} · OVR {p.ovr}{p.school && ` · ${p.school.name}`}</span></div></div>
      <p className="a2">{it.body}</p><div className="dft-ways a3">{it.options.map((o) => <button key={o.id} data-wish={o.primary} onClick={() => act((s) => resolveInbox(s, it.id, o.id))}><b>{o.label}</b><span>{o.hint}</span>{o.primary && <em>선수의 생각</em>}</button>)}</div></div></div>
    <div className="dft-foot"><button className="btn" onClick={() => setLater(true)}>나중에 결정</button></div>
  </Stage>;
}
