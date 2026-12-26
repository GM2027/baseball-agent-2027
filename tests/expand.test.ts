import { expect, test } from 'vitest';
import type { GameState, Player } from '../src/engine/types';
import { newGame } from '../src/engine/newGame';
import { nextDay, resolveInbox } from '../src/engine/advance';
import { dailyAds, offerAd, quitAd } from '../src/engine/ads';
import { brandBlock, clash, dailyBrands, dailyFans, freeDay, openBrand, planFan } from '../src/engine/brand';
import { clubView, comeHome, dailyPartners, dailyShow, giveAid, openShow, partnerList, showBlock, signPartner } from '../src/engine/bridge';
import { dailyAnniv, lookInto, mergeBlock, mergeView, takeOver } from '../src/engine/merge';
import { terminate } from '../src/engine/recruiting';
import { openBranch, seatRoom } from '../src/engine/branch';
import { isNative } from '../src/engine/foreign';
import { payCommissions } from '../src/engine/finance';
import { startRelation } from '../src/engine/relations';
import { aimOf, versus } from '../src/engine/rivals';
import { holdGala, ORDER } from '../src/engine/gala';
import { addDays, addYears } from '../src/engine/util';
import { upgrade } from '../src/save/migrate';
import { OVERSEAS_CLUBS } from '../src/engine/data/overseas';
import { devOf, resolveConvert } from '../src/engine/trainee';
import { play } from './bot';

const make = (seed = 3) => newGame({ agentName: '한결', agentAge: 30, agencyName: '한결 에이전시', difficulty: 'normal', slot: 1, seed, logo: 'kestrel' });
const take = (s: GameState, p: Player) => { p.agencyId = 'me'; p.agent = { since: s.date, end: addYears(s.date, 3), fee: 5 }; p.trust = 60; startRelation(s, p); return p; };
const stars = (s: GameState, n: number) => Object.values(s.players).filter((p) => p.status === '프로' && p.squad === '1군' && p.nationality === '대한민국' && !p.injury).sort((a, b) => b.ovr - a.ovr).slice(0, n).map((p) => take(s, p));
const keys = (s: GameState) => new Set(s.ledger.map((l) => l.key)).size === s.ledger.length;

test('광고: 세부 조건이 지급에 그대로 반영되고, 독점은 다른 광고를 막고, 해지는 한 번뿐이다', () => {
  let only = 0, up = 0, eased = 0;
  for (let seed = 1; seed <= 24; seed++) {
    const s = make(seed); s.id = `ad${seed}`; const [p] = stars(s, 1); p.fame = 75;
    if (!offerAd(s, p)) continue;
    const it = s.inbox.find((i) => i.type === 'sponsor')!, cash = s.agency.cash;
    if (it.options.some((o) => o.id === 'ease') && seed % 2) { const n = Number(it.data!.shoots); if (resolveInbox(s, it.id, 'ease').msg.includes('줄이고')) { eased++; expect(Number(it.data!.shoots)).toBeLessThanOrEqual(n); expect(it.data!.only).toBe(0); } }
    if (!s.inbox.includes(it)) continue;
    expect(s.agency.cash).toBe(cash); expect(resolveInbox(s, it.id, 'accept').ok).toBe(true);
    const a = s.ads[0]; for (const d of a.shoots!) { expect(d > s.date).toBe(true); expect(s.schedule.some((g) => g.d === d && (g.h === p.teamId || g.a === p.teamId))).toBe(false); }
    if (a.only) { only++; expect(offerAd(s, p)).toBe(false); }
    if (a.up) up++;
    if (seed % 3) { while (a.status === '진행') { s.date = addDays(s.date, 1); p.injury = null; p.squad = '1군'; dailyAds(s); } const bonus = a.bonus ? Math.round(a.total * 0.2) : 0; expect(a.earned + a.fee).toBe(a.total + bonus); }
    else { expect(quitAd(s, a.id).ok).toBe(true); expect(quitAd(s, a.id).ok).toBe(false); }
    expect(keys(s)).toBe(true);
  }
  expect(only).toBeGreaterThan(0); expect(up).toBeGreaterThan(3); expect(eased).toBeGreaterThan(0);
});

