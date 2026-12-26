/**
 * 해외 에이전시와 해외 리그 선수. 국내 선수 데이터와 섞이지 않게 따로 보관한다.
 * 시즌마다 국내와 같은 경기 계산식으로 성적을 만들고, 그 성적으로 수상·계약·명성을 정한다.
 * 난수는 world.rng만 쓰므로 국내 리그의 결과에는 영향을 주지 않는다.
 */
import type { BatLine, BatRatings, GameState, PitLine, PitRatings, Player, Position, World, WorldAgency, WorldStar } from './types';
import { isOpen, LEAGUES, leagueOf, MAJORS, OPEN, OVERSEAS_CLUBS, SCOUTS, type MajorId, type OpenId } from './data/overseas';
import { foreignName, WORLD_AGENCIES as AGENCIES } from './data/names';
import { clamp, gauss, hash01, int, isPitcher, nextId, pick, range, tidy } from './util';
import { batScore, emptyBat, emptyPit, era, avg, lineText, pitScore } from './stats';
import { makeRatings } from './playerGen';
import { calcOvr } from './value';
import { abroadAt, quickBat, quickPit } from './sim';
import { addAward, emptyFeats } from './feats';

export const japaneseName = (s: { rng: number }) => `${pick(s, JP_LAST)} ${pick(s, JP_FIRST)}`;
export const AREA: Record<OpenId, string> = { AMB: '미국', JPL: '일본', TWL: '대만' };
const JP_LAST = ['아사히나', '쿠로사와', '히라오카', '미즈시마', '나루세', '카자마', '토키와', '세리자와', '유즈키', '하야미', '모치즈키', '시라이시'];
const JP_FIRST = ['렌지', '다이고', '신야', '코헤이', '마사토', '유마', '타쿠미', '이오리', '카이토', '소스케', '하루키', '류노스케'];
const POS: Position[] = ['SP', 'SP', 'SP', 'RP', 'C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF'];
/** 게임 시작 전에 미리 진행해 두는 시즌 수. 회사의 이력이 이 기간의 실제 결과로 쌓인다. */
const PAST = 8;

/** 리그 시세. 국내 자유 시장과 같은 곡선에 리그 배율을 곱한다. */
const pay = (x: WorldStar, year: number) => {
  const L = LEAGUES[x.league], age = year - x.born, ageF = age <= 31 ? 1 : clamp(1 - (age - 31) * 0.07, 0.35, 1);
  return Math.max(L.min, tidy(Math.min(300000, 1800 + 9000 * Math.exp((x.ovr - 62) * 0.118) * ageF) * L.mult));
};
function sign(w: World, x: WorldStar, year: number) {
  const L = LEAGUES[x.league], age = year - x.born, years = age <= 24 ? 1 : Math.min(L.years, age <= 31 ? 5 : age <= 34 ? 3 : 1);
  x.salary = pay(x, year); x.end = year + years - 1;
  const f = w.agencies.find((a) => a.id === x.agencyId)!.feats;
  f.total += x.salary * years; f.deals++;
}
function makeStar(w: World, league: MajorId, agencyId: string, year: number, rookie: boolean): WorldStar {
  const L = LEAGUES[league], pos = pick(w, POS), age = rookie ? int(w, 21, 24) : int(w, 23, 34);
  const ratings = makeRatings(w as never, pos, 60);
  const target = clamp(gauss(w, L.need + (rookie ? -2 : 1), 4), 62, 95), diff = target - calcOvr(pos, ratings);
  for (const k of Object.keys(ratings)) { const r = ratings as unknown as Record<string, number>; r[k] = Math.round(clamp(r[k] + diff, 25, 99) * 10) / 10; }
  const name = league === 'JPL' ? `${pick(w, JP_LAST)} ${pick(w, JP_FIRST)}` : foreignName(w).name;
  const x: WorldStar = { id: nextId(w, 's'), name, pos, born: year - age, league, club: pick(w, OVERSEAS_CLUBS.filter((c) => c.league === league)).id, agencyId, ratings, ovr: Math.round(calcOvr(pos, ratings)), salary: 0, end: 0, titles: 0, debut: rookie ? year : year - 1 };
  sign(w, x, year);
  const a = w.agencies.find((q) => q.id === agencyId)!;
  a.feats.abroad++; if (league === 'AMB') a.feats.majors++;
  return x;
}

