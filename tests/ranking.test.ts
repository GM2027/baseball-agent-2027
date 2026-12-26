import { expect, test } from 'vitest';
import { NATIONS, SEED, LG_IDS } from '../src/engine/data/ranking';
import { heatGate, heatOf, heatPay } from '../src/engine/heat';
import { interestParts } from '../src/engine/interest';
import { CUPS, intlDay, KR } from '../src/engine/intl';
import { newGame } from '../src/engine/newGame';
import { ensureRank, leaguePast, leagueTable, nationPast, nationTable, placePoints, placesOf, rankLeagues } from '../src/engine/ranking';
import { leagueSalary, marketSalary } from '../src/engine/value';
import { LEAGUES } from '../src/engine/data/overseas';
import { fromJson, toJson } from '../src/save/db';
import { COUNTRIES } from '../src/ui/Flag';
import type { GameState } from '../src/engine/types';

const make = (seed = 5) => newGame({ agentName: 'A', agentAge: 30, agencyName: 'B', difficulty: 'normal', slot: 1, seed });
const cup = (s: GameState, k: string | undefined, y: number) => { const d = CUPS.find((c) => c.k === k)!; s.year = y; if (!k) for (const p of Object.values(s.players).filter((x) => x.status === '프로' && x.nationality === KR).sort((a, b) => b.ovr - a.ovr).slice(0, 28)) p.awards.push(`${y} 국가대표`); if (d.pick) { s.date = `${y}-${d.pick}`; intlDay(s); } for (const x of d.days) { s.date = `${y}-${x}`; intlDay(s); } return s.intl!.find((t) => t.y === y && t.k === d.k)!; };

test('국가 랭킹은 50개국의 공식 점수에서 시작하고 국기가 모두 있다', () => {
  const s = make(), l = nationTable(s); expect(l).toHaveLength(50); expect(l.slice(0, 5).map((x) => x.n)).toEqual(['일본', '대만', '베네수엘라', '미국', KR]); expect(l.every((x) => x.up === 0)).toBe(true);
  expect(new Set(NATIONS).size).toBe(50); expect(NATIONS.filter((n) => !COUNTRIES.includes(n))).toEqual([]); expect(l.map((x) => x.pts)).toEqual(SEED.map((x) => x[1]));
});
test('대회 성적만큼 점수가 바뀌고, 같은 대회는 가장 최근 성적만 센다', () => {
  for (const seed of [1, 2, 3]) {
    const s = make(seed), rng0 = SEED.map((x) => x[1]), t = cup(s, undefined, 2027), pl = placesOf(t); expect(new Set(pl).size).toBe(8); expect(pl.slice(0, 2)).toEqual([t.win, t.lose]);
    expect(s.rank!.log).toHaveLength(2); const now = s.rank!.log[1].p; NATIONS.forEach((n, i) => { if (!pl.includes(n)) expect(now[i]).toBe(rng0[i]); });
    const first = s.rank!.slot.wd, t2 = cup(s, undefined, 2028), q = placesOf(t2), at = NATIONS.indexOf(t2.win!); expect(s.rank!.log[2].p[at] - now[at]).toBe(placePoints(undefined, 1, 8) - first[t2.win!]); expect(s.rank!.slot.wd[t2.win!]).toBe(placePoints(undefined, 1, 8)); expect(q).toHaveLength(8);
    expect(nationPast(s, KR).at(-1)!.rank).toBe(nationTable(s).find((x) => x.n === KR)!.rank); expect(s.news.some((n) => n.body.includes('세계 랭킹에서 대한민국은'))).toBe(true);
  }
  expect(placePoints(undefined, 1, 8)).toBeGreaterThan(placePoints(undefined, 2, 8)); expect(placePoints(undefined, 8, 8)).toBe(60);
});
test('리그 랭킹은 미국, 일본, 국내, 대만 1군 순이고 첫 평가는 시장에 영향이 없다', () => {
  const s = make(), l = leagueTable(s), top = l.filter((x) => ['AMB', 'JPL', 'KPB', 'TWL'].includes(x.id)).map((x) => x.id); expect(l).toHaveLength(LG_IDS.length); expect(top).toEqual(['AMB', 'JPL', 'KPB', 'TWL']); expect(l[0].id).toBe('AMB');
  expect(heatOf(s, 'KPB')).toBe(0); const p = Object.values(s.players).find((x) => x.status === '프로' && x.nationality === KR && x.ovr >= 75)!, a = marketSalary(s, p), b = leagueSalary(s, p, LEAGUES.JPL);
  expect(interestParts(s, p, 'JPL-TK').some((x) => x.name === '리그 경쟁력')).toBe(false);
  s.year = 2028; const v = structuredClone(s.rank!.lg[0].v); v.KPB[0] += 6; v.JPL[0] -= 4; s.rank!.lg.push({ y: 2028, v }); s.year = 2027;
  expect(heatPay(s, 'KPB')).toBeCloseTo(1.03); expect(heatGate(s, 'JPL')).toBeCloseTo(4); expect(marketSalary(s, p)).toBeGreaterThanOrEqual(a); expect(marketSalary(s, p)).toBeLessThan(a * 1.06); expect(leagueSalary(s, p, LEAGUES.JPL)).toBeCloseTo(b * 0.98, 0);
  expect(interestParts(s, p, 'JPL-TK').find((x) => x.name === '리그 경쟁력')!.v).toBeCloseTo(4);
});
test('시즌마다 한 번만 다시 평가하고, 랭킹이 없던 저장은 다른 자료를 바꾸지 않고 채운다', () => {
  const s = make(); s.date = '2027-11-01'; rankLeagues(s); rankLeagues(s); expect(leaguePast(s, 'KPB').map((x) => x.y)).toEqual([2026, 2027]);
  const o = make(8); cup(o, undefined, 2027); const want = o.rank!.log.at(-1)!.p, rest = JSON.stringify({ ...o, rank: undefined }); delete o.rank; const g = fromJson(toJson(o), 1); expect(g.rank!.log.at(-1)!.p).toEqual(want); expect(JSON.stringify({ ...g, rank: undefined })).toBe(rest);
  const n = g.rank; ensureRank(g); expect(g.rank).toBe(n); expect(fromJson(toJson(g), 1).rank).toEqual(g.rank);
});
test('대만 선수의 시장 가치 보정은 랭킹이 없던 저장에서만 한 번 한다', () => {
  const s = make(9), p = Object.values(s.players).find((x) => x.nationality === '대만' && x.status === '해외' && x.mv?.length)!; expect(p).toBeTruthy();
  for (const m of p.mv!) m.v *= 4;
  const high = JSON.stringify(p.mv); expect(JSON.stringify(fromJson(toJson(s), 1).players[p.id].mv)).toBe(high);
  delete s.rank; const g = fromJson(toJson(s), 1); expect(g.players[p.id].mv!.at(-1)!.v).toBeLessThan(p.mv!.at(-1)!.v / 2);
  expect(JSON.stringify(fromJson(toJson(g), 1).players[p.id].mv)).toBe(JSON.stringify(g.players[p.id].mv));
});
