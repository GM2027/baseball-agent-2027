/**
 * 해외 리그의 현지 선수. 우리와 에이전트 계약을 맺을 수 있고, 현지 구단과 계약하며 뛴다.
 * 국내 구단의 외국인 선수(해외 에이전시 전속)와는 별개다.
 */
import { freshStart } from './restless';
import { queueScene } from './data/visuals';
import { power } from './founding';
import type { BatRatings, GameState, PitRatings, Player, Position } from './types';
import { isMajor, isOpen, LEAGUES, leagueOf, OVERSEAS_CLUBS, type LeagueId } from './data/overseas';
import { foreignName } from './data/names';
import { teamName } from './data/teams';
import { addDays, addNews, ageOf, chance, clamp, gauss, hash01, int, isPitcher, pick, range, tidy } from './util';
import { makePlayer } from './playerGen';
import { assignFaces } from './faces';
import { foreignLeft, MIN_INTEREST, overseasInterest } from './interest';
import { japaneseName } from './world';
import { emptyBat, emptyPit } from './stats';
import { abroadAt, quickBat, quickPit } from './sim';
import { leagueSalary, valueOvr } from './value';

type Ctx = { rng: number; seq: number; year: number };
const COUNT: Record<LeagueId, number> = { AMB: 18, JPL: 14, TWL: 0, AUL: 0, MXL: 0 };
/** 지사를 연 나라는 현지 인맥이 넓어져 더 많은 선수를 만난다 */
const WIDE = { AMB: 36, JPL: 30 } as const;
const NAMES: Record<'TWL' | 'AUL' | 'MXL', [string[], string[]]> = {
  TWL: [['천', '린', '황', '장', '우', '차이', '쉬', '궈', '정', '셰', '훙', '추', '랴오', '라이', '쑤', '예', '뤼', '펑', '판', '장간'], ['쯔하오', '보위', '관팅', '밍허', '즈카이', '청언', '유량', '웨이룬', '쥔페이', '하오란', '이판', '자허우', '성카이', '룽청', '보루이', '즈위안', '카이원', '톈위', '밍쉰', '셴저', '위안커', '징하오', '더룬', '쭝루이', '윈카이', '페이슝']],
  AUL: [['라클런', '쿠퍼', '브로디', '제밀', '노아', '킷', '앵거스', '플린'], ['하트웰', '던모어', '피츠로이', '맥킨리', '워릭', '번사이드', '리들리', '쿼리']],
  MXL: [['에밀리오', '라몬', '이그나시오', '곤살로', '안드레스', '파블로', '오마르', '세르히오'], ['살바티에라', '몬테스', '오로스코', '비야레알', '카마초', '엘리손도', '바란다', '킨테로']],
};
const POS: Position[] = ['SP', 'SP', 'SP', 'RP', 'RP', 'C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF'];
export const isNative = (p: Pick<Player, 'nationality' | 'agencyId' | 'status'>) => p.nationality !== '대한민국' && p.agencyId !== 'overseas' && (p.status === '해외' || p.status === '은퇴');

