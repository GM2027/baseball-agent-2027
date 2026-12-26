import { ageOf } from '../src/engine/util';
import { KIT_NECK, MASK_NECK } from '../src/ui/fits';
import { clothBox, kitOf, SCHOOL_KITS } from '../src/ui/Portrait';
import { LOGOS } from '../src/ui/Brand';
import { cupOf, newsArt, NEWS_ART } from '../src/ui/Art';
import { ACHIEVEMENTS, GRADES } from '../src/engine/legacy';
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import type { GameState, Player } from '../src/engine/types';
import { newGame } from '../src/engine/newGame';
import { nextDay } from '../src/engine/advance';
import { annual, availableKind, activeNeg, createNegotiation, openNegotiation, pushTerms, signDeal } from '../src/engine/negotiation';
import { postingBlock, requestPosting } from '../src/engine/overseas';
import { updateWatch, watchersOf } from '../src/engine/interest';
import { leagueOf, OVERSEAS_CLUBS } from '../src/engine/data/overseas';
import { TEAMS } from '../src/engine/data/teams';
import { feeOf } from '../src/engine/finance';
import { declareFa, rollover } from '../src/engine/offseason';
import { addYears } from '../src/engine/util';
import { startRelation } from '../src/engine/relations';
import { assignFaces, FACE_COUNT, ownPool, REMOVED_FACES } from '../src/engine/faces';
import { upgrade } from '../src/save/migrate';
import { START_CASH } from '../src/engine/data/config';
import { decide } from './bot';

const start = (seed = 7) => newGame({ agentName: '김대리', agentAge: 33, agencyName: '테스트 스포츠', difficulty: 'normal', slot: 1, seed });
function star(s: GameState, pos = 'SP'): Player {
  const p = Object.values(s.players).filter((x) => x.pos === pos && x.status === '프로' && x.nationality === '대한민국').sort((a, b) => b.ovr - a.ovr)[0];
  Object.assign(p, { agencyId: 'me', agent: { since: s.date, end: addYears(s.date, 9), fee: 5 }, trust: 90, service: 8, birthYear: s.year - 27, personality: '야심', injury: null, nextContract: null });
  for (const k of Object.keys(p.ratings)) (p.ratings as unknown as Record<string, number>)[k] = 88;
  p.ovr = 88; p.pot = 90; p.career = []; delete p.rivalBid;
  p.contract = { ...p.contract!, startYear: s.year, endYear: s.year };
  s.agency.cash += 500000; s.agency.scope = 2;
  s.ledger.push({ key: 'test', date: s.date, category: '광고 수수료', memo: '', amount: 500000, balance: s.agency.cash });
  return p;
}
/** 지정한 날짜까지 진행. 선수 능력은 유지한다 */
function until(s: GameState, date: string) {
  while (s.date < date) { decide(s); const r = nextDay(s); if (!r.moved) throw new Error(r.msg); }
}
/** 구단 동의가 확률이므로, 동의하는 난수 상태를 찾는다 */
function approve(s: GameState, p: Player): GameState {
  for (let i = 0; i < 60; i++) {
    const c = structuredClone(s); c.rng = i * 7919;
    if (requestPosting(c, p.id).ok && activeNeg(c, p.id)!.offers.length) return c;
  }
  throw new Error('포스팅 동의를 얻지 못함');
}

