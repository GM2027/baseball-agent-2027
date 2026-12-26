/** 화면과 엔진을 잇는 단일 저장소. 엔진 동작은 복사본에서 실행하고 성공했을 때만 반영한다. */
import { useSyncExternalStore } from 'react';
import type { GameState } from '../engine/types';
import * as db from '../save/db';
import { daySound, play, playQuiet, soundOf } from './sound';
import { setClubs } from '../engine/data/teams';

interface Toast { id: number; text: string; tone: 'ok' | 'bad' | 'info' }
interface AppState { game: GameState | null; toasts: Toast[]; savedAt: string | null; saveError: string | null; intro: GameState | null; leaving: boolean; /** 튜토리얼 단계. 저장하지 않는다 */ tour: number | null; /** 열려 있는 에디터 */ editor: EditorAt | null }
export interface EditorAt { tab?: 'player' | 'roster'; id?: string }

let state: AppState = { game: null, toasts: [], savedAt: null, saveError: null, intro: null, leaving: false, tour: null, editor: null };
const subs = new Set<() => void>();
const set = (p: Partial<AppState>) => { state = { ...state, ...p }; subs.forEach((f) => f()); };
const sub = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };

export const useApp = () => useSyncExternalStore(sub, () => state);
export const useGame = () => useApp().game!;

let tid = 0;
export function toast(text: string, tone: Toast['tone'] = 'info') {
  if (!text) return;
  if (tone !== 'info') playQuiet(tone === 'bad' ? 'fail' : 'done');
  const id = ++tid;
  set({ toasts: [...state.toasts.slice(-2), { id, text, tone }] });
  setTimeout(() => dismiss(id), 5200);
}
export const dismiss = (id: number) => set({ toasts: state.toasts.filter((t) => t.id !== id) });

/* ---------- 자동 저장 ---------- */
const AUTO_KEY = 'ba27:autosave';
const THEME_KEY = 'ba27:theme';
export type Theme = 'dark' | 'light';
export const themeOf = (): Theme => (document.documentElement.dataset.theme === 'light' ? 'light' : 'dark');
/** 화면 모드를 바꾸고 이 브라우저에 기억한다. 첫 적용은 index.html에서 한다. */
export const setTheme = (t: Theme) => {
  document.documentElement.dataset.theme = t;
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', t === 'light' ? '#f8fafc' : '#0a1428');
  try { localStorage.setItem(THEME_KEY, t); } catch { /* 저장소 차단 환경 */ }
  set({});
};
export const autosaveOn = () => { try { return localStorage.getItem(AUTO_KEY) !== 'off'; } catch { return true; } };
export const setAutosave = (on: boolean) => { try { localStorage.setItem(AUTO_KEY, on ? 'on' : 'off'); } catch { /* 저장소 차단 환경 */ } set({}); };
let timer: ReturnType<typeof setTimeout> | undefined;
let dirty = false;
// 저장 요청을 순서대로 처리해 오래된 상태가 최신 저장을 덮지 않게 한다
let queue: Promise<unknown> = Promise.resolve();
function write(game: GameState, kind: db.SaveKind): Promise<void> {
  const job = queue.then(() => db.save(game, kind)).then((m) => set({ savedAt: m.savedAt, saveError: null }));
  queue = job.catch(() => undefined);
  return job;
}
export function flush() {
  clearTimeout(timer);
  if (!dirty || !state.game || !autosaveOn()) return;
  dirty = false;
  write(state.game, 'auto').catch((e: Error) => { dirty = true; set({ saveError: e.message }); });
}
if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => { if (document.hidden) flush(); });

function commit(game: GameState) {
  set({ game });
  dirty = true;
  clearTimeout(timer);
  timer = setTimeout(flush, 500);
}

