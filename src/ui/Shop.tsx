/** DLC 상점, 구매 내역, 테스트용 관리자 화면. 실제 결제와 송금 기능은 없다. */
import { useEffect, useRef, useState } from 'react';
import {
  approveOrder, buyBlock, cancelOrder, createOrder, dayOf, duplicates, grantDlc, isOpen, nameOf, owns, PRODUCTS, productOf, rejectOrder, reportPaid, revokeDlc, searchOrders, STATUSES,
  type DlcId, type Order, type OrderStatus, type Product, type ProductId, type ShopState,
} from '../dlc/shop';
import { change, useShop } from '../dlc/rights';
import { Confirm, Empty, Modal, Tabs, type Ask } from './parts';
import { closeShop, openShop, toast, useApp } from './store';

const price = (n: number) => `${n.toLocaleString()}원`;
const time = (iso: string) => `${dayOf(iso)} ${new Date(iso).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit', hour12: false })}`;
const cover = (id: ProductId) => `${import.meta.env.BASE_URL}dlc/${id}.webp`;
const TONE: Record<OrderStatus, string> = { '입금 대기': '', '확인 대기': 'gold', '승인 완료': 'good', 반려: 'bad', 취소: '' };
const Status = ({ s }: { s: OrderStatus }) => <span className={`tag ${TONE[s]}`}>{s}</span>;
/** 주문을 바꾸고 결과를 알린다 */
function run<T>(fn: (s: ShopState, now: string) => T, ok: string): T | undefined {
  try { const r = change(fn); toast(ok, 'ok'); return r; } catch (e) { toast((e as Error).message, 'bad'); return undefined; }
}

export function Shop() {
  const { shop: tab } = useApp(), s = useShop();
  const ref = useRef<HTMLDialogElement>(null);
  const [order, setOrder] = useState<string | null>(null);
  useEffect(() => { if (ref.current && !ref.current.open) ref.current.showModal(); }, []);
  const wait = s.orders.filter((o) => o.status === '확인 대기').length;
  const cur = s.orders.find((o) => o.no === order);
  return <dialog ref={ref} className="dlc" aria-label="DLC 상점" onCancel={(e) => { e.preventDefault(); closeShop(); }}>
    <header className="dlc-head"><h2>DLC 상점</h2><Tabs label="DLC 상점" value={tab!} onChange={openShop} tabs={[['store', '상품'], ['orders', '구매 내역'], ['admin', `관리자 (테스트)${wait ? ` ${wait}` : ''}`]]} /><button className="btn" onClick={closeShop}>닫기</button></header>
    <p className="dlc-note"><b>모의 주문입니다.</b> 실제로 결제되지 않으며, 돈을 보내지 마세요. 계좌번호와 카드 정보는 받지 않습니다.</p>
    <div className="dlc-body">
      {tab === 'store' && <div className="dlc-grid">{PRODUCTS.map((p) => <Card key={p.id} p={p} s={s} onOrder={setOrder} />)}</div>}
      {tab === 'orders' && <Orders s={s} onOpen={setOrder} />}
      {tab === 'admin' && <Admin s={s} />}
    </div>
    {cur && <OrderView o={cur} onClose={() => setOrder(null)} />}
  </dialog>;
}

function Card({ p, s, onOrder }: { p: Product; s: ShopState; onOrder: (no: string) => void }) {
  const why = buyBlock(s, p.id), have = p.grants.every((g) => owns(s, g)), open = s.orders.find((o) => isOpen(o) && o.product === p.id);
  return <article className="dlc-card" data-have={have}>
    <img src={cover(p.id)} alt="" width={1200} height={675} />
    <div className="dlc-info"><div className="row"><h3 className="grow">{p.name}</h3>{have && <span className="tag good">보유 중</span>}</div><p>{p.line}</p>
      <ul>{p.features.map((f) => <li key={f}>{f}</li>)}</ul>
      <div className="dlc-buy"><b className="num">{price(p.price)}</b>{open ? <button className="btn" onClick={() => onOrder(open.no)}>주문 확인</button> : <button className="btn pri" disabled={!!why} onClick={() => { const o = run((x, now) => createOrder(x, p.id, now), '모의 주문을 만들었습니다.'); if (o) onOrder(o.no); }}>{have ? '보유 중' : '구매 신청'}</button>}</div>
      {why && !have && !open && <p className="sub small">{why}</p>}</div>
  </article>;
}

