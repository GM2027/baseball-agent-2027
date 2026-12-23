/**
 * DLC 모의 주문과 이용 권한. 화면과 저장소를 모르는 순수 계산만 둔다.
 *
 * 개발 테스트 전용이다. 모든 기록이 이 브라우저에 있어 누구나 고칠 수 있으므로 실제 판매에 쓰면 안 된다.
 * 실제 판매에는 서버의 관리자 인증, 입금 대조, 서명된 이용 권한이 따로 필요하다.
 */
export type DlcId = 'live' | 'global';
export type ProductId = DlcId | 'all';
export type OrderStatus = '입금 대기' | '확인 대기' | '승인 완료' | '반려' | '취소';
export const STATUSES: OrderStatus[] = ['입금 대기', '확인 대기', '승인 완료', '반려', '취소'];

export interface Product { id: ProductId; name: string; price: number; line: string; features: string[]; grants: DlcId[] }
export const PRODUCTS: Product[] = [
  { id: 'live', name: 'LIVE EDITOR', price: 4900, line: '선수와 회사를 원하는 대로 고치며 플레이합니다.', grants: ['live'],
    features: ['선수 이름, 능력치, 잠재력, 인지도, 연봉 편집', '소속 선수 신뢰도 조정과 부상 회복', '에이전시 자금, 명성, 활동력 조정', '진행 중인 커리어에 바로 적용'] },
  { id: 'global', name: 'GLOBAL BASEBALL', price: 5900, line: '소속 선수를 미국과 일본 무대로 보냅니다.', grants: ['global'],
    features: ['미국 메이저 8개 구단, 일본 프로 6개 구단과 계약', '포스팅 신청과 FA 해외 협상', '해외 시즌 성적, 개인상, 국내 복귀', '메이저리거 5명 업적과 해외 진출 점수'] },
  { id: 'all', name: 'ALL-ACCESS EDITION', price: 8900, line: '두 가지 DLC를 모두 담았습니다.', grants: ['live', 'global'],
    features: ['LIVE EDITOR의 모든 기능', 'GLOBAL BASEBALL의 모든 기능', '따로 살 때보다 1,900원 저렴'] },
];
export const productOf = (id: ProductId) => PRODUCTS.find((p) => p.id === id)!;
export const nameOf = (id: ProductId) => productOf(id).name;

export interface Order { no: string; product: ProductId; price: number; status: OrderStatus; created: string; updated: string; note?: string; test: true }
/** 권한 한 건. source는 주문번호이거나 '직접 부여' */
export interface Grant { dlc: DlcId; source: string; at: string; revoked?: string }
export interface LogEntry { at: string; action: string; target: string; note?: string }
export interface ShopState { v: 1; orders: Order[]; grants: Grant[]; log: LogEntry[] }
export const emptyShop = (): ShopState => ({ v: 1, orders: [], grants: [], log: [] });

export const owns = (s: ShopState, dlc: DlcId) => s.grants.some((g) => g.dlc === dlc && !g.revoked);
export const isOpen = (o: Order) => o.status === '입금 대기' || o.status === '확인 대기';
const overlap = (a: ProductId, b: ProductId) => productOf(a).grants.some((g) => productOf(b).grants.includes(g));

/** 지금 이 상품을 신청할 수 없는 이유 */
export function buyBlock(s: ShopState, id: ProductId): string | null {
  const had = productOf(id).grants.filter((g) => owns(s, g));
  if (had.length === productOf(id).grants.length) return '보유 중인 상품입니다.';
  if (had.length) return `${nameOf(had[0])}를 이미 보유하고 있습니다. 나머지 DLC만 따로 신청하세요.`;
  const open = s.orders.find((o) => isOpen(o) && overlap(o.product, id));
  return open ? `진행 중인 ${nameOf(open.product)} 주문이 있습니다. (${open.no})` : null;
}

