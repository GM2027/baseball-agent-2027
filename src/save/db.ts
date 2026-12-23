/** IndexedDB 저장소. 슬롯마다 수동 저장과 자동 저장을 따로 보관한다. */
import type { GameState } from '../engine/types';
import { upgrade } from './migrate';

export const SLOTS = [1, 2, 3, 4, 5];
export type SaveKind = 'manual' | 'auto';
export interface SaveMeta {
  key: string; slot: number; kind: SaveKind; gameId: string; agent: string; agency: string; date: string; savedAt: string; cash: number; reputation: number; clients: number;
}

const DB = 'baseball-agent-2027';
let handle: Promise<IDBDatabase> | null = null;

function open(): Promise<IDBDatabase> {
  handle ??= new Promise<IDBDatabase>((ok, fail) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => {
      const db = r.result;
      if (!db.objectStoreNames.contains('saves')) db.createObjectStore('saves');
      if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta', { keyPath: 'key' });
    };
    r.onsuccess = () => { r.result.onversionchange = () => { r.result.close(); handle = null; }; ok(r.result); };
    r.onerror = () => { handle = null; fail(r.error ?? new Error('저장소를 열 수 없습니다.')); };
  });
  return handle;
}

async function tx<T>(mode: IDBTransactionMode, run: (saves: IDBObjectStore, meta: IDBObjectStore) => IDBRequest<T> | void): Promise<T> {
  const db = await open();
  return new Promise<T>((ok, fail) => {
    // 본문과 목록 정보를 한 트랜잭션으로 기록해 둘 중 하나만 남는 일을 막는다
    const t = db.transaction(['saves', 'meta'], mode);
    const r = run(t.objectStore('saves'), t.objectStore('meta'));
    t.oncomplete = () => ok((r ? r.result : undefined) as T);
    t.onerror = () => fail(t.error ?? new Error('저장 오류'));
    t.onabort = () => fail(t.error ?? new Error('저장이 중단됐습니다. 저장 공간을 확인하세요.'));
  });
}

export const keyOf = (slot: number, kind: SaveKind) => `${kind}-${slot}`;

export async function save(s: GameState, kind: SaveKind): Promise<SaveMeta> {
  const savedAt = new Date().toISOString();
  const meta: SaveMeta = {
    key: keyOf(s.slot, kind), slot: s.slot, kind, gameId: s.id, agent: s.agent.name, agency: s.agency.name, date: s.date, savedAt,
    cash: s.agency.cash, reputation: s.agency.reputation, clients: Object.values(s.players).filter((p) => p.agencyId === 'me').length,
  };
  await tx('readwrite', (saves, m) => { saves.put({ ...s, savedAt }, meta.key); m.put(meta); });
  return meta;
}
export async function load(key: string): Promise<GameState> {
  const raw = await tx<unknown>('readonly', (saves) => saves.get(key));
  if (!raw) throw new Error('저장 데이터를 찾을 수 없습니다.');
  return upgrade(raw);
}
export const list = () => tx<SaveMeta[]>('readonly', (_s, m) => m.getAll());
export const remove = (key: string) => tx<undefined>('readwrite', (saves, m) => { saves.delete(key); m.delete(key); });

/* ---------- JSON 내보내기·불러오기 ---------- */
export const toJson = (s: GameState) => JSON.stringify({ app: 'baseball-agent-2027', exportedAt: new Date().toISOString(), save: s });
export function fromJson(text: string, slot: number): GameState {
  let data: unknown;
  try { data = JSON.parse(text); } catch { throw new Error('JSON 파일을 읽을 수 없습니다.'); }
  const d = data as { app?: string; save?: unknown } | null;
  if (d?.app !== 'baseball-agent-2027' || !d.save) throw new Error('BASEBALL AGENT 2027 저장 파일이 아닙니다.');
  return { ...upgrade(d.save), slot };
}
