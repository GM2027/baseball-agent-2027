import { expect, test } from 'vitest';
import { abroadPairs, abroadStandings, GAMES, HALF, halfTable, playAbroad, twSeeds } from '../src/engine/abroad';
import { advance, resolveInbox } from '../src/engine/advance';
import { GROUPS, inCurrency, LEAGUES, leagueOf, OVERSEAS_CLUBS } from '../src/engine/data/overseas';
import { isNative, osHold, quotaMen, toTaiwan, TW_ROSTER } from '../src/engine/foreign';
import { foreignLeft, overseasInterest, TW_FOREIGN } from '../src/engine/interest';
import { createNegotiation } from '../src/engine/negotiation';
import { quotaOffers, retireAndRelease } from '../src/engine/offseason';
import { landText } from '../src/engine/taste';
import { newGame } from '../src/engine/newGame';
import { applyRosterPatch, exportRoster } from '../src/engine/rosterPatch';
import { setClubs, TEAMS, teamName } from '../src/engine/data/teams';
import { isAsia, FOREIGN } from '../src/engine/worth';
import { ageOf } from '../src/engine/util';
import { fromJson, toJson } from '../src/save/db';
import type { GameState, Player } from '../src/engine/types';
import { hasCrest } from '../src/ui/Crest';

const make = (seed = 5) => newGame({ agentName: 'A', agentAge: 30, agencyName: 'B', difficulty: 'normal', slot: 1, seed });
const tw = (s: GameState) => Object.values(s.players).filter((p) => p.nationality === '대만' && leagueOf(p.overseas)?.id === 'TWL');
const ids = GROUPS.TWL[0].ids;

