/**
 * 다른 에이전시의 선수 빼가기. 신뢰도가 낮은 소속 선수에게 계약 기간 중에도 접근한다.
 * 두 주 동안 붙잡을 기회가 있고, 끝내 떠나면 옮겨 가는 회사가 계약에 정한 만큼 우리에게 이적 보상금을 낸다.
 */
import type { GameState, Player } from './types';
import { exitOf, breakFee } from './agentTerms';
import { post } from './finance';
import { leave, rivalSign } from './recruiting';
import { appeal, rivalFee } from './rivals';
import { addDays, addNews, addReputation, ageOf, clamp, diffDays, hash01, josa, nextId, pick, rnd, won } from './util';

/** 밸런스 설정값: 접근하는 신뢰도 상한(스타는 star까지), 결정까지의 날, 남은 계약이 이보다 짧으면 만료 때의 경쟁으로 본다 */
export const RAID = { trust: 54, star: 64, days: 14, left: 118 };
const starry = (p: Player) => p.fame >= 45 || p.ovr >= 74;
/** 접근할 회사를 고른다. 조건이 맞지 않으면 null */
export function raider(s: GameState, p: Player): { rid: string; fee: number; by: string } | null {
  if (!p.agent || p.rel?.raid || p.promised || diffDays(s.date, p.agent.end) <= RAID.left || diffDays(p.agent.since, s.date) < 60 || p.trust > (starry(p) ? RAID.star : RAID.trust)) return null;
  const l = s.rivals.filter((r) => r.reputation >= Math.min(60, p.fame * 0.7)).map((r) => { const fee = Math.min(p.agent!.fee, rivalFee(s, r, p)); return { r, fee, v: appeal(s, p, r, fee) + (r.style === '공격적' ? 8 : 0) }; }).sort((a, b) => b.v - a.v).slice(0, 4);
  if (!l.length) return null;
  const x = pick(s, l); return { rid: x.r.id, fee: x.fee, by: addDays(s.date, RAID.days) };
}
/** 떠나면 받는 이적 보상금. 위약금을 무겁게 정한 계약일수록 크다 */
export const raidPay = (s: GameState, p: Player) => Math.round((breakFee(s, p) * { free: 0.6, mutual: 1, lock: 1.2 }[exitOf(p.agent!)]) / 10) * 10;
/** 지금 그대로 결정일을 맞으면 떠날 가능성. 화면에는 단계로만 알린다 */
export function raidRisk(s: GameState, p: Player): number {
  const x = p.rel?.raid; if (!x) return 0; const r = s.rivals.find((y) => y.id === x.agencyId);
  return clamp(0.9 - p.trust / 80 - s.agency.reputation / 500 + (p.agent!.fee - x.fee) * (p.priority === '낮은 수수료' ? 0.08 : 0.04) + (r?.style === '공격적' ? 0.06 : 0) + ({ 의리: -0.12, 야심: 0.08, 다혈질: 0.06, 신중: -0.05, 성실: -0.03, 낙천: 0 }[p.personality]) - (x.held ?? 0), 0.05, 0.85);
}
export const riskName = (v: number) => (v >= 0.55 ? '떠날 가능성 높음' : v >= 0.3 ? '마음이 흔들림' : '남을 가능성 높음');
/** 선수가 새 회사로 옮긴다 */
export function raidGo(s: GameState, p: Player, how: string): string {
  const x = p.rel!.raid!, r = s.rivals.find((y) => y.id === x.agencyId), pay = raidPay(s, p), name = p.name;
  if (pay) post(s, `raid:${nextId(s, 'q')}`, '해지 위약금', pay, `${name} 이적 보상금 (${r?.name ?? '다른 에이전시'})`, p.id);
  if (s.tally) s.tally.failed++;
  leave(s, p, '다른 에이전시로 이적'); addReputation(s, -0.6);
  if (r) rivalSign(s, p, r.id, x.fee);
  const text = `${how}${pay ? ` 계약에 따라 이적 보상금 ${won(pay)}을 받았습니다.` : ''}`;
  addNews(s, '업계', `${name}, ${josa(r?.name ?? '다른 에이전시', '으로/로')} 이적`, text, { playerId: p.id, mine: true, ev: 'negotiation_failed' });
  return `${name}, ${josa(r?.name ?? '다른 에이전시', '으로/로')} 이적`;
}
/** 매일: 결정일이 된 선수의 답. 제안한 회사가 없어졌으면 조용히 접는다 */
export function dailyRaids(s: GameState): string[] {
  const out: string[] = [];
  for (const p of Object.values(s.players)) {
    const x = p.agencyId === 'me' ? p.rel?.raid : undefined; if (!x) continue;
    if (!s.rivals.some((r) => r.id === x.agencyId)) { delete p.rel!.raid; continue; }
    if (x.by > s.date) continue;
    s.inbox = s.inbox.filter((i) => !(i.playerId === p.id && i.data?.kind === 'raid'));
    if (rnd(s) < raidRisk(s, p)) out.push(raidGo(s, p, '고민 끝에 새 에이전시와 함께하기로 했습니다.'));
    else { const r = s.rivals.find((y) => y.id === x.agencyId)!; delete p.rel!.raid; addNews(s, '에이전시', `${p.name}, 우리와 계속 함께하기로`, `${r.name}의 제안을 거절하고 남은 계약을 지키기로 했습니다.`, { playerId: p.id, mine: true, ev: 'contract_renewal' }); out.push(`${p.name}, 잔류 결정`); }
  }
  return out;
}
/** 접근했다는 소식에 담는 선수의 말 */
export const raidWord = (s: GameState, p: Player) => ['연락이 뜸해 섭섭했다고 합니다.', '더 적극적인 관리를 바란다고 합니다.', '새로운 환경에서 뛰어 보고 싶은 마음도 있다고 합니다.'][Math.floor(hash01(p.id + s.date) * 3)] + (ageOf(s, p) <= 23 ? ' 가족도 함께 고민하고 있습니다.' : '');