test('팬 활동과 브랜드: 겹치는 날을 피하고, 비용과 수수료는 한 번만 오간다', () => {
  const s = make(), [p, q] = stars(s, 2); s.date = '2027-05-03'; p.fame = 70;
  const d = freeDay(s, p, addDays(s.date, 1))!; expect(clash(s, p, d)).toBeNull();
  const game = s.schedule.find((g) => g.d > s.date && (g.h === p.teamId || g.a === p.teamId))!.d; expect(planFan(s, p.id, '팬 미팅', game).ok).toBe(false);
  const cash = s.agency.cash; expect(planFan(s, p.id, '팬 미팅', d).ok).toBe(true); expect(s.agency.cash).toBe(cash - 150); expect(planFan(s, p.id, '팬 미팅', addDays(d, 1)).ok).toBe(false); expect(clash(s, q, d)).toBe('다른 활동');
  s.date = d; const fame = p.fame; dailyFans(s); dailyFans(s); expect(p.fame).toBeGreaterThan(fame); expect(s.plans).toHaveLength(0);
  expect(planFan(s, p.id, '언론 인터뷰', freeDay(s, p, addDays(s.date, 1))!).ok).toBe(false);
  // 다치면 돌려받는다
  const e = freeDay(s, q, addDays(s.date, 1))!, c2 = s.agency.cash; expect(planFan(s, q.id, '자선 행사', e).ok).toBe(true); q.injury = { name: '염좌', until: addDays(e, 5) }; s.date = e; dailyFans(s); expect(s.agency.cash).toBe(c2);
  expect(brandBlock(s, p, '시그니처 장비')).toBeNull(); expect(openBrand(s, p.id, '시그니처 장비').ok).toBe(true); expect(openBrand(s, p.id, '응원 굿즈').ok).toBe(false);
  const b = p.brand!; for (let i = 0; i < 400 && p.brand; i++) { s.date = addDays(s.date, 1); dailyBrands(s); dailyBrands(s); }
  expect(p.brand).toBeUndefined(); expect(s.ledger.filter((l) => l.key.startsWith(`brand:${p.id}`))).toHaveLength(12); expect(b.fee).toBe(s.ledger.filter((l) => l.key.startsWith(`brand:${p.id}`)).reduce((n, l) => n + l.amount, 0)); expect(keys(s)).toBe(true);
});

test('선수가 떠나거나 입대하면 잡아 둔 활동을 취소하고 비용을 한 번만 돌려받는다', () => {
  const s = make(), [p, q] = stars(s, 2); s.date = '2027-05-03'; s.agency.cash = 90000;
  const c0 = s.agency.cash, d = freeDay(s, p, addDays(s.date, 1))!; expect(planFan(s, p.id, '팬 미팅', d).ok).toBe(true); expect(terminate(s, p.id).ok).toBe(true);
  expect(s.plans).toHaveLength(0); expect(s.ledger.filter((l) => l.key.startsWith('planx:')).map((l) => l.amount)).toEqual([150]); expect(clash(s, q, d)).not.toBe('다른 활동');
  const quit = s.ledger.filter((l) => l.key.startsWith('quit:')).reduce((n, l) => n + l.amount, 0); expect(s.agency.cash).toBe(c0 + quit);
  const e = freeDay(s, q, addDays(s.date, 1))!, c1 = s.agency.cash, fame = q.fame; expect(planFan(s, q.id, '팬 사인회', e).ok).toBe(true); q.duty = { from: s.date, until: '2028-11-30' }; s.date = e; dailyFans(s); dailyFans(s); expect([s.agency.cash, q.fame]).toEqual([c1, fame]); expect(keys(s)).toBe(true);
});