const STEPS: [string, OrderStatus[]][] = [['주문 접수', ['입금 대기', '확인 대기', '승인 완료']], ['모의 입금 신청', ['확인 대기', '승인 완료']], ['관리자 승인', ['승인 완료']]];
function OrderView({ o, onClose }: { o: Order; onClose: () => void }) {
  const [ask, setAsk] = useState<Ask | null>(null);
  return <Modal label={`주문 ${o.no}`} narrow onClose={onClose}><div className="dhead"><h2 className="grow">{nameOf(o.product)}</h2><Status s={o.status} /></div>
    <div className="dbody"><dl className="kv"><dt>주문번호</dt><dd className="num b">{o.no}</dd><dt>주문 금액</dt><dd className="num b gold">{price(o.price)}</dd><dt>신청 시각</dt><dd className="num">{time(o.created)}</dd></dl>
      {o.status !== '반려' && o.status !== '취소' && <ol className="dlc-steps">{STEPS.map(([t, on]) => <li key={t} data-on={on.includes(o.status)}>{t}</li>)}</ol>}
      {o.status === '입금 대기' && <p className="warn">테스트 결제 안내: 이 주문은 연습용이라 입금할 계좌가 없습니다. 돈을 보내지 말고 아래 버튼으로 입금한 상황만 흉내 내세요.</p>}
      {o.status === '확인 대기' && <p>관리자 승인을 기다리고 있습니다. 관리자 탭에서 이 주문을 승인하거나 반려할 수 있습니다.</p>}
      {o.status === '승인 완료' && <p>{productOf(o.product).grants.map(nameOf).join(', ')}가 열렸습니다. 모든 커리어에서 바로 쓸 수 있습니다.</p>}
      {o.status === '반려' && <p>반려 사유: {o.note}. 상점에서 다시 신청할 수 있습니다.</p>}</div>
    <div className="dfoot">{isOpen(o) && <button className="btn danger" onClick={() => setAsk({ title: '주문을 취소할까요?', body: '취소한 주문은 되돌릴 수 없습니다. 상점에서 새로 신청할 수 있습니다.', yes: '주문 취소', danger: true, run: () => run((s, now) => cancelOrder(s, o.no, now), '주문을 취소했습니다.') })}>주문 취소</button>}<button className="btn" onClick={onClose}>닫기</button>
      {o.status === '입금 대기' && <button className="btn pri" onClick={() => run((s, now) => reportPaid(s, o.no, now), '모의 입금 완료를 신청했습니다.')}>모의 입금 완료 신청</button>}</div>
    <Confirm ask={ask} onClose={() => setAsk(null)} /></Modal>;
}

function Orders({ s, onOpen }: { s: ShopState; onOpen: (no: string) => void }) {
  const mine = (['live', 'global'] as DlcId[]).filter((d) => owns(s, d));
  return <div className="stack"><section className="panel"><header><h2>보유 중인 DLC</h2></header><div className="body">{mine.length ? <div className="row">{mine.map((d) => <span key={d} className="tag good">{nameOf(d)}</span>)}</div> : <p className="sub">아직 보유한 DLC가 없습니다.</p>}</div></section>
    <section className="panel"><header><h2>구매 내역</h2><span className="sub small">{s.orders.length}건, 모두 모의 주문</span></header>{s.orders.length ? <ul className="items">{s.orders.map((o) => <li key={o.no} className="row"><div className="grow"><b>{nameOf(o.product)}</b> <span className="num">{price(o.price)}</span><div className="sub small num">{o.no}, {time(o.created)}</div>{o.note && <div className="small bad">반려 사유: {o.note}</div>}</div><Status s={o.status} /><button className="btn sm" onClick={() => onOpen(o.no)}>상세</button></li>)}</ul> : <Empty>구매 내역이 없습니다. <button className="link gold" onClick={() => openShop('store')}>상품 보기</button></Empty>}</section></div>;
}

