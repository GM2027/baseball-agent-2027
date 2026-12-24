/** 경기 시뮬레이션: 기록의 일치, 리그 환경, 능력과 성적의 관계, 피로 */
import { expect, test } from 'vitest';
import { newGame } from '../src/engine/newGame';
import { nextDay } from '../src/engine/advance';
import { armOf, at, hotCold, midAt, quickBat, quickPit, swingOf } from '../src/engine/sim';
import { ENV, envAvg, envOps, type EnvId } from '../src/engine/data/env';
import { avg, emptyBat, emptyPit, era, ops, sumLines, whip } from '../src/engine/stats';
import { fromJson, toJson } from '../src/save/db';
import type { BatLine, BatRatings, GameState, PitLine, PitRatings } from '../src/engine/types';

const make = (seed: number) => newGame({ agentName: '김도윤', agentAge: 35, agencyName: '점검', difficulty: 'normal', slot: 1, seed });
const until = (s: GameState, md: string, each?: () => void) => { while (s.date.slice(5) < md) { s.agency.cash = 1e6; s.inbox = []; nextDay(s); each?.(); } };
const flat = (v: number): BatRatings => ({ contact: v, power: v, eye: v, speed: midAt(v).spd, defense: v });
const arm = (v: number): PitRatings => ({ velocity: v, control: v, breaking: v, stamina: v, mental: v });

test('경기 결과, 타자와 투수의 기록, 팀 성적이 서로 맞고 뛸 수 없는 선수는 기록이 없다', () => {
  const s = make(5), last = new Map<string, string[]>();
  // 이전 버전의 기록에는 몸에 맞는 공 항목이 없다
  until(s, '04-10'); const old = Object.values(s.players).find((p) => p.squad === '1군' && p.bat && p.bat.pa > 20)!; const hbp = old.bat!.hbp!; delete old.bat!.hbp;
  until(s, '05-20', () => { for (const p of Object.values(s.players)) if (p.pos === 'RP' && p.status === '프로' && p.squad === '1군' && p.lastPitch === s.date) last.set(p.id, [...(last.get(p.id) ?? []), s.date]); });
  old.bat!.hbp = (old.bat!.hbp ?? 0) + hbp;
  const all = Object.values(s.players), b = sumLines<BatLine>(all.map((p) => p.bat))!, t = sumLines<PitLine>(all.map((p) => p.pit))!, tm = Object.values(s.teams), sum = (k: 'w' | 'l' | 'rs' | 'ra') => tm.reduce((n, x) => n + x[k], 0);
  for (const v of [...Object.values(b), ...Object.values(t)]) expect(Number.isFinite(v)).toBe(true);
  expect([b.h, b.hr, b.bb, b.hbp, b.so, b.pa, b.r]).toEqual([t.h, t.hr, t.bb, t.hbp, t.so, t.bf, t.r]);
  expect([b.r, sum('ra'), t.w, t.l]).toEqual([sum('rs'), sum('rs'), sum('w'), sum('l')]);
  const played = s.schedule.filter((g) => g.done); expect(played.reduce((n, g) => n + g.hs + g.as, 0)).toBe(b.r); expect(t.gs).toBe(played.length * 2);
  expect(b.pa).toBeGreaterThanOrEqual(b.ab + b.bb + b.hbp!); expect(t.er).toBeLessThan(t.r);
  for (const p of all) if (p.bat || p.pit) { expect(p.status).not.toBe('은퇴'); expect(p.status).not.toBe('아마추어'); expect(p.contract?.trainee ?? false).toBe(false); }
  // 불펜 투수가 며칠이고 이어서 던지지는 않는다
  for (const d of last.values()) for (let i = 4; i < d.length; i++) expect((Date.parse(d[i]) - Date.parse(d[i - 4])) / 864e5).toBeGreaterThan(4);
});

test('같은 시드는 같은 시즌이 되고, 도중에 저장하고 불러와도 결과가 같다', () => {
  const a = make(8); let b = make(8); b.id = b.id.replace(/^g.{8}/, 'gzzzzzzzz');
  until(a, '04-20'); until(b, '04-05'); b = fromJson(toJson(b), 1); until(b, '04-20');
  const view = (s: GameState) => [s.rng, Object.values(s.players).map((p) => [p.bat, p.pit, p.arm]), Object.values(s.teams).map((t) => [t.w, t.l, t.rs])];
  expect(view(b)).toEqual(view(a));
});

