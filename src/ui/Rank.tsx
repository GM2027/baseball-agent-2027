/** 세계 야구 랭킹: 국가 랭킹과 리그 랭킹. 두 랭킹은 자료와 기준이 다르다 */
import { useState } from 'react';
import { SEED_DATE, LG_PART, LG_W, type LgId } from '../engine/data/ranking';
import { heatOf } from '../engine/heat';
import { CUPS, KR, krResult } from '../engine/intl';
import { leaguePast, leagueTable, lgCountry, lgFull, lgName, nationPast, nationTable } from '../engine/ranking';
import { fmtDate } from '../engine/util';
import { clubLogo } from '../engine/data/teams';
import { Flag, Nation } from './Flag';
import { Logo, Modal, Panel, Tabs } from './parts';
import { useGame } from './store';

const Move = ({ up }: { up: number }) => (up ? <span className={`wr-move num ${up > 0 ? 'good' : 'bad'}`} aria-label={`${Math.abs(up)}계단 ${up > 0 ? '상승' : '하락'}`}>{up > 0 ? '▲' : '▼'}{Math.abs(up)}</span> : <span className="wr-move sub" aria-label="변동 없음">-</span>);
/** 리그 표시. 로스터 패치로 넣은 로고가 있으면 그 그림을 쓴다 */
const TONE: Record<string, string> = { 미국: '#3c5fae', 일본: '#b8404e', 대한민국: '#2f7fb8', 대만: '#2f8a5c' }, CODE: Record<LgId, string> = { AMB: 'AP', JPL: 'JP', KPB: 'KP', TWL: 'TP', AAA: 'AAA', AA: 'AA', HA: 'A+', SA: 'A', RK: 'R', JDL: 'JD', TDL: 'TD', FUT: 'FL' };
const LgMark = ({ id, w = 30 }: { id: LgId; w?: number }) => (clubLogo(id) ? <Logo id={id} size={w} /> : <svg className="wr-mark" viewBox="0 0 40 40" width={w} height={w} aria-hidden="true"><path d="M20 2 36 8v13c0 9-7 14-16 17C11 35 4 30 4 21V8z" fill={TONE[lgCountry(id)]} stroke="#ffffff55" strokeWidth="1.5" /><path d="M8 28q12-7 24 0" fill="none" stroke="#ffffff88" strokeWidth="1.500" /><text x="20" y="23" textAnchor="middle" fontSize={CODE[id].length > 2 ? 11 : 14} fontWeight="800" fill="#fff">{CODE[id]}</text></svg>);

export function WorldRank() {
  const [tab, setTab] = useState<'nation' | 'league'>('nation');
  return <><Tabs label="세계 야구 랭킹" value={tab} onChange={setTab} tabs={[['nation', '국가 랭킹'], ['league', '리그 랭킹']] as const} />{tab === 'nation' ? <Nations /> : <Leagues />}</>;
}
function Nations() {
  const g = useGame(), l = nationTable(g), log = g.rank!.log, [n, setN] = useState(''), kr = l.find((x) => x.n === KR)!;
  return <Panel title="국가 랭킹" extra={<span className="sub small">{log.length > 1 ? `${fmtDate(log.at(-1)!.d)}, ${log.at(-1)!.t} 반영` : `${fmtDate(SEED_DATE)} WBSC 공식 발표 기준`}</span>} flush>
    <p className="wr-note sub small">대한민국은 <b className="gold">{kr.rank}위</b>입니다. 게임 안 국제대회가 끝날 때마다 새 성적이 지난 대회 성적을 대신해 점수가 바뀝니다. 변동은 직전 발표와 비교합니다.</p>
    <Table head={['국가', '포인트']} rows={l.map((x) => ({ key: x.n, rank: x.rank, up: x.up, me: x.n === KR, name: <><Flag n={x.n} w={30} /><b>{x.n}</b></>, v: x.pts.toLocaleString(), open: () => setN(x.n) }))} />
    {n && <NationInfo n={n} onClose={() => setN('')} />}</Panel>;
}
function Leagues() {
  const g = useGame(), l = leagueTable(g), [id, setId] = useState<LgId | ''>('');
  return <Panel title="리그 랭킹" extra={<span className="sub small">{g.rank!.lg.at(-1)!.y} 시즌 평가</span>} flush>
    <p className="wr-note sub small">해마다 11월 1일에 {Object.entries(LG_W).map(([k, w]) => `${LG_PART[k as keyof typeof LG_W]} ${w * 100}%`).join(', ')}로 다시 평가합니다. 국가 랭킹과는 따로 계산합니다.</p>
    <Table head={['리그', '경쟁력']} rows={l.map((x) => ({ key: x.id, rank: x.rank, up: x.up, me: x.id === 'KPB', name: <><LgMark id={x.id} /><span className="wr-lg"><b>{lgName(x.id)}</b><Nation n={lgCountry(x.id)} /></span></>, v: x.v[0].toFixed(1), open: () => setId(x.id) }))} />
    {id && <LeagueInfo id={id} onClose={() => setId('')} />}</Panel>;
}
interface R { key: string; rank: number; up: number; me: boolean; name: React.ReactNode; v: string; open: () => void }
const Table = ({ head, rows }: { head: [string, string]; rows: R[] }) => <ol className="wr" aria-label={head[0]}>
  <li className="wr-head sub small" aria-hidden="true"><span>순위</span><span>{head[0]}</span><span>{head[1]}</span><span>변동</span></li>
  {rows.map((x) => <li key={x.key}><button type="button" data-top={x.rank <= 3 ? x.rank : undefined} data-me={x.me} onClick={x.open}><span className="wr-no num" aria-label={`${x.rank}위`}>{x.rank}</span><span className="wr-name">{x.name}</span><b className="num">{x.v}</b><Move up={x.up} /></button></li>)}</ol>;