/** 엔진 함수를 실행한다. 예외가 나면 게임 상태는 그대로 유지된다. */
export function act<T>(fn: (s: GameState) => T, opt: { silent?: boolean; /** 날짜 진행처럼 알림은 따로 띄우고 소리만 낼 때 */ day?: boolean } = {}): T | undefined {
  if (!state.game) return undefined;
  const next = structuredClone(state.game);
  try {
    const was = state.game, r = fn(next);
    commit(next);
    if (!opt.silent) { const x = soundOf(was, next, !!r && typeof r === 'object' && 'ok' in r && r.ok === false); if (x) play(x); }
    if (opt.day) daySound(was, next).forEach((x, i) => (i ? setTimeout(() => play(x), i * 1100) : play(x)));
    if (!opt.silent && r && typeof r === 'object' && 'msg' in r) {
      const x = r as { ok?: boolean; msg: string };
      toast(x.msg, x.ok === false ? 'bad' : 'ok');
    } else if (!opt.silent && typeof r === 'string') toast(r, 'bad');
    return r;
  } catch (e) {
    console.error(e);
    toast(`처리하지 못했습니다: ${(e as Error).message}`, 'bad');
    return undefined;
  }
}

/* 새 게임: 프롤로그가 끝나거나 건너뛰면 에이전시 화면으로 들어간다. savedAt이 null이면 아직 저장되지 않은 게임이다. */
let introSaved: string | null = null;
export function playIntro(g: GameState, savedAt: string | null) { introSaved = savedAt; set({ intro: g }); }
export function enterIntro() {
  const g = state.intro;
  if (!g || state.game) return;
  if (introSaved) openGame({ ...g, savedAt: introSaved }); else commit(g);
  go('home');
}
export const endIntro = () => set({ intro: null, tour: state.game ? 0 : null });
export const setTour = (tour: number | null) => set({ tour });
/** 게임 안에서 열면 현재 커리어를, 시작 화면에서 열면 초기 데이터베이스를 고친다 */
export const openEditor = (at: EditorAt = {}) => { if (state.game) closePlayer(); set({ editor: at }); };
export const closeEditor = () => { setClubs(state.game ?? undefined); set({ editor: null }); };
export const startTour = () => { go('home'); setTour(0); };
export function openGame(g: GameState) { setClubs(g); dirty = false; set({ game: g, savedAt: g.savedAt, saveError: null, tour: null, editor: null }); }
/** 시작화면으로 나간다. 자동 저장이 켜져 있으면 저장이 끝난 뒤에 나가고, 실패하면 게임에 남는다(force 제외). */
let fresh = false;
/** 새 커리어를 고르고 나왔으면 시작 화면이 바로 새 게임을 연다 */
export const takeFresh = () => { const f = fresh; fresh = false; return f; };
/** 되돌릴 수 없는 결정 앞에서 지금 게임을 백업한다. 저장소를 쓸 수 없어도 막지 않는다 */
export const safeCopy = async (note: string) => { if (state.game) await db.backup(state.game, note).catch(() => undefined); };
export async function exitGame(force = false, again = false) {
  fresh = again;
  clearTimeout(timer);
  if (dirty && state.game && autosaveOn()) {
    dirty = false;
    try { await write(state.game, 'auto'); } catch (e) {
      dirty = true;
      set({ saveError: (e as Error).message });
      if (!force) { toast('저장하지 못해 나가지 않았습니다. 설정에서 JSON으로 내보내 두세요.', 'bad'); return; }
    }
  }
  setClubs();
  dirty = false;
  set({ game: null, leaving: false, tour: null, editor: null });
  go('home');
}
/** 저장되지 않은 진행이 있으면 먼저 묻는다 */
export function requestExit() { if (dirty && !autosaveOn()) set({ leaving: true }); else void exitGame(); }
export const cancelExit = () => set({ leaving: false });
export function replaceGame(g: GameState) { setClubs(g); commit(g); }

