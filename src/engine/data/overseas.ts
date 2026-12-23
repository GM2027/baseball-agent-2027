/** 가상의 해외 리그와 구단 */
export type LeagueId = 'AMB' | 'JPL';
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
}
export const LEAGUES: Record<LeagueId, OverseasLeague> = {
  AMB: { id: 'AMB', name: '아메리칸 메이저 베이스볼', country: '미국', need: 79, level: 74, mult: 3, min: 100000, years: 5, postingFee: 0.2 },
  JPL: { id: 'JPL', name: '재팬 프로 리그', country: '일본', need: 74, level: 69, mult: 1.7, min: 20000, years: 3, postingFee: 0.15 },
};
export interface OverseasClub { id: string; name: string; short: string; color: string; league: LeagueId }
const club = (league: LeagueId, color: string) => (n: string): OverseasClub => {
  const [id, name] = n.split(':');
  return { id: `${league}-${id}`, name, short: name.split(' ')[1], color, league };
};
export const OVERSEAS_CLUBS: OverseasClub[] = [
  ...['NY:뉴욕 엠파이어스', 'BO:보스턴 하버스', 'LA:로스앤젤레스 코메츠', 'SE:시애틀 오르카스', 'CH:시카고 윈즈', 'DA:댈러스 머스탱스', 'MI:마이애미 웨이브스', 'SD:샌디에이고 세일러스'].map(club('AMB', '#4f8fd9')),
  ...['TK:도쿄 라이징스', 'OS:오사카 스톰스', 'FK:후쿠오카 피닉스', 'NG:나고야 캐슬스', 'SP:삿포로 울브스', 'YK:요코하마 앵커스'].map(club('JPL', '#e8707f')),
];
export const OVERSEAS: Record<string, OverseasClub> = Object.fromEntries(OVERSEAS_CLUBS.map((c) => [c.id, c]));
export const leagueOf = (clubId: string | null | undefined) => (clubId && OVERSEAS[clubId] ? LEAGUES[OVERSEAS[clubId].league] : null);
