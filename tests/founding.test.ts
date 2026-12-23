import { describe, expect, it } from 'vitest';
import { newGame, validateNewGame, type NewGameOptions } from '../src/engine/newGame';
import { checkFirstGoal, effect, gradeOf, learn, neutralSkills, nextGrade, ORIGINS, setFirstGoal } from '../src/engine/founding';
import { monthlyCosts, rentOf } from '../src/engine/finance';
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
    const s = newGame({ ...base, origin: 'front', region: '부산', color: '#1f4e8c', logo: 'a3' });
    expect(s.agent.skills).toEqual(ORIGINS.front.skills);
    expect(s.agency).toMatchObject({ region: '부산', color: '#1f4e8c', logo: 'a3', cash: 5000, reputation: 0, office: 0 });
    expect(clients(s)).toHaveLength(0);
    expect(s.ledger).toHaveLength(0);
    expect(s.date).toBe('2027-01-04');
    expect(monthlyCosts(s).total).toBe(rentOf(s, 0));
    expect(validateNewGame({ ...base, region: '없는 곳' })).toBeTruthy();
  });
  it('인맥이 좋을수록 영입 확률이 높고, 기준 능력치는 효과가 없다', () => {
    const s = newGame(base);
    expect(s.agent.skills).toEqual(neutralSkills());
    expect([effect.nego(s), effect.report(s), effect.club(s), effect.meet(s), effect.sponsor(s)]).toEqual([0, 0, 0, 0, 0]);
    expect([effect.decay(s), effect.sponsorPay(s)]).toEqual([1, 1]);
    const p = Object.values(s.players).find((x) => x.status === '프로' && x.nationality === '대한민국' && !x.agencyId)!;
    const before = recruitChance(s, p, 5, 2);
    s.agent.skills.network = 80;
    expect(recruitChance(s, p, 5, 2)).toBeGreaterThan(before);
  });
  it('능력치는 경험으로 오르고 99를 넘지 않는다', () => {
    const s = newGame(base);
    learn(s, 'nego', 0.5);
    expect(s.agent.skills.nego).toBeGreaterThan(30);
    for (let i = 0; i < 5000; i++) learn(s, 'nego', 5);
    expect(s.agent.skills.nego).toBeLessThanOrEqual(99);
  });
  it('회사 등급은 명성에 따라 오른다', () => {
    expect([0, 8, 45, 100].map(gradeOf)).toEqual(['무명 에이전시', '신생 에이전시', '전국구 에이전시', '업계 최정상']);
    expect(nextGrade(0)).toEqual({ name: '신생 에이전시', need: 8 });
    expect(nextGrade(90)).toBeNull();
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
  it('버전 1 저장은 기준 능력치를 받고 나머지는 그대로다', () => {
    const old = structuredClone(newGame(base)) as unknown as { version: number; agent: { skills?: unknown }; agency: { cash: number } };
    old.version = 1; delete old.agent.skills;
    const s = upgrade(old);
    expect(s.version).toBe(SAVE_VERSION);
    expect(s.agent.skills).toEqual(neutralSkills());
    expect(s.agency.cash).toBe(old.agency.cash);
  });
});