describe('해외 구단 계약', () => {
  test('구단과 계약하거나 저장을 불러와도 얼굴은 은퇴할 때까지 그대로다', () => {
    for (const mine of [true, false]) {
      const s = start(), p = Object.values(s.players).find((x) => x.status === '무소속' && x.indie && !x.formerTeam && x.faceId![0] === 'y' && s.year - x.birthYear >= 21 && s.year - x.birthYear <= 25)!, face = p.faceId;
      if (mine) Object.assign(p, { agencyId: 'me', agent: { since: s.date, end: addYears(s.date, 9), fee: 5 }, trust: 90 }); else p.scout = 60;
      startRelation(s, p); const n = createNegotiation(s, p, '입단', s.year); n.want = n.floor = 3000;
      n.offers = [{ teamId: 'SD', interest: 60, salary: 5000, years: 1, bonus: 0, incentive: 0, ceiling: 5000, maxYears: 1, final: false, agreed: false, expires: '2099-01-01' }];
      if (mine) expect(signDeal(s, n.id, 'SD').ok).toBe(true); else Object.assign(p, { status: '프로', teamId: 'SD', squad: '2군' });
      expect([p.status, p.teamId, p.faceId]).toEqual(['프로', 'SD', face]);
      expect(upgrade(structuredClone(s)).players[p.id].faceId).toBe(face);
      s.year++; assignFaces(s); expect(p.faceId).toBe(face);
      for (const age of [30, 32, 40]) { s.year = p.birthYear + age; assignFaces(s); expect(p.faceId).toBe(face); }
    }
  });
  test('초반에는 국내 구단의 제안만 받고, 유망 에이전시부터 해외 제안이 열린다', () => {
    const abroad = (scope: 0 | 2) => { const s = start(), p = star(s); s.agency.scope = scope; s.date = '2027-11-08'; declareFa(s, p); p.hadFa = true; const n = createNegotiation(s, p, 'FA', 2028); updateWatch(s); return [n.offers.length > 0, n.offers.some((o) => !!leagueOf(o.teamId)), watchersOf(s, p).length > 0]; };
    expect(abroad(0)).toEqual([true, false, false]); expect(abroad(2)).toEqual([true, true, true]);
    const s = start(), p = star(s); s.date = '2027-11-10'; expect(postingBlock(s, p)).toBeNull(); s.agency.scope = 0; expect(postingBlock(s, p)).toMatch(/유망/);
  });
  test('포스팅부터 해외 시즌, 수수료, 만료 후 복귀까지', () => {
    let s = start();
    let p = star(s);
    assignFaces(s); // 나이를 20대로 바꿨으므로 얼굴을 먼저 맞춘다
    const home = p.teamId, face = p.faceId;
    s.date = '2027-11-10'; s.done['settle:2027'] = true; s.done['draft:2027'] = true;
    s = approve(s, p); p = s.players[p.id];
    expect(postingBlock(s, p)).toBe('올해 이미 신청함');
    const n = activeNeg(s, p.id)!;
    expect(n.kind).toBe('해외');
    expect(n.offers.every((o) => leagueOf(o.teamId) && o.salary >= leagueOf(o.teamId)!.min && annual(o) <= o.ceiling)).toBe(true);
    const o = [...n.offers].sort((a, b) => annual(b) - annual(a))[0], L = leagueOf(o.teamId)!;
    for (const k of ['safe', 'firm', 'bold'] as const) { const t = pushTerms(n, o, k); expect(t.salary).toBeGreaterThanOrEqual(L.min); expect(t.years).toBeLessThanOrEqual(o.maxYears); }
    const cash = s.agency.cash;
    o.years = 1; n.wantYears = 1; // 선수도 짧은 계약을 원하는 경우
    expect(signDeal(s, n.id, o.teamId)).toMatchObject({ ok: true });
    expect(s.agency.cash - cash).toBe(feeOf(o.bonus, 5));
    expect(p).toMatchObject({ status: '해외', teamId: null, overseas: o.teamId, homeTeam: home, faceId: face });
    expect(availableKind(s, p)).toBeNull();
    expect(signDeal(s, n.id, o.teamId).ok).toBe(false);

    until(s, '2028-10-02');
    p = s.players[p.id];
    expect(p.osPit!.outs).toBeGreaterThan(200);
    expect(p.pit).toBeUndefined();
    // 해외 계약 마지막 해에도 국내 다년 협상이 열리면 안 된다
    expect(p.contract!.endYear).toBe(2028);
    expect(availableKind(s, p)).toBeNull();
    until(s, '2028-11-07');
    const fees = s.ledger.filter((l) => l.playerId === p.id && l.category === '연봉 수수료' && l.date.startsWith('2028'));
    // 구단이 지급을 미뤄 분쟁 중인 달의 수수료는 해결된 뒤에 들어온다
    const held = (s.cases ?? []).filter((c) => c.pid === p.id && c.k === 'late' && !c.end);
    expect(fees.length + held.length).toBe(10);
    expect([...fees.map((l) => l.amount), ...held.map((c) => c.fee!)].reduce((a, x) => a + x, 0)).toBe(feeOf(o.salary, 5));
    const rec = p.career.filter((c) => c.year === 2028);
    expect(rec).toHaveLength(1);
    expect(rec[0]).toMatchObject({ teamId: null, overseas: o.teamId });
    expect(p.osPit).toBeUndefined();
    until(s, '2028-11-08');
    expect(p).toMatchObject({ status: '무소속', faMarket: true, formerTeam: home, faceId: face });
    expect(p.overseas).toBeUndefined();
    expect(availableKind(s, p)).toMatchObject({ kind: 'FA', startYear: 2029 });
    expect(s.agency.cash).toBe(START_CASH + s.ledger.reduce((a, l) => a + l.amount, 0));
  });

  test('자격과 기간 제한, 기한이 지나면 원소속구단에 남는다', () => {
    let s = start(3);
    let p = star(s, 'CF');
    expect(postingBlock(s, p)).toContain('11월');
    p.service = 5;
    s.date = '2027-11-20';
    expect(postingBlock(s, p)).toContain('2시즌');
    p.service = 7; s.done['settle:2027'] = true;
    s = approve(s, p); p = s.players[p.id];
    const deadline = activeNeg(s, p.id)!.deadline!;
    expect(deadline).toBe('2027-12-20');
    until(s, '2027-12-21');
    expect(activeNeg(s, p.id)).toBeUndefined();
    expect(p.status).toBe('프로');
    expect(availableKind(s, p)).toMatchObject({ kind: '연봉', startYear: 2028 });
  });

  test('FA는 국내와 해외 제안을 함께 받는다', () => {
    const s = start(5);
    const p = star(s, 'SS');
    s.date = '2027-11-08';
    declareFa(s, p);
    const counts = [0, 0];
    for (let i = 0; i < 12; i++) {
      const c = structuredClone(s); c.rng = i * 104729;
      const n = openNegotiation(c, p.id);
      if (typeof n === 'string') throw new Error(n);
      const abroad = n.offers.filter((o) => leagueOf(o.teamId)).length;
      expect(abroad).toBeLessThanOrEqual(3);
      counts[0] += n.offers.length - abroad; counts[1] += abroad;
    }
    expect(counts[0]).toBeGreaterThan(0);
    expect(counts[1]).toBeGreaterThan(0);
  });

  test('평범한 선수에게는 해외 제안이 없다', () => {
    const s = start(9);
    const p = Object.values(s.players).find((x) => x.status === '프로' && x.ovr <= 60 && x.nationality === '대한민국')!;
    expect(createNegotiation(s, p, '해외', 2028).offers).toHaveLength(0);
  });
});

