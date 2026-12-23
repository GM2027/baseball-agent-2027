/** 모의 주문 기록을 이 브라우저(localStorage)에 보관하고 엔진의 기능 잠금에 반영한다. 게임 저장(IndexedDB)과는 완전히 분리돼 있다. */
import { useSyncExternalStore } from 'react';
import { features } from '../engine/features';
import { emptyShop, owns, parseShop, type ShopState } from './shop';

const KEY = 'ba27:dlc-test';
const subs = new Set<() => void>();
let state: ShopState = emptyShop();

function read(): ShopState {
  let raw: string | null = null;
  try { raw = localStorage.getItem(KEY); } catch { return state; }
  const s = parseShop(raw);
  if (s) return s;
  // 깨진 기록은 지우지 않고 옆에 남겨 둔 뒤 새로 시작한다
  try { localStorage.setItem(`${KEY}:broken`, raw!); } catch { /* 저장 공간 부족 */ }
  return emptyShop();
}
function use(s: ShopState) {
  state = s;
  features.global = owns(s, 'global');
  features.editor = owns(s, 'live');
  subs.forEach((f) => f());
}
/** 최신 기록을 다시 읽어 바꾼 뒤 저장한다. 저장하지 못하면 아무것도 바뀌지 않는다. */
export function change<T>(fn: (s: ShopState, now: string) => T): T {
  const next = structuredClone(read()), r = fn(next, new Date().toISOString());
  try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { throw new Error('이 브라우저에 주문 기록을 저장할 수 없습니다.'); }
  use(next);
  return r;
}
export const useShop = () => useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => state);
use(read());
// 다른 탭에서 승인하거나 회수한 권한도 바로 반영한다
if (typeof window !== 'undefined') window.addEventListener('storage', (e) => { if (e.key === KEY || e.key === null) use(read()); });