test('쇼케이스: 승인한 해에 한 번, 관심은 오르내리고 계약은 생기지 않는다', () => {
  let up = 0, down = 0;
  for (let seed = 1; seed <= 10; seed++) {
    const s = make(seed), men = stars(s, 4); s.agency.scope = 2; s.agency.scopeNew = true; s.date = '2027-10-20'; for (const p of men) { p.service = 8; p.ovr = 86; }
    expect(showBlock(s)).toBeNull(); const cash = s.agency.cash, negs = s.negotiations.length; expect(openShow(s, men.map((p) => p.id)).ok).toBe(true); expect(s.agency.cash).toBe(cash - 600); expect(openShow(s, [men[0].id]).ok).toBe(false);
    s.date = s.show!.d; dailyShow(s); dailyShow(s);
    expect(s.shows).toHaveLength(1); expect(showBlock(s)).toContain('이미'); expect(s.negotiations).toHaveLength(negs); expect(men.every((p) => p.teamId && p.status === '프로')).toBe(true);
    for (const r of s.shows![0].rows) { up += r.up; down += r.down; }
    const v = clubView(s, men[0], s.shows![0].clubs[0]); expect(JSON.stringify(v)).not.toContain('pot'); expect(v.level.length).toBeGreaterThan(1);
  }
  expect(up).toBeGreaterThan(0); expect(down).toBeGreaterThan(0);
});

test('제휴와 현지 지원: 수수료를 한 번만 나누고, 기간이 끝나면 저절로 이어지지 않는다', () => {
  const s = make(4), [p] = stars(s, 1), ny = OVERSEAS_CLUBS.find((c) => c.league === 'AMB')!.id; s.agency.reputation = 60; s.agency.cash = 20000;
  const x = partnerList(s, 'AMB').find((y) => y.ok)!; expect(signPartner(s, x.a.id).ok).toBe(true); expect(signPartner(s, partnerList(s, 'AMB').find((y) => y.ok && y.a.id !== x.a.id)!.a.id).ok).toBe(false);
  Object.assign(p, { status: '해외', overseas: ny, homeTeam: p.teamId, teamId: null, contract: { ...p.contract!, teamId: ny, salary: 100000, bonus: 0, startYear: 2027, endYear: 2029 }, adapt: { at: 'AMB', v: 40 } });
  s.date = '2027-05-05'; payCommissions(s); payCommissions(s); const fee = s.ledger.find((l) => l.key === `sal:${p.id}:2027-05`)!, cut = s.ledger.filter((l) => l.key === `pcut:${p.id}:2027-05`);
  expect(cut).toHaveLength(1); expect(-cut[0].amount).toBe(Math.floor((fee.amount * x.cut) / 100));
  expect(giveAid(s, p.id, 'talk').ok).toBe(true); expect(giveAid(s, p.id, 'talk').ok).toBe(false); expect(p.adapt!.v).toBe(47);
  expect(comeHome(s, p.id).ok).toBe(false); s.date = '2027-11-15'; const c = s.agency.cash; expect(comeHome(s, p.id).ok).toBe(true); expect([p.status, p.overseas, p.contract, s.agency.cash]).toEqual(['무소속', undefined, null, c]);
  s.date = s.partners![0].end; dailyPartners(s); expect(s.partners).toHaveLength(0); expect(keys(s)).toBe(true);
});

test('인수: 실사와 승인을 거쳐 동의한 선수만 오고, 돈은 한 번만 오가며 한 해에 한 번뿐이다', () => {
  const s = make(5); s.legacy.grade = 4; s.agency.reputation = 60; s.agency.cash = 500000; s.agency.office = 3;
  const r = [...s.rivals].filter((x) => !mergeBlock(s, x)).sort((a, b) => b.reputation - a.reputation)[0]; expect(r).toBeTruthy();
  expect(takeOver(s, r.id).ok).toBe(false); expect(lookInto(s, r.id).ok).toBe(true);
  const v = mergeView(s, r), yes = v.men.filter((x) => x.yes).map((x) => x.p.id), fees = v.men.map((x) => [x.p.id, x.p.agent?.fee]), cash = s.agency.cash, n = s.rivals.length;
  expect(takeOver(s, r.id).ok).toBe(true); expect(s.agency.cash).toBe(cash - v.net); expect(s.rivals).toHaveLength(n - 1);
  for (const [id, fee] of fees as [string, number][]) { const p = s.players[id]; if (yes.includes(id)) { expect(p.agencyId).toBe('me'); expect(p.agent!.fee).toBe(fee); expect(p.rel).toBeTruthy(); } else expect(p.agencyId).toBeNull(); }
  expect(s.rivals.every((x) => mergeBlock(s, x))).toBe(true); expect(keys(s)).toBe(true);
  for (let i = 0; i < 40; i++) { for (const it of [...s.inbox]) resolveInbox(s, it.id, it.type === 'bill' ? 'pay' : it.options.at(-1)!.id); nextDay(s); }
  expect(Object.values(s.players).some((p) => p.agencyId === r.id)).toBe(false);
});

