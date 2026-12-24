/** 이전 직업의 경험을 계약 협상과 선수 면담에 쓰는 방법. 한 협상에 한 번이며 언제나 통하지는 않는다 */
import type { AgentOrigin, GameState, Negotiation, Player } from './types';
import { addClubSat, addDealSat, addSat, clubRel, fairSalary, yearPay } from './relations';
import { gain, levelOf, originOf } from './skill';
import { addTrust, chance, clamp } from './util';

interface Tactic { label: string; hint: string; ok: string; no: string; odds: (s: GameState, n: Negotiation, p: Player) => number; /** 구단이 우리 요구를 받아들일 확률에 더하는 값 */ edge: (p: Player) => number }
export const JOB_NEGO: Record<AgentOrigin, Tactic> = {
  player: { label: '현역 시절 경험으로 선수와 눈높이 맞추기', hint: '선수가 바라는 금액을 현실에 맞게 조율하고 신뢰를 얻습니다', ok: '비슷한 협상을 겪은 이야기에 선수가 마음을 열고 기대 금액을 조금 낮췄습니다.', no: '선수는 그때와 지금은 다르다고 생각합니다.', odds: (_s, _n, p) => 0.42 + p.trust / 250, edge: () => 0 },
  scout: { label: '최근 3년 기록과 비슷한 선수의 계약 비교', hint: '성적에 비해 제안이 낮을수록 설득력이 커집니다', ok: '정리한 기록 앞에서 구단도 선수의 가치를 다시 살펴보기로 했습니다.', no: '구단은 다른 기록을 근거로 들며 받아들이지 않았습니다.', odds: (s, _n, p) => 0.5 + (p.contract ? clamp((fairSalary(s, p) / Math.max(1, yearPay(p)) - 1) * 0.4, -0.15, 0.25) : 0.05), edge: () => 0.07 },
  front: { label: '프런트 인맥과 비공개 실무 미팅', hint: '구단과의 관계가 좋을수록 잘 통합니다', ok: '예산에 맞출 수 있는 절충안을 미리 확인했습니다.', no: '공식 절차로만 이야기하자는 답을 들었습니다.', odds: (s, n) => 0.45 + (n.offers.reduce((v, o) => v + clubRel(s, o.teamId), 0) / Math.max(1, n.offers.length) - 50) / 130 + 0.1, edge: () => 0.06 },
  marketing: { label: '브랜드 가치 분석 자료 제시', hint: '이름이 알려진 선수일수록 효과가 큽니다', ok: '관중과 상품 판매에 미치는 효과를 구단이 인정했습니다.', no: '구단은 성적이 먼저라고 답했습니다.', odds: (_s, _n, p) => 0.42 + p.fame / 200, edge: (p) => 0.03 + clamp(p.fame / 900, 0, 0.08) },
  rookie: { label: '과거 계약 사례를 밤새 조사', hint: '효과는 작지만 계약 협상 경험이 더 쌓입니다', ok: '찾아낸 사례가 우리 요구의 근거가 됐습니다.', no: '꼭 맞는 사례를 찾지 못했지만 많은 것을 배웠습니다.', odds: () => 0.6, edge: () => 0.045 },
};
/** 지금 쓸 수 없는 까닭 */
export const jobBlock = (s: GameState, n: Negotiation) => (n.status !== '진행' ? '끝난 협상' : n.job !== undefined ? '이번 협상에서 이미 썼음' : !n.offers.length ? '제안을 받은 뒤 가능' : n.offers.every((o) => o.final) && originOf(s) !== 'player' ? '구단이 최종안을 낸 뒤에는 불가' : s.agency.ap < 1 ? '활동력 부족' : null);
export function useJob(s: GameState, negId: string): { ok: boolean; msg: string } {
  const n = s.negotiations.find((x) => x.id === negId), p = n && s.players[n.playerId]; if (!n || !p || p.agencyId !== 'me') return { ok: false, msg: '이미 끝난 협상입니다.' };
  const b = jobBlock(s, n); if (b) return { ok: false, msg: b };
  const o = originOf(s), T = JOB_NEGO[o]; s.agency.ap--;
  const win = chance(s, clamp(T.odds(s, n, p) + levelOf(s, 'deal') * 0.02, 0.2, 0.88));
  n.job = win ? Math.round(T.edge(p) * 1000) / 1000 : 0;
  if (win && o === 'player') { n.want = Math.round(n.want * 0.96); n.floor = Math.round(n.floor * 0.96); addTrust(p, 1); }
  gain(s, 'deal', o === 'rookie' ? 3 : 1);
  const msg = win ? T.ok : T.no; n.log.unshift({ date: s.date, text: msg });
  return { ok: true, msg };
}
/** 구단이 요구를 받아들일 확률에 더하는 값 */
export const jobEdge = (s: GameState, o: object) => s.negotiations.find((n) => !!n.job && n.status === '진행' && (n.offers as object[]).includes(o))?.job ?? 0;

/** 선수 면담에서 고를 수 있는 직업별 대화. 신뢰도가 오르는 폭은 줄거나 늘고, 대신 다른 만족도를 얻는다 */
export const JOB_MEET: Record<AgentOrigin, { label: string; hint: string; run: (s: GameState, p: Player) => number }> = {
  player: { label: '현역 시절 이야기 나누기', hint: '의리, 성실, 낙천적인 선수가 반깁니다. 야심 있는 선수에게는 옛날이야기로 들릴 수 있습니다', run: (_s, p) => (p.personality === '야심' || p.personality === '다혈질' ? 0.7 : 1.25) },
  scout: { label: '경기 기록을 함께 보기', hint: '신뢰도는 조금 덜 오르지만 커리어 만족도가 오릅니다', run: (_s, p) => { addSat(p, 'career', 3); return 0.8; } },
  front: { label: '구단의 사정을 풀어서 설명', hint: '신뢰도는 조금 덜 오르지만 구단 만족도가 오릅니다', run: (_s, p) => { if (p.teamId || p.overseas) addClubSat(p, 3); return 0.8; } },
  marketing: { label: '개인 브랜드 계획 세우기', hint: '신뢰도는 조금 덜 오르지만 계약 만족도와 인지도가 오릅니다', run: (_s, p) => { addDealSat(p, 2); if (p.fame < 60) p.fame++; return 0.8; } },
  rookie: { label: '꼼꼼히 듣고 기록하기', hint: '신뢰도가 오르는 폭은 같고 선수 관리 경험이 더 쌓입니다', run: (s) => { gain(s, 'care', 2); return 1; } },
};
