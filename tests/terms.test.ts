/** 에이전트 계약 조항, 해지 위약금, 육성선수, 방출, 얼리 드래프트, 구단 이름 패치 */
import { afterEach, expect, test } from 'vitest';
import { newGame } from '../src/engine/newGame';
import type { ClubOffer, GameState, Player } from '../src/engine/types';
import { breakFee, checkVows, extraScore, partFee, presets, vowsFor } from '../src/engine/agentTerms';
import { indie, propose, recruitChance, terminate, wishes } from '../src/engine/recruiting';
import { askConvert, askRelease, convertBlock, convertOdds, cutTrainees, isTrainee, monthlyTrainees, releaseBlock } from '../src/engine/trainee';
import { activeNeg, createNegotiation, signDeal } from '../src/engine/negotiation';
import { board, earlyBlock, earlyOthers, eligible, runDraft, sophomore, toggleEarly } from '../src/engine/draft';
import { refuseRookie } from '../src/engine/offseason';
import { resolveInbox } from '../src/engine/advance';
import { offerAd } from '../src/engine/ads';
import { setSquad } from '../src/engine/season';
import { jobless } from '../src/engine/rehire';
import { startRelation } from '../src/engine/relations';
import { clubBase, setClubNames, TEAM, teamName, TEAMS } from '../src/engine/data/teams';
import { applyRosterPatch, exportRoster } from '../src/engine/rosterPatch';
import { makeRosterZip, readRosterZip } from '../src/save/rosterZip';
import { addDays, addYears } from '../src/engine/util';

const make = (seed: number) => { const s = newGame({ agentName: '김하늘', agentAge: 30, agencyName: '테스트', difficulty: 'normal', slot: 1, seed }); s.agency.cash = 100000; s.agency.ap = 40; return s; };
const sign = (s: GameState, p: Player) => { p.agencyId = 'me'; p.agent = { since: s.date, end: addYears(s.date, 2), fee: 5 }; p.trust = 80; startRelation(s, p); return p; };
const books = (s: GameState) => s.ledger.reduce((n, l) => n + l.amount, 0);
const trainee = (s: GameState) => {
  const p = sign(s, Object.values(s.players).find((x) => indie(x) && !x.service && !x.career.length)!), n = createNegotiation(s, p, '입단', s.year);
  n.want = n.floor = 3000;
  n.offers = [{ teamId: 'SD', interest: 60, salary: 3000, years: 1, bonus: 0, incentive: 0, ceiling: 3300, maxYears: 1, final: false, agreed: false, expires: addDays(s.date, 30), trainee: true } as ClubOffer];
  expect(signDeal(s, n.id, 'SD').ok).toBe(true);
  return p;
};
afterEach(() => setClubNames());

test('조항은 성공률을 움직이고, 잘못된 조항은 활동력을 쓰지 않고 막는다', () => {
  const s = make(3), p = Object.values(s.players).find((x) => x.status === '아마추어' && !x.agencyId)!, w = wishes(s, p), base = recruitChance(s, p, w.fee, w.years);
  const [std, good, firm] = presets(p, w.fee);
  expect(recruitChance(s, p, w.fee, w.years, std.x)).toBe(base);
  expect(recruitChance(s, p, w.fee, w.years, good.x)).toBeGreaterThan(base);
  expect(recruitChance(s, p, w.fee, w.years, firm.x)).toBeLessThan(base);
  const ap = s.agency.ap;
  for (const x of [{ bonusFee: 40 }, { adFee: 3 }, { vows: ['ad' as const] }, { vows: ['meet' as const, 'meet' as const] }]) expect(propose(s, p.id, w.fee, w.years, x).ok).toBe(false);
  expect([s.agency.ap, p.agencyId]).toEqual([ap, null]);
  // 선수가 약속한 조건이라도 조항이 더 나쁘면 그대로 받아 주지 않는다
  p.promised = { fee: w.fee, years: w.years, date: s.date };
  expect(extraScore(p, w.fee, firm.x)).toBeLessThan(0);
  expect(propose(s, p.id, w.fee, w.years, good.x).ok).toBe(true);
  expect(p.agent).toMatchObject({ bonusFee: good.x.bonusFee, adFee: 10, exit: 'free' }); expect(p.agent!.vows).toHaveLength(1);
});

test('계약금과 광고 정산에 정한 수수료율을 쓴다', () => {
  const s = make(5), p = sign(s, board(s).find((x) => !x.agencyId)!); p.agent!.bonusFee = 8; p.agent!.adFee = 20;
  s.date = '2027-09-13'; p.pot = 97; runDraft(s); expect(p.draft).toBeTruthy();
  const n = createNegotiation(s, p, '신인', 2028); n.offers[0].bonus = 50000; const cash = s.agency.cash;
  expect(signDeal(s, n.id, p.draft!.teamId).ok).toBe(true); expect(s.agency.cash - cash).toBe(4000);
  while (!offerAd(s, p)); const it = s.inbox.find((i) => i.type === 'sponsor')!; resolveInbox(s, it.id, 'accept');
  expect(s.ads.at(-1)!.feePct).toBe(20);
});

