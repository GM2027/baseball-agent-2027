/**
 * 광고·스폰서 계약. 제안은 알림함으로 오고, 승인해야만 계약이 생긴다.
 * 선수 수입은 계약서에만 기록하고, 회사 장부에는 수수료만 회차마다 한 번 들어간다.
 */
import { adCase } from './cases';
import type { AdContract, AdCond, GameState, InboxItem, Player } from './types';
import { addDays, addNews, addReputation, addTrust, chance, clamp, clients, fmtShort, hash01, josa, nextId, pick, range, rnd, teamSkill, tidy, won } from './util';
import { feeOf, post } from './finance';
import { AD_STD } from './data/config';
import { COMPANIES, companyOf, needOf, payOf, SPONSORS, type AdField, type Company } from './data/brands';
import { adFeeOf } from './agentTerms';
import { effect } from './founding';
import type { Result } from './recruiting';
import { addDealSat } from './relations';
import { freeDay } from './brand';
import { gain, levelOf, originOf } from './skill';

export const AD_FEE = AD_STD;
/** 업종별 계약 규모와 활동 */
export const FIELDS: Record<AdField, { size: number; types: string[] }> = {
  스포츠용품: { size: 0.85, types: ['용품 후원', '시그니처 용품 모델'] }, 의류: { size: 0.92, types: ['화보 모델', '의류 후원'] },
  자동차: { size: 1.15, types: ['브랜드 홍보대사', 'TV 광고 모델'] }, 전자제품: { size: 1.1, types: ['TV 광고 모델', '온라인 광고 모델'] },
  '금융 서비스': { size: 1.1, types: ['TV 광고 모델', '브랜드 홍보대사'] }, 통신: { size: 1.08, types: ['TV 광고 모델', '온라인 광고 모델'] },
  '식품 및 음료': { size: 1, types: ['제품 모델', '온라인 광고 모델'] }, 생활용품: { size: 0.9, types: ['제품 모델', '지면 광고 모델'] },
  '의료 및 건강관리': { size: 0.8, types: ['지역 홍보대사', '건강 캠페인 모델'] },
  '방송 및 미디어': { size: 0.95, types: ['예능 고정 출연', '야구 프로그램 진행', '다큐멘터리 출연'] }, '공익 캠페인': { size: 0.5, types: ['유소년 야구 홍보대사', '교통안전 홍보대사', '환경 보호 홍보대사'] },
  게임: { size: 1.02, types: ['게임 홍보 모델', '온라인 광고 모델'] }, 'IT 서비스': { size: 1, types: ['온라인 광고 모델', '브랜드 홍보대사'] },
  '항공 및 여행': { size: 1.1, types: ['브랜드 홍보대사', '여행 캠페인 모델'] }, '건설 및 에너지': { size: 1, types: ['브랜드 홍보대사', '지면 광고 모델'] }, 물류: { size: 0.95, types: ['온라인 광고 모델', '지면 광고 모델'] },
};
export { COMPANIES, companyOf };

export const COND: Record<AdCond, string> = {
  club: '지급일에 소속 구단이 있어야 합니다.', first: '지급일에 1군 선수이거나 부상 치료 중이어야 합니다. 2군이면 그 회차는 절반만 받습니다.', award: '계약 기간에 리그 개인상을 받으면 총액의 20%를 더 받습니다.',
};
/** 광고주가 보는 인기: 인지도에 최근 수상과 국가대표 경력, 회사 평판을 더한다 */
export function adPull(s: GameState, p: Player): number {
  const now = p.awards.filter((a) => Number(a.slice(0, 4)) >= s.year - 2);
  const nat = now.filter((a) => a.endsWith('국가대표')).length;
  const cup = Math.max(0, ...(p.intl ?? []).filter((c) => c.y >= s.year - 1).map((c) => (c.mvp ? 5 : c.top ? 2.5 : 0)));
  return clamp(p.fame + cup + Math.min(9, (now.length - nat) * 2.5) + Math.min(4, nat * 1.5) + s.agency.reputation * 0.04, 0, 100);
}
export const adsOf = (s: GameState, pid: string) => s.ads.filter((a) => a.playerId === pid);
export const liveAds = (s: GameState, pid: string) => s.ads.filter((a) => a.playerId === pid && a.status === '진행');
export const MAX_ADS = 2;
/** 기업들이 우리 회사를 보는 눈 0~100. 없으면 50 */
export const bizOf = (s: GameState) => s.agency.biz ?? 50;
export const addBiz = (s: GameState, v: number) => { s.agency.biz = Math.round(clamp(bizOf(s) + v, 0, 100) * 10) / 10; };