interface Want { club: string; pos: Position; age: number; plus: number; taken: Set<string> }
function makeNative(s: Ctx, league: LeagueId, date: string, w?: Want): Player {
  const L = LEAGUES[league], pos = w?.pos ?? pick(s, POS), age = w?.age ?? int(s, 21, 33);
  const p = makePlayer(s, new Set(), { pos, age, ovr: clamp(gauss(s, L.level + (w ? w.plus : age <= 24 ? -4 : 0), w ? 2.8 : 4), 44, 84), foreign: true });
  p.name = league === 'JPL' ? japaneseName(s) : league === 'AMB' ? foreignName(s).name : `${pick(s, NAMES[league][0])} ${pick(s, NAMES[league][1])}`;
  if (w) { for (let i = 0; i < 20 && w.taken.has(p.name); i++) p.name = `${pick(s, NAMES.TWL[0])} ${pick(s, NAMES.TWL[1])}`; w.taken.add(p.name); }
  p.nationality = L.country; p.status = '해외'; p.goal = '주전 확보'; p.hadFa = true; p.college = false; p.favTeams = []; p.adapt = { v: 90, at: league };
  p.overseas = w?.club ?? pick(s, OVERSEAS_CLUBS.filter((c) => c.league === league)).id;
  p.fame = Math.round(clamp((p.ovr - 52) * 1.9 + gauss(s, 0, 4), 1, 70));
  const n = Math.min(3, age - (w ? 19 : 20));
  for (let k = n; k >= 1; k--) {
    const load = clamp(gauss(s, 0.6 + (p.ovr - L.level) * 0.04, 0.15), 0.2, 1), off = age < 27 ? k * 1.2 : 0, r = Object.fromEntries(Object.entries(p.ratings).map(([a, v]) => [a, (v as number) - off])), form = gauss(s, 0, 2.2);
    const rec: Player['career'][number] = { year: s.year - k, ovr: Math.round(p.ovr - off), teamId: null, overseas: p.overseas, regDays: 0, salary: 0, awards: [] };
    if (isPitcher(p)) {
      const sp = pos === 'SP', g = Math.max(5, Math.round((sp ? 26 : 55) * load)), l = (rec.osPit = emptyPit());
      quickPit(s, r as unknown as PitRatings, form, Math.round(g * (sp ? 16 : 3)), g, sp ? g : 0, abroadAt(L), l);
      const dec = Math.round(g * (sp ? 0.65 : 0.1)); l.w = Math.round(dec * clamp(0.5 + (p.ovr - L.level) * 0.014, 0.2, 0.8)); l.l = dec - l.w;
    } else { const g = Math.max(20, Math.round(125 * load)); quickBat(s, r as unknown as BatRatings, form, Math.round(g * 3.8), g, abroadAt(L), (rec.osBat = emptyBat())); }
    p.career.push(rec);
  }
  const years = int(s, 1, Math.min(3, L.years));
  p.contract = { type: '해외', teamId: p.overseas, salary: Math.max(L.min, tidy(leagueSalary(s, p, L) * range(s, 0.8, 1))), startYear: s.year, endYear: s.year + years - 1, bonus: 0, incentive: 0, signedOn: date };
  for (const c of p.career) c.salary = Math.max(L.min, tidy(p.contract.salary * 0.8));
  return p;
}
/** 리그마다 정해 둔 인원까지 채운다. 그 리그에서 뛰는 다른 나라 선수는 세지 않는다. 해마다 새 얼굴이 나오고, 난수는 따로 써서 국내 리그 결과를 바꾸지 않는다 */
export function fillNatives(s: GameState) {
  const c: Ctx = { rng: Math.floor(hash01(`${s.rng}native${s.year}`) * 2 ** 31), seq: s.seq, year: s.year }, list = Object.values(s.players).filter((p) => isNative(p) && p.status === '해외' && p.agencyId !== 'me');
  for (const league of (Object.keys(LEAGUES) as LeagueId[]).filter((k) => k !== 'TWL')) for (let n = list.filter((p) => leagueOf(p.overseas)?.id === league && (!isMajor(league) || p.nationality === LEAGUES[league].country)).length; n < (isMajor(league) && s.agency.branch?.[league] ? WIDE[league] : COUNT[league]); n++) { const p = makeNative(c, league, addDays(`${s.year}-01-01`, -20)); s.players[p.id] = p; }
  s.seq = c.seq;
  fillTaiwan(s);
}
/** 한 나라에 둘 수 있는 현지 선수의 수. 저장이 끝없이 커지지 않게 한다 */
export const NATIVE_MAX = 70;
/** 지사 스카우트가 아직 알려지지 않은 현지 선수를 새로 찾아낸다. 미국과 일본만 해당한다 */
export function meetNatives(s: GameState, league: 'AMB' | 'JPL', count: number): Player[] {
  const land = LEAGUES[league].country, now = Object.values(s.players).filter((p) => isNative(p) && p.status === '해외' && p.agencyId !== 'me' && p.nationality === land).length;
  const c: Ctx = { rng: Math.floor(hash01(`${s.rng}meet${league}${s.date}`) * 2 ** 31), seq: s.seq, year: s.year }, out: Player[] = [];
  for (let i = now; i < NATIVE_MAX && out.length < count; i++) { const p = makeNative(c, league, addDays(`${s.year}-01-01`, -20)); s.players[p.id] = p; out.push(p); }
  s.seq = c.seq; if (out.length) assignFaces(s);
  return out;
}
/** 대만 구단마다 갖추는 자리. 여섯 구단이 신인부터 베테랑까지 한 명씩 채운다 */
export const TW_ROSTER: readonly Position[] = ['SP', 'SP', 'SP', 'RP', 'RP', 'RP', 'C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF'];
const inTaiwan = (p: Player) => p.status === '해외' && p.nationality === '대만' && leagueOf(p.overseas)?.id === 'TWL';
/** 나이대별 기량. 갓 입단한 선수는 낮고 20대 후반에 가장 높다 */
const twPlus = (age: number) => (age <= 22 ? -7 : age <= 25 ? -3 : age <= 31 ? 2 : age <= 35 ? 1 : -2);
/** 비어 있는 자리를 채운다. 처음에는 모든 나이대로, 다음 해부터는 주로 신인으로 채운다 */
export function fillTaiwan(s: GameState) {
  const c: Ctx = { rng: Math.floor(hash01(`${s.rng}taiwan${s.year}`) * 2 ** 31), seq: s.seq, year: s.year }, all = Object.values(s.players).filter(inTaiwan), first = !all.length, taken = new Set(all.map((p) => p.name));
  for (const club of OVERSEAS_CLUBS.filter((x) => x.league === 'TWL')) {
    const own = all.filter((p) => p.overseas === club.id).map((p) => p.pos), ace = first ? [pick(c, ['SP', 'RP']), pick(c, ['1B', 'SS', 'CF', '3B'])] : [];
    for (const pos of TW_ROSTER) {
      const i = own.indexOf(pos); if (i >= 0) { own.splice(i, 1); continue; }
      const top = ace.indexOf(pos), star = top >= 0; if (star) ace.splice(top, 1);
      const age = star ? int(c, 25, 31) : first ? pick(c, [19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34, 36, 38]) : chance(c, 0.7) ? int(c, 18, 22) : int(c, 23, 28);
      const p = makeNative(c, 'TWL', addDays(`${s.year}-01-01`, -20), { club: club.id, pos, age, plus: star ? 8 : twPlus(age), taken }); s.players[p.id] = p;
    }
  }
  s.seq = c.seq;
}
/** 다른 리그에서 자리를 잃은 선수가 대만 구단에서 새로 시작한다. 외국인 자리가 남은 구단이 없으면 false */
export function toTaiwan(s: GameState, p: Player, years = 1): boolean {
  const own = p.nationality === '대만', list = OVERSEAS_CLUBS.filter((c) => c.league === 'TWL' && (own || foreignLeft(s, c.id) > 0)); if (!list.length) return false;
  const club = list.map((c) => [hash01(`${c.id}${p.id}${s.year}to`), c.id] as const).reduce((a, b) => (b[0] > a[0] ? b : a))[1], L = LEAGUES.TWL;
  freshStart(p, club); // 앞 구단에서 품은 이적 희망은 두고 온다
  for (const k of ['minor', 'nextContract', 'injury', 'homeTeam', 'faMarket', 'releasedYear'] as const) if (k === 'nextContract' || k === 'injury') p[k] = null; else delete p[k];
  Object.assign(p, { status: '해외', overseas: club, teamId: null, squad: '2군', agencyId: p.agencyId === 'me' ? 'me' : null, adapt: { at: 'TWL', v: own ? 90 : 55 } });
  p.contract = { type: '해외', teamId: club, salary: Math.max(L.min, tidy(leagueSalary(s, p, L) * 0.95)), startYear: s.year + (years ? 1 : 0), endYear: s.year + years, bonus: 0, incentive: 0, signedOn: s.date };
  return true;
}
/** 대만 구단에서 세 시즌을 채운 선수는 구단의 허락을 받아 해외 구단과 협상할 수 있다 */
export const twSeasons = (s: GameState, p: Player) => Math.max(new Set(p.career.filter((c) => leagueOf(c.overseas)?.id === 'TWL').map((c) => c.year)).size, inTaiwan(p) ? Math.min(3, ageOf(s, p) - 22) : 0);
/** 국내 구단의 아시아쿼터 후보. 대만에서 세 시즌을 뛴 선수 가운데 고른다 */
export const quotaMen = (s: GameState) => Object.values(s.players).filter((p) => inTaiwan(p) && !p.injury && p.ovr >= 64 && p.ovr <= 74 && ageOf(s, p) <= 32 && twSeasons(s, p) >= 3).sort((a, b) => b.ovr - a.ovr);
/** 지금 열지 않는 리그의 현지 선수를 저장에서 뺀다. 우리가 맡은 선수와 협상 중인 선수는 남긴다 */
export function dropClosed(s: GameState) {
  for (const p of Object.values(s.players)) if (isNative(p) && p.status === '해외' && p.agencyId !== 'me' && !isOpen(leagueOf(p.overseas)?.id) && !s.negotiations.some((n) => n.playerId === p.id && n.status === '진행')) delete s.players[p.id];
}
export const ensureNatives = (s: GameState) => { const l = Object.values(s.players).filter(isNative); if (!l.length) fillNatives(s); else if (!l.some(inTaiwan)) fillTaiwan(s);
  // v1.65.1: 찾을 선수가 없어 빈손으로 끝난 지사 스카우팅을 한 번만 다시 할 수 있게 한다
  if (!s.done['scout-empty']) { s.done['scout-empty'] = true; for (const k of ['AMB', 'JPL'] as const) { const b = s.agency.branch?.[k]; if (b?.scouted && !l.some((p) => p.nationality === LEAGUES[k].country && p.status === '해외' && p.agencyId !== 'me' && !(p.scout > 0))) delete b.scouted; } }
  assignFaces(s); };

