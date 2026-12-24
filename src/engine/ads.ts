/**
 * 광고·스폰서 계약. 제안은 알림함으로 오고, 승인해야만 계약이 생긴다.
 * 선수 수입은 계약서에만 기록하고, 회사 장부에는 수수료만 회차마다 한 번 들어간다.
 */
import type { AdContract, AdCond, GameState, InboxItem, Player } from './types';
import { addDays, addNews, addReputation, addTrust, chance, clamp, clients, fmtShort, josa, nextId, pick, range, teamSkill, tidy, won } from './util';
import { feeOf, post } from './finance';
import { AD_STD, adFeeOf } from './agentTerms';
import { effect } from './founding';
import type { Result } from './recruiting';
import { addDealSat } from './relations';

export const AD_FEE = AD_STD;
export type AdField = '스포츠용품' | '의류' | '자동차' | '전자제품' | '금융 서비스' | '통신' | '식품 및 음료' | '생활용품' | '의료 및 건강관리';
/** 업종별 계약 규모. 모두 가상 기업이다 */
export const FIELDS: Record<AdField, { size: number; need: number; types: string[] }> = {
  스포츠용품: { size: 0.8, need: 0, types: ['용품 후원', '시그니처 용품 모델'] }, 의류: { size: 0.9, need: 0, types: ['화보 모델', '의류 후원'] },
  자동차: { size: 1.35, need: 45, types: ['브랜드 홍보대사', 'TV 광고 모델'] }, 전자제품: { size: 1.25, need: 40, types: ['TV 광고 모델', '온라인 광고 모델'] },
  '금융 서비스': { size: 1.2, need: 35, types: ['TV 광고 모델', '브랜드 홍보대사'] }, 통신: { size: 1.2, need: 38, types: ['TV 광고 모델', '온라인 광고 모델'] },
  '식품 및 음료': { size: 1, need: 0, types: ['제품 모델', '온라인 광고 모델'] }, 생활용품: { size: 0.85, need: 0, types: ['제품 모델', '지면 광고 모델'] },
  '의료 및 건강관리': { size: 0.75, need: 0, types: ['지역 홍보대사', '건강 캠페인 모델'] },
};
export const COMPANIES: { name: string; field: AdField; color: string }[] = [
  { name: '비상 스포츠', field: '스포츠용품', color: '#b3352f' }, { name: '라온 글러브', field: '스포츠용품', color: '#8a5a22' }, { name: '굿핏 의류', field: '의류', color: '#2b3a55' }, { name: '모드온', field: '의류', color: '#7a3f8f' },
  { name: '가온 모터스', field: '자동차', color: '#1c4f86' }, { name: '바로 렌터카', field: '자동차', color: '#c25a1b' }, { name: '새론 전자', field: '전자제품', color: '#17686f' }, { name: '빛날 가전', field: '전자제품', color: '#3f51a3' },
  { name: '한결 은행', field: '금융 서비스', color: '#1f6b4a' }, { name: '모아 카드', field: '금융 서비스', color: '#a3203f' }, { name: '든든 보험', field: '금융 서비스', color: '#2e5f9e' }, { name: '온누리 통신', field: '통신', color: '#5a3fa0' }, { name: '이음 텔레콤', field: '통신', color: '#0f7a8a' },
  { name: '새참 식품', field: '식품 및 음료', color: '#9a4a12' }, { name: '푸른 음료', field: '식품 및 음료', color: '#1c7bb0' }, { name: '정성 치킨', field: '식품 및 음료', color: '#b8791a' }, { name: '산들 생활건강', field: '생활용품', color: '#4d7d2b' }, { name: '포근 홈', field: '생활용품', color: '#8c5b6e' },
  { name: '튼튼 정형외과', field: '의료 및 건강관리', color: '#25736b' }, { name: '하루 건강검진센터', field: '의료 및 건강관리', color: '#3c6f94' },
];
export const companyOf = (name: string) => COMPANIES.find((c) => c.name === name);

