import { persuade, reopen, softBlock } from '../src/engine/negotiation';
/** 드래프트 전 추천, 구단 단장, 성장 속도, 스카우팅으로만 나오는 선수, 효과음 */
import { expect, test } from 'vitest';
import { newGame } from '../src/engine/newGame';
import type { ClubOffer, GameState, Negotiation, Player } from '../src/engine/types';
import { board, eligible, recoBlock, recoBonus, recoClubs, recoLeft, recommend, runDraft } from '../src/engine/draft';
import { bargain, clubOdds, clubWalk, pushOdds, pushTerms, PUSH, type Push } from '../src/engine/negotiation';
import { gmLine, GMS, gmOf, memoryOdds, remember, STYLES } from '../src/engine/gm';
import { buzz, GRADES } from '../src/engine/legacy';
import { found, startMission } from '../src/engine/recruiting';
import { MISSION_FINDS } from '../src/engine/data/config';
import { TEAMS } from '../src/engine/data/teams';
import { startRelation } from '../src/engine/relations';
import { addYears, ageOf } from '../src/engine/util';
import { nextDay } from '../src/engine/advance';
import { daySound, soundOf } from '../src/ui/sound';
import { kitOf } from '../src/ui/Portrait';
import { refuseRookie } from '../src/engine/offseason';
import { toFree } from '../src/engine/draft';
import { createNegotiation, signDeal } from '../src/engine/negotiation';
import { FAST, SLOW, GROW, growRange, LEAP, monthlyGrowth } from '../src/engine/season';

const make = (seed: number) => newGame({ agentName: '김하늘', agentAge: 30, agencyName: '테스트', difficulty: 'normal', slot: 1, seed });
const sign = (s: GameState, p: Player) => { p.agencyId = 'me'; p.agent = { since: s.date, end: addYears(s.date, 3), fee: 5 }; startRelation(s, p); return p; };

test('구단 추천: 기간, 횟수, 활동력을 지키고 숨은 값은 반응에 쓰지 않는다', () => {
  const s = make(21), p = sign(s, board(s)[40]);
  expect(recoBlock(s, p, 'SD')).toBe('8월 1일부터');
  s.date = '2027-08-02';
  const seen = recoClubs(s, p), t = structuredClone(s); t.players[p.id].pot = 99;
  expect(recoClubs(t, t.players[p.id])).toEqual(seen);
  expect(seen).toHaveLength(10); expect(new Set(seen.map((x) => x.odds)).size).toBeGreaterThan(1);
  const ap = s.agency.ap;
  for (const id of ['SD', 'GP', 'BT']) expect(recommend(s, p.id, id).ok).toBe(true);
  expect(recommend(s, p.id, 'SD').ok).toBe(false); expect(recommend(s, p.id, 'IE').ok).toBe(false);
  expect([ap - s.agency.ap, recoLeft(s, p)]).toEqual([3, 0]);
  expect(recommend(s, board(s).find((x) => x.agencyId !== 'me')!.id, 'IE').ok).toBe(false);
});

test('추천을 좋게 본 구단은 더 일찍 지명하고 계약금이 후해진다', () => {
  let early = 0, hit = 0;
  for (let i = 0; i < 24; i++) {
    const a = make(30 + (i % 4)); a.date = '2027-09-12'; a.rng = i * 7919;
    const p = sign(a, board(a)[70]), b = structuredClone(a);
    b.players[p.id].reco = { y: 2027, to: { SD: 3, GP: 3, BT: 3 } };
    runDraft(a); runDraft(b);
    const at = (s: GameState) => { const d = s.players[p.id]?.draft; return d ? d.round * 10 + d.pick : 99; };
    early += at(a) - at(b); hit += Number(['SD', 'GP', 'BT'].includes(b.players[p.id]?.draft?.teamId ?? ''));
  }
  expect(early).toBeGreaterThan(0); expect(hit).toBeGreaterThan(10);
  const p = { draft: { year: 2027, round: 2, pick: 1, teamId: 'SD' }, reco: { y: 2027, to: { SD: 3, GP: 2, BT: 1 } } } as unknown as Player;
  expect([recoBonus(p, 'SD'), recoBonus(p, 'GP'), recoBonus(p, 'BT'), recoBonus({ ...p, reco: undefined }, 'SD')]).toEqual([1.05, 1.025, 1, 1]);
});

