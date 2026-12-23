/** 프롤로그 전용 BGM. 음원 파일 없이 Web Audio로 연주하는 40초짜리 창작곡이며, 소리를 낼 수 없는 환경에서는 조용히 넘어간다. */
let ctx: AudioContext | null = null;
let master: GainNode | null = null;

/** 브라우저 자동 재생 제한 때문에 게임 시작 버튼을 누른 순간에 불러 둔다 */
export function primeBgm() {
  try { ctx ??= new AudioContext(); void ctx.resume().catch(() => undefined); } catch { ctx = null; }
}

const LEVEL = 0.9;
const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);
/** 3초마다 바뀌는 화음. 장면은 두 화음(6초)마다 넘어가고 36초의 D장조에서 로고가 나온다 */
const CHORDS = [
  [38, 57, 60, 64, 65], [34, 57, 58, 62, 65], // 새벽 야구장
  [41, 57, 60, 65, 67], [36, 55, 60, 64, 67], // 훈련
  [38, 57, 60, 64, 65], [34, 57, 58, 62, 65], // 사무실
  [41, 57, 60, 65, 69], [36, 55, 60, 64, 67], // 스카우팅
  [43, 58, 62, 65, 70], [34, 58, 62, 65, 69], // 계약
  [41, 60, 65, 69, 72], [36, 60, 64, 67, 74], // 우승
  [38, 57, 62, 66, 69], // 로고
];
/** 장면별 세기. 사무실에서 한 번 가라앉았다가 우승까지 커진다 */
const SWELL = [0.7, 0.7, 0.85, 0.9, 0.7, 0.75, 0.95, 1, 1.1, 1.2, 1.4, 1.5, 1.35];
const MELODY: [number, number][] = [
  [0.75, 69], [2.25, 72], [3.75, 74], [5.25, 70],
  [6, 72], [7.5, 77], [8.25, 76], [9, 79], [10.5, 76], [11.25, 72],
  [12.75, 69], [14.25, 72], [15.75, 74], [17.25, 77],
  [18, 77], [18.75, 79], [19.5, 81], [21, 79], [22.5, 76], [23.25, 74],
  [24, 74], [25.5, 77], [26.25, 79], [27, 81], [28.5, 82], [29.25, 81],
  [30, 84], [31.5, 81], [32.25, 84], [33, 86], [34.5, 84], [35.25, 79],
  [36, 78], [36.75, 81], [37.5, 86],
];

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
    const at = i * 3, last = i === CHORDS.length - 1, dur = last ? 6.4 : 4.2, w = SWELL[i];
    notes.forEach((n, k) => {
      if (k === 0) { voice('sine', hz(n), at, dur, 0.19 * w, i ? 0.35 : 1.4, 400); voice('triangle', hz(n + 12), at, dur, 0.055 * w, 0.8, 500); return; }
      for (const d of [-7, 6]) voice('sawtooth', hz(n), at, dur, 0.026 * w, last ? 0.5 : 1.1, 500 + w * 900, d);
    });
    // 스카우팅부터 우승까지는 화음을 풀어 앞으로 나아가는 느낌을 준다
    if (at >= 18 && !last) for (let k = 0; k < 8; k++) voice('triangle', hz(notes[1 + [0, 2, 1, 3][k % 4]] + 12), at + k * 0.375, 0.9, 0.028 * w, 0.01, 2600);
  });
  for (const [at, n] of MELODY) { const w = at >= 30 ? 1.25 : 1; voice('triangle', hz(n), at, at >= 36 ? 3.6 : 2.6, 0.1 * w, 0.012, 2200); voice('sine', hz(n + 12), at, 1.4, 0.028 * w, 0.008, 5000); }
  // 낮은 북: 장면이 바뀌는 순간에 울린다
  for (const [at, v] of [[0, 0.14], [6, 0.18], [12, 0.14], [18, 0.22], [24, 0.26], [27, 0.2], [30, 0.34], [33, 0.24], [34.5, 0.2], [35.25, 0.24], [36, 0.42]]) voice('sine', at === 36 ? 49 : 55, at, 1.8, v, 0.02, 160);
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
