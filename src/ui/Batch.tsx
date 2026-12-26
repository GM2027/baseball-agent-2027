/** 일괄 처리: 여러 건을 골라 답을 정하고, 드는 비용과 승인할 내용을 확인한 뒤 한 번에 처리한다 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { batchCost, batchList, BATCH_NAME, costly, runBatch, type BatchItem, type BatchKind, type BatchLine, type BatchPick } from '../engine/batch';
import type { GameState } from '../engine/types';
import { won } from '../engine/util';
import { Modal } from './parts';
import { act, useGame } from './store';

const KINDS: BatchKind[] = ['request', 'work', 'ad', 'notice'];
/** 고른 줄을 한 번에 같은 방향으로 채운다 */
const FILLS: Partial<Record<BatchKind, [string, (b: BatchItem) => string | undefined][]>> = {
  request: [['비용 없는 답으로', (b) => b.opts.find((o) => !costly(o.hint))?.id]],
  work: [['직원에게 검토', (b) => b.opts.find((o) => o.id === 'staff')?.id], ['직원 추천안대로', (b) => b.opts.find((o) => o.id.startsWith('go:'))?.id]],
  ad: [['모두 승인', (b) => b.opts.find((o) => o.id === 'accept')?.id], ['모두 거절', (b) => b.opts.find((o) => o.id === 'decline')?.id]],
};

/** 묶음 머리의 전체 선택. 일부만 골랐으면 가운데 줄로 보인다 */
function AllBox({ on, some, label, set }: { on: boolean; some: boolean; label: string; set: (v: boolean) => void }) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => { if (ref.current) ref.current.indeterminate = some && !on; }, [some, on]);
  return <input ref={ref} type="checkbox" checked={on} aria-label={label} onChange={() => set(!on)} />;
}

function Group({ g, kind, list, pick, set }: { g: GameState; kind: BatchKind; list: BatchItem[]; pick: BatchPick; set: (x: BatchPick) => void }) {
  const on = list.filter((b) => pick[b.id]), fills = (FILLS[kind] ?? []).filter(([, f]) => list.some(f));
  const put = (l: BatchItem[], f: (b: BatchItem) => string | undefined) => { const x = { ...pick }; for (const b of l) { const v = f(b); if (v) x[b.id] = v; else delete x[b.id]; } set(x); };
  return <section className="bt-g">
    <header><label><AllBox on={on.length === list.length} some={on.length > 0} label={`${BATCH_NAME[kind]} 모두 고르기`} set={(v) => put(list, (b) => (v ? pick[b.id] ?? b.first : undefined))} /><b>{BATCH_NAME[kind]}</b> <span className="sub small num">{on.length}/{list.length}</span></label>
      <span className="row">{fills.map(([t, f]) => <button key={t} className="btn sm" onClick={() => { const x = { ...pick }; for (const b of list) { const v = f(b); if (v) x[b.id] = v; } set(x); }}>{t}</button>)}</span></header>
    <ul>{list.map((b) => { const v = pick[b.id], o = b.opts.find((x) => x.id === v), p = b.who ? g.players[b.who] : undefined; return <li key={b.id} data-on={!!v}>
      <label className="bt-t"><input type="checkbox" checked={!!v} onChange={() => put([b], () => (v ? undefined : b.first))} /><span><b>{b.title}</b>{b.kind === 'work' && <small className="sub">{p?.name ?? g.agency.name}</small>}{b.kind === 'ad' && b.it?.amount ? <small className="sub">광고료 {won(b.it.amount)}</small> : null}</span></label>
      {b.opts.length > 1 && <select aria-label={`${b.title} 답`} value={v ?? ''} onChange={(e) => put([b], () => e.target.value || undefined)}><option value="">그대로 두기</option>{b.opts.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}</select>}{b.opts.length === 1 && b.kind !== 'notice' && <b className="bt-one small">{b.opts[0].label}</b>}
      {o && o.hint && b.kind !== 'notice' && <p className="small sub">{o.hint}</p>}</li>; })}</ul>
  </section>;
}

