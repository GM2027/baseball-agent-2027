/** 가상의 해외 리그와 구단 */
import type { OptKey } from '../types';

/** 해외 에이전시와 시상식까지 갖춘 큰 리그 */
export type MajorId = 'AMB' | 'JPL';
/** 지금 열려 있는 해외 리그. 대만은 세계 에이전시와 제휴 없이 구단, 선수, 계약만 다룬다 */
export type OpenId = MajorId | 'TWL';
/** 호주와 멕시코는 지금 열지 않는다. 예전 저장에서 그곳에 있는 선수의 계약을 위해 정보만 남겨 둔다 */
export type LeagueId = OpenId | 'AUL' | 'MXL';
export const OPEN: readonly OpenId[] = ['AMB', 'JPL', 'TWL'];
export const isOpen = (id: string | undefined): id is OpenId => id === 'TWL' || isMajor(id);
export const MAJORS: readonly MajorId[] = ['AMB', 'JPL'];
export const isMajor = (id: string | undefined): id is MajorId => id === 'AMB' || id === 'JPL';
export interface OverseasLeague {
  id: LeagueId; name: string; country: string;
  /** 현지 주전급의 OVR. 현지 선수의 기량과 구단 전력에 쓴다 */
  need: number;
  /** 다른 나라 선수를 영입할 때 요구하는 1군 기준 기량. 넘어도 계약을 보장하지 않는다 */
  bar: number;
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
const ALL: readonly OptKey[] = ['play', 'perf', 'honor', 'ring', 'bonus', '연장', '선수', '구단', '상호', 'out'];
export const LEAGUES: Record<LeagueId, OverseasLeague> = {
  AMB: { id: 'AMB', name: 'APB', country: '미국', need: 79, bar: 88, level: 74, mult: 6, min: 100000, years: 5, postingFee: 0.2, posting: true, cur: '달러', rate: 1350, rule: '38세 이하', maxAge: 38, needPro: false, opts: ALL },
  JPL: { id: 'JPL', name: 'JPB', country: '일본', need: 74, bar: 82, level: 69, mult: 3.2, min: 20000, years: 3, postingFee: 0.15, posting: true, cur: '엔', rate: 9, rule: '38세 이하', maxAge: 38, needPro: false, opts: ['play', 'perf', 'honor', 'ring', 'bonus', '선수', '구단', '상호'] },
  TWL: { id: 'TWL', name: 'TPB', country: '대만', need: 62, bar: 68, level: 60, mult: 0.45, min: 3500, years: 3, postingFee: 0, posting: false, cur: '대만 달러', rate: 42, rule: '프로 1군이나 해외 경력이 있는 선수. 구단마다 외국인 선수 4명까지 등록하고, 8월 31일 뒤에는 그해에 뛸 수 없음', maxAge: 40, needPro: true, opts: ['play', 'perf', 'honor', 'ring', 'bonus', '구단'] },
  AUL: { id: 'AUL', name: '오스트레일리안 베이스볼 서킷', country: '호주', need: 53, bar: 58, level: 51, mult: 0.4, min: 3000, years: 1, postingFee: 0, posting: false, cur: '호주 달러', rate: 880, rule: '34세 이하, 1년 계약만', maxAge: 34, needPro: false, opts: ['play'] },
  MXL: { id: 'MXL', name: '리가 솔 데 메히코', country: '멕시코', need: 59, bar: 64, level: 56, mult: 0.55, min: 3500, years: 1, postingFee: 0, posting: false, cur: '페소', rate: 72, rule: '나이 제한 없음, 1년 계약만', maxAge: 99, needPro: false, opts: ['play', 'perf'] },
};
/** 포스팅 비용의 구간: 보장 금액 2,500만 달러까지 20%, 다음 2,500만 달러까지 17.5%, 그 위로 15%. 하부리그 계약은 계약금의 25% */
export const FEE_STEP = 25e6, FEE_RATE = [0.2, 0.175, 0.15] as const, FEE_FARM = 0.25;
/** 해외 구단이 원소속구단에 내는 포스팅 비용(만원). 선수와 에이전시의 돈과는 무관하다 */
export function postingFeeOf(L: OverseasLeague, o: { salary: number; years: number; bonus: number; farm?: unknown }): number {
  const sure = o.salary * o.years + o.bonus, round = (v: number) => Math.round(v / 100) * 100;
  if (o.farm) return round(o.bonus * FEE_FARM);
  if (L.id !== 'AMB') return round(sure * L.postingFee);
  const step = (FEE_STEP * L.rate) / 10000;
  return round(Math.min(sure, step) * FEE_RATE[0] + clip(sure - step, step) * FEE_RATE[1] + Math.max(0, sure - step * 2) * FEE_RATE[2]);
}
const clip = (v: number, max: number) => Math.max(0, Math.min(v, max));
export interface OverseasClub { id: string; name: string; short: string; color: string; league: LeagueId }
const club = (league: LeagueId, one?: string) => (n: string): OverseasClub => {
  const [id, name, own] = n.split(':'), color = one ?? own;
  return { id: `${league}-${id}`, name, short: name.split(' ').at(-1)!, color, league };
};
export const OVERSEAS_CLUBS: OverseasClub[] = [
  ...['NY:뉴욕 엠파이어스:#3f5f9e', 'BO:보스턴 레드폭스:#c0394b', 'LA:LA 퍼시픽스:#2f7fe0', 'SE:시애틀 트라이던츠:#1f8a8c', 'CH:시카고 브라운베어스:#3f6fd0', 'DA:텍사스 스탬피드:#b5563a', 'MI:마이애미 타이달스:#17a2c4', 'SD:샌디에이고 세일러스:#a07a45',
    'TO:토론토 블루호크스:#d04848', 'BA:볼티모어 레이븐윙스:#e07b2f', 'TB:탬파베이 웨이브스:#6fa8dc', 'CW:시카고 아이언스:#7b8794', 'CL:클리블랜드 센티널스:#8a3f5c', 'DE:디트로이트 모터스:#d9722e', 'KC:캔자스시티 크라운스:#5a86e0', 'MN:미네소타 프로스트:#8f6a4a',
    'HO:휴스턴 코스모스:#e58a3a', 'AN:LA 썬버스트:#e0556a', 'SC:새크라멘토 골드러시:#c9a227', 'AT:애틀랜타 파이어버즈:#c8472f', 'NM:뉴욕 메트로스:#f08a4b', 'PH:필라델피아 벨가드:#b8405e', 'WA:워싱턴 캐피털가드:#a8485a',
    'CI:신시내티 크림슨스:#cf3f3f', 'MW:밀워키 배럴스:#c79a3b', 'PI:피츠버그 스틸호크스:#d6b13a', 'ST:세인트루이스 레드윙스:#b93a4f', 'SF:샌프란시스코 골든게이트:#e8823c', 'AZ:애리조나 바이퍼스:#4f9a5f', 'CO:콜로라도 서미츠:#7a62b8'].map(club('AMB')),
  ...['TK:도쿄 엠퍼러스:#e8803a', 'OS:오사카 블랙혼스:#4a6fb5', 'FK:후쿠오카 팔콘스:#e0b23a', 'NG:나고야 블루와이번스:#3f74d0', 'SP:홋카이도 노스울브스:#5f8fb8', 'YK:요코하마 하버스타즈:#2f8fd6',
    'TS:도쿄 스카이윙스:#4fae8a', 'HS:오사카 썬더캣츠:#d9b52f', 'HI:히로시마 레드드래곤즈:#d0404f', 'SN:센다이 골든레이븐스:#a33f55', 'SI:사이타마 레오스:#3a5fa8', 'CB:지바 오션블루스:#7d8894'].map(club('JPL')),
  ...['TP:타이베이 랜턴스:#d2323c', 'TC:타이중 골든혼스:#d9a520', 'KH:가오슝 드래곤보츠:#2f8a5c', 'TN:타이난 망고스:#e07b2a', 'TY:타오위안 버건디윙스:#9a2c42', 'NT:신베이 블루앵커스:#2a63c0'].map(club('TWL')),
  ...['SY:시드니 서퍼스', 'ME:멜버른 트램스', 'BR:브리즈번 리프스', 'PE:퍼스 듄스'].map(club('AUL', '#d9a441')),
  ...['MX:멕시코시티 아길라스', 'MO:몬테레이 푸마스', 'TJ:티후아나 솔레스', 'GD:과달라하라 토레스'].map(club('MXL', '#b9774f')),
];
/** 게임의 원래 해외 구단 정보. 순서는 OVERSEAS_CLUBS와 같다 */
export const ABROAD_BASE = OVERSEAS_CLUBS.map(({ name, short, color }) => ({ name, short, color }));
export const LEAGUE_BASE = Object.fromEntries(Object.values(LEAGUES).map((L) => [L.id, L.name])) as Record<LeagueId, string>;
export const OVERSEAS: Record<string, OverseasClub> = Object.fromEntries(OVERSEAS_CLUBS.map((c) => [c.id, c]));
export const leagueOf = (clubId: string | null | undefined) => (clubId && OVERSEAS[clubId] ? LEAGUES[OVERSEAS[clubId].league] : null);
/** 순위를 함께 매기는 지구와 리그. 가을 야구는 큰 묶음(union)끼리 먼저 치른다 */
export const FULL_NAME: Record<OpenId, string> = { AMB: 'American Pro Baseball', JPL: 'Japan Pro Baseball', TWL: 'Taiwan Pro Baseball' };
/** v1.20까지 쓰던 이름. 패치로 직접 정한 이름과 구분해 저장에서 지운다 */
export const OLD_NAMES = new Set(['타이완 다이아몬드 리그', '타이중 마린스', '아메리칸 메이저 베이스볼', '재팬 프로 리그', '보스턴 하버스', '로스앤젤레스 코메츠', '시애틀 오르카스', '시카고 윈즈', '댈러스 머스탱스', '마이애미 웨이브스', '도쿄 라이징스', '오사카 스톰스', '후쿠오카 피닉스', '나고야 캐슬스', '삿포로 울브스', '요코하마 앵커스']);
export interface Group { name: string; union: string; ids: string[] }
const group = (league: OpenId, union: string, name: string, ids: string): Group => ({ name, union, ids: ids.split(' ').map((x) => `${league}-${x}`) });
export const GROUPS: Record<OpenId, Group[]> = {
  AMB: [
    group('AMB', '유니언', '유니언 동부', 'NY BO TO BA TB'), group('AMB', '유니언', '유니언 중부', 'CW CL DE KC MN'), group('AMB', '유니언', '유니언 서부', 'HO SE DA AN SC'),
    group('AMB', '리버티', '리버티 동부', 'AT MI NM PH WA'), group('AMB', '리버티', '리버티 중부', 'CH CI MW PI ST'), group('AMB', '리버티', '리버티 서부', 'LA SD SF AZ CO'),
  ],
  JPL: [group('JPL', '사쿠라', '사쿠라 리그', 'TK HS YK HI NG TS'), group('JPL', '후지', '후지 리그', 'FK OS SP CB SN SI')],
  TWL: [group('TWL', '대만', '종합 순위', 'TP TC KH TN TY NT')],
};
/** 한 선수를 꾸준히 지켜보는 구단 수. 구단이 많은 리그라고 제안이 몰리지 않게 한다 */
export const SCOUTS: Record<MajorId, number> = { AMB: 8, JPL: 6 };
/** 원화(만원)를 계약 통화로 바꿔 적는다. 환율은 게임 안에서 고정이다 */
export function inCurrency(L: OverseasLeague, v: number): string {
  const n = (v * 10000) / L.rate, man = Math.round(n / 10000), eok = Math.floor(man / 10000), rest = man % 10000;
  const body = man < 1 ? Math.round(n).toLocaleString() : `${eok ? `${eok.toLocaleString()}억` : ''}${eok && rest ? ' ' : ''}${rest ? `${rest.toLocaleString()}만` : ''}`;
  return `${body} ${L.cur}`;
}
