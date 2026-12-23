/** 프롤로그의 낭독과 배경음악(public/prologue/voice.mp3, 48.4초). 소리를 낼 수 없는 환경에서는 조용히 넘어간다. */
let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let file: Promise<ArrayBuffer | null> | null = null;

/** 음원을 미리 받아 둔다. 실패하면 다음에 다시 받는다 */
export function loadVoice() {
  file ??= fetch(`${import.meta.env.BASE_URL}prologue/voice.mp3`).then((r) => (r.ok ? r.arrayBuffer() : null)).catch(() => null).then((b) => { if (!b) file = null; return b; });
  return file;
}
/** 브라우저 자동 재생 제한 때문에 게임 시작 버튼을 누른 순간에 불러 둔다 */
export function primeBgm() {
  try { ctx ??= new AudioContext(); void ctx.resume().catch(() => undefined); } catch { ctx = null; }
}

/** 장면 1이 시작될 때 부른다. 소리가 늦게 준비되면 화면이 지나간 만큼 건너뛰고 이어서 재생해 자막과 어긋나지 않게 한다 */
export function startBgm(muted: boolean) {
  if (!ctx || ctx.state === 'closed' || master) return;
  const c = ctx, t0 = performance.now(), out = master = c.createGain();
  out.gain.value = muted ? 0 : 1;
  out.connect(c.destination);
  void Promise.all([loadVoice().then((b) => (b ? c.decodeAudioData(b.slice(0)) : null)), c.resume()]).then(([b]) => {
    const late = (performance.now() - t0) / 1000;
    if (!b || master !== out || late >= b.duration) return;
    const n = c.createBufferSource();
    n.buffer = b; n.connect(out); n.start(0, late);
  }).catch(() => undefined);
}

export function muteBgm(on: boolean) {
  if (ctx && master) { master.gain.cancelScheduledValues(ctx.currentTime); master.gain.setTargetAtTime(on ? 0 : 1, ctx.currentTime, 0.08); }
}

/** 볼륨을 서서히 줄인 뒤 오디오를 닫는다 */
export function endBgm(seconds: number) {
  const c = ctx, m = master;
  ctx = master = null;
  if (!c) return;
  if (m) { const now = c.currentTime; m.gain.cancelScheduledValues(now); m.gain.setValueAtTime(m.gain.value, now); m.gain.linearRampToValueAtTime(0, now + seconds); }
  setTimeout(() => { void c.close().catch(() => undefined); }, m ? seconds * 1000 + 150 : 0);
}
