/** 등급, 순위, 업적, 엔딩, 이전 저장 변환 */
import { describe, expect, it } from 'vitest';
import { newGame } from '../src/engine/newGame';
import { ACHIEVEMENTS, careerPoints, checkLegacy, GRADES, gradeReview, hallOfFame, HOF_POINTS, HOF_WAIT, myScore, onRetire, progress, recordAward, recordClient, recordDeal, recordFirstPick } from '../src/engine/legacy';
import { confirmRanks, worldRanking } from '../src/engine/rivals';
import { settleWorld } from '../src/engine/world';
import { nextDay, blockers } from '../src/engine/advance';
import { recruitChance } from '../src/engine/recruiting';
import { negoPower } from '../src/engine/negotiation';
import { decide, play } from './bot';
import { upgrade } from '../src/save/migrate';
import { fromJson, toJson } from '../src/save/db';
import { SAVE_VERSION, type GameState, type Player } from '../src/engine/types';

const make = (seed = 11) => newGame({ agentName: '기록', agentAge: 40, agencyName: '기록 에이전시', difficulty: 'normal', slot: 1, seed });
const pros = (s: GameState) => Object.values(s.players).filter((p) => p.status === '프로' && p.nationality === '대한민국');
const mine = (s: GameState, p: Player) => { p.agencyId = 'me'; p.agent = { fee: 5, since: s.date, end: '2035-01-01' } as Player['agent']; recordClient(s, p); return p; };

describe('등급과 순위', () => {
  it('F등급으로 시작하고, 국내 51곳과 해외 16곳이 한 줄로 순위에 오른다', () => {
    const s = make(), rng = s.rng, rows = worldRanking(s);
    expect(s.legacy).toMatchObject({ grade: 0, queue: [], done: {}, ranks: [] });
    expect(rows.map((r) => r.world)).toEqual(rows.map((_, i) => i + 1));
    expect(rows.filter((r) => r.domestic)).toHaveLength(51);
    expect(rows).toHaveLength(67);
    expect(rows.every((r, i) => !i || rows[i - 1].score >= r.score)).toBe(true);
    // 순위를 보는 것만으로는 난수가 움직이지 않고, 같은 상태면 같은 결과가 나온다
    expect(worldRanking(s)).toEqual(rows);
    expect(s.rng).toBe(rng);
    expect(make().world).toEqual(s.world);
  });
  it('실적이 쌓이면 승급해 영입과 협상에 도움이 되고, 연출과 뉴스는 한 번만 나온다', () => {
    const s = make(), p = pros(s).find((x) => !x.agencyId)!;
    const before = [recruitChance(s, p, 5, 2), negoPower(s)];
    s.legacy.feats.total = 3e7; s.legacy.feats.mvp = 6; s.agency.reputation = 70;
    checkLegacy(s);
    const up = s.legacy.grade;
    expect(up).toBeGreaterThan(1);
    expect(myScore(s)).toBeGreaterThanOrEqual(GRADES[up].min);
    s.agency.reputation = 0;
    expect(recruitChance(s, p, 5, 2)).toBeGreaterThan(before[0]);
    expect(negoPower(s)).toBeGreaterThan(before[1]);
    s.agency.reputation = 70;
    checkLegacy(s); checkLegacy(s);
    expect(s.legacy.queue.filter((q) => q.type === 'grade')).toHaveLength(1);
    expect(s.news.filter((n) => n.title.includes('승급'))).toHaveLength(1);
    // 점수가 크게 떨어져도 한 해에 한 단계만 내려간다
    s.agency.reputation = 0; s.legacy.feats.total = 0; s.legacy.feats.mvp = 0;
    gradeReview(s);
    expect(s.legacy.grade).toBe(up - 1);
    expect(s.legacy.top).toBe(up);
  });
  it('해외 리그 결산은 한 해에 한 번이고 국내 난수를 쓰지 않는다', () => {
    const s = make(), rng = s.rng, sum = () => s.world.agencies.reduce((n, a) => n + a.feats.mvp, 0), old = sum();
    settleWorld(s, []);
    expect(sum()).toBe(old + 2);
    settleWorld(s, []);
    expect(sum()).toBe(old + 2);
    expect(s.rng).toBe(rng);
    expect(s.world.stars.every((x) => x.last?.startsWith('2027년'))).toBe(true);
  });
});

