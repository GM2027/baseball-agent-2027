/** 퓨처스리그: 대진, 순위 집계, 시즌이 바뀔 때의 초기화 */
import { expect, test } from 'vitest';
import { newGame } from '../src/engine/newGame';
import { emptyBat, emptyPit } from '../src/engine/stats';
import { DIVISIONS, endFutures, futHonors, futPairs, futStandings, playFutures } from '../src/engine/futures';
import { openingDay } from '../src/engine/season';
import { rollover } from '../src/engine/offseason';
import { fromJson, toJson } from '../src/save/db';
import { addDays } from '../src/engine/util';

const make = (seed: number) => ({ ...newGame({ agentName: '김하늘', agentAge: 30, agencyName: '테스트', difficulty: 'normal', slot: 1, seed }), id: `g${seed}` });
const season = (s: ReturnType<typeof make>) => { const o = openingDay(s); for (let i = 0; i < 185; i++) { s.date = addDays(o, i); playFutures(s, o); } };

test('대진: 12팀이 하루에 한 경기씩, 같은 리그 상대와 더 자주 만난다', () => {
  const all = Object.values(DIVISIONS).flat(); expect(new Set(all).size).toBe(12); expect([DIVISIONS.북부.includes('SM'), DIVISIONS.남부.includes('UL')]).toEqual([true, true]);
  const met: Record<string, number> = {};
  for (let k = 0; k < 36; k++) { const d = futPairs(k); expect([...d.flat()].sort()).toEqual([...all].sort()); for (const [a, b] of d) met[[a, b].sort().join()] = (met[[a, b].sort().join()] ?? 0) + 1; }
  expect(met[['SD', 'SM'].sort().join()]).toBe(6); expect(met[['SD', 'UL'].sort().join()]).toBe(1);
});

test('한 시즌: 승패와 득실이 맞고, 선수 기록과 난수 상태는 그대로다', () => {
  for (const seed of [3, 4, 5]) {
    const s = make(seed), rng = s.rng, before = JSON.stringify(s.players), teams = JSON.stringify(s.teams);
    season(s); expect([s.rng, JSON.stringify(s.players), JSON.stringify(s.teams)]).toEqual([rng, before, teams]);
    const l = [...futStandings(s, '북부'), ...futStandings(s, '남부')], sum = (f: (t: (typeof l)[number]) => number) => l.reduce((n, t) => n + f(t), 0);
    expect(l).toHaveLength(12); expect([sum((t) => t.w - t.l), sum((t) => t.rs - t.ra)]).toEqual([0, 0]);
    for (const t of l) { const n = t.w + t.l + t.t; expect(n).toBeGreaterThan(105); expect(n).toBeLessThan(133); expect(t.pct).toBeGreaterThan(0.2); expect(t.pct).toBeLessThan(0.8); expect(t.rs / n).toBeGreaterThan(3); expect(t.rs / n).toBeLessThan(8); }
    for (const x of ['북부', '남부'] as const) { const r = futStandings(s, x); expect(r.map((t) => t.rank)).toEqual([1, 2, 3, 4, 5, 6]); expect(r.every((t, i) => !i || t.pct <= r[i - 1].pct)).toBe(true); }
    expect(fromJson(toJson(s), 1).fut).toEqual(s.fut);
    const pros = Object.values(s.players).filter((p) => p.status === '프로' && p.teamId), hit = pros.find((p) => p.pos === 'SS')!, sp = pros.find((p) => p.pos === 'SP')!;
    hit.minorBat = { ...emptyBat(), pa: 300, ab: 270, h: 100, hr: 21 }; sp.minorPit = { ...emptyPit(), outs: 300, er: 20, so: 111 };
    const awards = hit.awards.length, first = futStandings(s, '남부')[0].id;
    endFutures(s); expect(s.news[0].title).toContain('퓨처스리그'); endFutures(s);
    expect(s.futLog).toHaveLength(1); expect(s.futLog![0].win![1].id).toBe(first);
    expect(futHonors(s, hit.id).map((x) => x.k)).toEqual(['타격왕', '홈런왕']); expect(futHonors(s, sp.id).map((x) => x.k)).toEqual(['평균자책점왕', '탈삼진왕']);
    expect(hit.awards.length).toBe(awards); expect(fromJson(toJson(s), 1).futLog).toEqual(s.futLog);
  }
});

test('강한 2군이 더 많이 이긴다', () => {
  const s = make(8); for (const p of Object.values(s.players)) if (p.teamId === 'BT' && p.squad === '2군') p.ovr += 12;
  season(s); expect(futStandings(s, '남부')[0].id).toBe('BT');
  rollover(s); expect(s.fut).toBeUndefined(); expect(futStandings(s, '남부').every((t) => t.w + t.l === 0)).toBe(true);
});