test('리그마다 환경이 다르고, 평균적인 선수의 성적은 그 리그의 평균과 같다', () => {
  const s = { rng: 7 };
  for (const [id, lv] of [['KBO', 65], ['AMB', 74], ['JPL', 69], ['AAA', 70], ['SA', 50], ['FUT', 52]] as [EnvId, number][]) {
    const e = at(ENV[id], lv), b = emptyBat(), t = emptyPit(), g = envAvg(ENV[id]);
    quickBat(s, flat(lv), 0, 60000, 14000, e, b); quickPit(s, arm(lv), 0, 40000, 2000, 2000, e, t);
    expect(Math.abs(ops(b) - envOps(ENV[id])), id).toBeLessThan(0.02); expect(Math.abs(b.hr / b.pa - ENV[id].hr)).toBeLessThan(0.002);
    expect(Math.abs(whip(t) - g.whip), id).toBeLessThan(0.05); expect(Math.abs(era(t) - ENV[id].era), `${id} ${era(t)}`).toBeLessThan(0.5);
  }
  expect(ENV.JPL.era).toBeLessThan(ENV.AMB.era); expect(ENV.AMB.era).toBeLessThan(ENV.KBO.era); expect(ENV.AMB.so).toBeGreaterThan(ENV.KBO.so);
});

test('능력의 모양에 따라 성적의 모양이 다르고, 상위 리그로 가면 같은 능력으로 낸 성적이 떨어진다', () => {
  const s = { rng: 9 }, e = at(ENV.KBO, 65), run = (r: BatRatings, x = e) => { const b = emptyBat(); quickBat(s, r, 0, 30000, 7000, x, b); return b; };
  const hit = run({ ...flat(65), contact: 82, power: 50 }), slug = run({ ...flat(65), contact: 55, power: 84 }), fast = run({ ...flat(65), speed: 88 });
  expect(avg(hit)).toBeGreaterThan(avg(slug)); expect(slug.hr).toBeGreaterThan(hit.hr * 2); expect(slug.so).toBeGreaterThan(hit.so * 1.3); expect(fast.sb).toBeGreaterThan(slug.sb * 4); expect(fast.t).toBeGreaterThan(slug.t * 1.5);
  const up = run(flat(68), at(ENV.AMB, 74)); expect(ops(up)).toBeLessThan(ops(run(flat(68))) - 0.05);
  const pit = (r: PitRatings) => { const t = emptyPit(); quickPit(s, r, 0, 20000, 1000, 1000, e, t); return t; }, power = pit({ ...arm(62), velocity: 85 }), fine = pit({ ...arm(62), control: 85 });
  expect(power.so).toBeGreaterThan(fine.so); expect(fine.bb).toBeLessThan(power.bb); expect(era(fine)).toBeLessThan(era(pit(arm(62))));
});

test('시즌의 부침은 평균이 0이고 되풀이되지 않으며, 능력치와 잠재력을 바꾸지 않는다', () => {
  const s = make(6), p = Object.values(s.players).find((x) => x.squad === '1군')!, was = JSON.stringify([p.ratings, p.ovr, p.pot]);
  expect(swingOf(p, 2027)).toEqual(swingOf(p, 2027)); expect(swingOf(p, 2028)).not.toEqual(swingOf(p, 2027)); expect(JSON.stringify([p.ratings, p.ovr, p.pot])).toBe(was);
  const l = Object.values(s.players).slice(0, 700).flatMap((x) => [2027, 2028, 2029].map((y) => swingOf(x, y).con)), mean = l.reduce((a, b) => a + b, 0) / l.length;
  expect(Math.abs(mean)).toBeLessThan(0.4); expect(l.filter((v) => Math.abs(v) >= 8).length / l.length).toBeLessThan(0.05); expect(l.some((v) => v >= 7)).toBe(true); expect(l.some((v) => v <= -7)).toBe(true);
});

test('피로는 쉰 날만큼 풀리고, 성적이 기용에 주는 영향은 3을 넘지 않는다', () => {
  const s = make(7), p = Object.values(s.players).find((x) => x.pos === 'SP')!; s.date = `${s.year}-05-10`;
  p.arm = { d: `${s.year}-05-10`, v: 95 }; const now = armOf(s, p); s.date = `${s.year}-05-12`; expect(armOf(s, p)).toBeLessThan(now); s.date = `${s.year}-05-15`; expect(armOf(s, p)).toBe(0);
  const b = Object.values(s.players).find((x) => x.pos === 'CF')!; expect(hotCold(b)).toBe(0);
  b.bat = { ...emptyBat(), pa: 300, ab: 270, h: 30 }; expect(hotCold(b)).toBeCloseTo(-3); b.bat = { ...emptyBat(), pa: 300, ab: 270, h: 130, hr: 30 }; expect(hotCold(b)).toBeCloseTo(3);
});