test('해지하면 남은 기간과 조항에 맞는 위약금을 한 번만 내고, 자금이 모자라면 막는다', () => {
  const s = make(7), p = sign(s, Object.values(s.players).find((x) => x.status === '프로' && !x.agencyId && x.contract!.endYear >= s.year)!);
  const std = breakFee(s, p); expect(std).toBeGreaterThan(0);
  p.agent!.exit = 'lock'; expect(breakFee(s, p)).toBeGreaterThan(std); expect(partFee(s, p)).toBe(breakFee(s, p));
  p.agent!.exit = 'free'; expect(breakFee(s, p)).toBeLessThan(std); expect(partFee(s, p)).toBe(0); delete p.agent!.exit;
  s.agency.cash = std - 1; expect(terminate(s, p.id).ok).toBe(false); expect(p.agencyId).toBe('me');
  s.agency.cash = 50000; const led = books(s), rep = s.agency.reputation;
  expect(terminate(s, p.id).ok).toBe(true); expect([s.agency.cash, books(s) - led]).toEqual([50000 - std, -std]);
  expect(s.agency.reputation).toBeLessThanOrEqual(rep); expect(terminate(s, p.id).ok).toBe(false); expect(s.agency.cash).toBe(50000 - std);
  const q = sign(s, Object.values(s.players).find((x) => x.status === '프로' && !x.agencyId)!); q.agent!.end = addDays(s.date, 10); expect(breakFee(s, q)).toBe(0);
});

test('약속은 실제 기록으로 지켜졌는지 판단하고 한 번만 반영한다', () => {
  const s = make(9), [a, b, c] = Object.values(s.players).filter((x) => x.status === '프로' && !x.agencyId && x.nationality === '대한민국').slice(0, 3).map((p) => sign(s, p)), by = addDays(s.date, 365);
  expect(vowsFor(a)).not.toContain('debut');
  a.agent!.vows = [{ k: 'meet', by }]; b.agent!.vows = [{ k: 'ad', by }]; c.agent!.vows = [{ k: 'meet', by }];
  s.date = addDays(s.date, 90); checkVows(s); expect(a.agent!.vows).toHaveLength(1);
  a.lastMeeting = s.date; s.date = addDays(s.date, 11); checkVows(s); checkVows(s);
  expect(a.agent!.vows).toHaveLength(1); expect([c.agent!.vows, c.trust]).toEqual([undefined, 70]);
  while (!offerAd(s, b)); resolveInbox(s, s.inbox.find((i) => i.type === 'sponsor')!.id, 'accept'); const t = b.trust; checkVows(s); expect([b.agent!.vows, b.trust]).toEqual([undefined, t + 6]);
});

test('육성선수: 1군에 오르지 못하고, 전환은 승인해야 확정된다', () => {
  const s = make(11), p = trainee(s);
  expect(isTrainee(p)).toBe(true);
  p.ovr = 99; setSquad(s, 'SD', false); expect(p.squad).toBe('2군');
  expect(convertBlock(s, p)).toMatch(/부터$/);
  s.date = addDays(s.date, 61); expect(convertBlock(s, p)).toBeNull(); expect(convertOdds(s, p)).toBe(0.95);
  for (let i = 0; i < 9 && !s.inbox.some((x) => x.type === 'convert'); i++) { delete p.convertAt; askConvert(s, p.id); }
  const it = s.inbox.find((x) => x.type === 'convert')!, salary = p.contract!.salary, end = p.contract!.endYear;
  expect([isTrainee(p), p.contract!.salary]).toEqual([true, salary]);
  const cash = s.agency.cash; expect(resolveInbox(s, it.id, 'accept').ok).toBe(true);
  expect([isTrainee(p), p.contract!.salary, p.contract!.endYear, s.agency.cash]).toEqual([false, it.amount, end, cash]); expect(it.amount).toBeGreaterThan(salary);
  setSquad(s, 'SD', false); expect(p.squad).toBe('1군');
});

test('육성선수: 재계약해도 신분이 이어지고, 미리 알린 선수만 시즌 뒤 방출된다', () => {
  const s = make(13), p = trainee(s), q = trainee(s);
  const n = createNegotiation(s, p, '연봉', s.year + 1); n.want = n.floor = 3000; p.contract!.endYear = s.year; signDeal(s, n.id, 'SD'); expect(p.contract!.trainee).toBe(true);
  p.contract = { ...p.contract!, startYear: s.year, endYear: s.year }; q.ovr = p.ovr = 20;
  s.date = `${s.year}-10-01`; p.minorBat = p.minorPit = undefined; monthlyTrainees(s); expect(s.inbox.filter((i) => i.title.includes('재계약 불투명'))).toHaveLength(2);
  delete q.contract!.trainee; s.date = `${s.year}-11-06`; cutTrainees(s);
  expect([jobless(p), q.status]).toEqual([true, '프로']);
});

