import { expect, test } from 'vitest';
import { newGame } from '../src/engine/newGame';
import { toFree } from '../src/engine/draft';
import { createNegotiation, consent, signDeal } from '../src/engine/negotiation';
import { startRelation } from '../src/engine/relations';
import { farmCut, farmMoves, farmOffer, farmPrize, OPTIONS, protect, springCall } from '../src/engine/minors';
import { overseasWeek, settleOverseas, returnHome } from '../src/engine/overseas';
import { clubAt, FARM, farmClub, FARMS, type FarmId } from '../src/engine/data/farm';
import { LEAGUES, OVERSEAS_CLUBS } from '../src/engine/data/overseas';
import { emptyBat } from '../src/engine/stats';
import { stintsOf } from '../src/engine/clubs';
import { fromJson, toJson } from '../src/save/db';
import { addDays, addYears } from '../src/engine/util';
import type { ClubOffer, GameState, Player } from '../src/engine/types';

const make = () => { const s = newGame({ agentName: 'A', agentAge: 30, agencyName: 'B', difficulty: 'normal', slot: 1, seed: 5 }); s.agency.scope = 2; return s; };
const free = (s: GameState, age: number, ovr: number, mine = false) => {
  const p = Object.values(s.players).find((x) => x.status === '프로' && x.nationality === '대한민국' && x.pos !== 'SP' && x.pos !== 'RP' && !x.minor && x.agencyId !== 'me')!;
  toFree(s, p); Object.assign(p, { birthYear: s.year - age, ovr, pot: ovr, injury: null });
  if (mine) { Object.assign(p, { agencyId: 'me', agent: { since: s.date, end: addYears(s.date, 9), fee: 5 }, trust: 90 }); startRelation(s, p); }
  return p;
};
const offerOf = (farm: FarmId, over: Partial<ClubOffer> = {}): ClubOffer => ({ teamId: farm === 'JDL' ? 'JPL-TYO' : 'AMB-NY', interest: 60, salary: 4500, years: 1, bonus: 1000, incentive: 0, ceiling: 6000, maxYears: 1, final: false, agreed: false, expires: '2099-01-01', farm, up: LEAGUES[farm === 'JDL' ? 'JPL' : 'AMB'].min, ...over });
const parents = (k: 'AMB' | 'JPL' | 'TWL') => OVERSEAS_CLUBS.filter((c) => c.league === k).map((c) => c.id);
/** 협상을 거쳐 하부리그 계약을 맺는다 */
function sign(farm: FarmId, ovr: number, over: Partial<ClubOffer> = {}): [GameState, Player] {
  const s = make(), p = free(s, 24, ovr, true), teamId = parents(FARM[farm].of)[0], n = createNegotiation(s, p, '입단', s.year);
  n.want = n.floor = 3000; n.offers = [offerOf(farm, { teamId, ...over })];
  expect(signDeal(s, n.id, teamId).ok).toBe(true);
  return [s, p];
}
const until = (fn: () => void, ok: () => boolean) => { for (let i = 0; i < 200 && !ok(); i++) fn(); return ok(); };

