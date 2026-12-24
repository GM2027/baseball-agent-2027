/** 창립 설정: 에이전트 프로필, 회사 지역과 첫 목표, 성장 단계의 효과 */
import type { AgentOrigin, FirstGoal, GameState, Philosophy, Player } from './types';
import { TEAM } from './data/teams';
import { addNews, addReputation, clamp } from './util';

/** 에이전트의 이전 직업. 소개에만 쓰며 능력 차이는 없다 */
export const ORIGINS: Record<AgentOrigin, { label: string; desc: string }> = {
  player: { label: '은퇴 선수', desc: '선수의 마음을 누구보다 잘 압니다.' },
  scout: { label: '전직 스카우터', desc: '오랫동안 유망주의 경기장을 찾아다녔습니다.' },
  front: { label: '구단 프런트', desc: '구단이 일하는 방식을 가까이에서 봤습니다.' },
  marketing: { label: '마케팅 전문가', desc: '선수를 브랜드로 만드는 일을 해 왔습니다.' },
  rookie: { label: '신입 에이전트', desc: '경력은 없지만 열정만큼은 뒤지지 않습니다.' },
};

/** 새 게임에서는 고르지 않는다. v1.3 이전 저장이 고른 효과는 그대로 유지한다. */
export const PHILOSOPHY: Record<Philosophy, { label: string; desc: string }> = {
  care: { label: '선수 우선', desc: '신뢰도가 천천히 떨어지고 면담 효과가 커집니다.' },
  deal: { label: '최고의 계약', desc: '구단이 받아들이는 금액 상한이 1.5% 오릅니다.' },
  youth: { label: '유망주 육성', desc: '23세 이하 선수의 영입 성공률이 오릅니다.' },
  star: { label: '스타 마케팅', desc: '광고 계약금이 12% 늘어납니다.' },
  lean: { label: '내실 경영', desc: '임대료와 선수 관리비가 8% 줄어듭니다.' },
};

/** 본사 지역. 임대료 배율과 연고 구단 선수의 영입 이점이 다르다. */
export const REGIONS: { id: string; rent: number }[] = [
  { id: '서울', rent: 1.15 }, { id: '인천', rent: 1 }, { id: '수원', rent: 1 }, { id: '대전', rent: 0.9 }, { id: '대구', rent: 0.9 }, { id: '부산', rent: 0.95 }, { id: '창원', rent: 0.85 }, { id: '광주', rent: 0.85 },
];

/* ---------- 성장 단계의 효과 ---------- */
/** 회사의 업무 역량. 신생 에이전시 30에서 시작해 성장 단계마다 8씩 오른다. 개인 능력치는 없다 */
export const power = (s: GameState) => 30 + s.legacy.grade * 8;
const bonus = (s: GameState) => power(s) - 30;
/** 단계마다 구단이 받아들이는 금액 한도 +1.2%, 요구 수락 확률 +2%p, 제안 철회 위험 -7% */
export const EDGE = { cap: 0.012, odds: 0.02, walk: 0.07 };
const like = (s: GameState, p: Philosophy) => s.agency.philosophy === p;
export const effect = {
  nego: (s: GameState) => s.legacy.grade * EDGE.cap + (like(s, 'deal') ? 0.015 : 0),
  report: (s: GameState) => bonus(s) * 0.25,
  mission: (s: GameState) => bonus(s) * 0.35,
  recruit: (s: GameState, p: Player) => {
    const city = p.teamId ? TEAM[p.teamId]?.city : undefined;
    return bonus(s) * 0.09 + s.legacy.grade + (city && city === s.agency.region ? 3 : 0) + (city && city === s.agent.region ? 2 : 0) + (like(s, 'youth') && s.year - p.birthYear <= 23 ? 4 : 0);
  },
  club: (s: GameState) => bonus(s) / 400,
  meet: (s: GameState) => bonus(s) * 0.03 + (like(s, 'care') ? 1 : 0),
  /** 신뢰도 자연 감소 배율 */
  decay: (s: GameState) => clamp(1 - bonus(s) / 180 - (like(s, 'care') ? 0.2 : 0), 0.4, 1.2),
  sponsor: (s: GameState) => bonus(s) / 350,
  sponsorPay: (s: GameState) => 1 + bonus(s) / 300 + (like(s, 'star') ? 0.12 : 0),
};
/* ---------- 고정비 ---------- */
export const rentFactor = (region?: string, philosophy?: Philosophy) => (REGIONS.find((r) => r.id === region)?.rent ?? 1) * (philosophy === 'lean' ? 0.92 : 1);
export const careFactor = (philosophy?: Philosophy) => (philosophy === 'lean' ? 0.92 : 1);

/* ---------- 첫 영입 목표 ---------- */
export const GOALS: Record<FirstGoal, { label: string; desc: string }> = {
  prospect: { label: '신인 유망주 발굴', desc: '아마추어 선수를 찾아 드래프트부터 함께합니다.' },
  free: { label: '무소속 선수 영입', desc: '기회를 찾는 선수와 새 구단을 구합니다.' },
  pro: { label: '기존 프로선수 영입', desc: '구단 소속 선수를 맡아 연봉 수수료를 받습니다.' },
};
/** 첫 목표를 고를 수 있는 영입 범위 */
export const GOAL_SCOPE: Record<FirstGoal, number> = { prospect: 0, pro: 1, free: 1 };
const matches = (g: FirstGoal, p: Player) => (g === 'prospect' ? p.status === '아마추어' : g === 'free' ? p.status === '무소속' : p.status === '프로');
export function setFirstGoal(s: GameState, g: FirstGoal) { s.agency.firstGoal = g; }
/** 영입이 성사됐을 때 첫 목표를 달성했는지 확인한다. 영입 자체는 언제나 사용자의 제안으로만 이뤄진다. */
export function checkFirstGoal(s: GameState, p: Player) {
  const g = s.agency.firstGoal;
  if (!g || s.agency.firstGoalDone || !matches(g, p)) return;
  s.agency.firstGoalDone = true;
  addReputation(s, 1.5);
  addNews(s, '에이전시', `첫 영입 목표 달성: ${GOALS[g].label}`, `${p.name} 선수가 합류하며 창립 목표를 이뤘다. 명성이 올랐다.`, { playerId: p.id, mine: true });
}
