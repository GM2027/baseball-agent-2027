import { describe, expect, it } from 'vitest';
import { newGame } from '../src/engine/newGame';
import { nextDay } from '../src/engine/advance';
import { recentLine, recentText } from '../src/engine/recent';
import { timelineOf } from '../src/engine/story';
import { emptyBat, emptyPit } from '../src/engine/stats';

const make = () => newGame({ agentName: '테스트', agentAge: 30, agencyName: '성적', difficulty: 'normal', slot: 1, seed: 77, logo: 'kestrel', origin: 'rookie' });
it('2군에서만 뛴 선수의 타임라인에 1군 시즌이라고 적지 않는다', () => {
  const g = make(), p = Object.values(g.players).find((x) => x.status === '프로' && x.nationality === '대한민국')!, base = { year: g.year, teamId: p.teamId, regDays: 0, salary: 3000, awards: [] };
  Object.assign(p, { service: 0, story: [], career: [{ ...base, minorBat: { ...emptyBat(), g: 80, pa: 320, ab: 290 } }] });
  expect(timelineOf(g, p).map((x) => x.text).join()).not.toContain('1군');
  p.career.push({ ...base, year: g.year + 1, bat: { ...emptyBat(), g: 5, pa: 12, ab: 11 } });
  expect(timelineOf(g, p).find((x) => x.text.startsWith('첫 1군 시즌'))!.date).toBe(`${g.year + 1}-04-01`);
});
describe('최근 성적', () => {
  const g = make(), men = Object.values(g.players).filter((p) => p.status === '프로' && p.nationality === '대한민국');
  it('1군 기록이 없으면 2군 성적을 어디서 냈는지와 함께 보여 준다', () => {
    const p = men.find((x) => x.pos === 'SP')!;
    Object.assign(p, { career: [], bat: undefined, pit: undefined, minorPit: { ...emptyPit(), g: 26, gs: 26, outs: 390, bf: 550, er: 60, so: 116, w: 8, l: 6 } });
    expect(recentLine(g, p)!.at).toBe('2군');
    expect(recentText(g, p)).toBe('2군 26경기 8승 6패 ERA 4.15 130이닝 116탈삼진');
  });
  it('몇 타석뿐인 1군 기록보다 많이 뛴 2군 기록을 고른다', () => {
    const p = men.find((x) => x.pos === 'C')!;
    Object.assign(p, { bat: { ...emptyBat(), g: 2, pa: 2, ab: 2 }, minorBat: { ...emptyBat(), g: 80, pa: 320, ab: 290, h: 87 } });
    expect(recentLine(g, p)!.at).toBe('2군');
  });
  it('시즌이 끝나 올해 기록을 정리한 뒤에도 그 시즌 성적이 나온다', () => {
    const p = men.find((x) => x.pos === 'SS')!;
    Object.assign(p, { bat: undefined, minorBat: undefined, career: [{ year: g.year, teamId: p.teamId, regDays: 180, salary: 5000, awards: [], bat: { ...emptyBat(), g: 120, pa: 480, ab: 430, h: 129 } }] });
    expect(recentText(g, p)).toMatch(/^120경기 타율 \.300/);
    expect(recentText({ year: g.year + 1 }, p)).toMatch(new RegExp(`^${g.year}년 120경기`));
  });
});
it('2군 투수도 승패, 세이브, 홀드를 기록하고 선발은 경기 수를 넘지 않는다', () => {
  const g = make(); for (let i = 0; i < 400 && g.date.slice(5) !== '07-01'; i++) { g.inbox = []; nextDay(g); }
  const list = Object.values(g.players).filter((p) => p.status === '프로' && p.minorPit && p.minorPit.g >= 5), sum = (k: 'w' | 'l' | 'sv' | 'hld') => list.reduce((n, p) => n + p.minorPit![k], 0);
  expect(list.length).toBeGreaterThan(20);
  for (const k of ['w', 'l', 'sv', 'hld'] as const) expect(sum(k)).toBeGreaterThan(0);
  for (const p of list) expect(p.minorPit!.w + p.minorPit!.l + p.minorPit!.sv + p.minorPit!.hld).toBeLessThanOrEqual(p.minorPit!.g);
}, 60000);
