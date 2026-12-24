/**
 * 광고·스폰서 계약. 제안은 알림함으로 오고, 승인해야만 계약이 생긴다.
 * 선수 수입은 계약서에만 기록하고, 회사 장부에는 수수료만 회차마다 한 번 들어간다.
 */
import { adCase } from './cases';
import type { AdContract, AdCond, GameState, InboxItem, Player } from './types';
import { addDays, addNews, addReputation, addTrust, chance, clamp, clients, fmtShort, hash01, josa, nextId, pick, range, teamSkill, tidy, won } from './util';
import { feeOf, post } from './finance';
import { AD_STD } from './data/config';
import { adFeeOf } from './agentTerms';
import { effect } from './founding';
import type { Result } from './recruiting';
import { addDealSat } from './relations';
import { freeDay } from './brand';

export const AD_FEE = AD_STD;
export type AdField = '스포츠용품' | '의류' | '자동차' | '전자제품' | '금융 서비스' | '통신' | '식품 및 음료' | '생활용품' | '의료 및 건강관리' | '방송 및 미디어' | '공익 캠페인';
/** 업종별 계약 규모. 모두 가상 기업이다 */
export const FIELDS: Record<AdField, { size: number; need: number; types: string[] }> = {
  스포츠용품: { size: 0.8, need: 0, types: ['용품 후원', '시그니처 용품 모델'] }, 의류: { size: 0.9, need: 0, types: ['화보 모델', '의류 후원'] },
  자동차: { size: 1.35, need: 45, types: ['브랜드 홍보대사', 'TV 광고 모델'] }, 전자제품: { size: 1.25, need: 40, types: ['TV 광고 모델', '온라인 광고 모델'] },
  '금융 서비스': { size: 1.2, need: 35, types: ['TV 광고 모델', '브랜드 홍보대사'] }, 통신: { size: 1.2, need: 38, types: ['TV 광고 모델', '온라인 광고 모델'] },
  '식품 및 음료': { size: 1, need: 0, types: ['제품 모델', '온라인 광고 모델'] }, 생활용품: { size: 0.85, need: 0, types: ['제품 모델', '지면 광고 모델'] },
  '의료 및 건강관리': { size: 0.75, need: 0, types: ['지역 홍보대사', '건강 캠페인 모델'] },
  '방송 및 미디어': { size: 0.95, need: 25, types: ['예능 고정 출연', '야구 프로그램 진행', '다큐멘터리 출연'] }, '공익 캠페인': { size: 0.45, need: 0, types: ['유소년 야구 홍보대사', '교통안전 홍보대사', '환경 보호 홍보대사'] },
};
export const COMPANIES: { name: string; field: AdField; color: string }[] = [
  { name: '비상 스포츠', field: '스포츠용품', color: '#b3352f' }, { name: '라온 글러브', field: '스포츠용품', color: '#8a5a22' }, { name: '굿핏 의류', field: '의류', color: '#2b3a55' }, { name: '모드온', field: '의류', color: '#7a3f8f' },
  { name: '가온 모터스', field: '자동차', color: '#1c4f86' }, { name: '바로 렌터카', field: '자동차', color: '#c25a1b' }, { name: '새론 전자', field: '전자제품', color: '#17686f' }, { name: '빛날 가전', field: '전자제품', color: '#3f51a3' },
  { name: '한결 은행', field: '금융 서비스', color: '#1f6b4a' }, { name: '모아 카드', field: '금융 서비스', color: '#a3203f' }, { name: '든든 보험', field: '금융 서비스', color: '#2e5f9e' }, { name: '온누리 통신', field: '통신', color: '#5a3fa0' }, { name: '이음 텔레콤', field: '통신', color: '#0f7a8a' },
  { name: '새참 식품', field: '식품 및 음료', color: '#9a4a12' }, { name: '푸른 음료', field: '식품 및 음료', color: '#1c7bb0' }, { name: '정성 치킨', field: '식품 및 음료', color: '#b8791a' }, { name: '산들 생활건강', field: '생활용품', color: '#4d7d2b' }, { name: '포근 홈', field: '생활용품', color: '#8c5b6e' },
  { name: '튼튼 정형외과', field: '의료 및 건강관리', color: '#25736b' }, { name: '하루 건강검진센터', field: '의료 및 건강관리', color: '#3c6f94' },
  { name: '달리자 슈즈', field: '의류', color: '#c24a2c' }, { name: '채널 온누리', field: '방송 및 미디어', color: '#6b2f86' }, { name: '스튜디오 구장', field: '방송 및 미디어', color: '#334a7d' }, { name: '푸른나무 재단', field: '공익 캠페인', color: '#2f7a4d' }, { name: '안전한 길 재단', field: '공익 캠페인', color: '#b06a14' },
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
  if (live.length >= MAX_ADS || live.some((a) => a.only) || (p.status !== '프로' && p.status !== '해외') || s.inbox.some((i) => i.type === 'sponsor' && i.playerId === p.id)) return false;
  const busy = new Set(live.map((a) => companyOf(a.name)?.field));
  const list = COMPANIES.filter((c) => !busy.has(c.field) && pull >= FIELDS[c.field].need);
  if (!list.length) return false;
  const c = pick(s, list), f = FIELDS[c.field], months = pull >= 45 && chance(s, 0.25) ? 24 : chance(s, 0.6) ? 12 : 6;
  const total = Math.max(60, tidy(38 * Math.exp(pull * 0.063) * f.size * (months === 24 ? 1.75 : months === 12 ? 1 : 0.65) * range(s, 0.8, 1.25) * (1 + teamSkill(s) / 250) * effect.sponsorPay(s)));
  const pays = total < 1000 ? 1 : months / 3, cond: AdCond = pays > 1 && chance(s, 0.4) ? 'first' : chance(s, 0.35) ? 'award' : 'club';
  // 나머지 조건은 제안 번호로 정한다. 독점 계약은 금액이 크지만 다른 광고를 함께 할 수 없다
  const id = nextId(s, 'i'), h = (k: string) => hash01(`${s.id}${id}${k}`), only = !live.length && pull >= 30 && h('only') < 0.22;
  const amount = only ? tidy(total * 1.35) : total, up = pays > 1 ? tidy(amount * (0.12 + h('up') * 0.2)) : 0, shoots = c.field === '공익 캠페인' ? 1 : months === 24 ? 4 : months === 12 ? 2 + Number(h('shoot') < 0.4) : 1;
  const it: InboxItem = {
    id, type: 'sponsor', blocking: false, date: s.date, expires: addDays(s.date, 45), playerId: p.id, amount, title: `${c.name}, ${p.name} 광고 제안`, body: '',
    data: { brand: c.name, kind: pick(s, f.types), months, pays, cond, up, shoots, only: Number(only), quit: pays > 1 && h('quit') < 0.5 ? 'back' : '' },
    options: [{ id: 'accept', label: '계약 승인', primary: true }, { id: 'nego', label: '금액 올리기' }, ...(shoots > 1 || only ? [{ id: 'ease', label: '촬영·독점 줄이기' }] : []), { id: 'decline', label: '거절' }],
  };
  describe(s, it);
  s.inbox.unshift(it);
  return true;
}
const describe = (s: GameState, it: InboxItem) => { const fee = feeOf(it.amount!, adFeeOf(s.players[it.playerId!]?.agent ?? null)); it.body = `${it.data!.kind}, ${it.data!.months}개월, 총액 ${won(it.amount!)}. 선수 몫 ${won(it.amount! - fee)}, 에이전시 수수료 ${won(fee)}.`; };
/** 제안서의 세부 조건 */
export function adTerms(d: Record<string, number | string>): string {
  if (d.shoots === undefined) return '';
  return `${Number(d.up) ? `계약금 ${won(Number(d.up))} 포함. ` : ''}촬영 ${d.shoots}회. ${Number(d.only) ? '독점 계약이라 끝날 때까지 다른 광고를 할 수 없습니다. ' : ''}${d.quit === 'back' ? '중도 해지하면 남은 금액의 10%를 선수가 부담합니다.' : '중도 해지 위약금은 없습니다.'}`;
}
export const payPlan = (pays: number) => (pays === 1 ? '계약일에 한 번' : `계약일부터 3개월마다 ${pays}번`);