/* ---------- 미국·일본·대만의 FA 자격 ---------- */
/** 1군에서 채워야 하는 시즌. 미국은 6시즌, 일본은 국내 이적 기준 8시즌, 대만은 9시즌. from은 기록이 남아 있지 않은 선수의 경력을 어림하는 나이 */
export const OS_FA: Partial<Record<LeagueId, { need: number; from: number }>> = { AMB: { need: 6, from: 24 }, JPL: { need: 8, from: 20 }, TWL: { need: 9, from: 21 } };
/** FA 자격을 채우지 못한 현지 선수는 지금 구단하고만 재계약한다. 구단이 원하지 않거나 협상을 끝낸 선수는 풀려난다 */
export function osHold(s: GameState, p: Player): { club: string; left: number; away?: true } | null {
  const L = isNative(p) && p.status === '해외' ? leagueOf(p.overseas) : null, R = L && OS_FA[L.id]; if (!R || !p.overseas) return null;
  const left = R.need - Math.max(new Set(p.career.filter((c) => c.overseas && !c.farm).map((c) => c.year)).size, ageOf(s, p) - R.from), club = p.overseas;
  if (left <= 0 || overseasInterest(s, p, club) < MIN_INTEREST || s.negotiations.some((n) => n.playerId === p.id && n.status === '진행' && n.no?.includes(club))) return null;
  return { club, left, ...(L.id === 'TWL' && p.nationality === '대만' && twSeasons(s, p) >= 3 ? { away: true as const } : {}) };
}

