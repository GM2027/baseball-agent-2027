import { describe, expect, it } from 'vitest';
import { newGame, validateNewGame, type NewGameOptions } from '../src/engine/newGame';
import { checkFirstGoal, effect, setFirstGoal } from '../src/engine/founding';
import { grantFor, monthlyCosts, payGrant, rentOf } from '../src/engine/finance';
import { GROW_GRANT } from '../src/engine/data/config';
import { recruitChance } from '../src/engine/recruiting';
import { advance } from '../src/engine/advance';
import { exportRoster } from '../src/engine/rosterPatch';
import { clients } from '../src/engine/util';
import { upgrade } from '../src/save/migrate';
import { SAVE_VERSION } from '../src/engine/types';
import { COLLEGES, HIGH_SCHOOLS } from '../src/engine/data/names';

const base: NewGameOptions = { agentName: '창립', agentAge: 40, agencyName: '테스트', difficulty: 'normal', slot: 1, seed: 7 };

describe('창립 설정', () => {
  it('고른 값이 반영되고, 누구나 같은 조건에서 시작한다', () => {
    const s = newGame({ ...base, origin: 'front', region: '부산', color: '#1f4e8c', logo: 'kestrel' });
    expect(s.agent).toEqual({ name: '창립', age: 40, origin: 'front' });
    expect(s.agency).toMatchObject({ region: '부산', color: '#1f4e8c', logo: 'kestrel', cash: 5000, reputation: 0, office: 0 });
    expect(clients(s)).toHaveLength(0);
    expect(s.ledger).toHaveLength(0);
    expect(s.date).toBe('2027-01-04');
    expect(monthlyCosts(s).total).toBe(rentOf(s, 0));
    expect(validateNewGame({ ...base, region: '없는 곳' })).toBeTruthy();
  });
  it('신생 단계는 효과가 없고, 회사가 성장할수록 영입 확률이 높다', () => {
    const s = newGame(base);
    expect([effect.nego(s), effect.report(s), effect.club(s), effect.meet(s), effect.sponsor(s)]).toEqual([0, 0, 0, 0, 0]);
    expect([effect.decay(s), effect.sponsorPay(s)]).toEqual([1, 1]);
    const p = Object.values(s.players).find((x) => x.status === '프로' && x.nationality === '대한민국' && !x.agencyId)!;
    const before = recruitChance(s, p, 5, 2);
    s.legacy.grade = 5;
    expect(recruitChance(s, p, 5, 2)).toBeGreaterThan(before);
  });
  it('첫 목표를 골라도 선수가 자동으로 계약되지 않고, 보상은 한 번만 준다', () => {
    const s = newGame({ ...base, origin: 'rookie' });
    setFirstGoal(s, 'pro');
    advance(s, 'week');
    expect(clients(s)).toHaveLength(0);
    const p = Object.values(s.players).find((x) => x.status === '프로')!, rep = s.agency.reputation;
    checkFirstGoal(s, p);
    const after = s.agency.reputation;
    expect(after).toBeGreaterThan(rep);
    checkFirstGoal(s, p);
    expect(s.agency.reputation).toBe(after);
  });
  it('로스터 패치로 시작할 수 있다', () => {
    const roster = exportRoster(newGame({ ...base, seed: 99 }));
    const s = newGame({ ...base, seed: 3, roster });
    const names = new Set(Object.values(s.players).map((p) => p.name));
    expect(roster.players.every((x) => names.has(x.name!))).toBe(true);
    advance(s, 'week');
    // 새 게임의 선수는 매번 다르므로 id만 적힌 항목은 엉뚱한 선수를 바꾸지 않게 거절한다
    const { id, name } = roster.players[0];
    expect(() => newGame({ ...base, roster: { ...roster, players: [{ id, name }] } })).toThrow('모두 필요');
    const bare = roster.players.slice(0, 60).map((x) => ({ id: x.id, name: x.name, pos: x.pos === 'SP' ? 'CF' as const : 'SP' as const, teamId: x.teamId, age: x.age }));
    expect(() => newGame({ ...base, roster: { ...roster, players: bare } })).not.toThrow();
  });
  it('버전 2 저장의 학교 이름을 선수와 뉴스에서 함께 바꾼다', () => {
    const old = structuredClone(newGame(base));
    const [a, b] = Object.values(old.players).filter((p) => p.school);
    a.school!.name = '동래제일고'; b.school!.name = '한라대'; old.version = 2;
    old.news[0].body = '동래제일고 졸업 예정 선수가 한라대 진학을 택했다.';
    const s = upgrade(old), known = new Set([...HIGH_SCHOOLS, ...COLLEGES]);
    expect(s.players[a.id].school!.name).toBe('부산고');
    expect(s.players[b.id].school!.name).toBe('연세대');
    expect(s.news[0].body).toBe('부산고 졸업 예정 선수가 연세대 진학을 택했다.');
    expect(Object.values(s.players).every((p) => !p.school || known.has(p.school.name))).toBe(true);
  });
  it('이전 저장의 에이전트 능력은 사라지고 성장 단계와 자금은 그대로다', () => {
    const old = structuredClone(newGame(base)) as unknown as { version: number; agent: { skills?: unknown }; agency: { cash: number } };
    old.version = 8; old.agent.skills = { nego: 60, scout: 50, network: 40, care: 40, market: 40 };
    const s = upgrade(old);
    expect(s.version).toBe(SAVE_VERSION);
    expect('skills' in s.agent).toBe(false);
    old.version = 1; delete old.agent.skills; expect(upgrade(old).version).toBe(SAVE_VERSION);
    expect(s.agency.cash).toBe(old.agency.cash);
  });
});

it('육성 지원금: 중형 사무실까지 연봉이 낮은 프로 선수 수만큼 한 달에 한 번만 받는다', () => {
  const s = newGame({ agentName: '가', agentAge: 30, agencyName: '나', difficulty: 'normal', slot: 1, seed: 5 }), cash = s.agency.cash;
  payGrant(s); expect(s.agency.cash).toBe(cash);
  const pros = Object.values(s.players).filter((p) => p.status === '프로' && p.nationality === '대한민국' && p.contract!.startYear <= s.year && p.contract!.endYear >= s.year);
  const low = pros.filter((p) => p.contract!.salary <= 5000).slice(0, 2), high = pros.find((p) => p.contract!.salary > 5000)!;
  for (const p of [...low, high]) p.agencyId = 'me';
  expect(grantFor(s)).toHaveLength(2); payGrant(s); payGrant(s); expect(s.agency.cash).toBe(cash + 2 * GROW_GRANT);
  s.date = '2027-03-05'; s.agency.office = 1; expect(grantFor(s)).toHaveLength(2); s.agency.office = 2; payGrant(s); expect(s.agency.cash).toBe(cash + 2 * GROW_GRANT);
});