test('인수: 현지 선수는 지사가 있을 때만 오고, 지사 정원을 넘기면 막힌다', () => {
  const s = make(5); s.legacy.grade = s.legacy.top = 6; s.agency.reputation = 80; s.agency.cash = 900000; s.agency.office = 3; s.agency.ap = 20;
  const r = s.rivals.find((x) => !mergeBlock(s, x))!, jp = Object.values(s.players).filter((p) => isNative(p) && p.status === '해외' && p.nationality === '일본').slice(0, 9);
  for (const p of Object.values(s.players)) if (p.agencyId === r.id) { p.agencyId = null; p.agent = null; }
  for (const p of jp) Object.assign(p, { agencyId: r.id, agent: { since: s.date, end: addYears(s.date, 2), fee: 5 }, trust: 20, personality: '야심', fame: 5 });
  expect(jp.length).toBe(9); expect(mergeView(s, r).men.some((x) => x.yes)).toBe(false);
  expect(openBranch(s, 'JPL').ok).toBe(true); expect(lookInto(s, r.id).ok).toBe(true); const n = mergeView(s, r).men.filter((x) => x.yes).length; expect(n).toBeGreaterThan(seatRoom(s, 'JPL'));
  const cash = s.agency.cash, no = takeOver(s, r.id); expect(no.ok).toBe(false); expect(no.msg).toContain('일본 지사'); expect(s.agency.cash).toBe(cash);
  s.agency.branch!.JPL!.lv = 2; if (seatRoom(s, 'JPL') >= n) { expect(takeOver(s, r.id).ok).toBe(true); expect(seatRoom(s, 'JPL')).toBeGreaterThanOrEqual(0); }
});
test('창립 기념과 시상식 부문, 영입 비교', () => {
  const s = make(6); s.year = 2032; s.date = '2032-01-04'; dailyAnniv(s); dailyAnniv(s); expect(s.annivs).toHaveLength(1); expect(s.legacy.queue.filter((q) => q.type === 'anniv')).toHaveLength(1);
  const back = upgrade(JSON.parse(JSON.stringify(s))); expect(back.annivs).toHaveLength(1); expect(ORDER).toHaveLength(8);
  const t = make(7); holdGala(t, 2027); expect(new Set(t.honors[0].win.map((w) => w.k)).size).toBe(t.honors[0].win.length);
  const p = Object.values(t.players).find((x) => x.status === '프로')!, r = t.rivals[0], v = versus(t, p, r, 5, 5); expect([...v.me, ...v.them].every((x) => x >= 0 && x <= 100)).toBe(true); expect(new Set(t.rivals.map(aimOf)).size).toBeGreaterThan(4);
});

test('새 업무를 모두 쓰며 두 해를 진행해도 장부와 소속이 어긋나지 않는다', () => {
  const s = make(8); play(s, 730);
  expect(keys(s)).toBe(true); expect(s.agency.cash).toBe(5000 + s.ledger.reduce((n, l) => n + l.amount, 0));
  for (const p of Object.values(s.players)) if (p.brand) expect(p.agencyId).toBe('me');
});

test('육성선수 입단 기록은 정식 선수가 된 뒤에도 남고, 지명 선수에게는 붙지 않는다', () => {
  const s = make(9), p = Object.values(s.players).find((x) => x.status === '프로' && x.draft && x.contract && x.contract.endYear >= s.year)!;
  expect(devOf(s, p)).toBeNull();
  const team = p.teamId!; take(s, p); delete p.draft; p.contract!.trainee = true; p.contract!.signedOn = '2026-10-02'; expect(devOf(s, p)).toEqual({ year: 2026, teamId: team });
  resolveConvert(s, p, { amount: 3300 } as never, 'accept'); expect(p.contract!.trainee).toBeUndefined(); expect(devOf(s, p)).toEqual({ year: 2026, teamId: team });
  // 기록이 없던 예전 저장은 전환 소식에서 찾는다
  delete p.entry; expect(devOf(s, p)?.teamId).toBe(team); s.news = []; expect(devOf(s, p)).toBeNull();
});