/** 순위 흐름. 위로 갈수록 높은 순위 */
function Line({ pts, name }: { pts: { k: string; rank: number; v: string }[]; name: string }) {
  const [at, setAt] = useState(pts.length - 1); if (pts.length < 2) return <p className="sub small">다음 발표부터 순위 변화가 그려집니다.</p>;
  const lo = Math.min(...pts.map((p) => p.rank)), hi = Math.max(...pts.map((p) => p.rank)), W = 520, H = 130, x = (i: number) => 26 + (i * (W - 46)) / (pts.length - 1), y = (r: number) => (hi === lo ? H / 2 : 18 + ((r - lo) * (H - 40)) / (hi - lo)), c = pts[at] ?? pts.at(-1)!;
  return <figure className="wr-line"><figcaption className="small"><b>{c.k}</b> {c.rank}위, {c.v}</figcaption><svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${name} 순위 변화`}>
    {[...new Set([lo, hi])].map((r) => <g key={r}><line x1="26" x2={W - 20} y1={y(r)} y2={y(r)} stroke="var(--line)" /><text x="0" y={y(r) + 4} fontSize="12" fill="var(--sub)">{r}위</text></g>)}
    <polyline points={pts.map((p, i) => `${x(i)},${y(p.rank)}`).join(' ')} fill="none" stroke="var(--gold)" strokeWidth="2" strokeLinejoin="round" />
    {pts.map((p, i) => <g key={i} onPointerEnter={() => setAt(i)} onClick={() => setAt(i)}><rect x={x(i) - 14} y="0" width="28" height={H} fill="transparent" /><circle cx={x(i)} cy={y(p.rank)} r={i === at ? 6 : 4} fill="var(--gold)" stroke="var(--panel)" strokeWidth="2" /></g>)}</svg></figure>;
}
const Past = ({ rows, head }: { rows: [string, string, string][]; head: [string, string, string] }) => <div className="scroll"><table><thead><tr><th>{head[0]}</th><th className="r">{head[1]}</th><th className="r">{head[2]}</th></tr></thead><tbody>{rows.map((r, i) => <tr key={i}><td>{r[0]}</td><td className="r num">{r[1]}</td><td className="r num">{r[2]}</td></tr>)}</tbody></table></div>;
function NationInfo({ n, onClose }: { n: string; onClose: () => void }) {
  const g = useGame(), past = nationPast(g, n), now = nationTable(g).find((x) => x.n === n)!, first = past[0], cups = (g.intl ?? []).filter((t) => t.win && t.groups.flat().includes(n)).slice(0, 6), wins = (g.intl ?? []).filter((t) => t.win === n).length;
  return <Modal label={`${n} 세계 랭킹`} onClose={onClose} narrow><div className="dhead"><h2 className="grow who1"><Flag n={n} w={42} />{n}</h2><button type="button" className="btn" onClick={onClose}>닫기</button></div><div className="dbody wr-info">
    <dl className="scene-kv"><div><dt>순위</dt><dd>{now.rank}위 <Move up={now.up} /></dd></div><div><dt>랭킹 포인트</dt><dd className="num">{now.pts.toLocaleString()}</dd></div><div><dt>시작 순위</dt><dd>{first.rank}위</dd></div><div><dt>게임 안 우승</dt><dd>{wins}회</dd></div></dl>
    <h3>순위 변화</h3><Line name={n} pts={past.map((x) => ({ k: x.t, rank: x.rank, v: `${x.pts.toLocaleString()}점` }))} />
    <Past head={['발표', '순위', '포인트']} rows={[...past].reverse().slice(0, 12).map((x) => [`${x.d.slice(0, 7).replace('-', '.')} ${x.t}`, `${x.rank}`, x.pts.toLocaleString()])} />
    {!!cups.length && <><h3>최근 국제대회</h3><ul className="wr-cups">{cups.map((t) => <li key={`${t.y}${t.k ?? ''}`}><span>{t.y}년 {CUP(t.k)}</span><b>{n === KR ? krResult(t) : t.win === n ? '우승' : t.lose === n ? '준우승' : '참가'}</b></li>)}</ul></>}
  </div></Modal>;
}
const CUP = (k?: string) => CUPS.find((c) => c.k === k)?.name ?? '';
function LeagueInfo({ id, onClose }: { id: LgId; onClose: () => void }) {
  const g = useGame(), past = leaguePast(g, id), now = leagueTable(g).find((x) => x.id === id)!, h = heatOf(g, id), [, ovr, deep, comp, move] = now.v, pay = id === 'KPB' || id === 'AMB' || id === 'JPL' || id === 'TWL';
  return <Modal label={`${lgName(id)} 리그 랭킹`} onClose={onClose} narrow><div className="dhead"><h2 className="grow who1"><LgMark id={id} w={44} /><span>{lgName(id)}<div className="sub small">{lgFull(id)}, {lgCountry(id)}</div></span></h2><button type="button" className="btn" onClick={onClose}>닫기</button></div><div className="dbody wr-info">
    <dl className="scene-kv"><div><dt>순위</dt><dd>{now.rank}위 <Move up={now.up} /></dd></div><div><dt>경쟁력 점수</dt><dd className="num">{now.v[0].toFixed(1)}</dd></div></dl>
    <h3>평가 항목</h3><dl className="wr-parts">{([['ovr', ovr, (ovr - 32) * 2, ''], ['deep', deep, (deep - 32) * 2, '상위 3분의 1의 평균'], ['comp', comp, comp, '승률이 고른 정도'], ['move', move, move, '상위 리그로 보낸 선수']] as const).map(([k, v, w, t]) => <div key={k}><dt>{LG_PART[k]} <span className="sub small">{t}</span></dt><dd><i style={{ width: `${Math.max(2, Math.min(100, w))}%` }} /><b className="num">{v}</b></dd></div>)}</dl>
    {pay && <p className="small sub">첫 평가보다 {h ? <b className={h > 0 ? 'good' : 'bad'}>{h > 0 ? '+' : ''}{h.toFixed(1)}점</b> : '달라지지 않았습니다'}{h ? `이라 이 리그의 시세가 ${Math.abs(h / 2).toFixed(1)}% ${h > 0 ? '높습니다' : '낮습니다'}` : ''}. 리그 경쟁력은 몸값과 해외 구단의 관심도에 조금씩 반영됩니다.</p>}
    <h3>순위 변화</h3><Line name={lgName(id)} pts={past.map((x) => ({ k: `${x.y} 시즌`, rank: x.rank, v: `${x.v[0].toFixed(1)}점` }))} />
    <Past head={['시즌', '순위', '경쟁력']} rows={[...past].reverse().map((x) => [`${x.y}`, `${x.rank}`, x.v[0].toFixed(1)])} />
  </div></Modal>;
}