function Sheet({ close }: { close: () => void }) {
  const g = useGame(), { items, skip } = batchList(g), [step, setStep] = useState<'pick' | 'sure'>('pick'), [done, setDone] = useState<BatchLine[] | null>(null);
  // 알림은 확인만 하면 되므로 처음부터 골라 둔다. 나머지는 사용자가 고른 것만 처리한다
  const [pick, setPick] = useState<BatchPick>(() => Object.fromEntries(items.filter((b) => b.kind === 'notice').map((b) => [b.id, 'ok'])));
  // 처리한 뒤에도 남는 업무는 고를 수 있는 답이 바뀌므로, 지금 있는 답만 센다
  const chosen = done ? [] : items.filter((b) => b.opts.some((o) => o.id === pick[b.id])), sure = step === 'sure' && !done, cost = useMemo(() => (sure ? batchCost(g, pick) : null), [sure, g, pick]);
  const ans = (b: BatchItem) => b.opts.find((o) => o.id === pick[b.id])!, heavy = chosen.filter((b) => ans(b).heavy), light = chosen.filter((b) => !ans(b).heavy && b.kind !== 'notice'), notes = chosen.filter((b) => b.kind === 'notice').length;
  const run = () => { let out: BatchLine[] = []; act((s) => { out = runBatch(s, pick); }, { silent: true }); setDone(out); };
  const bad = done?.filter((x) => !x.ok) ?? [], good = done?.filter((x) => x.ok && x.msg !== '확인했습니다.') ?? [], read = (done?.length ?? 0) - bad.length - good.length;
  const row = (b: BatchItem) => <li key={b.id}><span>{b.title}{b.kind === 'work' && b.who && <small className="sub"> {g.players[b.who]?.name}</small>}</span><b>{ans(b).label}</b></li>;
  return <Modal label="일괄 처리" onClose={close} sheet>
    <div className="dhead"><h2 className="grow">{done ? `일괄 처리 결과: ${done.length - bad.length}건 처리` : sure ? '이대로 처리할까요?' : '일괄 처리'}</h2>{!done && <span className="tag gold num bt-cnt">{chosen.length}건 선택</span>}</div>
    <div className="dbody">{done ? <>
      {good.length > 0 && <ul className="bt-out">{good.map((x) => <li key={x.id}><b>{x.title}</b><span>{x.msg}</span></li>)}</ul>}
      {read > 0 && <p className="sub">알림 {read}건을 확인했습니다.</p>}
      {bad.length > 0 && <div><h3>처리하지 못하고 남은 일</h3><ul className="bt-out" data-bad>{bad.map((x) => <li key={x.id}><b>{x.title}</b><span>{x.msg}</span></li>)}</ul></div>}
    </> : sure && cost ? <>
      <dl className="bt-sum"><div><dt>나가는 돈</dt><dd className="num">{cost.cash ? won(cost.cash) : '없음'}</dd></div><div><dt>쓰는 활동력</dt><dd className="num">{cost.ap || '없음'}</dd></div><div><dt>처리할 일</dt><dd className="num">{chosen.length - cost.left.length}건</dd></div></dl>
      {heavy.length > 0 && <div><h3>승인이 필요한 일 {heavy.length}건</h3><p className="sub small">계약이 맺어지거나, 돈이 나가거나, 협의가 끝납니다. 처리한 뒤에는 되돌릴 수 없습니다.</p><ul className="bt-list" data-heavy>{heavy.map(row)}</ul></div>}
      {light.length > 0 && <div><h3>답할 일 {light.length}건</h3><ul className="bt-list">{light.map(row)}</ul></div>}
      {notes > 0 && <p className="sub">알림 {notes}건을 확인한 것으로 옮깁니다.</p>}
      {cost.left.length > 0 && <div><h3>처리하지 못하고 남을 일 {cost.left.length}건</h3><ul className="bt-out" data-bad>{cost.left.map((x) => <li key={x.id}><b>{x.title}</b><span>{x.msg}</span></li>)}</ul></div>}
    </> : <>
      {items.length ? KINDS.map((k) => { const l = items.filter((b) => b.kind === k); return l.length ? <Group key={k} g={g} kind={k} list={l} pick={pick} set={setPick} /> : null; }) : <p className="sub">한꺼번에 처리할 일이 없습니다.</p>}
      {skip.length > 0 && <p className="bt-skip small"><b>직접 결정할 일 {skip.length}건은 그대로 둡니다.</b> <span className="sub">{skip.slice(0, 4).map((x) => x.title).join(' / ')}{skip.length > 4 && ` 외 ${skip.length - 4}건`}</span></p>}
    </>}</div>
    <div className="dfoot">{done ? <button className="btn pri" onClick={close}>닫기</button> : sure ? <><button className="btn" onClick={() => setStep('pick')}>다시 고르기</button><button className="btn pri" disabled={!cost || cost.left.length === chosen.length} onClick={run}>{heavy.length ? '승인하고 처리' : '처리'}</button></>
      : <><button className="btn" onClick={close}>닫기</button><button className="btn pri" disabled={!chosen.length} onClick={() => setStep('sure')}>{chosen.length ? `${chosen.length}건 확인하기` : '일을 골라 주세요'}</button></>}</div>
  </Modal>;
}

/** 두 건 이상일 때만 보이는 단추 */
export function BatchButton() {
  const n = batchList(useGame()).items.length, [open, setOpen] = useState(false);
  return <>{(n > 1 || open) && <button className="btn sm" onClick={() => setOpen(true)}>일괄 처리{n > 0 && <span className="num bt-n">{n}</span>}</button>}{open && <Sheet close={() => setOpen(false)} />}</>;
}
