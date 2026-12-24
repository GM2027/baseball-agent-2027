/**
 * 연봉 조정: 연봉 협상이 풀리지 않을 때 조정 위원회의 판단을 구한다. 결정이 나와도 서명은 사용자가 한다.
 * 규정은 게임 속 가상 규정이다. 규정을 정하지 않은 리그에는 신청할 수 없다.
 */
import type { GameState, Negotiation, Player } from './types';
import { similar } from './market';
import { targetSalary } from './value';
import { addClubRel, countCase } from './desk';
import { canPay, post } from './finance';
import type { Result } from './recruiting';
import { addDays, addNews, addTrust, chance, clamp, fmtShort, josa, tidy, won } from './util';
import { teamName } from './data/teams';

/** 리그별 조정 규정. null은 아직 규정을 정하지 않은 리그 */
export const ARB: Record<'KPB' | 'AMB' | 'JPL', { from: string; to: string; days: number; service: number; cost: number } | null> = { KPB: { from: '01-05', to: '01-20', days: 9, service: 3, cost: 200 }, AMB: null, JPL: null };
export const ARB_NOTE = `게임 속 가상 규정: 1군에서 ${ARB.KPB!.service}시즌 이상 뛴 선수가 1월 5일부터 20일까지 신청하고, ${ARB.KPB!.days}일 뒤 결정합니다. 위원회는 두 금액 가운데 하나를 고릅니다.`;

export const arbOpen = (n: Negotiation) => !!n.arb && !n.arb.res;
export const arbDone = (n: Negotiation) => n.arb?.res === '조정 결정';
export function arbBlock(s: GameState, n: Negotiation): string | null {
  const R = ARB.KPB!, p = s.players[n.playerId], md = s.date.slice(5), o = n.offers[0];
  if (n.status !== '진행' || n.kind !== '연봉' || !o || p.status !== '프로') return '연봉 협상에서만 가능';
  if (n.arb) return n.arb.res ? '이미 조정을 마쳤거나 철회함' : '결정을 기다리는 중';
  if (p.contract?.trainee) return '정식 선수만 가능';
  if (p.service < R.service) return `1군 ${R.service}시즌부터 가능`;
  if (md < R.from || md > R.to) return '1월 5일~20일에 신청 가능';
  if (!(n.talk?.n)) return '먼저 구단과 금액을 협의해야 함';
  if (o.years > 1) return '계약 기간을 1년으로 바꿔야 함';
  if (o.agreed || o.salary >= n.want) return '이미 희망 금액에 가까움';
  return s.agency.ap < 1 ? '활동력 부족' : !canPay(s, R.cost) ? '자금 부족' : null;
}