interface Row { league: OpenId; pos: Position; bat?: BatLine; pit?: PitLine; rookie: boolean; win: (name: string) => void }
/** 한 시즌의 성적과 리그별 시상. 해외에서 뛰는 우리나라 선수도 같은 후보에 오른다. */
function season(w: World, extra: Row[], year: number) {
  const rows: Row[] = [...extra];
  for (const x of w.stars) {
    const L = LEAGUES[x.league], form = gauss(w, 0, 2.2), load = clamp(gauss(w, 0.9, 0.13), 0.35, 1), q = clamp(0.5 + (x.ovr - L.level) * 0.014, 0.25, 0.75);
    let bat: BatLine | undefined, pit: PitLine | undefined;
    if (isPitcher(x)) {
      const sp = x.pos === 'SP', g = Math.round((sp ? 29 : 60) * load);
      pit = emptyPit(); quickPit(w, x.ratings as PitRatings, form, Math.round(g * (sp ? 16.8 : 3)), g, sp ? g : 0, abroadAt(L), pit);
      const dec = Math.round(g * (sp ? 0.68 : 0.11)); pit.w = Math.round(dec * q); pit.l = dec - pit.w;
      if (!sp) { if (x.ovr >= L.level + 5) pit.sv = Math.round(g * 0.45); else pit.hld = Math.round(g * 0.25); }
    } else { bat = emptyBat(); const g = Math.round(150 * load); quickBat(w, x.ratings as BatRatings, form, Math.round(g * 4.1), g, abroadAt(L), bat); }
    x.pts = Math.round((bat ? batScore(bat) : 0) + (pit ? pitScore(pit) : 0));
    x.last = `${year}년 ${lineText(bat, pit)}`;
    const a = w.agencies.find((v) => v.id === x.agencyId)!;
    rows.push({ league: x.league, pos: x.pos, bat, pit, rookie: x.debut === year, win: (name) => { x.titles++; addAward(a.feats, name); } });
  }
  for (const league of OPEN) {
    const list = rows.filter((r) => r.league === league), pts = (r: Row) => (r.bat ? batScore(r.bat) : 0) + (r.pit ? pitScore(r.pit) : 0);
    const give = (name: string, a: Row[], f: (r: Row) => number) => { if (a.length) a.reduce((x, y) => (f(y) > f(x) ? y : x)).win(`${AREA[league]} 리그 ${name}`); };
    give('MVP', list, pts); give('신인왕', list.filter((r) => r.rookie), pts);
    const tw = league === 'TWL', qb = list.filter((r) => r.bat && r.bat.pa >= (tw ? 330 : 446)), qp = list.filter((r) => r.pit && r.pit.outs >= (tw ? 330 : 432));
    give('타격왕', qb, (r) => avg(r.bat!)); give('홈런왕', qb, (r) => r.bat!.hr); give('평균자책점 1위', qp, (r) => -era(r.pit!)); give('탈삼진왕', qp, (r) => r.pit!.so);
  }
}

/** 새해: 나이에 따른 기량 변화, 만료된 계약 갱신, 은퇴와 세대교체, 회사 명성 */
function newYear(w: World, year: number) {
  for (const x of [...w.stars]) {
    x.prev = x.ovr;
    const age = year - x.born, d = age <= 25 ? range(w, -0.3, 2.6) : age <= 29 ? range(w, -0.7, 1.2) : age <= 32 ? range(w, -1.5, 0.6) : range(w, -3.4, -0.2);
    for (const k of Object.keys(x.ratings)) { const r = x.ratings as unknown as Record<string, number>; r[k] = Math.round(clamp(r[k] + d, 25, 99) * 10) / 10; }
    x.ovr = Math.round(calcOvr(x.pos, x.ratings));
    if (x.end >= year) continue;
    if (age >= 38 || x.ovr < LEAGUES[x.league].need - 9) {
      w.stars = w.stars.filter((s) => s !== x);
      // 명성이 높고 여유가 있는 회사가 다음 세대를 데려간다
      const list = w.agencies.filter((a) => a.league === x.league), v = (a: WorldAgency) => a.reputation - w.stars.filter((s) => s.agencyId === a.id).length * 7 + range(w, 0, 25);
      const best = list.map((a) => [v(a), a] as const).reduce((a, b) => (b[0] > a[0] ? b : a))[1];
      w.stars.push(makeStar(w, x.league, best.id, year, true));
    } else sign(w, x, year);
  }
  for (const [a, fair] of fame(w)) a.reputation = Math.round(clamp(a.reputation + (fair - a.reputation) * 0.25, 5, 97) * 10) / 10;
}
/** 소속 선수의 연봉 총액에 어울리는 명성 */
function fame(w: World): [WorldAgency, number][] {
  const paid = (a: WorldAgency) => w.stars.reduce((n, x) => n + (x.agencyId === a.id ? x.salary : 0), 0);
  // 작은 회사가 늘어도 기준이 내려가지 않게 상위 50곳의 평균과 비교한다
  const top = w.agencies.map(paid).sort((a, b) => b - a).slice(0, 50), mean = top.reduce((n, v) => n + v, 0) / top.length || 1;
  return w.agencies.map((a) => [a, clamp(30 + Math.sqrt(paid(a) / mean) * 34, 20, 96)]);
}

