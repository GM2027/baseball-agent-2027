import type { Difficulty } from '../types';

export const VERSION = '1.64.0';
/** 밸런스 상수 모음. 금액은 만원 단위. */
export const START_CASH = 5000;
export const START_YEAR = 2027;
export const START_DATE = '2027-01-04';
export const MIN_SALARY = 3000;
export const MAX_SALARY = 500000;
export const FEE_MIN = 3;
export const FEE_MAX = 10;
/** 1군 엔트리 구성 */
export const FIRST_SQUAD = { SP: 5, RP: 8, C: 2, IF: 7, OF: 6 } as const;

/** 사무실 등급. crew는 전담팀 인원, wage는 전담팀 월 인건비, team은 전담팀 실력(영입·협상·스카우팅·관리에 자동 반영), rep은 처음 입주할 때 오르는 명성 */
export const OFFICES = [
  { name: '소형 사무실', rent: 40, crew: 0, wage: 0, team: 0, clients: 5, price: 0, rep: 0 },
  { name: '중형 사무실', rent: 75, crew: 3, wage: 45, team: 45, clients: 12, price: 3500, rep: 3 },
  { name: '대형 오피스', rent: 880, crew: 8, wage: 880, team: 65, clients: 20, price: 35000, rep: 6 },
  { name: '프리미엄 사옥', rent: 1800, crew: 16, wage: 1650, team: 85, clients: 30, price: 55000, rep: 10 },
] as const;
/**
 * 해외 지사. 여는 비용은 어느 나라든 프리미엄 사옥보다 비싸다. 단계마다 여는 비용(price), 월 운영비(cost), 현지 선수 정원이 다르다. scout는 현지 발굴 비용, rep은 단계마다 처음 오르는 명성.
 * 미국 선수는 최저 연봉이 10억 원이라 한 명의 수수료가 연 5,000만 원을 넘는다. 정원을 반 넘게 채워야 운영비를 벌도록 정했다.
 */
/** 해외 지사를 열 수 있는 사무실과 성장 단계(글로벌 에이전시) */
export const HQ = 3;
export const BRANCH_GRADE = 6;
/** 지사 선수의 수수료 가운데 현지 에이전트가 가져가는 비율(%) */
export const LOCAL_CUT = 60;
/** 지사 선수의 계약과 성적을 종합 점수에 반영하는 비율(%). 지사만으로 세계 순위가 급하게 오르지 않게 한다 */
export const LOCAL_SCORE = 20;
export const BRANCHES = {
  AMB: { land: '미국', city: '뉴욕', scout: 1000, rep: 3, lv: [{ clients: 4, price: 120000, cost: 2000 }, { clients: 8, price: 160000, cost: 3800 }] },
  JPL: { land: '일본', city: '도쿄', scout: 600, rep: 2, lv: [{ clients: 4, price: 80000, cost: 600 }, { clients: 8, price: 100000, cost: 1100 }] },
  TWL: { land: '대만', city: '타이베이', scout: 300, rep: 1, lv: [{ clients: 4, price: 60000, cost: 120 }, { clients: 8, price: 75000, cost: 220 }] },
} as const;
/** 육성 지원금: 소형과 중형 사무실을 쓰는 동안 연봉 5,000만 원 이하 프로 선수 한 명마다 받는 월 금액(2~11월) */
export const GROW_GRANT = 10;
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
/** 광고 수수료 표준(%). 파일을 불러오는 순서와 상관없이 쓰도록 여기에 둔다 */
export const AD_STD = 15;
export const MISSION_COST = 300;
/** 발굴 의뢰 한 번에 찾아오는 선수 수 */
export const MISSION_FINDS = 5;