const offer = (teamId: string): ClubOffer => ({ teamId, interest: 70, salary: 20000, years: 3, bonus: 20000, incentive: 0, ceiling: 29000, maxYears: 4, final: false, agreed: false, expires: '2027-12-30' });
const nego = (s: GameState, o: ClubOffer): Negotiation => { const p = Object.values(s.players).find((x) => x.status === '프로')!; const n: Negotiation = { id: 'gx', playerId: p.id, kind: 'FA', status: '진행', opened: s.date, deadline: null, startYear: 2028, want: 30000, floor: 25000, wantYears: 3, offers: [o], log: [] }; s.negotiations.unshift(n); return n; };

test('단장: 구단마다 한 명, 다섯 성향이 확률을 다르게 하고 강한 요구일수록 어렵다', () => {
  expect(Object.keys(GMS).sort()).toEqual(TEAMS.map((t) => t.id).sort());
  expect(new Set(Object.values(GMS).map((g) => g.name)).size).toBe(10); expect(new Set(Object.values(GMS).map((g) => g.style)).size).toBe(Object.keys(STYLES).length);
  const s = make(22);
  for (const t of TEAMS) {
    const o = offer(t.id), n = nego(s, o), odds = (Object.keys(PUSH) as Push[]).map((k) => clubOdds(s, o, pushTerms(n, o, k)));
    expect(odds[0]).toBeGreaterThan(odds[1]); expect(odds[1]).toBeGreaterThan(odds[2]);
    for (const k of ['open', 'yes', 'no', 'walk', 'counter', 'final', 'hold', 'sign'] as const) expect(gmLine(t.id, k).length).toBeGreaterThan(5);
  }
  const over = offer('AMB1'), n = nego(s, over), t = pushTerms(n, over, 'firm');
  expect(gmOf('없는 구단')).toBeNull(); expect(clubOdds(s, { ...over, teamId: 'x' }, t)).toBe(pushOdds(over, t, 0));
  expect(clubWalk(s, n, offer('BT'), 'bold')).toBeGreaterThan(clubWalk(s, n, offer('SD'), 'bold'));
});

test('단장의 기억: 거래마다 쌓이고 시간이 지나면 흐려지며, 정해진 폭을 넘지 않는다', () => {
  const s = make(23);
  expect(memoryOdds(s, 'SD')).toBe(0);
  remember(s, 'SD', '계약', 1.5); remember(s, 'GP', '계약', 1.5);
  expect(memoryOdds(s, 'SD')).toBeGreaterThan(memoryOdds(s, 'GP')); const v = memoryOdds(s, 'SD');
  s.date = '2028-07-04'; expect(memoryOdds(s, 'SD')).toBeLessThan(v); s.date = '2031-01-04'; expect(memoryOdds(s, 'SD')).toBe(0);
  for (let i = 0; i < 20; i++) remember(s, 'SD', '무리한 요구', -1.5);
  expect(memoryOdds(s, 'SD')).toBe(-0.07); expect(s.teams.SD.memo).toHaveLength(8);
  // 실제 협상에서도 남고, 단장의 말이 바뀐다
  const o = offer('DL'), n = nego(s, o); s.rng = 5; let no = 0;
  for (let i = 0; i < 30 && !no; i++) { n.offers = [{ ...offer('DL'), ceiling: 21000 }]; if (!bargain(s, n.id, 'DL', 'bold').ok) no = 1; }
  expect(no).toBe(1); expect(s.teams.DL.memo![0].v).toBe(-1.5);
});

test('입소문: 성장이 늦은 작은 회사에만 붙는다', () => {
  const s = make(24), pros = Object.values(s.players).filter((p) => p.status === '프로').slice(0, 5); pros.forEach((p) => sign(s, p));
  expect(buzz(s)).toBe(0);
  s.year = 2028; expect(buzz(s)).toBeGreaterThan(0);
  s.legacy.grade = s.legacy.top = 1; expect(buzz(s)).toBe(0); s.year = 2029; expect(buzz(s)).toBeGreaterThan(0);
  s.legacy.top = 2; expect(buzz(s)).toBe(0);
  s.legacy.grade = s.legacy.top = GRADES.length - 1; expect(buzz(s)).toBe(0);
});

test('새 게임에는 아는 선수가 없고, 발굴 의뢰가 끝나야 영입할 수 있는 선수가 나온다', () => {
  const s = make(25); expect(Object.values(s.players).filter(found)).toHaveLength(0);
  expect(startMission(s, '고교').ok).toBe(true); expect(startMission(s, '1군').ok).toBe(false);
  while (s.missions.length) nextDay(s);
  const list = Object.values(s.players).filter(found);
  expect(list).toHaveLength(MISSION_FINDS); expect(list.every((p) => p.school?.level === '고교')).toBe(true); expect(list.filter((p) => eligible(p)).length).toBeGreaterThan(0);
  expect(s.finds).toHaveLength(MISSION_FINDS);
});