test('방출 요청: 2군 선수만 되고, 방출되면 새 팀을 찾을 수 있다', () => {
  const s = make(15), p = trainee(s), star = sign(s, Object.values(s.players).find((x) => x.status === '프로' && x.squad === '1군' && x.nationality === '대한민국' && !x.agencyId)!);
  expect(releaseBlock(s, star)).toBe('2군 선수만 가능'); expect(askRelease(s, star.id).ok).toBe(false);
  p.squad = '2군'; const cash = s.agency.cash; expect(askRelease(s, p.id).ok).toBe(true);
  expect([p.status, p.teamId, p.contract, p.agencyId, s.agency.cash]).toEqual(['무소속', null, null, 'me', cash]); expect(jobless(p)).toBe(true); expect(activeNeg(s, p.id)).toBeUndefined();
});

test('얼리 드래프트: 대학 2학년이 기간 안에 신청하고, 지명받지 못하면 학교에 남는다', () => {
  const s = make(17), all = Object.values(s.players).filter((x) => sophomore(x) && !x.agencyId).sort((a, b) => b.ovr - a.ovr), top = sign(s, all[0]), low = sign(s, all.at(-1)!);
  expect(all.length).toBeGreaterThan(10); expect(earlyBlock(s, top)).toBe('6월 1일부터');
  s.date = '2027-06-02'; const ap = s.agency.ap; top.trust = low.trust = 90;
  expect([toggleEarly(s, top.id).ok, toggleEarly(s, low.id).ok, s.agency.ap]).toEqual([true, true, ap - 2]);
  toggleEarly(s, low.id); expect(eligible(low, 2027)).toBe(false); toggleEarly(s, low.id); expect(eligible(low, 2027)).toBe(true);
  s.date = '2027-09-01'; expect(earlyBlock(s, low)).toBe('신청 완료'); earlyOthers(s);
  low.pot = low.ovr = 22; top.pot = 97; const school = low.school!.name;
  s.date = '2027-09-13'; runDraft(s);
  expect(top.draft).toBeTruthy(); expect(s.draft!.picks.find((x) => x.id === top.id)!.early).toBe(true);
  expect([low.status, low.school!.name, low.school!.grade, low.early]).toEqual(['아마추어', school, 2, undefined]); expect(s.draft!.out.find((x) => x.id === low.id)!.back).toBe(true);
  expect(s.inbox.some((i) => i.type === 'path' && i.playerId === low.id)).toBe(false);
  const at = top.school!.name; refuseRookie(s, top); expect([top.status, top.school!.name, top.school!.grade, top.draft]).toEqual(['아마추어', at, 2, undefined]);
});

test('로스터 패치로 구단 이름을 바꾸고, 다른 게임에는 영향을 주지 않는다', async () => {
  const s = make(19), old = teamName('SD');
  const r = applyRosterPatch(s, { type: 'baseball-agent-roster', teams: [{ id: 'SD', name: '서울 스타즈' }] });
  expect([r.clubs, r.updated, r.state.clubNames!.SD]).toEqual([1, 0, { name: '서울 스타즈', short: '스타즈' }]); expect(teamName('SD')).toBe(old);
  setClubNames(r.state.clubNames); expect([teamName('SD'), TEAM.SD.short, teamName('SG')]).toEqual(['서울 스타즈', '스타즈', TEAMS[1].name]);
  const zip = makeRosterZip(r.state), back = await readRosterZip(zip.slice().buffer as ArrayBuffer, async () => ''); expect(back.teams!.find((t) => t.id === 'SD')!.name).toBe('서울 스타즈'); expect(back.teams).toHaveLength(10);
  setClubNames(s.clubNames); expect(teamName('SD')).toBe(old);
  for (const teams of [[{ id: 'XX', name: '가' }], [{ id: 'SD', name: '' }], [{ id: 'SD', name: '가'.repeat(21) }], [{ id: 'SD', name: '서울 그리즐리스' }]]) expect(() => applyRosterPatch(s, { type: 'baseball-agent-roster', teams })).toThrow();
  // 이름이 없는 이전 양식도 그대로 쓴다
  const { teams: _, ...plain } = exportRoster(s); expect(applyRosterPatch(s, plain).clubs).toBe(0);
  const fresh = newGame({ agentName: 'a', agentAge: 30, agencyName: 'b', difficulty: 'normal', slot: 1, seed: 4, roster: { type: 'baseball-agent-roster', teams: [{ id: 'BT', name: '부산 갈매기' }], players: [] } }); expect([fresh.clubNames!.BT.short, teamName('BT')]).toEqual(['갈매기', '부산 갈매기']);
  // 처음부터 바꾼 이름으로 시작하면 원래 이름이 어디에도 남지 않는다
  expect(JSON.stringify(fresh)).not.toContain(clubBase('BT').name); make(20); expect(teamName('BT')).toBe(clubBase('BT').name);
});
