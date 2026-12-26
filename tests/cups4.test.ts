/** 올림픽, 아시안게임, 아시아 넥스트컵: 일정, 선발, 소집, 메달과 병역 특례 */
import { expect, test } from 'vitest';
import { newGame } from '../src/engine/newGame';
import { cupBusy, cupDef, CUPS, intlDay, KR, krResult, nationals, nextCup } from '../src/engine/intl';
import { keyEvents, resolveInbox, nextDay } from '../src/engine/advance';
import { push } from '../src/engine/requests';
import { startRelation } from '../src/engine/relations';
import { canPlay } from '../src/engine/sim';
import { setSquad } from '../src/engine/season';
import { ageOf, addDays, addYears } from '../src/engine/util';
import { fromJson, toJson } from '../src/save/db';
import { COUNTRIES } from '../src/ui/Flag';
import { decide } from './bot';
import { newsArt } from '../src/ui/Art';
import type { CupKey, GameState } from '../src/engine/types';

const make = (k: CupKey, seed = 5) => {
  const s = newGame({ agentName: 'A', agentAge: 30, agencyName: 'B', difficulty: 'normal', slot: 1, seed }), y = { nx: 2027, og: 2028, ag: 2030, wc: 2030, pm: 2027, u18: 2027, u23: 2028 }[k], n = y - s.year;
  // 나이와 계약을 대회가 열리는 해에 맞춘다
  s.year = y; for (const p of Object.values(s.players)) { p.birthYear += n; delete p.duty; if (p.contract) { p.contract.startYear += n; p.contract.endYear += n; } }
  return s;
};
const day = (s: GameState, md: string) => { s.date = `${s.year}-${md}`; return intlDay(s); };
const run = (s: GameState, k: CupKey) => { const d = cupDef({ k }); day(s, d.pick!); day(s, addDays(`${s.year}-${d.days[0]}`, -2).slice(5)); d.days.forEach((x) => day(s, x)); return s.intl![0]; };

