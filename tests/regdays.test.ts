import { expect, test } from 'vitest';
import { newGame } from '../src/engine/newGame';
import { nextDay } from '../src/engine/advance';
import { closingDay, openingDay, regOf, serviceDays } from '../src/engine/season';
import { addDays, diffDays } from '../src/engine/util';
import { faLeft, faNeed } from '../src/engine/value';
import { decide } from './bot';

test('FA까지의 1군 등록일은 시즌 결산과 같은 기준으로 센다', () => {
  const s = newGame({ agentName: 'A', agentAge: 30, agencyName: 'B', difficulty: 'normal', slot: 1, seed: 5 }), l = Object.values(s.players).filter((p) => p.status === '프로' && p.nationality === '대한민국' && faLeft(p) >= 2), [a, b, c] = l, need = serviceDays(s);
  expect(need).toBe(145); expect(diffDays(openingDay(s), closingDay(s))).toBeGreaterThan(need);
  for (const p of l.slice(0, 20)) { const r = regOf(s, p); expect(r.total).toBe(faNeed(p) * need); expect(r.days + r.left).toBe(r.total); expect(r.st).toBe('open'); }
  s.date = addDays(closingDay(s), -10); a.regDays = need - 5; b.regDays = need - 20; c.regDays = need + 12;
  const [x, y, z] = [a, b, c].map((p) => regOf(s, p)); expect([x.st, x.more, x.rest]).toEqual(['open', 5, 10]); expect([y.st, y.more]).toEqual(['miss', 20]); expect(z.st).toBe('full'); expect(z.left).toBe((faLeft(c) - 1) * need);
  a.faService = faNeed(a); expect(regOf(s, a)).toMatchObject({ seasons: 0, left: 0, days: faNeed(a) * need });
});
test('기준을 채운 해만 결산에서 한 시즌 줄어든다', () => {
  const s = newGame({ agentName: 'A', agentAge: 30, agencyName: 'B', difficulty: 'normal', slot: 1, seed: 6 }); const seen = new Map<string, { left: number; st: string }>();
  while (s.date < `${s.year}-10-31`) { decide(s); nextDay(s); }
  for (const p of Object.values(s.players)) if (p.status === '프로' && p.nationality === '대한민국' && !p.duty?.until && faLeft(p)) seen.set(p.id, { left: faLeft(p), st: regOf(s, p).st });
  decide(s); nextDay(s); let full = 0, miss = 0;
  for (const [id, was] of seen) { const p = s.players[id]; if (!p) continue; if (was.st === 'full') { full++; expect(faLeft(p)).toBe(was.left - 1); } else { miss++; expect(was.st).toBe('miss'); expect(faLeft(p)).toBe(was.left); } }
  expect(full).toBeGreaterThan(50); expect(miss).toBeGreaterThan(50);
}, 60000);