test('효과음: 계약, 영입, 거절, 새 결재를 구분하고 날짜만 지나면 조용하다', () => {
  const a = make(26), b = structuredClone(a); expect(soundOf(a, b, false)).toBeNull(); expect(soundOf(a, b, true)).toBe('fail');
  b.players[Object.keys(b.players)[0]].agencyId = 'me'; expect(soundOf(a, b, false)).toBe('join');
  const n = nego(b, offer('SD')); expect(soundOf(a, b, false)).toBe('join'); n.status = '타결'; expect(soundOf(a, b, false)).toBe('sign');
  const c = structuredClone(a); c.inbox.unshift({ id: 'z', type: 'bill', blocking: true, date: c.date, title: '', body: '', options: [] }); expect(soundOf(a, c, false)).toBe('notice');
});

test('효과음: 돈의 출입과 날짜 진행 중의 부상, 수상, 개막을 구분한다', () => {
  const a = make(26), b = structuredClone(a); b.agency.cash += 10; expect(soundOf(a, b, false)).toBe('coin'); b.agency.cash -= 30; expect(soundOf(a, b, false)).toBe('pay'); b.agency.cash = a.agency.cash;
  expect(daySound(a, b)).toEqual([]); b.date = `${a.year}-04-02`; b.agency.cash += 100; expect(daySound(a, b)).toEqual(['day']);
  b.news.unshift({ ...a.news[0], id: 'n', date: b.date, category: '리그', title: `${a.year} 정규시즌 개막` }); expect(daySound(a, b)).toEqual(['open']);
  const id = Object.keys(a.players)[0]; a.players[id].agencyId = b.players[id].agencyId = 'me'; a.players[id].injury = null; b.players[id].awards.push(`${a.year} MVP`); expect(daySound(a, b)).toEqual(['award']);
  b.players[id].injury = { name: '염좌', until: '2099-01-01' } as never; expect(daySound(a, b)).toEqual(['hurt']);
});

test('한 해의 성장: 나이마다 정한 폭 안에서만 바뀌고, 드물게 크게 성장한다', () => {
  const s = make(9);
  // 첫 시즌의 '지난해 말 대비'는 0에서 시작한다
  expect(Object.values(s.players).every((p) => p.lastOvr === p.ovr)).toBe(true);
  for (const p of Object.values(s.players).slice(0, 80)) { p.pot = 97; p.dev = 1.8; }
  let leap = 0, all = 0;
  for (const y of [2027, 2028, 2029]) {
    s.year = y;
    const range = new Map(Object.values(s.players).map((p) => [p.id, growRange(p, y)]));
    const was = new Map(Object.values(s.players).map((p) => [p.id, p.ovr])), pot = new Map(Object.values(s.players).map((p) => [p.id, p.pot]));
    for (let m = 2; m <= 10; m++) { s.date = `${y}-${String(m).padStart(2, '0')}-01`; monthlyGrowth(s); }
    for (const p of Object.values(s.players)) {
      const d = p.ovr - was.get(p.id)!;
      const { lo, hi } = range.get(p.id)!, row = GROW.find(([a]) => ageOf(s, p) <= a)!;
      const g = pot.get(p.id)! - was.get(p.id)!, high = pot.get(p.id)! >= FAST.pot && g >= FAST.gap, [a, b] = ageOf(s, p) > 30 ? [0, 0] : high ? (g >= FAST.big ? FAST.top : FAST.add) : g <= SLOW.gap ? SLOW.add : [0, 0];
      if (hi === LEAP.hi) leap++; else expect([lo, hi]).toEqual([row[1] + a, Math.min(5, row[2] + b)]);
      if (ageOf(s, p) <= LEAP.age) all++;
      expect(d).toBeLessThanOrEqual(hi);
      if (was.get(p.id)! < 90) expect(d).toBeGreaterThanOrEqual(lo);
    }
  }
  expect(leap / all).toBeGreaterThan(0.02); expect(leap / all).toBeLessThan(0.04);
  // 이전 버전에서 시작한 해는 이미 오른 능력치를 깎지 않고 그때의 폭으로 마친다
  const p = Object.values(s.players).find((x) => ageOf(s, x) === 29 && x.ovr < 85)!; p.yr = { y: s.year, v: p.ovr - 5 }; const v = p.ovr;
  s.date = `${s.year}-10-01`; monthlyGrowth(s); expect(p.ovr).toBeGreaterThanOrEqual(v - 1);
});