export const COND: Record<AdCond, string> = {
  club: '지급일에 소속 구단이 있어야 합니다.', first: '지급일에 1군 선수이거나 부상 치료 중이어야 합니다. 2군이면 그 회차는 절반만 받습니다.', award: '계약 기간에 리그 개인상을 받으면 총액의 20%를 더 받습니다.',
};
/** 광고주가 보는 인기: 인지도에 최근 수상과 국가대표 경력, 회사 평판을 더한다 */
export function adPull(s: GameState, p: Player): number {
  const now = p.awards.filter((a) => Number(a.slice(0, 4)) >= s.year - 2);
  const nat = now.filter((a) => a.endsWith('국가대표')).length;
  return clamp(p.fame + Math.min(9, (now.length - nat) * 2.5) + Math.min(4, nat * 1.5) + s.agency.reputation * 0.04, 0, 100);
}
export const adsOf = (s: GameState, pid: string) => s.ads.filter((a) => a.playerId === pid);
export const liveAds = (s: GameState, pid: string) => s.ads.filter((a) => a.playerId === pid && a.status === '진행');
export const MAX_ADS = 2;

/** 새 광고 제안. 조건에 맞는 기업이 없으면 false */
export function offerAd(s: GameState, p: Player): boolean {
  const pull = adPull(s, p), live = liveAds(s, p.id);
  if (live.length >= MAX_ADS || (p.status !== '프로' && p.status !== '해외') || s.inbox.some((i) => i.type === 'sponsor' && i.playerId === p.id)) return false;
  const busy = new Set(live.map((a) => companyOf(a.name)?.field));
  const list = COMPANIES.filter((c) => !busy.has(c.field) && pull >= FIELDS[c.field].need);
  if (!list.length) return false;
  const c = pick(s, list), f = FIELDS[c.field], months = pull >= 45 && chance(s, 0.25) ? 24 : chance(s, 0.6) ? 12 : 6;
  const total = Math.max(60, tidy(38 * Math.exp(pull * 0.063) * f.size * (months === 24 ? 1.75 : months === 12 ? 1 : 0.65) * range(s, 0.8, 1.25) * (1 + teamSkill(s) / 250) * effect.sponsorPay(s)));
  const pays = total < 1000 ? 1 : months / 3, cond: AdCond = pays > 1 && chance(s, 0.4) ? 'first' : chance(s, 0.35) ? 'award' : 'club';
  const it: InboxItem = {
    id: nextId(s, 'i'), type: 'sponsor', blocking: false, date: s.date, expires: addDays(s.date, 45), playerId: p.id, amount: total, title: `${c.name}, ${p.name} 광고 제안`, body: '',
    data: { brand: c.name, kind: pick(s, f.types), months, pays, cond },
    options: [{ id: 'accept', label: '계약 승인', primary: true }, { id: 'nego', label: '조건 협상' }, { id: 'decline', label: '거절' }],
  };
  describe(s, it);
  s.inbox.unshift(it);
  return true;
}
const describe = (s: GameState, it: InboxItem) => { const fee = feeOf(it.amount!, adFeeOf(s.players[it.playerId!]?.agent ?? null)); it.body = `${it.data!.kind}, ${it.data!.months}개월, 총액 ${won(it.amount!)}. 선수 몫 ${won(it.amount! - fee)}, 에이전시 수수료 ${won(fee)}.`; };
export const payPlan = (pays: number) => (pays === 1 ? '계약일에 한 번' : `계약일부터 3개월마다 ${pays}번`);

/** 매달 1일: 인기에 맞춰 제안이 들어온다 */
export function monthlyAds(s: GameState) {
  for (const p of clients(s)) if (chance(s, clamp((adPull(s, p) - 12) / 380 + teamSkill(s) / 800 + effect.sponsor(s) / 3, 0, 0.35))) offerAd(s, p);
}

