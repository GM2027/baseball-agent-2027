/** 짧은 효과음. 음원 파일 없이 브라우저에서 바로 만들며, 소리를 낼 수 없는 환경에서는 조용히 넘어간다. */
import type { GameState } from '../engine/types';

export type Sfx = 'sign' | 'join' | 'pick' | 'tick' | 'up' | 'award' | 'fail' | 'notice';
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
  notice: [[659, 0, 0.12, 0.12], [880, 0.09, 0.24, 0.12]],
};
let ctx: AudioContext | null = null;
export function play(name: Sfx) {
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

const count = (s: GameState) => ({ deals: s.negotiations.filter((n) => n.status === '타결').map((n) => n.id), mine: Object.values(s.players).filter((p) => p.agencyId === 'me').length, wait: s.inbox.filter((i) => i.blocking).map((i) => i.id) });
/** 행동 전후의 게임을 비교해 알맞은 소리를 고른다. 성장과 업적은 축하 화면에서 따로 낸다 */
export function soundOf(a: GameState, b: GameState, failed: boolean): Sfx | null {
  const x = count(a), y = count(b);
  if (y.deals.some((id) => !x.deals.includes(id))) return 'sign';
  if (b.date === a.date && y.mine > x.mine) return 'join';
  if (failed) return 'fail';
  return y.wait.some((id) => !x.wait.includes(id)) ? 'notice' : null;
}
