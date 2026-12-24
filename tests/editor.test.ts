import { afterEach, describe, expect, test } from 'vitest';
import { applyEdit, compare, dropEdits, finish, FREE, placeOf, problems, replay, type Edit, type Step } from '../src/engine/editor';
import { RULES, setClubs, TEAM } from '../src/engine/data/teams';
import { baseData, newGame } from '../src/engine/newGame';
import { advance } from '../src/engine/advance';
import { ageOf } from '../src/engine/util';
import { faNeed } from '../src/engine/value';
import type { GameState, Player } from '../src/engine/types';

const make = (seed = 11) => newGame({ agentName: '한결', agentAge: 30, agencyName: '테스트', difficulty: 'normal', slot: 1, seed });
const step = (e: Edit): Step => ({ e, label: e.t });
const pro = (s: GameState, f: (p: Player) => boolean = () => true) => Object.values(s.players).find((p) => p.status === '프로' && p.nationality === '대한민국' && !p.nextContract && f(p))!;
const run = (s: GameState, ...e: Edit[]) => replay(s, e.map(step));
const roster = (players: object[], more = {}) => ({ type: 'baseball-agent-roster' as const, players, ...more }) as never;
afterEach(() => setClubs());

describe('에디터', () => {
  test('저장하기 전에는 원본이 바뀌지 않고, 취소하면 그대로 돌아온다', () => {
    const s = make(), was = JSON.stringify(s), p = pro(s);
    const list = [step({ t: 'player', ids: [p.id], set: { name: '김에디', ovr: 80, pot: 90, age: 25, no: 7, salary: 50000 } }), step({ t: 'club', id: 'SD', set: { name: '서울 별빛', stadium: '별빛 구장', cap: 1500000 } }), step({ t: 'agency', set: { cash: 99999 } })];
    const d = replay(s, list), q = d.players[p.id];
    expect(JSON.stringify(s)).toBe(was);
    expect([q.name, q.ovr, q.pot, ageOf(d, q), q.no, q.contract!.salary]).toEqual(['김에디', 80, 90, 25, 7, 50000]);
    expect([TEAM.SD.name, d.teams.SD.cap, d.agency.cash]).toEqual(['서울 별빛', 1500000, 99999]);
    expect(d.ledger.reduce((n, x) => n + x.amount, 0) - s.ledger.reduce((n, x) => n + x.amount, 0)).toBe(99999 - s.agency.cash);
    expect(compare(s, d).map((x) => x.kind).sort()).toEqual(['구단', '선수', '에이전시']);
    expect(compare(s, replay(s, []))).toEqual([]);
    expect(compare(s, replay(s, dropEdits(list, p.id))).map((x) => x.kind).sort()).toEqual(['구단', '에이전시']);
  });
  test('소속 이동, 방출, FA, 은퇴, 군 복무, 에이전시 변경', () => {
    const s = make(), p = pro(s, (x) => x.teamId === 'SD'), ids = [p.id];
    const moved = run(s, { t: 'move', ids, to: 'BT' }).players[p.id];
    expect([moved.teamId, moved.contract!.teamId, moved.contract!.endYear]).toEqual(['BT', 'BT', p.contract!.endYear]);
    const us = run(s, { t: 'move', ids, to: 'AMB-NY' }).players[p.id];
    expect([us.status, us.overseas, us.teamId]).toEqual(['해외', 'AMB-NY', null]);
    const free = run(s, { t: 'move', ids, to: FREE }).players[p.id];
    expect([free.status, free.contract, placeOf(free)]).toEqual(['무소속', null, FREE]);
    expect(run(s, { t: 'fa', ids }).players[p.id].faMarket).toBe(true);
    expect(run(s, { t: 'retire', ids }).players[p.id].status).toBe('은퇴');
    const army = run(s, { t: 'player', ids, set: { duty: '복무 중' } });
    expect(army.players[p.id].duty!.until! > s.date).toBe(true);
    const mine = run(s, { t: 'agent', ids, to: 'me', fee: 4 });
    expect([mine.players[p.id].agencyId, mine.players[p.id].agent!.fee]).toEqual(['me', 4]);
    expect(run(mine, { t: 'agent', ids, to: 'none' }).players[p.id].agent).toBeNull();
    expect(run(s, { t: 'del', ids }).players[p.id]).toBeUndefined();
  });
  test('일괄 수정은 지금 값에 더한다', () => {
    const s = make(), l = Object.values(s.players).filter((p) => p.teamId === 'SD' && p.status === '프로' && p.ovr < 80).slice(0, 5), ids = l.map((p) => p.id);
    const d = run(s, { t: 'shift', ids, by: { ovr: 3, salaryPct: 10 } });
    for (const p of l) { expect(d.players[p.id].ovr).toBe(p.ovr + 3); expect(d.players[p.id].contract!.salary).toBeGreaterThanOrEqual(p.contract!.salary); }
  });
  test('잘못된 값은 거절한다', () => {
    const s = make(), id = pro(s).id;
    for (const e of [{ t: 'player', ids: [id], set: { ovr: 120 } }, { t: 'player', ids: [id], set: { name: '  ' } }, { t: 'player', ids: [id], set: { salary: 1 } }, { t: 'player', ids: ['x'], set: { age: 20 } }, { t: 'move', ids: [id], to: 'ZZ' }, { t: 'agency', set: { name: s.rivals[0].name } }, { t: 'rules', set: { games: 100 } }, { t: 'club', id: 'SD', set: { fame: 200 } }] as Edit[]) expect(() => applyEdit(structuredClone(s), e), JSON.stringify(e)).toThrow();
  });
  test('ZIP 누적과 새로 적용, 한 명 추가와 제거', () => {
    const s = make(), a = pro(s), one = roster([{ name: '홍길동', pos: 'SP', teamId: 'SD', age: 24, ovr: 68 }]), named = roster([{ id: a.id, name: '이름변경' }], { teams: [{ id: 'SD', name: '서울 별빛' }] });
    const x = run(s, { t: 'patch', patch: one, file: 'a.zip' }), hong = Object.values(x.players).find((p) => p.name === '홍길동')!;
    expect([hong.teamId, hong.ovr, hong.custom]).toEqual(['SD', 68, true]);
    const both = run(x, { t: 'patch', patch: named, file: 'b.zip' });
    expect([both.players[a.id].name, !!both.players[hong.id], both.clubNames?.SD.name]).toEqual(['이름변경', true, '서울 별빛']);
    const fresh = run(both, { t: 'patch', patch: one, file: 'a.zip', fresh: true });
    expect([fresh.players[a.id].name, Object.values(fresh.players).filter((p) => p.custom).length, fresh.clubNames?.SD]).toEqual([a.name, 1, undefined]);
    expect(run(x, { t: 'patch', patch: roster([{ id: hong.id, remove: true }]), file: 'c.zip' }).players[hong.id]).toBeUndefined();
  });
  test('경쟁 에이전시와 리그 규정', () => {
    const s = make(), d = run(s, { t: 'rivalNew', id: 'rx1', set: { name: '새벽 매니지먼트', reputation: 40 } }, { t: 'rules', set: { games: 117, faHigh: 6 } });
    expect(d.rivals.find((r) => r.id === 'rx1')).toMatchObject({ name: '새벽 매니지먼트', reputation: 40 });
    expect([RULES.games, d.schedule.length, faNeed({ ...pro(d), hadFa: false, college: false } as Player)]).toEqual([117, 585, 6]);
    setClubs(s); expect(RULES.games).toBe(144);
  });
  test('경기를 치를 수 없는 구단을 알려 준다', () => {
    const s = make(); expect(problems(s)).toEqual([]);
    const ids = Object.values(s.players).filter((p) => p.teamId === 'SD' && p.pos === 'C').map((p) => p.id);
    expect(problems(run(s, { t: 'del', ids })).join()).toContain('포수 0명');
  });
  test('초기 데이터베이스로 새 게임을 열고, 진행해도 원본은 그대로다', () => {
    const b = baseData(), id = pro(b).id;
    const base = finish(run(b, { t: 'player', ids: [id], set: { name: '스타트' } }, { t: 'new', id: 'px1', name: '신인왕', age: 20, pos: 'SS', to: 'SD', ovr: 66, pot: 88 }), [], '2027-01-01T00:00:00Z'), was = JSON.stringify(base);
    const open = (seed: number) => newGame({ agentName: '한결', agentAge: 30, agencyName: '테스트', difficulty: 'normal', slot: 2, seed, base });
    const g = open(5), h = open(6);
    expect([g.players[id].name, g.players.px1.name, g.agency.name, g.slot, g.edits]).toEqual(['스타트', '신인왕', '테스트', 2, undefined]);
    expect(g.id).not.toBe(base.id); expect(g.id).not.toBe(h.id);
    expect(g.agency.cash).toBe(make().agency.cash);
    for (let i = 0; i < 40; i++) advance(g, 'week');
    expect(JSON.stringify(base)).toBe(was);
  });
});
