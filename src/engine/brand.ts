/**
 * 개인 브랜드 상품과 언론·팬 활동. 모두 사용자가 승인해야 시작되고, 선수 수입과 회사 수수료를 따로 적는다.
 * 활동 날짜는 경기, 부상, 대표팀, 광고 촬영과 겹치지 않는 날로 잡는다.
 */
import type { BrandKind, FanKind, GameState, Player } from './types';
import { cupBusy } from './intl';
import { adFeeOf } from './agentTerms';
import { canPay, feeOf, post } from './finance';
import type { Result } from './recruiting';
import { addSat } from './relations';
import { addDays, addMonth, addNews, addReputation, addTrust, addYears, diffDays, fmtShort, hash01, josa, nextId, onDuty, tidy, weekday, won } from './util';

const no = (msg: string): Result => ({ ok: false, msg });

/* ---------- 겹치지 않는 날 ---------- */
/** 이 날 활동할 수 없는 이유. 없으면 null */
export function clash(s: GameState, p: Player, d: string): string | null {
  const md = d.slice(5);
  if (p.injury && p.injury.until >= d) return '부상 치료';
  if (onDuty(s, p)) return '군 복무';
  if (cupBusy(s, p, d)) return '국가대표 일정';
  if (p.status === '프로' && s.schedule.some((g) => g.d === d && (g.h === p.teamId || g.a === p.teamId))) return '경기';
  if (p.status === '프로' && s.post && !s.post.champion && md >= '10-01' && md < '11-01' && s.post.seeds.includes(p.teamId ?? '')) return '포스트시즌';
  if (p.status === '해외' && md >= '03-20' && md <= '10-30' && weekday(d) !== 1) return '경기';
  if ((s.plans ?? []).some((x) => x.d === d)) return '다른 활동';
  if (s.ads.some((a) => a.status === '진행' && a.shoots?.includes(d) && a.playerId === p.id)) return '광고 촬영';
  return null;
}
/** from 뒤로 처음 비는 날. 60일 안에 없으면 null */
export function freeDay(s: GameState, p: Player, from: string): string | null {
  for (let i = 0; i < 60; i++) { const d = addDays(from, i); if (!clash(s, p, d)) return d; }
  return null;
}

/* ---------- 언론·팬 활동 ---------- */
export const FANS: Record<FanKind, { cost: number; fame: number; rep: number; trust: number; desc: string }> = {
  '언론 인터뷰': { cost: 0, fame: 1, rep: 0.1, trust: 0, desc: '시즌과 목표를 이야기합니다' },
  '영상 콘텐츠': { cost: 60, fame: 2, rep: 0.1, trust: 0.5, desc: '훈련과 일상을 담은 영상을 올립니다' },
  '팬 사인회': { cost: 80, fame: 2, rep: 0.2, trust: 0.5, desc: '팬 200명에게 사인을 해 줍니다' },
  '팬 미팅': { cost: 150, fame: 3, rep: 0.2, trust: 1, desc: '팬과 만나 이야기하는 자리입니다' },
  '사회공헌 활동': { cost: 100, fame: 1, rep: 0.6, trust: 1, desc: '유소년 야구 교실을 엽니다' },
  '자선 행사': { cost: 220, fame: 2, rep: 0.9, trust: 1.5, desc: '수익금을 모두 기부합니다' },
};
export const FAN_KINDS = Object.keys(FANS) as FanKind[];
/** 한 선수가 다시 활동하기까지 걸리는 날 */
export const FAN_GAP = 45;
export function fanBlock(s: GameState, p: Player): string | null {
  if (onDuty(s, p)) return '군 복무 중';
  if (p.agencyId !== 'me' || (p.status !== '프로' && p.status !== '해외')) return '프로 선수만 가능';
  if (s.plans?.some((x) => x.pid === p.id)) return '예정된 활동 있음';
  if (p.fanAt && diffDays(p.fanAt, s.date) < FAN_GAP) return `${fmtShort(addDays(p.fanAt, FAN_GAP))}부터`;
  return s.agency.ap < 1 ? '활동력 부족' : null;
}
export function planFan(s: GameState, pid: string, k: FanKind, d: string): Result {
  const p = s.players[pid], F = FANS[k], why = p ? fanBlock(s, p) : '선수를 찾을 수 없습니다.';
  if (why) return no(why);
  if (d <= s.date) return no('지난 날짜입니다.');
  const c = clash(s, p, d); if (c) return no(`${fmtShort(d)}에는 ${josa(c, '이/가')} 있습니다.`);
  if (!canPay(s, F.cost)) return no(`자금이 ${won(F.cost - s.agency.cash)} 부족합니다.`);
  const id = nextId(s, 'pl');
  s.agency.ap--;
  if (F.cost) post(s, `plan:${id}`, '행사·후원', -F.cost, `${p.name} ${k}`, p.id);
  (s.plans ??= []).push({ id, pid, k, d });
  return { ok: true, msg: `${fmtShort(d)}에 ${p.name}의 ${josa(k, '을/를')} 잡았습니다.` };
}
const refund = (s: GameState, x: { id: string; k: FanKind }, name: string) => { const c = FANS[x.k].cost; if (c) post(s, `planx:${x.id}`, '행사·후원', c, `${name} ${x.k} 취소 환불`); };
/** 선수가 회사를 떠나면 잡아 둔 활동을 취소하고 비용을 돌려받는다 */
export function dropPlans(s: GameState, p: Player) {
  if (!s.plans?.some((x) => x.pid === p.id)) return;
  for (const x of s.plans) if (x.pid === p.id) refund(s, x, p.name);
  s.plans = s.plans.filter((x) => x.pid !== p.id);
}
/** 매일: 그날의 활동을 마치거나, 갑자기 못 하게 되면 비용을 돌려받는다 */
export function dailyFans(s: GameState) {
  if (!s.plans?.length) return;
  const today = s.plans.filter((x) => x.d <= s.date);
  if (!today.length) return;
  s.plans = s.plans.filter((x) => x.d > s.date);
  for (const x of today) {
    const p = s.players[x.pid], F = FANS[x.k];
    if (!p || p.agencyId !== 'me' || (p.injury && p.injury.until >= s.date) || (p.status !== '프로' && p.status !== '해외') || onDuty(s, p) || cupBusy(s, p, s.date)) {
      refund(s, x, p?.name ?? '선수');
      continue;
    }
    // 말수가 적은 선수는 인터뷰를, 밝은 선수는 팬을 만나는 일을 좋아한다
    const like = x.k === '언론 인터뷰' ? (p.personality === '신중' || p.personality === '다혈질' ? -1 : p.personality === '야심' ? 1 : 0) : p.personality === '낙천' || p.personality === '의리' ? 0.5 : 0;
    p.fanAt = s.date; p.fame = Math.min(100, p.fame + Math.max(1, Math.round(F.fame * (1 - p.fame / 160))));
    addTrust(p, F.trust + like); addSat(p, 'career', 1); addReputation(s, F.rep);
    addNews(s, '선수', `${p.name}, ${x.k} 진행`, x.k === '자선 행사' ? '행사 수익금은 모두 기부했다.' : x.k === '사회공헌 활동' ? '어린 선수들과 함께 뛰며 응원했다.' : `${josa(p.name, '이/가')} 팬들에게 감사 인사를 전했다.`, { playerId: p.id, ev: 'fan_signing' });
  }
}

