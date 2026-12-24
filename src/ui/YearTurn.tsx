/**
 * 연도 전환 시네마틱: 12월 31일에서 1월 1일로 넘어온 날 한 번 나온다.
 * 숫자는 연간 결산 보고서(reports)의 값이고, 배경 그림에는 글자가 없어 어느 해에나 쓴다.
 * 시작 버튼을 누르기 전에는 뒤쪽 화면을 조작할 수 없어 시간이 흐르지 않는다.
 */
import { useEffect, useRef, useState } from 'react';
import type { AnnualReport, GameState } from '../engine/types';
import { won } from '../engine/util';
import { act, useGame } from './store';

const src = (f: 'stadium' | 'office') => `${import.meta.env.BASE_URL}turn/${f}.webp`;
/** 시작 버튼이 켜지는 때(ms). 장면별 시각은 styles.css의 .yt에 있다 */
const LENGTH = 5000;
/** 결산 숫자가 차례로 오르기 시작하는 때와 간격, 걸리는 시간(ms) */
const COUNT = { at: 4200, gap: 100, take: 500 };

let ready: Promise<unknown> | null = null;
/** 화면이 깜빡이지 않도록 두 그림을 미리 받아 해독해 둔다 */
const preload = () => (ready ??= Promise.all((['stadium', 'office'] as const).map((f) => { const m = new Image(); m.src = src(f); return m.decode().catch(() => { ready = null; }); })));

/** 아직 확인하지 않은 새해 첫날이면 지난해의 결산 보고서 */
export const turnOf = (g: GameState): AnnualReport | null => (g.date === `${g.year}-01-01` && g.yearSeen !== g.year && !g.gameOver ? g.reports.find((r) => r.year === g.year - 1) ?? null : null);

const sign = (n: number, f: (n: number) => string) => (n < 0 ? `-${f(-n)}` : f(n));
/** 결산 네 칸: 이름, 값, 쓰는 법, 덧붙이는 말 */
export function turnStats(r: AnnualReport): { name: string; v: number; f: (n: number) => string; sub: string }[] {
  const deals = Object.values(r.kinds).reduce((n, k) => n + k[0], 0), d = r.rep[1] - r.rep[0], net = r.revenue - r.expense;
  return [
    { name: '소속 선수', v: r.n, f: (n) => `${Math.round(n)}명`, sub: `영입 ${r.joined.length}명, 이탈 ${r.left.length}명` },
    { name: '계약 체결', v: deals, f: (n) => `${Math.round(n)}건`, sub: r.top ? `최대 ${won(r.top.v)}` : '체결한 계약 없음' },
    { name: '연간 수익', v: r.revenue, f: (n) => won(Math.round(n)), sub: `지출을 빼면 ${sign(net, won)}` },
    { name: '에이전시 명성', v: r.rep[1], f: (n) => n.toFixed(1), sub: `한 해 동안 ${d > 0 ? '+' : ''}${d.toFixed(1)}` },
  ];
}

export function YearTurn({ r }: { r: AnnualReport }) {
  const g = useGame(), box = useRef<HTMLDialogElement>(null), start = useRef<HTMLButtonElement>(null), stats = turnStats(r);
  const [phase, setPhase] = useState<'load' | 'play' | 'cut' | 'out'>('load'), [on, setOn] = useState(false), [ms, setMs] = useState(0);
  const cut = () => { if (!on) { setPhase('cut'); setOn(true); } };

  useEffect(() => {
    if (box.current && !box.current.open) box.current.showModal();
    let live = true; const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    // 연결이 느려도 3초 안에는 시작한다
    void Promise.race([preload(), new Promise((ok) => setTimeout(ok, 3000))]).then(() => { if (!live) return; setPhase(still ? 'cut' : 'play'); if (still) setOn(true); });
    return () => { live = false; };
  }, []);
  // 숫자가 오르는 시간과 시작 버튼. 화면이 가려져 있어도 버튼은 켜지도록 따로 잰다
  useEffect(() => {
    if (phase !== 'play') return;
    const t0 = performance.now(), t = setTimeout(() => setOn(true), LENGTH); let id = 0;
    const tick = (now: number) => { setMs(now - t0); if (now - t0 < LENGTH + 200) id = requestAnimationFrame(tick); };
    id = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(id); clearTimeout(t); };
  }, [phase]);
  useEffect(() => { if (on) start.current?.focus({ preventScroll: true }); }, [on]);
  useEffect(() => { if (phase !== 'out') return; const t = setTimeout(() => act((s) => { s.yearSeen = s.year; }, { silent: true }), 480); return () => clearTimeout(t); }, [phase]);

  const at = (i: number) => { if (on) return 1; const x = Math.min(1, Math.max(0, (ms - COUNT.at - i * COUNT.gap) / COUNT.take)); return 1 - (1 - x) ** 3; };
  return <dialog ref={box} className={`yt ${phase}`} aria-label={`${r.year}년에서 ${g.year}년으로`} onCancel={(e) => { e.preventDefault(); cut(); }}>
    <div className="yt-pic yt-park"><img src={src('stadium')} alt="" /><i className="yt-lamp" /><i className="yt-lamp r" /></div>
    <div className="yt-mid" aria-hidden="true"><b className="yt-no old">{r.year}</b><b className="yt-no new" data-n={g.year}>{g.year}</b></div>
    <div className="yt-pic yt-room"><img src={src('office')} alt="" /></div>
    <div className="yt-end">
      <div className="yt-head"><h2 className="yt-no gold" data-n={g.year}>{g.year}</h2><p>새로운 시즌, 새로운 가능성</p></div>
      <section aria-label={`${r.year}년 결산`}><h3>{r.year}년 결산{r.partial && ' (기록이 남은 기간)'}</h3>
        <dl className="yt-sum">{stats.map((x, i) => <div key={x.name} style={{ '--i': i } as React.CSSProperties}><dt>{x.name}</dt><dd className="num" aria-label={x.f(x.v)}>{x.f(x.v * at(i))}</dd><dd className="yt-sub">{x.sub}</dd></div>)}</dl></section>
      <button ref={start} className="yt-go" disabled={!on || phase === 'out'} onClick={() => setPhase('out')}>새로운 시즌 시작하기</button>
    </div>
    {!on && <button className="yt-skip" onClick={cut}>건너뛰기</button>}
  </dialog>;
}

/** 11월부터 그림을 준비해 두고, 새해 첫날에 시네마틱을 띄운다 */
export function YearGate() {
  const g = useGame(), r = turnOf(g), near = g.date.slice(5) >= '11-01' || !!r;
  useEffect(() => { if (near) void preload(); }, [near]);
  return r && <YearTurn key={r.year} r={r} />;
}
