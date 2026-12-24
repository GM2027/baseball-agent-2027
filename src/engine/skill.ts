/**
 * 이전 직업과 전문성. 시작 자금, 활동력, 정원, 명성은 직업과 관계없이 같고, 고를 수 있는 해결 방식이 달라진다.
 * 전문성은 맡은 일을 마칠 때마다 분야별로 쌓이며, 이전 직업과 상관없이 어느 분야든 키울 수 있다.
 */
import type { AgentOrigin, GameState, SkillArea } from './types';
import { addNews } from './util';

export const AREAS: Record<SkillArea, { name: string; desc: string }> = {
  deal: { name: '계약 협상', desc: '연봉, FA, 계약서와 분쟁' }, care: { name: '선수 관리', desc: '상담, 재활, 가족, 은퇴' }, data: { name: '선수 분석', desc: '기록, 시장 가치, 회사 운영' },
  brand: { name: '마케팅', desc: '광고, 언론, 개인 브랜드' }, club: { name: '구단 관계', desc: '구단 미팅과 처우 협의' }, global: { name: '해외 협상', desc: '해외 구단과 현지 적응' },
};
export const AREA_IDS = Object.keys(AREAS) as SkillArea[];
/** 경험이 이만큼 쌓이면 다음 단계가 된다 */
export const SKILL_STEPS = [10, 40, 110, 230, 420];
/** 이전 직업에서 이미 익힌 분야. 신입은 없는 대신 경험을 30% 빨리 쌓는다 */
const HOME: Record<AgentOrigin, SkillArea | null> = { player: 'care', scout: 'data', front: 'club', marketing: 'brand', rookie: null };
export const ROOKIE_PACE = 1.3;

export interface Job { focus: string[]; ways: string[]; how: string }
/** 직업 선택 화면과 대표 프로필에 보이는 설명 */
export const JOBS: Record<AgentOrigin, Job> = {
  player: { focus: ['선수 상담', '신뢰 관리', '은퇴 상담', '신인 적응'], ways: ['현역 시절 경험으로 조언', '옛 동료의 의견 듣기', '선수 입장에서 처우 개선 요청'], how: '선수 경험 활용' },
  scout: { focus: ['시장 가치 평가', '재취업', '해외 진출 검토', '협상 자료'], ways: ['최근 3년 기록 분석', '유사 선수 계약 비교', '구단 수요 분석'], how: '경기 기록과 시장 가치 분석' },
  front: { focus: ['연봉·FA 계약', '다년 계약', '계약 분쟁', '구단 관계'], ways: ['프런트 인맥과 실무 협의', '예산에 맞춘 절충안', '비공개 실무 미팅'], how: '구단 인맥과 계약 실무 활용' },
  marketing: { focus: ['광고·스폰서', '개인 브랜드', '언론 대응', '초상권'], ways: ['브랜드 가치 분석 자료', '맞춤형 캠페인 제안', '장기 후원 제안'], how: '기업 인맥과 브랜드 가치 활용' },
  rookie: { focus: ['인맥 형성', '자료 조사', '모든 분야의 성장'], ways: ['선배 에이전트에게 자문', '과거 계약 사례 조사', '여러 방안을 비교한 절충안'], how: '자료 조사와 전문성 습득' },
};
export const originOf = (s: Pick<GameState, 'agent'>): AgentOrigin => s.agent.origin ?? 'rookie';
export const expOf = (s: Pick<GameState, 'agent'>, a: SkillArea) => (s.agent.exp?.[a] ?? 0) + (HOME[originOf(s)] === a ? SKILL_STEPS[0] : 0);
export const levelOf = (s: Pick<GameState, 'agent'>, a: SkillArea) => SKILL_STEPS.filter((x) => expOf(s, a) >= x).length;
/** 다음 단계까지의 진행률 0~1 */
export function toNext(s: Pick<GameState, 'agent'>, a: SkillArea): number { const l = levelOf(s, a), e = expOf(s, a); if (l >= SKILL_STEPS.length) return 1; const from = l ? SKILL_STEPS[l - 1] : 0; return (e - from) / (SKILL_STEPS[l] - from); }
/** 전문 선택지가 열리는 단계 */
export const OPEN_AT = [2, 4];

/** 경험을 쌓는다. 단계가 오르면 소식으로 알린다 */
export function gain(s: GameState, a: SkillArea, v: number) {
  const was = levelOf(s, a), e = (s.agent.exp ??= {});
  e[a] = Math.round(((e[a] ?? 0) + v * (originOf(s) === 'rookie' ? ROOKIE_PACE : 1)) * 10) / 10;
  const now = levelOf(s, a);
  if (now > was) addNews(s, '에이전시', `${s.agent.name} 대표, ${AREAS[a].name} 전문성 ${now}단계`, OPEN_AT.includes(now) ? `${AREAS[a].name} 업무에서 고를 수 있는 전문 대응 방법이 하나 늘었다.` : '경험이 쌓이며 같은 분야의 업무를 조금 더 매끄럽게 풀어 간다.', { mine: true });
}
