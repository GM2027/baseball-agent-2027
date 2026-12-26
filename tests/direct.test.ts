import { expect, test } from 'vitest';
import { newGame } from '../src/engine/newGame';
import { board, draftHope, eligible, runDraft } from '../src/engine/draft';
import { directBlock, directNotice, directOthers, openDirect, returnHome } from '../src/engine/overseas';
import { toFree } from '../src/engine/draft';
import { farmCut, farmOffer, graduating } from '../src/engine/minors';
import { activeNeg, availableKind, signDeal, updateNegotiations } from '../src/engine/negotiation';
import { startRelation } from '../src/engine/relations';
import { OVERSEAS_CLUBS } from '../src/engine/data/overseas';
import { addYears } from '../src/engine/util';
import { clubLogo, setClubs, teamName } from '../src/engine/data/teams';
import { applyRosterPatch, clearPatch, exportRoster } from '../src/engine/rosterPatch';
import { applyEdit } from '../src/engine/editor';
import { readRosterZip, makeRosterZip } from '../src/save/rosterZip';
import { writeZip } from '../src/save/zip';
import { fromJson, toJson } from '../src/save/db';
import { emptyBat } from '../src/engine/stats';
import { futName } from '../src/engine/futures';
import { FARM_CLUBS, farmTitle } from '../src/engine/data/farm';
import type { GameState, Player } from '../src/engine/types';

const make = (date = '07-01') => { const s = newGame({ agentName: 'A', agentAge: 30, agencyName: 'B', difficulty: 'normal', slot: 1, seed: 5 }); s.agency.scope = 2; s.agency.ap = 10; s.date = `${s.year}-${date}`; return s; };
const senior = (s: GameState, level: '고교' | '대학' = '고교', ovr = 57) => {
  const p = Object.values(s.players).find((x) => graduating(x) && x.school!.level === level && x.agencyId !== 'me')!;
  Object.assign(p, { ovr, pot: ovr + 24, personality: '성실', agencyId: 'me', agent: { since: s.date, end: addYears(s.date, 9), fee: 5 }, trust: 90 }); startRelation(s, p);
  return p;
};
/** 제안을 확실히 받은 협상 */
function talk(s: GameState, p: Player) {
  expect(openDirect(s, p.id).ok).toBe(true);
  const n = activeNeg(s, p.id)!;
  n.offers = OVERSEAS_CLUBS.flatMap((c) => farmOffer(s, p, c.id) ?? []).slice(0, 3);
  expect(n.offers.length).toBeGreaterThan(0);
  return n;
}

