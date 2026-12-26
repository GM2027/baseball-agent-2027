/**
 * 해외 리그의 현지 선수. 우리와 에이전트 계약을 맺을 수 있고, 현지 구단과 계약하며 뛴다.
 * 국내 구단의 외국인 선수(해외 에이전시 전속)와는 별개다.
 */
import { queueScene } from './data/visuals';
import { power } from './founding';
import type { BatRatings, GameState, PitRatings, Player, Position } from './types';
import { isMajor, LEAGUES, leagueOf, OVERSEAS_CLUBS, type LeagueId } from './data/overseas';
import { foreignName } from './data/names';
import { teamName } from './data/teams';
import { addDays, addNews, ageOf, chance, clamp, gauss, hash01, int, isPitcher, pick, range, tidy } from './util';
import { makePlayer } from './playerGen';
import { assignFaces } from './faces';
import { MIN_INTEREST, overseasInterest } from './interest';
import { japaneseName } from './world';
import { emptyBat, emptyPit } from './stats';
import { abroadAt, quickBat, quickPit } from './sim';
import { leagueSalary, valueOvr } from './value';

type Ctx = { rng: number; seq: number; year: number };
const COUNT: Record<LeagueId, number> = { AMB: 18, JPL: 14, TWL: 0, AUL: 0, MXL: 0 };
/** 지사를 연 나라는 현지 인맥이 넓어져 더 많은 선수를 만난다 */
const WIDE = { AMB: 36, JPL: 30 } as const;
const NAMES: Record<'TWL' | 'AUL' | 'MXL', [string[], string[]]> = {
  TWL: [['천', '린', '황', '장', '우', '차이', '쉬', '궈'], ['쯔하오', '보위', '관팅', '이정', '즈룽', '청언', '유린', '자웨이', '쥔페이', '하오란']],
  AUL: [['라클런', '쿠퍼', '브로디', '제밀', '노아', '킷', '앵거스', '플린'], ['하트웰', '던모어', '피츠로이', '맥킨리', '워릭', '번사이드', '리들리', '쿼리']],
  MXL: [['에밀리오', '라몬', '이그나시오', '곤살로', '안드레스', '파블로', '오마르', '세르히오'], ['살바티에라', '몬테스', '오로스코', '비야레알', '카마초', '엘리손도', '바란다', '킨테로']],
};
const POS: Position[] = ['SP', 'SP', 'SP', 'RP', 'RP', 'C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF'];
export const isNative = (p: Pick<Player, 'nationality' | 'agencyId' | 'status'>) => p.nationality !== '대한민국' && p.agencyId !== 'overseas' && (p.status === '해외' || p.status === '은퇴');

