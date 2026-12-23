import { describe, expect, it } from 'vitest';
import { newGame, validateNewGame, type NewGameOptions } from '../src/engine/newGame';
import { budget, checkFirstGoal, effect, learn, neutralSkills, OFFICE_REP, ORIGINS, setFirstGoal } from '../src/engine/founding';
import { CAPITALS } from '../src/engine/founding';
import { DIFF, OFFICES } from '../src/engine/data/config';
import { monthlyCosts } from '../src/engine/finance';
import { recruitChance } from '../src/engine/recruiting';
import { advance } from '../src/engine/advance';
import { exportRoster } from '../src/engine/rosterPatch';
import { clients } from '../src/engine/util';
import { upgrade } from '../src/save/migrate';
import { SAVE_VERSION } from '../src/engine/types';
import { COLLEGES, HIGH_SCHOOLS } from '../src/engine/data/names';

const base: NewGameOptions = { agentName: '창립', agentAge: 40, agencyName: '테스트', difficulty: 'normal', slot: 1, seed: 7 };
const full: NewGameOptions = { ...base, origin: 'front', hometown: '부산', region: '부산', office: 2, philosophy: 'lean', capital: 150000, startClients: 5, startRep: 25, color: '#1f4e8c', logo: 'm3' };

describe('창립 설정', () => {
  it('선택한 값이 엔진에 반영되고 시설비는 장부에 한 번만 남는다', () => {
    const s = newGame(full);
    expect(s.agency.cash).toBe(150000 - OFFICES[2].price);
    expect(s.ledger.map((l) => l.amount)).toEqual([-OFFICES[2].price]);
    expect(s.agency.reputation).toBe(25 + OFFICE_REP[2]);
    expect(clients(s)).toHaveLength(5);
    expect(clients(s).every((p) => p.agent && p.nationality === '대한민국' && p.status === '프로')).toBe(true);
    expect(s.agent.skills).toEqual(ORIGINS.front.skills);
    expect(s.date).toBe('2027-01-04');
  });
  it('초기 선수 수는 시드와 명성에 관계없이 지켜진다', () => {
    for (const seed of [1, 2, 3]) for (const startClients of [1, 3, 5]) expect(clients(newGame({ ...base, seed, startClients }))).toHaveLength(startClients);
  });
  it('시설비와 고정비를 낼 수 없는 자본금은 거부한다', () => {
    expect(validateNewGame({ ...base, office: 1, capital: 3000 })).toContain('자본금');
    expect(validateNewGame({ ...base, office: 3, capital: 30000 })).toContain('자본금');
    for (const difficulty of ['easy', 'normal', 'hard'] as const) for (let office = 0; office < 4; office++) for (const region of ['서울', '광주']) {
      expect(CAPITALS.some((capital) => budget({ difficulty, office, region, capital, startClients: 5 }).ok)).toBe(true);
    }
  });
  it('예상 고정비는 첫 달 실제 비용보다 적지 않다', () => {
    const s = newGame(full);
    expect(budget(full).monthly).toBeGreaterThanOrEqual(monthlyCosts(s).total);
    expect(monthlyCosts(s).total).toBeLessThan(OFFICES[2].rent * DIFF.normal.cost + 100);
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
  it('첫 목표를 골라도 선수가 자동으로 계약되지 않고, 보상은 한 번만 준다', () => {
    const s = newGame({ ...base, origin: 'rookie' });
    expect(s.agency.goalAsk).toBe(true);
    setFirstGoal(s, 'pro');
    expect(s.agency.goalAsk).toBeUndefined();
    advance(s, 'week');
    expect(clients(s)).toHaveLength(0);
    const p = Object.values(s.players).find((x) => x.status === '프로')!, rep = s.agency.reputation;
    checkFirstGoal(s, p);
    const after = s.agency.reputation;
    expect(after).toBeGreaterThan(rep);
    checkFirstGoal(s, p);
    expect(s.agency.reputation).toBe(after);
  });
  it('로스터 패치로 시작해도 초기 선수 수가 맞는다', () => {
    const roster = exportRoster(newGame({ ...base, seed: 99 }));
    const s = newGame({ ...full, seed: 3, roster });
    expect(clients(s)).toHaveLength(5);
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
