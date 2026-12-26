import type { GameState, LeagueRules } from '../types';
import { INDIE, INDIE_BASE, INDIE_IDS } from './indie';
import { LEAGUE_BASE, LEAGUES } from './overseas';
import { ABROAD_ALL, abroadClub, ALL_BASE, FARM_BASE, FARM_NAME } from './farm';

export interface TeamInfo { id: string; name: string; short: string; city: string; stadium: string; color: string }

/** 가상 10개 구단. 로스터 패치에서도 이 id를 사용한다. */
export const TEAMS: TeamInfo[] = [
  { id: 'SD', name: '서울 듀오스', short: '듀오스', city: '서울', stadium: '서울 한강 볼파크', color: '#b3293f' },
  { id: 'SG', name: '서울 그리즐리스', short: '그리즐리스', city: '서울', stadium: '서울 그리즐리스 필드', color: '#4a66b8' },
  { id: 'GD', name: '서울 가디언즈', short: '가디언즈', city: '서울', stadium: '서울 가디언즈 돔', color: '#d9b38c' },
  { id: 'DH', name: '대전 호크스', short: '호크스', city: '대전', stadium: '대전 호크스 파크', color: '#f26a1b' },
  { id: 'IE', name: '인천 익스플로러스', short: '익스플로러스', city: '인천', stadium: '인천 익스플로러스 필드', color: '#f2c14e' },
  { id: 'DL', name: '대구 레오스', short: '레오스', city: '대구', stadium: '대구 레오스 파크', color: '#2f6fe0' },
  { id: 'CR', name: '창원 랩터스', short: '랩터스', city: '창원', stadium: '창원 랩터스 파크', color: '#3f9d8c' },
  { id: 'SW', name: '수원 소서러스', short: '소서러스', city: '수원', stadium: '수원 소서러스 필드', color: '#8b62d6' },
  { id: 'BT', name: '부산 타이탄즈', short: '타이탄즈', city: '부산', stadium: '부산 타이탄즈 스타디움', color: '#7fb2e5' },
  { id: 'GP', name: '광주 팬서스', short: '팬서스', city: '광주', stadium: '광주 팬서스 필드', color: '#e0344a' },
];
export const TEAM: Record<string, TeamInfo> = Object.fromEntries(TEAMS.map((t) => [t.id, t]));
/** 1군이 없는 퓨처스 전용 구단 */
export interface FutClub { id: string; name: string; short: string; color: string }
export const FUT_CLUBS: FutClub[] = [{ id: 'SM', name: '상무', short: '상무', color: '#5f7a4b' }, { id: 'UL', name: '울산', short: '울산', color: '#2f86a6' }];
export const FUT_BASE = FUT_CLUBS.map((c) => ({ ...c }));
export const FUT_CLUB: Record<string, FutClub> = Object.fromEntries(FUT_CLUBS.map((c) => [c.id, c]));
const BASE = TEAMS.map(({ name, short, stadium, city, color }) => ({ name, short, stadium, city, color }));
/** 게임의 원래 구단 이름과 구장 */
export const clubBase = (id: string) => ({ ...BASE[TEAMS.findIndex((t) => t.id === id)] });
export type ClubNames = Record<string, { name: string; short: string; stadium?: string; city?: string; color?: string }>;
export const RULES_BASE: Readonly<LeagueRules> = { games: 144, foreign: 3, rounds: 8, faHigh: 8, faCollege: 7, faAgain: 4 };
/** 지금 여는 게임의 리그 규정 */
export const RULES: LeagueRules = { ...RULES_BASE };
const HOME_BASE = { KPB: 'KPB 리그', FUT: '퓨처스리그' };
/** 국내 리그 이름. KPB는 1군, FUT는 2군 리그 */
export const HOME = { ...HOME_BASE };
/** 이름을 바꿀 수 있는 모든 리그의 원래 이름 */
export const LEAGUE_NAMES: Record<string, string> = { ...HOME_BASE, ...LEAGUE_BASE, ...FARM_BASE };
let logos: Record<string, string> = {};
/** 지금 여는 게임의 구단, 리그, 구장 이름과 로고를 쓴다. 비우면 원래대로 돌아간다 */
export function setClubs(s?: Pick<GameState, 'clubNames' | 'clubLogos' | 'labels' | 'rules'>) {
  const l = s?.labels;
  TEAMS.forEach((t, i) => Object.assign(t, BASE[i], s?.clubNames?.[t.id]));
  FUT_CLUBS.forEach((c, i) => Object.assign(c, FUT_BASE[i], l?.fut?.[c.id]));
  ABROAD_ALL.forEach((c, i) => Object.assign(c, ALL_BASE[i], l?.abroad?.[c.id]));
  Object.assign(FARM_NAME, FARM_BASE, Object.fromEntries(Object.keys(FARM_BASE).flatMap((k) => (l?.leagues?.[k] ? [[k, l.leagues[k]]] : []))));
  INDIE_IDS.forEach((id, i) => { INDIE[i] = l?.indie?.[id] ?? INDIE_BASE[i]; });
  for (const L of Object.values(LEAGUES)) L.name = l?.leagues?.[L.id] ?? LEAGUE_BASE[L.id];
  Object.assign(HOME, HOME_BASE, { ...(l?.leagues?.KPB && { KPB: l.leagues.KPB }), ...(l?.leagues?.FUT && { FUT: l.leagues.FUT }) });
  Object.assign(RULES, RULES_BASE, s?.rules);
  logos = s?.clubLogos ?? {};
}
/** 로스터 패치로 바꾼 로고 이미지. 없으면 게임의 원래 로고를 쓴다 */
export const clubLogo = (id: string): string | undefined => logos[id];
export const teamName = (id: string | null | undefined) => (id && (TEAM[id] ?? FUT_CLUB[id] ?? abroadClub(id))?.name) || '무소속';
export const teamShort = (id: string | null | undefined) => (id && (TEAM[id] ?? FUT_CLUB[id] ?? abroadClub(id))?.short) || '무소속';