function makeNative(s: Ctx, league: LeagueId, date: string): Player {
  const L = LEAGUES[league], pos = pick(s, POS), age = int(s, 21, 33);
  const p = makePlayer(s, new Set(), { pos, age, ovr: clamp(gauss(s, L.level + (age <= 24 ? -4 : 0), 4), 44, 84), foreign: true });
  p.name = league === 'JPL' ? japaneseName(s) : league === 'AMB' ? foreignName(s).name : `${pick(s, NAMES[league][0])} ${pick(s, NAMES[league][1])}`;
  p.nationality = L.country; p.status = '해외'; p.goal = '주전 확보'; p.hadFa = true; p.college = false; p.favTeams = []; p.adapt = { v: 90, at: league };
  p.overseas = pick(s, OVERSEAS_CLUBS.filter((c) => c.league === league)).id;
  p.fame = Math.round(clamp((p.ovr - 52) * 1.9 + gauss(s, 0, 4), 1, 70));
  const n = Math.min(3, age - 20);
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
/** 리그마다 정해 둔 인원까지 채운다. 해마다 새 얼굴이 나오고, 난수는 따로 써서 국내 리그 결과를 바꾸지 않는다 */
export function fillNatives(s: GameState) {
  const c: Ctx = { rng: Math.floor(hash01(`${s.rng}native${s.year}`) * 2 ** 31), seq: s.seq, year: s.year }, list = Object.values(s.players).filter((p) => isNative(p) && p.status === '해외' && p.agencyId !== 'me');
  for (const league of Object.keys(LEAGUES) as LeagueId[]) for (let n = list.filter((p) => leagueOf(p.overseas)?.id === league).length; n < (isMajor(league) && s.agency.branch?.[league] ? WIDE[league] : COUNT[league]); n++) { const p = makeNative(c, league, addDays(`${s.year}-01-01`, -20)); s.players[p.id] = p; }
  s.seq = c.seq;
}
/** 지금 열지 않는 리그의 현지 선수를 저장에서 뺀다. 우리가 맡은 선수와 협상 중인 선수는 남긴다 */
export function dropClosed(s: GameState) {
  for (const p of Object.values(s.players)) if (isNative(p) && p.status === '해외' && p.agencyId !== 'me' && !isMajor(leagueOf(p.overseas)?.id) && !s.negotiations.some((n) => n.playerId === p.id && n.status === '진행')) delete s.players[p.id];
}
export const ensureNatives = (s: GameState) => { if (!Object.values(s.players).some(isNative)) fillNatives(s); assignFaces(s); };

/* ---------- 미국·일본의 FA 자격 ---------- */
/** 1군에서 채워야 하는 시즌. 미국은 6시즌, 일본은 국내 이적 기준 8시즌. from은 기록이 남아 있지 않은 선수의 경력을 어림하는 나이 */
export const OS_FA: Partial<Record<LeagueId, { need: number; from: number }>> = { AMB: { need: 6, from: 24 }, JPL: { need: 8, from: 20 } };
/** FA 자격을 채우지 못한 현지 선수는 지금 구단하고만 재계약한다. 구단이 원하지 않거나 협상을 끝낸 선수는 풀려난다 */
export function osHold(s: GameState, p: Player): { club: string; left: number } | null {
  const L = isNative(p) && p.status === '해외' ? leagueOf(p.overseas) : null, R = L && OS_FA[L.id]; if (!R || !p.overseas) return null;
  const left = R.need - Math.max(new Set(p.career.filter((c) => c.overseas && !c.farm).map((c) => c.year)).size, ageOf(s, p) - R.from), club = p.overseas;
  if (left <= 0 || overseasInterest(s, p, club) < MIN_INTEREST || s.negotiations.some((n) => n.playerId === p.id && n.status === '진행' && n.no?.includes(club))) return null;
  return { club, left };
}

/** 현지 선수 영입의 어려움. 해외에 선수를 보내 본 경험과 인맥이 쌓이면 줄어든다 */
export const nativeBarrier = (s: GameState, p: Player) => (isNative(p) ? Math.min(0, -15 - (isMajor(leagueOf(p.overseas)?.id) ? 4 : 0) + s.legacy.ids.abroad.length * 2.5 + (power(s) - 20) * 0.12) : 0);

/** 11월 8일: 다른 회사나 무소속 현지 선수의 재계약과 은퇴. 우리 선수의 계약은 사용자가 협상한다 */
export function nativesYear(s: GameState, retire: (p: Player) => void) {
  for (const p of Object.values(s.players)) {
    if (!isNative(p) || p.status !== '해외' || !p.contract) continue;
    if (p.contract.endYear > s.year && (p.agencyId === 'me' || isMajor(leagueOf(p.overseas)?.id))) continue;
    const L = leagueOf(p.overseas)!, age = ageOf(s, p), done = !isMajor(L.id) || age >= 39 || (age >= 35 && valueOvr(p) < L.level) || p.contract.endYear < s.year - 1;
    if (p.agencyId === 'me') { if ((done && (isMajor(L.id) || age >= 39)) || p.contract.endYear < s.year) { addNews(s, '선수', `${p.name}, 은퇴 선언`, `${age}세로 ${teamName(p.overseas)}에서의 선수 생활을 마무리했다.`, { playerId: p.id, mine: true, ev: 'retirement_ceremony' }); queueScene(s, 'retire', p.id, { team: p.overseas }); retire(p); } continue; }
    if (done || valueOvr(p) < L.level - 9) { delete s.players[p.id]; continue; }
    const y = chance(s, 0.5) ? Math.min(2, L.years) : 1;
    p.contract = { ...p.contract, type: '해외', salary: Math.max(L.min, tidy(leagueSalary(s, p, L) * 0.9)), startYear: s.year + 1, endYear: s.year + y, signedOn: s.date };
  }
}
