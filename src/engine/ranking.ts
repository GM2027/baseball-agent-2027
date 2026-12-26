/**
 * 세계 야구 랭킹. 국가 랭킹은 국제대회가 끝날 때, 리그 랭킹은 11월 1일 시즌 결산 때만 바뀐다.
 * 국가는 대회 성적으로만, 리그는 선수와 순위표로만 평가하며 서로의 점수를 쓰지 않는다. 난수를 쓰지 않는다.
 */
import type { CupKey, GameState, Intl } from './types';
import { CUP_POINTS, LG_IDS, LG_W, NATIONS, SEED, SEED_DATE, type LgId } from './data/ranking';
import { FARM, FARM_FULL, farmGroups, FARMS, farmTitle, type FarmId } from './data/farm';
import { FULL_NAME, GROUPS, isOpen, LEAGUES, leagueOf } from './data/overseas';
import { HOME } from './data/teams';
import { abroadStandings } from './abroad';
import { farmTable } from './farm';
import { futStandings } from './futures';
import { cupDef, isGroup } from './data/cupdef';
import { intlTable } from './intl';
import { standings } from './season';
import { addNews, clamp } from './util';

/* ---------- 국가 ---------- */
export interface NationRow { n: string; pts: number; rank: number; /** 직전 발표보다 오른 계단 수 */ up: number }
const order = (pts: number[]) => { const l = NATIONS.map((n, i) => ({ n, i, p: pts[i] })).sort((a, b) => b.p - a.p || a.i - b.i), r: number[] = []; l.forEach((x, k) => { r[x.i] = k + 1; }); return r; };
export function nationTable(s: GameState): NationRow[] {
  const log = s.rank!.log, now = log.at(-1)!, r = order(now.p), was = log.length > 1 ? order(log.at(-2)!.p) : r;
  return NATIONS.map((n, i) => ({ n, pts: now.p[i], rank: r[i], up: was[i] - r[i] })).sort((a, b) => a.rank - b.rank);
}
/** 한 나라의 순위 기록: 발표일, 까닭, 점수, 순위 */
export function nationPast(s: GameState, n: string) { const i = NATIONS.indexOf(n); return s.rank!.log.map((x) => ({ d: x.d, t: x.t, pts: x.p[i], rank: order(x.p)[i] })); }
/** 등수에 따른 점수. 위로 갈수록 차이가 크다 */
export function placePoints(k: CupKey | undefined, place: number, n: number): number {
  const [top, last] = CUP_POINTS[k ?? 'wd']; if (place === 1) return Math.round(top * 1.15);
  return Math.round(last + (top - last) * ((n - place) / (n - 1)) ** 1.5);
}
/** 대회의 최종 등수. 같은 단계에서 떨어진 나라는 조별리그 성적으로 가린다 */
export function placesOf(t: Intl): string[] {
  const rows = t.groups.flatMap((_, k) => intlTable(t, k).map((x, i) => ({ ...x, i }))), byRec = (a: (typeof rows)[number], b: (typeof rows)[number]) => a.i - b.i || b.w - a.w || b.rs - b.ra - (a.rs - a.ra) || b.rs - a.rs;
  const top = [t.win!, t.lose!], third = t.games.find((g) => g.r === 5); if (third) top.push(...(third.as > third.bs ? [third.a, third.b] : [third.b, third.a]));
  const at = (r: number) => t.games.filter((g) => g.r === r).flatMap((g) => [g.a, g.b]), semi = at(3), qf = at(6), rest = rows.filter((x) => !top.includes(x.n)).sort((a, b) => Number(semi.includes(b.n)) - Number(semi.includes(a.n)) || Number(qf.includes(b.n)) - Number(qf.includes(a.n)) || byRec(a, b));
  return [...top, ...rest.map((x) => x.n)];
}
/** 끝난 대회를 점수에 넣는다. 같은 대회의 지난 성적은 빼고 새 성적으로 바꾼다 */
export function rankCup(s: GameState, t: Intl, day = s.date) {
  const R = (s.rank ??= seed()), key = t.k ?? 'wd', list = placesOf(t), was = (R.slot[key] ??= firstSlot(t)), p = [...R.log.at(-1)!.p], next: Record<string, number> = {};
  list.forEach((n, i) => { const at = NATIONS.indexOf(n); if (at < 0) return; next[n] = placePoints(t.k, i + 1, list.length); p[at] = Math.max(10, p[at] + next[n] - (was[n] ?? 0)); });
  R.slot[key] = { ...was, ...next };
  R.log.push({ d: day, t: `${t.y} ${cupDef(t).name}`, p }); if (R.log.length > 30) R.log.splice(1, 1);
}
/** 첫 대회 전에는 랭킹 순서대로 받았을 점수가 이미 들어 있다고 본다. 그보다 잘하면 오르고 못하면 내린다 */
function firstSlot(t: Intl): Record<string, number> {
  const l = t.groups.flat().filter((n) => NATIONS.includes(n)).sort((a, b) => NATIONS.indexOf(a) - NATIONS.indexOf(b));
  return Object.fromEntries(l.map((n, i) => [n, placePoints(t.k, i + 1, t.groups.flat().length)]));
}
const seed = (): NonNullable<GameState['rank']> => ({ slot: {}, log: [{ d: SEED_DATE, t: 'WBSC 공식 랭킹', p: SEED.map(([, p]) => p) }], lg: [] });

