/** IndexedDB 저장소. 슬롯마다 수동 저장과 자동 저장을 따로 보관한다. */
import type { GameState } from '../engine/types';
import { VERSION } from '../engine/data/config';
import { upgrade } from './migrate';

export const SLOTS = [1, 2, 3, 4, 5];
export type SaveKind = 'manual' | 'auto';
/** start는 에디터로 만든 초기 데이터베이스, backup은 고치기 전에 자동으로 남긴 사본 */
export type MetaKind = SaveKind | 'start' | 'backup';
export interface SaveMeta {
  key: string; slot: number; kind: MetaKind; /** 백업한 이유 */ note?: string; /** 저장한 게임 버전 */ app?: string; gameId: string; agent: string; agency: string; date: string; savedAt: string; cash: number; reputation: number; clients: number;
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

async function put(s: GameState, key: string, kind: MetaKind, x: Partial<SaveMeta> = {}): Promise<SaveMeta> {
  const savedAt = new Date().toISOString();
  const meta: SaveMeta = {
    key, slot: s.slot, kind, app: VERSION, gameId: s.id, agent: s.agent.name, agency: s.agency.name, date: s.date, savedAt,
    cash: s.agency.cash, reputation: s.agency.reputation, clients: Object.values(s.players).filter((p) => p.agencyId === 'me').length, ...x,
  };
  await tx('readwrite', (saves, m) => { saves.put({ ...s, savedAt }, meta.key); m.put(meta); });
  return meta;
}
export const save = (s: GameState, kind: SaveKind) => put(s, keyOf(s.slot, kind), kind);
/** 초기 데이터베이스를 이름으로 저장한다. 같은 이름이면 덮어쓴다 */
export const saveStart = (s: GameState, name: string) => put(s, `start-${name}`, 'start', { agency: name });
export const START_MAX = 5, BACKUP_MAX = 8;
/** 고치기 전의 사본을 남긴다. 오래된 것부터 지워 정해진 수만 둔다 */
export async function backup(s: GameState, note: string, key = `backup-${Date.now()}`, x: Partial<SaveMeta> = {}) {
  await put(s, key, 'backup', { note, ...x });
  const old = (await listOf('backup')).slice(BACKUP_MAX);
  for (const m of old) await remove(m.key);
}
export async function load(key: string): Promise<GameState> {
  const raw = await tx<unknown>('readonly', (saves) => saves.get(key));
  if (!raw) throw new Error('저장 데이터를 찾을 수 없습니다.');
  // 이전 버전에서 저장한 게임은 새 버전에 맞게 바꾸기 전에 원본을 남긴다. 백업하지 못해도 여는 것은 막지 않는다
  const meta = await tx<SaveMeta | undefined>('readonly', (_s, m) => m.get(key));
  if (meta && (meta.kind === 'manual' || meta.kind === 'auto') && meta.app !== VERSION) await backup(raw as GameState, `${meta.app ? `v${meta.app}` : '이전 버전'}에서 업데이트하기 전`, `backup-${VERSION}-${key}`, { app: meta.app }).catch(() => undefined);
  return upgrade(raw);
}
const all = () => tx<SaveMeta[]>('readonly', (_s, m) => m.getAll());
/** 저장 슬롯에 있는 게임 */
export const list = async () => (await all()).filter((m) => m.kind === 'manual' || m.kind === 'auto');
/** 최근 것부터 */
export const listOf = async (kind: MetaKind) => (await all()).filter((m) => m.kind === kind).sort((a, b) => (a.savedAt < b.savedAt ? 1 : -1));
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
