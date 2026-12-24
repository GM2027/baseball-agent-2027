/**
 * 에이전트 계약의 세부 조항: 계약금·광고 수수료, 해지 위약금, 선수에게 하는 약속.
 * 조항을 비워 둔 계약(이전 저장 포함)은 표준 조건으로 본다. 약속의 이행은 실제 기록으로만 판단한다.
 */
import { AD_STD } from './data/config';
import type { AgentContract, AgentExtra, GameState, Player, VowKey } from './types';
import { FEE_MIN } from './data/config';
import { addDays, addNews, addTrust, clamp, clients, diffDays, fmtShort, won } from './util';
import { feeOf } from './finance';

export const AD_FEES = [10, 15, 20];
export const BONUS_MAX = 12;
export type Exit = NonNullable<AgentContract['exit']>;
/** k: 우리가 해지할 때 내는 위약금의 배율 */
export const EXITS: Record<Exit, { label: string; hint: string; k: number }> = {
  free: { label: '가볍게', hint: '해지 위약금이 절반입니다. 선수가 반깁니다', k: 0.5 },
  mutual: { label: '표준', hint: '우리가 중간에 해지하면 위약금을 냅니다', k: 1 },
  lock: { label: '무겁게', hint: '위약금이 1.5배이고, 선수의 요구로 끝내면 우리가 받습니다', k: 1.5 },
};
export const VOWS: Record<VowKey, { label: string; hint: string }> = {
  meet: { label: '100일 안에 한 번씩 면담', hint: '1년 동안 지키면 신뢰가 오릅니다' },
  ad: { label: '1년 안에 광고 계약', hint: '광고 계약을 맺으면 지킨 것으로 봅니다' },
  raise: { label: '다음 구단 계약은 희망 금액 이상', hint: '희망 금액의 97%부터 지킨 것으로 봅니다' },
  debut: { label: '기한 안에 프로 입단', hint: '프로 구단과 계약하면 지킨 것으로 봅니다' },
};
export const VOW_MAX = 2;

export const bonusFeeOf = (a: AgentContract) => a.bonusFee ?? a.fee;
export const adFeeOf = (a: AgentContract | null) => a?.adFee ?? AD_STD;
export const exitOf = (a: AgentContract): Exit => a.exit ?? 'mutual';

/** 이 선수에게 할 수 있는 약속 */
export function vowsFor(p: Player): VowKey[] {
  const senior = p.status === '아마추어' && (!!p.draft || p.school?.grade === (p.school?.level === '고교' ? 3 : 4));
  return ['meet', ...(p.status === '프로' ? ['ad' as const] : []), ...(p.status !== '아마추어' ? ['raise' as const] : []), ...(senior || p.status === '무소속' ? ['debut' as const] : [])];
}
/** 약속이 선수의 마음을 얼마나 움직이는지. 성격과 중요하게 보는 것에 맞으면 더 크다 */
export const vowPull = (p: Player, k: VowKey) => 2.5 + ({
  meet: p.priority === '세심한 관리' || p.personality === '신중' || p.personality === '의리',
  ad: p.personality === '낙천' || p.fame >= 45, raise: p.personality === '야심' || p.personality === '다혈질', debut: true,
}[k] ? 2 : 0);

/** 표준 조건과 다른 조항이 영입 가능성에 주는 영향. 화면과 판정에 같은 값을 쓴다 */
export function extraFactors(p: Player, fee: number, x: AgentExtra = {}): { name: string; v: number }[] {
  const d = (x.bonusFee ?? fee) - fee, w = p.status === '아마추어' ? 1.4 : 1, out: { name: string; v: number }[] = [];
  if (d) out.push({ name: '계약금 수수료', v: (d > 0 ? -d * 2 : Math.min(5, -d * 1.1)) * w });
  const a = (AD_STD - (x.adFee ?? AD_STD)) / 5;
  if (a) out.push({ name: '광고 수수료', v: a * (a > 0 ? 1.5 : 2.5) * (p.fame >= 45 ? 1.6 : 1) });
  if (x.exit === 'free') out.push({ name: '해지 위약금', v: 2 }); else if (x.exit === 'lock') out.push({ name: '해지 위약금', v: -4 });
  const v = (x.vows ?? []).reduce((n, k) => n + vowPull(p, k), 0);
  if (v) out.push({ name: '계약에 넣은 약속', v });
  return out;
}
export const extraScore = (p: Player, fee: number, x?: AgentExtra) => extraFactors(p, fee, x).reduce((n, f) => n + f.v, 0);
/** 잘못된 조항이면 이유 */
export function extraBlock(p: Player, x: AgentExtra = {}): string | null {
  if (x.bonusFee !== undefined && (!Number.isInteger(x.bonusFee * 2) || x.bonusFee < FEE_MIN || x.bonusFee > BONUS_MAX)) return `계약금 수수료는 ${FEE_MIN}~${BONUS_MAX}% 사이여야 합니다.`;
  if (x.adFee !== undefined && !AD_FEES.includes(x.adFee)) return '광고 수수료를 다시 골라 주세요.';
  if (x.exit !== undefined && !EXITS[x.exit]) return '해지 위약금 조건을 다시 골라 주세요.';
  const v = x.vows ?? [], ok = vowsFor(p);
  if (v.length > VOW_MAX || new Set(v).size !== v.length || v.some((k) => !ok.includes(k))) return `약속은 할 수 있는 것 가운데 ${VOW_MAX}가지까지 넣을 수 있습니다.`;
  return null;
}