/** 인기 있는 선수일수록 큰 기업이, 함께 일해 본 기업일수록 먼저 찾아온다 */
function pickCompany(s: GameState, list: Company[], pull: number): Company {
  const w = list.map((c) => c.scale ** (pull / 50) * (s.ads.some((a) => a.name === c.name && a.status === '종료') ? 1.4 : 1));
  let r = rnd(s) * w.reduce((x, y) => x + y, 0);
  return list[Math.max(0, w.findIndex((x) => (r -= x) < 0))];
}
/** 새 광고 제안. 조건에 맞는 기업이 없으면 false */
export function offerAd(s: GameState, p: Player): boolean {
  const pull = adPull(s, p), live = liveAds(s, p.id);
  if (live.length >= MAX_ADS || live.some((a) => a.only) || (p.status !== '프로' && p.status !== '해외') || p.duty?.until || s.inbox.some((i) => i.type === 'sponsor' && i.playerId === p.id)) return false;
  const busy = new Set(live.map((a) => companyOf(a.name)?.field));
  const list = SPONSORS.filter((c) => !busy.has(c.field) && pull >= needOf(c));
  if (!list.length) return false;
  // 큰 기업은 길게, 지역 기업은 짧게 계약한다
  const c = pickCompany(s, list, pull), f = FIELDS[c.field], months = pull >= 45 && chance(s, [0, 0, 0.2, 0.32, 0.45][c.scale]) ? 24 : chance(s, [0, 0.45, 0.6, 0.68, 0.75][c.scale]) ? 12 : 6;
  const total = Math.max(60, tidy(38 * Math.exp(pull * 0.063) * f.size * payOf(c) * (months === 24 ? 1.75 : months === 12 ? 1 : 0.65) * range(s, 0.8, 1.25) * (1 + teamSkill(s) / 250) * effect.sponsorPay(s)));
  const pays = total < 1000 ? 1 : months / 3, cond: AdCond = pays > 1 && chance(s, 0.4) ? 'first' : chance(s, 0.35) ? 'award' : 'club';
  // 나머지 조건은 제안 번호로 정한다. 독점 계약은 금액이 크지만 다른 광고를 함께 할 수 없다
  const id = nextId(s, 'i'), h = (k: string) => hash01(`${s.id}${id}${k}`), only = !live.length && pull >= 30 && h('only') < 0.22;
  const amount = only ? tidy(total * 1.35) : total, up = pays > 1 ? tidy(amount * (0.08 + c.scale * 0.02 + h('up') * 0.2)) : 0, shoots = c.field === '공익 캠페인' ? 1 : (months === 24 ? 4 : months === 12 ? 2 + Number(h('shoot') < 0.4) : 1) + Number(c.scale === 4 && months > 6);
  const it: InboxItem = {
    id, type: 'sponsor', blocking: false, date: s.date, expires: addDays(s.date, 45), playerId: p.id, amount, title: `${c.name}, ${p.name} 광고 제안`, body: '',
    data: { brand: c.name, kind: pick(s, f.types), months, pays, cond, up, shoots, only: Number(only), quit: pays > 1 && h('quit') < 0.5 ? 'back' : '' },
    options: [{ id: 'accept', label: '계약 승인', primary: true }, { id: 'nego', label: '금액 올리기' }, ...(shoots > 1 || only ? [{ id: 'ease', label: '촬영·독점 줄이기' }] : []), { id: 'decline', label: '거절' }],
  };
  // 마케팅 경험이 있으면 후원 기간을 늘리자고 제안할 수 있다
  if (months < 24 && canLong(s)) it.options.splice(it.options.length - 1, 0, { id: 'long', label: '장기 후원 제안' });
  describe(s, it);
  s.inbox.unshift(it);
  return true;
}
export const canLong = (s: GameState) => originOf(s) === 'marketing' || levelOf(s, 'brand') >= 3;
const describe = (s: GameState, it: InboxItem) => { const fee = feeOf(it.amount!, adFeeOf(s.players[it.playerId!]?.agent ?? null)); it.body = `${it.data!.kind}, ${it.data!.months}개월, 총액 ${won(it.amount!)}. 선수 몫 ${won(it.amount! - fee)}, 에이전시 수수료 ${won(fee)}.`; };
/** 제안서의 세부 조건 */
export function adTerms(d: Record<string, number | string>): string {
  if (d.shoots === undefined) return '';
  return `${Number(d.up) ? `계약금 ${won(Number(d.up))} 포함. ` : ''}촬영 ${d.shoots}회. ${Number(d.only) ? '독점 계약이라 끝날 때까지 다른 광고를 할 수 없습니다. ' : ''}${d.quit === 'back' ? '중도 해지하면 남은 금액의 10%를 선수가 부담합니다.' : '중도 해지 위약금은 없습니다.'}`;
}
export const payPlan = (pays: number) => (pays === 1 ? '계약일에 한 번' : `계약일부터 3개월마다 ${pays}번`);

/** 매달 1일: 인기에 맞춰 제안이 들어온다 */
export function monthlyAds(s: GameState) {
  if (s.agency.biz !== undefined) addBiz(s, (50 - bizOf(s)) * 0.04);
  for (const p of clients(s)) if (chance(s, clamp((adPull(s, p) - 12) / 380 + teamSkill(s) / 800 + effect.sponsor(s) / 3 + (bizOf(s) - 50) / 2500, 0, 0.35))) offerAd(s, p);
}

