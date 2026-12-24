/** 신인 계약과 육성선수 계약의 구분 */
import { expect, test } from 'vitest';
import { newGame } from '../src/engine/newGame';
import type { ClubOffer, Contract, GameState, Negotiation, Player } from '../src/engine/types';
import { contractName, negoName } from '../src/engine/dealName';
import { runDraft } from '../src/engine/draft';
import { signRookies } from '../src/engine/offseason';
import { createNegotiation, npcSign, signDeal } from '../src/engine/negotiation';
import { cutTrainees, DEV_MAX, devCount, isTrainee, monthlyTrainees, resolveConvert } from '../src/engine/trainee';
import { indie } from '../src/engine/recruiting';
import { startRelation } from '../src/engine/relations';
import { setSquad } from '../src/engine/season';
import { TEAMS } from '../src/engine/data/teams';
import { addDays, addYears } from '../src/engine/util';

const make = (seed: number) => newGame({ agentName: '김하늘', agentAge: 30, agencyName: '테스트', difficulty: 'normal', slot: 1, seed });
const devs = (s: GameState) => Object.values(s.players).filter(isTrainee);
const sign = (s: GameState, p: Player) => { p.agencyId = 'me'; p.agent = { since: s.date, end: addYears(s.date, 2), fee: 5 }; p.trust = 80; startRelation(s, p); return p; };

test('새 게임의 구단마다 육성선수가 있고, 드래프트 기록 없이 1군에 오르지 않는다', () => {
  const s = make(5), l = devs(s);
  expect(l.length).toBeGreaterThanOrEqual(TEAMS.length);
  TEAMS.forEach((t) => setSquad(s, t.id, false));
  for (const p of l) { expect([p.contract!.type, contractName(p.contract!), p.draft, p.squad]).toEqual(['육성', '육성선수 계약', undefined, '2군']); expect(p.entry).toBeTruthy(); }
});

test('지명된 선수는 신인 계약, 지명받지 못한 선수는 육성선수 계약을 맺는다', () => {
  const s = make(6); s.date = '2027-09-13'; const before = new Set(devs(s).map((p) => p.id));
  const me = sign(s, Object.values(s.players).filter((p) => p.status === '아마추어' && p.school?.grade === 3 && p.school.level === '고교' && !p.agencyId).sort((a, b) => a.ovr + a.pot - b.ovr - b.pot)[0]);
  runDraft(s);
  const fresh = devs(s).filter((p) => !before.has(p.id));
  expect(fresh.length).toBeGreaterThan(5); expect(fresh.length).toBeLessThanOrEqual(TEAMS.length * 2);
  for (const p of fresh) { expect(s.draft!.picks.some((x) => x.id === p.id)).toBe(false); expect(p.contract).toMatchObject({ type: '육성', trainee: true, startYear: 2028, endYear: 2028 }); }
  for (const n of Object.values(devCount(s))) expect(n).toBeLessThanOrEqual(DEV_MAX);
  // 우리 선수는 자동으로 계약되지 않고 진로를 묻는다
  expect(me.contract).toBeNull(); expect(s.inbox.some((i) => i.type === 'path' && i.playerId === me.id)).toBe(true);
  s.date = '2027-10-01'; signRookies(s);
  for (const x of s.draft!.picks) { const c = s.players[x.id].contract; if (c) expect([c.type, c.trainee, contractName(c)]).toEqual(['신인', undefined, '신인 계약']); }
});

test('우리 선수의 육성선수 계약은 협상, 소식, 기록에서 모두 육성선수 계약으로 나온다', () => {
  const s = make(7), p = sign(s, Object.values(s.players).find((x) => indie(x) && !x.service && !x.career.length)!), n = createNegotiation(s, p, '입단', s.year);
  delete p.draft; delete p.entry; n.want = n.floor = 3000;
  n.offers = [{ teamId: 'SD', interest: 60, salary: 3000, years: 1, bonus: 0, incentive: 0, ceiling: 3300, maxYears: 1, final: false, agreed: false, expires: addDays(s.date, 30), trainee: true } as ClubOffer];
  expect(negoName(n, p)).toBe('육성선수'); expect(signDeal(s, n.id, 'SD').ok).toBe(true);
  expect([p.contract!.type, n.dev, negoName(n), s.players[p.id].entry?.by]).toEqual(['육성', true, '육성선수', 'me']);
  expect(s.news.some((x) => x.playerId === p.id && x.title.endsWith('육성선수 계약'))).toBe(true); expect(s.tally!.deals.at(-1)!.k).toBe('육성'); expect(s.legacy.ids.debut).toContain(p.id);
  resolveConvert(s, p, { amount: 3500 } as never, 'accept'); expect([contractName(p.contract!), p.contract!.trainee]).toEqual(['입단 계약', undefined]);
});

test('예전 저장의 육성선수 계약도 이름을 바로 부른다', () => {
  const c = { type: '입단', trainee: true } as Contract, n = { kind: '입단', status: '타결', offers: [{ trainee: true }] } as unknown as Negotiation;
  expect([contractName(c), contractName({ ...c, type: '연봉' }), negoName(n), negoName({ ...n, offers: [{ trainee: true }, {}] } as never), contractName({ type: '신인' } as Contract)]).toEqual(['육성선수 계약', '육성선수 계약', '육성선수', '입단', '신인 계약']);
});

test('다른 육성선수는 재계약해도 신분이 이어지고, 자리를 잡지 못하면 떠나며, 빈 구단은 어린 선수를 데려간다', () => {
  const s = make(8), l = devs(s), p = l[0];
  npcSign(s, p, '연봉', 2028); expect(p.contract).toMatchObject({ trainee: true, endYear: 2028 });
  s.date = '2027-11-06'; const old = l.slice(1).filter((x) => 2027 - x.birthYear >= 25); cutTrainees(s);
  expect(isTrainee(p)).toBe(true); for (const x of old) expect(x.status).toBe('무소속');
  for (const x of devs(s)) { delete x.contract!.trainee; }
  s.date = '2027-05-01'; monthlyTrainees(s); expect(devs(s).length).toBeLessThanOrEqual(2);
});
