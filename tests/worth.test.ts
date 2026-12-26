/** 몸값: 신분별 금액, 예산 차단, 물가 안정, 사건에 따른 변동 */
import { expect, test } from 'vitest';
import { newGame } from '../src/engine/newGame';
import { nextDay } from '../src/engine/advance';
import type { GameState, Player } from '../src/engine/types';
import { ageOf, addDays } from '../src/engine/util';
import { clubLimit, createNegotiation, makeOffer, payroll, signDeal } from '../src/engine/negotiation';
import { declareFa } from '../src/engine/offseason';
import { fairSalary, startRelation } from '../src/engine/relations';
import { ensureMarket, hurtNudge, levelOf, nudge, revalue } from '../src/engine/market';
import { fairPay, FOREIGN, isAsia, payKind, sheetOf } from '../src/engine/worth';
import { estimate, flexOf, gradeLine, leagueSalary, LG0, marketSalary, marketValue, outlookOf, prizeOf, targetSalary, warOf } from '../src/engine/value';
import { LEAGUES } from '../src/engine/data/overseas';
import { TEAMS } from '../src/engine/data/teams';
import { emptyBat, emptyPit } from '../src/engine/stats';
import { fromJson, toJson } from '../src/save/db';

const make = (seed = 3) => newGame({ agentName: '가', agentAge: 30, agencyName: '나', difficulty: 'normal', slot: 1, seed });
const pros = (s: GameState) => Object.values(s.players).filter((p) => p.status === '프로' && p.nationality === '대한민국');
const mine = (s: GameState, p: Player) => { p.agencyId = 'me'; p.agent = { since: s.date, end: addDays(s.date, 900), fee: 5 }; p.trust = 80; startRelation(s, p); return p; };