function Admin({ s }: { s: ShopState }) {
  const [f, setF] = useState<{ product: ProductId | ''; status: OrderStatus | ''; q: string }>({ product: '', status: '', q: '' });
  const [ask, setAsk] = useState<Ask | null>(null);
  const why = useRef('');
  const list = searchOrders(s, f);
  const reject = (o: Order) => { why.current = ''; setAsk({ title: `${o.no} 주문을 반려할까요?`, yes: '반려', danger: true, body: <label className="field"><span>반려 사유</span><input maxLength={100} placeholder="예: 입금 내역 없음" onChange={(e) => { why.current = e.target.value; }} /></label>, run: () => run((x, now) => rejectOrder(x, o.no, now, why.current), '주문을 반려했습니다.') }); };
  return <div className="stack">
    <p className="warn">개발 테스트용 화면입니다. 로그인 보호가 없고 기록이 이 브라우저에만 있어 실제 판매에 쓸 수 없습니다.</p>
    <div className="two"><section className="panel"><header><h2>전체 주문</h2><span className="sub small">{list.length} / {s.orders.length}건</span></header>
      <div className="body dlc-find"><select aria-label="상품" value={f.product} onChange={(e) => setF({ ...f, product: e.target.value as ProductId | '' })}><option value="">전체 상품</option>{PRODUCTS.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select><select aria-label="상태" value={f.status} onChange={(e) => setF({ ...f, status: e.target.value as OrderStatus | '' })}><option value="">전체 상태</option>{STATUSES.map((x) => <option key={x}>{x}</option>)}</select><input aria-label="주문번호 또는 신청 날짜" placeholder="주문번호 또는 날짜 (2026-12-23)" value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} /></div>
      {list.length ? <ul className="items">{list.map((o) => { const dup = duplicates(s, o); return <li key={o.no} className="stack" style={{ gap: 6 }}><div className="row"><div className="grow"><b>{nameOf(o.product)}</b> <span className="num">{price(o.price)}</span> <span className="tag">모의 주문</span></div><Status s={o.status} /></div>
        <div className="row"><span className="grow sub small num">{o.no}, {time(o.created)} 신청</span>{o.status === '확인 대기' && <><button className="btn sm pri" onClick={() => setAsk({ title: '주문을 승인할까요?', body: `${o.no}. 승인하면 ${productOf(o.product).grants.map(nameOf).join(', ')} 권한이 바로 열립니다.`, yes: '승인', run: () => run((x, now) => approveOrder(x, o.no, now), '주문을 승인했습니다.') })}>승인</button><button className="btn sm danger" onClick={() => reject(o)}>반려</button></>}</div>
        {!!dup.length && <p className="small bad">중복 주문: {dup.map((x) => `${x.no} (${x.status})`).join(', ')}</p>}{o.note && <p className="sub small">반려 사유: {o.note}</p>}</li>; })}</ul> : <Empty>조건에 맞는 주문이 없습니다.</Empty>}</section>
      <div className="stack"><section className="panel"><header><h2>테스트 권한</h2></header><ul className="items">{(['live', 'global'] as DlcId[]).map((d) => { const g = s.grants.find((x) => x.dlc === d && !x.revoked); return <li key={d} className="row"><div className="grow"><b>{nameOf(d)}</b><div className="sub small">{g ? `${g.source}, ${time(g.at)}` : '권한 없음'}</div></div>{g ? <button className="btn sm danger" onClick={() => setAsk({ title: `${nameOf(d)} 권한을 회수할까요?`, body: '기능이 바로 잠깁니다. 이미 맺은 계약과 저장된 게임은 그대로 남습니다.', yes: '회수', danger: true, run: () => run((x, now) => revokeDlc(x, d, now), '권한을 회수했습니다.') })}>회수</button> : <button className="btn sm" onClick={() => run((x, now) => grantDlc(x, d, now), '권한을 부여했습니다.')}>부여</button>}</li>; })}</ul></section>
        <section className="panel"><header><h2>처리 이력</h2></header>{s.log.length ? <ul className="items dlc-log">{s.log.slice(0, 100).map((l, i) => <li key={i}><div className="hd"><b>{l.action}</b><span className="sub small num nw">{time(l.at)}</span></div><div className="sub small">{l.target}{l.note && `, ${l.note}`}</div></li>)}</ul> : <Empty>처리한 이력이 없습니다.</Empty>}</section></div></div>
    <Confirm ask={ask} onClose={() => setAsk(null)} /></div>;
}