test('대회마다 정해진 해에만 열리고 일정표에 날짜 순서로 나온다', () => {
  const s = make('nx'), on = (y: number) => CUPS.filter((d) => d.on(y)).map((d) => d.k ?? '').join();
  expect([2027, 2028, 2029, 2030, 2032, 2034].map(on)).toEqual(['nx,u18,pm', 'og,,u23', 'nx,u18,', 'wc,ag,,u23', 'og,,u23', 'wc,ag,,u23']);
  s.date = '2027-05-01'; expect(CUPS.map((d) => nextCup(s, d))).toEqual(['2029-03-04', '2030-03-05', '2028-07-13', '2027-08-28', '2030-09-20', '2027-11-12', '2028-11-12', '2028-11-28']);
  s.year = 2028; const e = keyEvents(s); expect(e.map((x) => x.date)).toEqual([...e.map((x) => x.date)].sort()); expect(e.some((x) => x.name === '올림픽 개막')).toBe(true); expect(e.some((x) => x.name === '아시안게임 개막')).toBe(false);
  const art = (title: string) => newsArt({ category: '리그', title });
  expect(['대한민국, 2030 아시안게임 금메달', '일본, 2028 올림픽 금메달', '홍길동, 올림픽 동메달', '홍길동, 아시안게임 금메달', '2030 아시안게임 대표 24명 발표', '아시안게임 금메달, 대표 선수 20명 병역 특례'].map(art)).toEqual(['champion', 'league', 'hero', 'award', 'press', 'hero']);
  for (const d of CUPS) for (const n of d.pots.flat()) expect(COUNTRIES).toContain(n);
});
test('나이와 구단 제한을 지켜 뽑고, 소집된 동안 구단 경기에서 빠졌다가 돌아온다', () => {
  const s = make('ag'), d = cupDef({ k: 'ag' }); day(s, d.pick!);
  const t = s.intl![0], team = nationals(s, t), by = new Map<string, number>(); team.forEach((p) => by.set(p.teamId!, (by.get(p.teamId!) ?? 0) + 1));
  expect(team).toHaveLength(24); expect(Math.max(...by.values())).toBeLessThanOrEqual(3);
  expect(team.filter((p) => ageOf(s, p) > 25).length).toBeLessThanOrEqual(3); expect(team.every((p) => ageOf(s, p) <= 29 && p.nationality === KR)).toBe(true);
  const [a, b] = team; a.injury = { name: '염좌', until: '2099-01-01' } as never; b.squad = '1군'; expect(canPlay(s, b)).toBe(true);
  day(s, '09-18'); expect(t.squad).toHaveLength(24); expect(t.squad).not.toContain(a.id); expect(canPlay(s, b)).toBe(false); expect(cupBusy(s, b, '2030-09-22')).toBe(true); expect(b.awards).toContain('2030 아시안게임 국가대표');
  setSquad(s, b.teamId!, true); expect(b.squad).toBe('1군');
  expect(fromJson(toJson(s), 1).intl).toEqual(s.intl);
  d.days.forEach((x) => day(s, x)); expect(canPlay(s, b)).toBe(true); expect(b.called).toBeUndefined(); expect(b.intl!.at(-1)!.k).toBe('ag'); expect([t.squad, t.next, t.lines]).toEqual([undefined, undefined, undefined]);
  expect(t.games.map((g) => g.r)).toEqual([0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 5, 4]);
});
test('메달 기준을 채운 때만 병역 특례를 받고, 결과가 한쪽으로 쏠리지 않는다', () => {
  const out: Record<string, Record<string, number>> = {}, goals = { us: 0, them: 0, n: 0 };
  for (const k of ['og', 'ag', 'nx'] as CupKey[]) {
    const base = make(k); out[k] = {};
    for (let i = 0; i < 60; i++) {
      base.rng = i * 7919 + 13; base.id = `g${i}seed`; const s = structuredClone(base), t = run(s, k), r = krResult(t), d = cupDef(t); out[k][r] = (out[k][r] ?? 0) + 1;
      const free = d.free === 1 ? r === '금메달' : d.free === 3 ? /메달$/.test(r) : false, got = Object.values(s.players).filter((p) => p.duty?.medal);
      expect(got.length > 5).toBe(free); expect(got.every((p) => ageOf(s, p) < 29)).toBe(true); expect(t.free?.length ?? 0).toBe(got.length); if (free) expect(got[0].duty).toEqual({ done: true, medal: `${t.y} ${d.name} ${r}` });
      for (const g of t.games) if (g.a === KR || g.b === KR) { goals.n++; goals.us += g.a === KR ? g.as : g.bs; goals.them += g.a === KR ? g.bs : g.as; }
    }
  }
  console.log('CUPS', JSON.stringify(out), (goals.us / goals.n).toFixed(1), (goals.them / goals.n).toFixed(1));
  const rate = (k: string, l: string[]) => l.reduce((n, r) => n + (out[k][r] ?? 0), 0) / 60;
  expect(rate('ag', ['금메달'])).toBeGreaterThan(0.2); expect(rate('ag', ['금메달'])).toBeLessThan(0.75);
  expect(rate('og', ['금메달', '은메달', '동메달'])).toBeGreaterThan(0.12); expect(rate('og', ['금메달', '은메달', '동메달'])).toBeLessThan(0.7);
});
test('우리 선수에게 합류 상담이 오고, 쉬게 하면 명단에서 빠진다. 복무 중인 선수는 메달로 돌아온다', () => {
  const s = make('og'), d = cupDef({ k: 'og' }); day(s, d.pick!); const t = s.intl![0], [a, b] = nationals(s, t);
  a.birthYear = 2028 - 24;
  for (const p of [a, b]) { p.agencyId = 'me'; p.agent = { since: s.date, end: addYears(s.date, 3), fee: 5 }; startRelation(s, p); push(s, p, 'cup', { k: 'og' }); }
  b.duty = { until: '2029-06-01' };
  const ask = s.inbox.find((i) => i.playerId === a.id)!, trust = a.trust; expect(ask.body).toContain('동메달 이상을'); expect(resolveInbox(s, ask.id, 'rest').ok).toBe(true); expect(a.trust).toBeLessThan(trust);
  day(s, '07-11'); expect(t.squad).not.toContain(a.id); expect(t.squad).toContain(b.id); expect(s.inbox.some((i) => i.data?.kind === 'cup')).toBe(false);
  d.days.slice(0, 4).forEach((x) => day(s, x));
  // 결승에 오른 것으로 바꿔 은메달 이상을 보장한다
  t.games.filter((g) => g.r === 3).forEach((g, i) => { if (!i) { g.a = KR; g.as = 9; g.bs = 1; } else if (g.a === KR || g.b === KR) { g.a = '일본'; g.b = '미국'; } });
  const cash = s.agency.cash; day(s, d.days[4]); expect(krResult(t)).toMatch(/금메달|은메달/); expect(b.duty).toMatchObject({ done: true }); expect(a.duty).toBeUndefined(); expect(s.agency.cash).toBe(cash);
  expect(s.inbox.find((i) => i.playerId === b.id && i.type === 'notice')?.title).toContain('병역 특례 확정');
});
test('실제 진행에서도 넥스트컵과 다이아몬드컵이 차례로 열린다', () => {
  const s = newGame({ agentName: 'A', agentAge: 30, agencyName: 'B', difficulty: 'normal', slot: 1, seed: 9 });
  while (s.date < '2027-11-22') { decide(s); nextDay(s); }
  expect(s.intl!.map((t) => [t.k, !!t.win])).toEqual([['pm', true], ['u18', true], ['nx', true]]);
}, 120000);
