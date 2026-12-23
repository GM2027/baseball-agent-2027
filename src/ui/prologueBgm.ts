/** 프롤로그 전용 BGM. 음원 파일 없이 Web Audio로 연주하는 15초짜리 창작곡이며, 소리를 낼 수 없는 환경에서는 조용히 넘어간다. */
let ctx: AudioContext | null = null;
let master: GainNode | null = null;

/** 브라우저 자동 재생 제한 때문에 게임 시작 버튼을 누른 순간에 불러 둔다 */
export function primeBgm() {
  try { ctx ??= new AudioContext(); void ctx.resume().catch(() => undefined); } catch { ctx = null; }
}

const LEVEL = 0.9;
const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);
/** 3초마다 바뀌는 화음: Dm9 → B♭maj7 → F → C → D(장조로 마무리) */
const CHORDS = [[38, 57, 60, 64, 65], [34, 57, 58, 62, 65], [41, 57, 60, 65, 67], [36, 55, 60, 64, 67], [38, 57, 62, 66, 69]];
const MELODY: [number, number][] = [[0.6, 69], [1.5, 72], [2.25, 74], [3.1, 77], [4.5, 74], [5.25, 70], [6.1, 72], [6.85, 77], [7.6, 79], [8.35, 81], [9.1, 79], [9.85, 76], [10.6, 72], [11.35, 74], [12.1, 78], [12.85, 81], [13.6, 86]];

function hall(c: AudioContext) {
  const n = Math.floor(c.sampleRate * 2.6), b = c.createBuffer(2, n, c.sampleRate);
  for (let ch = 0; ch < 2; ch++) { const d = b.getChannelData(ch); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n) ** 3; }
  const v = c.createConvolver(); v.buffer = b; return v;
}

/** 장면 1이 시작될 때 부른다 */
export function startBgm(muted: boolean) {
  if (!ctx || ctx.state === 'closed' || master) return;
  const c = ctx, t0 = c.currentTime + 0.05;
  const out = c.createGain(), dry = c.createGain(), wet = c.createGain(), room = hall(c), limit = c.createDynamicsCompressor();
  master = out;
  out.gain.value = muted ? 0 : LEVEL; dry.gain.value = 0.75; wet.gain.value = 0.5;
  dry.connect(out); room.connect(wet).connect(out); out.connect(limit).connect(c.destination);
  const voice = (type: OscillatorType, f: number, at: number, dur: number, peak: number, attack: number, cut: number, detune = 0) => {
    const o = c.createOscillator(), g = c.createGain(), l = c.createBiquadFilter();
    o.type = type; o.frequency.value = f; o.detune.value = detune; l.type = 'lowpass'; l.frequency.value = cut;
    g.gain.setValueAtTime(0.0001, t0 + at); g.gain.linearRampToValueAtTime(peak, t0 + at + attack); g.gain.exponentialRampToValueAtTime(0.0001, t0 + at + dur);
    o.connect(l).connect(g); g.connect(dry); g.connect(room); o.start(t0 + at); o.stop(t0 + at + dur + 0.05);
  };
  CHORDS.forEach((notes, i) => {
    const at = i * 3, dur = i === 4 ? 5 : 4.2;
    notes.forEach((n, k) => {
      if (k === 0) { voice('sine', hz(n), at, dur, 0.2, 0.5, 400); voice('triangle', hz(n + 12), at, dur, 0.06, 0.8, 500); return; }
      for (const d of [-7, 6]) voice('sawtooth', hz(n), at, dur, 0.022 + i * 0.004, 1.1, 700 + i * 260, d); // 뒤로 갈수록 밝아지는 현악
    });
  });
  for (const [at, n] of MELODY) { voice('triangle', hz(n), at, 2.6, 0.11, 0.012, 2200); voice('sine', hz(n + 12), at, 1.4, 0.03, 0.008, 5000); }
  for (const at of [0, 6, 9, 12]) voice('sine', at === 12 ? 49 : 55, at, 1.8, at === 12 ? 0.4 : 0.2, 0.02, 160); // 낮은 북
}

export function muteBgm(on: boolean) {
  if (ctx && master) { master.gain.cancelScheduledValues(ctx.currentTime); master.gain.setTargetAtTime(on ? 0 : LEVEL, ctx.currentTime, 0.08); }
}

/** 볼륨을 서서히 줄인 뒤 오디오를 닫는다 */
export function endBgm(seconds: number) {
  const c = ctx, m = master;
  ctx = master = null;
  if (!c) return;
  if (m) { const now = c.currentTime; m.gain.cancelScheduledValues(now); m.gain.setValueAtTime(m.gain.value, now); m.gain.linearRampToValueAtTime(0, now + seconds); }
  setTimeout(() => { void c.close().catch(() => undefined); }, m ? seconds * 1000 + 150 : 0);
}