export interface Proof { k: string; v: string; w: number }
/** 조정에 쓰는 자료. 모두 저장된 기록과 계약에서 읽는다 */
export function arbCase(s: GameState, p: Player): { fair: number; list: Proof[] } {
  const now = p.contract?.salary ?? 0, target = targetSalary(s, p), like = similar(s, p, 4), avg = like.length ? like.reduce((a, x) => a + x.contract!.salary, 0) / like.length : target;
  const hurt = p.injuries.filter((x) => x.from >= addDays(s.date, -365)).reduce((a, x) => a + x.days, 0), rec = p.career.filter((c) => c.bat || c.pit).slice(-3), last = rec.at(-1), days = last?.regDays ?? 0;
  const fair = Math.round(target * 0.7 + avg * 0.2 + now * 0.1), side = (v: number) => (v > now * 1.03 ? 1 : v < now * 0.97 ? -1 : 0);
  return { fair, list: [
    { k: '이전 연봉', v: now ? won(now) : '없음', w: 0 },
    { k: '최근 시즌과 3시즌 성적', v: rec.length ? `성적으로 본 연봉 ${won(tidy(target))}` : '1군 기록 없음', w: side(target) },
    { k: '출전과 등록 일수', v: last ? `${last.year}년 1군 등록 ${days}일` : '기록 없음', w: days >= 120 ? 1 : days < 60 ? -1 : 0 },
    { k: '최근 1년 부상', v: hurt ? `${hurt}일 결장` : '없음', w: hurt > 40 ? -1 : hurt ? 0 : 1 },
    { k: '비슷한 선수의 연봉', v: like.length ? `평균 ${won(tidy(avg))}` : '비교할 선수 없음', w: like.length ? side(avg) : 0 },
  ] };
}
/** 우리가 낼 수 있는 금액: 선수의 희망 연봉, 또는 자료에 맞춘 금액 */
export function arbAsks(s: GameState, n: Negotiation): { id: 'want' | 'fair'; label: string; v: number; odds: number }[] {
  const p = s.players[n.playerId], club = n.offers[0].salary, C = arbCase(s, p), want = tidy(n.want), mid = tidy(clamp(C.fair * 1.02, club * 1.02, Math.max(club * 1.03, want)));
  const odds = (v: number) => clamp(1 / (1 + Math.exp(-(C.fair - (v + club) / 2) / Math.max(60, C.fair * 0.05))), 0.05, 0.95);
  return [{ id: 'want' as const, label: '희망 연봉으로 신청', v: want, odds: odds(want) }, ...(mid < want * 0.985 ? [{ id: 'fair' as const, label: '자료에 맞춘 금액으로 신청', v: mid, odds: odds(mid) }] : [])];
}
export function fileArb(s: GameState, id: string, how: 'want' | 'fair'): Result {
  const n = s.negotiations.find((x) => x.id === id); if (!n) return { ok: false, msg: '이미 끝난 협상입니다.' };
  const b = arbBlock(s, n); if (b) return { ok: false, msg: b };
  const x = arbAsks(s, n).find((a) => a.id === how), o = n.offers[0], p = s.players[n.playerId]; if (!x) return { ok: false, msg: '신청할 금액을 다시 고르세요.' };
  s.agency.ap--; post(s, `arb:${n.id}`, '분쟁 정산', -ARB.KPB!.cost, `${p.name} 연봉 조정 신청`, p.id);
  n.arb = { d: s.date, ans: addDays(s.date, ARB.KPB!.days), ask: x.v, club: o.salary, odds: x.odds }; delete n.talk!.hold;
  // 정당한 절차이므로 관계는 조금만 식고, 선수의 능력치와 잠재력에는 영향이 없다
  addClubRel(s, o.teamId, -0.7, `${p.name} 연봉 조정 신청`); countCase(s, o.teamId);
  const msg = `연봉 조정을 신청했습니다. 우리는 ${won(x.v)}, 구단은 ${won(o.salary)}을 냈고 ${fmtShort(n.arb.ans)}에 결정이 나옵니다.`;
  n.log.unshift({ date: s.date, text: msg });
  addNews(s, '계약', `${p.name}, 연봉 조정 신청`, `${josa(teamName(o.teamId), '과/와')} 연봉 차이를 좁히지 못했다. ${ARB.KPB!.days}일 안에 결정이 나온다.`, { playerId: p.id, teamId: o.teamId, ev: 'contract_mediation' });
  return { ok: true, msg };
}
export function dropArb(s: GameState, id: string): Result {
  const n = s.negotiations.find((x) => x.id === id); if (!n || !arbOpen(n)) return { ok: false, msg: '진행 중인 조정이 없습니다.' };
  n.arb!.res = '신청 철회'; const msg = '연봉 조정 신청을 거둬들였습니다. 협상을 이어 갈 수 있습니다.'; n.log.unshift({ date: s.date, text: msg });
  return { ok: true, msg };
}
/** 결정이 나온 날. 구단 제안을 결정된 금액으로 바꾸기만 하고, 계약은 사용자가 최종 승인한다 */
export function dailyArb(s: GameState): string[] {
  const out: string[] = [];
  for (const n of s.negotiations) {
    if (n.status !== '진행' || !arbOpen(n) || n.arb!.ans > s.date) continue;
    const A = n.arb!, o = n.offers[0], p = s.players[n.playerId]; if (!o || !p) continue;
    const win = chance(s, A.odds); A.res = '조정 결정'; A.win = win;
    Object.assign(o, { salary: win ? A.ask : A.club, final: true, agreed: win }); delete o.say;
    addTrust(p, win ? 2 : 0);
    const text = `조정 위원회가 ${win ? '선수' : '구단'} 측 금액인 연봉 ${won(o.salary)}을 받아들였습니다. 최종 승인하면 계약됩니다.`;
    n.log.unshift({ date: s.date, text });
    addNews(s, '계약', `${p.name}, 연봉 조정 결정`, `위원회는 ${win ? '선수' : '구단'} 측이 낸 ${won(o.salary)}을 골랐다.`, { playerId: p.id, teamId: o.teamId, ev: 'contract_mediation' });
    out.push(`${p.name}, 연봉 조정 결정`);
  }
  return out;
}