const CHARS = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
const pad = (n: number) => String(n).padStart(2, '0');
/** 이 기기 시각 기준 날짜. 예: 2026-12-23 */
export const dayOf = (iso: string) => { const d = new Date(iso); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
export function newOrderNo(s: ShopState, now: string): string {
  for (;;) {
    const no = `TEST-${dayOf(now).slice(2).replaceAll('-', '')}-${[...crypto.getRandomValues(new Uint8Array(6))].map((b) => CHARS[b % 32]).join('')}`;
    if (!s.orders.some((o) => o.no === no)) return no;
  }
}

const write = (s: ShopState, now: string, action: string, target: string, note?: string) => { s.log.unshift({ at: now, action, target, ...(note ? { note } : {}) }); };
const find = (s: ShopState, no: string) => { const o = s.orders.find((x) => x.no === no); if (!o) throw new Error('주문을 찾을 수 없습니다.'); return o; };
/** 허용한 상태에서만 다음 상태로 넘어간다 */
function move(s: ShopState, no: string, from: OrderStatus[], to: OrderStatus, now: string) {
  const o = find(s, no);
  if (!from.includes(o.status)) throw new Error(`${o.status} 상태의 주문은 ${to}(으)로 바꿀 수 없습니다.`);
  o.status = to; o.updated = now;
  return o;
}

/* 아래 함수는 모두 받은 상태를 직접 바꾸고, 할 수 없으면 예외를 던진다 */
export function createOrder(s: ShopState, id: ProductId, now: string): Order {
  const why = buyBlock(s, id);
  if (why) throw new Error(why);
  const o: Order = { no: newOrderNo(s, now), product: id, price: productOf(id).price, status: '입금 대기', created: now, updated: now, test: true };
  s.orders.unshift(o);
  write(s, now, '구매 신청', o.no, nameOf(id));
  return o;
}
export function reportPaid(s: ShopState, no: string, now: string) { move(s, no, ['입금 대기'], '확인 대기', now); write(s, now, '모의 입금 완료 신청', no); }
export function cancelOrder(s: ShopState, no: string, now: string) { move(s, no, ['입금 대기', '확인 대기'], '취소', now); write(s, now, '주문 취소', no); }
export function approveOrder(s: ShopState, no: string, now: string) {
  const o = find(s, no), had = productOf(o.product).grants.filter((g) => owns(s, g));
  if (o.status === '확인 대기' && had.length) throw new Error(`이미 ${had.map(nameOf).join(', ')} 권한이 있습니다. 중복 주문이므로 반려하세요.`);
  move(s, no, ['확인 대기'], '승인 완료', now);
  for (const dlc of productOf(o.product).grants) s.grants.push({ dlc, source: no, at: now });
  write(s, now, '승인', no, nameOf(o.product));
}
export function rejectOrder(s: ShopState, no: string, now: string, note: string) {
  const o = move(s, no, ['확인 대기'], '반려', now);
  o.note = note.trim().slice(0, 100) || '사유 없음';
  write(s, now, '반려', no, o.note);
}
export function grantDlc(s: ShopState, dlc: DlcId, now: string) {
  if (owns(s, dlc)) throw new Error('이미 권한이 있습니다.');
  s.grants.push({ dlc, source: '직접 부여', at: now });
  write(s, now, '권한 부여', nameOf(dlc));
}
export function revokeDlc(s: ShopState, dlc: DlcId, now: string) {
  if (!owns(s, dlc)) throw new Error('회수할 권한이 없습니다.');
  for (const g of s.grants) if (g.dlc === dlc && !g.revoked) g.revoked = now;
  write(s, now, '권한 회수', nameOf(dlc));
}

/** 같은 DLC를 담은 유효한(취소·반려가 아닌) 주문이 둘 이상이면 중복 */
export const duplicates = (s: ShopState, o: Order) => (o.status === '취소' || o.status === '반려' ? [] : s.orders.filter((x) => x.no !== o.no && x.status !== '취소' && x.status !== '반려' && overlap(x.product, o.product)));
export function searchOrders(s: ShopState, f: { product?: ProductId | ''; status?: OrderStatus | ''; q?: string }): Order[] {
  const q = (f.q ?? '').trim().toUpperCase().replace(/[./]/g, '-');
  return s.orders.filter((o) => (!f.product || o.product === f.product) && (!f.status || o.status === f.status) && (!q || o.no.includes(q) || dayOf(o.created).includes(q)));
}

/** 저장된 글자를 읽는다. 형식이 깨졌으면 null */
export function parseShop(text: string | null): ShopState | null {
  if (!text) return emptyShop();
  try {
    const s = JSON.parse(text) as ShopState, str = (v: unknown) => typeof v === 'string';
    const ok = s?.v === 1 && Array.isArray(s.orders) && Array.isArray(s.grants) && Array.isArray(s.log)
      && s.orders.every((o) => str(o.no) && PRODUCTS.some((p) => p.id === o.product) && STATUSES.includes(o.status) && str(o.created) && typeof o.price === 'number')
      && s.grants.every((g) => (g.dlc === 'live' || g.dlc === 'global') && str(g.at) && str(g.source)) && s.log.every((l) => str(l.at) && str(l.action));
    return ok ? s : null;
  } catch { return null; }
}