test('졸업반 소속 선수만, 6월 1일부터 드래프트 전날까지, 유망 에이전시부터 한 해 한 번 알아볼 수 있다', () => {
  const s = make('05-31'), p = senior(s), young = Object.values(s.players).find((x) => x.status === '아마추어' && x.school!.level === '고교' && x.school!.grade < 3)!;
  expect(directBlock(s, p)).toBe('6월 1일부터'); s.date = `${s.year}-06-01`; expect(directBlock(s, p)).toBeNull();
  s.agency.scope = 0; expect(directBlock(s, p)).toBe('유망 에이전시부터'); s.agency.scope = 2;
  young.agencyId = 'me'; expect(directBlock(s, young)).toContain('고교 3학년'); expect(farmOffer(s, young, 'AMB-NY')).toBeNull();
  directNotice(s); expect(s.inbox.filter((i) => i.playerId === p.id && i.title.includes('해외 직행'))).toHaveLength(1);
  const cash = s.agency.cash; expect(openDirect(s, p.id).ok).toBe(true);
  expect([s.agency.ap, s.agency.cash, p.status, p.contract]).toEqual([8, cash, '아마추어', null]);
  expect(activeNeg(s, p.id)).toMatchObject({ kind: '해외', startYear: s.year + 1, deadline: `${s.year}-09-12` });
  expect(openDirect(s, p.id).ok).toBe(false); s.date = `${s.year}-09-13`; expect(directBlock(s, p)).toBe('드래프트 전날까지만 가능');
});
test.each(['고교', '대학'] as const)('%s 선수가 계약하면 드래프트에서 빠지고 내년부터 해외 하부리그에서 뛴다', (level) => {
  const s = make(), p = senior(s, level), school = p.school!.name, n = (Object.assign(p, { minorBat: { ...emptyBat(), pa: 20 } }), talk(s, p)), o = n.offers[0];
  expect(n.offers.every((x) => x.farm && x.bonus >= 2500 && x.years >= 1)).toBe(true); expect(n.want).toBeGreaterThan(3000); expect(draftHope(s, p)).toBeGreaterThan(0);
  expect(signDeal(s, n.id, o.teamId).ok).toBe(true);
  expect(p).toMatchObject({ status: '해외', teamId: null, overseas: o.teamId, minor: { at: o.farm }, contract: { startYear: s.year + 1, farm: o.farm } });
  expect([p.school, p.draft, eligible(p, s.year), board(s).includes(p)]).toEqual([undefined, undefined, false, false]); expect(p.past!.some((x) => x.name === school)).toBe(true); expect([p.minorBat, p.youth!.at(-1)!.at.startsWith(school)]).toEqual([undefined, true]); // 학교 성적은 학생 기록으로 남는다
  expect(s.news[0].body).toContain('해외로 직행'); expect(s.legacy.queue.filter((q) => q.type === 'deal').map((q) => q.id.split('|')[5])).toEqual(['abroad']);
  s.date = `${s.year}-09-13`; runDraft(s); expect(s.draft!.picks.some((x) => x.id === p.id)).toBe(false);
  s.year++; expect(farmCut(s, p)).toBe(false);
  s.year = p.contract!.endYear; s.date = `${s.year}-11-08`; returnHome(s, toFree); expect(p.status).toBe('무소속'); expect(availableKind(s, p)?.kind).toBe('입단');
});
test('계약하지 않으면 협상이 끝나고 드래프트에 그대로 나간다', () => {
  const s = make(), p = senior(s), n = talk(s, p);
  s.date = `${s.year}-09-13`; expect(board(s)).toContain(p); runDraft(s);
  expect(n.status).toBe('종료'); expect(s.inbox.some((i) => i.negId === n.id)).toBe(false); expect(s.draft!.picks.some((x) => x.id === p.id)).toBe(true); expect(availableKind(s, p)?.kind).toBe('신인');
  const t = make(), q = senior(t), m = talk(t, q); t.date = `${t.year}-09-13`; updateNegotiations(t); expect([m.status, q.status]).toEqual(['종료', '아마추어']);
});
test('다른 에이전시의 졸업반도 드물게 직행하고, 저학년과 우리 선수는 건드리지 않는다', () => {
  const s = make('08-20'), mine = senior(s), before = new Set(Object.values(s.players).filter(graduating).map((p) => p.id));
  for (let i = 0; i < 6; i++) directOthers(s);
  const gone = Object.values(s.players).filter((p) => before.has(p.id) && p.status === '해외');
  expect(gone.length).toBeGreaterThan(0); expect(gone.length).toBeLessThan(before.size / 3); expect(gone.every((p) => p.minor?.at && !p.school)).toBe(true); expect(mine.status).toBe('아마추어');
});