export async function manualSave(slot: number): Promise<boolean> {
  if (!state.game) return false;
  if (slot !== state.game.slot) set({ game: { ...state.game, slot } });
  dirty = false;
  try { await write(state.game!, 'manual'); toast(`슬롯 ${slot}에 저장했습니다.`, 'ok'); return true; } catch (e) { dirty = true; toast(`저장하지 못했습니다: ${(e as Error).message}`, 'bad'); return false; }
}

/* ---------- 해시 라우팅: 뒤로 가기로 선수 창이 닫힌다 ---------- */
export type View = 'home' | 'clients' | 'scout' | 'nego' | 'fa' | 'news' | 'settings';
export type CardTab = 'info' | 'record' | 'deal';
/** v1.3까지의 화면 주소 */
const MOVED: Record<string, View> = { market: 'scout', league: 'news', agency: 'home' };
const read = () => (typeof location === 'undefined' ? '' : location.hash);
const parts = () => read().replace(/^#\/?/, '').split('/');
const hashSub = (f: () => void) => { window.addEventListener('hashchange', f); return () => window.removeEventListener('hashchange', f); };
export function useRoute(): { view: View; player: string | null; tab: CardTab } {
  const [v, p, t] = useSyncExternalStore(hashSub, read).replace(/^#\/?/, '').split('/');
  return { view: MOVED[v] ?? ((v || 'home') as View), player: p || null, tab: t === 'deal' || t === 'record' ? t : 'info' };
}
/** 에이전시와 야구 뉴스 화면에서 보고 있는 탭. 메뉴로 옮기면 첫 탭으로 돌아간다 */
const FIRST: Partial<Record<View, string>> = { home: 'now', news: 'news', clients: 'home' };
let tabs = FIRST;
const tabSubs = new Set<() => void>();
const tabSub = (f: () => void) => { tabSubs.add(f); return () => { tabSubs.delete(f); }; };
export const setTab = (v: View, t: string) => { tabs = { ...tabs, [v]: t }; tabSubs.forEach((f) => f()); };
export const useTab = (v: 'home' | 'news' | 'clients') => useSyncExternalStore(tabSub, () => tabs[v]!);
export const goTab = (v: View, t = FIRST[v]) => { if (t) setTab(v, t); location.hash = `/${v}`; window.scrollTo(0, 0); };
export const go = (v: View) => goTab(v);
export const openPlayer = (id: string, tab?: CardTab) => { location.hash = `/${parts()[0] || 'home'}/${id}${tab ? `/${tab}` : ''}`; };
export const closePlayer = () => { location.hash = `/${parts()[0] || 'home'}`; };

export function download(name: string, data: BlobPart, type: string) {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const a = document.createElement('a');
  a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
/** 구단 로고: 전체가 보이게 정사각형 안에 맞추고 투명한 배경을 살린다 */
export async function shrinkLogo(file: Blob): Promise<string> {
  const bmp = await createImageBitmap(file).catch(() => { throw new Error('로고 이미지를 읽을 수 없습니다.'); });
  const size = 208, k = Math.min(size / bmp.width, size / bmp.height), w = bmp.width * k, h = bmp.height * k, c = document.createElement('canvas');
  c.width = c.height = size;
  const x = c.getContext('2d')!;
  x.imageSmoothingQuality = 'high';
  x.drawImage(bmp, (size - w) / 2, (size - h) / 2, w, h);
  return c.toDataURL('image/webp', 0.9);
}
/** 업로드한 사진을 저장에 부담 없는 크기로 줄인다 */
export async function shrinkPhoto(file: Blob): Promise<string> {
  const bmp = await createImageBitmap(file).catch(() => { throw new Error('이미지를 읽을 수 없습니다.'); });
  const size = 200, k = Math.max(size / bmp.width, size / bmp.height);
  const c = document.createElement('canvas');
  c.width = c.height = size;
  c.getContext('2d')!.drawImage(bmp, (size - bmp.width * k) / 2, Math.min(0, (size - bmp.height * k) * 0.25), bmp.width * k, bmp.height * k);
  return c.toDataURL('image/jpeg', 0.82);
}
