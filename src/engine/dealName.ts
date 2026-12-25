/** 계약과 협상의 이름. 육성선수 계약은 종류가 무엇으로 저장됐든 육성선수 계약으로 부른다 */
import type { Contract, Negotiation, NegotiationKind, Player } from './types';

export const DEAL: Record<string, string> = { 신인: '신인 계약', 육성: '육성선수 계약', 연봉: '연봉 계약', 다년: '비FA 다년계약', FA: 'FA 계약', 입단: '입단 계약', 외국인: '외국인 선수 계약', 해외: '해외 계약', 옵션: '옵션 행사' };
export const dealName = (k: string) => DEAL[k] ?? k;
export const contractName = (c: Contract) => (c.trainee || c.prep ? '육성선수 계약' : c.farm ? '하부리그 계약' : c.aq ? '아시아쿼터 계약' : dealName(c.type));
/** 아직 열지 않은 협상의 이름. 육성선수의 재계약은 육성선수 계약이다 */
export const kindName = (k: NegotiationKind, p?: Player) => (k === '연봉' && p?.contract?.trainee ? '육성선수' : k);
/** 받은 제안이 모두 육성선수 계약이거나 육성선수 계약으로 끝난 협상은 '육성선수'라고 부른다 */
export const negoName = (n: Negotiation, p?: Player) => (n.dev || (n.offers.length > 0 && n.offers.every((o) => o.trainee || o.prep)) ? (n.kind === '해외' ? '해외 육성선수' : '육성선수') : n.home && (n.kind === 'FA' || n.kind === '입단') ? (n.status === '진행' && p?.trip && !p.trip.back && !p.trip.free && (p.trip.k === 'direct' || p.trip.k === 'undrafted') ? '해외 재도전' : '국내 복귀') : n.status === '진행' ? kindName(n.kind, p) : n.kind);
