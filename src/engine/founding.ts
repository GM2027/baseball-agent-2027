/** 창립 설정: 에이전트 출신·능력치, 회사 지역·철학, 초기 자금 검증 */
import type { AgentOrigin, AgentSkills, FirstGoal, GameState, Philosophy, Player, SkillKey } from './types';
import { CARE_COST, DIFF, OFFICES } from './data/config';
import { TEAM } from './data/teams';
import type { NewGameOptions } from './newGame';
import { addNews, addReputation, clamp, won } from './util';

export const SKILLS: [SkillKey, string, string][] = [
  ['nego', '협상력', '구단이 받아들이는 금액 상한'], ['scout', '스카우팅', '리포트와 유망주 발굴의 정확도'], ['network', '인맥', '영입 성공률, 구단 면담과 포스팅 동의'],
  ['care', '선수 관리', '면담 효과와 신뢰도 유지'], ['market', '마케팅', '광고 성사율과 계약금'],
];
/** 능력치 30은 효과가 없는 기준점이다. 이 시스템 이전의 저장도 30에서 시작한다. */
const BASE = 30;
export const neutralSkills = (): AgentSkills => ({ nego: BASE, scout: BASE, network: BASE, care: BASE, market: BASE });

export const ORIGINS: Record<AgentOrigin, { label: string; desc: string; skills: AgentSkills; grow: number }> = {
  player: { label: '은퇴 선수', desc: '선수의 마음을 알고 더그아웃에 친구가 많습니다.', skills: { nego: 36, scout: 40, network: 52, care: 54, market: 40 }, grow: 1 },
  scout: { label: '전직 스카우터', desc: '남들이 지나친 재능을 먼저 알아봅니다.', skills: { nego: 34, scout: 64, network: 44, care: 42, market: 32 }, grow: 1 },
  front: { label: '구단 프런트', desc: '구단이 어디까지 낼 수 있는지 압니다.', skills: { nego: 58, scout: 44, network: 50, care: 34, market: 36 }, grow: 1 },
  marketing: { label: '마케팅 전문가', desc: '선수를 브랜드로 만드는 법을 압니다.', skills: { nego: 46, scout: 32, network: 42, care: 38, market: 62 }, grow: 1 },
  rookie: { label: '신입 에이전트', desc: '경력은 없지만 누구보다 빨리 배웁니다.', skills: { nego: 34, scout: 34, network: 34, care: 36, market: 34 }, grow: 1.5 },
};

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
export const HOMETOWNS = [...REGIONS.map((r) => r.id), '강원', '충청', '전라', '경상', '제주', '해외'];

export const CAPITALS = [3000, 5000, 10000, 30000, 150000];
export const START_CLIENTS = [0, 1, 3, 5];
export const START_REPS = [0, 10, 25, 40];
/** 사무실 규모별 창립 명성 보너스 */
export const OFFICE_REP = [0, 2, 5, 9];
/** 창립 직후 최소한 이만큼의 고정비는 남아 있어야 한다 */
export const RESERVE_MONTHS = 3;

/* ---------- 능력치 효과와 성장 ---------- */
const bonus = (s: GameState, k: SkillKey) => (s.agent.skills?.[k] ?? BASE) - BASE;
const like = (s: GameState, p: Philosophy) => s.agency.philosophy === p;
export const effect = {
  nego: (s: GameState) => bonus(s, 'nego') * 0.0009 + (like(s, 'deal') ? 0.015 : 0),
  report: (s: GameState) => bonus(s, 'scout') * 0.25,
  mission: (s: GameState) => bonus(s, 'scout') * 0.35,
  recruit: (s: GameState, p: Player) => {
    const city = p.teamId ? TEAM[p.teamId]?.city : undefined;
    return bonus(s, 'network') * 0.09 + (city && city === s.agency.region ? 3 : 0) + (city && city === s.agent.region ? 2 : 0) + (like(s, 'youth') && s.year - p.birthYear <= 23 ? 4 : 0);
  },
  club: (s: GameState) => bonus(s, 'network') / 400,
  meet: (s: GameState) => bonus(s, 'care') * 0.03 + (like(s, 'care') ? 1 : 0),
  /** 신뢰도 자연 감소 배율 */
  decay: (s: GameState) => clamp(1 - bonus(s, 'care') / 180 - (like(s, 'care') ? 0.2 : 0), 0.4, 1.2),
  sponsor: (s: GameState) => bonus(s, 'market') / 350,
  sponsorPay: (s: GameState) => 1 + bonus(s, 'market') / 300 + (like(s, 'star') ? 0.12 : 0),
};
/** 경험으로 성장한다. 능력치가 높을수록 천천히 오른다. */
export function learn(s: GameState, k: SkillKey, amount: number) {
  const v = s.agent.skills[k], grow = s.agent.origin ? ORIGINS[s.agent.origin].grow : 1;
  const next = Math.min(99, v + amount * grow * Math.pow(1 - v / 100, 1.5));
  s.agent.skills[k] = Math.round(next * 1000) / 1000;
  const step = Math.floor(next / 10);
  if (step > Math.floor(v / 10)) addNews(s, '에이전시', `${s.agent.name} 에이전트, ${SKILLS.find((x) => x[0] === k)![1]} ${step * 10} 달성`, '꾸준한 경험이 실력으로 이어지고 있다.', { mine: true });
}