export function resolveAd(s: GameState, it: InboxItem, opt: string, done: (m: string) => Result): Result {
  const p = s.players[it.playerId!], d = it.data!;
  if (opt === 'decline') return done('광고 제안을 거절했습니다.');
  if (opt === 'nego') {
    it.options = it.options.filter((o) => o.id !== 'nego');
    const r = chance(s, clamp(0.5 + effect.sponsor(s) + teamSkill(s) / 500 + s.agency.reputation / 500, 0.3, 0.85));
    if (r) { it.amount = tidy(it.amount! * range(s, 1.1, 1.22)); describe(s, it); it.title = `${d.brand}, ${p.name} 광고 수정안`; return { ok: true, msg: `${josa(String(d.brand), '이/가')} 총액을 ${won(it.amount!)}으로 올렸습니다. 승인하면 계약됩니다.` }; }
    if (chance(s, 0.3)) return done(`${josa(String(d.brand), '이/가')} 제안을 거둬들였습니다.`);
    return { ok: true, msg: `${josa(String(d.brand), '은/는')} 처음 조건이 최선이라고 답했습니다. 제안은 그대로 유효합니다.` };
  }
  const live = liveAds(s, p.id);
  if (live.length >= MAX_ADS) return { ok: false, msg: `한 선수는 광고를 ${MAX_ADS}건까지만 진행할 수 있습니다.` };
  const months = Number(d.months), pays = Number(d.pays);
  const a: AdContract = {
    id: nextId(s, 'ad'), playerId: p.id, name: String(d.brand), kind: String(d.kind), start: s.date, end: monthsLater(s.date, months), total: it.amount!, feePct: adFeeOf(p.agent), pays, paid: 0, next: s.date,
    cond: d.cond as AdCond, status: '진행', earned: 0, fee: 0,
  };
  s.ads.push(a);
  addTrust(p, 2); addDealSat(p, 4); addReputation(s, 0.3);
  p.fame = Math.min(100, p.fame + 1);
  addNews(s, '계약', `${p.name}, ${a.name} 광고 계약`, `${a.kind}, ${months}개월. ${josa(s.agency.name, '이/가')} 계약을 주선했다.`, { playerId: p.id });
  payOne(s, a, p);
  return done(`광고 계약을 승인했습니다. 첫 지급분의 수수료 ${won(a.fee)}이 입금됐습니다.`);
}
function monthsLater(d: string, n: number) {
  const [y, m, day] = d.split('-').map(Number), last = new Date(Date.UTC(y, m - 1 + n + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m - 1 + n, Math.min(day, last))).toISOString().slice(0, 10);
}
function pay(s: GameState, a: AdContract, p: Player, key: string, amount: number, fee: number, memo: string) {
  if (!post(s, `ad:${a.id}:${key}`, '광고 수수료', fee, `${p.name}, ${a.name} 광고 ${memo}`, p.id) && fee > 0) return;
  a.fee += fee; a.earned += amount - fee;
}
function payOne(s: GameState, a: AdContract, p: Player) {
  const k = a.paid + 1, cut = (v: number, i: number) => Math.floor((v * i) / a.pays), share = p.status !== '프로' && p.status !== '해외' ? 0 : a.cond === 'first' && p.status === '프로' && p.squad === '2군' && !p.injury ? 0.5 : 1;
  const gross = Math.floor((cut(a.total, k) - cut(a.total, k - 1)) * share);
  a.paid = k; a.next = monthsLater(a.start, k * 3);
  if (gross) pay(s, a, p, `${k}`, gross, feeOf(gross, a.feePct), `수수료 ${a.feePct}% (${k}/${a.pays}회)`);
}
/** 매일: 지급일, 수상 보너스, 계약 종료 */
export function dailyAds(s: GameState) {
  for (const a of s.ads) {
    if (a.status !== '진행') continue;
    const p = s.players[a.playerId];
    if (!p || p.agencyId !== 'me') { a.status = p?.status === '은퇴' ? '종료' : '해지'; continue; }
    if (a.paid < a.pays && a.next <= s.date) payOne(s, a, p);
    if (a.cond === 'award' && !a.bonus && s.date.endsWith('-11-02') && p.awards.some((x) => x.startsWith(`${s.year} `) && !x.endsWith('국가대표'))) {
      a.bonus = true;
      const v = Math.round(a.total * 0.2); pay(s, a, p, 'bonus', v, feeOf(v, a.feePct), '수상 보너스 수수료');
    }
    if (s.date >= a.end) a.status = '종료';
  }
  if (s.date.endsWith('-01-01')) s.ads = s.ads.filter((a) => a.status === '진행' || Number(a.end.slice(0, 4)) >= s.year - 5);
}
export const adNext = (a: AdContract) => (a.status !== '진행' ? a.status : a.paid >= a.pays ? '지급 완료' : `${fmtShort(a.next)} ${a.paid + 1}회차`);