test('기량에 맞는 단계로 제안하고, 기준에 못 미치거나 나이가 많거나 해외가 닫혀 있으면 제안하지 않는다', () => {
  const s = make(), got = (age: number, ovr: number, k: 'AMB' | 'JPL', q = free(s, age, ovr, true)) => new Set(parents(k).flatMap((id) => farmOffer(s, q, id)?.farm ?? []));
  expect([...got(21, 58, 'AMB')].every((k) => k === 'SA')).toBe(true); expect(got(21, 58, 'AMB').size).toBe(1);
  expect(got(23, 67, 'AMB').has('HA')).toBe(true); expect(got(26, 75, 'AMB').has('AA')).toBe(true);
  expect(got(28, 80, 'AMB').has('AAA')).toBe(true); expect(got(23, 74, 'JPL')).toEqual(new Set(['JDL']));
  // 다른 에이전시의 고액 선수는 하부리그로 가지 않는다
  expect(got(28, 80, 'AMB', free(s, 28, 80)).size).toBe(0);
  expect(got(21, 45, 'AMB').size + got(30, 60, 'AMB').size + got(24, 60, 'JPL').size).toBe(0);
  const p = free(s, 21, 58, true); s.agency.scope = 0; expect(got(21, 58, 'AMB', p).size).toBe(0);
});
test('계약하면 산하 구단에서 뛰고, 계약에 1군 연봉이 남으며 이전 소속에도 산하 구단이 나온다', () => {
  const [s, p] = sign('AA', 72, { salary: 3200 });
  expect(p).toMatchObject({ status: '해외', teamId: null, minor: { at: 'AA' }, contract: { farm: 'AA', salary: 3200, low: 3200, up: LEAGUES.AMB.min } });
  expect(p.faMarket).toBeUndefined(); expect(clubAt(p)).toBe(farmClub(p.overseas!, 'AA').id);
  expect(stintsOf(s, p).at(-1)).toMatchObject({ id: clubAt(p), now: true });
  expect(s.legacy.ids.majors).not.toContain(p.id);
  const back = fromJson(toJson(s), 1); expect(back.players[p.id].minor).toEqual(p.minor);
});
test('하부리그 성적은 따로 쌓이고, 시즌 기록에 단계가 남으며 1군 수상에서 빠진다', () => {
  const [s, p] = sign('AA', 74);
  for (let m = 4; m <= 9; m++) for (const d of ['05', '12', '19', '24']) { s.date = `${s.year}-0${m}-${d}`; p.injury = null; overseasWeek(s, () => {}); }
  expect(p.minorBat!.pa).toBeGreaterThan(150); expect(p.osBat).toBeUndefined();
  p.minorBat = Object.assign(emptyBat(), { g: 120, pa: 450, ab: 400, h: 150, d2: 30, hr: 30, bb: 45 }); expect(farmPrize(p)).toBe('APDL AA 우수선수');
  s.date = `${s.year}-11-01`; settleOverseas(s);
  expect(p.career.at(-1)).toMatchObject({ farm: 'AA', overseas: p.overseas, awards: ['APDL AA 우수선수'] }); expect([p.minorBat, p.career.at(-1)!.osBat]).toEqual([undefined, undefined]);
  s.date = `${s.year}-11-08`; returnHome(s, toFree); expect([p.status, p.overseas, p.minor, p.faMarket]).toEqual(['무소속', undefined, undefined, undefined]);
});
test('국내 희망보다 적은 하부리그 제안을 매우 반기지는 않는다', () => {
  const s = make(), p = free(s, 22, 60, true), n = createNegotiation(s, p, '입단', s.year), o = offerOf('SA', { salary: 2200, bonus: 5000, years: 3 });
  n.want = 7500; const low = consent(s, n, o); n.want = 2500; const fit = consent(s, n, o);
  expect(low.label).not.toBe('매우 긍정적'); expect(low.reasons[0]).toContain('국내 희망보다는 낮음'); expect(fit.reasons[0]).not.toContain('낮');
});
test('승격은 한 단계씩 경쟁으로 정해지고, 1군에 있는 동안만 1군 연봉을 받는다', () => {
  const [s, p] = sign('SA', 55), pay = p.contract!.salary; s.date = `${s.year}-06-01`;
  p.ovr = 50; for (let i = 0; i < 40; i++) farmMoves(s); expect(p.minor!.at).toBe('SA');
  p.ovr = 90; const seen: (FarmId | undefined)[] = [];
  expect(until(() => { farmMoves(s); if (seen.at(-1) !== p.minor!.at) seen.push(p.minor!.at); }, () => !p.minor!.at)).toBe(true);
  expect(seen.filter((k) => k !== 'SA')).toEqual(['HA', 'AA', 'AAA', undefined]);
  expect(p.minor!.man).toBe(true); expect(p.contract!.salary).toBe(LEAGUES.AMB.min); expect(s.legacy.ids.majors).toContain(p.id); expect(clubAt(p)).toBe(p.overseas);
  p.ovr = 60; expect(until(() => farmMoves(s), () => !!p.minor!.at)).toBe(true);
  expect([p.contract!.salary, p.minor!.opt]).toEqual([pay, [s.year]]);
});
test('마이너 옵션을 다 쓰면 지명할당되어 이적하거나 40인 명단에서 빠진다', () => {
  const [s, p] = sign('AAA', 60); s.date = `${s.year}-06-01`;
  let moved = 0, off = 0;
  for (let i = 0; i < 40; i++) { const was = p.overseas; p.minor = { man: true, opt: Array.from({ length: OPTIONS }, (_, k) => s.year - 3 + k) }; p.ovr = 50; farmMoves(s); if (p.overseas !== was) { moved++; expect(p.contract!.teamId).toBe(p.overseas); } else { off++; expect(p.minor).toMatchObject({ at: 'AAA' }); expect(p.minor!.man).toBeUndefined(); } }
  expect(moved * off).toBeGreaterThan(0);
});
test('육성선수는 정식 전환 뒤에만 1군에 오르고, 초청 선수와 40인 보호도 기량으로 정한다', () => {
  const [s, p] = sign('JDL', 90, { prep: true, salary: 3000 }); s.date = `${s.year}-06-01`;
  expect(until(() => { farmMoves(s); if (p.contract!.prep) expect(p.minor!.at).toBe('JDL'); }, () => !p.contract!.prep)).toBe(true); expect(p.minor!.man).toBe(true);
  const [t, q] = sign('AAA', 60, { invite: true }); t.date = `${t.year}-03-25`;
  for (let i = 0; i < 30; i++) springCall(t); expect(q.minor!.at).toBe('AAA');
  q.contract!.endYear = t.year + 1; protect(t); expect(q.minor!.man).toBeUndefined(); q.ovr = 84; protect(t); expect(q.minor!.man).toBe(true);
  expect(until(() => springCall(t), () => !q.minor!.at)).toBe(true);
  const [u, r] = sign('RK', 30); expect(until(() => {}, () => farmCut(u, r))).toBe(true);
});
test('하부리그 단계마다 모구단과 짝이 맞고, 이전 저장의 해외 선수는 1군으로 남는다', () => {
  for (const k of FARMS) for (const id of parents(FARM[k].of)) expect(farmClub(id, k).parent).toBe(id);
  expect(clubAt({ teamId: null, overseas: 'AMB-NY' } as Player)).toBe('AMB-NY');
});