describe('프로필 이미지', () => {
  test('국내 선수는 모두 존재하는 얼굴을 갖고, 같은 구단에서 겹치지 않는다', () => {
    const s = start(2);
    const own = Object.values(s.players).filter((p) => p.nationality === '대한민국');
    expect(own.every((p) => p.faceId && existsSync(`public/face/${p.faceId}.webp`))).toBe(true);
    const am = Object.values(s.players).filter((p) => !['대한민국', '일본', '대만'].includes(p.nationality)); expect(am.some((p) => p.teamId) && am.some((p) => p.overseas)).toBe(true); expect(am.every((p) => p.faceId![0] === 'a' && existsSync(`public/face/${p.faceId}.webp`) && existsSync(`public/mask/${p.faceId}.webp`))).toBe(true); expect(new Set(am.map((p) => p.faceId)).size).toBeGreaterThan(am.length * 0.6);
  { const old = structuredClone(s); for (const p of Object.values(old.players)) if (p.faceId![0] === 'a') delete p.faceId; const up = upgrade(old); expect(own.every((p) => up.players[p.id].faceId === p.faceId) && am.every((p) => up.players[p.id].faceId?.[0] === 'a')).toBe(true); }
    // 일본 선수는 일본 선수용 사진만 쓰고, 서로 겹치지 않는다
    const jp = Object.values(s.players).filter((p) => p.nationality === '일본'); expect(jp.length).toBeGreaterThan(10); expect(jp.every((p) => p.faceId![0] === 'j') && own.every((p) => p.faceId![0] !== 'j')).toBe(true); expect(new Set(jp.map((p) => p.faceId)).size).toBe(jp.length);
    // 사진이 없던 저장도 불러오면 배정하고, 이미 정해진 얼굴은 그대로 둔다
    const old = structuredClone(s); for (const p of Object.values(old.players)) if (p.nationality === '일본') delete p.faceId; const up = upgrade(old); expect(Object.values(up.players).every((p) => (p.nationality === '일본' ? p.faceId?.[0] === 'j' : p.faceId === s.players[p.id].faceId))).toBe(true);
    for (const t of TEAMS) { const f = own.filter((p) => p.teamId === t.id).map((p) => p.faceId); expect(f.length - new Set(f).size).toBeLessThanOrEqual(3); }
    // 신인은 유망주·신인 사진을 쓴다
    expect(own.filter((p) => p.draft?.year === s.year - 1 && ageOf(s, p) <= 26).every((p) => p.faceId![0] === 'y')).toBe(true);
    // v1.41과 v1.42에 넣은 사진(y218~)도 고교, 대학, 독립리그 선수에게 고루 쓴다
    for (const k of ['고교', '대학', '독립리그']) expect(own.some((p) => (p.status === '아마추어' ? p.school?.level === k : k === '독립리그' && !!p.indie) && p.faceId! >= 'y218' && p.faceId! <= 'y385'), k).toBe(true);
    // 20대와 32세 이상 프로선수는 모두 나이대 전용 사진을 쓰고, 다른 선수는 쓰지 않는다
    for (const k of ['t', 'o']) expect(own.every((p) => (p.faceId![0] === k) === (ownPool(s, p) === k)), k).toBe(true);
    expect(own.filter((p) => p.status === '프로' && ageOf(s, p) >= 32).every((p) => p.faceId![0] === 'o')).toBe(true);
    // 나이를 먹어도 모든 선수의 얼굴이 그대로다
    const was = own.map((p) => p.faceId); s.year += 12; assignFaces(s); expect(own.map((p) => p.faceId)).toEqual(was);
    expect(existsSync(`public/face/t0${FACE_COUNT.t}.webp`) && existsSync(`public/face/o0${FACE_COUNT.o}.webp`) && existsSync(`public/face/y${FACE_COUNT.y}.webp`) && existsSync(`public/face/v0${FACE_COUNT.v}.webp`)).toBe(true);
  });
  test('모든 구단의 홈·원정 유니폼과 로고 파일이 있다', () => {
    const ids = [...TEAMS.map((t) => t.id), ...new Set(OVERSEAS_CLUBS.map((c) => c.league))];
    for (const id of ids) for (const k of ['home', 'away']) expect(existsSync(`public/kit/${id}-${k}.webp`), `${id} ${k}`).toBe(true);
    for (const f of ['kit/FREE', ...Object.keys(KIT_NECK).map((n) => `kit/${n}`), ...Object.keys(MASK_NECK).flatMap((n) => [`mask/${n}`, `face/${n}`]), 'face/none', 'face/bg', ...[0, 1, 2, 3].map((n) => `office/${n}`), ...['field', 'office', 'talent', 'contract', 'night', 'logo', 'p1', 'p2', 'p3', 'p4', 'p5', 'p6'].map((n) => `prologue/${n}`), ...GRADES.map((_, i) => `emblem/g${i}`), ...ACHIEVEMENTS.map((a) => `feat/${a.id}`), ...NEWS_ART.map((n) => `news/${n}`), 'trophy/mvp', 'trophy/glove', 'ui/manager', ...LOGOS.map((l) => `agency/${l}`), ...TEAMS.map((t) => `logo/${t.id}`)]) expect(existsSync(`public/${f}.webp`), f).toBe(true);
  });
  test('소식의 종류에 맞는 썸네일과 수상에 맞는 트로피를 고른다', () => {
    const cases: [Parameters<typeof newsArt>[0]['category'], string, string][] = [['부상', '홍길동, 어깨 염좌로 이탈', 'injury'], ['드래프트', '2027 신인 드래프트', 'draft'], ['계약', '홍길동, 해외 진출 포스팅 공시', 'depart'], ['계약', '홍길동, 뉴욕 엠파이어스와 3년 계약', 'major'], ['계약', '홍길동, 연봉 협상 재개', 'talk'], ['에이전시', '한결 에이전시, 홍길동 영입', 'join'], ['계약', '홍길동, 서울 듀오스와 연봉 1억 원에 계약', 'deal'], ['드래프트', '홍길동, 1라운드 3순위로 서울 듀오스 지명', 'rookie'], ['리그', '홍길동 등 12명 은퇴', 'farewell'], ['선수', '홍길동, 은퇴 선언', 'farewell'], ['리그', '서울 듀오스, 홍길동의 등번호 7번 영구결번 지정', 'farewell'], ['계약', '홍길동의 다년 계약 협상 결렬', 'stall'], ['드래프트', '홍길동, 신인 계약 결렬', 'stall'], ['계약', '홍길동, 해외 진출 무산', 'stall'], ['계약', '서울 듀오스, 홍길동 포스팅 불허', 'stall'], ['에이전시', '고교 선수 발굴 완료', 'scout'], ['리그', '덕수고가 청람기 우승', 'scout'], ['리그', '청람기 전국고교야구대회 개막', 'scout'], ['선수', '홍길동, 청람기 MVP', 'scout'], ['리그', '스프링캠프 시작', 'bullpen'], ['부상', '홍길동, 부상 회복', 'bullpen'], ['부상', '홍길동, 서두른 복귀 끝에 부상 재발', 'injury'], ['계약', '홍길동, 연봉 협상 재개', 'talk'], ['업계', '2027시즌 에이전시 순위 확정', 'studio'], ['선수', '홍길동, 눈에 띄는 성장', 'studio'], ['선수', '홍길동, MVP 수상', 'award'], ['리그', '2027시즌 시상식, MVP 홍길동', 'award'], ['에이전시', '한결 에이전시, 최고의 협상가 수상', 'gala'], ['에이전시', '한결 에이전시, 중형 사무실로 이전', 'move'], ['업계', '새봄 매니지먼트 설립', 'move'], ['선수', '홍길동, 독립리그 파주 호크스 합류', 'tryout'], ['드래프트', '홍길동, 드래프트 재도전 실패', 'tryout'], ['선수', '홍길동, 1군 승격', 'hero'], ['리그', '대한민국, 일본에 5:3 승리', 'hero'], ['리그', '대한민국, 일본에 2:3 패배', 'league'], ['리그', '대한민국, 2027 월드 다이아몬드컵 우승', 'champion'], ['리그', '미국, 2027 월드 다이아몬드컵 우승', 'league'], ['리그', '2027 월드 다이아몬드컵 개막', 'press'], ['선수', '홍길동, 월드 다이아몬드컵 우승', 'hero'], ['선수', '홍길동, 뉴욕 엠파이어스 1군 승격', 'hero'], ['선수', '홍길동, 프로 첫 홈런', 'hero'], ['업계', '2027 올해의 에이전트, 아무개', 'gala'], ['리그', '2027 정규시즌 개막', 'studio'], ['리그', '서울 듀오스, 2027시즌 우승', 'league'], ['계약', '[대형 FA] 홍길동, 서울 듀오스행', 'jersey'], ['계약', 'FA 홍길동, 서울 듀오스 잔류', 'seal'], ['계약', '서울 듀오스, 홍길동 방출', 'leave'], ['계약', '홍길동, 옵트아웃 행사', 'live'], ['계약', '홍길동, 트레이드로 서울 듀오스행', 'live'], ['리그', 'FA 시장 개장', 'live'], ['에이전시', '한결, 지역 에이전시로 성장', 'brief'], ['에이전시', '한결 에이전시 개업', 'opening'], ['에이전시', '한결, 2027 연간 보고서 발행', 'chat'], ['계약', '뉴욕 엠파이어스, 홍길동 방출', 'airport'], ['선수', '홍길동, 2군행', 'leave'], ['선수', '홍길동, 결혼 뒤 달라진 바람', 'interview']];
    for (const [category, title, art] of cases) expect(newsArt({ category, title }), title).toBe(art);
    expect(['2027 MVP', '2027 베스트9 포수', '2027 신인왕', '2027 국가대표'].map(cupOf)).toEqual(['player_of_year', 'glove', 'rookie_of_year', null]);
  });
  test('프롤로그 그림 스타일이 다른 화면의 .pic 에 번지지 않는다', () => {
    expect(readFileSync('src/ui/styles.css', 'utf8')).not.toMatch(/(^|[},])\s*\.pic\b/m);
  });
  test('이적하면 마스크는 그대로이고 원단만 바뀐다', () => {
    const s = start(2);
    const p = Object.values(s.players).find((x) => x.teamId === 'SD' && x.faceId)!;
    expect(Object.keys(MASK_NECK)).toHaveLength(FACE_COUNT.y + FACE_COUNT.t + FACE_COUNT.o + FACE_COUNT.v + FACE_COUNT.j + FACE_COUNT.a + FACE_COUNT.w - REMOVED_FACES.size + 1);
    // 미국, 일본, 대만 구단은 구단마다 다른 유니폼을, 그 밖의 해외 리그는 리그 유니폼을 입는다
    const jp = OVERSEAS_CLUBS.filter((c) => c.league === 'JPL' || c.league === 'AMB' || c.league === 'TWL'); expect(jp).toHaveLength(48);
    for (const c of jp) for (const k of ['home', 'away'] as const) expect(kitOf({ ...p, status: '해외', teamId: null, overseas: c.id }, k)).toBe(c.id);
    expect(kitOf({ ...p, status: '해외', teamId: null, overseas: OVERSEAS_CLUBS.find((c) => c.league === 'AUL')!.id }, 'home')).toBe('AUL-home');
    const face = p.faceId, from = kitOf(p, 'home'); p.teamId = 'DH';
    expect([p.faceId, from, kitOf(p, 'home')]).toEqual([face, 'SD-home', 'DH-home']);
    for (let i = 1; i <= SCHOOL_KITS; i++) expect(KIT_NECK[`HS${i}`]).toBeTruthy();
    // 어떤 조합이어도 원단이 화면 좌우와 아래를 덮는다
    for (const f of Object.keys(MASK_NECK)) for (const k of Object.keys(KIT_NECK)) {
      const b = clothBox(f, k), n = (v: string) => parseFloat(v);
      expect(n(b.left) <= 0 && n(b.left) + n(b.width) >= 100 && n(b.top) + n(b.height) >= 100, `${f} ${k}`).toBe(true);
    }
  });
  test('얼굴은 해가 바뀌어도 유지되고, 이전 저장에는 불러올 때 배정된다', () => {
    const s = start(4);
    const before = Object.fromEntries(Object.values(s.players).map((p) => [p.id, p.faceId]));
    s.date = '2028-01-01';
    rollover(s);
    for (const p of Object.values(s.players)) if (p.id in before && p.nationality === '대한민국') expect(p.faceId).toBe(before[p.id]);
    const old = structuredClone(s);
    for (const p of Object.values(old.players)) delete p.faceId;
    const up = upgrade(old);
    expect(Object.values(up.players).filter((p) => p.nationality === '대한민국').every((p) => p.faceId)).toBe(true);
    // 뺀 얼굴을 쓰던 선수만 새 얼굴을 받고 나머지는 그대로다
    const own = Object.values(up.players).filter((p) => p.faceId), cut = structuredClone(up);
    cut.players[own[0].id].faceId = 'y025'; cut.players[own[1].id].faceId = 'y049';
    const fixed = upgrade(cut);
    for (const p of own.slice(0, 2)) expect(existsSync(`public/face/${fixed.players[p.id].faceId}.webp`)).toBe(true);
    for (const p of own.slice(2)) expect(fixed.players[p.id].faceId).toBe(p.faceId);
    for (const id of REMOVED_FACES) expect(existsSync(`public/face/${id}.webp`)).toBe(false);
    const again = structuredClone(up); assignFaces(again);
    expect(again).toEqual(up);
  });
});

test('새 게임 화면에서는 게임 시작 버튼만 게임을 시작한다', () => {
  const career = readFileSync('src/ui/Career.tsx', 'utf8'), file = readFileSync('src/ui/parts.tsx', 'utf8').split('export function FileButton')[1];
  const form = career.slice(career.indexOf('<form'), career.indexOf('</form>'));
  expect(form).toContain('onSubmit={(e) => e.preventDefault()}');
  for (const b of [...form.matchAll(/<button[^>]*/g), ...file.matchAll(/<button[^>]*/g)]) expect(b[0]).toContain('type="button"');
  expect(career.match(/onClick=\{confirmStart\}/g)).toHaveLength(1);
});
