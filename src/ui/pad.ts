/** 엔딩의 배경음악. 음원 파일 없이 느린 화음을 만들어 낸다. 설정의 효과음 크기를 따른다 */
import type { EndingId } from '../engine/types';
import { volumeOf } from './sound';

/** 엔딩마다 다른 네 화음(Hz). 6.5초씩 차례로 바뀐다 */
const CHORDS: Record<EndingId, number[][]> = {
  legend: [[130.8, 196, 261.6, 329.6, 493.9], [174.6, 220, 261.6, 349.2, 440], [146.8, 220, 293.7, 349.2, 523.3], [196, 246.9, 293.7, 392, 587.3]],
  success: [[146.8, 220, 293.7, 370, 554.4], [123.5, 185, 246.9, 293.7, 440], [196, 246.9, 293.7, 392, 493.9], [220, 277.2, 329.6, 440, 554.4]],
  mentor: [[174.6, 220, 261.6, 349.2, 392], [146.8, 220, 293.7, 349.2, 440], [116.5, 233.1, 293.7, 349.2, 440], [130.8, 196, 261.6, 329.6, 392]],
  successor: [[164.8, 246.9, 329.6, 392, 493.9], [130.8, 196, 261.6, 329.6, 392], [196, 246.9, 293.7, 392, 440], [146.8, 220, 293.7, 370, 440]],
  failure: [[110, 164.8, 220, 261.6, 329.6], [87.3, 174.6, 220, 261.6, 349.2], [146.8, 174.6, 220, 293.7, 349.2], [82.4, 164.8, 207.7, 246.9, 329.6]],
  retirement: [[155.6, 233.1, 311.1, 392, 466.2], [130.8, 196, 261.6, 311.1, 466.2], [103.8, 207.7, 261.6, 311.1, 392], [116.5, 233.1, 293.7, 349.2, 466.2]],
};
const STEP = 6.5, LONG = 56;
let ctx: AudioContext | null = null, out: GainNode | null = null, level = 0;

export function startPad(id: EndingId) {
  endPad(0.2);
  const v = volumeOf(); level = v === 'off' ? 0 : v === 'low' ? 0.35 : 0.8;
  if (!level || typeof AudioContext === 'undefined' || navigator.userActivation?.hasBeenActive === false) return;
  try {
    const c = ctx = new AudioContext(), g = out = c.createGain(), f = c.createBiquadFilter();
    f.type = 'lowpass'; f.frequency.value = 1100; g.connect(f); f.connect(c.destination);
    const t0 = c.currentTime + 0.05; g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(level, t0 + 3);
    for (let k = 0; k * STEP < LONG; k++) CHORDS[id][k % 4].forEach((hz, i) => {
      const o = c.createOscillator(), e = c.createGain(), t = t0 + k * STEP + i * 0.16;
      o.type = i < 2 ? 'triangle' : 'sine'; o.frequency.value = hz; o.detune.value = (i % 2 ? 1 : -1) * 3;
      e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(i < 2 ? 0.07 : 0.05, t + 2); e.gain.linearRampToValueAtTime(0, t + STEP + 1.6);
      o.connect(e); e.connect(g); o.start(t); o.stop(t + STEP + 1.7);
    });
    void c.resume().catch(() => undefined);
  } catch { ctx = out = null; }
}
export function mutePad(on: boolean) { if (ctx && out) { out.gain.cancelScheduledValues(ctx.currentTime); out.gain.setTargetAtTime(on ? 0 : level, ctx.currentTime, 0.1); } }
export function endPad(seconds: number) {
  const c = ctx, g = out; ctx = out = null; if (!c || !g) return;
  g.gain.cancelScheduledValues(c.currentTime); g.gain.setTargetAtTime(0, c.currentTime, seconds / 4);
  setTimeout(() => { void c.close().catch(() => undefined); }, seconds * 1000 + 100);
}
