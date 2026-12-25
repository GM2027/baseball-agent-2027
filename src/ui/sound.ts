/** 짧은 효과음. 음원 파일 없이 브라우저에서 바로 만들며, 소리를 낼 수 없는 환경에서는 조용히 넘어간다. */
import type { GameState } from '../engine/types';
import { KR } from '../engine/intl';

export type Sfx = 'sign' | 'join' | 'pick' | 'tick' | 'up' | 'award' | 'fail' | 'notice' | 'open' | 'win' | 'lose' | 'champ' | 'tap' | 'tab' | 'close' | 'day' | 'done' | 'coin' | 'pay' | 'hurt';
export type Volume = 'off' | 'low' | 'on';
const KEY = 'ba27:sound', GAIN: Record<Volume, number> = { off: 0, low: 0.35, on: 0.9 };
export const volumeOf = (): Volume => { try { const v = localStorage.getItem(KEY); return v === 'off' || v === 'low' ? v : 'on'; } catch { return 'on'; } };
export const setVolume = (v: Volume) => { try { localStorage.setItem(KEY, v); } catch { /* 저장소 차단 환경 */ } play('notice'); };

/** [음 높이(Hz), 시작(초), 길이(초), 크기, 파형] */
type Note = [number, number, number, number, OscillatorType?];
const NOTES: Record<Sfx, Note[]> = {
  sign: [[523, 0, 0.16, 0.2], [659, 0.09, 0.18, 0.2], [784, 0.18, 0.5, 0.24], [1568, 0.18, 0.4, 0.05]],
  join: [[440, 0, 0.14, 0.18], [659, 0.1, 0.36, 0.2]],
  pick: [[392, 0, 0.18, 0.2, 'triangle'], [587, 0.13, 0.18, 0.2, 'triangle'], [784, 0.26, 0.7, 0.24, 'triangle'], [988, 0.26, 0.6, 0.1]],
  tick: [[330, 0, 0.12, 0.08]],
  up: [[392, 0, 0.2, 0.18, 'triangle'], [523, 0.14, 0.2, 0.18, 'triangle'], [659, 0.28, 0.2, 0.2, 'triangle'], [784, 0.42, 1, 0.24, 'triangle'], [1047, 0.42, 1, 0.12], [523, 0.42, 1, 0.1]],
  award: [[784, 0, 0.14, 0.16], [1175, 0.11, 0.45, 0.16]],
  fail: [[294, 0, 0.18, 0.18, 'triangle'], [220, 0.14, 0.34, 0.18, 'triangle']],
  // 자주 나는 소리는 작고 짧게: 버튼, 탭과 메뉴, 닫기, 날짜 진행
  tap: [[1050, 0, 0.035, 0.045]],
  tab: [[880, 0, 0.04, 0.045], [1175, 0.03, 0.05, 0.04]],
  close: [[880, 0, 0.04, 0.04], [660, 0.03, 0.05, 0.04]],
  day: [[523, 0, 0.06, 0.07, 'triangle'], [659, 0.06, 0.09, 0.07, 'triangle']],
  // 처리 완료와 저장, 돈이 들어올 때와 나갈 때, 소속 선수의 부상
  done: [[784, 0, 0.09, 0.1], [1047, 0.07, 0.18, 0.1]],
  coin: [[1319, 0, 0.07, 0.09], [1760, 0.06, 0.24, 0.09]],
  pay: [[660, 0, 0.09, 0.1, 'triangle'], [494, 0.08, 0.2, 0.1, 'triangle']],
  hurt: [[262, 0, 0.2, 0.16, 'triangle'], [208, 0.18, 0.45, 0.16, 'triangle']],
  // 국제대회: 개막 팡파르, 승리, 패배, 우승
  open: [[523, 0, 0.16, 0.18, 'triangle'], [523, 0.16, 0.1, 0.16, 'triangle'], [698, 0.28, 0.2, 0.2, 'triangle'], [880, 0.46, 0.7, 0.22, 'triangle'], [1047, 0.46, 0.6, 0.08]],
  win: [[587, 0, 0.12, 0.18, 'triangle'], [740, 0.1, 0.12, 0.18, 'triangle'], [880, 0.2, 0.5, 0.22, 'triangle'], [1175, 0.2, 0.4, 0.07]],
  lose: [[440, 0, 0.22, 0.14, 'triangle'], [392, 0.2, 0.22, 0.14, 'triangle'], [330, 0.4, 0.6, 0.15, 'triangle']],
  champ: [[523, 0, 0.16, 0.18, 'triangle'], [659, 0.14, 0.16, 0.18, 'triangle'], [784, 0.28, 0.16, 0.2, 'triangle'], [1047, 0.42, 0.34, 0.22, 'triangle'], [880, 0.78, 0.18, 0.18, 'triangle'], [1047, 0.96, 1.4, 0.24, 'triangle'], [784, 0.96, 1.4, 0.12, 'triangle'], [1319, 0.96, 1.2, 0.1], [523, 0.96, 1.4, 0.1]],
  notice: [[659, 0, 0.12, 0.12], [880, 0.09, 0.24, 0.12]],
};
let ctx: AudioContext | null = null, last = -1e9;
/** 방금 다른 소리가 났으면 넘어간다. 한 번 눌러 여러 소리가 겹치지 않게 한다 */
export const playQuiet = (name: Sfx) => { if (performance.now() - last > 200) play(name); };
/** 누른 곳에 맞는 소리 */
export function tapOf(el: Element): Sfx {
  const t = `${el.getAttribute('aria-label') ?? ''} ${el.textContent ?? ''}`.trim();
  return el.matches('[role=tab]') || el.closest('nav') ? 'tab' : /^(닫기|취소|이전)$/.test(t) ? 'close' : 'tap';
}
/** 화면의 모든 버튼에 누르는 소리를 붙인다. 그 버튼의 동작이 다른 소리를 냈으면 내지 않는다 */
export function wireTaps() {
  document.addEventListener('click', (e) => {
    const el = e.target instanceof Element ? e.target.closest('button, a[href], summary, [role=tab], input[type=checkbox], input[type=radio]') : null;
    if (el) { const x = tapOf(el); setTimeout(() => playQuiet(x), 0); }
  }, true);
}
export function play(name: Sfx) {
  last = performance.now();
  const v = GAIN[volumeOf()];
  // 사용자가 화면을 누르기 전에는 소리를 내지 않는다
  if (!v || typeof AudioContext === 'undefined' || navigator.userActivation?.hasBeenActive === false) return;
  try {
    const c = (ctx ??= new AudioContext()), run = () => {
      const t0 = c.currentTime + 0.02, out = c.createGain();
      out.gain.value = v; out.connect(c.destination);
      for (const [hz, at, len, g, type] of NOTES[name]) {
        const o = c.createOscillator(), e = c.createGain(), t = t0 + at;
        o.type = type ?? 'sine'; o.frequency.value = hz;
        e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(g, t + 0.012); e.gain.exponentialRampToValueAtTime(0.0001, t + len);
        o.connect(e); e.connect(out); o.start(t); o.stop(t + len + 0.03);
      }
    };
    if (c.state === 'running') run(); else void c.resume().then(run).catch(() => undefined);
  } catch { /* 소리를 낼 수 없는 환경 */ }
}