test('상무와 울산의 이름과 로고를 로스터 패치와 에디터로 바꾸고 되돌린다', async () => {
  const s = make(), logo = 'data:image/png;base64,QQ==', put = (teams: object[]) => applyRosterPatch(s, { type: 'baseball-agent-roster', teams });
  const r = put([{ id: 'SM', name: '국군 이글스', logo }, { id: 'UL', name: '울산 웨일즈' }]);
  expect([r.clubs, r.logos]).toEqual([2, 1]); expect(s.labels).toBeUndefined();
  setClubs(r.state); expect([futName('SM'), teamName('SM'), futName('UL'), clubLogo('SM')]).toEqual(['이글스', '국군 이글스', '웨일즈', logo]);
  const back = fromJson(toJson(r.state), 1); expect(back.labels).toEqual(r.state.labels);
  expect(exportRoster(r.state).teams!.filter((t) => t.id === 'SM' || t.id === 'UL').map((t) => t.name)).toEqual(['국군 이글스', '울산 웨일즈']);
  expect(() => applyRosterPatch(s, exportRoster(s))).not.toThrow(); expect(applyRosterPatch(s, exportRoster(s)).clubs).toBe(0);
  expect(() => put([{ id: 'SM', stadium: '구장' }])).toThrow('이름, 색, 로고만'); expect(() => put([{ id: 'SM', name: '울산' }])).toThrow('같은 이름');
  clearPatch(r.state); setClubs(r.state); expect([futName('SM'), clubLogo('SM')]).toEqual(['상무', undefined]);
  const only = await readRosterZip(writeZip([{ name: 'logos/ul.png', data: new Uint8Array([65]) }]).buffer as ArrayBuffer, async () => logo); expect(only.teams).toEqual([{ id: 'UL', logo }]);
  // futures_assets 폴더의 상무와 울산 로고도 읽고, 그 폴더의 다른 그림은 건너뛴다
  const fut = await readRosterZip(writeZip(['v4.6/futures_assets/SM.png', 'v4.6/futures_assets/ul.png', 'v4.6/futures_assets/guide.png'].map((name) => ({ name, data: new Uint8Array([65]) }))).buffer as ArrayBuffer, async () => logo); expect(fut.teams).toEqual([{ id: 'SM', logo }, { id: 'UL', logo }]);
  expect(new TextDecoder().decode(makeRosterZip(s))).toBeTruthy();
  applyEdit(s, { t: 'club', id: 'UL', set: { name: '울산 돌핀스', short: '돌핀스', logo } }); setClubs(s); expect([futName('UL'), clubLogo('UL')]).toEqual(['돌핀스', logo]); setClubs();
});

test('미국 하부리그와 일본 2군도 단계마다 구단과 리그의 이름, 색, 로고를 로스터 ZIP으로 바꾸고 되돌린다', async () => {
  const s = make(), logo = 'data:image/png;base64,QQ==', ids = ['AAA', 'AA', 'HA', 'SA', 'RK', 'JDL'].map((k) => FARM_CLUBS.find((c) => c.level === k)!.id);
  const roster = { type: 'baseball-agent-roster', overseas: ids.map((id, i) => ({ id, name: `가상 구단${'가나다라마바'[i]}`, short: `구단${'가나다라마바'[i]}`, color: '#123456' })), leagues: [{ id: 'APDL', name: '성장 리그' }, { id: 'JDL', name: '새싹 리그' }] };
  const zip = writeZip([{ name: 'roster.json', data: new TextEncoder().encode(JSON.stringify(roster)) }, ...[...ids, 'APDL', 'JDL'].map((id) => ({ name: `logos/${id}.png`, data: new Uint8Array([65]) }))]);
  const r = applyRosterPatch(s, await readRosterZip(zip.buffer as ArrayBuffer, async () => logo));
  expect([r.clubs, r.leagues, r.logos]).toEqual([6, 2, 8]);
  setClubs(r.state); ids.forEach((id, i) => { expect([teamName(id), clubLogo(id), FARM_CLUBS.find((c) => c.id === id)!.color]).toEqual([`가상 구단${'가나다라마바'[i]}`, logo, '#123456']); });
  expect([farmTitle('AAA'), farmTitle('JDL'), clubLogo('APDL')]).toEqual(['성장 리그 AAA', '새싹 리그', logo]);
  expect(exportRoster(s).overseas!.filter((x) => FARM_CLUBS.some((c) => c.id === x.id))).toHaveLength(FARM_CLUBS.length);
  clearPatch(r.state); setClubs(r.state); expect(teamName(ids[0])).not.toContain('가상 구단'); expect(farmTitle('JDL')).toBe('JDL'); setClubs();
});
