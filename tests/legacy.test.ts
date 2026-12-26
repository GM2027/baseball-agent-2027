import { addReputation, josa } from '../src/engine/util';
import { emptyFeats } from '../src/engine/feats';
import { COUNTRIES, countryOf } from '../src/ui/Flag';
import { WORLD_AGENCIES } from '../src/engine/data/names';
import { RENAMED } from '../src/engine/data/names';
import { AGENCY_NAMES } from '../src/engine/data/names';
/** 등급, 순위, 업적, 엔딩, 이전 저장 변환 */
import { describe, expect, it } from 'vitest';
import { newGame } from '../src/engine/newGame';
import { ACHIEVEMENTS, careerPoints, checkLegacy, dropLetters, GRADES, gradeReview, hallOfFame, HOF_POINTS, HOF_WAIT, myScore, onRetire, progress, recordAward, recordClient, recordDeal, recordFirstPick } from '../src/engine/legacy';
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

const worldOf = (s: GameState) => s.world!.agencies;
it('세계 순위의 모든 회사에 나라와 국기가 있고, 나라가 다양하다', () => {
  const rows = worldRanking(make()), all = rows.map((r) => countryOf(r.id));
  expect(all.every((c) => COUNTRIES.includes(c))).toBe(true);
  expect(new Set(all).size).toBe(COUNTRIES.filter((c) => !['쿠바', '중국', '홍콩', '태국', '인도네시아'].includes(c)).length);
  expect(rows.filter((r) => r.domestic).every((r) => countryOf(r.id) === '대한민국')).toBe(true);
});
it('해외 회사가 50곳이던 저장에 새 회사만 더하고 기존 회사와 선수는 그대로 둔다', () => {
  const s = make(), ids = (l: string, n: number) => Array.from({ length: n }, (_, i) => `W${l}${i + 1}`), keep = new Set([...ids('AMB', 32), ...ids('JPL', 18)]);
  s.world.agencies = s.world.agencies.filter((a) => keep.has(a.id)); s.world.stars = s.world.stars.filter((x) => keep.has(x.agencyId));
  const old = structuredClone(s.world), u = upgrade(s);
  expect(u.world.agencies).toHaveLength(90); expect(u.world.agencies.slice(0, 50)).toEqual(old.agencies); expect(u.world.stars.slice(0, old.stars.length)).toEqual(old.stars);
  expect(new Set(u.world.stars.map((x) => x.id)).size).toBe(u.world.stars.length); expect(u.world.agencies.every((a) => a.base)).toBe(true);
  expect(upgrade(u)).toEqual(u);
  const rep = (w: typeof old) => w.agencies.map((a) => a.reputation).sort((a, b) => b - a)[0]; expect(rep(u.world)).toBe(rep(old));
});
describe('등급과 순위', () => {
  it('신생 에이전시로 시작하고, 국내 31곳과 해외 90곳이 한 줄로 순위에 오른다', () => {
    const s = make(), rng = s.rng, rows = worldRanking(s);
    expect(s.legacy).toMatchObject({ grade: 0, queue: [], done: {}, ranks: [] });
    expect(rows.map((r) => r.world)).toEqual(rows.map((_, i) => i + 1));
    expect(rows.filter((r) => r.domestic)).toHaveLength(31);
    expect(rows).toHaveLength(121);
    expect(rows.every((r, i) => !i || rows[i - 1].score >= r.score)).toBe(true);
    // 순위를 보는 것만으로는 난수가 움직이지 않고, 같은 상태면 같은 결과가 나온다
    expect(worldRanking(s)).toEqual(rows);
    expect(s.rng).toBe(rng);
    expect(make().world).toEqual(s.world);
  });
  it('예전 저장에 남은 등급 글자를 이름으로 바꾸고, 다른 기록은 건드리지 않는다', () => {
    const s = make(), base = { ...s.news[0], category: '에이전시' as const, mine: true, body: '' };
    s.legacy.timeline.push({ date: s.date, text: 'SS등급 달성, 전설적인 에이전시' });
    s.news = [{ ...base, title: '회사, E등급으로 승급' }, { ...base, title: '회사, F등급으로 조정' }, { ...base, title: '지난 기록으로 D등급 인정' }, { ...base, category: '업계', title: '순위', body: '세계 3위(A등급).' }, { ...base, mine: false, title: 'A등급으로 승급' }];
    dropLetters(s);
    expect(s.legacy.timeline.at(-1)!.text).toBe('전설적인 에이전시로 성장');
    expect(s.news.map((n) => n.title)).toEqual(['회사, 지역 에이전시로 성장', '회사, 신생 에이전시로 조정', '지난 기록으로 유망 에이전시로 인정', '순위', 'A등급으로 승급']);
    expect(s.news[3].body).toBe('세계 3위(국내 최고 에이전시).');
    const once = structuredClone(s); dropLetters(s); expect(s).toEqual(once);
  });
  it('이전 저장의 경쟁사 이름과 뉴스를 조사까지 맞춰 새 이름으로 바꾼다', () => {
    const names = [...AGENCY_NAMES, ...WORLD_AGENCIES.AMB, ...WORLD_AGENCIES.JPL];
    expect([names.length, new Set(names).size]).toEqual([140, 140]);
    expect(Object.values(RENAMED).every((n) => names.includes(n))).toBe(true);
    expect(Object.keys(RENAMED).some((n) => names.includes(n))).toBe(false);
    const s = make();
    // 1.8까지의 저장에는 국내 경쟁사가 50곳 있다
    AGENCY_NAMES.slice(30).forEach((name, i) => s.rivals.push({ ...structuredClone(s.rivals[29]), id: `r${900 + i}`, name }));
    const w = worldOf(s), back = Object.fromEntries(Object.entries(RENAMED).map(([o, n]) => [n, o])), want = [...s.rivals, ...w].map((r) => [r.id, r.name]);
    for (const r of [...s.rivals, ...w]) r.name = back[r.name] ?? r.name;
    s.news = [{ ...s.news[0], category: '업계', title: '김, 노스스타 에이전시와 계약', body: '인필드 컴퍼니가 새 고객을 확보했다.' }, { ...s.news[0], category: '업계', title: '김, 골든 배트(으)로 이적', body: '태양 스포츠가' }];
    const agencies = Object.values(s.players).map((p) => p.agencyId), u = upgrade(structuredClone(s));
    expect([...u.rivals, ...worldOf(u)].map((r) => [r.id, r.name])).toEqual(want);
    expect(Object.values(u.players).map((p) => p.agencyId)).toEqual(agencies);
    expect([u.news[0].title, u.news[0].body, u.news[1].title]).toEqual([`김, ${josa(RENAMED['노스스타 에이전시'], '과/와')} 계약`, `${josa(RENAMED['인필드 컴퍼니'], '이/가')} 새 고객을 확보했다.`, `김, ${RENAMED['골든 배트']}(으)로 이적`]);
    expect(upgrade(structuredClone(u))).toEqual(u);
    // 내 회사 이름과 같은 경쟁사는 그대로 둔다
    s.agency.name = '아르케 스포츠'; expect(upgrade(structuredClone(s)).rivals[0].name).toBe(back['아르케 스포츠']);
  });
  it('해외 회사가 16곳이던 저장에는 74곳을 더하고, 있던 회사와 선수는 그대로 둔다', () => {
    const s = make(), w = s.world!, keep = new Set(w.agencies.filter((x) => Number(x.id.slice(4)) <= (x.league === 'AMB' ? 10 : 6)).map((x) => x.id));
    w.agencies = w.agencies.filter((x) => keep.has(x.id)); w.stars = w.stars.filter((x) => keep.has(x.agencyId));
    const before = structuredClone(w), u = upgrade(structuredClone(s)), z = u.world!;
    expect([before.agencies.length, z.agencies.length]).toEqual([16, 90]);
    expect(z.agencies.slice(0, 16)).toEqual(before.agencies);
    expect(z.stars.slice(0, before.stars.length)).toEqual(before.stars);
    expect(z.rng).toBe(before.rng);
    expect(new Set(z.stars.map((x) => x.id)).size).toBe(z.stars.length);
    expect(z.agencies.slice(16).every((x) => x.feats.total > 0 && x.feats.mvp === 0)).toBe(true);
    expect(u.rng).toBe(s.rng);
    expect(upgrade(structuredClone(u))).toEqual(u);
    settleWorld(u, []); expect(z.stars.every((x) => x.last?.startsWith('2027년'))).toBe(true);
  });
  it('DLC가 있던 버전의 저장도 자금과 기록 그대로 열린다', () => {
    const s = make() as GameState & { legacy: { edited?: string } };
    s.agency.cash += 1000; s.legacy.edited = s.date;
    s.ledger.push({ key: 'edit:e1', date: s.date, category: '에디터 조정' as never, memo: 'LIVE EDITOR 자금 조정', amount: 1000, balance: s.agency.cash });
    const u = upgrade(structuredClone(s));
    expect(u.agency.cash).toBe(s.agency.cash); expect(u.ledger).toEqual(s.ledger); expect(u.players).toEqual(s.players);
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
    expect(s.news.filter((n) => n.title.endsWith(`${GRADES[up].name}로 성장`))).toHaveLength(1);
    // 점수가 크게 떨어져도 한 해에 한 단계만 내려간다
    s.agency.reputation = 0; s.legacy.feats.total = 0; s.legacy.feats.mvp = 0; s.legacy.worn = emptyFeats();
    gradeReview(s);
    expect(s.legacy.grade).toBe(up - 1);
    expect(s.legacy.top).toBe(up);
  });
  it('단계는 뒤로 갈수록 오르기 어렵고, 새 실적이 없으면 점수와 순위와 단계가 내려간다', () => {
    const gap = GRADES.slice(1).map((x, i) => x.min - GRADES[i].min);
    // 국내 최고까지는 간격이 계속 넓어지고, 그 뒤 두 단계는 정해 둔 43, 55, 67점이다
    expect(gap.slice(0, 5).every((v, i, a) => !i || v > a[i - 1])).toBe(true); expect(GRADES.slice(-3).map((x) => x.min)).toEqual([43, 55, 67]);
    const s = make(), rep = (v: number) => { s.agency.reputation = v; addReputation(s, 5); return s.agency.reputation - v; };
    expect(rep(10)).toBeGreaterThan(rep(60) * 3);
    Object.assign(s.legacy.feats, { total: 6e7, mvp: 12, abroad: 8, majors: 4 }); s.agency.reputation = 80;
    checkLegacy(s);
    const top = s.legacy.grade, rank = () => worldRanking(s).find((r) => r.id === 'me')!.world, r0 = rank(), v0 = myScore(s), feats = structuredClone(s.legacy.feats);
    // 규칙이 처음 적용되는 새해에는 점수가 모자라도 단계를 지킨다
    s.agency.reputation = 30; gradeReview(s);
    expect(s.legacy.grade).toBe(top); expect(myScore(s)).toBeLessThan(v0);
    for (let i = 0; i < 3; i++) gradeReview(s);
    expect(s.legacy.grade).toBeLessThan(top); expect(rank()).toBeGreaterThan(r0);
    expect(s.inbox.filter((i) => i.title.startsWith('성장 단계 하락')).length).toBe(top - s.legacy.grade);
    // 누적 기록은 줄지 않고, 새 실적은 그대로 더해진다
    expect(s.legacy.feats).toEqual(feats);
    const low = myScore(s); s.legacy.feats.total += 5e7; expect(myScore(s)).toBeGreaterThan(low);
  });
  it('세계 1위는 국내 성과만으로는 어렵고, 해외 1군의 성적과 수상이 크게 반영된다', () => {
    const s = make(), rank = () => worldRanking(s).find((r) => r.id === 'me')!, l = pros(s).sort((a, b) => b.ovr - a.ovr).slice(0, 20);
    for (const p of Object.values(s.players)) if (p.agencyId === 'me') p.agencyId = null;
    l.forEach((p) => mine(s, p)); Object.assign(s.legacy.feats, { total: 1.5e7, mvp: 6, roy: 2, titles: 6, best: 8, abroad: 2 }); s.agency.reputation = 85;
    const home = rank(); expect(home.world).toBeGreaterThan(1);
    const feats = structuredClone(s.legacy.feats); recordAward(s, l[0], '미국 리그 MVP');
    expect(s.legacy.feats.mvp).toBe(feats.mvp + 1); expect(s.legacy.feats.lg).toBe(10); gradeReview(s); gradeReview(s); expect(Number.isFinite(rank().score)).toBe(true);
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
