/** POT 조사: 비용은 시작할 때 한 번, 결과는 실제 값을 담은 범위, 단계마다 좁아진다 */
import { expect, test } from 'vitest';
import { newGame } from '../src/engine/newGame';
import { nextDay } from '../src/engine/advance';
import { finishProbes, lookOf, PROBE, probeBlock, probeNext, startProbe } from '../src/engine/probe';
import { ageOf } from '../src/engine/util';
import { fromJson, toJson } from '../src/save/db';
import type { GameState } from '../src/engine/types';

const make = (seed = 4) => newGame({ agentName: '김도윤', agentAge: 35, agencyName: '점검', difficulty: 'normal', slot: 1, seed });
const kids = (s: GameState) => Object.values(s.players).filter((p) => p.status === '아마추어' && p.agencyId !== 'me');
const done = (s: GameState) => { s.date = s.probes![0].due; return finishProbes(s); };

test('세 단계로 좁혀 정확한 POT를 알아내고, 능력치와 잠재력은 바뀌지 않는다', () => {
  const s = make(); s.agency.cash = 100000;
  for (const p of kids(s).slice(0, 40)) {
    p.scout = 60; s.agency.ap = 10; const was = JSON.stringify([p.ovr, p.pot, p.ratings, p.dev]), wide: number[] = [];
    expect(lookOf(s, p)).toBeNull();
    for (let n = 0; n < 3; n++) {
      expect(probeNext(s, p)).toBe(n); const cash = s.agency.cash, ap = s.agency.ap;
      expect(startProbe(s, p.id).ok).toBe(true); expect([s.agency.cash, s.agency.ap]).toEqual([cash - PROBE[n].cost, ap - 1]);
      expect(startProbe(s, p.id).ok).toBe(false); expect(s.agency.cash).toBe(cash - PROBE[n].cost);
      expect(done(s)).toBe(true); expect(p.probe!.lo).toBeLessThanOrEqual(p.pot); expect(p.probe!.hi).toBeGreaterThanOrEqual(p.pot); wide.push(p.probe!.hi - p.probe!.lo);
    }
    expect(wide[0]).toBeLessThanOrEqual(10); expect(wide[1]).toBeLessThanOrEqual(4); expect(wide[1]).toBeLessThanOrEqual(wide[0]); expect(wide[2]).toBe(0);
    expect(lookOf(s, p)).toMatchObject({ text: `${p.pot}`, sure: true }); expect(probeNext(s, p)).toBeNull(); expect(JSON.stringify([p.ovr, p.pot, p.ratings, p.dev])).toBe(was);
  }
  // 범위의 가운데가 늘 정답이면 1차 조사만으로 알 수 있으므로, 실제 값은 치우쳐 있어야 한다
  const off = kids(s).slice(40, 80).map((p) => { p.scout = 60; s.agency.ap = 10; startProbe(s, p.id); done(s); return p.pot - (p.probe!.lo + p.probe!.hi) / 2; });
  expect(new Set(off.map(Math.round)).size).toBeGreaterThan(4);
});

test('찾아낸 선수만, 정해진 수만큼, 돈과 활동력이 있을 때만 조사한다', () => {
  const s = make(), [a, b] = kids(s); a.scout = 0;
  expect(probeBlock(s, a)).toMatch(/찾아낸/); a.scout = b.scout = 60;
  s.agency.ap = 0; expect(probeBlock(s, a)).toMatch(/활동력/); s.agency.ap = 5; const cash = s.agency.cash; s.agency.cash = 100; expect(probeBlock(s, a)).toMatch(/자금/); s.agency.cash = cash;
  expect(startProbe(s, a.id).ok).toBe(true); expect(probeBlock(s, b)).toMatch(/동시에 1명/); s.agency.office = 1; expect(probeBlock(s, b)).toBeNull();
  const vet = Object.values(s.players).find((p) => ageOf(s, p) >= 31 && p.status === '프로' && p.agencyId !== 'me')!; vet.scout = 60; expect(probeBlock(s, vet)).toMatch(/31세/);
  // 조사하는 동안 우리와 계약하면 결과를 알리지 않는다
  a.agencyId = 'me'; const mail = s.inbox.length; expect(done(s)).toBe(false); expect([a.probe, s.inbox.length, s.probes]).toEqual([undefined, mail, undefined]);
});

test('날짜를 진행하면 결과가 나온 날 멈추고, 저장해도 남으며, 해가 바뀌면 다시 조사할 수 있다', () => {
  let s = make(); const id = kids(s)[0].id; s.players[id].scout = 60; expect(startProbe(s, id).ok).toBe(true);
  s = fromJson(toJson(s), 1); expect(s.probes).toHaveLength(1);
  let why: string[] = []; for (let i = 0; i < 20 && s.probes; i++) { s.inbox = s.inbox.filter((x) => !x.blocking); why = nextDay(s).why ?? []; }
  expect(why.join()).toContain('POT'); const p = s.players[id]; expect(p.probe).toBeTruthy(); expect(s.inbox.some((x) => x.playerId === id && x.title.includes('POT'))).toBe(true);
  expect(probeNext(s, p)).toBe(1); s.year++; expect(lookOf(s, p)!.old).toBe(true); expect(probeNext(s, p)).toBe(0);
});