test('계약 신분마다 다른 금액과 규정', () => {
  const s = make(), l = Object.values(s.players), by = (k: string) => l.filter((p) => payKind(p) === k);
  for (const k of ['신인', '육성선수', '재계약', 'FA', '방출 선수', '외국인 선수', '아시아쿼터', '해외 리그']) { expect(by(k).length, k).toBeGreaterThan(0); for (const p of by(k).slice(0, 30)) { const f = fairPay(s, p); expect(f.pay).toBeGreaterThanOrEqual(3000); expect(f.rule.length).toBeGreaterThan(5); } }
  for (const t of TEAMS) { const own = l.filter((p) => p.teamId === t.id && p.nationality !== '대한민국'); expect(own.filter(isAsia)).toHaveLength(1); expect(own.filter((p) => !isAsia(p))).toHaveLength(3); }
  for (const p of by('아시아쿼터')) { expect(p.contract!.salary).toBeLessThanOrEqual(FOREIGN.asia); expect(['일본', '호주', '대만']).toContain(p.nationality); }
  for (const p of by('외국인 선수')) expect(p.contract!.salary).toBeLessThanOrEqual(FOREIGN.first);
  // 시장 가치가 높아도 FA 자격이 없으면 연봉은 시장보다 낮다
  const young = by('재계약').filter((p) => p.service <= 3 && p.ovr >= 68); expect(young.length).toBeGreaterThan(0);
  for (const p of young) expect(targetSalary(s, p)).toBeLessThan(marketSalary(s, p));
});
test('나이, 건강, 성적에 따라 장기계약의 전망이 다르다', () => {
  const s = make(5), p = { ...pros(s).find((x) => x.pos === 'RF' && x.ovr >= 65)!, injuries: [], awards: [], career: [], lastOvr: undefined } as Player, at = (age: number, o: Partial<Player> = {}) => ({ ...p, birthYear: s.year - age, pot: p.ovr, ...o });
  expect(outlookOf(s, at(20), 5)).toBeGreaterThan(outlookOf(s, at(28), 5)); expect(outlookOf(s, at(28), 5)).toBeGreaterThan(outlookOf(s, at(33), 5)); expect(outlookOf(s, at(33), 4)).toBeGreaterThan(outlookOf(s, at(37), 4));
  const good = { year: s.year - 1, teamId: p.teamId, regDays: 180, salary: 1, awards: [], ovr: p.ovr, bat: { ...emptyBat(), g: 140, pa: 560, ab: 490, h: 165, d: 32, hr: 30, bb: 65, rbi: 100 } };
  // 성적과 건강을 지킨 노장은 나이만으로 크게 깎이지 않는다
  expect(marketSalary(s, at(36, { career: [good] }))).toBeGreaterThan(marketSalary(s, at(36)) * 1.15);
  expect(outlookOf(s, at(36, { career: [good] }), 3)).toBeGreaterThan(outlookOf(s, at(36), 3));
  expect(estimate(s, at(33, { injuries: [{ name: '무릎', from: `${s.year}-04-01`, days: 200 }] }))).toBeLessThan(estimate(s, at(33)) * 0.95);
});
test('포지션과 역할에 맞는 성적 평가', () => {
  const s = make(6), of = (pos: string) => pros(s).find((p) => p.pos === pos)!, bat = { ...emptyBat(), g: 140, pa: 560, ab: 500, h: 145, d: 25, hr: 15, bb: 55 }, L = { y: s.year, bat };
  const c = { ...of('C'), ratings: { ...of('C').ratings, defense: 75 } } as Player, b1 = { ...of('1B'), ratings: { ...of('1B').ratings, defense: 75 } } as Player;
  expect(gradeLine(c, L, LG0)!.v).toBeGreaterThan(gradeLine(b1, L, LG0)!.v); expect(warOf(c, L, LG0)!).toBeGreaterThan(warOf(b1, L, LG0)!);
  const rp = of('RP'), pit = { ...emptyPit(), g: 60, outs: 180, er: 22, h: 50, bb: 20, so: 60, bf: 250 };
  expect(gradeLine(rp, { y: s.year, pit: { ...pit, sv: 30 } }, LG0)!.v).toBeGreaterThan(gradeLine(rp, { y: s.year, pit }, LG0)!.v + 3);
  // 같은 성적이라도 타고투저인 해에는 투수를 더 높게 본다
  expect(gradeLine(rp, { y: s.year, pit }, { ...LG0, era: 5.6 })!.v).toBeGreaterThan(gradeLine(rp, { y: s.year, pit }, LG0)!.v);
  expect(gradeLine(rp, { y: s.year, pit: { ...pit, outs: 20 } }, LG0)).toBeNull();
  expect(flexOf({ ...of('SS'), ratings: { ...of('SS').ratings, defense: 80, speed: 80 } } as Player)).toEqual(['2B', '3B']);
});
test('리그마다 시세가 다르고, 국내 물가 보정은 해외 시세를 바꾸지 않는다', () => {
  const s = make(7), p = pros(s).sort((a, b) => b.ovr - a.ovr)[0], a = leagueSalary(s, p, LEAGUES.AMB), j = leagueSalary(s, p, LEAGUES.JPL), k = marketSalary(s, p);
  expect(a).toBeGreaterThan(j); expect(j).toBeGreaterThan(k);
  s.pay!.shift = 5; expect(leagueSalary(s, p, LEAGUES.AMB)).toBe(a); expect(marketSalary(s, p)).toBeLessThan(k * 0.8);
});
test('구단은 남은 예산을 넘겨 제안하거나 계약할 수 없다', () => {
  const s = make(9); s.date = `${s.year}-11-12`; const p = mine(s, pros(s).filter((x) => ageOf(s, x) <= 30).sort((a, b) => b.ovr - a.ovr)[0]); declareFa(s, p);
  for (const t of TEAMS) for (let i = 0; i < 5; i++) { const o = makeOffer(s, p, 'FA', t.id, 1.3); if (o && o.salary > 8000) expect(o.salary + o.bonus / o.years).toBeLessThanOrEqual(clubLimit(s, p, t.id) * 1.01); }
  let n = createNegotiation(s, p, 'FA', s.year + 1); for (let i = 0; i < 40 && !n.offers.some((o) => o.teamId.length === 2); i++) n = createNegotiation(s, p, 'FA', s.year + 1);
  const o = n.offers.find((x) => x.teamId.length === 2)!; s.teams[o.teamId].cap = payroll(s, o.teamId) + 5000;
  const r = signDeal(s, n.id, o.teamId); expect(r.ok).toBe(false); expect(r.msg).toMatch(/쓸 수 있는 금액/); expect(p.contract).toBeNull(); expect(s.ledger.some((l) => l.memo.includes('계약금'))).toBe(false);
});
test('사건은 시장 가치를 조금만 움직이고 까닭을 남긴다. 계약은 그대로다', () => {
  const s = make(10), p = pros(s).filter((x) => x.ovr >= 70)[0], v = marketValue(s, p), c = JSON.stringify(p.contract);
  hurtNudge(s, p, 40); expect(marketValue(s, p)).toBe(v);
  hurtNudge(s, p, 200); expect(marketValue(s, p)).toBeLessThan(v); expect(marketValue(s, p)).toBeGreaterThan(v * 0.9); expect(p.val!.log![0].t).toContain('장기 부상');
  for (let i = 0; i < 10; i++) nudge(s, p, -0.08, '점검'); expect(marketValue(s, p)).toBeGreaterThan(v * 0.88);
  expect(JSON.stringify(p.contract)).toBe(c);
  const w = sheetOf(s, p); expect(w.deal!.sure).toBeLessThanOrEqual(w.deal!.total); expect(w.value).toBe(marketValue(s, p));
  // 예전 저장에는 기준값이 없다. 열면 계약을 그대로 두고 채운다
  const old = JSON.parse(toJson(s)); const g = old.save; delete g.pay; for (const x of Object.values(g.players) as Player[]) delete x.val;
  const u = fromJson(JSON.stringify(old), 1); expect(u.players[p.id].contract).toEqual(p.contract); for (let i = 0; i < 3; i++) nextDay(u); expect(marketValue(u, u.players[p.id])).toBe(marketValue(s, p));
});
test('상을 받으면 몸값과 연봉 기준이 오르고 계약은 그대로다', () => {
  const s = make(12); s.date = `${s.year}-11-02`; const l = pros(s).filter((p) => p.ovr >= 62 && p.mv?.length && p.contract && !p.awards.some((a) => Number(a.slice(0, 4)) >= s.year - 2));
  const run = (id: string, awards: string[]) => { const c = fromJson(toJson(s), 1), p = c.players[id]; if (awards.length) mine(c, p); p.awards.push(...awards.map((a) => `${c.year} ${a}`)); const pay = marketSalary(c, p), aim = targetSalary(c, p), was = marketValue(c, p); revalue(c, 2); return { pay, aim, was, now: marketValue(c, p), c, p }; };
  const p = l[0]; p.contract!.salary = Math.round(marketSalary(s, p) / 3); // 한 해 4배 상한에 걸리지 않게
  const none = run(p.id, []), title = run(p.id, ['홈런왕']), mvp = run(p.id, ['MVP', '홈런왕', '베스트9 1루수']);
  expect(title.pay / none.pay).toBeGreaterThan(1.03); expect(mvp.pay / none.pay).toBeGreaterThan(1.18); expect(mvp.pay / none.pay).toBeLessThan(1.29); expect(mvp.aim).toBeGreaterThan(none.aim);
  expect(title.now).toBeGreaterThan(none.now); expect(mvp.now).toBeGreaterThan(title.now); expect(mvp.now).toBeLessThan(mvp.was * 1.7);
  expect(JSON.stringify(mvp.p.contract)).toBe(JSON.stringify(p.contract)); expect(mvp.p.val!.log![0].t).toBe('MVP 수상'); expect(mvp.c.news.some((n) => n.title === `${p.name}, 수상으로 몸값 상승`)).toBe(true);
  // 가치가 떨어질 노장도 상을 받은 해에는 오른다
  const old = [...l].sort((a, b) => a.birthYear - b.birthYear)[0]; old.birthYear -= 3; const o = run(old.id, ['다승왕']); expect(o.now).toBeGreaterThan(o.was); expect(prizeOf(o.p, o.c.year)).toBeCloseTo(0.05);
  // 국가대표 발탁만으로는 상으로 치지 않고, 효과는 해마다 줄어든다
  expect(prizeOf({ ...p, awards: [`${s.year} 국가대표`] }, s.year)).toBe(0);
  const at = (y: number) => marketSalary(s, { ...p, awards: [`${s.year - y} MVP`] }); expect(at(0)).toBeGreaterThan(at(1)); expect(at(1)).toBeGreaterThan(at(2)); expect(at(2)).toBeGreaterThan(at(3));
});
test('진행하던 커리어는 샐러리캡과 시장 가치만 오르고 계약과 만족도는 그대로다', () => {
  const s = make(14), p = pros(s).find((x) => x.ovr >= 72 && x.contract?.type === 'FA' && x.mv?.length)!, low = pros(s).find((x) => x.ovr <= 50 && x.mv?.length)!; delete s.wage;
  const was = JSON.stringify(Object.values(s.players).map((x) => x.contract)), cap = s.teams.SD.cap, v = p.mv!.at(-1)!.v, v0 = low.mv!.at(-1)!.v, fair = fairSalary(s, p);
  s.date = '2027-05-01'; ensureMarket(s);
  expect(s.teams.SD.cap / cap).toBeCloseTo(2.2, 1); expect(p.mv!.at(-1)!.v / v).toBeCloseTo(2.75, 1); expect(low.mv!.at(-1)!.v).toBe(v0); expect(JSON.stringify(Object.values(s.players).map((x) => x.contract))).toBe(was);
  expect(fair / fairSalary(s, p)).toBeCloseTo(2.75, 1);
  const again = JSON.stringify([s.teams, p.mv]); ensureMarket(s); expect(JSON.stringify([s.teams, p.mv])).toBe(again);
  p.contract!.signedOn = s.date; expect(fairSalary(s, p)).toBeCloseTo(fair, -1);
});
test('다섯 시즌이 지나도 연봉이 부풀지 않는다', () => {
  const s = make(11), avg = () => TEAMS.reduce((n, t) => n + payroll(s, t.id), 0) / 10; let first = 0;
  while (s.year < 2032 || s.date.slice(5) < '03-01') { s.agency.cash = 1e6; s.agency.overdue = 0; delete (s as { gameOver?: unknown }).gameOver; s.inbox = []; nextDay(s); if (s.date === '2028-03-01') first = avg(); }
  expect(avg() / first).toBeLessThan(1.25); expect(avg() / first).toBeGreaterThan(0.8); expect(levelOf(s)).toBeGreaterThan(60);
  const fa = pros(s).filter((p) => p.contract?.type === 'FA').map((p) => p.contract!.salary * (p.contract!.endYear - p.contract!.startYear + 1) + p.contract!.bonus); expect(fa.filter((v) => v >= 1000000).length).toBeLessThan(12);
  // 실제 KBO 규모: 구단 평균 총연봉 70억~140억
  expect(avg()).toBeGreaterThan(700000); expect(avg()).toBeLessThan(1400000);
}, 120000);