/** 자주 쓰는 조건 묶음 */
export function presets(p: Player, fee: number): { id: string; label: string; hint: string; x: AgentExtra }[] {
  const best = [...vowsFor(p)].sort((a, b) => vowPull(p, b) - vowPull(p, a))[0];
  return [
    { id: 'std', label: '표준', hint: '조항을 더하지 않습니다', x: {} },
    { id: 'player', label: '선수 우대', hint: '영입이 쉬워지고 수입은 줄어듭니다', x: { bonusFee: Math.max(FEE_MIN, fee - 1), adFee: 10, exit: 'free', vows: [best] } },
    { id: 'firm', label: '회사 우선', hint: '수입이 늘고 영입은 어려워집니다', x: { bonusFee: Math.min(BONUS_MAX, fee + 2), adFee: 20, exit: 'lock' } },
  ];
}
/** 계약서에 적을 조항. 표준과 같은 것은 적지 않는다 */
export function toContract(s: GameState, p: Player, fee: number, x: AgentExtra = {}): Partial<AgentContract> {
  const year = addDays(s.date, 365), by = (k: VowKey) => (k === 'debut' && p.status === '아마추어' ? `${s.year}-12-31` : k === 'raise' ? '' : year);
  return {
    ...(x.bonusFee !== undefined && x.bonusFee !== fee ? { bonusFee: x.bonusFee } : {}), ...(x.adFee !== undefined && x.adFee !== AD_STD ? { adFee: x.adFee } : {}),
    ...(x.exit && x.exit !== 'mutual' ? { exit: x.exit } : {}), ...(x.vows?.length ? { vows: x.vows.map((k) => ({ k, by: by(k) })) } : {}),
  };
}

/** 계약 기간에 우리가 해지할 때 선수에게 줄 위약금: 남은 기간 × (연 수수료의 절반 + 100만 원) × 조항 */
export function breakFee(s: GameState, p: Player): number {
  const a = p.agent, left = a ? diffDays(s.date, a.end) : 0;
  if (!a || left <= 14) return 0;
  const yearly = p.contract && p.contract.endYear >= s.year ? feeOf(p.contract.salary, a.fee) : 0;
  return Math.round(((left / 365) * (yearly * 0.5 + 100) * EXITS[exitOf(a)].k) / 10) * 10;
}
/** 선수가 요구해 계약을 끝낼 때 우리가 받을 위약금 */
export const partFee = (s: GameState, p: Player) => (p.agent && exitOf(p.agent) === 'lock' ? breakFee(s, p) : 0);

/* ---------- 약속 ---------- */
function close(s: GameState, p: Player, k: VowKey, kept: boolean) {
  p.agent!.vows = p.agent!.vows!.filter((v) => v.k !== k);
  if (!p.agent!.vows.length) delete p.agent!.vows;
  addTrust(p, kept ? 6 : -10);
  addNews(s, '선수', kept ? `${p.name}, 계약의 약속이 지켜졌다` : `${p.name}, 지켜지지 않은 약속에 실망`, `에이전트 계약에 넣은 "${VOWS[k].label}" 약속을 ${kept ? '지켜 신뢰가 올랐다' : '지키지 못해 신뢰가 떨어졌다'}.`, { playerId: p.id, mine: true });
}
/** 100일 면담 약속에서 다음 면담의 마지막 날 */
export const meetBy = (p: Player) => addDays(p.lastMeeting && p.lastMeeting > p.agent!.since ? p.lastMeeting : p.agent!.since, 100);
/** 매일: 약속을 지켰는지 실제 기록으로 확인한다 */
export function checkVows(s: GameState) {
  for (const p of clients(s)) for (const v of [...(p.agent!.vows ?? [])]) {
    if (v.k === 'raise') continue;
    const ok = v.k === 'meet' ? s.date >= v.by && meetBy(p) >= s.date : v.k === 'ad' ? s.ads.some((a) => a.playerId === p.id && a.start >= p.agent!.since) : p.status === '프로' || p.status === '해외';
    if (ok) close(s, p, v.k, true); else if (v.k === 'meet' ? meetBy(p) < s.date : v.by < s.date) close(s, p, v.k, false);
  }
}
/** 구단과 계약할 때: 희망 금액을 채웠는지. ratio는 희망 금액에 대한 연평균 금액의 비율 */
export function dealVow(s: GameState, p: Player, ratio: number) {
  if (p.agent?.vows?.some((v) => v.k === 'raise')) close(s, p, 'raise', ratio >= 0.97);
}

/** 화면에 보여 줄 계약 내용 */
export function termLines(s: GameState, p: Player): [string, string][] {
  const a = p.agent!;
  return [
    ['연봉·인센티브 수수료', `${a.fee}%`], ['계약금 수수료', `${bonusFeeOf(a)}%`], ['광고 수수료', `${adFeeOf(a)}%`],
    ['해지 위약금', `${EXITS[exitOf(a)].label}, 지금 해지하면 ${won(breakFee(s, p))}`],
  ];
}
export const vowText = (p: Player, v: { k: VowKey; by: string }) => `${VOWS[v.k].label}${v.k === 'meet' ? `, 다음 면담은 ${fmtShort(meetBy(p))}까지` : v.by ? `, ${v.by.slice(0, 4)}년 ${Number(v.by.slice(5, 7))}월까지` : ''}`;
/** 재계약할 때 처음 보여 줄 조항 */
export const extraOf = (a: AgentContract | null | undefined, p: Player): AgentExtra => (a && p.agencyId === 'me' ? { ...(a.bonusFee !== undefined ? { bonusFee: clamp(a.bonusFee, FEE_MIN, BONUS_MAX) } : {}), ...(a.adFee !== undefined ? { adFee: a.adFee } : {}), ...(a.exit ? { exit: a.exit } : {}) } : {});