/* ---------- 고정비와 창립 검증 ---------- */
export const rentFactor = (region?: string, philosophy?: Philosophy) => (REGIONS.find((r) => r.id === region)?.rent ?? 1) * (philosophy === 'lean' ? 0.92 : 1);
export const careFactor = (philosophy?: Philosophy) => (philosophy === 'lean' ? 0.92 : 1);

export interface FoundingBudget { capital: number; office: number; left: number; monthly: number; reserve: number; ok: boolean }
type BudgetInput = Pick<NewGameOptions, 'difficulty' | 'capital' | 'office' | 'startClients' | 'region' | 'philosophy'>;
export function budget(o: BudgetInput): FoundingBudget {
  const capital = o.capital ?? 5000, office = OFFICES[o.office ?? 0], f = DIFF[o.difficulty].cost;
  // 초기 선수 한 명의 관리비는 인지도까지 고려해 넉넉히 잡는다
  const monthly = Math.round(office.rent * f * rentFactor(o.region, o.philosophy)) + Math.round((o.startClients ?? 0) * (CARE_COST + 24) * f * careFactor(o.philosophy));
  const left = capital - office.price, reserve = monthly * RESERVE_MONTHS;
  return { capital, office: office.price, left, monthly, reserve, ok: left >= reserve };
}
export function budgetError(o: BudgetInput): string | null {
  const b = budget(o);
  return b.ok ? null : `${OFFICES[o.office ?? 0].name}에는 자본금이 ${won(b.office + b.reserve)} 이상 필요합니다. (시설비 ${won(b.office)} + ${RESERVE_MONTHS}개월 고정비 ${won(b.reserve)})`;
}

/* ---------- 첫 영입 목표 ---------- */
export const GOALS: Record<FirstGoal, { label: string; desc: string }> = {
  prospect: { label: '신인 유망주 발굴', desc: '아마추어 선수를 찾아 드래프트부터 함께합니다.' },
  free: { label: '무소속 선수 영입', desc: '기회를 찾는 선수와 새 구단을 구합니다.' },
  pro: { label: '기존 프로선수 영입', desc: '구단 소속 선수를 맡아 연봉 수수료를 받습니다.' },
};
const matches = (g: FirstGoal, p: Player) => (g === 'prospect' ? p.status === '아마추어' : g === 'free' ? p.status === '무소속' : p.status === '프로');
export function setFirstGoal(s: GameState, g: FirstGoal | null) {
  delete s.agency.goalAsk;
  if (g) s.agency.firstGoal = g;
}
/** 영입이 성사됐을 때 첫 목표를 달성했는지 확인한다. 영입 자체는 언제나 사용자의 제안으로만 이뤄진다. */
export function checkFirstGoal(s: GameState, p: Player) {
  const g = s.agency.firstGoal;
  if (!g || s.agency.firstGoalDone || !matches(g, p)) return;
  s.agency.firstGoalDone = true;
  addReputation(s, 1.5);
  addNews(s, '에이전시', `첫 영입 목표 달성: ${GOALS[g].label}`, `${p.name} 선수가 합류하며 창립 목표를 이뤘다. 명성이 올랐다.`, { playerId: p.id, mine: true });
}
