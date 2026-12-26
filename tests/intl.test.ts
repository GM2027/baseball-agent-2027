import { expect, test } from 'vitest';
import { newGame } from '../src/engine/newGame';
import { INTL_DAYS, intlDay, intlTable, KR, krResult, nationals, skipIntl } from '../src/engine/intl';
import { pickNational } from '../src/engine/legacy';
import { keyEvents } from '../src/engine/advance';
import { fromJson, toJson } from '../src/save/db';
import { COUNTRIES } from '../src/ui/Flag';
import { cupSound } from '../src/ui/sound';
import type { GameState } from '../src/engine/types';

const make = (seed = 5) => { const s = newGame({ agentName: 'A', agentAge: 30, agencyName: 'B', difficulty: 'normal', slot: 1, seed }); s.year = 2028; s.date = `${s.year}-11-01`; pickNational(s); return s; };
const run = (s: GameState, days = INTL_DAYS) => { for (const d of days) { s.date = `${s.year}-${d}`; intlDay(s); } return s.intl![0]; };

test('여덟 나라가 조별리그 12경기, 4강 2경기, 결승을 치르고 순위와 기록이 맞는다', () => {
  const s = make(), cash = s.agency.cash, ovr = Object.values(s.players).map((p) => p.ovr).join(), t = run(s);
  expect(t.games.map((g) => g.r)).toEqual([0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 4]); expect(new Set(t.groups.flat()).size).toBe(8); expect(t.groups.flat().every((n) => COUNTRIES.includes(n))).toBe(true); expect(t.groups.flat().filter((n) => ['대만', '호주', '멕시코'].includes(n))).toEqual([]);
  for (const k of [0, 1] as const) { const l = intlTable(t, k); expect(l.every((x) => x.w + x.l === 3)).toBe(true); expect(t.games.filter((g) => g.r === 3).flatMap((g) => [g.a, g.b])).toEqual(expect.arrayContaining([l[0].n, l[1].n])); }
  expect(t.games.every((g) => g.as !== g.bs)).toBe(true); expect([t.lines, t.next]).toEqual([undefined, undefined]);
  const f = t.games.at(-1)!; expect(new Set([t.win, t.lose])).toEqual(new Set([f.a, f.b]));
  expect(t.team.length).toBeGreaterThan(15); for (const x of t.team) expect(s.players[x.pid].intl).toEqual([expect.objectContaining({ y: s.year, r: krResult(t), t: x.t })]);
  expect(s.agency.cash).toBe(cash); expect(Object.values(s.players).map((p) => p.ovr).join()).toBe(ovr);
  const n = t.games.length; run(s); expect(s.intl).toHaveLength(1); expect(t.games).toHaveLength(n);
  expect(fromJson(toJson(s), 1).intl).toEqual(s.intl); expect(keyEvents(s).some((e) => e.date.endsWith('11-12'))).toBe(true);
});
test('다친 선수와 휴식을 권한 선수는 나가지 않고, 뽑힌 선수가 없으면 대회를 열지 않는다', () => {
  const s = make(), [a, b] = nationals(s); a.injury = { name: '염좌', until: '2099-01-01' } as never; skipIntl(s, b);
  const t = run(s); expect(t.team.some((x) => x.pid === a.id || x.pid === b.id)).toBe(false); expect([a.intl, b.intl]).toEqual([undefined, undefined]);
  const u = newGame({ agentName: 'A', agentAge: 30, agencyName: 'B', difficulty: 'normal', slot: 1, seed: 6 }); u.date = `${u.year}-11-12`; intlDay(u); expect(u.intl).toBeUndefined(); u.date = `${u.year}-11-13`; expect(() => intlDay(u)).not.toThrow();
});
test('전력이 강하면 더 멀리 가지만 우승이 정해져 있지는 않다', () => {
  const s = make(), team = nationals(s), rate = (add: number) => {
    let win = 0, title = 0, games = 0, runs = 0, lost = 0; const base = team.map((p) => ({ ...p.ratings }));
    team.forEach((p, i) => { for (const k in p.ratings) (p.ratings as unknown as Record<string, number>)[k] = Math.min(99, (base[i] as unknown as Record<string, number>)[k] + add); });
    for (let i = 0; i < 80; i++) { s.intl = []; const t = run(s); for (const g of t.games) if (g.a === KR || g.b === KR) { games++; const [x, y] = g.a === KR ? [g.as, g.bs] : [g.bs, g.as]; runs += x; lost += y; if (x > y) win++; } if (t.win === KR) title++; }
    team.forEach((p, i) => Object.assign(p.ratings, base[i])); return { win: win / games, title: title / 80, runs: runs / games, lost: lost / games };
  };
  const now = rate(0), strong = rate(8); console.log('INTL', JSON.stringify({ now, strong }));
  expect(strong.win).toBeGreaterThan(now.win); expect(now.win).toBeGreaterThan(0.2); expect(now.win).toBeLessThan(0.65); expect(strong.title).toBeLessThan(0.8);
  for (const r of [now, strong]) { expect(r.runs).toBeGreaterThan(2); expect(r.runs).toBeLessThan(8); expect(r.lost).toBeGreaterThan(2); expect(r.lost).toBeLessThan(8); }
});
test('효과음: 개막, 승리, 패배, 우승을 구분하고 대회가 없는 날은 조용하다', () => {
  const s = make(), before = structuredClone(s), day = (i: number) => { const a = structuredClone(s); s.date = `${s.year}-${INTL_DAYS[i]}`; intlDay(s); return cupSound(a, s); };
  const first = day(0); expect(first[0]).toBe('open'); expect(['win', 'lose']).toContain(first[1]); expect(cupSound(s, s)).toEqual([]);
  const g = s.intl![0].games.find((x) => x.a === KR || x.b === KR)!; expect(first[1]).toBe((g.a === KR ? g.as > g.bs : g.bs > g.as) ? 'win' : 'lose');
  for (const i of [1, 2]) expect(day(i)).toHaveLength(1); day(3); day(4);
  const champ = structuredClone(s); champ.intl![0].win = KR; expect(cupSound(before, champ)).toEqual(['champ']);
  const later = structuredClone(s); later.date = `${s.year}-11-22`; expect(cupSound(s, later)).toEqual([]);
});
