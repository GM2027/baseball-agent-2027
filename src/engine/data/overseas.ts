/** 가상의 해외 리그와 구단 */
import type { OptKey } from '../types';

/** 해외 에이전시와 시상식까지 갖춘 큰 리그 */
export type MajorId = 'AMB' | 'JPL';
export type LeagueId = MajorId | 'TWL' | 'AUL' | 'MXL';
export const MAJORS: readonly MajorId[] = ['AMB', 'JPL'];
export const isMajor = (id: string | undefined): id is MajorId => id === 'AMB' || id === 'JPL';
export interface OverseasLeague {
  id: LeagueId; name: string; country: string;
  /** 주전급으로 평가받는 시장 OVR */
  need: number;
  /** 상대 전력 수준 (국내 1군 평균은 63) */
  level: number;
  /** 국내 FA 시세 대비 연봉 배율과 리그 최저 연봉(만원) */
  mult: number; min: number; years: number;
  /** 총액 대비 원소속구단에 지급하는 포스팅 비용 비율 */
  postingFee: number;
  /** 국내 구단과 계약 중인 선수를 포스팅으로 데려갈 수 있는지. 아니면 소속팀이 없는 선수만 영입한다 */
  posting: boolean;
  /** 계약 통화와 게임 안에서 쓰는 고정 환율(1단위당 원) */
  cur: string; rate: number;
  /** 등록 조건 */
  rule: string; maxAge: number; needPro: boolean;
  /** 허용하는 세부 계약 옵션 */
  opts: readonly OptKey[];
}
const ALL: readonly OptKey[] = ['play', 'perf', 'bonus', '연장', '선수', '구단', '상호', 'out'];
export const LEAGUES: Record<LeagueId, OverseasLeague> = {
  AMB: { id: 'AMB', name: '아메리칸 메이저 베이스볼', country: '미국', need: 79, level: 74, mult: 3, min: 100000, years: 5, postingFee: 0.2, posting: true, cur: '달러', rate: 1350, rule: '38세 이하', maxAge: 38, needPro: false, opts: ALL },
  JPL: { id: 'JPL', name: '재팬 프로 리그', country: '일본', need: 74, level: 69, mult: 1.7, min: 20000, years: 3, postingFee: 0.15, posting: true, cur: '엔', rate: 9, rule: '38세 이하', maxAge: 38, needPro: false, opts: ['play', 'perf', 'bonus', '선수', '구단', '상호'] },
  TWL: { id: 'TWL', name: '타이완 다이아몬드 리그', country: '대만', need: 63, level: 60, mult: 0.75, min: 5000, years: 2, postingFee: 0, posting: false, cur: '대만 달러', rate: 42, rule: '프로 1군이나 해외 경력이 있는 선수', maxAge: 40, needPro: true, opts: ['play', 'perf', 'bonus', '구단'] },
  AUL: { id: 'AUL', name: '오스트레일리안 베이스볼 서킷', country: '호주', need: 53, level: 51, mult: 0.4, min: 3000, years: 1, postingFee: 0, posting: false, cur: '호주 달러', rate: 880, rule: '34세 이하, 1년 계약만', maxAge: 34, needPro: false, opts: ['play'] },
  MXL: { id: 'MXL', name: '리가 솔 데 메히코', country: '멕시코', need: 59, level: 56, mult: 0.55, min: 3500, years: 1, postingFee: 0, posting: false, cur: '페소', rate: 72, rule: '나이 제한 없음, 1년 계약만', maxAge: 99, needPro: false, opts: ['play', 'perf'] },
};
export interface OverseasClub { id: string; name: string; short: string; color: string; league: LeagueId }
const club = (league: LeagueId, color: string) => (n: string): OverseasClub => {
  const [id, name] = n.split(':');
  return { id: `${league}-${id}`, name, short: name.split(' ').at(-1)!, color, league };
};
export const OVERSEAS_CLUBS: OverseasClub[] = [
  ...['NY:뉴욕 엠파이어스', 'BO:보스턴 하버스', 'LA:로스앤젤레스 코메츠', 'SE:시애틀 오르카스', 'CH:시카고 윈즈', 'DA:댈러스 머스탱스', 'MI:마이애미 웨이브스', 'SD:샌디에이고 세일러스'].map(club('AMB', '#4f8fd9')),
  ...['TK:도쿄 라이징스', 'OS:오사카 스톰스', 'FK:후쿠오카 피닉스', 'NG:나고야 캐슬스', 'SP:삿포로 울브스', 'YK:요코하마 앵커스'].map(club('JPL', '#e8707f')),
  ...['TP:타이베이 랜턴스', 'TC:타이중 마린스', 'KH:가오슝 드래곤보츠', 'TN:타이난 망고스'].map(club('TWL', '#4fae7c')),
  ...['SY:시드니 서퍼스', 'ME:멜버른 트램스', 'BR:브리즈번 리프스', 'PE:퍼스 듄스'].map(club('AUL', '#d9a441')),
  ...['MX:멕시코시티 아길라스', 'MO:몬테레이 푸마스', 'TJ:티후아나 솔레스', 'GD:과달라하라 토레스'].map(club('MXL', '#b9774f')),
];
/** 게임의 원래 해외 구단 정보. 순서는 OVERSEAS_CLUBS와 같다 */
export const ABROAD_BASE = OVERSEAS_CLUBS.map(({ name, short, color }) => ({ name, short, color }));
export const LEAGUE_BASE = Object.fromEntries(Object.values(LEAGUES).map((L) => [L.id, L.name])) as Record<LeagueId, string>;
export const OVERSEAS: Record<string, OverseasClub> = Object.fromEntries(OVERSEAS_CLUBS.map((c) => [c.id, c]));
export const leagueOf = (clubId: string | null | undefined) => (clubId && OVERSEAS[clubId] ? LEAGUES[OVERSEAS[clubId].league] : null);
/** 원화(만원)를 계약 통화로 바꿔 적는다. 환율은 게임 안에서 고정이다 */
export function inCurrency(L: OverseasLeague, v: number): string {
  const n = (v * 10000) / L.rate, man = Math.round(n / 10000), eok = Math.floor(man / 10000), rest = man % 10000;
  const body = man < 1 ? Math.round(n).toLocaleString() : `${eok ? `${eok.toLocaleString()}억` : ''}${eok && rest ? ' ' : ''}${rest ? `${rest.toLocaleString()}만` : ''}`;
  return `${body} ${L.cur}`;
}