test('여섯 구단이 신인부터 베테랑까지 자리마다 한 명씩 갖추고, 얼굴은 대만 사진을 쓴다', () => {
  const s = make(), l = tw(s); expect(l).toHaveLength(6 * TW_ROSTER.length); expect(new Set(l.map((p) => p.name)).size).toBe(l.length);
  for (const id of ids) { expect(l.filter((p) => p.overseas === id).map((p) => p.pos).sort()).toEqual([...TW_ROSTER].sort()); expect(hasCrest(id)).toBe(true); expect(foreignLeft(s, id)).toBeGreaterThanOrEqual(1); }
  const ages = l.map((p) => ageOf(s, p)); expect(Math.min(...ages)).toBeLessThanOrEqual(20); expect(Math.max(...ages)).toBeGreaterThanOrEqual(34);
  for (const p of l) { expect(p.faceId![0]).toBe('w'); expect(p.contract!.salary).toBeGreaterThanOrEqual(LEAGUES.TWL.min); expect(isNative(p)).toBe(true); }
  // 국내 1군보다 낮은 수준
  const kr = Object.values(s.players).filter((p) => p.status === '프로' && p.squad === '1군'), mean = (a: Player[]) => a.reduce((n, p) => n + p.ovr, 0) / a.length;
  expect(mean(l)).toBeLessThan(mean(kr) - 1.5);
  expect(inCurrency(LEAGUES.TWL, 4200)).toBe('100만 대만 달러');
});
test('전반기와 후반기 60경기씩 치르고, 가을 야구 세 팀과 우승이 규정대로 정해진다', () => {
  for (const seed of [1, 2, 3, 4]) {
    const s = make(seed); s.date = '2027-10-28'; playAbroad(s);
    const all = abroadStandings(s, ids), a = halfTable(s, 1), b = halfTable(s, 2);
    expect(all.every((t) => t.w + t.l + t.t === GAMES.TWL)).toBe(true); for (const t of [...a, ...b]) expect(t.w + t.l + t.t).toBe(HALF);
    for (const id of ids) { const f = (l: typeof a) => l.find((t) => t.id === id)!; expect(f(a).w + f(b).w).toBe(f(all).w); }
    const [x, y, z] = twSeeds(s); expect(new Set([x, y, z]).size).toBe(3); expect([a[0].id, b[0].id]).toContain(x);
    if (a[0].id !== b[0].id) expect([x, y].sort()).toEqual([a[0].id, b[0].id].sort());
    const log = s.osLog![0]; expect(log.semi!.g[0]).toBe(3); expect([y, z]).toContain(log.semi!.id); expect([log.win.TWL.id, log.win.TWL.lose].sort()).toEqual([x, log.semi!.id].sort()); expect(log.win.TWL.g[0]).toBe(4);
  }
  for (let k = 0; k < GAMES.TWL; k++) expect(new Set(abroadPairs('TWL', k).flat()).size).toBe(6);
});
test('대만 리그가 없던 저장도 커리어를 그대로 두고 선수단과 올해 순위를 채운다', () => {
  const s = make(); s.date = '2027-07-10'; playAbroad(s);
  for (const p of tw(s)) delete s.players[p.id];
  for (const id of ids) delete s.os!.rec[id]; delete s.os!.half; for (const d of s.os!.days) d.g = d.g.filter((g) => !g[0].startsWith('TWL'));
  const was = new Map(Object.values(s.players).map((p) => [p.id, JSON.stringify([p.ovr, p.pot, p.contract, p.faceId, p.career.length])])), us = JSON.stringify(s.os!.rec['AMB-NY']);
  const g = fromJson(toJson(s), 1); expect(tw(g)).toHaveLength(84); for (const [id, v] of was) { const p = g.players[id]; expect(JSON.stringify([p.ovr, p.pot, p.contract, p.faceId, p.career.length])).toBe(v); }
  expect([g.agency.cash, g.ledger.length, g.rng]).toEqual([s.agency.cash, s.ledger.length, s.rng]);
  g.date = '2027-07-11'; playAbroad(g); expect(abroadStandings(g, ids).every((t) => t.w + t.l + t.t >= HALF)).toBe(true); expect(halfTable(g, 1).every((t) => t.w + t.l + t.t === HALF)).toBe(true);
  expect(JSON.stringify(g.os!.rec['AMB-NY'])).not.toBe(undefined); expect(us).toBeTruthy();
});
test('외국인 자리가 찬 구단은 관심을 보이지 않고, 소속이 없는 한국 선수는 대만 구단의 제안을 받는다', () => {
  let got = 0;
  for (const seed of [11, 12, 13, 14, 15, 16]) {
    const s = make(seed), l = Object.values(s.players).filter((p) => p.status === '프로' && p.nationality === '대한민국' && p.service >= 2 && p.ovr >= 69 && p.ovr <= 73), p = l[0]; s.agency.scope = 2; s.agency.scopeNew = true;
    Object.assign(p, { status: '무소속', teamId: null, contract: null, agencyId: 'me', agent: { since: s.date, end: '2030-12-31', fee: 5 }, formerTeam: 'SD' }); s.date = '2027-11-10';
    const n = createNegotiation(s, p, '입단', 2028); for (const o of n.offers.filter((x) => leagueOf(x.teamId)?.id === 'TWL')) { got++; expect(o.salary).toBeGreaterThanOrEqual(LEAGUES.TWL.min); expect(o.years).toBeLessThanOrEqual(3); expect(foreignLeft(s, o.teamId)).toBeGreaterThan(0); }
    const id = ids[0]; for (const q of l.slice(1, 1 + foreignLeft(s, id))) expect(toTaiwanAt(s, q, id)).toBe(true);
    expect(foreignLeft(s, id)).toBe(0); expect(overseasInterest(s, p, id)).toBe(0); expect(landText(s, p).split(' > ')).toHaveLength(3);
  }
  expect(got).toBeGreaterThan(0); expect(TW_FOREIGN).toBe(4);
});
const toTaiwanAt = (s: GameState, p: Player, id: string) => { const ok = toTaiwan(s, p); p.overseas = id; return ok; };
test('우리 대만 선수: 세 시즌을 채우면 해외로 나갈 수 있고, 아시아쿼터 제안은 승인해야 체결된다', () => {
  const s = make(3), p = quotaMen(s)[0]; expect(p).toBeTruthy(); Object.assign(p, { agencyId: 'me', agent: { since: s.date, end: '2031-12-31', fee: 5 }, trust: 80 }); p.birthYear = s.year - 26; s.date = '2027-11-25';
  expect(osHold(s, p)).toMatchObject({ club: p.overseas, away: true });
  const drop = Object.values(s.players).find((x) => x.status === '프로' && isAsia(x))!, team = drop.teamId!; delete s.players[drop.id];
  quotaOffers(s); const it = s.inbox.find((x) => x.type === 'aq')!; expect(it.playerId).toBe(p.id); expect(p.status).toBe('해외');
  const cash = s.agency.cash; expect(resolveInbox(s, it.id, 'sign').ok).toBe(true);
  expect([p.status, p.teamId, p.agencyId, isAsia(p)]).toEqual(['프로', team, 'me', true]); expect(p.contract!.salary).toBeLessThanOrEqual(FOREIGN.asia); expect(s.agency.cash).toBe(cash);
  s.year = 2028; s.date = '2028-11-06'; retireAndRelease(s); expect([p.status, p.agencyId, leagueOf(p.overseas)?.id, p.contract!.endYear]).toEqual(['해외', 'me', 'TWL', 2028]);
});
test('한 시즌이 지나면 대만 리그 시상이 기록되고 빈자리는 신인으로 다시 찬다', () => {
  const s = make(9); s.agency.cash = 1e6; for (let i = 0; i < 600 && s.date < '2028-01-05'; i++) { const b = s.inbox.filter((x) => x.blocking); for (const x of b) resolveInbox(s, x.id, x.options[0].id); advance(s, 'day'); }
  expect(s.date >= '2028-01-02').toBe(true); expect(s.osLog![0].tw!.map((x) => x[0])).toContain('MVP'); for (const [, , , c] of s.osLog![0].tw!) expect(ids).toContain(c);
  for (const id of ids) expect(tw(s).filter((p) => p.overseas === id).length).toBeGreaterThanOrEqual(TW_ROSTER.length);
  expect(new Set(s.ledger.map((l) => l.key)).size).toBe(s.ledger.length); expect(fromJson(toJson(s), 1).osLog).toEqual(s.osLog);
  for (const t of TEAMS) expect(Object.values(s.players).filter((p) => p.teamId === t.id && isAsia(p) && p.status === '프로')).toHaveLength(1);
}, 60000);
test('로스터 패치로 대만 구단, 2군, 리그 이름과 로고를 바꾼다', () => {
  const s = make(), x = exportRoster(s); expect(x.overseas!.filter((c) => c.id!.startsWith('TWL-'))).toHaveLength(6); expect(x.overseas!.filter((c) => c.id!.startsWith('TDL-'))).toHaveLength(6); expect(x.leagues!.map((l) => l.id)).toEqual(expect.arrayContaining(['TWL', 'TDL']));
  const r = applyRosterPatch(s, { type: 'baseball-agent-roster', players: [], overseas: [{ id: 'TWL-TC', name: '타이중 테스트' }, { id: 'TDL-TP', logo: 'data:image/png;base64,AAAA' }], leagues: [{ id: 'TWL', name: '새 대만 리그' }, { id: 'TDL', name: '새 2군' }] });
  setClubs(r.state); expect([teamName('TWL-TC'), LEAGUES.TWL.name]).toEqual(['타이중 테스트', '새 대만 리그']); setClubs(); expect(LEAGUES.TWL.name).toBe('TPB');
  expect(OVERSEAS_CLUBS.filter((c) => c.league === 'TWL')).toHaveLength(6);
});
test('대만으로 옮긴 선수에게는 앞 구단에 대한 이적 희망이 남지 않는다', () => {
  const s = newGame({ agentName: 'T', agentAge: 30, agencyName: 'T', difficulty: 'normal', slot: 1, seed: 8 }), p = Object.values(s.players).find((x) => x.status === '프로' && x.nationality === '대만') ?? Object.values(s.players).find((x) => x.status === '프로' && x.nationality !== '대한민국')!;
  p.nationality = '대만'; p.agencyId = 'me'; p.rel = { deal: 50, club: 20, asked: {}, want: s.date, woe: 3, at: p.teamId!, play: 20 } as unknown as Player['rel'];
  expect(toTaiwan(s, p, 0)).toBe(true); expect(p.status).toBe('해외'); expect([p.rel!.want, p.rel!.woe, p.rel!.play]).toEqual([undefined, undefined, 50]);
});