/** 기업이 요구를 들어줄 확률. 작은 기업은 유연하고 큰 기업은 까다롭다 */
export const adOdds = (s: GameState, it: InboxItem) => clamp(0.5 + (bizOf(s) - 50) / 500 + levelOf(s, 'brand') * 0.012 + effect.sponsor(s) + teamSkill(s) / 500 + s.agency.reputation / 500 + [0, 0.08, 0.04, 0, -0.05][companyOf(String(it.data?.brand))?.scale ?? 3], 0.3, 0.85);
/** 지금 이 제안을 승인할 수 없는 까닭 */
export function adBlock(s: GameState, it: InboxItem): string | null {
  const live = liveAds(s, it.playerId!);
  if (live.length >= MAX_ADS) return `한 선수는 광고를 ${MAX_ADS}건까지만 진행할 수 있습니다.`;
  return live.some((a) => a.only) || (Number(it.data?.only) && live.length) ? '독점 계약은 다른 광고와 함께 할 수 없습니다. 먼저 진행 중인 광고가 끝나야 합니다.' : null;
}
export function resolveAd(s: GameState, it: InboxItem, opt: string, done: (m: string) => Result): Result {
  const p = s.players[it.playerId!], d = it.data!;
  if (opt === 'decline') return done('광고 제안을 거절했습니다.');
  if (opt === 'nego' || opt === 'ease' || opt === 'long') {
    it.options = it.options.filter((o) => o.id !== 'nego' && o.id !== 'ease' && o.id !== 'long');
    const r = chance(s, adOdds(s, it)), scale = companyOf(String(d.brand))?.scale ?? 3;
    if (r && opt === 'long') {
      const was = Number(d.months), m = was * 2; it.amount = tidy(it.amount! * 1.6); d.months = m; d.pays = it.amount < 1000 ? 1 : m / 3; d.shoots = Number(d.shoots) + 1; describe(s, it); it.title = `${d.brand}, ${p.name} 광고 수정안`;
      return { ok: true, msg: `${josa(String(d.brand), '이/가')} 기간을 ${m}개월로 늘리는 데 동의했습니다. 총액은 ${won(it.amount)}, 촬영은 ${d.shoots}회입니다. 승인하면 계약됩니다.` };
    }
    if (r && opt === 'ease') {
      if (Number(d.only)) { d.only = 0; it.amount = tidy(it.amount! * 0.85); }
      d.shoots = Math.max(1, Number(d.shoots) - 1); describe(s, it); it.title = `${d.brand}, ${p.name} 광고 수정안`;
      return { ok: true, msg: `${josa(String(d.brand), '이/가')} 촬영을 ${d.shoots}회로 줄이고 독점 조건을 뺐습니다. 승인하면 계약됩니다.` };
    }
    if (r) { it.amount = tidy(it.amount! * range(s, [1, 1.05, 1.08, 1.1, 1.12][scale], [1, 1.13, 1.18, 1.22, 1.27][scale])); describe(s, it); it.title = `${d.brand}, ${p.name} 광고 수정안`; return { ok: true, msg: `${josa(String(d.brand), '이/가')} 총액을 ${won(it.amount!)}으로 올렸습니다. 승인하면 계약됩니다.` }; }
    if (chance(s, 0.3)) return done(`${josa(String(d.brand), '이/가')} 제안을 거둬들였습니다.`);
    return { ok: true, msg: `${josa(String(d.brand), '은/는')} 처음 조건이 최선이라고 답했습니다. 제안은 그대로 유효합니다.` };
  }
  const no = adBlock(s, it); if (no) return { ok: false, msg: no };
  const months = Number(d.months), pays = Number(d.pays);
  const a: AdContract = {
    id: nextId(s, 'ad'), playerId: p.id, name: String(d.brand), kind: String(d.kind), start: s.date, end: monthsLater(s.date, months), total: it.amount!, feePct: adFeeOf(p.agent), pays, paid: 0, next: s.date,
    cond: d.cond as AdCond, status: '진행', earned: 0, fee: 0, ...(Number(d.up) ? { up: Number(d.up) } : {}), ...(Number(d.only) ? { only: true as const } : {}), ...(d.quit === 'back' ? { quit: 'back' as const } : {}),
  };
  // 촬영일은 경기와 다른 일정이 없는 날로 잡는다
  a.shoots = [];
  for (let i = 0; i < Number(d.shoots ?? 0); i++) { const day = freeDay(s, p, addDays(s.date, 10 + i * Math.floor((months * 28) / Number(d.shoots)))); if (day && !a.shoots.includes(day)) a.shoots.push(day); }
  s.ads.push(a);
  addTrust(p, 2); addDealSat(p, 4); addReputation(s, 0.3); addBiz(s, 1.5); gain(s, 'brand', 2);
  // 유명한 브랜드의 광고는 선수를 더 널리 알린다
  p.fame = Math.min(100, p.fame + ((companyOf(a.name)?.fame ?? 0) >= 75 ? 2 : 1));
  addNews(s, '계약', `${p.name}, ${a.name} 광고 계약`, `${a.kind}, ${months}개월. ${josa(s.agency.name, '이/가')} 계약을 주선했다.`, { playerId: p.id, ev: 'brand_photoshoot' });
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