test('유니폼: 고교·대학 선수는 지명된 날부터, 프로 선수는 이적하면 새 구단 유니폼을 입는다', () => {
  const s = make(31);
  s.date = '2027-09-12';
  const kids = (['고교', '대학'] as const).map((l) => sign(s, board(s).find((p) => p.school?.level === l)!));
  for (const p of kids) expect(kitOf(p, 'home')).toMatch(/^HS\d+$/);
  s.date = '2027-09-13'; runDraft(s);
  for (const p of kids) {
    expect(p.draft).toBeTruthy(); const club = p.draft!.teamId;
    expect(kitOf(p, 'home')).toBe(club + '-home');
    p.trust = 95;
    const n = createNegotiation(s, p, '신인', 2028); n.offers[0].salary = 6000; n.offers[0].bonus = 90000;
    expect(signDeal(s, n.id, club).ok).toBe(true);
    expect([p.status, p.school, kitOf(p, 'away')]).toEqual(['프로', undefined, club + '-away']);
  }
  // 이적: 무소속이 됐다가 다른 구단과 계약
  const p = kids[0], old = p.teamId!; toFree(s, p); expect(kitOf(p, 'home')).toBe('FREE');
  const n = createNegotiation(s, p, '입단', 2028), to = TEAMS.find((x) => x.id !== old)!.id;
  n.offers = [{ ...(n.offers[0] ?? { salary: 6000, bonus: 0, incentive: 0, years: 1, interest: 80, ceiling: 9000, rounds: 0, expires: '2028-01-01' }), teamId: to, salary: 20000 } as ClubOffer];
  expect(signDeal(s, n.id, to).ok).toBe(true); expect(kitOf(p, 'home')).toBe(to + '-home');
  // 입단을 거부한 고교생은 대학 유니폼
  const kid = Object.values(s.players).find((x) => x.status === '아마추어' && x.draft && x.school?.level === '고교')!; refuseRookie(s, kid); expect(kitOf(kid, 'home')).toMatch(/^HS\d+$/);
});

test('최종안을 받아도 재협상을 두 번까지 요청할 수 있고, 거듭할수록 확률이 낮아진다', () => {
  const s = make(24), o = { ...offer('SD'), final: true }, n = nego(s, o), t = pushTerms(n, o, 'firm'), base = clubOdds(s, o, t), cash = s.agency.cash; s.agency.ap = 5; s.negotiations = [n];
  expect(bargain(s, n.id, 'SD', 'firm').ok).toBe(false);
  expect(reopen(s, n.id, 'SD').ok).toBe(true); expect([n.offers[0].final, s.agency.ap]).toEqual([false, 4]);
  expect(clubOdds(s, n.offers[0], t)).toBeLessThan(base);
  expect(reopen(s, n.id, 'SD').ok).toBe(false);
  n.offers[0].final = true; expect(reopen(s, n.id, 'SD').ok).toBe(true); n.offers[0].final = true; expect(reopen(s, n.id, 'SD').ok).toBe(false);
  expect([s.agency.cash, n.status]).toEqual([cash, '진행']);
});
test('선수 설득은 거부한 조건에만 쓰고, 성공하면 희망 금액이 낮아진다', () => {
  let won = 0, lost = 0;
  for (let i = 0; i < 30; i++) {
    const s = make(24), o = { ...offer('SD'), final: true }, n = nego(s, o), p = s.players[n.playerId]; s.negotiations = [n]; s.agency.ap = 5; s.rng = i * 7919; p.agencyId = 'me';
    n.want = 1; expect(persuade(s, n.id, 'SD').msg).toMatch(/이미 동의/); expect(s.agency.ap).toBe(5);
    n.want = 10_000_000; const trust = p.trust;
    if (persuade(s, n.id, 'SD').ok) { won++; expect(n.want).toBe(9_200_000); } else { lost++; expect(n.want).toBe(10_000_000); expect(p.trust).toBeLessThan(trust); }
    expect(softBlock(s, n)).toMatch(/부터/); expect(n.status).toBe('진행');
  }
  expect(won).toBeGreaterThan(0); expect(lost).toBeGreaterThan(0);
});