test('루키 리그는 성장 가능성을 보고 뽑고, 6월부터 8월까지만 뛰며 Single-A로 올라간다', () => {
  const s = make(), p = free(s, 19, 47, true); p.pot = 80; const k = () => OVERSEAS_CLUBS.filter((c) => c.league === 'AMB').flatMap((c) => farmOffer(s, p, c.id)?.farm ?? []);
  expect(k().length + 1).toBeGreaterThan(0); p.ovr = 44; for (const x of k()) expect(x).toBe('RK'); p.pot = 60; expect(k()).toEqual([]); p.pot = 80; s.year += 6; expect(k()).toEqual([]);
  const [t, q] = sign('RK', 44); q.pot = 80; expect(q.minor!.at).toBe('RK');
  t.date = `${t.year}-05-10`; for (let i = 0; i < 5; i++) overseasWeek(t, () => {}); while (new Date(t.date).getDay() !== 1) t.date = addDays(t.date, 1); overseasWeek(t, () => {}); expect(q.minorBat ?? q.minorPit).toBeUndefined();
  for (let d = `${t.year}-06-03`; d < `${t.year}-09-20`; d = addDays(d, 1)) { t.date = d; q.injury = null; overseasWeek(t, () => {}); }
  const pa = q.minorBat?.pa ?? q.minorPit!.bf; expect(pa).toBeGreaterThan(40); expect(pa).toBeLessThan(420);
  t.date = `${t.year}-06-01`; q.ovr = 62; for (let i = 0; i < 20 && q.minor!.at === 'RK'; i++) farmMoves(t); expect(q.minor!.at).toBe('SA');
});
