/**
 * 국제대회의 규정: 개최 주기, 날짜, 참가국, 나이 제한, 메달과 병역 특례. 대회 이름은 모두 가상이거나 일반 명칭이다.
 * 대회 구조는 실제 국제대회의 주기와 참가국 수를 참고했다.
 */
import type { CupKey } from '../types';

export const INTL = '월드 다이아몬드컵', KR = '대한민국';
/** 해마다 11월에 여는 대회의 첫날과 마지막 날. 4년에 한 번 월드 프리미어 토너먼트가 대신 열린다 */
export const INTL_DAYS = ['11-12', '11-13', '11-15', '11-19', '11-21'];
/** 경기의 단계. 0~2와 10~11은 조별리그, 6 8강, 3 4강, 5 3위 결정전, 4 결승 */
export const STAGE: Record<number, string> = { 0: '조별리그 1차전', 1: '조별리그 2차전', 2: '조별리그 3차전', 10: '조별리그 4차전', 11: '조별리그 5차전', 6: '8강', 3: '4강', 4: '결승', 5: '동메달 결정전' };
export const isGroup = (r: number) => r < 3 || r >= 10;
/** 나라별 기본 전력. 해마다 조금씩 달라진다 */
const POWER: Record<string, number> = {
  미국: 83, 일본: 82, '도미니카 공화국': 82, 베네수엘라: 80, 푸에르토리코: 78, 멕시코: 78, 쿠바: 77, 대만: 77, 캐나다: 75, 네덜란드: 75, 파나마: 75, 이탈리아: 74, 콜롬비아: 73, 호주: 73, 이스라엘: 72, 니카라과: 70,
  영국: 69, 체코: 69, 브라질: 69, 독일: 67, 중국: 66, 스페인: 66, 퀴라소: 68, 필리핀: 62, 남아프리카공화국: 62,
};
const less = (n: number, k = 1) => Object.fromEntries(Object.entries(POWER).map(([c, v]) => [c, Math.round(75 - n + (v - 75) * k)]));
const POTS = [['미국', '일본'], ['도미니카 공화국', '베네수엘라'], [KR, '쿠바'], ['캐나다', '네덜란드']];
const ASIA = [['일본', '대만'], [KR, '중국'], ['필리핀', '홍콩'], ['태국', '인도네시아']];
const YOUTH = [['일본', '미국'], [KR, '대만'], ['베네수엘라', '도미니카 공화국'], ['멕시코', '쿠바'], ['푸에르토리코', '파나마'], ['네덜란드', '호주']];
/**
 * 대회 하나의 규정. pots는 조 추첨 묶음(묶음 수가 한 조의 나라 수, 묶음의 크기가 조의 수), pre는 예비 엔트리와 pick은 최종 엔트리 발표일,
 * u와 wild는 나이 제한과 예외 인원, medal은 메달 대회, free는 병역 특례를 받는 가장 낮은 순위
 */
export interface CupDef {
  k?: CupKey; name: string; short: string; days: string[]; pre?: string; pick?: string; on: (y: number) => boolean; cycle: string; power: Record<string, number>; pots: string[][]; u?: number; wild?: number; medal?: true; free?: number;
  /** 성적별 FA 등록일 보상 [참가, 8강, 4강, 결승, 우승]. 참가 몫을 더한 값이고, 고교생 대회에는 없다 */ reg?: readonly number[];
  /** 국가대표 경력으로 적는지 */ nat?: true; who: string;
  /** 11월 1일에 뽑힌 올해의 국가대표가 나가는 대회 */ fall?: true; /** 세계 랭킹 상위 12개국이 나온다 */ top12?: true; /** 해외 구단 선수도 뽑는다 */ open?: true; /** 고교생 대회 */ school?: true; /** 3위 결정전 */ third?: true;
}
/**
 * 국가대표 FA 등록일 보상. KBO 대표팀 포인트제(1포인트는 등록일 1일)를 대회 성격에 맞춰 옮겼다.
 * 월드 챔피언십 참가 10, 8강 20, 4강 30, 결승 40, 우승 60. 프리미어 4강 20, 준우승 30, 우승 50. 아시안게임 참가 10, 금메달 25. 올림픽의 은·동메달은 월드 챔피언십의 결승·4강에 맞췄다.
 */