/** 매달 1일: 인기에 맞춰 제안이 들어온다 */
export function monthlyAds(s: GameState) {
  for (const p of clients(s)) if (chance(s, clamp((adPull(s, p) - 12) / 380 + teamSkill(s) / 800 + effect.sponsor(s) / 3, 0, 0.35))) offerAd(s, p);
}

export function resolveAd(s: GameState, it: InboxItem, opt: string, done: (m: string) => Result): Result {
  const p = s.players[it.playerId!], d = it.data!;
  if (opt === 'decline') return done('광고 제안을 거절했습니다.');
  if (opt === 'nego' || opt === 'ease') {
    it.options = it.options.filter((o) => o.id !== 'nego' && o.id !== 'ease');
    const r = chance(s, clamp(0.5 + effect.sponsor(s) + teamSkill(s) / 500 + s.agency.reputation / 500, 0.3, 0.85));
    if (r && opt === 'ease') {
      if (Number(d.only)) { d.only = 0; it.amount = tidy(it.amount! * 0.85); }
      d.shoots = Math.max(1, Number(d.shoots) - 1); describe(s, it); it.title = `${d.brand}, ${p.name} 광고 수정안`;
      return { ok: true, msg: `${josa(String(d.brand), '이/가')} 촬영을 ${d.shoots}회로 줄이고 독점 조건을 뺐습니다. 승인하면 계약됩니다.` };
    }
    if (r) { it.amount = tidy(it.amount! * range(s, 1.1, 1.22)); describe(s, it); it.title = `${d.brand}, ${p.name} 광고 수정안`; return { ok: true, msg: `${josa(String(d.brand), '이/가')} 총액을 ${won(it.amount!)}으로 올렸습니다. 승인하면 계약됩니다.` }; }
    if (chance(s, 0.3)) return done(`${josa(String(d.brand), '이/가')} 제안을 거둬들였습니다.`);
    return { ok: true, msg: `${josa(String(d.brand), '은/는')} 처음 조건이 최선이라고 답했습니다. 제안은 그대로 유효합니다.` };
  }
  const live = liveAds(s, p.id);
  if (live.length >= MAX_ADS) return { ok: false, msg: `한 선수는 광고를 ${MAX_ADS}건까지만 진행할 수 있습니다.` };
  if (live.some((a) => a.only) || (Number(d.only) && live.length)) return { ok: false, msg: '독점 계약은 다른 광고와 함께 할 수 없습니다. 먼저 진행 중인 광고가 끝나야 합니다.' };
  const months = Number(d.months), pays = Number(d.pays);
  const a: AdContract = {
    id: nextId(s, 'ad'), playerId: p.id, name: String(d.brand), kind: String(d.kind), start: s.date, end: monthsLater(s.date, months), total: it.amount!, feePct: adFeeOf(p.agent), pays, paid: 0, next: s.date,
    cond: d.cond as AdCond, status: '진행', earned: 0, fee: 0, ...(Number(d.up) ? { up: Number(d.up) } : {}), ...(Number(d.only) ? { only: true as const } : {}), ...(d.quit === 'back' ? { quit: 'back' as const } : {}),
  };
  // 촬영일은 경기와 다른 일정이 없는 날로 잡는다
  a.shoots = [];
  for (let i = 0; i < Number(d.shoots ?? 0); i++) { const day = freeDay(s, p, addDays(s.date, 10 + i * Math.floor((months * 28) / Number(d.shoots)))); if (day && !a.shoots.includes(day)) a.shoots.push(day); }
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
  const base = a.total - (a.up ?? 0), gross = Math.floor((cut(base, k) - cut(base, k - 1) + (k === 1 ? a.up ?? 0 : 0)) * share);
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
    if (a.shoots?.includes(s.date)) {
      // 다친 선수의 촬영은 뒤로 미룬다. 시즌 중 촬영은 조금 피곤하다
      if (p.injury) { adCase(s, p, a); const day = freeDay(s, p, addDays(p.injury.until, 7)); a.shoots = a.shoots.map((x) => (x === s.date && day && !a.shoots!.includes(day) ? day : x)); }
      else if (s.date.slice(5) > '03-25' && s.date.slice(5) < '10-05') p.form = Math.round(clamp(p.form - 0.4, -5, 5) * 10) / 10;
    }
    if (a.cond === 'award' && !a.bonus && s.date.endsWith('-11-02') && p.awards.some((x) => x.startsWith(`${s.year} `) && !x.endsWith('국가대표'))) {
      a.bonus = true;
      const v = Math.round(a.total * 0.2); pay(s, a, p, 'bonus', v, feeOf(v, a.feePct), '수상 보너스 수수료');
    }
    if (s.date >= a.end) a.status = '종료';
  }
  if (s.date.endsWith('-01-01')) s.ads = s.ads.filter((a) => a.status === '진행' || Number(a.end.slice(0, 4)) >= s.year - 5);
}
/** 선수의 뜻에 따라 광고를 중간에 끝낸다. 이미 받은 수수료는 그대로 두고, 위약금은 선수의 수입에서 뺀다 */
export function quitAd(s: GameState, id: string): Result {
  const a = s.ads.find((x) => x.id === id), p = a && s.players[a.playerId];
  if (!a || !p || a.status !== '진행' || p.agencyId !== 'me') return { ok: false, msg: '진행 중인 광고가 아닙니다.' };
  const left = quitCost(a);
  a.status = '해지'; a.earned -= left; addDealSat(p, -3); addTrust(p, left ? -1.5 : -0.5); addReputation(s, -0.3);
  addNews(s, '계약', `${p.name}, ${a.name} 광고 계약 해지`, left ? `위약금 ${won(left)}은 계약서에 따라 선수가 부담했다.` : '위약금 없이 합의로 끝났다.', { playerId: p.id });
  return { ok: true, msg: '광고 계약을 해지했습니다.' };
}
export const quitCost = (a: AdContract) => (a.quit === 'back' ? Math.round((a.total - (a.up ?? 0)) * (1 - a.paid / a.pays) * 0.1) : 0);
export const adNext = (a: AdContract) => (a.status !== '진행' ? a.status : a.paid >= a.pays ? '지급 완료' : `${fmtShort(a.next)} ${a.paid + 1}회차`);