/* ---------- 개인 브랜드 ---------- */
export const BRANDS: Record<BrandKind, { need: number; cost: number; size: number; desc: string }> = {
  '사인 유니폼': { need: 35, cost: 120, size: 0.6, desc: '한정 수량을 다달이 판매합니다' },
  '응원 굿즈': { need: 42, cost: 200, size: 0.85, desc: '열쇠고리, 수건, 모자를 만듭니다' },
  '의류 협업': { need: 52, cost: 350, size: 1.15, desc: '가상 의류 회사와 함께 옷을 냅니다' },
  '시그니처 장비': { need: 60, cost: 500, size: 1.5, desc: '선수의 이름을 딴 글러브와 배트입니다' },
};
export const BRAND_KINDS = Object.keys(BRANDS) as BrandKind[];
/** 한 달 판매로 선수에게 가는 돈의 예상 */
export const brandPay = (p: Player, k: BrandKind) => tidy(14 * Math.exp(p.fame * 0.05) * BRANDS[k].size);
export function brandBlock(s: GameState, p: Player, k: BrandKind): string | null {
  if (onDuty(s, p)) return '군 복무 중';
  if (p.agencyId !== 'me' || (p.status !== '프로' && p.status !== '해외')) return '프로 선수만 가능';
  if (p.brand) return '이미 판매 중';
  if (p.fame < BRANDS[k].need) return `인지도 ${BRANDS[k].need} 필요`;
  return canPay(s, BRANDS[k].cost) ? null : '자금 부족';
}
export function openBrand(s: GameState, pid: string, k: BrandKind): Result {
  const p = s.players[pid], B = BRANDS[k], why = p ? brandBlock(s, p, k) : '선수를 찾을 수 없습니다.';
  if (why) return no(why);
  post(s, `brand0:${nextId(s, 'b')}`, '행사·후원', -B.cost, `${p.name} ${k} 제작비`, p.id);
  p.brand = { k, from: s.date, end: addYears(s.date, 1), next: addMonth(s.date), earned: 0, fee: 0 };
  addTrust(p, 1.5); addSat(p, 'career', 2);
  addNews(s, '계약', `${p.name}, ${k} 출시`, `${josa(s.agency.name, '이/가')} 기획한 개인 브랜드 상품이다. 1년 동안 판매한다.`, { playerId: p.id, ev: 'merchandise_meeting' });
  return { ok: true, msg: `${josa(k, '을/를')} 출시했습니다. 매달 판매 수수료가 들어옵니다.` };
}
/** 매일: 한 달에 한 번 판매 대금을 나눈다 */
export function dailyBrands(s: GameState) {
  for (const p of Object.values(s.players)) {
    const b = p.brand; if (!b) continue;
    if (p.agencyId !== 'me' || p.status === '은퇴') { delete p.brand; continue; }
    if (b.next <= s.date) {
      const hot = p.awards.some((a) => a.startsWith(`${s.year}`) || a.startsWith(`${s.year - 1} `)) ? 1.15 : 1;
      const v = Math.round(brandPay(p, b.k) * hot * (0.8 + hash01(p.id + b.next) * 0.4)), fee = feeOf(v, adFeeOf(p.agent));
      if (post(s, `brand:${p.id}:${b.next}`, '광고 수수료', fee, `${p.name} ${b.k} 판매 수수료`, p.id) || !fee) { b.earned += v - fee; b.fee += fee; }
      b.next = addMonth(b.next);
    }
    if (b.end <= s.date) {
      addNews(s, '계약', `${p.name}, ${b.k} 판매 종료`, `1년 동안 선수가 ${won(b.earned)}을 벌었다.`, { playerId: p.id });
      delete p.brand;
    }
  }
}