/* ---------- 리그 ---------- */
/** [종합 점수, 평균 OVR, 선수층, 경쟁력, 이적 성과] */
export type LgScore = [number, number, number, number, number];
const mean = (l: number[]) => l.reduce((a, b) => a + b, 0) / Math.max(1, l.length), r1 = (v: number) => Math.round(v * 10) / 10;
const topThird = (l: number[]) => mean([...l].sort((a, b) => b - a).slice(0, Math.max(1, Math.ceil(l.length / 3))));
/** 승률이 고를수록 높다 */
function parity(t: { w: number; l: number }[]): number {
  const p = t.filter((x) => x.w + x.l > 20).map((x) => x.w / (x.w + x.l)); if (p.length < 3) return 70;
  const m = mean(p); return clamp(100 - Math.sqrt(mean(p.map((v) => (v - m) ** 2))) * 350, 20, 100);
}
/** 다른 리그로 보낸 선수. 미국 1군 6점, 일본 1군 4점, 국내 1군 3점, 하부리그 1점 */
const sent = (s: GameState, from: string, home: string) => Object.values(s.players).filter((p) => p.nationality === from).reduce((n, p) => { const L = p.status === '해외' ? leagueOf(p.overseas)?.id : p.status === '프로' ? 'KPB' : undefined; return !L || L === home ? n : n + (p.minor?.at ? 1 : L === 'AMB' ? 6 : L === 'JPL' ? 4 : L === 'KPB' ? 3 : 1); }, 0);
const MOVE: Record<LgId, number> = { AMB: 92, JPL: 66, KPB: 34, TWL: 18, AAA: 46, AA: 34, HA: 26, SA: 20, RK: 14, JDL: 24, FUT: 18, TDL: 10 };
function scoreOf(s: GameState, id: LgId): LgScore {
  const all = Object.values(s.players), farm = FARMS.includes(id as FarmId) ? (id as FarmId) : null;
  let men: number[], level: number, w: number, table: { w: number; l: number }[], move = MOVE[id];
  if (id === 'KPB' || id === 'FUT') {
    // 국내 리그는 선수단 전체가 있으므로 실제 능력치만 쓴다
    men = all.filter((p) => p.status === '프로' && (p.squad === '1군') === (id === 'KPB') && !p.duty?.until).map((p) => p.ovr); level = mean(men); w = 1;
    table = id === 'KPB' ? standings(s) : (['북부', '남부'] as const).flatMap((x) => futStandings(s, x));
    if (id === 'KPB') move += Math.min(40, sent(s, '대한민국', 'KPB'));
  } else if (farm) {
    men = all.filter((p) => p.status === '해외' && p.minor?.at === farm).map((p) => p.ovr); level = FARM[farm].level; w = Math.min(0.3, men.length * 0.02);
    table = farmGroups(farm).flatMap((g) => farmTable(s, farm, g.ids));
  } else {
    // 해외 1군은 게임에 있는 선수와 리그의 기본 수준을 섞는다. 대만은 선수단이 모두 있어 실제 능력치를 더 믿는다
    const k = id as 'AMB' | 'JPL' | 'TWL'; men = all.filter((p) => p.status === '해외' && leagueOf(p.overseas)?.id === k && !p.minor?.at).map((p) => p.ovr); level = LEAGUES[k].level; w = !men.length ? 0 : k === 'TWL' ? 0.8 : 0.3;
    table = GROUPS[k].flatMap((g) => abroadStandings(s, g.ids));
    if (k !== 'AMB') move += Math.min(30, sent(s, LEAGUES[k].country, k) * (k === 'JPL' ? 0.6 : 1));
  }
  const ovr = level * (1 - w) + mean(men) * w, deep = (level + 6) * (1 - w) + topThird(men.length ? men : [level + 6]) * w, comp = parity(table), scale = (v: number) => clamp((v - 32) * 2, 0, 100);
  return [r1(scale(ovr) * LG_W.ovr + scale(deep) * LG_W.deep + comp * LG_W.comp + Math.min(100, move) * LG_W.move), r1(ovr), r1(deep), Math.round(comp), Math.round(Math.min(100, move))];
}
const measure = (s: GameState) => Object.fromEntries(LG_IDS.map((id) => [id, scoreOf(s, id)])) as Record<string, LgScore>;
export const lgName = (id: LgId) => (id === 'KPB' || id === 'FUT' ? HOME[id] : isOpen(id) ? LEAGUES[id].name : farmTitle(id as FarmId));
export const lgFull = (id: LgId) => (id === 'KPB' ? '국내 1군' : id === 'FUT' ? '국내 2군' : isOpen(id) ? FULL_NAME[id] : FARM_FULL[id === 'JDL' || id === 'TDL' ? id : 'APDL']);
export const lgCountry = (id: LgId) => (id === 'KPB' || id === 'FUT' ? '대한민국' : isOpen(id) ? LEAGUES[id].country : LEAGUES[FARM[id as FarmId].of].country);
export interface LgRow { id: LgId; v: LgScore; rank: number; up: number }
export function leagueTable(s: GameState, at = s.rank!.lg.length - 1): LgRow[] {
  const sort = (v: Record<string, LgScore>) => [...LG_IDS].filter((id) => v[id]).sort((a, b) => v[b][0] - v[a][0]), l = s.rank!.lg, now = l[at].v, a = sort(now), b = at > 0 ? sort(l[at - 1].v) : a;
  return a.map((id, i) => ({ id, v: now[id], rank: i + 1, up: b.includes(id) ? b.indexOf(id) - i : 0 }));
}
export const leaguePast = (s: GameState, id: LgId) => s.rank!.lg.map((x, i) => ({ y: x.y, v: x.v[id], rank: leagueTable(s, i).find((r) => r.id === id)?.rank ?? 0 })).filter((x) => x.v);
/** 11월 1일: 시즌이 끝난 뒤 리그 경쟁력을 다시 잰다 */
export function rankLeagues(s: GameState) {
  const l = s.rank!.lg; if (l.at(-1)?.y === s.year) return;
  l.push({ y: s.year, v: measure(s) }); if (l.length > 15) l.splice(1, 1);
  const t = leagueTable(s), k = t.find((x) => x.id === 'KPB')!, top = t.slice(0, 3).map((x) => `${x.rank}위 ${lgName(x.id)}`).join(', ');
  addNews(s, '리그', `${s.year} 세계 리그 랭킹, ${lgName('KPB')} ${k.rank}위`, `${top}. ${lgName('KPB')}의 경쟁력 점수는 ${k.v[0]}점${k.up ? `으로 지난해보다 ${Math.abs(k.up)}계단 ${k.up > 0 ? '올랐다' : '내려갔다'}` : '이다'}. 선수 평균 능력치, 선수층, 순위표, 해외 이적 성과를 함께 평가했다.`);
}
/** 새 게임과 랭킹이 없던 저장. 첫 평가를 기준으로 삼아 시장에는 아무 영향이 없다. 결과가 모두 남은 지난 대회는 차례로 반영한다 */
export function ensureRank(s: GameState) {
  if (s.rank) return;
  s.rank = seed();
  for (const t of [...(s.intl ?? [])].reverse()) if (t.win && t.y > s.year - 4 && t.games.filter((g) => isGroup(g.r)).length === t.groups.reduce((n, g) => n + (g.length * (g.length - 1)) / 2, 0)) rankCup(s, t, `${t.y}-${cupDef(t).days.at(-1)}`);
  s.rank.lg.push({ y: s.date.slice(5) >= '11-01' ? s.year : s.year - 1, v: measure(s) });
}
