/**
 * 투수 보직: 선발, 불펜, 마무리. 구단이 투수에게 어울리는 보직을 제안하고, 사용자가 승인해야 바뀐다.
 * 마무리는 포지션이 아니라 한 구단에서 맡은 역할이라 팀을 옮기면 다시 경쟁한다.
 */
import type { GameState, PitRatings, Player } from './types';
import { roleOf } from './negotiation';
import { calcOvr, isCloser } from './value';
import { clamp } from './util';

export type ArmRole = 'SP' | 'RP' | 'CL';
export const ARM: Record<ArmRole, string> = { SP: '선발', RP: '불펜', CL: '마무리' };
/** 밸런스 설정값: 선발에 필요한 체력, 마무리 후보로 보는 불펜 순위와 1위와의 OVR 차이, 정신력, 보직이 바뀔 때 잃는 능력치 */
export const ARMS = { stamina: 54, top: 4, near: 4, mental: 55, toSP: 2, toRP: 3 } as const;
const RANK = { 주전: 3, '주전 경쟁': 2, 백업: 1, 육성: 0 };
export const holdsCloser = (p: Player) => p.pos === 'RP' && !!p.closer && p.closer === p.teamId;
export const armRole = (p: Player): ArmRole => (p.pos === 'SP' ? 'SP' : holdsCloser(p) || isCloser(p.pit) ? 'CL' : 'RP');
const at = (s: GameState, p: Player, pos: 'SP' | 'RP') => { const ovr = Math.round(calcOvr(pos, p.ratings)); return { ovr, v: RANK[roleOf(s, { ...p, pos, ovr }, p.teamId!)] }; };
/** 마무리를 맡길 만한 불펜 투수인지. 이미 자리를 굳힌 마무리가 있으면 그 선수가 우선이다 */
export function closerFit(s: GameState, p: Player): boolean {
  if (p.pos !== 'RP' || !p.teamId || armRole(p) === 'CL' || (p.ratings as PitRatings).mental < ARMS.mental) return false;
  const pen = Object.values(s.players).filter((q) => q.teamId === p.teamId && q.status === '프로' && q.pos === 'RP' && !q.injury && !q.duty?.until && !q.contract?.trainee).sort((a, b) => b.ovr - a.ovr);
  const now = pen.find((q) => armRole(q) === 'CL');
  return pen.indexOf(p) >= 0 && pen.indexOf(p) < ARMS.top && p.ovr >= pen[0].ovr - ARMS.near && (!now || p.ovr >= now.ovr);
}
/** 능력치와 팀 사정으로 고른 새 보직. 지금 자리가 가장 어울리면 null */
export function newArm(s: GameState, p: Player): ArmRole | null {
  if (!p.teamId) return null;
  const now = RANK[roleOf(s, p, p.teamId)], r = p.ratings as PitRatings;
  // 선발 자리가 막혔는데 불펜에서는 역할이 나아지는 투수
  if (p.pos === 'SP') return now <= 1 && at(s, p, 'RP').v > now ? 'RP' : null;
  if (closerFit(s, p)) return 'CL';
  if (armRole(p) === 'CL' || r.stamina < ARMS.stamina) return null;
  const sp = at(s, p, 'SP'); return sp.v >= 2 && sp.v >= now && sp.ovr >= p.ovr - 3 ? 'SP' : null;
}
/** 보직을 바꾼다. 새 보직에 맞춰 몸을 만드느라 능력치가 조금 떨어진다 */
export function setArm(p: Player, to: ArmRole) {
  if (to === 'CL') { p.closer = p.teamId!; return; }
  const r = p.ratings as PitRatings, was = p.ovr;
  if (to === 'SP') r.mental = Math.max(20, r.mental - ARMS.toSP); else r.stamina = Math.max(20, r.stamina - ARMS.toRP);
  delete p.closer; p.pos = to; p.ovr = Math.round(calcOvr(to, r)); p.pot = clamp(p.pot + p.ovr - was, p.ovr, 99); if (p.yr) p.yr.v += p.ovr - was;
}
export const ARM_WHY: Record<ArmRole, string> = {
  SP: '긴 이닝을 버틸 체력이 있고 선발진에 자리가 있습니다.',
  RP: '선발진에는 자리가 좁지만 불펜에서는 더 자주 나설 수 있습니다.',
  CL: '불펜에서 손꼽히는 구위와 정신력을 갖췄습니다. 9회를 책임질 후보로 꼽힙니다.',
};