/** 현지 선수 영입의 어려움. 해외에 선수를 보내 본 경험과 인맥이 쌓이면 줄어든다 */
export const nativeBarrier = (s: GameState, p: Player) => (isNative(p) ? Math.min(0, -15 - (isMajor(leagueOf(p.overseas)?.id) ? 4 : 0) + s.legacy.ids.abroad.length * 2.5 + (power(s) - 20) * 0.12) : 0);

/** 11월 8일: 다른 회사나 무소속 현지 선수의 재계약과 은퇴. 우리 선수의 계약은 사용자가 협상한다 */
export function nativesYear(s: GameState, retire: (p: Player) => void) {
  for (const p of Object.values(s.players)) {
    if (!isNative(p) || p.status !== '해외' || !p.contract) continue;
    if (p.agencyId !== 'me' && goUp(s, p)) continue;
    if (p.contract.endYear > s.year && (p.agencyId === 'me' || isOpen(leagueOf(p.overseas)?.id))) continue;
    const L = leagueOf(p.overseas)!, age = ageOf(s, p), done = !isOpen(L.id) || age >= 39 || (age >= 35 && valueOvr(p) < L.level) || p.contract.endYear < s.year - 1;
    if (p.agencyId === 'me') { if ((done && (isOpen(L.id) || age >= 39)) || p.contract.endYear < s.year) { addNews(s, '선수', `${p.name}, 은퇴 선언`, `${age}세로 ${teamName(p.overseas)}에서의 선수 생활을 마무리했다.`, { playerId: p.id, mine: true, ev: 'retirement_ceremony' }); queueScene(s, 'retire', p.id, { team: p.overseas }); retire(p); } continue; }
    if (done || valueOvr(p) < L.level - (L.id === 'TWL' && age <= 24 ? 16 : 9)) {
      // 미국과 일본에서 밀려난 선수 일부는 대만에서 뛴다
      if (isMajor(L.id) && age <= 37 && valueOvr(p) >= LEAGUES.TWL.level + 4 && chance(s, 0.4) && toTaiwan(s, p)) continue;
      delete s.players[p.id]; continue;
    }
    const y = chance(s, 0.5) ? Math.min(2, L.years) : 1;
    p.contract = { ...p.contract, type: '해외', salary: Math.max(L.min, tidy(leagueSalary(s, p, L) * 0.9)), startYear: s.year + 1, endYear: s.year + y, signedOn: s.date };
  }
}
/** 대만의 상위권 선수는 일본이나 미국으로 떠난다 */
function goUp(s: GameState, p: Player): boolean {
  const age = ageOf(s, p), v = valueOvr(p); if (!inTaiwan(p) || age > 31 || v < 69 || twSeasons(s, p) < 3 || !chance(s, clamp(0.15 + (v - 69) * 0.06, 0.15, 0.6))) return false;
  const L = LEAGUES[v >= 78 && chance(s, 0.5) ? 'AMB' : 'JPL'], from = p.overseas!, club = pick(s, OVERSEAS_CLUBS.filter((c) => c.league === L.id)).id;
  p.overseas = club; p.adapt = { at: L.id, v: 50 };
  p.contract = { type: '해외', teamId: club, salary: Math.max(L.min, tidy(leagueSalary(s, p, L) * 0.85)), startYear: s.year + 1, endYear: s.year + 2, bonus: 0, incentive: 0, signedOn: s.date };
  addNews(s, '리그', `${p.name}, ${teamName(club)} 입단`, `${teamName(from)}에서 뛰던 대만 ${p.pos}이 ${L.country} 무대에 도전한다. 계약은 2년이다.`, { playerId: p.id });
  return true;
}