/** 상위 회사(미국 10곳, 일본 6곳)는 크게, 나머지는 선수 몇 명만 둔 작은 회사로 시작한다 */
const START: Record<MajorId, (i: number) => { n: number; rep: number }> = {
  AMB: (i) => (i < 10 ? { n: 10 - Math.round(i * 0.5), rep: 74 - i * 4 } : { n: Math.max(1, 5 - Math.round((i - 10) * 0.2)), rep: Math.max(12, 36 - (i - 10) * 0.9) }),
  JPL: (i) => (i < 6 ? { n: 7 - Math.round(i * 0.5), rep: 60 - i * 4 } : { n: Math.max(1, 4 - Math.round((i - 6) * 0.28)), rep: Math.max(12, 34 - (i - 6) * 1.5) }),
};
/** 구단이 14곳이던 저장의 해외 선수를 새 구단까지 고르게 나눈다. 능력치, 계약, 소속 에이전시는 그대로 둔다 */
export function spreadStars(w: World, id: string) {
  for (const league of MAJORS) {
    const list = OVERSEAS_CLUBS.filter((c) => c.league === league), late = new Set(list.slice(SCOUTS[league]).map((c) => c.id)), mine = w.stars.filter((x) => x.league === league);
    if (!mine.some((x) => late.has(x.club))) for (const x of mine) x.club = list[Math.floor(hash01(`${id}${x.id}club`) * list.length)].id;
  }
}
/** 아직 없는 회사를 만들고 첫 소속 선수를 채운다 */
function found(w: World, from: number, has: (id: string) => boolean) {
  for (const league of Object.keys(AGENCIES) as MajorId[]) AGENCIES[league].forEach((name, i) => {
    const id = `W${league}${i + 1}`, { n, rep } = START[league](i);
    if (has(id)) return;
    w.agencies.push({ id, name, league, reputation: rep, feats: emptyFeats() });
    for (let k = 0; k < n; k++) w.stars.push(makeStar(w, league, id, from, false));
  });
}
/**
 * 해외 회사가 적던 저장(16곳, 50곳)에 새 회사를 더한다. 기존 회사와 선수, 난수는 바꾸지 않는다.
 * 지난 시즌의 상은 이미 기존 회사가 받았으므로, 새 회사는 계약 실적만 쌓고 수상은 앞으로의 시즌부터 받는다.
 */
export function fillWorld(w: World, id: string, year: number) {
  const old = new Set(w.agencies.map((a) => a.id));
  if (old.size >= AGENCIES.AMB.length + AGENCIES.JPL.length) return;
  const side: World = { rng: Math.floor(hash01(id + (old.size > 16 ? `world${old.size}` : 'world2')) * 2 ** 31), seq: w.seq, agencies: [], stars: [], settled: 0 };
  found(side, year - PAST, (x) => old.has(x));
  for (let y = year - PAST; y < year; y++) newYear(side, y + 1);
  w.seq = side.seq; w.agencies.push(...side.agencies); w.stars.push(...side.stars);
  for (const [a, fair] of fame(w)) if (!old.has(a.id)) a.reputation = Math.round(fair * 10) / 10;
}

export function makeWorld(id: string, year: number): World {
  const w: World = { rng: Math.floor(hash01(id + 'world') * 2 ** 31), seq: 0, agencies: [], stars: [], settled: year - 1 };
  const from = year - PAST;
  found(w, from, () => false);
  for (let y = from; y < year; y++) { season(w, [], y); newYear(w, y + 1); }
  return w;
}

/** 11월 1일. 해외에서 뛴 소속 선수별 수상 내역을 돌려준다. */
export function settleWorld(s: GameState, playing: Player[]): Map<string, string[]> {
  const won = new Map<string, string[]>();
  if (s.world.settled >= s.year) return won;
  s.world.settled = s.year;
  season(s.world, playing.filter((p) => (p.osBat || p.osPit) && isOpen(leagueOf(p.overseas)?.id)).map((p) => ({
    league: leagueOf(p.overseas)!.id as OpenId, pos: p.pos, bat: p.osBat, pit: p.osPit, rookie: !p.career.some((c) => c.osBat || c.osPit),
    win: (name) => { won.set(p.id, [...(won.get(p.id) ?? []), name]); },
  })), s.year);
  return won;
}
export const rolloverWorld = (s: GameState) => newYear(s.world, s.year);
