import { expect, test } from 'vitest';
import { advance } from '../src/engine/advance';
import { abroadPairs, abroadStandings, entrants, GAMES, playAbroad } from '../src/engine/abroad';
import { GROUPS, isMajor, leagueOf, MAJORS, OVERSEAS_CLUBS } from '../src/engine/data/overseas';
import { scouting } from '../src/engine/interest';
import { isNative } from '../src/engine/foreign';
import { newGame } from '../src/engine/newGame';
import { fromJson, toJson } from '../src/save/db';
import type { GameState } from '../src/engine/types';

const make = (seed = 5) => newGame({ agentName: 'A', agentAge: 30, agencyName: 'B', difficulty: 'normal', slot: 1, seed });
const run = (s: GameState, date: string) => { s.date = date; playAbroad(s); return s; };

test('미국 30개, 일본 12개 구단이 지구와 리그에 한 번씩 들어 있고 이름이 겹치지 않는다', () => {
  for (const [l, n] of [['AMB', 30], ['JPL', 12]] as const) {
    const list = OVERSEAS_CLUBS.filter((c) => c.league === l);
    expect(list).toHaveLength(n); expect(GROUPS[l].flatMap((g) => g.ids).sort()).toEqual(list.map((c) => c.id).sort());
  }
  for (const k of ['name', 'short', 'id'] as const) expect(new Set(OVERSEAS_CLUBS.map((c) => c[k])).size).toBe(OVERSEAS_CLUBS.length);
  for (const c of OVERSEAS_CLUBS) expect(c.color).toMatch(/^#[0-9a-f]{6}$/);
});
test.each([1, 2, 3, 4, 5, 6])('시즌이 끝나면 모든 팀이 정해진 경기 수를 채우고 승패가 맞는다 (%i)', (i) => {
  const s = run(Object.assign(make(), { id: `league${i}` }), '2027-10-01'), rng = s.rng;
  for (const l of MAJORS) {
    const t = abroadStandings(s, GROUPS[l].flatMap((g) => g.ids));
    expect(t.every((x) => x.w + x.l + x.t === GAMES[l])).toBe(true);
    expect(t.reduce((n, x) => n + x.w - x.l, 0)).toBe(0); expect(t.reduce((n, x) => n + x.rs - x.ra, 0)).toBe(0);
    if (l === 'AMB') expect(t.every((x) => !x.t)).toBe(true);
    expect(t[0].pct).toBeGreaterThan(0.52); expect(t[0].pct).toBeLessThan(0.74); expect(t.at(-1)!.pct).toBeGreaterThan(0.27);
    const home: Record<string, number> = {};
    for (let k = 0; k < GAMES[l]; k++) { const p = abroadPairs(l, k); expect(new Set(p.flat()).size).toBe(t.length); for (const [h] of p) home[h] = (home[h] ?? 0) + 1; }
    for (const id in home) expect(Math.abs(home[id] - GAMES[l] / 2)).toBeLessThan(GAMES[l] * 0.13);
  }
  expect(s.osLog).toBeUndefined(); expect(s.rng).toBe(rng); expect(s.os!.days.length).toBeLessThanOrEqual(7);
});
test('날마다 진행해도, 나중에 한꺼번에 따라잡아도 순위가 같다', () => {
  const a = make(), b = structuredClone(a);
  for (let d = 27; d <= 31; d++) run(a, `2027-03-${d}`);
  run(b, '2027-03-31'); expect(a.os).toEqual(b.os);
  run(a, '2027-03-31'); expect(a.os).toEqual(b.os);
});
test('우승은 가을 야구 진출 팀 가운데 한 해에 한 번만 정해진다', () => {
  const s = run(make(8), '2027-10-27'); expect(s.osLog).toBeUndefined();
  run(s, '2027-10-28'); run(s, '2027-10-29'); expect(s.osLog).toHaveLength(1);
  for (const l of MAJORS) { const w = s.osLog![0].win[l], all = [...new Set(GROUPS[l].map((g) => g.union))].flatMap((u) => entrants(s, l, u)); expect(all).toContain(w.id); expect(all).toContain(w.lose); expect(w.id).not.toBe(w.lose); expect(w.g[0]).toBe(4); expect(all).toHaveLength(l === 'AMB' ? 8 : 6); }
  expect(s.news.filter((n) => / 우승$/.test(n.title) && n.date >= '2027-10-28')).toHaveLength(2);
  expect(fromJson(toJson(s), 1).osLog).toEqual(s.osLog);
});
test('선수마다 미국 8곳, 일본 6곳만 지켜보고 지금 소속 구단은 늘 포함한다', () => {
  const s = make();
  for (const p of Object.values(s.players).slice(0, 60)) for (const [l, n] of [['AMB', 8], ['JPL', 6]] as const) expect(OVERSEAS_CLUBS.filter((c) => c.league === l && scouting({ id: p.id }, c.id))).toHaveLength(n);
  for (const c of OVERSEAS_CLUBS) expect(scouting({ id: 'x', overseas: c.id }, c.id)).toBe(true);
});
test('예전 저장: 닫은 리그의 현지 선수는 빠지고, 우리 선수는 남은 계약까지 그대로 뛴다', () => {
  const s = make(), nat = Object.values(s.players).filter(isNative), [a, b] = nat, kr = Object.values(s.players).find((p) => p.status === '프로' && p.nationality === '대한민국' && p.contract)!;
  a.overseas = 'TWL-TP'; a.contract!.teamId = 'TWL-TP';
  Object.assign(b, { overseas: 'MXL-MX', agencyId: 'me', agent: { fee: 5, end: '2030-12-31' } }); b.contract!.teamId = 'MXL-MX';
  Object.assign(kr, { status: '해외', overseas: 'AUL-SY', homeTeam: kr.teamId, teamId: null, agencyId: 'me', agent: { fee: 5, end: '2030-12-31' } }); Object.assign(kr.contract!, { type: '해외', teamId: 'AUL-SY', endYear: 2027 });
  for (const x of s.world!.stars) x.club = `${x.league}-${x.league === 'AMB' ? 'NY' : 'TK'}`;
  const g = fromJson(toJson(s), 1);
  expect(g.players[a.id]).toBeUndefined(); expect(g.players[b.id].overseas).toBe('MXL-MX'); expect(g.players[kr.id].overseas).toBe('AUL-SY');
  expect(new Set(g.world!.stars.map((x) => x.club)).size).toBeGreaterThan(36);
  expect(g.world!.stars.map((x) => [x.id, x.ovr, x.agencyId])).toEqual(s.world!.stars.map((x) => [x.id, x.ovr, x.agencyId]));
  g.date = '2027-11-07'; advance(g, 'day');
  expect(g.players[kr.id].status).toBe('무소속'); expect(Object.values(g.players).every((p) => p.agencyId === 'me' || p.status !== '해외' || isMajor(leagueOf(p.overseas)?.id))).toBe(true);
});