/** 날짜가 지나며 치른 국제대회의 소리. 개막한 날에는 개막 소리 뒤에 첫 경기 결과가 이어진다 */
export function cupSound(a: GameState, b: GameState): Sfx[] {
  const t = b.intl?.[0], was = a.intl?.find((x) => x.y === t?.y && x.k === t?.k);
  if (!t || a.id !== b.id || a.date === b.date) return [];
  const g = t.games.slice(was?.games.length ?? 0).filter((x) => x.a === KR || x.b === KR).at(-1);
  if (t.win === KR && was?.win !== KR) return ['champ'];
  return [...(was?.games.length || !t.games.length ? [] : ['open' as const]), ...(g ? [(g.a === KR) === g.as > g.bs ? 'win' as const : 'lose' as const] : [])];
}
const count = (s: GameState) => ({ deals: s.negotiations.filter((n) => n.status === '타결').map((n) => n.id), mine: Object.values(s.players).filter((p) => p.agencyId === 'me').length, wait: s.inbox.filter((i) => i.blocking).map((i) => i.id) });
/** 행동 전후의 게임을 비교해 알맞은 소리를 고른다. 성장과 업적은 축하 화면에서 따로 낸다 */
export function soundOf(a: GameState, b: GameState, failed: boolean): Sfx | null {
  const x = count(a), y = count(b);
  if (y.deals.some((id) => !x.deals.includes(id))) return 'sign';
  if (b.date === a.date && y.mine > x.mine) return 'join';
  if (failed) return 'fail';
  // 처리한 일로 돈이 오갔을 때
  if (a.id === b.id && a.date === b.date && a.agency.cash !== b.agency.cash) return b.agency.cash > a.agency.cash ? 'coin' : 'pay';
  return y.wait.some((id) => !x.wait.includes(id)) ? 'notice' : null;
}
const mine = (s: GameState) => Object.values(s.players).filter((p) => p.agencyId === 'me');
/** 날짜를 진행했을 때의 소리. 가장 중요한 일 하나만 고르고, 별일이 없으면 짧은 진행 소리를 낸다 */
export function daySound(a: GameState, b: GameState): Sfx[] {
  if (a.date === b.date) return [];
  const cup = cupSound(a, b); if (cup.length) return cup;
  const now = mine(b).filter((p) => a.players[p.id]);
  if (now.some((p) => p.injury && !a.players[p.id].injury)) return ['hurt'];
  if (now.some((p) => p.awards.length > a.players[p.id].awards.length)) return ['award'];
  if (b.news.some((n) => n.date > a.date && n.category === '리그' && /정규시즌 개막$|시즌 우승$/.test(n.title))) return ['open'];
  return [soundOf(a, b, false) ?? 'day'];
}
