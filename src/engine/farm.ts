/**
 * 하부리그의 순위. 저장하지 않고 볼 때마다 게임 코드와 연도로 계산하므로 세이브 크기와 날짜 진행 속도에 영향이 없다.
 * 같은 게임에서는 언제 계산해도 결과가 같고, 게임의 난수 상태는 바꾸지 않는다.
 */
import type { FutRecord, GameState } from './types';
import { circle, sortTable, type Row } from './abroad';
import { FARM, FARM_CLUBS, FARMS, farmGroups, farmTitle, farmWhen, single, type FarmId } from './data/farm';
import { teamName } from './data/teams';
import { runs } from './futures';
import { addDays, addNews, clamp, diffDays, hash01, josa } from './util';

/** 우승 팀이 정해지는 날 */
export const FARM_END = '09-25';
type Score = [string, string, number, number];
interface Season { rec: Record<string, FutRecord>; last: Score[]; day: string | null; at: number }
const empty = (): FutRecord => ({ w: 0, l: 0, t: 0, rs: 0, ra: 0, streak: 0 });
const cache = new Map<string, Season>();
const power = (id: string, club: string, parent: string | undefined, y: number) => (hash01(`${id}${club}${y}`) - 0.5) * 9 + (hash01(`${id}${club}base`) - 0.5) * 3 + (parent ? (hash01(`${id}${parent}farm`) - 0.5) * 3 : -1);
const powers = (id: string, k: FarmId, y: number) => Object.fromEntries(FARM_CLUBS.filter((c) => c.level === k).map((c) => [c.id, power(id, c.id, c.parent, y)]));
/** 개막일부터 day일째까지 치른 경기를 더한 결과 */
function season(id: string, k: FarmId, y: number, day: number): Season {
  const key = `${id}${k}${y}`, ids = farmGroups(k).flatMap((g) => g.ids), games = FARM[k].games, { open, days: DAYS } = farmWhen(k), end = Math.min(DAYS, day + 1);
  let c = cache.get(key);
  if (!c || c.at > end) { if (cache.size > 24) cache.clear(); c = { rec: Object.fromEntries(ids.map((x) => [x, empty()])), last: [], day: null, at: 0 }; cache.set(key, c); }
  if (c.at >= end) return c;
  const pw = powers(id, k, y), no = (d: number) => Math.floor((d * games) / DAYS), round = ids.length - 1;
  for (; c.at < end; c.at++) {
    if (no(c.at + 1) === no(c.at)) continue;
    const step = Math.floor(no(c.at) / 3), turn = Math.floor(step / round) % 2, d = addDays(`${y}-${open}`, c.at);
    c.last = circle(ids, step % round).map(([a, b]) => { const [h, v] = turn ? [b, a] : [a, b]; return play(c!.rec, `${id}${d}${h}`, h, v, pw[h] - pw[v], single(k)); }); c.day = d;
  }
  return c;
}
function play(rec: Record<string, FutRecord>, seed: string, h: string, a: string, gap: number, tie: boolean): Score {
  const mu = tie ? 4 : 5; let hs = runs(clamp(mu * 1.03 * Math.exp(gap / 60), 1.5, 12), hash01(`${seed}h`)), as = runs(clamp(mu * Math.exp(-gap / 60), 1.5, 12), hash01(`${seed}a`));
  if (hs === as && (!tie || hash01(`${seed}t`) > 0.4)) { if (hash01(`${seed}x`) < 0.53) hs++; else as++; }
  const H = rec[h], A = rec[a]; H.rs += hs; H.ra += as; A.rs += as; A.ra += hs;
  if (hs === as) { H.t++; A.t++; } else { const [w, l] = hs > as ? [H, A] : [A, H]; w.w++; w.streak = Math.max(0, w.streak) + 1; l.l++; l.streak = Math.min(0, l.streak) - 1; }
  return [h, a, hs, as];
}
const dayNo = (s: Pick<GameState, 'date' | 'year'>, k: FarmId) => diffDays(`${s.year}-${farmWhen(k).open}`, s.date);
export function farmTable(s: Pick<GameState, 'id' | 'year' | 'date'>, k: FarmId, ids: string[]): Row[] {
  const rec = dayNo(s, k) < 0 ? {} : season(s.id, k, s.year, dayNo(s, k)).rec;
  return sortTable(ids.map((id) => ({ id, ...(rec[id] ?? empty()) })));
}
/** 가장 최근 경기일의 결과 */
export const farmDay = (s: Pick<GameState, 'id' | 'year' | 'date'>, k: FarmId) => { if (dayNo(s, k) < 0) return null; const c = season(s.id, k, s.year, dayNo(s, k)); return c.day ? { d: c.day, g: c.last } : null; };
/** 그해 우승 팀. 미국은 두 묶음의 1위끼리, 일본과 대만은 승률 1위와 2위가 5전 3승제로 겨룬다 */
export function farmChamp(id: string, y: number, k: FarmId): { id: string; lose: string; w: number; l: number; g: [number, number] } {
  const { rec } = season(id, k, y, farmWhen(k).days), G = farmGroups(k), of = (ids: string[]) => sortTable(ids.map((x) => ({ id: x, ...rec[x] })));
  const [a, b] = single(k) ? of(G.flatMap((g) => g.ids)) : [...new Set(G.map((g) => g.union))].map((u) => of(G.filter((g) => g.union === u).flatMap((g) => g.ids))[0]);
  let x = 0, z = 0; while (x < 3 && z < 3) if (hash01(`${id}${y}${k}final${x + z}`) < clamp(0.5 + (a.pct - b.pct) * 0.8, 0.35, 0.65)) x++; else z++;
  const [w, l] = x === 3 ? [a, b] : [b, a];
  return { id: w.id, lose: l.id, w: w.w, l: w.l, g: [3, Math.min(x, z)] };
}
/** 지난 우승. 커리어를 시작한 해부터 보여 준다 */
export function farmPast(s: Pick<GameState, 'id' | 'year' | 'date' | 'startDate'>, k: FarmId) {
  const last = s.date.slice(5) >= FARM_END ? s.year : s.year - 1, l = [];
  for (let y = last; y >= Math.max(Number(s.startDate.slice(0, 4)), last - 9); y--) l.push({ y, ...farmChamp(s.id, y, k) });
  return l;
}
/** 9월 25일: 모든 하부리그의 우승을 한 번에 알린다 */
export function farmNews(s: GameState) {
  if (s.date.slice(5) < FARM_END || s.done[`farm:${s.year}`]) return;
  s.done[`farm:${s.year}`] = true;
  const l = FARMS.map((k) => ({ k, ...farmChamp(s.id, s.year, k) })), jp = l.find((x) => x.k === 'JDL')!;
  addNews(s, '리그', `해외 하부리그 우승 팀 확정, ${farmTitle('AAA')}는 ${teamName(l[0].id)}`, l.map((x) => `${farmTitle(x.k)} ${teamName(x.id)}(${x.w}승 ${x.l}패)`).join(', ') + `. ${josa(teamName(jp.id), '은/는')} 결승에서 ${josa(teamName(jp.lose), '을/를')} ${jp.g[0]}승 ${jp.g[1]}패로 꺾었다.`);
}