describe('업적', () => {
  const ten = (s: GameState, n: number) => pros(s).slice(0, n).map((p) => mine(s, p));
  const cases: Record<string, (s: GameState) => void> = {
    client: (s) => { ten(s, 1); },
    debut: (s) => { const p = Object.values(s.players).find((x) => x.status === '아마추어')!; recordDeal(s, mine(s, p), '신인', 10000, 'SD'); },
    first: (s) => recordFirstPick(s, ten(s, 1)[0]),
    roy: (s) => ten(s, 5).forEach((p) => recordAward(s, p, '신인왕')),
    mvp: (s) => ten(s, 3).forEach((p) => recordAward(s, p, '미국 리그 MVP')),
    nat: (s) => { s.legacy.ids.nat = ten(s, 10).map((p) => p.id); },
    fa100: (s) => recordDeal(s, ten(s, 1)[0], 'FA', 1000000, 'SD'),
    major: (s) => ten(s, 5).forEach((p) => recordDeal(s, p, '해외', 100, 'AMB-NY')),
    number: (s) => { const p = ten(s, 1)[0]; p.career = Array.from({ length: 9 }, (_, i) => ({ year: 2018 + i, teamId: 'SD', regDays: 170, salary: 1, awards: [] })); p.awards = Array(40).fill('2020 MVP'); onRetire(s, p, true); },
    hof: (s) => { const p = ten(s, 1)[0]; p.awards = Array(40).fill('2020 MVP'); p.career = []; onRetire(s, p, true); p.status = '은퇴'; s.year += HOF_WAIT; hallOfFame(s); },
    deal1: (s) => { s.legacy.feats.total = 1e7; },
    deal2: (s) => { s.legacy.feats.total = 1e8; },
    home1: (s) => { s.legacy.feats.total = 3e8; s.legacy.feats.mvp = 50; s.agency.reputation = 90; confirmRanks(s, 2027); },
    world1: (s) => { Object.assign(s.legacy.feats, { total: 3e8, mvp: 50, abroad: 40, majors: 40 }); s.agency.reputation = 100; confirmRanks(s, 2027); },
  };
  it('명세의 업적 14개가 모두 있다', () => { expect(Object.keys(cases).sort()).toEqual(ACHIEVEMENTS.map((a) => a.id).sort()); expect(ACHIEVEMENTS).toHaveLength(14); });
  for (const a of ACHIEVEMENTS) it(`${a.name}: 조건을 채우면 한 번 기록된다`, () => {
    const s = make();
    checkLegacy(s);
    expect(s.legacy.done[a.id]).toBeUndefined();
    expect(progress(s, a)).toBeLessThan(1);
    cases[a.id](s);
    checkLegacy(s); checkLegacy(s);
    expect(s.legacy.done[a.id]).toBe(s.date);
    expect(progress(s, a)).toBe(1);
    expect(s.legacy.queue.filter((q) => q.type === 'award' && q.id === a.id)).toHaveLength(1);
    expect(s.news.filter((n) => n.title === `업적 달성: ${a.name}`)).toHaveLength(1);
  });
  it('같은 선수의 수상과 이미 프로인 선수의 재계약은 배출 수를 늘리지 않는다', () => {
    const s = make(), p = pros(s).find((x) => !x.career.length)!;
    mine(s, p);
    recordDeal(s, p, '연봉', 3000, p.teamId!);
    for (let i = 0; i < 5; i++) recordAward(s, p, 'MVP');
    expect(s.legacy.ids.debut).toHaveLength(0);
    expect(s.legacy.ids.mvp).toEqual([p.id]);
    expect(s.legacy.feats.mvp).toBe(5);
  });
  it('기준에 못 미친 선수는 명예의 전당에 오르지 않는다', () => {
    const s = make(), p = pros(s).find((x) => careerPoints(x) < HOF_POINTS)!;
    mine(s, p); onRetire(s, p, true); p.status = '은퇴'; s.year += HOF_WAIT; hallOfFame(s);
    expect(s.legacy.ids.hof).toHaveLength(0);
  });
  it('세계 1위가 되면 엔딩이 열리고 게임은 계속된다', () => {
    const s = make();
    cases.world1(s); checkLegacy(s);
    expect(s.legacy.ending).toBe(s.date);
    expect(s.legacy.queue.some((q) => q.type === 'ending')).toBe(true);
    const day = s.date;
    decide(s);
    expect(blockers(s)).toHaveLength(0);
    expect(nextDay(s).moved).toBe(true);
    expect(s.date > day).toBe(true);
    expect(s.gameOver).toBeUndefined();
  });
});

describe('저장', () => {
  it('버전 4 저장은 자금, 선수, 계약, 장부를 그대로 두고 기록만 되살린다', () => {
    const s = make(5);
    play(s, 420);
    const old = JSON.parse(JSON.stringify(s)) as Record<string, any>;
    old.version = 4; delete old.legacy; delete old.world;
    for (const r of old.rivals) delete r.feats;
    const a = upgrade(old), b = upgrade(old);
    expect(a.version).toBe(SAVE_VERSION);
    expect(a.agency).toEqual(s.agency);
    expect(a.ledger).toEqual(s.ledger);
    expect(a.negotiations).toEqual(s.negotiations);
    expect(a.rng).toBe(s.rng);
    expect(a.players).toEqual(JSON.parse(JSON.stringify(s.players)));
    expect(a.legacy).toEqual(b.legacy);
    expect(a.world).toEqual(b.world);
    expect(a.legacy.people.map((x) => x.id).sort()).toEqual(s.legacy.people.map((x) => x.id).sort());
    expect(a.legacy.done.client).toBeTruthy();
    // 밀린 축하 연출이 한꺼번에 뜨지 않는다
    expect(a.legacy.queue).toHaveLength(0);
    play(a, 60);
    expect(a.gameOver).toBeUndefined();
  });
  it('내보내고 불러와도 등급, 업적, 순위가 같다', () => {
    const s = make(6);
    play(s, 370);
    const t = fromJson(toJson(s), 2);
    expect(t.legacy).toEqual(s.legacy);
    expect(t.world).toEqual(s.world);
    expect(worldRanking(t)).toEqual(worldRanking(s));
    expect(t.legacy.ranks).toHaveLength(1);
  });
});
