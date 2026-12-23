import type { Difficulty } from '../types';

/** 밸런스 상수 모음. 금액은 만원 단위. */
export const START_CASH = 5000;
export const START_YEAR = 2027;
export const START_DATE = '2027-01-04';
export const MIN_SALARY = 3000;
export const MAX_SALARY = 300000;
export const FEE_MIN = 3;
export const FEE_MAX = 10;
/** 1군 엔트리 구성 */
export const FIRST_SQUAD = { SP: 5, RP: 8, C: 2, IF: 7, OF: 6 } as const;

/** 사무실 등급. crew는 전담팀 인원, wage는 전담팀 월 인건비, team은 전담팀 실력(영입·협상·스카우팅·관리에 자동 반영), rep은 처음 입주할 때 오르는 명성 */
export const OFFICES = [
  { name: '소형 사무실', rent: 110, crew: 0, wage: 0, team: 0, clients: 8, price: 0, rep: 0 },
  { name: '중형 사무실', rent: 170, crew: 3, wage: 130, team: 45, clients: 15, price: 3500, rep: 3 },
  { name: '대형 오피스', rent: 1100, crew: 8, wage: 1100, team: 65, clients: 25, price: 33000, rep: 6 },
  { name: '프리미엄 사옥', rent: 3100, crew: 16, wage: 2900, team: 85, clients: 40, price: 130000, rep: 10 },
] as const;
/** 선수 1인당 월 기본 관리비. 인지도가 높을수록 늘어난다. */
export const CARE_COST = 5;

export const DIFF: Record<Difficulty, { label: string; desc: string; recruit: number; cost: number; ceiling: number; rivals: number }> = {
  easy: { label: '쉬움', desc: '영입이 수월하고 운영비가 적습니다.', recruit: 8, cost: 0.8, ceiling: 1.05, rivals: 0.7 },
  normal: { label: '보통', desc: '기본 난이도입니다.', recruit: 0, cost: 1, ceiling: 1, rivals: 1 },
  hard: { label: '어려움', desc: '경쟁이 치열하고 구단이 인색합니다.', recruit: -7, cost: 1.25, ceiling: 0.95, rivals: 1.4 },
};
/** 주간 기본 활동력 */
export const BASE_AP = 10;
export const REPORT_COST = 60;
export const MISSION_COST = 300;
/** 발굴 의뢰 한 번에 찾아오는 선수 수 */
export const MISSION_FINDS = 5;