const REG = { wc: [10, 20, 30, 40, 60], og: [10, 10, 30, 40, 60], pm: [10, 10, 20, 30, 50], ag: [10, 10, 10, 10, 25], nx: [10, 10, 10, 10, 20], low: [5, 5, 5, 5, 20] } as const;
export const CUPS: CupDef[] = [
  { k: 'nx', name: '아시아 넥스트컵', short: '넥스트컵', days: ['03-04', '03-05', '03-07', '03-09', '03-11'], pick: '02-10', on: (y) => y % 2 === 1, cycle: '홀수 해 3월', power: { 일본: 74, 대만: 71, 중국: 60, 필리핀: 55, 홍콩: 52, 태국: 50, 인도네시아: 50 }, pots: ASIA, reg: REG.nx, u: 24, who: '24세 이하 선수 24명' },
  { k: 'wc', name: '월드 베이스볼 챔피언십', short: '월드 챔피언십', days: ['03-05', '03-06', '03-07', '03-08', '03-09', '03-13', '03-15', '03-17'], pre: '01-08', pick: '02-06', on: (y) => y % 4 === 2, cycle: '4년마다 3월', power: POWER,
    pots: [['일본', '미국', '도미니카 공화국', '베네수엘라'], [KR, '멕시코', '푸에르토리코', '대만'], ['쿠바', '네덜란드', '캐나다', '이탈리아'], ['파나마', '콜롬비아', '호주', '이스라엘'], ['체코', '영국', '니카라과', '브라질']], reg: REG.wc, nat: true, open: true, who: '국내와 해외 구단 선수 24명' },
  { k: 'og', name: '올림픽', short: '올림픽', days: ['07-13', '07-14', '07-16', '07-18', '07-20'], pre: '05-12', pick: '06-20', on: (y) => y % 4 === 0, cycle: '4년마다 7월', power: { 일본: 81, 미국: 78, '도미니카 공화국': 77, 베네수엘라: 75, 쿠바: 74, 캐나다: 72, 네덜란드: 72 }, pots: POTS, reg: REG.og, medal: true, free: 3, nat: true, who: '국내 구단 선수 24명' },
  { k: 'u18', name: 'U-18 야구 월드컵', short: 'U-18', days: ['08-28', '08-29', '08-30', '08-31', '09-01', '09-04', '09-06'], pick: '08-16', on: (y) => y % 2 === 1, cycle: '홀수 해 8월', power: less(30, 0.55), pots: YOUTH, u: 18, school: true, third: true, who: '18세 이하 고교 선수 20명 안팎' },
  { k: 'ag', name: '아시안게임', short: '아시안게임', days: ['09-20', '09-21', '09-23', '09-25', '09-27'], pre: '07-08', pick: '08-25', on: (y) => y % 4 === 2, cycle: '4년마다 9월', power: { 일본: 73, 대만: 72, 중국: 63, 필리핀: 57, 홍콩: 53, 태국: 52, 인도네시아: 51 }, pots: ASIA, u: 25, wild: 3, reg: REG.ag, medal: true, free: 1, nat: true, who: '25세 이하 선수와 29세 이하 와일드카드 3명, 모두 24명' },
  { k: 'pm', name: '월드 프리미어 토너먼트', short: '프리미어', days: ['11-12', '11-13', '11-14', '11-15', '11-16', '11-19', '11-21'], on: (y) => y % 4 === 3, cycle: '4년마다 11월', power: POWER, pots: YOUTH, reg: REG.pm, top12: true, third: true, fall: true, who: '11월 1일에 뽑힌 국가대표 28명' },
  { name: INTL, short: '다이아몬드컵', days: INTL_DAYS, on: (y) => y % 4 !== 3, cycle: '프리미어 토너먼트가 없는 해 11월', power: POWER, pots: POTS, reg: REG.low, fall: true, who: '11월 1일에 뽑힌 국가대표 28명' },
  { k: 'u23', name: 'U-23 야구 월드컵', short: 'U-23', days: ['11-28', '11-29', '11-30', '12-01', '12-02', '12-05', '12-07'], pick: '11-22', on: (y) => y % 2 === 0, cycle: '짝수 해 11월', power: less(4, 0.8), pots: YOUTH, reg: REG.low, u: 23, third: true, who: '23세 이하 선수 24명' },
];
export const cupDef = (t: { k?: CupKey }) => CUPS.find((d) => d.k === t.k)!;
/** 올해 11월에 국가대표가 나가는 대회 */
export const fallCup = (y: number) => CUPS.find((d) => d.fall && d.on(y))!;
/** 조별리그 날 수와 그 뒤의 단계 */
export const groupDays = (size: number) => (size === 4 ? 3 : 5);
export function stageOf(t: { groups: string[][] }, day: number): number {
  const g = groupDays(t.groups[0].length); if (day < g) return day < 3 ? day : day + 7;
  return (t.groups.length > 2 ? [6, 3, 4] : [3, 4])[day - g] ?? 4;
}
