/**
 * 일괄 처리: 수신함과 업무 센터에서 한꺼번에 답할 수 있는 일을 추리고, 사용자가 고른 답을 차례로 넣는다.
 * 답은 모두 resolveInbox 와 actWork 가 처리하므로 하나씩 답할 때와 결과와 비용이 같다.
 * 구단 계약, 정산, 옵션, 진로, 이적, 은퇴, 해지처럼 한 건씩 따져야 할 일은 아예 넣지 않는다.
 */
import type { GameState, InboxItem, Work } from './types';
import { resolveInbox } from './advance';
import { isPlain } from './mail';
import { actWork, defOf, needsMe, openWorks, workActs } from './work';

export type BatchKind = 'notice' | 'request' | 'work' | 'ad';
export const BATCH_NAME: Record<BatchKind, string> = { notice: '알림', request: '선수 요청·상담·초청', work: '업무', ad: '광고 제안' };
/** heavy: 계약, 지출, 협의 종료처럼 실행하기 전에 한 번 더 확인받을 답 */
export interface BatchOpt { id: string; label: string; hint: string; heavy?: true }
export interface BatchItem { id: string; kind: BatchKind; title: string; who?: string; opts: BatchOpt[]; /** 줄을 고르면 먼저 채우는 답 */ first: string; it?: InboxItem; w?: Work }
export interface BatchSkip { id: string; title: string }

/** 계약 유지, 이적, 은퇴가 걸린 상담 */
const ALONE = new Set(['trade', 'retire', 'crisis', 'raid', 'poach', 'doubt', 'duty', 'after']);
/** 되돌리기 어려운 답은 한 건씩 볼 때만 고를 수 있다 */
const SOLO = new Set(['salary:fee', 'move:go']);
/** 돈이나 활동력이 드는 답인지. 선택지의 안내 문구에는 비용이 항상 적혀 있다 */
export const costly = (hint: string) => /활동력|비용|만 원/.test(hint.replace(/비용[이은] (들지 않|없)/g, ''));
const money = (hint: string) => /비용|만 원/.test(hint.replace(/비용[이은] (들지 않|없)/g, ''));

function ofInbox(i: InboxItem): BatchItem | null {
  const base = { id: i.id, title: i.title, it: i, ...(i.playerId ? { who: i.playerId } : {}) };
  if (isPlain(i)) return { ...base, kind: 'notice', opts: [{ id: 'ok', label: '확인', hint: i.body }], first: 'ok' };
  if (i.blocking || i.negId) return null;
  if (i.type === 'sponsor') {
    const opts = i.options.filter((o) => o.id === 'accept' || o.id === 'decline').map((o): BatchOpt => ({ id: o.id, label: o.id === 'accept' ? '승인' : '거절', hint: o.hint ?? '', ...(o.id === 'accept' ? { heavy: true as const } : {}) }));
    return opts.length ? { ...base, kind: 'ad', opts, first: opts[0].id } : null;
  }
  const kind = String(i.data?.kind ?? '');
  if ((i.type !== 'request' && i.type !== 'event') || i.data?.hi || ALONE.has(kind)) return null;
  const opts = i.options.filter((o) => !(i.type === 'request' && SOLO.has(`${kind}:${o.id}`))).map((o): BatchOpt => ({ id: o.id, label: o.label, hint: o.hint ?? '', ...(money(o.hint ?? '') ? { heavy: true as const } : {}) }));
  return opts.length ? { ...base, kind: 'request', opts, first: (opts.find((o) => !costly(o.hint)) ?? opts[0]).id } : null;
}
const TAKE = ['staff', 'info', 'talk', 'accept', 'done', 'hold', 'drop'];
function ofWork(s: GameState, w: Work): BatchItem | null {
  const acts = workActs(s, w).filter((a) => !a.block), tip = w.op && acts.find((a) => a.id === `go:${w.op!.way}`);
  const opts: BatchOpt[] = tip ? [{ id: tip.id, label: `직원 추천안: ${tip.label}`, hint: tip.view ?? tip.hint, ...(tip.cost ? { heavy: true as const } : {}) }] : [];
  for (const id of TAKE) { const a = acts.find((x) => x.id === id); if (a) opts.push({ id, label: a.label, hint: a.hint, ...(id === 'accept' || id === 'done' || id === 'drop' ? { heavy: true as const } : {}) }); }
  return opts.length ? { id: w.id, kind: 'work', title: defOf(w).title, ...(w.pid ? { who: w.pid } : {}), opts, first: opts[0].id, w } : null;
}

/** 한꺼번에 답할 수 있는 일과, 직접 결정하도록 남겨 두는 일 */
export function batchList(s: GameState): { items: BatchItem[]; skip: BatchSkip[] } {
  const items: BatchItem[] = [], skip: BatchSkip[] = [];
  for (const i of s.inbox) { const b = ofInbox(i); if (b) items.push(b); else skip.push({ id: i.id, title: i.title }); }
  for (const w of openWorks(s)) if (needsMe(w)) { const b = ofWork(s, w); if (b) items.push(b); }
  return { items, skip };
}

export interface BatchLine { id: string; title: string; ok: boolean; msg: string }
export type BatchPick = Record<string, string>;
const ORDER: BatchKind[] = ['notice', 'request', 'work', 'ad'];
/** 고른 답을 차례로 처리한다. 활동력이나 자금이 모자라 처리하지 못한 일은 그대로 남는다 */
export function runBatch(s: GameState, pick: BatchPick): BatchLine[] {
  const list = batchList(s).items.filter((b) => pick[b.id] && b.opts.some((o) => o.id === pick[b.id])).sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind));
  return list.map((b) => { const r = b.w ? actWork(s, b.id, pick[b.id]) : resolveInbox(s, b.id, pick[b.id]); return { id: b.id, title: b.title, ok: r.ok, msg: r.msg }; });
}
/** 실행하기 전에 복사본으로 드는 돈과 활동력, 처리하지 못할 일을 헤아린다. 결과는 미리 알려 주지 않는다 */
export function batchCost(s: GameState, pick: BatchPick): { cash: number; ap: number; left: BatchLine[] } {
  const t = structuredClone(s), was = new Set(s.ledger.map((l) => l.key)), out = runBatch(t, pick);
  return { cash: t.ledger.filter((l) => !was.has(l.key) && l.amount < 0).reduce((n, l) => n - l.amount, 0), ap: Math.max(0, s.agency.ap - t.agency.ap), left: out.filter((l) => !l.ok) };
}
