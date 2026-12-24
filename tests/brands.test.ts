import { existsSync, statSync } from 'node:fs';
import { expect, test } from 'vitest';
import { newGame } from '../src/engine/newGame';
import { adBlock, dailyAds, FIELDS, offerAd } from '../src/engine/ads';
import { resolveInbox } from '../src/engine/advance';
import { COMPANIES, companyOf, needOf, payOf, SPONSORS } from '../src/engine/data/brands';
import type { GameState, Player } from '../src/engine/types';

const make = (seed: number) => newGame({ agentName: 'a', agentAge: 30, agencyName: 'b', difficulty: 'normal', slot: 1, seed, logo: 'kestrel' });
const star = (s: GameState, fame: number): Player => { const p = Object.values(s.players).find((x) => x.status === '프로' && !x.injury && x.nationality === '대한민국')!; Object.assign(p, { agencyId: 'me', fame, awards: [], agent: { since: s.date, end: '2031-12-31', fee: 5 } }); return p; };

test('스폰서 로고 24종이 기업마다 하나씩 있고 이름은 겹치지 않는다', () => {
  const logos = COMPANIES.filter((c) => c.logo); expect(logos).toHaveLength(24); expect(new Set(logos.map((c) => c.logo)).size).toBe(24); expect(new Set(COMPANIES.map((c) => c.name)).size).toBe(COMPANIES.length);
  for (const c of logos) { expect(existsSync(`public/brand/${c.logo}.webp`), c.name).toBe(true); expect(statSync(`public/brand/${c.logo}.webp`).size).toBeGreaterThan(1500); expect(c.past).toBeUndefined(); }
  for (const c of SPONSORS) expect(FIELDS[c.field].types.length).toBeGreaterThan(0);
  expect(payOf(companyOf('벨로라')!)).toBeGreaterThan(payOf(companyOf('브레드 앤 필드')!) * 1.3); expect(needOf(companyOf('벨로라')!)).toBeGreaterThan(needOf(companyOf('모티브런')!));
});
test('선수 인기가 높을수록 큰 기업이 더 큰 금액을 제안하고, 인기 조건을 어기지 않는다', () => {
  const run = (fame: number) => { let scale = 0, sum = 0; for (let i = 1; i <= 40; i++) { const s = make(3); s.rng = i * 7919; const p = star(s, fame); s.inbox = []; expect(offerAd(s, p)).toBe(true); const it = s.inbox[0], c = companyOf(String(it.data!.brand))!; expect(c.past).toBeUndefined(); expect(needOf(c)).toBeLessThanOrEqual(fame + 14); scale += c.scale; sum += it.amount!; expect(s.ads).toHaveLength(0); } return [scale / 40, sum / 40]; };
  const low = run(8), mid = run(45), top = run(85);
  expect(low[0]).toBeLessThan(mid[0]); expect(mid[0]).toBeLessThan(top[0]); expect(top[1]).toBeGreaterThan(mid[1] * 2); expect(mid[1]).toBeGreaterThan(low[1] * 2);
});
test('지난 버전 기업과 맺은 계약과 제안도 그대로 진행된다', () => {
  const s = make(5), p = star(s, 50); s.inbox = []; offerAd(s, p); const it = s.inbox[0]; Object.assign(it.data!, { brand: '가온 모터스', pays: 1, only: 0, up: 0 }); resolveInbox(s, it.id, 'nego');
  if (s.inbox.length) { expect(adBlock(s, it)).toBeNull(); expect(resolveInbox(s, it.id, 'accept').ok).toBe(true); expect(s.ads[0].name).toBe('가온 모터스'); expect(s.ads[0].earned + s.ads[0].fee).toBe(s.ads[0].total); const cash = s.agency.cash; dailyAds(s); expect(s.agency.cash).toBe(cash); }
});
