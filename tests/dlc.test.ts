/** DLC 모의 주문, 권한, 기능 잠금 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { existsSync } from 'node:fs';
import { approveOrder, buyBlock, cancelOrder, createOrder, duplicates, emptyShop, grantDlc, owns, parseShop, PRODUCTS, rejectOrder, reportPaid, revokeDlc, searchOrders, type ShopState } from '../src/dlc/shop';
import { features } from '../src/engine/features';
import { editAgency, editPlayer } from '../src/engine/editor';
import { activeNeg, createNegotiation, openNegotiation, signDeal } from '../src/engine/negotiation';
import { npcExodus, postingBlock, requestPosting } from '../src/engine/overseas';
import { declareFa } from '../src/engine/offseason';
import { leagueOf, OVERSEAS_CLUBS } from '../src/engine/data/overseas';
import { keyEvents, nextDay } from '../src/engine/advance';
import { activeParts, scoreOf } from '../src/engine/feats';
import { newGame } from '../src/engine/newGame';
import { fromJson, toJson } from '../src/save/db';
import { START_CASH } from '../src/engine/data/config';
import type { GameState, Player } from '../src/engine/types';
import { decide } from './bot';

const T = '2026-12-23T03:00:00.000Z';
const buy = (s: ShopState, id: 'live' | 'global' | 'all') => { const o = createOrder(s, id, T); reportPaid(s, o.no, T); return o; };
const make = (seed = 7) => newGame({ agentName: '구매', agentAge: 33, agencyName: '테스트', difficulty: 'normal', slot: 1, seed });
function star(s: GameState): Player {
  const p = Object.values(s.players).filter((x) => x.pos === 'SP' && x.status === '프로' && x.nationality === '대한민국').sort((a, b) => b.ovr - a.ovr)[0];
  Object.assign(p, { agencyId: 'me', agent: { since: s.date, end: '2036-01-01', fee: 5 }, trust: 90, service: 8, birthYear: s.year - 27, personality: '야심', injury: null, nextContract: null, ovr: 88, pot: 90, career: [] });
  for (const k of Object.keys(p.ratings)) (p.ratings as unknown as Record<string, number>)[k] = 88;
  p.contract = { ...p.contract!, startYear: s.year, endYear: s.year };
  return p;
}
beforeEach(() => { features.global = false; features.editor = false; });

describe('모의 주문', () => {
  it('상품 구성, 가격, 전용 이미지', () => {
    expect(PRODUCTS.map((p) => [p.name, p.price])).toEqual([['LIVE EDITOR', 4900], ['GLOBAL BASEBALL', 5900], ['ALL-ACCESS EDITION', 8900]]);
    for (const p of PRODUCTS) expect(existsSync(`public/dlc/${p.id}.webp`)).toBe(true);
  });
  it('신청 → 입금 신청 → 승인으로만 권한이 열린다', () => {
    const s = emptyShop(), o = createOrder(s, 'live', T);
    expect(o).toMatchObject({ status: '입금 대기', price: 4900, test: true });
    expect(() => approveOrder(s, o.no, T)).toThrow('입금 대기');
    expect(owns(s, 'live')).toBe(false);
    reportPaid(s, o.no, T);
    expect(owns(s, 'live')).toBe(false);
    approveOrder(s, o.no, T);
    expect(o.status).toBe('승인 완료');
    expect([owns(s, 'live'), owns(s, 'global')]).toEqual([true, false]);
    for (const f of [() => approveOrder(s, o.no, T), () => rejectOrder(s, o.no, T, ''), () => cancelOrder(s, o.no, T)]) expect(f).toThrow();
    expect(s.grants).toHaveLength(1);
    expect(s.log.map((l) => l.action)).toEqual(['승인', '모의 입금 완료 신청', '구매 신청']);
  });
  it('ALL-ACCESS는 두 DLC를 모두 연다', () => {
    const s = emptyShop(); approveOrder(s, buy(s, 'all').no, T);
    expect([owns(s, 'live'), owns(s, 'global')]).toEqual([true, true]);
    for (const p of PRODUCTS) expect(buyBlock(s, p.id)).toBeTruthy();
  });
  it('반려와 취소는 권한을 주지 않고 다시 신청할 수 있다', () => {
    const s = emptyShop(), o = buy(s, 'global');
    rejectOrder(s, o.no, T, '입금 내역 없음');
    expect(o).toMatchObject({ status: '반려', note: '입금 내역 없음' });
    const b = createOrder(s, 'global', T); cancelOrder(s, b.no, T);
    expect(owns(s, 'global')).toBe(false);
    expect(buyBlock(s, 'global')).toBeNull();
  });
  it('같은 상품과 겹치는 묶음은 중복 신청할 수 없다', () => {
    const s = emptyShop(), o = buy(s, 'live');
    expect(() => createOrder(s, 'live', T)).toThrow('진행 중');
    expect(() => createOrder(s, 'all', T)).toThrow('진행 중');
    createOrder(s, 'global', T);
    approveOrder(s, o.no, T);
    expect(() => createOrder(s, 'live', T)).toThrow('보유 중');
    expect(() => createOrder(s, 'all', T)).toThrow('이미 보유');
    // 저장 파일이 손으로 고쳐져 중복이 생겨도 관리자에게 보이고 승인되지 않는다
    s.orders.push({ ...o, no: 'TEST-X', status: '확인 대기' });
    expect(duplicates(s, o).map((x) => x.no)).toEqual(['TEST-X']);
    expect(() => approveOrder(s, 'TEST-X', T)).toThrow('중복');
  });
  it('주문번호는 겹치지 않고, 상품·상태·번호·날짜로 찾을 수 있다', () => {
    const s = emptyShop();
    for (let i = 0; i < 300; i++) cancelOrder(s, createOrder(s, 'live', T).no, T);
    expect(new Set(s.orders.map((o) => o.no)).size).toBe(300);
    const o = createOrder(s, 'global', '2027-03-04T03:00:00.000Z');
    expect(o.no).toMatch(/^TEST-270304-[2-9A-Z]{6}$/);
    expect(searchOrders(s, { product: 'global' })).toEqual([o]);
    expect(searchOrders(s, { status: '입금 대기' })).toEqual([o]);
    expect(searchOrders(s, { q: o.no.slice(-6).toLowerCase() })).toEqual([o]);
    expect(searchOrders(s, { q: '2027.03.04' })).toEqual([o]);
    expect(searchOrders(s, {})).toHaveLength(301);
  });
  it('관리자가 권한을 부여하고 회수하며 이력이 남는다', () => {
    const s = emptyShop();
    grantDlc(s, 'global', T); expect(() => grantDlc(s, 'global', T)).toThrow();
    revokeDlc(s, 'global', T); expect(owns(s, 'global')).toBe(false);
    expect(() => revokeDlc(s, 'global', T)).toThrow();
    expect(buyBlock(s, 'global')).toBeNull();
    expect(s.log.map((l) => l.action)).toEqual(['권한 회수', '권한 부여']);
  });
  it('깨진 기록은 읽지 않는다', () => {
    const s = emptyShop(); buy(s, 'all');
    expect(parseShop(JSON.stringify(s))).toEqual(s);
    expect(parseShop(null)).toEqual(emptyShop());
    for (const t of ['{', '{}', '{"v":1,"orders":[{}],"grants":[],"log":[]}']) expect(parseShop(t)).toBeNull();
  });
});

describe('권한 보관', () => {
  it('브라우저에만 저장되고, 새 커리어와 저장 파일에는 들어가지 않는다', async () => {
    const box = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (k: string) => box.get(k) ?? null, setItem: (k: string, v: string) => { box.set(k, v); } });
    vi.resetModules();
    const live = (await import('../src/engine/features')).features, r = await import('../src/dlc/rights');
    expect(live).toEqual({ global: false, editor: false });
    const o = r.change((s, now) => createOrder(s, 'all', now));
    r.change((s, now) => reportPaid(s, o.no, now)); r.change((s, now) => approveOrder(s, o.no, now));
    expect(live).toEqual({ global: true, editor: true });
    expect(() => r.change((s, now) => createOrder(s, 'live', now))).toThrow('보유 중');
    const a = (await import('../src/engine/newGame')).newGame({ agentName: '새', agentAge: 30, agencyName: '새 회사', difficulty: 'normal', slot: 2, seed: 3 });
    expect(live).toEqual({ global: true, editor: true });
    expect(toJson(a)).not.toContain(o.no);
    // 페이지를 다시 열어도 유지된다
    vi.resetModules();
    const again = (await import('../src/engine/features')).features; await import('../src/dlc/rights');
    expect(again).toEqual({ global: true, editor: true });
    box.set('ba27:dlc-test', '{깨짐'); vi.resetModules();
    const broken = (await import('../src/engine/features')).features; await import('../src/dlc/rights');
    expect(broken).toEqual({ global: false, editor: false });
    expect(box.get('ba27:dlc-test:broken')).toBe('{깨짐');
    vi.unstubAllGlobals();
  });
});

describe('GLOBAL BASEBALL 잠금', () => {
  it('없으면 포스팅, FA 해외 제안, 경쟁사 선수의 해외 진출이 모두 막힌다', () => {
    const s = make(5), p = star(s);
    s.date = '2027-11-20';
    expect(postingBlock(s, p)).toContain('GLOBAL BASEBALL');
    expect(requestPosting(s, p.id).ok).toBe(false);
    expect(keyEvents(s).some((e) => e.name.includes('해외'))).toBe(false);
    for (let i = 0; i < 40; i++) npcExodus(s);
    expect(Object.values(s.players).some((x) => x.status === '해외')).toBe(false);
    s.date = '2027-11-08'; declareFa(s, p);
    for (let i = 0; i < 8; i++) { const c = structuredClone(s); c.rng = i * 104729; const n = openNegotiation(c, p.id); if (typeof n === 'string') throw new Error(n); expect(n.offers.some((o) => leagueOf(o.teamId))).toBe(false); }
    features.global = true;
    expect(postingBlock(s, star(make(5)))).not.toContain('GLOBAL');
    expect(keyEvents(s).some((e) => e.name.includes('해외'))).toBe(true);
  });
  it('권한을 회수하면 받아 둔 해외 제안도 체결할 수 없지만, 이미 해외에 있는 선수는 그대로다', () => {
    features.global = true;
    const s = make(5), p = star(s);
    s.date = '2027-11-20';
    let n = createNegotiation(s, p, '해외', 2028);
    for (let i = 0; !n.offers.length && i < 20; i++) { s.negotiations = []; n = createNegotiation(s, p, '해외', 2028); }
    const o = n.offers[0]; o.salary *= 2;
    features.global = false;
    const r = signDeal(s, n.id, o.teamId);
    expect(r).toMatchObject({ ok: false }); expect(r.msg).toContain('GLOBAL BASEBALL');
    expect(p.status).toBe('프로');
    features.global = true;
    expect(signDeal(s, activeNeg(s, p.id)!.id, o.teamId).ok).toBe(true);
    features.global = false;
    for (let i = 0; i < 30; i++) { decide(s); nextDay(s); }
    expect(s.players[p.id]).toMatchObject({ status: '해외', overseas: o.teamId });
    const t = fromJson(toJson(s), 1);
    expect(t.players[p.id].overseas).toBe(o.teamId);
    expect(OVERSEAS_CLUBS).toHaveLength(14);
  });
  it('없을 때는 해외 진출을 뺀 네 항목으로 100점을 채운다', () => {
    const parts = { play: 80, deal: 60, award: 40, abroad: 0, rep: 20 };
    expect(activeParts().map((x) => x[0])).not.toContain('abroad');
    expect(activeParts().reduce((n, x) => n + x[2], 0)).toBeCloseTo(1);
    expect(scoreOf({ play: 100, deal: 100, award: 100, abroad: 0, rep: 100 })).toBeCloseTo(100);
    const off = scoreOf(parts); features.global = true;
    expect(scoreOf(parts)).toBeCloseTo(off * 0.9);
  });
});

describe('LIVE EDITOR', () => {
  it('없으면 아무것도 바뀌지 않는다', () => {
    const s = make(), p = star(s), before = structuredClone(s);
    expect(editPlayer(s, p.id, { pot: 99 }).ok).toBe(false);
    expect(editAgency(s, { cash: 1, reputation: 1, ap: 1 }).ok).toBe(false);
    expect(s).toEqual(before);
  });
  it('선수와 회사를 고치고, 자금은 장부와 맞는다', () => {
    features.editor = true;
    const s = make(), p = star(s), k = Object.keys(p.ratings)[0], others = structuredClone(s.players);
    p.injury = { name: '염좌', until: '2027-02-01' } as Player['injury'];
    expect(editPlayer(s, p.id, { name: '새이름', ratings: { [k]: 40 }, trust: 12, salary: 77000, heal: true }).ok).toBe(true);
    expect(p).toMatchObject({ name: '새이름', trust: 12, injury: null }); expect(p.contract!.salary).toBe(77000); expect(p.ovr).toBeLessThan(88);
    for (const id of Object.keys(others)) if (id !== p.id) expect(s.players[id]).toEqual(others[id]);
    expect(editPlayer(s, p.id, { ratings: { [k]: 500 } }).ok).toBe(false);
    expect(editPlayer(s, p.id, { salary: 1 }).ok).toBe(false);
    expect((p.ratings as unknown as Record<string, number>)[k]).toBe(40);
    expect(editAgency(s, { cash: 123456, reputation: 33.3, ap: 99 }).ok).toBe(true);
    expect(s.agency).toMatchObject({ cash: 123456, reputation: 33.3 });
    expect(START_CASH + s.ledger.reduce((n, l) => n + l.amount, 0)).toBe(123456);
    expect(editAgency(s, { cash: NaN, reputation: 0, ap: 0 }).ok).toBe(false);
    expect(s.legacy.edited).toBe(s.date);
  });
});
